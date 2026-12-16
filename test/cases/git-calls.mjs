#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Calls of git per operation (`test/cases/git-calls.mjs`): every operation makes as many calls of git on a folder of a thousand notes as on one of ten, a keep writing every note included, within a bound that may only fall; and on a folder with a long history.","fr":"Appels de git par opération (`test/cases/git-calls.mjs`): chaque opération fait autant d'appels de git sur un dossier de mille notes que sur un dossier de dix, un keep qui écrit chaque note compris, sous une borne qui ne peut que baisser; et sur un dossier au long historique."}}
// The calls of git each operation makes under the git binding (Part 1, I.3.5, Every call of git), counted by the hook
// of src/core/git.mjs in one process per operation (test/bench/git-calls.mjs). Every operation of the table is played
// on a folder of ten notes and on one of a thousand and makes the same calls on both; the others play a folder of a
// few hundred files with a history of 50 commits. No call is made once per file, per path asked, per text a keep
// writes or per commit. Each bound is the count measured, and may only fall: most of what stands is one opening of the
// agreed state (eight calls) for each time an operation opens it, which `keep` does six or seven times.
//
//   node test/cases/git-calls.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { observeGitCalls } from '../../src/core/git.mjs';
import { OPERATION_TABLE } from '../../src/ops/table.mjs';
import { blobId, gitStore, openRepository, stagedPath } from '../../src/core/gitbind.mjs';
import { metLineOf, recordMet } from '../../src/core/met.mjs';
import { packOfBlobs } from '../../src/core/git-pack.mjs';
import { witnessOf } from '../../src/core/witness.mjs';
import { GIT_ENV, GIT_PROGRAM, REPO_ROOT, createSuite, git, useHermeticGit, realPath } from '../lib/harness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'GIT CALLS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const COUNTER = join(REPO_ROOT, 'test', 'bench', 'git-calls.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const NOTES = 300;
const COMMITS = 50;
/** The files a person adds to an agreed folder before its next `change`. */
const NEW_FILES = 50;

/** @type {string[]} */
const dirs = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const fresh = () => {
  const d = realPath(mkdtempSync(join(tmpdir(), 'base-git-calls-')));
  dirs.push(d);
  return d;
};
const noteDir = (/** @type {number} */ i) => `notes/n${String(i).padStart(3, '0')}`;
/** A note is a part of its own: its face is in the agreed set. @param {number} i */
const notePath = (i) => `${noteDir(i)}/AGENTS.md`;
const note = (/** @type {number} */ i, /** @type {number} */ v) => `# Note ${i}\n\nVersion ${v} of note ${i}.\n`;

/**
 * One operation through the counter: its envelope and the calls of git it made, each the words after the fixed
 * options. @param {string} dir @param {string[]} words
 */
function counted(dir, words) {
  const file = join(fresh(), 'calls.json');
  const r = spawnSync(process.execPath, [COUNTER, file, '--json', '-C', dir, ...words], { encoding: 'utf8', timeout: 300000 });
  assert.equal(r.error, undefined, `${words.join(' ')}: the counter could not run (${r.error})`);
  let envelope;
  try {
    envelope = JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${words.join(' ')} gave no envelope (exit ${r.status}): ${(r.stdout + r.stderr).slice(0, 400)}; run node test/cases/git-calls.mjs`);
  }
  const { calls } = JSON.parse(readFileSync(file, 'utf8'));
  return { envelope, calls: /** @type {string[][]} */ (calls) };
}

/** The bound of an operation's calls: a failure names the count, the bound and every call made. */
function within(/** @type {string} */ what, /** @type {string[][]} */ calls, /** @type {number} */ bound) {
  const shown = calls.map((c) => c.slice(0, 3).join(' ')).join(' | ');
  assert.ok(calls.length <= bound, `${what} made ${calls.length} calls of git, over its bound of ${bound} (run node test/cases/git-calls.mjs): ${shown}`);
  console.log(`      ${what}: ${calls.length} calls of git (bound ${bound})`);
}

/**
 * The hut with 300 notes, agreed by `change` and `keep` in its own repository, then 49 more agreements each changing
 * one note: 50 commits, each with its trailer. Returns the root and the witnesses, oldest first.
 */
function history() {
  const root = fresh();
  git(root, 'init', '-q', '-b', 'main');
  cpSync(HUT, root, { recursive: true });
  for (let i = 0; i < NOTES; i++) {
    mkdirSync(join(root, noteDir(i)), { recursive: true });
    writeFileSync(join(root, notePath(i)), note(i, 0));
  }
  const witnesses = [];
  const shown = counted(root, ['change']).envelope;
  assert.ok(shown.result?.witness, `the first change gave no witness: ${JSON.stringify(shown.refusal)}`);
  assert.equal(counted(root, ['keep', shown.result.witness]).envelope.exit, 0);
  witnesses.push(shown.result.witness);
  for (let c = 1; c < COMMITS; c++) {
    const p = notePath(c);
    const text = note(c, 1);
    // Hand commits with the trailer of a keep: the history is what the binding reads, made faster than by 49 keeps.
    writeFileSync(join(root, p), text);
    const w = witnessOf('v3', String(c));
    git(root, 'commit', '-q', '-am', `base keep: 1 change\n\n    ${p}\n\nBase-Kept: ${w}\nBase-Tool: test\n`);
    witnesses.push(w);
  }
  assert.equal(git(root, 'rev-list', '--count', 'HEAD').trim(), String(COMMITS));
  return { root, witnesses };
}

const { root, witnesses } = history();

await test('find: a cold lookup makes a bounded number of calls of git', () => {
  const { envelope, calls } = counted(root, ['find', 'price']);
  assert.equal(envelope.exit, 0, JSON.stringify(envelope.refusal));
  within('find', calls, 8);
});

await test('check: a lookup with the agreed set makes a bounded number of calls of git', () => {
  const { calls } = counted(root, ['check']);
  within('check', calls, 8);
});

await test('change and keep of one note make a bounded number of calls of git', () => {
  writeFileSync(join(root, notePath(200)), note(200, 2));
  const shown = counted(root, ['change', '--only', notePath(200)]);
  assert.ok(shown.envelope.result?.witness, JSON.stringify(shown.envelope.refusal));
  within('change', shown.calls, 21);
  const kept = counted(root, ['keep', shown.envelope.result.witness, '--only', notePath(200)]);
  assert.equal(kept.envelope.exit, 0, JSON.stringify(kept.envelope.refusal));
  within('keep', kept.calls, 64);
});

await test('a keep whose witness is no longer the one computed reads the history in a bounded number of calls of git', () => {
  writeFileSync(join(root, notePath(201)), note(201, 2));
  const stale = witnessOf('v3', 'stale');
  const { envelope, calls } = counted(root, ['keep', stale, '--only', notePath(201)]);
  // The code and cause of the refusal: the one place this suite reads the cells of a refusal.
  assert.deepEqual([envelope.refusal?.code, envelope.refusal?.cause], ['R05', 'changed since shown']);
  within('keep refused, changed since shown', calls, 38);
});

await test('change --back of an agreement deep in the history reads it in a bounded number of calls of git', () => {
  const { envelope, calls } = counted(root, ['change', '--back', witnesses[10]]);
  assert.ok(envelope.result?.witness, JSON.stringify(envelope.refusal));
  within('change --back', calls, 24);
});

await test('the pointer the gc of the layer compares is read by one call of git and no tree', async () => {
  const repo = /** @type {any} */ (openRepository(root));
  const store = /** @type {any} */ (gitStore(repo));
  /** @type {string[][]} */
  const calls = [];
  const head = await observeGitCalls((args) => calls.push(args), () => store.pointerOf({ git: (/** @type {string} */ _what, /** @type {() => any} */ fn) => fn() }));
  assert.equal(head.id, git(root, 'rev-parse', 'HEAD').trim());
  assert.ok(!calls.some((c) => c.includes('ls-tree')), `the pointer reads a tree (run node test/cases/git-calls.mjs): ${calls.map((c) => c.slice(-4).join(' ')).join(' | ')}`);
  assert.equal(calls.length, 1, `the pointer takes ${calls.length} calls of git`);
});

/** The calls of `what` among `calls`, each the words after the fixed options. @param {string[][]} calls @param {string} what */
const callsOf = (calls, what) => calls.filter((c) => c[0] === what).length;

await test('new files on the disk: the attributes of every path a call digests are read by one call of git for each reading', () => {
  const dir = fresh();
  git(dir, 'init', '-q', '-b', 'main');
  cpSync(HUT, dir, { recursive: true });
  const first = counted(dir, ['change']).envelope;
  assert.equal(counted(dir, ['keep', first.result.witness]).envelope.exit, 0);
  for (let i = 0; i < NEW_FILES; i++) {
    mkdirSync(join(dir, noteDir(i)), { recursive: true });
    writeFileSync(join(dir, notePath(i)), note(i, 0));
  }
  // A lookup reads the state in force once: one `check-attr` for the paths of HEAD and of the disk together.
  const found = counted(dir, ['find', 'price']);
  assert.equal(found.envelope.exit, 0, JSON.stringify(found.envelope.refusal));
  assert.equal(callsOf(found.calls, 'check-attr'), 1, `find made ${callsOf(found.calls, 'check-attr')} calls of check-attr with ${NEW_FILES} new files`);
  within('find with new files', found.calls, 8);
  // `change` reads the state in force twice (its print, then the state lines of the folder it leaves) and digests the
  // texts its print names that the disk lacks (the pages it computes): three, whatever the number of files.
  const shown = counted(dir, ['change']);
  assert.ok(shown.envelope.result?.witness, JSON.stringify(shown.envelope.refusal));
  assert.ok(callsOf(shown.calls, 'check-attr') <= 3, `change made ${callsOf(shown.calls, 'check-attr')} calls of check-attr with ${NEW_FILES} new files: ${shown.calls.map((c) => c[0]).join(' ')}`);
  // `keep` adds the reading of HEAD by its steps, which reads the attributes of the paths it places.
  const kept = counted(dir, ['keep', shown.envelope.result.witness]);
  assert.equal(kept.envelope.exit, 0, JSON.stringify(kept.envelope.refusal));
  assert.ok(callsOf(kept.calls, 'check-attr') <= 4, `keep made ${callsOf(kept.calls, 'check-attr')} calls of check-attr with ${NEW_FILES} new files: ${kept.calls.map((c) => c[0]).join(' ')}`);
  console.log(`      with ${NEW_FILES} new files: check-attr ${callsOf(found.calls, 'check-attr')} (find), ${callsOf(shown.calls, 'check-attr')} (change), ${callsOf(kept.calls, 'check-attr')} (keep)`);
});

await test('one pack holds texts of every size the length of a pack entry spells, in both object formats: git writes each with the id the binding computes', () => {
  const texts = [0, 1, 15, 16, 127, 2047, 2048, 70000, 300000].map((n, i) => Buffer.from(`${i}`.repeat(n)));
  for (const format of ['sha1', 'sha256']) {
    const repo = fresh();
    git(repo, 'init', '-q', `--object-format=${format}`);
    const r = spawnSync(GIT_PROGRAM, ['-C', repo, 'unpack-objects', '-q'], { input: packOfBlobs(texts, format), env: { ...process.env, ...GIT_ENV }, timeout: 60000 });
    assert.equal(r.status, 0, `${format}: git unpack-objects refused the pack: ${r.stderr}`);
    for (const text of texts) {
      const back = spawnSync(GIT_PROGRAM, ['-C', repo, 'cat-file', 'blob', blobId(text, format)], { env: { ...process.env, ...GIT_ENV }, timeout: 60000, maxBuffer: 1 << 24 });
      assert.equal(back.status, 0, `${format}: no blob of ${text.length} bytes under the id the binding computes`);
      assert.ok(back.stdout.equals(text), `${format}: the blob of ${text.length} bytes holds other bytes`);
    }
  }
});

// Every operation of the table (src/ops/table.mjs), played on a folder of SMALL notes and on one of LARGE: the same
// calls of git on both, whatever the number of files an operation reads or writes, and at most the bound of the
// operation. An operation of the table with no bound, or a bound of no operation, fails the case.
const SMALL = 10;
const LARGE = 1000;
const TOOL = 'reception/pricing-tools#tool-calc-stay';
const RULE = 'kitchen#separate-nut-free-preparation-surface';

/** The bound of the calls of git of each operation of the table, the most its plays below make; it may only fall. */
const BOUNDS = /** @type {Record<string, number>} */ ({
  facts: 8, at: 8, find: 8, why: 9, check: 8, change: 22, keep: 68, undo: 47, start: 10, connect: 13, run: 8, test: 8, allow: 8,
});

/**
 * One play of every operation on a folder of `n` notes under git: the first agreement of every note, the queries, the
 * tool, a change of every note undone, another kept, a return to the first agreement, and `start` on a folder of `n`
 * files that is no BASE folder. Returns each call as [operation, what it played, its calls of git].
 * @param {number} n @returns {Array<[string, string, number]>}
 */
function playAll(n) {
  const dir = fresh();
  git(dir, 'init', '-q', '-b', 'main');
  cpSync(HUT, dir, { recursive: true });
  const write = (/** @type {number} */ v) => { for (let i = 0; i < n; i++) { mkdirSync(join(dir, noteDir(i)), { recursive: true }); writeFileSync(join(dir, notePath(i)), note(i, v)); } };
  /** @type {Array<[string, string, number]>} */
  const plays = [];
  const play = (/** @type {string} */ what, /** @type {string[]} */ words, at = dir) => {
    const { envelope, calls } = counted(at, words);
    assert.equal(envelope.refusal, null, `${what} on ${n} notes refused: ${JSON.stringify(envelope.refusal)}`);
    plays.push([words[0], what, calls.length]);
    return envelope.result;
  };
  write(0);
  const first = play('change, every note new', ['change']).witness;
  play('keep, every note new', ['keep', first]);
  play('facts', ['facts']);
  play('find', ['find', 'price']);
  play('at', ['at', '.']);
  play('why', ['why', RULE]);
  play('check', ['check']);
  const { digest } = play('allow, the print', ['allow', TOOL]);
  play('allow, the line', ['allow', TOOL, '--expect', digest]);
  play('run', ['run', TOOL, 'nights=1', 'guests=2', 'rate_chf=50', 'deposit_percent=0']);
  play('test', ['test']);
  play('connect', ['connect', 'claude-code']);
  write(1);
  play('undo, every note', ['undo', play('change, every note changed', ['change']).witness]);
  play('undo --list', ['undo', '--list']);
  write(2);
  play('keep, every note changed', ['keep', play('change, every note changed again', ['change']).witness]);
  play('change --back', ['change', '--back', first]);
  const plain = fresh();
  git(plain, 'init', '-q', '-b', 'main');
  for (let i = 0; i < n; i++) writeFileSync(join(plain, `n${i}.md`), note(i, 0));
  play('start, on a folder of plain files', ['start', 'Notes'], plain);
  return plays;
}

await test(`every operation of the table makes the same calls of git on ${SMALL} notes and on ${LARGE}, within its bound`, () => {
  const ops = OPERATION_TABLE.map((o) => o.name);
  assert.deepEqual(Object.keys(BOUNDS).sort(), [...ops].sort(), 'an operation of src/ops/table.mjs has no bound of its calls of git, or a bound names no operation');
  const small = playAll(SMALL);
  const large = playAll(LARGE);
  assert.deepEqual(ops.filter((op) => !small.some(([o]) => o === op)), [], 'an operation of the table is not played');
  for (const [i, [op, what, calls]] of large.entries()) {
    assert.equal(calls, small[i][2], `${what} made ${small[i][2]} calls of git on ${SMALL} notes and ${calls} on ${LARGE}: a call made once per file (run node test/cases/git-calls.mjs)`);
    assert.ok(calls <= BOUNDS[op], `${what} made ${calls} calls of git, over the bound of ${op}, ${BOUNDS[op]}`);
  }
  for (const op of ops) console.log(`      ${op}: ${Math.max(...large.filter(([o]) => o === op).map(([, , c]) => c))} calls of git at most, on ${SMALL} notes as on ${LARGE} (bound ${BOUNDS[op]})`);
});

await test('Windows canonicalization and argv bounds: metLineOf resolves native realpath and git ls-files never puts per-file pathspecs on argv', async () => {
  const realDir = fresh();
  const metPath = join(fresh(), 'win-canon-met.jsonl');
  recordMet(realDir, { witness: `v3:${'1'.repeat(64)}`, manifest: `sha256:${'2'.repeat(64)}` }, { file: metPath });
  if (process.platform !== 'win32') {
    const aliasDir = join(fresh(), 'alias');
    symlinkSync(realDir, aliasDir);
    assert.ok(metLineOf(aliasDir, { file: metPath }), 'metLineOf must match via native realpath');
  }
  const repoDir = fresh();
  git(repoDir, 'init', '-q', '-b', 'main');
  writeFileSync(join(repoDir, 'AGENTS.md'), '# A\nBASE: 2.0.\n');
  git(repoDir, 'add', 'AGENTS.md');
  git(repoDir, 'commit', '-q', '-m', 'init');
  /** @type {string[][]} */
  const seen = [];
  await observeGitCalls((/** @type {string[]} */ args) => seen.push(args), () => {
    stagedPath(openRepository(repoDir), { files: new Map(), digest: () => '0'.repeat(40) }, new Map(Array.from({ length: 50 }, (_, i) => [`n${i}.md`, Buffer.from(`# ${i}\n`)])));
  });
  const lsCall = seen.find((a) => a.includes('ls-files'));
  assert.ok(lsCall && !lsCall.some((w) => w.includes('n0.md')), `git ls-files put per-file pathspecs on argv: ${JSON.stringify(lsCall?.slice(0, 12))}`);
});

finish();
