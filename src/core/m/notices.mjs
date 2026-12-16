// The notices of stage 4 (3.3, clause 8; 3.4, clause 6; the draft's table of notices), each raised on a partial
// state only where 3.1.8 says it speaks of what is defined.

import { cmpBytes } from '../order.mjs';
import { holds } from './deliver.mjs';
import { firstGap } from './outcome.mjs';
import { lineAt } from './item.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Ref} Ref
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./outcome.mjs').Outcome} Outcome
 * @typedef {import('./report.mjs').Report} Report
 * @typedef {import('./deliver.mjs').Graph} Graph
 * @typedef {{ report: Report, graph: Graph, refs: Ref[], outcomes: Outcome[], rules: Thing[], ways: Thing[],
 *   records: Thing[], instructionFiles: FileRec[] }} NoticeContext
 */

/**
 * N401 and N418: a record against the need of its way of working.
 * @param {NoticeContext} s
 */
function records(s) {
  const byX = new Map(s.outcomes.map((o) => [o.x, o]));
  for (const ref of s.refs) {
    if (ref.use !== 'Record' || s.graph.isOut(/** @type {Thing} */ (ref.source))) continue;
    const record = /** @type {Thing} */ (ref.source);
    if (ref.cause) { s.report.notice('N418', record.address, `${ref.cause.code} ${ref.cause.place}`); continue; }
    const o = ref.target && byX.get(/** @type {Thing} */ (ref.target.thing));
    if (!o) continue;
    if (o.gaps.length > 0) { s.report.notice('N418', record.address, firstGap(o.gaps)); continue; }
    const field = record.fields.find((f) => f.token === 'Record');
    const digest = field ? field.value.slice(field.value.indexOf(' ') + 1) : '';
    if (o.need !== null && digest !== o.need) s.report.notice('N401', record.address, o.x.address);
  }
}

/**
 * The delivery targets whose chain holds a part: the domain of the rules of that part.
 * @param {NoticeContext} s @param {Part} part
 * @returns {Outcome[]}
 */
const domainOf = (s, part) => s.outcomes.filter((o) => o.target && !o.out && o.d.chain.includes(part));

/**
 * N402 and N404, raised only where no target of the rule's domain has a gap.
 * @param {NoticeContext} s
 */
function scopes(s) {
  for (const rule of s.rules) {
    if (s.graph.isOut(rule)) continue;
    const domain = domainOf(s, /** @type {Part} */ (rule.part));
    if (domain.some((o) => o.gaps.length > 0)) continue;
    for (const ref of s.refs) if (ref.source === rule && ref.target && !ref.cause) scopeNotice(s, rule, domain, ref);
  }
}

/**
 * N402 for a `Replaces:` line that meets its rule for no target of the domain, N404 for a scope line that holds for
 * none.
 * @param {NoticeContext} s @param {Thing} rule @param {Outcome[]} domain @param {Ref} ref a reference that resolves
 */
function scopeNotice(s, rule, domain, ref) {
  const target = /** @type {import('./model.mjs').Target} */ (ref.target);
  if (ref.use === 'Replaces') {
    const replaced = /** @type {Thing} */ (target.thing);
    if (!domain.some((o) => o.d.candidates.has(rule) && o.d.candidates.has(replaced))) s.report.notice('N402', rule.address, target.address);
  } else if (ref.use === 'Applies to') {
    if (!domain.some((o) => holdsAt(o, ref))) s.report.notice('N404', rule.address, target.address);
  }
}

/**
 * Whether a scope line holds for a target, whether or not another line of the rule gives the reason first.
 * @param {Outcome} o @param {Ref} ref
 */
const holdsAt = (o, ref) => holds(/** @type {import('./model.mjs').Target} */ (ref.target), o.x, o.d);

/**
 * N405, N419 and N421: what the mark and the `Follows:` lines leave without effect.
 * @param {NoticeContext} s
 */
function followed(s) {
  const damaged = s.instructionFiles.some((f) => s.report.damaging(f).length > 0);
  for (const t of s.ways) {
    if (!t.followedOnly || s.graph.isOut(t) || damaged) continue;
    if (!s.outcomes.some((o) => o.target && 'kind' in o.x && o.d.usedWays.includes(t))) s.report.notice('N405', t.address);
  }
  for (const ref of s.refs) {
    const t = handsToFollowed(s, ref);
    if (t) s.report.notice('N419', lineAt(ref.file, ref.index), t.address);
  }
  unmarkedFollowed(s);
}

/**
 * The followed-only way of working a plain link hands over to, where N419 is raised for it, or null. N419 is raised
 * where the link and its target are read: never from a link that stands in an out unit, and never for a self-link,
 * whose repair (a `Follows:` line naming its own way of working) is E310.
 * @param {NoticeContext} s @param {Ref} ref
 * @returns {Thing | null}
 */
function handsToFollowed(s, ref) {
  const t = thingOf(ref);
  if (ref.use !== 'link' || ref.label !== 'hands-to' || !t || !t.followedOnly || s.graph.isOut(t)) return null;
  if (t === ref.source || (ref.holder && s.graph.isOut(ref.holder)) || s.graph.isOut(/** @type {Thing} */ (ref.source))) return null;
  return t;
}

/**
 * The thing a reference resolves to, when it is a thing and not a part.
 * @param {Ref} ref
 * @returns {Thing | null}
 */
function thingOf(ref) {
  const t = ref.target?.thing;
  return t && 'kind' in t ? t : null;
}

/**
 * N421: a way of working that a `Follows:` line names and that has no `Use when:` line, at its smallest source.
 * @param {NoticeContext} s
 */
function unmarkedFollowed(s) {
  /** @type {Map<Thing, string[]>} */
  const sources = new Map();
  for (const ref of s.refs) {
    const t = thingOf(ref);
    if (ref.use !== 'Follows' || !t || t.hasUseWhen || s.graph.isOut(t) || s.graph.isOut(/** @type {Thing} */ (ref.source))) continue;
    sources.set(t, [...(sources.get(t) ?? []), ref.source.address]);
  }
  for (const [t, from] of sources) s.report.notice('N421', t.address, [...from].sort(cmpBytes)[0]);
}

/**
 * Every notice of stage 4.
 * @param {NoticeContext} s
 */
export function stage4Notices(s) {
  records(s);
  scopes(s);
  followed(s);
}
