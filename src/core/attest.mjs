// The terminal exchange of a tool of level `attest` (CONCEPTION 4.4), and of `allow` under `allow_at_terminal`
// (program 2.17): the print of the call and a code of four characters are written to the controlling terminal of the
// process and nowhere else, and one line is read from it, never from standard input; the code is kept in no file and
// accepted by no option. It proves no identity: a harness that holds a full terminal of the process can read the code
// and type it (CONCEPTION 8).

import { randomInt } from 'node:crypto';
import { closeSync, constants, openSync, writeSync } from 'node:fs';
import { ReadStream, isatty } from 'node:tty';

/** Characters that cannot be mistaken for one another (no 0/O, 1/I/L, 2/Z, 5/S, 8/B). */
const CODE_CHARS = 'ACDEFGHJKMNPQRTUVWXY34679';

/**
 * The paths of the controlling terminal, for reading and for writing. On Windows the console is named in the device
 * namespace: Node makes a bare `CONOUT$` a file of the working folder, which `w` would create there, so a process with
 * no console would leave a file in the folder and one with a console would never reach it.
 */
export function terminalPaths(/** @type {string} */ platform = process.platform) {
  return platform === 'win32' ? { input: '\\\\.\\CONIN$', output: '\\\\.\\CONOUT$' } : { input: '/dev/tty', output: '/dev/tty' };
}

/** Open output and input descriptors of the controlling terminal, returning null when none is attached. @param {any} sys */
function openTerminalHandles(sys) {
  const paths = terminalPaths();
  let out;
  let inFd;
  try {
    // Opened without O_CREAT so a non-terminal name is never created, and O_RDWR as Windows consoles require.
    out = sys.openSync(paths.output, constants.O_RDWR);
    inFd = sys.openSync(paths.input, constants.O_RDWR);
  } catch {
    if (out !== undefined) sys.closeSync(out);
    return null;
  }
  if (!sys.isatty(out) || !sys.isatty(inFd)) {
    sys.closeSync(out);
    sys.closeSync(inFd);
    return null;
  }
  return { out, inFd };
}

/** The calls of the system the exchange makes; a test gives its own. @param {any} io */
const systemOf = (io) => io ?? { openSync, writeSync, closeSync, isatty, createReadStream: (/** @type {number} */ fd) => new ReadStream(fd) };

/** Whether the process can open a controlling terminal: it is opened and closed, and nothing is written. @param {any} [io] */
export function hasControllingTerminal(io = null) {
  const sys = systemOf(io);
  const handles = openTerminalHandles(sys);
  if (!handles) return false;
  sys.closeSync(handles.out);
  sys.closeSync(handles.inFd);
  return true;
}

/**
 * Ask the person at the terminal for the tool of level `attest` of a call of `run`.
 * @param {{ tool: string, effect: string | null, script: string | null, code: string, digest: string }} print `code` is
 *   the code closure as words (`<files> files, <bytes> bytes`)
 * @param {string} witness @param {number} timeLimit @param {((code: string) => string) | null} [promptLine] @param {any} [io]
 * @returns {Promise<'yes' | 'no' | 'no terminal'>}
 */
export function attestAtTerminal(print, witness, timeLimit, promptLine = null, io = null) {
  const lines = [
    `attest: ${print.tool}`,
    `  Effect: ${print.effect ?? 'no Effect: line'}`,
    `  script: ${print.script ?? '-'}, ${print.code}, ${print.digest}`,
    `  witness: ${witness}`,
  ];
  return exchangeAtTerminal(lines, timeLimit, promptLine, io);
}

/**
 * Write `lines` and the prompt with a fresh code to the controlling terminal, then read one line from it. Answers `yes`
 * when the line read is the code, `no terminal` when the process has no controlling terminal, and `no` for any other
 * line, an end of input or the expiry of `timeLimit` seconds.
 * @param {string[]} lines @param {number} timeLimit @param {((code: string) => string) | null} [promptLine] @param {any} [io]
 * @returns {Promise<'yes' | 'no' | 'no terminal'>}
 */
export async function exchangeAtTerminal(lines, timeLimit, promptLine = null, io = null) {
  const sys = systemOf(io);
  const handles = openTerminalHandles(sys);
  if (!handles) return 'no terminal';
  const { out, inFd } = handles;
  const code = Array.from({ length: 4 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
  try {
    sys.writeSync(out, [
      ...lines,
      promptLine ? promptLine(code) : `Type this code to confirm: ${code}, then press Enter. Anything else stops.`,
      '',
    ].join('\n'));
  } catch (err) {
    sys.closeSync(inFd);
    throw err;
  } finally {
    sys.closeSync(out);
  }
  let stream;
  try {
    stream = sys.createReadStream(inFd);
  } catch (err) {
    sys.closeSync(inFd);
    throw err;
  }
  const line = await new Promise((resolve) => {
    // A terminal stream, not a file stream: its read is cancelled when the time is up, so the process ends then
    // instead of waiting for a line that never comes.
    stream.setEncoding('utf8');
    let text = '';
    const done = (/** @type {string | null} */ value) => {
      clearTimeout(timer);
      stream.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => done(null), timeLimit * 1000);
    stream.on('data', (/** @type {string} */ chunk) => {
      text += chunk;
      const nl = text.indexOf('\n');
      if (nl !== -1) done(text.slice(0, nl).replace(/\r$/, ''));
    });
    stream.on('end', () => done(null));
    stream.on('error', () => done(null));
  });
  return line === code ? 'yes' : 'no';
}
