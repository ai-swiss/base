// The server on standard input and output: one JSON-RPC message per line (program §4.1, The protocol).

import { MAX_JSON_BYTES, parseStrictJson } from '../core/safe-json.mjs';
import { checkUnicodeSupport } from '../core/sources.mjs';
import { createMcpCore, idMember, isNotification, PARSE_ERROR } from './core.mjs';

/** The longest line read, the longest JSON text the strict reader takes. */
export const MAX_STDIO_LINE_BYTES = MAX_JSON_BYTES;
/** Backpressure threshold on concurrent stdio JSON-RPC messages before pausing stdin (X231). */
const MAX_STDIO_PENDING = 32;

/** Serve on standard input and output until the input ends, or until standard output can no longer be written. */
export async function startStdioServer(opts) {
  checkUnicodeSupport();
  const core = createMcpCore({ ...opts, sessionful: true });
  await core.started();
  if (opts.config?.path) process.stderr.write(`config: ${opts.config.path}\n`);
  await serveJsonRpcLines(process.stdin, process.stdout, core.handleJsonRpc, {
    log: (text) => process.stderr.write(text),
  });
}

/**
 * The member `id` of the answer to a message read from its line, and whether it is a notification, by the rules of the
 * core (program §4.1): a line whose id cannot be read is answered with no member `id`.
 * @param {string} text
 */
function addressOf(text) {
  let msg;
  try {
    msg = parseStrictJson(text);
  } catch {
    return { id: {}, notif: false };
  }
  return { id: idMember(msg), notif: isNotification(msg) };
}

/**
 * The framing of the server: each line of `input` is one message, dispatched concurrently up to `MAX_STDIO_PENDING`
 * so reads never queue behind slow writes (core.mjs serializes writes alone), and each answer is one line of `output`.
 * A message whose handling throws is a defect of the server: its stack goes to `log`, the request gets JSON-RPC
 * `-32603` with its id, and other messages continue unaffected. An output that fails (EPIPE) ends the service.
 * Resolves once the input has ended (or failed) and every in-flight message has been handled.
 */
export function serveJsonRpcLines(
  input,
  output,
  handleJsonRpc,
  { maxLineBytes = MAX_STDIO_LINE_BYTES, log = (text) => process.stderr.write(text) } = {}
) {
  let outputClosed = false;
  const writeLine = (/** @type {unknown} */ obj) => {
    if (!outputClosed) output.write(JSON.stringify(obj) + '\n');
  };
  const handleLine = async (/** @type {string} */ rawLine) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (!line.trim()) return;
    try {
      const { isNotification: notif, response } = await handleJsonRpc(line, { notify: writeLine });
      if (!notif && response) writeLine(response);
    } catch (err) {
      log(`serve: defect while answering a message: ${err && /** @type {Error} */ (err).stack ? /** @type {Error} */ (err).stack : String(err)}\n`);
      // A notification gets no answer, even for a defect (JSON-RPC 2.0, section 4.1).
      const { id, notif } = addressOf(line);
      if (!notif) writeLine({ jsonrpc: '2.0', ...id, error: { code: -32603, message: 'Internal error' } });
    }
  };

  /** @type {Buffer[]} */
  let chunks = [];
  let bufferedBytes = 0;
  let droppingOversized = false;
  /** @type {Set<Promise<void>>} */
  const inFlight = new Set();
  let inputPaused = false;
  let finished = false;

  // Dispatch concurrently up to MAX_STDIO_PENDING with pause/resume backpressure; each task isolates its own failure.
  const enqueue = (/** @type {() => unknown} */ step) => {
    if (!inputPaused && inFlight.size + 1 >= MAX_STDIO_PENDING) {
      inputPaused = true;
      input.pause();
    }
    const task = Promise.resolve().then(step).catch((err) => {
      log(`serve: defect in the message queue: ${err && /** @type {Error} */ (err).stack ? /** @type {Error} */ (err).stack : String(err)}\n`);
    }).finally(() => {
      inFlight.delete(task);
      if (inputPaused && !finished && !outputClosed && inFlight.size <= Math.floor(MAX_STDIO_PENDING / 2)) {
        inputPaused = false;
        input.resume();
      }
    });
    inFlight.add(task);
  };
  const enqueueLine = (/** @type {Buffer} */ buf) => {
    const text = buf.toString('utf8');
    enqueue(() => handleLine(text));
  };
  const enqueueOversizedError = () => {
    enqueue(async () => {
      await Promise.resolve();
      writeLine(PARSE_ERROR);
    });
  };

  return new Promise((resolveDone) => {
    const finish = () => {
      if (finished) return;
      finished = true;
      input.removeListener('data', onData);
      const drain = async () => {
        while (inFlight.size > 0) await Promise.all([...inFlight]);
      };
      drain().then(() => resolveDone(undefined), () => resolveDone(undefined));
    };

    const onData = (/** @type {Buffer} */ chunk) => {
      let start = 0;
      while (start < chunk.length) {
        const nl = chunk.indexOf(0x0a, start);
        if (nl === -1) {
          const rem = chunk.subarray(start);
          if (!droppingOversized) {
            if (bufferedBytes + rem.length > maxLineBytes) {
              droppingOversized = true;
              chunks = [];
              bufferedBytes = 0;
            } else {
              chunks.push(rem);
              bufferedBytes += rem.length;
            }
          }
          break;
        }
        const piece = chunk.subarray(start, nl);
        start = nl + 1;
        if (droppingOversized) {
          droppingOversized = false;
          chunks = [];
          bufferedBytes = 0;
          enqueueOversizedError();
        } else if (bufferedBytes + piece.length > maxLineBytes) {
          chunks = [];
          bufferedBytes = 0;
          enqueueOversizedError();
        } else {
          const lineBuf = chunks.length === 0 ? piece : Buffer.concat([...chunks, piece]);
          chunks = [];
          bufferedBytes = 0;
          enqueueLine(lineBuf);
        }
      }
    };

    input.on('data', onData);
    input.on('end', () => {
      if (droppingOversized) {
        enqueueOversizedError();
      } else if (bufferedBytes > 0) {
        enqueueLine(Buffer.concat(chunks));
      }
      chunks = [];
      bufferedBytes = 0;
      finish();
    });
    input.on('error', (/** @type {NodeJS.ErrnoException} */ err) => {
      log(`serve: standard input failed (${err && err.code ? err.code : String(err)}); the messages already read are answered, then the server stops.\n`);
      finish();
    });
    output.on('error', (/** @type {NodeJS.ErrnoException} */ err) => {
      if (outputClosed) return;
      outputClosed = true;
      log(`serve: standard output failed (${err && err.code ? err.code : String(err)}); no answer can be sent, the server stops.\n`);
      input.pause();
      finish();
    });
  });
}
