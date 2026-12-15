#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files"],"mechanism":["sound-incremental-verification"]},"title":{"en":"Oracle tests (`test/cases/format-oracle.mjs`): no byte of `test/oracle/cp5/` changes, the oracle reads every vector of the suite as `src/core/m.mjs` does, and the byte order fix, its one known difference from the earlier reader, holds.","fr":"Tests de l'oracle (`test/cases/format-oracle.mjs`): aucun octet de `test/oracle/cp5/` ne change, l'oracle lit chaque vecteur de la suite comme `src/core/m.mjs`, et le correctif de l'ordre des octets, sa seule différence connue avec le lecteur antérieur, tient."}}
// The oracle of test/oracle/cp5/ (test/oracle/README.md): the reader of CP5 and its expected facts, frozen. It holds
// while no byte of it changes, and it is an oracle only while it runs: every vector of its vectors.jsonl.gz, played
// through its m.mjs, gives the facts that the vector expects. It stands beside the program and is no part of it: the
// reader of the program is src/core/m/, a module of its own, and nothing in src/ imports the oracle (MIGRATION 4.4,
// item 10).
//
// The oracle is imported by a computed URL. A literal specifier would make the type checker check the frozen files
// (tsconfig.json leaves test/oracle/ out of its globs, but a file imported by a checked file is checked all the same),
// and the frozen bytes cannot be edited to pass a rule.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { REPO_ROOT, createSuite } from '../lib/harness.mjs';
import { readState } from '../../src/core/m/program.mjs';

const { test, finish } = createSuite({ summary: 'FORMAT ORACLE', source: new URL(import.meta.url), declares: /^await test\(/gm });

const ORACLE = join(REPO_ROOT, 'test', 'oracle', 'cp5');
const LIST = 'SHA256SUMS';
// The digest of test/oracle/cp5/SHA256SUMS. The list pins every other file of the oracle and this line pins the
// list, so that no byte of the folder changes with its digest changed beside it in one place.
const LIST_DIGEST = '8116c8e4a26d52a9367b53d1ad7de95a24746a98473d310358ce79eab401d414';
const AGAIN = 'The oracle is read only: take its bytes back from git (git checkout -- test/oracle/cp5), then run node test/cases/format-oracle.mjs.';

const sha = (/** @type {Buffer | string} */ buf) => createHash('sha256').update(buf).digest('hex');

/** Every file below `dir`, as paths relative to it with `/`, in the order of their bytes. @param {string} dir */
function filesBelow(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)).split('\\').join('/'))
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

/**
 * What differs between a copy of the oracle and its digests, one sentence per difference that names the file: the
 * list against LIST_DIGEST, each listed file against its line, and a file the list does not name.
 *
 * @param {string} dir the folder of the oracle
 * @returns {string[]}
 */
function digestProblems(dir) {
  const problems = [];
  const inRepo = relative(REPO_ROOT, dir);
  const where = (/** @type {string} */ p) => join(inRepo.startsWith('..') ? dir : inRepo, p).split('\\').join('/');
  let list;
  try {
    list = readFileSync(join(dir, LIST));
  } catch (err) {
    return [`${where(LIST)} cannot be read (${/** @type {NodeJS.ErrnoException} */ (err).code}): the oracle has no list of digests`];
  }
  if (sha(list) !== LIST_DIGEST) problems.push(`${where(LIST)} has the digest ${sha(list)}, not ${LIST_DIGEST}`);
  const listed = new Map();
  for (const [i, line] of list.toString('utf8').split('\n').entries()) {
    if (line === '') continue;
    const m = /^([0-9a-f]{64}) {2}(\S+)$/.exec(line);
    if (!m) {
      problems.push(`${where(LIST)} line ${i + 1} is no line "<sha256>  <path>": ${JSON.stringify(line)}`);
      continue;
    }
    listed.set(m[2], m[1]);
  }
  const present = filesBelow(dir).filter((p) => p !== LIST);
  for (const p of present) {
    if (!listed.has(p)) problems.push(`${where(p)} is in the oracle and not in its list of digests`);
    else if (sha(readFileSync(join(dir, p))) !== listed.get(p)) problems.push(`${where(p)} has changed: its digest is ${sha(readFileSync(join(dir, p)))}, the list holds ${listed.get(p)}`);
  }
  for (const p of listed.keys()) if (!present.includes(p)) problems.push(`${where(p)} is in the list of digests and missing from the oracle`);
  return problems;
}

/** The reader of the oracle, imported by a computed URL (see the head of this file). */
async function oracleReader(dir = ORACLE) {
  const url = pathToFileURL(join(dir, 'm.mjs')).href;
  return /** @type {{ read: (files: Map<string, Buffer>, other: string[], dots: string[]) => { facts: string, pages: () => Map<string, string> } }} */ (await import(url));
}

/** The files of a vector, from its member `files` (path to base64). @param {Record<string, string> | undefined} obj @returns {Map<string, Buffer>} */
const decodeFiles = (obj) => new Map(Object.entries(obj ?? {}).map(([k, b64]) => [k, Buffer.from(b64, 'base64')]));

await test('no byte of test/oracle/cp5 has changed: every file has the digest of its line in SHA256SUMS, and the list has its own', () => {
  const problems = digestProblems(ORACLE);
  assert.deepEqual(problems, [], `${problems.length} difference${problems.length === 1 ? '' : 's'} in the oracle:\n  ${problems.join('\n  ')}\n${AGAIN}`);
});

await test('the digest check fails on a copy of the oracle with one byte changed, with a file added, and with a list rewritten to match', () => {
  const work = mkdtempSync(join(tmpdir(), 'base-oracle-'));
  try {
    const copy = join(work, 'cp5');
    cpSync(ORACLE, copy, { recursive: true });
    assert.deepEqual(digestProblems(copy), [], 'an exact copy of the oracle passes');

    const m = join(copy, 'm.mjs');
    const bytes = readFileSync(m);
    bytes[bytes.length >> 1] ^= 0x01;
    writeFileSync(m, bytes);
    const changed = digestProblems(copy);
    assert.equal(changed.length, 1, `one changed byte gives one difference: ${changed.join(' | ')}`);
    assert.match(changed[0], /cp5\/m\.mjs has changed/);

    // The list rewritten for the changed byte: the files agree with it, and the list no longer has its digest.
    const list = readFileSync(join(copy, LIST), 'utf8').replace(/^[0-9a-f]{64}(?= {2}m\.mjs$)/m, sha(bytes));
    writeFileSync(join(copy, LIST), list);
    const relisted = digestProblems(copy);
    assert.equal(relisted.length, 1, `a list rewritten to match gives one difference: ${relisted.join(' | ')}`);
    assert.match(relisted[0], /cp5\/SHA256SUMS has the digest/);

    cpSync(join(ORACLE, LIST), join(copy, LIST));
    cpSync(join(ORACLE, 'm.mjs'), m);
    writeFileSync(join(copy, 'data', 'extra.txt'), 'x\n');
    assert.deepEqual(digestProblems(copy).map((p) => p.replace(/^.*cp5\//, '')), ['data/extra.txt is in the oracle and not in its list of digests']);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

/** Every file below src/, with its text. */
const srcFiles = () => filesBelow(join(REPO_ROOT, 'src')).map((p) => ({ path: `src/${p}`, text: readFileSync(join(REPO_ROOT, 'src', p), 'utf8') }));
// A path to the oracle, written whole or built from its segments: `test/oracle`, or `'oracle'` as a string.
const NAMES_ORACLE = /test[\\/]oracle|['"`]oracle['"`]/;

await test('the oracle runs: every vector of its vectors.jsonl.gz, read by test/oracle/cp5/m.mjs, gives the facts the vector expects, and every page vector its pages; nothing in src/ imports it', async () => {
  const oracle = await oracleReader();
  assert.notEqual(oracle.read, readState, 'the oracle is a module of its own, not the reader of src/core/m/');
  const naming = srcFiles().filter((f) => NAMES_ORACLE.test(f.text)).map((f) => f.path);
  assert.deepEqual(naming, [], 'a file of src/ names a path to test/oracle: the oracle is read by test/ alone (MIGRATION 4.4, item 10)');
  const lines = gunzipSync(readFileSync(join(ORACLE, 'vectors.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean);
  const unexpected = [];
  const pagesDiffer = [];
  let pageVectors = 0;
  for (const line of lines) {
    const v = JSON.parse(line);
    const other = v.other ?? [];
    const dots = v.dots ?? [];
    const got = oracle.read(decodeFiles(v.files), other, dots);
    if (!(Array.isArray(v.readings) ? v.readings.some((/** @type {{ facts?: string } | null} */ r) => r?.facts === got.facts) : v.facts === got.facts)) unexpected.push(v.id);
    if (v.pages && typeof v.pages === 'object') {
      pageVectors++;
      const built = got.pages();
      const keys = Object.keys(v.pages);
      const same = built.size === keys.length && keys.every((k) => built.has(k) && Buffer.from(built.get(k) ?? '', 'utf8').equals(Buffer.from(v.pages[k], 'base64')));
      if (!same) pagesDiffer.push(v.id);
    }
  }
  const readmeCount = Number(readFileSync(join(REPO_ROOT, 'test', 'oracle', 'README.md'), 'utf8').match(/each of the ([0-9,]+) vectors of `cp5\/vectors\.jsonl\.gz`/)?.[1].replace(/,/g, ''));
  assert.equal(lines.length, readmeCount, `the oracle holds the ${readmeCount} vectors of the CP6 suite`);
  assert.ok(pageVectors > 0, 'the oracle holds page vectors');
  assert.deepEqual(unexpected.slice(0, 5), [], `${unexpected.length} of ${lines.length} vectors: the oracle gives facts the vector does not expect`);
  assert.deepEqual(pagesDiffer.slice(0, 5), [], `${pagesDiffer.length} of ${pageVectors} page vectors: the oracle gives other pages`);
});

// The one known difference from the reader of CP5 (commit 3a3af7b9): the byte order fix of lot B2 (CP6a, finding
// F147). The binary search that finds the files of a part compared with `<` (UTF-16 code units) on paths sorted by
// their UTF-8 bytes, so a part named with a character from U+E000 to U+FFFF beside paths that begin with a
// supplementary character got the digest of an empty list. The oracle holds the fix. No vector of the suite meets the
// case: on all 13,250 the reader of 3a3af7b9 and the oracle give the same facts (test/oracle/README.md).
const EMPTY_LIST = 'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const B = (/** @type {string} */ s) => Buffer.from(s, 'utf8');
const ZERO = `sha256:${'0'.repeat(64)}`;
const FACE = '# 😀 smile\nBASE: 2.0.\n';
const KNOWN_DIFFERENCE = [
  {
    name: 'F147, the part Ａ beside 😀.md, 😀2.md and 😀3.md',
    files: [['AGENTS.md', '# Root\nBASE: 2.0.\n'], ['Ａ/AGENTS.md', '# Wide\n'], ['Ａ/x.md', '# X\n'], ['😀.md', '# a\n'], ['😀2.md', '# b\n'], ['😀3.md', '# c\n']],
    part: 'Ａ',
    cp5: EMPTY_LIST,
    oracle: 'sha256:0cfc864859d7f0a6469acf6eba30e25449ba7d6df6845d759076fc1341e2a713',
  },
  {
    name: 'F147, the smallest folder of the fuzz pilot (packages ～ and 𠀀)',
    files: [['AGENTS.md', `# 中文\nBASE: 2.0.\nMounts: ～ ${ZERO}\nMounts: 𠀀 ${ZERO}\n`], ['𠀀/AGENTS.md', FACE], ['～/AGENTS.md', FACE]],
    part: '𠀀',
    cp5: EMPTY_LIST,
    oracle: 'sha256:040557f6e55e5801fe59673a1b685ce4c39031f4b7ff790a252cedc1fcc6128a',
  },
];

await test('the one known difference from CP5 3a3af7b9: the oracle gives the part digests of the byte order fix of B2 (F147), where CP5 gave an empty list, and so does the reader of src/core/m/', async () => {
  const oracle = await oracleReader();
  for (const c of KNOWN_DIFFERENCE) {
    const files = new Map(c.files.map(([p, t]) => [p, B(t)]));
    const partLine = (/** @type {string} */ facts) => facts.split('\n').find((l) => l.startsWith(`["part",${JSON.stringify(c.part)},`));
    const got = partLine(oracle.read(files, [], []).facts);
    assert.ok(got, `${c.name}: the oracle gives no part line for ${c.part}`);
    assert.equal(JSON.parse(got)[8], c.oracle, `${c.name}: the digest of the part`);
    assert.notEqual(c.oracle, c.cp5, `${c.name}: the case records a difference`);
    // The 2.0 part line has the CP5 members in their places, the digest of the part last (format 3.7).
    const now = partLine(readState(files, [], []).facts);
    assert.ok(now, `${c.name}: the reader of src/core/m/ gives no part line for ${c.part}`);
    assert.equal(JSON.parse(now)[8], c.oracle, `${c.name}: the reader of src/core/m/ gives the digest of the part of the fix`);
  }
});

finish();
