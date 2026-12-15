#!/usr/bin/env node
// T12 by pairs (CONCEPTION 3.1.8; PREUVES 2, row 1, evidence (a)): pairs (S, S') built by the definition of the
// property, run on the reference reader of src/core/m/. S is a random folder with at least one unit out of a kind;
// S' rewrites files damaged in S (random bytes in the lines of the out unit, random lines anywhere in the file, a
// valid repair, a `Follows:` line added, removed or retargeted), removes or renames an out entry, or adds or removes
// a file at or below an out entry or package. For every x sound in S and in S', M(S) and M(S') must hold the same
// `candidate`, `delivered`, `replaced`, `uses` and `need` lines whose way of working or part is x.
//
//   node test/t12/pairs.mjs                         10,000 pairs per unit kind, a fresh seed (printed)
//   node test/t12/pairs.mjs --pairs 200 --seed 7    another count, a given seed
//   node test/t12/pairs.mjs --replay entry:123456   one pair again, with its files and its lines
//   node test/t12/pairs.mjs --variant by-thing      a variant of the reader (test/t12/variant.mjs)
//
// Exit 0 when no pair breaks T12, 1 with one paragraph per violation (its seed first), 2 on a wrong argument.

import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { UNIT_KINDS, draw } from './draw.mjs';
import { addOrRemoveBelow, moveEntry, rewrite } from './edits.mjs';
import { damagedFiles, deliveryOf, outUnits, parseFacts, soundTargets } from './facts.mjs';
import { inject } from './faults.mjs';
import { NO_PIN, copyModel, render } from './model.mjs';
import { makeRng, pairSeed } from './rng.mjs';
import { loadReader } from './variant.mjs';
import { isStartedScript } from '../../scripts/lib/entry.mjs';

/**
 * @typedef {import('./draw.mjs').UnitKind} UnitKind
 * @typedef {import('./draw.mjs').Drawn} Drawn
 * @typedef {import('./edits.mjs').State} State
 * @typedef {import('./edits.mjs').Source} Source
 * @typedef {import('./facts.mjs').Line} Line
 * @typedef {import('./facts.mjs').OutUnit} OutUnit
 * @typedef {import('./rng.mjs').Rng} Rng
 * @typedef {(state: State) => Line[]} Reader
 * @typedef {{ kind: UnitKind, seed: number, x: string, edits: string[], onlyS: string[], onlyS2: string[] }} Violation
 * @typedef {{ kind: UnitKind, seed: number, compared: number, edits: string[], violations: Violation[],
 *   s: State, s2: State, factsS: Line[], factsS2: Line[] }} Pair
 */

const SUITE = fileURLToPath(new URL('../../suite', import.meta.url));

/**
 * The reader as a function from a state to its parsed facts.
 * @param {string | null} variant
 * @returns {Promise<Reader>}
 */
export async function readerOf(variant) {
  const m = await loadReader(variant);
  const suite = m.loadSuite(SUITE);
  return (state) => parseFacts(m.read(state, suite).facts);
}

/**
 * The pin of the package `p` that the root mounts: the digest of the package once every fault the generator put
 * in it is repaired, so that a repair in S' can make the package sound.
 * @param {Drawn} m @param {Reader} read
 */
function setPin(m, read) {
  if (!m.files.has('p/AGENTS.md')) return;
  const good = copyModel(m);
  for (const [path, f] of m.repairs) if (path.startsWith('p/')) good.files.set(path, f);
  good.pin = NO_PIN;
  const part = read(render(good)).find((l) => l[0] === 'part' && l[1] === 'p');
  if (!part) throw new Error('test/t12/pairs.mjs: the reader gives no part line for the package p; the generator cannot pin it');
  m.pin = String(part[8]).slice('sha256:'.length);
}

/**
 * S: a drawn folder whose facts put out at least one unit of the kind.
 * @param {Rng} rng @param {UnitKind} kind @param {Reader} read
 */
function drawSource(rng, kind, read) {
  for (let tries = 0; tries < DRAWS; tries++) {
    const model = draw(rng, kind, { inject });
    setPin(model, read);
    const r = render(model);
    const facts = read(r);
    const units = outUnits(facts).filter((u) => u.kind === kind);
    if (units.length > 0) return { src: /** @type {Source} */ ({ state: { files: r.files, unreadable: r.unreadable }, model, spans: r.spans }), facts, units };
  }
  throw new Error(`test/t12/pairs.mjs: ${DRAWS} folders drawn and none puts out a unit of kind ${kind}; the faults of test/t12/faults.mjs no longer reach that kind`);
}

/** How many folders a pair may draw before the generator gives up on a unit kind. */
const DRAWS = 1000;

/** @param {State} s @returns {State} */
const copyState = (s) => ({ files: new Map(s.files), unreadable: new Map(s.unreadable) });

/**
 * One edit of S' for the unit chosen in S.
 * @param {Rng} rng @param {State} s2 @param {Source} src @param {OutUnit} unit @param {Map<string, OutUnit[]>} damaged
 * @returns {string}
 */
function editFor(rng, s2, src, unit, damaged) {
  const same = (/** @type {OutUnit} */ u) => u.kind === unit.kind && u.address === unit.address && u.code === unit.code && u.place === unit.place;
  const files = [...damaged].filter(([, us]) => us.some(same)).map(([p]) => p).filter((p) => s2.files.has(p));
  const r = rng.next();
  if (unit.kind === 'entry' && r < 0.5) return `${unit.address}: ${moveEntry(rng, s2, src, unit.address)}`;
  if ((unit.kind === 'entry' || unit.kind === 'package') && (r > 0.8 || files.length === 0)) {
    const done = addOrRemoveBelow(rng, s2, unit.address);
    if (done !== null) return done;
  }
  if (files.length === 0) return 'nothing left to edit';
  const path = rng.pick(files);
  return `${path}: ${rewrite(rng, s2, src, path, unit)}`;
}

/**
 * One pair: S, S' and the comparison of the delivery lines of every x sound in both.
 * @param {Reader} read @param {UnitKind} kind @param {number} seed
 * @returns {Pair}
 */
function onePair(read, kind, seed) {
  const rng = makeRng(seed);
  const { src, facts, units } = drawSource(rng, kind, read);
  const s = src.state;
  const damaged = damagedFiles(facts, [...s.files.keys()], src.spans);
  const s2 = copyState(s);
  const edits = [editFor(rng, s2, src, rng.pick(units), damaged)];
  if (rng.chance(0.3)) {
    const all = outUnits(facts);
    edits.push(editFor(rng, s2, src, rng.pick(all), damaged));
  }
  const facts2 = read(s2);
  const sound = soundTargets(facts);
  const sound2 = soundTargets(facts2);
  /** @type {Violation[]} */
  const violations = [];
  let compared = 0;
  for (const x of sound) {
    if (!sound2.has(x)) continue;
    compared += 1;
    const a = deliveryOf(facts, x);
    const b = deliveryOf(facts2, x);
    const onlyS = a.filter((l) => !b.includes(l));
    const onlyS2 = b.filter((l) => !a.includes(l));
    if (onlyS.length + onlyS2.length > 0) violations.push({ kind, seed, x, edits, onlyS, onlyS2 });
  }
  return { kind, seed, compared, edits, violations, s, s2, factsS: facts, factsS2: facts2 };
}

/**
 * Pairs of every unit kind.
 * @param {{ read: Reader, perKind: number, seed: number, kinds?: readonly UnitKind[], stopAfter?: number }} o
 *   `stopAfter`: stop a kind once that many violations are found (a must-fail-first run needs one)
 */
export function runPairs(o) {
  const kinds = o.kinds ?? UNIT_KINDS;
  /** @type {Record<string, { pairs: number, compared: number, violations: number, edits: Record<string, number> }>} */
  const byKind = {};
  /** @type {Violation[]} */
  const violations = [];
  for (const kind of kinds) {
    const k = { pairs: 0, compared: 0, violations: 0, edits: /** @type {Record<string, number>} */ ({}) };
    byKind[kind] = k;
    for (let i = 0; i < o.perKind && (o.stopAfter === undefined || k.violations < o.stopAfter); i++) {
      const p = onePair(o.read, kind, pairSeed(o.seed, UNIT_KINDS.indexOf(kind), i));
      k.pairs += 1;
      k.compared += p.compared;
      for (const e of p.edits) {
        const way = /(bytes|lines|repair|follows|remove|rename|add|nothing)\b/.exec(e.replace(/^[^:]*: /, ''))?.[1] ?? 'other';
        k.edits[way] = (k.edits[way] ?? 0) + 1;
      }
      k.violations += p.violations.length;
      violations.push(...p.violations);
    }
  }
  return { byKind, violations };
}

/** @param {Violation} v @returns {string} */
export function describe(v) {
  return [
    `T12 violation: seed ${v.kind}:${v.seed}, x ${v.x}, S' by ${v.edits.join('; ')}`,
    ...v.onlyS.map((l) => `  only in M(S):  ${l}`),
    ...v.onlyS2.map((l) => `  only in M(S'): ${l}`),
    `  replay: node test/t12/pairs.mjs --replay ${v.kind}:${v.seed}${variantArg ? ' --variant ' + variantArg : ''}`,
  ].join('\n');
}

let variantArg = /** @type {string | null} */ (null);

/** A wrong argument: exit 2, where a violation or a defect of the reader is exit 1. */
class Usage extends Error {}

/** @param {string[]} argv */
function parseArgs(argv) {
  const o = { pairs: 10000, seed: randomInt(2 ** 31), variant: /** @type {string | null} */ (null), replay: /** @type {string | null} */ (null) };
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined) throw new Usage(`${flag} needs a value`);
    if (flag === '--pairs') o.pairs = Number(value);
    else if (flag === '--seed') o.seed = Number(value);
    else if (flag === '--variant') o.variant = value;
    else if (flag === '--replay') o.replay = value;
    else throw new Usage(`unknown option ${flag}`);
  }
  if (!Number.isInteger(o.pairs) || o.pairs < 1 || !Number.isInteger(o.seed) || o.seed < 0) throw new Usage('--pairs and --seed take whole numbers');
  return o;
}

/** @param {State} s @param {State} s2 */
function changedFiles(s, s2) {
  const paths = [...new Set([...s.files.keys(), ...s2.files.keys()])].sort();
  return paths.filter((p) => !s.files.get(p)?.equals(s2.files.get(p) ?? Buffer.alloc(0)) || s.unreadable.has(p) !== s2.unreadable.has(p) || !s.files.has(p));
}

/** @param {Reader} read @param {string} replay */
function printReplay(read, replay) {
  const [kind, seed] = replay.split(':');
  if (!UNIT_KINDS.includes(/** @type {UnitKind} */ (kind)) || !/^\d+$/.test(seed ?? '')) throw new Usage('--replay takes <kind>:<seed>, as a failure prints it');
  const p = onePair(read, /** @type {UnitKind} */ (kind), Number(seed));
  const show = (/** @type {string} */ name, /** @type {State} */ st, /** @type {Line[]} */ facts) => {
    console.log(`==== ${name}`);
    for (const [path, bytes] of [...st.files].sort(([a], [b]) => (a < b ? -1 : 1))) console.log(`---- ${path}${st.unreadable.has(path) ? ' (unreadable)' : ''}\n${bytes.toString('utf8')}`);
    console.log(`---- facts (out, gap, delivery)\n${facts.filter((l) => /^(out|gap|candidate|delivered|replaced|uses|need|state)$/.test(String(l[0]))).map((l) => JSON.stringify(l)).join('\n')}`);
  };
  show('S', p.s, p.factsS);
  show("S'", p.s2, p.factsS2);
  console.log(`==== S' by ${p.edits.join('; ')}; files that differ: ${changedFiles(p.s, p.s2).join(', ')}`);
  for (const v of p.violations) console.log(describe(v));
  if (p.violations.length === 0) console.log(`no violation: ${p.compared} x sound in S and S' compared`);
  return p.violations.length === 0 ? 0 : 1;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  variantArg = o.variant;
  const read = await readerOf(o.variant);
  if (o.replay !== null) return printReplay(read, o.replay);
  const started = Date.now();
  console.log(`T12 pairs: seed ${o.seed}, ${o.pairs} pairs per unit kind, reader ${o.variant ?? 'src/core/m (reference)'}`);
  const r = runPairs({ read, perKind: o.pairs, seed: o.seed });
  for (const v of r.violations.slice(0, 20)) console.log(describe(v));
  if (r.violations.length > 20) console.log(`... and ${r.violations.length - 20} more violations`);
  for (const [kind, k] of Object.entries(r.byKind)) {
    const edits = Object.entries(k.edits).map(([e, n]) => e + ' ' + n).join(', ');
    console.log(`  ${kind}: ${k.pairs} pairs, ${k.compared} x sound in S and S' compared, ${k.violations} violations; S' by ${edits}`);
  }
  const total = Object.values(r.byKind).reduce((a, k) => ({ pairs: a.pairs + k.pairs, compared: a.compared + k.compared }), { pairs: 0, compared: 0 });
  console.log(`T12 PAIRS: ${total.pairs} pairs, ${total.compared} comparisons, ${r.violations.length} violations, seed ${o.seed}, ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return r.violations.length === 0 ? 0 : 1;
}

if (isStartedScript(import.meta.url)) {
  try {
    process.exitCode = await main();
  } catch (error) {
    if (!(error instanceof Usage)) throw error;
    console.error(`test/t12/pairs.mjs: ${error.message}`);
    process.exitCode = 2;
  }
}
