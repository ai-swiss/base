// Runs a program read by datalog.mjs on given base relations: stratum by stratum, and inside a stratum each group of
// mutually recursive relations to a fixed point, in the order of their dependencies. Each rule is planned once: its
// positive atoms joined in an order that binds the most arguments first, each negation and each `!=` tested as soon
// as its variables are bound (the annex is safe, so they always are).

import { Rel } from './datalog.mjs';

/**
 * @typedef {import('./datalog.mjs').Program} Program
 * @typedef {import('./datalog.mjs').Rule} Rule
 * @typedef {import('./datalog.mjs').Atom} Atom
 * @typedef {import('./datalog.mjs').Db} Db
 * @typedef {{ kind: 'pos' | 'neg', name: string, args: Array<{ slot: number } | { value: string }> }
 *   | { kind: 'ne', args: Array<{ slot: number } | { value: string }> }} Step
 * @typedef {{ head: { name: string, args: Array<{ slot: number } | { value: string }> }, steps: Step[], slots: number }} Plan
 */

/** @param {string} a */
const isVar = (a) => !a.startsWith("'");

/** @param {import('./datalog.mjs').Literal} l @returns {string[]} */
const varsOf = (l) => (l.kind === 'ne' ? l.args : l.atom.args).filter(isVar);

/**
 * The next literal of a plan: a negation or a `!=` whose variables are bound, else the positive atom that binds the
 * most arguments already.
 * @param {import('./datalog.mjs').Literal[]} pending @param {Set<string>} bound @param {Rule} r
 */
function next(pending, bound, r) {
  const ready = pending.findIndex((l) => l.kind !== 'pos' && varsOf(l).every((v) => bound.has(v)));
  if (ready >= 0) return ready;
  const score = (/** @type {import('./datalog.mjs').Literal} */ l) => (l.kind === 'pos' ? l.atom.args.filter((a) => !isVar(a) || bound.has(a)).length : -1);
  const at = pending.reduce((best, l, i) => (score(l) > score(pending[best]) ? i : best), pending.findIndex((l) => l.kind === 'pos'));
  if (at < 0) throw new Error(`test/t12/datalog-run.mjs: the rule ${r.text} is not safe`);
  return at;
}

/**
 * The plan of one rule.
 * @param {Rule} r
 * @returns {Plan}
 */
function plan(r) {
  /** @type {Map<string, number>} */
  const slot = new Map();
  const term = (/** @type {string} */ a) => {
    if (!isVar(a)) return { value: a.slice(1) };
    if (!slot.has(a)) slot.set(a, slot.size);
    return { slot: /** @type {number} */ (slot.get(a)) };
  };
  /** @type {Set<string>} */
  const bound = new Set();
  const pending = [...r.body];
  /** @type {Step[]} */
  const steps = [];
  while (pending.length > 0) {
    const l = pending.splice(next(pending, bound, r), 1)[0];
    for (const v of varsOf(l)) bound.add(v);
    steps.push(l.kind === 'ne' ? { kind: 'ne', args: l.args.map(term) } : { kind: l.kind, name: l.atom.name, args: l.atom.args.map(term) });
  }
  return { head: { name: r.head.name, args: r.head.args.map(term) }, steps, slots: slot.size };
}

/**
 * Every binding of the steps from `i` on, each handed to `emit`.
 * @param {Db} db @param {Step[]} steps @param {number} i @param {Array<string | undefined>} env @param {() => void} emit
 */
function join(db, steps, i, env, emit) {
  if (i === steps.length) {
    emit();
    return;
  }
  const s = steps[i];
  const val = (/** @type {{ slot: number } | { value: string }} */ a) => ('value' in a ? a.value : env[a.slot]);
  if (s.kind === 'ne') {
    if (val(s.args[0]) !== val(s.args[1])) join(db, steps, i + 1, env, emit);
    return;
  }
  const rel = /** @type {Rel} */ (db.get(s.name));
  const key = s.args.map(val);
  if (s.kind === 'neg') {
    if (!rel.has(/** @type {string[]} */ (key))) join(db, steps, i + 1, env, emit);
    return;
  }
  const first = key.findIndex((v) => v !== undefined);
  const list = first < 0 ? rel.tuples : rel.index[first].get(/** @type {string} */ (key[first])) ?? [];
  const free = s.args.filter((_a, a) => key[a] === undefined).map((a) => /** @type {{ slot: number }} */ (a).slot);
  for (let n = 0, end = list.length; n < end; n++) {
    if (bind(s, list[n], env)) join(db, steps, i + 1, env, emit);
    for (const slot of free) env[slot] = undefined;
  }
}

/**
 * Binds the free arguments of a step to a tuple; false when a bound argument or a repeated variable differs.
 * @param {Step} s @param {string[]} t @param {Array<string | undefined>} env
 */
function bind(s, t, env) {
  for (let a = 0; a < s.args.length; a++) {
    const arg = s.args[a];
    if ('value' in arg) {
      if (arg.value !== t[a]) return false;
    } else if (env[arg.slot] === undefined) {
      env[arg.slot] = t[a];
    } else if (env[arg.slot] !== t[a]) {
      return false;
    }
  }
  return true;
}

/**
 * Runs one rule once; true when it added a tuple.
 * @param {Db} db @param {Plan} p
 */
function fire(db, p) {
  const head = /** @type {Rel} */ (db.get(p.head.name));
  const env = new Array(p.slots).fill(undefined);
  /** @type {string[][]} */
  const found = [];
  join(db, p.steps, 0, env, () => found.push(p.head.args.map((a) => /** @type {string} */ ('value' in a ? a.value : env[a.slot]))));
  let added = false;
  for (const t of found) added = head.add(t) || added;
  return added;
}

/**
 * The groups of mutually recursive relations of one stratum, in an order where each group comes after every group it
 * reads (Tarjan's algorithm on the graph of the stratum's own relations).
 * @param {Program} p @param {string} stratum
 * @returns {string[][]}
 */
function groups(p, stratum) {
  const own = [...p.writer].filter(([, s]) => s === stratum).map(([name]) => name);
  /** @type {Map<string, Set<string>>} */
  const reads = new Map(own.map((n) => [n, new Set()]));
  for (const r of p.rules.filter((x) => x.stratum === stratum)) {
    for (const l of r.body) if (l.kind !== 'ne' && reads.has(l.atom.name)) reads.get(r.head.name)?.add(l.atom.name);
  }
  /** @type {string[][]} */
  const out = [];
  /** @type {Map<string, { index: number, low: number }>} */
  const seen = new Map();
  /** @type {string[]} */
  const stack = [];
  const visit = (/** @type {string} */ v) => {
    const node = { index: seen.size, low: seen.size };
    seen.set(v, node);
    stack.push(v);
    for (const w of reads.get(v) ?? []) {
      if (!seen.has(w)) visit(w);
      if (stack.includes(w)) node.low = Math.min(node.low, /** @type {{ low: number }} */ (seen.get(w)).low);
    }
    if (node.low === node.index) {
      const group = stack.splice(stack.indexOf(v));
      out.push(group);
    }
  };
  for (const v of own) if (!seen.has(v)) visit(v);
  return out;
}

/**
 * Runs the rules of one group until they add nothing; once when no rule of the group reads the group.
 * @param {Db} db @param {{ plans: Plan[], recursive: boolean }} g
 */
function fixpoint(db, g) {
  let again = true;
  while (again) {
    again = false;
    for (const pl of g.plans) again = fire(db, pl) || again;
    again &&= g.recursive;
  }
}

/**
 * The program made ready to run: the plan of each rule, by group, in the order of the run.
 * @param {Program} p
 * @returns {(base: Map<string, string[][]>) => Db}
 */
export function compile(p) {
  const order = p.order.flatMap((stratum) => groups(p, stratum).map((group) => {
    const rules = p.rules.filter((r) => group.includes(r.head.name));
    const through = rules.find((r) => r.body.some((l) => l.kind === 'neg' && group.includes(l.atom.name)));
    if (through) throw new Error(`test/t12/datalog-run.mjs: ${through.text} negates a relation of its own recursive group`);
    const recursive = rules.some((r) => r.body.some((l) => l.kind === 'pos' && group.includes(l.atom.name)));
    return { plans: rules.map(plan), recursive };
  }));
  return (base) => {
    /** @type {Db} */
    const db = new Map([...p.arity].map(([name, arity]) => [name, new Rel(arity)]));
    for (const [name, tuples] of base) {
      const rel = db.get(name);
      if (!rel || !p.base.has(name)) throw new Error(`test/t12/datalog-run.mjs: ${name} is no base relation of the annex`);
      for (const t of tuples) rel.add(t);
    }
    for (const g of order) fixpoint(db, g);
    return db;
  };
}
