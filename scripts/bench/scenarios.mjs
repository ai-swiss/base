// The scenarios of the bench (scripts/bench.mjs `--play --scenarios`, program §2.15): a JSON list, each scenario tied
// to one example of finding or one request, with what the play must do. The file is checked whole, and every address
// it names must name a thing of the kind its key takes, before any play starts.

import { namesNothing } from '../../src/core/addresses.mjs';
import { RefusalError } from '../../src/core/envelope.mjs';
import { displayKind } from '../../src/core/facts.mjs';
import { namesSomething } from './answers.mjs';

const SCENARIO_KEYS = new Set(['example', 'request', 'must_open', 'must_apply', 'must_call', 'must_not_write']);

// The keys that hold a list of addresses, in the order they are checked, with the kind each address must name (null:
// anything a play may open).
const CHECKED_LISTS = [
  ['must_open', null],
  ['must_apply', 'rule'],
  ['must_call', 'tool'],
];

/** An address of a scenario that names nothing is R02 `names nothing`; one of another kind than its key takes, `kind`. */
function checkNamed(facts, address, kind) {
  if (kind === null) {
    if (!namesSomething(facts, address)) throw namesNothing(facts, address);
    return;
  }
  const o = facts.objects.get(address);
  if (!o) throw namesNothing(facts, address);
  if (o.kind !== kind) throw new RefusalError('R02', 'kind', `${address} ${displayKind(o.kind)}`);
}

/** The scenarios of a text, checked whole; `srcLabel` is how a refusal names where the text came from. */
export function parseScenarios(rawText, srcLabel, facts) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);
  }
  if (!Array.isArray(parsed)) {
    throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);
  }
  for (const item of parsed) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);
    }
    for (const k of Object.keys(item)) {
      if (!SCENARIO_KEYS.has(k)) throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);
    }
    const hasEx = item.example !== undefined;
    const hasReq = item.request !== undefined;
    if (hasEx === hasReq) throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);
    if (hasEx && typeof item.example !== 'string') throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);
    if (hasReq && typeof item.request !== 'string') throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);

    const checkKeys = ['must_open', 'must_apply', 'must_call', 'must_not_write'].filter((k) => item[k] !== undefined);
    if (checkKeys.length === 0) throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);

    if (hasEx) {
      const ex = facts.examples.find((e) => e.address === item.example);
      if (!ex) {
        throw namesNothing(facts, item.example);
      }
      if (ex.kind !== 'route') throw new RefusalError('R02', 'kind', `${item.example} example`);
    }

    for (const [key, kind] of CHECKED_LISTS) {
      if (item[key] === undefined) continue;
      if (!Array.isArray(item[key]) || !item[key].every((s) => typeof s === 'string')) {
        throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);
      }
      for (const a of item[key]) checkNamed(facts, a, kind);
    }
    if (item.must_not_write !== undefined && item.must_not_write !== true) {
      throw new RefusalError('R01', 'form', `scenarios: ${srcLabel}`);
    }
  }
  return parsed;
}
