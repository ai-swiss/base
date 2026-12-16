// Identity (format 3.3): the classes of characters, fold, key and slug, over the six Unicode tables of the suite.
// Every line of a table carries an age, so one set of tables gives the reader of each version: the lines whose age
// is above that version are left out. A code point the kept lines do not hold has class U.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { decodeUtf8 } from '../text.mjs';
import { createNormaliser, isAscii } from './normalise.mjs';
import { readTable } from './tsv.mjs';

/**
 * @typedef {'L' | 'M' | 'N' | 'I' | 'S' | 'O'} HeldClass
 * @typedef {HeldClass | 'U'} CharClass
 * @typedef {{ first: number, last: number, age: string }} Run
 * @typedef {{ chars: string, casefold: string, ignorable: string, decomp: string, ccc: string, compose: string }} UnicodeTableTexts
 * @typedef {Object} UnicodeTables the six tables, parsed; every row in the order of code points
 * @property {Array<Run & { cls: HeldClass }>} chars
 * @property {Array<{ cp: number, to: number[], age: string }>} casefold
 * @property {Run[]} ignorable
 * @property {Array<{ cp: number, compat: boolean, to: number[], age: string }>} decomp
 * @property {Array<Run & { ccc: number }>} ccc
 * @property {Array<{ a: number, b: number, c: number, age: string }>} pairs
 * @property {Array<{ cp: number, age: string }>} excluded
 * @typedef {Object} Identity
 * @property {string} version the greatest age the identity holds
 * @property {string} earliest the smallest age the identity holds
 * @property {(cp: number) => CharClass} classOf
 * @property {(cp: number) => string | null} ageOf
 * @property {(cp: number) => boolean} ignorable a reserved default-ignorable code point, treated as class I
 * @property {(s: string) => string} fold NFKC(casefold(NFKC(s)))
 * @property {(s: string) => string} caseless NFC(casefold(NFD(s))): the fold of case and canonical equivalence alone,
 * without the compatibility mappings of NFKC, which no file system applies to a name
 * @property {(s: string) => string} key the fold with only the characters of class L, M and N kept
 * @property {(s: string) => string} slug the maximal runs of class L, M and N in the fold, joined by `-`
 * @property {(s: string) => boolean} isNfc
 * @property {(s: string) => string} nfc
 * @property {(s: string) => string} nfkc
 * @property {(s: string) => string} nfd
 * @property {(s: string) => string} nfkd
 * @property {(a: string, b: string) => number} cmpVersion
 */

const NAMES = /** @type {const} */ (['chars', 'casefold', 'ignorable', 'decomp', 'ccc', 'compose']);
const PAIR = 0x110000;
const VERSION = /^\d+(?:\.\d+)*$/;
const REPAIR = 'regenerate the tables with scripts/unicode-tables.mjs';

/**
 * The numeric order of dotted versions; a missing component counts as 0, so `17.0` equals `17.0.0`.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function cmpVersion(a, b) {
  if (!VERSION.test(a) || !VERSION.test(b)) throw new Error(`cmpVersion: "${VERSION.test(a) ? b : a}" is no version such as 16.0.0`);
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * @param {string} where
 * @param {string} what
 * @returns {never}
 */
function refuse(where, what) {
  throw new Error(`${where}: ${what}; ${REPAIR}`);
}

/** Readers of one token of a table line, each refusing a malformed token with its file and line. */
const token = {
  /** @param {string} t @param {string} where @returns {number} */
  cp(t, where) {
    const cp = /^[0-9A-F]{4,6}$/.test(t) ? parseInt(t, 16) : PAIR;
    return cp < PAIR ? cp : refuse(where, `"${t}" is no code point in upper-case hexadecimal`);
  },
  /** @param {string} t @param {string} where @returns {{ first: number, last: number }} */
  range(t, where) {
    const [a, b, ...rest] = t.split('..');
    const first = token.cp(a, where);
    const last = token.cp(b ?? '', where);
    return rest.length === 0 && first <= last ? { first, last } : refuse(where, `"${t}" is no range <first>..<last>`);
  },
  /** @param {string} t @param {string} where @returns {string} */
  age(t, where) {
    return /^\d+\.\d+\.\d+$/.test(t) ? t : refuse(where, `"${t}" is no age such as 16.0.0`);
  },
};

/**
 * The rows of one table, each read by `parse` with the place of its line.
 * @template R
 * @param {UnicodeTableTexts} texts
 * @param {typeof NAMES[number]} name
 * @param {(row: string[], where: string) => R} parse
 * @param {(row: R) => [number, number]} span the keys a row covers; the rows' spans must increase and not overlap
 * @returns {R[]}
 */
function rowsOf(texts, name, parse, span) {
  const file = `${name}.txt`;
  if (typeof texts[name] !== 'string') throw new Error(`the Unicode table ${file} is missing; ${REPAIR}`);
  let end = -1;
  return readTable(texts[name], file).map((cells, i) => {
    const row = parse(cells, `${file}, line ${i + 2}`);
    const [from, to] = span(row);
    if (from <= end) refuse(`${file}, line ${i + 2}`, 'the line does not follow the line before it in the order of code points');
    end = to;
    return row;
  });
}

/**
 * @param {string[]} cells
 * @param {number} count
 * @param {string} where
 */
function expectCells(cells, count, where) {
  if (cells.length !== count) refuse(where, `${cells.length} fields where the line has ${count}`);
}

/**
 * The six tables from their texts, each malformed line refused with its file and line.
 * @param {UnicodeTableTexts} texts
 * @returns {UnicodeTables}
 */
export function parseUnicodeTables(texts) {
  /** @param {Run} r @returns {[number, number]} */
  const runSpan = (r) => [r.first, r.last];
  /** @param {{ cp: number }} r @returns {[number, number]} */
  const cpSpan = (r) => [r.cp, r.cp];
  const chars = rowsOf(texts, 'chars', (c, where) => {
    expectCells(c, 3, where);
    if (!/^[LMNISO]$/.test(c[1])) refuse(where, `"${c[1]}" is no class L, M, N, I, S or O`);
    return { ...token.range(c[0], where), cls: /** @type {HeldClass} */ (c[1]), age: token.age(c[2], where) };
  }, runSpan);
  const casefold = rowsOf(texts, 'casefold', (c, where) => {
    if (c.length < 3) refuse(where, 'a code point, the code points it folds to and an age are at least three fields');
    return { cp: token.cp(c[0], where), to: c.slice(1, -1).map((t) => token.cp(t, where)), age: token.age(c[c.length - 1], where) };
  }, cpSpan);
  const ignorable = rowsOf(texts, 'ignorable', (c, where) => {
    expectCells(c, 2, where);
    return { ...token.range(c[0], where), age: token.age(c[1], where) };
  }, runSpan);
  const decomp = rowsOf(texts, 'decomp', (c, where) => {
    if (c.length < 4 || (c[1] !== 'canonical' && c[1] !== 'compatibility')) refuse(where, 'not "<cp> canonical|compatibility <cp>... <age>"');
    return { cp: token.cp(c[0], where), compat: c[1] === 'compatibility', to: c.slice(2, -1).map((t) => token.cp(t, where)), age: token.age(c[c.length - 1], where) };
  }, cpSpan);
  const ccc = rowsOf(texts, 'ccc', (c, where) => {
    expectCells(c, 3, where);
    const n = /^[1-9]\d{0,2}$/.test(c[1]) ? Number(c[1]) : 0;
    if (n < 1 || n > 254) refuse(where, `"${c[1]}" is no combining class from 1 to 254`);
    return { ...token.range(c[0], where), ccc: n, age: token.age(c[2], where) };
  }, runSpan);
  const compose = rowsOf(texts, 'compose', (c, where) => {
    if (c.length === 3 && c[1] === 'excluded') return { a: token.cp(c[0], where), b: -1, c: -1, age: token.age(c[2], where) };
    expectCells(c, 4, where);
    return { a: token.cp(c[0], where), b: token.cp(c[1], where), c: token.cp(c[2], where), age: token.age(c[3], where) };
  }, (r) => [r.a * (PAIR + 1) + r.b + 1, r.a * (PAIR + 1) + r.b + 1]);
  const pairs = compose.filter((r) => r.b >= 0);
  const excluded = compose.filter((r) => r.b < 0).map((r) => ({ cp: r.a, age: r.age }));
  return { chars, casefold, ignorable, decomp, ccc, pairs, excluded };
}

/**
 * The six tables of a folder (`chars.txt` and the five others), read and parsed.
 * @param {string} dir
 * @returns {UnicodeTables}
 */
export function loadUnicodeTables(dir) {
  return unicodeTablesFrom((file) => {
    const path = join(dir, file);
    if (!existsSync(path)) throw new Error(`${path}: the Unicode table is missing; ${REPAIR}`);
    const text = decodeUtf8(readFileSync(path));
    if (text === null) throw new Error(`${path}: the Unicode table is not UTF-8; ${REPAIR}`);
    return text;
  });
}

/**
 * The six tables, each text given by the name of its file (`chars.txt` and the five others), parsed.
 * @param {(file: string) => string} textOf
 * @returns {UnicodeTables}
 */
export function unicodeTablesFrom(textOf) {
  /** @type {Record<string, string>} */
  const texts = {};
  for (const name of NAMES) texts[name] = textOf(`${name}.txt`);
  return parseUnicodeTables(/** @type {UnicodeTableTexts} */ (texts));
}

/**
 * The lookup of a code point in runs that increase and do not overlap, as `rowsOf` checks every table when it is
 * read: the index of the run that holds it, or -1, by binary search. The code points below U+0080, the most read,
 * are looked up once, when the lookup is made.
 * @param {Array<{ first: number, last: number }>} runs
 * @returns {(cp: number) => number}
 */
function runIndex(runs) {
  const firsts = Int32Array.from(runs, (r) => r.first);
  const lasts = Int32Array.from(runs, (r) => r.last);
  /** @param {number} cp */
  const search = (cp) => {
    let lo = 0;
    let hi = firsts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cp < firsts[mid]) hi = mid - 1;
      else if (cp > lasts[mid]) lo = mid + 1;
      else return mid;
    }
    return -1;
  };
  const ascii = Int32Array.from({ length: 0x80 }, (_, cp) => search(cp));
  return (cp) => (cp >= 0 && cp < 0x80 ? ascii[cp] : search(cp));
}

/**
 * The class, the age and the combining class of a code point, by the kept lines of `chars.txt` and `ccc.txt`.
 * @param {UnicodeTables} tables @param {(row: { age: string }) => boolean} kept
 */
function lookups(tables, kept) {
  const chars = tables.chars.filter(kept);
  const charAt = runIndex(chars);
  const cccRuns = tables.ccc.filter(kept);
  const cccAt = runIndex(cccRuns);
  return {
    /** @param {number} cp @returns {CharClass} */
    classOf: (cp) => {
      const at = charAt(cp);
      return at < 0 ? 'U' : chars[at].cls;
    },
    /** @param {number} cp @returns {string | null} */
    ageOf: (cp) => {
      const at = charAt(cp);
      return at < 0 ? null : chars[at].age;
    },
    /** @param {number} cp @returns {number} */
    ccc: (cp) => {
      const at = cccAt(cp);
      return at < 0 ? 0 : cccRuns[at].ccc;
    },
  };
}

/**
 * NFC(casefold(NFD(s))): the fold of case and canonical equivalence alone, by the full case folding of the tables.
 * @param {import('./normalise.mjs').Normaliser} normaliser @param {Map<number, string>} folds
 * @returns {(s: string) => string}
 */
function caselessOf(normaliser, folds) {
  return (s) => {
    if (isAscii(s)) return s.toLowerCase();
    let folded = '';
    for (const ch of normaliser.nfd(s)) folded += folds.get(/** @type {number} */ (ch.codePointAt(0))) ?? ch;
    return normaliser.nfc(folded);
  };
}

/**
 * The identity of the tables cut at a version: every line whose age is above `upTo` is left out.
 * @param {UnicodeTables} tables
 * @param {string | null} upTo a version such as `16.0.0`, or null for every line
 * @returns {Identity}
 */
export function createIdentity(tables, upTo) {
  if (upTo !== null && !VERSION.test(upTo)) throw new Error(`createIdentity: "${upTo}" is no version such as 16.0.0`);
  /** @param {{ age: string }} row */
  const kept = (row) => upTo === null || cmpVersion(row.age, upTo) <= 0;
  const ages = [...new Set(tables.chars.filter(kept).map((r) => r.age))].sort(cmpVersion);
  if (ages.length === 0) throw new Error(`createIdentity: chars.txt has ${ages.length} ages at or below ${upTo}; ${REPAIR}`);
  const { classOf, ageOf, ccc } = lookups(tables, kept);
  const normaliser = createNormaliser({
    ccc,
    decomp: new Map(tables.decomp.filter(kept).map((r) => [r.cp, r])),
    pairs: new Map(tables.pairs.filter(kept).map((r) => [r.a * PAIR + r.b, r.c])),
    excluded: new Set(tables.excluded.filter(kept).map((r) => r.cp)),
  });
  const folds = new Map(tables.casefold.filter(kept).map((r) => [r.cp, String.fromCodePoint(...r.to)]));
  const ignorableAt = runIndex(tables.ignorable.filter(kept));
  const { nfkc } = normaliser;

  /** @param {string} s @returns {string} */
  const fold = (s) => {
    if (isAscii(s)) return s.toLowerCase();
    let folded = '';
    for (const ch of nfkc(s)) folded += folds.get(/** @type {number} */ (ch.codePointAt(0))) ?? ch;
    return nfkc(folded);
  };
  /** The runs of characters of class L, M or N in the fold of a string. @param {string} s @returns {string[]} */
  const wordRuns = (s) => {
    const f = fold(s);
    if (isAscii(f)) return f.split(/[^0-9a-z]+/).filter((w) => w !== '');
    /** @type {string[]} */
    const words = [''];
    for (const ch of f) {
      const cls = classOf(/** @type {number} */ (ch.codePointAt(0)));
      if (cls === 'L' || cls === 'M' || cls === 'N') words[words.length - 1] += ch;
      else if (words[words.length - 1] !== '') words.push('');
    }
    return words.filter((w) => w !== '');
  };

  return {
    ...normaliser,
    version: ages[ages.length - 1],
    earliest: ages[0],
    classOf,
    ageOf,
    ignorable: (cp) => classOf(cp) === 'U' && ignorableAt(cp) >= 0,
    fold,
    caseless: caselessOf(normaliser, folds),
    key: (s) => wordRuns(s).join(''),
    slug: (s) => wordRuns(s).join('-'),
    cmpVersion,
  };
}
