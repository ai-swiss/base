// R02 `names nothing` of `at` and `why` (Part 1, I.4.4): no `next:` id, and the result `{"hint": <sentence>}` or
// `null`. The addresses near the one given stand in the sentence of the hint, which is the product's; no member of the
// result lists them.

import { lookupAddressNear } from '../../core/addresses.mjs';
import { RefusalError } from '../../core/envelope.mjs';
import { fillMessage } from '../../core/messages.mjs';

// A hint names at most this many near addresses, then says how many more there are.
const NEAR_SHOWN = 8;

/**
 * The refusal R02 `names nothing` of `address`. `keep` says which near addresses the call could take as given (a way
 * of working for `--brief` and several addresses, a part for `--body`); where it keeps none but some other thing is
 * near, the hint is that of the option (`otherwiseHint`), which says how that thing is read.
 * @param {any} facts @param {string} address @param {any} catalog
 * @param {{ keep?: (address: string) => boolean, otherwiseHint?: string | null }} [opts]
 * @returns {RefusalError}
 */
export function namesNothingHint(facts, address, catalog, { keep = () => true, otherwiseHint = null } = {}) {
  const any = lookupAddressNear(facts, address).map(([a]) => a);
  const near = any.filter(keep);
  /** @type {string | null} */
  let hint = null;
  if (near.length > 0) {
    const shown = near.slice(0, NEAR_SHOWN).join(', ');
    hint = fillMessage(catalog.get(near.length > NEAR_SHOWN ? 'hint names nothing near more' : 'hint names nothing near'), { near: shown, more: near.length - NEAR_SHOWN });
  } else if (any.length > 0 && otherwiseHint !== null) {
    hint = fillMessage(catalog.get(otherwiseHint));
  }
  return new RefusalError('R02', 'names nothing', /** @type {any} */ (address), hint === null ? {} : { result: { hint } });
}
