// Stratum 4 (3.1.5): E313 on the graph of `Replaces:` lines among the rules not in O3; E314 on the candidates
// computed with O3 in place of O; E321 on every mounted folder that its face declares. They read the units of the
// strata before them and nothing that stratum 4 itself writes.

import { conflictsOf, deliver, replacesOf } from './deliver.mjs';
import { partDigest } from './digest.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./deliver.mjs').Graph} Graph
 * @typedef {import('./report.mjs').Report} Report
 */

/**
 * The rules that can reach themselves through `Replaces:` lines.
 * @param {Graph} g @param {Thing[]} rules
 * @returns {Thing[]}
 */
function onACycle(g, rules) {
  return rules.filter((rule) => {
    const seen = new Set();
    const stack = replacesOf(g, rule);
    while (stack.length > 0) {
      const r = /** @type {Thing} */ (stack.pop());
      if (r === rule) return true;
      if (seen.has(r) || g.isOut(r)) continue;
      seen.add(r);
      stack.push(...replacesOf(g, r));
    }
    return false;
  });
}

/**
 * E314 on the replaced rule and on each of its rivals, once per pair of the state.
 * @param {Report} report @param {{ rule: Thing, rivals: Thing[] }} conflict @param {Set<string>} raised
 */
function conflictErrors(report, { rule, rivals }, raised) {
  for (const thing of [rule, ...rivals]) {
    const key = `${rule.address}\n${thing.address}`;
    if (raised.has(key)) continue;
    raised.add(key);
    report.error('E314', rule.address, '', '4', { kind: 'item', thing });
  }
}

/**
 * Stratum 4.
 * @param {{ graph: Graph, report: Report, rules: Thing[], targets: Array<Thing | Part>,
 *   mounts: Map<string, { pin: string }>, parts: Map<string, Part>, sorted: FileRec[] }} s
 */
export function stratum4(s) {
  const { graph, report } = s;
  const live = s.rules.filter((r) => !graph.isOut(r));
  for (const rule of onACycle(graph, live)) report.error('E313', rule.address, '', '4', { kind: 'item', thing: rule });
  /** @type {Set<string>} */
  const raised = new Set();
  for (const x of s.targets) {
    if ('kind' in x && graph.isOut(x)) continue;
    for (const conflict of conflictsOf(graph, deliver(graph, x))) conflictErrors(report, conflict, raised);
  }
  for (const [dir, mount] of s.mounts) {
    const part = s.parts.get(dir);
    if (part && part.declared && mount.pin !== partDigest(dir, s.sorted)) report.error('E321', part.address, '', '4', { kind: 'package', path: dir });
  }
}
