#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Runner of checks tests (`test/test-checks-runner.mjs`): the selections, the known failures, the filters of the runners, the guards of the scripts.","fr":"Tests du lanceur des contrôles (`test/test-checks-runner.mjs`): les sélections, les échecs connus, les filtres des lanceurs, les gardes des scripts."}}
// The runner of the checks fails when it should. test/checks.mjs refuses an unknown value, an empty selection and
// --failed without a store, selects by every axis and by a statement, counts a conversation apart, never played, and
// gives docker's configuration and the browsers to the checks that need them alone. The harness lists cases with their
// axes, plays --only, and counts a known failure apart, failing the suite the day it holds. The filters of
// simulations/run.mjs, test/simulations.mjs and test/run-conformance.mjs refuse what names nothing. A script reached
// through a symbolic link runs as a script, and every guard of a script compares real paths.
//
//   node test/test-checks-runner.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

import { indexChecks, loadInputs } from '../scripts/build-checks.mjs';
import { parseArgs, play as playChecks, select, verdictsOf } from './checks.mjs';
import { REPO_ROOT, createSuite, runChildSuite, runNode } from './lib/harness.mjs';

// A case that needs symbolic links is skipped, with this reason, where the system makes none for this process.
const NO_LINKS = 'symbolic links cannot be made here (Windows without the privilege to make them)';
const { test, finish, skip } = createSuite({ summary: 'CHECKS RUNNER SUMMARY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, allowedSkips: [NO_LINKS] });

// The scripts that run their main only when node was started on them. node gives a script the path it was called by
// (a symbolic link included) and gives the module its real path, so a guard that compares the two as typed skips main
// and ends with exit 0 having done nothing; each is called through a link, with a word it does not read.
const GUARDED_SCRIPTS = [
  'scripts/build-checks.mjs',
  'scripts/extract-data.mjs',
  'test/checks.mjs',
  'test/run-conformance.mjs',
  'src/cli.mjs',
  'src/base-from-1.mjs',
];
// The one guard that scripts/ and test/ call. src/, contrib/, assets/guide/ and ui/ import nothing from scripts/ and
// keep a guard of their own, which compares real paths too.
const ENTRY_HELPER = 'scripts/lib/entry.mjs';
const SKIPPED_DIRS = new Set(['node_modules', 'fixtures', 'oracle']);

const HARNESS = pathToFileURL(join(REPO_ROOT, 'test', 'lib', 'harness.mjs')).href;
const work = mkdtempSync(join(tmpdir(), 'base-checks-runner-'));
const inputs = await loadInputs(REPO_ROOT);
const node = (/** @type {string} */ rel, /** @type {string[]} */ args, /** @type {any} */ opts = {}) => runNode(join(REPO_ROOT, rel), args, { cwd: REPO_ROOT, ...opts });

try {
  await test('the runner selects by every axis: values of one axis add up, axes narrow, conversations only by name', () => {
    const index = indexChecks(inputs);
    const pick = (/** @type {string[]} */ argv) => /** @type {{ checks: any[], refusal: string }} */ (/** @type {unknown} */ (select(index, /** @type {any} */ (parseArgs(argv)))));
    const ids = (/** @type {string[]} */ argv) => pick(argv).checks.map((/** @type {{ id: string }} */ c) => String(c.id));
    assert.ok(ids(['--mechanism', 'preview-then-write-edits', '--kind', 'journey']).includes('journey:J05'));
    assert.ok(ids(['--mechanism', 'preview-then-write-edits', '--kind', 'journey']).every((id) => id.startsWith('journey:')));
    const both = ids(['--kind', 'case', '--kind', 'vector']);
    assert.ok(both.some((id) => id.startsWith('case:probes/')) && both.some((id) => id.startsWith('vector:')));
    assert.deepEqual(ids(['--persona', 'end-user-locked', '--kind', 'case']), ['case:needs/CH17', 'case:sim/SIM-15']);
    assert.ok(ids(['--surface', 'studio', '--kind', 'journey', '--kind', 'state']).every((id) => id.startsWith('journey:') || id.startsWith('state:')));
    assert.ok(ids(['--surface', 'mcp-stdio', '--kind', 'case']).includes('case:needs/CH17'));
    assert.ok(ids(['--door', 'Door A', '--kind', 'case']).length > 0);
    assert.ok(!ids([]).some((id) => id.startsWith('conversation:')));
    assert.match(pick(['--mechanism', 'nope']).refusal, /--mechanism nope names no mechanism; test\/checks\/axes\.json gives/);
    assert.match(pick(['--persona', 'beginner-chat', '--kind', 'vector']).refusal, /no check of data\/checks\.json is selected by --persona beginner-chat --kind vector/);
    assert.match(pick(['--id', 'case:probes/P99']).refusal, /--id case:probes\/P99 names no check/);
  });

  await test('the runner selects the checks that hold a statement, plays them, and counts a conversation apart with what it waits for', () => {
    const index = indexChecks(inputs);
    const pick = (/** @type {string[]} */ argv) => /** @type {{ checks: any[], refusal: string }} */ (/** @type {unknown} */ (select(index, /** @type {any} */ (parseArgs(argv)))));
    assert.ok(pick(['--holds', 'B1.M16']).checks.map((/** @type {{ id: string }} */ c) => c.id).includes('case:needs/CH14'));
    assert.deepEqual(pick(['--holds', 'B1.M34', '--kind', 'case']).checks.map((/** @type {{ id: string }} */ c) => c.id).filter((/** @type {string} */ id) => id.startsWith('case:needs/')).sort(), ['case:needs/CH11', 'case:needs/CH30']);
    assert.match(pick(['--holds', 'B9.X01']).refusal, /--holds B9\.X01 names no statement that a check of data\/checks\.json holds/);
    assert.ok(pick(['--holds', 'B1.K01', '--kind', 'conversation']).checks.some((/** @type {{ id: string }} */ c) => c.id === 'conversation:KN01'), 'a conversation that holds a statement is selected by it when its kind is named');
    const r = node('test/checks.mjs', ['--id', 'case:needs/CH25', '--id', 'conversation:RT01'], { timeoutMs: 180000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^PASS {2}case:needs\/CH25 /m);
    assert.match(r.stdout, /^PENDING conversation:RT01 [^\n]*\n {6}waits for graded records of its scenes/m);
    assert.match(r.stdout, /CHECKS: 1 passed, 0 failed, 0 known failures, 1 pending, of 2 selected/);
    // A known failure of its own, whatever check of the repository is still known: a suite whose case fails as the
    // finding it records gives KNOWN.
    const file = join(work, 'runner-known.mjs');
    writeFileSync(file, [
      `import { createSuite } from ${JSON.stringify(HARNESS)};`,
      "const { test, finish } = createSuite({ summary: 'S', source: new URL(import.meta.url), declares: /^await test\\('(K\\d)/gm, idOf: (n) => n.slice(0, 2) });",
      "await test('K1: fails as known', { knownFailure: 'ZZ-01' }, () => { throw new Error('not yet'); });",
      "await test('K2: holds', () => {});",
      'finish();',
    ].join('\n'));
    const child = runNode(file, []);
    const own = { id: 'case:k/K1', title: 'fails as known', kind: 'case', run: ['node', file], holds: [], known_failure: 'ZZ-01', source: file };
    const two = { id: 'case:k/K2', title: 'holds', kind: 'case', run: ['node', file], holds: [], source: file };
    const results = /** @type {Map<string, any>} */ (verdictsOf({ shown: `node ${file}`, status: child.status, out: child.stdout + child.stderr }, /** @type {any[]} */ ([own, two]), (c) => `${c.id.slice(c.id.lastIndexOf('/') + 1)}:`));
    assert.equal(results.get('case:k/K1').verdict, 'KNOWN', JSON.stringify([...results]));
    assert.equal(results.get('case:k/K2').verdict, 'PASS');
    assert.match(results.get('case:k/K1').detail, /fails, as finding ZZ-01 records: not yet/);
  });

  await test('the runner refuses with exit 2 and a sentence: an unknown value, an empty selection, --failed without a store', () => {
    for (const [args, sentence] of /** @type {Array<[string[], RegExp]>} */ ([
      [['--surface', 'fax'], /--surface fax names no surface/],
      [['--persona', 'beginner-chat', '--kind', 'vector'], /together they keep none/],
      [['--failed'], /--failed reads the store of a previous run: give it with --out/],
      [['--colour', 'blue'], /the argument --colour is not read here/],
    ])) {
      const r = node('test/checks.mjs', args);
      assert.equal(r.status, 2, `${args.join(' ')}: ${r.stdout}${r.stderr}`);
      assert.match(r.stderr, sentence);
    }
  });

  await test('the runner plays the checks that hold a promise, and keeps each verdict in a run store', () => {
    const out = join(work, 'runs');
    const r = node('test/checks.mjs', ['--holds', 'P.T9', '--out', out], { timeoutMs: 120000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^PASS {2}vector:3\.6-what-is-delivered /m);
    assert.match(r.stdout, /^PASS {2}vector:3\.6-stage-4-errors /m);
    assert.match(r.stdout, /CHECKS: 2 passed, 0 failed, 0 known failures, of 2 selected/);
    const again = node('test/checks.mjs', ['--failed', '--out', out]);
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.match(again.stdout, /--failed: no check of this selection failed in its latest entry/);
  });

  await test('the runner gives docker the person\'s configuration for a check that needs the network alone', () => {
    const file = (/** @type {string} */ name, /** @type {string} */ requires) => {
      writeFileSync(join(work, name), "console.log(`docker ${process.env.DOCKER_CONFIG ?? 'none'}`);\n");
      return { id: `case:${name}`, kind: 'case', title: name, run: ['node', join(work, name)], holds: [], axes: {}, requires, source: name };
    };
    const [network, none] = [file('docker-network.mjs', 'network'), file('docker-none.mjs', 'none')];
    const given = join(work, 'person', '.docker');
    const before = process.env.DOCKER_CONFIG;
    process.env.DOCKER_CONFIG = given;
    try {
      const results = playChecks([network, none]);
      assert.deepEqual([network, none].map((c) => results.get(c.id)?.detail), [`docker ${given}`, 'docker none']);
    } finally {
      if (before === undefined) delete process.env.DOCKER_CONFIG;
      else process.env.DOCKER_CONFIG = before;
    }
  });

  await test('started by hand, the runner finds docker\'s configuration and the browsers in the home it started with, and gives each to the check that needs it alone', () => {
    // A check that prints the two variables it was given.
    const printer = join(work, 'prints-needs.mjs');
    writeFileSync(printer, "console.log(`docker ${process.env.DOCKER_CONFIG ?? 'none'} browsers ${process.env.PLAYWRIGHT_BROWSERS_PATH ?? 'none'}`);\n");
    const runner = join(work, 'plays-needs.mjs');
    writeFileSync(runner, [
      `import { play } from ${JSON.stringify(pathToFileURL(join(REPO_ROOT, 'test', 'checks.mjs')).href)};`,
      "const check = (requires) => ({ id: `case:${requires}`, kind: 'case', title: requires, run: ['node', process.argv[2]], holds: [], axes: {}, requires, source: requires });",
      "const results = play(['network', 'browser', 'none'].map(check));",
      "console.log(JSON.stringify(['network', 'browser', 'none'].map((r) => results.get(`case:${r}`)?.detail)));",
      '',
    ].join('\n'));
    // Started as the person starts it: their home, which is not the account's own here, and no variable that names
    // docker's configuration or the browsers, so that both are found from that home.
    const person = mkdtempSync(join(work, 'person-'));
    const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: person, USERPROFILE: person };
    const r = spawnSync(process.execPath, [runner, printer], { cwd: REPO_ROOT, env, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    /** @type {Record<string, string>} */
    const caches = { darwin: join(person, 'Library', 'Caches'), win32: join(person, 'AppData', 'Local') };
    const cache = caches[process.platform] ?? join(person, '.cache');
    const [docker, browsers] = [join(person, '.docker'), join(cache, 'ms-playwright')];
    assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').pop() ?? '[]'), [`docker ${docker} browsers none`, `docker none browsers ${browsers}`, 'docker none browsers none']);
  });

  await test('a known failure is counted apart and printed with its finding; one that holds fails its suite', () => {
    const file = join(work, 'known.mjs');
    writeFileSync(file, [
      `import { createSuite } from ${JSON.stringify(HARNESS)};`,
      "const { test, finish } = createSuite({ summary: 'S', source: new URL(import.meta.url), declares: /^await test\\('(K\\d)/gm, idOf: (n) => n.slice(0, 2) });",
      "await test('K1: fails as known', { knownFailure: 'V9-01' }, () => { throw new Error('not yet'); });",
      `await test('K2: holds', { knownFailure: process.env.MARK || null }, () => {});`,
      'finish();',
    ].join('\n'));
    assert.equal(runChildSuite(file, { summary: 'S', timeoutMs: 30000 }), 1);
    const plain = runNode(file, []);
    assert.match(plain.stdout, /^KNOWN \[ *\d+ ms\] K1: fails as known: fails, as finding V9-01 records: not yet$/m);
    assert.match(plain.stdout, /^S: 1 passed, 0 failed, 1 known failures \(2 of 2 declared/m);
    const holds = runNode(file, [], { env: { MARK: 'V9-02' } });
    assert.equal(holds.status, 1);
    assert.match(holds.stderr, /it holds now, while it is marked as the known failure V9-02: take the mark off this case/);
  });

  await test('a suite of the harness lists its cases with their axes, plays --only, and refuses an id it does not declare', () => {
    const listed = node('test/probes.mjs', ['--list']);
    assert.equal(listed.status, 0, listed.stderr);
    const { suite, cases } = JSON.parse(listed.stdout);
    assert.equal(suite, 'test/probes.mjs');
    assert.ok(cases.every((/** @type {any} */ c) => c.axes && c.line > 0), 'a probe is listed with no axes or no line');
    const one = node('test/probes.mjs', ['--only', 'P13'], { timeoutMs: 120000 });
    assert.equal(one.status, 0, one.stdout + one.stderr);
    assert.match(one.stdout, /PROBES SUMMARY: 1 passed, 0 failed \(1 of 1 declared/);
    const stray = node('test/probes.mjs', ['--only', 'P99']);
    assert.equal(stray.status, 2);
    assert.match(stray.stderr, /P99 names no case of this suite/);
  });

  await test('the filters of the other runners refuse what names nothing', () => {
    const cases = /** @type {Array<[string, string[], any, RegExp]>} */ ([
      ['simulations/run.mjs', ['--surface', 'fax'], {}, /--surface fax names no surface; the values are files, cli/],
      ['simulations/run.mjs', ['--door', 'Door Z'], {}, /--door Door Z names no door; the values are Door A, Door B, Door C/],
      ['simulations/run.mjs', ['--surface', 'studio', '--tier', '1'], {}, /no simulation of simulations\/catalog\.json is kept by .* at tier 1/],
      ['test/simulations.mjs', [], { env: { BASE_SIM_FILTER: 'W1' } }, /BASE_SIM_FILTER is not read; give the workflows as arguments/],
      ['test/simulations.mjs', ['--only', 'W99'], {}, /W99 names no case of this suite/],
      ['test/run-conformance.mjs', ['--clause', '9.9 Nothing'], {}, /"9\.9 Nothing" is no clause of test\/checks\/clauses\.tsv/],
    ]);
    for (const [rel, args, opts, sentence] of cases) {
      const r = node(rel, args, opts);
      assert.equal(r.status, 2, `${rel} ${args.join(' ')}: exit ${r.status}: ${r.stdout}${r.stderr}`);
      assert.match(r.stderr, sentence);
    }
  });

  await test('run-conformance plays the vectors of the clauses named, one case per clause, and says it is no gate', () => {
    const r = node('test/run-conformance.mjs', ['--clause', '3.4 A table', '--clause', '3.4 An example of a tool'], { timeoutMs: 120000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^PASS +\[ *\d+ ms\] clause 3\.4 A table: its vectors in suite\/vectors\.jsonl$/m);
    assert.match(r.stdout, /vectors\.jsonl, 3\.4 A table: 64 of 64 vectors passed/);
    assert.match(r.stdout, /NOT A GATE/);
    assert.match(r.stdout, /CONFORMANCE SUMMARY: 2 passed, 0 failed \(2 of 2 declared/);
  });

  await test('a script called through a symbolic link runs as a script; every guard compares real paths, in scripts/ and test/ through one helper', () => {
    for (const script of GUARDED_SCRIPTS) {
      const link = join(work, `link-${script.replace(/\//g, '-')}`);
      try {
        symlinkSync(join(REPO_ROOT, script), link, 'file');
      } catch (err) {
        const code = /** @type {NodeJS.ErrnoException} */ (err).code;
        if (code === 'EPERM' || code === 'ENOSYS') skip(NO_LINKS);
        throw err;
      }
      const r = runNode(link, ['--not-an-option']);
      assert.equal(r.status, 2, `${script} through a link: exit ${r.status}, stderr ${JSON.stringify(r.stderr)}; run as a script it ends with code 2`);
      assert.match(r.stderr, /--not-an-option|usage/, `${script} through a link: ${r.stderr}`);
    }
    const files = ['src', 'scripts', 'test', 'contrib', 'assets', 'ui']
      .flatMap((dir) => readdirSync(join(REPO_ROOT, dir), { recursive: true }).map((f) => relative(REPO_ROOT, join(REPO_ROOT, dir, String(f))).split('\\').join('/')))
      .filter((f) => /\.(mjs|js)$/.test(f) && !f.split('/').some((seg) => SKIPPED_DIRS.has(seg)) && f !== 'test/test-checks-runner.mjs');
    for (const f of files.filter((g) => g !== ENTRY_HELPER && readFileSync(join(REPO_ROOT, g), 'utf8').includes('process.argv[1]'))) {
      assert.ok(!/^(scripts|test)\//.test(f), `${f} reads process.argv[1]: a guard of scripts/ or test/ calls isStartedScript of ${ENTRY_HELPER}`);
      const text = readFileSync(join(REPO_ROOT, f), 'utf8');
      assert.match(text, /(?:realpathSync|realPath)\([^;\n]*process\.argv\[1\]/, `${f}: its guard compares the real path of process.argv[1]`);
      assert.match(text, /(?:realpathSync|realPath)\(fileURLToPath\(/, `${f}: its guard compares the real path of the module`);
    }
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
