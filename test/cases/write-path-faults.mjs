#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Blocking review findings of the writing and lock work (`test/cases/write-path-faults.mjs`): each case fails on the code before its fix.","fr":"Constats bloquants de la relecture du chantier écriture et verrou (`test/cases/write-path-faults.mjs`): chaque cas échoue sur le code d'avant son correctif."}}
// Regression tests for C1 BLOQUANT findings B1..B7 (written red-first before fixes).

import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, git, giveAgreement, REPO_ROOT, runNode, useHermeticGit, realPath } from '../lib/harness.mjs';
import { initKeep, initPurge, makeSteps, purgeSteps, runSteps } from '../../src/core/consent.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { parseManifest, plainStore, serializeManifest } from '../../src/core/plain.mjs';
import { MemFS } from '../consent/memfs.mjs';
import { checkScenario, problemsOf } from '../consent/check.mjs';

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const { test, finish } = createSuite({ summary: 'WRITE PATH FAULTS', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

useHermeticGit();
const work = realPath(mkdtempSync(join(tmpdir(), 'base-c1-b1b7-')));

/** @param {string[]} args @param {{ input?: string, env?: Record<string, string> }} [opts] */
function call(args, opts = {}) {
  const r = runNode(CLI, ['--json', ...args], { timeoutMs: 120000, input: opts.input, env: { BASE_CONFIG: '', ...(opts.env ?? {}) } });
  return JSON.parse(r.stdout);
}

/** Seed a MemFS replica with one agreed file `a.md`. @param {{ ambiguousFault?: any }} [opts] */
function seedAgreedMem(opts = {}) {
  const fs = new MemFS({ ambiguousFault: opts.ambiguousFault ?? null });
  fs.ensureSide('.base');
  const a0 = Buffer.from('A0\n');
  const h = sha256Hex(a0);
  fs.write('a.md', a0);
  fs.write(`.base/objects/${h}`, a0);
  const raw = serializeManifest({ files: new Map([['a.md', { sha: h, size: a0.length }]]), witness: `v3:${'0'.repeat(64)}`, previous: null, date: '2026-12-01T00:00:00.000Z' });
  const id = sha256Hex(raw);
  fs.write(`.base/objects/${id}`, raw);
  fs.write('.base/kept', raw);
  fs.baseline();
  fs.ops = 0;
  return { fs, baseId: id };
}

try {
  await test('B1 (X211): ENOSPC on pTmp/dTmp never places a 0-byte file or overwrites undone day file', () => {
    const { fs, baseId } = seedAgreedMem();
    const origWrite = fs.write.bind(fs);
    // Simulate DiskPort.write(): creates 0-byte truncated file on disk and returns 'ENOSPC'.
    fs.write = (p, bytes) => {
      if (p.includes('/aside/') && p.includes('.n.')) {
        origWrite(p, Buffer.alloc(0));
        return 'ENOSPC';
      }
      return origWrite(p, bytes);
    };
    const steps = makeSteps(plainStore({ side: '.base', now: () => '2026-12-06T00:00:00.000Z' }));
    const L = initKeep({ who: 'B1', named: new Map([['a.md', Buffer.from('A1\n')]]), witness: `v3:${'1'.repeat(64)}`, base: baseId, tested: true });
    const out = runSteps(steps, L, fs);
    assert.equal(out.kind, 'kept; not placed', `expected kept; not placed, got ${JSON.stringify(out)}`);
    assert.ok(out.notPlaced.some((/** @type {any} */ n) => n.path === 'a.md' && n.reason === 'not written'), JSON.stringify(out));
    assert.equal(fs.peek('a.md')?.toString('utf8'), 'A0\n', 'a.md must never be overwritten with 0 bytes');

    // Also test dTmp ENOSPC during purge: day file must stay intact, never overwritten with 0 bytes!
    const { fs: pfs } = seedAgreedMem();
    const dayPath = '.base/undone/2026-11-01.jsonl';
    const e1 = JSON.stringify({ date: '2026-11-01T00:00:00.000Z', path: 'x.md', sha256: 'a'.repeat(64), size: 2, why: 'removed' });
    const e2 = JSON.stringify({ date: '2026-11-01T12:00:00.000Z', path: 'y.md', sha256: 'b'.repeat(64), size: 2, why: 'removed' });
    const dayBytes = Buffer.from(`${e1}\n${e2}\n`);
    pfs.write(dayPath, dayBytes);
    const origPWrite = pfs.write.bind(pfs);
    pfs.write = (p, bytes) => {
      if (p.includes('.n.2026-11-01.jsonl')) {
        origPWrite(p, Buffer.alloc(0));
        return 'ENOSPC';
      }
      return origPWrite(p, bytes);
    };
    runSteps(purgeSteps('.base'), initPurge({ who: 'P1', rule: { entries: ['x.md\u00002026-11-01T00:00:00.000Z'] } }), pfs);
    assert.equal(pfs.peek(dayPath)?.toString('utf8'), dayBytes.toString('utf8'), 'day file must remain intact on dTmp ENOSPC');
  });

  await test('B2 (X201, X211): ambiguous fault on cRename (kept.lock -> kept) re-reads pointer and answers kept with the remark of a sync not confirmed', () => {
    const steps = makeSteps(plainStore({ side: '.base', now: () => '2026-12-06T00:00:00.000Z' }));
    const proposal = new Map([['a.md', Buffer.from('A1\n')]]);
    const w = `v3:${'2'.repeat(64)}`;
    let sawDurabilityUnconfirmed = false;
    // Sweep every rename occurrence: whenever K moved to newId, outcome MUST NOT be refused!
    for (let nth = 1; nth <= 8; nth++) {
      const { fs, baseId } = seedAgreedMem({ ambiguousFault: { op: 'rename', nth, code: 'EIO' } });
      const L = initKeep({ who: `A${nth}`, named: proposal, witness: w, base: baseId, tested: true });
      const out = runSteps(steps, L, fs);
      const curId = sha256Hex(/** @type {Buffer} */ (fs.peek('.base/kept')));
      if (curId !== baseId) {
        assert.notEqual(out.kind, 'refused', `rename nth=${nth} moved K but answered refused: ${JSON.stringify(out)}`);
        assert.ok(['kept', 'kept; not placed'].includes(out.kind), `rename nth=${nth}: ${JSON.stringify(out)}`);
        if (out.remarks.includes('kept state not verified: sync')) sawDurabilityUnconfirmed = true;
      }
    }
    assert.equal(sawDurabilityUnconfirmed, true, 'must hit cRename ambiguous fault and carry the remark kept state not verified: sync');
  });

  await test('B3 (X213, X202): purge uses its own undone/purge.lock guard (never kept.lock) and passes twofix* scenarios', () => {
    const checkSrc = readFileSync(join(REPO_ROOT, 'test', 'consent', 'check.mjs'), 'utf8');
    assert.equal(/if \(p\.kind === 'purge' && p\.pc === 'go'\) \{\s*if \(fs\.createExcl\(LOCK/.test(checkSrc), false, 'check.mjs must not wrap purge in fake kept.lock');
    for (const sc of ['purgefix', 'twofixundo', 'twofixpurge', 'twofixreturn']) {
      const res = checkScenario(sc, { maxStates: 4000 });
      assert.deepEqual(problemsOf(res), [], `scenario ${sc} had problems`);
    }
  });

  await test('B5: keep --release is withdrawn (R01 unknown word) and R05 busy hints manual lock removal', () => {
    const dir = join(work, 'b5-dir');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);
    const lockBytes = Buffer.from('{"previous":null,"witness":"v3:test","date":"2026-12-06T00:00:00.000Z","tool":"2.0.0"}\n');
    const lockHash = sha256Hex(lockBytes);
    writeFileSync(join(dir, '.base', 'kept.lock'), lockBytes);
    const rel = call(['-C', dir, 'keep', '--release', lockHash]);
    assert.equal(rel.exit, 2);
    assert.equal(rel.refusal?.code, 'R01');
    assert.equal(rel.refusal?.cause, 'unknown word');
    assert.equal(rel.refusal?.argument, '--release');
    assert.equal(existsSync(join(dir, '.base', 'kept.lock')), true, 'kept.lock must stay untouched');
    // A busy keep fails closed with R05 busy and hints how to remove the lock by hand.
    const ch = call(['-C', dir, 'change', '--put', 'note.md'], { input: '# Note\n\nHi.\n' });
    const cfgPath = join(work, 'b5-fast.json');
    writeFileSync(cfgPath, JSON.stringify({ lock_time_limit: 1 }));
    const busy = call(['-C', dir, '--config', cfgPath, 'keep', ch.result.witness, '--put', 'note.md'], { input: '# Note\n\nHi.\n' });
    assert.equal(busy.exit, 2);
    assert.equal(busy.refusal?.code, 'R05');
    assert.equal(busy.refusal?.cause, 'busy');
    assert.match(String(busy.next?.[0]?.text ?? busy.result?.hint ?? ''), /remove .*kept\.lock/i);
  });

  await test('B6 (X114-X116): nested folder inside a git repo lists agreements, resolves kept:<w>, and replays cleanly', () => {
    const repo = join(work, 'b6-repo');
    const sub = join(repo, 'sub');
    mkdirSync(sub, { recursive: true });
    cpSync(HUT, sub, { recursive: true });
    git(work, 'init', '-q', '-b', 'main', repo);
    writeFileSync(join(repo, 'outer.txt'), 'outer\n');
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'init');
    giveAgreement(sub);

    const p1 = call(['-C', sub, 'change', '--put', 'nested.md'], { input: '# Nested\n\nV1.\n' });
    const w1 = p1.result.witness;
    const k1 = call(['-C', sub, 'keep', w1, '--put', `nested.md=${p1.result.waits[0]}`]);
    assert.equal(k1.result.outcome, 'kept', JSON.stringify(k1));

    const p2 = call(['-C', sub, 'change', '--put', 'nested.md'], { input: '# Nested\n\nV2.\n' });
    call(['-C', sub, 'keep', p2.result.witness, '--put', `nested.md=${p2.result.waits[0]}`]);

    const list = call(['-C', sub, 'change', '--back']);
    assert.equal(list.exit, 0, JSON.stringify(list));
    assert.ok(list.result.agreements.length >= 2, `nested git folder must list agreements: ${JSON.stringify(list.result)}`);
    assert.ok(list.result.agreements.some((/** @type {any} */ a) => a.witness === w1), JSON.stringify(list.result));

    const cmp = call(['-C', sub, 'change', '--from', `kept:${w1}`]);
    assert.equal(cmp.exit, 0, `nested kept:<w> failed: ${JSON.stringify(cmp)}`);
    assert.ok(cmp.result.patch.includes('-V1.') && cmp.result.patch.includes('+V2.'), cmp.result.patch);
  });

  await test('B7 (X114): git keep replay with removed --put waiting file after a later keep returns unchanged (not R04)', () => {
    const repo = join(work, 'b7-git');
    cpSync(HUT, repo, { recursive: true });
    git(work, 'init', '-q', '-b', 'main', repo);
    giveAgreement(repo);

    const p1 = call(['-C', repo, 'change', '--put', 'doc.md'], { input: '# Doc\n\nV1.\n' });
    const w1 = p1.result.witness;
    const wait1 = p1.result.waits[0];
    const k1 = call(['-C', repo, 'keep', w1, '--put', `doc.md=${wait1}`]);
    assert.equal(k1.result.outcome, 'kept');

    const p2 = call(['-C', repo, 'change', '--put', 'doc.md'], { input: '# Doc\n\nV2.\n' });
    call(['-C', repo, 'keep', p2.result.witness, '--put', `doc.md=${p2.result.waits[0]}`]);

    // Replay w1 with removed .proposed/doc.md.txt -> MUST be unchanged with agreements_since === 1!
    const replay = call(['-C', repo, 'keep', w1, '--put', `doc.md=${wait1}`]);
    assert.equal(replay.exit, 0, `git --put replay must succeed, got ${JSON.stringify(replay)}`);
    assert.equal(replay.result.outcome, 'unchanged');
    assert.equal(replay.result.kept_earlier?.agreements_since, 1, JSON.stringify(replay.result));
  });

  await test('B4 (X241, X105, X113, X132, X220): all five C1 modules are wired into CLI/ops end-to-end', () => {
    const dir = join(work, 'b4-e2e');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);

    // X105: check & version & start expose environment probe.
    const chk = call(['-C', dir, 'check']);
    assert.ok(chk.result.environment && chk.result.environment.binding.value === 'plain', `check missing environment: ${JSON.stringify(chk.result)}`);
    const ver = call(['-C', dir, 'version']);
    assert.ok(ver.result.environment && ver.result.environment.binding.value === 'plain', `version missing environment: ${JSON.stringify(ver.result)}`);

    // X113: conflict copy on disk is detected and reported in check.
    writeFileSync(join(dir, 'AGENTS (Alice conflicted copy 2026-12-06).md'), '# Conflict\n');
    const chkC = call(['-C', dir, 'check']);
    assert.ok((chkC.result.conflict_copies ?? []).length >= 1, `check must report conflict_copies: ${JSON.stringify(chkC.result)}`);

    // X220: store stranger detected on check and can be set aside via CLI (`keep --set-aside`).
    const baseM = parseManifest(readFileSync(join(dir, '.base', 'kept')));
    const strangerName = 'kept (Bob conflicted copy 2026-12-06)';
    writeFileSync(join(dir, '.base', strangerName), serializeManifest({ files: baseM.files, witness: `v3:${'e'.repeat(64)}`, previous: baseM.previous, date: '2026-12-06T12:00:00.000Z' }));
    const chkS = call(['-C', dir, 'check']);
    assert.ok((chkS.result.store_audit?.kept_conflicts ?? []).length === 1, `check must report kept_conflicts: ${JSON.stringify(chkS.result.store_audit)}`);
    const asideRes = call(['-C', dir, 'keep', '--set-aside', strangerName]);
    assert.equal(asideRes.exit, 0, `keep --set-aside must succeed: ${JSON.stringify(asideRes)}`);
    assert.equal(existsSync(join(dir, '.base', strangerName)), false);

    // X132: `replaced-elsewhere` surfaces `change --put <path>=object:<sha>` recovery call in `next:` on CLI!
    const forkA = join(work, 'b4-fork-a');
    const forkB = join(work, 'b4-fork-b');
    cpSync(HUT, forkA, { recursive: true });
    giveAgreement(forkA);
    cpSync(forkA, forkB, { recursive: true });
    const pa = call(['-C', forkA, 'change', '--put', 'lost.md'], { input: '# Lost\n\nA rule.\n' });
    call(['-C', forkA, 'keep', pa.result.witness, '--put', `lost.md=${pa.result.waits[0]}`]);
    const pb = call(['-C', forkB, 'change', '--put', 'won.md'], { input: '# Won\n\nB rule.\n' });
    call(['-C', forkB, 'keep', pb.result.witness, '--put', `won.md=${pb.result.waits[0]}`]);
    cpSync(join(forkB, '.base', 'objects'), join(forkA, '.base', 'objects'), { recursive: true });
    writeFileSync(join(forkA, '.base', 'kept'), readFileSync(join(forkB, '.base', 'kept')));
    writeFileSync(join(forkA, 'won.md'), readFileSync(join(forkB, 'won.md')));
    rmSync(join(forkA, 'lost.md'));
    const forkFind = call(['-C', forkA, 'find', 'dinner']);
    const repNext = (forkFind.next ?? []).find((/** @type {any} */ n) => n.id === 'replaced-elsewhere');
    assert.ok(repNext && JSON.stringify(repNext).includes('lost.md=object:'), `replaced-elsewhere must carry object:<sha> recovery call: ${JSON.stringify(forkFind.next)}`);
    assert.ok(forkFind.result.last_agreed, `find after agreed-state move must carry last_agreed: ${JSON.stringify(forkFind.result)}`);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
