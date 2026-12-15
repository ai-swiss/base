#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"language":["en","fr"]},"title":{"en":"Help of every name (`test/cases/cli-help.mjs`): `--help` and `-h` print what `base help` prints, and succeed.","fr":"Aide de chaque nom (`test/cases/cli-help.mjs`): `--help` et `-h` affichent ce qu'affiche `base help`, et réussissent."}}
// `--help` and `-h` are a product option of every name: `base --help` and `base -h` print what `base help` prints,
// and `base <name> --help` what `base help <name>` prints, for every operation and every command, with exit 0. The
// names are read from the one table of the operations, so a name added there is tried here with no edit.

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { createSuite, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';

const { test, finish } = createSuite({
  summary: 'CLI HELP', source: new URL(import.meta.url), declares: /^await test\(/gm,
});

useHermeticGit();
delete process.env.BASE_CONFIG;
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-v10e-help-')));
const HUT = join(work, 'hut');
cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), HUT, { recursive: true });
const { COMMAND_OPTIONS, OPERATION_TABLE } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'ops', 'table.mjs')).href);
const NAMES = [...OPERATION_TABLE.map((/** @type {any} */ o) => o.name), ...Object.keys(COMMAND_OPTIONS)];

/** @param {string[]} args */
function base(args) {
  return runNode(CLI, ['-C', HUT, ...args], { timeoutMs: 120000, env: { BASE_CONFIG: '' } });
}
/** @param {string[]} args */
function json(args) {
  const res = base(['--json', ...args]);
  assert.ok(res.stdout.trim().startsWith('{'), `\`base --json ${args.join(' ')}\` printed no JSON (exit ${res.status}): ${res.stdout}${res.stderr}`);
  return JSON.parse(res.stdout);
}

await test('V10E-HELP-01: `base --help` and `base -h` print what `base help` prints, exit 0', () => {
  const help = base(['help']);
  assert.equal(help.status, 0, help.stderr);
  for (const word of ['--help', '-h']) {
    const r = base([word]);
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, help.stdout, ''], `base ${word}`);
    const j = json([word]);
    assert.deepEqual([j.exit, j.operation, j.arguments, j.refusal], [0, 'help', { operation: null }, null], `base --json ${word}`);
  }
});

await test('V10E-HELP-02: `base <name> --help` and `base <name> -h` print the usage of that name, exit 0, for every name of the table', () => {
  assert.ok(NAMES.length >= 17, `the table names ${NAMES.length} words`);
  for (const name of NAMES) {
    const own = base(['help', name]);
    assert.equal(own.status, 0, `base help ${name} is refused: ${own.stdout}${own.stderr}`);
    assert.match(own.stdout, new RegExp(`^call: base ${name}( |$)`, 'm'), `base help ${name} prints the line of ${name}`);
    for (const word of ['--help', '-h']) {
      const r = base([name, word]);
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, own.stdout, ''], `base ${name} ${word}`);
      const j = json([name, word]);
      assert.deepEqual([j.exit, j.operation, j.arguments], [0, 'help', { operation: name }], `base --json ${name} ${word}`);
      assert.equal(j.result.call.split(' ')[1], name, `base --json ${name} ${word}: ${j.result.call}`);
    }
  }
});

await test('V10E-HELP-03: `--help` stands anywhere before `--`, and after `--` it is a word of the call', () => {
  const own = base(['help', 'find']).stdout;
  for (const args of [['--help', 'find'], ['find', 'deposit', '--help'], ['--json', 'find', '--help']]) {
    const r = base(args);
    assert.equal(r.status, 0, `base ${args.join(' ')}: ${r.stdout}${r.stderr}`);
    if (!args.includes('--json')) assert.equal(r.stdout, own, `base ${args.join(' ')}`);
  }
  const words = json(['find', '--', '--help']);
  assert.equal(words.operation, 'find', 'after -- the word is a word of find');
  assert.deepEqual(words.arguments.words, ['--help']);
});

await test('V10E-HELP-04: `--help` changes no standard result: a call without it answers as before, its arguments name no help', () => {
  const j = json(['find', 'deposit']);
  assert.equal(j.exit, 0, JSON.stringify(j.refusal));
  assert.equal(Object.hasOwn(j.arguments, 'help'), false, `the arguments of find name help: ${JSON.stringify(j.arguments)}`);
});

await test('V10E-HELP-05: `base --version` and `base -V`, before or after a name, print one line, `base` and the release, exit 0', async () => {
  const { PROGRAM_VERSION } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'core', 'version.mjs')).href);
  const { readFileSync } = await import('node:fs');
  assert.equal(PROGRAM_VERSION, JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).version, 'the program and package.json name one release');
  for (const args of [['--version'], ['-V'], ['find', '--version'], ['serve', '-V']]) {
    const r = base(args);
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, `base ${PROGRAM_VERSION}\n`, ''], `base ${args.join(' ')}`);
  }
});

await test('V10E-HELP-06: `base help` of each command answers, exit 0, with the purpose of its row', () => {
  for (const name of Object.keys(COMMAND_OPTIONS)) {
    const j = json(['help', name]);
    assert.deepEqual([j.exit, j.refusal], [0, null], `base help ${name}: ${JSON.stringify(j.refusal)}`);
    assert.ok(typeof j.result.purpose === 'string' && j.result.purpose !== '', `base help ${name} has no purpose`);
  }
});

finish();
