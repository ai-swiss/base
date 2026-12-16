// The new folder on the disk (program 9.1): written whole or not at all, below a staging folder beside it that is
// renamed at the end. Each file and each folder of it reaches the disk before the rename, so a power cut after the
// rename finds the new folder whole; the folders above it are flushed after the rename. What the disk could not
// flush is said in the answer (`not_flushed`), never passed over, and never makes a written folder read as unwritten.

import { closeSync, constants, existsSync, fsyncSync, mkdirSync, openSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { RefusalError, refusalWithHint } from '../core/envelope.mjs';
import { cmpBytes } from '../core/order.mjs';
import { confine } from '../core/paths.mjs';
import { stagingFolder } from './folder.mjs';
import { said } from './sentences.mjs';
import { Refusal } from './words.mjs';

const WINDOWS = process.platform === 'win32';
const NOFOLLOW = constants.O_NOFOLLOW ?? 0;
// What a file system that cannot flush a folder answers (several network and FUSE mounts): the folder is named as not
// flushed and the write goes on. Any other failure of a flush before the rename is a failure of the write.
const UNFLUSHABLE = new Set(['EINVAL', 'ENOTSUP', 'EISDIR', 'EPERM', 'EACCES']);

/**
 * Writes `buf` to a new file and flushes it through the same write descriptor (as Windows FlushFileBuffers requires),
 * refusing existing files and links. A failure is thrown.
 * @param {string} abs @param {Buffer} buf
 */
function writeAndFlush(abs, buf) {
  const fd = openSync(abs, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | NOFOLLOW);
  try {
    writeFileSync(fd, buf);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/**
 * A folder flushed: null once done, or the code of a disk that cannot flush a folder. The runtime flushes no folder on
 * Windows, a limit of the platform stated once in program 9.1, as core/fsport.mjs does: none is named there. Any other
 * failure is thrown.
 * @param {string} abs @returns {string | null}
 */
function flushFolder(abs) {
  if (WINDOWS) return null;
  let fd;
  try {
    fd = openSync(abs, constants.O_RDONLY | NOFOLLOW);
  } catch (/** @type {any} */ err) {
    if (UNFLUSHABLE.has(err?.code)) return err.code;
    throw err;
  }
  try {
    fsyncSync(fd);
    return null;
  } catch (/** @type {any} */ err) {
    if (UNFLUSHABLE.has(err?.code)) return err.code;
    throw err;
  } finally {
    closeSync(fd);
  }
}

/**
 * The folders from `from` up to `top`, both included, each once, deepest first; `from` lies at or below `top`.
 * @param {string} from @param {string} top @param {Set<string>} into
 */
function foldersUp(from, top, into) {
  for (let d = from; ; d = dirname(d)) {
    into.add(d);
    if (d === top || dirname(d) === d) return;
  }
}

/** A path relative to `base` as the call names it, normalized with `/` (handles `..` above `base` and trailing `/`). */
const named = (/** @type {string} */ base, /** @type {string} */ name, /** @type {string} */ abs) =>
  join(name, relative(base, abs)).split(sep).join('/');

/**
 * The folders this call made above the new folder, removed again when nothing was written, from the deepest up to the
 * first one made; one that is not empty is left, since another call may be writing there.
 * @param {string} outAbs @param {string | undefined} madeAbove
 */
function removeMadeAbove(outAbs, madeAbove) {
  if (madeAbove === undefined) return;
  const made = new Set();
  foldersUp(dirname(outAbs), madeAbove, made);
  for (const d of made) {
    try {
      rmdirSync(d);
    } catch {
      return;
    }
  }
}

/**
 * The new folder, written whole or not at all: every file below the staging folder (stagingFolder of folder.mjs),
 * each flushed as it is written, then every folder from the deepest up to the staging folder, then the rename, then
 * the folders above the new folder, up to the first one this call made. Each path is kept below the staging folder by
 * confine of core/paths.mjs, and no file is written twice. A failure before the rename removes the staging folder and
 * the folders made above it, so a second call finds nothing in its way, and is refused R04 `not read` with the hint
 * `not written`; a staging folder that cannot be removed is named, with a hint that says to remove it. A process
 * stopped before the rename leaves the staging folder, which the next call names (R01 `work left`). After the rename
 * the new folder is written whatever its flush answers.
 * @param {string} outAbs @param {string} outArg @param {Map<string, Buffer>} outputFiles
 * @returns {Array<[string, string]>} each folder the disk did not flush, as the call names it, with the code it gave
 */
export function writeNewFolder(outAbs, outArg, outputFiles) {
  const staging = stagingFolder(outAbs);
  /** @type {string | undefined} */
  let madeAbove;
  let made = false;
  /** @type {Array<[string, string]>} */
  let notFlushed;
  try {
    madeAbove = mkdirSync(dirname(outAbs), { recursive: true });
    mkdirSync(staging);
    made = true;
    notFlushed = writeStaged(staging, outArg, outputFiles);
    // The new folder did not exist when the call began; one that appeared since is not replaced.
    if (existsSync(outAbs)) throw new Refusal('R01', 'exists', outArg);
    renameSync(staging, outAbs);
  } catch (/** @type {any} */ failure) {
    throw undone(failure, made ? staging : null, outAbs, outArg, madeAbove);
  }
  return [...notFlushed, ...flushAbove(outAbs, outArg, madeAbove)];
}

/**
 * Every file below the staging folder, each flushed as it is written, then every folder from the deepest up to the
 * staging folder. Returns each folder the disk could not flush, named as it will stand in the new folder.
 * @param {string} staging @param {string} outArg @param {Map<string, Buffer>} outputFiles
 * @returns {Array<[string, string]>}
 */
function writeStaged(staging, outArg, outputFiles) {
  /** @type {Set<string>} */
  const folders = new Set([staging]);
  for (const [rel, buf] of [...outputFiles.entries()].sort((a, b) => cmpBytes(a[0], b[0]))) {
    const abs = confine(staging, rel, { noLinks: true });
    mkdirSync(dirname(abs), { recursive: true });
    writeAndFlush(abs, buf);
    foldersUp(dirname(abs), staging, folders);
  }
  /** @type {Array<[string, string]>} */
  const notFlushed = [];
  for (const d of [...folders].sort((a, b) => b.length - a.length)) {
    const code = flushFolder(d);
    if (code !== null) notFlushed.push([named(staging, outArg, d), code]);
  }
  return notFlushed;
}

/**
 * The refusal of a write that failed before the rename, once its work is removed: the staging folder (or the refusal
 * that names it, when it cannot be removed) and the empty folders made above it.
 * @param {any} failure @param {string | null} staging @param {string} outAbs @param {string} outArg
 * @param {string | undefined} madeAbove
 */
function undone(failure, staging, outAbs, outArg, madeAbove) {
  if (staging !== null) {
    try {
      rmSync(staging, { recursive: true, force: true });
    } catch {
      return new Refusal('R04', 'not read', staging, said('hint partial folder', { folder: staging }));
    }
  }
  removeMadeAbove(outAbs, madeAbove);
  if (failure instanceof RefusalError) return failure;
  if (typeof failure?.syscall === 'string') return refusalWithHint('R04', 'not read', outArg, 'hint not written');
  return failure;
}

/**
 * After the rename the new folder is written: the folders above it, up to the first one the call made, are flushed,
 * and each the disk did not flush is named with its code, never a refusal.
 * @param {string} outAbs @param {string} outArg @param {string | undefined} madeAbove
 * @returns {Array<[string, string]>}
 */
function flushAbove(outAbs, outArg, madeAbove) {
  /** @type {Set<string>} */
  const above = new Set();
  foldersUp(dirname(outAbs), madeAbove === undefined ? dirname(outAbs) : dirname(madeAbove), above);
  /** @type {Array<[string, string]>} */
  const notFlushed = [];
  for (const d of above) {
    let code;
    try {
      code = flushFolder(d);
    } catch (/** @type {any} */ err) {
      code = typeof err?.code === 'string' ? err.code : 'unknown';
    }
    if (code !== null) notFlushed.push([named(dirname(outAbs), dirname(outArg), d), code]);
  }
  return notFlushed;
}
