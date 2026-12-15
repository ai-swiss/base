// The sample of the evidence for T12 that runs at every commit, in a few seconds: a few pairs (S, S') of each unit
// kind on the reference reader and the exhaustive search at its small bound, each with no violation; and the two
// runs that must fail, so that a generator or a search that has gone blind is caught at once. The full runs
// (10,000 pairs per unit kind, the bound of PREUVES) are a weekly job and a release gate: RELEASING.md, step 3.

import assert from 'node:assert/strict';
import { ANNEX, loadAnnex, search } from './exhaustive.mjs';
import { describe, readerOf, runPairs } from './pairs.mjs';

/** The seed of the sample: fixed, so that a failure at a commit is the same on every machine. */
const SEED = 20261203;

/** @type {Array<[string, () => (void | Promise<void>)]>} */
export const cases = [
  [`pairs (S, S'): 50 of each unit kind on the reference reader, seed ${SEED}, no violation`, async () => {
    const r = runPairs({ read: await readerOf(null), perKind: 50, seed: SEED });
    assert.deepEqual(r.violations.map(describe), []);
    for (const [kind, k] of Object.entries(r.byKind)) {
      assert.equal(k.pairs, 50, kind);
      assert.ok(k.compared > 0, `${kind}: no x was sound in S and in S', so the pairs of this kind compared nothing`);
    }
  }],
  ['pairs (S, S\'): the reader with the gap rules by thing of FUSION-v2 breaks T12 within 200 pairs of unit item', async () => {
    const r = runPairs({ read: await readerOf('by-thing'), perKind: 200, seed: SEED, kinds: ['item'], stopAfter: 1 });
    assert.ok(r.violations.length > 0, 'the pair generator finds no violation on a reader whose T12 is false (test/t12/gaps-by-thing.mjs): it no longer reaches what a gap by thing misses');
  }],
  ['exhaustive search on the Datalog annex, small bound: no violation', () => {
    const r = search({ program: loadAnnex(ANNEX), bound: 'small' });
    assert.equal(r.found, 0, r.violations.map((v) => `x ${v.x}\n  S: ${JSON.stringify(v.s)}\n  S': ${JSON.stringify(v.s2)}`).join('\n'));
    assert.ok(r.comparisons > 0, 'the search compared nothing');
  }],
  ['exhaustive search: the annex without gap rule G2 (adoption) breaks T12 at the small bound', () => {
    const r = search({ program: loadAnnex(ANNEX, ['g2']), bound: 'small', limit: 1 });
    assert.ok(r.found > 0, 'the search finds no violation on an annex with G2 removed: the bound no longer holds an adoption from a damaged face');
  }],
];
