// Paths of the program: the face of a part, a skill file, the destination of a link, and the guards that keep a
// path the program writes or reads outside the state, or inside a root, after every symbolic link is resolved.

import { lstatSync, readlinkSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { RefusalError } from './envelope.mjs';
import { realPath, sameFile } from './file-identity.mjs';

export { realPath };

/** The face of a part: `AGENTS.md` at the root (`.`), `<address>/AGENTS.md` below it. */
export function facePath(address) {
  return address === '.' ? 'AGENTS.md' : `${address}/AGENTS.md`;
}

/** Whether a path of the state is a skill file. */
export function isSkillFile(path) {
  return path.endsWith('/SKILL.md') || path === 'SKILL.md';
}

/** A path written as the destination of a link: `%`, space, parentheses and angle brackets percent-encoded. */
export function destination(path) {
  return path.replace(/[% ()<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}

/** The path of a file relative to a folder (`.` or `''` for the root), both relative to the root. */
export function relativePath(fromDir, toPath) {
  const from = !fromDir || fromDir === '.' ? [] : fromDir.split('/');
  const to = toPath.split('/');
  let common = 0;
  while (common < from.length && common < to.length - 1 && from[common] === to[common]) common++;
  return [...new Array(from.length - common).fill('..'), ...to.slice(common)].join('/');
}

/** The refusal of a path that cannot be resolved or kept inside its root: R04 `not read`, with the path as given. */
const notConfined = (path) => new RefusalError('R04', 'not read', path);

/**
 * The real path of a path whose last segments may not exist yet: every symbolic link on the way is followed, a
 * link whose target is missing included, and what does not exist keeps its name below the real path of the nearest
 * entry that does. The real path is the one the disk stores, in the case the disk stores (`realPath()`), so
 * that two spellings of one folder on a volume that ignores case give one path. A guard that compares two paths
 * compares these, so that no link leads it past a root. A path that cannot be resolved (an entry that cannot be
 * read, a chain of links that does not end) is refused, R04 `not read`, never compared as written.
 */
export function resolveRealpath(p) {
  let current = resolve(p);
  for (let hops = 0; hops < 40; hops++) {
    const tail = [];
    let cur = current;
    let st;
    for (;;) {
      try {
        st = lstatSync(cur);
        break;
      } catch (err) {
        // Only a missing entry continues the walk up: any other failure leaves the path unknown.
        if (err?.code !== 'ENOENT' && err?.code !== 'ENOTDIR') throw notConfined(p);
        const parent = dirname(cur);
        if (parent === cur) throw notConfined(p);
        tail.unshift(basename(cur));
        cur = parent;
      }
    }
    if (st.isSymbolicLink()) {
      let target = null;
      try {
        target = realPath(cur);
      } catch (err) {
        if (err?.code !== 'ENOENT') throw notConfined(p);
      }
      if (target !== null) return tail.length ? join(target, ...tail) : target;
      // A link whose target is missing: its target, as written, takes its place, and the walk starts again.
      let linkTarget;
      try {
        linkTarget = readlinkSync(cur);
      } catch {
        throw notConfined(p);
      }
      const nextBase = resolve(dirname(cur), linkTarget);
      current = tail.length ? join(nextBase, ...tail) : nextBase;
      continue;
    }
    let base;
    try {
      base = realPath(cur);
    } catch {
      throw notConfined(p);
    }
    return tail.length ? join(base, ...tail) : base;
  }
  throw notConfined(p);
}

// Whether the volume of a folder ignores case, asked once per folder: the nearest folder that exists, with a name
// that has a letter, is looked up again under the name with its case flipped; the volume ignores case when that finds
// the same entry (sameFile: a volume that numbers no file proves no entry the same). A path with no such name (the
// root of the disk alone) is taken to tell case apart.
const ignoresCaseCache = new Map();
export function ignoresCase(dir) {
  const start = resolve(dir);
  if (ignoresCaseCache.has(start)) return ignoresCaseCache.get(start);
  let answer = false;
  for (let cur = start; ; cur = dirname(cur)) {
    const name = basename(cur);
    const flipped = [...name].map((c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())).join('');
    if (flipped !== name) {
      let st = null;
      try {
        st = lstatSync(cur, { bigint: true });
      } catch { /* a missing folder: its parent is asked */ }
      if (st) {
        try {
          answer = sameFile(lstatSync(join(dirname(cur), flipped), { bigint: true }), st);
        } catch {
          answer = false;
        }
        break;
      }
    }
    if (dirname(cur) === cur) break;
  }
  ignoresCaseCache.set(start, answer);
  return answer;
}

/**
 * The path of `realTarget` from `realRoot`, both real paths, with `/` separators: `''` for the root itself, and null
 * when the target is not at or below the root. On a volume that ignores case the two are compared case-folded, so a
 * name typed in another case is the same name.
 */
function pathFromRoot(realRoot, realTarget) {
  const fold = ignoresCase(realRoot) ? (x) => x.toLowerCase() : (x) => x;
  const rel = relative(fold(realRoot), fold(realTarget)).replace(/\\/g, '/');
  if (rel === '..' || rel.startsWith('../') || isAbsolute(rel)) return null;
  return rel;
}

/**
 * Whether a path lies inside the state of a root: at the root or below it, and neither a dot entry nor below one,
 * which the format leaves outside the state.
 */
export function isPathInsideState(targetPath, rootDir) {
  const rel = pathFromRoot(resolveRealpath(rootDir), resolveRealpath(targetPath));
  if (rel === null) return false;
  return rel === '' || !rel.split('/').some((s) => s.startsWith('.'));
}

/** Whether a path is a root or lies below it, dot entries included, once every link is resolved. */
export function isPathAtOrBelowRoot(targetPath, rootDir) {
  return pathFromRoot(resolveRealpath(rootDir), resolveRealpath(targetPath)) !== null;
}

/**
 * Why a path relative to a root cannot be written below it as given, or null when it can: it is relative, written
 * with `/` only, in normal form (no empty, `.` or `..` segment), and holds no backslash and no U+0000. Two
 * spellings of one path are refused rather than folded, so that a path is one key wherever it is compared.
 */
export function relativePathFault(rel) {
  if (typeof rel !== 'string' || rel === '') return 'empty';
  if (rel.includes('\\')) return 'a backslash';
  if (rel.includes('\0')) return 'U+0000';
  if (isAbsolute(rel) || rel.startsWith('/')) return 'absolute';
  for (const seg of rel.split('/')) {
    if (seg === '') return 'an empty segment';
    if (seg === '.' || seg === '..') return `a segment ${seg}`;
  }
  return null;
}

/**
 * The absolute path of `rel` below `root`, once it is known to stay there: `rel` passes relativePathFault, and every
 * entry on its way that exists, once its links are followed, is the root or lies below its real path (a link that
 * leads out of the root and back in is refused too). With `noLinks`, any symbolic link on the way is refused. A
 * path that fails is refused, R04 `not read`, with `rel` as given.
 */
export function confine(root, rel, { noLinks = false } = {}) {
  if (relativePathFault(rel) !== null) throw notConfined(rel);
  const realRoot = resolveRealpath(root);
  let cur = resolve(root);
  for (const seg of rel.split('/')) {
    cur = join(cur, seg);
    let st;
    try {
      st = lstatSync(cur);
    } catch (err) {
      // A missing entry, or a name below a file: the write makes it, or fails and says so.
      if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') break;
      throw notConfined(rel);
    }
    if (noLinks && st.isSymbolicLink()) throw notConfined(rel);
    let real;
    try {
      real = resolveRealpath(cur);
    } catch {
      throw notConfined(rel);
    }
    if (pathFromRoot(realRoot, real) === null) throw notConfined(rel);
  }
  // What does not exist yet is made by the write, below the last entry that does.
  const abs = join(resolve(root), ...rel.split('/'));
  if (pathFromRoot(realRoot, resolveRealpath(abs)) === null) throw notConfined(rel);
  return abs;
}
