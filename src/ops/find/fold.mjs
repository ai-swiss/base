// The search fold and the words of `find` (CONCEPTION 4.5.1). A text and a request are cut alike: the fold of the
// format, then the marks of Latin, Greek and Cyrillic letters taken off, with the suite's tables only; a word is a
// run of characters of class L, M or N, and a script written without spaces gives its overlapping pairs of code
// points. A request and a text that differ by an accent, a case or a compatibility form give the same words.

import { getData } from '../../core/data.mjs';
import { isAscii } from '../../core/m/normalise.mjs';
import { programSuite } from '../../core/m/program.mjs';
import { readTsv } from '../../core/m/tsv.mjs';

const SFOLD_FILE = 'sfold.tsv';

/**
 * The ranges of `sfold.tsv`, each `strip` or `nospace`.
 * @param {string} text @returns {{ first: number, last: number, cls: 'strip' | 'nospace' }[]}
 */
function parseScriptRanges(text) {
  const { columns, rows } = readTsv(text, SFOLD_FILE);
  if (columns.join('\t') !== 'first\tlast\tclass\tscript\tsince\twithdrawn-in') throw new Error(`${SFOLD_FILE}: the columns are ${columns.join(', ')}, not first, last, class, script, since, withdrawn-in; correct the file`);
  // A row whose column withdrawn-in is not empty is not in force: its range is no longer read.
  return rows.filter((r) => (r[5] ?? '') === '').map(([first, last, cls], i) => {
    const range = { first: parseInt(first, 16), last: parseInt(last, 16), cls: /** @type {'strip' | 'nospace'} */ (cls) };
    if (!/^[0-9A-F]{4,6}$/.test(first) || !/^[0-9A-F]{4,6}$/.test(last) || range.first > range.last || (cls !== 'strip' && cls !== 'nospace')) {
      throw new Error(`${SFOLD_FILE}: line ${i + 3} is no range of code points marked strip or nospace; correct the file`);
    }
    return range;
  });
}

/** @typedef {{ sfold: (s: string) => string, words: (s: string) => string[], isNospace: (cp: number) => boolean }} SearchFold */

/** @type {SearchFold | null} */
let carried = null;

/** The search fold over the program's tables, built once. @returns {SearchFold} */
export function searchFold() {
  carried ??= createSearchFold(programSuite().identity, parseScriptRanges(getData(SFOLD_FILE)));
  return carried;
}

/**
 * @param {import('../../core/m/identity.mjs').Identity} identity
 * @param {{ first: number, last: number, cls: string }[]} ranges
 * @returns {SearchFold}
 */
function createSearchFold(identity, ranges) {
  const classOfRange = (/** @type {number} */ cp) => {
    for (const r of ranges) if (r.first <= cp && cp <= r.last) return r.cls;
    return null;
  };
  const isMark = (/** @type {number} */ cp) => identity.classOf(cp) === 'M';
  const isWordChar = (/** @type {number} */ cp) => {
    const c = identity.classOf(cp);
    return c === 'L' || c === 'M' || c === 'N';
  };

  /** fold, then canonical decomposition, the marks whose base is in a `strip` range removed, then composition. */
  const sfold = (/** @type {string} */ s) => {
    const f = identity.fold(s);
    if (isAscii(f)) return f;
    let out = '';
    let baseStrips = false;
    for (const ch of identity.nfd(f)) {
      const cp = /** @type {number} */ (ch.codePointAt(0));
      if (isMark(cp)) {
        if (!baseStrips) out += ch;
        continue;
      }
      baseStrips = classOfRange(cp) === 'strip';
      out += ch;
    }
    return identity.nfc(out);
  };

  /** The words of a text, in reading order, repeats kept. */
  const wordsOfFolded = (/** @type {string} */ f) => {
    /** @type {string[]} */
    const words = [];
    if (isAscii(f)) {
      for (const w of f.split(/[^0-9a-z]+/)) if (w !== '') words.push(w);
      return words;
    }
    /** @type {number[]} */
    let stretch = [];
    let stretchNospace = false;
    const fromCodePoints = (/** @type {number[]} */ cps) => {
      if (cps.length <= 4096) return String.fromCodePoint(...cps);
      let out = '';
      for (let i = 0; i < cps.length; i += 4096) out += String.fromCodePoint(...cps.slice(i, i + 4096));
      return out;
    };
    const flush = () => {
      if (stretch.length === 0) return;
      if (!stretchNospace) words.push(fromCodePoints(stretch));
      else if (stretch.length === 1) words.push(String.fromCodePoint(stretch[0]));
      else for (let i = 0; i + 1 < stretch.length; i++) words.push(String.fromCodePoint(stretch[i], stretch[i + 1]));
      stretch = [];
    };
    for (const ch of f) {
      const cp = /** @type {number} */ (ch.codePointAt(0));
      if (!isWordChar(cp)) {
        flush();
        continue;
      }
      // A mark stays with the stretch it follows; any other character starts a stretch of its own kind.
      /** @type {boolean} */
      const nospace = isMark(cp) && stretch.length > 0 ? stretchNospace : classOfRange(cp) === 'nospace';
      if (stretch.length > 0 && nospace !== stretchNospace) flush();
      stretchNospace = nospace;
      stretch.push(cp);
    }
    flush();
    return words;
  };

  return {
    sfold,
    isNospace: (cp) => classOfRange(cp) === 'nospace',
    // A number written in groups holds the word of its digits too: `5 000` holds `5`, `000` and `5000`.
    words: (s) => {
      if (!s) return [];
      const text = String(s);
      const words = wordsOfFolded(sfold(text));
      const joined = joinDigitGroups(text);
      return joined === text ? words : [...words, ...wordsOfFolded(sfold(joined)).filter((w) => !words.includes(w))];
    },
  };
}

// A number written in groups is found by its digits: a digit group separator is removed wherever it stands between
// an ASCII digit and exactly three ASCII digits that no ASCII letter, digit or `_` follows. The separators are the
// space, U+00A0, U+202F, U+2009, `'` and U+2019, written as escapes so that no space of another kind hides here.
const DIGIT_GROUP_RE = /(?<=\d)[ \u00A0\u202F\u2009'\u2019](?=\d{3}(?!\w))/g;

/** A text with the separators of its digit groups removed: `1'250` and `1 250` become `1250`. @param {string} text */
export function joinDigitGroups(text) {
  return String(text).replace(DIGIT_GROUP_RE, '');
}
