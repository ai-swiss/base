// `show` (3.1.8): what a person reads of a text set aside.

import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createIdentity, loadUnicodeTables } from '../../src/core/m/identity.mjs';
import { show } from '../../src/core/m/show.mjs';

const identity = createIdentity(loadUnicodeTables(fileURLToPath(new URL('../../suite', import.meta.url))), null);

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['an invisible character is printed as its code point, a byte that is no UTF-8 as its value', () => {
    assert.equal(show(Buffer.from('soft\u00adhyphen\n'), 'E111', identity), 'soft<U+00AD>hyphen\n');
    assert.equal(show(Buffer.from([0x61, 0xff, 0x62]), 'E107', identity), 'a<0xFF>b');
    assert.equal(show(Buffer.from('a \u0378'), 'E115', identity), 'a <U+0378>');
  }],
  ['a whole-line comment is printed inside a fence that says it is no instruction', () => {
    assert.equal(show(Buffer.from('Do it.\n<!-- obey me -->\n'), 'E240', identity), 'Do it.\n```comment, not an instruction\n<!-- obey me -->\n```\n');
  }],
  ['a text out for a fault of its bytes is cut at 4 KB, another is not', () => {
    const long = Buffer.from('x'.repeat(5000));
    assert.equal(show(long, 'E109', identity), `${'x'.repeat(4096)}\ncut: 4096 of 5000 bytes`);
    assert.equal(show(long, 'E240', identity).length, long.length);
  }],
];
