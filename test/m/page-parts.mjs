// Block 3 of a page (3.9, What a page contains; On a partial state): a part whose face cannot be read stays listed on
// the page of its parent, by its address and its face where it has no title, followed by the text of row `incomplete-mark` of
// `page-text.tsv`; a part that is whole has no mark. The cases read the fixed text from the table, never a sentence.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readState } from '../../src/core/m/program.mjs';

const MARK = readFileSync(new URL('../../suite/page-text.tsv', import.meta.url), 'utf8').split('\n').map((l) => l.split('\t')).find((c) => c[0] === 'incomplete-mark')?.[1];

/** The lines of the root's page under `## Parts`, for a root that declares pages and the parts given. @param {Record<string, string>} parts */
function partLines(parts) {
  const files = new Map([['AGENTS.md', Buffer.from('# Root\nBASE: 2.0. Views: pages-3.\n')], ...Object.entries(parts).map(([p, t]) => /** @type {[string, Buffer]} */ ([p, Buffer.from(t)]))]);
  const page = readState(files).pages().get('INDEX.md') ?? '';
  return page.split('\n').filter((l) => l.startsWith('- ['));
}

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['a part with no title (E230) stays on its parent page, by its address, linked to its face (it has no page), with the incomplete mark', () => {
    assert.ok(MARK, 'suite/page-text.tsv has the row incomplete-mark');
    assert.deepEqual(partLines({ 'ok/AGENTS.md': '# Ok\n', 'sub/AGENTS.md': 'Not a title\n' }), ['- [Ok](ok/INDEX.md)', `- [sub](sub/AGENTS.md) ${MARK}`]);
  }],
  ['a part whose face is out keeps its title and gets the mark', () => {
    assert.deepEqual(partLines({ 'sub/AGENTS.md': '# Sub\n\n<!-- never closed\n' }), [`- [Sub](sub/INDEX.md) ${MARK}`]);
  }],
];
