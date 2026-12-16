// Stratum 1, the names (3.1, Names; 3.2 rows E101 to E106, E115, N420): every path of F' and of X', and every
// folder on those paths. Each test of a name puts its entry out; the place of a name's finding is the path up to and
// including the segment that fails, so a bad folder is reported once, at the folder.

import { cmpBytes } from '../order.mjs';
import { codePoint } from './chars.mjs';
import { columnOf, inForce, readTsv } from './tsv.mjs';
import { joinPath } from './paths.mjs';

/**
 * @typedef {import('./identity.mjs').Identity} Identity
 * @typedef {import('./report.mjs').Report} Report
 * @typedef {{ devices: Set<string>, shortForms: Map<string, string> }} NamesRefused
 */

export const RESERVED = ['AGENTS.md', 'SKILL.md', 'examples.md', 'INDEX.md'];
const NEAR_STEMS = new Set(['agent', 'skill', 'example', 'index']);

/**
 * The rows of `names-refused.tsv`, folded: device names, and short forms with the reserved name they stand for.
 * @param {string} text
 * @param {Identity} identity
 * @returns {NamesRefused}
 */
export function parseNamesRefused(text, identity) {
  const file = 'names-refused.tsv';
  const tsv = readTsv(text, file);
  const names = columnOf(tsv, 'name', file);
  const reasons = columnOf(tsv, 'reason', file);
  const devices = new Set();
  /** @type {Map<string, string>} */
  const shortForms = new Map();
  names.forEach((name, i) => {
    const short = /^short form of (.+)$/.exec(reasons[i]);
    const folded = identity.fold(name);
    if (devices.has(folded) || shortForms.has(folded)) {
      throw new Error(`${file}: line ${i + 3} holds "${name}", which folds as a row above does: a name is refused by its fold, so the row adds nothing; remove it`);
    }
    if (reasons[i] === 'device') devices.add(folded);
    else if (short && RESERVED.includes(short[1])) shortForms.set(folded, short[1]);
    else throw new Error(`${file}: line ${i + 3} has the reason "${reasons[i]}"; a reason is "device" or "short form of <a reserved name>"`);
  });
  return { devices, shortForms };
}

/**
 * The patterns in force of a program's list of conflicted copies (`data/conflict-names.tsv`), each a regular
 * expression that ends the stem of a name: a pattern matches only at the end, so `AG (1)ENTS.md` copies nothing. A row
 * whose `withdrawn-in` names an edition is no pattern; `since` names one on every row.
 * @param {string} text
 * @returns {RegExp[]}
 */
export function parseConflictNames(text) {
  const file = 'conflict-names.tsv';
  const tsv = readTsv(text, file);
  const current = inForce(tsv, file);
  return columnOf(tsv, 'suffix pattern', file).flatMap((pattern, i) => {
    if (!current[i]) return [];
    try {
      return [new RegExp(`(?:${pattern})$`, 'u')];
    } catch (err) {
      throw new Error(`${file}: line ${i + 3} is no regular expression (${err instanceof Error ? err.message : err})`, { cause: err });
    }
  });
}

/**
 * The reserved name a near miss stands for by the stem rule of E105, or null.
 * @param {string} name
 * @param {Identity} identity
 * @returns {string | null}
 */
export function stemOf(name, identity) {
  if (RESERVED.includes(name)) return null;
  const k = identity.key(name);
  if (!k.endsWith('md')) return null;
  const stem = k.slice(0, -2).replace(/s$/, '');
  return NEAR_STEMS.has(stem) ? stem : null;
}

/**
 * Whether a name breaks the rule of E103: an invisible or default-ignorable reserved character, U+FFFD, a
 * backslash, a number sign, a colon, a final full stop or space, or a device name.
 * @param {string} name
 * @param {Identity} identity
 * @param {NamesRefused} refused
 * @returns {boolean}
 */
function refusedName(name, identity, refused) {
  if (/[\\#:�]/.test(name) || /[. ]$/.test(name)) return true;
  for (const ch of name) {
    const cp = /** @type {number} */ (ch.codePointAt(0));
    if (identity.classOf(cp) === 'I' || identity.ignorable(cp)) return true;
  }
  const dot = name.indexOf('.');
  return refused.devices.has(identity.fold(dot < 0 ? name : name.slice(0, dot)));
}

/**
 * The first character of a name that the reader's table does not hold, as its code point, or null; a reserved
 * default-ignorable code point is held as class I (E103, not E115).
 * @param {string} name
 * @param {Identity} identity
 * @returns {number | null}
 */
function firstUnknown(name, identity) {
  for (const ch of name) {
    const cp = /** @type {number} */ (ch.codePointAt(0));
    if (identity.classOf(cp) === 'U' && !identity.ignorable(cp)) return cp;
  }
  return null;
}

/**
 * The tests of one name, each a code (E102, E103, E105, E106, E115) with its argument: for E115 the code point of
 * the first character the table does not hold (3.8), for the others none.
 * @param {string} name
 * @param {Identity} identity
 * @param {NamesRefused} refused
 * @returns {Array<{ code: string, argument: string }>}
 */
function codesOfName(name, identity, refused) {
  /** @type {Array<{ code: string, argument: string }>} */
  const codes = [];
  const unknown = firstUnknown(name, identity);
  const add = (/** @type {string} */ code, argument = '') => codes.push({ code, argument });
  if (unknown === null && !identity.isNfc(name)) add('E102');
  if (refusedName(name, identity, refused)) add('E103');
  if (unknown !== null) add('E115', codePoint(unknown));
  if (stemOf(name, identity) !== null || refused.shortForms.has(identity.fold(name))) add('E105');
  if (!name.endsWith('.md') && identity.fold(name).endsWith('.md')) add('E106');
  return codes;
}

/**
 * The reserved name a conflicted copy stands for, or null (N420).
 * @param {string} name
 * @param {RegExp[]} patterns
 * @returns {string | null}
 */
function conflictOf(name, patterns) {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return null;
  const stem = name.slice(0, dot);
  const ext = name.slice(dot);
  for (const pattern of patterns) {
    const m = pattern.exec(stem);
    if (!m || m[0] === '') continue;
    const bare = stem.slice(0, m.index) + stem.slice(m.index + m[0].length) + ext;
    if (RESERVED.includes(bare) && bare !== name) return bare;
  }
  return null;
}

/**
 * Stratum 1 for names: E101 for the entries of X', the tests of every name, E104 for each group of names equal after
 * the fold, N420 for a conflicted copy.
 * @param {string[]} files the paths of F'
 * @param {string[]} other the paths of X'
 * @param {{ identity: Identity, refused: NamesRefused, conflicts: RegExp[], report: Report }} context
 */
export function checkNames(files, other, context) {
  const { conflicts, report } = context;
  for (const path of other) report.error('E101', path, '', '1', { kind: 'entry', path });
  /** @type {Map<string, Map<string, string[]>>} folder, then folded name, then the names */
  const groups = new Map();
  const seen = new Set();
  for (const path of [...files, ...other]) {
    for (const prefix of prefixesOf(path)) {
      if (seen.has(prefix.place)) continue;
      seen.add(prefix.place);
      readName(prefix, context, groups);
    }
  }
  doubledNames(groups, report);
  for (const path of files) {
    const bare = conflictOf(path.slice(path.lastIndexOf('/') + 1), conflicts);
    if (bare !== null) report.notice('N420', path, bare);
  }
}

/**
 * The tests of one name, and its place in the groups of names equal after the fold.
 * @param {{ place: string, from: number }} prefix the path of the entry and where its name starts
 * @param {{ identity: Identity, refused: NamesRefused, report: Report }} context
 * @param {Map<string, Map<string, string[]>>} groups
 */
function readName({ place, from }, { identity, refused, report }, groups) {
  const name = place.slice(from);
  for (const { code, argument } of codesOfName(name, identity, refused)) report.error(code, place, argument, '1', { kind: 'entry', path: place });
  const folder = from === 0 ? '' : place.slice(0, from - 1);
  const byFold = groups.get(folder) ?? new Map();
  groups.set(folder, byFold);
  const folded = identity.fold(name);
  byFold.set(folded, [...(byFold.get(folded) ?? []), name]);
}

/**
 * Each prefix of a path that ends at a segment, with where its last segment starts, shortest first.
 * @param {string} path
 * @returns {Array<{ place: string, from: number }>}
 */
function prefixesOf(path) {
  /** @type {Array<{ place: string, from: number }>} */
  const prefixes = [];
  let from = 0;
  for (;;) {
    const cut = path.indexOf('/', from);
    prefixes.push({ place: cut < 0 ? path : path.slice(0, cut), from });
    if (cut < 0) return prefixes;
    from = cut + 1;
  }
}

/**
 * E104 for each group of names of one folder that are equal after the fold, at the smallest name of the group.
 * @param {Map<string, Map<string, string[]>>} groups
 * @param {Report} report
 */
function doubledNames(groups, report) {
  for (const [folder, byFold] of groups) {
    for (const names of byFold.values()) {
      if (names.length < 2) continue;
      const place = joinPath(folder, [...names].sort(cmpBytes)[0]);
      for (const name of names) report.error('E104', place, '', '1', { kind: 'entry', path: joinPath(folder, name) });
    }
  }
}
