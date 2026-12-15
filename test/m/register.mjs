// The register of findings and two of its rows held to the reader (3.8): the table of 3.8 and `suite/codes.tsv`
// agree row by row (scripts/check-register.mjs), and a difference is named by its code; E111 no longer hides an E109
// on a later line; and the `base` line of the empty state gives v(S) as a version, never null. Each case asserts codes,
// places and values, never a sentence.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { differences, placeForm } from '../../scripts/check-register.mjs';
import { readState } from '../../src/core/m/program.mjs';

const TEXT = readFileSync(new URL('../../specs/format.md', import.meta.url), 'utf8');
const TSV = readFileSync(new URL('../../suite/codes.tsv', import.meta.url), 'utf8');
const FILES = { text: 'specs/format.md', tsv: 'suite/codes.tsv' };

/** The first lines of the facts of a folder. @param {Record<string, string>} files */
function facts(files) {
  return readState(new Map(Object.entries(files).map(([p, t]) => [p, Buffer.from(t, 'utf8')]))).facts.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['the table of 3.8 and codes.tsv agree, row by row', () => {
    assert.deepEqual(differences(TEXT, TSV, FILES), []);
  }],
  ['a row that differs is named by its code; a place that names no form fails by its code', () => {
    const stage = TSV.replace(/^E260\t[^\t]*\t/m, 'E260\t2\t');
    assert.deepEqual(differences(TEXT, stage, FILES).filter((d) => d.startsWith('E260')).length, 1);
    assert.equal(placeForm('somewhere in the file'), null);
    assert.equal(placeForm('the path, or the `BASE:` line'), 'path, path:line');
  }],
  ['E111 on a line, then E109 on a later line: both', () => {
    const got = facts({ 'AGENTS.md': '# Root\nBASE: 2.0.\n\n## Rules\n\n### Greet\n\nSay hi\u200b.\nCafe\u0301 first.\n' }).filter((l) => l[0] === 'finding').map((l) => l.slice(1, 3));
    assert.deepEqual(got, [['E109', 'AGENTS.md'], ['E111', 'AGENTS.md:8']]);
  }],
  ['the empty state: v(S) is a version', () => {
    const base = facts({})[0];
    assert.equal(base[0], 'base');
    assert.match(String(base[2]), /^\d+\.\d+\.\d+$/);
  }],
];
