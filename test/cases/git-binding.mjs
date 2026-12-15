#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Git binding tests (`test/cases/git-binding.mjs`): the locks of git wait their time limit then refuse busy, change names commit and not_agree, why calls rev-parse once.","fr":"Tests de la liaison git (`test/cases/git-binding.mjs`): les verrous de git attendent leur délai puis refusent busy, change nomme commit et not_agree, why appelle rev-parse une fois."}}
// The git binding of lot V5ra (Part 1, I.3.5, I.3.8, I.4.2 rows 6 and 8, I.5.4, I.5.7): the lock files of git that a
// keep waits for and then refuses with R05 `busy`; the state line `busy` of each of them on every answer; the members
// `commit` and `not_agree` of `change`; the state line `agreed-outside-base`; the temporary index of a keep that is
// refused; and `why`, which makes one call of git, `rev-parse --show-toplevel`, in every binding.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

import { keepAgreed, openAgreed, refusalOf } from '../../src/core/agreed.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';
import { REPO_ROOT, createSuite, git, useHermeticGit, realPath } from '../lib/harness.mjs';
import { shellWord } from '../../scripts/lib/shell.mjs';

useHermeticGit();
const { test, finish, skip } = createSuite({
  summary: 'GIT BINDING',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
  allowedSkips: ['git runs no shell script hook on Windows'],
});

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const RULE = '.#standard-evening-dinner-timing';

/** @type {string[]} */
const dirs = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
/** A new folder, by its real path: the program names the files of git by theirs. */
function fresh() {
  const d = mkdtempSync(join(tmpdir(), 'base-v5ra-'));
  dirs.push(d);
  return realPath(d);
}
/** @param {string} dir @param {Record<string, string>} files */
function put(dir, files) {
  for (const [p, t] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), t);
  }
}
/** A repository whose folder `root`, below its top, holds `files`: the root of the calls. @param {Record<string, string>} files */
function repoWith(files) {
  const top = fresh();
  git(top, 'init', '-q', '-b', 'main');
  put(join(top, 'root'), files);
  return { top, root: join(top, 'root') };
}
/** A keep of the layer under consent, its options as the test gives them. @param {string} root @param {any} opts */
const keep = (root, opts) => keepAgreed(root, opts);
/** The named paths of a proposal. @param {Record<string, string | null>} o */
const bytesOf = (o) => new Map(Object.entries(o).map(([p, t]) => [p, t === null ? null : Buffer.from(t)]));
/** A witness of the print numbered n, one digit. @param {number} n */
const witness = (n) => `v3:${String(n).repeat(32)}`;
/** The first agreement of `files` at `root`, as the keep of a first print makes it. @param {string} root @param {Record<string, string>} files */
function firstKeep(root, files) {
  const out = keep(root, { named: bytesOf(files), witness: witness(1), base: 'none' });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  return openAgreed(root);
}
/** The program from its source, as a person calls it. */
const base = (/** @type {string} */ dir, /** @type {string[]} */ args, /** @type {object} */ opts = {}) => spawnSync(process.execPath, [CLI, '--json', '-C', dir, ...args], { encoding: 'utf8', timeout: 120000, ...opts });
const json = (/** @type {string} */ dir, /** @type {string[]} */ args, /** @type {object} */ opts = {}) => {
  const r = base(dir, args, opts);
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} gave no envelope (exit ${r.status}): ${(r.stdout + r.stderr).slice(0, 400)}`);
  }
};
/** The hut, in a repository, agreed by `change` and `keep` as a person agrees it. */
function agreedHut() {
  const top = fresh();
  git(top, 'init', '-q', '-b', 'main');
  cpSync(HUT, top, { recursive: true });
  const shown = json(top, ['change']);
  assert.ok(shown.result && shown.result.witness, `the first change of the hut gave no witness: ${JSON.stringify(shown.refusal)}`);
  const kept = json(top, ['keep', shown.result.witness]);
  assert.equal(kept.exit, 0, `the first keep of the hut: ${JSON.stringify(kept.refusal)}`);
  return top;
}
/** A process that removes `file` after `ms` milliseconds, while this one waits in a step of the keep. */
/** @param {string} file @param {number} ms */
function removeLater(file, ms) {
  const child = spawn(process.execPath, ['-e', `setTimeout(() => { try { require('node:fs').unlinkSync(${JSON.stringify(file)}); } catch {} }, ${ms});`], { stdio: 'ignore' });
  return new Promise((done) => child.on('exit', done));
}
const temporaryIndexes = (/** @type {string} */ top) => {
  try {
    return readdirSync(join(top, '.git', 'base')).filter((f) => f.startsWith('index.'));
  } catch {
    return [];
  }
};

// ---------------------------------------------------------------------------------------------------------------
// The lock files of git.

await test('keep: an index.lock that stands is waited for lock_time_limit seconds, then R05 busy naming the file and its content; nothing is committed or placed', () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  const K = firstKeep(root, { 'a.md': 'A0\n' });
  const lock = join(top, '.git', 'index.lock');
  writeFileSync(lock, 'held by an editor\n');
  const t0 = Date.now();
  const out = keep(root, { named: bytesOf({ 'a.md': 'A1\n' }), witness: witness(2), base: K.id, timeLimits: { lock: 1, rename: 10 } });
  const waited = Date.now() - t0;
  assert.deepEqual([out.kind, out.cause], ['refused', 'busy'], `a keep went on past index.lock: ${JSON.stringify(out)}`);
  assert.equal(out.argument, lock);
  assert.ok(waited >= 1000, `the keep did not wait lock_time_limit seconds (${waited} ms)`);
  const refusal = /** @type {any} */ (refusalOf(out, root));
  assert.deepEqual([refusal.code, refusal.refusalCause], ['R05', 'busy']);
  assert.equal(refusal.argument, `${lock} held by an editor`);
  assert.equal(openAgreed(root).id, K.id, 'a commit was made past index.lock');
  assert.equal(readFileSync(join(root, 'a.md'), 'utf8'), 'A0\n');
  assert.deepEqual(temporaryIndexes(top), []);
});

await test('keep: an index.lock that its holder removes during the wait lets the keep commit', async () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  const K = firstKeep(root, { 'a.md': 'A0\n' });
  const lock = join(top, '.git', 'index.lock');
  writeFileSync(lock, '');
  const gone = removeLater(lock, 300);
  const out = keep(root, { named: bytesOf({ 'a.md': 'A1\n' }), witness: witness(2), base: K.id, timeLimits: { lock: 20, rename: 10 } });
  await gone;
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  assert.notEqual(openAgreed(root).id, K.id);
});

await test('keep: the .lock of the ref that update-ref meets is waited for, then R05 busy; one removed during the wait lets the keep commit', async () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  const K = firstKeep(root, { 'a.md': 'A0\n' });
  const refLock = join(top, '.git', 'refs', 'heads', 'main.lock');
  // The lock appears once the tests before the commit have passed: git's own `update-ref` meets it.
  const atUpdateRef = (/** @type {() => void} */ then) => (/** @type {number} */ _n, /** @type {string} */ what, /** @type {string} */ p) => {
    if (what === 'git' && p === 'update-ref' && !existsSync(refLock)) {
      writeFileSync(refLock, 'another git\n');
      then();
    }
  };
  let gone = null;
  const passed = keep(root, { named: bytesOf({ 'a.md': 'A1\n' }), witness: witness(2), base: K.id, timeLimits: { lock: 20, rename: 10 }, onCall: atUpdateRef(() => { gone = removeLater(refLock, 300); }) });
  await gone;
  assert.equal(passed.kind, 'kept', `update-ref did not retry while the ref was locked: ${JSON.stringify(passed)}`);

  const K2 = openAgreed(root);
  const t0 = Date.now();
  const held = keep(root, { named: bytesOf({ 'a.md': 'A2\n' }), witness: witness(3), base: K2.id, timeLimits: { lock: 1, rename: 10 }, onCall: atUpdateRef(() => {}) });
  assert.deepEqual([held.kind, held.cause], ['refused', 'busy'], JSON.stringify(held));
  assert.match(held.argument, /main\.lock$/);
  assert.ok(Date.now() - t0 >= 1000, 'the keep did not wait for the ref');
  assert.equal(openAgreed(root).id, K2.id);
  assert.deepEqual(temporaryIndexes(top), [], 'the refused keep left its temporary index');
  unlinkSync(refLock);
});

await test('lookups: every answer carries the state line busy for index.lock, HEAD.lock and the .lock of the ref of HEAD while one stands', () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  firstKeep(root, { 'a.md': 'A0\n' });
  const busy = () => openAgreed(root).lines().filter((l) => l.id === 'busy').map((l) => l.line);
  assert.deepEqual(busy(), []);
  const locks = [join(top, '.git', 'index.lock'), join(top, '.git', 'HEAD.lock'), join(top, '.git', 'refs', 'heads', 'main.lock')];
  for (const f of locks) {
    writeFileSync(f, '');
    assert.deepEqual(busy(), [`busy: ${f}`], `no line busy for ${f}`);
    unlinkSync(f);
  }
  // On a folder whose HEAD is unborn too.
  const unborn = repoWith({ 'a.md': 'A0\n' });
  writeFileSync(join(unborn.top, '.git', 'index.lock'), '');
  assert.ok(openAgreed(unborn.root).lines().some((l) => l.id === 'busy' && l.line === `busy: ${join(unborn.top, '.git', 'index.lock')}`));

  const hut = agreedHut();
  writeFileSync(join(hut, '.git', 'index.lock'), '');
  const at = json(hut, ['at', 'reception']);
  assert.ok(at.head.some((/** @type {any} */ h) => h.id === 'busy' && h.arguments[0] === join(hut, '.git', 'index.lock')), `at carries no busy: ${JSON.stringify(at.head)}`);
});

await test('keep: a keep refused after its temporary index was made (no git identity) leaves no temporary index', () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  const K = firstKeep(root, { 'a.md': 'A0\n' });
  git(top, 'config', '--unset', 'user.name');
  git(top, 'config', '--unset', 'user.email');
  git(top, 'config', 'user.useConfigOnly', 'true');
  const saved = { HOME: process.env.HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, APPDATA: process.env.APPDATA, EMAIL: process.env.EMAIL };
  const empty = fresh();
  Object.assign(process.env, { HOME: empty, XDG_CONFIG_HOME: join(empty, '.config'), APPDATA: join(empty, '.config') });
  delete process.env.EMAIL;
  let out;
  try {
    out = keep(root, { named: bytesOf({ 'a.md': 'A1\n' }), witness: witness(2), base: K.id });
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
  assert.deepEqual([out.kind, out.cause], ['refused', 'no git identity'], JSON.stringify(out));
  assert.deepEqual(temporaryIndexes(top), [], 'the refused keep left its temporary index in .git/base/');
});

// ---------------------------------------------------------------------------------------------------------------
// `change`: what a keep would commit.

await test('change: commit gives the branch and the first line keep then writes; not_agree the reason where git must commit; null where keep makes no commit', () => {
  const top = agreedHut();
  const text = readFileSync(join(top, 'policy.md'), 'utf8');
  writeFileSync(join(top, 'policy.md'), text.replace('CHF 40 per bed', 'CHF 45 per bed'));
  const shown = json(top, ['change', '--only', 'policy.md']);
  assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
  assert.deepEqual([shown.result.commit, shown.result.not_agree], [{ branch: 'main', subject: 'base keep: 1 change', repository: null }, null]);
  const kept = json(top, ['keep', shown.result.witness, '--only', 'policy.md']);
  assert.equal(kept.exit, 0, JSON.stringify(kept.refusal));
  assert.equal(git(top, 'log', '-1', '--format=%s').trim(), shown.result.commit.subject, 'the subject keep wrote is not the one change printed');

  git(top, 'config', 'commit.gpgsign', 'true');
  writeFileSync(join(top, 'policy.md'), text);
  const signed = json(top, ['change', '--only', 'policy.md']);
  assert.deepEqual([signed.result.commit, signed.result.not_agree], [null, 'commit.gpgsign is true']);
  git(top, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(top, 'policy.md'), text.replace('CHF 40 per bed', 'CHF 45 per bed'));

  const nothing = json(top, ['change', '--only', 'AGENTS.md']);
  assert.deepEqual([nothing.result.commit, nothing.result.not_agree], [null, null], 'a print that changes no blob gives a commit');

  const plain = fresh();
  cpSync(HUT, plain, { recursive: true });
  const outside = json(plain, ['change']);
  assert.deepEqual([outside.result.commit, outside.result.not_agree], [null, null], 'the plain binding gives a commit');
});

await test('change: a first agreement under git commits on the branch HEAD names; a print that refreshes pages alone gives base keep: pages refreshed, and keep writes it', () => {
  const top = fresh();
  git(top, 'init', '-q', '-b', 'trunk');
  cpSync(HUT, top, { recursive: true });
  const first = json(top, ['change']);
  assert.equal(first.result.commit.branch, 'trunk');
  assert.match(first.result.commit.subject, /^base keep: \d+ changes$/);
  assert.equal(json(top, ['keep', first.result.witness]).exit, 0);

  // A page that HEAD holds with other bytes than the generated ones: the next print refreshes it, and nothing else.
  writeFileSync(join(top, 'INDEX.md'), readFileSync(join(top, 'INDEX.md'), 'utf8').replace('This page is a list', 'This page was a list'));
  git(top, 'commit', '-q', '-am', 'a page by hand');
  const pages = json(top, ['change']);
  assert.deepEqual(pages.result.pages.refresh, ['INDEX.md'], JSON.stringify(pages.result.pages));
  assert.deepEqual(pages.result.commit, { branch: 'trunk', subject: 'base keep: pages refreshed', repository: null });
  assert.equal(json(top, ['keep', pages.result.witness]).exit, 0);
  assert.equal(git(top, 'log', '-1', '--format=%s').trim(), 'base keep: pages refreshed');

  git(top, 'checkout', '-q', '--detach');
  writeFileSync(join(top, 'policy.md'), `${readFileSync(join(top, 'policy.md'), 'utf8')}\nOne more line.\n`);
  assert.equal(json(top, ['change', '--only', 'policy.md']).result.commit, null, 'a detached HEAD, where keep is refused, gives a commit');
});

// ---------------------------------------------------------------------------------------------------------------
// The state line agreed-outside-base.

await test('agreed-outside-base: the commits after the last Base-Kept trailer that touch the agreed set, then that commit; none on HEAD of a keep, none for other paths', () => {
  const { top, root } = repoWith({ 'a.md': 'A0\n', 'b.md': 'B0\n' });
  firstKeep(root, { 'a.md': 'A0\n', 'b.md': 'B0\n' });
  const trailer = git(top, 'rev-parse', 'HEAD').trim();
  const outside = (/** @type {string[]} */ agreed) => openAgreed(root).lines({ agreed }).filter((l) => l.id === 'agreed-outside-base');
  assert.deepEqual(outside(['a.md']), [], 'HEAD carries the trailer: nothing is outside');
  writeFileSync(join(root, 'b.md'), 'B1\n');
  git(top, 'commit', '-q', '-am', 'b by hand');
  assert.deepEqual(outside(['a.md']), [], 'a commit that touches no agreed path counts');
  writeFileSync(join(root, 'a.md'), 'A1\n');
  git(top, 'commit', '-q', '-am', 'a by hand');
  assert.deepEqual(outside(['a.md']), [{ id: 'agreed-outside-base', line: `agreed outside base: 1, ${trailer}`, arguments: ['1', trailer] }]);
  assert.deepEqual(outside(['a.md', 'b.md']).map((l) => l.arguments), [['2', trailer]]);
  assert.ok(!openAgreed(root).lines().some((l) => l.id === 'agreed-outside-base'), 'a lookup, which gives no agreed set, carries the line');

  // A repository no keep ever committed to: every commit that touches the agreed set, and no commit argument.
  const byHand = repoWith({ 'a.md': 'A0\n' });
  git(byHand.top, 'add', '-A');
  git(byHand.top, 'commit', '-q', '-m', 'one');
  writeFileSync(join(byHand.root, 'a.md'), 'A1\n');
  git(byHand.top, 'commit', '-q', '-am', 'two');
  assert.deepEqual(openAgreed(byHand.root).lines({ agreed: ['a.md'] }).filter((l) => l.id === 'agreed-outside-base').map((l) => l.line), ['agreed outside base: 2']);
});

// ---------------------------------------------------------------------------------------------------------------
// The calls of git, logged by a wrapper named git first on PATH.

const TABLE = new Set(['version', 'config', 'rev-parse', 'rev-list', 'log', 'symbolic-ref', 'ls-tree', 'cat-file', 'check-attr', 'check-ignore', 'ls-files', 'var', 'read-tree', 'unpack-objects', 'update-index', 'write-tree', 'commit-tree', 'update-ref']);
/** Run `fn` with a git first on PATH that logs each call, then runs git; the calls as arrays of arguments. */
/** @param {() => void} fn */
async function loggedCalls(fn) {
  const real = resolveProgram('git').path;
  const wrapDir = fresh();
  const log = join(wrapDir, 'calls.log');
  writeFileSync(join(wrapDir, 'git'), `#!/bin/sh\n{ printf 'ARGS'; for a in "$@"; do printf '\\037%s' "$a"; done; printf '\\n'; } >> ${shellWord(log)}\nexec ${shellWord(/** @type {string} */ (real))} "$@"\n`);
  chmodSync(join(wrapDir, 'git'), 0o755);
  const before = process.env.PATH;
  process.env.PATH = `${wrapDir}${delimiter}${before}`;
  try {
    await fn();
  } finally {
    process.env.PATH = before;
  }
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\u001f').slice(1));
}
/** The subcommand of a logged call, after its `-C` and `-c` options, and the values of its `-c` options. */
/** @param {string[]} args */
function shape(args) {
  let i = 0;
  const fixed = [];
  while (i < args.length && (args[i] === '-C' || args[i] === '-c')) {
    if (args[i] === '-c') fixed.push(args[i + 1]);
    i += 2;
  }
  return { sub: args[i], rest: args.slice(i + 1), fixed };
}

await test('why: in a plain folder it makes exactly one call of git, rev-parse --show-toplevel, with the fixed options; in a repository history is given', async () => {
  if (process.platform === 'win32') return skip('git runs no shell script hook on Windows');
  const plain = fresh();
  cpSync(HUT, plain, { recursive: true });
  /** @type {any} */
  let answer = null;
  const calls = await loggedCalls(() => { answer = json(plain, ['why', RULE]); });
  assert.equal(answer.exit, 0, JSON.stringify(answer.refusal));
  assert.equal(answer.result.history, null);
  assert.equal(calls.length, 1, `why made ${calls.length} calls of git: ${calls.map((c) => c.join(' ')).join(' | ')}`);
  const { sub, rest, fixed } = shape(calls[0]);
  assert.deepEqual([sub, ...rest], ['rev-parse', '--show-toplevel']);
  assert.ok(fixed.some((f) => f.startsWith('core.hooksPath=')) && fixed.includes('core.fsmonitor=false'), `the call lacks the fixed options: ${calls[0].join(' ')}`);

  const hut = agreedHut();
  assert.match(json(hut, ['why', RULE]).result.history, /^git log -L ['"]?\d+,\d+:/);
});

await test('the closed table: the lock test of a keep, the state lines with the agreed set and the plan of change make no call outside the table', async () => {
  if (process.platform === 'win32') return skip('git runs no shell script hook on Windows');
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  const K = firstKeep(root, { 'a.md': 'A0\n' });
  writeFileSync(join(root, 'a.md'), 'A1\n');
  git(top, 'commit', '-q', '-am', 'by hand');
  const calls = await loggedCalls(() => {
    const K2 = /** @type {any} */ (openAgreed(root));
    K2.lines({ agreed: ['a.md'] });
    K2.commitPlan(bytesOf({ 'a.md': 'A2\n' }));
    assert.equal(keep(root, { named: bytesOf({ 'a.md': 'A2\n' }), witness: witness(2), base: K2.id }).kind, 'kept');
  });
  assert.ok(K.id && calls.length > 10, `only ${calls.length} calls were logged`);
  for (const c of calls) {
    const { sub, fixed } = shape(c);
    if (sub === 'config' && c.includes('core.hooksPath') && !fixed.length) continue; // the one read without -c
    assert.ok(TABLE.has(sub), `a call outside the table: git ${c.join(' ')}`);
    assert.ok(fixed.some((f) => f.startsWith('core.hooksPath=')) && fixed.includes('core.fsmonitor=false'), `a call without the fixed options: git ${c.join(' ')}`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// The witness under git: the SHA-256 of the stored form, whatever the object format or the line endings of the disk.

/** The hut agreed by change and keep in a repository made by `init`, its root the top; a second change after `edit`. */
function hutWitnessAfter(/** @type {string[]} */ init, /** @type {(root: string) => void} */ edit, /** @type {string[]} */ args, /** @type {string | undefined} */ stdin) {
  const root = fresh();
  git(root, 'init', '-q', '-b', 'main', ...init);
  cpSync(HUT, root, { recursive: true });
  edit(root);
  const shown = json(root, ['change']);
  assert.ok(shown.result?.witness, `the first change gave no witness: ${JSON.stringify(shown.refusal)}`);
  assert.equal(json(root, ['keep', shown.result.witness]).exit, 0);
  const again = json(root, ['change', ...args], stdin === undefined ? {} : { input: stdin });
  assert.ok(again.result?.witness, `the second change gave no witness: ${JSON.stringify(again.refusal)}`);
  return again.result.witness;
}
const PUT = '# Notes\n\nA note.\n';

await test('witness under git: a repository of SHA-1 objects and one of SHA-256 objects give the same witness for the same change', () => {
  const sha1 = hutWitnessAfter(['--object-format=sha1'], () => {}, ['--put', 'reception/prices.md'], PUT);
  const sha256 = hutWitnessAfter(['--object-format=sha256'], () => {}, ['--put', 'reception/prices.md'], PUT);
  assert.equal(sha256, sha1, 'the witness depends on the object format of the repository (run node test/cases/git-binding.mjs)');
});

await test('witness under git: core.autocrlf true with CR LF on the disk and false with LF give the same witness for the same text', () => {
  const crlf = (/** @type {string} */ t) => t.replace(/\r?\n/g, '\r\n');
  const lf = hutWitnessAfter([], (root) => git(root, 'config', 'core.autocrlf', 'false'), ['--put', 'reception/prices.md'], PUT);
  const onWindows = hutWitnessAfter([], (root) => {
    git(root, 'config', 'core.autocrlf', 'true');
    // The working form git checks out under core.autocrlf true: every text file with CR LF.
    for (const p of ['AGENTS.md', 'reception/AGENTS.md', 'reception/prices.md', 'kitchen/AGENTS.md', 'policy.md', 'examples.md']) writeFileSync(join(root, p), crlf(readFileSync(join(root, p), 'utf8')));
  }, ['--put', 'reception/prices.md'], crlf(PUT));
  assert.equal(onWindows, lf, 'the witness depends on core.autocrlf and the line endings of the disk (run node test/cases/git-binding.mjs)');
});

// ---------------------------------------------------------------------------------------------------------------
// A folder inside a repository (I.3.4, I.3.5).

/** The hut copied below the top of a repository whose one commit holds a file outside it. */
function nestedHut() {
  const top = fresh();
  git(top, 'init', '-q', '-b', 'main');
  writeFileSync(join(top, 'other.txt'), 'another project\n');
  git(top, 'add', 'other.txt');
  git(top, 'commit', '-q', '-m', 'another project');
  const root = join(top, 'deep', 'hut');
  mkdirSync(root, { recursive: true });
  cpSync(HUT, root, { recursive: true });
  return { top, root };
}
/** The code, cause and argument of the refusal of an envelope, or null: the one place a case reads its cells. @param {any} envelope */
const refusalParts = (envelope) => (envelope.refusal === null ? null : [envelope.refusal.code, envelope.refusal.cause, envelope.refusal.argument]);
const headIds = (/** @type {any} */ envelope) => (envelope.head ?? []).map((/** @type {any} */ h) => h.id);

await test('a folder nested in a repository whose HEAD holds nothing under it has no agreed state yet, not a first meeting', () => {
  const { root } = nestedHut();
  const found = json(root, ['find', 'dinner']);
  assert.ok(headIds(found).includes('no-agreed-state'), `find in a folder HEAD holds nothing of gives ${JSON.stringify(headIds(found))}`);
  assert.ok(!headIds(found).includes('first-meeting'), 'a folder nobody agreed reads as agreed elsewhere');
  const shown = json(root, ['change']);
  assert.equal(shown.result?.case, 'first agreement', JSON.stringify(shown.refusal));
});

await test('change names the repository its keep commits into where the root is not the top, and keep commits there', () => {
  const { top, root } = nestedHut();
  const shown = json(root, ['change']);
  assert.equal(shown.result.commit.repository, top, `the print does not name the repository: ${JSON.stringify(shown.result.commit)}`);
  const text = spawnSync(process.execPath, [CLI, '-C', root, 'change'], { encoding: 'utf8', timeout: 120000 }).stdout;
  assert.ok(text.includes(top), `the text of the print does not name the repository: ${text.slice(0, 400)}`);
  assert.equal(json(root, ['keep', shown.result.witness]).exit, 0);
  assert.equal(git(top, 'rev-list', '--count', 'HEAD').trim(), '2');
  const own = repoWith({});
  git(own.top, 'init', '-q', '-b', 'main');
  cpSync(HUT, own.top, { recursive: true });
  assert.equal(json(own.top, ['change']).result.commit.repository, null, 'a root that is the top of its repository names it');
});

// ---------------------------------------------------------------------------------------------------------------
// R05 `ignored by git`.

await test('keep: a new path that git ignores is R05 ignored by git, named, before anything is written; the print says so', () => {
  const top = fresh();
  git(top, 'init', '-q', '-b', 'main');
  cpSync(HUT, top, { recursive: true });
  const first = json(top, ['change']);
  assert.equal(json(top, ['keep', first.result.witness]).exit, 0);
  writeFileSync(join(top, '.gitignore'), 'drafts/\n');
  const shown = json(top, ['change', '--put', 'drafts/AGENTS.md'], { input: '# Drafts\n\nNot yet.\n' });
  assert.equal(shown.result?.refused, 'ignored by git', JSON.stringify(shown.result?.refused ?? shown.refusal));
  const kept = json(top, ['keep', shown.result.witness, '--put', 'drafts/AGENTS.md'], { input: '# Drafts\n\nNot yet.\n' });
  assert.deepEqual(refusalParts(kept), ['R05', 'ignored by git', 'drafts/AGENTS.md']);
  assert.equal(git(top, 'rev-list', '--count', 'HEAD').trim(), '1', 'a commit was made');
  assert.ok(!existsSync(join(top, 'drafts', 'AGENTS.md')), 'the ignored file was written');
});

// ---------------------------------------------------------------------------------------------------------------
// No program the repository names runs (I.3.5, Every call of git).

await test('a filter driver, ident and working-tree-encoding the attributes name never run in change, keep or undo', () => {
  if (process.platform === 'win32') return skip('git runs no shell script hook on Windows');
  const top = fresh();
  git(top, 'init', '-q', '-b', 'main');
  cpSync(HUT, top, { recursive: true });
  const first = json(top, ['change']);
  assert.equal(json(top, ['keep', first.result.witness]).exit, 0);
  const marker = join(fresh(), 'ran');
  const driver = join(fresh(), 'driver.sh');
  writeFileSync(driver, `#!/bin/sh\necho "$0 $*" >> ${shellWord(marker)}\ncat\n`);
  chmodSync(driver, 0o755);
  const qDriver = shellWord(driver);
  for (const [k, v] of [['filter.mark.clean', `${qDriver} clean`], ['filter.mark.smudge', `${qDriver} smudge`], ['filter.mark.process', `${qDriver} process`], ['filter.lfs.clean', `${qDriver} lfs`], ['filter.lfs.smudge', `${qDriver} lfs`], ['filter.lfs.process', `${qDriver} lfs`]]) git(top, 'config', k, v);
  writeFileSync(join(top, '.gitattributes'), '*.md filter=mark ident\npolicy.md working-tree-encoding=UTF-16\nexamples.md filter=lfs\n');
  writeFileSync(join(top, 'reception', 'prices.md'), `${readFileSync(join(top, 'reception', 'prices.md'), 'utf8')}\nA line by hand.\n`);
  const shown = json(top, ['change', '--only', 'reception/prices.md']);
  assert.ok(shown.result?.witness, JSON.stringify(shown.refusal));
  json(top, ['keep', shown.result.witness, '--only', 'reception/prices.md']);
  writeFileSync(join(top, 'kitchen', 'AGENTS.md'), `${readFileSync(join(top, 'kitchen', 'AGENTS.md'), 'utf8')}\nAnother line.\n`);
  const edited = json(top, ['change']);
  assert.ok(edited.result?.witness, JSON.stringify(edited.refusal));
  json(top, ['undo', edited.result.witness]);
  assert.ok(!existsSync(marker), `a program the repository names ran: ${existsSync(marker) ? readFileSync(marker, 'utf8') : ''}`);
});

await test('keep: a filter driver runs on no racily clean entry when the keep writes the person\'s index', () => {
  if (process.platform === 'win32') return skip('git runs no shell script hook on Windows');
  const { top, root } = repoWith({ 'a.md': 'A0\n', 'f.md': 'F0\n' });
  const K = firstKeep(root, { 'a.md': 'A0\n', 'f.md': 'F0\n' });
  git(top, 'update-index', '-q', '--refresh'); // the stat data a commit of the person leaves in the index
  const marker = join(fresh(), 'ran');
  const driver = join(fresh(), 'driver.sh');
  writeFileSync(driver, `#!/bin/sh\necho "$*" >> ${shellWord(marker)}\ncat\n`);
  chmodSync(driver, 0o755);
  git(top, 'config', 'filter.mark.clean', `${shellWord(driver)} clean`);
  writeFileSync(join(top, '.gitattributes'), 'f.md filter=mark\n');
  // An index older than its entries: git takes every entry as racily clean and hashes its file again when it writes it.
  utimesSync(join(top, '.git', 'index'), new Date('2000-01-01T00:00:00Z'), new Date('2000-01-01T00:00:00Z'));
  const out = keep(root, { named: bytesOf({ 'a.md': 'A1\n' }), witness: witness(2), base: K.id });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  assert.ok(!existsSync(marker), `the filter driver ran: ${existsSync(marker) ? readFileSync(marker, 'utf8') : ''}`);
});

// ---------------------------------------------------------------------------------------------------------------
// The hooks the configuration names (I.3.5): a listing git cannot give refuses every writing call.

await test('keep: where git cannot list the hooks the configuration names, the keep is refused R04 and nothing is written; lookups answer', async () => {
  if (process.platform === 'win32') return skip('git runs no shell script hook on Windows');
  const { top, root } = repoWith({ 'a.md': 'A0\n' });
  const K = firstKeep(root, { 'a.md': 'A0\n' });
  const real = resolveProgram('git').path;
  const wrapDir = fresh();
  writeFileSync(join(wrapDir, 'git'), `#!/bin/sh\nfor a in "$@"; do case "$a" in '^(hook'*) echo 'fatal: bad config' >&2; exit 3;; esac; done\nexec ${shellWord(/** @type {string} */ (real))} "$@"\n`);
  chmodSync(join(wrapDir, 'git'), 0o755);
  const before = process.env.PATH;
  process.env.PATH = `${wrapDir}${delimiter}${before}`;
  let out;
  let state;
  try {
    state = openAgreed(root).state;
    out = keep(root, { named: bytesOf({ 'a.md': 'A1\n' }), witness: witness(2), base: K.id });
  } catch (err) {
    out = err;
  } finally {
    process.env.PATH = before;
  }
  assert.equal(state, 'agreed', 'a lookup does not answer where the hooks cannot be listed');
  assert.deepEqual([out?.code, out?.refusalCause], ['R04', 'not read'], `the keep went on: ${JSON.stringify(out)}`);
  assert.equal(openAgreed(root).id, K.id, 'a commit was made');
  assert.equal(readFileSync(join(root, 'a.md'), 'utf8'), 'A0\n');
  assert.equal(git(top, 'rev-list', '--count', 'HEAD').trim(), '1');
});


finish();
