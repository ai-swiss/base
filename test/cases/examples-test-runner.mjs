#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["executable-script-tools","sandboxed-evaluation-run-store"]},"title":{"en":"Tool example runner tests (`test/cases/examples-test-runner.mjs`).","fr":"Tests de l'exécution des exemples d'outils (`test/cases/examples-test-runner.mjs`)."}}
// What `test` says of the examples of tools (program 2.15): a tool of level `read` is counted held or differed, and a
// call where one held says something about the folder; a tool of level `none` or `read` that `test` cannot run fails
// the call, its cause after `not run:`; a script stopped at its time limit fails its example.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { digestOfTool } from '../../src/core/allowances.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { resolveRealpath } from '../../src/core/paths.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opChange } from '../../src/ops/change.mjs';
import { opKeep } from '../../src/ops/keep.mjs';
import { opTest } from '../../src/ops/test.mjs';
import { createSuite, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'EXAMPLES TEST RUNNER', source: new URL(import.meta.url), declares: /^await test\(/gm });

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-ts-test-')));
let n = 0;

/**
 * An agreed folder of one tool with one example, its script given, and an allowance file that lists it; `test` on it.
 * @param {{ effect: string, script: string, file?: string, gives?: string, timeLimit?: number }} t
 */
async function tested({ effect, script, file = 'tool.mjs', gives = 'got-a', timeLimit = 60 }) {
  const root = join(work, `f${n++}`);
  const outside = `${root}-outside`;
  mkdirSync(join(root, 'kit'), { recursive: true });
  mkdirSync(outside);
  writeFileSync(join(root, 'AGENTS.md'), '# Kit\nBASE: 2.0.\n');
  writeFileSync(join(root, 'kit', 'SKILL.md'), ['---', 'name: kit', 'description: "One tool."', '---', '# kit', '', '## Tool: one', `Script: ${file}`, 'Input: x, text', `Effect: ${effect}`, '', '| x | gives |', '|---|---|', `| a | ${gives} |`, ''].join('\n'));
  writeFileSync(join(root, 'kit', file), script);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: 'en', standDir: outside, rootDir: root });
  config.time_limit = timeLimit;
  const s0 = loadState('disk', { standDir: root });
  const shown = await opChange(s0, {}, { catalog, config, standDir: root, wait: false });
  const shownW = 'witness' in shown.result ? shown.result.witness : null;
  await opKeep(s0, { witness: shownW }, { catalog, config, standDir: root });
  const s1 = loadState('disk', { standDir: root });
  const allowances = join(outside, 'allowances.jsonl');
  writeFileSync(allowances, `${JSON.stringify(['allow', resolveRealpath(root), 'kit#tool-one', '2026-12-06', [['kit#tool-one', digestOfTool(s1.facts, 'kit#tool-one')]]])}\n`);
  return opTest(s1, { address: 'kit#tool-one' }, config, /** @type {any} */ (catalog), outside, { allowancesFile: allowances });
}
const ECHO = 'process.stdout.write("got-" + process.argv[2] + "\\n");\n';

await test('a tool of level read is counted held or differed, and a call where one held carries no hint that nothing was executed', async () => {
  const held = await tested({ effect: 'kit.look (read): reads', script: ECHO });
  assert.deepEqual([held.result.held, held.result.differed], [1, 0], JSON.stringify(held.result));
  assert.equal(held.result.hint, null, 'a call where an example held says that nothing was executed');
  assert.equal(held.exit, 0);
  const differed = await tested({ effect: 'kit.look (read): reads', script: ECHO, gives: 'other' });
  assert.deepEqual([differed.result.held, differed.result.differed], [0, 1]);
  assert.equal(differed.exit, 0, 'a read that differed changes the exit');
});

await test('a tool of level none or read that test cannot run fails the call, its cause after not run:', async () => {
  for (const effect of ['(none)', 'kit.look (read): reads']) {
    const r = await tested({ effect, script: 'not a script\n', file: 'tool.unknown-interpreter' });
    assert.equal(r.result.tools[0].verdict, 'not executed', JSON.stringify(r.result.tools));
    assert.match(r.result.tools[0].output, /^not run: /, `${effect}: ${r.result.tools[0].output}`);
    assert.equal(r.exit, 1, `${effect}: test exits 0 having run nothing`);
  }
});

await test('a script stopped at its time limit fails its example, and the call exits 1', async () => {
  const r = await tested({ effect: '(none)', script: 'setInterval(() => {}, 60000);\n', timeLimit: 1 });
  assert.equal(r.result.tools[0].verdict, 'failed', JSON.stringify(r.result.tools));
  assert.equal(r.exit, 1);
});

finish();
