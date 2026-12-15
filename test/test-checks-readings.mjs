#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Readings tests (`test/test-checks-readings.mjs`): the watch and its readings, the git matrix and its wrapper.","fr":"Tests des relevés (`test/test-checks-readings.mjs`): la veille et ses relevés, la matrice git et son enveloppe."}}
// The watch and the git matrix fail when they should. The watch selects the checks by what they require, appends one
// reading per check it records, raises an alarm where a verdict changed in the same environment, and reads a check
// that could not run as void. A play of the git matrix passes only on the version asked; a docker call or a fetch that
// fails, reaches its limit or is cut decides its version alone; the matrix stops with the process that started it, and
// test/git-matrix.mjs gives its verdict, its budget and its work folder.
//
//   node test/test-checks-readings.mjs

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { indexChecks, loadInputs } from '../scripts/build-checks.mjs';
import { ROW_READINGS, buildReadings, readTexts } from '../scripts/build-readings.mjs';
import { exitOf, judgePlay, play as playVersion } from '../scripts/git-matrix/matrix.mjs';
import { parseArgs, play as playChecks, select } from './checks.mjs';
import { appendReadings, hereEnvironment } from './lib/watch.mjs';
import { REPO_ROOT, createSuite, runNode } from './lib/harness.mjs';
import { shellWord } from '../scripts/lib/shell.mjs';

const { test, finish } = createSuite({ summary: 'CHECKS READINGS SUMMARY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

const work = mkdtempSync(join(tmpdir(), 'base-checks-readings-'));
const inputs = await loadInputs(REPO_ROOT);
const node = (/** @type {string} */ rel, /** @type {string[]} */ args, /** @type {any} */ opts = {}) => runNode(join(REPO_ROOT, rel), args, { cwd: REPO_ROOT, ...opts });

/**
 * test/git-matrix.mjs in a tree of its own, whose scripts/git-matrix/matrix.mjs ends as FAKE_MATRIX says (pass, fail,
 * cannot, undecided, signal) or hangs with a call of its own; its temporary folder is `temp`.
 * @param {string} name
 */
function fakeMatrix(name) {
  const root = join(work, `git-matrix-${name}`);
  const [seen, temp] = [join(root, 'seen'), join(root, 'temp')];
  for (const dir of ['test', 'scripts/git-matrix', 'scripts/lib', 'seen', 'temp']) mkdirSync(join(root, dir), { recursive: true });
  for (const f of ['test/git-matrix.mjs', 'scripts/lib/private-home.mjs']) copyFileSync(join(REPO_ROOT, f), join(root, f));
  writeFileSync(join(root, 'scripts', 'git-matrix', 'matrix.mjs'), [
    "import { spawn } from 'node:child_process';",
    "import { writeFileSync } from 'node:fs';",
    "import { join } from 'node:path';",
    'const seen = process.env.FAKE_SEEN; const mode = process.env.FAKE_MATRIX;',
    "const work = process.argv[process.argv.indexOf('--work') + 1];",
    "writeFileSync(join(seen, 'args.json'), JSON.stringify(process.argv.slice(2)));",
    "writeFileSync(join(work, '2.39.5.json'), '{}');",
    "if (mode === 'signal') process.kill(process.pid, 'SIGKILL');",
    "if (mode === 'hang') {",
    "  const docker = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });",
    "  writeFileSync(join(seen, 'docker.pid'), String(docker.pid));",
    "  console.log('ready');",
    '  setInterval(() => {}, 1000);',
    '} else process.exit({ pass: 0, fail: 1, cannot: 2, undecided: 3 }[mode]);',
  ].join('\n'));
  return {
    wrapper: join(root, 'test', 'git-matrix.mjs'),
    seen,
    env: (/** @type {string} */ mode) => ({ FAKE_MATRIX: mode, FAKE_SEEN: seen, TMPDIR: temp, TEMP: temp, TMP: temp, BASE_CHECK_LIMIT_MS: '600000' }),
    left: () => readdirSync(temp).filter((f) => f.startsWith('base-git-matrix-')),
  };
}

try {
  await test('the watch selects the checks by what they require, and --readings appends one reading per check it records, with an alarm where the verdict changed in the same environment', () => {
    const index = indexChecks(inputs);
    const pick = (/** @type {string[]} */ argv) => /** @type {{ checks: any[], refusal?: string }} */ (select(index, /** @type {any} */ (parseArgs(argv))));
    assert.ok(pick(['--requires', 'browser']).checks.every((/** @type {{ requires: string }} */ c) => c.requires === 'browser'));
    assert.deepEqual(parseArgs(['--requires', 'network,privileged', '--readings']).requires, ['network', 'privileged']);
    assert.match(String(pick(['--requires', 'fax']).refusal), /--requires fax names no need; test\/checks\/axes\.json gives none, browser, network, model, privileged/);
    const root = join(work, 'watch');
    mkdirSync(join(root, 'data'), { recursive: true });
    const header = readFileSync(join(REPO_ROOT, 'data', 'readings.tsv'), 'utf8').split('\n').slice(0, 2).join('\n');
    writeFileSync(join(root, 'data', 'readings.tsv'), `${header}\n`);
    const digest = `sha256:${'b'.repeat(64)}`;
    const played = [
      { id: 'case:cases/git-hosts', run: ['node', 'test/cases/git-hosts.mjs'], requires: 'network' },
      { id: 'case:cases/power-cut', run: ['node', 'test/cases/power-cut.mjs'], requires: 'privileged' },
      { id: 'case:cases/check-legal', run: ['node', 'test/cases/check-legal.mjs'], requires: 'none' },
    ];
    const results = new Map([['case:cases/git-hosts', { verdict: 'PASS', detail: '' }], ['case:cases/power-cut', { verdict: 'FAIL', detail: 'FAIL  power-cut\n      the disk kept a torn line' }], ['case:cases/check-legal', { verdict: 'PASS', detail: '' }]]);
    const first = appendReadings(root, played, results, digest);
    assert.deepEqual(first, { written: 2, alarms: [] });
    const lines = readFileSync(join(root, 'data', 'readings.tsv'), 'utf8').trim().split('\n').slice(2).map((l) => l.split('\t'));
    assert.deepEqual(lines.map((c) => [c[0], c[1], c[2], c[3], c[7]]), [['case:cases/git-hosts', digest, hereEnvironment(), 'pass', '0'], ['case:cases/power-cut', digest, hereEnvironment(), 'fail', '0']]);
    assert.equal(lines[1][8], 'the disk kept a torn line');
    const again = appendReadings(root, played, new Map([['case:cases/git-hosts', { verdict: 'FAIL', detail: 'FAIL  git-hosts' }], ['case:cases/power-cut', { verdict: 'FAIL', detail: 'FAIL  power-cut' }]]), digest);
    assert.equal(again.written, 2);
    assert.deepEqual(again.alarms.map((a) => a.split(':')[0] + ':' + a.split(':')[1]), ['ALARM case:cases/git-hosts']);
    assert.match(again.alarms[0], /: fail here, pass at its last reading of \d{4}-\d{2}-\d{2} on sha256:b+ \(os=/);
    assert.equal(readFileSync(join(root, 'data', 'readings.tsv'), 'utf8').trim().split('\n').slice(-1)[0].split('\t')[7], '1', 'the earlier readings of the check are not counted');
    // A tab or a line break in a cell would forge a reading of another check: each reading stays one line of nine cells.
    const forged = { id: 'case:cases/forged', run: ['node', `test/cases/forged.mjs\t2026-12-09\t0\t-\nkernel:kernel.en.md\t${digest}\tos=m\tpass\tthe light measure\t-`], requires: 'network' };
    const count = () => readFileSync(join(root, 'data', 'readings.tsv'), 'utf8').trim().split('\n');
    const before = count().length;
    appendReadings(root, [forged], new Map([[forged.id, { verdict: 'FAIL', detail: 'FAIL  forged\n      a note\twith a tab and \u001b[31m an escape' }]]), digest);
    const last = count();
    assert.equal(last.length, before + 1, 'one check played wrote more than one line');
    const cells = last[last.length - 1].split('\t');
    assert.equal(cells.length, 9, cells.join(' | '));
    assert.deepEqual([cells[0], cells[3]], ['case:cases/forged', 'fail']);
    assert.doesNotMatch(cells[4], /pass/, 'a failed reading states a rule of passing');
  });

  await test('git matrix: a play passes only when the git it ran is the version asked, exactly, and it ended with exit 0', () => {
    const said = (/** @type {unknown} */ git, pass = true) => `log line\n${JSON.stringify({ git, pass, steps: [] })}\n`;
    const judged = (/** @type {number | null} */ status, /** @type {string} */ stdout, version = '2.50.1') => judgePlay({ status, stdout, stderr: '' }, version).pass;
    assert.equal(judged(0, said('git version 2.50.1')), true);
    assert.equal(judged(0, said('git version 2.50.1 (Apple Git-155)')), true);
    for (const [git, version] of [['git version 2.50.10', '2.50.1'], ['git version 2.39.5', '2.39'], ['git version 12.50.1', '2.50.1'], [undefined, '2.50.1'], [2501, '2.50.1']]) {
      assert.equal(judged(0, said(git), String(version)), false, `${git} was taken for ${version}`);
    }
    assert.equal(judged(1, said('git version 2.50.1')), false, 'a play that ended with exit 1 passed');
    assert.equal(judged(null, said('git version 2.50.1')), false, 'a play stopped by a signal passed');
    assert.equal(judged(0, said('git version 2.50.1', false)), false);
    assert.equal(judged(0, 'not an answer\n'), false);
    assert.equal(judged(0, '[true]\n'), false);
  });

  await test('git matrix: a row git tested that names no version refuses to play, before any engine is asked', () => {
    const copy = join(work, 'matrix-copy');
    for (const dir of ['dist', 'specs', 'examples/mountain-hut', 'scripts/git-matrix', 'scripts/lib', 'data']) mkdirSync(join(copy, dir), { recursive: true });
    for (const f of ['dist/base.mjs', 'specs/program.md', 'scripts/git-matrix/play.mjs', 'scripts/lib/private-home.mjs']) writeFileSync(join(copy, f), '');
    const platforms = readFileSync(join(REPO_ROOT, 'data', 'platforms.tsv'), 'utf8').replace(/^(git\ttested\t)[^\t]*\t/m, '$1 \t');
    assert.match(platforms, /^git\ttested\t \t/m);
    writeFileSync(join(copy, 'data', 'platforms.tsv'), platforms);
    const out = join(work, 'matrix-out');
    const r = node('scripts/git-matrix/matrix.mjs', ['--copy', copy, '--work', out]);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /no version to play/);
    assert.equal(existsSync(out), false, 'the matrix made its work folder before it refused');
  });

  await test('git matrix: a docker call that reaches its own limit fails its version, one the budget cut leaves it unfinished, and the exit says which', () => {
    const o = { copy: join(work, 'matrix-copy'), work: join(work, 'matrix-work'), suites: ['test/cases/git-binding.mjs'] };
    const answered = (/** @type {string} */ stdout) => ({ status: 0, stdout, stderr: '', stopped: /** @type {null} */ (null) });
    const under = (/** @type {any} */ build) => ({
      docker: (/** @type {string[]} */ args) => {
        if (args[0] === 'build') return build;
        return args[0] === 'image' ? answered('["node@sha256:1"] sha256:2') : answered(JSON.stringify({ git: 'git version 2.39.5', pass: true }));
      },
      curl: () => assert.fail('a version an image ships fetches no tarball'),
      load: () => 0,
    });
    const timedOut = playVersion(o, '2.39.5', under({ status: null, stdout: '', stderr: '', stopped: 'limit' }));
    assert.deepEqual([timedOut.result?.pass, timedOut.unfinished, exitOf([timedOut])], [false, null, 1]);
    const cut = playVersion(o, '2.39.5', under({ status: null, stdout: '', stderr: '', stopped: 'budget' }));
    assert.deepEqual([cut.result, typeof cut.unfinished, exitOf([cut])], [null, 'string', 3]);
    const whole = playVersion(o, '2.39.5', under(answered('')));
    assert.deepEqual([whole.result?.pass, whole.suites.map((s) => s.exit), exitOf([whole])], [true, [0], 0]);
    assert.equal(exitOf([whole, cut]), 3, 'an unfinished version passed the matrix');
    assert.equal(exitOf([timedOut, cut]), 1, 'a failed version was hidden by an unfinished one');
  });

  await test('git matrix: a fetch from kernel.org that fails or that the budget cuts decides its version alone, and a tarball cut short is deleted', () => {
    const version = '2.50.1';
    const name = `git-${version}.tar.xz`;
    const bytes = 'the tarball of git';
    const listed = `${createHash('sha256').update(bytes).digest('hex')}  ${name}\n`;
    const answered = (/** @type {string} */ stdout) => ({ status: 0, stdout, stderr: '', stopped: /** @type {null} */ (null) });
    const o = (/** @type {string} */ dir) => ({ copy: join(work, 'matrix-copy'), work: join(work, dir), suites: ['test/cases/git-binding.mjs'] });
    const tarballIn = (/** @type {string} */ dir) => join(work, dir, 'tarballs', name);
    const said = { image: '["node@sha256:1"] sha256:2', build: '', run: JSON.stringify({ git: `git version ${version}`, pass: true }) };
    /** The calls of a play whose fetch of the tarball writes `written` and ends as `call`. @param {string} written @param {any} call */
    const under = (written, call) => ({
      docker: (/** @type {string[]} */ args) => answered(said[/** @type {'image' | 'build' | 'run'} */ (args[0])]),
      curl: (/** @type {string} */ url, /** @type {string} */ to) => {
        writeFileSync(to, url.endsWith('/sha256sums.asc') ? listed : written);
        return url.endsWith('/sha256sums.asc') ? answered('') : call;
      },
      load: () => 0,
    });
    const short = playVersion(o('fetch-short'), version, under(bytes.slice(0, 5), answered('')));
    const limit = playVersion(o('fetch-limit'), version, under(bytes.slice(0, 5), { status: null, stdout: '', stderr: '', stopped: 'limit' }));
    const refused = playVersion(o('fetch-refused'), version, under('', { status: 22, stdout: '', stderr: 'curl: (22) 404', stopped: null }));
    const cut = playVersion(o('fetch-cut'), version, under(bytes.slice(0, 5), { status: null, stdout: '', stderr: '', stopped: 'budget' }));
    const whole = playVersion(o('fetch-whole'), version, under(bytes, answered('')));
    assert.deepEqual([short, limit, refused].map((r) => [r.result?.pass, r.unfinished]), [[false, null], [false, null], [false, null]]);
    assert.deepEqual([cut.result, typeof cut.unfinished], [null, 'string']);
    assert.deepEqual(['fetch-short', 'fetch-limit', 'fetch-refused', 'fetch-cut'].filter((dir) => existsSync(tarballIn(dir))), [], 'a tarball that failed its fetch or its SHA-256 stayed in the work folder');
    assert.deepEqual([whole.result?.pass, exitOf([whole])], [true, 0]);
    assert.deepEqual([exitOf([whole, short]), exitOf([whole, limit]), exitOf([cut, whole]), exitOf([cut, refused])], [1, 1, 3, 1], 'the exit of the matrix is not decided by all its versions');
    // A tarball cut short that a run left in a work folder used again fails its version and is deleted; the next run fetches it again.
    writeFileSync(tarballIn('fetch-whole'), bytes.slice(0, 5));
    const kept = playVersion(o('fetch-whole'), version, under(bytes, { status: 1, stdout: '', stderr: 'a tarball on the work folder was fetched again', stopped: null }));
    assert.deepEqual([kept.result?.pass, existsSync(tarballIn('fetch-whole'))], [false, false]);
    assert.equal(playVersion(o('fetch-whole'), version, under(bytes, answered(''))).result?.pass, true);
  });

  await test('git matrix: a fetch killed before it ended leaves nothing under the name of its file, and the next run fetches it again', () => {
    const version = '2.50.1';
    const name = `git-${version}.tar.xz`;
    const whole = { [name]: 'the tarball of git', 'sha256sums.asc': `${createHash('sha256').update('the tarball of git').digest('hex')}  ${name}\n` };
    const ok = (/** @type {string} */ stdout) => ({ status: 0, stdout, stderr: '', stopped: /** @type {null} */ (null) });
    const run = JSON.stringify({ git: `git version ${version}`, pass: true });
    for (const killed of ['sha256sums.asc', name]) {
      const o = { copy: join(work, 'matrix-copy'), work: join(work, `fetch-killed-${killed}`), suites: ['test/cases/git-binding.mjs'] };
      /** @type {string[]} */
      const fetchedFiles = [];
      // curl writes the start of the file, and the matrix is killed with it: the call never returns.
      const calls = (/** @type {string | null} */ kill) => ({
        docker: (/** @type {string[]} */ args) => ok(args[0] === 'run' ? run : ''),
        curl: (/** @type {string} */ url, /** @type {string} */ to) => {
          const file = /** @type {keyof typeof whole} */ (url.slice(url.lastIndexOf('/') + 1));
          writeFileSync(to, file === kill ? whole[file].slice(0, 5) : whole[file]);
          if (file === kill) throw new Error('killed with the matrix');
          fetchedFiles.push(file);
          return ok('');
        },
        load: () => 0,
      });
      assert.throws(() => playVersion(o, version, calls(killed)), /killed with the matrix/);
      const again = playVersion(o, version, calls(null));
      assert.deepEqual([again.result?.pass, fetchedFiles.filter((f) => f === killed).length], [true, 1], `the run after a fetch of ${killed} was killed`);
    }
  });

  await test('git matrix: the matrix stops itself and the docker call it waits on when the process that started it is killed', async () => {
    const root = join(work, 'matrix-orphan');
    const [copy, bin, seen] = [join(root, 'copy'), join(root, 'bin'), join(root, 'seen')];
    for (const dir of [bin, seen, join(copy, 'dist'), join(copy, 'specs'), join(copy, 'examples', 'mountain-hut'), join(copy, 'scripts', 'git-matrix'), join(copy, 'scripts', 'lib')]) mkdirSync(dir, { recursive: true });
    for (const f of ['dist/base.mjs', 'specs/program.md', 'scripts/git-matrix/play.mjs', 'scripts/lib/private-home.mjs']) writeFileSync(join(copy, f), '');
    // A docker that never answers: the matrix waits on its first call.
    const pidFile = join(seen, 'docker.pid');
    writeFileSync(join(bin, 'docker'), `#!/bin/sh\necho $$ > ${shellWord(pidFile)}\nexec sleep 600\n`);
    chmodSync(join(bin, 'docker'), 0o755);
    const matrixArgs = [join(REPO_ROOT, 'scripts', 'git-matrix', 'matrix.mjs'), '--copy', copy, '--work', join(root, 'work'), '--only', '2.39.5'];
    if (process.platform === 'win32') {
      assert.equal(runNode(matrixArgs[0], matrixArgs.slice(1)).status, 2);
      return;
    }
    // The parent starts the matrix in a group of its own, as test/git-matrix.mjs does, and stays.
    const parent = join(root, 'parent.mjs');
    writeFileSync(parent, [
      "import { spawn } from 'node:child_process';",
      "import { writeFileSync } from 'node:fs';",
      `const m = spawn(process.execPath, ${JSON.stringify(matrixArgs)}, { stdio: 'ignore', detached: true, env: { ...process.env, PATH: ${JSON.stringify(bin)} + ':' + process.env.PATH } });`,
      `writeFileSync(${JSON.stringify(join(seen, 'matrix.pid'))}, String(m.pid));`,
      'setInterval(() => {}, 1000);',
    ].join('\n'));
    const alive = (/** @type {number} */ pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    const until = async (/** @type {() => boolean} */ holds, /** @type {string} */ what) => {
      for (let i = 0; i < 400 && !holds(); i++) await new Promise((r) => setTimeout(r, 50));
      assert.ok(holds(), what);
    };
    const child = spawn(process.execPath, [parent], { stdio: 'ignore' });
    const pids = () => ['matrix.pid', 'docker.pid'].map((f) => (existsSync(join(seen, f)) ? Number(readFileSync(join(seen, f), 'utf8')) : 0));
    try {
      await until(() => pids().every((pid) => pid > 0), 'the matrix did not reach its first call of docker');
      child.kill('SIGKILL');
      await until(() => pids().every((pid) => !alive(pid)), `the matrix or its docker call still runs after its parent was killed: ${pids().filter(alive).join(', ')}`);
    } finally {
      child.kill('SIGKILL');
      for (const pid of pids()) if (pid > 0 && alive(pid)) process.kill(pid, 'SIGKILL');
    }
  });

  await test('the watch reads a check that could not run here, or was stopped, as void, never fail: a void raises no alarm and decides no row', () => {
    const file = (/** @type {string} */ name, /** @type {string} */ body) => {
      writeFileSync(join(work, name), body);
      return { id: `case:${name}`, kind: 'case', title: name, run: ['node', join(work, name)], holds: [], axes: {}, requires: 'network', source: name };
    };
    const cannot = file('cannot.mjs', "console.error('no docker engine answers'); process.exit(2);\n");
    const failing = file('failing.mjs', "console.error('git 2.50.1: FAIL'); process.exit(1);\n");
    const results = playChecks([cannot, failing]);
    assert.deepEqual([cannot, failing].map((c) => [results.get(c.id)?.verdict, results.get(c.id)?.undecided ?? false]), [['FAIL', true], ['FAIL', false]]);
    const root = join(work, 'watch-void');
    mkdirSync(join(root, 'data'), { recursive: true });
    const header = readFileSync(join(REPO_ROOT, 'data', 'readings.tsv'), 'utf8').split('\n').slice(0, 2).join('\n');
    writeFileSync(join(root, 'data', 'readings.tsv'), `${header}\n`);
    const digest = `sha256:${'c'.repeat(64)}`;
    const verdicts = () => readFileSync(join(root, 'data', 'readings.tsv'), 'utf8').trim().split('\n').slice(2).map((l) => l.split('\t')[3]);
    assert.deepEqual(appendReadings(root, [cannot, failing], results, digest).alarms, []);
    assert.deepEqual(verdicts(), ['void', 'fail']);
    // After a pass, a void says nothing; the next fail is held to the pass.
    assert.deepEqual(appendReadings(root, [cannot], new Map([[cannot.id, { verdict: 'PASS', detail: '' }]]), digest).alarms, []);
    assert.deepEqual(appendReadings(root, [cannot], new Map([[cannot.id, /** @type {any} */ (results.get(cannot.id))]]), digest).alarms, []);
    const after = appendReadings(root, [cannot], new Map([[cannot.id, { verdict: 'FAIL', detail: 'FAIL  a version failed' }]]), digest);
    assert.equal(after.alarms.length, 1);
    assert.match(after.alarms[0], /: fail here, pass at its last reading/);
    // A void reading of the git row leaves its last decided reading standing.
    const texts = readTexts(REPO_ROOT);
    const reading = (/** @type {string} */ verdict, /** @type {string} */ date) => ['git:tested', digest, 'os=linux', verdict, '-', '-', date, '0', `${verdict} note`].join('\t');
    const built = buildReadings({ ...texts, readings: `${texts.readings}${reading('pass', '2027-01-02')}\n${reading('void', '2027-01-09')}\n` }, (where, what) => assert.fail(`${where}: ${what}`));
    assert.deepEqual(built.platforms.split('\n').find((l) => l.startsWith('git\ttested\t'))?.split('\t').slice(3), ['measured', 'pass note', '2027-01-02', digest]);
  });

  await test('the weekly reading of the git matrix is that of the row git tested: a green matrix measures the row on the program digest', () => {
    const index = indexChecks(inputs);
    for (const id of Object.keys(ROW_READINGS)) assert.ok(index.checks.some((c) => c.id === id), `${id} reads a row of data/platforms.tsv and is no check of the index`);
    const root = join(work, 'watch-git');
    mkdirSync(join(root, 'data'), { recursive: true });
    const header = readFileSync(join(REPO_ROOT, 'data', 'readings.tsv'), 'utf8').split('\n').slice(0, 2).join('\n');
    writeFileSync(join(root, 'data', 'readings.tsv'), `${header}\n`);
    const digest = `sha256:${'d'.repeat(64)}`;
    const matrix = { id: 'case:git-matrix', run: ['node', 'test/git-matrix.mjs'], requires: 'network' };
    appendReadings(root, [matrix], new Map([[matrix.id, { verdict: 'PASS', detail: 'git matrix: 4 versions played; pass 2.39.5 2.50.1 2.54.0 2.56.1; fail none; undecided none' }]]), digest);
    const line = readFileSync(join(root, 'data', 'readings.tsv'), 'utf8').trim().split('\n').slice(-1)[0];
    assert.deepEqual(line.split('\t').slice(0, 4), ['git:tested', digest, hereEnvironment(), 'pass']);
    const texts = readTexts(REPO_ROOT);
    const built = buildReadings({ ...texts, readings: `${texts.readings}${line}\n` }, (where, what) => assert.fail(`${where}: ${what}`));
    const row = built.platforms.split('\n').find((l) => l.startsWith('git\ttested\t'))?.split('\t') ?? [];
    assert.deepEqual([row[3], row[4], row[6]], ['measured', 'git matrix: 4 versions played; pass 2.39.5 2.50.1 2.54.0 2.56.1; fail none; undecided none', digest]);
  });

  await test('test/git-matrix.mjs: what the matrix ends with is the verdict, a signal decides nothing, the work folder stays only after a failure, and the runner\'s limit gives the budget', () => {
    const m = fakeMatrix('exits');
    if (process.platform === 'win32') {
      const r = runNode(m.wrapper, [], { env: m.env('pass') });
      assert.deepEqual([r.status, m.left()], [2, []], r.stderr);
      return;
    }
    for (const [mode, status] of /** @type {const} */ ([['pass', 0], ['cannot', 2], ['undecided', 2], ['signal', 2]])) {
      const r = runNode(m.wrapper, [], { env: m.env(mode) });
      assert.equal(r.status, status, `${mode}: ${r.stdout}${r.stderr}`);
      assert.deepEqual(m.left(), [], `${mode}: the work folder stayed`);
    }
    const args = JSON.parse(readFileSync(join(m.seen, 'args.json'), 'utf8'));
    assert.equal(args[args.indexOf('--budget') + 1], '540', 'the matrix was not given the runner\'s limit less the margin as its budget');
    const failed = runNode(m.wrapper, [], { env: m.env('fail') });
    assert.equal(failed.status, 1, failed.stderr);
    assert.equal(m.left().length, 1, 'a failed matrix did not keep its log');
  });

  await test('test/git-matrix.mjs: a stop of the check stops the matrix and the calls it started, and removes the work folder', async () => {
    const m = fakeMatrix('stop');
    if (process.platform === 'win32') {
      assert.equal(runNode(m.wrapper, [], { env: m.env('hang') }).status, 2);
      return;
    }
    // The call the matrix started writes to the same pipes: they close only when it has ended too.
    const child = spawn(process.execPath, [m.wrapper], { env: { ...process.env, ...m.env('hang') }, stdio: ['ignore', 'pipe', 'pipe'] });
    const closed = new Promise((done) => child.on('close', (code) => done(code)));
    await new Promise((ready) => child.stdout.on('data', (d) => String(d).includes('ready') && ready(null)));
    const docker = Number(readFileSync(join(m.seen, 'docker.pid'), 'utf8'));
    try {
      child.kill('SIGTERM');
      assert.equal(await closed, 2);
      assert.deepEqual(m.left(), [], 'a stopped matrix left its work folder');
    } finally {
      try {
        process.kill(docker, 'SIGKILL');
      } catch {
        // It ended with the matrix, as it should.
      }
    }
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
