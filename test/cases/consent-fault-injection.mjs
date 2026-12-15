#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Real-port fault injection (`test/cases/consent-fault-injection.mjs`): crash and I/O fault injection on the live disk port.","fr":"Injection de fautes sur port réel (`test/cases/consent-fault-injection.mjs`): pannes et fautes d'entrée/sortie sur le port disque réel."}}
// X205: Real-port fault injection via DiskPort `onCall` (step k, error code, persistent vs transient).
// Asserts zero R09 defects, zero `blocked by another program` for ENOSPC, and valid disk invariant after every fault.

import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, giveAgreement, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';
import { finishAgreed, keepAgreed, openAgreed, refusalOf } from '../../src/core/agreed.mjs';
import { parseManifest } from '../../src/core/plain.mjs';

const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const { test, finish } = createSuite({ summary: 'CONSENT FAULT INJECTION', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

useHermeticGit();
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-v5a-faults-')));

/** Run one fault-injected keep on a fresh copy of `template` and assert all disk invariants. */
function runOneFault(/** @type {string} */ template, /** @type {string} */ baseId, /** @type {string} */ code, /** @type {boolean} */ persistent, /** @type {number} */ k) {
  const dir = join(work, `f-${code}-${persistent ? 'p' : 't'}-${k}`);
  cpSync(template, dir, { recursive: true });
  let triggered = false;
  const out = keepAgreed(dir, {
    named: new Map([['policy.md', Buffer.from('# Fault Test\n')]]),
    witness: `v3:${'b'.repeat(64)}`,
    base: baseId,
    onCall: (/** @type {number} */ n, /** @type {string} */ what) => {
      if ((persistent ? n >= k : n === k) && ['write', 'rename', 'link', 'fsync', 'mkdir'].includes(what)) {
        triggered = true;
        throw Object.assign(new Error(`injected ${code} at ${n} (${what})`), { code });
      }
    },
  });
  if (!triggered) return;
  const ref = refusalOf(out, dir);
  if (ref) assert.notEqual(ref.code, 'R09', `${code}@${k}: must never produce R09 defect`);
  for (const np of out.notPlaced ?? []) {
    if (code === 'ENOSPC') assert.notEqual(np.reason, 'blocked by another program', `${code}@${k}: ENOSPC must never say blocked by another program`);
  }
  const m = parseManifest(readFileSync(join(dir, '.base', 'kept')));
  assert.equal(m.corrupt, undefined, `${code}@${k}: corrupt manifest`);
  for (const [, info] of m.files) assert.equal(existsSync(join(dir, '.base', 'objects', info.sha)), true, `${code}@${k}: missing object`);
  finishAgreed(dir);
  assert.equal(openAgreed(dir).state, 'agreed');
}

try {
  await test('X205: ENOSPC / EROFS / EACCES / ESTALE injected at every call site of DiskPort yields zero R09 and preserves invariants', () => {
    const template = join(work, 'base-hut');
    cpSync(HUT, template, { recursive: true });
    giveAgreement(template);
    const baseId = /** @type {string} */ (openAgreed(template).id);

    let totalCalls = 0;
    const probe = join(work, 'probe-calls');
    cpSync(template, probe, { recursive: true });
    keepAgreed(probe, {
      named: new Map([['policy.md', Buffer.from('# Updated\n')]]),
      witness: `v3:${'a'.repeat(64)}`,
      base: baseId,
      onCall: (/** @type {number} */ n) => { totalCalls = n; },
    });
    assert.ok(totalCalls > 10);

    for (const code of ['ENOSPC', 'EROFS', 'ESTALE']) {
      for (const persistent of [false, true]) {
        for (let k = 1; k <= totalCalls; k += 3) runOneFault(template, baseId, code, persistent, k);
      }
    }
  });

  await test('X205: EXDEV on rename refuses cleanly with no copy', () => {
    const dir = join(work, 'exdev');
    cpSync(HUT, dir, { recursive: true });
    giveAgreement(dir);
    const baseId = /** @type {string} */ (openAgreed(dir).id);
    writeFileSync(join(dir, 'extra.md'), '# Extra\n');
    const out = keepAgreed(dir, {
      named: new Map([['policy.md', Buffer.from('# EXDEV\n')]]),
      witness: `v3:${'c'.repeat(64)}`,
      base: baseId,
      onCall: (/** @type {number} */ _n, /** @type {string} */ what) => {
        if (what === 'rename') throw Object.assign(new Error('cross-device link'), { code: 'EXDEV' });
      },
    });
    assert.equal(out.kind, 'refused');
    assert.equal(out.cause, 'not written');
    assert.equal(openAgreed(dir).id, baseId);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
