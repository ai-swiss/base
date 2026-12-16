// The one resolver (F: 3.5) with the three outcomes of stratum 3b (3.1.5): a reference resolves, is refused with
// the code of the first step that fails, or is given no code because what it names is out (case (a)) or lies at or
// below a folder that gap rule G4 covers (case (b)). Such a reference is dark and carries its cause. A link outside
// the format (a scheme, or a folder with no face and no skill file) resolves to nothing and is refused nothing.

import { answeringRow } from './table.mjs';
import { atOrBelow, joinPath, parentOf } from './paths.mjs';
import { trimBoth } from './trim.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Target} Target
 * @typedef {import('./model.mjs').Finding} Finding
 * @typedef {import('./report.mjs').Report} Report
 * @typedef {{ outside: true, folder?: string } | { refused: string } | { dark: Finding, address: string } | { target: Target }} Outcome
 *   `folder`: the path of the folder a link names, when it has no face and no skill file (N427)
 */

const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;

/**
 * What the resolver reads of a state.
 * @typedef {object} Index
 * @property {Map<string, FileRec>} files
 * @property {Set<string>} folders the folders of F'
 * @property {Map<string, Part>} parts by folder
 * @property {Map<string, Thing>} skills the ways of working of skill folders, by folder
 * @property {Map<string, Thing>} ways the ways of working written as headings, by address
 * @property {Map<string, Thing>} infos by path
 * @property {Map<string, Thing[]>} doubled plain passages that share an address
 * @property {Report} report
 * @property {(path: string) => Finding | null} g4 the finding of an entry that gap rule G4 covers at or above a path
 * @property {(s: string) => string} slug
 */

/**
 * The kind a target has in the label table and the kind tests.
 * @param {Thing | Part} thing
 * @returns {string}
 */
function kindOf(thing) {
  return 'kind' in thing ? thing.kind : 'part';
}

/**
 * The folder or the file of a thing, for the tests of a package and of a scope.
 * @param {Thing | Part} thing
 * @returns {string}
 */
function locOf(thing) {
  if (!('kind' in thing)) return thing.dir;
  if (thing.kind === 'way' && thing.file.name === 'SKILL.md') return thing.file.dir;
  return thing.kind === 'rule' || thing.kind === 'way' ? thing.file.dir : thing.file.path;
}

/**
 * The thing a path that ends in a file names: the part of a face, the way of working of a skill file, an
 * information file.
 * @param {FileRec} file @param {Index} index
 * @returns {Thing | Part | undefined}
 */
function thingOfFile(file, index) {
  if (file.cls === 'face') return index.parts.get(file.dir);
  if (file.cls === 'skill') return index.skills.get(file.dir);
  return file.cls === 'information' ? index.infos.get(file.path) : undefined;
}

/**
 * The parts of a reference as written: its path from the root, its fragment and its row, or the code that refuses
 * its form.
 * @param {string} text @param {string} dir the folder of the file it stands in @param {boolean} isLink
 * @returns {{ path: string, fragment: string | null, row: string | null, self: boolean } | { code: string, fragment?: string | null } | { outside: true }}
 *   a code of step 3 (the path) comes with the fragment, which step 2 tests first
 */
export function cutReference(text, dir, isLink) {
  if (SCHEME.test(text)) return isLink ? { outside: true } : { code: 'E209' };
  if (text.startsWith('/')) return { code: 'E209' };
  const hash = text.indexOf('#');
  const written = hash < 0 ? text : text.slice(0, hash);
  const path = written.endsWith('/') ? written.slice(0, -1) : written;
  const { fragment, row } = fragmentOf(hash < 0 ? null : text.slice(hash + 1));
  if (path === '') return isLink && hash === 0 ? { path: '', fragment, row, self: true } : { code: 'E302', fragment };
  const walked = walk(dir, path);
  return typeof walked === 'string' ? { path: walked, fragment, row, self: false } : { ...walked, fragment };
}

/**
 * The fragment of a reference and its row: `slug[values]` gives both.
 * @param {string | null} written the text after `#`, or null
 * @returns {{ fragment: string | null, row: string | null }}
 */
function fragmentOf(written) {
  if (written === null || !written.endsWith(']') || !written.includes('[')) return { fragment: written, row: null };
  return { fragment: written.slice(0, written.indexOf('[')), row: written.slice(written.indexOf('[') + 1, -1) };
}

/**
 * The path from the root that a relative path names from a folder, or the code that refuses it: E302 for an empty
 * segment or a dot name, E300 for a path that leaves the root.
 * @param {string} dir @param {string} path
 * @returns {string | { code: string }}
 */
function walk(dir, path) {
  const segments = dir === '' ? [] : dir.split('/');
  for (const segment of path.split('/')) {
    if (segment === '' || (segment.startsWith('.') && segment !== '.' && segment !== '..')) return { code: 'E302' };
    if (segment === '..') {
      if (segments.length === 0) return { code: 'E300' };
      segments.pop();
    } else if (segment !== '.') segments.push(segment);
  }
  return segments.join('/');
}

/**
 * The address a reference names, as text, for a dark reference: its path, its fragment and its row.
 * @param {string} path @param {string | null} fragment @param {string | null} row
 */
const addressOf = (path, fragment, row) => {
  const hash = fragment === null ? '' : `#${fragment}`;
  const cells = row === null ? '' : `[${row}]`;
  return `${path === '' ? '.' : path}${hash}${cells}`;
};

/**
 * Resolves a reference read from a file, with the units of the strata up to `upTo` making it dark.
 * @param {FileRec} file @param {string} text @param {boolean} isLink @param {Index} index @param {string} upTo
 * @returns {Outcome}
 */
export function resolve(file, text, isLink, index, upTo) {
  const cut = cutReference(text, file.dir, isLink);
  if ('outside' in cut) return cut;
  // Step 2, the fragment (E305), comes before step 3, the path (E302, E300): the first step that fails gives the code.
  const badFragment = (/** @type {string | null | undefined} */ f) => f !== null && f !== undefined && (f === '' || index.slug(f) !== f);
  if ('code' in cut) return { refused: badFragment(cut.fragment) ? 'E305' : cut.code };
  if (badFragment(cut.fragment)) return { refused: 'E305' };
  const address = addressOf(cut.self ? file.path : cut.path, cut.fragment, cut.row);
  const darkPath = cut.self ? null : pathDark(cut, index, upTo);
  if (darkPath) return { dark: darkPath, address };
  const named = cut.self ? file : index.files.get(cut.path);
  const ofFile = named ? namedFile(named, cut.path, address, index, upTo) : null;
  if (ofFile) return ofFile;
  const thing = named ? thingOfFile(named, index) : thingAtPath(cut.path, index);
  if (thing) return inside(thing, cut, address, index, upTo);
  return named ? refusedOrDark('E302', cut.path, address, index) : noThingAt(cut, isLink, address, index, upTo);
}

/**
 * A path that names no file and no thing. A folder whose skill file is out is the address of that way of working,
 * which lies in O: the reference is dark by the file's finding (3.2, Dark). Then case (b). Then a link with no fragment
 * and no row to a folder of F' that holds no face and no skill file is a link outside the format: it brings no text
 * and raises N427 (3.5, the resolver, step 5). Anything else names nothing (E302).
 * @param {{ path: string, fragment: string | null, row: string | null }} cut @param {boolean} isLink
 * @param {string} address @param {Index} index @param {string} upTo
 * @returns {Outcome}
 */
function noThingAt(cut, isLink, address, index, upTo) {
  const skill = index.files.get(joinPath(cut.path, 'SKILL.md'));
  const skillOut = skill ? index.report.fileOut(skill, upTo) : null;
  if (skillOut) return { dark: skillOut, address };
  const outcome = refusedOrDark('E302', cut.path, address, index);
  const plainFolder = isLink && cut.fragment === null && cut.row === null && index.folders.has(cut.path);
  return 'refused' in outcome && plainFolder ? { outside: true, folder: cut.path } : outcome;
}

/**
 * What makes a reference dark by its path alone: an out entry or package that holds it; or, for a reference with no
 * fragment and no row, the finding E301 of an address that a way of working shares with a file or a folder, since a
 * reference to that address is dark (3.5, Addresses) whatever else stands there.
 * @param {{ path: string, fragment: string | null, row: string | null }} cut @param {Index} index @param {string} upTo
 * @returns {Finding | null}
 */
function pathDark(cut, index, upTo) {
  const out = index.report.pathOut(cut.path, upTo);
  if (out || cut.fragment !== null || cut.row !== null) return out;
  const way = index.ways.get(cut.path);
  const shared = way ? index.report.thingOut(way, upTo) : null;
  return shared?.code === 'E301' ? shared : null;
}

/**
 * The part, skill folder or way of working whose address is a path that names no file.
 * @param {string} path @param {Index} index
 * @returns {Thing | Part | undefined}
 */
function thingAtPath(path, index) {
  return index.parts.get(path) ?? index.skills.get(path) ?? index.ways.get(path);
}

/**
 * The outcome a named file gives on its own: a view names nothing, an out file makes the reference dark; else null.
 * @param {FileRec} named @param {string} path @param {string} address @param {Index} index @param {string} upTo
 * @returns {Outcome | null}
 */
function namedFile(named, path, address, index, upTo) {
  if (named.cls === 'view') return refusedOrDark('E302', path, address, index);
  const fileOut = index.report.fileOut(named, upTo);
  return fileOut ? { dark: fileOut, address } : null;
}

/**
 * The rest of a resolution once the thing a path names is found: the darkness of a face or a skill file, the
 * fragment, the row.
 * @param {Thing | Part} thing
 * @param {{ path: string, fragment: string | null, row: string | null }} cut
 * @param {string} address @param {Index} index @param {string} upTo
 * @returns {Outcome}
 */
function inside(thing, cut, address, index, upTo) {
  const faceOut = 'kind' in thing ? null : index.report.fileOut(thing.face, upTo);
  if (faceOut) return { dark: faceOut, address };
  const anchored = cut.fragment === null ? { named: thing } : anchorOf(thing, { ...cut, fragment: cut.fragment }, address, index, upTo);
  if (!('named' in anchored)) return anchored;
  const named = anchored.named;
  const out = 'kind' in named ? index.report.thingOut(named, upTo) : null;
  if (out) return { dark: out, address };
  if (cut.row === null) return { target: { kind: kindOf(named), address: named.address, thing: named, loc: locOf(named) } };
  return rowOf(named, { ...cut, row: cut.row }, address, index);
}

/**
 * The thing a fragment names inside a thing, or the outcome when it is dark (a doubled heading put out) or names
 * nothing.
 * @param {Thing | Part} thing @param {{ path: string, fragment: string }} cut
 * @param {string} address @param {Index} index @param {string} upTo
 * @returns {{ named: Thing | Part } | Outcome}
 */
function anchorOf(thing, cut, address, index, upTo) {
  const shared = 'kind' in thing ? index.doubled.get(`${thing.address}#${cut.fragment}`) : undefined;
  const sharedOut = shared?.map((p) => index.report.thingOut(p, upTo)).find((f) => f !== null);
  if (sharedOut) return { dark: sharedOut, address };
  const anchor = thing.anchors.get(cut.fragment);
  return anchor ? { named: anchor } : refusedOrDark('E302', cut.path, address, index);
}

/**
 * The row a reference names in a table, by the search of 3.5, step 7, or E306.
 * @param {Thing | Part} named @param {{ path: string, row: string }} cut @param {string} address @param {Index} index
 * @returns {Outcome}
 */
function rowOf(named, cut, address, index) {
  const keys = 'kind' in named && named.kind === 'table' ? named.table?.keys : undefined;
  if (!keys || !('kind' in named) || !named.table) return refusedOrDark('E306', cut.path, address, index);
  const values = cut.row.split(',').map((v) => trimBoth(v, ' \t'));
  const answer = answeringRow({ rows: named.table.rows, keys }, values);
  if (!answer) return refusedOrDark('E306', cut.path, address, index);
  return { target: { kind: 'row', address: `${named.address}[${values.join(',')}]`, thing: named, loc: locOf(named), line: answer.line } };
}

/**
 * Case (b): a reference the resolver would refuse, whose path is a folder d or lies below one, in which an entry is
 * out by a finding that gap rule G4 covers, is dark with that finding.
 * @param {string} code @param {string} path @param {string} address @param {Index} index
 * @returns {Outcome}
 */
function refusedOrDark(code, path, address, index) {
  for (let d = path; ; d = parentOf(d)) {
    const cause = index.g4(d);
    if (cause && atOrBelow(path, d)) return { dark: cause, address };
    if (d === '') break;
  }
  return { refused: code };
}
