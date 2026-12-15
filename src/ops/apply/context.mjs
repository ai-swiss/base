// What the edits of one change share while the change is applied: the state before, the files being edited, and
// what the edits leave for the steps that follow them.

import { StateBefore } from './before.mjs';
import { note } from './change.mjs';
import { LineEditor } from './editor.mjs';
import { Plan } from './plan.mjs';

/**
 * @param {object} stateObj the state the operation was given (source `disk`)
 * @param {object[]} edits the edits of the change
 * @param {object} config the configuration of the call (`fetch` reads its time limit)
 * @param {{ partial?: boolean }} [opts] `partial`: the lines are read against the state in force, whatever its state
 *   word (CONCEPTION 4.3: a line runs wherever its address resolves in the facts of E); otherwise a state that is
 *   not valid is read as files alone, as `apply` reads it
 */
export function createContext(stateObj, edits, config, opts = {}) {
  const c = makeContext(stateObj, edits, config, opts);
  c.plan.note = (ed, cause, what) => note(c, ed, cause, what);
  return c;
}

function makeContext(stateObj, edits, config, opts) {
  // The files of the change start as a copy of the files of the state before; the edits write only in the copy.
  const files = new Map();
  for (const [k, v] of stateObj.files) files.set(k, Buffer.from(v));
  const before = new StateBefore(stateObj, files, opts);
  return {
    stateObj,
    config,
    edits,
    files,
    before,
    plan: new Plan(edits, before),
    editor: new LineEditor(files),
    /** Old address -> new address of what a move or a new title renamed: the references to it follow. */
    addressMap: new Map(),
    /** New address -> `skill` or `heading-way`, the form that `convert` gave a thing: it is spelled another way. */
    newTargetKind: new Map(),
    /** The files that `start` made: their lines are always shown. */
    startNewFiles: [],
    /** One row per `fetch` for the result: package, repository, tag, folder, number of files, digest. */
    fetched: [],
    /** The entries of the fetched trees that are no regular file, as paths of the root: M reports them. */
    fetchOtherEntries: [],
    /** `{ lineNo, pkgPath }` of each package fetched: it is pinned as if the change said so. */
    pinsOfFetch: [],
    /** `[package, tag, commit written, commit fetched]` for a tag that names another commit than its origin row. */
    tagsMoved: [],
    /** Whether a `fetch` of this change made `packages.md`: a later `fetch` adds its row to that file. */
    originMade: false,
    /** One row per package pinned for the result: package, digest, digest before. */
    pins: [],
    /** The refusals noted for the edit being checked (change.mjs, `note`). */
    noted: [],
    /** What waits until the files that the change writes whole are written: the headings that move into them. */
    afterWholeWrites: [],
  };
}
