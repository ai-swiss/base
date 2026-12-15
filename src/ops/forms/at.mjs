// The result of `at` in the form of Part 1 of the program text (I.5.3, form 3 / AR2 B).

import { toObjects } from './rows.mjs';

// The members of the result, in the order of the table of I.5.3.
const MEMBERS = [
  'address', 'label', 'title', 'when', 'file', 'file_label', 'gaps', 'linked', 'texts', 'delivered', 'replaced', 'uses', 'need',
  'provisional', 'unread', 'followed_by', 'tools', 'pre_approve', 'free_text', 'proposed', 'omitted', 'walk',
  'read_not_delivered', 'delivered_from_beside', 'page', 'rules', 'card', 'gates',
];

/**
 * The result of `at` as the operation computed it, in form 3 (AR2 B): `delivered`, `replaced` and `uses` as named
 * objects in their declared order.
 * @param {any} r the result
 * @returns {{ result: any }}
 */
export function atForm(r) {
  for (const m of MEMBERS) if (!Object.hasOwn(r, m)) throw new Error(`the result of at lacks the member ${m} of Part 1 (I.5.3)`);
  const shaped = {
    ...r,
    delivered: toObjects(r.delivered, ['rule', 'title', 'reason']),
    replaced: toObjects(r.replaced, ['rule', 'title', 'replacer']),
    uses: toObjects(r.uses, ['target', 'label']),
  };
  return { result: Object.fromEntries(MEMBERS.map((m) => [m, shaped[m]])) };
}
