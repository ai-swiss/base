// `at` with several addresses (Part 1, I.5.3): ways of working only, read together, in the order asked. `address`,
// `label`, `title`, `when` and `file` are lists, one entry per address; the texts of each are given in the order asked,
// a text already given not again; `delivered`, `replaced`, `uses` and `tools` are the union of their lines.

import { toolsOfWay } from '../../core/addresses.mjs';
import { RefusalError } from '../../core/envelope.mjs';
import { splitRowAddress } from '../../core/facts.mjs';
import { fillMessage } from '../../core/messages.mjs';
import { freeTextOf, headOf, preApproveOf, proposedOf, toolEntry } from './members.mjs';
import { namesNothingHint } from './near.mjs';
import { emptyMembers, linesFor } from './one.mjs';
import { wayTexts } from './texts.mjs';

/**
 * `at` with two addresses or more. The result holds the members of Part 1 and `kind`, `ways of working`, for the
 * `next:` line of the answer.
 * @param {any} stateObj @param {string[]} addresses @param {{ body: boolean, brief: boolean, pack: number | null }} options
 * @param {any} catalog
 */
export function opAtSeveral(stateObj, addresses, { body, brief, pack }, catalog) {
  const facts = stateObj.facts;
  const ways = checkedWays(facts, addresses, brief, catalog);
  // Every address is a way of working, and --body is for a part only: the hint gives the call that reads them.
  if (body) {
    throw new RefusalError('R02', 'kind', ways[0], { result: { hint: fillMessage(catalog.get('hint at body')) } });
  }
  if (stateObj.sourceKind === 'facts') throw new RefusalError('R01', 'source', stateObj.ref.raw);

  const heads = ways.map((w) => headOf(stateObj, w));
  const result = {
    ...emptyMembers(),
    address: ways,
    label: heads.map((h) => h.label),
    title: heads.map((h) => h.title),
    when: heads.map((h) => h.when),
    file: heads.map((h) => h.file),
  };
  const { texts, omitted } = wayTexts(facts, stateObj.files, ways, { brief, pack });
  const lines = ways.map((w) => linesFor(stateObj, w));
  result.texts = texts;
  result.omitted = omitted;
  result.delivered = unionDelivered(lines.map((l) => l.delivered));
  if (!brief) {
    result.replaced = unique(lines.flatMap((l) => l.replaced), (r) => `${r[0]}\0${r[2]}`);
    result.uses = unique(lines.flatMap((l) => l.uses), (u) => u[0]);
    result.tools = unique(ways.flatMap((w) => toolsOfWay(facts, w).map(([t]) => t)), (t) => t).map((t) => toolEntry(facts, t));
  }
  result.pre_approve = unique(ways.flatMap((w) => preApproveOf(facts, w)), (k) => `${k.key}\0${k.value}`);
  result.free_text = unique(ways.flatMap((w) => freeTextOf(stateObj, w)), (f) => f.part);
  result.proposed = proposedOf(stateObj, texts.map((t) => t.file));
  return { exit: 0, result: { ...result, kind: 'ways of working' } };
}

/**
 * The entries of a list, each once by its key, in the order first met.
 * @template T @param {T[]} list @param {(x: T) => string} key @returns {T[]}
 */
function unique(list, key) {
  const seen = new Set();
  return list.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * The rules delivered to any of the ways, in the order first met, each with the reasons of its candidate lines
 * joined by `; `.
 * @param {any[][][]} lists the `delivered` lines of each way
 */
function unionDelivered(lists) {
  /** @type {Map<string, { title: string, reasons: string[] }>} */
  const byRule = new Map();
  for (const [rule, title, reason] of lists.flat()) {
    const known = byRule.get(rule) ?? { title, reasons: [] };
    if (reason !== '' && !known.reasons.includes(reason)) known.reasons.push(reason);
    byRule.set(rule, known);
  }
  return [...byRule].map(([rule, { title, reasons }]) => [rule, title, reasons.join('; ')]);
}

/**
 * The addresses, each a way of working, once each, in the order asked. Any other address is refused: with the kind of
 * what it names, or as naming nothing.
 * @param {any} facts @param {string[]} addresses @param {boolean} brief @param {any} catalog
 */
function checkedWays(facts, addresses, brief, catalog) {
  // With several addresses each is a way of working, and the refusal of another kind says so in its hint. With
  // `--brief`, the hint is the one of `--brief`, so that the address asked for alone is not refused a second time.
  const hintCode = brief ? 'hint at brief' : 'hint at several';
  const severalKind = (/** @type {string} */ argument) =>
    new RefusalError('R02', 'kind', argument, { result: { hint: fillMessage(catalog.get(hintCode)) } });
  const uniq = [];
  const seen = new Set();
  for (const a of addresses) {
    const obj = facts.objects.get(a);
    if (!obj) {
      if (facts.parts.has(a)) throw severalKind(a);
      if (facts.files.has(a)) throw severalKind(a);
      if (facts.examples.some((/** @type {any} */ e) => e.address === a)) throw severalKind(a);
      // A row of a table that exists is a thing of another kind, never an address that names nothing: the refusal
      // blames the number of addresses and not the address, because the address is valid on its own.
      const aRow = splitRowAddress(a);
      if (aRow.suffix && facts.objects.get(aRow.base)?.kind === 'table') throw severalKind(a);
      throw namesNothingHint(facts, a, catalog, { keep: (n) => facts.objects.get(n)?.kind === 'way', otherwiseHint: hintCode });
    }
    if (obj.kind !== 'way') throw severalKind(a);
    if (!seen.has(a)) {
      seen.add(a);
      uniq.push(a);
    }
  }
  return uniq;
}
