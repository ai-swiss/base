#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","files"]},"title":{"en":"Core sweep tests (`test/cases/core-modules.mjs`): the minors of the core modules, each case failing on the code before its fix.","fr":"Tests du balayage du cœur (`test/cases/core-modules.mjs`): les défauts mineurs des modules du cœur, chaque cas échouant sur le code d'avant sa correction."}}
// The minors of the core modules that no other lot holds: each case fails on the code before its fix. The modules
// are imported whole and their members read inside the cases, so that a member that does not exist fails its case
// and no other.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fsModule, { chmodSync, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports as syncFsExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT, agreeFirst, allowTool, createSuite, git, requireCommands, runNode, useHermeticGit } from '../lib/harness.mjs';
import * as fsport from '../../src/core/fsport.mjs';
import * as data from '../../src/core/data.mjs';
import * as diff from '../../src/core/diff.mjs';
import * as envelope from '../../src/core/envelope.mjs';
import * as facts from '../../src/core/facts.mjs';
import * as gitCore from '../../src/core/git.mjs';
import * as hints from '../../src/core/hints.mjs';
import * as messages from '../../src/core/messages.mjs';
import * as programs from '../../src/core/programs.mjs';
import * as sources from '../../src/core/sources.mjs';
import * as subprocess from '../../src/core/subprocess.mjs';
import * as textForm from '../../src/core/text-form.mjs';
import * as runClause from '../../src/core/run-clause.mjs';
import * as addresses from '../../src/core/addresses.mjs';
import * as consent from '../../src/core/consent.mjs';
import * as hash from '../../src/core/hash.mjs';
import * as paths from '../../src/core/paths.mjs';
import * as ownedFile from '../../src/core/owned-file.mjs';

useHermeticGit();
requireCommands([{ cmd: 'git', why: 'a tag is fetched from one repository into another' }]);

// A session of its own and a process group are made by POSIX systems only.
const NOT_POSIX = 'a process group and a session of its own are POSIX';
// The program stops a process tree with taskkill on Windows only; elsewhere it signals the process group.
const NOT_WINDOWS = 'taskkill is started on Windows only';
// An App Execution Alias is a file of Windows only.
const NO_ALIAS = 'an App Execution Alias exists on Windows only';
const { test, finish, skip } = createSuite({
  summary: 'CORE MODULES', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [NOT_POSIX, NOT_WINDOWS, NO_ALIAS],
});

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const work = mkdtempSync(join(tmpdir(), 'base-sw-core-'));
const isPosix = process.platform !== 'win32';

// A program planted in a folder is this Node under another name. Started with the environment of `plantedRun`, it
// writes `started-<name>` beside itself and ends, whatever its arguments, when its folder holds the file
// `planted-here`; the Node of the suite, whose folder holds none, runs as usual.
const PLANT_HOOK = join(work, 'plant-hook.cjs');
writeFileSync(PLANT_HOOK, [
  "const { existsSync, writeFileSync } = require('node:fs');",
  "const { basename, dirname, extname, join } = require('node:path');",
  'const dir = dirname(process.execPath);',
  "if (existsSync(join(dir, 'planted-here'))) {",
  "  writeFileSync(join(dir, 'started-' + basename(process.execPath, extname(process.execPath)).toLowerCase()), process.argv.slice(1).join(' '));",
  '  process.exit(0);',
  '}',
].join('\n'));

/**
 * Plant the program `name` in `dir`; the path of the file it writes when it is started.
 * @param {string} dir @param {string} name @returns {string}
 */
function plant(dir, name) {
  const file = join(dir, isPosix ? name : `${name}.exe`);
  writeFileSync(join(dir, 'planted-here'), '');
  try {
    linkSync(process.execPath, file);
  } catch {
    copyFileSync(process.execPath, file);
  }
  return join(dir, `started-${name}`);
}

/**
 * The program run in `cwd` with `path` as its PATH, in an environment that makes a planted program say so.
 * @param {string[]} args @param {{ cwd: string, path: string, timeoutMs?: number, vars?: Record<string, string> }} where
 */
function plantedRun(args, { cwd, path, timeoutMs = 60000, vars = {} }) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PATH' && !Object.keys(vars).some((v) => v.toUpperCase() === k.toUpperCase())));
  Object.assign(env, vars);
  env.PATH = path;
  env.NODE_OPTIONS = `--require ${JSON.stringify(PLANT_HOOK)}`;
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, env, encoding: 'utf8', timeout: timeoutMs });
  if (r.error) throw r.error;
  return r;
}

/**
 * A folder with one tool, `w#tool-pick`, whose script `pick.mjs` is `script`.
 * @param {string} dir @param {string} script @returns {string}
 */
function toolFolder(dir, script) {
  mkdirSync(join(dir, 'w'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Pick\nBASE: 2.0.\n\nA folder.\n');
  writeFileSync(join(dir, 'w', 'SKILL.md'), '---\nname: w\ndescription: Pick a size.\n---\n# W\n\n## Tool: pick\nScript: pick.mjs\nInput: size, one of small, large\n\n| size | gives |\n| --- | --- |\n| small | small |\n| large | large |\n');
  writeFileSync(join(dir, 'w', 'pick.mjs'), script);
  return dir;
}

await test('R0590: a language named `constructor` is a language like any other, not a member of every object', () => {
  const r = runNode(CLI, ['--lang', 'constructor', 'version'], { timeoutMs: 30000 });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /^refused: R07 no messages: .* constructor\n$/);
  assert.doesNotMatch(r.stderr, /function|native code/);
});

await test('R0593: a path written twice in guide.edits is refused with the line that repeats it', () => {
  const line = (/** @type {string} */ path, /** @type {string} */ text) => JSON.stringify(['write', 'file', path, text]);
  const raw = [line('guide/a.md', 'one'), line('guide/b.md', 'two'), line('guide/a.md', 'three')].join('\n') + '\n';
  assert.throws(() => data.parseGuideEdits(raw), /guide\.edits line 3: the path guide\/a\.md stands on an earlier line too/);
  assert.deepEqual([...data.parseGuideEdits([line('guide/a.md', 'one'), line('guide/b.md', 'two\n')].join('\n')).entries()],
    [['guide/a.md', 'one\n'], ['guide/b.md', 'two\n']]);
});

await test('R0598: the cause of a refusal is no `cause` of an Error, which names the error behind another', () => {
  const r = new envelope.RefusalError('R02', 'kind', 'x');
  assert.equal(r.refusalCause, 'kind');
  assert.equal(r.cause, undefined);
});

await test('R0599: a row of refusals.tsv whose exit is no whole number is refused with its line', () => {
  const head = `${envelope.REFUSAL_COLUMNS.join('\t')}\n`;
  const row = (exit, ring = '2', since = '2.0', out = '') => `R01\tunknown word\t${ring}\t${exit}\tthe word\t\t${since}\t${out}\n`;
  assert.throws(() => envelope.parseRefusalRows(`${head}${row('2')}R02\tkind\t2\ttwo\t\t\t1.6\t\n`), /refusals\.tsv line 3: the exit "two"/);
  assert.throws(() => envelope.parseRefusalRows(`${head}R01\tunknown word\n`), /refusals\.tsv line 2: 2 cells/);
  assert.throws(() => envelope.parseRefusalRows(row('2')), /refusals\.tsv line 1: expected the header/);
  assert.throws(() => envelope.parseRefusalRows(`${head}${row('2', '4')}`), /line 2: the ring "4"/);
  assert.throws(() => envelope.parseRefusalRows(`${head}${row('2', '2', 'soon')}`), /line 2: since is a release/);
  assert.throws(() => envelope.parseRefusalRows(`${head}${row('2')}${row('3')}`), /line 3: this code and cause stand on an earlier line/);
  const read = envelope.parseRefusalRows(`${head}${row('2', '2+', '1.6', '2.0')}`);
  assert.deepEqual([...read.keys()], ['R01 unknown word']);
  assert.deepEqual(read.get('R01 unknown word'), { code: 'R01', cause: 'unknown word', ring: '2+', exit: 2, argument: 'the word', next: '', since: '1.6', withdrawnIn: '2.0' });
});

await test('F161: a read whose git output is over the buffer kept for it says so, apart from a failure of git', async () => {
  const { gitReadFailure } = await import('../../src/core/git.mjs');
  assert.equal(gitReadFailure('rev:HEAD', { error: Object.assign(new Error('spawnSync git ENOBUFS'), { code: 'ENOBUFS' }) }, 64 * 1024 * 1024), 'rev:HEAD: over 64 MiB of output');
  assert.equal(gitReadFailure('rev:HEAD', { error: null }, 64 * 1024 * 1024), 'rev:HEAD');
});

await test('R0603: a tag that holds `:` is never handed to git, which would write a reference of the person', async () => {
  const src = join(work, 'tag-src');
  const dst = join(work, 'tag-dst');
  mkdirSync(src);
  mkdirSync(dst);
  git(src, 'init', '-q');
  writeFileSync(join(src, 'AGENTS.md'), '# P\n');
  git(src, 'add', '.');
  git(src, 'commit', '-q', '-m', 'p');
  git(src, 'tag', 'v1');
  git(dst, 'init', '-q');
  let failed = 0;
  const fail = () => {
    failed++;
    throw new Error('not fetched');
  };
  const { startGitHttpsServer } = await import('../lib/git-https.mjs');
  const gitHttps = await startGitHttpsServer({ src });
  try {
    await assert.rejects(gitCore.fetchTagTree(dst, { repo: gitHttps.url('src'), tag: 'v1:refs/heads/planted', folder: '.', timeoutMs: 30000 }, fail), /not fetched/);
    assert.equal(failed, 1);
    assert.equal(git(dst, 'for-each-ref', '--format=%(refname)'), '', 'no reference is written in the repository of the root');
    // The same tag without the destination is fetched.
    const fetched = await gitCore.fetchTagTree(dst, { repo: gitHttps.url('src'), tag: 'v1', folder: '.', timeoutMs: 30000 }, fail);
    assert.deepEqual([...fetched.files.keys()], ['AGENTS.md']);
  } finally {
    await gitHttps.close();
  }
});

await test('R0587: writeAtomicVerified writes and verifies bytes without leaving temp files', () => {
  const root = join(work, 'tx-root');
  mkdirSync(root);
  const res = fsport.writeAtomicVerified(join(root, 'a.md'), Buffer.from('a\n'), { verify: true });
  assert.equal(res.ok, true);
  assert.deepEqual(readdirSync(root), ['a.md']);
});

await test('R0629: a process that ended while a process outside its group holds its output is answered at its time limit', async () => {
  if (!isPosix) skip(NOT_POSIX);
  // The script starts a process in a session of its own (setsid), which keeps standard output open, and ends.
  const script = [
    "const { spawn } = require('node:child_process');",
    "const c = spawn('sleep', ['20'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] });",
    'process.stdout.write(String(c.pid) + "\\n");',
    'c.unref();',
  ].join('\n');
  const t0 = Date.now();
  const res = await subprocess.runSubprocess([process.execPath, '-e', script], { timeoutMs: 1500 });
  const elapsed = Date.now() - t0;
  const held = Number.parseInt(res.stdout.toString('utf8'), 10);
  if (Number.isInteger(held)) try { process.kill(held, 'SIGKILL'); } catch { /* it has ended */ }
  assert.ok(elapsed < 10000, `the answer came after ${elapsed} ms, while the process outside the group still held the pipe`);
  assert.equal(res.started, true);
  assert.equal(res.timedOut, true);
  assert.equal(res.code, 0, 'the code is that of the process, which ended by itself');
  assert.ok(Number.isInteger(held), `what the process wrote is in the answer: ${JSON.stringify(res.stdout.toString('utf8'))}`);
});

await test('R0631: carriage return, escape and the other control characters are never printed as they are', () => {
  // An operation whose result prints member by member (the text form of the nine has forms of their own).
  const env = {
    operation: 'test', refusal: { code: 'R02', cause: 'names nothing', message: 'No such thing.', argument: 'a\rb\x1b[31mc' },
    findings: [], result: { title: 'x\ry\x1b[2Jz\x07', near: [['p\rq'], ['t\tu\nv']] }, columns: { near: ['address'] },
  };
  const { stdout, stderr } = textForm.renderTextForm(env);
  assert.equal(stdout, 'title: x\\ry\\u001b[2Jz\\u0007\nnear: 2\n  p\\rq\n  t\\tu\\nv\n');
  assert.equal(stderr, 'refused: R02 names nothing: No such thing. a\\rb\\u001b[31mc\n');
  assert.doesNotMatch(stdout + stderr, /[\x00-\x09\x0b-\x1f\x7f-\x9f]/);
});

await test('R0632: a member of a result that is an object has no rule of the text form and is a defect, never dropped', () => {
  const env = { operation: 'test', refusal: null, findings: [], result: { address: 'a', grants: { x: 1 } }, columns: {} };
  assert.throws(() => textForm.renderTextForm(env), /no rule for the member grants of the result of test/);
});

await test('R0641: the values of a call are a list of strings; an object, whose digest would follow the order of its keys, is a defect', () => {
  const digest = 'sha256:' + '1'.repeat(64);
  assert.equal(runClause.isRunWitness(runClause.runWitness(digest, 'a#tool-x', ['1', 'b'])), true);
  assert.throws(() => runClause.runWitness(digest, 'a#tool-x', { a: '1', b: '2' }), /list of strings/);
  assert.throws(() => runClause.runWitness(digest, 'a#tool-x', [1]), /list of strings/);
});

/** Run `fn` while `renameSync` of node:fs answers as `fake` does, the modules that import it included. */
async function withRename(/** @type {(real: Function, a: string, b: string) => void} */ fake, /** @type {() => Promise<void> | void} */ fn) {
  const fs = await import('node:fs');
  const { syncBuiltinESMExports } = await import('node:module');
  const real = fs.default.renameSync;
  fs.default.renameSync = (/** @type {string} */ a, /** @type {string} */ b) => fake(real, a, b);
  syncBuiltinESMExports();
  try {
    await fn();
  } finally {
    fs.default.renameSync = real;
    syncBuiltinESMExports();
  }
}
const failing = (/** @type {string} */ code) => Object.assign(new Error(code), { code });

await test('A41: a record that cannot be renamed into place leaves no temporary file beside the user record', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'base-met-'));
  const file = join(dir, 'met.jsonl');
  const met = await import('../../src/core/met.mjs');
  await withRename(() => { throw failing('EIO'); }, () => {
    assert.throws(() => met.recordMet('/r', { binding: 'plain', manifest: 'a'.repeat(64) }, { file }), /EIO/);
  });
  assert.deepEqual(readdirSync(dir), [], 'the temporary file of the record stays');
});

await test('A41: on Windows a rename another program blocks for a while is tried again, and the line is written', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'base-met-'));
  const file = join(dir, 'met.jsonl');
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: 'win32' });
  let met;
  try {
    met = await import(`../../src/core/met.mjs?as-windows`);
  } finally {
    Object.defineProperty(process, 'platform', /** @type {PropertyDescriptor} */ (platform));
  }
  let blocked = 2;
  await withRename((real, a, b) => {
    if (blocked-- > 0) throw failing('EBUSY');
    real(a, b);
  }, () => met.recordMet('/r', { binding: 'plain', manifest: 'a'.repeat(64) }, { file }));
  assert.equal(met.metLineOf('/r', { file })?.manifest, 'a'.repeat(64));
  assert.deepEqual(readdirSync(dir), ['met.jsonl']);
});

await test('C1-1282: a text that is not there is refused, never read as an empty file', () => {
  assert.throws(() => diff.diffFileLines('f.md', null, 'a\n'), TypeError);
  assert.throws(() => diff.diffFileLines('f.md', 'a\n', undefined), TypeError);
  assert.deepEqual(diff.diffFileLines('f.md', '', 'a\n'), [['f.md', '+1', 'a']]);
});

await test('C1-1287: a place filled with undefined, null or an object is a defect', () => {
  assert.throws(() => messages.fillMessage('a {n} b', { n: undefined }), /\{n\}/);
  assert.throws(() => messages.fillMessage('a {n} b', { n: null }), /\{n\}/);
  assert.throws(() => messages.fillMessage('a {n} b', { n: {} }), /\{n\}/);
  assert.equal(messages.fillMessage('a {n} {s}', { n: 2, s: 'x' }), 'a 2 x');
});

await test('C1-1284 and C1-1288: one shape of catalog in every language, and English messages that no caller can change', () => {
  const en = messages.createMessageCatalog('en');
  assert.equal(typeof en.isFallback, 'function');
  assert.equal(en.isFallback('R01 hint'), false);
  assert.equal(messages.createMessageCatalog('xx', new Map()).isFallback('R01 hint'), true);
  const table = messages.getEnglishMessages();
  assert.equal(typeof table.set, 'undefined');
  assert.equal(typeof table.get('R01 hint'), 'string');
  assert.deepEqual(messages.messagePlaces('{b} x {a} {b}'), ['{a}', '{b}']);
});

await test('R0609: the bounded distance is the distance of the hints up to its bound, and past it the bound and one', () => {
  const osa = (a, b) => {
    const [x, y] = [Array.from(a), Array.from(b)];
    const d = Array.from({ length: x.length + 1 }, (_, i) => Array.from({ length: y.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
    for (let i = 1; i <= x.length; i++) {
      for (let j = 1; j <= y.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[x.length][y.length];
  };
  let seed = 7;
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const word = () => Array.from({ length: rand(9) }, () => 'abcé'[rand(4)]).join('');
  for (let n = 0; n < 4000; n++) {
    const [a, b, max] = [word(), word(), 1 + rand(2)];
    assert.equal(hints.boundedDistance(a, b, max), Math.min(osa(a, b), max + 1), `${a} ${b} ${max}`);
  }
  assert.equal(hints.nearestWord('chekc', ['check', 'facts'], false), 'check');
});

await test('R0615: the tables of the suite are parsed on the first call that needs them, not when the reader is imported', () => {
  const script = `
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const orig = fs.readFileSync;
    const read = [];
    fs.readFileSync = (p, ...rest) => { read.push(String(p)); return orig(p, ...rest); };
    syncBuiltinESMExports();
    const m = await import(${JSON.stringify(pathToFileURL(join(REPO_ROOT, 'src', 'core', 'm', 'program.mjs')).href)});
    const onImport = read.filter((p) => /chars\\.txt|casefold\\.txt|decomp\\.txt/.test(p)).length;
    const k = m.key('Éé-x');
    const onKey = read.filter((p) => /chars\\.txt|casefold\\.txt|decomp\\.txt/.test(p)).length;
    console.log(JSON.stringify({ onImport, onKey, k }));
  `;
  const r = runNode('--input-type=module', ['-e', script], { timeoutMs: 30000 });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout);
  assert.equal(got.onImport, 0, `importing the reader parsed ${got.onImport} Unicode tables eagerly`);
  assert.ok(got.onKey >= 3, `first key() call parsed ${got.onKey} Unicode tables`);
  assert.equal(got.k, 'ééx');
});

await test('C1-1277: the head of a part ends at the end of its file, even where a section line lies past it', () => {
  const fakeFacts = { sections: [{ part: 'p', line: 9 }], fieldsByAddr: new Map() };
  const files = new Map([['p/AGENTS.md', Buffer.from('# P\n\nBASE: 2.0.\n')]]);
  assert.deepEqual(facts.partHeadRange(fakeFacts, files, 'p'), { file: 'p/AGENTS.md', first: 1, last: 3 });
  const empty = new Map([['p/AGENTS.md', Buffer.alloc(0)]]);
  assert.deepEqual(facts.partHeadRange({ sections: [], fieldsByAddr: new Map() }, empty, 'p'), { file: 'p/AGENTS.md', first: 1, last: 1 });
});

await test('C2-1364: the tools a way of working or know-how holds are found by one helper, as `run` lists them', () => {
  const state = sources.loadState('disk', { standDir: HUT });
  const holders = new Set([...state.facts.objects.values()].filter((o) => o.kind === 'tool').map((o) => o.address.slice(0, o.address.indexOf('#'))));
  assert.ok(holders.size > 0, 'examples/mountain-hut holds tools');
  for (const holder of holders) {
    const held = addresses.toolsHeldBy(state.facts, holder);
    assert.ok(held.length > 0 && held.every((a) => a.startsWith(`${holder}#tool-`)), holder);
    if (state.facts.objects.get(holder)?.kind === 'way') {
      assert.deepEqual(addresses.toolsOfWay(state.facts, holder).map(([a]) => a).filter((a) => held.includes(a)), held);
    }
  }
});

await test('V6e-1: a program is found as an absolute path in the fixed entries of PATH and outside the root; a child gets PATH without the other entries', () => {
  const root = join(work, 'programs-root');
  const outside = join(work, 'programs-bin');
  const exe = isPosix ? 'tool' : 'tool.exe';
  for (const dir of [join(root, 'sub'), outside]) mkdirSync(dir, { recursive: true });
  for (const dir of [root, join(root, 'sub'), outside]) {
    writeFileSync(join(dir, exe), '');
    chmodSync(join(dir, exe), 0o755);
  }
  const savedPath = process.env.PATH;
  const savedCwd = process.cwd();
  try {
    // The working directory, an empty entry and a relative entry are never searched.
    process.chdir(root);
    process.env.PATH = ['', '.', 'sub', outside].join(delimiter);
    assert.deepEqual(programs.resolveProgram('tool', [root]), { path: join(outside, exe), fault: null });
    assert.deepEqual(programs.resolveProgram(`sub${isPosix ? '/' : '\\'}tool`, [root]), { path: null, fault: 'not found' });
    assert.deepEqual(programs.resolveProgram('absent', [root]), { path: null, fault: 'not found' });
    // A program found at or below the root, by an entry or by its absolute name, is refused, never passed over.
    process.env.PATH = [join(root, 'sub'), outside].join(delimiter);
    assert.deepEqual(programs.resolveProgram('tool', [root]), { path: null, fault: 'inside the root', found: join(root, 'sub', exe) });
    assert.deepEqual(programs.resolveProgram(join(outside, exe), [root]), { path: join(outside, exe), fault: null });
    assert.deepEqual(programs.resolveProgram(join(root, exe), [root]), { path: null, fault: 'inside the root', found: join(root, exe) });
    assert.throws(() => programs.runProgramSync('tool', [], {}, [root]), (/** @type {any} */ e) => e.code === 'R04' && e.refusalCause === 'not read' && e.argument === 'program inside the root: tool');
    const absent = /** @type {NodeJS.ErrnoException | undefined} */ (programs.runProgramSync('absent', [], { encoding: 'utf8' }, [root]).error);
    assert.equal(absent?.code, 'ENOENT');
    // The PATH of a child keeps only the fixed entries outside the root; every other variable stays.
    const env = programs.childEnv({ PATH: ['', '.', 'sub', root, join(root, 'sub'), outside].join(delimiter), SystemRoot: 'C:\\Windows', OTHER: 'x' }, [root]);
    assert.deepEqual(env, { PATH: outside, SystemRoot: 'C:\\Windows', OTHER: 'x' });
  } finally {
    process.env.PATH = savedPath;
    process.chdir(savedCwd);
  }
});

await test('V6e-2: a git planted at the root of a folder is never started, from the working directory, an empty entry of PATH or an entry inside the root', () => {
  const root = join(work, 'planted-git');
  mkdirSync(root);
  writeFileSync(join(root, 'AGENTS.md'), '# Planted\nBASE: 2.0.\n\nA folder.\n');
  git(root, 'init', '-q');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'one');
  const started = plant(root, 'git');
  const callerPath = process.env.PATH;
  // From the root, with an empty entry first: Windows looks in the working directory first, POSIX in the empty entry.
  const fromRoot = plantedRun(['--state', 'rev:HEAD', 'check'], { cwd: root, path: `${delimiter}${callerPath}` });
  assert.ok(!existsSync(started), `the git of the folder was started: ${fromRoot.stdout}${fromRoot.stderr}`);
  assert.equal(fromRoot.status, 0, fromRoot.stdout + fromRoot.stderr);
  // An entry of PATH inside the root finds the planted git first: refused, never started.
  const inPath = plantedRun(['--state', 'rev:HEAD', 'check'], { cwd: root, path: `${root}${delimiter}${callerPath}` });
  assert.ok(!existsSync(started), `the git of the folder was started: ${inPath.stdout}${inPath.stderr}`);
  assert.equal(inPath.status, 3, inPath.stdout + inPath.stderr);
  assert.match(inPath.stderr, /^refused: R04 not read: .* program inside the root: git$/m);
});

await test('V6e-3: an interpreter planted at the root of a folder is no interpreter (R06), never started', async () => {
  const root = toolFolder(join(work, 'planted-node'), "process.stdout.write(process.argv[2] + '\\n');\n");
  const started = plant(root, 'node');
  await agreeFirst(root);
  const r = plantedRun(['-C', root, 'run', 'w#tool-pick', 'small', '--allowances', allowTool(root, 'w#tool-pick')], { cwd: work, path: `${root}${delimiter}${process.env.PATH}` });
  assert.ok(!existsSync(started), `the node of the folder was started: ${r.stdout}${r.stderr}`);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /^refused: R06 no interpreter: .*planted-node[\\/]node(?:\.exe)?$/m);
});

await test('V6e-4: a taskkill planted at the root is never started, and a tool past its time limit is stopped with the processes it started', async () => {
  if (isPosix) skip(NOT_WINDOWS);
  const late = join(work, 'late-grandchild');
  const grandchild = `setTimeout(() => require('node:fs').writeFileSync(${JSON.stringify(late)}, 'x'), 4000)`;
  const script = [
    "import { spawn } from 'node:child_process';",
    `spawn(process.execPath, ['-e', ${JSON.stringify(grandchild)}], { stdio: 'ignore' });`,
    'setTimeout(() => {}, 30000);',
  ].join('\n');
  const root = toolFolder(join(work, 'planted-taskkill'), script);
  const config = join(work, 'time-limit-1.json');
  writeFileSync(config, '{"time_limit": 2}\n');
  const started = plant(root, 'taskkill');
  await agreeFirst(root);
  const r = plantedRun(['-C', root, '--config', config, 'run', 'w#tool-pick', 'small', '--allowances', allowTool(root, 'w#tool-pick')], { cwd: root, path: process.env.PATH });
  assert.ok(!existsSync(started), `the taskkill of the folder was started: ${r.stdout}${r.stderr}`);
  // A run past its time limit is a result (Part 1, I.6.4): exit 1, no refusal, its effect unknown.
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.doesNotMatch(r.stderr, /^refused: /m);
  assert.match(r.stdout, /^executed: interrupted; its effect is unknown$/m);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
  assert.ok(!existsSync(late), 'the process the tool started was stopped with it');
});

/**
 * An App Execution Alias of this machine, in the WindowsApps folder of any of its users, or null: a link whose target
 * cannot be opened, the form in which Node shows the reparse tag APPEXECLINK.
 * @returns {string | null}
 */
function aliasOfThisMachine() {
  const users = join(process.env.SystemDrive ? `${process.env.SystemDrive}\\` : 'C:\\', 'Users');
  const folders = listOf(users).map((person) => join(users, person, 'AppData', 'Local', 'Microsoft', 'WindowsApps'));
  const files = folders.flatMap((apps) => listOf(apps).filter((n) => n.toLowerCase().endsWith('.exe')).map((n) => join(apps, n)));
  return files.find(isUnopenableLink) ?? null;
}

/** The names in a folder, none where it cannot be listed. @param {string} dir @returns {string[]} */
function listOf(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/** A link whose target cannot be opened. @param {string} file @returns {boolean} */
function isUnopenableLink(file) {
  try {
    if (!lstatSync(file).isSymbolicLink()) return false;
    statSync(file);
    return false;
  } catch (err) {
    return /** @type {NodeJS.ErrnoException} */ (err).code === 'EACCES';
  }
}

await test('V6a-1: on Windows a program that resolves to an App Execution Alias is refused with that cause, never started', async () => {
  if (isPosix) skip(NO_ALIAS);
  // A program of %LOCALAPPDATA%\Microsoft\WindowsApps, the folder of the aliases, first in PATH: the interpreter of a
  // tool is refused, R06 with the cause, and git is refused, R04.
  const local = join(work, 'alias-local');
  const apps = join(local, 'Microsoft', 'WindowsApps');
  mkdirSync(apps, { recursive: true });
  const startedNode = plant(apps, 'node');
  const root = toolFolder(join(work, 'alias-tool'), "process.stdout.write(process.argv[2] + '\\n');\n");
  // The run clause comes first (agreed code, an allowance): the interpreter is resolved for a call that may run.
  await agreeFirst(root);
  const r = plantedRun(['-C', root, 'run', 'w#tool-pick', 'small', '--allowances', allowTool(root, 'w#tool-pick')], { cwd: work, path: `${apps}${delimiter}${process.env.PATH}`, vars: { LOCALAPPDATA: local } });
  assert.ok(!existsSync(startedNode), `the node of WindowsApps was started: ${r.stdout}${r.stderr}`);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  const noInterpreter = /^refused: R06 no interpreter: .* .*WindowsApps\\node\.exe$/m;
  assert.match(r.stderr, noInterpreter);
  // The folder is known by its names, not by LOCALAPPDATA, which the caller sets and a private home replaces.
  const moved = plantedRun(['-C', root, 'run', 'w#tool-pick', 'small', '--allowances', allowTool(root, 'w#tool-pick')], { cwd: work, path: `${apps}${delimiter}${process.env.PATH}`, vars: { LOCALAPPDATA: join(work, 'alias-elsewhere') } });
  assert.ok(!existsSync(startedNode), `the node of WindowsApps was started under another LOCALAPPDATA: ${moved.stdout}${moved.stderr}`);
  assert.match(moved.stderr, noInterpreter);
  const startedGit = plant(apps, 'git');
  git(root, 'init', '-q');
  const g = plantedRun(['-C', root, '--state', 'rev:HEAD', 'check'], { cwd: work, path: `${apps}${delimiter}${process.env.PATH}`, vars: { LOCALAPPDATA: local } });
  assert.ok(!existsSync(startedGit), `the git of WindowsApps was started: ${g.stdout}${g.stderr}`);
  assert.equal(g.status, 3, g.stdout + g.stderr);
  assert.match(g.stderr, /^refused: R04 not read: .* program is an App Execution Alias: git$/m);
  // A real alias, by its reparse tag, wherever it lies: refused, not passed over as a file that cannot be read.
  const alias = aliasOfThisMachine();
  if (alias === null) {
    process.stdout.write('  (no App Execution Alias on this machine: the reparse tag of a real one was not tried)\n');
    return;
  }
  const savedPath = process.env.PATH;
  try {
    process.env.PATH = dirname(alias);
    assert.deepEqual(programs.resolveProgram(basename(alias, '.exe')), { path: null, fault: 'app execution alias', found: alias });
  } finally {
    process.env.PATH = savedPath;
  }
});

// The identity of a file at each place that compares two: a pair of NTFS file numbers that one JavaScript number
// cannot tell apart, and two numbers 0, which a volume that numbers no file gives to every file. The system calls are
// made to answer them as the system would: whole in a status in bigint form, rounded in a status of numbers.
const [WIDE_A, WIDE_B] = [2n ** 53n + 1n, 2n ** 53n];
const NUMBER_PAIRS = /** @type {const} */ ([['a pair above 2^53', WIDE_A, WIDE_B], ['two numbers 0', 0n, 0n]]);

/**
 * Run `fn` while the status calls of node:fs (those of `calls`) answer, for the names in `ino` and `dev` (`fd` for any
 * descriptor), that number in place of the system's: whole in a status in bigint form, rounded in a status of numbers.
 * A name of `alias` is answered with the status of the name it maps to.
 * @param {{ ino?: Map<unknown, bigint>, dev?: Map<unknown, bigint>, alias?: Map<unknown, string>, calls?: string[] }} given
 * @param {() => void} fn
 */
function withStatusNumbers({ ino = new Map(), dev = new Map(), alias = new Map(), calls = ['lstatSync', 'statSync', 'fstatSync'] }, fn) {
  const saved = calls.map((c) => /** @type {any} */ (fsModule)[c]);
  calls.forEach((c, i) => {
    /** @type {any} */ (fsModule)[c] = (/** @type {any} */ at, /** @type {any} */ opts) => {
      const st = saved[i](alias.get(at) ?? at, opts);
      const key = c === 'fstatSync' ? 'fd' : at;
      const as = (/** @type {bigint} */ n) => (opts?.bigint ? n : Number(n));
      const changed = {};
      if (ino.has(key)) Object.assign(changed, { ino: as(/** @type {bigint} */ (ino.get(key))) });
      if (dev.has(key)) Object.assign(changed, { dev: as(/** @type {bigint} */ (dev.get(key))) });
      return Object.assign(Object.create(Object.getPrototypeOf(st)), st, changed);
    };
  });
  syncFsExports();
  try {
    fn();
  } finally {
    calls.forEach((c, i) => { /** @type {any} */ (fsModule)[c] = saved[i]; });
    syncFsExports();
  }
}

await test('S4: a file of the person is read only where the name opens the file opened, never on two file numbers a number joins or two numbers 0', () => {
  for (const [label, opened, named] of NUMBER_PAIRS) {
    const dir = mkdtempSync(join(work, 'owned-'));
    const file = join(dir, 'config.json');
    writeFileSync(file, '{}\n', { mode: 0o600 });
    const real = join(fsModule.realpathSync.native(dir), 'config.json');
    withStatusNumbers({ ino: new Map([['fd', opened], [real, named]]) }, () => {
      assert.throws(() => ownedFile.readOwnedBytesNoFollow(file, 'config.json'), (/** @type {any} */ e) => e.code === 'R07', `${label}: the file was read as the one its name opens`);
    });
    assert.equal(ownedFile.readOwnedBytesNoFollow(file, 'config.json').toString('utf8'), '{}\n');
  }
});

await test('S4: a volume ignores case only where the name in the other case opens the same file, never on two file numbers a number joins or two numbers 0', () => {
  for (const [label, asked, flipped] of NUMBER_PAIRS) {
    const dir = join(mkdtempSync(join(work, 'case-')), 'Folder');
    mkdirSync(dir);
    const other = join(dirname(dir), 'fOLDER');
    withStatusNumbers({ ino: new Map([[dir, asked], [other, flipped]]), alias: new Map([[other, dir]]) }, () => {
      assert.equal(paths.ignoresCase(dir), false, `${label}: two files were taken for one, and the volume for one that ignores case`);
    });
  }
});

await test('S4: the side store is on the volume of the folder only where the two volumes are one, never on two volume numbers a number joins', () => {
  const root = fsModule.realpathSync.native(mkdtempSync(join(work, 'volume-')));
  const side = join(root, '.base');
  mkdirSync(side);
  withStatusNumbers({ dev: new Map([[side, WIDE_A], [root, WIDE_B]]), calls: ['statSync'] }, () => {
    assert.equal(new fsport.DiskPort(root).probeLinks('.base'), 'the side store lies on another volume than the folder');
  });
  assert.notEqual(new fsport.DiskPort(root).probeLinks('.base'), 'the side store lies on another volume than the folder');
});

await test('S4: a lock or a temporary file is removed by its identity only where it proves the file, and two numbers 0 prove it by the digest alone', () => {
  const root = fsModule.realpathSync.native(mkdtempSync(join(work, 'unlink-')));
  const lock = join(root, 'kept.lock');
  writeFileSync(lock, 'lock\n');
  const port = new fsport.DiskPort(root);
  withStatusNumbers({ ino: new Map([[lock, 0n]]) }, () => {
    const id = port.identity('kept.lock');
    assert.match(String(id), /:0$/);
    assert.equal(port.unlinkIfIdentity('kept.lock', id), 'mismatch', 'a file was removed on an identity whose file number is 0');
    if (fsModule.constants.O_NOFOLLOW) {
      assert.equal(port.unlinkIfIdentity('kept.lock', id, 'f'.repeat(64)), 'mismatch');
      assert.equal(existsSync(lock), true);
      assert.equal(port.unlinkIfIdentity('kept.lock', id, hash.sha256Hex(Buffer.from('lock\n'))), 'ok', 'the digest of the file made did not prove it');
    } else {
      // Without O_NOFOLLOW (Windows), a volume with file number 0 cannot prove the opened descriptor against a link race: fail closed.
      assert.equal(port.unlinkIfIdentity('kept.lock', id, 'f'.repeat(64)), 'ENOFILEID');
      assert.equal(port.unlinkIfIdentity('kept.lock', id, hash.sha256Hex(Buffer.from('lock\n'))), 'ENOFILEID');
      assert.equal(existsSync(lock), true);
    }
  });
  if (fsModule.constants.O_NOFOLLOW) assert.equal(existsSync(lock), false);
});

await test('S4: a line appended to a day of the undone store is proven in its file only by a file number that is not 0', () => {
  const steps = consent.purgeSteps('.base');
  const line = (/** @type {string} */ id) => ({ ap: { day: '2026-12-08.jsonl', bytes: Buffer.from('{}\n'), back: 'done', id }, uw: { x: 1 } });
  assert.equal(steps.apCheck(line('16777220:0'), { identity: () => '16777220:0' }), 'apLine', 'two identities with the file number 0 were taken for one file');
  assert.equal(steps.apCheck(line(`1:${WIDE_A}`), { identity: () => `1:${WIDE_B}` }), 'apLine');
  assert.equal(steps.apCheck(line(`1:${WIDE_A}`), { identity: () => `1:${WIDE_A}` }), 'done');
});

await test('S4: two names open one file only by one volume and one file number that is not 0, compared whole', async () => {
  const root = mkdtempSync(join(work, 'entry-'));
  const [a, b] = [join(root, 'a'), join(root, 'b')];
  writeFileSync(a, 'a');
  writeFileSync(b, 'b');
  for (const [label, first, second] of NUMBER_PAIRS) {
    withStatusNumbers({ ino: new Map([[a, first], [b, second]]), dev: new Map([[a, 7n], [b, 7n]]) }, () => {
      assert.equal(fsport.sameEntry(a, b), false, `${label}: two files were taken for one entry`);
    });
  }
  const fileIdentity = await import('../../src/core/file-identity.mjs');
  assert.throws(() => fileIdentity.sameFile(/** @type {any} */ ({ dev: 1n, ino: Number(WIDE_A) }), /** @type {any} */ ({ dev: 1n, ino: Number(WIDE_B) })), TypeError, 'file numbers given as numbers were compared');
});

rmSync(work, { recursive: true, force: true });
finish();
