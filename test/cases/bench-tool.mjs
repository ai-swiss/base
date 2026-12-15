#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["sandboxed-evaluation-run-store"]},"title":{"en":"Bench tool tests (`test/cases/bench-tool.mjs`): the six options that left `test` run from `scripts/bench/`.","fr":"Tests de l'outil de banc (`test/cases/bench-tool.mjs`): les six options sorties de `test` passent par `scripts/bench/`."}}
// Lot V5d, item 6 of the addendum of 3 December: `--jobs`, `--trials`, `--out`, `--scenarios`, `--play` and
// `--strict-finding` leave `test` for the bench outside the program, scripts/bench.mjs; `--request` stays on `test`.
// The command line refuses each of the six as an unknown word with its usual hint, the operation table and the tool
// `test` of the server name none of them, and the bench plays a request end to end as `test --play` did, writing the
// Run Store that `serve --runs` reads. Each case fails on the code before the lot.

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { createSuite, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const { createMessageCatalog } = await mod('src/core/messages.mjs');
const { OPERATION_TABLE, SERVER_TOOLS } = await mod('src/ops/table.mjs');
const { opRuns } = await mod('src/core/run-store.mjs');

const { test, finish } = createSuite({
  summary: 'BENCH TOOL',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
});

useHermeticGit();
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const BENCH = join(REPO_ROOT, 'scripts', 'bench.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
// The module `conversation` of the browser suite's played runs: no model, the same answer on every machine.
const SCRIPTED = join(REPO_ROOT, 'test', 'e2e', 'fixtures', 'conversation-scripted.mjs');
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-v5d-bench-')));
const SIX = ['--play', '--strict-finding', '--jobs', '--trials', '--out', '--scenarios'];
const catalog = createMessageCatalog('en');

// No configuration of the machine reaches the program or the bench: each case that needs one writes its own.
const env = { BASE_CONFIG: '' };
const jsonOf = (/** @type {string} */ script, /** @type {string[]} */ args) => {
  const r = runNode(script, ['--json', ...args], { timeoutMs: 120000, env });
  try {
    return { ...JSON.parse(r.stdout), status: r.status };
  } catch {
    throw new Error(`\`node ${script} --json ${args.join(' ')}\` printed no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  }
};

await test('V5d-1: `base test` refuses each of the six options of the bench as an unknown word, with the hint of the command line', () => {
  for (const option of SIX) {
    const words = option === '--play' || option === '--strict-finding' ? [option] : [option, '2'];
    const r = jsonOf(CLI, ['-C', HUT, 'test', ...words]);
    assert.equal(r.status, 2, `${option}: ${JSON.stringify(r)}`);
    assert.deepEqual([r.refusal.code, r.refusal.cause], ['R01', 'unknown word'], option);
    assert.equal(r.refusal.argument, option, option);
    // The hint of any unknown option: the nearest option of `test` where one is near, else how to give a value.
    const hint = option === '--strict-finding' ? `${catalog.get('R01 hint')} --finding?` : catalog.get('hint value');
    assert.deepEqual(r.result, { hint }, option);
  }
  // `--request` stays, with a finder named on the command line.
  const finder = `"${process.execPath}" "${join(REPO_ROOT, 'contrib', 'find-bm25f.mjs')}"`;
  const asked = jsonOf(CLI, ['-C', HUT, 'test', '--request', 'twelve people in July', '--finding', finder]);
  assert.equal(asked.status, 0, JSON.stringify(asked));
  assert.equal(asked.result.finding[0].verdict, 'not judged');
});

await test('V5d-2: no row of the operation table and no property of the tool `test` names an option of the bench', () => {
  const row = OPERATION_TABLE.find((/** @type {any} */ o) => o.name === 'test');
  const names = row.options.map((/** @type {any} */ o) => o.name);
  for (const option of SIX) assert.ok(!names.includes(option.slice(2).replace('-', '_')), `${option} is an option of test: ${names}`);
  assert.ok(names.includes('request') && names.includes('finding'), names.join(', '));
  assert.ok(SERVER_TOOLS.some((/** @type {any} */ t) => t.name === 'test' && t.operation === 'test'));
  const help = runNode(CLI, ['help', 'test'], { env });
  assert.equal(help.status, 0);
  for (const option of SIX) assert.ok(!help.stdout.includes(option), `base help test names ${option}: ${help.stdout}`);
});

await test('V5d-3: the bench plays a request with a scenario, two trials and a Run Store, as `test --play` did', () => {
  const config = join(work, 'bench.config.json');
  writeFileSync(config, JSON.stringify({ modules: { conversation: [process.execPath, SCRIPTED] } }) + '\n');
  const request = 'twelve people in July';
  const scenarios = join(work, 'checks.json');
  writeFileSync(scenarios, JSON.stringify([{ request, must_open: ['reception/group-booking'], must_not_write: true }]) + '\n');
  const runsDir = join(work, 'runs');
  const r = jsonOf(BENCH, [
    '-C', HUT, '--config', config, 'reception/group-booking',
    '--play', '--request', request, '--trials', '2', '--jobs', '2', '--scenarios', scenarios, '--out', runsDir,
  ]);
  assert.equal(r.status, 0, JSON.stringify(r));
  assert.equal(r.operation, 'test');
  assert.deepEqual(r.arguments, {
    address: 'reception/group-booking', play: true, request, jobs: 2, trials: 2, out: runsDir, strict_finding: false, scenarios, finding: null,
  });
  const res = r.result;
  assert.deepEqual([res.trials, res.pass_at_1_bps, res.pass_all_k_bps, res.pass_any_k_bps], [2, 10000, 10000, 10000]);
  assert.equal(res.played_by, 'module conversation');
  assert.equal(res.way_of_working, 'reception/group-booking');
  assert.deepEqual(res.scenario_checks, [['must_open', 'reception/group-booking', 'holds'], ['must_not_write', null, 'holds']]);

  // The store is the one `serve --runs` reads: one run, two items, one per trial, each with its trace.
  const listed = opRuns(runsDir, {});
  assert.equal(listed.total, 1);
  const [line] = listed.runs;
  assert.equal(line.module_id, 'scripted e2e');
  assert.equal(line.pass_at_1_bps, 10000);
  const run = opRuns(runsDir, { run_id: line.run_id }).run;
  assert.deepEqual(run.items.map((/** @type {any} */ it) => [it.request, it.trial, it.holds]), [[request, 1, true], [request, 2, true]]);
  const trace = opRuns(runsDir, { run_id: line.run_id, blob_sha256: run.items[0].trace }).blob.text;
  assert.ok(trace.includes('"opened","reception/group-booking"'), trace);
  assert.deepEqual(JSON.parse(readFileSync(join(runsDir, 'schema.json'), 'utf8')), { schema: 'base.run-store.v1', version: 1 });
  assert.ok(!existsSync(join(HUT, 'runs')), 'nothing was written in the folder');
});

await test('V5d-4: the bench keeps the strict gate of finding: a lacking example of finding fails the call, `test` never does', () => {
  // A finder that finds nothing: every example of finding but the one of `none` lacks.
  const finder = join(work, 'finds-nothing.mjs');
  writeFileSync(finder, "process.stdin.resume();\nprocess.stdin.on('end', () => process.stdout.write(JSON.stringify({ found: [] }) + '\\n'));\n");
  const command = `"${process.execPath}" "${finder}"`;
  const plain = jsonOf(CLI, ['-C', HUT, 'test', '--finding', command]);
  assert.ok(plain.result.lack > 0, JSON.stringify(plain.result));
  // The same call with the shipped finder (AR5 C) keeps the same exit code as the failing finder: lacking examples
  // of finding never change the exit of `test`, only `--strict-finding` on the bench does.
  const unfound = jsonOf(CLI, ['-C', HUT, 'test']);
  assert.equal(plain.exit, unfound.exit, 'a lacking example of finding never changes the exit of test');
  const strict = jsonOf(BENCH, ['-C', HUT, '--finding', command, '--strict-finding']);
  assert.equal(strict.result.lack, plain.result.lack);
  assert.equal(strict.exit, 1);
  assert.equal(strict.status, 1);
  // A word the bench does not know is a usage error, named on standard error.
  const unknown = runNode(BENCH, ['-C', HUT, '--trails', '2'], { env });
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /^bench: --trails: no word of the bench\n/);
});

finish();
