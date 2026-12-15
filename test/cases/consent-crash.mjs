#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Crash tests of the layer under consent (`test/cases/consent-crash.mjs`): a keep killed by SIGKILL before each of its calls, in each binding, is finished by the next writing call and leaves every named file at the agreed bytes.","fr":"Tests de panne de la couche sous le consentement (`test/cases/consent-crash.mjs`): un keep tué par SIGKILL avant chacun de ses appels, dans chaque liaison, est achevé par l'appel d'écriture suivant et laisse chaque fichier nommé aux octets convenus."}}
// Crash tests of the layer under consent on the real file system (the method of the consent lab): one keep, in each
// binding, killed with SIGKILL (TerminateProcess on Windows) before each call it makes (k = 1 to N), each in a fresh copy of one folder. After each
// kill: the agreed state is the old one or the new one; each named file holds its old bytes, its new bytes, or is
// absent; a lookup that sees a named file differ from K says so (placing incomplete, or the lock left). Then the finish
// (the first act of every writing call, with no yes) leaves every named file at K's bytes, and a second keep is kept,
// or refused `busy` where the kill fell inside the window of `kept.lock` (a person removes it, as git's index.lock).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { finishAgreed, keepAgreed, openAgreed } from '../../src/core/agreed.mjs';
import { REPO_ROOT, createSuite, git, useHermeticGit } from '../lib/harness.mjs';
import { WITNESS_DIGITS } from '../../src/core/witness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'CONSENT CRASH', source: new URL(import.meta.url), declares: /^await test\(/gm });
const RUN = join(REPO_ROOT, 'test', 'consent', 'crashrun.mjs');
const dirs = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

/** @type {Record<string, string | null>} */
const OLD = { 'a.md': 'A0\n', 'b.md': 'B0\n', 'c/d.md': null };
/** @type {Record<string, string | null>} */
const NEW = { 'a.md': 'A1\n', 'b.md': null, 'c/d.md': 'C1\n' };
// With `outside`, the keep also gives new bytes to `e.md`, which the disk holds and the first agreement does not.
const OUTSIDE = { old: { ...OLD, 'e.md': 'E0\n' }, new: { ...NEW, 'e.md': 'E1\n' } };
const W1 = `v3:${'1'.repeat(WITNESS_DIGITS)}`;

/** A folder agreed on its first state, in the binding asked for; the root is returned. @param {string} binding @param {boolean} outside */
function template(binding, outside) {
  const top = mkdtempSync(join(tmpdir(), `base-crash-${binding}-`));
  dirs.push(top);
  // The bytes the cases name are the working form of a repository that converts no line ending. Git for Windows
  // converts by default (core.autocrlf true in its system configuration, which the program's git reads), and a finish
  // writes git's working form, so the repository says so here; the stored-form cases of agreed-state test the rest.
  if (binding === 'git') {
    git(top, 'init', '-q', '-b', 'main');
    git(top, 'config', 'core.autocrlf', 'false');
  }
  const root = binding === 'git' ? join(top, 'root') : top;
  mkdirSync(root, { recursive: true });
  for (const [p, t] of Object.entries(outside ? OUTSIDE.old : OLD)) if (t !== null) writeFileSync(join(root, p), t);
  const out = keepAgreed(root, { named: new Map(Object.entries(OLD).filter(([, t]) => t !== null).map(([p, t]) => [p, Buffer.from(t)])), witness: W1, base: 'none' });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  return { top, root };
}
function copyOf({ top, root }) {
  const t2 = mkdtempSync(join(tmpdir(), 'base-crash-copy-'));
  dirs.push(t2);
  cpSync(top, t2, { recursive: true });
  return root === top ? t2 : join(t2, root.slice(top.length + 1));
}
const read = (root, p) => (existsSync(join(root, p)) ? readFileSync(join(root, p), 'utf8') : null);
// Each copy lies at a new path, which this user has not met: its line `first meeting` is no concern of these cases.
const lineIds = (K) => K.lines().map((l) => l.id).filter((id) => id !== 'first-meeting');

// The keep was killed before call k, and by nothing else: its last words are the line crashrun writes just before the
// kill, and it ended by SIGKILL; on Windows, where a process that kills itself gets no signal, by exit code 1.
/** @param {import('node:child_process').SpawnSyncReturns<string>} r @param {number} k */
function assertKilled(r, k) {
  const said = `k=${k}: the keep was not killed (${r.status} ${r.signal}: ${r.stdout}${r.stderr})`;
  assert.equal(r.stderr, `killed before call ${k}\n`, said);
  assert.equal(r.stdout, '', said);
  if (process.platform === 'win32') assert.deepEqual([r.status, r.signal], [1, null], said);
  else assert.equal(r.signal, 'SIGKILL', said);
}

async function crashAtEveryCall(binding, outside = false) {
  const tpl = template(binding, outside);
  const variant = outside ? ['outside'] : [];
  const [before, after] = outside ? [OUTSIDE.old, OUTSIDE.new] : [OLD, NEW];
  const plain = spawnSync(process.execPath, [RUN, copyOf(tpl), '0', ...variant], { encoding: 'utf8' });
  assert.equal(plain.status, 0, plain.stderr);
  const { out, calls } = JSON.parse(plain.stdout);
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  const oldId = openAgreed(tpl.root).id;
  const counts = { killPoints: 0, old: 0, new: 0, lockLeft: 0, finished: 0 };
  for (let k = 1; k <= calls; k++) {
    const root = copyOf(tpl);
    const r = spawnSync(process.execPath, [RUN, root, String(k), ...variant], { encoding: 'utf8' });
    assertKilled(r, k);
    counts.killPoints++;
    const K = openAgreed(root);
    assert.equal(K.state, 'agreed', `k=${k}: the agreed state is ${K.state} (${K.cause})`);
    const isNew = K.id !== oldId;
    counts[isNew ? 'new' : 'old']++;
    const want = isNew ? after : before;
    const aside = join(binding === 'git' ? join(root, '..', '.git', 'base') : join(root, '.base'), 'aside');
    const setAside = existsSync(aside) ? readdirSync(aside).map((f) => readFileSync(join(aside, f), 'utf8')) : [];
    for (const p of Object.keys(after)) {
      const d = read(root, p);
      // Between the two moves of a placing the file is absent, its old bytes set aside (sentence (i) of 4.1.9).
      const between = d === null && before[p] !== null && setAside.includes(before[p]);
      assert.ok(d === before[p] || d === after[p] || between, `k=${k}: ${p} holds ${JSON.stringify(d)}, neither its old bytes nor its new ones, and they are not set aside`);
      // The first agreement holds the paths of OLD alone: `e.md` stands on the disk outside it.
      const held = isNew ? after[p] !== null : OLD[p] !== undefined && OLD[p] !== null;
      assert.deepEqual(K.holds(p) ? 'held' : 'not held', held ? 'held' : 'not held', `k=${k}: K is neither old nor new at ${p}`);
    }
    const differs = Object.keys(after).filter((p) => read(root, p) !== want[p]);
    const ids = lineIds(K);
    if (differs.length) assert.ok(ids.includes('placing-incomplete') || ids.includes('busy'), `k=${k}: ${differs.join(', ')} differ from K and no line says so (${JSON.stringify(K.lines())})`);
    const f = finishAgreed(root);
    if (f.kind === 'finished') counts.finished++;
    const K2 = openAgreed(root);
    for (const p of Object.keys(after)) assert.equal(read(root, p), want[p], `k=${k}: after the finish ${p} is not at K's bytes`);
    const left = lineIds(K2).filter((id) => id !== 'busy');
    assert.deepEqual(left, [], `k=${k}: after the finish a lookup still says ${JSON.stringify(K2.lines().filter((l) => left.includes(l.id)))}`);
    const second = keepAgreed(root, { named: new Map([['z.md', Buffer.from('Z\n')]]), witness: `v3:${'3'.repeat(WITNESS_DIGITS)}`, base: K2.id, timeLimits: { lock: 1, rename: 1 } });
    if (second.kind === 'refused' && second.cause === 'busy') counts.lockLeft++;
    else assert.equal(second.kind, 'kept', `k=${k}: the next keep is ${JSON.stringify(second)}`);
  }
  console.log(`      ${binding}: ${JSON.stringify(counts)} of ${calls} calls`);
  assert.ok(counts.old > 0 && counts.new > 0, 'every kill point gave the same agreed state: the kill points do not straddle the agreement');
  assert.ok(counts.lockLeft <= 4, `lock was left at ${counts.lockLeft} kill points: more than its minimal window of four calls`);
}

await test('plain binding: a keep killed before each of its calls leaves K old or new, every file whole, nothing silent; the finish completes it', { holds: ['C03'] }, () => crashAtEveryCall('plain'));
await test('git binding: a keep killed before each of its calls (file system and git) leaves HEAD old or new, every file whole, nothing silent; the finish completes it', { holds: ['C03'] }, () => crashAtEveryCall('git'));
// A named file that binds nothing and that K did not hold: the keep placed it over the bytes the print compared with,
// and the finish places it over the same bytes, so it is not left at bytes the person did not say yes to.
await test('plain binding: a keep that names a file outside the agreed state, killed before each of its calls, is finished with that file placed too', { holds: ['C03'] }, () => crashAtEveryCall('plain', true));
await test('git binding: a keep that names a file outside the agreed state, killed before each of its calls, is finished with that file placed too', { holds: ['C03'] }, () => crashAtEveryCall('git', true));

finish();
