// Eight points of the reader, each on a small state built here: a state with no root face, N419 where its link is
// not read, E324 before the kind test, a `Mounts:` reference through a face, the fragment tested before the path, the
// address of a tool whatever the language of `Tool:`, a fence before the title of a face, and the pages of a state
// with a part whose face stopped before its title. Each case asserts that point and little else.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { read } from '../../src/core/m/index.mjs';
import { factLines, findingsOf, holds, stateOf, suite, withRelation } from './states.mjs';

/** @typedef {import('./states.mjs').State} State */

/**
 * A state whose root mounts the folder `k` by the reference `ref`, pinned to the digest the reader gives `k`.
 * @param {string} ref @param {Record<string, string>} below the files of `k`
 * @returns {State}
 */
function mountedState(ref, below) {
  const at = (/** @type {string} */ pin) => stateOf({ 'AGENTS.md': `# Hut\nBASE: 2.0.\nMounts: ${ref} sha256:${pin}\n`, ...below });
  const part = withRelation(factLines(at('0'.repeat(64))), 'part').find((line) => line[1] === 'k');
  assert.ok(part, 'the folder k is a part');
  return at(String(part[8]).slice('sha256:'.length));
}

const ROOT = '# Hut\nBASE: 2.0.\n';
const TONE = '### Tone\nUse when: (followed only) how to write.\n\n';

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['a state with no root face is no BASE folder: state none, E232, unit root', () => {
    const facts = factLines(stateOf({ 'notes/a.md': 'hello\n' }));
    assert.deepEqual(withRelation(facts, 'state'), [['state', 'none', 'E232']]);
    assert.deepEqual(withRelation(facts, 'finding'), [['finding', 'E232', 'AGENTS.md', '']]);
  }],
  ['N419 is raised neither from a link in an out item nor on a self-link of a followed-only way', () => {
    const welcome = '### Welcome\nUse when: a group arrives.\n\nWrite as [Tone](#tone) says, with [the list](list.md).\n\n';
    const out = factLines(stateOf({ 'AGENTS.md': `${ROOT}\n## Ways of working\n\n${welcome}${TONE}Be brief.\n` }));
    assert.ok(holds(out, ['out', 'item', 'welcome', 'E302', 'AGENTS.md:9']), 'the way that links is out');
    assert.deepEqual(findingsOf(out).filter((f) => f.startsWith('N419')), [], 'no N419 from an out item');
    const self = factLines(stateOf({ 'AGENTS.md': `${ROOT}\n## Ways of working\n\n${TONE}Be brief, as [Tone](#tone) says.\n` }));
    assert.ok(holds(self, ['edge', 'tone', 'hands-to', 'tone']), 'the self-link is read');
    assert.deepEqual(findingsOf(self).filter((f) => f.startsWith('N419')), [], 'no N419 on a self-link');
  }],
  ['an examples target that leaves its package and is of the wrong kind is E324 alone, and the package is out', () => {
    const k = '# K\nBASE: 2.0.\n\n## Ways of working\n\n### W\nUse when: x\n\nt\n';
    const facts = factLines(mountedState('k', { 'k/AGENTS.md': k, 'k/examples.md': '- a => ..\n' }));
    assert.deepEqual(findingsOf(facts).filter((f) => f.startsWith('E')), ['E324 k/examples.md:1']);
    assert.deepEqual(withRelation(facts, 'out'), [['out', 'package', 'k', 'E324', 'k/examples.md:1']]);
  }],
  ['Mounts: k/AGENTS.md and Mounts: k#rules name the part k: it is mounted and the state is valid', () => {
    const below = { 'k/AGENTS.md': '# K\nBASE: 2.0.\n\n## Rules\n\n### When x\n\nDo.\n' };
    for (const ref of ['k/AGENTS.md', 'k#rules']) {
      const facts = factLines(mountedState(ref, below));
      assert.ok(holds(facts, ['edge', '.', 'mounts', 'k']), `${ref}: the root mounts k`);
      assert.deepEqual(withRelation(facts, 'state'), [['state', 'valid']], ref);
    }
  }],
  ['a fragment that is not its own slug is E305 although the path is refused too (E302, E300)', () => {
    const rule = '## Rules\n\n### When a guest writes\nReplaces: #Bad\n\nAnswer.\n\n';
    const way = '## Ways of working\n\n### Book\nUse when: booking.\n\nRead [the note](../n.md#Deposit).\n';
    const facts = factLines(stateOf({ 'AGENTS.md': `${ROOT}\n${rule}${way}` }));
    assert.deepEqual(findingsOf(facts), ['E305 AGENTS.md:16', 'E305 AGENTS.md:7']);
  }],
  ['a tool headed ## Outil: quote has the address booking#tool-quote', () => {
    const skill = '---\nname: booking\ndescription: Books a room.\n---\n# Booking\n\nTake it.\n\n## Outil: quote\n\nScript: quote.py\nEffect: (none)\n\nGives a price.\n';
    const facts = factLines(stateOf({ 'AGENTS.md': ROOT, 'booking/SKILL.md': skill, 'booking/quote.py': 'print(64)\n' }));
    assert.ok(holds(facts, ['edge', 'booking#tool-quote', 'runs', 'booking/quote.py']), 'the tool runs its script at #tool-quote');
  }],
  ['a fence before the title of a face is E230, and a whole-line comment before it is passed over', () => {
    const facts = factLines(stateOf({ 'AGENTS.md': ROOT, 'k/AGENTS.md': '```\nx\n```\n# K\n', 'c/AGENTS.md': '<!-- a comment -->\n# C\n' }));
    assert.ok(holds(facts, ['out', 'file', 'k/AGENTS.md', 'E230', 'k/AGENTS.md']), 'the face after a fence stops at E230');
    assert.equal(withRelation(facts, 'part').find((line) => line[1] === 'c')?.[3], 'C', 'the face after a comment has its title');
  }],
  ['a part whose face stopped at E230 has no page, and its parent lists it by its address, with its face, as incomplete', () => {
    const state = stateOf({ 'AGENTS.md': '# Hut\nBASE: 2.0. Views: pages-3.\n', 'k/AGENTS.md': 'Hello.\n# K\n', 'c/AGENTS.md': '# C\n' });
    const pages = read(state, suite).pages();
    assert.deepEqual([...pages.keys()].sort(), ['INDEX.md', 'c/INDEX.md']);
    const root = String(pages.get('INDEX.md'));
    const mark = readFileSync(new URL('../../suite/page-text.tsv', import.meta.url), 'utf8').split('\n').map((l) => l.split('\t')).find((c) => c[0] === 'incomplete-mark')?.[1];
    assert.ok(mark, 'suite/page-text.tsv has the row incomplete-mark');
    assert.ok(root.includes('- [C](c/INDEX.md)\n') && root.includes(`- [k](k/AGENTS.md) ${mark}\n`), 'the parts list of the root names c, and k by its face with the incomplete mark');
  }],
];
