#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Gate tests (`test/cases/gate.mjs`): the gate plays the steps of ci.yml in its order, a step added there is played, a dirty tree, a failing step or a step that changes the tree gets no receipt, a receipt of another tree does not count, and --fails-before gives a receipt only where each test named fails against the code before its fix.","fr":"Tests de la porte (`test/cases/gate.mjs`): la porte joue les étapes de ci.yml dans leur ordre, une étape ajoutée y est jouée, un arbre sale, une étape qui échoue ou une étape qui change l'arbre n'a pas de reçu, le reçu d'un autre arbre ne compte pas, et --fails-before ne donne un reçu que si chaque test nommé échoue contre le code d'avant son correctif."}}
// The gate of scripts/gate.mjs (DEVELOPING.md, One command before pushing; RELEASING.md, step 3): its steps are those
// of .github/workflows/ci.yml, read from the file, and its receipt names one clean tree. The gate is played on scratch
// repositories whose ci.yml has short steps that write their names to a log.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse as parseYaml } from 'yaml';

import { GATE_JOBS, LEFT_JOBS, SETUP_STEPS, gateSteps } from '../../scripts/lib/gate-steps.mjs';
import { GIT_ENV, REPO_ROOT, STEPS_ON_UBUNTU, createSuite, git, requireCommands, useHermeticGit } from '../lib/harness.mjs';

const GATE = join(REPO_ROOT, 'scripts', 'gate.mjs');
const HARNESS = pathToFileURL(join(REPO_ROOT, 'test', 'lib', 'harness.mjs')).href;
const CI = join(REPO_ROOT, '.github', 'workflows', 'ci.yml');
const WINDOWS = process.platform === 'win32';

useHermeticGit();
requireCommands([{ cmd: 'git', why: 'the gate reads the tree of the commit and its state' }, ...(WINDOWS ? [] : [{ cmd: 'bash', why: 'the steps of the workflows are bash scripts' }])]);
const { test, finish, skip } = createSuite({ summary: 'GATE', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, allowedSkips: [STEPS_ON_UBUNTU] });
const scratch = mkdtempSync(join(tmpdir(), 'base-gate-'));

/** A step of a planted ci.yml that writes its name to the log of the run. @param {string} name @param {string} [more] */
const logStep = (name, more = '') => `      - name: ${name}\n${more}        run: printf '%s\\n' '${name}' >> "$GATE_LOG"\n`;

/**
 * A ci.yml with the four jobs the gate knows: verify and rules played, windows and dco left. Each played job has an
 * action, a setup step and a step on pull requests only, which must never run.
 * @param {string} [extra] steps added at the end of the job verify
 */
const plantedCi = (extra = '') => [
  'name: CI', 'on: push', 'jobs:',
  '  verify:', '    timeout-minutes: 5', '    runs-on: ubuntu-latest', '    steps:',
  '      - uses: actions/checkout@0000000000000000000000000000000000000000',
  '      - name: Test tools pinned by the lock file (playwright-core, axe-core)', '        run: exit 7',
  logStep('short').trimEnd(),
  logStep('long', '        timeout-minutes: 2\n').trimEnd(),
  extra.trimEnd(),
  '  rules:', '    timeout-minutes: 5', '    runs-on: ubuntu-latest', '    steps:',
  "      - name: pull request only", "        if: github.event_name == 'pull_request'", '        run: exit 9',
  '      - name: rule', '        shell: bash', '        env:', '          WORD: rule', '        run: |', '          set -u', '          printf \'%s\\n\' "$WORD" >> "$GATE_LOG"',
  '  windows:', '    timeout-minutes: 5', '    runs-on: windows-latest', '    steps:', '      - name: w', '        run: exit 1',
  '  dco:', '    timeout-minutes: 5', '    runs-on: ubuntu-latest', '    steps:', '      - name: d', '        run: exit 1',
  '',
].filter((l) => l !== '').join('\n');

/** A repository with one commit: a file and the planted ci.yml. @param {string} [extra] */
function plantedRepo(extra) {
  const repo = mkdtempSync(join(scratch, 'repo-'));
  git(repo, 'init', '-q', '-b', 'main');
  mkdirSync(join(repo, '.github', 'workflows'), { recursive: true });
  writeFileSync(join(repo, '.github', 'workflows', 'ci.yml'), plantedCi(extra));
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  commitAll(repo, 'one');
  return repo;
}

/** @param {string} repo @param {string} message */
function commitAll(repo, message) {
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', message);
}

/** The gate in a repository: its exit, its output and the names its steps logged. @param {string} repo @param {string[]} args */
function gate(repo, ...args) {
  const log = join(mkdtempSync(join(scratch, 'log-')), 'steps.log');
  const r = spawnSync(process.execPath, [GATE, ...args], { cwd: repo, env: { ...process.env, ...GIT_ENV, GATE_LOG: log }, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' });
  if (r.error) throw r.error;
  const steps = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
  return { status: r.status, out: `${r.stdout}${r.stderr}`, steps };
}

/** A test file of a planted repository, on the harness of this one, that imports src/add.mjs. @param {string} body */
const addSuite = (body) => [
  "import assert from 'node:assert/strict';",
  `import { createSuite } from ${JSON.stringify(HARNESS)};`,
  "import { add } from '../src/add.mjs';",
  "const { test, finish } = createSuite({ summary: 'ADD', source: new URL(import.meta.url), declares: /^await test\\(/gm });",
  body,
  'finish();',
  '',
].join('\n');

/** The receipts written in a repository. @param {string} repo */
const receipts = (repo) => {
  const dir = join(repo, '.git', 'base-gate');
  return existsSync(dir) ? readdirSync(dir).sort() : [];
};
const treeOf = (/** @type {string} */ repo, rev = 'HEAD') => git(repo, 'rev-parse', `${rev}^{tree}`).trim();

try {
  await test('the steps of the gate are those of ci.yml: each step of the played jobs played or left with its reason, each job played or left', () => {
    const ci = parseYaml(readFileSync(CI, 'utf8'));
    assert.deepEqual(Object.keys(ci.jobs).sort(), [...GATE_JOBS, ...LEFT_JOBS.keys()].sort(), 'the jobs of ci.yml are not the jobs the gate plays and leaves');
    const steps = gateSteps(readFileSync(CI, 'utf8'));
    const names = GATE_JOBS.flatMap((id) => ci.jobs[id].steps.map((/** @type {any} */ s) => s.name ?? `uses ${s.uses.split('@')[0]}`));
    assert.deepEqual(steps.map((s) => s.name), names, 'the gate does not read every step of ci.yml, in its order');
    for (const s of steps) if (s.play) assert.equal(s.run, ci.jobs[s.job].steps.find((/** @type {any} */ c) => c.name === s.name).run, `${s.name}: the gate plays another text than ci.yml`);
    const named = new Set(steps.map((s) => s.name));
    assert.deepEqual([...SETUP_STEPS].filter((n) => !named.has(n)), [], 'scripts/lib/gate-steps.mjs leaves a setup step that ci.yml no longer has: the step renamed would be played');
    assert.ok(steps.some((s) => s.play && s.run.trim() === 'npm run test:core') && steps.some((s) => s.play && s.run.trim() === 'npm run check:rules'), 'the gate plays neither test:core nor check:rules');
  });

  await test('a job, a condition or a key the gate does not know stops the reading, naming it', () => {
    assert.throws(() => gateSteps(plantedCi().replace('  dco:', '  other:')), /the jobs other are neither played by the gate nor left by it/);
    assert.throws(() => gateSteps(plantedCi().replace("if: github.event_name == 'pull_request'", "if: github.ref == 'refs/heads/main'")), /does not know the condition github\.ref/);
    assert.throws(() => gateSteps(plantedCi(logStep('odd', '        working-directory: x\n'))), /step 5 \(odd\): the gate does not know the keys working-directory/);
    assert.throws(() => gateSteps(plantedCi(logStep('pwsh', '        shell: pwsh\n'))), /the gate plays bash only, not pwsh/);
    assert.throws(() => gateSteps(plantedCi(logStep('ref', '        env:\n          X: ${{ github.sha }}\n'))), /env X is no plain text/);
  });

  await test('on a clean tree the gate plays the steps of ci.yml in its order, a step added there included, and writes the receipt of the tree', () => {
    if (WINDOWS) skip(STEPS_ON_UBUNTU);
    const repo = plantedRepo();
    const first = gate(repo);
    assert.equal(first.status, 0, first.out);
    assert.deepEqual(first.steps, ['short', 'long', 'rule'], 'the gate played other steps, or in another order, than the played steps of ci.yml');
    assert.deepEqual(receipts(repo), [`${treeOf(repo)}.json`]);
    assert.equal(gate(repo, '--receipt').status, 0);
    writeFileSync(join(repo, '.github', 'workflows', 'ci.yml'), plantedCi(logStep('added')));
    commitAll(repo, 'a step');
    const added = gate(repo);
    assert.equal(added.status, 0, added.out);
    assert.deepEqual(added.steps, ['short', 'long', 'added', 'rule'], 'a step added to ci.yml is not played');
    const fast = gate(repo, '--fast');
    assert.equal(fast.status, 0, fast.out);
    assert.deepEqual(fast.steps, ['short', 'added', 'rule'], '--fast plays a step with a time limit of its own, or leaves a short one');
    assert.equal(receipts(repo).length, 2, '--fast wrote a receipt');
  });

  await test('a dirty tree is refused before any step, and gets no receipt', () => {
    if (WINDOWS) skip(STEPS_ON_UBUNTU);
    const repo = plantedRepo();
    for (const dirty of [() => writeFileSync(join(repo, 'a.txt'), 'changed\n'), () => writeFileSync(join(repo, 'new.txt'), 'new\n'), () => { writeFileSync(join(repo, 'a.txt'), 'staged\n'); git(repo, 'add', 'a.txt'); }]) {
      git(repo, 'checkout', '-q', '--', '.');
      dirty();
      const r = gate(repo);
      assert.equal(r.status, 1, r.out);
      assert.match(r.out, /the working tree is not clean/);
      assert.deepEqual([r.steps, receipts(repo)], [[], []], 'the gate played a step or wrote a receipt on a dirty tree');
      rmSync(join(repo, 'new.txt'), { force: true });
      git(repo, 'reset', '-q');
    }
  });

  await test('a failing step, or a step that changes the tree, leaves no receipt', () => {
    if (WINDOWS) skip(STEPS_ON_UBUNTU);
    const failing = plantedRepo(`      - name: fails\n        run: exit 3\n${logStep('after')}`);
    const failed = gate(failing);
    assert.equal(failed.status, 1, failed.out);
    assert.deepEqual([failed.steps, receipts(failing)], [['short', 'long'], []], 'the gate went on after a failing step, or wrote a receipt');
    const writing = plantedRepo("      - name: writes\n        run: printf 'b\\n' > a.txt\n");
    const wrote = gate(writing);
    assert.equal(wrote.status, 1, wrote.out);
    assert.match(wrote.out, /changed the working tree/);
    assert.deepEqual(receipts(writing), [], 'a tree a step changed got a receipt');
  });

  await test('a receipt holds for its tree only: another commit, or a receipt copied under another tree, is no candidate', () => {
    if (WINDOWS) skip(STEPS_ON_UBUNTU);
    const repo = plantedRepo();
    assert.equal(gate(repo).status, 0);
    const gated = treeOf(repo);
    writeFileSync(join(repo, 'a.txt'), 'two\n');
    commitAll(repo, 'two');
    const none = gate(repo, '--receipt', 'HEAD');
    assert.equal(none.status, 1, none.out);
    assert.match(none.out, /no receipt for the tree/);
    const dir = join(repo, '.git', 'base-gate');
    copyFileSync(join(dir, `${gated}.json`), join(dir, `${treeOf(repo)}.json`));
    const copied = gate(repo, '--receipt', 'HEAD');
    assert.equal(copied.status, 1, copied.out);
    assert.match(copied.out, /is the receipt of another tree/);
    const older = gate(repo, '--receipt', 'HEAD~1');
    assert.equal(older.status, 0, older.out);
    assert.match(older.out, new RegExp(`tree ${gated}, .*3 steps passed`));
  });

  await test('--fails-before: a test that passes against the code before its fix leaves no receipt; one that fails there puts its proof in the receipt', () => {
    if (WINDOWS) skip(STEPS_ON_UBUNTU);
    const repo = plantedRepo();
    mkdirSync(join(repo, 'src'));
    mkdirSync(join(repo, 'test'));
    writeFileSync(join(repo, 'package.json'), '{"type":"module"}\n');
    writeFileSync(join(repo, 'src', 'add.mjs'), 'export const add = (a, b) => a - b;\n');
    commitAll(repo, 'the defect');
    const before = git(repo, 'rev-parse', 'HEAD').trim();
    writeFileSync(join(repo, 'src', 'add.mjs'), 'export const add = (a, b) => a + b;\n');
    writeFileSync(join(repo, 'test', 'fix.mjs'), addSuite("await test('adds', () => { assert.equal(add(2, 3), 5); });"));
    writeFileSync(join(repo, 'test', 'same.mjs'), addSuite("await test('holds anyway', () => { assert.equal(add(2, 0), 2); });"));
    commitAll(repo, 'the fix');
    const idle = gate(repo, '--fails-before', before, 'test/same.mjs');
    assert.equal(idle.status, 1, idle.out);
    assert.match(idle.out, /FAIL {2}fails-before: test\/same\.mjs: passes against/);
    assert.deepEqual(receipts(repo), [], 'a test that does not fail before its fix got a receipt');
    const proved = gate(repo, '--fails-before', before, 'test/fix.mjs');
    assert.equal(proved.status, 0, proved.out);
    const receipt = JSON.parse(readFileSync(join(repo, '.git', 'base-gate', `${treeOf(repo)}.json`), 'utf8'));
    assert.deepEqual([receipt.fails_before.commit, receipt.fails_before.results.map((/** @type {any} */ r) => [r.file, r.ok])], [before, [['test/fix.mjs', true]]]);
    assert.match(gate(repo, '--receipt').out, /fails-before against [0-9a-f]{40} for 1 test file/);
  });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

finish();
