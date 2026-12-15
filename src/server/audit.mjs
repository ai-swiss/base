// The audit record of `serve --audit <file>`, and of `keep` and `run` on the command line under `BASE_AUDIT`: one
// JSON line per call, and one at the start of a server with the allowance lines in force, each line carrying the
// SHA-256 of the line before it, so that a line removed or changed later breaks the chain (CONCEPTION 4.2, The audit
// record). A record is one write that ends with its line feed: a write stopped half way leaves a fragment with no line
// feed, which the next record ends first and the reader names, so that no record is ever glued to it. From the read
// of the previous line until the new one is synced, the writer holds the audit lock: a file made by exclusive creation
// in the user's configuration directory, named by the digest of the real path of the audit file, so two writers that
// append to one file take turns. A line that cannot be appended refuses the call: no call is answered that the record
// does not hold. `--audit -` writes the record to standard error, chained within the process, for forwarding.

import { randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { inspectAuditFile, readAuditRecord } from '../core/audit-inspect.mjs';
import { RefusalError, refusalWithHint } from '../core/envelope.mjs';
import { sha256Hex } from '../core/hash.mjs';
import { auditLockRefusal, releaseLock, takeLock } from '../core/lock.mjs';
import { resolveRealpath } from '../core/paths.mjs';
import { readLastLine } from '../core/run-log.mjs';
import { PROGRAM_VERSION } from '../core/version.mjs';
import { volumeType } from '../core/volume.mjs';

export { readAuditRecord };

/** The name `--audit` takes for standard error. */
export const AUDIT_STDERR = '-';
/** The volume the start line names when the record goes to standard error, which lies on no volume the program reads. */
const STDERR_VOLUME = 'stderr';

/**
 * Whether an append takes the audit lock, the one switch between the two forms of the measure M55. Without it, each
 * record is one `write` on a descriptor opened in append mode, and each writer chains its own lines; with it, the line
 * before in the file is read under the lock. The lock stays while a whole line is not shown to survive a writer stopped
 * during its write on every file system.
 */
export const AUDIT_LOCK = true;

/** Write every byte of a buffer, so that a record is never left short by a partial write. @param {number} fd @param {Buffer} bytes */
function writeWhole(fd, bytes) {
  let off = 0;
  while (off < bytes.length) off += writeSync(fd, bytes, off, bytes.length - off);
}

/**
 * The line of a record: the record, the version and the digest of the line before it; with `volume`, which only a
 * start line is given, the volume of the record.
 * @param {any} record @param {string | null} before @param {string | null} volume
 */
function lineOf(record, before, volume) {
  return JSON.stringify({
    time: new Date().toISOString(),
    ...record,
    ...(volume !== null ? { volume } : {}),
    version: PROGRAM_VERSION,
    previous: before === null ? null : `sha256:${sha256Hex(Buffer.from(before, 'utf8'))}`,
  });
}

/**
 * Write one line at the end of an audit file and sync it, the descriptor closed after; a file that does not end with a
 * line feed holds a fragment, which the write ends first. `lineFor` makes the line from the last line of the file. Any
 * failure refuses, R04 `not read` with the hint `hint not written`, argument the file as given: a line cut short holds
 * no record. With `whole`, a write that leaves bytes unwritten writes the rest; without, the line goes in one write,
 * so that no other writer's bytes enter it, and a short count refuses.
 * @param {string} abs @param {string} file as given, for the refusal @param {(last: string | null, ended: boolean) => string} lineFor
 * @param {boolean} whole
 * @returns {string} the line written
 */
function appendLine(abs, file, lineFor, whole) {
  const notWritten = () => refusalWithHint('R04', 'not read', file, 'hint not written');
  let fd = -1;
  try {
    fd = openSync(abs, 'a+', 0o600);
    const { last, ended } = readLastLine(fd);
    const line = lineFor(last, ended);
    const bytes = Buffer.from(`${ended ? '' : '\n'}${line}\n`, 'utf8');
    if (whole) writeWhole(fd, bytes);
    else if (writeSync(fd, bytes) !== bytes.length) throw new Error('short write');
    fsyncSync(fd);
    return line;
  } catch {
    throw notWritten();
  } finally {
    // The line was synced before the close, or the call is refused already: a close that fails changes neither.
    if (fd !== -1) {
      try { closeSync(fd); } catch { /* see above */ }
    }
  }
}

/** Append one chained record while holding the audit file lock. @param {string} abs @param {string} file @param {Record<string, unknown>} record @param {string | null} volume */
function appendLocked(abs, file, record, volume) {
  appendLine(abs, file, (last, ended) => {
    if (!ended) process.stderr.write(`audit: ${file}: its last line is a fragment of a record, ended before the next record\n`);
    return lineOf(record, last, volume);
  }, true);
}

/** Open a file-backed audit writer. @param {{ file: string, standDir: string, configDir: string, lockTimeLimit: number, wordsOf: (v: unknown) => string | null, lock: boolean }} opts */
function openFileAudit({ file, standDir, configDir, lockTimeLimit, wordsOf, lock }) {
  const abs = resolve(standDir, file);
  const real = resolveRealpath(abs);
  const lockFile = join(configDir, `audit-${sha256Hex(Buffer.from(real, 'utf8')).slice(0, 32)}.lock`);
  /** @type {string | null} */
  let mine = null;
  /** @type {string | null} */
  let volume = null;
  /** @param {Record<string, unknown>} record */
  const volumeOf = (record) => {
    if (record.event !== 'start') return null;
    if (volume === null) volume = volumeType(dirname(abs));
    return volume;
  };
  const notWritten = () => refusalWithHint('R04', 'not read', file, 'hint not written');
  /** @param {Record<string, unknown>} record */
  async function appendOnce(record) {
    try {
      mkdirSync(configDir, { recursive: true });
      mkdirSync(dirname(abs), { recursive: true });
    } catch {
      throw notWritten();
    }
    if (!lock) {
      // Each writer chains its own lines: the line before is this writer's last, never the file's.
      mine = appendLine(abs, file, () => lineOf(record, mine, volumeOf(record)), false);
      return;
    }
    let held;
    try {
      held = await takeLock(lockFile, { timeLimit: lockTimeLimit, held: auditLockRefusal });
    } catch (err) {
      throw err instanceof RefusalError ? err : notWritten();
    }
    try {
      appendLocked(abs, file, record, volumeOf(record));
    } finally {
      releaseLock(held);
    }
  }
  // Serialize in-process appends in arrival order so concurrent reads never race on this writer's lock.
  let appendChain = Promise.resolve();
  /** @param {Record<string, unknown>} record */
  const append = (record) => {
    const next = appendChain.then(() => appendOnce(record), () => appendOnce(record));
    appendChain = next.then(() => {}, () => {});
    return next;
  };
  return { append, wordsOf, file, inspect: () => inspectAuditFile(abs) };
}

/**
 * The writer of one audit record.
 * @param {{ file: string, standDir: string, configDir: string, lockTimeLimit: number, words: boolean, lock?: boolean }} opts
 */
export function openAudit({ file, standDir, configDir, lockTimeLimit, words, lock = AUDIT_LOCK }) {
  /** What a query word of a call becomes in the record: itself under `--audit-words`, its digest otherwise. */
  const wordsOf = (/** @type {unknown} */ value) => {
    if (value === null || value === undefined) return null;
    const text = Array.isArray(value) ? value.join(' ') : String(value);
    return words ? text : `sha256:${sha256Hex(Buffer.from(text, 'utf8'))}`;
  };
  if (file === AUDIT_STDERR) {
    /** @type {string | null} */
    let before = null;
    const appendStderr = async (/** @type {Record<string, unknown>} */ record) => {
      const line = lineOf(record, before, record.event === 'start' ? STDERR_VOLUME : null);
      process.stderr.write(`${line}\n`);
      before = line;
    };
    return { append: appendStderr, wordsOf, file, inspect: () => ({ exists: false, unknownOutcomes: [], hasFragment: false, fragments: [], chainBreak: null }) };
  }
  return openFileAudit({ file, standDir, configDir, lockTimeLimit, wordsOf, lock });
}

/** The answer of a request of the HTTP door whose line the record refuses: 502 and R04 `not read`. */
export const NOT_RECORDED = Object.freeze({ status: 502, body: Object.freeze({ code: 'R04', reason: 'not read' }), reason: 'not read' });

/**
 * Append one line of a request of the HTTP door: true once it holds, false where the record refuses it, for the
 * caller to answer `NOT_RECORDED`. Only a refusal is an answer; any other error is a defect and goes on.
 * @param {{ append: (r: Record<string, unknown>) => Promise<void> }} audit @param {Record<string, unknown>} rec
 */
export async function appendRequestLine(audit, rec) {
  try {
    await audit.append(rec);
    return true;
  } catch (err) {
    if (!(err instanceof RefusalError)) throw err;
    return false;
  }
}

/**
 * A request of the HTTP door that acts (a `POST /draft` that saves or removes a draft, a call of the backend of an
 * extension), traced (4.7): its `started` line, the act, the line of its answer, which repeats the `call_id`. A line
 * that cannot be appended answers `NOT_RECORDED`. Where the started line fails, the act is not made and the line of
 * that answer is still tried: a started line whose append failed once its write began may stand, and that line closes
 * it. With no record, the act alone.
 * @template {{ status: number, body: any }} A
 * @param {{ append: (r: Record<string, unknown>) => Promise<void> } | null | undefined} audit
 * @param {Record<string, unknown>} started the members of the started line after its `call_id`
 * @param {() => A | Promise<A>} act @param {(answer: A | typeof NOT_RECORDED, callId: string) => Record<string, unknown>} lineOfAnswer
 * @returns {Promise<A | typeof NOT_RECORDED>}
 */
export async function tracedRequest(audit, started, act, lineOfAnswer) {
  if (!audit) return act();
  const callId = randomUUID();
  if (!(await appendRequestLine(audit, { event: 'started', call_id: callId, ...started }))) {
    await appendRequestLine(audit, lineOfAnswer(NOT_RECORDED, callId));
    return NOT_RECORDED;
  }
  const answer = await act();
  return (await appendRequestLine(audit, lineOfAnswer(answer, callId))) ? answer : NOT_RECORDED;
}

/**
 * The record of one call from the envelope of its answer, with members in the exact order of program §4.7 and
 * `contrib/gateway/audit-record.schema.json`. `address` stands in place of the argument of the call where the
 * command line names what the call acts on otherwise (the subject of `allow`).
 * @param {{ callId?: string | null, folder: string | null, subject: string | null, tool: string, envelope: any,
 *   allowance: string | null, wordsOf: (v: unknown) => string | null, elicitation?: string | null, address?: string | null }} c
 */
export function callRecord({ callId = null, folder, subject, tool, envelope, allowance, wordsOf, elicitation = null, address = undefined }) {
  const a = envelope.arguments || {};
  const { need, gaps, witness, run_witness } = witnessesOf(envelope);
  return {
    event: 'call',
    call_id: callId,
    folder,
    subject,
    tool,
    operation: envelope.operation,
    state: envelope.digest ?? null,
    address: address === undefined ? addressOf(a) : address,
    words: wordsOf(a.words ?? a.request ?? null),
    // The members stand in the order of program 4.7: the allowance before the two witnesses.
    need,
    gaps,
    allowance,
    witness,
    run_witness,
    env: Array.isArray(a.env) ? a.env : [],
    elicitation,
    exit: envelope.exit,
    refusal: envelope.refusal ? `${envelope.refusal.code} ${envelope.refusal.cause}` : null,
  };
}

/** The address a call names: `address` (one or several), or the rule of `why`. @param {any} a */
function addressOf(a) {
  const address = a.address ?? a.rule ?? null;
  return Array.isArray(address) ? address.join(' ') : address;
}

/**
 * What an answer binds: its need digest, its gaps, the witness of a write and the run witness.
 * @param {any} envelope
 */
function witnessesOf(envelope) {
  const a = envelope.arguments || {};
  const r = envelope.result || {};
  return {
    need: r.need_digest ?? r.need ?? null,
    gaps: Array.isArray(envelope.gaps) ? envelope.gaps.length : null,
    witness: (envelope.operation === 'keep' || envelope.operation === 'undo') && a.witness ? a.witness : null,
    run_witness: envelope.operation === 'run' ? (r.witness ?? null) : null,
  };
}
