// After stratum 4: for every way of working and every part, its gaps, and for every delivery target its delivery
// lines when it is sound or its provisional lines when it has a gap and is not out (3.1.7); then the notices that
// read delivery (3.1.8, Notices on a partial state).

import { cmpBytes } from '../order.mjs';
import { deliver, inPackage } from './deliver.mjs';
import { needDigest, textDigest } from './digest.mjs';
import { gapsOf } from './gaps.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Ref} Ref
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Finding} Finding
 * @typedef {import('./deliver.mjs').Graph} Graph
 * @typedef {import('./deliver.mjs').Delivery} Delivery
 * @typedef {import('./gaps.mjs').Gap} Gap
 * @typedef {import('./report.mjs').Report} Report
 * @typedef {(...members: Array<string | number | null>) => void} Put
 * @typedef {{ x: Thing | Part, out: boolean, target: boolean, d: Delivery, gaps: Gap[], need: string | null }} Outcome
 */

/** The digest of the head of a part, the text of a part as a member of its need. @param {Part} part */
export const headDigest = (part) => (part.titleIndex < 0 ? null : textDigest(part.face, 1, part.headLast));

/**
 * The digest of what a `uses` member names.
 * @param {Delivery['uses'] extends Map<string, infer V> ? V : never} t
 * @returns {string}
 */
function digestOfUsed(t) {
  if (t.kind === 'file') return `sha256:${('file' in t ? t.file.digest : '') ?? ''}`;
  const thing = /** @type {Thing} */ ('thing' in t ? t.thing : null);
  return thing.digest;
}

/**
 * The files whose damage reaches x through what it uses (gap rule G3): its own file, the files of the things in
 * uses(x), and the files of the code closures.
 * @param {Thing | Part} x @param {Delivery} d
 * @returns {FileRec[]}
 */
function filesOfUse(x, d) {
  if (!('kind' in x)) return [];
  /** @type {FileRec[]} */
  const files = [x.file];
  for (const t of d.uses.values()) {
    if ('file' in t) files.push(t.file);
    else if (t.thing && 'kind' in t.thing) files.push(t.thing.file);
  }
  return files;
}

/**
 * The outcome of every way of working and part.
 * @param {{ graph: Graph, report: Report, g4: Map<string, Finding>, refsBy: Map<Thing | Part, Ref[]> }} s
 * @param {Array<Thing | Part>} xs
 * @returns {Outcome[]}
 */
export function outcomes(s, xs) {
  return xs.map((x) => {
    const out = 'kind' in x && s.graph.isOut(x);
    const d = deliver(s.graph, x);
    const adopts = d.chain.flatMap((q) => (s.refsBy.get(q) ?? []).filter((r) => r.use === 'Adopts'));
    const gaps = gapsOf(s, x, { chain: d.chain, adopts, feeding: d.feeding, files: filesOfUse(x, d) });
    const target = !('kind' in x) || !x.followedOnly;
    const self = 'kind' in x ? x.digest : headDigest(x);
    /** @type {Array<[string, string]>} */
    const members = [[self ?? '', inPackage(x.address, d.pkg)]];
    for (const [address, t] of d.uses) members.push([digestOfUsed(t), inPackage(address, d.pkg)]);
    for (const rule of d.delivered) members.push([rule.digest, inPackage(rule.address, d.pkg)]);
    return { x, out, target, d, gaps, need: target && !out && gaps.length === 0 ? needDigest(members) : null };
  });
}

/**
 * The `gap`, delivery and provisional lines of the outcomes.
 * @param {Put} put @param {Outcome[]} all
 */
export function deliveryLines(put, all) {
  for (const o of all) {
    const x = o.x.address;
    for (const g of o.gaps) put('gap', x, g.rule, g.cause.code, g.cause.place, g.withheld ? 'withheld' : 'shown');
    if (!o.target || o.out) continue;
    if (o.need !== null) soundLines(put, o, o.need);
    else provisionalLines(put, o);
  }
}

/**
 * The delivery lines of a sound target.
 * @param {Put} put @param {Outcome} o @param {string} need
 */
function soundLines(put, o, need) {
  const x = o.x.address;
  for (const [rule, reason] of o.d.candidates) put('candidate', rule.address, x, reason);
  for (const rule of o.d.delivered) put('delivered', rule.address, x);
  for (const [rule, by] of o.d.replaced) put('replaced', rule.address, x, by.address);
  for (const address of o.d.uses.keys()) put('uses', x, address);
  put('need', x, need);
}

/**
 * The provisional lines of a target with a gap.
 * @param {Put} put @param {Outcome} o
 */
function provisionalLines(put, o) {
  const x = o.x.address;
  for (const rule of o.d.delivered) put('provisional', 'delivered', x, rule.address, /** @type {string} */ (o.d.candidates.get(rule)));
  for (const address of o.d.uses.keys()) put('provisional', 'uses', x, address);
}

/**
 * The first gap of a way of working, in the order of the facts, as `<code> <place>`.
 * @param {Gap[]} gaps
 * @returns {string}
 */
export function firstGap(gaps) {
  const sorted = [...gaps].sort((a, b) => cmpBytes(`${a.cause.code} ${a.cause.place}`, `${b.cause.code} ${b.cause.place}`));
  return `${sorted[0].cause.code} ${sorted[0].cause.place}`;
}
