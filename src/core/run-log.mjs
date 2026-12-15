// Local execution log of every `run` of level `local`, `external` or `attest` at every door (X330, decision C2: A).
// Always active (no setting disables it), lives in the user's configuration directory, hash-chained like the audit
// record, writes and flushes a `started` line before the script acts and an `outcome` line after. Each `allow` that
// writes or drops an allowance line appends one `allow` record before it touches the allowance file, and a record
// `failed` that names it where the file then refuses the write (program 2.17). A line that cannot be appended refuses
// the call; one that failed once its write began may stand in the log, and the refusal names its digest so that the
// caller appends the line that closes it. A fragment a stopped write left is read as a fragment, as in the audit
// record, never as a break of the chain.

import { randomBytes } from 'node:crypto';
import { closeSync, constants as fsConstants, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { userConfigDir } from './config.mjs';
import { firstChainBreak, readAuditRecord } from './audit-inspect.mjs';
import { RefusalError, refusalWithHint } from './envelope.mjs';
import { sha256Hex } from './hash.mjs';
import { auditLockRefusal, releaseLock, takeLock } from './lock.mjs';
import { resolveRealpath } from './paths.mjs';
import { PROGRAM_VERSION } from './version.mjs';

const NOFOLLOW = fsConstants.O_NOFOLLOW ?? 0;
const NONBLOCK = fsConstants.O_NONBLOCK ?? 0;
const APPEND_FLAGS = fsConstants.O_RDWR | fsConstants.O_CREAT | fsConstants.O_APPEND | NOFOLLOW;
const DEFAULT_LOCK_SECONDS = 10;

/** Levels whose execution is always logged locally (C2: A). */
export const RUN_LOG_LEVELS = new Set(['local', 'external', 'attest']);

/** `sha256:` and the SHA-256 of a line of the log: what `previous` and `record` name. @param {string} line */
const lineDigest = (line) => `sha256:${sha256Hex(Buffer.from(line, 'utf8'))}`;

/** Path of the person's local execution log. @param {string} [configDir] */
function runLogPath(configDir = userConfigDir()) {
  return join(configDir, 'run-log.jsonl');
}

/**
 * Represent tool input values in the log: SHA-256 digests by default, or clear text only when explicitly requested.
 * @param {string[]} values @param {boolean} [inClear]
 */
export function logValues(values, inClear = process.env.BASE_RUN_LOG_CLEAR === '1') {
  return values.map((v) => (inClear ? v : `sha256:${sha256Hex(Buffer.from(v, 'utf8'))}`));
}

/**
 * The end of an append-only log file: its last line without its line feed (null for an empty file), and whether the
 * file ends with a line feed. Shared by the local run-log and the audit record.
 * @param {number} fd
 * @returns {{ last: string | null, ended: boolean }}
 */
export function readLastLine(fd) {
  const size = fstatSync(fd).size;
  if (size === 0) return { last: null, ended: true };
  const one = Buffer.alloc(1);
  readSync(fd, one, 0, 1, size - 1);
  const ended = one[0] === 0x0a;
  let pos = ended ? size - 1 : size;
  const blocks = [];
  while (pos > 0) {
    const len = Math.min(65536, pos);
    pos -= len;
    const chunk = Buffer.alloc(len);
    readSync(fd, chunk, 0, len, pos);
    const nl = chunk.lastIndexOf(0x0a);
    blocks.unshift(nl === -1 ? chunk : chunk.subarray(nl + 1));
    if (nl !== -1) break;
  }
  return { last: Buffer.concat(blocks).toString('utf8'), ended };
}

/** Write every byte of a buffer to `fd`. @param {number} fd @param {Buffer} bytes */
function writeAll(fd, bytes) {
  let off = 0;
  while (off < bytes.length) off += writeSync(fd, bytes, off, bytes.length - off);
}

/** Best-effort directory fsync on POSIX after atomic rename. @param {string} dir */
function fsyncDir(dir) {
  if (process.platform === 'win32') return;
  let dfd = -1;
  try {
    dfd = openSync(dir, fsConstants.O_RDONLY);
    fsyncSync(dfd);
  } catch { /* directory sync unsupported on this volume */ } finally {
    if (dfd !== -1) closeSync(dfd);
  }
}

/** Read a regular log file without following symlinks; returns null on ENOENT, throws R04 on any other failure. @param {string} file */
function readLogNoFollow(file) {
  let fd = -1;
  try {
    fd = openSync(file, fsConstants.O_RDONLY | NOFOLLOW | NONBLOCK);
    if (!fstatSync(fd).isFile()) throw new Error('not a regular file');
    return readFileSync(fd, 'utf8');
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err)?.code === 'ENOENT') return null;
    throw new RefusalError('R04', 'not read', file);
  } finally {
    // The log was opened to be read alone: a close that fails loses nothing, and the text read or the refusal stand.
    if (fd !== -1) {
      try { closeSync(fd); } catch { /* see above */ }
    }
  }
}

/**
 * Append one chained record under `run-log.lock`, flush it, and return the digest of its line. Every failure refuses,
 * R04 `not read` with the hint `hint not written`; one met once the write began carries `record`, the digest of the
 * line that may then stand in the log.
 * @param {string} configDir @param {Record<string, unknown>} record @param {number} [timeLimit]
 * @returns {Promise<string>}
 */
async function appendChained(configDir, record, timeLimit = DEFAULT_LOCK_SECONDS) {
  const file = runLogPath(configDir);
  const lockFile = join(configDir, 'run-log.lock');
  const fail = (/** @type {string | null} */ standing) => Object.assign(refusalWithHint('R04', 'not read', file, 'hint not written'), standing === null ? {} : { record: standing });
  let held;
  try {
    mkdirSync(configDir, { recursive: true, mode: 0o700 });
    held = await takeLock(lockFile, { timeLimit, held: auditLockRefusal });
  } catch (err) {
    throw err instanceof RefusalError ? err : fail(null);
  }
  let fd = -1;
  /** @type {string | null} */
  let standing = null;
  try {
    fd = openSync(file, APPEND_FLAGS, 0o600);
    if (!fstatSync(fd).isFile()) throw new Error('not a regular file');
    const { last, ended } = readLastLine(fd);
    const line = JSON.stringify({
      time: new Date().toISOString(),
      ...record,
      version: PROGRAM_VERSION,
      previous: last === null ? null : lineDigest(last),
    });
    standing = lineDigest(line);
    writeAll(fd, Buffer.from(`${ended ? '' : '\n'}${line}\n`, 'utf8'));
    fsyncSync(fd);
    return standing;
  } catch {
    throw fail(standing);
  } finally {
    // The line was synced before the close, or the call is refused already: a close that fails changes neither.
    if (fd !== -1) {
      try { closeSync(fd); } catch { /* see above */ }
    }
    releaseLock(held);
  }
}

/**
 * Append and flush the `started` line BEFORE a tool of level local/external/attest acts.
 * @param {string} configDir @param {Record<string, unknown>} entry @param {number} [timeLimit] the wait for the lock, in seconds
 */
export async function appendRunStarted(configDir, entry, timeLimit = DEFAULT_LOCK_SECONDS) {
  return appendChained(configDir, { event: 'started', ...entry }, timeLimit);
}

/**
 * Append and flush the `outcome` line AFTER a tool of level local/external/attest ends.
 * @param {string} configDir @param {Record<string, unknown>} entry @param {number} [timeLimit] the wait for the lock, in seconds
 */
export async function appendRunOutcome(configDir, entry, timeLimit = DEFAULT_LOCK_SECONDS) {
  return appendChained(configDir, { event: 'outcome', ...entry }, timeLimit);
}

/**
 * Append and flush the record of an `allow` that writes or drops a line, before the allowance file is touched; or the
 * record `failed` of one the file then refused, whose member `record` is the digest of that record's line. Returns the
 * digest of the line appended.
 * @param {string} configDir
 * @param {{ act: 'write' | 'drop' | 'failed', root: string, subject: string, digest: string | null, line: string | null, file: string,
 *   harness: string | null, terminal: boolean, exchange: 'code' | 'none', record: string | null }} entry
 * @param {number} [timeLimit] the wait for the lock, in seconds
 * @returns {Promise<string>}
 */
export async function appendAllowRecord(configDir, entry, timeLimit = DEFAULT_LOCK_SECONDS) {
  const failed = entry.act === 'failed' ? { record: entry.record } : {};
  return appendChained(configDir, {
    event: 'allow', act: entry.act, root: entry.root, subject: entry.subject, digest: entry.digest, line: entry.line,
    file: entry.file, harness: entry.harness, terminal: entry.terminal, exchange: entry.exchange, ...failed,
  }, timeLimit);
}

/** The key of the records of one subject of one root. @param {string} root @param {string} subject */
export const allowKey = (root, subject) => JSON.stringify([root, subject]);

/**
 * The `allow` records of the local log, the last one of each root and subject whose write happened: a record `failed`
 * takes away the record its member `record` names. `state` is `read`, `absent` where there
 * is no log, `not read` where it cannot be read, and `chain broken` where a line does not follow the one before it or
 * an `erased` line stands below the first. Only a log `read` gives records: one whose chain is broken proves nothing of
 * what it holds. A fragment is no record and breaks nothing.
 * @param {string} [configDir]
 * @returns {{ file: string, state: 'read' | 'absent' | 'not read' | 'chain broken', lastBySubject: Map<string, Record<string, unknown>> }}
 */
export function allowRecords(configDir = userConfigDir()) {
  const file = runLogPath(configDir);
  /** @type {Map<string, Array<{ id: string, rec: Record<string, unknown> }>>} */
  const bySubject = new Map();
  /** @type {Map<string, Record<string, unknown>>} */
  const lastBySubject = new Map();
  let raw;
  try {
    raw = readLogNoFollow(file);
  } catch {
    return { file, state: 'not read', lastBySubject };
  }
  if (raw === null) return { file, state: 'absent', lastBySubject };
  const lines = raw.split('\n');
  const entries = readAuditRecord(raw);
  if (firstChainBreak(raw) !== null || entries.some((e) => 'record' in e && e.record.event === 'erased' && e.line !== 1)) {
    return { file, state: 'chain broken', lastBySubject: new Map() };
  }
  for (const entry of entries) {
    if ('record' in entry) takeAllowRecord(bySubject, entry.record, lineDigest(lines[entry.line - 1]));
  }
  for (const [key, held] of bySubject) if (held.length > 0) lastBySubject.set(key, held[held.length - 1].rec);
  return { file, state: 'read', lastBySubject };
}

/**
 * One record of the log among the `allow` records of its root and subject: a record `failed` takes away the one it
 * names, any other is held after the others; a record of another event is no `allow` record.
 * @param {Map<string, Array<{ id: string, rec: Record<string, unknown> }>>} bySubject @param {Record<string, unknown>} rec
 * @param {string} id the digest of its line
 */
function takeAllowRecord(bySubject, rec, id) {
  if (rec.event !== 'allow' || typeof rec.root !== 'string' || typeof rec.subject !== 'string') return;
  const key = allowKey(String(rec.root), String(rec.subject));
  const held = bySubject.get(key) ?? [];
  if (rec.act === 'failed') {
    const at = held.findIndex((h) => h.id === rec.record);
    if (at !== -1) held.splice(at, 1);
  } else held.push({ id, rec });
  bySubject.set(key, held);
}

/**
 * Inspect the local execution log: existence, byte size, record count, any `started` records without a matching
 * `outcome` ("unknown outcome"), whether a fragment of a stopped write stands, and whether the SHA-256 chain holds: a
 * line that does not follow the one before it, or an `erased` line below the first, breaks it.
 * @param {string} [configDir] @param {string | null} [rootDir]
 */
export function inspectRunLog(configDir = userConfigDir(), rootDir = null) {
  const file = runLogPath(configDir);
  const none = { file, exists: false, bytes: 0, records: 0, forRoot: 0, unknownOutcomes: [], hasFragment: false, chainBroken: false };
  try {
    lstatSync(file);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err)?.code === 'ENOENT') return none;
    throw new RefusalError('R04', 'not read', file);
  }
  const raw = readLogNoFollow(file);
  if (raw === null) return none;
  const realRoot = rootDir ? resolveRealpath(rootDir) : null;
  const entries = readAuditRecord(raw);
  const records = entries.flatMap((e) => ('record' in e ? [{ line: e.line, rec: /** @type {Record<string, unknown>} */ (e.record) }] : []));
  const hasFragment = (raw.length > 0 && !raw.endsWith('\n')) || records.length < entries.length;
  const erasedBelow = records.some((r) => r.rec.event === 'erased' && r.line !== 1);
  return {
    file, exists: true, bytes: Buffer.byteLength(raw, 'utf8'), records: records.length,
    forRoot: realRoot === null ? 0 : records.filter((r) => r.rec.root === realRoot).length,
    unknownOutcomes: openStarted(records), hasFragment, chainBroken: erasedBelow || firstChainBreak(raw) !== null,
  };
}

/**
 * The `started` records with no `outcome` of their `call_id` after them; an `erased` line on the first line closes all
 * (one below it breaks the chain and closes nothing).
 * @param {Array<{ line: number, rec: Record<string, unknown> }>} records
 */
function openStarted(records) {
  /** @type {Map<string, Record<string, unknown>>} */
  const open = new Map();
  for (const { line, rec } of records) {
    if (rec.event === 'erased' && line === 1) open.clear();
    else if (typeof rec.call_id !== 'string') continue;
    else if (rec.event === 'started') open.set(rec.call_id, rec);
    else if (rec.event === 'outcome') open.delete(rec.call_id);
  }
  return [...open.values()];
}

/**
 * Erase the local execution log under `run-log.lock`, replacing it with one dated line stating how many lines were
 * removed via random exclusive tmp file, fsync, atomic rename, and parent-dir fsync (X330).
 * @param {string} [configDir] @param {number} [timeLimit]
 */
export async function eraseRunLog(configDir = userConfigDir(), timeLimit = DEFAULT_LOCK_SECONDS) {
  const file = runLogPath(configDir);
  const lockFile = join(configDir, 'run-log.lock');
  mkdirSync(configDir, { recursive: true, mode: 0o700 });
  const held = await takeLock(lockFile, { timeLimit, held: auditLockRefusal });
  try {
    const raw = readLogNoFollow(file);
    let removed = 0;
    if (raw !== null) {
      const lines = raw.split('\n');
      if (lines[lines.length - 1] === '') lines.pop();
      removed = lines.length;
    }
    const line = `${JSON.stringify({ time: new Date().toISOString(), event: 'erased', removed, version: PROGRAM_VERSION, previous: null })}\n`;
    const tmp = `${file}.erase-${process.pid}-${randomBytes(8).toString('hex')}.tmp`;
    const fd = openSync(tmp, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | NOFOLLOW, 0o600);
    try {
      writeAll(fd, Buffer.from(line, 'utf8'));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, file);
    fsyncDir(configDir);
    return { file, removed };
  } finally {
    releaseLock(held);
  }
}
