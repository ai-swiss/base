#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"GitHub file tests (`test/cases/ci-github-files.mjs`): every job has a time limit, the secret scan fails closed, secret files are ignored, the issue forms.","fr":"Tests des fichiers GitHub (`test/cases/ci-github-files.mjs`): chaque job a une limite de temps, l'analyse des secrets échoue en cas de doute, les fichiers de secrets sont ignorés, les formulaires de signalement."}}
// What .github/ and .gitignore promise beside the release chain (test/cases/release-chain.mjs): every job of a
// workflow has a time limit and `npm run check:rules` names a job without one; the secret scan of the rules job
// stops when it cannot list the commits; git ignores the usual secret files; the bug form has room for the expected
// behaviour, and the private report link gives the address that SECURITY.md gives.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';

import { jobsWithoutTimeout } from '../../scripts/workflow-jobs.mjs';
import { withdrawnOptions } from '../../scripts/withdrawn-options.mjs';
import { GIT_ENV, REPO_ROOT, STEPS_ON_UBUNTU, createSuite, git, requireCommands, useHermeticGit } from '../lib/harness.mjs';

const CI = join(REPO_ROOT, '.github', 'workflows', 'ci.yml');
const ISSUE_FORMS = join(REPO_ROOT, '.github', 'ISSUE_TEMPLATE');

// `timed` has its limit, `called` runs a reusable workflow (which takes no limit), `hung` has none: the line in its
// run block is text of the script, not a key of the job.
const PLANTED = [
  'name: Planted', 'on: push', '# a comment', 'jobs:',
  '  timed:', '    runs-on: ubuntu-latest', '    timeout-minutes: 5', '    steps:', '      - run: echo ok',
  '  called:', '    uses: ./.github/workflows/other.yml',
  '', '  hung:', '    runs-on: ubuntu-latest', '    steps:', '      - run: |', '          timeout-minutes: 3', '',
].join('\n');

/** The script of the step of ci.yml with this name, as its `run: |` block holds it. @param {string} name */
function ciStepScript(name) {
  const lines = readFileSync(CI, 'utf8').split('\n');
  const at = lines.findIndex((l) => l.trim() === `- name: ${name}`);
  assert.ok(at >= 0, `.github/workflows/ci.yml has no step named "${name}"`);
  const next = lines.findIndex((l, i) => i > at && /^\s*- /.test(l));
  const run = lines.findIndex((l, i) => i > at && (next < 0 || i < next) && /^\s+run: \|\s*$/.test(l));
  assert.ok(run > at, `.github/workflows/ci.yml, step "${name}": no "run: |" block`);
  const depth = lines[run].search(/\S/) + 2;
  const body = lines.slice(run + 1);
  const stop = body.findIndex((l) => l.trim() !== '' && l.search(/\S/) < depth);
  return body.slice(0, stop < 0 ? body.length : stop).map((l) => l.slice(depth)).join('\n');
}

/** The values of runs-on of a job, its matrix included. @param {any} job @returns {string[]} */
function osesOf(job) {
  const runsOn = String(job['runs-on'] ?? '');
  if (!runsOn.includes('matrix.os')) return [runsOn];
  return [...(job.strategy?.matrix?.os ?? []), ...(job.strategy?.matrix?.include ?? []).map((/** @type {any} */ e) => e.os)];
}

/**
 * The command words and options 2.0 withdrew: the rows of suite-interface/ whose column withdrawn-in is filled, and the
 * CP6 words of MIGRATION annex A.2 that leave with their own lots (their rows are still in force while Studio calls
 * them through the server).
 */
function withdrawnWords() {
  const rows = (/** @type {string} */ f) => readFileSync(join(REPO_ROOT, 'suite-interface', f), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => l.split('\t'));
  const words = new Set(['apply', 'impact', 'packages', 'data', 'help']);
  for (const r of rows('operations.tsv')) if (r.at(-1) !== '') words.add(r[0]);
  const options = new Set(['check --report', ...withdrawnOptions(REPO_ROOT).map(([op, opt]) => `${op} ${opt}`)]);
  return { words, options };
}

/**
 * Every call of the program in a step's script: `base <word>` or `node dist/base.mjs <word>`, after its global options,
 * with the options written after the word on the same line.
 * @param {string} script
 */
function programCalls(script) {
  return script.split('\n').flatMap((line) => line.split(/[;&|()]+/).map((part) => callIn(part.trim().split(/\s+/)))
    .filter((c) => c !== null).map((c) => ({ line: line.trim(), ...c })));
}

const GLOBAL_WITH_VALUE = new Set(['-C', '--config', '--lang', '--state']);

/**
 * The call of the program in the words of one command, or null: the word after `base` (or `dist/base.mjs`) and its
 * global options, and the options after that word.
 * @param {string[]} words
 */
function callIn(words) {
  const at = words.findIndex((w) => w === 'base' || w.endsWith('dist/base.mjs'));
  if (at < 0) return null;
  let i = at + 1;
  while (i < words.length && (GLOBAL_WITH_VALUE.has(words[i]) || words[i] === '--json')) i += words[i] === '--json' ? 1 : 2;
  if (i >= words.length || !/^[a-z][a-z-]*$/.test(words[i])) return null;
  return { word: words[i], options: words.slice(i + 1).filter((w) => /^--[a-z][a-z-]*$/.test(w)) };
}

const WINDOWS = process.platform === 'win32';

useHermeticGit();
/** @type {Array<{ cmd: string, why: string }>} */
const needed = [{ cmd: 'git', why: 'the cases ask git which files it ignores and build scratch repositories' }];
if (!WINDOWS) needed.push({ cmd: '/bin/bash', why: 'the steps of the workflows are bash scripts' });
requireCommands(needed);
const { test, finish, skip } = createSuite({
  summary: 'CI GITHUB FILES', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, allowedSkips: [STEPS_ON_UBUNTU],
});
const scratch = mkdtempSync(join(tmpdir(), 'base-swci-'));

// A relative specifier after `from` or in `await import(`; one inside a quoted command (`node -e "import('./x')"`) is no import.
const IMPORTS = [/\bfrom *['"](\.\.?\/[^'"]+)['"]/g, /\bawait import\(['"](\.\.?\/[^'"]+)['"]\)/g];
/** The modules a module imports by relative specifiers, itself included, transitively, as paths of the repository. @param {string} entry */
function importClosure(entry) {
  const seen = new Set();
  const todo = [entry];
  while (todo.length > 0) {
    const rel = /** @type {string} */ (todo.pop());
    if (seen.has(rel)) continue;
    seen.add(rel);
    const text = readFileSync(join(REPO_ROOT, rel), 'utf8');
    for (const m of IMPORTS.flatMap((re) => [...text.matchAll(re)])) todo.push(relative(REPO_ROOT, resolve(REPO_ROOT, dirname(rel), m[1])).split(sep).join('/'));
  }
  return [...seen].sort();
}

try {
  await test('the job reader finds the jobs without timeout-minutes and refuses a layout it cannot read', () => {
    assert.deepEqual(jobsWithoutTimeout(PLANTED), ['hung']);
    assert.throws(() => jobsWithoutTimeout('on: push\njobs: { flow: { runs-on: ubuntu-latest } }\n'), /no line "jobs:" on its own/);
    assert.throws(() => jobsWithoutTimeout('on: push\njobs:\n'), /no job under "jobs:"/);
    assert.throws(() => jobsWithoutTimeout('jobs:\n  a: { runs-on: x }\n'), /"a: \{ runs-on: x \}" is not a job id on its own line/);
    assert.throws(() => jobsWithoutTimeout('jobs:\n    a:\n      runs-on: x\n  b:\n    runs-on: x\n'), /"b:" is not a job id/);
  });

  await test('every job of every workflow has timeout-minutes, and check:rules names a job without one', () => {
    const work = mkdtempSync(join(scratch, 'rules-'));
    // check-rules and every module it imports, found from its imports rather than listed, and the data they read by name.
    for (const p of ['scripts', ...importClosure('scripts/check-rules.mjs'), 'data', 'rules/purged-names.tsv', 'rules/tools.json', '.github/workflows']) {
      cpSync(join(REPO_ROOT, p), join(work, p), { recursive: true });
    }
    writeFileSync(join(work, 'rules', 'ceilings.json'), JSON.stringify({ checks: { 'workflow-timeout': {} }, exceptions: [] }));
    git(work, 'init', '-q');
    const check = () => {
      const r = spawnSync(process.execPath, [join(work, 'scripts', 'check-rules.mjs'), '--only', 'workflow-timeout'], { cwd: work, encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL' });
      if (r.error) throw r.error;
      return { status: r.status, out: `${r.stdout}${r.stderr}` };
    };
    const clean = check();
    assert.equal(clean.status, 0, `a job of .github/workflows has no timeout-minutes (or the check could not run):\n${clean.out}`);
    const planted = join(work, '.github', 'workflows', 'planted.yml');
    writeFileSync(planted, PLANTED);
    const hung = check();
    assert.equal(hung.status, 1, hung.out);
    assert.match(hung.out, /workflow-timeout: \.github\/workflows\/planted\.yml has 1, ceiling 0 .*See them: the jobs hung of \.github\/workflows\/planted\.yml/);
    writeFileSync(planted, 'name: Planted\non: push\njobs: { flow: { runs-on: ubuntu-latest } }\n');
    const flow = check();
    assert.equal(flow.status, 2, `a workflow the check cannot read must stop the run, never count 0:\n${flow.out}`);
    assert.match(flow.out, /check-rules: \.github\/workflows\/planted\.yml: no line "jobs:" on its own\. .*rewrite the file/);
  });

  await test('the secret scan of the rules job stops when the base branch is missing from the checkout', () => {
    const repo = mkdtempSync(join(scratch, 'pr-'));
    git(repo, 'init', '-q', '-b', 'pr');
    writeFileSync(join(repo, 'f.txt'), 'change\n');
    git(repo, 'add', 'f.txt');
    git(repo, 'commit', '-q', '-m', 'change');
    const script = join(scratch, 'secret-scan.sh');
    writeFileSync(script, ciStepScript('No secret in the commits of the pull request'));
    if (WINDOWS) skip(STEPS_ON_UBUNTU);
    // The step declares `shell: bash`, which GitHub runs as below; go and gitleaks must not be reached.
    const r = spawnSync('/bin/bash', ['--noprofile', '--norc', '-eo', 'pipefail', script], { cwd: repo, env: { ...process.env, ...GIT_ENV, BASE_REF: 'main' }, encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL' });
    assert.equal(r.status, 1, `the secret scan did not stop on a checkout without origin/main:\n${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /::error::gitleaks: the base branch refs\/remotes\/origin\/main is not in the checkout.*fetch-depth: 0/);
  });

  await test('a pull request to main runs test:core and test:conformance on ubuntu-latest and on windows-latest, each step with its own time limit', () => {
    const ci = parseYaml(readFileSync(CI, 'utf8'));
    assert.deepEqual(ci.on?.pull_request?.branches, ['main'], 'ci.yml does not run on a pull request to main');
    for (const os of ['ubuntu-latest', 'windows-latest']) {
      for (const command of ['npm run test:core', 'npm run test:conformance']) {
        const found = Object.entries(ci.jobs).filter(([, job]) => osesOf(job).includes(os)).flatMap(([id, job]) => job.steps
          .filter((/** @type {any} */ s) => typeof s.run === 'string' && s.run.trim() === command).map((/** @type {any} */ s) => ({ id, job, step: s })));
        assert.ok(found.length > 0, `.github/workflows/ci.yml: no job on ${os} runs "${command}"`);
        for (const { id, job, step } of found) {
          assert.ok(Number.isInteger(step['timeout-minutes']), `.github/workflows/ci.yml, job ${id}: the step "${command}" has no timeout-minutes of its own, so a hang is named by the job only`);
          assert.ok(step['timeout-minutes'] < job['timeout-minutes'], `.github/workflows/ci.yml, job ${id}: the step "${command}" may run as long as its job (${step['timeout-minutes']} >= ${job['timeout-minutes']})`);
        }
      }
    }
  });

  await test('the Windows job gives the suites a temporary folder whose path has no short 8.3 name', () => {
    // The runner's TEMP is C:\Users\RUNNER~1\AppData\Local\Temp: a case that compares a path built from os.tmpdir()
    // with the real path the program prints would see two spellings of one folder. GitHub gives the runner context to a
    // step and not to the env of a job, so the variables are set on each suite step.
    const ci = parseYaml(readFileSync(CI, 'utf8'));
    const jobs = Object.entries(ci.jobs).filter(([, job]) => osesOf(job).includes('windows-latest'));
    assert.ok(jobs.length > 0, '.github/workflows/ci.yml has no job on windows-latest');
    for (const [id, job] of jobs) {
      assert.ok(!JSON.stringify(job.env ?? {}).includes('runner.'), `.github/workflows/ci.yml, job ${id}: the env of a job cannot read the runner context`);
      const suites = job.steps.filter((/** @type {any} */ s) => /^npm run test:/.test(String(s.run ?? '').trim()));
      assert.ok(suites.length > 0, `.github/workflows/ci.yml, job ${id}: no step runs a suite`);
      for (const s of suites) {
        for (const name of ['TEMP', 'TMP']) assert.equal(s.env?.[name], '${{ runner.temp }}', `.github/workflows/ci.yml, job ${id}, step "${s.name}": env ${name} is not \${{ runner.temp }}`);
      }
    }
  });

  await test('the weekly workflow runs the release tests of the layer under consent: the model checker at its bounds and a keep on exFAT', () => {
    const weekly = parseYaml(readFileSync(join(REPO_ROOT, '.github', 'workflows', 't12.yml'), 'utf8'));
    assert.ok(weekly.on?.schedule?.length > 0 && 'workflow_dispatch' in weekly.on, '.github/workflows/t12.yml runs no longer every week or by hand');
    const steps = Object.values(weekly.jobs).flatMap((/** @type {any} */ job) => job.steps.map((/** @type {any} */ s) => ({ job, s })));
    for (const command of [/^node test\/consent\/release\.mjs --log /, /^node test\/consent\/volume-exfat\.mjs$/]) {
      const found = steps.find(({ s }) => command.test(String(s.run ?? '').trim()));
      assert.ok(found, `.github/workflows/t12.yml has no step that runs ${command.source}`);
      assert.ok(Number.isInteger(found.s['timeout-minutes']), `.github/workflows/t12.yml: the step "${found.s.name}" has no timeout-minutes of its own`);
      assert.ok(String(found.job['runs-on']).startsWith('ubuntu-'), 'the exFAT test mounts a loop device with sudo: it runs on an Ubuntu runner');
    }
    const exfat = steps.find(({ s }) => /exfatprogs/.test(String(s.run ?? '')));
    assert.ok(exfat, '.github/workflows/t12.yml does not install exfatprogs, which volume-exfat.mjs needs on Linux (mkfs.exfat)');
  });

  await test('no step of a workflow calls a command word or an option that 2.0 withdrew', () => {
    const withdrawn = withdrawnWords();
    // The reader sees the calls it must judge, so that a pass is no reader that sees nothing.
    assert.deepEqual(programCalls('npm ci && node dist/base.mjs -C "$F" --json impact --from rev:HEAD').map((c) => [c.word, c.options]), [['impact', ['--from']]]);
    assert.deepEqual(programCalls('  base check --report out.json; echo done').map((c) => [c.word, c.options]), [['check', ['--report']]]);
    assert.ok(withdrawn.words.has('apply') && withdrawn.options.has('check --report') && withdrawn.options.has('run --allow-effect'), [...withdrawn.options].join(', '));
    const dir = join(REPO_ROOT, '.github', 'workflows');
    const calls = readdirSync(dir).filter((f) => f.endsWith('.yml')).flatMap((f) => Object.entries(parseYaml(readFileSync(join(dir, f), 'utf8')).jobs)
      .flatMap(([id, job]) => (job.steps ?? []).filter((/** @type {any} */ s) => typeof s.run === 'string').flatMap((/** @type {any} */ s) => programCalls(s.run).map((c) => ({ where: `${f}, job ${id}`, ...c })))));
    for (const c of calls) {
      assert.ok(!withdrawn.words.has(c.word), `${c.where}: \`${c.line}\` calls the word ${c.word}, withdrawn in 2.0 (MIGRATION annex A.2)`);
      for (const o of c.options) assert.ok(!withdrawn.options.has(`${c.word} ${o}`), `${c.where}: \`${c.line}\` gives ${c.word} ${o}, withdrawn in 2.0`);
    }
  });

  await test('git ignores the usual secret files, and still sees .env.example', () => {
    const secrets = ['.env', '.env.local', '.env.production', 'x.key', 'contrib/y.key', 'x.pem', '.npmrc'];
    // One line per path, "<source>:<line>:<pattern>\t<path>"; the pattern is empty when no line matches and starts
    // with "!" when a negation keeps the path.
    const out = git(REPO_ROOT, 'check-ignore', '--no-index', '--verbose', '--non-matching', ...secrets, '.env.example');
    const pattern = new Map(out.split('\n').filter(Boolean).map((l) => [l.slice(l.indexOf('\t') + 1), l.slice(0, l.indexOf('\t')).split(':').slice(2).join(':')]));
    const ignored = (/** @type {string} */ path) => Boolean(pattern.get(path)) && !pattern.get(path)?.startsWith('!');
    for (const p of secrets) assert.ok(ignored(p), `.gitignore does not ignore ${p}: git add -A would commit a secret`);
    assert.ok(pattern.has('.env.example') && !ignored('.env.example'), '.gitignore ignores .env.example, the file that lists the variables without their values');
  });

  await test('the bug form has room for the expected behaviour, and the private report link gives the address of SECURITY.md', () => {
    const bug = readFileSync(join(ISSUE_FORMS, 'bug_report.yml'), 'utf8');
    assert.match(bug, /^ {2}- type: textarea\n {4}id: expected$/m, '.github/ISSUE_TEMPLATE/bug_report.yml: "Expected behaviour" is not a textarea like the other narrative fields');
    const mail = /`(security@[^`\s]+)`/.exec(readFileSync(join(REPO_ROOT, 'SECURITY.md'), 'utf8'))?.[1];
    assert.ok(mail, 'SECURITY.md names no security@ address in backticks; this case compares it with the issue chooser');
    const entry = /^ {2}- name: Report a vulnerability.*\n((?: {4}.*\n?)+)/m.exec(readFileSync(join(ISSUE_FORMS, 'config.yml'), 'utf8'));
    assert.ok(entry, '.github/ISSUE_TEMPLATE/config.yml has no contact link "Report a vulnerability"');
    assert.ok(entry[1].includes(mail), `.github/ISSUE_TEMPLATE/config.yml: the private report link does not give ${mail}, as SECURITY.md does`);
  });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

finish();
