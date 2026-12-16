// A text that waits for a yes under `.proposed/` at the root (Part 1, I.5.7, Where a proposal waits; I.6.5, the return
// of files after a tool): one routine writes it, for `change`, `start` and that return.

import { randomBytes } from 'node:crypto';
import { closeSync, constants as C, fsyncSync, lstatSync, mkdirSync, openSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { renameMade } from './fsport.mjs';
import { realPath } from './paths.mjs';

/** The folder where a proposal waits, at the root: no state holds it. */
export const PROPOSED = '.proposed';

const WINDOWS = process.platform === 'win32';
// Where the platform has no O_NOFOLLOW the temporary file is still created exclusively under a name never used.
const NOFOLLOW = C.O_NOFOLLOW ?? 0;

/** @typedef {{ reason: string, at: string | null }} NotWaiting */

/**
 * Why a component of `.proposed/` may not hold a waiting text, or null: a link or anything but a folder (`link on the
 * path`), or a folder that someone who cannot write the root could write (`unsafe kept state`): owned by another
 * than the root folder's owner, this user or the administrator, or with a write bit for a group or for others that
 * the root folder lacks. Where the platform gives neither owner nor mode bits, only the kind is tested.
 * @param {string} at @param {import('node:fs').Stats} rootSt
 * @returns {string | null}
 */
function unsafeComponent(at, rootSt) {
  const st = lstatSync(at);
  if (!st.isDirectory()) return 'link on the path';
  if (WINDOWS) return null;
  const me = process.getuid?.() ?? -1;
  if (st.uid !== rootSt.uid && st.uid !== me && st.uid !== 0) return 'unsafe kept state';
  if ((st.mode & ~rootSt.mode & 0o022) !== 0) return 'unsafe kept state';
  return null;
}

/**
 * Where a text just renamed into place lies: null under `.proposed/` of the root. A folder swapped for a link between
 * the tests and the rename puts the file elsewhere, which is said, not hidden. Where the real paths cannot be read,
 * the place is not verified: the text this call placed is removed again by the name it was placed by, so that no
 * text waits that was not verified, and the system's code is the reason.
 * @param {string} root @param {string} target
 * @returns {NotWaiting | null}
 */
function placedInside(root, target) {
  let real;
  try {
    real = relative(realPath(root), realPath(target));
  } catch (err) {
    try {
      unlinkSync(target);
    } catch { /* the reason below says the text is not verified; one left stands as any text under `.proposed/` */ }
    return { reason: /** @type {any} */ (err).code ?? 'not written', at: target };
  }
  if (real.startsWith('..') || real.split(sep)[0] !== PROPOSED) return { reason: 'link on the path', at: target };
  return null;
}

/**
 * Write `.proposed/<rel>` with `bytes`, and `.proposed/.gitignore` holding `*` where the folder lacks one: every
 * existing component is tested (`unsafeComponent`), the missing ones are made; the bytes go to a temporary file of a
 * name never used, made exclusively without following a link, flushed, then renamed into place; the real path of the
 * file placed must lie under the real path of the root. Returns null where the text waits, else why it does not: the
 * reason and the component it names, or the code the system answered.
 * @param {string} root @param {string} rel @param {Buffer} bytes
 * @returns {NotWaiting | null}
 */
export function writeWaiting(root, rel, bytes) {
  let rootSt;
  try {
    rootSt = statSync(root);
  } catch (err) {
    return { reason: /** @type {any} */ (err).code ?? 'not written', at: root };
  }
  let at = root;
  for (const seg of [PROPOSED, ...rel.split('/').slice(0, -1)]) {
    at = join(at, seg);
    try {
      const unsafe = unsafeComponent(at, rootSt);
      if (unsafe) return { reason: unsafe, at };
    } catch (err) {
      if (/** @type {any} */ (err).code !== 'ENOENT') return { reason: /** @type {any} */ (err).code ?? 'not written', at };
    }
  }
  const target = join(root, PROPOSED, rel);
  const tmp = `${target}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  let made = false;
  try {
    mkdirSync(dirname(target), { recursive: true });
    try {
      writeFileSync(join(root, PROPOSED, '.gitignore'), '*\n', { flag: 'wx' });
    } catch (err) {
      if (/** @type {any} */ (err).code !== 'EEXIST') throw err;
    }
    const fd = openSync(tmp, C.O_WRONLY | C.O_CREAT | C.O_EXCL | NOFOLLOW, 0o666);
    made = true;
    try {
      let off = 0;
      while (off < bytes.length) off += writeSync(fd, bytes, off, bytes.length - off);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameMade(tmp, target, bytes);
    made = false;
    return placedInside(root, target);
  } catch (err) {
    return { reason: /** @type {any} */ (err).code ?? 'not written', at: target };
  } finally {
    if (made) {
      try {
        unlinkSync(tmp);
      } catch { /* the rename took it, or it was never written whole */ }
    }
  }
}
