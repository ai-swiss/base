// The identity reads the Unicode tables by ranges (3.3): for every code point from U+0000 to U+10FFFF, its class,
// its age and whether it is a reserved default-ignorable one are what a table of one cell per code point, filled
// from the same lines, gives; and the normal forms of every code point the tables hold are those that table gives.
// The table of one cell per code point is built here, from the lines, so the reader is not its own judge.

import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createIdentity, loadUnicodeTables } from '../../src/core/m/identity.mjs';
import { createNormaliser } from '../../src/core/m/normalise.mjs';

const SUITE = fileURLToPath(new URL('../../suite/', import.meta.url));
const LAST = 0x10ffff;

/**
 * One cell per code point, filled from runs: the value of the run that holds it, or `none`.
 * @template V @param {Array<{ first: number, last: number }>} runs @param {(r: any) => V} value @param {V} none
 * @returns {V[]}
 */
function cells(runs, value, none) {
  const out = new Array(LAST + 1).fill(none);
  for (const r of runs) for (let cp = r.first; cp <= r.last; cp++) out[cp] = value(r);
  return out;
}

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['class, age and default-ignorable of every code point equal a table of one cell per code point', () => {
    const tables = loadUnicodeTables(SUITE);
    for (const upTo of [null, '16.0.0']) {
      const id = createIdentity(tables, upTo);
      const kept = (/** @type {{ age: string }} */ r) => upTo === null || id.cmpVersion(r.age, upTo) <= 0;
      const cls = cells(tables.chars.filter(kept), (r) => r.cls, 'U');
      const age = cells(tables.chars.filter(kept), (r) => r.age, null);
      const ign = cells(tables.ignorable.filter(kept), () => true, false);
      for (let cp = 0; cp <= LAST; cp++) {
        if (id.classOf(cp) !== cls[cp] || id.ageOf(cp) !== age[cp] || id.ignorable(cp) !== (cls[cp] === 'U' && ign[cp])) {
          assert.fail(`U+${cp.toString(16).toUpperCase()} at ${upTo}: ${id.classOf(cp)} ${id.ageOf(cp)} ${id.ignorable(cp)}, the table gives ${cls[cp]} ${age[cp]} ${cls[cp] === 'U' && ign[cp]}`);
        }
      }
      assert.equal(id.classOf(LAST + 1), 'U');
      assert.equal(id.earliest, [...new Set(tables.chars.filter(kept).map((r) => r.age))].sort(id.cmpVersion)[0]);
    }
  }],
  ['the normal forms of every code point the tables hold equal those of a table of one cell per code point', () => {
    const tables = loadUnicodeTables(SUITE);
    const id = createIdentity(tables, null);
    const ccc = cells(tables.ccc, (r) => r.ccc, 0);
    const byCells = createNormaliser({
      ccc: (cp) => ccc[cp] ?? 0,
      decomp: new Map(tables.decomp.map((r) => [r.cp, r])),
      pairs: new Map(tables.pairs.map((r) => [r.a * 0x110000 + r.b, r.c])),
      excluded: new Set(tables.excluded.map((r) => r.cp)),
    });
    for (const r of tables.chars) {
      for (let cp = Math.max(r.first, 0x80); cp <= r.last; cp++) {
        // Each code point after a combining mark and before one, so that canonical order and composition are asked.
        const s = String.fromCodePoint(0x61, cp, 0x0301, 0x0323);
        if (id.nfd(s) !== byCells.nfd(s) || id.nfkc(s) !== byCells.nfkc(s) || id.isNfc(s) !== byCells.isNfc(s)) assert.fail(`U+${cp.toString(16).toUpperCase()}: the normal forms differ`);
      }
    }
  }],
];
