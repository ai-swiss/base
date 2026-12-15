#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"The index around a keep (`test/cases/git-index-crash.mjs`): a `keep` killed before each of its calls of git, then the finish, leaves the agreed blob in the index of the person.","fr":"L'index autour d'un keep (`test/cases/git-index-crash.mjs`): un `keep` arrêté avant chacun de ses appels de git, puis la reprise, laissent dans l'index de la personne le blob convenu."}}
// The person's index around a keep under git (Part 1, I.3.5, The commit, step 6): a keep killed before each of its
// calls, then the finish, leaves in the index, for every path of the agreement, the blob the agreed state holds, so that
// no `git commit` of the person records the reversal of an agreement; an entry the person staged meanwhile stays; and
// an index that cannot be written leaves the commit standing with a remark that names the call that repairs it.
//
//   node test/cases/git-index-crash.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { finishAgreed, keepAgreed, openAgreed } from '../../src/core/agreed.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';
import { witnessOf } from '../../src/core/witness.mjs';
import { REPO_ROOT, createSuite, git, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'GIT INDEX', source: new URL(import.meta.url), declares: /^await test\(/gm });
const RUN = join(REPO_ROOT, 'test', 'consent', 'crashrun.mjs');
// Git by its absolute path, for the calls whose exit 1 is an answer (a refresh that finds a file changed).
const GIT = resolveProgram('git').path ?? 'git';

/** @type {string[]} */
const dirs = [];
process.on('exit', () => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const fresh = () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'base-git-index-')));
  dirs.push(d);
  return d;
};

// The keep of test/consent/crashrun.mjs agrees a.md (new bytes), removes b.md and creates c/d.md.
const OLD = { 'a.md': 'A0\n', 'b.md': 'B0\n' };
const PATHS = ['a.md', 'b.md', 'c/d.md'];
const named = (/** @type {Record<string, string | null>} */ o) => new Map(Object.entries(o).map(([p, t]) => [p, t === null ? null : Buffer.from(t)]));

/** A repository whose folder `root` is agreed on OLD, its index as git's own commit would leave it. */
function template() {
  const top = fresh();
  git(top, 'init', '-q', '-b', 'main');
  git(top, 'config', 'core.autocrlf', 'false');
  const root = join(top, 'root');
  mkdirSync(root);
  for (const [p, t] of Object.entries(OLD)) writeFileSync(join(root, p), t);
  const out = keepAgreed(root, { named: named(OLD), witness: witnessOf('v3', 'first'), base: 'none' });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  return { top, root };
}
function copyOf(/** @type {{ top: string }} */ tpl) {
  const t2 = fresh();
  cpSync(tpl.top, t2, { recursive: true });
  return { top: t2, root: join(t2, 'root') };
}

/**
 * The oracle: after git refreshes its index, the entry of each path of the agreement is the blob K holds, and a path K
 * does not hold has no entry. Returns the paths whose entry is not so, with what git lists.
 * @param {string} top @param {string} root
 */
function indexAgainstK(top, root) {
  spawnSync(GIT, ['-C', top, 'update-index', '-q', '--refresh'], { encoding: 'utf8' });
  const K = openAgreed(root);
  const listed = new Map(git(top, 'ls-files', '-s', '--', 'root').split('\n').filter(Boolean).map((l) => {
    const m = /^\d+ ([0-9a-f]+) \d\t root\/(.*)$/.exec(l.replace('\t', '\t '));
    return m ? [m[2], m[1]] : [l, l];
  }));
  const files = 'files' in K && K.files ? K.files : new Map();
  return PATHS.filter((p) => (listed.get(p) ?? 'absent') !== (files.get(p)?.sha ?? 'absent')).map((p) => `${p}: index ${listed.get(p) ?? 'absent'}, K ${files.get(p)?.sha ?? 'absent'}`);
}

await test('a keep killed before each of its calls, then the finish, leaves the index on the agreed blobs: no commit of the person reverts the agreement', () => {
  const tpl = template();
  const whole = spawnSync(process.execPath, [RUN, copyOf(tpl).root], { encoding: 'utf8' });
  assert.equal(whole.status, 0, whole.stderr);
  const { calls } = JSON.parse(whole.stdout);
  const wrong = [];
  let lockWindowKills = 0;
  for (let k = 1; k <= calls; k++) {
    const { top, root } = copyOf(tpl);
    const r = spawnSync(process.execPath, [RUN, root, String(k)], { encoding: 'utf8' });
    assert.equal(r.stderr, `killed before call ${k}\n`, `k=${k}: the keep was not killed (${r.status} ${r.signal}: ${r.stdout}${r.stderr})`);
    // X212: kills inside the minimal `update-ref .. gPersonIndex` window leave index.lock standing; once cleared,
    // finishAgreed must leave the index aligned with K.
    const idxLock = join(top, '.git', 'index.lock');
    if (existsSync(idxLock)) {
      lockWindowKills++;
      unlinkSync(idxLock);
    }
    const f = finishAgreed(root);
    assert.notEqual(f.kind, 'refused', `k=${k}: the finish was refused: ${JSON.stringify(f)}`);
    const off = indexAgainstK(top, root);
    if (off.length) wrong.push(`k=${k}: ${off.join('; ')}`);
  }
  assert.ok(lockWindowKills > 0 && lockWindowKills <= 4, `expected index.lock held in the minimal 1..4 call window, saw ${lockWindowKills}`);
  assert.deepEqual(wrong, [], `the index stages the reversal of the agreement after the finish (run node test/cases/git-index-crash.mjs):\n${wrong.join('\n')}`);
});

await test('keep: an entry the person stages on a named path while the keep runs stays in the index', () => {
  const { top, root } = template();
  const K = openAgreed(root);
  writeFileSync(join(top, 'mine.txt'), 'A by hand\n');
  const blob = git(top, 'hash-object', '-w', 'mine.txt').trim();
  unlinkSync(join(top, 'mine.txt'));
  let done = false;
  let blockedDuringLock = false;
  const out = keepAgreed(root, {
    named: named({ 'a.md': 'A1\n' }),
    witness: witnessOf('v3', 'second'),
    base: K.id,
    onCall: (/** @type {number} */ _n, /** @type {string} */ what, /** @type {string} */ p) => {
      // Before `index.lock` is acquired (at commit-tree), the person stages other bytes for a.md: restoreIndex must keep them.
      if (!done && what === 'git' && p === 'commit-tree') {
        done = true;
        git(top, 'update-index', '--cacheinfo', `100644,${blob},root/a.md`);
      }
      // During `update the index`, X212 holds `index.lock`, so concurrent git index writers fail on the lock!
      if (what === 'git' && p === 'update the index') {
        const res = spawnSync(GIT, ['-C', top, 'update-index', '--cacheinfo', `100644,${blob},root/a.md`], { encoding: 'utf8' });
        if (res.status !== 0 && /index\.lock/.test(res.stderr)) blockedDuringLock = true;
      }
    },
  });
  assert.equal(out.kind, 'kept', JSON.stringify(out));
  assert.ok(done, 'the keep made no act named `commit-tree`: the case tests nothing');
  assert.ok(blockedDuringLock, 'X212: concurrent git update-index must fail on index.lock during update-ref..update-index');
  assert.match(git(top, 'ls-files', '-s', '--', 'root/a.md'), new RegExp(`^100644 ${blob} 0\t`), 'the keep overwrote an entry the person staged');
});

await test('keep: an index that cannot be written leaves the commit standing, with the remark of the call that repairs it, and that call repairs it', () => {
  const { top, root } = template();
  const K = openAgreed(root);
  // Kill right after update-ref while index is still behind HEAD, plant an unknown index.lock, and run finishAgreed.
  const out = keepAgreed(root, {
    named: named({ 'a.md': 'A1\n', 'c/d.md': 'C1\n' }),
    witness: witnessOf('v3', 'third'),
    base: K.id,
    onCall: (/** @type {number} */ _n, /** @type {string} */ what, /** @type {string} */ p) => {
      if (what === 'git' && p === 'update the index') throw Object.assign(new Error('index blocked'), { code: 'EACCES' });
    },
  });
  // Commit stands even when index update was blocked; a foreign index.lock makes finishAgreed emit the repair remark.
  const idxLock = join(top, '.git', 'index.lock');
  if (!existsSync(idxLock)) writeFileSync(idxLock, 'foreign\n');
  const fin = finishAgreed(root);
  unlinkSync(idxLock);
  assert.notEqual(openAgreed(root).id, K.id, `no commit stands: ${JSON.stringify(out)}`);
  const remark = (fin.remarks ?? []).find((/** @type {string} */ r) => r.startsWith('the git index was not updated: '));
  assert.ok(remark, `no remark says the index was not updated: ${JSON.stringify(fin.remarks)}`);
  const call = remark.slice('the git index was not updated: '.length).split(' ');
  assert.deepEqual(call.slice(0, 4), ['git', 'reset', '-q', '--'], `the remark names no call that repairs the index: ${remark}`);
  assert.ok(indexAgainstK(top, root).length > 0, 'the index was written although its lock stood: the case tests nothing');
  const r = spawnSync(GIT, ['-C', root, ...call.slice(1)], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(indexAgainstK(top, root), [], 'the call the remark names does not repair the index');
});

finish();
