// The title and the head of a face (3.7, a face, steps 2 to 4). One function reads them for stage 0 (what is
// ignored, what is declared), for stage 2 and for a face that is out, so that the three never read a face apart.

import { baseValue, ignoreValue, takeBlock } from './fields.mjs';
import { blankAt, lex } from './lex.mjs';
import { PLACES } from './words.mjs';

/**
 * @typedef {import('./identity.mjs').Identity} Identity
 * @typedef {import('./words.mjs').Words} Words
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./model.mjs').Field} Field
 */

/**
 * @typedef {object} Head
 * @property {Lexed} lexed
 * @property {number} titleIndex the index of the title, or -1 when the face stopped at E230
 * @property {string} e230 the argument of E230 when it stopped there
 * @property {number} headEnd the index of the first heading of level 2 after the title, or the number of lines
 * @property {Field[]} fields the head field block
 * @property {number} blockNext the index after the block
 * @property {boolean} declared a `BASE:` line whose value passed its grammar
 * @property {string[]} ignore the values of the `Ignore:` lines that passed their grammar
 */

/**
 * The index of the title, or the argument of E230. The first live line that is not blank must be one heading of
 * level 1, and a second heading of level 1 directly after it breaks the rule too.
 * @param {string[]} lines
 * @param {Lexed} lexed
 * @returns {{ index: number, e230: string }}
 */
function titleOf(lines, lexed) {
  // Passed over: blank lines and the lines of a whole-line comment. An inert line of a fence is not passed over: a
  // fence before the title is E230 (3.4, a face, step 2).
  const comment = (/** @type {number} */ i) => lexed.comments.some((c) => c.whole && c.first <= i && i <= c.last);
  const live = (/** @type {number} */ from) => {
    let i = from;
    while (i < lines.length && (lexed.live[i] ? blankAt(lines, lexed, i) : comment(i))) i++;
    return i;
  };
  const first = live(0);
  if (first === lines.length) return { index: -1, e230: '' };
  if (lexed.headings[first]?.level !== 1) return { index: -1, e230: String(first + 1) };
  const next = live(first + 1);
  if (next < lines.length && lexed.headings[next]?.level === 1) return { index: -1, e230: String(next + 1) };
  return { index: first, e230: '' };
}

/**
 * The head of a face from its lines.
 * @param {string[]} lines
 * @param {boolean} isRoot
 * @param {{ identity: Identity, words: Words }} suite
 * @returns {Head}
 */
export function readHead(lines, isRoot, suite) {
  const lexed = lex(lines, 0, { instruction: true, identity: suite.identity });
  const title = titleOf(lines, lexed);
  const head = { lexed, titleIndex: title.index, e230: title.e230, headEnd: lines.length, fields: /** @type {Field[]} */ ([]), blockNext: 0, declared: false, ignore: /** @type {string[]} */ ([]) };
  if (title.index < 0) return head;
  for (let i = title.index + 1; i < lines.length; i++) {
    if (lexed.headings[i]?.level === 2) { head.headEnd = i; break; }
  }
  const block = takeBlock(lines, lexed, title.index + 1, isRoot ? PLACES.rootHead : PLACES.head, suite.words);
  head.fields = block.fields;
  head.blockNext = block.next;
  const base = block.fields.find((f) => f.token === 'BASE');
  head.declared = base !== undefined && baseValue(base.value, suite.words).code === null;
  head.ignore = block.fields.filter((f) => f.token === 'Ignore' && ignoreValue(f.value)).map((f) => f.value);
  return head;
}
