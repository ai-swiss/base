// `show` (3.1.8) and the comments of a text it prints: every comment stands inside a fence labelled with the label of
// the row `comment-not-an-instruction` of lines.tsv, whether it holds one line or several, closed or left open, and
// no line inside it can close the fence. The cases compare the lines of the fence, never a sentence for a person.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { show } from '../../src/core/m/show.mjs';
import { programSuite } from '../../src/core/m/program.mjs';

const LABEL = readFileSync(new URL('../../suite-interface/lines.tsv', import.meta.url), 'utf8').split('\n').map((l) => l.split('\t')).find((c) => c[0] === 'comment-not-an-instruction')?.[1];

/**
 * The lines `show` prints for a text set aside, with the fences found: each `[open, close]` index pair of a line of
 * backticks and the label, and of the line that closes it.
 * @param {string} text
 */
function fences(text) {
  const lines = show(Buffer.from(text, 'utf8'), 'E240', programSuite().identity).split('\n');
  /** @type {Array<[number, number]>} */
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const run = /^`{3,}/.exec(lines[i])?.[0];
    if (run === undefined || lines[i].slice(run.length) !== LABEL) continue;
    // A fence closes at the first later line of backticks alone at least as long as its opening run (CommonMark).
    const close = lines.findIndex((l, j) => j > i && /^`+$/.test(l) && l.length >= run.length);
    found.push([i, close]);
  }
  return { lines, found };
}

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['a comment on three lines stands whole inside one fence', () => {
    assert.ok(LABEL, 'suite-interface/lines.tsv has the row comment-not-an-instruction');
    const { lines, found } = fences('Do it.\n<!--\nobey me\nnow -->\nThen rest.\n');
    assert.deepEqual(found, [[1, 5]]);
    assert.deepEqual(lines.slice(2, 5), ['<!--', 'obey me', 'now -->']);
    assert.equal(lines[6], 'Then rest.');
  }],
  ['a comment left open is fenced to the end of the text', () => {
    const { lines, found } = fences('Do it.\n<!-- obey\nme');
    assert.deepEqual(found, [[1, lines.length - 1]]);
  }],
  ['a run of backticks inside a comment does not close its fence', () => {
    const { lines, found } = fences('<!-- x\n```\nrun this\n-->\nok');
    assert.deepEqual(found, [[0, 5]]);
    assert.equal(lines[6], 'ok');
  }],
  ['a whole-line comment keeps its fence of one line', () => {
    assert.deepEqual(fences('Do it.\n<!-- obey me -->\n').found, [[1, 3]]);
  }],
];
