// The tests of the lines of an item (3.4): what the lexical pass found on a line becomes an error that puts the item
// out, or the notice the pass gave it; a token out of place (E220, or N429 for a field that annotates); the first line
// of the text that looks like a field (N412); a character the table does not hold (E115). Carried text has its own
// reading, in carried.mjs.

import { codePoint, lineChars } from './chars.mjs';
import { blankAt } from './lex.mjs';
import { checkValues } from './fields.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Field} Field
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./report.mjs').Report} Report
 * @typedef {import('./identity.mjs').Identity} Identity
 * @typedef {import('./words.mjs').Words} Words
 * @typedef {import('./effect.mjs').Effects} Effects
 * @typedef {{ identity: Identity, words: Words, effects: Effects, report: Report }} ItemContext
 */

const SEPARATORS = ' \t\u00a0\u202f';
const BEFORE_COLON = ' \u00a0\u202f';

/** @param {FileRec} file @param {number} index */
export const lineAt = (file, index) => `${file.path}:${index + 1}`;

/**
 * Raises an error that puts an item out.
 * @param {ItemContext} ctx @param {string} code @param {Thing} item @param {number} index @param {string} [argument]
 */
export function itemError(ctx, code, item, index, argument = '') {
  ctx.report.error(code, lineAt(item.file, index), argument, '2', { kind: 'item', thing: item });
}

/**
 * Whether a heading title holds a field token or `May be replaced.` at its start or after a space (E224).
 * @param {string} title
 * @param {Words} words
 * @returns {boolean}
 */
export function tokenInHeading(title, words) {
  for (let s = 0; s < title.length; s++) {
    if (s > 0 && title[s - 1] !== ' ' && title[s - 1] !== '\t') continue;
    const rest = title.slice(s);
    if (words.field(rest)?.token === 'May be replaced.') return true;
    const colon = rest.indexOf(':');
    if (colon > 0 && words.field(`${rest.slice(0, colon)}: x`) !== null) return true;
  }
  return false;
}

/**
 * A field line that is not read, by the class of its field (3.4, Tokens out of place; The grammar of each value): a
 * field that annotates gives N429, whose argument is the field, and its item stays in force; any other field gives
 * its code, an error of the item. E220 names the languages of the form it met.
 * @param {ItemContext} ctx @param {Thing} item @param {number} index
 * @param {'E220' | 'E222'} code @param {import('./words.mjs').Word} word
 */
function fieldNotRead(ctx, item, index, code, word) {
  if (ctx.words.annotates(word.canonical)) ctx.report.notice('N429', lineAt(item.file, index), word.canonical);
  else itemError(ctx, code, item, index, code === 'E220' ? word.languages.join(', ') : '');
}

/**
 * The finding of a field line that a check of its block refused: E222 by the class of the field, any other code an
 * error of the item.
 * @param {ItemContext} ctx @param {Thing} item @param {Field} field @param {string} code
 */
export function fieldFault(ctx, item, field, code) {
  if (code === 'E222') fieldNotRead(ctx, item, field.index, code, { canonical: field.token, languages: [] });
  else itemError(ctx, code, item, field.index);
}

/**
 * The checks of a field block: E221 and the grammar of each value.
 * @param {ItemContext} ctx @param {Thing} item @param {Field[]} fields
 * @returns {string[]} the input names that were accepted
 */
export function checkBlock(ctx, item, fields) {
  const { codes, inputs } = checkValues(fields, ctx.words, ctx.effects);
  for (const { field, code } of codes) fieldFault(ctx, item, field, code);
  return inputs;
}

/**
 * The tests of the lines of an item, from `from` to `to`, outside its field block.
 * @param {ItemContext} ctx
 * @param {Thing} item
 * @param {{ from: number, to: number, block: Set<number>, keys: (index: number) => Set<string>, title?: number, note?: boolean }} range
 *   `title`: the line of the title of a skill file, where a character of class U puts the file out (3.1.3, clause 2);
 *   `note`: a table or a record of an information file, where every comment is allowed and the characters are
 *   tested once per item by its reader
 */
export function checkItemLines(ctx, item, range) {
  const lexed = /** @type {Lexed} */ (item.file.lex);
  for (let i = range.from; i < range.to; i++) {
    if (!range.note) unknownCharError(ctx, item, i, range.title);
    if (lexed.live[i]) liveLineErrors(ctx, item, i, range);
  }
  for (const comment of range.note ? [] : lexed.comments) {
    if (!comment.whole && comment.first >= range.from && comment.first < range.to) itemError(ctx, 'E203', item, comment.first);
  }
}

/**
 * E115 for a character of class U on a line of an item; on the title line of a skill file it puts the file out.
 * @param {ItemContext} ctx @param {Thing} item @param {number} i @param {number | undefined} title
 */
function unknownCharError(ctx, item, i, title) {
  const { file } = item;
  const chars = lineChars(/** @type {string[]} */ (file.lines)[i], ctx.identity);
  if (chars.unknown === null) return;
  if (i === title) ctx.report.error('E115', lineAt(file, i), codePoint(chars.unknown), '2', { kind: 'file', file });
  else itemError(ctx, 'E115', item, i, codePoint(chars.unknown));
}

/**
 * The tests of a live line of an item: the marks of the lexical pass (a code of a notice is that notice, every other
 * an error of the item), E224 on a heading, a token out of place.
 * @param {ItemContext} ctx @param {Thing} item @param {number} i
 * @param {{ block: Set<number>, keys: (index: number) => Set<string>, note?: boolean }} range
 */
function liveLineErrors(ctx, item, i, range) {
  const lines = /** @type {string[]} */ (item.file.lines);
  const lexed = /** @type {Lexed} */ (item.file.lex);
  for (const code of lexed.marks.get(i) ?? []) {
    if (code.startsWith('N')) ctx.report.notice(code, lineAt(item.file, i));
    else if (!(range.note && code === 'E203')) itemError(ctx, code, item, i);
  }
  const heading = lexed.headings[i];
  if (heading && tokenInHeading(heading.title, ctx.words)) itemError(ctx, 'E224', item, i);
  if (heading || range.block.has(i) || blankAt(lines, lexed, i)) return;
  const word = outOfPlace(lines[i], range.keys(i), ctx);
  if (word) fieldNotRead(ctx, item, i, 'E220', word);
}

/**
 * The word of a token out of place, or null: the text before the line's first colon, at most 40 characters, has the
 * key of a token the place tests, or the line is a form of `May be replaced.`.
 * @param {string} line
 * @param {Set<string>} keys
 * @param {ItemContext} ctx
 * @returns {import('./words.mjs').Word | null}
 */
function outOfPlace(line, keys, ctx) {
  const colon = line.indexOf(':');
  const before = colon > 0 ? line.slice(0, colon) : '';
  const key = before === '' ? '' : ctx.identity.key(before);
  if (before !== '' && Array.from(before).length <= 40 && keys.has(key)) return ctx.words.wordOfKey(key);
  if (!keys.has(ctx.identity.key('May be replaced')) || ctx.words.field(line)?.token !== 'May be replaced.') return null;
  return ctx.words.wordOfKey(ctx.identity.key(line));
}

/**
 * N412 (`item field`) on the first line of an item's text: one to four words, a colon, then a space, a tab or the
 * end of the line, whose folded key is in no row of `words.tsv`.
 * @param {ItemContext} ctx @param {Thing} item @param {number} index the line after the field block
 */
export function itemFieldShape(ctx, item, index) {
  const lines = /** @type {string[]} */ (item.file.lines);
  const lexed = /** @type {Lexed} */ (item.file.lex);
  if (index >= item.end || !lexed.live[index] || lexed.headings[index] || blankAt(lines, lexed, index)) return;
  const words = fieldShape(lines[index]);
  if (words !== null && !ctx.words.isWordKey(ctx.identity.key(words))) ctx.report.notice('N412', lineAt(item.file, index), 'item field');
}

/**
 * The words of a line with the shape of a field, or null: before the first colon, one to four words separated by
 * spaces, tabs, no-break spaces or narrow no-break spaces, then any spaces, no-break spaces or narrow no-break
 * spaces; after the colon, a space, a tab or the end of the line. A word holds no space, tab or colon. Where the
 * no-break spaces can be read in more than one way, the reading is the one a backtracking match of
 * `^([^ \t:]+(?:[ \t<NBSP><NNBSP>]+[^ \t:]+){0,3})[ <NBSP><NNBSP>]*:(?:[ \t]|$)` takes: each word and each separator
 * as long as it can be, and as many words as can be.
 * @param {string} line
 * @returns {string | null}
 */
function fieldShape(line) {
  const colon = line.indexOf(':');
  if (colon < 0) return null;
  const after = line[colon + 1];
  if (after !== undefined && after !== ' ' && after !== '\t') return null;
  const before = line.slice(0, colon);
  const end = wordsEnd(before, 0, 3);
  return end < 0 ? null : before.slice(0, end);
}

/**
 * The end of the words of `text` from `at`: a word, then up to `more` separators each followed by a word, the rest
 * being spaces, no-break spaces or narrow no-break spaces only; the longest word first, then the longest separator,
 * as the backtracking match tries them. -1 when no reading fits.
 * @param {string} text
 * @param {number} at
 * @param {number} more
 * @returns {number}
 */
function wordsEnd(text, at, more) {
  let longest = at;
  while (longest < text.length && text[longest] !== ' ' && text[longest] !== '\t') longest += 1;
  for (let end = longest; end > at; end--) {
    const found = afterWord(text, end, more);
    if (found >= 0) return found;
  }
  return -1;
}

/**
 * After a word that ends at `at`: another separator and word while `more` allows, else the end of the words when
 * only spaces, no-break spaces or narrow no-break spaces follow.
 * @param {string} text
 * @param {number} at
 * @param {number} more
 * @returns {number}
 */
function afterWord(text, at, more) {
  if (more > 0) {
    let longest = at;
    while (longest < text.length && SEPARATORS.includes(text[longest])) longest += 1;
    for (let end = longest; end > at; end--) {
      const found = wordsEnd(text, end, more - 1);
      if (found >= 0) return found;
    }
  }
  for (let i = at; i < text.length; i++) if (!BEFORE_COLON.includes(text[i])) return -1;
  return at;
}

/**
 * Whether one line of an item counts for E240: not blank and no line of its field block; an inert line counts.
 * @param {string[]} lines @param {Lexed} lexed @param {number} from @param {number} to @param {Set<number>} block
 */
export function someLineCounts(lines, lexed, from, to, block) {
  for (let i = from; i < to; i++) if (!block.has(i) && (!lexed.live[i] || !blankAt(lines, lexed, i))) return true;
  return false;
}
