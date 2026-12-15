#!/usr/bin/env node
// check: {"kind":"model","exhaustive":false,"requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Fault and lock verifier (`test/cases/write-path-verifier.mjs`): persistent and ambiguous faults, torn data recovery, and lock design invariants.","fr":"Vérificateur de fautes et verrous (`test/cases/write-path-verifier.mjs`): fautes persistantes et ambiguës, reprise de données tronquées et invariants de verrou."}}
// C1 Phase 4 (X201, X202, X243): verifier exploring simple, persistent, and ambiguous faults; lock holders, torn data,
// and undone store flush races using product functions directly; and prototype comparison of all 3 lock designs.

import assert from 'node:assert/strict';

import { createSuite } from '../lib/harness.mjs';
import { initKeep, makeSteps, runSteps } from '../../src/core/consent.mjs';
import { parseManifest, plainStore, serializeManifest } from '../../src/core/plain.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { MemFS } from '../consent/memfs.mjs';
import { compareLockDesigns } from '../consent/lock-designs.mjs';
import { checkScenario, problemsOf } from '../consent/check.mjs';

const { test, finish } = createSuite({ summary: 'WRITE PATH VERIFIER', source: new URL(import.meta.url), declares: /^await test\(/gm });

/** Build a fresh MemFS holding one agreed file `a.md`, then activate any fault injection after setup. @param {any} [opts] */
function setupMem(opts = {}) {
  const fs = new MemFS();
  fs.ensureSide('.base');
  const a0 = Buffer.from('A0\n');
  const a0h = sha256Hex(a0);
  fs.write('a.md', a0);
  fs.write(`.base/objects/${a0h}`, a0);
  const m = serializeManifest({ files: new Map([['a.md', { sha: a0h, size: a0.length }]]), witness: `v3:${'0'.repeat(64)}`, previous: null, date: '2026-12-01T00:00:00.000Z' });
  const mh = sha256Hex(m);
  fs.write(`.base/objects/${mh}`, m);
  fs.write('.base/kept', m);
  fs.baseline();
  fs.ops = 0;
  if (opts.persistentFault) fs.persistentFault = opts.persistentFault;
  if (opts.ambiguousFault) fs.ambiguousFault = opts.ambiguousFault;
  if (opts.indeterminatePaths) fs.indeterminatePaths = new Set(opts.indeterminatePaths);
  return { fs, baseId: mh };
}

/** Assert manifest integrity and cleanliness on refusal after a faulted keep. */
function assertKeepInvariants(/** @type {MemFS} */ fs, /** @type {any} */ out, /** @type {string} */ baseId, /** @type {string} */ label, /** @type {boolean} */ checkCleanRefusal) {
  assert.ok(['kept', 'kept; not placed', 'refused'].includes(out.kind), `${label}: ${JSON.stringify(out)}`);
  const kRaw = /** @type {Buffer} */ (fs.peek('.base/kept'));
  assert.ok(kRaw !== null, `${label}: missing .base/kept`);
  const km = parseManifest(kRaw);
  assert.equal(km.corrupt, undefined, `${label}: corrupt manifest`);
  for (const [, info] of km.files) assert.ok(fs.peek(`.base/objects/${info.sha}`) !== null, `${label}: missing object ${info.sha}`);
  if (sha256Hex(kRaw) !== baseId) assert.notEqual(out.kind, 'refused', `${label}: K moved but answered refused`);
  if (!checkCleanRefusal || out.kind !== 'refused') return;
  assert.equal(sha256Hex(kRaw), baseId, `${label}: refused keep must not move K`);
  assert.equal(fs.peek('.base/kept.lock'), null, `${label}: refused keep left kept.lock`);
  assert.deepEqual(fs.readdir('.base/pending') ?? [], [], `${label}: refused keep left pending intent`);
  const tmpFiles = fs.files().filter((f) => f.includes('kept.lock.tmp.') || f.includes('/tmp.'));
  assert.deepEqual(tmpFiles, [], `${label}: refused keep left temp files: ${tmpFiles.join(', ')}`);
}

await test('X201: verifier explores simple, persistent (ENOSPC/EROFS/ESTALE/EMFILE/ENAMETOOLONG), and ambiguous faults with invariants', () => {
  const store = plainStore({ side: '.base', now: () => '2026-12-06T00:00:00.000Z' });
  const steps = makeSteps(store);
  const proposal = new Map([['a.md', Buffer.from('A1\n')]]);
  const w = `v3:${'1'.repeat(64)}`;

  for (const code of ['ENOSPC', 'EROFS', 'ESTALE', 'EMFILE', 'ENAMETOOLONG']) {
    for (let at = 1; at <= 40; at++) {
      const { fs, baseId } = setupMem({ persistentFault: { afterOp: at, code, classes: ['write', 'rename', 'link', 'fsync'] } });
      const out = runSteps(steps, initKeep({ who: 'W1', named: proposal, witness: w, base: baseId, tested: true }), fs);
      assertKeepInvariants(fs, out, baseId, `${code}@${at}`, true);
    }
  }

  for (const opKind of ['rename', 'link', 'unlink', 'fsync']) {
    for (let nth = 1; nth <= 12; nth++) {
      const { fs, baseId } = setupMem({ ambiguousFault: { op: opKind, nth, code: 'EIO' } });
      const out = runSteps(steps, initKeep({ who: `W2-${nth}`, named: proposal, witness: w, base: baseId, tested: true }), fs);
      assertKeepInvariants(fs, out, baseId, `ambiguous ${opKind}@${nth}`, false);
      if (fs.ambiguousSeen < nth) break;
    }
  }

  // 3. Three-valued `exists` / `readdir` (present, absent, indeterminate error).
  const { fs: indFs } = setupMem({ indeterminatePaths: new Set(['.base/pending']) });
  assert.throws(() => indFs.exists('.base/pending'), (/** @type {any} */ e) => e.code === 'EIO');
  assert.throws(() => indFs.readdir('.base/pending'), (/** @type {any} */ e) => e.code === 'EIO');
});

await test('X202: MemFS models torn data on power cut, unlinkIfIdentity, and product scenarios pass with zero violations', () => {
  const { fs } = setupMem();
  fs.write('tmp.txt', Buffer.from('0123456789abcdef'));
  const states = fs.crashStates('ordered', 1 << 12, { torn: true });
  const hasTorn = states.some((s) => {
    const b = s.peek('tmp.txt');
    return b !== null && b.length > 0 && b.length < 16;
  });
  assert.equal(hasTorn, true, 'torn: true must enumerate partial-prefix data states before fsync');

  // Verify `unlinkIfIdentity` refuses mismatch and removes matching inode.
  const id = fs.identity('tmp.txt');
  assert.equal(fs.unlinkIfIdentity('tmp.txt', id + 999), 'mismatch');
  assert.ok(fs.peek('tmp.txt') !== null);
  assert.equal(fs.unlinkIfIdentity('tmp.txt', id, /** @type {any} */ (sha256Hex(Buffer.from('0123456789abcdef')))), 'ok');
  assert.equal(fs.peek('tmp.txt'), null);

  // Run product scenarios (undone purge race + single + hand) directly via checkScenario.
  for (const sc of ['single', 'purgetoday', 'purgefix']) {
    const res = checkScenario(sc, {});
    assert.deepEqual(problemsOf(res), [], `scenario ${sc} had problems`);
  }
});

await test('X243: all three lock designs prototyped and compared on the verifier (with and without sync actor)', () => {
  const report = compareLockDesigns();
  assert.equal(report.designs.length, 3, 'must compare all 3 designs (i, ii, iii)');
  for (const d of report.designs) {
    assert.ok(d.statesWithoutSync > 0, `${d.id}: statesWithoutSync > 0`);
    assert.ok(d.statesWithSync > 0, `${d.id}: statesWithSync > 0`);
    assert.equal(d.violationsWithoutSync.length, 0, `${d.id} violations without sync: ${JSON.stringify(d.violationsWithoutSync)}`);
    assert.equal(typeof d.admittedWithoutSync, 'boolean');
    assert.equal(typeof d.admittedWithSync, 'boolean');
  }
  assert.ok(['design-i', 'design-ii', 'design-iii'].includes(report.selected), `selected design: ${report.selected}`);
  assert.ok(typeof report.reduction === 'string' && report.reduction.length > 0);
});

finish();
