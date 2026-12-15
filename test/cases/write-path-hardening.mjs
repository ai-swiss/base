#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Major review findings of the writing and lock work (`test/cases/write-path-hardening.mjs`): each case fails on the code before its fix.","fr":"Constats majeurs de la relecture du chantier écriture et verrou (`test/cases/write-path-hardening.mjs`): chaque cas échoue sur le code d'avant son correctif."}}
// Regression tests for C1 MAJEUR findings M1..M10 (written red-first before fixes).

import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { createSuite, git, giveAgreement, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';
import { extractTarGz, fetchHttpsArchive } from '../../src/core/archive.mjs';
import { makeSteps } from '../../src/core/consent.mjs';
import { ALLOWED_REPO_RE, fetchTagTree, observeGitCalls } from '../../src/core/git.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { plainStore } from '../../src/core/plain.mjs';
import { inspectStoreStrangers, setAsideStoreCopy } from '../../src/core/sync-store.mjs';
import { compareLockDesigns } from '../consent/lock-designs.mjs';
import { runDifferentialPorts } from '../consent/diff-ports.mjs';

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const { test, finish } = createSuite({ summary: 'WRITE PATH HARDENING', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

useHermeticGit();
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c1-m1m10-')));

/** @param {string[]} args @param {{ input?: string, json?: boolean, env?: Record<string, string> }} [opts] */
function callRaw(args, opts = {}) {
  const full = opts.json === false ? args : ['--json', ...args];
  return runNode(CLI, full, { timeoutMs: 120000, input: opts.input, env: { BASE_CONFIG: '', ...(opts.env ?? {}) } });
}

/** Build one 512-byte USTAR header block + padded payload. @param {{ name: string, type?: string, data?: string | Buffer }} e */
function tarChunk(e) {
  const h = Buffer.alloc(512, 0);
  const body = e.data ? Buffer.from(e.data) : Buffer.alloc(0);
  const put = (/** @type {string} */ s, /** @type {number} */ at) => Buffer.from(s, 'utf8').copy(h, at);
  put(e.name.slice(0, 100), 0);
  put('0000644\0', 100);
  put('0000000\0', 108);
  put('0000000\0', 116);
  put(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
  put('14524743400\0', 136);
  h.fill(0x20, 148, 156);
  h[156] = (e.type ?? '0').charCodeAt(0);
  put('ustar\u000000', 257);
  let sum = 0;
  for (const b of h) sum += b;
  put(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  const pad = (512 - (body.length % 512)) % 512;
  return Buffer.concat(pad ? [h, body, Buffer.alloc(pad, 0)] : [h, body]);
}

/** Build a USTAR tar stream with optional UTF-8 PAX paths. @param {any[]} entries */
function buildTar(entries) {
  const parts = [];
  for (const e of entries) {
    if (e.paxPath) {
      const rec = `path=${e.paxPath}\n`;
      let total = Buffer.byteLength(rec, 'utf8') + 4;
      while (String(total).length + 1 + Buffer.byteLength(rec, 'utf8') !== total) total = String(total).length + 1 + Buffer.byteLength(rec, 'utf8');
      parts.push(tarChunk({ name: 'PaxHeader', type: 'x', data: `${total} ${rec}` }));
    }
    parts.push(tarChunk(e));
  }
  parts.push(Buffer.alloc(1024, 0));
  return Buffer.concat(parts);
}

try {
  await test('M1 (X2): PAX records with accented UTF-8 paths parse by byte length and validate trailing LF', () => {
    const paxPath = 'pkg/règles-café.md';
    const gz = gzipSync(buildTar([{ name: 'placeholder', paxPath, data: '# Café\n' }]));
    const extracted = extractTarGz(gz);
    assert.equal(extracted.files.get('règles-café.md')?.toString('utf8'), '# Café\n');
  });

  await test('M2 (X2, X2c, X229, A08): HTTP compressed cap, dot-dir refusal, file/dir collision refusal, Tree column', async () => {
    // 1. A dot directory (type '5') and what it holds deliver nothing, as the git path delivers nothing there; one named `.git` is refused.
    const dotDirGz = gzipSync(buildTar([{ name: 'pkg/.github/', type: '5' }, { name: 'pkg/.github/ci.yml', data: 'x\n' }, { name: 'pkg/a.md', data: 'a\n' }]));
    assert.deepEqual([...extractTarGz(dotDirGz).files.keys()], ['a.md'], 'a dot directory must be left out');
    const gitDirGz = gzipSync(buildTar([{ name: 'pkg/.git/', type: '5' }, { name: 'pkg/a.md', data: 'a\n' }]));
    assert.throws(() => extractTarGz(gitDirGz), (/** @type {any} */ err) => err.archiveCause === 'dot entry', 'a directory .git must be refused');
    // 2. File/directory path collision (`a/b` and `a/b/c`) refused before tree hash.
    const colGz = gzipSync(buildTar([{ name: 'pkg/a/b', data: 'file\n' }, { name: 'pkg/a/b/c', data: 'nested\n' }]));
    assert.throws(() => extractTarGz(colGz), /collision/i, 'file/directory path collision must be refused');
    // 3. HTTP compressed download size bounded before gunzip.
    const huge = new Uint8Array(4096).fill(0x41);
    const stream = new ReadableStream({ start(c) { c.enqueue(huge); c.close(); } });
    await assert.rejects(
      fetchHttpsArchive({ url: 'https://example.invalid/huge.tar.gz', maxBytes: 1024, fetchFn: async () => new Response(stream, { status: 200 }) }),
      /size|bomb|limit/i,
    );
  });

  await test('M3 (X229, X212): fetchTagTree does NOT pass empty core.sshCommand=, and ALLOWED_REPO_RE rejects file://', async () => {
    assert.equal(ALLOWED_REPO_RE.test('file:///tmp/repo'), false, 'ALLOWED_REPO_RE must reject file:// in production');
    assert.equal(ALLOWED_REPO_RE.test('https://example.invalid/r.git'), true);
    assert.equal(ALLOWED_REPO_RE.test('ssh://git@example.invalid/r.git'), true);
    /** @type {string[][]} */
    const calls = [];
    await observeGitCalls((a) => calls.push(a), async () => {
      await assert.rejects(
        fetchTagTree(work, { repo: 'https://127.0.0.1:1/nope.git', tag: 'v1', folder: '.', timeoutMs: 2000 }, () => { throw new Error('not fetched'); }),
        /not fetched/,
      );
    });
    const fetchCall = calls.find((a) => a.includes('fetch')) ?? [];
    assert.equal(fetchCall.includes('core.sshCommand='), false, `fetchTagTree must not pass empty core.sshCommand=: ${fetchCall.join(' ')}`);
  });

  await test('M4 (X212): git keep cleans up index.lock on fault and preserves skip-worktree entries', () => {
    const repo = join(work, 'm4-repo');
    cpSync(HUT, repo, { recursive: true });
    git(work, 'init', '-q', '-b', 'main', repo);
    giveAgreement(repo);
    // Mark a file skip-worktree and verify restoreIndex does not drop the flag or leak index.lock.
    git(repo, 'update-index', '--skip-worktree', 'AGENTS.md');
    const p = JSON.parse(callRaw(['-C', repo, 'change', '--put', 'extra.md'], { input: '# Extra\n' }).stdout);
    const k = JSON.parse(callRaw(['-C', repo, 'keep', p.result.witness, '--put', `extra.md=${p.result.waits[0]}`]).stdout);
    assert.equal(k.result.outcome, 'kept');
    assert.equal(existsSync(join(repo, '.git', 'index.lock')), false);
    const gitbindSrc = readFileSync(join(REPO_ROOT, 'src', 'core', 'gitbind.mjs'), 'utf8');
    assert.ok(gitbindSrc.includes('cleanupFault'), 'gitStore must expose cleanupFault to clean heldIndexLock on exception');
    assert.ok(gitbindSrc.includes('-v'), 'restoreIndex must inspect skip-worktree flags via ls-files -v');
  });

  await test('M5 (X215, X211): lock-holder is removed, writeDirectSafe is gone, check-rules enforces X215', () => {
    assert.equal(existsSync(join(REPO_ROOT, 'src', 'core', 'lock-holder.mjs')), false, 'lock-holder.mjs must be removed');
    const fsport = readFileSync(join(REPO_ROOT, 'src', 'core', 'fsport.mjs'), 'utf8');
    assert.equal(/export function writeDirectSafe/.test(fsport), false, 'writeDirectSafe must be removed');
    const rules = readFileSync(join(REPO_ROOT, 'scripts', 'check-rules.mjs'), 'utf8');
    assert.ok(rules.includes('fs-write-barrier'), 'check-rules.mjs must enforce X215 fs-write-barrier');
  });

  await test('M6 (X211): plainStore verifies newly written manifest objects on fresh descriptor and uses store.lock in cleanup', () => {
    const plainSrc = readFileSync(join(REPO_ROOT, 'src', 'core', 'plain.mjs'), 'utf8');
    assert.ok(plainSrc.includes('mObjVerify') && plainSrc.includes('cNewMVerify'), 'plain.mjs must verify manifest objects');
    const consentSrc = readFileSync(join(REPO_ROOT, 'src', 'core', 'consent.mjs'), 'utf8');
    assert.equal(consentSrc.includes("'.base/kept.lock'"), false, 'consent.mjs must use store.lock, not hardcoded .base/kept.lock');
    const steps = makeSteps(plainStore({ side: '.base', now: () => '2026-12-06T00:00:00.000Z' }));
    assert.ok(typeof steps.mObjVerify === 'function' && typeof steps.cNewMVerify === 'function');
  });

  await test('M7 (X220, X113): inspectStoreStrangers is read-only, setAsideStoreCopy blocks SIDE_KNOWN/.., scans nested .icloud, reads conflict-names.tsv', () => {
    const dir = join(work, 'm7-dir');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);
    // Nested .icloud stub must be detected.
    mkdirSync(join(dir, 'nested'), { recursive: true });
    writeFileSync(join(dir, 'nested', '.doc.md.icloud'), 'stub');
    // Conflicted kept copy must NOT cause inspectStoreStrangers to write into .base/objects/!
    const fakeW = `v3:${'c'.repeat(64)}`;
    const fakeM = `${JSON.stringify({ previous: null, witness: fakeW, date: '2026-12-06T00:00:00.000Z', tool: '2.0.0' })}\n`;
    const fakeHash = sha256Hex(Buffer.from(fakeM));
    writeFileSync(join(dir, '.base', 'kept (Alice conflicted copy)'), fakeM);
    const report = inspectStoreStrangers(dir);
    assert.equal(existsSync(join(dir, '.base', 'objects', fakeHash)), false, 'inspectStoreStrangers must be strictly read-only');
    assert.ok(report.evicted.includes('nested/.doc.md.icloud'), `nested .icloud missing: ${JSON.stringify(report.evicted)}`);
    // setAsideStoreCopy must reject SIDE_KNOWN and dot dirs!
    for (const bad of ['objects', 'undone', 'kept', '.', '..']) {
      assert.equal(setAsideStoreCopy(dir, bad).moved, false, `setAsideStoreCopy must refuse "${bad}"`);
    }
    const tsv = readFileSync(join(REPO_ROOT, 'data', 'conflict-names.tsv'), 'utf8');
    assert.ok(/Konflikt/i.test(tsv) && /en conflit/i.test(tsv), 'data/conflict-names.tsv must include FR/DE/IT patterns');
  });

  await test('M8 (X216): store-audit covers git side store, aside/, kept.lock.tmp.*, and renders details in text form', () => {
    const repo = join(work, 'm8-git');
    cpSync(HUT, repo, { recursive: true });
    git(work, 'init', '-q', '-b', 'main', repo);
    giveAgreement(repo);
    const side = join(repo, '.git', 'base');
    mkdirSync(join(side, 'aside'), { recursive: true });
    writeFileSync(join(side, 'aside', 'leftover.n.foo'), 'x');
    const chk = JSON.parse(callRaw(['-C', repo, 'check']).stdout);
    assert.ok(chk.result.store_audit, `git repo check must include store_audit: ${JSON.stringify(chk.result)}`);
    assert.ok(chk.result.store_audit.leftovers.some((/** @type {any} */ l) => l.path.includes('leftover.n.foo')), JSON.stringify(chk.result.store_audit));
    const txt = callRaw(['-C', repo, 'check'], { json: false }).stdout;
    assert.ok(txt.includes('leftover.n.foo'), `text check must show leftover path: ${txt}`);
  });

  await test('M9 (X115, X303): text change --back has no [object Object], bare undo answers without R01, find emits last_agreed after change', () => {
    const dir = join(work, 'm9-plain');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);
    const txt = callRaw(['-C', dir, 'change', '--back'], { json: false }).stdout;
    assert.equal(txt.includes('[object Object]'), false, `change --back text must not print [object Object]:\n${txt}`);
    assert.ok(txt.includes('last agreed:'), `change --back text must show last agreed:\n${txt}`);

    // Bare `undo` without witness lists undoable items and names `change --back` (exit 0, not R01!).
    const bareUndo = JSON.parse(callRaw(['-C', dir, 'undo']).stdout);
    assert.equal(bareUndo.exit, 0, `bare undo must exit 0, got ${JSON.stringify(bareUndo)}`);
  });

  await test('M10 (X203, X206, X243): dmflakey script runs keep+judge, lock-designs has no design-i exemption/silent cap, diff-ports tests DIRS & unlinkIfIdentity', () => {
    const sh = readFileSync(join(REPO_ROOT, 'scripts', 'powercut-linux-dmflakey.sh'), 'utf8');
    assert.ok(sh.includes(' keep '), 'powercut-linux-dmflakey.sh must run base keep under drop_writes');
    assert.ok(sh.includes('judge'), 'powercut-linux-dmflakey.sh must invoke X204 judge');

    const report = compareLockDesigns();
    for (const d of report.designs) {
      assert.equal(typeof d.cappedWithoutSync, 'boolean', 'lock-designs must report cappedWithoutSync');
      assert.equal(typeof d.cappedWithSync, 'boolean', 'lock-designs must report cappedWithSync');
      if (d.stuckWithoutSync > 0) assert.equal(d.admittedWithoutSync, false, `${d.id} with stuckWithoutSync>0 cannot be admitted`);
    }

    const diffSrc = readFileSync(join(REPO_ROOT, 'test', 'consent', 'diff-ports.mjs'), 'utf8');
    assert.ok(diffSrc.includes('unlinkIfIdentity'), 'diff-ports must exercise unlinkIfIdentity');
    assert.equal(diffSrc.includes("'ERR_DIR'"), false, 'diff-ports must not collapse EISDIR/ENOTDIR/EPERM into ERR_DIR');
    const dr = runDifferentialPorts({ seeds: [1, 7], stepsPerSeed: 30 });
    assert.equal(dr.mismatches.length, 0, JSON.stringify(dr.mismatches));
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
