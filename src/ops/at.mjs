// Operation `at` (Part 1, I.5.3): what one address names with the texts a session reads for it, or several ways of
// working read together; `at <part>` gives the page of the part, and with --body the rules in force there; --brief
// keeps a way of working and its delivered rules alone; --pack fits the texts to a budget.

import { RefusalError } from '../core/envelope.mjs';
import { headEntry } from '../core/next.mjs';
import { cmpBytes } from '../core/order.mjs';
import { opAtOne } from './at/one.mjs';
import { atAboutX, gateAddress, partialMembers } from './at/partial.mjs';
import { opAtSeveral } from './at/several.mjs';
import { buildTextEntry } from './at/texts.mjs';
import { refuseNone } from './partial.mjs';

/**
 * `base at <address>...` (Part 1, I.5.3).
 * @param {any} stateObj the state read, with its facts, and its files unless the source is a facts text
 * @param {{ addresses: string[], body?: boolean, brief?: boolean, pack?: number|null }} options the addresses (one or
 *   more; repeated addresses are one); --body (a part only), --brief (ways of working only) and --pack
 * @param {any} catalog the messages, for the hints of the refusals and the repairs of the gaps
 * @returns {{ exit: 0, result: any, head: any[] }} the members of Part 1 and, for the `next:` lines of
 *   the answer, `kind` (what the address names), `partial_repair` (the repair the line `set-aside` offers) and `tidy`
 *   (a notice whose repair the line `tidy` proposes is raised in the thing opened)
 * @throws {RefusalError} R01 `together`, `form` or `source` for the options; R03 `no BASE folder`, `withheld` or
 *   `set aside` (I.5.1); R02 `names nothing` (with a hint that names the near addresses), `kind` (with the hint of
 *   --body, --brief or several addresses) or `no row` for an address
 */
export function opAt(stateObj, { addresses, body = false, brief = false, pack = null }, catalog) {
  if (body && brief) throw new RefusalError('R01', 'together', 'body: not with brief');
  if (pack !== null && (!Number.isInteger(pack) || pack < 1)) {
    throw new RefusalError('R01', 'form', String(pack));
  }

  const facts = stateObj.facts;
  refuseNone(facts);
  const asked = [...new Set(addresses)];
  const aboutX = atAboutX(stateObj, (a) => (stateObj.files ? buildTextEntry(facts, stateObj.files, a) : null));
  for (const a of asked) gateAddress(stateObj, a, catalog, aboutX);
  const options = { body, brief, pack };
  const answer = asked.length > 1 ? opAtSeveral(stateObj, asked, options, catalog) : opAtOne(stateObj, asked[0], options, catalog);
  const xs = Array.isArray(answer.result.address) ? answer.result.address : [answer.result.address];
  const { head, repair, ...members } = partialMembers(stateObj, xs, catalog);
  return { ...answer, result: { ...answer.result, ...members, partial_repair: repair, tidy: tidyIn(facts, xs) }, head: [...head, ...conflictedCopies(facts, xs)] };
}

/**
 * The head lines `conflicted-copy-of` of `at` on a part (Part 1, I.4.2, row 13): one per conflicted copy (N420) that
 * stands in the folder of the part itself, with the reserved name it copies, in the order of the paths of the copies.
 * @param {any} facts @param {string[]} xs the addresses opened
 * @returns {any[]}
 */
function conflictedCopies(facts, xs) {
  const folders = xs.filter((x) => facts.parts.has(x)).map((x) => (x === '.' ? '' : `${x}/`));
  const inFolder = (/** @type {string} */ path) => folders.some((d) => path.startsWith(d) && !path.slice(d.length).includes('/'));
  return facts.findings.filter((/** @type {any} */ f) => f.code === 'N420' && inFolder(f.place))
    .sort((/** @type {any} */ a, /** @type {any} */ b) => cmpBytes(a.place, b.place))
    .map((/** @type {any} */ f) => headEntry('conflicted-copy-of', [f.arg]));
}

// The notices whose repair the line `tidy` proposes on `at` (Part 1, I.4.3).
const TIDY_NOTICES = new Set(['N405', 'N408', 'N419', 'N421']);
// A face: its free text belongs to the part, and an N408 there is no repair of the thing opened.
const FACE = /(?:^|\/)(?:AGENTS|SKILL)\.md$/;

/**
 * Whether a notice that `tidy` repairs is raised in one of the things opened: its place is the address of the thing,
 * a passage or a row of it (`<address>#`, `<address>[`), or a line of its file (`<path>:<line>`) where the thing is a
 * whole file; an N408 in the free text of a face excepted.
 * @param {any} facts @param {string[]} xs the addresses opened
 */
function tidyIn(facts, xs) {
  const inThing = (/** @type {string} */ place, /** @type {string} */ x) => {
    if (place === x || place.startsWith(`${x}#`) || place.startsWith(`${x}[`)) return true;
    const colon = place.lastIndexOf(':');
    return colon > 0 && place.slice(0, colon) === x;
  };
  return facts.findings.some((/** @type {any} */ f) => TIDY_NOTICES.has(f.code)
    && !(f.code === 'N408' && FACE.test(f.place.slice(0, f.place.lastIndexOf(':'))))
    && xs.some((x) => inThing(f.place, x)));
}
