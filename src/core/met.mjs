// The user record `met.jsonl` (CONCEPTION 4.2), beside the allowance file in the user's configuration directory: one
// line per root this user has met, `{"root": <real path>, "date": <date>}` with `"manifest": <sha256>` in the plain
// binding and, under git, `"first"`, the sorted root commits of the history. In a shallow clone the line holds the
// real path alone.
//
// The record is written by temporary file, sync and rename, once the digest of the file read is found again just
// before the rename; where it is not, another call wrote meanwhile, and the file is read again and the write made on
// what it holds (I.3.8). The line is written after an agreement, so nothing here refuses: a record that cannot be
// written is thrown to the port, which leaves the agreement as it stands and says so in a remark. A line lost
// between the compare and the rename is asked for again (`first meeting`), never granted.

import { randomBytes } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, unlinkSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readRegularBytes, renameMade } from './fsport.mjs';
import { userConfigDir } from './config.mjs';
import { RefusalError } from './envelope.mjs';
import { sha256Hex } from './hash.mjs';
import { resolveRealpath } from './paths.mjs';
import { cmpBytes } from './order.mjs';
import { parseStrictJson } from './safe-json.mjs';

/** The path of the user record. */
export function metFile(env = process.env) {
  return join(userConfigDir(env), 'met.jsonl');
}

/** The bytes of a record file and their digest; a file that is not there reads as empty, digest `absent`. */
export function readRecordFile(file) {
  try {
    const bytes = readRegularBytes(file);
    return { bytes, digest: sha256Hex(bytes) };
  } catch (err) {
    if (err.code === 'ENOENT') return { bytes: Buffer.alloc(0), digest: 'absent' };
    throw new RefusalError('R04', 'not read', file);
  }
}

/** The lines of a record file that are JSON objects; a line that is not is kept as it is, never dropped. */
function recordLines(bytes) {
  return bytes.toString('utf8').split('\n').filter((l) => l !== '').map((raw) => {
    try {
      const v = parseStrictJson(raw);
      return { raw, value: v && typeof v === 'object' && !Array.isArray(v) ? v : null };
    } catch {
      return { raw, value: null };
    }
  });
}

/** The codes of a rename another program blocks for a while (Windows answers a file held open so); elsewhere none. */
const BLOCKED = new Set(process.platform === 'win32' ? ['EBUSY', 'EPERM', 'EACCES'] : []);
/** How many times, and how many milliseconds apart, a blocked rename of the record is tried again. */
const RENAME_TRIES = 10;
const RENAME_PAUSE_MS = 50;

/** Rename, trying again while another program holds the target open; any other failure is thrown at once. */
function renameBlocked(/** @type {string} */ from, /** @type {string} */ to) {
  for (let n = 1; ; n++) {
    try {
      renameSync(from, to);
      return;
    } catch (err) {
      if (!BLOCKED.has(/** @type {any} */ (err).code) || n >= RENAME_TRIES) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RENAME_PAUSE_MS);
    }
  }
}

/**
 * Sync the folder of a record once its file was renamed in place: true when the folder was synced (or on Windows,
 * which flushes no folder), false when it could not be opened or synced. The write is made either way (I.5.8 (iv)).
 */
function syncFolderOf(/** @type {string} */ file) {
  if (process.platform === 'win32') return true;
  let dfd;
  try {
    dfd = openSync(dirname(file), 'r');
    fsyncSync(dfd);
    return true;
  } catch {
    return false;
  } finally {
    if (dfd !== undefined) {
      try {
        closeSync(dfd);
      } catch { /* the folder was opened read-only: a failed close loses nothing written */ }
    }
  }
}

/**
 * Write a record file whose content read at the start of the call had `startDigest`: temporary file, sync, compare,
 * rename, sync of the folder. A file changed meanwhile is R05 `changed since shown`, argument the file. The temporary
 * file is removed on every way out but the rename, so a failed write leaves nothing beside the record. Once the file is
 * renamed in place nothing is thrown: the return says whether its folder was synced, so that a caller reports a write
 * made whose durability is not confirmed (`kept state not verified: sync`, I.5.8 (iv)), never a refusal.
 * @param {string} file @param {string} startDigest @param {string} text
 * @returns {boolean} whether the folder of the file was synced after the rename
 */
export function rewriteRecordFile(file, startDigest, text) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  const fd = openSync(tmp, 'wx', 0o600);
  const b = Buffer.from(text, 'utf8');
  let placed = false;
  try {
    try {
      let off = 0;
      while (off < b.length) off += writeSync(fd, b, off, b.length - off);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (readRecordFile(file).digest !== startDigest) throw new RefusalError('R05', 'changed since shown', file);
    renameMade(tmp, file, b, renameBlocked);
    placed = true;
  } finally {
    if (!placed) {
      try {
        unlinkSync(tmp);
      } catch { /* best-effort cleanup: never mask the refusal or write error */ }
    }
  }
  return syncFolderOf(file);
}

/** The line of the record for a root, built from what the keep recorded. */
function metLine(realRoot, rec, date = new Date().toISOString()) {
  if (rec.binding === 'git') return rec.shallow ? { root: realRoot, date } : { root: realRoot, date, first: [...rec.first].sort(cmpBytes) };
  if (rec.binding === 'plain') return { root: realRoot, date, manifest: rec.manifest };
  return { root: realRoot, date };
}

/** How many times the record is read again when another call wrote it between the read and the rename. */
const RECORD_TRIES = 20;

/** Canonical key for a root in the user record: `resolveRealpath` where resolvable, else as given. @param {string} p */
function canonRoot(p) {
  try { return resolveRealpath(p); } catch { return p; }
}

/**
 * Write the line of a root in the user record (replacing the line it had): read, compare at the rename, and on a
 * difference read again and write on what the file holds. `file` defaults to the record of the user's configuration
 * directory. Throws where the file cannot be read or written, or still moves after every try. Returns whether the
 * folder of the record was synced once the line was written (rewriteRecordFile).
 * @returns {boolean}
 */
export function recordMet(realRoot, rec, { file = metFile(), date } = {}) {
  const root = canonRoot(realRoot);
  for (let n = 0; ; n++) {
    const { bytes, digest } = readRecordFile(file);
    const kept = recordLines(bytes).filter((l) => !(l.value && l.value.root === root)).map((l) => l.raw);
    kept.push(JSON.stringify(metLine(root, rec, date)));
    try {
      return rewriteRecordFile(file, digest, `${kept.join('\n')}\n`);
    } catch (err) {
      if (!(err instanceof RefusalError) || err.refusalCause !== 'changed since shown' || n + 1 >= RECORD_TRIES) throw err;
    }
  }
}

/** The line this user's record holds for a root, or null. */
export function metLineOf(realRoot, { file = metFile() } = {}) {
  let bytes;
  try {
    bytes = readRecordFile(file).bytes;
  } catch {
    return null;
  }
  const target = canonRoot(realRoot);
  const found = recordLines(bytes).filter((l) => l.value && l.value.root === target);
  return found.length ? found[found.length - 1].value : null;
}

/**
 * Whether this user has met the root as it stands: a line for it, and under git one whose root commits are those of
 * the history (another repository cloned at a path already met is a first meeting). In a shallow clone the real path
 * alone decides.
 */
export function hasMet(realRoot, { binding, first = null, shallow = false }, opts = {}) {
  const line = metLineOf(realRoot, opts);
  if (!line) return false;
  if (binding !== 'git' || shallow) return true;
  return Array.isArray(line.first) && JSON.stringify([...line.first].sort(cmpBytes)) === JSON.stringify([...(first || [])].sort(cmpBytes));
}

/** Whether a `met.jsonl` record matches another root of the same chain or git root commits (X131). */
function recordMatchesChain(/** @type {any} */ value, /** @type {string} */ realRoot, /** @type {string} */ binding, /** @type {Set<string> | null} */ chainSet, /** @type {string | null} */ firstKey) {
  if (!value || typeof value.root !== 'string' || value.root === realRoot) return false;
  if (binding === 'plain') return Boolean(chainSet && typeof value.manifest === 'string' && chainSet.has(value.manifest));
  return Boolean(binding === 'git' && firstKey && Array.isArray(value.first) && JSON.stringify([...value.first].sort(cmpBytes)) === firstKey);
}

/**
 * First-meeting renamed/moved/restored path detection (X131): if `met.jsonl` holds a line for another root whose
 * recorded manifest lies in `chainIds` (plain binding) or whose root commits equal `first` (git binding), returns that
 * previous root path; else null.
 * @param {string} realRoot @param {{ binding: string, chainIds?: Iterable<string> | null, first?: string[] | null }} info @param {{ file?: string }} [opts]
 */
export function findMetByChain(realRoot, { binding, chainIds = null, first = null }, { file = metFile() } = {}) {
  let bytes;
  try { bytes = readRecordFile(file).bytes; } catch { return null; }
  const chainSet = chainIds ? new Set(chainIds) : null;
  const firstKey = binding === 'git' && Array.isArray(first) && first.length ? JSON.stringify([...first].sort(cmpBytes)) : null;
  let found = null;
  for (const { value } of recordLines(bytes)) {
    if (recordMatchesChain(value, realRoot, binding, chainSet, firstKey)) found = value.root;
  }
  return found;
}
