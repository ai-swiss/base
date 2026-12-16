// Damaged files and gaps (3.1.6). A file is damaged by c when it is out by c, lies at or below an entry or a package
// out by c, or holds a unit out by c. gap(x, c) holds for a way of working or a part by one of four rules; x with no
// gap is sound. A gap is withheld when c puts a package out, or puts out an entry of the withheld list and the gap
// holds by G1, G2 or G4; every other gap is shown.

import { RESERVED, stemOf } from './names.mjs';
import { atOrBelow, nameOf, parentOf } from './paths.mjs';
import { trimEnd } from './trim.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Finding} Finding
 * @typedef {import('./report.mjs').Report} Report
 * @typedef {import('./identity.mjs').Identity} Identity
 * @typedef {import('./names.mjs').NamesRefused} NamesRefused
 * @typedef {{ x: Thing | Part, rule: number, cause: Finding, withheld: boolean }} Gap
 */

/** The entries whose name or bytes cannot be handed on: their text is never printed (3.1.6, Withheld). */
const WITHHELD = new Set(['E101', 'E102', 'E103', 'E115', 'E116']);

/**
 * Whether a repair by rename turns a name into the face or the skill file of its folder (gap rule G4).
 * @param {string} name @param {Identity} identity @param {NamesRefused} refused
 * @returns {boolean}
 */
export function g4Name(name, identity, refused) {
  const bare = trimEnd(name, '. ');
  if (bare === 'AGENTS.md' || bare === 'SKILL.md') return true;
  const stem = stemOf(name, identity);
  if (stem === 'agent' || stem === 'skill') return true;
  const short = refused.shortForms.get(identity.fold(name));
  return short === RESERVED[0] || short === RESERVED[1];
}

/**
 * The entries out by a finding that G4 covers, by the folder they stand in.
 * @param {Report} report @param {Identity} identity @param {NamesRefused} refused
 * @returns {Map<string, Finding>}
 */
export function g4Folders(report, identity, refused) {
  /** @type {Map<string, Finding>} */
  const folders = new Map();
  for (const f of report.outs) {
    if (f.unit !== 'entry' || !g4Name(nameOf(f.unitAddress), identity, refused)) continue;
    const dir = parentOf(f.unitAddress);
    if (!folders.has(dir)) folders.set(dir, f);
  }
  return folders;
}

/** @param {Finding} c */
const keyOf = (c) => `${c.code}\n${c.place}\n${c.argument}`;

/**
 * Whether a gap is withheld.
 * @param {Finding} cause @param {number} rule
 */
function withheld(cause, rule) {
  if (cause.unit === 'package') return true;
  return cause.unit === 'entry' && WITHHELD.has(cause.code) && rule !== 3;
}

/**
 * The causes of G2 by one `Adopts:` line: the cause of a dark reference, then what damages the face of its target.
 * @param {Report} report @param {import('./model.mjs').Ref} ref
 * @returns {Finding[]}
 */
function adoptionCauses(report, ref) {
  const causes = ref.cause ? [ref.cause] : [];
  const t = ref.target?.thing;
  if (t) causes.push(...report.damaging('kind' in t ? t.file : t.face));
  return causes;
}

/**
 * The gaps of x: one per cause, with the smallest gap rule that holds for it.
 * @param {{ report: Report, g4: Map<string, Finding> }} s
 * @param {Thing | Part} x
 * @param {{ chain: Part[], adopts: import('./model.mjs').Ref[], feeding: import('./model.mjs').Ref[], files: FileRec[] }} reach
 *   the parts of chain(x), the `Adopts:` lines of those parts, the references that feed uses(x), and the files of
 *   x and of what uses(x) holds
 * @returns {Gap[]}
 */
export function gapsOf(s, x, reach) {
  /** @type {Map<string, Gap>} */
  const gaps = new Map();
  const add = (/** @type {Finding} */ cause, /** @type {number} */ rule) => {
    const key = keyOf(cause);
    const old = gaps.get(key);
    if (!old || old.rule > rule) gaps.set(key, { x, rule, cause, withheld: withheld(cause, rule) });
  };
  for (const q of reach.chain) for (const c of s.report.damaging(q.face)) add(c, 1);
  for (const ref of reach.adopts) for (const c of adoptionCauses(s.report, ref)) add(c, 2);
  for (const file of reach.files) for (const c of s.report.damaging(file)) add(c, 3);
  for (const ref of reach.feeding) if (ref.cause) add(ref.cause, 3);
  for (const cause of nameCauses(s.g4, x)) add(cause, 4);
  return [...gaps.values()];
}

/**
 * The causes of G4 for x: the entries out by a name that a rename turns into a face or a skill file of a folder at
 * or above the folder of x.
 * @param {Map<string, Finding>} g4 @param {Thing | Part} x
 * @returns {Finding[]}
 */
function nameCauses(g4, x) {
  const dir = 'kind' in x ? x.file.dir : x.dir;
  return [...g4].filter(([d]) => atOrBelow(dir, d)).map(([, cause]) => cause);
}
