// The findings of a name (3.1, Names; 3.8): E115 at a file name gives as its argument the code point of the first
// character the reader's table does not hold, as its row of the register says; and the table of refused names holds
// no row that another row already refuses by its fold. Each case asserts codes and arguments only.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseNamesRefused } from '../../src/core/m/names.mjs';
import { programSuite, readState } from '../../src/core/m/program.mjs';

const REFUSED = readFileSync(new URL('../../suite/names-refused.tsv', import.meta.url), 'utf8');

/**
 * The finding lines of a folder, as `[code, place, argument]`.
 * @param {Record<string, string>} files
 */
export function findings(files) {
  const { facts } = readState(new Map(Object.entries(files).map(([p, t]) => [p, Buffer.from(t, 'utf8')])));
  return facts.split('\n').filter((l) => l.startsWith('["finding"')).map((l) => JSON.parse(l).slice(1, 4));
}

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['E115 at a file name names the code point it does not hold', () => {
    assert.deepEqual(findings({ 'AGENTS.md': '# Root\nBASE: 2.0.\n', 'bad͸.md': 'hi\n' }), [['E115', 'bad͸.md', 'U+0378']]);
  }],
  ['E115 at a folder name names the first such code point', () => {
    assert.deepEqual(findings({ 'AGENTS.md': '# Root\nBASE: 2.0.\n', 'x͸͹/note.md': 'hi\n' }), [['E115', 'x͸͹', 'U+0378']]);
  }],
  ['the refused names hold no row that folds as another row', () => {
    assert.doesNotThrow(() => parseNamesRefused(REFUSED, programSuite().identity));
    const doubled = REFUSED.replace('LPT3\tdevice\t2.0\t\n', 'LPT3\tdevice\t2.0\t\nLPT³\tdevice\t2.0\t\n');
    assert.notEqual(doubled, REFUSED, 'suite/names-refused.tsv has the row LPT3');
    assert.throws(() => parseNamesRefused(doubled, programSuite().identity), /names-refused\.tsv: line \d+ holds "LPT³", which folds as a row above does/);
  }],
];
