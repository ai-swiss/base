// A lock file: made by exclusive creation (`wx`), held for the time of one short act, removed by the call that made
// it. Its content (opaque local origin, process, start time, a token) is diagnostic only: no machine name is written
// or exposed, nothing reads a process to decide anything, and no lock is ever taken over. A call that finds the file
// announces immediately why it waits and retries on a monotonic clock for `lock_time_limit` seconds, then is refused
// with R05 `busy`, argument the file and what it holds, whose hint says how to remove it once no session writes; the
// audit lock, which lies in the user's configuration directory and not in the folder, is refused with R04 `not read`,
// the same argument, and a hint that names the server that writes the record. The same cause answers git's `index.lock`
// and the `.lock` of a ref (CONCEPTION 4.2, addendum of 3 December, item 4; X123).

import { closeSync, constants as fsConstants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { readRegularUtf8, unlinkRetryingBlocked } from './fsport.mjs';
import { refusalWithHint } from './envelope.mjs';
import { otherFile } from './file-identity.mjs';
import { parseStrictJson } from './safe-json.mjs';

/** The largest number of seconds a duration key may hold: the waits are timers, and a timer takes at most 2^31 - 1 ms. */
export const MAX_TIME_LIMIT_SECONDS = Math.floor((2 ** 31 - 1) / 1000);

const NOFOLLOW = fsConstants.O_NOFOLLOW ?? 0;
const FALLBACK_ORIGIN = randomBytes(16).toString('hex');

/** Monotonic milliseconds: unaffected by wall-clock adjustments (X123). */
function monotonicNowMs() {
  return Number(process.hrtime.bigint() / 1_000_000n);
}

/** Opaque local-machine identifier persisted in the user's config directory (aligned on `userConfigDir`). */
function localOriginId() {
  let dir;
  if (process.platform === 'win32' && process.env.APPDATA && isAbsolute(process.env.APPDATA)) dir = join(process.env.APPDATA, 'base');
  else if (process.env.XDG_CONFIG_HOME && isAbsolute(process.env.XDG_CONFIG_HOME)) dir = join(process.env.XDG_CONFIG_HOME, 'base');
  else {
    const home = process.env.HOME && isAbsolute(process.env.HOME) ? process.env.HOME : homedir();
    dir = join(home, '.config', 'base');
  }
  const file = join(dir, 'machine-id');
  try {
    const existing = readFileSync(file, 'utf8').trim();
    if (/^[0-9a-f]{32}$/.test(existing)) return existing;
  } catch { /* create on first use */ }
  const id = randomBytes(16).toString('hex');
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const fd = openSync(file, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | NOFOLLOW, 0o600);
    try { writeSync(fd, `${id}\n`); } finally { closeSync(fd); }
    return id;
  } catch {
    try {
      const raced = readFileSync(file, 'utf8').trim();
      if (/^[0-9a-f]{32}$/.test(raced)) return raced;
    } catch { /* fall back to per-process opaque id */ }
    return FALLBACK_ORIGIN;
  }
}

/**
 * The diagnostic text of a lock taken by this process; `call` names what holds it (`run <tool>`), where given.
 * @param {string} token @param {string | null} [call]
 */
function lockText(token, call = null) {
  return `${JSON.stringify({ origin: localOriginId(), process: process.pid, start: new Date().toISOString(), token, ...(call ? { call } : {}) })}\n`;
}

/** Strip any `host` field from JSON lock text so no machine name is ever leaked in refusals. @param {string} text */
function sanitizeLockText(text) {
  try {
    const parsed = parseStrictJson(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const rest = Object.fromEntries(Object.entries(parsed).filter(([k]) => k !== 'host'));
      return JSON.stringify(rest);
    }
  } catch { /* non-JSON lock content */ }
  return text;
}

/** The first line of a lock file, for the refusal (I.3.6): the lock of a keep holds a whole manifest, which no refusal prints. An unreadable file is said so, never guessed. */
function lockContent(file) {
  try {
    const text = readRegularUtf8(file).trim().split('\n')[0].trim();
    return text === '' ? '(empty: its maker stopped before writing it)' : sanitizeLockText(text);
  } catch {
    return '(unreadable)';
  }
}

/**
 * Describe why a call waits on a standing lock without leaking any machine name (X123):
 * if the lock carries this machine's opaque origin, name pid and start time; otherwise say held elsewhere.
 * @param {string} file @param {string} shownAs @param {number} timeLimit
 */
function describeLockWait(file, shownAs, timeLimit) {
  let who = 'held elsewhere';
  try {
    const parsed = parseStrictJson(readFileSync(file, 'utf8').trim());
    if (parsed && typeof parsed === 'object' && parsed.origin === localOriginId()) {
      const pid = parsed.process ?? '?';
      const since = typeof parsed.start === 'string' ? parsed.start : 'unknown time';
      who = `held on this machine by pid ${pid} since ${since}`;
    }
  } catch { /* unreadable or non-JSON lock: report held elsewhere */ }
  return `waiting: lock ${shownAs} ${who}; waiting up to ${timeLimit}s (lock_time_limit); do not start a second call.\n`;
}

/** Default wait sink: flush directly to stderr without buffering. @param {string} line */
function writeWaitStderr(line) {
  try {
    writeSync(2, line);
  } catch { /* stderr closed */ }
}

/** The refusal of a lock that stands: R05 `busy`, argument the file and its content, with the hint of its removal. */
export function busyRefusal(file, shownAs = file) {
  return refusalWithHint('R05', 'busy', `${shownAs} ${lockContent(file)}`, 'hint busy', { file: shownAs });
}

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

/**
 * The calls that write a lock file once it is made, and the two that read its status in bigint form, whose identity
 * file-identity.mjs reads. `windows` chooses the retry of its removal. A test names other calls to inject a fault or a
 * file number above 2^53; nothing else does.
 * @typedef {import('./file-identity.mjs').FileStatus} FileStatus
 * @typedef {{ write: (fd: number, text: string) => void, close: (fd: number) => void, unlinkOnce: (abs: string) => void, fileStatus?: (fd: number) => FileStatus, nameStatus?: (abs: string) => FileStatus & { isFile: () => boolean }, windows?: boolean }} LockIo
 */
/** @type {LockIo} */
const LOCK_IO = { write: (fd, text) => { writeSync(fd, text); }, close: closeSync, unlinkOnce: unlinkSync };
/** The status of an open file, in bigint form. @param {number} fd */
const wholeFileStatus = (fd) => fstatSync(fd, { bigint: true });
/** The status of what a name opens, in bigint form. @param {string} abs */
const wholeNameStatus = (abs) => lstatSync(abs, { bigint: true });

/**
 * Remove a lock this call made and could not finish, with the bounded retry of the other unlinks, then throw the
 * error that stopped it, which stays the error reported: a close that also fails, or a lock that still stands after
 * the retry, is named on that error (`closeFault`, `lockLeft`) and never replaces it.
 * @param {number | null} fd the descriptor still open, or null once a close was tried @param {string} file
 * @param {LockIo} io @param {any} cause
 * @returns {never}
 */
function dropMadeLock(fd, file, io, cause) {
  if (fd !== null) {
    try {
      io.close(fd);
    } catch (err) {
      cause.closeFault = /** @type {any} */ (err).code ?? String(err);
    }
  }
  const removed = unlinkRetryingBlocked(file, { unlinkOnce: io.unlinkOnce, windows: io.windows });
  if (removed !== 'ok' && removed !== 'ENOENT') cause.lockLeft = { file, code: removed };
  throw cause;
}

/**
 * One attempt at the lock: `{ held }` with the handle, or `{ held: null }` when the file stands. Any other failure
 * (no such folder, no permission) is thrown to the caller, which knows what it was about to write. A lock this call
 * made and could not write, read back or close is no lock of a live call: it goes before the error does.
 * @param {string} file @param {{ content?: string | null, call?: string | null, io?: LockIo }} [opts]
 */
function tryLock(file, { content = null, call = null, io = LOCK_IO } = {}) {
  const token = randomBytes(16).toString('hex');
  let fd;
  try {
    fd = openSync(file, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | NOFOLLOW, 0o600);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'EEXIST') return { held: null };
    throw err;
  }
  let status;
  try {
    io.write(fd, content ?? lockText(token, call));
    status = (io.fileStatus ?? wholeFileStatus)(fd);
  } catch (err) {
    dropMadeLock(fd, file, io, err);
  }
  try {
    io.close(fd);
  } catch (err) {
    dropMadeLock(null, file, io, err);
  }
  return { held: { file, status, token } };
}

/** The monotonic deadline of a wait of `seconds`, refused above the largest timer the runtime keeps. */
function deadlineOf(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > MAX_TIME_LIMIT_SECONDS) {
    throw new RangeError(`lock_time_limit must be a whole number of seconds from 0 to ${MAX_TIME_LIMIT_SECONDS}, got ${seconds}`);
  }
  return monotonicNowMs() + seconds * 1000;
}

/** Emit the immediate wait notice and optional progress notification once when contention is first observed. @param {string} file @param {string} shownAs @param {number} timeLimit @param {any} onWait @param {any} onProgress */
function announceWait(file, shownAs, timeLimit, onWait, onProgress) {
  const line = describeLockWait(file, shownAs, timeLimit);
  if (onWait) onWait(line);
  if (onProgress) onProgress({ progress: 0, total: timeLimit, message: line.trim() });
}

/**
 * Shared monotonic retry loop for lock acquisition and lock-clearing waits.
 * @template T
 * @param {{ file: string, timeLimit: number, shownAs: string, refuse: (f: string, s: string) => Error,
 *   onWait: ((line: string) => void) | null, onProgress: ((p: { progress: number, total: number, message: string }) => void) | null,
 *   step: () => T | null }} opts
 * @returns {Promise<T>}
 */
async function waitLoop({ file, timeLimit, shownAs, refuse, onWait, onProgress, step }) {
  const deadline = deadlineOf(timeLimit);
  let announced = false;
  for (;;) {
    const done = step();
    if (done !== null) return done;
    if (!announced) {
      announced = true;
      announceWait(file, shownAs, timeLimit, onWait, onProgress);
    }
    const remaining = deadline - monotonicNowMs();
    if (remaining <= 0) throw refuse(file, shownAs);
    await sleep(Math.min(50, remaining));
  }
}

/**
 * The refusal of the audit lock that stands: R04 `not read`, argument the lock and its content (CONCEPTION 6.4), with
 * the hint of its removal, which speaks of the server that writes the record and not of the folder. The audit record is no state of the folder, so its lock is no `busy` of the agreed state.
 */
export function auditLockRefusal(file, shownAs = file) {
  return refusalWithHint('R04', 'not read', `${shownAs} ${lockContent(file)}`, 'hint busy audit', { file: shownAs });
}

/**
 * Take a lock, waiting at most `timeLimit` seconds on a monotonic clock for a holder to remove it; then the refusal
 * `held` makes, R05 `busy` unless the caller names another.
 * @param {string} file
 * @param {{ timeLimit: number, shownAs?: string, held?: (f: string, s?: string) => Error, call?: string | null, onWait?: ((line: string) => void) | null, onProgress?: ((p: any) => void) | null, io?: LockIo }} opts
 */
export async function takeLock(file, { timeLimit, shownAs = file, held: refuse = busyRefusal, call = null, onWait = writeWaitStderr, onProgress = null, io = LOCK_IO } = /** @type {any} */ ({})) {
  return waitLoop({ file, timeLimit, shownAs, refuse, onWait, onProgress, step: () => tryLock(file, { call, io }).held });
}

/**
 * Wait, without holding the program, while a lock file stands: `timeLimit` seconds at most on a monotonic clock,
 * then the refusal `held` makes (R05 `busy` with what the file holds).
 * @param {string} file
 * @param {{ timeLimit: number, shownAs?: string, held?: (f: string, s?: string) => Error, onWait?: ((line: string) => void) | null, onProgress?: ((p: any) => void) | null }} opts
 */
export async function waitWhileStands(file, { timeLimit, shownAs = file, held: refuse = busyRefusal, onWait = writeWaitStderr, onProgress = null } = /** @type {any} */ ({})) {
  await waitLoop({ file, timeLimit, shownAs, refuse, onWait, onProgress, step: () => (existsSync(file) ? null : true) });
}

/**
 * Give a lock back: the file is removed only while it is still the one this call made, by its identity (otherFile:
 * volume and whole file number, as a 64-bit index of NTFS does not survive a JavaScript number) and by the token this
 * call wrote in it (a volume that numbers every file 0 proves nothing by the number). A lock that a person removed by
 * hand and another call took since is left to that call.
 * @param {{ file: string, status: FileStatus, token: string } | null | undefined} held @param {LockIo} [io]
 */
export function releaseLock(held, io = LOCK_IO) {
  if (!held) return;
  try {
    const st = (io.nameStatus ?? wholeNameStatus)(held.file);
    if (!st.isFile() || otherFile(st, held.status)) return;
    if (lockTokenOf(readFileSync(held.file, 'utf8')) !== held.token) return;
    unlinkSync(held.file);
  } catch { /* already gone: a person removed it, which the hint of `busy` allows once no session writes */ }
}

/** The token a lock file of this program holds on its first line, or null for any other text. @param {string} text */
function lockTokenOf(text) {
  try {
    const parsed = parseStrictJson(text.trim().split('\n')[0]);
    return parsed !== null && typeof parsed === 'object' && typeof parsed.token === 'string' ? parsed.token : null;
  } catch {
    return null;
  }
}
