// The result of `run` in the form of Part 1 of the program text (I.5.10, form 3 / AR2 B).

import { toObjects } from './rows.mjs';

/** The members of the result of `run`, in the order of the table of I.5.10. */
const RUN_MEMBERS = Object.freeze(['tool', 'connector', 'inputs', 'effect', 'script', 'closure', 'digest', 'allowance',
  'environment', 'env', 'executed', 'code', 'output', 'wrote', 'witness']);

/**
 * The result of `run` in form 3 (AR2 B): `inputs` holds named `{ name, value }` objects.
 * @param {any} r the result
 * @returns {{ result: any }}
 */
export function runForm(r) {
  const missing = RUN_MEMBERS.filter((m) => !Object.hasOwn(r, m));
  if (missing.length) throw new Error(`run: the result lacks the members ${missing.join(', ')} of Part 1, I.5.10 (src/ops/run.mjs)`);
  const shaped = { ...r, inputs: toObjects(r.inputs, ['name', 'value']) };
  return { result: Object.fromEntries(RUN_MEMBERS.map((m) => [m, shaped[m]])) };
}
