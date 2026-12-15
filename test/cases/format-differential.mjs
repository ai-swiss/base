#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files","cli"],"mechanism":["sound-incremental-verification"]},"title":{"en":"Differential tests (`test/cases/format-differential.mjs`): disk, `rev:HEAD`, and vector parity, `storedForm` against `git`, and corpus replay.","fr":"Tests différentiels (`test/cases/format-differential.mjs`): parité disque, `rev:HEAD` et vecteur, `storedForm` face à `git` et rejeu de corpus."}}
// X210: Differential tests that stay:
// 1. Disk (`disk`), git revision (`rev:HEAD`), and memory vector (`readState`) give byte-for-byte identical facts
//    and state digests for the exact same state.
// 2. `storedForm` equals real `git hash-object` / `git cat-file blob` across the `.gitattributes` matrix
//    (`text=auto`, `eol=lf`, `eol=crlf`, `-text`, default) with filters neutralized.
// 3. Blind-reader differential corpus replay harness (`--reader <cmd> [--limit <n>]`): spawns an external reader
//    subprocess over JSONL stdin/stdout and compares its emitted facts byte-for-byte against `readState`.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { REPO_ROOT, createSuite, git, useHermeticGit } from '../lib/harness.mjs';
import { storedForm } from '../../src/core/gitbind.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';
import { readState } from '../../src/core/m/program.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { commandWords } from '../../src/ops/test.mjs';

useHermeticGit();

/** Parse `--reader <cmd>` and `--limit <n>` CLI flags. @param {string[]} argv */
function parseDiffArgs(argv) {
  let reader = null;
  let limit = 150;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--reader' && i + 1 < argv.length) reader = argv[++i];
    else if (argv[i] === '--limit' && i + 1 < argv.length) limit = Math.max(1, Number(argv[++i]) || 150);
  }
  return { reader, limit };
}

/**
 * Load up to `limit` standard vectors (with `facts` and no `unicode` gate) from `suite/vectors.jsonl.gz`.
 * @param {number} limit
 */
function loadSampleVectors(limit) {
  const raw = gunzipSync(readFileSync(join(REPO_ROOT, 'suite', 'vectors.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean);
  const out = [];
  for (const line of raw) {
    const v = JSON.parse(line);
    if (!v.facts || v.unicode) continue;
    out.push(v);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Invoke an external blind reader command over JSONL stdin/stdout and compare its facts byte-for-byte against
 * `readState` on every vector.
 * Protocol: stdin lines `{"id":...,"files":{path:base64},"other":[...],"dots":[...]}`;
 *           stdout lines `{"id":...,"facts":"..."}`.
 * @param {string} readerCmd
 * @param {any[]} vectors
 */
function runBlindReader(readerCmd, vectors) {
  const words = commandWords(readerCmd);
  if (!words || words.length === 0) throw new Error(`invalid --reader command: ${readerCmd}`);
  const payload = vectors
    .map((v) => JSON.stringify({ id: v.id, files: v.files ?? {}, other: v.other ?? [], dots: v.dots ?? [] }))
    .join('\n') + '\n';
  const res = spawnSync(words[0], words.slice(1), {
    input: payload,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 60000,
    windowsHide: true,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`reader exited ${res.status}: ${res.stderr || res.stdout}`);
  }
  const outLines = String(res.stdout || '').split('\n').filter(Boolean);
  if (outLines.length !== vectors.length) {
    throw new Error(`reader emitted ${outLines.length} lines for ${vectors.length} vectors`);
  }
  let matched = 0;
  for (let i = 0; i < vectors.length; i++) {
    const v = vectors[i];
    const got = JSON.parse(outLines[i]);
    if (got.id !== v.id) throw new Error(`vector ${i}: id mismatch (${got.id} vs ${v.id})`);
    const files = new Map(Object.entries(v.files ?? {}).map(([p, b64]) => [p, Buffer.from(String(b64), 'base64')]));
    const refFacts = readState(files, v.other ?? [], v.dots ?? []).facts;
    if (got.facts !== refFacts) {
      throw new Error(`vector ${v.id}: byte divergence against reference reader`);
    }
    matched++;
  }
  return matched;
}

const cliArgs = parseDiffArgs(process.argv.slice(2));
if (cliArgs.reader !== null) {
  const vectors = loadSampleVectors(cliArgs.limit);
  try {
    const matched = runBlindReader(cliArgs.reader, vectors);
    process.stdout.write(`differential --reader: ${matched}/${vectors.length} vectors matched byte-for-byte\n`);
    process.exit(0);
  } catch (err) {
    process.stderr.write(`differential --reader FAILED: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}

const { test, finish } = createSuite({ summary: 'FORMAT DIFFERENTIAL', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-x210-diff-')));
const SELF = fileURLToPath(import.meta.url);
const PROGRAM_URL = pathToFileURL(join(REPO_ROOT, 'src', 'core', 'm', 'program.mjs')).href;

try {
  await test('X210: disk, git rev:HEAD, and memory vector produce byte-identical facts and digests for the same state', () => {
    const repo = join(work, 'triple-source');
    mkdirSync(join(repo, 'sales', 'quote'), { recursive: true });
    git(repo, 'init', '-q', '-b', 'main');

    const filesMap = new Map([
      ['AGENTS.md', Buffer.from('# Alpine Hut\nBASE: 2.0.\n\n## Rules\n\n### Deposit rule\n\nTake 20% deposit.\n', 'utf8')],
      ['sales/AGENTS.md', Buffer.from('# Sales\n\nSales team rules.\n', 'utf8')],
      ['sales/quote/SKILL.md', Buffer.from('---\nname: quote\ndescription: "Draft a quote for guests."\n---\n# Quote\n\nApply [deposit](../../AGENTS.md#deposit-rule) and see [rates](../rates.md).\n', 'utf8')],
      ['sales/rates.md', Buffer.from('# Rates\n\n## Tarifs\nTable: season\n\n| season | price |\n|---|---|\n| winter | 120 |\n| else | 90 |\n', 'utf8')],
    ]);

    for (const [rel, buf] of filesMap) writeFileSync(join(repo, rel), buf);
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'initial');

    const fromDisk = loadState('disk', { standDir: repo });
    const fromGit = loadState('rev:HEAD', { standDir: repo });
    const fromVector = readState(filesMap, [], ['.git']);

    assert.equal(fromDisk.facts.text, fromGit.facts.text, 'disk facts must equal git rev:HEAD facts byte-for-byte');
    assert.equal(fromDisk.facts.text, fromVector.facts, 'disk facts must equal memory vector facts byte-for-byte');
    assert.equal(fromDisk.facts.digest, fromGit.facts.digest, 'disk digest must equal git rev:HEAD digest');
  });

  await test('X210: storedForm matches real git blob bytes across the .gitattributes matrix (filters neutralized)', () => {
    const matrix = [
      { name: 'text-lf', attrsLine: '*.txt text eol=lf', attrs: { text: 'set', eol: 'lf' }, autocrlf: 'false', body: Buffer.from('a\r\nb\nc\r\n') },
      { name: 'text-crlf', attrsLine: '*.txt text eol=crlf', attrs: { text: 'set', eol: 'crlf' }, autocrlf: 'false', body: Buffer.from('a\r\nb\nc\n') },
      { name: 'binary-notext', attrsLine: '*.txt -text', attrs: { text: 'unset', eol: 'unspecified' }, autocrlf: 'false', body: Buffer.from('a\r\nb\nc\r\n') },
      { name: 'auto-text', attrsLine: '*.txt text=auto', attrs: { text: 'auto', eol: 'unspecified' }, autocrlf: 'false', body: Buffer.from('hello\r\nworld\r\n') },
      { name: 'auto-binary', attrsLine: '*.txt text=auto', attrs: { text: 'auto', eol: 'unspecified' }, autocrlf: 'false', body: Buffer.from([0x61, 0x00, 0x0d, 0x0a, 0x62]) },
    ];

    for (const row of matrix) {
      const repo = join(work, `attr-${row.name}`);
      mkdirSync(repo, { recursive: true });
      git(repo, 'init', '-q', '-b', 'main');
      git(repo, 'config', 'core.autocrlf', row.autocrlf);
      writeFileSync(join(repo, '.gitattributes'), `${row.attrsLine}\n`);
      writeFileSync(join(repo, 'sample.txt'), row.body);
      git(repo, 'add', '.gitattributes', 'sample.txt');
      git(repo, 'commit', '-q', '-m', row.name);

      const blob = spawnSync(resolveProgram('git').path ?? 'git', ['cat-file', 'blob', 'HEAD:sample.txt'], { cwd: repo }).stdout;
      const computed = storedForm(row.body, row.attrs, row.autocrlf);
      assert.equal(computed.equals(blob), true, `${row.name}: storedForm diverged from git blob:\ncomputed=${JSON.stringify(computed.toString('hex'))}\ngit     =${JSON.stringify(blob.toString('hex'))}`);
    }
  });

  await test('X210: --reader <cmd> invokes external subprocess for byte-exact comparison and catches divergence', () => {
    const pilot = join(work, 'pilot-reader.mjs');
    writeFileSync(
      pilot,
      [
        `import { readFileSync } from 'node:fs';`,
        `import { readState } from ${JSON.stringify(PROGRAM_URL)};`,
        `for (const line of readFileSync(0, 'utf8').split('\\n').filter(Boolean)) {`,
        `  const v = JSON.parse(line);`,
        `  const files = new Map(Object.entries(v.files).map(([p, b]) => [p, Buffer.from(b, 'base64')]));`,
        `  process.stdout.write(JSON.stringify({ id: v.id, facts: readState(files, v.other, v.dots).facts }) + '\\n');`,
        `}`,
      ].join('\n') + '\n',
    );
    const badPilot = join(work, 'bad-reader.mjs');
    writeFileSync(
      badPilot,
      [
        `import { readFileSync } from 'node:fs';`,
        `for (const line of readFileSync(0, 'utf8').split('\\n').filter(Boolean)) {`,
        `  const v = JSON.parse(line);`,
        `  process.stdout.write(JSON.stringify({ id: v.id, facts: '["state","corrupt"]\\n' }) + '\\n');`,
        `}`,
      ].join('\n') + '\n',
    );

    const ok = spawnSync(process.execPath, [SELF, '--reader', `"${process.execPath}" "${pilot}"`, '--limit', '120'], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /120\/120 vectors matched byte-for-byte/);

    const bad = spawnSync(process.execPath, [SELF, '--reader', `"${process.execPath}" "${badPilot}"`, '--limit', '10'], { encoding: 'utf8' });
    assert.notEqual(bad.status, 0, 'divergent external reader must fail --reader check');
    assert.match(bad.stderr, /byte divergence/);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
