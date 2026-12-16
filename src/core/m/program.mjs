// The reader as the program uses it: the tables of the suite the program carries (data/, embedded in the bundle),
// read once, and the functions of the format text that an operation needs beside the facts: the identity of names, a
// heading's title, the stage 0 filter, whether bytes are a view, and whether a map is a state at all.

import { getData } from '../data.mjs';
import { cmpBytes } from '../order.mjs';
import { readHead } from './head.mjs';
import { loadSuiteFrom, read } from './index.mjs';
import { headingOf } from './lex.mjs';
import { mountedFolder, mountValue } from './mounts.mjs';
import { parseConflictNames } from './names.mjs';
import { parentOf } from './paths.mjs';
import { ignoreFilter, isView } from './stratum0.mjs';

/** @typedef {import('./index.mjs').Suite} Suite */

/** @type {Suite | null} */
let carried = null;

/**
 * The suite the program reads by: the tables of data/, which are the bytes of the files of suite/, and the program's
 * own list of conflicted-copy patterns. @returns {Suite}
 */
export function programSuite() {
  carried ??= loadSuiteFrom((name) => getData(name), null, undefined, { conflicts: parseConflictNames(getData('conflict-names.tsv')) });
  return carried;
}

/**
 * M on a state, with the program's tables.
 * @param {Map<string, Buffer>} files the map F @param {string[]} [other] the set X @param {string[]} [dots] the set D
 * @param {Map<string, string>} [unreadable] the entries whose bytes could not be read, with the reason (E116)
 * @returns {{ facts: string, pages: () => Map<string, string>, remarks: Array<{ path: string, remark: string, key: string }> }}
 */
export function readState(files, other = [], dots = [], unreadable = new Map()) {
  return read({ files, other, dots, unreadable }, programSuite());
}

/** The fold of a text (3.3). @param {string} s */
export const fold = (s) => programSuite().identity.fold(s);
/** The key of a text: the fold with the characters of class L, M and N kept (3.3). @param {string} s */
export const key = (s) => programSuite().identity.key(s);
/** The slug of a text (3.3). @param {string} s */
export const slug = (s) => programSuite().identity.slug(s);

/** The title of a heading line (`### Tone` gives `Tone`), or null where the line is no heading. @param {string} line */
export function headingTitle(line) {
  const heading = headingOf(line, programSuite().identity);
  return heading ? heading.title : null;
}

/**
 * The one test of whether stage 0 ignores a path (3.1), given the bytes of the faces of the state: every reader of a
 * state asks this test and no other, so that no two of them ignore different paths.
 * @param {(path: string) => Buffer | undefined} faceBytes
 * @returns {(path: string) => boolean}
 */
export function createStage0IgnoreFilter(faceBytes) {
  return ignoreFilter(faceBytes, programSuite()).ignored;
}

export { isView };

/** The head of a face (title, head field block, and the index right after it), read by M's own readHead. */
export const faceHead = (/** @type {string[]} */ lines, /** @type {boolean} */ isRoot) => readHead(lines, isRoot, programSuite());

/**
 * A line of a head that is a `Mounts:` line in any language of the reserved words, with a value of its grammar: the
 * reference as written, the folder it names from the root as M reads it (mountedFolder), its pin, and where the value
 * starts in the line; else null, or a folder of null where the reference names none. This is the literal test by which
 * the edit lines find a mount where the facts hold none.
 * @param {string} line @param {string} dir the folder of the face that holds the line
 * @returns {{ text: string, folder: string | null, pin: string, at: number } | null}
 */
export function mountLine(line, dir) {
  const field = programSuite().words.field(line);
  const value = field?.token === 'Mounts' ? mountValue(field.value) : null;
  if (field == null || value === null) return null;
  return { ...value, folder: mountedFolder(value.text, dir, () => true)?.dir ?? null, at: field.at };
}

/** Whether a string holds a surrogate that is not one half of a pair. @param {string} s */
function hasLoneSurrogate(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) i++;
      else return true;
    } else if (c >= 0xdc00 && c <= 0xdfff) return true;
  }
  return false;
}

/** The order of code points, for strings that may hold a lone surrogate. @param {string} a @param {string} b */
function cmpCodePoints(a, b) {
  const x = Array.from(a);
  const y = Array.from(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const d = /** @type {number} */ (x[i].codePointAt(0)) - /** @type {number} */ (y[i].codePointAt(0));
    if (d) return d;
  }
  return x.length - y.length;
}

/** @param {string[]} list @param {(a: string, b: string) => number} cmp */
const smallest = (list, cmp) => list.reduce((m, p) => (cmp(p, m) < 0 ? p : m));
/** @param {string} path */
const hasDotName = (path) => path.split('/').some((s) => s.startsWith('.'));

/**
 * The path that 3.1 names for a map that is no state, or null for a state: a lone surrogate, an empty segment, a dot
 * entry with no dot name, one path both a file and an entry that is no file, a path both a file and a folder.
 * @param {string[]} files @param {string[]} other @param {string[]} dots
 * @returns {string | null}
 */
export function noState(files, other, dots) {
  const all = [...files, ...other, ...dots];
  const lone = all.filter(hasLoneSurrogate);
  if (lone.length) return smallest(lone, cmpCodePoints);
  const emptySegment = all.filter((p) => p.split('/').includes(''));
  if (emptySegment.length) return smallest(emptySegment, cmpBytes);
  const noDot = dots.filter((p) => !hasDotName(p));
  if (noDot.length) return smallest(noDot, cmpBytes);
  const f = files.filter((p) => !hasDotName(p));
  const x = other.filter((p) => !hasDotName(p));
  const inX = new Set(x);
  const both = f.filter((p) => inX.has(p));
  if (both.length) return smallest(both, cmpBytes);
  const folders = new Set();
  for (const p of [...f, ...x]) for (let d = parentOf(p); d !== '' && !folders.has(d); d = parentOf(d)) folders.add(d);
  const fileAndFolder = [...f, ...x].filter((p) => folders.has(p));
  if (fileAndFolder.length) return smallest(fileAndFolder, cmpBytes);
  return null;
}
