// The uses of each row of `suite/effects.tsv` (scripts/effects-uses.mjs): every row is held by a vector of the suite
// or named by a module of src/, and a row that nothing uses fails `--check` by its written form.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../scripts/effects-uses.mjs', import.meta.url));
const TABLE = fileURLToPath(new URL('../../suite/effects.tsv', import.meta.url));

/** @param {string[]} args */
const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 120000 });

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['every row of effects.tsv has a use: the check passes on the suite', () => {
    const r = run(['--check']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.split('\n').filter(Boolean).length, readFileSync(TABLE, 'utf8').split('\n').filter(Boolean).length - 2);
  }],
  ['a row that no vector and no module uses fails the check, named', () => {
    const table = join(mkdtempSync(join(tmpdir(), 'base-effects-uses-')), 'effects.tsv');
    writeFileSync(table, `${readFileSync(TABLE, 'utf8')}(attest, idempotent)\tattest\tidempotent\n`);
    const r = run(['--check', '--table', table]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /\(attest, idempotent\)/);
  }],
];
