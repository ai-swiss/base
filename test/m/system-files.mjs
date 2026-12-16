// A file an operating system writes by itself in a folder a person opens (3.1, Outside the format): `.DS_Store`,
// `._*`, `Thumbs.db` and `desktop.ini` are outside the format wherever they stand; inside a package they raise N423 in
// place of E325, and the pin of the package stays what it was. Any other dot entry in a package is still E325. Each
// case asserts codes, places and the state, never a sentence.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readState } from '../../src/core/m/program.mjs';

const KITCHEN = '# Kitchen\nBASE: 2.0.\n\n## Rules\n\n### When food runs out\n\nCall the supplier.\n';

/** The digest of the kitchen folder as 3.6 defines it, from its two files: the pin a holder writes. */
function kitchenPin() {
  const sha = (/** @type {string} */ s) => createHash('sha256').update(s).digest('hex');
  const line = `${sha(KITCHEN)}  AGENTS.md\n`;
  return `sha256:${sha(line)}`;
}

/**
 * The findings and the state of the hut with the kitchen package mounted and pinned, and the entries given.
 * @param {Record<string, string>} more files @param {string[]} dots
 */
function read(more, dots = []) {
  const files = new Map([['AGENTS.md', `# Hut\nBASE: 2.0.\nMounts: kitchen ${kitchenPin()}\n\nThe hut.\n`], ['kitchen/AGENTS.md', KITCHEN], ...Object.entries(more)].map(([p, t]) => [p, Buffer.from(t)]));
  const lines = readState(/** @type {Map<string, Buffer>} */ (files), [], dots).facts.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { findings: lines.filter((l) => l[0] === 'finding').map((l) => l.slice(1, 3)), state: lines.find((l) => l[0] === 'state')?.[1], files: lines.filter((l) => l[0] === 'file').map((l) => l[1]) };
}

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['the package as pinned is valid', () => {
    assert.deepEqual(read({}), { findings: [], state: 'valid', files: ['AGENTS.md', 'kitchen/AGENTS.md'] });
  }],
  ['.DS_Store and ._ files in a package: N423, no E325, the package in service', () => {
    assert.deepEqual(read({}, ['kitchen/.DS_Store', 'kitchen/._AGENTS.md']).findings, [['N423', 'kitchen/.DS_Store'], ['N423', 'kitchen/._AGENTS.md']]);
    assert.equal(read({}, ['kitchen/.DS_Store']).state, 'valid');
  }],
  ['Thumbs.db and desktop.ini in a package: N423, no fact of the file, the pin unchanged', () => {
    const r = read({ 'kitchen/Thumbs.db': 'x', 'kitchen/desktop.ini': 'x' });
    assert.deepEqual(r, { findings: [['N423', 'kitchen/Thumbs.db'], ['N423', 'kitchen/desktop.ini']], state: 'valid', files: ['AGENTS.md', 'kitchen/AGENTS.md'] });
  }],
  ['another dot entry in a package is still E325; at the root the four names raise nothing', () => {
    assert.deepEqual(read({}, ['kitchen/.git']).findings, [['E325', 'kitchen/.git']]);
    assert.deepEqual(read({ 'Thumbs.db': 'x', 'desktop.ini': 'x' }, ['.DS_Store', '._x']), { findings: [], state: 'valid', files: ['AGENTS.md', 'kitchen/AGENTS.md'] });
  }],
];
