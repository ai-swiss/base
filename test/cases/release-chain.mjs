#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Release-chain tests (`test/cases/release-chain.mjs`): the steps of the workflows run against a stand-in `gh`.","fr":"Tests de la chaîne de publication (`test/cases/release-chain.mjs`): les étapes des workflows exécutées contre un `gh` de substitution."}}
// The release chain and the DCO gate of .github/: what can be proven before a push.
//
// The scripts of the workflow steps are read from the workflow files themselves and run here under bash with the
// options GitHub gives the step (`shell: bash` is `bash --noprofile --norc -eo pipefail`; no shell is `bash -e`), in
// scratch git repositories, with a stand-in `gh` on PATH that keeps a release in a JSON file and logs every call.
// So a case tests the bytes that will run on GitHub, and a change of a step that breaks its promise fails here.
// The tools that audit the workflow files as a whole (actionlint, zizmor) run in `npm run check:rules`.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { GIT_ENV, REPO_ROOT, STEPS_ON_UBUNTU, createSuite, git, requireCommands, useHermeticGit } from '../lib/harness.mjs';
import { shellWord } from '../../scripts/lib/shell.mjs';

const WORKFLOWS = join(REPO_ROOT, '.github', 'workflows');
const CI = join(WORKFLOWS, 'ci.yml');
const RELEASE = join(WORKFLOWS, 'release-assets.yml');
const DEPENDABOT = join(REPO_ROOT, '.github', 'dependabot.yml');

// ---------------------------------------------------------------------------------------------------------------
// Reading a step of a workflow. The workflows are written in one layout (jobs at 2 spaces, steps at 6, step keys at
// 8, env entries and run lines at 10); a step that cannot be found in that layout fails with the file and the name.

function jobLines(text, file, jobId) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l === `  ${jobId}:`);
  assert.ok(start >= 0, `${file} has no job "${jobId}" written at two spaces: test/cases/release-chain.mjs reads that layout`);
  let end = start + 1;
  while (end < lines.length && !/^ {0,2}\S/.test(lines[end])) end++;
  return lines.slice(start + 1, end);
}

function stepsOf(text, file, jobId) {
  const lines = jobLines(text, file, jobId);
  const steps = [];
  let cur = null;
  for (const line of lines) {
    if (/^ {6}- /.test(line)) { cur = []; steps.push(cur); }
    else if (/^ {0,5}\S/.test(line)) cur = null;
    if (cur) cur.push(line.startsWith('      - ') ? `        ${line.slice(8)}` : line);
  }
  return steps.map((block) => parseStep(block));
}

function parseStep(block) {
  const step = { name: null, uses: null, shell: null, env: {}, run: null, text: block.join('\n') };
  for (let i = 0; i < block.length; i++) {
    const m = /^ {8}([\w-]+):\s?(.*)$/.exec(block[i]);
    if (!m) continue;
    const [, key, value] = m;
    if (key === 'name') step.name = value.trim();
    else if (key === 'uses') step.uses = value.trim();
    else if (key === 'shell') step.shell = value.trim();
    else if (key === 'env') {
      for (let j = i + 1; j < block.length && /^ {10}/.test(block[j]); j++) {
        const e = /^ {10}(\w+):\s*(.*)$/.exec(block[j]);
        if (e) step.env[e[1]] = e[2].replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1');
      }
    } else if (key === 'run') {
      if (value.trim() === '|') {
        const body = [];
        for (let j = i + 1; j < block.length && (/^ {10}/.test(block[j]) || block[j].trim() === ''); j++) body.push(block[j].slice(10));
        step.run = body.join('\n').replace(/\n+$/, '\n');
      } else step.run = `${value.trim()}\n`;
    }
  }
  return step;
}

function stepNamed(file, jobId, name) {
  const steps = stepsOf(readFileSync(file, 'utf8'), file, jobId);
  const step = steps.find((s) => s.name === name);
  assert.ok(step, `${file}, job ${jobId}, has no step named "${name}"; its steps are: ${steps.map((s) => s.name ?? s.uses).join(' | ')}`);
  assert.ok(step.run, `${file}, step "${name}", has no run: block`);
  return step;
}

// Runs the script of a step as GitHub would, with the environment given (and nothing of the machine's git config).
function runStep(step, { cwd, env = {}, scratch }) {
  if (process.platform === 'win32') skip(STEPS_ON_UBUNTU);
  const script = join(scratch, `step-${Math.random().toString(36).slice(2)}.sh`);
  writeFileSync(script, step.run);
  const args = step.shell === 'bash' ? ['--noprofile', '--norc', '-eo', 'pipefail', script] : ['-e', script];
  const r = spawnSync('bash', args, { cwd, env: { ...process.env, ...GIT_ENV, ...env }, encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL' });
  if (r.error) throw new Error(`step "${step.name}" could not be run: ${r.error.message}`);
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

// ---------------------------------------------------------------------------------------------------------------
// A stand-in gh. The release lives in state.json (null, or { isDraft, assets: { name: base64 } }); `api` answers the
// lines of state.runs in turn (the last one repeats); every call is appended to calls.jsonl.

const FAKE_GH = String.raw`
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
const argv = process.argv.slice(2);
appendFileSync(process.env.FAKE_GH_LOG, JSON.stringify(argv) + '\n');
const state = JSON.parse(readFileSync(process.env.FAKE_GH_STATE, 'utf8'));
const save = () => writeFileSync(process.env.FAKE_GH_STATE, JSON.stringify(state));
const valued = new Set(['-R', '--json', '--jq', '-p', '-D', '--title', '--notes']);
const pos = []; const flags = {};
for (let i = 0; i < argv.length; i++) {
  if (valued.has(argv[i])) flags[argv[i]] = argv[++i];
  else if (argv[i].startsWith('-')) flags[argv[i]] = true;
  else pos.push(argv[i]);
}
const fail = (msg) => { process.stderr.write(msg + '\n'); process.exit(1); };
if (pos[0] === 'api') {
  if (state.apiError) fail('HTTP 500: Internal Server Error');
  const i = state.apiCalls = (state.apiCalls ?? 0) + 1;
  save();
  const out = state.runs[Math.min(i, state.runs.length) - 1] ?? '';
  process.stdout.write(out ? out + '\n' : '');
  process.exit(0);
}
if (pos[0] !== 'release') fail('fake gh: unknown command ' + argv.join(' '));
const rel = state.release;
switch (pos[1]) {
  case 'view':
    if (state.viewError) fail(state.viewError);
    if (!rel) fail('release not found');
    if (flags['--json'] === 'isDraft') process.stdout.write(String(rel.isDraft) + '\n');
    else if (flags['--json'] === 'assets') process.stdout.write(Object.keys(rel.assets).reverse().map((n) => n + '\n').join(''));
    else fail('fake gh: unknown view ' + argv.join(' '));
    break;
  case 'create':
    if (rel) fail('a release with the same tag name already exists');
    state.release = { isDraft: !!flags['--draft'], assets: {} };
    save();
    break;
  case 'upload': {
    if (!rel) fail('release not found');
    const files = pos.slice(3);
    const taken = files.map((f) => basename(f)).filter((n) => n in rel.assets);
    if (taken.length && !flags['--clobber']) fail('asset under the same name already exists: ' + JSON.stringify(taken));
    for (const f of files) rel.assets[basename(f)] = readFileSync(f).toString('base64');
    save();
    break;
  }
  case 'download': {
    const name = flags['-p'];
    if (!rel || !(name in rel.assets)) fail('no assets to download');
    writeFileSync(join(flags['-D'], name), Buffer.from(rel.assets[name], 'base64'));
    break;
  }
  default: fail('fake gh: unknown release command ' + argv.join(' '));
}
`;

function fakeGh(scratch, state) {
  const dir = mkdtempSync(join(scratch, 'gh-'));
  writeFileSync(join(dir, 'fake-gh.mjs'), FAKE_GH);
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\nexec ${shellWord(process.execPath)} ${shellWord(join(dir, 'fake-gh.mjs'))} "$@"\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ release: null, runs: [], ...state }));
  writeFileSync(join(dir, 'calls.jsonl'), '');
  return {
    env: { PATH: `${dir}:${process.env.PATH}`, FAKE_GH_STATE: join(dir, 'state.json'), FAKE_GH_LOG: join(dir, 'calls.jsonl'), GH_TOKEN: 'test-token', GITHUB_REPOSITORY: 'ai-swiss/base' },
    state: () => JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')),
    calls: () => readFileSync(join(dir, 'calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)),
  };
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const b64 = (buf) => Buffer.from(buf).toString('base64');

// The folder of the four files that the attach step reads, as the step before it leaves it.
/** The texts a release carries beside the programs, read from the tag as NOTICE and LICENSES/. */
const LEGAL = { NOTICE: Buffer.from('notice\n'), 'Apache-2.0.txt': Buffer.from('apache\n'), 'OFL-1.1.txt': Buffer.from('ofl\n'), 'Unicode-3.0.txt': Buffer.from('unicode\n') };

function releaseFolder(scratch) {
  const runnerTemp = mkdtempSync(join(scratch, 'runner-'));
  const dir = join(runnerTemp, 'release');
  mkdirSync(dir);
  const files = { 'base.mjs': Buffer.from('// base\n'), 'base-from-1.mjs': Buffer.from('// from 1\n'), 'base.zip': randomBytes(64), ...LEGAL };
  files.SHA256SUMS = Buffer.from(Object.keys(files).sort().map((n) => `${sha256(files[n])}  ${n}\n`).join(''));
  for (const [n, b] of Object.entries(files)) writeFileSync(join(dir, n), b);
  return { runnerTemp, files };
}

// A repository with main (two commits, the second tagged v9.9.9), a side commit tagged v9.9.8, and origin/main.
function tagRepo(scratch) {
  const repo = mkdtempSync(join(scratch, 'repo-'));
  git(repo, 'init', '-q', '-b', 'main');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  git(repo, 'add', 'a.txt');
  git(repo, 'commit', '-q', '-m', 'first');
  writeFileSync(join(repo, 'a.txt'), 'b\n');
  git(repo, 'commit', '-q', '-am', 'second');
  git(repo, 'tag', '-a', 'v9.9.9', '-m', 'v9.9.9');
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(repo, 'checkout', '-q', '-b', 'side', 'HEAD~1');
  writeFileSync(join(repo, 'a.txt'), 'side\n');
  git(repo, 'commit', '-q', '-am', 'side');
  git(repo, 'tag', '-a', 'v9.9.8', '-m', 'v9.9.8');
  return repo;
}

// A repository for the DCO job: origin/main, then a pull request branch checked out.
function prRepo(scratch, commits) {
  const repo = mkdtempSync(join(scratch, 'pr-'));
  git(repo, 'init', '-q', '-b', 'main');
  writeFileSync(join(repo, 'f.txt'), '0\n');
  git(repo, 'add', 'f.txt');
  git(repo, 'commit', '-q', '-m', 'base');
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(repo, 'checkout', '-q', '-b', 'pr');
  commits.forEach((message, i) => {
    writeFileSync(join(repo, 'f.txt'), `${i + 1}\n`);
    git(repo, 'commit', '-q', '-am', message);
  });
  return repo;
}

// ---------------------------------------------------------------------------------------------------------------

useHermeticGit();
requireCommands([{ cmd: 'git', why: 'the cases build repositories for the tag and DCO checks' }]);
// Windows has neither bash nor sha256sum: there every case that plays a step is skipped (runStep).
const stepPrograms = [{ cmd: 'bash', why: 'the steps of the workflows are bash scripts' }, { cmd: 'sha256sum', args: ['--version'], why: 'the release step computes and checks SHA256SUMS with it, as on the Ubuntu runner' }];
if (process.platform !== 'win32') requireCommands(stepPrograms);

const { test, finish, skip } = createSuite({ summary: 'RELEASE CHAIN', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, allowedSkips: [STEPS_ON_UBUNTU] });
const scratch = mkdtempSync(join(tmpdir(), 'base-b11-'));

try {
  await test('Every action of every workflow is pinned by a commit SHA with its release in a comment, and every checkout keeps no credential', () => {
    for (const file of [CI, RELEASE]) {
      const text = readFileSync(file, 'utf8');
      const uses = [...text.matchAll(/^\s*-?\s*uses:\s*(.*)$/gm)].map((m) => m[1].trim());
      assert.ok(uses.length > 0, `${file} uses no action: this case reads "uses:" lines`);
      for (const u of uses) {
        assert.match(u, /^[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+(\.\d+)*$/, `${basename(file)}: "uses: ${u}" is not pinned as owner/action@<40-hex commit SHA> # v<release>`);
      }
      for (const job of [...text.matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1])) {
        for (const step of stepsOf(text, file, job).filter((s) => s.uses?.startsWith('actions/checkout@'))) {
          assert.match(step.text, /^ {10}persist-credentials: false$/m, `${basename(file)}, job ${job}: the checkout keeps its credential (persist-credentials: false is missing)`);
        }
      }
    }
  });

  await test('GH_TOKEN reaches only the steps that call gh, and neither workflow nor job holds it', () => {
    const text = readFileSync(RELEASE, 'utf8');
    // The workflow and the job, up to the first step, without comments.
    const head = text.slice(0, text.indexOf('\n    steps:\n')).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    assert.doesNotMatch(head, /GH_TOKEN|github\.token|secrets\./, 'release-assets.yml gives a token at the level of the workflow or the job: set GH_TOKEN in the env of each step that calls gh, and nowhere else');
    const steps = stepsOf(text, RELEASE, 'assets');
    const callsGh = (s) => /(^|[\s(;|&])gh\s/m.test(s.run ?? '');
    assert.ok(steps.filter(callsGh).length >= 3, 'release-assets.yml: fewer than three steps call gh; this case expects the CI check, the attach step and the final check');
    for (const s of steps) {
      if (callsGh(s)) assert.equal(s.env.GH_TOKEN, '${{ github.token }}', `release-assets.yml, step "${s.name}" calls gh without GH_TOKEN in its own env`);
      else assert.ok(!('GH_TOKEN' in s.env) && !/github\.token|secrets\./.test(s.text), `release-assets.yml, step "${s.name ?? s.uses}" receives a token and calls no gh`);
    }
    assert.doesNotMatch(readFileSync(CI, 'utf8'), /GH_TOKEN|github\.token|secrets\./, 'ci.yml hands a token to a step: CI reads the repository and needs none');
  });

  await test('DCO fails closed: a base branch or previous head missing from the checkout, or an unknown event, stops the job, never "DCO ok"', () => {
    const step = stepNamed(CI, 'dco', 'Every new commit carries a Signed-off-by trailer of its author');
    const repo = prRepo(scratch, ['change\n\nSigned-off-by: BASE Test <test@base.invalid>']);
    git(repo, 'update-ref', '-d', 'refs/remotes/origin/main');
    const r = runStep(step, { cwd: repo, env: { EVENT_NAME: 'pull_request', BASE_REF: 'main', BEFORE: '', AFTER: '' }, scratch });
    assert.notEqual(r.status, 0, `the DCO step passed on a checkout without origin/main:\n${r.out}`);
    assert.doesNotMatch(r.out, /DCO ok/);
    assert.match(r.out, /fetch-depth: 0/);
    const head = git(repo, 'rev-parse', 'HEAD').trim();
    const gone = runStep(step, { cwd: repo, env: { EVENT_NAME: 'push', BASE_REF: '', BEFORE: 'f'.repeat(40), AFTER: head }, scratch });
    assert.notEqual(gone.status, 0, `the DCO step passed on a push whose previous head is not in the checkout:\n${gone.out}`);
    assert.doesNotMatch(gone.out, /DCO ok/);
    const other = runStep(step, { cwd: repo, env: { EVENT_NAME: 'merge_group', BASE_REF: '', BEFORE: '', AFTER: head }, scratch });
    assert.notEqual(other.status, 0, `the DCO step passed on an event it does not know:\n${other.out}`);
    assert.equal(step.shell, 'bash', 'ci.yml, DCO step: declare shell: bash so the script runs with -e and pipefail');
  });

  await test('DCO: an unsigned commit fails and is named, a signed range passes, an empty range fails', () => {
    const step = stepNamed(CI, 'dco', 'Every new commit carries a Signed-off-by trailer of its author');
    const signed = 'signed change\n\nSigned-off-by: BASE Test <test@base.invalid>';
    const ok = runStep(step, { cwd: prRepo(scratch, [signed, signed]), env: { EVENT_NAME: 'pull_request', BASE_REF: 'main', BEFORE: '', AFTER: '' }, scratch });
    assert.equal(ok.status, 0, ok.out);
    assert.match(ok.out, /DCO ok: the 2 non-merge commits in refs\/remotes\/origin\/main\.\.HEAD are signed off/);
    const bad = runStep(step, { cwd: prRepo(scratch, [signed, 'unsigned change']), env: { EVENT_NAME: 'pull_request', BASE_REF: 'main', BEFORE: '', AFTER: '' }, scratch });
    assert.equal(bad.status, 1, bad.out);
    assert.match(bad.out, /unsigned change/);
    assert.equal(bad.out.match(/^ {2}[0-9a-f]{7,} /gm)?.length, 1, `only the unsigned commit is listed:\n${bad.out}`);
    const empty = runStep(step, { cwd: prRepo(scratch, []), env: { EVENT_NAME: 'pull_request', BASE_REF: 'main', BEFORE: '', AFTER: '' }, scratch });
    assert.notEqual(empty.status, 0, `the DCO step passed on a range with no commit:\n${empty.out}`);
    assert.doesNotMatch(empty.out, /DCO ok/);
  });

  await test('Release: the tag must name a commit of main, and the input must be a release tag', () => {
    const step = stepNamed(RELEASE, 'assets', 'The tag names a commit of main');
    const repo = tagRepo(scratch);
    git(repo, 'checkout', '-q', '--detach', 'v9.9.9');
    const onMain = runStep(step, { cwd: repo, env: { TAG: 'v9.9.9' }, scratch });
    assert.equal(onMain.status, 0, onMain.out);
    git(repo, 'checkout', '-q', '--detach', 'v9.9.8');
    const offMain = runStep(step, { cwd: repo, env: { TAG: 'v9.9.8' }, scratch });
    assert.equal(offMain.status, 1, offMain.out);
    assert.match(offMain.out, /not a commit of main/);
    git(repo, 'checkout', '-q', 'main');
    assert.equal(runStep(step, { cwd: repo, env: { TAG: 'main' }, scratch }).status, 1, 'a branch name given as input passed');
    assert.equal(runStep(step, { cwd: repo, env: { TAG: 'v1.0.0' }, scratch }).status, 1, 'a tag that does not exist passed');
    git(repo, 'checkout', '-q', '--detach', 'v9.9.9');
    git(repo, 'update-ref', '-d', 'refs/remotes/origin/main');
    const noMain = runStep(step, { cwd: repo, env: { TAG: 'v9.9.9' }, scratch });
    assert.equal(noMain.status, 1, noMain.out);
    assert.match(noMain.out, /fetch-depth: 0/);
  });

  await test('Release: the CI workflow must have passed on the tagged commit, waited for while it runs', () => {
    const step = stepNamed(RELEASE, 'assets', 'The CI workflow passed on the tagged commit');
    assert.match(step.run, /actions\/workflows\/ci\.yml\/runs\?head_sha=\$\{sha\}&event=push&branch=main/, 'the step no longer reads the runs of ci.yml pushed to main for the tagged commit');
    assert.ok(existsSync(CI) && /^ {2}push:\n {4}branches: \[main\]$/m.test(readFileSync(CI, 'utf8')), 'ci.yml no longer runs on a push to main, so the release check would wait for a run that never comes');
    const repo = tagRepo(scratch);
    const run = (state, wait = '0', start = '600') => {
      const gh = fakeGh(scratch, state);
      const r = runStep(step, { cwd: repo, env: { ...gh.env, TAG: 'v9.9.9', CI_WAIT_SECONDS: wait, CI_START_SECONDS: start, CI_POLL_SECONDS: '0' }, scratch });
      return { ...r, apiCalls: gh.state().apiCalls ?? 0 };
    };
    const green = run({ runs: ['completed success'] });
    assert.equal(green.status, 0, green.out);
    const rerun = run({ runs: ['completed failure\ncompleted success'] });
    assert.equal(rerun.status, 0, rerun.out);
    const waited = run({ runs: ['in_progress none', 'queued none', 'completed success'] }, '600');
    assert.equal(waited.status, 0, waited.out);
    assert.equal(waited.apiCalls, 3);
    const red = run({ runs: ['completed failure'] }, '600');
    assert.equal(red.status, 1, red.out);
    assert.match(red.out, /ended without success/);
    const none = run({ runs: [''] });
    assert.equal(none.status, 1, none.out);
    assert.match(none.out, /No successful run of the CI workflow/);
    const neverStarted = run({ runs: [''] }, '600', '0');
    assert.equal(neverStarted.status, 1, neverStarted.out);
    assert.match(neverStarted.out, /No run of the CI workflow has started/);
    const slowStart = run({ runs: ['', '', 'completed success'] }, '600', '600');
    assert.equal(slowStart.status, 0, slowStart.out);
    const broken = run({ apiError: true, runs: ['completed success'] });
    assert.equal(broken.status, 1, broken.out);
    assert.match(broken.out, /could not be read/);
  });

  await test('Release: SHA256SUMS of the release is the committed one plus a line for base.zip, checked against the eight files', () => {
    const step = stepNamed(RELEASE, 'assets', 'The eight files and their checksums in one folder');
    const work = mkdtempSync(join(scratch, 'sums-'));
    const runnerTemp = mkdtempSync(join(scratch, 'runner-'));
    mkdirSync(join(work, 'dist'));
    const prog = { 'base-from-1.mjs': Buffer.from('// from 1\n'), 'base.mjs': Buffer.from('// base\n') };
    for (const [n, b] of Object.entries(prog)) writeFileSync(join(work, 'dist', n), b);
    writeFileSync(join(work, 'dist', 'SHA256SUMS'), Object.entries(prog).map(([n, b]) => `${sha256(b)}  ${n}\n`).join(''));
    mkdirSync(join(work, 'LICENSES'));
    for (const [n, b] of Object.entries(LEGAL)) writeFileSync(join(work, n === 'NOTICE' ? '' : 'LICENSES', n), b);
    const zip = randomBytes(128);
    writeFileSync(join(runnerTemp, 'base.zip'), zip);
    const r = runStep(step, { cwd: work, env: { RUNNER_TEMP: runnerTemp }, scratch });
    assert.equal(r.status, 0, r.out);
    const sums = readFileSync(join(runnerTemp, 'release', 'SHA256SUMS'), 'utf8');
    assert.equal(sums, [...Object.entries(prog), ['base.zip', zip], ...Object.entries(LEGAL)].map(([n, b]) => `${sha256(b)}  ${n}\n`).join(''));
    const runnerTemp2 = mkdtempSync(join(scratch, 'runner-'));
    writeFileSync(join(runnerTemp2, 'base.zip'), zip);
    writeFileSync(join(work, 'dist', 'base.mjs'), '// changed after the build\n');
    assert.notEqual(runStep(step, { cwd: work, env: { RUNNER_TEMP: runnerTemp2 }, scratch }).status, 0, 'a program that does not match dist/SHA256SUMS passed the check of the release folder');
  });

  await test('Release: a new tag gets a draft with the eight files, and a draft is completed with --clobber', () => {
    const step = stepNamed(RELEASE, 'assets', 'Attach the eight files without changing a published file');
    const { runnerTemp, files } = releaseFolder(scratch);
    const gh = fakeGh(scratch, {});
    const r = runStep(step, { cwd: scratch, env: { ...gh.env, TAG: 'v9.9.9', RUNNER_TEMP: runnerTemp }, scratch });
    assert.equal(r.status, 0, r.out);
    const rel = gh.state().release;
    assert.equal(rel.isDraft, true);
    assert.deepEqual(Object.keys(rel.assets).sort(), Object.keys(files).sort());
    for (const [n, b] of Object.entries(files)) assert.equal(rel.assets[n], b64(b), `${n} attached with other bytes`);
    const draft = fakeGh(scratch, { release: { isDraft: true, assets: { 'base.mjs': b64('old') } } });
    const d = runStep(step, { cwd: scratch, env: { ...draft.env, TAG: 'v9.9.9', RUNNER_TEMP: runnerTemp }, scratch });
    assert.equal(d.status, 0, d.out);
    assert.equal(draft.state().release.assets['base.mjs'], b64(files['base.mjs']), 'the file of the draft was not replaced');
    assert.ok(!draft.calls().some((c) => c[1] === 'create'), 'a release was created although a draft existed');
  });

  await test('Release: a published file is never replaced; missing files are attached without --clobber; a differing file stops the run', () => {
    const step = stepNamed(RELEASE, 'assets', 'Attach the eight files without changing a published file');
    const { runnerTemp, files } = releaseFolder(scratch);
    const env = (gh) => ({ ...gh.env, TAG: 'v9.9.9', RUNNER_TEMP: runnerTemp });
    const all = Object.fromEntries(Object.entries(files).map(([n, b]) => [n, b64(b)]));
    const uploads = (gh) => gh.calls().filter((c) => c[1] === 'upload');

    const complete = fakeGh(scratch, { release: { isDraft: false, assets: { ...all } } });
    const c = runStep(step, { cwd: scratch, env: env(complete), scratch });
    assert.equal(c.status, 0, c.out);
    assert.equal(uploads(complete).length, 0, 'files were uploaded to a published release that held all eight, identical');

    const { 'base.zip': _zip, ...withoutZip } = all;
    const lacking = fakeGh(scratch, { release: { isDraft: false, assets: withoutZip } });
    const l = runStep(step, { cwd: scratch, env: env(lacking), scratch });
    assert.equal(l.status, 0, l.out);
    assert.equal(uploads(lacking).length, 1);
    const call = uploads(lacking)[0];
    assert.ok(!call.includes('--clobber'), `a published release was written with --clobber: ${JSON.stringify(call)}`);
    assert.deepEqual(call.filter((a) => a.startsWith('/')).map((a) => basename(a)), ['base.zip']);
    assert.equal(lacking.state().release.assets['base.zip'], all['base.zip']);

    const { SHA256SUMS: _sums, ...rest } = all;
    const differs = fakeGh(scratch, { release: { isDraft: false, assets: { ...rest, 'base.zip': b64('other bytes') } } });
    const d = runStep(step, { cwd: scratch, env: env(differs), scratch });
    assert.equal(d.status, 1, d.out);
    assert.match(d.out, /holds base\.zip with other bytes/);
    assert.equal(uploads(differs).length, 0, 'a file was attached although a published file differs');
    assert.equal(differs.state().release.assets['base.zip'], b64('other bytes'), 'the published base.zip was replaced');
  });

  await test('Release: an error reading the release that is not "release not found" stops the run before anything is created', () => {
    const step = stepNamed(RELEASE, 'assets', 'Attach the eight files without changing a published file');
    const { runnerTemp } = releaseFolder(scratch);
    const gh = fakeGh(scratch, { viewError: 'HTTP 502: Bad Gateway (https://api.github.com/repos/ai-swiss/base/releases)' });
    const r = runStep(step, { cwd: scratch, env: { ...gh.env, TAG: 'v9.9.9', RUNNER_TEMP: runnerTemp }, scratch });
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /could not be read/);
    assert.ok(!gh.calls().some((c) => c[1] === 'create' || c[1] === 'upload'), `a release was written after a read error: ${JSON.stringify(gh.calls())}`);
  });

  await test('Release: the final check compares the names sorted in the C locale, whatever the locale', () => {
    const step = stepNamed(RELEASE, 'assets', 'The release holds its eight files');
    const assets = { 'base.zip': '', 'base.mjs': '', SHA256SUMS: '', 'base-from-1.mjs': '', NOTICE: '', 'Apache-2.0.txt': '', 'OFL-1.1.txt': '', 'Unicode-3.0.txt': '' };
    for (const locale of ['C', 'en_US.UTF-8']) {
      const gh = fakeGh(scratch, { release: { isDraft: true, assets } });
      const r = runStep(step, { cwd: scratch, env: { ...gh.env, TAG: 'v9.9.9', LC_ALL: locale, LANG: locale }, scratch });
      assert.equal(r.status, 0, `under LC_ALL=${locale}: ${r.out}`);
    }
    const { 'base.zip': _z, ...withoutZip } = assets;
    const gh = fakeGh(scratch, { release: { isDraft: true, assets: withoutZip } });
    assert.equal(runStep(step, { cwd: scratch, env: { ...gh.env, TAG: 'v9.9.9' }, scratch }).status, 1, 'a release that lacks base.zip passed the final check');
    assert.match(step.run, /LC_ALL=C sort/, 'the final check sorts in the locale of the runner: use LC_ALL=C sort');
  });

  await test('Dependabot watches the actions and the npm test tools, with a cooldown, and says there is no runtime dependency', () => {
    const text = readFileSync(DEPENDABOT, 'utf8');
    for (const eco of ['github-actions', 'npm']) {
      const entry = new RegExp(`^ {2}- package-ecosystem: ${eco}\\n((?: {4}.*\\n)+)`, 'm').exec(text);
      assert.ok(entry, `.github/dependabot.yml does not watch ${eco}`);
      assert.match(entry[1], /^ {4}cooldown:\n {6}default-days: \d+$/m, `.github/dependabot.yml, ${eco}: no cooldown`);
      assert.doesNotMatch(entry[1], /^ {4}allow:/m, `.github/dependabot.yml, ${eco}: an allow list leaves some dependencies without updates`);
    }
    assert.doesNotMatch(text, /no npm dependency/i, '.github/dependabot.yml still says BASE has no npm dependency (package.json declares devDependencies)');
    assert.match(text, /no runtime dependency/);
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
    assert.ok(!pkg.dependencies || Object.keys(pkg.dependencies).length === 0, 'package.json declares a runtime dependency: the comment of .github/dependabot.yml says there is none');
  });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

finish();
