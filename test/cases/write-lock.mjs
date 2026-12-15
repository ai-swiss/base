#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Write/lock discipline and store audit (`test/cases/write-lock.mjs`): atomic verified writes, static import barrier, immutable `objects/`, stale lock release, and signed-git notices.","fr":"Discipline d'écriture, verrous et audit du magasin (`test/cases/write-lock.mjs`): écritures atomiques vérifiées, barrière d'import statique, `objects/` immuable, levée de verrou périmé et git signé."}}
// C1 Phase 3 (X211, X212, X213, X215, X216, X218, X219, X226, X241, X304): write path discipline, git index.lock,
// lock-free undo/return, single verified write primitive + import barrier, store audit, immutable manifest object,
// manifest `tool` version, objects/ append-only invariant, closed-by-default stale lock release, and signed-commit notice.

import assert from 'node:assert/strict';
import { closeSync, cpSync, existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, git, giveAgreement, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';
import { keepAgreed, openAgreed } from '../../src/core/agreed.mjs';
import { fileId } from '../../src/core/file-identity.mjs';
import { writeAtomicVerified } from '../../src/core/fsport.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { releaseLock, takeLock } from '../../src/core/lock.mjs';
import { parseManifest, serializeManifest } from '../../src/core/plain.mjs';
import { PROGRAM_VERSION } from '../../src/core/version.mjs';

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const { test, finish } = createSuite({ summary: 'WRITE LOCK', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

useHermeticGit();
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c1-write-')));

/** @param {string[]} args @param {{ input?: string, env?: Record<string, string> }} [opts] */
function call(args, opts = {}) {
  const r = runNode(CLI, ['--json', ...args], { timeoutMs: 120000, input: opts.input, env: { BASE_CONFIG: '', ...(opts.env ?? {}) } });
  return JSON.parse(r.stdout);
}

/** Recursively list .mjs files under a directory. @param {string} dir @returns {string[]} */
function mjsFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...mjsFiles(p));
    else if (e.isFile() && e.name.endsWith('.mjs')) out.push(p);
  }
  return out;
}

try {
  await test('X215: commit.mjs is removed, writeAtomicVerified writes/flushes/verifies, and static import barrier holds across src/', () => {
    assert.equal(existsSync(join(REPO_ROOT, 'src', 'core', 'commit.mjs')), false, 'src/core/commit.mjs must be removed');

    const dest = join(work, 'atomic-test.txt');
    const payload = Buffer.from('verified bytes\n', 'utf8');
    const res = writeAtomicVerified(dest, payload, { verify: true });
    assert.equal(res.ok, true);
    assert.equal(res.sha256, sha256Hex(payload));
    assert.equal(readFileSync(dest, 'utf8'), 'verified bytes\n');

    // Static import barrier: no fs.promises, createWriteStream, or unapproved node:fs write / child_process imports in src/.
    const FS_WRITE_ALLOW = new Set([
      'src/core/fsport.mjs',
      'src/core/git.mjs',
      'src/core/lock.mjs',
      'src/core/met.mjs',
      'src/core/waiting.mjs',
      'src/core/attest.mjs',
      'src/core/tool-script.mjs',
      'src/from-1/write.mjs',
      'src/core/run-log.mjs',
      'src/core/wrote.mjs',
      'src/server/audit.mjs',
      'src/server/drafts.mjs',
      'src/server/export.mjs',
      'src/server/http.mjs',
    ]);
    const CP_ALLOW = new Set(['src/core/programs.mjs', 'src/core/subprocess.mjs', 'src/core/tool-sandbox.mjs', 'src/ops/connect.mjs']);
    const WRITE_API_RE = /\b(writeFileSync|writeSync|appendFileSync|renameSync|linkSync|unlinkSync|mkdirSync|rmdirSync|rmSync|copyFileSync|chmodSync|createWriteStream)\b/;
    const violations = [];
    for (const abs of mjsFiles(join(REPO_ROOT, 'src'))) {
      const rel = abs.slice(REPO_ROOT.length + 1).replace(/\\/g, '/');
      const src = readFileSync(abs, 'utf8');
      if (/from\s+['"]node:fs\/promises['"]|fs\.promises/.test(src)) violations.push(`${rel}: fs.promises forbidden`);
      if (/from\s+['"]node:child_process['"]/.test(src) && !CP_ALLOW.has(rel)) violations.push(`${rel}: child_process outside allowlist`);
      const fsImports = [...src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]node:fs['"]/g)].map((m) => m[1]).join(' ');
      if (WRITE_API_RE.test(fsImports) && !FS_WRITE_ALLOW.has(rel)) violations.push(`${rel}: node:fs write import outside allowlist (${fsImports.trim()})`);
    }
    assert.deepEqual(violations, [], `import barrier violations:\n${violations.join('\n')}`);
  });

  await test('X218 & X219: manifest is stored immutably in objects/<hash> (own inode) and line 1 carries tool version', () => {
    const dir = join(work, 'x218-plain');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);

    const keptPath = join(dir, '.base', 'kept');
    const keptBytes = readFileSync(keptPath);
    const keptHash = sha256Hex(keptBytes);
    const objPath = join(dir, '.base', 'objects', keptHash);
    assert.equal(existsSync(objPath), true, 'current manifest must already live at .base/objects/<sha256>');
    assert.equal(readFileSync(objPath).equals(keptBytes), true);
    assert.notEqual(lstatSync(keptPath).ino, lstatSync(objPath).ino, 'manifest object must be its own file, never a hard link to kept');

    // X219: first line carries `tool` matching PROGRAM_VERSION.
    const head = JSON.parse(keptBytes.toString('utf8').split('\n')[0]);
    assert.equal(head.tool, PROGRAM_VERSION);
    assert.equal(parseManifest(keptBytes).tool, PROGRAM_VERSION);

    // A manifest kept by a newer tool edition triggers a remark on `check`.
    const newer = serializeManifest({ files: parseManifest(keptBytes).files, witness: `v3:${'9'.repeat(64)}`, previous: keptHash, date: '2027-01-01T00:00:00.000Z', tool: '9.9.9' });
    writeFileSync(join(dir, '.base', 'objects', sha256Hex(newer)), newer);
    writeFileSync(keptPath, newer);
    const chk = call(['-C', dir, 'check']);
    const hasNewer = (chk.result?.remarks ?? []).some((/** @type {any} */ r) => String(r.kind ?? r[0]).includes('newer') || String(r.message ?? r[3]).includes('9.9.9'));
    assert.equal(hasNewer, true, `expected newer-tool remark in check: ${JSON.stringify(chk.result?.remarks)}`);
  });

  await test('X211: ENOSPC before commit gives not written (clean state); fsync fault after commit keeps the agreement, names the path it did not reach and says the sync was not confirmed', () => {
    const dir = join(work, 'x211-enospc');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);
    const beforeId = openAgreed(dir).id;

    // Inject ENOSPC on object write (before commit point).
    const outBefore = keepAgreed(dir, {
      named: new Map([['policy.md', Buffer.from('# New Policy\n')]]),
      witness: `v3:${'1'.repeat(64)}`,
      base: beforeId,
      onCall: (/** @type {number} */ _n, /** @type {string} */ what) => {
        if (what === 'write') throw Object.assign(new Error('no space left'), { code: 'ENOSPC' });
      },
    });
    assert.equal(outBefore.kind, 'refused', JSON.stringify(outBefore));
    assert.equal(outBefore.cause, 'not written');
    assert.ok(String(outBefore.detail ?? outBefore.argument ?? '').includes('no space left') || outBefore.code === 'ENOSPC', JSON.stringify(outBefore));
    assert.equal(openAgreed(dir).id, beforeId, 'K must be unchanged after pre-commit ENOSPC');
    assert.equal(existsSync(join(dir, '.base', 'kept.lock')), false, 'no lock left after pre-commit failure');
    assert.deepEqual(readdirSync(join(dir, '.base', 'pending')), [], 'no intent left after pre-commit failure');

    // EIO thrown by the sync after the commit: one of the four outcomes (I.5.8), the path named, the remark of (iv).
    let sawCommit = false;
    const outAfter = keepAgreed(dir, {
      named: new Map([['policy.md', Buffer.from('# Policy After\n')]]),
      witness: `v3:${'2'.repeat(64)}`,
      base: beforeId,
      onCall: (/** @type {number} */ _n, /** @type {string} */ what, /** @type {string} */ p) => {
        if (what === 'rename' && p.includes('-> .base/kept')) sawCommit = true;
        if (sawCommit && what === 'fsync') throw Object.assign(new Error('io error'), { code: 'EIO' });
      },
    });
    assert.equal(outAfter.kind, 'kept; not placed', JSON.stringify(outAfter));
    assert.deepEqual(outAfter.notPlaced, [{ path: 'policy.md', reason: 'not written' }]);
    assert.ok(outAfter.remarks.includes('kept state not verified: sync'), JSON.stringify(outAfter.remarks));
    assert.equal(readdirSync(join(dir, '.base', 'pending')).length, 1, 'the intent stays for the finish');
    assert.notEqual(openAgreed(dir).id, beforeId, 'post-commit sync failure must NOT roll back K');
  });

  await test('X212: git keep holds index.lock across commit+index update, supports linked worktrees, leaves no stale lock', () => {
    const repo = join(work, 'x212-repo');
    cpSync(HUT, repo, { recursive: true });
    git(work, 'init', '-q', '-b', 'main', repo);
    giveAgreement(repo);

    // Linked worktree test!
    const wt = join(work, 'x212-worktree');
    git(repo, 'worktree', 'add', '-q', '-b', 'wt-branch', wt);
    const show = call(['-C', wt, 'change', '--put', 'wt.md'], { input: '# Worktree\n' });
    assert.equal(show.exit, 0, JSON.stringify(show));
    const kept = call(['-C', wt, 'keep', show.result.witness, '--put', `wt.md=${show.result.waits[0]}`]);
    assert.equal(kept.exit, 0, JSON.stringify(kept));
    assert.equal(kept.result.outcome, 'kept');
    assert.equal(git(wt, 'status', '--porcelain', '--', 'wt.md').trim(), '', 'index and working tree must agree in linked worktree');
    const wtIndexPath = git(wt, 'rev-parse', '--git-path', 'index').trim();
    const absWtIndex = wtIndexPath.startsWith('/') ? wtIndexPath : join(wt, wtIndexPath);
    assert.equal(existsSync(`${absWtIndex}.lock`), false, 'index.lock must be cleaned up');
  });

  await test('X213: undo holds kept.lock and is refused busy beside a lock that stands; kept.lock is created atomically whole', () => {
    const dir = join(work, 'x213-plain');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);
    writeFileSync(join(dir, 'policy.md'), '# Edited by hand\n');
    const shown = call(['-C', dir, 'change']);
    assert.equal(shown.exit, 0);

    // Beside a lock that stands, undo writes nothing and takes nothing over (I.3.8).
    const lockPath = join(dir, '.base', 'kept.lock');
    writeFileSync(lockPath, '{"foreign":true}\n');
    const shortLock = join(work, 'x213-short-lock.json');
    writeFileSync(shortLock, JSON.stringify({ lock_time_limit: 1 }));
    const refused = call(['-C', dir, 'undo', shown.result.witness], { env: { BASE_CONFIG: shortLock } });
    assert.deepEqual([refused.refusal?.code, refused.refusal?.cause], ['R05', 'busy'], JSON.stringify(refused));
    assert.equal(readFileSync(join(dir, 'policy.md'), 'utf8'), '# Edited by hand\n');
    assert.equal(readFileSync(lockPath, 'utf8'), '{"foreign":true}\n');
    unlinkSync(lockPath);
    const undone = call(['-C', dir, 'undo', shown.result.witness]);
    assert.equal(undone.result?.outcome, 'returned', JSON.stringify(undone));
    assert.equal(existsSync(lockPath), false, 'undo left its lock');

    // Verify kept.lock created during keep uses link (born whole) and carries no host/pid.
    /** @type {string[]} */
    const calls = [];
    const beforeId = openAgreed(dir).id;
    const out = keepAgreed(dir, {
      named: new Map([['policy.md', Buffer.from('# Policy X213\n')]]),
      witness: `v3:${'3'.repeat(64)}`,
      base: beforeId,
      onCall: (/** @type {number} */ _n, /** @type {string} */ what, /** @type {string} */ p) => { calls.push(`${what}:${p}`); },
    });
    assert.equal(out.kind, 'kept');
    assert.ok(calls.some((c) => c.startsWith('link:') && c.endsWith('-> .base/kept.lock')), `kept.lock must be born via atomic link(): ${calls.join(', ')}`);
  });

  await test('X241 withdrawn: no lock is ever taken over and no lock-holders registry is created by keep', () => {
    const dir = join(work, 'x241-folder');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);

    const lockPath = join(dir, '.base', 'kept.lock');
    const lockBytes = Buffer.from('{"previous":null,"witness":"v3:test","date":"2026-12-06T00:00:00.000Z","tool":"2.0.0"}\n');
    const lockHash = sha256Hex(lockBytes);
    writeFileSync(lockPath, lockBytes);

    const rel = call(['-C', dir, 'keep', '--release', lockHash]);
    assert.equal(rel.exit, 2);
    assert.equal(rel.refusal?.code, 'R01');
    assert.equal(rel.refusal?.cause, 'unknown word');
    assert.equal(existsSync(lockPath), true, 'kept.lock must stay standing until removed by hand');
  });

  await test('X216: check audits store for missing objects, broken chain, leftovers (kept.lock, pending, tmp.*), and objects count', () => {
    const dir = join(work, 'x216-audit');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);

    // Clean audit first.
    const clean = call(['-C', dir, 'check']);
    assert.ok(clean.result.store_audit, `check must expose store_audit: ${JSON.stringify(clean.result)}`);
    assert.equal(clean.result.store_audit.missing_objects.length, 0);
    assert.equal(clean.result.store_audit.leftovers.length, 0);
    assert.ok(clean.result.store_audit.objects_count > 0);

    // Plant a leftover tmp file, an orphaned pending intent, and delete one object.
    writeFileSync(join(dir, '.base', 'objects', 'tmp.orphan.0'), 'x');
    writeFileSync(join(dir, '.base', 'pending', 'v3-orphan.tok'), '{"base":"dead"}\n');
    const m = parseManifest(readFileSync(join(dir, '.base', 'kept')));
    const firstObj = [...m.files.values()][0].sha;
    unlinkSync(join(dir, '.base', 'objects', firstObj));

    const dirty = call(['-C', dir, 'check']);
    assert.ok(dirty.result.store_audit.missing_objects.includes(firstObj), JSON.stringify(dirty.result.store_audit));
    assert.ok(dirty.result.store_audit.leftovers.some((/** @type {any} */ l) => l.path.includes('tmp.orphan.0')), JSON.stringify(dirty.result.store_audit));
    assert.ok(dirty.result.store_audit.leftovers.some((/** @type {any} */ l) => l.path.includes('v3-orphan.tok')), JSON.stringify(dirty.result.store_audit));
  });

  await test('a lock this call made and could not write is removed with the bounded retry of the other unlinks, even when its close fails, and the write error is the one reported', async () => {
    const dir = realpathSync(mkdtempSync(join(work, 'lock-fault-')));
    const fault = (/** @type {string} */ code) => Object.assign(new Error(code), { code });
    /** @param {{ closeFails: boolean, busyUnlinks: number }} plan */
    const io = (plan) => {
      let busy = plan.busyUnlinks;
      const seen = { unlinks: 0 };
      return {
        seen,
        write: () => { throw fault('ENOSPC'); },
        close: (/** @type {number} */ fd) => { closeSync(fd); if (plan.closeFails) throw fault('EIO'); },
        unlinkOnce: (/** @type {string} */ abs) => {
          seen.unlinks += 1;
          if (busy-- > 0) throw fault('EBUSY');
          unlinkSync(abs);
        },
        windows: true,
      };
    };
    for (const plan of [{ closeFails: false, busyUnlinks: 1 }, { closeFails: true, busyUnlinks: 2 }]) {
      const file = join(dir, `kept.${plan.busyUnlinks}.lock`);
      const lockIo = io(plan);
      await assert.rejects(takeLock(file, { timeLimit: 0, onWait: null, io: lockIo }), (/** @type {any} */ e) =>
        e.code === 'ENOSPC' && e.lockLeft === undefined && e.closeFault === (plan.closeFails ? 'EIO' : undefined), JSON.stringify(plan));
      assert.equal(existsSync(file), false, `${JSON.stringify(plan)}: the lock this call made still stands`);
      assert.equal(lockIo.seen.unlinks, plan.busyUnlinks + 1, `${JSON.stringify(plan)}: the unlink was not tried again`);
    }
    // A close that fails after a good write is the error reported, and the lock goes too.
    const closing = join(dir, 'kept.close.lock');
    const closeIo = { ...io({ closeFails: true, busyUnlinks: 0 }), write: (/** @type {number} */ fd, /** @type {string} */ text) => { writeFileSync(fd, text); } };
    await assert.rejects(takeLock(closing, { timeLimit: 0, onWait: null, io: closeIo }), (/** @type {any} */ e) => e.code === 'EIO' && e.lockLeft === undefined);
    assert.equal(existsSync(closing), false);
  });

  await test('a release removes the lock only where the file is the one this call made and holds its token: a file of another call under the same file number stays', async () => {
    const file = join(mkdtempSync(join(work, 'release-')), 'kept.lock');
    const held = await takeLock(file, { timeLimit: 0, onWait: null });
    assert.equal(fileId(held.status), fileId(lstatSync(file, { bigint: true })), 'the identity of a lock is kept as the system gives it, in bigint form');
    // Two 64-bit indexes of NTFS above 2^53 that one JavaScript number cannot tell apart: the lock is taken under the
    // first, and the name opens the second, with this call's token. The release leaves it.
    const [taken, other] = [2n ** 53n + 1n, 2n ** 53n];
    assert.equal(Number(taken), Number(other), 'the two indexes are not ones a number rounds together');
    const wide = join(mkdtempSync(join(work, 'release-wide-')), 'kept.lock');
    const heldWide = await takeLock(wide, { timeLimit: 0, onWait: null, io: { write: (fd, text) => { writeFileSync(fd, text); }, close: closeSync, unlinkOnce: unlinkSync, fileStatus: () => ({ dev: 1n, ino: taken }) } });
    assert.equal(heldWide.status.ino, taken, 'a file number above 2^53 was not kept whole');
    releaseLock(heldWide, { write: () => {}, close: () => {}, unlinkOnce: () => {}, nameStatus: () => ({ isFile: () => true, dev: 1n, ino: other }) });
    assert.equal(existsSync(wide), true, 'a lock under another file number above 2^53 was removed');
    releaseLock(heldWide, { write: () => {}, close: () => {}, unlinkOnce: () => {}, nameStatus: () => ({ isFile: () => true, dev: 2n, ino: taken }) });
    assert.equal(existsSync(wide), true, 'a lock on another volume under the same file number was removed');
    releaseLock(heldWide, { write: () => {}, close: () => {}, unlinkOnce: () => {}, nameStatus: () => ({ isFile: () => true, dev: 1n, ino: taken }) });
    assert.equal(existsSync(wide), false, 'the lock this call made, under its own file number above 2^53, was not removed');
    const own = readFileSync(file, 'utf8');
    // Another call's lock under the same file number: the bytes are rewritten in place, so the number stays.
    writeFileSync(file, `${JSON.stringify({ origin: 'o', process: 1, start: 's', token: 'f'.repeat(32) })}\n`);
    releaseLock(held);
    assert.equal(existsSync(file), true, 'the lock of another call was removed by the release of this one');
    writeFileSync(file, own);
    releaseLock(held);
    assert.equal(existsSync(file), false, 'the lock this call made and still holds was not removed');
    // A volume that numbers every file 0: two numbers 0 prove neither one file nor two, and the token alone decides.
    const zero = join(mkdtempSync(join(work, 'release-zero-')), 'kept.lock');
    const zeroIo = { write: (/** @type {number} */ fd, /** @type {string} */ text) => { writeFileSync(fd, text); }, close: closeSync, unlinkOnce: unlinkSync, fileStatus: () => ({ dev: 1n, ino: 0n }) };
    const heldZero = await takeLock(zero, { timeLimit: 0, onWait: null, io: zeroIo });
    const zeroName = { write: () => {}, close: () => {}, unlinkOnce: () => {}, nameStatus: () => ({ isFile: () => true, dev: 1n, ino: 0n }) };
    const ownZero = readFileSync(zero, 'utf8');
    writeFileSync(zero, `${JSON.stringify({ origin: 'o', process: 1, start: 's', token: 'f'.repeat(32) })}\n`);
    releaseLock(heldZero, zeroName);
    assert.equal(existsSync(zero), true, 'the lock of another call was removed because both file numbers are 0');
    writeFileSync(zero, ownZero);
    releaseLock(heldZero, zeroName);
    assert.equal(existsSync(zero), false, 'the lock this call made on a volume that numbers no file was not removed');
  });

  await test('X226: objects/ store is strictly append-only (every entry matches its SHA-256 and prior objects are never modified)', () => {
    const dir = join(work, 'x226-append');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);
    const objDir = join(dir, '.base', 'objects');
    const snap1 = new Map(readdirSync(objDir).map((f) => [f, readFileSync(join(objDir, f))]));
    for (const [f, b] of snap1) assert.equal(sha256Hex(b), f, `object ${f} must match its SHA-256`);

    const p = call(['-C', dir, 'change', '--put', 'extra.md'], { input: '# Extra\n' });
    call(['-C', dir, 'keep', p.result.witness, '--put', `extra.md=${p.result.waits[0]}`]);
    const snap2 = new Map(readdirSync(objDir).map((f) => [f, readFileSync(join(objDir, f))]));
    assert.ok(snap2.size > snap1.size, 'objects/ grows on new agreement');
    for (const [f, b] of snap1) {
      assert.ok(snap2.has(f), `prior object ${f} must remain`);
      assert.equal(snap2.get(f)?.equals(b), true, `prior object ${f} bytes must never mutate`);
    }
  });

  await test('X304: signed-commit git server notice in change before yes, placed not agreed on keep, then person commit -> unchanged', () => {
    const repo = join(work, 'x304-gpg');
    cpSync(HUT, repo, { recursive: true });
    git(work, 'init', '-q', '-b', 'main', repo);
    giveAgreement(repo);
    git(repo, 'config', 'commit.gpgsign', 'true');

    // 1. `change` warns BEFORE the yes (`not_agree`).
    const show = call(['-C', repo, 'change', '--put', 'signed.md'], { input: '# Signed Rule\n' });
    assert.equal(show.exit, 0, JSON.stringify(show));
    assert.equal(show.result.not_agree, 'commit.gpgsign is true');
    assert.equal(show.result.commit, null);

    // 2. `keep` places files, agrees nothing, and prints the git commands for the person.
    const kept = call(['-C', repo, 'keep', show.result.witness, '--put', `signed.md=${show.result.waits[0]}`]);
    assert.equal(kept.exit, 1, JSON.stringify(kept));
    assert.equal(kept.result.outcome, 'placed, not agreed');
    assert.equal(kept.result.reason, 'commit.gpgsign is true');
    assert.ok(kept.result.commands.length >= 1, JSON.stringify(kept.result.commands));

    // 3. Person runs the commit (simulated with --no-gpg-sign since no GPG key in hermetic HOME, keeping the exact message file!).
    for (const cmd of kept.result.commands) {
      const args = cmd[1] === 'commit' ? ['commit', '--no-gpg-sign', ...cmd.slice(2)] : cmd.slice(1);
      git(repo, ...args);
    }

    // 4. Replay of `keep` now answers `unchanged`!
    const replay = call(['-C', repo, 'keep', show.result.witness, '--put', `signed.md=${show.result.waits[0]}`]);
    assert.equal(replay.exit, 0, JSON.stringify(replay));
    assert.equal(replay.result.outcome, 'unchanged');
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
