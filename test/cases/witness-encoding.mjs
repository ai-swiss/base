#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Encoding of the witnesses (`test/cases/witness-encoding.mjs`): each witness carries the whole SHA-256 of its text, and the bytes of a proposal read back as one pair.","fr":"Encodage des témoins (`test/cases/witness-encoding.mjs`): chaque témoin porte le SHA-256 entier de son texte, et les octets d'une proposition se relisent comme une seule paire."}}
// The witnesses (Part 1, I.4.5 and I.5.7): each carries the whole SHA-256 of its text, and the bytes the witness of a
// proposal digests read back as one pair (K, D') and no other. The pairs below are built to give the bytes of the pair
// they imitate through a separator of a line encoding (a path that holds a line feed, a line `--`); the property
// cases draw pairs from a seeded generator, so a run is the same on every machine.
//
//   node test/cases/witness-encoding.mjs

import assert from 'node:assert/strict';

import { createSuite } from '../lib/harness.mjs';
import * as runClause from '../../src/core/run-clause.mjs';
import * as witness from '../../src/core/witness.mjs';

const { test, finish } = createSuite({ summary: 'WITNESS ENCODING', source: new URL(import.meta.url), declares: /^await test\(/gm });

const D = (/** @type {string} */ c) => c.repeat(64);
/** @typedef {Array<[string, string]>} Entries */
const W = (/** @type {Entries} */ agreed, /** @type {Entries} */ proposed) => witness.proposalWitness(agreed, proposed);

/** A generator of numbers in [0, 1) from a seed (mulberry32): the same draws on every run. @param {number} seed */
function draws(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The characters a path is drawn from: the separators of every line encoding, and characters of several byte lengths.
const ALPHABET = ['a', 'b', '/', '.', ' ', '-', '\n', '\r', '\0', 'é', '中', '😀', '  ', '--'];

/** Entries with distinct paths, empty paths and separators included. @param {() => number} r */
function entries(r) {
  const out = new Map();
  const n = Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {
    const len = Math.floor(r() * 6);
    const p = Array.from({ length: len }, () => ALPHABET[Math.floor(r() * ALPHABET.length)]).join('');
    out.set(p, r() < 0.2 ? 'absent' : D('0123456789abcdef'[Math.floor(r() * 16)]));
  }
  return /** @type {Entries} */ ([...out]);
}
const sorted = (/** @type {Entries} */ e) => [...e].sort((x, y) => Buffer.compare(Buffer.from(x[0]), Buffer.from(y[0])));

await test('X224: the bytes of a pair read back as that pair, whatever its paths hold', () => {
  const r = draws(224);
  for (let i = 0; i < 2000; i++) {
    const agreed = entries(r);
    const proposed = entries(r);
    assert.deepEqual(witness.readPair(witness.pairBytes(agreed, proposed)), { agreed: sorted(agreed), proposed: sorted(proposed) });
  }
});

await test('X224: two different pairs never give the same bytes', () => {
  const r = draws(17);
  const seen = new Map();
  for (let i = 0; i < 2000; i++) {
    const pair = [entries(r), entries(r)];
    const key = JSON.stringify(pair.map(sorted));
    const bytes = witness.pairBytes(pair[0], pair[1]).toString('base64');
    if (seen.has(bytes)) assert.equal(seen.get(bytes), key, 'two pairs with the same bytes');
    seen.set(bytes, key);
  }
});

await test('X224: bytes of another shape are refused, and a path listed twice is never digested', () => {
  const good = witness.pairBytes([['a.md', D('a')]], [['a.md', D('b')]]);
  assert.throws(() => witness.readPair(good.subarray(0, good.length - 1)), witness.WitnessInputError);
  assert.throws(() => witness.readPair(Buffer.concat([good, Buffer.from([0])])), witness.WitnessInputError);
  assert.throws(() => witness.pairBytes([['a.md', D('a')], ['a.md', D('b')]], []), witness.WitnessInputError);
  // Boundary cases (Grok H102 reread): lone surrogates refused (never collide with U+FFFD), U+FEFF preserved,
  // non-BMP UTF-8 sort order (U+10000 after U+E000), empty maps, invalid UTF-8 rejected by readPair, length >= 2^32.
  assert.throws(() => witness.pairBytes([['\uD800', D('a')]], []), witness.WitnessInputError, 'lone high surrogate refused');
  assert.throws(() => witness.pairBytes([['\uDFFF', D('a')]], []), witness.WitnessInputError, 'lone low surrogate refused');
  assert.throws(() => witness.pairBytes([], [['ok.md', '\uD800']]), witness.WitnessInputError, 'lone surrogate in digest refused');
  assert.deepEqual(witness.readPair(witness.pairBytes([['\uFFFD', D('a')]], [])), { agreed: [['\uFFFD', D('a')]], proposed: [] });
  assert.deepEqual(witness.readPair(witness.pairBytes([['\uFEFFa.md', D('a')]], [])), { agreed: [['\uFEFFa.md', D('a')]], proposed: [] });
  const nonBmp = witness.pairBytes([['\u{10000}', D('a')], ['\uE000', D('b')]], []);
  assert.deepEqual(witness.readPair(nonBmp).agreed, [['\uE000', D('b')], ['\u{10000}', D('a')]], 'UTF-8 byte order puts U+E000 before U+10000');
  assert.deepEqual(witness.readPair(witness.pairBytes([], [])), { agreed: [], proposed: [] });
  // Invalid UTF-8 bytes in a field payload are refused strictly by readPair (no U+FFFD replacement).
  const badUtf8 = Buffer.concat([Buffer.from([0, 0, 0, 2, 0x76, 0x33, 0, 0, 0, 1, 0, 0, 0, 1, 0xff, 0, 0, 0, 0, 0, 0, 0, 0])]);
  assert.throws(() => witness.readPair(badUtf8), witness.WitnessInputError);
  // Oversize u32 header on a truncated buffer is rejected before reading.
  const oversize = Buffer.from([0, 0, 0, 2, 0x76, 0x33, 0xff, 0xff, 0xff, 0xff]);
  assert.throws(() => witness.readPair(oversize), witness.WitnessInputError);
});

await test('H102: a path that holds a line feed is no pair of two agreed lines', () => {
  assert.notEqual(W([[`x\n${D('b')}  y`, D('a')]], []), W([['x', D('a')], ['y', D('b')]], []));
  assert.notEqual(W([], [[`x\n${D('b')}  y`, D('a')]]), W([], [['x', D('a')], ['y', D('b')]]));
});

await test('H102: an agreed line equal to `--` never moves a line between the agreed state and the proposal', () => {
  assert.notEqual(W([[`a\n--\n${D('e')}  q`, D('d')]], [['r', D('f')]]), W([['a', D('d')]], [[`q\n--\n${D('f')}  r`, D('e')]]));
});

await test('H102: an empty path is a field of no byte, apart from no entry and from a path of spaces', () => {
  const empty = W([['', D('a')]], []);
  assert.notEqual(empty, W([], []));
  assert.notEqual(empty, W([[' ', D('a')]], []));
});

await test('H100: every witness carries the whole SHA-256; the form of 128 bits is no form', () => {
  const v = W([['a.md', D('a')]], [['a.md', D('b')]]);
  assert.equal(witness.isProposalWitness(v), true);
  assert.equal(v.length, 'v3:'.length + 64);
  assert.equal(witness.isProposalWitness(v.slice(0, 'v3:'.length + 32)), false);
  const r = runClause.runWitness(`sha256:${D('1')}`, 'a#tool-x', ['1']);
  assert.equal(r.length, 'r3:'.length + 64);
  assert.equal(runClause.isRunWitness(r.slice(0, 'r3:'.length + 32)), false);
});

const K0 = /** @type {Entries} */ ([['a.md', D('a')]]);
const K1 = /** @type {Entries} */ ([['a.md', D('b')]]);
const K2 = /** @type {Entries} */ ([['a.md', D('c')]]);
const P0 = /** @type {Entries} */ ([['b.md', D('d')]]);
const P1 = /** @type {Entries} */ ([['b.md', D('e')]]);

await test('M56: under v3 an agreed state two agreements back is found, and a moved proposal is said as such', () => {
  // The print was made on K0; two agreements moved K to K2 since.
  assert.equal(witness.sideMoved(W(K0, P0), P0, [K1, K0]), 'agreed state');
  assert.equal(witness.sideMoved(W(K2, P0), P1, [K1, K0]), 'proposal');
});

await test('M56: v3 is the one form of the witness of a proposal: a form asked by name is not made, and a v4: witness is no witness', () => {
  const v3 = W(K0, P0);
  const asked = /** @type {(k: Entries, p: Entries, form: string) => string} */ (witness.proposalWitness)(K0, P0, 'v4');
  assert.equal(asked, v3, 'a second argument of form changes nothing');
  const v4 = `v4:${'0'.repeat(16)}.${v3.slice('v3:'.length)}`;
  const isWitness = /** @type {(w: unknown, form: string) => boolean} */ (witness.isProposalWitness);
  const matches = /** @type {(a: string, b: string, form: string) => boolean} */ (witness.witnessMatches);
  assert.equal(isWitness(v4, 'v4'), false);
  assert.equal(matches(v4, v4, 'v4'), false);
});

await test('witnessOf refuses a text with a lone surrogate, which UTF-8 would write as U+FFFD', () => {
  assert.throws(() => witness.witnessOf('r3', 'run\n\uD800'), witness.WitnessInputError);
  assert.throws(() => witness.witnessOf('d3', 'entry a\uDFFF.md x\n'), witness.WitnessInputError);
  assert.match(witness.witnessOf('r3', 'run\n\uFFFD'), witness.witnessForm('r3'));
  assert.match(witness.witnessOf('d3', ''), witness.witnessForm('d3'));
});

finish();
