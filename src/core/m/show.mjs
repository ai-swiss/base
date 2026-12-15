// `show` (3.1.8): the one function through which every text of an out unit, and every line of an information file
// that holds a class I character, is printed. A character a person cannot see is printed as its code point, a byte
// that is no UTF-8 as its value, a comment inside a fence that says it is no instruction, and a text out for a fault
// of its bytes is cut at 4 KB.

/**
 * @typedef {import('./identity.mjs').Identity} Identity
 */

import { decodeUtf8 } from '../text.mjs';

const CUT = 4096;
const FAULTS_OF_BYTES = new Set(['E107', 'E109', 'E111', 'E115']);

/**
 * The bytes of a text as a person may read them: each maximal run of bytes that is no UTF-8 as `<0xXX>` per byte,
 * each character of class I or U as `<U+XXXX>`; a line feed, a carriage return and a tab stay.
 * @param {Buffer} bytes
 * @param {Identity} identity
 * @returns {string}
 */
function visible(bytes, identity) {
  let out = '';
  for (let at = 0; at < bytes.length;) {
    const lead = bytes[at];
    const width = widthOf(lead);
    const ch = width === 0 ? null : decodeUtf8(bytes.subarray(at, at + width));
    if (ch === null) {
      out += `<0x${lead.toString(16).toUpperCase().padStart(2, '0')}>`;
      at += 1;
      continue;
    }
    at += width;
    out += printable(ch, identity);
  }
  return out;
}

/**
 * The length of the UTF-8 sequence a lead byte opens, or 0 for a byte that opens none.
 * @param {number} lead
 */
function widthOf(lead) {
  if (lead < 0x80) return 1;
  if (lead < 0xc2) return 0;
  if (lead < 0xe0) return 2;
  if (lead < 0xf0) return 3;
  return lead < 0xf5 ? 4 : 0;
}

/**
 * A character as printed: its code point when a person cannot see it; a line feed, a carriage return and a tab stay.
 * @param {string} ch @param {Identity} identity
 */
function printable(ch, identity) {
  const cp = /** @type {number} */ (ch.codePointAt(0));
  if (cp === 0x0a || cp === 0x0d || cp === 0x09) return ch;
  const cls = identity.classOf(cp);
  return cls === 'I' || cls === 'U' || identity.ignorable(cp) ? `<U+${cp.toString(16).toUpperCase().padStart(4, '0')}>` : ch;
}

/**
 * The lines of a text with each comment inside a fence labelled `comment, not an instruction`: a whole-line comment,
 * and a comment that a line opens and leaves open, to the first line that holds `-->` or to the end of the text. The
 * fence is three backticks, or one more than the longest run of backticks inside it, so no line it holds closes it.
 * @param {string[]} lines
 * @returns {string[]}
 */
function fenceComments(lines) {
  /** @type {string[]} */
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const end = commentEnd(lines, i);
    if (end < 0) {
      out.push(lines[i]);
      i += 1;
      continue;
    }
    const held = lines.slice(i, end + 1);
    const longest = Math.max(0, ...held.flatMap((l) => (l.match(/`+/g) ?? []).map((run) => run.length)));
    const fence = '`'.repeat(Math.max(3, longest + 1));
    out.push(`${fence}comment, not an instruction`, ...held, fence);
    i = end + 1;
  }
  return out;
}

/**
 * The index of the last line of a comment that starts at line `i`, or -1 where none starts there: the line itself for
 * a whole-line comment; for a comment the line leaves open, the first line after it that holds `-->`, or the last line.
 * A line that opens a comment and closes it before other text holds no whole comment and starts none.
 * @param {string[]} lines @param {number} i
 */
function commentEnd(lines, i) {
  const bare = lines[i].trim();
  if (!bare.startsWith('<!--')) return -1;
  if (bare.endsWith('-->')) return i;
  if (bare.slice(4).includes('-->')) return -1;
  // The empty string after a last line feed is no line of the text.
  const last = lines.length - (lines[lines.length - 1] === '' ? 2 : 1);
  for (let end = i + 1; end <= last; end++) if (lines[end].includes('-->')) return end;
  return Math.max(i, last);
}

/**
 * A text set aside, printed for a person: cut at 4 KB when its code is a fault of bytes, each of its comments inside
 * a fence labelled `comment, not an instruction`.
 * @param {Buffer} bytes the bytes of the text
 * @param {string} code the code that set it aside
 * @param {Identity} identity
 * @returns {string}
 */
export function show(bytes, code, identity) {
  const cut = FAULTS_OF_BYTES.has(code) && bytes.length > CUT;
  const shown = visible(cut ? bytes.subarray(0, CUT) : bytes, identity);
  const fenced = fenceComments(shown.split('\n')).join('\n');
  return cut ? `${fenced}\ncut: ${CUT} of ${bytes.length} bytes` : fenced;
}

/**
 * A text read for a session, as every print path prints it: each line that holds a character a person cannot see is
 * printed through `show`, and every other line as it is, so that no such character is handed on unseen (3.1.8).
 * @param {string} text
 * @param {Identity} identity
 * @returns {string}
 */
export function showHidden(text, identity) {
  return text.split('\n').map((line) => {
    const bytes = Buffer.from(line, 'utf8');
    return visible(bytes, identity) === line ? line : show(bytes, '', identity);
  }).join('\n');
}
