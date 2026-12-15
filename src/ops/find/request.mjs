// The words of a request (CONCEPTION 4.5.1): the arguments joined by one space, cut as a text is cut, each word once
// in the order given. An argument that ends in `*` makes its last word a prefix word: `l'assur*` gives `l` and the
// prefix `assur*`.

import { RefusalError } from '../../core/envelope.mjs';
import { joinDigitGroups, searchFold } from './fold.mjs';

/** @typedef {{ word: string, prefix: boolean, label: string }} RequestWord */

/**
 * The request words of the arguments. A bare `*`, a `*` after no word, and a request that yields no word are refused.
 * @param {string[]} args @returns {RequestWord[]}
 */
export function requestWords(args) {
  const { words } = searchFold();
  /** @type {RequestWord[]} */
  const out = [];
  const seen = new Set();
  const add = (/** @type {string} */ word, /** @type {boolean} */ prefix) => {
    const label = prefix ? `${word}*` : word;
    if (seen.has(label)) return;
    seen.add(label);
    out.push({ word, prefix, label });
  };
  // Part 1 (I.5.2): the arguments are joined by one space and cut as one request, so digit groups join across
  // arguments (`5` `000` asks for `5000`); an argument that ends in `*` makes the last word cut up to its end a prefix
  // word, and a `*` inside an argument is no prefix.
  const cutRequest = (/** @type {string} */ text) => words(joinDigitGroups(text));
  const request = cutRequest(args.join(' '));
  const prefixAt = new Set();
  args.forEach((arg, i) => {
    if (!arg.endsWith('*')) return;
    if (cutRequest(arg).length === 0) throw new RefusalError('R01', 'form', /** @type {any} */ (arg));
    prefixAt.add(cutRequest(args.slice(0, i + 1).join(' ')).length - 1);
  });
  request.forEach((w, i) => add(w, prefixAt.has(i)));
  if (args.join(' ').trim() !== '' && out.length === 0) throw new RefusalError('R01', 'form', /** @type {any} */ (args.join(' ')));
  return out;
}
