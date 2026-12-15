// The label of each edge (3.3, clause 4; 3.1.5, The label of a dark link). A field line gives its own label; a link
// takes the label of the kinds of its two ends and of the `Follows:` lines of its source, and a dark link the label
// that the form of its address gives.

/**
 * @typedef {import('./model.mjs').Ref} Ref
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 */

/** @type {Record<string, string>} */
const FIELD_LABELS = {
  Follows: 'follows', 'Applies to': 'applies-to', Replaces: 'replaces', Adopts: 'adopts', Record: 'records', example: 'tests',
};
const CITED = new Set(['information', 'passage', 'table', 'record', 'row', 'tool']);

/** The address a reference names, resolved or dark. @param {Ref} ref */
const named = (ref) => (ref.target ? ref.target.address : ref.address);

/**
 * The form of the path of an address, read in F' (3.2, The label of a dark link): `skill` for a folder that holds
 * `SKILL.md` (or that file), `part` for `.` or a folder that holds `AGENTS.md` (or that file, which names the part,
 * 3.5 step 4), else null.
 * @typedef {(path: string) => 'skill' | 'part' | null} FormOf
 */

/**
 * The label a dark plain link from a way of working takes from the form of its address.
 * @param {string} address @param {FormOf} formOf
 * @returns {string}
 */
function darkForm(address, formOf) {
  const hash = address.indexOf('#');
  const form = formOf(hash < 0 ? address : address.slice(0, hash));
  if (hash < 0 && form === 'skill') return 'hands-to';
  return form === 'part' ? 'mentions' : 'cites';
}

/**
 * The form of a path in a set of files.
 * @param {{ has: (path: string) => boolean }} files the paths of F'
 * @returns {FormOf}
 */
export function formsIn(files) {
  return (path) => {
    if (path === '.' || path === 'AGENTS.md' || path.endsWith('/AGENTS.md')) return 'part';
    if (path === 'SKILL.md' || path.endsWith('/SKILL.md') || files.has(`${path}/SKILL.md`)) return 'skill';
    return files.has(`${path}/AGENTS.md`) ? 'part' : null;
  };
}

/**
 * Sets the label of every reference of a list, by its source.
 * @param {Ref[]} refs @param {FormOf} formOf
 */
export function labelAll(refs, formOf) {
  /** @type {Map<Thing | Part, Set<string>>} */
  const follows = new Map();
  for (const ref of refs) {
    if (ref.use !== 'Follows' || (!ref.target && !ref.cause)) continue;
    const set = follows.get(ref.source) ?? new Set();
    set.add(named(ref));
    follows.set(ref.source, set);
  }
  for (const ref of refs) ref.label = labelOf(ref, follows, formOf);
}

/**
 * The label of one reference, given the targets of the `Follows:` lines of each source.
 * @param {Ref} ref @param {Map<Thing | Part, Set<string>>} follows @param {FormOf} formOf
 * @returns {string}
 */
function labelOf(ref, follows, formOf) {
  if (ref.use !== 'link') return FIELD_LABELS[ref.use] ?? '';
  const fromWay = 'kind' in ref.source && ref.source.kind === 'way';
  if (!fromWay) return 'mentions';
  if (follows.get(ref.source)?.has(named(ref))) return 'follows';
  if (ref.cause) return darkForm(ref.address, formOf);
  const kind = ref.target ? ref.target.kind : '';
  if (kind === 'way') return 'hands-to';
  return CITED.has(kind) ? 'cites' : 'mentions';
}
