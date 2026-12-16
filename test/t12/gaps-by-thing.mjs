// The gap rules of FUSION-v2 (2.1.3), which go by thing: a fault in a file gives x a gap only when the thing that
// is out is one that x could read (a rule of its chain, a head line, an adopted rule, a thing its uses meet). Used
// only by the variant `by-thing` of test/t12/variant.mjs, in place of src/core/m/gaps.mjs, so that the pair
// generator must find the violations of T12 that the toy reader of the design found for these rules.

import { atOrBelow } from '../../src/core/m/paths.mjs';

/**
 * @typedef {import('../../src/core/m/model.mjs').Thing} Thing
 * @typedef {import('../../src/core/m/model.mjs').Part} Part
 * @typedef {import('../../src/core/m/model.mjs').Ref} Ref
 * @typedef {import('../../src/core/m/model.mjs').FileRec} FileRec
 * @typedef {import('../../src/core/m/model.mjs').Finding} Finding
 * @typedef {import('../../src/core/m/report.mjs').Report} Report
 * @typedef {{ x: Thing | Part, rule: number, cause: Finding, withheld: boolean }} Gap
 */

/**
 * The out items of a file, of one kind of thing.
 * @param {Report} report @param {FileRec} file @param {string} kind
 * @returns {Finding[]}
 */
const outItemsOf = (report, file, kind) => (report.outItems.get(file.path) ?? []).filter((f) => f.thing?.kind === kind);

/** @param {Ref} ref */
const scopeOrReplace = (ref) => ref.use === 'Applies to' || ref.use === 'Replaces';

/**
 * The causes by which an `Adopts:` line gives a gap under rule G3 of v2, and the dark field lines of what it
 * adopts under G7.
 * @param {Report} report @param {Ref} ref @param {(c: Finding, rule: number) => void} add
 */
function adoption(report, ref, add) {
  if (ref.cause) add(ref.cause, 3);
  const t = ref.target?.thing;
  if (!t) return;
  if ('kind' in t) {
    const out = report.thingOut(t);
    if (out) add(out, 3);
    for (const r of t.refs) if (r.cause && scopeOrReplace(r)) add(r.cause, 7);
    return;
  }
  const whole = report.fileOut(t.face);
  if (whole) add(whole, 3);
  for (const f of outItemsOf(report, t.face, 'rule')) add(f, 3);
}

/**
 * The gaps of x by the rules of v2, one per cause, with the smallest rule.
 * @param {{ report: Report, g4: Map<string, Finding> }} s
 * @param {Thing | Part} x
 * @param {{ chain: Part[], adopts: Ref[], feeding: Ref[], files: FileRec[] }} reach
 * @returns {Gap[]}
 */
export function gapsOf(s, x, reach) {
  /** @type {Map<string, Gap>} */
  const gaps = new Map();
  const add = (/** @type {Finding} */ cause, /** @type {number} */ rule) => {
    const key = `${cause.code}\n${cause.place}\n${cause.argument}`;
    const old = gaps.get(key);
    if (!old || old.rule > rule) gaps.set(key, { x, rule, cause, withheld: cause.unit === 'package' });
  };
  for (const q of reach.chain) place(s.report, q, add);
  for (const ref of reach.adopts) adoption(s.report, ref, add);
  for (const ref of reach.feeding) if (ref.cause) add(ref.cause, 4);
  for (const whole of reach.files.map((f) => s.report.fileOut(f))) if (whole) add(whole, 4);
  const dir = 'kind' in x ? x.file.dir : x.dir;
  for (const [d, cause] of s.g4) if (atOrBelow(dir, d)) add(cause, 6);
  return [...gaps.values()];
}

/**
 * G1, G2 and G7 of v2 for one part of the chain: its face out or a head line of it out (G1), a rule of it out
 * (G2), a rule of it with a dark scope or replacement line (G7).
 * @param {Report} report @param {Part} q @param {(c: Finding, rule: number) => void} add
 */
function place(report, q, add) {
  const whole = report.fileOut(q.face);
  if (whole) add(whole, 1);
  for (const f of outItemsOf(report, q.face, 'head')) add(f, 1);
  for (const f of outItemsOf(report, q.face, 'rule')) add(f, 2);
  for (const r of q.rules.flatMap((rule) => rule.refs)) if (r.cause && scopeOrReplace(r)) add(r.cause, 7);
}
