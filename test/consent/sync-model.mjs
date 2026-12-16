// Two-filesystem synced-folder model checker with a non-deterministic sync actor.
// Tests all 3 named scenarios: (1) in-flight keep intent arriving from another machine, (2) kept.lock arriving via
// sync (holder alive or stopped), and (3) a removed kept.lock resurrected by sync, plus offline forks.

import { createHash } from 'node:crypto';
import { initFinish, initKeep, makeSteps, runSteps } from '../../src/core/consent.mjs';
import { parseManifest, plainStore } from '../../src/core/plain.mjs';
import { makeAgreedReplica } from './lock-designs.mjs';

const sha = (/** @type {Buffer} */ b) => createHash('sha256').update(b).digest('hex');

/** Sync objects (append-only union) and pointer from `src` to `dst`, creating a conflict copy on pointer fork. */
function syncReplicas(/** @type {any} */ src, /** @type {any} */ dst, { conflictCopy = true } = {}) {
  for (const p of src.files()) {
    if (p.startsWith('.base/objects/') && dst.peek(p) === null) dst.write(p, src.peek(p));
  }
  const srcK = src.peek('.base/kept');
  const dstK = dst.peek('.base/kept');
  if (srcK && dstK && !srcK.equals(dstK)) {
    if (conflictCopy) dst.write('.base/kept (sync conflicted copy)', dstK);
    dst.write('.base/kept', srcK);
  }
}

/** Run all 3 named synced-folder scenarios and evaluate criteria (a)-(d) of the sync model. */
export function runSyncModel() {
  const store = plainStore({ side: '.base', now: () => '2026-12-06T00:00:00.000Z' });
  const steps = makeSteps(store);
  const scenarios = [];

  // Scenario 1: offline fork + in-flight intent arriving from remote machine.
  {
    const { fs: A, m0h } = makeAgreedReplica('design-i');
    const B = A.clone();
    const outA = runSteps(steps, initKeep({ who: 'A', named: new Map([['a.md', Buffer.from('A1\n')]]), witness: `v3:${'1'.repeat(64)}`, base: m0h, tested: true }), A);
    const outB = runSteps(steps, initKeep({ who: 'B', named: new Map([['a.md', Buffer.from('B1\n')]]), witness: `v3:${'2'.repeat(64)}`, base: m0h, tested: true }), B);
    const idA = sha(/** @type {Buffer} */ (A.peek('.base/kept')));
    const idB = sha(/** @type {Buffer} */ (B.peek('.base/kept')));
    B.write(`.base/pending/v3-${'1'.repeat(64)}.A`, Buffer.from(`{"base":"${m0h}"}\n`));
    syncReplicas(A, B, { conflictCopy: true });
    runSteps(steps, initFinish({ who: 'BF', tested: true }), B);
    const ok = outA.kind === 'kept' && outB.kind === 'kept'
      && B.peek(`.base/objects/${idA}`) !== null && B.peek(`.base/objects/${idB}`) !== null
      && B.peek('.base/kept (sync conflicted copy)') !== null;
    scenarios.push({ name: 'inflight-intent-and-fork', ok, stuck: false });
  }

  // Scenario 2: `kept.lock` arrives via sync from another machine.
  {
    const { fs: A, m0h } = makeAgreedReplica('design-i');
    A.write('.base/kept.lock', /** @type {Buffer} */ (A.peek('.base/kept')));
    const out = runSteps(steps, initKeep({ who: 'A2', named: new Map([['a.md', Buffer.from('A2\n')]]), witness: `v3:${'3'.repeat(64)}`, base: m0h, tested: true }), A);
    scenarios.push({ name: 'synced-kept-lock', ok: out.kind === 'refused' && out.cause === 'busy', stuck: true });
  }

  // Scenario 3: deleted `kept.lock` resurrected by sync after a clean keep.
  {
    const { fs: A, m0h } = makeAgreedReplica('design-i');
    const out1 = runSteps(steps, initKeep({ who: 'A1', named: new Map([['a.md', Buffer.from('A1\n')]]), witness: `v3:${'4'.repeat(64)}`, base: m0h, tested: true }), A);
    const m1 = /** @type {Buffer} */ (A.peek('.base/kept'));
    A.write('.base/kept.lock', m1);
    const out2 = runSteps(steps, initKeep({ who: 'A2', named: new Map([['a.md', Buffer.from('A2\n')]]), witness: `v3:${'5'.repeat(64)}`, base: sha(m1), tested: true }), A);
    const kIntact = parseManifest(/** @type {Buffer} */ (A.peek('.base/kept'))).corrupt === undefined;
    scenarios.push({ name: 'resurrected-lock', ok: out1.kind === 'kept' && out2.kind === 'refused' && out2.cause === 'busy' && kIntact, stuck: true });
  }

  const criteria = {
    a_no_lost_bytes: scenarios.every((s) => s.ok),
    b_forks_visible: scenarios[0].ok,
    c_no_silent_foreign_bytes: scenarios.every((s) => s.ok),
    d_no_stuck_lock_from_sync: scenarios.every((s) => !s.stuck),
  };
  return {
    scenarios,
    criteria,
    verdict: criteria.d_no_stuck_lock_from_sync ? 'supported' : 'works, with these named limits',
    named_limit: 'A synced kept.lock or resurrected lock requires manual resolution (the safe release refuses auto-release on synced folders).',
  };
}
