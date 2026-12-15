// Operation `facts`: the facts of the state, or those of the relations asked for, in the order of the facts text
// (program §2.6, `facts`).

import { RELATION_SET } from '../core/facts.mjs';
import { RefusalError } from '../core/envelope.mjs';
import { computeHint } from '../core/hints.mjs';

/**
 * `base facts [<relation>...]` (program §2.6): the lines of the facts text, as JSON arrays in the order of the text,
 * all of them or only those of the relations named. A facts text of an invalid state is given too: it is how such a
 * state is read.
 * @param {object} stateObj the state read @param {string[]} relations names of relations, none for every line
 * @param {Map<string, string>} catalog the messages, for the hint of a refusal
 * @returns {{ exit: 0, result: { lines: Array<Array> } }}
 * @throws {RefusalError} R01 `unknown word`, with the nearest relation in its hint, for a name that is no relation
 */
export function opFacts(stateObj, relations, catalog) {
  const relSet = new Set();
  for (const r of relations) {
    if (!RELATION_SET.has(r)) {
      const hint = computeHint(r, [...RELATION_SET], false, catalog);
      throw new RefusalError('R01', 'unknown word', r, { result: { hint } });
    }
    relSet.add(r);
  }

  const lines =
    relSet.size === 0
      ? stateObj.facts.lines.map((l) => l.arr)
      : stateObj.facts.lines.filter((l) => relSet.has(l.rel)).map((l) => l.arr);

  return {
    exit: 0,
    result: { lines },
  };
}
