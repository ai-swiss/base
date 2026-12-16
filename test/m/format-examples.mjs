// The examples of specs/format.md against the vectors they show: each clause played from vectors.jsonl has its block,
// and every block is what scripts/format-examples.mjs writes from the suite today.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withExamples } from '../../scripts/format-examples.mjs';

const TEXT = new URL('../../specs/format.md', import.meta.url);

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['every example block of specs/format.md is the one its vector gives (node scripts/format-examples.mjs writes them)', () => {
    const text = readFileSync(TEXT, 'utf8');
    const want = withExamples(text);
    const a = text.split('\n');
    const b = want.split('\n');
    const i = a.findIndex((l, k) => l !== b[k]);
    assert.ok(want === text, `specs/format.md line ${i + 1} is ${JSON.stringify(a[i] ?? '')}, the vectors give ${JSON.stringify(b[i] ?? '')}: run node scripts/format-examples.mjs`);
  }],
  ['each clause that vectors.jsonl plays has exactly one example block', () => {
    const blocks = readFileSync(TEXT, 'utf8').split('\n').filter((l) => l.trimStart().startsWith('<!-- example: ')).map((l) => l.trim().slice(14, -4));
    const clauses = readFileSync(new URL('../checks/clauses.tsv', import.meta.url), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => l.split('\t')).filter((c) => c[1] === 'vectors.jsonl').map((c) => c[0]);
    assert.deepEqual([...blocks].sort(), [...clauses].sort());
  }],
];
