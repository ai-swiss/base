// The result of `why` in the form of Part 1 of the program text (I.5.4, form 3 / AR2 B).

import { toObjects } from './rows.mjs';

// The members of the result, in the order of the table of I.5.4.
const MEMBERS = [
  'gaps', 'rule', 'way_of_working', 'answer', 'reason', 'replacer', 'scope', 'part_of_the_rule', 'chain', 'callers', 'reaches',
  'provisional', 'history',
];

/**
 * The result of `why` as the operation computed it, in form 3 (AR2 B).
 * @param {any} r the result
 * @returns {{ result: any }}
 */
export function whyForm(r) {
  for (const m of MEMBERS) if (!Object.hasOwn(r, m)) throw new Error(`the result of why lacks the member ${m} of Part 1 (I.5.4)`);
  const shaped = {
    ...r,
    scope: toObjects(r.scope, ['target', 'holds']),
    chain: toObjects(r.chain, ['part']),
    reaches: toObjects(r.reaches, ['x', 'answer', 'replacer']),
  };
  return { result: Object.fromEntries(MEMBERS.map((m) => [m, shaped[m]])) };
}
