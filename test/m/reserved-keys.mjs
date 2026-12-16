// The keys that start with `base-`, reserved by the format: in a skill header at every depth of an opaque block
// (E255, clause (h) of the header scanner), and in the header of an information file, where such a line is read no
// further and gives notice N422 (3.4, An information file, step 1). Each case asserts codes and fact ids only.

import assert from 'node:assert/strict';
import { scanHeader, scanInformationHeader } from '../../src/core/m/header.mjs';
import { findings } from './name-findings.mjs';

/** @param {string} body the lines between the two `---` lines of a skill header */
const codesOf = (body) => scanHeader(['---', 'name: sk', 'description: d', ...body.split('\n'), '---'], 'sk', ['allowed-tools']).findings.map((f) => f.code);

const ROOT = '# Hut\nBASE: 2.0.\n\nThe desk.\n';

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['E255: a base- key three levels down in a mapping of rule 2', () => {
    assert.deepEqual(codesOf('metadata:\n  sub:\n    base-secret: sneaky'), ['E255']);
  }],
  ['E255: a base- key in a sequence entry and four levels down', () => {
    assert.deepEqual(codesOf('k:\n  - base-x: 1'), ['E255']);
    assert.deepEqual(codesOf('k:\n  a:\n    b:\n      base-x: 1'), ['E255']);
  }],
  ['no E255: base- as text of a block scalar, as a value, or in another case', () => {
    assert.deepEqual(codesOf('k:\n  a: |\n    base-x: 1'), []);
    assert.deepEqual(codesOf('k:\n  a:\n    b: base-x'), []);
    assert.deepEqual(codesOf('k:\n  a:\n    Base-x: 1'), []);
  }],
  ['N422: a base- line of an information header gives a notice with its key, and no meta line', () => {
    const h = scanInformationHeader(['---', 'owner: desk', 'base-kind: table', 'base-x:', '---', '# Prices']);
    assert.deepEqual(h.findings, []);
    assert.deepEqual(h.notices.map((n) => [n.code, n.argument, n.line]), [['N422', 'base-kind', 3], ['N422', 'base-x', 4]]);
    assert.deepEqual(h.metas.map((m) => m.key), ['owner']);
  }],
  ['N422 in the facts: at the line, the state stays valid', () => {
    const got = findings({ 'AGENTS.md': ROOT, 'prices.md': '---\nbase-kind: table\n---\n# Prices\n' });
    assert.deepEqual(got, [['N422', 'prices.md:2', 'base-kind']]);
  }],
];
