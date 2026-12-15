// PR06 (PREUVES row 6): carried text never changes delivery. A folder with a face that has a description and free
// text, a part below, a skill folder and a note with prose around a table and a record; each run rewrites the carried
// lines at random, from a pool of lines that keep them carried (no fence or comment left open, no heading that opens
// a section or a passage, no reserved token), and the delivery lines must not move.

import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadSuite, read } from '../../src/core/m/index.mjs';

const suite = loadSuite(fileURLToPath(new URL('../../suite', import.meta.url)));
const RUNS = 300;

/** Lines that stay carried wherever a carried line stands. */
const POOL = [
  'Plain words about the hut.', 'See [the policy](policy.md) and [a ghost](ghost.md).', '[Outside](https://example.org/x)',
  '<div>', '</div>', '<b>bold</b> text', '> a quote', '- a list item', '1. a step', 'emoji \u{1F3D4}',
  '<!-- a note -->', 'Applies for: nothing', 'Setext title', '===', '[label]: https://example.org', 'text <!-- inline --> text',
  'a `code/span` here', 'a [broken](', '', '',
];
/** Text not in form C: carried in a note (N414), a fault of the bytes of a face, whose unit is the file. */
const NOTE_ONLY = ['Cafe\u0301 au lait'];
/** Lines that stay carried in a face, but would open a passage in a note. */
const FACE_ONLY = ['### A carried heading', '#### Deeper'];

/**
 * A pseudo-random generator, so that a failing run can be played again from its seed.
 * @param {number} seed
 * @returns {() => number}
 */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * The folder, with its carried runs given.
 * @param {{ description: string[], free: string[], prelude: string[], prose: string[] }} carried
 * @returns {Map<string, Buffer>}
 */
function folder(carried) {
  const root = ['# Hut', 'BASE: 2.0.', '', ...carried.description, '', '## Rules', '', '### When a guest arrives', '', 'Greet them.',
    '', '## Notes for the team', '', ...carried.free, '', '## Ways of working', '', '### Book a group', '', 'Use when: a group asks.',
    'Follows: kitchen/serve', '', 'Read [the deposit](policy.md#deposit) and [stays](policy.md#stays).', ''];
  const kitchen = ['# Kitchen', '', ...carried.prelude, '', '## Ways of working', '', '### Serve', '', 'Use when: (followed only) serving.', '', 'Serve hot.', ''];
  const policy = ['# Policy', '', ...carried.prose, '', '## Deposit', 'Table: Guests', '', '| Guests | Percent |', '| --- | --- |', '| 1 | 10 |', '| 2 | 20 |', '',
    '## About', '', ...carried.prose, '', '## Stays', 'Record: book-a-group sha256:' + '0'.repeat(64), '', 'Two stays.', ''];
  const skill = ['---', 'name: tools', 'description: Tools.', '---', '# Tools', '', 'Use when: computing.', '', 'Compute.', ''];
  return new Map([
    ['AGENTS.md', root], ['kitchen/AGENTS.md', kitchen], ['policy.md', policy], ['tools/SKILL.md', skill],
  ].map(([path, lines]) => [/** @type {string} */ (path), Buffer.from(/** @type {string[]} */ (lines).join('\n'))]));
}

/**
 * The delivery lines of the facts, and the state line.
 * @param {Map<string, Buffer>} files
 * @returns {{ delivery: string[], state: string }}
 */
function deliveryOf(files) {
  const lines = read({ files }, suite).facts.trimEnd().split('\n');
  const delivery = lines.filter((l) => /^\["(candidate|delivered|replaced|uses)"/.test(l));
  return { delivery, state: /** @type {string} */ (lines.find((l) => l.startsWith('["state"'))) };
}

/**
 * @param {() => number} next @param {string[]} pool @param {number} most
 * @returns {string[]}
 */
const draw = (next, pool, most) => Array.from({ length: Math.floor(next() * (most + 1)) }, () => pool[Math.floor(next() * pool.length)]);

/** @type {Array<[string, () => void]>} */
export const cases = [
  [`PR06: ${RUNS} random rewrites of carried text leave every candidate, delivered, replaced and uses line as it was`, () => {
    const empty = { description: ['A hut.'], free: ['Free text.'], prelude: ['About the kitchen.'], prose: ['Prose.'] };
    const base = deliveryOf(folder(empty));
    assert.equal(base.state, '["state","valid"]', 'the base folder is valid');
    assert.ok(base.delivery.some((l) => l.startsWith('["uses","book-a-group","policy.md#deposit"]')), 'the base folder delivers');
    for (let seed = 1; seed <= RUNS; seed++) {
      const next = random(seed);
      const carried = {
        description: draw(next, [...POOL, ...FACE_ONLY], 6), free: draw(next, [...POOL, ...FACE_ONLY], 8),
        prelude: draw(next, [...POOL, ...FACE_ONLY], 4), prose: draw(next, [...POOL, ...NOTE_ONLY], 6),
      };
      const run = deliveryOf(folder(carried));
      assert.deepEqual(run.delivery, base.delivery, `seed ${seed}: ${JSON.stringify(carried)}`);
      assert.ok(!run.state.includes('partial'), `seed ${seed}: carried text made the state ${run.state}`);
    }
  }],
];
