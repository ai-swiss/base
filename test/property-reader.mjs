#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files"],"mechanism":["recursive-parts","sound-incremental-verification"]},"title":{"en":"Seeded property tests of the reader (`test/property-reader.mjs`): totality and determinism over seeded folders.","fr":"Tests par propriétés semés du lecteur (`test/property-reader.mjs`): totalité et déterminisme sur des dossiers semés."}}
// The property test of the reader: seeded folders (test/m/folders.mjs) read by src/core/m/, each held to the
// properties of test/m/properties.mjs, and the one folder the fuzz pilot found by them (a part whose list of files is
// empty). The same seeds give the same folders on the same suite, so a failure names its seed and is replayed alone.
//
//   node test/property-reader.mjs                        seeds 1 to 20,000, the run of the gate
//   node test/property-reader.mjs --first 100000 --count 100000
//   node test/property-reader.mjs --seed 13963           one folder, its files and its violations

import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createSuite } from './lib/harness.mjs';
import { loadSuite, read } from '../src/core/m/index.mjs';
import { folderOf } from './m/folders.mjs';
import { violations } from './m/properties.mjs';

const USAGE = 'usage: node test/property-reader.mjs [--first <seed>] [--count <n>] | [--seed <seed>]';
const suite = loadSuite(fileURLToPath(new URL('../suite', import.meta.url)));

/** The value of an option given as a whole number, or its default. @param {string} name @param {number} fallback */
function option(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i < 0) return fallback;
  const value = process.argv[i + 1];
  if (!/^\d+$/.test(value ?? '')) {
    console.error(`test/property-reader.mjs: ${name} takes a whole number. ${USAGE}`);
    process.exit(2);
  }
  return Number(value);
}

const one = option('--seed', -1);
if (one >= 0) {
  const f = folderOf(one);
  for (const [path, bytes] of f.files) console.log(`--- ${JSON.stringify(path)}\n${bytes.toString('utf8')}`);
  console.log(`other ${JSON.stringify(f.other)} dots ${JSON.stringify(f.dots)}`);
  console.log(violations(f, suite).join('\n') || 'no violation');
  process.exit(0);
}

const first = option('--first', 1);
const count = option('--count', 20000);
const { test, finish } = createSuite({ summary: 'PROPERTY SUMMARY', source: new URL(import.meta.url), declares: /^await test\(/gm });

await test(`the properties P1 to P8 on the folders of seeds ${first} to ${first + count - 1}`, () => {
  const failed = [];
  for (let seed = first; seed < first + count; seed++) {
    for (const v of violations(folderOf(seed), suite)) failed.push(`seed ${seed}: ${v}`);
  }
  const byProperty = new Map();
  for (const f of failed) { const p = / (P\d) /.exec(f)?.[1] ?? '?'; byProperty.set(p, (byProperty.get(p) ?? 0) + 1); }
  const tally = [...byProperty].sort().map(([p, n]) => `${p} ${n}`).join(', ');
  assert.deepEqual(failed.slice(0, 40), [], `${failed.length} violations (${tally}); replay one with node test/property-reader.mjs --seed <seed>`);
  console.log(`      ${count} folders, no violation`);
});

await test('a part whose list of files is empty has the digest of the empty list (the folder the fuzz pilot found)', () => {
  const zero = `sha256:${'0'.repeat(64)}`;
  const face = '# \u{1F600} smile\nBASE: 2.0.\n';
  // U+20000 sorts after U+FF5E in UTF-8 bytes and before it in UTF-16 code units.
  const files = new Map([
    ['AGENTS.md', Buffer.from(`# \u4e2d\u6587\nBASE: 2.0.\nMounts: \uff5e ${zero}\nMounts: \u{20000} ${zero}\n`)],
    ['\u{20000}/AGENTS.md', Buffer.from(face)], ['\uff5e/AGENTS.md', Buffer.from(face)],
  ]);
  const facts = read({ files, other: [], dots: [] }, suite).facts.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const parts = facts.filter((l) => l[0] === 'part' && l[1] === '\u{20000}');
  assert.equal(parts.length, 1, 'the part \u{20000} has its part line');
  const digests = facts.filter((l) => l[0] === 'file' && String(l[1]).startsWith('\u{20000}/')).length;
  assert.ok(digests > 0, 'the part holds its face');
  assert.notEqual(parts[0][8], 'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'the part digest is not that of the empty list');
});

await test('the cause of a dark reference is the first finding in the order of the facts, in whatever order the files come (format 3.2, Dark)', () => {
  const face = (/** @type {string} */ title) => Buffer.from(`# ${title}\nBASE: 2.0.\n`);
  const root = Buffer.from('# Hut\nBASE: 2.0.\n\nSee [b](a/b).\n');
  const causes = [[['a/b/AGENTS.md', face('B')], ['a/AGENTS.md', face('A')]], [['a/AGENTS.md', face('A')], ['a/b/AGENTS.md', face('B')]]].map((pair) => {
    const files = new Map([['AGENTS.md', root], .../** @type {Array<[string, Buffer]>} */ (pair)]);
    const lines = read({ files, other: [], dots: [] }, suite).facts.split('\n').filter(Boolean).map((l) => JSON.parse(l));
    return lines.find((l) => l[0] === 'ref')?.slice(-2);
  });
  // Both folders are packages out by E322 and both hold a/b; ["finding","E322","a/AGENTS.md",""] comes first.
  assert.deepEqual(causes, [['E322', 'a/AGENTS.md'], ['E322', 'a/AGENTS.md']]);
});

finish();
