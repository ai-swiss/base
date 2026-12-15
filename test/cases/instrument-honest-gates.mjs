#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Honest gate tests (`test/cases/instrument-honest-gates.mjs`): the harness, the lexer, the open vectors, the DCO step, Annex D under an older Python and a file of `test/cases/` that no runner plays each fail when they should.","fr":"Tests des contrôles honnêtes (`test/cases/instrument-honest-gates.mjs`): le harnais, le lexer, les vecteurs ouverts, l'étape DCO, l'annexe D sous un Python plus ancien et un fichier de `test/cases/` qu'aucun lanceur ne joue échouent chacun quand il le faut."}}
// The gates of test/ fail when they should. A suite of test/lib/harness.mjs that throws outside its cases, or leaves a
// promise rejected, exits non-zero; a skip is counted, printed, and allowed only when its suite lists it; a case that
// times out stops what it started; the runner of child suites reads every summary it is given. Then the checks that
// could never fail: the lexer of test/lib/js-strings.mjs on a division after `++`, the open vectors of
// test/run-conformance.mjs, the DCO step of .github/workflows/ci.yml on a range git cannot walk, test/annex-d.py
// under a Python older than 3.10, and a file of test/cases/ that no runner plays.
//
// Each case writes what it runs in a temporary folder and runs it as a child, under a time limit.
//
//   node test/cases/instrument-honest-gates.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { PYTHON_ABSENT, REPO_ROOT, STEPS_ON_UBUNTU, createSuite, git, pythonCommand, runChildSuite, runNode } from '../lib/harness.mjs';
import { runFailsBefore } from '../../scripts/fails-before.mjs';

const OLD_PYTHON_ABSENT = 'no Python 3 older than 3.10 on this machine';
const { test, finish, skip } = createSuite({
  summary: 'INSTRUMENT HONEST GATES',
  source: new URL(import.meta.url),
  declares: /^ {2}await test\(/gm,
  allowedSkips: [OLD_PYTHON_ABSENT, PYTHON_ABSENT, STEPS_ON_UBUNTU],
});

const HARNESS = pathToFileURL(join(REPO_ROOT, 'test', 'lib', 'harness.mjs')).href;
const work = mkdtempSync(join(tmpdir(), 'base-a0-gates-'));

// A scratch suite: `body` follows the import of the harness and the creation of a suite named S whose cases are the
// lines that start with `await test(`.
function scratchSuite(name, body, options = '') {
  const file = join(work, name);
  writeFileSync(file, [
    `import { createSuite, track } from ${JSON.stringify(HARNESS)};`,
    "import { spawn } from 'node:child_process';",
    `const { test, finish, skip } = createSuite({ summary: 'S', source: new URL(import.meta.url), declares: /^await test\\(/gm${options} });`,
    body,
  ].join('\n') + '\n');
  return file;
}

const outputOf = (r) => `exit ${r.status}\n${r.stdout}${r.stderr}`;

// The DCO step of ci.yml, as GitHub runs it: the lines of its `run:` block, under `bash -e` unless the step says
// `shell: bash`, which GitHub runs as `bash --noprofile --norc -eo pipefail`.
function dcoStep() {
  const lines = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8').split('\n');
  const job = lines.findIndex((l) => /^ {2}dco:\s*$/.test(l));
  assert.notEqual(job, -1, '.github/workflows/ci.yml has no job `dco:`; this case reads its step');
  let end = lines.findIndex((l, i) => i > job && /^ {2}\S/.test(l));
  if (end === -1) end = lines.length;
  const block = lines.slice(job, end);
  const run = block.findIndex((l) => /^\s+run: \|\s*$/.test(l));
  assert.notEqual(run, -1, '.github/workflows/ci.yml: the job `dco:` has no `run: |` block');
  const indent = block[run].search(/\S/);
  const script = [];
  for (const l of block.slice(run + 1)) {
    if (l.trim() !== '' && l.search(/\S/) <= indent) break;
    script.push(l.slice(indent + 2));
  }
  const shellBash = block.some((l) => /^\s+shell: bash\s*$/.test(l));
  return { script: script.join('\n'), shell: shellBash ? ['--noprofile', '--norc', '-eo', 'pipefail'] : ['-e'] };
}

// The runners that play a file of test/cases/, each with the form in which it names one: a suite of JavaScript runs it
// as a child, a script of package.json or a step of a workflow starts it with node. A line of comment plays nothing.
const PLAYED_BY_SUITE = /\b(?:runChildSuite|childSuite)\(\s*'cases\/([^'/]+\.mjs)'/g;
const PLAYED_BY_NODE = /\bnode test\/cases\/([^\s'"/]+\.mjs)\b/g;

/** The runners under `root` that may play a case, with the form each names it in. @param {string} root */
function caseRunners(root) {
  const under = (/** @type {string} */ dir, /** @type {RegExp} */ name) => (existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter((f) => name.test(f)).sort().map((f) => `${dir}/${f}`) : []);
  return [
    ...['test/test-all.mjs', 'test/needs.mjs', ...under('test', /^run-.*\.mjs$/)].map((file) => ({ file, form: PLAYED_BY_SUITE })),
    { file: 'package.json', form: PLAYED_BY_NODE },
    ...under('.github/workflows', /\.ya?ml$/).map((file) => ({ file, form: PLAYED_BY_NODE })),
  ];
}

/** The files of test/cases/ under `root` that none of its runners plays, sorted. @param {string} root */
function unplayedCases(root) {
  const played = new Set();
  for (const { file, form } of caseRunners(root)) {
    const raw = readFileSync(join(root, file), 'utf8');
    const text = file === 'package.json' ? Object.values(JSON.parse(raw).scripts ?? {}).join('\n') : raw;
    for (const line of text.split('\n')) {
      if (!/^\s*(?:\/\/|#)/.test(line)) for (const m of line.matchAll(form)) played.add(m[1]);
    }
  }
  return readdirSync(join(root, 'test', 'cases')).filter((f) => f.endsWith('.mjs') && !played.has(f)).sort();
}

// The facts of the hut, vector text:3 of the suite.
function hutFacts() {
  const raw = gunzipSync(readFileSync(join(REPO_ROOT, 'suite', 'vectors.jsonl.gz'))).toString('utf8');
  const vector = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((o) => o.id === 'text:3');
  assert.ok(vector, 'suite/vectors.jsonl.gz holds no vector text:3');
  return vector;
}

try {
  await test('a suite that throws between two cases exits non-zero, names the error and still prints its counts', () => {
    const file = scratchSuite('throws-between.mjs', [
      "await test('a', () => {});",
      "throw new Error('thrown outside every case');",
      "await test('b', () => {});",
      'finish();',
    ].join('\n'));
    const r = runNode(file, [], { timeoutMs: 30000 });
    assert.notEqual(r.status, 0, outputOf(r));
    assert.match(r.stderr, /thrown outside every case/, outputOf(r));
    assert.match(r.stdout, /^S: 1 passed, [1-9]\d* failed/m, outputOf(r));
  });

  await test('a suite whose module throws before any case, or that leaves a promise rejected, exits non-zero', () => {
    const before = scratchSuite('throws-first.mjs', "throw new Error('thrown before any case');\nawait test('a', () => {});\nfinish();");
    const r1 = runNode(before, [], { timeoutMs: 30000 });
    assert.notEqual(r1.status, 0, outputOf(r1));
    assert.match(r1.stderr, /thrown before any case/, outputOf(r1));
    const rejected = scratchSuite('rejects.mjs', [
      "await test('a', () => { Promise.reject(new Error('a rejection no one awaits')); });",
      "await test('b', () => new Promise((done) => setTimeout(done, 50)));",
      'finish();',
    ].join('\n'));
    const r2 = runNode(rejected, [], { timeoutMs: 30000 });
    assert.notEqual(r2.status, 0, outputOf(r2));
    assert.match(r2.stderr, /a rejection no one awaits/, outputOf(r2));
    const unsettled = scratchSuite('never-settles.mjs', "await test('a', () => {});\nawait new Promise(() => {});\nfinish();");
    const r3 = runNode(unsettled, [], { timeoutMs: 30000 });
    assert.notEqual(r3.status, 0, outputOf(r3));
    assert.match(r3.stderr, /summary/, outputOf(r3));
  });

  await test('a skip is counted and printed with its reason; a reason the suite does not list fails it', () => {
    const allowed = scratchSuite('skip-allowed.mjs', "await test('a', () => skip('no widget here'));\nawait test('b', () => {});\nfinish();", ", allowedSkips: ['no widget here']");
    const r1 = runNode(allowed, [], { timeoutMs: 30000 });
    assert.equal(r1.status, 0, outputOf(r1));
    assert.match(r1.stdout, /^SKIP .* a: no widget here$/m, outputOf(r1));
    assert.match(r1.stdout, /^S: 1 passed, 0 failed, 1 skipped \(2 of 2 declared/m, outputOf(r1));
    const refused = scratchSuite('skip-refused.mjs', "await test('a', () => skip('not on the list'));\nfinish();", ", allowedSkips: ['no widget here']");
    const r2 = runNode(refused, [], { timeoutMs: 30000 });
    assert.equal(r2.status, 1, outputOf(r2));
    assert.match(r2.stderr, /not on the list/, outputOf(r2));
    assert.match(r2.stderr, /allowedSkips/, outputOf(r2));
  });

  await test('a case that times out has its processes stopped, and a later failure says it may follow from it', () => {
    const file = scratchSuite('times-out.mjs', [
      'let pid = 0;',
      "await test('hangs', async () => {",
      "  pid = track(spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'])).pid;",
      '  await new Promise(() => {});',
      '});',
      "await test('after', async () => {",
      '  const gone = () => { try { process.kill(pid, 0); return false; } catch { return true; } };',
      '  for (let i = 0; i < 40 && !gone(); i++) await new Promise((done) => setTimeout(done, 50));',
      "  console.log(gone() ? 'CHILD GONE' : 'CHILD ALIVE');",
      "  throw new Error('a later failure');",
      '});',
      'finish();',
    ].join('\n'), ', caseTimeoutMs: 500');
    const r = runNode(file, [], { timeoutMs: 30000 });
    assert.equal(r.status, 1, outputOf(r));
    assert.match(r.stdout, /^CHILD GONE$/m, outputOf(r));
    assert.match(r.stderr, /after the case "hangs" timed out/, outputOf(r));
  });

  await test('runChildSuite reads a summary with regular expression characters and refuses one that hides a missing case', () => {
    const special = join(work, 'special.mjs');
    writeFileSync(special, `import { createSuite } from ${JSON.stringify(HARNESS)};\nconst { test, finish } = createSuite({ summary: 'S (x)+', source: new URL(import.meta.url), declares: /^await test\\(/gm });\nawait test('a', () => {});\nfinish();\n`);
    assert.equal(runChildSuite(special, { summary: 'S (x)+', timeoutMs: 30000 }), 1);
    const skipping = scratchSuite('child-skips.mjs', "await test('a', () => skip('no widget here'));\nawait test('b', () => {});\nfinish();", ", allowedSkips: ['no widget here']");
    assert.equal(runChildSuite(skipping, { summary: 'S', timeoutMs: 30000 }), 1);
    const bare = join(work, 'bare.mjs');
    writeFileSync(bare, "console.log('S: 3 passed, 0 failed');\n");
    assert.throws(() => runChildSuite(bare, { summary: 'S', timeoutMs: 30000 }), /declared/);
    const short = join(work, 'short.mjs');
    writeFileSync(short, "console.log('S: 1 passed, 0 failed (1 of 2 declared, 0.1 s)');\n");
    assert.throws(() => runChildSuite(short, { summary: 'S', timeoutMs: 30000 }), /1 of 2 declared/);
  });

  await test('the lexer of test/lib/js-strings.mjs reads a division after ++ and --, and names an unterminated literal by its line', () => {
    const probe = join(work, 'lex.mjs');
    writeFileSync(probe, [
      `import { lex } from ${JSON.stringify(pathToFileURL(join(REPO_ROOT, 'test', 'lib', 'js-strings.mjs')).href)};`,
      'const out = {};',
      "out.plus = lex('i++ / 2;').map((t) => t.value);",
      "out.minus = lex('n-- / 2; s = \"a/b\";').map((t) => t.value);",
      "for (const [k, src] of Object.entries({ string: 'x;\\n\"open', comment: 'x;\\n/* open', regex: 'x;\\ny = /open', template: 'x;\\n`open' })) {",
      "  try { lex(src, 'f.js'); out[k] = 'returned'; } catch (e) { out[k] = e.message; }",
      '}',
      'console.log(JSON.stringify(out));',
    ].join('\n') + '\n');
    const r = runNode(probe, [], { timeoutMs: 2000 });
    assert.equal(r.status, 0, outputOf(r));
    const out = JSON.parse(r.stdout);
    assert.deepEqual(out.plus, ['i', '++', '/', '2', ';']);
    assert.deepEqual(out.minus, ['n', '--', '/', '2', ';', 's', '=', 'a/b', ';']);
    for (const k of ['string', 'comment', 'regex', 'template']) assert.match(out[k], /^f\.js:2: /, `${k}: ${out[k]}`);
  });

  await test('test/run-conformance.mjs matches an open vector by one of its readings and reads v(S) from the base line of the first', () => {
    const v = hutFacts();
    const { facts, ...rest } = v;
    // The 2.0 base line: the format, v(S), the version of the table the state needed, and u(S), the count of characters
    // the table does not hold (format 3.7). text:3 needs no character above Unicode 1.1.0.
    assert.equal(facts.slice(0, facts.indexOf('\n')), '["base","2.0","1.1.0",0]', 'the base line of the vector text:3');
    const other = facts.replace('\n', '\n["x"]\n');
    const open = { ...rest, readings: [{ clause: 'a reading', facts: other }, { clause: 'the other reading', facts }] };
    const probe = join(work, 'open-vector.mjs');
    writeFileSync(probe, [
      `import { factsMatch, isValidVectorLine, unicodeOf } from ${JSON.stringify(pathToFileURL(join(REPO_ROOT, 'test', 'run-conformance.mjs')).href)};`,
      `const v = ${JSON.stringify(open)};`,
      `const facts = ${JSON.stringify(facts)};`,
      'console.log(JSON.stringify([isValidVectorLine(JSON.stringify(v)), factsMatch(v, facts), factsMatch(v, facts + " "), unicodeOf(v), unicodeOf({ facts })]));',
    ].join('\n') + '\n');
    const r = runNode(probe, [], { timeoutMs: 30000 });
    assert.equal(r.status, 0, outputOf(r));
    assert.deepEqual(JSON.parse(r.stdout), [true, true, false, '1.1.0', '1.1.0']);
  });

  await test('the DCO step of ci.yml fails on a range git cannot walk and on a sign-off by another person than the author', () => {
    if (process.platform === 'win32') skip(STEPS_ON_UBUNTU);
    const { script, shell } = dcoStep();
    const repo = join(work, 'dco');
    mkdirSync(repo);
    writeFileSync(join(work, 'dco.sh'), script + '\n');
    git(repo, 'init', '-q', '-b', 'main');
    writeFileSync(join(repo, 'a.txt'), 'a\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'base\n\nSigned-off-by: BASE Test <test@base.invalid>');
    const base = git(repo, 'rev-parse', 'HEAD').trim();
    // A step that bash could not run to its end has no exit status: it fails the case, never passes a check that wants
    // a status other than 0.
    const step = (env) => {
      const r = spawnSync('bash', [...shell, join(work, 'dco.sh')], { cwd: repo, encoding: 'utf8', timeout: 30000, env: { ...process.env, ...env } });
      const why = r.error ? r.error.message : `signal ${r.signal}`;
      if (r.error || r.status === null) throw new Error(`bash did not run the DCO step to its end: ${why}`);
      return r;
    };
    const pr = { EVENT_NAME: 'pull_request', BASE_REF: 'main', BEFORE: '', AFTER: '' };

    // No origin/main: git cannot walk the range.
    let r = step(pr);
    assert.notEqual(r.status, 0, `no origin/main, and the step passed:\n${outputOf(r)}`);

    git(repo, 'update-ref', 'refs/remotes/origin/main', base);
    writeFileSync(join(repo, 'b.txt'), 'b\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'signed\n\nSigned-off-by: BASE Test <test@base.invalid>');
    r = step(pr);
    assert.equal(r.status, 0, outputOf(r));
    assert.match(r.stdout, /DCO ok/, outputOf(r));
    const signed = git(repo, 'rev-parse', 'HEAD').trim();
    r = step({ EVENT_NAME: 'push', BASE_REF: '', BEFORE: base, AFTER: signed });
    assert.equal(r.status, 0, `a push of signed commits:\n${outputOf(r)}`);

    writeFileSync(join(repo, 'c.txt'), 'c\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'signed by someone else\n\nSigned-off-by: Someone Else <someone@else.invalid>');
    r = step(pr);
    assert.notEqual(r.status, 0, `a sign-off by another person than the author passed:\n${outputOf(r)}`);
    assert.match(r.stdout + r.stderr, /signed by someone else/, outputOf(r));
    r = step({ EVENT_NAME: 'push', BASE_REF: '', BEFORE: signed, AFTER: git(repo, 'rev-parse', 'HEAD').trim() });
    assert.notEqual(r.status, 0, `a push with a sign-off by another person passed:\n${outputOf(r)}`);
  });

  await test('test/annex-d.py gives the same answer under a Python older than 3.10 as under the newest python3', () => {
    // The Python the program starts for a `.py` tool; with none, the absence is the reason, never the want of an older one.
    const python = pythonCommand();
    if (python === null) return skip(PYTHON_ABSENT);
    /** @param {string[]} words */
    const versionOf = ([cmd, ...args]) => {
      const r = spawnSync(cmd, [...args, '-c', 'import sys; print(sys.version_info[0], sys.version_info[1])'], { encoding: 'utf8', timeout: 10000 });
      return r.status === 0 ? r.stdout.trim().split(' ').map(Number) : null;
    };
    /** @type {string[][]} */
    const candidates = process.platform === 'win32'
      ? [['py', '-3.9'], ['py', '-3.8'], ['py', '-3.7'], python]
      : [['python3.9'], ['python3.8'], ['python3.7'], ['/usr/bin/python3'], python];
    const old = candidates.find((cmd) => {
      const v = versionOf(cmd);
      return v && v[0] === 3 && v[1] < 10;
    });
    if (!old) return skip(OLD_PYTHON_ABSENT);
    const input = JSON.stringify([{ id: 1, facts: hutFacts().facts, request: 'A club asks for beds', allKinds: false }]);
    /** @param {string[]} words */
    const answer = ([cmd, ...args]) => {
      const r = spawnSync(cmd, [...args, join(REPO_ROOT, 'test', 'annex-d.py')], { input, encoding: 'utf8', timeout: 60000 });
      assert.equal(r.status, 0, `${cmd} test/annex-d.py exited ${r.status}: ${r.stderr}`);
      return r.stdout;
    };
    const got = answer(old);
    assert.equal(got, answer(python), `${old.join(' ')} and ${python.join(' ')} differ`);
    assert.deepEqual(JSON.parse(got)[0].found, ['reception/booking']);
  });

  await test('every file of test/cases/ is played by a runner, and a file that only a comment names is not', () => {
    const runners = caseRunners(REPO_ROOT).map((r) => r.file);
    assert.deepEqual(unplayedCases(REPO_ROOT), [], `played by none of ${runners.join(', ')}: wire each into test/test-all.mjs with childSuite`);
    const root = join(work, 'runners');
    mkdirSync(join(root, 'test', 'cases'), { recursive: true });
    mkdirSync(join(root, '.github', 'workflows'), { recursive: true });
    for (const name of ['by-suite', 'by-script', 'by-step', 'by-run', 'commented', 'alone']) writeFileSync(join(root, 'test', 'cases', `${name}.mjs`), '');
    writeFileSync(join(root, 'test', 'test-all.mjs'), "await test('x', () => childSuite('cases/by-suite.mjs', 'X'));\n// childSuite('cases/commented.mjs', 'Y')\n");
    writeFileSync(join(root, 'test', 'needs.mjs'), '');
    writeFileSync(join(root, 'test', 'run-other.mjs'), "runChildSuite('cases/by-run.mjs', { summary: 'Z' });\n");
    writeFileSync(join(root, 'package.json'), JSON.stringify({ description: 'node test/cases/alone.mjs', scripts: { one: 'node test/cases/by-script.mjs' } }));
    writeFileSync(join(root, '.github', 'workflows', 'ci.yml'), '      # node test/cases/commented.mjs\n      - run: node test/cases/by-step.mjs\n');
    assert.deepEqual(unplayedCases(root), ['alone.mjs', 'commented.mjs']);
  });

  await test('scripts/fails-before.mjs refuses a planted test that passes on both sides, accepts a fix test that fails before, and catches a new case that passed before', () => {
    const repo = join(work, 'fails-before-repo');
    mkdirSync(join(repo, 'src'), { recursive: true });
    mkdirSync(join(repo, 'test'), { recursive: true });
    git(repo, 'init', '-q', '-b', 'main');
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ type: 'module' }) + '\n');
    writeFileSync(join(repo, 'src', 'add.mjs'), 'export const add = (a, b) => a - b;\n');
    const makeSuite = (/** @type {string} */ body) => [
      `import assert from 'node:assert/strict';`,
      `import { createSuite } from ${JSON.stringify(HARNESS)};`,
      `import { add } from '../src/add.mjs';`,
      `const { test, finish } = createSuite({ summary: 'T', source: new URL(import.meta.url), declares: /^await test\\(/gm });`,
      body,
      'finish();',
    ].join('\n') + '\n';
    writeFileSync(join(repo, 'test', 'mixed.mjs'), makeSuite("await test('existing passes', () => { assert.equal(add(5, 0), 5); });"));
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'base');
    const baseRef = git(repo, 'rev-parse', 'HEAD').trim();

    writeFileSync(join(repo, 'src', 'add.mjs'), 'export const add = (a, b) => a + b;\n');
    writeFileSync(join(repo, 'test', 'tautology.mjs'), makeSuite("await test('planted always passes', () => { assert.equal(1, 1); });"));
    writeFileSync(join(repo, 'test', 'real.mjs'), makeSuite("await test('catches subtraction bug', () => { assert.equal(add(2, 3), 5); });"));
    writeFileSync(join(repo, 'test', 'mixed.mjs'), makeSuite([
      "await test('existing passes', () => { assert.equal(add(5, 0), 5); });",
      "await test('new real check', () => { assert.equal(add(2, 3), 5); });",
      "await test('new tautology', () => { assert.equal(2, 2); });",
    ].join('\n')));

    const bin = join(REPO_ROOT, 'scripts', 'fails-before.mjs');
    const taut = runNode(bin, ['--against', baseRef, '--root', repo, 'test/tautology.mjs'], { timeoutMs: 60000 });
    assert.equal(taut.status, 1, `planted tautology must fail fails-before:\n${outputOf(taut)}`);
    assert.match(taut.stdout, /FAIL {2}fails-before: test\/tautology\.mjs/, outputOf(taut));

    const real = runNode(bin, ['--against', baseRef, '--root', repo, 'test/real.mjs'], { timeoutMs: 60000 });
    assert.equal(real.status, 0, `genuine fix test must pass fails-before:\n${outputOf(real)}`);
    assert.match(real.stdout, /PASS {2}fails-before: test\/real\.mjs/, outputOf(real));

    const mixed = runFailsBefore({ root: repo, ref: baseRef, files: ['test/mixed.mjs'] });
    assert.equal(mixed.ok, false, `new tautology alongside failing new case must fail fails-before: ${JSON.stringify(mixed)}`);
    assert.match(mixed.results[0].reason ?? '', /new tautology/);

    // A new case whose title holds a value cannot be matched to its PASS line: refused, never taken as failing before.
    writeFileSync(join(repo, 'test', 'opaque.mjs'), makeSuite("await test(`sum of ${2} and 3`, () => { assert.equal(add(2, 3), 5); });"));
    const opaque = runFailsBefore({ root: repo, ref: baseRef, files: ['test/opaque.mjs'] });
    assert.equal(opaque.ok, false, `a new case with a title that is no literal passed fails-before: ${JSON.stringify(opaque)}`);
    assert.match(opaque.results[0].reason ?? '', /not one literal/);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
