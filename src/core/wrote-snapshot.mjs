// Snapshot reading and path classification for `src/core/wrote.mjs` (I.6.5).

import { createHash } from 'node:crypto';
import { closeSync, constants as C, fstatSync, lstatSync, openSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { openAgreed, sideStoreOf } from './agreed.mjs';
import { isHarnessFile } from './harness-files.mjs';
import { realPath } from './paths.mjs';

const NOFOLLOW = C.O_NOFOLLOW ?? 0;
const INSTRUCTION_NAME = /^(?:agents|skill)\.md$/i;
export const PROPOSED = '.proposed';
export const RECORD = 'run';
const GIT_PART = /^\.git\/(?:HEAD|index|config|packed-refs|(?:refs|info|hooks)\/.+)$/;
const GIT_PARTS = /** @type {const} */ ([
  ['HEAD', 'gitDir', false], ['index', 'gitDir', false], ['config', 'commonDir', false], ['packed-refs', 'commonDir', false],
  ['refs', 'commonDir', true], ['info', 'commonDir', true], ['hooks', 'commonDir', true],
]);

/** An instruction file or a harness file: returned to its agreed bytes after a tool. */
export function toAgreed(/** @type {string} */ p) {
  return isHarnessFile(p) || INSTRUCTION_NAME.test(p.slice(p.lastIndexOf('/') + 1));
}

/** A path of the side store or of the git directory, which `wrote` lists first. */
export function listedFirst(/** @type {string} */ p) {
  return p === '.git' || p.startsWith('.base/') || p.startsWith('.git/');
}

/** A path of the side store, plain or under git. */
export function inSideStore(/** @type {string} */ p) {
  return p.startsWith('.base/') || p.startsWith('.git/base/');
}

/** An object of the side store: content-addressed bytes, named by their digest. */
export function storeObject(/** @type {string} */ p) {
  return inSideStore(p) && p.split('/').includes('objects');
}

/** Configuration or agreed state that a tool never changes: put back to its bytes before the call. */
export function toEarlier(/** @type {string} */ p) {
  if (inSideStore(p)) return !storeObject(p);
  return p === '.git' || GIT_PART.test(p);
}

/** @param {string} at */
export function lstatOrNull(at) {
  try { return lstatSync(at); } catch { return null; }
}

/** @param {Buffer} b */
export function digest(b) {
  return createHash('sha256').update(b).digest('hex');
}

/** @param {string} p */
function realOf(p) {
  try { return realPath(p); } catch { return p; }
}

/**
 * Where the parts of a root live: its side store and, under git, the git directory of its work tree and the common
 * one, with `inRoot` where both are the `.git` folder at the root. A repository git cannot read is refused (R04).
 * @param {string} root
 */
export function placesOf(root) {
  const { side, plain, repo } = sideStoreOf(root);
  if (plain) return { root, side, git: null };
  const here = join(root, '.git');
  const inRoot = lstatOrNull(here)?.isDirectory() === true && realOf(repo.gitDir) === realOf(here) && realOf(repo.commonDir) === realOf(here);
  return { root, side, git: { gitDir: repo.gitDir, commonDir: repo.commonDir, inRoot } };
}

/** @param {any} places @param {string} base @param {string} p @returns {[string, string]} */
export function placeOf(places, base, p) {
  const g = places.git;
  if (!g || g.inRoot || !p.startsWith('.git/')) return [base, p];
  const rest = p.slice('.git/'.length);
  const head = rest.split('/')[0];
  if (head === 'base') return [places.side, rest.slice('base/'.length)];
  return [head === 'HEAD' || head === 'index' ? g.gitDir : g.commonDir, rest];
}

/** @param {any} places @param {string} base @param {string} p */
export const absOf = (places, base, p) => join(...placeOf(places, base, p));

/**
 * The bytes of the regular file at `at`, read through the descriptor opened without following a link; null if absent.
 * @param {string} at
 */
export function readNow(at) {
  let fd;
  try { fd = openSync(at, C.O_RDONLY | NOFOLLOW); } catch { return null; }
  try { return fstatSync(fd).isFile() ? readFileSync(fd) : null; } catch { return null; } finally { closeSync(fd); }
}

/** Record one regular file entry into snapshot maps. */
function recordFile(/** @type {any} */ st, /** @type {string} */ p, /** @type {string} */ at) {
  try {
    const bytes = readFileSync(at);
    st.out.set(p, digest(bytes));
    if (toAgreed(p)) st.held.set(p, bytes);
    if (toEarlier(p)) st.earlier.set(p, { bytes, mode: lstatSync(at).mode });
  } catch (err) {
    st.out.set(p, `unreadable: ${/** @type {any} */ (err).code ?? 'error'}`);
  }
}

/** Record one non-file entry (symlink, etc.) into snapshot maps. */
function recordLink(/** @type {any} */ st, /** @type {string} */ p, /** @type {string} */ at) {
  try {
    const mode = lstatSync(at).mode;
    if (!toEarlier(p)) { st.out.set(p, `link ${mode}`); return; }
    const target = readlinkSync(at);
    st.out.set(p, `link ${mode} ${digest(Buffer.from(target))}`);
    st.earlier.set(p, { link: target });
  } catch (err) {
    st.out.set(p, `unreadable: ${/** @type {any} */ (err).code ?? 'error'}`);
  }
}

/** Recursively walk directory `at` at relative path `rel`. */
function walkDir(/** @type {any} */ st, /** @type {string} */ rel, /** @type {string} */ at) {
  let entries;
  try {
    entries = readdirSync(at, { withFileTypes: true });
  } catch (err) {
    if (/** @type {any} */ (err).code === 'ENOENT' && rel.startsWith('.git/')) return;
    st.out.set(rel, `unreadable: ${/** @type {any} */ (err).code ?? 'error'}`);
    return;
  }
  for (const e of entries) {
    const p = rel === '' ? e.name : `${rel}/${e.name}`;
    if (st.skipped.has(p) || (p === '.git' && e.isDirectory())) continue;
    const child = join(at, e.name);
    if (e.isDirectory()) walkDir(st, p, child);
    else if (e.isFile()) recordFile(st, p, child);
    else recordLink(st, p, child);
  }
}

/** Walk the tracked parts of `.git/` and its side store. */
function walkGitParts(/** @type {any} */ st, /** @type {any} */ places, /** @type {string} */ dir) {
  for (const [name, , folder] of GIT_PARTS) {
    const p = `.git/${name}`;
    const at = absOf(places, dir, p);
    if (folder) walkDir(st, p, at);
    else {
      const info = lstatOrNull(at);
      if (info?.isFile()) recordFile(st, p, at);
      else if (info !== null) recordLink(st, p, at);
    }
  }
  walkDir(st, '.git/base', places.git.inRoot ? join(dir, '.git', 'base') : places.side);
}

/**
 * A digest per regular file at or below `dir`, by its path with `/`; a path that cannot be read maps to the reason.
 * @param {string} dir
 * @param {{ agreed?: boolean, places?: any }} [opts]
 */
export function snapshot(dir, { agreed = true, places = placesOf(dir) } = {}) {
  const sideName = places.git ? '.git/base' : '.base';
  const st = {
    out: /** @type {Map<string, string>} */ (new Map()),
    held: /** @type {Map<string, Buffer>} */ (new Map()),
    earlier: /** @type {Map<string, any>} */ (new Map()),
    skipped: new Set([PROPOSED, `${sideName}/${RECORD}`, `${sideName}/kept.lock`]),
  };
  walkDir(st, '', dir);
  if (places.git) walkGitParts(st, places, dir);
  return Object.assign(st.out, { held: st.held, earlier: st.earlier, agreed: agreed ? openAgreed(places.root) : null, places });
}
