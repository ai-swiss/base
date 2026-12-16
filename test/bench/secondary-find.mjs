#!/usr/bin/env node
// The measures of a run of the gate of finding that do not decide it (the gate decides by the cells alone): for
// each finder of a file that `replay-find.mjs --places` wrote, over all its plays, the rate of a right entry among the
// first ten rows, of a right first row, the mean reciprocal place among the first ten, the empty answers and the
// answers whose first row is not right; and for each finder against each comparator (score-1, draft-1) the paired
// difference of each rate with its 95 % interval by a bootstrap that draws whole requests, since one request is
// played in two benches and as a query, and its plays are not independent.
//
//   node test/bench/secondary-find.mjs <places.json> [--resamples <n>] [--seed <n>]
//
// The draw is seeded, so two runs on one file print the same intervals. No model and no network.

import { readFileSync } from 'node:fs';

import { isStartedScript } from '../../scripts/lib/entry.mjs';

const COMPARATORS = ['score-1', 'draft-1'];
const MEASURES = /** @type {const} */ (['found_top10', 'right_first', 'reciprocal_place', 'empty', 'wrong_first']);
const RESAMPLES = 5000;
const SEED = 20261210;

/** @typedef {{ bench: string, kind: string, language: string, id: string, place: number | null, rows: number }} Placed */
/** @typedef {Record<(typeof MEASURES)[number], number>} Values */

/** The value of each measure on one play. @param {Placed} p @returns {Values} */
export function valuesOf(p) {
  return {
    found_top10: p.place === null ? 0 : 1,
    right_first: p.place === 1 ? 1 : 0,
    reciprocal_place: p.place === null ? 0 : 1 / p.place,
    empty: p.rows === 0 ? 1 : 0,
    wrong_first: p.rows > 0 && p.place !== 1 ? 1 : 0,
  };
}

/** @param {Placed} p */
const keyOf = (p) => `${p.bench}\t${p.kind}\t${p.id}`;

/** A seeded draw in [0, 1). @param {number} seed */
function draws(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The paired differences of one finder against one comparator, play by play, grouped by request. The two must hold
 * the same plays. @param {Placed[]} mine @param {Placed[]} theirs @param {string} what names the pair in an error
 * @returns {Map<string, Values[]>}
 */
export function pairedByRequest(mine, theirs, what) {
  const other = new Map(theirs.map((p) => [keyOf(p), p]));
  if (other.size !== theirs.length || mine.length !== theirs.length) throw new Error(`${what}: the two do not hold the same plays (${mine.length} and ${theirs.length})`);
  /** @type {Map<string, Values[]>} */
  const byRequest = new Map();
  for (const p of mine) {
    const q = other.get(keyOf(p));
    if (!q) throw new Error(`${what}: the play ${keyOf(p)} has no pair`);
    const [a, b] = [valuesOf(p), valuesOf(q)];
    const d = /** @type {Values} */ (Object.fromEntries(MEASURES.map((m) => [m, a[m] - b[m]])));
    byRequest.set(p.id, [...(byRequest.get(p.id) ?? []), d]);
  }
  return byRequest;
}

/**
 * The mean difference per play of each measure and its 95 % interval, by resampling whole requests with replacement.
 * @param {Map<string, Values[]>} byRequest @param {number} resamples @param {number} seed
 */
export function clusteredInterval(byRequest, resamples, seed) {
  const requests = [...byRequest.keys()].sort();
  const sums = requests.map((id) => {
    const plays = /** @type {Values[]} */ (byRequest.get(id));
    return { n: plays.length, sum: Object.fromEntries(MEASURES.map((m) => [m, plays.reduce((s, v) => s + v[m], 0)])) };
  });
  const total = sums.reduce((s, c) => s + c.n, 0);
  const mean = Object.fromEntries(MEASURES.map((m) => [m, sums.reduce((s, c) => s + c.sum[m], 0) / total]));
  const next = draws(seed);
  /** @type {Record<string, number[]>} */
  const drawn = Object.fromEntries(MEASURES.map((m) => [m, []]));
  for (let r = 0; r < resamples; r++) {
    let n = 0;
    const acc = Object.fromEntries(MEASURES.map((m) => [m, 0]));
    for (let i = 0; i < sums.length; i++) {
      const c = sums[Math.floor(next() * sums.length)];
      n += c.n;
      for (const m of MEASURES) acc[m] += c.sum[m];
    }
    for (const m of MEASURES) drawn[m].push(acc[m] / n);
  }
  const at = (/** @type {number[]} */ xs, /** @type {number} */ q) => xs[Math.min(xs.length - 1, Math.floor(q * xs.length))];
  return Object.fromEntries(MEASURES.map((m) => {
    const xs = drawn[m].sort((a, b) => a - b);
    return [m, { mean: mean[m], low: at(xs, 0.025), high: at(xs, 0.975) }];
  }));
}

/** The rate of each measure over the plays of one finder. @param {Placed[]} plays */
function ratesOf(plays) {
  const values = plays.map(valuesOf);
  return { plays: plays.length, requests: new Set(plays.map((p) => p.id)).size, ...Object.fromEntries(MEASURES.map((m) => [m, values.reduce((s, v) => s + v[m], 0) / plays.length])) };
}

/** @param {string[]} argv */
function readArgs(argv) {
  const [file, ...rest] = argv;
  if (!file || file.startsWith('--')) throw new Error('usage: node test/bench/secondary-find.mjs <places.json> [--resamples <n>] [--seed <n>]');
  const at = (/** @type {string} */ flag, /** @type {number} */ fallback) => {
    if (!rest.includes(flag)) return fallback;
    const v = Number(rest[rest.indexOf(flag) + 1]);
    if (!Number.isInteger(v) || v < 1) throw new Error(`${flag} takes a whole number of 1 or more`);
    return v;
  };
  return { file, resamples: at('--resamples', RESAMPLES), seed: at('--seed', SEED) };
}

function main() {
  const { file, resamples, seed } = readArgs(process.argv.slice(2));
  /** @type {{ set: string, top: number, finders: Record<string, Placed[]> }} */
  const run = JSON.parse(readFileSync(file, 'utf8'));
  const rates = Object.fromEntries(Object.entries(run.finders).map(([f, plays]) => [f, ratesOf(plays)]));
  /** @type {Record<string, Record<string, any>>} */
  const against = {};
  for (const [f, plays] of Object.entries(run.finders)) {
    if (COMPARATORS.includes(f)) continue;
    against[f] = Object.fromEntries(COMPARATORS.filter((c) => run.finders[c]).map((c) => [c, clusteredInterval(pairedByRequest(plays, run.finders[c], `${f} against ${c}`), resamples, seed)]));
  }
  console.log(JSON.stringify({ set: run.set, top: run.top, resamples, seed, rates, against }, null, 1));
  return 0;
}

if (isStartedScript(import.meta.url)) process.exitCode = main();
