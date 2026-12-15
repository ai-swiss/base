#!/usr/bin/env node
// T12 by exhaustive search on the Datalog annex (PREUVES 2, row 1, evidence (b); PREUVES 5.1, item 12): every state
// up to the bound of test/t12/universe.mjs (two parts, three rules, two ways of working of which one follows the
// other, one package) is run through the annex, and every pair (S, S') that the definition of T12 allows is checked:
// S' agrees with S on every slot whose file is not damaged in S, whose files are not at or below an entry or a
// package out in S, and, for the face of k, that is not the name an out entry of k could take by a rename that G4
// covers. For every x sound in S and in S', the `candidate`, `delivered`, `replaced` and `uses` lines of x, and its
// need (the texts of x, of uses(x) and of the rules delivered to x), must be equal.
//
//   node test/t12/exhaustive.mjs                          the bound of PREUVES, on Annex C of specs/format.md
//   node test/t12/exhaustive.mjs --bound small            a smaller alphabet (the sample of every commit)
//   node test/t12/exhaustive.mjs --annex <file>           another text that holds the annex (a Markdown file)
//   node test/t12/exhaustive.mjs --without g2             the annex with the rules of one gap rule removed
//
// Exit 0 when no pair breaks T12, 1 with the first violations found (both states, the lines that differ) or when
// the annex cannot be read or run, 2 on a wrong argument.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FA, FK, FS, baseOf, feOf, slotOf } from './base.mjs';
import { parseProgram } from './datalog.mjs';
import { compile } from './datalog-run.mjs';
import { alphabet } from './universe.mjs';
import { isStartedScript } from '../../scripts/lib/entry.mjs';

/**
 * @typedef {import('./universe.mjs').AbstractState} AbstractState
 * @typedef {import('./datalog.mjs').Db} Db
 * @typedef {{ index: number[], kept: number, sigs: Map<string, number> }} Seen
 * @typedef {{ x: string, s: AbstractState, s2: AbstractState, a: string, b: string }} Violation
 */

export const ANNEX = fileURLToPath(new URL('../../specs/format.md', import.meta.url));

/**
 * The annex as a program, with the rules of the named gap rules removed.
 * @param {string} file @param {string[]} without e.g. ['g2']
 */
export function loadAnnex(file, without = []) {
  const p = parseProgram(readFileSync(file, 'utf8'), file);
  const before = p.rules.length;
  p.rules = p.rules.filter((r) => !(r.head.name === 'gap' && without.includes(r.head.args[1].slice(1))));
  if (without.length > 0 && p.rules.length === before) throw new Error(`${file}: no rule of gap/4 for ${without.join(', ')}; nothing was removed`);
  return p;
}

/** @param {Db} db @param {string} name @returns {string[][]} */
const tuples = (db, name) => {
  const rel = db.get(name);
  if (!rel) throw new Error(`test/t12/exhaustive.mjs: the annex has no relation ${name}, which the search reads`);
  return rel.tuples;
};

/**
 * The text of a thing or a part as a member of a need: its whole slot (a rule's text holds its field lines; a part's
 * text is the head of its face).
 * @param {AbstractState} s @param {string} id
 */
function textOf(s, id) {
  if (id === '.') return JSON.stringify(['.', s.fa.adopts, s.fa.mounts]);
  if (id === 'k') return JSON.stringify(['k', s.fk?.declared]);
  return JSON.stringify([id, slotOf(s, id)]);
}

/**
 * The delivery lines of x and its need, as one text.
 * @param {Db} db @param {AbstractState} s @param {string} x
 */
function signature(db, s, x) {
  const col = (/** @type {string} */ name, /** @type {number} */ at) => tuples(db, name).filter((t) => t[at] === x);
  const candidate = col('candidate', 1).map((t) => t[0]).sort();
  const delivered = col('delivered', 1).map((t) => t[0]).sort();
  const replaced = col('replaced', 1).map((t) => `${t[0]} by ${t[2]}`).sort();
  const uses = col('uses', 0).map((t) => t[1]).sort();
  const need = [textOf(s, x), ...uses.map((t) => textOf(s, t)), ...delivered.map((r) => textOf(s, r))].sort();
  return JSON.stringify({ candidate, delivered, replaced, uses, need });
}

/**
 * The slots that S' must keep: bit 0 the root face, bit 1 the face of k, bit 2 the skill file, bit 3 the other
 * entry of k.
 * @param {Db} db @param {AbstractState} s
 */
function keptSlots(db, s) {
  const damaged = new Set(tuples(db, 'damaged').map((t) => t[0]));
  const pkgOut = tuples(db, 'out').some((t) => t[0] === 'k' && t[1] === 'package');
  const fe = feOf(s);
  const renamable = s.fk === null && s.fe === 'Agent.md';
  let kept = 0;
  if (!damaged.has(FA)) kept |= 1;
  if (!damaged.has(FK) && !(s.fk === null && (pkgOut || renamable))) kept |= 2;
  if (!damaged.has(FS) && !(s.fs === null && pkgOut)) kept |= 4;
  if (!(fe !== null && damaged.has(fe)) && !(s.fe === null && pkgOut)) kept |= 8;
  return kept;
}

/** @param {number[]} index @param {number} kept */
const keyOf = (index, kept) => index.map((v, i) => ((kept >> i) & 1 ? v : '*')).join(',');

/**
 * Every state of the bound through the annex, then every allowed pair.
 * @param {{ program: import('./datalog.mjs').Program, bound: 'full' | 'small', limit?: number }} o
 *   `limit`: stop at that many violations
 */
export function search(o) {
  const run = compile(o.program);
  const a = alphabet(o.bound);
  /** @type {Map<string, number>} */
  const interned = new Map();
  /** @type {string[]} */
  const texts = [];
  /** @type {Seen[]} */
  const seen = [];
  /** @type {AbstractState[]} */
  const states = [];
  a.fa.forEach((fa, i) => a.fk.forEach((fk, j) => a.fs.forEach((fs, l) => a.fe.forEach((fe, k) => {
    const s = { fa, fk, fs, fe };
    const db = run(baseOf(s));
    /** @type {Map<string, number>} */
    const sigs = new Map();
    for (const [x] of tuples(db, 'sound')) {
      const text = signature(db, s, x);
      if (!interned.has(text)) {
        interned.set(text, texts.length);
        texts.push(text);
      }
      sigs.set(x, /** @type {number} */ (interned.get(text)));
    }
    states.push(s);
    seen.push({ index: [i, j, l, k], kept: keptSlots(db, s), sigs });
  }))));
  return { states: states.length, ...pairsOf(seen, states, texts, o.limit ?? 5) };
}

/**
 * The pairs, by group: a group is the states that agree on the slots a source keeps; every state of the group is
 * an S' of each of its sources.
 * @param {Seen[]} seen @param {AbstractState[]} states @param {string[]} texts @param {number} limit
 */
function pairsOf(seen, states, texts, limit) {
  /** @type {Violation[]} */
  const violations = [];
  let pairs = 0;
  let comparisons = 0;
  let found = 0;
  for (const kept of new Set(seen.map((e) => e.kept))) {
    /** @type {Map<string, { sources: number[], targets: number[] }>} */
    const groups = new Map();
    seen.forEach((e, n) => {
      const key = keyOf(e.index, kept);
      const g = groups.get(key) ?? { sources: [], targets: [] };
      groups.set(key, g);
      g.targets.push(n);
      if (e.kept === kept) g.sources.push(n);
    });
    for (const g of groups.values()) {
      if (g.sources.length === 0) continue;
      pairs += g.sources.length * g.targets.length;
      comparisons += compareGroup(g, seen, (x, s, t) => {
        found += 1;
        if (violations.length < limit) violations.push({ x, s: states[s], s2: states[t], a: texts[/** @type {number} */ (seen[s].sigs.get(x))], b: texts[/** @type {number} */ (seen[t].sigs.get(x))] });
      });
    }
  }
  return { pairs, comparisons, violations, found };
}

/**
 * The targets of a group where x is sound: one target for each signature, and how many there are.
 * @param {number[]} targets @param {Seen[]} seen
 */
function targetsByX(targets, seen) {
  /** @type {Map<string, Map<number, number>>} */
  const byX = new Map();
  /** @type {Map<string, number>} */
  const count = new Map();
  for (const t of targets) {
    for (const [x, sig] of seen[t].sigs) {
      const m = byX.get(x) ?? new Map();
      byX.set(x, m);
      if (!m.has(sig)) m.set(sig, t);
      count.set(x, (count.get(x) ?? 0) + 1);
    }
  }
  return { byX, count };
}

/**
 * Within a group: for every x, every target where x is sound has the signature of every source where x is sound.
 * @param {{ sources: number[], targets: number[] }} g @param {Seen[]} seen
 * @param {(x: string, s: number, t: number) => void} report
 * @returns {number} the comparisons, (source, target, x) with x sound in both
 */
function compareGroup(g, seen, report) {
  let n = 0;
  const { byX, count } = targetsByX(g.targets, seen);
  for (const s of g.sources) {
    for (const [x, sig] of seen[s].sigs) {
      n += /** @type {number} */ (count.get(x));
      for (const [other, t] of /** @type {Map<number, number>} */ (byX.get(x))) if (other !== sig) report(x, s, t);
    }
  }
  return n;
}

/** @param {AbstractState} s */
const show = (s) => JSON.stringify(s);

/** A wrong argument: exit 2, where a violation or a defect of the search is exit 1. */
class Usage extends Error {}

/** @param {string[]} argv */
function parseArgs(argv) {
  const o = { bound: /** @type {'full' | 'small'} */ ('full'), annex: ANNEX, without: /** @type {string[]} */ ([]) };
  for (let i = 0; i < argv.length; i += 2) option(o, argv[i], argv[i + 1]);
  return o;
}

/**
 * @param {{ bound: 'full' | 'small', annex: string, without: string[] }} o
 * @param {string} flag @param {string | undefined} value
 */
function option(o, flag, value) {
  if (value === undefined) throw new Usage(`${flag} needs a value`);
  if (flag === '--bound' && (value === 'full' || value === 'small')) o.bound = value;
  else if (flag === '--annex') o.annex = value;
  else if (flag === '--without' && /^g[1-4]$/.test(value)) o.without.push(value);
  else throw new Usage(`unknown option or value: ${flag} ${value}`);
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const started = Date.now();
  const program = loadAnnex(o.annex, o.without);
  const without = o.without.length > 0 ? ' without ' + o.without.join(', ') : '';
  console.log(`T12 exhaustive: annex ${o.annex}${without}, bound ${o.bound}`);
  const r = search({ program, bound: o.bound });
  for (const v of r.violations) {
    console.log(`T12 violation: x ${v.x}\n  S:  ${show(v.s)}\n  S': ${show(v.s2)}\n  M(S):  ${v.a}\n  M(S'): ${v.b}`);
  }
  console.log(`T12 EXHAUSTIVE: ${r.states} states, ${r.pairs} pairs (S, S'), ${r.comparisons} comparisons, ${r.found} violations (source, x and signature of S'), ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return r.found === 0 ? 0 : 1;
}

if (isStartedScript(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (error) {
    if (!(error instanceof Usage)) throw error;
    console.error(`test/t12/exhaustive.mjs: ${error.message}`);
    process.exitCode = 2;
  }
}
