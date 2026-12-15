// The inline scan of a live line (3.4): escapes, code spans and links in the order met, and the would-be links of an
// instruction file (E211). A `](` that no well-formed destination follows is a `bad` token (E208).

import { decodeUtf8 } from '../text.mjs';
import { trimBoth } from './trim.mjs';

/**
 * @typedef {object} Token
 * @property {'escape' | 'span' | 'link' | 'bad'} type
 * @property {number} at where the token starts
 * @property {number} [from] where the content or the destination starts
 * @property {number} [to] where it ends
 * @property {number} [end] where the token ends
 * @property {string} [text] for a link, the destination with its percent escapes read
 */

const ANGLED = /<([^<>]*)>/y;
const TITLE_AND_CLOSE = /(?:[ \t]+"[^"]*")?[ \t]*\)/y;

/** @param {number} c */
const isAsciiPunctuation = (c) => (c >= 0x21 && c <= 0x2f) || (c >= 0x3a && c <= 0x40) || (c >= 0x5b && c <= 0x60) || (c >= 0x7b && c <= 0x7e);

/**
 * A destination with its percent escapes read, or null where that is E208: an escape that gives no UTF-8, an empty
 * destination, or one that is not in form C.
 * @param {string} written
 * @param {(s: string) => boolean} isNfc
 * @returns {string | null}
 */
function percentDecode(written, isNfc) {
  let text = written;
  if (written.includes('%')) {
    const pieces = written.split(/(%[0-9A-Fa-f]{2})/);
    const bytes = Buffer.concat(pieces.map((piece, k) => (k % 2 === 1 ? Buffer.of(parseInt(piece.slice(1), 16)) : Buffer.from(piece, 'utf8'))));
    const decoded = decodeUtf8(bytes);
    if (decoded === null) return null;
    text = decoded;
  }
  return text === '' || !isNfc(text) ? null : text;
}

/**
 * The end of a code span that opens at `i` with a run of `length` backticks, or -1.
 * @param {string} line
 * @param {number} from
 * @param {number} length
 * @returns {number}
 */
function spanClose(line, from, length) {
  for (let k = from; k < line.length;) {
    if (line.charCodeAt(k) !== 0x60) { k++; continue; }
    let e = k;
    while (e < line.length && line.charCodeAt(e) === 0x60) e++;
    if (e - k === length) return k;
    k = e;
  }
  return -1;
}

/**
 * The end of a bare destination that starts at `from`: characters other than space, tab, `<` and `>`, in which every
 * `(` is closed by a later `)` (a destination with balanced parentheses, as in CommonMark), up to the first `)` that
 * closes none; -1 where no character is taken or a `(` stays open.
 * @param {string} line
 * @param {number} from
 * @returns {number}
 */
function bareEnd(line, from) {
  let depth = 0;
  let k = from;
  for (; k < line.length; k++) {
    const c = line[k];
    if (c === ' ' || c === '\t' || c === '<' || c === '>') break;
    if (c === '(') depth += 1;
    else if (c === ')') {
      if (depth === 0) break;
      depth -= 1;
    }
  }
  return k > from && depth === 0 ? k : -1;
}

/**
 * The destination after a `](` at `i`, as written, with where it starts and where the link ends; null where the
 * tail is no destination, optional title and `)`.
 * @param {string} line
 * @param {number} i
 * @returns {{ written: string, from: number, end: number } | null}
 */
function linkTail(line, i) {
  ANGLED.lastIndex = i + 2;
  const angled = ANGLED.exec(line);
  const from = angled ? i + 3 : i + 2;
  const stop = angled ? ANGLED.lastIndex : bareEnd(line, from);
  if (stop < 0) return null;
  TITLE_AND_CLOSE.lastIndex = stop;
  if (!TITLE_AND_CLOSE.test(line)) return null;
  return { written: angled ? angled[1] : line.slice(from, stop), from, end: TITLE_AND_CLOSE.lastIndex };
}

/**
 * The link or bad token at a `](` that stands at `i`.
 * @param {string} line
 * @param {number} i
 * @param {(s: string) => boolean} isNfc
 * @returns {Token}
 */
function linkAt(line, i, isNfc) {
  const tail = linkTail(line, i);
  const text = tail ? percentDecode(tail.written, isNfc) : null;
  if (!tail || text === null) return { type: 'bad', at: i, end: i + 2 };
  return { type: 'link', at: i, from: tail.from, to: tail.from + tail.written.length, text, end: tail.end };
}

/**
 * The inline tokens of a live line that is no heading, in the order met.
 * @param {string} line
 * @param {(s: string) => boolean} isNfc
 * @returns {Token[]}
 */
export function inlineScan(line, isNfc) {
  /** @type {Token[]} */
  const tokens = [];
  for (let i = 0; i < line.length;) {
    const c = line.charCodeAt(i);
    if (c === 0x5c && i + 1 < line.length && isAsciiPunctuation(line.charCodeAt(i + 1))) {
      tokens.push({ type: 'escape', at: i, end: i + 2 });
      i += 2;
    } else if (c === 0x60) {
      let j = i;
      while (j < line.length && line.charCodeAt(j) === 0x60) j++;
      const close = spanClose(line, j, j - i);
      if (close < 0) { i = j; continue; }
      tokens.push({ type: 'span', at: i, from: j, to: close, end: close + (j - i) });
      i = close + (j - i);
    } else if (c === 0x5d && line.charCodeAt(i + 1) === 0x28) {
      const token = linkAt(line, i, isNfc);
      tokens.push(token);
      i = /** @type {number} */ (token.end);
    } else i++;
  }
  return tokens;
}

// The four forms of a would-be link, each tried at a starting point.
const FORM_A = /\][ \t]*\(<?([^ \t()<>]+)/y;
const FORM_B = /[\])]\[([^\]]+)\]/y;
const FORM_C = /\]\{([^{}]+)\}/y;
const FORM_D = /<([^ \t<>]+)>/y;

/**
 * @typedef {{ kind: 'reference' | 'label', text: string }} WouldBe
 */

/**
 * @param {RegExp} re
 * @param {string} text
 * @param {number} i
 * @returns {string | null}
 */
function tryForm(re, text, i) {
  re.lastIndex = i;
  const m = re.exec(text);
  if (!m) return null;
  return re !== FORM_D || m[1].includes('/') || m[1].includes('#') ? m[1] : null;
}

/**
 * The would-be destinations that start at `i`.
 * @param {string} text
 * @param {number} i
 * @param {WouldBe[]} out
 * @param {boolean} onlyA
 */
function formsAt(text, i, out, onlyA) {
  const c = text[i];
  /** @type {Array<[RegExp, 'reference' | 'label']>} */
  let forms = [];
  if (c === ']') forms = onlyA ? [[FORM_A, 'reference']] : [[FORM_A, 'reference'], [FORM_B, 'label'], [FORM_C, 'reference']];
  else if (!onlyA && c === ')') forms = [[FORM_B, 'label']];
  else if (!onlyA && c === '<') forms = [[FORM_D, 'reference']];
  for (const [re, kind] of forms) {
    const found = tryForm(re, text, i);
    if (found !== null) out.push({ kind, text: found });
  }
}

/**
 * @param {string} text
 * @param {WouldBe[]} out
 */
function formsEverywhere(text, out) {
  for (let i = 0; i < text.length; i++) formsAt(text, i, out, false);
}

/**
 * The would-be destination of a link token's text in brackets that a label follows, outside a real link.
 * @param {string} line
 * @param {Token} token
 * @param {WouldBe[]} out
 */
function labelAfterLink(line, token, out) {
  const close = /** @type {number} */ (token.end) - 1;
  FORM_B.lastIndex = close;
  const m = FORM_B.exec(line);
  if (!m) return;
  const after = FORM_B.lastIndex;
  if (!(line[after] === '(' && linkTail(line, after - 1) !== null)) out.push({ kind: 'label', text: m[1] });
}

/**
 * The would-be destinations inside a code span: every position, and the span itself where it reads as a reference.
 * @param {string} content
 * @param {WouldBe[]} out
 */
function spanForms(content, out) {
  formsEverywhere(content, out);
  const trimmed = trimBoth(content, ' ');
  if (trimmed.includes('#') && !/[ \t]/.test(trimmed)) out.push({ kind: 'reference', text: trimmed });
}

/**
 * The would-be destinations of a line of an instruction file (3.4, Would-be links). On an inert line or a heading
 * every position is tried; on a live line the positions inside real links are passed over.
 * @param {string} line
 * @param {boolean} everyPosition
 * @param {(s: string) => boolean} isNfc
 * @returns {WouldBe[]}
 */
export function wouldBeDestinations(line, everyPosition, isNfc) {
  /** @type {WouldBe[]} */
  const out = [];
  if (everyPosition) { formsEverywhere(line, out); return out; }
  let at = 0;
  for (const token of inlineScan(line, isNfc)) {
    for (; at < token.at; at++) formsAt(line, at, out, false);
    if (token.type === 'escape') {
      if (line[token.at + 1] === ']') formsAt(line, token.at + 1, out, true);
    } else if (token.type === 'span') {
      spanForms(line.slice(token.from, token.to), out);
    } else if (token.type === 'link') labelAfterLink(line, token, out);
    at = /** @type {number} */ (token.end);
  }
  for (; at < line.length; at++) formsAt(line, at, out, false);
  return out;
}
