// The gates of `at` (Part 1, I.5.3, `gates`): for each tool the answer lists, where the next call of `run` on this
// door stops first, given by firstStop of run-stop.mjs, the one function `run` takes its stop from. It reads the
// allowance file `run` reads with no `--allowances`, or the lines the server read at its start, and decides nothing:
// no gate refuses `at`.

import { allowancesFile, readAllowances } from '../core/allowances.mjs';
import { RefusalError } from '../core/envelope.mjs';
import { resolveRealpath } from '../core/paths.mjs';
import { firstStop } from './run-stop.mjs';
import { inForceOf, readsRootDisk } from './state-head.mjs';

/** @typedef {{ tool: string, gate: string, since: string | null, subject: string | null, cause: string | null }} Gate */
/** @typedef {{ door: 'cli' | 'server', lines: any[] | null, runOffered: boolean }} GateDoor */

/** One gate. @param {string} tool @param {string} gate @param {{ since?: string | null, subject?: string | null, cause?: string | null }} [more] @returns {Gate} */
const gateOf = (tool, gate, { since = null, subject = null, cause = null } = {}) => ({ tool, gate, since, subject, cause });

/**
 * The gate that says a stop of `run` (run-stop.mjs): a refusal of the address or of X1 is `not ready` with its cause,
 * one of the allowance file `unknown` with its cause and argument; then the condition of X2 or X3 that fails, or what
 * the cell asks at each call. A refusal of another code is a defect: firstStop gives none.
 * @param {string} tool @param {import('./run-stop.mjs').Stop} stop @returns {Gate}
 */
function gateOfStop(tool, stop) {
  if ('refusal' in stop) {
    const { code, refusalCause, argument } = stop.refusal;
    if (code === 'R07') return gateOf(tool, 'unknown', { cause: `${refusalCause} ${argument}` });
    if (code === 'R02' || code === 'R03') return gateOf(tool, 'not ready', { cause: refusalCause });
    throw new Error(`gates: firstStop gave the refusal ${code} ${refusalCause}, which no gate says`);
  }
  if ('unmet' in stop) return gateOf(tool, stop.unmet === 'attest needs a person' ? 'never' : 'allowance', { cause: stop.unmet });
  if (stop.cell === 'terminal') return gateOf(tool, 'terminal');
  const line = stop.line === null ? {} : { since: stop.line.date, subject: stop.line.subject };
  return gateOf(tool, stop.cell === 'witness' || stop.cell === 'L+witness' ? 'each call' : 'allowed', line);
}

/**
 * The lines of this root that the door reads, or the refusal R07 that `run` would meet reading them: the lines the
 * server read at its start, or the allowance file of the user on the command line, read once for every tool.
 * @param {string} realRoot @param {GateDoor} door
 * @returns {{ file: string | null, lines: () => any[] }}
 */
function linesOf(realRoot, door) {
  if (door.door === 'server') return { file: null, lines: () => door.lines ?? [] };
  const file = allowancesFile(null);
  try {
    const { mine } = readAllowances(file, realRoot);
    return { file, lines: () => mine };
  } catch (err) {
    if (!(err instanceof RefusalError) || err.code !== 'R07') throw err;
    return { file, lines: () => { throw err; } };
  }
}

/**
 * The member `gates` of `at`: `{door, file, tools}`, one gate per entry of `tools`, in their order; null under
 * `--brief` (door null), whose members are those of 2.7, and where the state read is not the root's disk. A server
 * started without `--run` runs no tool; on another door each gate is the first stop of `run` (run-stop.mjs).
 * @param {any} st the state the call read @param {Array<{ address: string }>} tools @param {GateDoor | null} door
 */
function gatesOf(st, tools, door) {
  if (door === null || !readsRootDisk(st) || st.ref?.kind !== 'disk') return null;
  const { file, lines } = linesOf(resolveRealpath(st.rootDir), door);
  /** @param {string} tool @returns {Gate} */
  const one = (tool) => {
    if (door.door === 'server' && !door.runOffered) return gateOf(tool, 'never', { cause: 'no permission' });
    return gateOfStop(tool, firstStop(st.facts, tool, { door: door.door, lines, held: () => inForceOf(st) }));
  };
  return { door: door.door, file, tools: tools.map((t) => one(t.address)) };
}

/**
 * An answer of `at` with its member `gates`; another answer as it is.
 * @param {any} st @param {any} out @param {GateDoor | null} door null under `--brief`
 */
export function withGates(st, out, door) {
  if (!out || !out.result || typeof out.result !== 'object' || typeof out.result.hint === 'string') return out;
  const tools = Array.isArray(out.result.tools) ? out.result.tools : [];
  return { ...out, result: { ...out.result, gates: gatesOf(st, tools, door) } };
}
