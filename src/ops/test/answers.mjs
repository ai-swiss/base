// The answer of the module `finding` of `test` (program §7.2, The answer): it is checked whole before any of it is
// used, and an answer of another shape, or that names what the state does not hold, is refused (R08).

import { RefusalError } from '../../core/envelope.mjs';

/** The answer of the module `finding`: `found`, the ways of working it found, and its `module_id` if it gives one. */
export function validateFindingAnswer(ans, facts) {
  const keys = Object.keys(ans);
  for (const k of keys) {
    if (k !== 'found' && k !== 'module_id') throw new RefusalError('R08', 'shape', 'finding');
  }
  if (!Array.isArray(ans.found) || !ans.found.every((x) => typeof x === 'string')) {
    throw new RefusalError('R08', 'shape', 'finding');
  }
  if (ans.module_id !== undefined && typeof ans.module_id !== 'string') {
    throw new RefusalError('R08', 'shape', 'finding');
  }
  // An address that names a part or a file names something of the facts, of another kind than a way of working, so
  // the answer is refused with the cause `kind`; `unknown address` is kept for an address that names nothing at all
  // (program §7.2, The answer).
  for (const a of ans.found) {
    const obj = facts.objects.get(a);
    if (!obj) {
      if (facts.parts.has(a) || facts.files.has(a)) throw new RefusalError('R08', 'address of another kind', `finding ${a}`);
      throw new RefusalError('R08', 'unknown address', `finding ${a}`);
    }
    if (obj.kind !== 'way') throw new RefusalError('R08', 'address of another kind', `finding ${a}`);
  }
  return ans;
}
