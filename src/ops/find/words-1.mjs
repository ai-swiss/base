// The finder `words-1` (CONCEPTION 4.5.2), ring 3: which things are rows of an answer without `--exact`, and their
// order. Its rules: function words, the near rule, the example rule, which words count, the common words, the title
// rule. Its constants are whole numbers read from data/find-constants.tsv, and its order compares whole numbers only.
// The finders of the chain of the gate of finding are this finder with rules taken out (`rules`), each a finder of
// its own name in data/finders.tsv.

import { literalEntry, literalHow } from './literal.mjs';

/**
 * @typedef {import('./things.mjs').Thing} Thing
 * @typedef {import('./request.mjs').RequestWord} RequestWord
 * @typedef {import('./literal.mjs').Entry} Entry
 * @typedef {Record<string, number>} Constants
 * @typedef {{ near: boolean, common: boolean, length: boolean }} Rules
 * @typedef {{ thing: Thing, matched: Entry[] }} Row
 * @typedef {{ met_nothing: string[], not_searched: [string, string][], common: [string, number][] }} FirstLine
 */

/** The order of the labels, from the first to the last. */
const LABEL_RANK = ['way of working', 'rule', 'table', 'tool', 'information', 'part'];
const labelRank = (/** @type {string} */ label) => {
  const i = LABEL_RANK.indexOf(label);
  return i < 0 ? LABEL_RANK.indexOf('information') : i;
};

const length = (/** @type {string} */ w) => [...w].length;
const hasDigit = (/** @type {string} */ w) => /\p{Nd}/u.test(w);

/**
 * The finder over its constants and rules.
 * @param {Constants} k @param {Rules} rules @param {(cp: number) => boolean} isNospace
 */
export function createWords1(k, rules, isNospace) {
  const nospaceWord = (/** @type {string} */ w) => [...w].some((ch) => isNospace(/** @type {number} */ (ch.codePointAt(0))));

  /**
   * @param {{ request: RequestWord[], things: Thing[], functionWords: Set<string> }} q
   * @returns {{ rows: Row[], firstLine: FirstLine }}
   */
  return function answer({ request, things, functionWords }) {
    const isFunction = (/** @type {RequestWord} */ rw) => functionWords.has(rw.word);
    const nearOk = (/** @type {string} */ w) => !functionWords.has(w) && !nospaceWord(w) && !hasDigit(w);

    /** How a request word meets a text word: `=`, `*`, `~`, or null. @param {RequestWord} rw @param {string} tw */
    const howOnce = (rw, tw) => {
      const literal = literalHow(rw, tw);
      if (literal || !rules.near || rw.prefix || rw.word === tw || !nearOk(rw.word) || !nearOk(tw)) return literal;
      const [s, g] = length(rw.word) <= length(tw) ? [[...rw.word], [...tw]] : [[...tw], [...rw.word]];
      if (s.length >= k['near-min'] && g.length - s.length <= k['near-more'] && s.every((c, i) => g[i] === c)) return '~';
      let shared = 0;
      while (shared < s.length && s[shared] === g[shared]) shared++;
      if (s.length >= k['near-both'] && shared >= s.length - k['near-slack'] && g.length - s.length <= k['near-diff']) return '~';
      return null;
    };
    /** @type {Map<string, Map<string, string | null>>} */
    const memo = new Map();
    const how = (/** @type {RequestWord} */ rw, /** @type {string} */ tw) => {
      const m = memo.get(rw.label) ?? new Map();
      memo.set(rw.label, m);
      if (!m.has(tw)) m.set(tw, howOnce(rw, tw));
      return m.get(tw) ?? null;
    };
    const rank = { '=': 0, '*': 1, '~': 2 };
    /** The best word of a list that a request word meets, the first in reading order among the best. */
    const best = (/** @type {RequestWord} */ rw, /** @type {string[]} */ words) => {
      /** @type {[string, string] | null} */
      let found = null;
      for (const tw of words) {
        const h = how(rw, tw);
        if (h && (found === null || rank[/** @type {'=' | '*' | '~'} */ (h)] < rank[/** @type {'=' | '*' | '~'} */ (found[0])])) found = [h, tw];
        if (found && found[0] === '=') break;
      }
      return found;
    };

    const content = request.filter((rw) => !isFunction(rw));
    const n = things.length;

    // Per thing: the field entry of each word that is no function word, and the example line that meets the request.
    /** @type {Map<string, Entry>[]} */
    const fieldHits = things.map(() => new Map());
    /** @type {(Entry[] | null)[]} */
    const exampleHits = things.map(() => null);
    things.forEach((thing, i) => {
      // The entry of a word is the first field it meets literally, else the first it meets by the near rule.
      for (const rw of content) {
        /** @type {Entry | null} */
        let near = null;
        for (const field of /** @type {const} */ (['title', 'when', 'text'])) {
          const b = best(rw, thing.words[field]);
          if (b && b[0] !== '~') {
            fieldHits[i].set(rw.label, [rw.label, b[0], b[1], field, null]);
            near = null;
            break;
          }
          if (b && near === null) near = [rw.label, b[0], b[1], field, null];
        }
        if (near !== null) fieldHits[i].set(rw.label, near);
      }
      for (const ex of thing.examples) {
        /** @type {Entry[]} */
        const got = [];
        for (const rw of content) {
          const b = best(rw, ex.words);
          if (b) got.push([rw.label, b[0], b[1], 'example', ex.line]);
        }
        const meetsRequest = got.length >= 2 || (content.length === 1 && got.length === 1);
        if (meetsRequest && (exampleHits[i] === null || got.length > /** @type {Entry[]} */ (exampleHits[i]).length)) exampleHits[i] = got;
      }
    });

    // A word is common when it meets n things, n >= common-min and common-share * n > the things searched.
    // A function word meets a thing only by the title rule, so it is counted once that rule is known.
    /** @type {Map<string, number>} */
    const metCount = new Map();
    for (const rw of content) {
      let m = 0;
      things.forEach((thing, i) => {
        if (fieldHits[i].has(rw.label) || thing.examples.some((ex) => best(rw, ex.words))) m++;
      });
      metCount.set(rw.label, m);
    }
    const isCommon = (/** @type {RequestWord} */ rw) => {
      const m = /** @type {number} */ (metCount.get(rw.label));
      return rules.common && m >= k['common-min'] && k['common-share'] * m > n;
    };
    const isShort = (/** @type {RequestWord} */ rw) => rules.length && length(rw.word) < k['count-min'] && !hasDigit(rw.word);
    const counts = (/** @type {RequestWord} */ rw, /** @type {Thing} */ thing) =>
      !isFunction(rw) && !isCommon(rw) && (!isShort(rw) || thing.words.title.includes(rw.word));

    // The title rule: when no other word of the request counts for any thing, every function word counts, by `=` and
    // on the field title only.
    const titleRule = content.every((rw) => things.every((t) => !counts(rw, t)));
    for (const rw of request) {
      if (isFunction(rw)) metCount.set(rw.label, titleRule ? things.filter((t) => t.words.title.includes(rw.word)).length : 0);
    }

    /** @type {Row[]} */
    const rows = [];
    things.forEach((thing, i) => {
      /** @type {Entry[]} */
      const matched = [];
      const ex = exampleHits[i];
      if (ex) matched.push(...ex);
      for (const rw of request) {
        if (isFunction(rw)) {
          if (titleRule && !isCommon(rw) && thing.words.title.includes(rw.word)) matched.push([rw.label, '=', rw.word, 'title', null]);
          continue;
        }
        const hit = fieldHits[i].get(rw.label);
        if (hit && counts(rw, thing)) matched.push(hit);
      }
      if (matched.length > 0) rows.push({ thing, matched });
    });

    // The order compares whole numbers: an example line met first; the different request words in `matched`, then
    // in the title, then in the when value; the entries by `=` or `*`; the label; the address.
    const keyOf = (/** @type {Row} */ r) => {
      const words = new Set(r.matched.map((e) => e[0]));
      const inField = (/** @type {string} */ f) => new Set(r.matched.filter((e) => e[3] === f).map((e) => e[0])).size;
      return [
        r.matched.some((e) => e[3] === 'example') ? 0 : 1,
        -words.size,
        -inField('title'),
        -inField('when'),
        -r.matched.filter((e) => e[1] === '=' || e[1] === '*').length,
        labelRank(r.thing.label),
      ];
    };
    const keys = new Map(rows.map((r) => [r, keyOf(r)]));
    // The things come in ascending order of address, and the sort is stable: equal keys keep that order.
    rows.sort((a, b) => firstDifference(/** @type {number[]} */ (keys.get(a)), /** @type {number[]} */ (keys.get(b))));

    return { rows, firstLine: firstLineOf(request, things, rows, { isCommon, isFunction, isShort, metCount, titleRule }) };
  };
}

/** The first difference of two lists of whole numbers of one length, or 0. @param {number[]} a @param {number[]} b */
function firstDifference(a, b) {
  const j = a.findIndex((x, i) => x !== b[i]);
  return j === -1 ? 0 : a[j] - b[j];
}

/**
 * The first line: each request word that leaves a thing it meets literally out of the rows, or that is in no
 * `matched` entry, is named once, by the first test that holds: common; a function word; too short to count; one
 * word of an example line that did not meet the request; otherwise it met nothing. So every thing a word meets
 * literally is a row or the word is named (law 1), and a word under `met nothing:` meets no thing literally (law 2).
 * @param {RequestWord[]} request @param {Thing[]} things @param {Row[]} rows @param {any} t
 * @returns {FirstLine}
 */
function firstLineOf(request, things, rows, { isCommon, isFunction, isShort, metCount, titleRule }) {
  const rowSet = new Set(rows.map((r) => r.thing));
  const inMatched = new Set(rows.flatMap((r) => r.matched.map((e) => e[0])));
  /** @type {FirstLine} */
  const line = { met_nothing: [], not_searched: [], common: [] };
  for (const rw of request) {
    const literal = things.filter((t) => literalEntry(rw, t) !== null);
    const leftOut = literal.some((t) => !rowSet.has(t));
    if (inMatched.has(rw.label) && !leftOut) continue;
    if (isCommon(rw)) line.common.push([rw.label, /** @type {number} */ (metCount.get(rw.label))]);
    else if (isFunction(rw)) line.not_searched.push([rw.label, titleRule ? 'function word, searched in titles only' : 'function word']);
    else if (isShort(rw)) line.not_searched.push([rw.label, 'short']);
    else if (literal.length > 0) line.not_searched.push([rw.label, 'one word of an example']);
    else line.met_nothing.push(rw.label);
  }
  return line;
}
