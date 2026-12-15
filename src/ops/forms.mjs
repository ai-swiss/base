// The result of each standard operation in the form Part 1 of the program text gives it (I.4.1, I.5): every member of
// the table of the operation, in the order of that table, `null` or empty where it does not apply, and `columns`
// naming the members of each list of arrays. An operation computes what it needs in the shape its own code reads
// (`next:` lines, the aliases of Studio); this one step, taken after the `next:` lines are made, gives the result its
// form, on the command line and on the server alike.

import { atForm } from './forms/at.mjs';
import { changeForm } from './forms/change.mjs';
import { checkForm } from './forms/check.mjs';
import { findForm } from './forms/find.mjs';
import { keepForm } from './forms/keep.mjs';
import { runForm } from './forms/run.mjs';
import { undoForm } from './forms/undo.mjs';
import { whyForm } from './forms/why.mjs';

/**
 * Operation name -> the function that gives its result the form of Part 1: it takes the result as the operation
 * computed it and the whole answer, and returns `{ result }`.
 * @type {Record<string, (result: any, out: any) => { result: any }>}
 */
// `connect` is a spelling of `change --put` and answers with its result (CONCEPTION 6.1).
const RESULT_FORMS = {
  find: findForm, at: atForm, why: whyForm, check: checkForm, change: changeForm,
  connect: (r, out) => (Object.hasOwn(r, 'patch') ? changeForm(r, out) : { result: r }),
  keep: keepForm, undo: undoForm, run: runForm,
};

/**
 * The answer `out` with its result in the form of its operation; an answer with no result, or of an operation that
 * has no form here, is returned as it is.
 * @param {string} op @param {any} out
 */
export function withResultForm(op, out) {
  if (!out || typeof out !== 'object' || !out.result || typeof out.result !== 'object' || !Object.hasOwn(RESULT_FORMS, op)) return out;
  const { result } = RESULT_FORMS[op](out.result, out);
  return { ...out, result };
}
