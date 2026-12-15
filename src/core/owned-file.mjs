// Reading a file of a person (X233): opened without following a symbolic link or blocking on a FIFO, with the file
// opened proven to be the one its name opens, and on POSIX with its owner and that of its folders checked.

import { closeSync, constants as fsConstants, fstatSync, lstatSync, openSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { RefusalError } from './envelope.mjs';
import { sameFile } from './file-identity.mjs';
import { realPath } from './paths.mjs';

const NOFOLLOW = fsConstants.O_NOFOLLOW ?? 0;
const NONBLOCK = fsConstants.O_NONBLOCK ?? 0;

/**
 * True when a POSIX stat entry is owned by this user or root and not writable by group or others
 * (a directory with its sticky bit set, such as `/tmp`, passes). The status may be in bigint form.
 * @param {import('node:fs').Stats | import('node:fs').BigIntStats} st @param {number} me @param {boolean} isDir
 */
function safeMode(st, me, isDir) {
  const [uid, mode] = [Number(st.uid), Number(st.mode)];
  const owner = uid === me || uid === 0;
  const sticky = isDir && (mode & 0o1000) !== 0;
  const otherWrite = (mode & 0o022) !== 0 && !sticky;
  return owner && !otherWrite;
}

/** @param {string} dir @param {number} me */
function unsafeLexicalAncestors(dir, me) {
  for (let d = resolve(dir); ; d = dirname(d)) {
    const st = lstatSync(d);
    const ok = st.isSymbolicLink() ? (st.uid === me || st.uid === 0) : (st.isDirectory() && safeMode(st, me, true));
    if (!ok) return d;
    if (dirname(d) === d) return null;
  }
}

/** @param {string} realDir @param {number} me */
function unsafeRealAncestors(realDir, me) {
  for (let d = realDir; ; d = dirname(d)) {
    const st = lstatSync(d);
    if (!st.isDirectory() || !safeMode(st, me, true)) return d;
    if (dirname(d) === d) return null;
  }
}

/**
 * First unsafe ancestor directory of `dir` on POSIX (checking both lexical components and resolved realpath
 * ancestors), or null. On Windows ownership/POSIX modes are not checked.
 * @param {string} dir
 */
function unsafeDirAncestor(dir) {
  if (process.platform === 'win32' || typeof process.getuid !== 'function') return null;
  const me = process.getuid();
  const lex = unsafeLexicalAncestors(dir, me);
  if (lex !== null) return lex;
  return unsafeRealAncestors(realPath(dir), me);
}

/**
 * Check existing ancestor directories of a file path that may not exist yet (e.g. CLI allowances before first write).
 * @param {string} filePath @param {string} where @param {string} [code]
 */
export function assertExistingAncestorsSafe(filePath, where, code = 'R07') {
  if (process.platform === 'win32' || typeof process.getuid !== 'function') return;
  try {
    let p = dirname(resolve(filePath));
    for (;;) {
      try {
        lstatSync(p);
        break;
      } catch (err) {
        if (/** @type {NodeJS.ErrnoException} */ (err)?.code !== 'ENOENT') throw err;
        const up = dirname(p);
        if (up === p) break;
        p = up;
      }
    }
    if (unsafeDirAncestor(p) !== null) throw new Error('unsafe ancestor');
  } catch {
    throw new RefusalError(code, code === 'R07' ? 'file not read' : 'not read', where);
  }
}

/**
 * Open and read a regular file's bytes without following symlinks or blocking on FIFOs, verifying file identity
 * against the resolved parent and ownership/non-group/world-writability of file and ancestors on POSIX.
 * @param {string} abs @param {string} where @param {string} [code]
 */
export function readOwnedBytesNoFollow(abs, where, code = 'R07') {
  let fd = -1;
  try {
    fd = openSync(abs, fsConstants.O_RDONLY | NOFOLLOW | NONBLOCK);
    const st = fstatSync(fd, { bigint: true });
    if (!st.isFile()) throw new Error('not a file');
    const parentDir = dirname(abs);
    const realParent = realPath(parentDir);
    const expected = lstatSync(join(realParent, basename(abs)), { bigint: true });
    if (expected.isSymbolicLink() || !sameFile(expected, st)) throw new Error('path changed');
    if (process.platform !== 'win32' && typeof process.getuid === 'function') {
      if (!safeMode(st, process.getuid(), false)) throw new Error('unsafe file mode');
      if (unsafeDirAncestor(parentDir) !== null) throw new Error('unsafe ancestor');
    }
    return readFileSync(fd);
  } catch {
    throw new RefusalError(code, code === 'R07' ? 'file not read' : 'not read', where);
  } finally {
    // The file was opened to be read alone: a close that fails loses nothing, and the bytes read or the refusal stand.
    if (fd !== -1) {
      try { closeSync(fd); } catch { /* see above */ }
    }
  }
}

/**
 * Open and read a regular UTF-8 file without following symlinks, verifying ownership and non-group/world-writability
 * of the file and every parent directory on POSIX.
 * @param {string} abs @param {string} where @param {string} [code]
 */
export function readOwnedFileNoFollow(abs, where, code = 'R07') {
  return readOwnedBytesNoFollow(abs, where, code).toString('utf8');
}
