// `at` with one address (Part 1, I.5.3): what the address names, with the texts a session reads for it and the members
// of the result of `at`; for a part, its page, and with --body the rules in force there.

import { toolsOfWay } from '../../core/addresses.mjs';
import { RefusalError } from '../../core/envelope.mjs';
import { displayKind, splitRowAddress } from '../../core/facts.mjs';
import { fillMessage } from '../../core/messages.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { facePath } from '../../core/paths.mjs';
import { partPage } from '../../core/views.mjs';
import { thingAt } from '../find/things.mjs';
import { freeTextOf, headOf, labelOf, preApproveOf, proposedOf, toolEntry } from './members.mjs';
import { namesNothingHint } from './near.mjs';
import { resolveRowProbe } from './row.mjs';
import { partRules, thingTexts, wayTexts } from './texts.mjs';
import { walkOfWay } from './walk.mjs';

/**
 * The members of the result of `at`, in the order of Part 1 (I.5.3), each empty or null: an answer fills those that
 * apply to what it names.
 */
export function emptyMembers() {
  return {
    address: /** @type {any} */ (null),
    label: /** @type {any} */ (null),
    title: /** @type {any} */ (null),
    when: /** @type {any} */ (null),
    file: /** @type {any} */ (null),
    file_label: /** @type {string | null} */ (null),
    gaps: /** @type {any[]} */ ([]),
    linked: /** @type {any[]} */ ([]),
    texts: /** @type {any[]} */ ([]),
    delivered: /** @type {any[][]} */ ([]),
    replaced: /** @type {any[][]} */ ([]),
    uses: /** @type {any[][]} */ ([]),
    need: /** @type {string | null} */ (null),
    provisional: /** @type {any[]} */ ([]),
    unread: /** @type {any[]} */ ([]),
    followed_by: /** @type {any[]} */ ([]),
    tools: /** @type {any[]} */ ([]),
    pre_approve: /** @type {any[]} */ ([]),
    free_text: /** @type {any[]} */ ([]),
    proposed: /** @type {any[]} */ ([]),
    omitted: /** @type {any[]} */ ([]),
    walk: /** @type {any[]} */ ([]),
    read_not_delivered: /** @type {any[]} */ ([]),
    delivered_from_beside: /** @type {any[]} */ ([]),
    page: /** @type {string | null} */ (null),
    rules: /** @type {any[] | null} */ (null),
    card: /** @type {string | null} */ (null),
  };
}

/** The title of a rule, as `delivered` and `replaced` give it. @param {any} stateObj @param {string} rule */
const titleOf = (stateObj, rule) => thingAt(stateObj, rule)?.title ?? stateObj.facts.objects.get(rule)?.description ?? '';

/**
 * The lines `delivered`, `replaced` and `uses` of the facts for x (Part 1, I.5.3): `[rule, title, reason]`, the reason
 * of its first `candidate` line; `[rule, title, replacer]`; `[target, label]`.
 * @param {any} stateObj @param {string} x
 */
export function linesFor(stateObj, x) {
  const facts = stateObj.facts;
  const reasonOf = (/** @type {string} */ rule) => facts.candidates.find((/** @type {any} */ c) => c.rule === rule && c.way === x)?.reason ?? '';
  return {
    delivered: facts.delivered.filter((/** @type {any} */ d) => d.way === x).map((/** @type {any} */ d) => [d.rule, titleOf(stateObj, d.rule), reasonOf(d.rule)]),
    replaced: facts.replaced.filter((/** @type {any} */ r) => r.way === x).map((/** @type {any} */ r) => [r.rule, titleOf(stateObj, r.rule), r.replacer]),
    uses: facts.uses.filter((/** @type {any} */ u) => u.way === x).map((/** @type {any} */ u) => [u.target, labelOf(stateObj, u.target)]),
  };
}

/**
 * `at` with one address. The result holds the members of Part 1 and, for the `next:` line of the answer, `kind`: what
 * the address names (`part`, `way of working`, `rule`, `information`, `passage`, `table`, `record`, `tool`, `row`,
 * `example` or `file`).
 * @param {any} stateObj @param {string} addr @param {{ body: boolean, brief: boolean, pack: number | null }} options
 * @param {any} catalog
 */
export function opAtOne(stateObj, addr, { body, brief, pack }, catalog) {
  const facts = stateObj.facts;
  const found = lookupThing(stateObj, addr, () =>
    namesNothingHint(facts, addr, catalog, brief
      ? { keep: (a) => facts.objects.get(a)?.kind === 'way', otherwiseHint: 'hint at brief' }
      : body ? { keep: (a) => facts.parts.has(a), otherwiseHint: 'hint at body' } : {}));

  // `--brief` takes a way of working and nothing else, `--body` a part and nothing else; the hint names the call that
  // reads the address given, so that the refusal does not read as if `at` refused the address itself.
  const wrongKind = (/** @type {string} */ hintCode) => new RefusalError('R02', 'kind', addr, {
    result: { hint: fillMessage(catalog.get(hintCode)) },
  });
  if (brief && found.kind !== 'way of working') throw wrongKind('hint at brief');
  if (body && found.kind !== 'part') throw wrongKind('hint at body');
  if (pack !== null && found.kind === 'part' && !body) throw new RefusalError('R01', 'together', 'pack: on a part, needs body');
  // A page is computed from the facts alone; every other answer prints texts, which a facts text does not hold.
  const printsTexts = found.kind !== 'part' || body;
  if (printsTexts && stateObj.sourceKind === 'facts') throw new RefusalError('R01', 'source', stateObj.ref.raw);

  const x = found.address;
  const result = { ...emptyMembers(), address: x, ...headOf(stateObj, x), pre_approve: preApproveOf(facts, x), free_text: freeTextOf(stateObj, x) };
  /** @type {string[]} */
  const files = [];
  if (found.kind === 'part') {
    const part = facts.parts.get(x);
    Object.assign(result, linesFor(stateObj, x), { need: facts.needs.get(x) ?? null });
    // A part whose face stopped before its title (E230) has no page (3.8, clause 4).
    result.page = part.title === null ? null : partPage(facts, x);
    if (body) result.rules = partRules(facts, stateObj.files, x, { pack });
    files.push(facePath(x), ...(result.rules ?? []).map((/** @type {any} */ t) => t.file));
  } else if (found.kind === 'way of working') {
    const { texts, omitted } = wayTexts(facts, stateObj.files, [x], { brief, pack });
    Object.assign(result, { texts, omitted, need: facts.needs.get(x) ?? null, delivered: linesFor(stateObj, x).delivered });
    if (!brief) {
      Object.assign(result, linesFor(stateObj, x), walkOfWay(facts, found.obj, (a) => labelOf(stateObj, a)));
      result.tools = toolsOfWay(facts, x).map(([t]) => toolEntry(facts, t));
      if (facts.notOffered.has(x)) result.followed_by = followedBy(facts, x);
    }
  } else {
    const { texts, omitted } = thingTexts(facts, stateObj.files, x, { pack, rowLine: found.rowLine ?? null });
    Object.assign(result, { texts, omitted });
    if (found.kind === 'tool') result.tools = [toolEntry(facts, x)];
  }
  files.push(...result.texts.map((/** @type {any} */ t) => t.file));
  result.proposed = proposedOf(stateObj, files);
  return { exit: 0, result: { ...result, kind: found.kind } };
}

/**
 * What one address names, tried in this order: a part, an object, an example, a row that a link names, a file, a row
 * of a table that no link names (resolved by a probe). An address that names none of them is refused by `refuse()`.
 * @param {any} stateObj @param {string} addr @param {() => Error} refuse
 * @returns {{ kind: string, address: string, obj?: any, rowLine?: number | null }}
 */
function lookupThing(stateObj, addr, refuse) {
  const facts = stateObj.facts;
  if (facts.parts.has(addr)) return { kind: 'part', address: addr };
  if (facts.objects.has(addr)) {
    const obj = facts.objects.get(addr);
    return { kind: displayKind(obj.kind), address: addr, obj };
  }
  if (facts.examples.some((/** @type {any} */ e) => e.address === addr)) return { kind: 'example', address: addr };
  const { base: table, suffix } = splitRowAddress(addr);
  if (suffix && facts.edges.some((/** @type {any} */ e) => e.to === addr)) {
    const answer = (facts.rowsByTable.get(addr) || []).find((/** @type {any} */ r) => r.kind === 'answer');
    return { kind: 'row', address: addr, rowLine: answer ? answer.line : null };
  }
  if (facts.files.has(addr)) return { kind: 'file', address: addr };
  if (suffix && facts.objects.get(table)?.kind === 'table') {
    const row = resolveRowProbe(stateObj, addr);
    return { kind: 'row', address: row.address, rowLine: row.rowLine };
  }
  throw refuse();
}

/**
 * A way of working that is followed only (CONCEPTION 3.3, clause 9; Part 1, I.5.3): every way of working that uses it,
 * from the `uses` lines of the facts, those that use only one of its tools included, each with the name of that tool.
 * @param {any} facts @param {string} address
 */
function followedBy(facts, address) {
  const toolName = (/** @type {string} */ a) => {
    const heading = facts.objects.get(a)?.description ?? '';
    return heading.includes(':') ? heading.slice(heading.indexOf(':') + 1).trim() : a.slice(a.indexOf('#') + 1);
  };
  /** @type {Map<string, string | null>} */
  const byWay = new Map();
  for (const u of facts.uses) {
    if (facts.notOffered.has(u.way)) continue;
    if (u.target === address) byWay.set(u.way, null);
    else if (u.target.startsWith(`${address}#`) && facts.objects.get(u.target)?.kind === 'tool' && !byWay.has(u.way)) byWay.set(u.way, toolName(u.target));
  }
  return [...byWay.entries()].sort((a, b) => cmpBytes(a[0], b[0])).map(([a, tool]) => ({ address: a, tool }));
}
