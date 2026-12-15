// The remarks of `check` (program §2.11): what a valid state holds that a person may want to look at, none of it a
// fault. Each group of remarks is found by its own function; one ranking orders them all.

import { addMap, pushMap } from '../../core/collections.mjs';
import { splitRowAddress } from '../../core/facts.mjs';
import { isHarnessFile } from '../../core/inforce.mjs';
import { fillMessage } from '../../core/messages.mjs';
import { key as baseKey } from '../../core/m/program.mjs';
import { cmpBytes } from '../../core/order.mjs';

// Information files that are read for what they are, cited or not.
// A harness file is read by its harness, never cited: the register of harness files names them all.
const NEVER_UNCITED = new Set(['packages.md', 'README.md']);
const neverUncited = (/** @type {string} */ p) => NEVER_UNCITED.has(p) || isHarnessFile(p);
// The kinds of things that a way of working uses and that live in a part.
const USED_KINDS = new Set(['information', 'passage', 'table', 'record']);

/** The remarks of a valid state, ranked, each with the sentence of its kind (the message `remark <kind>`). */
export function computeRemarks(facts, catalog) {
  const ways = [...facts.objects.values()].filter((o) => o.kind === 'way');
  const rules = [...facts.objects.values()].filter((o) => o.kind === 'rule');
  const remarks = [
    ...deliveryRemarks(facts, ways, rules),
    ...equalTextRemarks(ways),
    ...sameNameRemarks(facts),
    ...sameRuleBelowRemarks(facts, rules),
    ...onePartScopeRemarks(facts, rules),
    ...oneUserPartRemarks(facts),
    ...deadIgnoreRemarks(facts),
    ...uncitedRemarks(facts),
  ];
  return rank(remarks).map((r) => [r.kind, r.address, r.arg, fillMessage(catalog.get(`remark ${r.kind}`))]);
}

/** Group 1, first; within it the greatest count first; then kind, address and argument in byte order. */
function rank(remarks) {
  return remarks.sort((a, b) => {
    if (a.group !== b.group) return a.group - b.group;
    if (a.group === 1 && a.n !== b.n) return b.n - a.n;
    return cmpBytes(a.kind, b.kind) || cmpBytes(a.address, b.address) || cmpBytes(String(a.arg ?? ''), String(b.arg ?? ''));
  });
}

const remark = (group, kind, address, arg, n = 0) => ({ group, n, kind, address, arg });

function partIsAtOrBelow(child, ancestor) {
  if (ancestor === '.') return true;
  return child === ancestor || child.startsWith(ancestor + '/');
}

/** The parts that `partIsAtOrBelow(part, p)` holds for: `.`, then each path that `part` starts with, then itself. */
function partsAtOrAbove(part) {
  const out = ['.'];
  if (part === '.') return out;
  for (let cut = part.indexOf('/'); cut !== -1; cut = part.indexOf('/', cut + 1)) out.push(part.slice(0, cut));
  out.push(part);
  return out;
}

/**
 * Group 1. A rule that a session reads on its way down to ways of working that do not receive it
 * (read-not-delivered), and a rule delivered to ways of working outside the chain of its part (delivered-from-beside);
 * the argument is the number of such ways. The ways at or below each part are counted once, so that each rule reads
 * only the ways it is delivered to: the cost follows the deliveries, not the rules times the ways.
 */
function deliveryRemarks(facts, ways, rules) {
  const wayByAddress = new Map(ways.map((w) => [w.address, w]));
  const waysAtOrBelow = new Map();
  for (const w of ways) for (const p of partsAtOrAbove(w.part)) waysAtOrBelow.set(p, (waysAtOrBelow.get(p) || 0) + 1);
  const delByRule = new Map();
  for (const d of facts.delivered) if (wayByAddress.has(d.way)) addMap(delByRule, d.rule, d.way);
  const chainByPart = new Map();
  const chainOf = (part) => {
    if (!chainByPart.has(part)) chainByPart.set(part, new Set(facts.chainOf(part)));
    return chainByPart.get(part);
  };
  const out = [];
  for (const r of rules) {
    let deliveredBelow = 0;
    let fromBeside = 0;
    for (const wAddr of delByRule.get(r.address) || []) {
      const w = wayByAddress.get(wAddr);
      if (partIsAtOrBelow(w.part, r.part)) deliveredBelow++;
      if (!chainOf(w.part).has(r.part)) fromBeside++;
    }
    const readNotDelivered = (waysAtOrBelow.get(r.part) || 0) - deliveredBelow;
    if (readNotDelivered > 0) out.push(remark(1, 'read-not-delivered', r.address, readNotDelivered, readNotDelivered));
    if (fromBeside > 0) out.push(remark(1, 'delivered-from-beside', r.address, fromBeside, fromBeside));
  }
  return out;
}

/** In each group of things that a remark finds alike, every address but the smallest names the smallest. */
function eachAfterSmallest(addresses, f) {
  const sorted = [...addresses].sort(cmpBytes);
  for (let i = 1; i < sorted.length; i++) f(sorted[i], sorted[0]);
}

/** Group 2. Ways of working with one text (equal-text). */
function equalTextRemarks(ways) {
  const byDigest = new Map();
  for (const w of ways) pushMap(byDigest, w.digest, w.address);
  const out = [];
  for (const addrs of byDigest.values()) {
    eachAfterSmallest(addrs, (a, smallest) => out.push(remark(2, 'equal-text', a, smallest)));
  }
  return out;
}

/** Group 2. Ways of working that share the key of a name (same-name). */
function sameNameRemarks(facts) {
  const byNameKey = new Map();
  for (const n of facts.names) {
    const obj = facts.objects.get(n.address);
    if (!obj || obj.kind !== 'way') continue;
    const k = baseKey(n.name);
    if (k) addMap(byNameKey, k, n.address);
  }
  const seen = new Set();
  const out = [];
  for (const addrs of byNameKey.values()) {
    eachAfterSmallest(addrs, (a, smallest) => {
      const key = `${a}\0${smallest}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(remark(2, 'same-name', a, smallest));
      }
    });
  }
  return out;
}

/**
 * Group 2. A part with two or more parts directly below it, every one of which holds a rule of one text
 * (same-rule-below): the rule could stand once, in the part above. The argument is the smallest of those rules.
 */
function sameRuleBelowRemarks(facts, rules) {
  const childrenByPart = new Map();
  for (const p of facts.parts.values()) if (p.parent) pushMap(childrenByPart, p.parent, p.address);
  const rulesByPart = new Map();
  for (const r of rules) pushMap(rulesByPart, r.part, r);
  const rulesOf = (part) => rulesByPart.get(part) || [];
  const out = [];
  for (const [partAddr, children] of childrenByPart) {
    if (children.length < 2) continue;
    const digests = new Set(rulesOf(children[0]).map((r) => r.digest));
    for (const child of children.slice(1)) {
      const here = new Set(rulesOf(child).map((r) => r.digest));
      for (const d of digests) if (!here.has(d)) digests.delete(d);
    }
    for (const d of digests) {
      const matching = children.flatMap((ch) => rulesOf(ch).filter((r) => r.digest === d).map((r) => r.address));
      out.push(remark(2, 'same-rule-below', partAddr, matching.sort(cmpBytes)[0]));
    }
  }
  return out;
}

/** Group 3. A rule whose one `Applies to:` line names one part (one-part-scope): it could stand in that part. */
function onePartScopeRemarks(facts, rules) {
  const out = [];
  for (const r of rules) {
    const ap = (facts.edgesFrom.get(r.address) || []).filter((e) => e.label === 'applies-to');
    if (ap.length === 1 && facts.parts.has(ap[0].to)) out.push(remark(3, 'one-part-scope', r.address, ap[0].to));
  }
  return out;
}

/**
 * Group 3. Information, a passage, a table or a record used only by ways of working of one other part
 * (one-user-part): it could live in that part. A use of a row counts as a use of its table.
 */
function oneUserPartRemarks(facts) {
  const usersByTarget = new Map();
  for (const u of facts.uses) {
    addMap(usersByTarget, u.target, u.way);
    const { base: table, suffix } = splitRowAddress(u.target);
    if (suffix) addMap(usersByTarget, table, u.way);
  }
  const out = [];
  for (const obj of facts.objects.values()) {
    if (!USED_KINDS.has(obj.kind)) continue;
    const users = usersByTarget.get(obj.address);
    if (!users || users.size === 0) continue;
    const userParts = new Set();
    for (const wAddr of users) {
      const w = facts.objects.get(wAddr);
      if (w) userParts.add(w.part);
    }
    if (userParts.size === 1) {
      const onlyPart = [...userParts][0];
      if (onlyPart !== obj.part) out.push(remark(3, 'one-user-part', obj.address, onlyPart));
    }
  }
  return out;
}

/** Whether the `Ignore:` value p1 takes out everything p2 does: the same, a folder above it, or a name on its path. */
function ignoreSubsumes(p1, p2) {
  if (p1 === p2) return true;
  if (p1.startsWith('/')) return p2.startsWith(p1 + '/');
  if (p2.startsWith('/')) return p2.slice(1).split('/').includes(p1);
  return false;
}

/**
 * Group 4. An `Ignore:` line of the root that an earlier one already covers (dead-ignore). The argument names the line
 * that can go and the value that covers it, so the person knows which line to remove and why.
 */
function deadIgnoreRemarks(facts) {
  const ignoreFields = (facts.fieldsByAddr.get('.') || []).filter((f) => f.token === 'Ignore').sort((a, b) => a.line - b.line);
  const seen = [];
  const out = [];
  for (const ig of ignoreFields) {
    const subsumer = seen.find((prev) => ignoreSubsumes(prev, ig.value));
    if (subsumer !== undefined) out.push(remark(4, 'dead-ignore', '.', `${ig.value} (covered by ${subsumer})`));
    seen.push(ig.value);
  }
  return out;
}

/** Group 4. An information file that no edge ends at, nor at a passage or a row of it (uncited). */
function uncitedRemarks(facts) {
  const citedFiles = new Set();
  const citedObjects = new Set();
  for (const e of facts.edges) {
    citedObjects.add(e.to);
    const { base } = splitRowAddress(e.to);
    citedObjects.add(base);
    const hash = base.indexOf('#');
    citedFiles.add(hash !== -1 ? base.slice(0, hash) : base);
  }
  const out = [];
  for (const obj of facts.objects.values()) {
    if (obj.kind !== 'information' || neverUncited(obj.address)) continue;
    if (!citedObjects.has(obj.address) && !citedFiles.has(obj.address)) out.push(remark(4, 'uncited', obj.address, null));
  }
  return out;
}
