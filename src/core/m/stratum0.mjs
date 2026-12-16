// Stratum 0 (3.1.5): what is ignored, the class of each file, and the folders that are declared. It reads the head
// of a face only: an out face still declares its folder and still gives its `Ignore:` lines, and a face that is not
// UTF-8, could not be read or stopped at E230 gives nothing.

import { sha256Hex } from '../hash.mjs';
import { decodeUtf8 } from '../text.mjs';
import { readHead } from './head.mjs';
import { nameOf, parentOf } from './paths.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').FileClass} FileClass
 * @typedef {import('./identity.mjs').Identity} Identity
 * @typedef {import('./words.mjs').Words} Words
 * @typedef {{ identity: Identity, words: Words }} Reading
 */

/**
 * The state a reader is given: the map F of paths to bytes, the set X of entries that are no regular file, the dot
 * entries D, and the entries whose bytes could not be read, with the reason the system gave.
 * @typedef {object} State
 * @property {Map<string, Buffer>} files
 * @property {string[]} [other]
 * @property {string[]} [dots]
 * @property {Map<string, string>} [unreadable]
 */

const VIEW_MARK = Buffer.from('<!-- BASE view ');
// The files an operating system writes by itself in a folder a person opens (3.1, Outside the format): the Finder's
// `.DS_Store` and `._` files, Windows' `Thumbs.db` and `desktop.ini`. A fixed list, so that every reader agrees on it.
const SYSTEM_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

/** Whether the last segment of a path is the name of a file the system writes by itself. @param {string} path */
const isSystemFile = (path) => {
  const name = nameOf(path);
  return SYSTEM_NAMES.has(name) || name.startsWith('._');
};
const BOM = '﻿';

/** Whether bytes start with the 15 bytes of the mark of a view. @param {Buffer} bytes */
export const isView = (bytes) => bytes.length >= VIEW_MARK.length && bytes.subarray(0, VIEW_MARK.length).equals(VIEW_MARK);

/**
 * The class of a file from its name and its first bytes, never from where it stands (3.1.2).
 * @param {string} name
 * @param {Buffer | null} bytes
 * @returns {FileClass}
 */
function classOfFile(name, bytes) {
  if (name === 'AGENTS.md') return 'face';
  if (name === 'SKILL.md') return 'skill';
  if (name === 'examples.md') return 'examples';
  return name.endsWith('.md') && bytes !== null && isView(bytes) ? 'view' : 'information';
}

/**
 * The text of a `.md` file with a byte order mark at offset 0 skipped, or null when it is not UTF-8.
 * @param {Buffer} bytes
 * @returns {string | null}
 */
export function textOf(bytes) {
  const text = decodeUtf8(bytes);
  if (text === null) return null;
  return text.startsWith(BOM) ? text.slice(1) : text;
}

/**
 * The lines of a text; CR LF, LF and a lone CR each end a line, and a last ending adds no line.
 * @param {string} text
 * @returns {string[]}
 */
export function cutLines(text) {
  if (text === '') return [];
  const lines = text.split(/\r\n|\n|\r/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * What the head of a face gives at stage 0, or null when it gives nothing.
 * @param {Buffer | undefined} bytes
 * @param {boolean} isRoot
 * @param {Reading} reading
 * @returns {{ declared: boolean, ignore: string[] } | null}
 */
function faceAtStage0(bytes, isRoot, reading) {
  if (bytes === undefined) return null;
  const text = textOf(bytes);
  if (text === null) return null;
  const head = readHead(cutLines(text), isRoot, reading);
  return head.titleIndex < 0 ? null : { declared: head.declared, ignore: head.ignore };
}

/**
 * The one test of whether stage 0 ignores a path, given the bytes of the faces of the state. Inside a declared
 * folder stage 0 removes nothing, so a pattern is tested on the part of a path above the first declared folder.
 * @param {(path: string) => Buffer | undefined} faceBytes
 * @param {Reading} reading
 * @returns {{ ignored: (path: string) => boolean, declared: (dir: string) => boolean }}
 */
export function ignoreFilter(faceBytes, reading) {
  /** @type {Map<string, boolean>} */
  const known = new Map();
  const declared = (/** @type {string} */ dir) => {
    if (!known.has(dir)) known.set(dir, Boolean(faceAtStage0(faceBytes(dir === '' ? 'AGENTS.md' : `${dir}/AGENTS.md`), dir === '', reading)?.declared));
    return /** @type {boolean} */ (known.get(dir));
  };
  const patterns = faceAtStage0(faceBytes('AGENTS.md'), true, reading)?.ignore ?? [];
  const names = new Set(patterns.filter((p) => !p.startsWith('/')));
  const paths = patterns.filter((p) => p.startsWith('/')).map((p) => p.slice(1));
  const tested = (/** @type {string} */ path) => {
    for (let cut = path.indexOf('/'); cut >= 0; cut = path.indexOf('/', cut + 1)) {
      if (declared(path.slice(0, cut))) return path.slice(0, cut);
    }
    return path;
  };
  const ignored = (/** @type {string} */ path) => {
    if (patterns.length === 0) return false;
    const t = tested(path);
    return t.split('/').some((s) => names.has(s)) || paths.some((p) => t === p || t.startsWith(`${p}/`));
  };
  return { ignored, declared };
}

/**
 * F', X' and the folders of the state after stage 0. A file of F that the system writes by itself is outside the
 * format, as a dot entry is; such files and such dot entries are given apart, for N423 in a package.
 * @param {State} state
 * @param {Reading} reading
 * @returns {{ files: Map<string, FileRec>, other: string[], folders: Set<string>, declared: (dir: string) => boolean, system: string[] }}
 */
export function stratum0(state, reading) {
  const unreadable = state.unreadable ?? new Map();
  const filter = ignoreFilter((path) => (unreadable.has(path) ? undefined : state.files.get(path)), reading);
  /** @type {Map<string, FileRec>} */
  const files = new Map();
  /** @type {string[]} */
  const system = (state.dots ?? []).filter((path) => isSystemFile(path) && !filter.ignored(path));
  for (const path of new Set([...state.files.keys(), ...unreadable.keys()])) {
    if (filter.ignored(path)) continue;
    if (isSystemFile(path)) {
      system.push(path);
      continue;
    }
    const bytes = unreadable.has(path) ? null : state.files.get(path) ?? null;
    const name = nameOf(path);
    files.set(path, {
      path, name, dir: parentOf(path), md: name.endsWith('.md'), cls: classOfFile(name, bytes), bytes,
      digest: bytes === null ? null : sha256Hex(bytes),
    });
  }
  const other = (state.other ?? []).filter((path) => !filter.ignored(path));
  const folders = new Set();
  for (const path of [...files.keys(), ...other]) {
    for (let d = parentOf(path); d !== '' && !folders.has(d); d = parentOf(d)) folders.add(d);
  }
  return { files, other, folders, declared: filter.declared, system };
}
