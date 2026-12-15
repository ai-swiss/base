// The lexical pass (3.4): which lines are live and which are inert, the headings, the comments, and the tests of a
// live line that is no heading. It decides nothing about places: each reader of a file turns what the pass found
// into an error inside an item and into a notice in carried text (3.1.2).

import { lineChars } from './chars.mjs';
import { startsHtmlBlock } from './html.mjs';
import { inlineScan } from './inline.mjs';
import { trimBoth, trimEnd } from './trim.mjs';

/** @typedef {import('./identity.mjs').Identity} Identity */

/**
 * @typedef {object} Heading
 * @property {number} level
 * @property {string} title
 * @property {string} slug
 * @property {boolean} invisible the line holds a character of class I or U: it has no address (3.6, clause 4)
 */

/**
 * @typedef {object} Comment
 * @property {number} first index of its first line
 * @property {number} last index of its last line
 * @property {boolean} whole a whole-line comment: not read (N410)
 */

/**
 * @typedef {object} Lexed
 * @property {Uint8Array} live 1 for a live line
 * @property {Array<Heading | null>} headings
 * @property {Uint8Array} untitled 1 for a heading line with no title (E206)
 * @property {Comment[]} comments the closed comments, in order
 * @property {{ code: 'E201' | 'E202', index: number } | null} unclosed a fence or a comment never closed
 * @property {Map<number, string[]>} marks the tests a live line that is no heading fails, by line: `E203`
 *   (`<!--` inside the line), `E204` to `E208`, `E212`; and `N428`, a reference definition, which is read as text
 * @property {Map<number, import('./inline.mjs').Token[]>} tokens code spans, links and bad links, by line
 */

const COMMENT_OPEN = /^ {0,3}<!--/;
const HEADING = /^(#{1,6})(?:[ \t](.*))?$/s;
const HEADING_FORM = /^#{1,6}(?:[ \t]|$)/;
const HEADING_LIKE_INFORMATION = /^ {1,3}#{1,6}(?:[ \t]|$)/;
const UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/;
const REFERENCE_DEFINITION = /^ {0,3}\[([^\]]+)\]:/;
const BLANK = /^[ \t]*$/;

/** @param {string} line */
const isBlank = (line) => BLANK.test(line);

/**
 * The run of backticks or tildes that opens a fence on this line (up to three spaces, three or more of one of the two
 * characters, and for backticks no other backtick on the line), or null.
 * @param {string} line
 * @returns {string | null}
 */
function fenceOpen(line) {
  let at = 0;
  while (at < 3 && line[at] === ' ') at += 1;
  const mark = line[at];
  if (mark !== '`' && mark !== '~') return null;
  let end = at;
  while (line[end] === mark) end += 1;
  if (end - at < 3 || (mark === '`' && line.includes('`', end))) return null;
  return line.slice(at, end);
}

/**
 * The index after a fence that opens at `i`, or -1 when it is never closed.
 * @param {string[]} lines
 * @param {number} i
 * @param {string} run the backticks or tildes that open it
 * @returns {number}
 */
function fenceEnd(lines, i, run) {
  const close = new RegExp(`^ {0,3}${run[0] === '`' ? '`' : '~'}{${run.length},}[ \\t]*$`);
  for (let j = i + 1; j < lines.length; j++) if (close.test(lines[j])) return j + 1;
  return -1;
}

/**
 * The index of the line that closes a comment opened at `i` (the search starts after the four characters `<!--`),
 * or -1 when it is never closed.
 * @param {string[]} lines
 * @param {number} i
 * @param {number} after where the search starts on the first line
 * @returns {number}
 */
function commentEnd(lines, i, after) {
  if (lines[i].indexOf('-->', after) >= 0) return i;
  for (let j = i + 1; j < lines.length; j++) if (lines[j].includes('-->')) return j;
  return -1;
}

/**
 * Marks fences and comments inert from `start`, and records the comments.
 * @param {string[]} lines
 * @param {number} start
 * @param {Lexed} lexed
 */
function markInert(lines, start, lexed) {
  for (let i = start; i < lines.length;) {
    const fence = fenceOpen(lines[i]);
    if (fence !== null) {
      const end = fenceEnd(lines, i, fence);
      if (end < 0) { lexed.unclosed = { code: 'E201', index: i }; return; }
      i = end;
      continue;
    }
    const comment = COMMENT_OPEN.exec(lines[i]);
    if (comment) {
      const last = commentEnd(lines, i, comment[0].length);
      if (last < 0) { lexed.unclosed = { code: 'E202', index: i }; return; }
      lexed.comments.push({ first: i, last, whole: /-->[ \t]*$/.test(lines[last]) });
      i = last + 1;
      continue;
    }
    lexed.live[i++] = 1;
  }
}

/**
 * The title of a heading line, from the text after its number signs: trimmed, with a closing run of `#` removed.
 * @param {string} rest
 * @returns {string}
 */
function titleOf(rest) {
  let title = trimBoth(rest, ' \t');
  const run = /(^|[ \t])#+$/.exec(title);
  if (run) title = title.slice(0, run.index + run[1].length);
  return trimEnd(title, ' \t');
}

/**
 * The heading of a line, or null where it is none.
 * @param {string} line
 * @param {Identity} identity
 * @returns {Heading | { level: number, title: '' } | null}
 */
export function headingOf(line, identity) {
  const m = HEADING.exec(line);
  if (!m) return null;
  const title = titleOf(m[2] ?? '');
  if (title === '') return { level: m[1].length, title: '' };
  return { level: m[1].length, title, slug: identity.slug(title), invisible: holdsInvisible(title, identity) };
}

/**
 * Whether a title holds a character of class I or U that a text refuses: a reserved default-ignorable code point is
 * of class I, and a joiner that a text allows (3.1, Text) is not refused, so it ends a run of the slug and the heading
 * keeps its address (3.3).
 * @param {string} text
 * @param {Identity} identity
 * @returns {boolean}
 */
function holdsInvisible(text, identity) {
  if (/^[\x20-\x7e]*$/.test(text)) return false;
  // A tab is of class I (Cc): a text allows it, a heading that holds it has no address all the same.
  if (text.includes('\t')) return true;
  const chars = lineChars(text, identity);
  return chars.invisible !== null || chars.unknown !== null;
}

/**
 * The heading-like test of an instruction file (E204): after any run of `>`, list markers and ordered markers, a
 * character whose compatibility form starts with `#`, followed by a space or another such character, on a line
 * that is no heading.
 * @param {string} line
 * @param {Identity} identity
 * @returns {boolean}
 */
function headingLike(line, identity) {
  if (HEADING_FORM.test(line)) return false;
  const rest = line.slice(containerEnd(line));
  const chars = Array.from(rest.slice(0, 4));
  if (chars.length === 0) return false;
  const hash = (/** @type {string} */ ch) => identity.nfkc(ch).startsWith('#');
  if (!hash(chars[0])) return false;
  return chars.length === 1 || chars[1] === ' ' || chars[1] === '\t' || hash(chars[1]);
}

/**
 * @param {string} line
 * @param {number} i
 * @returns {boolean}
 */
const spaceOrTab = (line, i) => line[i] === ' ' || line[i] === '\t';

/**
 * The end of the run of `>`, list markers and ordered markers at the start of a line, each after spaces or tabs,
 * and of the spaces and tabs after the run.
 * @param {string} line
 * @returns {number}
 */
function containerEnd(line) {
  let end = 0;
  for (;;) {
    let at = end;
    while (spaceOrTab(line, at)) at += 1;
    const next = markerEnd(line, at);
    if (next < 0) break;
    end = next;
  }
  while (spaceOrTab(line, end)) end += 1;
  return end;
}

/**
 * The end of one container marker at `at` (`>`; `-`, `*` or `+` and a space or tab; digits, `.` or `)` and a space
 * or tab), or -1.
 * @param {string} line
 * @param {number} at
 * @returns {number}
 */
function markerEnd(line, at) {
  if (line[at] === '>') return at + 1;
  if ('-*+'.includes(line[at] ?? '\n') && spaceOrTab(line, at + 1)) return at + 2;
  let digit = at;
  while (line[digit] >= '0' && line[digit] <= '9') digit += 1;
  if (digit > at && (line[digit] === '.' || line[digit] === ')') && spaceOrTab(line, digit + 1)) return digit + 2;
  return -1;
}

/**
 * The tests of a live line that is no heading.
 * @param {string[]} lines
 * @param {number} i
 * @param {Lexed} lexed
 * @param {{ instruction: boolean, identity: Identity }} options
 * @returns {string[]}
 */
function lineMarks(lines, i, lexed, options) {
  const line = lines[i];
  /** @type {string[]} */
  const marks = [];
  if (line.includes('<!--')) marks.push('E203');
  const like = options.instruction ? headingLike(line, options.identity) : HEADING_LIKE_INFORMATION.test(line);
  if (like) marks.push('E204');
  const above = i > 0 ? lines[i - 1] : null;
  if (setextUnderline(line, above, lexed.live[i - 1] === 1)) marks.push('E205');
  const definition = REFERENCE_DEFINITION.exec(line);
  // A footnote moves its text out of the item where a processor renders it (GFM): an error. A link by reference is
  // a link where a processor renders it, and BASE does not follow it: a notice (3.4, Reference definition).
  if (definition) marks.push(definition[1].startsWith('^') ? 'E207' : 'N428');
  if ((line.includes('`') || line.includes('](')) && inlineTokens(line, i, lexed, options.identity)) marks.push('E208');
  if (startsHtmlBlock(line, above === null || isBlank(above) || !lexed.live[i - 1])) marks.push('E212');
  return marks;
}

/**
 * Whether a line underlines the live line above it as a setext heading (E205).
 * @param {string} line @param {string | null} above @param {boolean} aboveLive
 * @returns {boolean}
 */
function setextUnderline(line, above, aboveLive) {
  if (!UNDERLINE.test(line) || above === null || !aboveLive) return false;
  return !isBlank(above) && !HEADING_FORM.test(above) && !UNDERLINE.test(above);
}

/**
 * Records the code spans and links of a line, and returns whether one is a bad link (E208).
 * @param {string} line @param {number} i @param {Lexed} lexed @param {Identity} identity
 * @returns {boolean}
 */
function inlineTokens(line, i, lexed, identity) {
  const tokens = inlineScan(line, identity.isNfc).filter((t) => t.type !== 'escape');
  if (tokens.length > 0) lexed.tokens.set(i, tokens);
  return tokens.some((t) => t.type === 'bad');
}

/**
 * The lexical pass over the lines of a file from `start`.
 * @param {string[]} lines
 * @param {number} start
 * @param {{ instruction: boolean, identity: Identity }} options
 * @returns {Lexed}
 */
export function lex(lines, start, options) {
  const n = lines.length;
  /** @type {Lexed} */
  const lexed = {
    live: new Uint8Array(n), headings: new Array(n).fill(null), untitled: new Uint8Array(n), comments: [],
    unclosed: null, marks: new Map(), tokens: new Map(),
  };
  markInert(lines, start, lexed);
  for (let i = start; i < n; i++) {
    if (!lexed.live[i]) continue;
    const heading = headingOf(lines[i], options.identity);
    if (heading && heading.title === '') lexed.untitled[i] = 1;
    else if (heading) lexed.headings[i] = /** @type {Heading} */ (heading);
    const marks = heading ? headingMarks(lines[i]) : lineMarks(lines, i, lexed, options);
    if (heading && heading.title === '') marks.push('E206');
    if (marks.length > 0) lexed.marks.set(i, marks);
  }
  return lexed;
}

/**
 * The tests of a heading line: E203 where it holds `<!--`.
 * @param {string} line
 * @returns {string[]}
 */
function headingMarks(line) {
  return line.includes('<!--') ? ['E203'] : [];
}

/**
 * Whether a line is blank for every test: blank, or a heading line with no title (which raises its own E206).
 * @param {string[]} lines
 * @param {Lexed} lexed
 * @param {number} i
 * @returns {boolean}
 */
export function blankAt(lines, lexed, i) {
  return lexed.untitled[i] === 1 || isBlank(lines[i]);
}
