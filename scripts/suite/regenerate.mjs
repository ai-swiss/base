// One CP5 vector regenerated (MIGRATION 6, steps 1 to 4): retired by name, or converted by μ, its records repinned,
// its expected facts and pages recomputed by the new reader, and the conservation law of its CP5 verdict read.
// Inputs keep their bytes where their form still exists; the id and the clause stay; the members `blind`,
// `blind_delivery` and `pages_blind` are emptied (step 5); `was` records the CP5 verdict where the verdict changed.

import { lawOne, lawTwo } from './conserve.mjs';
import { Doc } from '../../src/from-1/doc.mjs';
import { formsLeft, mu } from '../../src/from-1/mu.mjs';
import { cmpBytes } from '../../src/core/order.mjs';
import { pagesOf } from './write.mjs';

/**
 * @typedef {import('./conserve.mjs').Fact} Fact
 * @typedef {import('./conserve.mjs').Break} Break
 * @typedef {import('../../src/core/m/index.mjs').Suite} Suite
 * @typedef {{ files: Map<string, Buffer>, other: string[], dots: string[] }} State
 * @typedef {(state: State) => { facts: string, pages: () => Map<string, string> }} Reader
 * @typedef {{ id: string, record: string, old: string, new: string }} Pin
 * @typedef {object} Outcome
 * @property {Record<string, unknown> | null} vector the regenerated vector, or null when it is retired
 * @property {string | null} retired the reason it is retired
 * @property {object} report what the generator prints and checks
 */

/** The codes whose vectors leave the suite, and why (MIGRATION 6, step 2). */
const RETIRED = new Map([['E241', 'E241 is withdrawn: a way of working in a face needs no Use when: line any more']]);

/** @param {string} text @returns {Fact[]} */
export const parseFacts = (text) => text.trimEnd().split('\n').map((l) => JSON.parse(l));

/** @param {Fact[]} facts */
export const stateOf = (facts) => facts.find((f) => f[0] === 'state') ?? ['state', 'none'];

/**
 * One digest rewritten on one line of a file of the state, or false when the line does not hold the old digest.
 * @param {Map<string, Buffer>} files @param {string} path @param {number} line 1-based @param {string} old @param {string} digest
 */
function rewriteDigest(files, path, line, old, digest) {
  const doc = files.has(path) ? Doc.of(/** @type {Buffer} */ (files.get(path))) : null;
  const text = doc?.lines[line - 1]?.text;
  if (!doc || text === undefined || !text.includes(old)) return false;
  doc.rewrite(line - 1, text.replace(old, digest));
  files.set(path, doc.bytes());
  return true;
}

/**
 * The digests μ made stale in one reading: a record that raised N401, and a package whose pin raised E321, where CP5
 * had neither. Each is given with the line that holds it and the digest the new reader computes.
 * @param {Fact[]} base @param {Fact[]} facts
 * @returns {Array<{ kind: 'record' | 'mount', at: string, path: string, line: number, old: string, digest: string | undefined }>}
 */
function staleDigests(base, facts) {
  const before = new Set(base.filter((f) => f[0] === 'finding').map((f) => JSON.stringify(f)));
  const fresh = (/** @type {Fact} */ f) => f[0] === 'finding' && !before.has(JSON.stringify(f));
  const field = (/** @type {string} */ at, /** @type {string} */ token) => facts.find((g) => g[0] === 'field' && g[1] === at && g[2] === token);
  const needs = new Map(facts.filter((f) => f[0] === 'need').map((f) => [f[1], f[2]]));
  const parts = new Map(facts.filter((f) => f[0] === 'part').map((f) => [f[1], f[f.length - 1]]));
  const holders = new Map(facts.filter((f) => f[0] === 'edge' && f[2] === 'mounts').map((f) => [f[3], f[1]]));
  const out = [];
  for (const f of facts.filter((g) => fresh(g) && g[1] === 'N401')) {
    const record = field(f[2], 'Record');
    if (record) out.push({ kind: /** @type {const} */ ('record'), at: f[2], path: f[2].slice(0, f[2].indexOf('#')), line: Number(record[4]), old: record[3], digest: needs.get(f[3]) });
  }
  for (const f of facts.filter((g) => fresh(g) && g[1] === 'E321')) {
    const pin = field(f[2], 'Pin');
    const holder = holders.get(f[2]);
    if (pin && holder !== undefined) out.push({ kind: /** @type {const} */ ('mount'), at: f[2], path: holder === '.' ? 'AGENTS.md' : `${holder}/AGENTS.md`, line: Number(pin[4]), old: pin[3], digest: parts.get(f[2]) });
  }
  return out;
}

/**
 * The step `repin` (MIGRATION 6, step 1): the digest of each `Record:` line that μ made stale is rewritten to the
 * need digest the new reader computes, and so is the pin of each `Mounts:` line whose package μ changed (a question
 * for the integrator: MIGRATION names records only). Stale means: N401 or E321 in the facts after μ and not in the
 * `base` facts, which are the CP5 facts of a vector valid at CP5, and otherwise the new reader's facts of the state
 * before μ (CP5 stopped before stage 4 there). A digest that stays stale after the step is listed. Pins go first,
 * inner packages before outer ones, so the step reads the state again after each round.
 * @param {{ id: string, files: Map<string, Buffer>, base: Fact[], read: (files: Map<string, Buffer>) => Fact[] }} at
 * @returns {{ files: Map<string, Buffer>, pins: Pin[], unpinned: string[] }}
 */
function repin({ id, files, base, read }) {
  const out = new Map(files);
  /** @type {Pin[]} */
  const pins = [];
  for (let round = 0; round < 64; round++) {
    const stale = staleDigests(base, read(out));
    const mounts = stale.filter((s) => s.kind === 'mount');
    const now = mounts.length > 0 ? mounts : stale;
    const done = now.filter((s) => s.digest !== undefined && rewriteDigest(out, s.path, s.line, s.old, /** @type {string} */ (s.digest)));
    pins.push(...done.map((s) => ({ id, record: `${s.kind} ${s.at}`, old: s.old, new: /** @type {string} */ (s.digest) })));
    if (done.length === 0) return { files: out, pins, unpinned: stale.map((s) => `${s.kind} ${s.at}`) };
  }
  throw new Error(`vector ${id}: the step repin did not end after 64 rounds`);
}

/** @param {Map<string, Buffer>} files */
const encode = (files) => Object.fromEntries([...files].sort(([a], [b]) => cmpBytes(a, b)).map(([k, b]) => [k, b.toString('base64')]));

/**
 * The edges of two routes compared: those written from the CP5 edges and those the N419 notices give.
 * A CP5 edge whose source or target is out in the new facts is no difference: N419 is raised only where the link
 * and its target are read (MIGRATION 6, step 1), and an out thing has no `object` line.
 * @param {Array<{ source: string, target: string }>} a @param {Array<{ source: string, target: string }>} b
 * @param {Fact[]} facts the new facts
 * @returns {string[]} the edges in one list and not the other
 */
function edgeDiff(a, b, facts) {
  const key = (/** @type {{ source: string, target: string }} */ e) => `${e.source} -> ${e.target}`;
  const objects = new Set(facts.filter((f) => f[0] === 'object').map((f) => f[1]));
  const left = new Set(a.filter((e) => objects.has(e.source) && objects.has(e.target)).map(key));
  const right = new Set(b.map(key));
  return [...[...left].filter((k) => !right.has(k)).map((k) => `CP5 only: ${k}`), ...[...right].filter((k) => !left.has(k)).map((k) => `N419 only: ${k}`)];
}

/**
 * A CP5 vector regenerated.
 * @param {Record<string, any>} v the CP5 vector
 * @param {{ suite: Suite, read: Reader }} ctx
 * @returns {Outcome}
 */
export function regenerate(v, ctx) {
  if (typeof v.facts !== 'string') throw new Error(`vector ${v.id}: an open vector cannot be regenerated; decide its reading first`);
  const cp5 = parseFacts(v.facts);
  const code = [...RETIRED.keys()].find((c) => cp5.some((f) => f[0] === 'finding' && f[1] === c));
  if (code) return { vector: null, retired: /** @type {string} */ (RETIRED.get(code)), report: {} };
  const state = { other: v.other, dots: v.dots };
  const files = new Map(Object.entries(v.files).map(([k, b]) => [k, Buffer.from(String(b), 'base64')]));
  const readFacts = (/** @type {Map<string, Buffer>} */ f) => parseFacts(ctx.read({ ...state, files: f }).facts);
  const valid = stateOf(cp5)[1] === 'valid';
  const base = valid ? cp5 : readFacts(files);
  const pin = (/** @type {Map<string, Buffer>} */ f) => repin({ id: v.id, files: f, base, read: readFacts });
  // The N419 notices are read on the state as `repin` leaves it, which moves no line: a package μ changed is out by
  // its pin until then, and a link in it raises no N419.
  const readPinned = (/** @type {Map<string, Buffer>} */ f) => readFacts(pin(f).files);
  const converted = mu(files, cp5, { suite: ctx.suite, read: readPinned });
  const pinned = pin(converted.files);
  const final = ctx.read({ ...state, files: pinned.files });
  const facts = parseFacts(final.facts);
  const cross = valid && converted.route === 'edges'
    ? edgeDiff(converted.edges, mu(files, cp5, { suite: ctx.suite, read: readPinned, route: 'n419' }).edges, facts) : [];
  const now = stateOf(facts)[1];
  const breaks = valid ? lawTwo(cp5, facts) : lawOne(cp5, facts, converted.maps);
  const left = [...formsLeft(pinned.files, ctx.suite), ...facts.filter((f) => f[0] === 'finding' && f[1] === 'N419').map((f) => `N419 at ${f[2]}`)];
  const pages = pagesOf({ ...state, files: pinned.files }, ctx.read, final);
  /** @type {Record<string, unknown>} */
  const vector = { id: v.id, clause: v.clause, class: v.class, files: encode(pinned.files), other: v.other, dots: v.dots, facts: final.facts, blind: [], blind_delivery: [] };
  if ((now === 'valid') !== valid) vector.was = valid ? 'valid' : 'invalid';
  if (pages.size > 0) {
    vector.pages = Object.fromEntries([...pages].sort(([a], [b]) => cmpBytes(a, b)).map(([k, s]) => [k, Buffer.from(s, 'utf8').toString('base64')]));
    vector.pages_blind = [];
  }
  return {
    vector, retired: null,
    report: { route: converted.route, counts: converted.counts, unplaced: converted.unplaced, cross, pins: pinned.pins, unpinned: pinned.unpinned, breaks, left, was: valid ? 'valid' : 'invalid', now, hadPages: Boolean(v.pages) },
  };
}
