// The state a lookup answers on (Part 1 of the program text, I.3.3): `find`, `at` and `why` answer on the state in
// force E, so that no rule, example line or script that nobody agreed is delivered or steers a `find`. The answer
// carries the state lines of the root (state-head.mjs) before its own head lines. Where no agreed state exists yet E
// is the disk; where the agreed state cannot be read, a lookup is the non-answer R03 `agreed state unreadable`.

import { RefusalError, stateContext } from '../core/envelope.mjs';
import { deepFreeze } from '../core/freeze.mjs';
import { factsOfTree } from '../core/inforce.mjs';
import { withOutCauses } from './partial.mjs';
import { inForceOf, readsRootDisk, stateHead, withRemarks } from './state-head.mjs';

/**
 * Run a lookup on the state in force of a state read from the root's disk; any other source is read as given. The
 * answer holds, beside its result, `stateRead`: the state lines and the files of `.proposed/` it was given, which
 * withNextLines reads and no envelope prints. Its envelope describes E, the state it answered on (I.3.3): `leaves`
 * gives E's state line, digest and error findings in place of the disk's.
 * @param {string} op @param {any} st the state the call read @param {(e: any) => any} fn the lookup @param {any} catalog
 */
export async function lookupState(op, st, fn, catalog) {
  if (!readsRootDisk(st)) return fn(st);
  const disk = st.disk ?? { files: st.files, other: st.other, dots: st.dots, facts: st.facts };
  const f = /** @type {any} */ (inForceOf(st));
  if (f.K.state === 'unreadable') throw new RefusalError('R03', 'agreed state unreadable', f.K.cause);
  const said = stateHead(op, st, { f });
  // A state already taken in force (`--state in-force`) is E: it is not taken in force a second time.
  // A path out by case 3 or 4 of I.3.4 stands in `unreadable`, and `outCauses` gives the cause printed in place of its code
  // (the state in force of the layer under consent gives both; where it gives neither, nothing is out for them).
  const causes = f.outCauses ?? new Map();
  const e = st.inForce || (f.files === st.files && causes.size === 0) ? { ...st, disk } : { ...st, files: f.files, other: f.other ?? st.other, unreadable: f.unreadable, facts: factsWithCauses(f, disk.dots, causes), disk };
  const out = await fn(e);
  if (out && typeof out === 'object') {
    out.head = withRemarks([...said.head, ...(out.head ?? [])], said.remarks);
    out.stateRead = said;
    if (e.facts !== st.facts && !out.leaves) out.leaves = stateContext(e, catalog);
  }
  return out;
}

// The facts of E with the causes of its paths out, made once for each facts of E that the state in force keeps: the
// kept facts are read by every later call and never written (src/core/freeze.mjs).
/** @type {WeakMap<object, any>} */
const withCausesOf = new WeakMap();

/**
 * The facts of E in which each code of a path out by case 3 or 4 of I.3.4 is its cause: read again from E and changed
 * before anyone reads them, then kept frozen beside the facts they come from.
 * @param {any} f the state in force @param {string[]} dots @param {Map<string, string>} causes
 */
function factsWithCauses(f, dots, causes) {
  if (causes.size === 0) return f.facts;
  let out = withCausesOf.get(f.facts);
  if (out === undefined) {
    out = deepFreeze(withOutCauses(factsOfTree({ files: new Map([...f.files, ...f.dotFiles]), other: f.other, dots, unreadable: f.unreadable }), causes));
    withCausesOf.set(f.facts, out);
  }
  return out;
}
