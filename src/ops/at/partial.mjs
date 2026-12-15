// `at` and `why` on a partial state (CONCEPTION 3.1.9; Part 1, I.5.1): an address inside an out unit, or x whose gap is
// withheld, gets a non-answer; every other answer is given whole, with the members that say what was set aside, and
// the head lines of row 12 of Part 1 (I.4.2).

import { RefusalError } from '../../core/envelope.mjs';
import { partPage } from '../../core/views.mjs';
import { gapEntries, linkedEntries, nonAnswer, outUnitAt, partialHead, partialRepair, unreadOf, withheldGap } from '../partial.mjs';

/**
 * The non-answers that stand before any answer about an address. `aboutX(address)` gives what the non-answer of a
 * withheld gap of x adds about x: for `at`, the text of x, or for a part its page (Part 1, I.5.1); `why` gives no
 * reason, so nothing.
 * @param {any} stateObj @param {any} address @param {any} catalog
 * @param {(address: string) => Record<string, any>} [aboutX]
 */
export function gateAddress(stateObj, address, catalog, aboutX = () => ({})) {
  const facts = stateObj.facts;
  if (facts.valid) return;
  // A thing that is not out has its object or part line; a file of F' has a `file` line even inside an out unit.
  const known = facts.objects.has(address) || facts.parts.has(address);
  const out = known ? null : outUnitAt(facts, address);
  if (out) nonAnswer(stateObj, out, catalog);
  const withheld = withheldGap(facts, address);
  if (withheld) {
    const unit = facts.outs.find((/** @type {any} */ o) => o.code === withheld.code && o.place === withheld.place) ?? { unit: 'package', address: withheld.place, code: withheld.code, place: withheld.place };
    try {
      nonAnswer(stateObj, unit, catalog, aboutX(address));
    } catch (err) {
      // The gaps of x are those of its own facts, which name every cause, not only the unit found.
      if (err instanceof RefusalError && err.result) err.result = { ...err.result, gaps: gapEntries(facts, address, catalog) };
      throw err;
    }
  }
}

/**
 * What the non-answer of a withheld gap of x adds about x on `at` (Part 1, I.5.1): for a part its page, for any other
 * thing its text, and no rule.
 * @param {any} stateObj @param {(address: string) => any} textOf the text entry of an address, or null
 * @returns {(address: string) => Record<string, any>}
 */
export function atAboutX(stateObj, textOf) {
  return (address) => {
    const part = stateObj.facts.parts.get(address);
    if (part) return part.title === null ? {} : { page: partPage(stateObj.facts, address) };
    const entry = textOf(address);
    return entry ? { texts: [entry] } : {};
  };
}

/**
 * The members a partial state adds to an answer of `at` or `why` about the things `xs` (Part 1, I.5.1, I.5.3): `gaps`
 * (always, empty for a sound x), `linked`, the `provisional` rules computed without the units out, and the texts set
 * aside printed `unread`; with the head lines of row 12 and the repair of the `next:` line `set-aside`.
 * @param {any} stateObj @param {string[]} xs @param {any} catalog
 */
export function partialMembers(stateObj, xs, catalog) {
  const facts = stateObj.facts;
  const gaps = [];
  const linked = [];
  const provisional = [];
  const unread = [];
  const seen = new Set();
  for (const x of xs) {
    const own = gapEntries(facts, x, catalog);
    for (const g of own) {
      const key = `${g.code}\0${g.place}`;
      if (!seen.has(key)) {
        seen.add(key);
        gaps.push(g);
      }
    }
    linked.push(...linkedEntries(facts, x));
    if (own.length === 0) continue;
    const without = own.map((g) => g.place).join(', ');
    for (const p of facts.provisional) if (p.form === 'delivered' && p.x === x) provisional.push({ rule: p.target, without });
    unread.push(...unreadOf(stateObj, x));
  }
  return { gaps, linked, provisional, unread, head: partialHead(facts, xs, catalog), repair: partialRepair(facts, xs, catalog) };
}
