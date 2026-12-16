// The result of `undo` in the form of Part 1 of the program text (I.5.9): every member of its table, in that order,
// for the three calls `undo <witness>`, `--list` and `--drop`; a member that a call does not give is empty where its
// type is a list or a number, and null where it is an object or the list of `--list` or `--drop`.

/** The members of the result of `undo`, in the order of its table, with their value where a call does not give them. */
const UNDO_MEMBERS = /** @type {Array<[string, any]>} */ ([
  ['outcome', null],
  ['witness', null],
  ['returned', []],
  ['removed', []],
  ['not_returned', []],
  ['pages', null],
  ['dropped', 0],
  ['entries', null],
  ['proposals', null],
  ['by_hand', null],
  ['manifests', null],
  ['would_drop', null],
]);

/**
 * The result of `undo` as the operation computed it, in the form of Part 1.
 * @param {any} r the result
 * @returns {{ result: any }}
 */
export function undoForm(r) {
  const known = new Set(UNDO_MEMBERS.map(([m]) => m));
  const extra = Object.keys(r).filter((m) => !known.has(m));
  if (extra.length > 0) throw new Error(`src/ops/undo.mjs computed a result of undo with the members ${extra.join(', ')}, which Part 1 (I.5.9) does not state`);
  return { result: Object.fromEntries(UNDO_MEMBERS.map(([m, none]) => [m, Object.hasOwn(r, m) ? r[m] : none])) };
}
