// Carried text (3.1.2): lines that are kept and not computed. In carried text only findings of unit `file` or
// `entry` and notices exist: what an item would refuse is a notice on the line (N409, N412, N414; N408 for a
// reference, at stratum 3). Nothing a carried line holds changes what is delivered.

import { codePoint, lineChars } from './chars.mjs';
import { blankAt } from './lex.mjs';
import { lineAt } from './item.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./item.mjs').ItemContext} ItemContext
 */

const REFUSED_MARKDOWN = new Set(['E204', 'E205', 'E206', 'E207', 'E208']);

/**
 * The notices of the carried lines of a file.
 * @param {ItemContext} ctx
 * @param {FileRec} file
 * @param {Iterable<number>} indexes the carried lines
 * @param {{ formC: boolean, invisible: boolean }} tests whether the line tests N414 `not form C` and N409 for class I
 *   (an instruction file has had them whole at stratum 1)
 */
export function carriedNotices(ctx, file, indexes, tests) {
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = /** @type {Lexed} */ (file.lex);
  /** @type {Notice} */
  const notice = (i, code, argument) => ctx.report.notice(code, lineAt(file, i), argument);
  for (const i of indexes) {
    charNotices(lineChars(lines[i], ctx.identity), tests, (code, argument) => notice(i, code, argument));
    if (lexed.live[i]) liveNotices(ctx, lines, lexed, i, notice);
  }
}

/**
 * @typedef {(i: number, code: string, argument: string) => void} Notice
 */

/**
 * N409 and N414 `not form C` of one carried line.
 * @param {ReturnType<typeof lineChars>} chars
 * @param {{ formC: boolean, invisible: boolean }} tests
 * @param {(code: string, argument: string) => void} notice
 */
function charNotices(chars, tests, notice) {
  if (chars.unknown !== null) notice('N409', codePoint(chars.unknown));
  else if (tests.invisible && chars.invisible !== null) notice('N409', codePoint(chars.invisible));
  if (tests.formC && !chars.nfc) notice('N414', 'not form C');
}

/**
 * The notices of a carried line that the lexer reads (outside a fence and a comment).
 * @param {ItemContext} ctx
 * @param {string[]} lines
 * @param {Lexed} lexed
 * @param {number} i
 * @param {Notice} notice
 */
function liveNotices(ctx, lines, lexed, i, notice) {
  const marks = lexed.marks.get(i) ?? [];
  if (marks.some((code) => REFUSED_MARKDOWN.has(code))) notice(i, 'N414', 'refused markdown');
  if (marks.includes('E212')) notice(i, 'N414', 'html block');
  if (marks.includes('N428')) notice(i, 'N428', '');
  const heading = lexed.headings[i];
  if (heading && heading.slug === '') notice(i, 'N414', 'no slug');
  if (!heading && !blankAt(lines, lexed, i) && ctx.words.field(lines[i]) !== null) notice(i, 'N412', 'carried field');
}

/**
 * The runs of carried lines among a set of line indexes: maximal runs of consecutive lines, without the blank lines
 * at their two ends and without the lines of a whole-line comment.
 * @param {string[]} lines
 * @param {Lexed} lexed
 * @param {number[]} carried sorted indexes
 * @returns {Array<[number, number]>} first and last index of each run
 */
export function runsOf(lines, lexed, carried) {
  const inComment = new Uint8Array(lines.length);
  for (const c of lexed.comments) if (c.whole) inComment.fill(1, c.first, c.last + 1);
  /** @type {Array<[number, number]>} */
  const runs = [];
  let start = -1;
  let last = -1;
  const close = () => {
    if (start >= 0) runs.push([start, last]);
    start = -1;
  };
  let previous = -2;
  for (const i of carried) {
    if (i !== previous + 1 || inComment[i]) close();
    previous = i;
    if (inComment[i] || (lexed.live[i] && blankAt(lines, lexed, i))) continue;
    if (start < 0) start = i;
    last = i;
  }
  close();
  return runs;
}
