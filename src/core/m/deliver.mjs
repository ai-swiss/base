// What is delivered (3.3): for a delivery target x, uses(x), the candidates, the rules delivered and replaced, and
// need(x). One computation serves the sound targets, whose lines are the delivery lines, the targets with a gap,
// whose lines are provisional, and stratum 4, which reads the candidates with the units of stratum 3b (3.1.5). The
// five conventions of 3.1.7 are what `isOut` and the dark references give: an out rule is no candidate, a dark
// reference holds, replaces, adopts and follows nothing, and the closure of `uses` stops at an out thing.

import { cmpBytes } from '../order.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Ref} Ref
 * @typedef {import('./model.mjs').Target} Target
 * @typedef {import('./model.mjs').FileRec} FileRec
 */

/**
 * What the computation reads of a state.
 * @typedef {object} Graph
 * @property {Map<Thing | Part, Ref[]>} refsBy the resolved and dark references, by source
 * @property {(thing: Thing | Part) => boolean} isOut
 * @property {(dir: string) => string | null} packageOf the innermost accepted package
 * @property {Map<string, Part>} parts
 * @property {(tool: Thing) => FileRec[]} closureOf the code closure of a tool
 * @property {(tool: Thing) => FileRec | null} scriptOf
 */

/**
 * @typedef {object} Delivery
 * @property {Part[]} chain
 * @property {string | null} pkg
 * @property {Map<string, Target | { kind: 'file', address: string, file: FileRec }>} uses by address
 * @property {Map<Thing, string>} candidates with their reason
 * @property {Array<[Thing, Thing]>} replaced each rule with the replacer named
 * @property {Thing[]} delivered
 * @property {Ref[]} feeding every reference read to compute uses, dark ones included
 * @property {Thing[]} usedWays the ways of working that x uses (3.3, clause 6)
 */

/** The address of a thing in the package of a target (F: 3.5, Packages). @param {string} address @param {string | null} pkg */
export function inPackage(address, pkg) {
  if (pkg === null) return address;
  if (address === pkg) return '.';
  return address.startsWith(`${pkg}#`) ? `.${address.slice(pkg.length)}` : address.slice(pkg.length + 1);
}

/** @param {Thing | Part} x */
const partOf = (x) => ('kind' in x ? /** @type {Part} */ (x.part) : x);

/**
 * chain(x): the parts from the root of x (its innermost package, or the root) to the part of x.
 * @param {Graph} g @param {Thing | Part} x
 * @returns {{ chain: Part[], pkg: string | null }}
 */
function chainOf(g, x) {
  const part = partOf(x);
  const pkg = g.packageOf(part.dir);
  /** @type {Part[]} */
  const chain = [];
  for (let q = /** @type {Part | null} */ (part); q; q = q.parent) {
    chain.unshift(q);
    if (pkg !== null && q.dir === pkg) break;
  }
  return { chain, pkg };
}

/**
 * The references of a source that feed uses: its `Follows:` lines and its links labelled `cites`.
 * @param {Graph} g @param {Thing} source
 * @returns {Ref[]}
 */
const feedingOf = (g, source) => (g.refsBy.get(source) ?? []).filter((r) => r.use === 'Follows' || (r.use === 'link' && r.label === 'cites'));

/**
 * uses(x) for a way of working, with the references read and the code closures of its tools.
 * @param {Graph} g @param {Thing} x
 * @returns {{ uses: Delivery['uses'], feeding: Ref[] }}
 */
function usesOf(g, x) {
  /** @type {Delivery['uses']} */
  const uses = new Map();
  /** @type {Ref[]} */
  const feeding = [];
  const stack = [x];
  const tools = [...x.tools];
  while (stack.length > 0) {
    for (const ref of feedingOf(g, /** @type {Thing} */ (stack.pop()))) {
      feeding.push(ref);
      const t = enters(g, x, uses, ref);
      if (!t) continue;
      uses.set(t.address, t);
      // uses(t) of a way t in U is in U, and with it the code closures of the tools declared in t (3.6, uses(x)).
      if (t.kind === 'way') {
        stack.push(/** @type {Thing} */ (t.thing));
        tools.push(.../** @type {Thing} */ (t.thing).tools);
      }
      if (t.kind === 'tool') tools.push(/** @type {Thing} */ (t.thing));
    }
  }
  addClosures(g, tools, uses);
  return { uses, feeding };
}

/**
 * The target of a feeding reference when it enters uses(x): it resolves with no cause, is new, is not x and is not out.
 * @param {Graph} g @param {Thing} x @param {Delivery['uses']} uses @param {Ref} ref
 * @returns {Target | null}
 */
function enters(g, x, uses, ref) {
  const t = ref.target;
  if (!t || ref.cause || uses.has(t.address) || t.thing === x) return null;
  return t.thing && g.isOut(t.thing) ? null : t;
}

/**
 * The files of the code closures of the tools, added to uses(x).
 * @param {Graph} g @param {Thing[]} tools @param {Delivery['uses']} uses
 */
function addClosures(g, tools, uses) {
  for (const tool of tools) {
    for (const file of g.closureOf(tool)) if (!uses.has(file.path)) uses.set(file.path, { kind: 'file', address: file.path, file });
  }
}

/**
 * The ways of working that x uses: those in uses(x), and the followed-only ones of which a tool is in uses(x).
 * @param {Delivery['uses']} uses
 * @returns {Thing[]}
 */
function usedWaysOf(uses) {
  /** @type {Set<Thing>} */
  const ways = new Set();
  for (const t of uses.values()) {
    if (t.kind === 'way') ways.add(/** @type {Thing} */ ('thing' in t ? t.thing : null));
    if (t.kind === 'tool') {
      const owner = /** @type {Thing} */ (/** @type {Thing} */ ('thing' in t ? t.thing : null).owner);
      if (owner.followedOnly) ways.add(owner);
    }
  }
  return [...ways];
}

/**
 * Whether a scope line's target holds for x (3.3, clause 6, the second clause of `candidate`).
 * @param {Target} t @param {Thing | Part} x @param {{ chain: Part[], uses: Delivery['uses'], usedWays: Thing[] }} d
 * @returns {boolean}
 */
export function holds(t, x, d) {
  const thing = t.thing;
  if (t.kind === 'part') return d.chain.includes(/** @type {Part} */ (thing));
  if (thing === x) return true;
  if (t.kind === 'way') return d.usedWays.includes(/** @type {Thing} */ (thing));
  if (t.kind === 'tool') return d.uses.has(t.address) || /** @type {Thing} */ (thing).owner === x;
  if (!thing || !('kind' in thing)) return false;
  for (const a of d.uses.values()) {
    if ('thing' in a && a.thing && 'kind' in a.thing && nested(a.thing, thing)) return true;
  }
  return false;
}

/**
 * Whether a member of uses(x) and a named thing lie in one file with one of the two containing the other (a row
 * counts as its table, whose thing it carries).
 * @param {Thing} member @param {Thing} thing
 * @returns {boolean}
 */
function nested(member, thing) {
  if (!['information', 'passage', 'table', 'record'].includes(member.kind) || member.file !== thing.file) return false;
  if (member === thing || member.kind === 'information' || thing.kind === 'information') return true;
  return (thing.first <= member.first && member.last <= thing.last) || (member.first <= thing.first && thing.last <= member.last);
}

/**
 * The candidates for x, with their reasons, in the order of the three clauses.
 * @param {Graph} g @param {Thing | Part} x @param {{ chain: Part[], uses: Delivery['uses'], usedWays: Thing[] }} d
 * @returns {Map<Thing, string>}
 */
function candidatesOf(g, x, d) {
  /** @type {Map<Thing, string>} */
  const candidates = new Map();
  for (const q of d.chain) {
    for (const rule of q.rules) {
      const reason = g.isOut(rule) ? null : placeReason(g, x, d, q, rule);
      if (reason !== null) candidates.set(rule, reason);
    }
  }
  adoptedInto(g, d.chain, candidates);
  return candidates;
}

/**
 * The reason of clause 1 or 2 of `candidate` for a rule of a part of chain(x), or null.
 * @param {Graph} g @param {Thing | Part} x @param {{ chain: Part[], uses: Delivery['uses'], usedWays: Thing[] }} d
 * @param {Part} q @param {Thing} rule
 * @returns {string | null}
 */
function placeReason(g, x, d, q, rule) {
  const scopes = (g.refsBy.get(rule) ?? []).filter((r) => r.use === 'Applies to');
  if (!rule.fields.some((f) => f.token === 'Applies to')) return `inside ${q.address}`;
  const named = scopes.find((r) => r.target && !r.cause && holds(r.target, x, d));
  return named && named.target ? `named ${named.target.address}` : null;
}

/**
 * Clause 3 of `candidate`: the rules adopted by a part of the chain, the nearest part to x named.
 * @param {Graph} g @param {Part[]} chain @param {Map<Thing, string>} candidates
 */
function adoptedInto(g, chain, candidates) {
  for (let c = chain.length - 1; c >= 0; c--) {
    const q = chain[c];
    for (const ref of g.refsBy.get(q) ?? []) {
      for (const rule of adoptedBy(g, ref)) if (!g.isOut(rule) && !candidates.has(rule)) candidates.set(rule, `adopted by ${q.address}`);
    }
  }
}

/**
 * The rules an `Adopts:` reference adopts: the rule it names, or the rules with no scope line of the part it names;
 * none for another reference, a dark one, or one in an out line.
 * @param {Graph} g @param {Ref} ref
 * @returns {Thing[]}
 */
function adoptedBy(g, ref) {
  if (ref.use !== 'Adopts' || !ref.target || ref.cause || (ref.holder && g.isOut(ref.holder))) return [];
  const t = /** @type {Thing | Part} */ (ref.target.thing);
  return 'kind' in t ? [t] : t.rules.filter((r) => !r.fields.some((f) => f.token === 'Applies to'));
}

/**
 * The rules each candidate replaces among the candidates.
 * @param {Graph} g @param {Thing} rule
 * @returns {Thing[]}
 */
export function replacesOf(g, rule) {
  return (g.refsBy.get(rule) ?? []).filter((r) => r.use === 'Replaces' && r.target && !r.cause).map((r) => /** @type {Thing} */ (/** @type {Target} */ (r.target).thing));
}

/**
 * The delivery of one target.
 * @param {Graph} g @param {Thing | Part} x
 * @returns {Delivery}
 */
export function deliver(g, x) {
  const { chain, pkg } = chainOf(g, x);
  const { uses, feeding } = 'kind' in x ? usesOf(g, x) : { uses: new Map(), feeding: [] };
  const usedWays = usedWaysOf(uses);
  const candidates = candidatesOf(g, x, { chain, uses, usedWays });
  /** @type {Map<Thing, Thing[]>} */
  const rivals = new Map();
  for (const rule of candidates.keys()) {
    for (const replaced of replacesOf(g, rule)) {
      if (candidates.has(replaced)) rivals.set(replaced, [...(rivals.get(replaced) ?? []), rule]);
    }
  }
  /** @type {Array<[Thing, Thing]>} */
  const replaced = [];
  /** @type {Thing[]} */
  const delivered = [];
  for (const rule of candidates.keys()) {
    const by = rivals.get(rule);
    if (!by) { delivered.push(rule); continue; }
    const smallest = [...new Set(by)].sort((a, b) => cmpBytes(inPackage(a.address, pkg), inPackage(b.address, pkg)))[0];
    replaced.push([rule, smallest]);
  }
  return { chain, pkg, uses, candidates, replaced, delivered, feeding, usedWays };
}

/**
 * The rivals of each replaced rule for x: E314 holds where two of them reach each other through no chain of
 * `Replaces:` lines.
 * @param {Graph} g @param {Delivery} d
 * @returns {Array<{ rule: Thing, rivals: Thing[] }>}
 */
export function conflictsOf(g, d) {
  /** @type {Array<{ rule: Thing, rivals: Thing[] }>} */
  const out = [];
  /** @type {Map<Thing, Set<Thing>>} */
  const reach = new Map();
  const reaches = (/** @type {Thing} */ a, /** @type {Thing} */ b) => {
    if (!reach.has(a)) {
      const seen = new Set();
      const stack = replacesOf(g, a);
      while (stack.length > 0) {
        const r = /** @type {Thing} */ (stack.pop());
        if (!seen.has(r)) { seen.add(r); stack.push(...replacesOf(g, r)); }
      }
      reach.set(a, seen);
    }
    return /** @type {Set<Thing>} */ (reach.get(a)).has(b);
  };
  for (const rule of d.candidates.keys()) {
    const rivals = [...new Set([...d.candidates.keys()].filter((c) => replacesOf(g, c).includes(rule)))];
    const clash = rivals.some((a, i) => rivals.some((b, j) => i < j && !reaches(a, b) && !reaches(b, a)));
    if (clash) out.push({ rule, rivals });
  }
  return out;
}
