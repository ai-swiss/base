// Field blocks and the grammar of each value (3.4). A block starts at the first line after its heading that is not
// blank and takes live field lines whose token the place allows; the first other line ends it.

import { dueValue } from './dates.mjs';
import { effectOf } from './effect.mjs';
import { blankAt } from './lex.mjs';
import { cutInput } from './tool.mjs';
import { ONE_LINE } from './words.mjs';

/**
 * @typedef {import('./model.mjs').Field} Field
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./words.mjs').Words} Words
 * @typedef {import('./effect.mjs').Effects} Effects
 */

const PINNED = /^[^ \t]+ sha256:[0-9a-f]{64}$/;
const IGNORE = /^(?:[^/.][^/]*|(?:\/[^/.][^/]*)+)$/s;
const META = /^([a-z][a-z0-9-]*):[ \t]+([^ \t].*)$/s;

/**
 * Linear parser for `BASE:` values (`<digits>.<digits>.` optionally followed by ` <views-word>: <token>(, <token>)*.`).
 * Replaces the backtracking regex so arbitrarily long values run in O(n) time and O(1) stack (X225).
 * @param {string} value
 * @returns {{ version: string, viewsWord: string | null, viewsList: string | null } | null}
 */
function parseBaseSyntax(value) {
  let i = 0;
  const n = value.length;
  const isDigit = (/** @type {number} */ c) => c >= 48 && c <= 57;
  const isViewChar = (/** @type {number} */ c) => (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 45;
  while (i < n && isDigit(value.charCodeAt(i))) i++;
  if (i === 0 || value.charCodeAt(i) !== 46) return null;
  const dot = i++;
  while (i < n && isDigit(value.charCodeAt(i))) i++;
  if (i === dot + 1 || value.charCodeAt(i) !== 46) return null;
  const version = value.slice(0, i);
  i++;
  if (i === n) return { version, viewsWord: null, viewsList: null };
  if (value.charCodeAt(i) !== 32) return null;
  const wordStart = i + 1;
  const colon = value.indexOf(':', wordStart);
  if (colon < 0 || value.charCodeAt(colon + 1) !== 32 || value.charCodeAt(n - 1) !== 46) return null;
  const viewsWord = value.slice(wordStart, colon);
  const listStart = colon + 2;
  const listEnd = n - 1;
  if (listStart >= listEnd) return null;
  // Validate `<token>(, <token>)*` linearly.
  let p = listStart;
  while (p < listEnd) {
    const tokStart = p;
    while (p < listEnd && isViewChar(value.charCodeAt(p))) p++;
    if (p === tokStart) return null;
    if (p === listEnd) break;
    if (value.charCodeAt(p) !== 44 || value.charCodeAt(p + 1) !== 32) return null;
    p += 2;
    if (p === listEnd) return null;
  }
  return { version, viewsWord, viewsList: value.slice(listStart, listEnd) };
}

/**
 * The field block that starts after the line `after` (a heading, or -1 for the first line of a file part).
 * @param {string[]} lines
 * @param {Lexed} lexed
 * @param {number} from the first line that may hold the block
 * @param {Set<string>} allowed
 * @param {Words} words
 * @returns {{ fields: Field[], next: number, first: number }}
 */
export function takeBlock(lines, lexed, from, allowed, words) {
  let i = from;
  while (i < lines.length && lexed.live[i] && blankAt(lines, lexed, i) && !lexed.headings[i]) i++;
  const first = i;
  /** @type {Field[]} */
  const fields = [];
  for (; i < lines.length && lexed.live[i] && !lexed.headings[i]; i++) {
    const parsed = words.field(lines[i]);
    if (!parsed || !allowed.has(parsed.token)) break;
    fields.push({ ...parsed, index: i, repeated: false, refused: false });
  }
  return { fields, next: i, first };
}

/**
 * The declaration a `BASE:` value makes, or the code its grammar gives.
 * @param {string} value
 * @param {Words} words
 * @returns {{ code: string | null, views: { view: string, lang: string } | null, unknownView: boolean }}
 */
export function baseValue(value, words) {
  const parsed = parseBaseSyntax(value);
  if (!parsed) return { code: 'E222', views: null, unknownView: false };
  const lang = parsed.viewsWord === null ? null : words.views(parsed.viewsWord);
  if (parsed.viewsWord !== null && lang === null) return { code: 'E222', views: null, unknownView: false };
  if (parsed.version !== '2.0') return { code: 'E234', views: null, unknownView: false };
  if (parsed.viewsList === null || lang === null) return { code: null, views: null, unknownView: false };
  if (parsed.viewsList === 'pages-3') return { code: null, views: { view: 'pages-3', lang }, unknownView: false };
  return { code: null, views: null, unknownView: true };
}

/** @param {string} value */
export const ignoreValue = (value) => IGNORE.test(value) && value !== 'AGENTS.md' && value !== '/AGENTS.md';

/**
 * The key and the value of a `Meta:` line, or null where it is outside its grammar.
 * @param {string} value
 * @returns {{ key: string, value: string } | null}
 */
export function metaValue(value) {
  const m = META.exec(value);
  return m && !m[1].startsWith('base-') ? { key: m[1], value: m[2] } : null;
}

/**
 * The code a value gives by its grammar, or null.
 * @param {Field} field
 * @param {{ words: Words, effects: Effects, inputs: string[] }} context
 * @returns {string | null}
 */
function valueCode(field, context) {
  const v = field.value;
  if (field.token === 'BASE') return baseValue(v, context.words).code;
  if (field.token === 'Input') return inputCode(v, context.inputs);
  const valid = GRAMMAR.get(field.token);
  if (!valid) return null;
  return valid(v, context.effects) ? null : 'E222';
}

/**
 * The grammar of each value that has one and no other test, by token.
 * @type {Map<string, (v: string, effects: Effects) => unknown>}
 */
const GRAMMAR = new Map(/** @type {Array<[string, (v: string, effects: Effects) => unknown]>} */ ([
  ['Mounts', (v) => PINNED.test(v)],
  ['Record', (v) => PINNED.test(v)],
  ['Due', (v) => dueValue(v)],
  ['Ignore', (v) => ignoreValue(v)],
  ['Meta', (v) => metaValue(v)],
  ['Effect', (v, effects) => effectOf(v, effects)],
]));

/**
 * E222 for an `Input:` value that breaks its grammar, names `gives`, or names an input of the block again; else
 * null, and the name is recorded.
 * @param {string} v @param {string[]} inputs
 * @returns {string | null}
 */
function inputCode(v, inputs) {
  const input = cutInput(v);
  if (!input || input.name === 'gives' || inputs.includes(input.name)) return 'E222';
  inputs.push(input.name);
  return null;
}

/**
 * E221 and the grammar of each value of a block: the codes, each with its field. A line refused by E221 is not
 * tested for its value.
 * @param {Field[]} fields
 * @param {Words} words
 * @param {Effects} effects
 * @returns {{ codes: Array<{ field: Field, code: string }>, inputs: string[] }}
 */
export function checkValues(fields, words, effects) {
  const seen = new Set();
  /** @type {Array<{ field: Field, code: string }>} */
  const codes = [];
  const context = { words, effects, inputs: /** @type {string[]} */ ([]) };
  for (const field of fields) {
    if (ONE_LINE.has(field.token)) {
      if (seen.has(field.token)) {
        field.repeated = true;
        codes.push({ field, code: 'E221' });
        continue;
      }
      seen.add(field.token);
    }
    const code = valueCode(field, context);
    if (code) {
      field.refused = true;
      codes.push({ field, code });
    }
  }
  return { codes, inputs: context.inputs };
}
