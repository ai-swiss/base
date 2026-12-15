#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files","cli"],"mechanism":["preview-then-write-edits"]},"title":{"en":"Line difference tests (`test/cases/format-line-difference.mjs`): bounded memory, the same output as the stated algorithm.","fr":"Tests de la différence de lignes (`test/cases/format-line-difference.mjs`): mémoire bornée, même sortie que l'algorithme décrit."}}
// The line difference of `apply` (program §2.13): the entries of the algorithm the program states, in memory that
// does not grow as the number of rounds times the number of lines. The search is checked against the algorithm
// written here as the program states it, with one copy of the furthest points per round, on pairs drawn at random,
// and against the length of the longest common subsequence computed by the classical table.

import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT, createSuite, runNode } from '../lib/harness.mjs';
import { diffFileLines } from '../../src/core/diff.mjs';
import { linesOf } from '../../src/core/text.mjs';

const { test, finish } = createSuite({ summary: 'FORMAT LINE DIFFERENCE', source: new URL(import.meta.url), declares: /^await test\(/gm });

/** Program §2.13, steps 2 to 4, word for word: a copy of the furthest x of every diagonal at each round. */
function statedDifference(filePath, beforeText, afterText) {
  const A = linesOf(beforeText);
  const B = linesOf(afterText);
  const N = A.length;
  const M = B.length;
  if (N === M && A.every((line, i) => line === B[i])) return [];
  const offset = N + M;
  const V = new Int32Array(2 * offset + 1);
  const trace = [];
  let foundD = 0;
  outer: for (let D = 0; D <= N + M; D++) {
    trace.push(V.slice());
    for (let k = -D; k <= D; k += 2) {
      let x = k === -D || (k !== D && V[offset + k - 1] < V[offset + k + 1]) ? V[offset + k + 1] : V[offset + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && A[x] === B[y]) { x++; y++; }
      V[offset + k] = x;
      if (x >= N && y >= M) { foundD = D; break outer; }
    }
  }
  const ops = [];
  let x = N;
  let y = M;
  for (let D = foundD; D > 0; D--) {
    const prevV = trace[D];
    const k = x - y;
    const prevK = k === -D || (k !== D && prevV[offset + k - 1] < prevV[offset + k + 1]) ? k + 1 : k - 1;
    const prevX = prevV[offset + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { ops.push({ type: '=', aLine: x, bLine: y, text: B[y - 1] }); x--; y--; }
    if (x === prevX) { ops.push({ type: '+', aLine: x, bLine: y, text: B[y - 1] }); y--; } else { ops.push({ type: '-', aLine: x, bLine: y, text: A[x - 1] }); x--; }
  }
  while (x > 0 && y > 0) { ops.push({ type: '=', aLine: x, bLine: y, text: B[y - 1] }); x--; y--; }
  ops.reverse();
  const ordered = [];
  for (let i = 0; i < ops.length;) {
    if (ops[i].type === '=') { ordered.push(ops[i++]); continue; }
    const run = [];
    while (i < ops.length && ops[i].type !== '=') run.push(ops[i++]);
    ordered.push(...run.filter((o) => o.type === '-'), ...run.filter((o) => o.type === '+'));
  }
  const near = (idx) => ordered.slice(Math.max(0, idx - 3), idx + 4).some((o) => o.type !== '=');
  return ordered.filter((o, idx) => o.type !== '=' || near(idx)).map((o) => [filePath, o.type === '-' ? `-${o.aLine}` : `${o.type}${o.bLine}`, o.text]);
}

function lcsLength(A, B) {
  let row = new Int32Array(B.length + 1);
  for (let i = 1; i <= A.length; i++) {
    const next = new Int32Array(B.length + 1);
    for (let j = 1; j <= B.length; j++) next[j] = A[i - 1] === B[j - 1] ? row[j - 1] + 1 : Math.max(row[j], next[j - 1]);
    row = next;
  }
  return row[B.length];
}

await test('the entries are those of the algorithm program §2.13 states, on 3,000 pairs of files drawn at random', () => {
  let seed = 0xb2d1ff;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const text = (n, letters) => Array.from({ length: n }, () => letters[Math.floor(rand() * letters.length)]).join('\n') + (rand() < 0.8 ? '\n' : '');
  for (let n = 0; n < 3000; n++) {
    // Few distinct lines, so that scripts of the same length are many and the one test has to choose.
    const letters = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, 2 + (n % 5));
    const before = text(Math.floor(rand() * (n < 2500 ? 30 : 400)), letters);
    const after = rand() < 0.3
      ? before.split('\n').map((l) => (rand() < 0.1 ? letters[Math.floor(rand() * letters.length)] : l)).join('\n')
      : text(Math.floor(rand() * (n < 2500 ? 30 : 400)), letters);
    const got = diffFileLines('f.md', before, after);
    assert.deepEqual(got, statedDifference('f.md', before, after), `pair ${n}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
    const changed = got.filter(([, mark]) => mark[0] !== '=').length;
    const [A, B] = [linesOf(before), linesOf(after)];
    if (changed > 0 || A.length !== B.length) assert.equal(changed, A.length + B.length - 2 * lcsLength(A, B), `pair ${n}: the script is the shortest`);
  }
});

await test('F142: two different files of 10,000 lines give their 20,000 entries in less than 256 MB', () => {
  const script = `
    import { diffFileLines } from ${JSON.stringify(pathToFileURL(join(REPO_ROOT, 'src', 'core', 'diff.mjs')).href)};
    const lines = (tag) => Array.from({ length: 10000 }, (_, i) => tag + i).join('\\n') + '\\n';
    const out = diffFileLines('big.md', lines('before '), lines('after '));
    console.log(JSON.stringify({ entries: out.length, first: out[0], last: out[out.length - 1], maxRssKb: process.resourceUsage().maxRSS }));
  `;
  const r = runNode('--input-type=module', ['-e', script], { timeoutMs: 120000 });
  assert.equal(r.status, 0, `the child exited ${r.status}: ${r.stderr}`);
  const got = JSON.parse(r.stdout);
  assert.equal(got.entries, 20000);
  assert.deepEqual(got.first, ['big.md', '-1', 'before 0']);
  assert.deepEqual(got.last, ['big.md', '+10000', 'after 9999']);
  assert.ok(got.maxRssKb < 256 * 1024, `the difference took ${Math.round(got.maxRssKb / 1024)} MB of memory, 256 MB at most`);
});

finish();
