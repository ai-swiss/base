// The folder a tool of a writing level works in: the root itself, or a copy of it made for the call, so that the tool
// never writes the folder while it runs; what it wrote in the copy comes back through the one return of wrote.mjs.

import { constants, cpSync, lstatSync, readlinkSync, symlinkSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { resolveRealpath } from './paths.mjs';

/** Whether a tool of a writing level runs in a copy of the folder instead of in it: the one switch between the forms. */
export const RUN_IN_COPY = false;

/**
 * A copy of the root at `dest`: each file cloned where the volume can (copy on write) and copied elsewhere, times
 * kept so that git reads the same index, links copied as links. A link whose target lies in the root is made to point
 * at the same place in the copy, so that no write of the tool goes through it into the folder. Returns null, or the
 * path that could not be copied (a pipe or a socket among them).
 * @param {string} root the real path of the root @param {string} dest a path that does not exist yet
 * @returns {string | null}
 */
export function copyFolder(root, dest) {
  const filter = (/** @type {string} */ src, /** @type {string} */ to) => {
    const st = lstatSync(src);
    // A pipe or a socket has no bytes to copy, and its absence in the copy would read as a removal by the tool.
    if (!st.isFile() && !st.isDirectory() && !st.isSymbolicLink()) throw Object.assign(new Error(`${src}: no file, folder or link`), { path: src });
    if (!st.isSymbolicLink()) return true;
    const target = readlinkSync(src);
    const rel = inRoot(resolve(dirname(src), target), root);
    if (rel === null) return true;
    const inCopy = join(dest, rel);
    symlinkSync(isAbsolute(target) ? inCopy : relative(dirname(to), inCopy), to);
    return false;
  };
  try {
    cpSync(root, dest, { recursive: true, mode: constants.COPYFILE_FICLONE, verbatimSymlinks: true, preserveTimestamps: true, errorOnExist: true, force: false, filter });
    return null;
  } catch (err) {
    return /** @type {any} */ (err).path ?? root;
  }
}

/**
 * Where a link's target lies in the root, as a path relative to it, once every link is resolved; null where it lies
 * outside, or cannot be resolved, so that such a link is copied as written.
 * @param {string} at @param {string} root
 */
function inRoot(at, root) {
  let real;
  try {
    real = resolveRealpath(at);
  } catch {
    return null;
  }
  const rel = relative(root, real);
  return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? null : rel;
}
