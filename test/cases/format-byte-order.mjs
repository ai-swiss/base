#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files"],"mechanism":["recursive-parts"]},"title":{"en":"Byte-order tests (`test/cases/format-byte-order.mjs`): digests, sorts and range searches follow the order of UTF-8 bytes.","fr":"Tests de l'ordre des octets (`test/cases/format-byte-order.mjs`): condensés, tris et recherches d'intervalles suivent l'ordre des octets UTF-8."}}
// One order on strings, the order of their UTF-8 bytes: the reader searches, sorts and digests by it, also for names
// that mix the characters from U+E000 to U+FFFF with supplementary ones, where the order of JavaScript's `<` (UTF-16
// code units) differs. The digest of a part is checked against the definition of format §3.6 computed here, with
// Buffer.compare as the order, so that no copy of the order in src/ is its own judge.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_ROOT, createSuite } from '../lib/harness.mjs';
import { readState as read } from '../../src/core/m/program.mjs';
import { cmpBytes } from '../../src/core/order.mjs';
import { listData, listGuideEntries } from '../../src/core/data.mjs';

const { test, finish } = createSuite({ summary: 'FORMAT BYTE ORDER', source: new URL(import.meta.url), declares: /^await test\(/gm });

const EMPTY_LIST_DIGEST = 'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const B = (s) => Buffer.from(s, 'utf8');
const byBytes = (a, b) => Buffer.compare(B(a), B(b));
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

/** The digest of a part by format §3.6: one line `<hex>  <relative path>` per file at or below its folder, by bytes. */
function partDigestByDefinition(files, dir) {
  const prefix = dir === '.' ? '' : `${dir}/`;
  const rel = [...files.keys()].filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length)).sort(byBytes);
  return `sha256:${sha(B(rel.map((r) => `${sha(files.get(prefix + r))}  ${r}\n`).join('')))}`;
}

/** Every `part` line of the facts of a folder, each held to the definition: `[address, digest]` of those that differ. */
function wrongPartDigests(files) {
  const { facts } = read(files, [], []);
  const parts = facts.split('\n').filter((l) => l.startsWith('["part",')).map((l) => JSON.parse(l));
  const state = facts.split('\n').filter((l) => /^\["(state|finding)",/.test(l)).join(' ');
  assert.ok(parts.length > 0, `the folder ${JSON.stringify([...files.keys()])} has no part line: ${state}`);
  return parts.filter((p) => p[8] !== partDigestByDefinition(files, p[1])).map((p) => [p[1], p[8], partDigestByDefinition(files, p[1])]);
}

await test('cmpBytes of src/core/order.mjs orders test/fixtures/byte-order-strings.json as their UTF-8 bytes do', () => {
  const { sorted } = JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'fixtures', 'byte-order-strings.json'), 'utf8'));
  assert.deepEqual([...sorted].sort(byBytes), sorted, 'the fixture itself is in the order of the bytes');
  assert.deepEqual([...sorted].reverse().sort(cmpBytes), sorted);
  for (let i = 0; i < sorted.length; i++) {
    for (let j = 0; j < sorted.length; j++) {
      assert.equal(Math.sign(cmpBytes(sorted[i], sorted[j])), Math.sign(i - j), `cmpBytes(${JSON.stringify(sorted[i])}, ${JSON.stringify(sorted[j])})`);
    }
  }
});

await test('the part `Ａ` beside the files 😀.md, 😀2.md, 😀3.md has the digest of its two files, not of an empty list', () => {
  const files = new Map([
    ['AGENTS.md', B('# Root\nBASE: 2.0.\n')],
    ['Ａ/AGENTS.md', B('# Wide\n')],
    ['Ａ/x.md', B('# X\n')],
    ['😀.md', B('# a\n')],
    ['😀2.md', B('# b\n')],
    ['😀3.md', B('# c\n')],
  ]);
  const { facts } = read(files, [], []);
  const part = facts.split('\n').find((l) => l.startsWith('["part","Ａ",'));
  assert.ok(part, `no part line for Ａ:\n${facts}`);
  assert.notEqual(JSON.parse(part)[8], EMPTY_LIST_DIGEST, `the part Ａ has the digest of an empty file list: ${part}`);
  assert.deepEqual(wrongPartDigests(files), []);
});

await test('the smallest folder the fuzz pilot found (two packages `～` and `𠀀`) gives each part the digest of its files', () => {
  const face = '# 😀 smile\nBASE: 2.0.\n';
  const zero = `sha256:${'0'.repeat(64)}`;
  const files = new Map([
    ['AGENTS.md', B(`# 中文\nBASE: 2.0.\nMounts: ～ ${zero}\nMounts: 𠀀 ${zero}\n`)],
    ['𠀀/AGENTS.md', B(face)],
    ['～/AGENTS.md', B(face)],
  ]);
  assert.deepEqual(wrongPartDigests(files), []);
});

await test('the digest of every part of 300 generated folders, whose names mix U+E000 to U+FFFF with supplementary characters, follows format §3.6', () => {
  // A seeded generator (mulberry32), so that a failure names a folder that can be built again.
  let seed = 0x2b2;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (list) => list[Math.floor(rand() * list.length)];
  // Names a valid state may hold: none is a compatibility ideograph (E102) or U+FFFD (E103), and no two fold to one
  // name (E104), which is why `a` is not beside `\uff21` (fullwidth A).
  const stems = ['Z', '\u00e9', '\u4e2d', '\uac00', '\ue000', '\ufb01', '\uff21', '\uff5e', '\u{1f600}', '\u{1f431}', '\u{20000}', '\u{10fffd}', '\uff21b', '\u{1f600}x'];
  const wrong = [];
  for (let n = 0; n < 300; n++) {
    const start = seed;
    const dirs = new Set();
    while (dirs.size < 1 + Math.floor(rand() * 3)) {
      const depth = 1 + Math.floor(rand() * 2);
      dirs.add(Array.from({ length: depth }, () => pick(stems)).join('/'));
    }
    const files = new Map([['AGENTS.md', B('# Root\nBASE: 2.0.\n')]]);
    for (const d of dirs) {
      files.set(`${d}/AGENTS.md`, B(`# Part ${files.size}\n`));
      for (let f = 0; f < 1 + Math.floor(rand() * 3); f++) files.set(`${d}/${pick(stems)}.md`, B(`# ${f}\n`));
    }
    for (let f = 0; f < Math.floor(rand() * 4); f++) files.set(`${pick(stems)}${f}.md`, B(`# root ${f}\n`));
    const bad = wrongPartDigests(files);
    if (bad.length > 0) wrong.push({ seed: start, files: [...files.keys()], bad });
  }
  assert.deepEqual(wrong.slice(0, 3), [], `${wrong.length} of 300 folders give a part a digest other than format §3.6`);
});

await test('the lists `base data` prints (data files, guide entries) are in the order of the bytes of their names', () => {
  const data = listData().map((d) => d.name);
  assert.ok(data.length > 0);
  assert.deepEqual(data, [...data].sort(byBytes));
  const guide = listGuideEntries().map((d) => d.name);
  assert.ok(guide.length > 0);
  assert.deepEqual(guide, [...guide].sort(byBytes));
});

await test('no sort or search of the files that order strings for the facts and for print compares with <, > or localeCompare, or sorts with no comparator', () => {
  // The order of JavaScript's `<` is that of UTF-16 code units, not the order of the bytes. A comparator of numbers
  // (`a - b`) or a named one (`cmpBytes`, `cmpBig`) passes.
  // The reader is every module of src/core/m/, listed from the folder so that a module added there is scanned too.
  const reader = readdirSync(join(REPO_ROOT, 'src', 'core', 'm')).filter((n) => n.endsWith('.mjs')).sort(byBytes).map((n) => `src/core/m/${n}`);
  assert.ok(reader.includes('src/core/m/program.mjs'), 'src/core/m/ holds the reader (program.mjs)');
  const files = ['src/cli.mjs', ...reader, 'src/core/order.mjs', 'src/core/facts.mjs', 'src/core/diff.mjs', 'src/core/data.mjs', 'src/core/sources.mjs'];
  const found = [];
  for (const rel of files) {
    const text = readFileSync(join(REPO_ROOT, rel), 'utf8');
    for (const m of text.matchAll(/\.(sort|toSorted)\(/g)) {
      let depth = 1;
      let i = m.index + m[0].length;
      while (i < text.length && depth > 0) {
        if (text[i] === '(') depth++;
        else if (text[i] === ')') depth--;
        i++;
      }
      const inside = text.slice(m.index + m[0].length, i - 1).replace(/=>/g, '');
      const line = text.slice(0, m.index).split('\n').length;
      if (inside.trim() === '' || /[<>]|localeCompare/.test(inside)) found.push(`${rel}:${line}: .${m[1]}(${inside.trim()})`);
    }
    // A binary search that compares with `<` on a list sorted with cmpBytes is how the byte order fault came about. A search whose
    // function declares its list as numbers (`@param {bigint[]} sorted` or `{number[]}` in the comment just above it)
    // compares numbers, where `<` is the order.
    for (const m of text.matchAll(/sorted\[mid\]\s*<=?\s*value/g)) {
      const before = text.slice(0, m.index);
      const doc = before.slice(before.lastIndexOf('/**'));
      const numbers = /@param \{(bigint|number)\[\]\} sorted\b/.test(doc) && (doc.match(/\bfunction\b/g) ?? []).length === 1;
      if (!numbers) found.push(`${rel}:${before.split('\n').length}: ${m[0]}`);
    }
  }
  assert.deepEqual(found, [], 'compare strings with cmpBytes of src/core/order.mjs');
});

finish();
