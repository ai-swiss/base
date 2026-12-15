#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files","cli"],"mechanism":["sound-incremental-verification"]},"title":{"en":"Facts input tests (`test/cases/format-facts-input.mjs`): a facts text is read as bytes, and its parts must form a tree rooted at `.`.","fr":"Tests de l'entrée des faits (`test/cases/format-facts-input.mjs`): un texte de faits est lu comme octets, et ses parties forment un arbre de racine `.`."}}
// A facts text given as `facts:<file>` or `facts:-` is input from outside: the program holds it to the form M writes
// (every member of every relation, the parts as a tree rooted at `.`, well-formed UTF-8) and refuses it otherwise with
// R04, at once. Every vector's facts still pass, since M wrote them.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { REPO_ROOT, createSuite, runNode } from '../lib/harness.mjs';
import { parseFacts, validateFactsText } from '../../src/core/facts.mjs';

const { test, finish } = createSuite({ summary: 'FORMAT FACTS INPUT', source: new URL(import.meta.url), declares: /^await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'base-b2-facts-'));

const hut = runNode(CLI, ['-C', join(REPO_ROOT, 'examples', 'mountain-hut'), 'facts'], { timeoutMs: 30000 });
assert.equal(hut.status, 0, `\`base facts\` in examples/mountain-hut exited ${hut.status}: ${hut.stderr}`);
const HUT = hut.stdout;

/** The facts of the hut with the parents of `kitchen` and `reception` naming each other; the lines stay in order. */
function cyclicHut() {
  const text = HUT
    .replace(/^\["part","kitchen","\.",/m, '["part","kitchen","reception",')
    .replace(/^\["part","reception","\.",/m, '["part","reception","kitchen",');
  assert.notEqual(text, HUT, 'the facts of examples/mountain-hut have the parts kitchen and reception below the root');
  return text;
}

/** The hut's facts with one line replaced: `[relation, ...]` matched by its start, given back as `make(old array)`. */
function withLine(start, make) {
  const lines = HUT.slice(0, -1).split('\n');
  const i = lines.findIndex((l) => l.startsWith(start));
  assert.ok(i >= 0, `the facts of examples/mountain-hut have a line that starts with ${start}`);
  lines[i] = JSON.stringify(make(JSON.parse(lines[i])));
  return `${lines.join('\n')}\n`;
}

function write(name, content) {
  const path = join(work, name);
  writeFileSync(path, content);
  return path;
}

await test('F143: two part lines whose parents name each other are no facts text, and the walks of parseFacts still end', () => {
  const text = cyclicHut();
  assert.equal(validateFactsText(text), null);
  const facts = parseFacts(text);
  for (const part of ['kitchen', 'reception']) {
    assert.equal(facts.packageOf(part), '');
    assert.deepEqual(new Set(facts.chainOf(part)), new Set(['kitchen', 'reception']));
  }
});

await test('F143: `base check --state facts:<cyclic>` and `base change --from facts:<hut> --to facts:<cyclic>` are refused with R04 within 5 s', () => {
  const cyclic = write('cyclic.facts', cyclicHut());
  const good = write('hut.facts', HUT);
  for (const args of [['check', '--json', '--state', `facts:${cyclic}`], ['change', '--json', '--from', `facts:${good}`, '--to', `facts:${cyclic}`]]) {
    const r = runNode(CLI, args, { cwd: work, timeoutMs: 5000 });
    assert.notEqual(r.status, 0, `base ${args.join(' ')} exited 0`);
    assert.match(r.stdout, /"refusal":\{"code":"R04","cause":"not read"/, `base ${args.join(' ')}: ${r.stdout}${r.stderr}`);
  }
});

await test('F143: a line with a member missing, one too many, or a member of another type is no facts text', () => {
  const broken = {
    'part without its digest': withLine('["part","kitchen"', (a) => a.slice(0, -1)),
    'part with a member more': withLine('["part","kitchen"', (a) => [...a, 'x']),
    'part whose parent is a number': withLine('["part","kitchen"', (a) => [a[0], a[1], 1, ...a.slice(3)]),
    'a part other than the root with no parent': withLine('["part","kitchen"', (a) => [a[0], a[1], null, ...a.slice(3)]),
    'a part whose parent is no part': withLine('["part","kitchen"', (a) => [a[0], a[1], 'cellar', ...a.slice(3)]),
    'a part whose parent does not hold its folder': withLine('["part","reception"', (a) => [a[0], a[1], 'kitchen', ...a.slice(3)]),
    'the root with a parent': withLine('["part","."', (a) => [a[0], a[1], 'kitchen', ...a.slice(3)]),
    'object whose first line is text': withLine('["object",', (a) => [...a.slice(0, 5), '1', ...a.slice(6)]),
    'object whose first line is negative': withLine('["object",', (a) => [...a.slice(0, 5), -1, ...a.slice(6)]),
    'object whose first line is no whole number': withLine('["object",', (a) => [...a.slice(0, 5), 1.5, ...a.slice(6)]),
    'field without its line': withLine('["field",', (a) => a.slice(0, 4)),
    'edge with a null': withLine('["edge",', (a) => [a[0], a[1], a[2], null]),
    'a valid state with a stage, as CP6 wrote it': withLine('["state",', () => ['state', 'valid', 4]),
    'a state of the CP6 word invalid': withLine('["state",', () => ['state', 'invalid', 4]),
    'a partial state without its counts': withLine('["state",', () => ['state', 'partial']),
    'a partial state whose count is text': withLine('["state",', () => ['state', 'partial', '1', 1]),
    'a state none without its code': withLine('["state",', () => ['state', 'none']),
    'base whose count of characters is text': withLine('["base",', (a) => [a[0], a[1], a[2], String(a[3])]),
    'file whose size is text': withLine('["file",', (a) => [a[0], a[1], a[2], String(a[3]), a[4]]),
    'ref with a column missing': withLine('["ref",', (a) => [...a.slice(0, 4), ...a.slice(5)]),
    'row with a kind of no row': withLine('["row",', (a) => [a[0], a[1], a[2], 'cell', ...a.slice(4)]),
    'row with no cell': withLine('["row",', (a) => a.slice(0, 4)),
    'row that answers, with a cell': withLine('["row",', (a) => [a[0], a[1], a[2], 'answer', 'x']),
  };
  const accepted = Object.entries(broken).filter(([, text]) => validateFactsText(text) !== null).map(([what]) => what);
  assert.deepEqual(accepted, []);
  assert.notEqual(validateFactsText(HUT), null, 'the facts of the hut as M wrote them are a facts text');
});

await test('R0628: a facts file whose bytes are no UTF-8 is refused with R04, from a file and from standard input', () => {
  // The title of the root holds the byte 0xFF where a lenient decoder would put U+FFFD and accept the line.
  const text = HUT.replace('"Cabane du Grand Lue"', '"Cabane du Grand Lu\uE000"');
  assert.notEqual(text, HUT);
  const bytes = Buffer.from(text, 'utf8');
  const at = bytes.indexOf(Buffer.from('\uE000', 'utf8'));
  const bad = Buffer.concat([bytes.subarray(0, at), Buffer.from([0xff]), bytes.subarray(at + 3)]);
  const path = write('not-utf8.facts', bad);
  for (const [args, input] of [[['check', '--json', '--state', `facts:${path}`], undefined], [['check', '--json', '--state', 'facts:-'], bad]]) {
    const r = runNode(CLI, args, { cwd: work, timeoutMs: 30000, input });
    assert.notEqual(r.status, 0, `base ${args.join(' ')} exited 0 on bytes that are no UTF-8`);
    assert.match(r.stdout, /"refusal":\{"code":"R04","cause":"not read"/, `base ${args.join(' ')}: ${r.stdout}${r.stderr}`);
  }
  const good = runNode(CLI, ['check', '--json', '--state', 'facts:-'], { cwd: work, timeoutMs: 30000, input: Buffer.from(HUT, 'utf8') });
  assert.doesNotMatch(good.stdout, /"refusal":\{"code":"R04","cause":"not read"/, `the facts of the hut on standard input are read: ${good.stdout}${good.stderr}`);
});

await test('the facts of every vector of suite/vectors.jsonl.gz are a facts text', () => {
  const lines = gunzipSync(readFileSync(join(REPO_ROOT, 'suite', 'vectors.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean);
  let count = 0;
  const refused = [];
  for (const line of lines) {
    const v = JSON.parse(line);
    assert.equal(typeof v.facts, 'string', `the vector ${v.id} has its facts as a text`);
    count++;
    if (validateFactsText(v.facts) === null) refused.push(v.id);
  }
  assert.equal(count, 15047, 'suite/vectors.jsonl.gz holds 15,047 vectors (suite/MANIFEST, line vectors)');
  assert.deepEqual(refused.slice(0, 10), [], `${refused.length} vectors have facts that validateFactsText refuses`);
});

rmSync(work, { recursive: true, force: true });
finish();
