// The first stop of `run` for one tool (Part 1, I.5.10 and I.6.3), in the order `run` meets its tests: the address (a
// gap or an out unit where the disk holds no tool there, R03 `incomplete`; then R02), the values of the call, the
// allowance file (R07), X1 (a gap, R03 `incomplete`; the agreed bytes, R03 `not yet agreed code`), then the cell of the
// table of coverage for the level and the door, test L and X3. `run` raises the stop it gets and the gates of `at`
// print it (gates.mjs): one order for both, so that `at` never announces a stop that `run` does not give.

import { toolAt } from '../core/addresses.mjs';
import { digestOfTool } from '../core/allowances.mjs';
import { toolEffect } from '../core/effect.mjs';
import { RefusalError } from '../core/envelope.mjs';
import { fillMessage } from '../core/messages.mjs';
import { coverageCell, inPackage, listingLine, notAgreedCause } from '../core/run-clause.mjs';
import { incompleteRefusal } from './partial.mjs';

/**
 * A stop: a refusal `run` raises as it is (R02, R03, R07); a condition of X2 or X3 that fails, which `run` refuses
 * with R06 and the result of the call; or the clause met up to what the cell asks at each call, with the line of test
 * L where the cell reads one. `lines` are the allowance lines of the root that the stop was decided on.
 * @typedef {{ refusal: RefusalError }} Refused
 * @typedef {{ unmet: 'attest needs a person' | 'package tool' | 'no allowance', lines: any[] }} Unmet
 * @typedef {{ cell: 'L' | 'L-address' | 'L+witness' | 'witness' | 'terminal', line: any, lines: any[] }} Met
 * @typedef {Refused | Unmet | Met} Stop
 */

/**
 * The first stop of `run` for the tool at `address` on a door.
 * @param {any} facts the facts of the disk @param {string} address
 * @param {{ door: 'cli' | 'server', lines: () => any[], held: () => any, catalog?: any, call?: (() => void) | null }} at
 *   `lines` gives the allowance lines of the root or throws its R07; `held` the reading of the state in force; `call`
 *   tests the values of the call, which only `run` has, and throws their refusal
 * @returns {Stop}
 */
export function firstStop(facts, address, { door, lines, held, catalog = null, call = null }) {
  const atAddress = addressRefusal(facts, address, catalog);
  if (atAddress !== null) return { refusal: atAddress };
  call?.();
  let mine;
  try {
    mine = lines();
  } catch (err) {
    if (err instanceof RefusalError && err.code === 'R07') return { refusal: err };
    throw err;
  }
  const gap = incompleteRefusal(facts, address, catalog);
  if (gap !== null) return { refusal: gap };
  const notAgreed = notAgreedCause(facts, held(), address);
  if (notAgreed !== null) return { refusal: new RefusalError('R03', 'not yet agreed code', /** @type {any} */ (notAgreed.argument)) };
  const cell = coverageCell(toolEffect(facts, address), door);
  if (cell === 'never') return { unmet: 'attest needs a person', lines: mine };
  if (cell === 'witness' || cell === 'terminal') return { cell, line: null, lines: mine };
  const listed = listingLine(mine, address, digestOfTool(facts, address), cell, inPackage(facts, address));
  if (listed.packageRefused) return { unmet: 'package tool', lines: mine };
  if (listed.line === null) return { unmet: 'no allowance', lines: mine };
  return { cell: /** @type {'L' | 'L-address' | 'L+witness'} */ (cell), line: listed.line, lines: mine };
}

/**
 * Test 1 of `run`: the address names a tool the disk holds, or its refusal. A tool inside an out unit, or of a way of
 * working with a gap, that the disk does not hold is R03 `incomplete` (X1: the inputs of a tool set aside are not
 * known); else R02 `names nothing` or `kind`, whose `run-refused` line says the tools near the address.
 * @param {any} facts @param {string} address @param {any} catalog @returns {RefusalError | null}
 */
function addressRefusal(facts, address, catalog) {
  if (!facts.objects.has(address)) {
    const gap = incompleteRefusal(facts, address, catalog);
    if (gap !== null) return gap;
  }
  try {
    toolAt(facts, address);
    return null;
  } catch (err) {
    if (!(err instanceof RefusalError) || err.code !== 'R02') throw err;
    return withNear(err, catalog);
  }
}

/** R02 as `run` gives it: no result, the tools near the address said in the text of `run-refused`. @param {RefusalError} err @param {any} catalog */
function withNear(err, catalog) {
  const plain = new RefusalError(err.code, err.refusalCause, err.argument);
  const near = Array.isArray(err.result?.near) ? err.result.near.map((/** @type {any} */ n) => {
    if (Array.isArray(n)) return n[0];
    return n && typeof n === 'object' ? n.address : n;
  }) : [];
  if (near.length && catalog !== null) {
    const said = [catalog.get(`${err.code} ${err.refusalCause}`), err.argument, fillMessage(catalog.get('hint run near'), { tools: near.join(', ') })];
    /** @type {any} */ (plain).nextText = said.join(' ');
  }
  return plain;
}
