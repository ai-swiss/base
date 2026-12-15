// The result of `keep` in the form of Part 1 of the program text (I.5.8), and what `keep` and `undo` share to give
// it: the reasons of a path not placed, and the remarks of a writing call as head entries (I.4.2).

import { headEntry } from '../../core/next.mjs';
import { cmpBytes } from '../../core/order.mjs';

/** The members of the result of `keep`, in the order of its table. */
const KEEP_MEMBERS = ['outcome', 'reason', 'witness', 'not_placed', 'pages', 'proposal_files_removed', 'hooks', 'commands'];

/** The reasons of the placing routine (I.5.8) plus OS-level stale handle, which keep their words under `undo` and after a tool. */
const PLACING_REASONS = ['changed during keep', 'link on the path', 'blocked by another program', 'not written', 'stale file handle'];

/**
 * The paths a placing left, as `[{path, reason}]` sorted by path, each once, from what the layer under consent
 * reports (src/core/consent.mjs), each reason one of the four of the placing routine:
 * - `link on the path, written at <real path> ...`, a link found after the write, keeps the cause, names the real
 *   path written, and states whether it was removed or left there (I.5.7);
 * - `agreed bytes missing` (the object to place could not be read back from the store) and `put back` (the finish of
 *   an interrupted keep found a save of another program where the agreed bytes were to go, and put it back) are
 *   `changed during keep`: another program changed the store or the path while the keep was not done;
 * - `moved to the undone store` is no path left: the target holds the new bytes, and the save that stood in the way
 *   is named by the state line `displaced`.
 * A reason of another word is a defect of the layer, said here rather than printed.
 * @param {Array<{ path: string, reason: string }>} reported
 * @returns {Array<{ path: string, reason: string }>}
 */
export function placingLeft(reported) {
  const out = new Map();
  for (const { path, reason } of reported) {
    let r = reason;
    if (r === 'moved to the undone store') continue;
    if (r === 'agreed bytes missing' || r === 'put back') r = 'changed during keep';
    else if (!PLACING_REASONS.includes(r) && !r.startsWith('link on the path, written at ')) {
      throw new Error(`src/core/consent.mjs reported the path ${path} not placed for "${reason}", which is no reason of the placing routine (Part 1, I.5.8); src/ops/forms/keep.mjs maps each reason it knows`);
    }
    if (!out.has(path)) out.set(path, { path, reason: r });
  }
  return [...out.values()].sort((a, b) => cmpBytes(a.path, b.path));
}

/**
 * The remarks of a writing call as head entries of the rows of `lines.tsv` (I.4.2): the finish of an interrupted run,
 * with its tool and the number of paths its return listed, the finish of an interrupted keep, with its witness and
 * the number of paths it placed, then each remark of the layer under consent. A remark of another form is a defect of
 * the layer, said here.
 * @param {{ witness: string, placed: number } | null | undefined} finished
 * @param {Iterable<string>} remarks
 * @param {{ tool: string, rows: unknown[] } | null} [finishedRun]
 */
export function remarkEntries(finished, remarks, finishedRun = null) {
  const out = [];
  if (finishedRun) out.push(headEntry('finished-an-interrupted-run', [finishedRun.tool, finishedRun.rows.length]));
  if (finished) out.push(headEntry('finished-an-interrupted-keep', [finished.witness, finished.placed]));
  for (const line of remarks) {
    const kept = /^kept state not verified(?:: (.+))?$/.exec(line);
    const index = /^the git index was not updated: (.+)$/.exec(line);
    if (kept) out.push(headEntry('kept-state-not-verified', kept[1] === undefined ? [] : [kept[1]]));
    else if (index) out.push(headEntry('the-git-index-was-not-updated', [index[1]]));
    else throw new Error(`the layer under consent gave the remark "${line}", which is no row of lines.tsv; src/ops/forms/keep.mjs maps each remark it knows`);
  }
  return out;
}

/**
 * The result of `keep` as the operation computed it, in the form of Part 1: the members of its table, in that order.
 * @param {any} r the result
 * @returns {{ result: any }}
 */
export function keepForm(r) {
  const missing = KEEP_MEMBERS.filter((m) => !Object.hasOwn(r, m));
  if (missing.length > 0) throw new Error(`src/ops/keep.mjs computed a result of keep without the members ${missing.join(', ')} of Part 1 (I.5.8)`);
  const entries = KEEP_MEMBERS.map((m) => [m, r[m]]);
  if (r.kept_earlier !== undefined) entries.push(['kept_earlier', r.kept_earlier]);
  return { result: Object.fromEntries(entries) };
}
