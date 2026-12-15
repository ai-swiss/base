#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["ranked-lexical-graph-finder","sandboxed-evaluation-run-store"]},"title":{"en":"Find replay tests (`test/cases/find-replay.mjs`): the replay of the bench converts a folder with the witness and stops on a refusal of the converter, an example line with two targets belongs to both ways of working.","fr":"Tests du rejeu de find (`test/cases/find-replay.mjs`): le rejeu du banc convertit un dossier avec le témoin et s'arrête sur un refus du convertisseur, une ligne d'exemple à deux cibles appartient aux deux façons de travailler."}}
// The replay of the gate of finding converts each 1.x root of a bench with this tree's converter, which writes the new
// folder only on a second call that carries the witness the first call showed (CONCEPTION 4.1, one pattern confirms).
// These cases call the very function the replay hands to writeFolder: it must write the converted folder, and a
// conversion that fails must stop the replay with the converter's own words. Then `find` on an example line with two
// targets (Part 1, I.5.2 What is searched): the line belongs to each thing its `tests` edges name.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runBase } from '../lib/harness.mjs';
import { writeTree } from '../lib/from-1.mjs';
import { convertForBench } from '../bench/replay-find.mjs';
import { freshSetDir, writeFolder } from '../bench/benches.mjs';
import { clusteredInterval, pairedByRequest, valuesOf } from '../bench/secondary-find.mjs';

const { test, finish } = createSuite({ summary: 'FIND REPLAY', source: new URL(import.meta.url), declares: /^await test\(/gm });

/** @type {{ folders: Record<string, Record<string, string>> }} */
const FOLDERS = JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'fixtures', 'folders-1.5.3.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'base-v5x-find-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

await test('the replay converts a 1.5.3 folder with the witness: the converted folder holds its AGENTS.md', () => {
  const from = writeTree(join(work, 'one', 'starter-perso'), FOLDERS.folders['starter-perso']);
  const to = join(work, 'one', 'converted');
  convertForBench(from, to);
  assert.ok(existsSync(join(to, 'AGENTS.md')), `the replay's conversion wrote no ${to}/AGENTS.md (test/bench/replay-find.mjs, convertForBench)`);
  assert.match(readFileSync(join(to, 'AGENTS.md'), 'utf8'), /^# starter-perso\nBASE: 2\.0\.\n/);
});

await test('a conversion the converter refuses stops the replay with the refusal of the converter', () => {
  const from = writeTree(join(work, 'two', 'starter-perso'), FOLDERS.folders['starter-perso']);
  const to = join(work, 'two', 'taken');
  mkdirSync(to);
  assert.throws(() => convertForBench(from, to), (/** @type {any} */ e) => /the converter of this tree failed on .*starter-perso/.test(e.message) && /R0\d/.test(e.message), 'the error names the folder and carries the refusal the converter printed');
});

await test('the folder searched is written whether or not the converter writes a CLAUDE.md, which stays a harness file at its root', () => {
  /** @param {boolean} claude */
  const stub = (claude) => (/** @type {string} */ _from, /** @type {string} */ to) => {
    mkdirSync(to, { recursive: true });
    writeFileSync(join(to, 'AGENTS.md'), '# Root\nBASE: 2.0.\n');
    if (claude) writeFileSync(join(to, 'CLAUDE.md'), '@AGENTS.md\n');
  };
  for (const claude of [false, true]) {
    const dest = join(work, `searched-${claude}`);
    writeFolder('trouver-reperes', dest, mkdtempSync(join(work, 'bench-')), stub(claude));
    assert.ok(existsSync(join(dest, 'AGENTS.md')) && existsSync(join(dest, 'banque', 'AGENTS.md')), `writeFolder wrote no folder at ${dest}`);
    assert.equal(existsSync(join(dest, 'CLAUDE.md')), claude, `a converter that ${claude ? 'writes' : 'writes no'} CLAUDE.md`);
    assert.equal(existsSync(join(dest, 'banque', 'CLAUDE.md')), false, 'a part keeps no CLAUDE.md');
  }
});

await test('the new held-out sets are named, each in its folder; a set that is none is refused', () => {
  assert.match(freshSetDir('held-out-3'), /jeu-neuf-n3$/);
  assert.match(freshSetDir('held-out-2'), /jeu-neuf-n2$/);
  assert.throws(() => freshSetDir('held-out'), /no new held-out set held-out/);
});

await test('the measures that do not decide: a play gives each measure; pairs by request; the interval holds the mean and is the same on two runs', () => {
  const at = (/** @type {string} */ id, /** @type {number | null} */ place, /** @type {number} */ rows) => ({ bench: 'b', kind: 'request', language: 'fr', id, place, rows });
  assert.deepEqual(valuesOf(at('a', 2, 5)), { found_top10: 1, right_first: 0, reciprocal_place: 0.5, empty: 0, wrong_first: 1 });
  assert.deepEqual(valuesOf(at('a', null, 0)), { found_top10: 0, right_first: 0, reciprocal_place: 0, empty: 1, wrong_first: 0 });
  const mine = [at('a', 1, 3), at('b', 1, 3), at('c', null, 0), at('d', 4, 9)];
  const theirs = [at('a', 2, 3), at('b', 1, 3), at('c', null, 2), at('d', null, 9)];
  const byRequest = pairedByRequest(mine, theirs, 'test');
  const once = clusteredInterval(byRequest, 400, 7);
  assert.deepEqual(once, clusteredInterval(byRequest, 400, 7));
  assert.equal(once.found_top10.mean, 0.25);
  assert.equal(once.empty.mean, 0.25);
  for (const m of Object.values(once)) assert.ok(m.low <= m.mean && m.mean <= m.high, JSON.stringify(m));
  const same = clusteredInterval(pairedByRequest(mine, mine, 'test'), 50, 7);
  for (const m of Object.values(same)) assert.deepEqual([m.low, m.mean, m.high], [0, 0, 0]);
  assert.throws(() => pairedByRequest(mine, theirs.slice(1), 'S against rank-cp5'), /S against rank-cp5: the two do not hold the same plays/);
});

await test('find: an example line with two targets belongs to both ways of working, each with a matched entry on the field example', () => {
  const dir = join(work, 'two-targets');
  mkdirSync(join(dir, 'kitchen'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Desk\nBASE: 2.0.\n');
  writeFileSync(join(dir, 'kitchen', 'AGENTS.md'), '# Kitchen\n\n## Ways of working\n\n### Fondue\nUse when: guests order fondue.\n\nMelt the cheese.\n\n### Order\nUse when: food runs low.\n\nCall the valley shop.\n');
  writeFileSync(join(dir, 'kitchen', 'examples.md'), '- raclette and polenta tonight => fondue, order\n');
  const r = runBase(['-C', dir, '--json', '--state', 'disk', 'find', 'polenta', '--exact']);
  const env = JSON.parse(r.stdout);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const rows = env.result.rows.map((/** @type {any} */ row) => [row.address, row.matched]);
  const entry = { word: 'polenta', how: '=', text_word: 'polenta', field: 'example', line: 'kitchen/examples.md#raclette-and-polenta-tonight' };
  assert.deepEqual(rows, [['kitchen/fondue', [entry]], ['kitchen/order', [entry]]], `base -C ${dir} find polenta --exact`);
});

finish();
