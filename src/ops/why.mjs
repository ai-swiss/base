// Operation `why` (program §2.9, CONCEPTION 6.1): for a rule and a delivery target x (a way of working or a part),
// whether the rule is delivered to x, by which reason or replaced by which rule; for a text that is only followed, the
// fate of the rule at each way of working that follows it; for a rule alone, every x it reaches and every x where it is
// replaced; and the command that shows the history of the rule where the root lies in a repository.

import { splitRowAddress } from '../core/facts.mjs';
import { RefusalError } from '../core/envelope.mjs';
import { isInRepository } from '../core/git.mjs';
import { quoteWord, shellFamily } from '../core/next.mjs';
import { cmpBytes } from '../core/order.mjs';
import { namesNothingHint } from './at/near.mjs';
import { gateAddress } from './at/partial.mjs';
import { gapEntries, partialHead, partialRepair, refuseNone } from './partial.mjs';

/**
 * The object at `addr` when it is of `kind`; otherwise R02, naming what the address is, or with a hint that names the
 * addresses near it.
 * @param {any} facts @param {any} addr @param {string} kind @param {any} catalog
 */
function objectOfKind(facts, addr, kind, catalog) {
  const obj = facts.objects.get(addr);
  if (!obj) {
    if (facts.parts.has(addr)) throw new RefusalError('R02', 'kind', addr);
    if (facts.files.has(addr)) throw new RefusalError('R02', 'kind', addr);
    const ex = facts.examples.find((e) => e.address === addr);
    if (ex) throw new RefusalError('R02', 'kind', addr);
    const rowEdge = facts.edges.find((e) => e.to === addr && Boolean(splitRowAddress(addr).suffix));
    if (rowEdge) throw new RefusalError('R02', 'kind', addr);
    throw namesNothingHint(facts, addr, catalog);
  }
  if (obj.kind !== kind) {
    throw new RefusalError('R02', 'kind', addr);
  }
  return obj;
}

/**
 * Format `git log -L` for the active shell family: PowerShell splits unquoted commas as array operators, so the whole
 * `<first>,<last>:<file>` word is quoted under PowerShell and cmd; POSIX quotes only the path when needed.
 */
export function historyCommand(/** @type {number} */ first, /** @type {number} */ last, /** @type {string} */ file, family = shellFamily()) {
  const spec = `${first},${last}:${file}`;
  if (family === 'powershell' || family === 'cmd') return `git log -L ${quoteWord(spec, family)}`;
  return `git log -L ${first},${last}:${quoteWord(file, 'posix')}`;
}

/**
 * Whether the rule reaches the way of working, and why. A way of working with a gap has no delivery lines: the answer
 * comes from its provisional lines, and `provisional` says so (Part 1, I.5.1).
 * @param {any} facts
 * @param {{ ruleAddr: string, wayAddr: string, ruleObj: any, chain: string[], gapped: boolean }} q
 * @returns {{ answer: string, reason: string | null, replacer: string | null, scope: Array<[string, string]> | null, provisional: boolean }}
 */
function answerOf(facts, { ruleAddr, wayAddr, ruleObj, chain, gapped }) {
  const provisional = facts.provisional.find((/** @type {any} */ p) => p.form === 'delivered' && p.x === wayAddr && p.target === ruleAddr);
  if (gapped) {
    if (provisional) return { answer: 'delivered', reason: provisional.how, replacer: null, scope: null, provisional: true };
  } else {
    const cand = facts.candidates.find((/** @type {any} */ c) => c.rule === ruleAddr && c.way === wayAddr);
    if (facts.delivered.some((/** @type {any} */ d) => d.rule === ruleAddr && d.way === wayAddr)) return { answer: 'delivered', reason: cand ? cand.reason : null, replacer: null, scope: null, provisional: false };
    const rep = facts.replaced.find((/** @type {any} */ r) => r.rule === ruleAddr && r.way === wayAddr);
    if (rep) return { answer: 'replaced', reason: cand ? cand.reason : null, replacer: rep.replacer, scope: null, provisional: false };
  }
  if (!chain.includes(ruleObj.part)) return { answer: 'not on the way', reason: null, replacer: null, scope: null, provisional: false };
  const scope = /** @type {Array<[string, string]>} */ ((facts.edgesFrom.get(ruleAddr) || [])
    .filter((/** @type {any} */ e) => e.label === 'applies-to')
    .map((/** @type {any} */ e) => [e.to, 'does not hold']));
  return { answer: 'no scope line holds', reason: null, replacer: null, scope, provisional: false };
}

/**
 * The result of `why` in the member order of Part 1 (I.5.4), every member present; `partial_repair` is the repair the
 * `next:` line `set-aside` offers on a partial state, read before the result takes its form.
 * @param {Record<string, any>} members @param {any} facts @param {string[]} xs @param {any} catalog
 */
function whyAnswer(members, facts, xs, catalog) {
  const result = {
    gaps: [],
    rule: null,
    way_of_working: null,
    answer: null,
    reason: null,
    replacer: null,
    scope: null,
    part_of_the_rule: null,
    chain: null,
    callers: [],
    reaches: [],
    provisional: false,
    history: null,
    ...members,
    partial_repair: partialRepair(facts, xs, catalog),
  };
  return { exit: /** @type {0} */ (0), result, head: partialHead(facts, xs, catalog) };
}

/**
 * `base why <rule> [<x>]` (Part 1, I.5.4).
 * @param {any} stateObj the state read @param {string} ruleAddr the address of a rule
 * @param {string | null} x the address of a way of working or a part, or null for every x the rule reaches
 * @param {any} catalog the messages, for the hints and the repairs
 * @returns {{ exit: 0, result: Record<string, any>, head: any[] }} the members of I.5.4: with x, whether the rule
 *   reaches it (`answer`: `delivered`, `replaced`, `no scope line holds`, `not on the way` or `followed only`) and why;
 *   with the rule alone, `reaches`; `history`, the git command that shows who changed the lines of the rule, or null
 *   outside a work tree
 * @throws {RefusalError} R03 `no BASE folder`, `withheld` or `set aside`; R02 `kind` when an address names a thing of
 *   another kind, R02 `names nothing` with a hint that names the addresses near it
 */
export function opWhy(stateObj, ruleAddr, x = null, catalog = null) {
  const facts = stateObj.facts;
  refuseNone(facts);
  gateAddress(stateObj, ruleAddr, catalog);
  if (x !== null) gateAddress(stateObj, x, catalog);

  const ruleObj = objectOfKind(facts, ruleAddr, 'rule', catalog);
  // Whether the root lies in a repository is asked by one call of git, `rev-parse --show-toplevel`, in every binding,
  // and by nothing else: outside a repository `why` starts no other git.
  // `history` is a command offered to the person and nothing depends on it, so every answer that is not a work
  // tree (git absent, no repository, a bare repository, git failing or running past its time) gives `null`: the
  // member then says only that no such command is known to work here, and the call is answered all the same. The
  // path is written as one shell word, so that the command, pasted at the root, runs as shown and runs nothing else.
  const history = isInRepository(stateObj.rootDir)
    ? historyCommand(ruleObj.first, ruleObj.last, ruleObj.file)
    : null;

  if (x === null) return whyAnswer(reachesMembers(facts, ruleObj, history), facts, [], catalog);
  // A part is a delivery target as a way of working is (CONCEPTION 3.3, clause 2).
  const part = facts.parts.has(x) ? x : objectOfKind(facts, x, 'way', catalog).part;
  const chain = facts.chainOf(part);
  const gaps = gapEntries(facts, x, catalog);
  const common = { gaps, rule: ruleAddr, way_of_working: x, part_of_the_rule: ruleObj.part, chain: chain.map((p) => [p]), history };
  if (facts.notOffered.has(x)) return whyAnswer({ ...common, answer: 'followed only', callers: callersOf(facts, ruleObj, x) }, facts, [x], catalog);
  const { answer, reason, replacer, scope, provisional } = answerOf(facts, { ruleAddr, wayAddr: x, ruleObj, chain, gapped: gaps.length > 0 });
  return whyAnswer({ ...common, answer, reason, replacer, scope, provisional }, facts, [x], catalog);
}

/**
 * `why <rule>` alone (Part 1, I.5.4): every x of a `delivered` line (`delivered`), of a `replaced` line (`replaced`)
 * and of a `provisional` line of the rule (`delivered`, and `provisional` is then true), sorted by x.
 * @param {any} facts @param {any} ruleObj @param {string | null} history
 */
function reachesMembers(facts, ruleObj, history) {
  const rule = ruleObj.address;
  /** @type {Array<[string, string, string | null]>} */
  const reaches = [
    ...facts.delivered.filter((/** @type {any} */ d) => d.rule === rule).map((/** @type {any} */ d) => [d.way, 'delivered', null]),
    ...facts.replaced.filter((/** @type {any} */ r) => r.rule === rule).map((/** @type {any} */ r) => [r.way, 'replaced', r.replacer]),
  ];
  const provisional = facts.provisional.filter((/** @type {any} */ p) => p.form === 'delivered' && p.target === rule).map((/** @type {any} */ p) => [p.x, 'delivered', null]);
  reaches.push(.../** @type {Array<[string, string, string | null]>} */ (provisional));
  reaches.sort((a, b) => cmpBytes(a[0], b[0]) || cmpBytes(a[1], b[1]));
  return { rule, part_of_the_rule: ruleObj.part, reaches, provisional: provisional.length > 0, history };
}

/**
 * `why <rule> <t>` on a text t that is only followed (CONCEPTION 3.3, clause 9; Part 1, I.5.4): t receives nothing
 * itself, so the answer is `followed only`, and `callers` names each way of working that uses t or one of its tools and
 * that the rule reaches because its scope line names t or one of those tools, with that target.
 * @param {any} facts @param {any} ruleObj @param {string} t
 */
function callersOf(facts, ruleObj, t) {
  const rule = ruleObj.address;
  const ofT = (/** @type {string} */ target) => target === t || target.startsWith(`${t}#`);
  const callers = [...new Set(facts.uses.filter((/** @type {any} */ u) => !facts.notOffered.has(u.way) && ofT(u.target)).map((/** @type {any} */ u) => u.way))].sort(cmpBytes);
  const named = (facts.edgesFrom.get(rule) || []).filter((/** @type {any} */ e) => e.label === 'applies-to' && ofT(e.to)).map((/** @type {any} */ e) => e.to);
  if (named.length === 0) return [];
  return callers.filter((w) => facts.delivered.some((/** @type {any} */ d) => d.rule === rule && d.way === w)).map((w) => ({ x: w, target: named[0] }));
}
