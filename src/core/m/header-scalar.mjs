// The values of a header of a skill file (3.7, clause (e)): the five scalar forms of YAML 1.2.2 with their folding and
// chomping (plain, double-quoted, single-quoted, literal, folded), the key line of clause (a), and the flow sequence of
// scalars that clause (g) reads. Each reader gives the content of the scalar node before tag resolution, or names the
// form it met; the scanner of header.mjs decides what that form means for its key.

import { trim } from './tool.mjs';

/** @typedef {'structure' | 'open' | 'text' | 'blank' | 'comment' | 'closer'} Kind how the first pass read a line */
/** @typedef {{ text: string, line: number, kind: Kind }} HLine a line of a block, its number counted from 1 */
/**
 * @typedef {{ ok: true, value: string } | { ok: false, form: string, scalar: boolean }} Read scalar: whether the block
 *   starts as one of the five forms (and does not follow it); otherwise it is another node
 */
/** @typedef {{ chars: string[], escaped: boolean[], escapedBreak: boolean }} Piece a line of a quoted scalar, decoded */

export const BLANK = /^[ \t]*$/;
const TAB = 'a tab in the indentation';
const PLAIN = 'a plain scalar that does not follow its form';
const KEY_FIRST_REFUSED = new Set(' \t-?:,[]{}#&*!|>\'"%@`');
const PLAIN_FIRST_REFUSED = new Set(',[]{}#&*!|>\'"%@`');
const FLOW_FIRST_REFUSED = new Set(',[]{}#&*!|>%@`');
const NOT_SCALAR = new Map([['[', 'a flow sequence'], ['{', 'a flow mapping'], ['&', 'an anchor'], ['*', 'an alias'], ['!', 'a tag']]);
const AFTER_INDICATORS = /^(?:[ \t]*|[ \t]+#.*)$/;
const ESCAPES = new Map(Object.entries({
  0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"',
  '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: ' ', P: ' ',
}));
const HEX_DIGITS = new Map([['x', 2], ['u', 4], ['U', 8]]);

/** @param {string} text @returns {number} the number of spaces that start the line */
export const spacesOf = (text) => text.length - text.replace(/^ +/, '').length;

/** @param {string} text @returns {boolean} */
export const isCommentText = (text) => text.trimStart().startsWith('#');

/** @param {string} form @returns {Read} */
const notScalar = (form) => ({ ok: false, form, scalar: false });

/** @param {string} form @returns {Read} */
const broken = (form) => ({ ok: false, form, scalar: true });

/** @param {string} text @param {number} i @returns {boolean} */
const endsWord = (text, i) => i >= text.length || ' \t\n'.includes(text[i]);

/**
 * The escape that starts after a backslash at `j`, or null where it is none of YAML 1.2.2.
 * @param {string} raw
 * @param {number} j
 * @returns {{ text: string, length: number } | null}
 */
function escapeAt(raw, j) {
  const digits = HEX_DIGITS.get(raw[j]);
  if (digits === undefined) {
    const text = ESCAPES.get(raw[j]);
    return text === undefined ? null : { text, length: 1 };
  }
  const hex = raw.slice(j + 1, j + 1 + digits);
  if (!new RegExp(`^[0-9A-Fa-f]{${digits}}$`).test(hex)) return null;
  const point = Number.parseInt(hex, 16);
  if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return null;
  return { text: String.fromCodePoint(point), length: 1 + digits };
}

/**
 * A line of a quoted scalar, its escapes read: each character, whether an escape gave it, and whether the line ends
 * in an escaped line break (a backslash as its last character).
 * @param {string} raw
 * @param {string} q the quote
 * @returns {Piece | null} null where an escape is none of YAML 1.2.2
 */
function decodePiece(raw, q) {
  /** @type {Piece} */
  const piece = { chars: [], escaped: [], escapedBreak: false };
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    const isEscape = q === '"' && c === '\\';
    if (isEscape && i === raw.length - 1) piece.escapedBreak = true;
    else if (isEscape) {
      const e = escapeAt(raw, i + 1);
      if (!e) return null;
      piece.chars.push(e.text);
      piece.escaped.push(true);
      i += e.length;
    } else {
      piece.chars.push(c);
      piece.escaped.push(q === "'" && c === "'");
      if (q === "'" && c === "'") i++;
    }
  }
  return piece;
}

/**
 * The text of a piece without the white space that a line break folds away (never an escaped one).
 * @param {Piece} piece
 * @param {boolean} leading
 * @param {boolean} trailing
 * @returns {string}
 */
function stripWhite(piece, leading, trailing) {
  /** @param {number} i @returns {boolean} */
  const white = (i) => !piece.escaped[i] && (piece.chars[i] === ' ' || piece.chars[i] === '\t');
  let from = 0;
  let to = piece.chars.length;
  while (leading && from < to && white(from)) from++;
  while (trailing && !piece.escapedBreak && to > from && white(to - 1)) to--;
  return piece.chars.slice(from, to).join('');
}

/**
 * The content of a quoted scalar from its lines between the quotes: a line break folds to a space, or to one line
 * feed per empty line below it; white space around a break goes; an escaped break joins the lines.
 * @param {string[]} pieces the text after the opening quote, the whole lines between, the text before the closing quote
 * @param {string} q
 * @returns {string | null}
 */
function foldQuoted(pieces, q) {
  /** @type {Piece[]} */
  const decoded = [];
  for (const raw of pieces) {
    const piece = decodePiece(raw, q);
    if (!piece) return null;
    decoded.push(piece);
  }
  const last = decoded.length - 1;
  let out = stripWhite(decoded[0], false, last > 0);
  let blanks = 0;
  let joined = decoded[0].escapedBreak;
  for (let i = 1; i <= last; i++) {
    const text = stripWhite(decoded[i], true, i < last);
    if (i < last && text === '' && !decoded[i].escapedBreak) blanks++;
    else {
      out += (joined || blanks > 0 ? '' : ' ') + '\n'.repeat(blanks) + text;
      blanks = 0;
      joined = decoded[i].escapedBreak;
    }
  }
  return out;
}

/**
 * The index of the quote that closes a quoted scalar in a text, or -1.
 * @param {string} text
 * @param {string} q
 * @returns {number}
 */
function closingQuote(text, q) {
  for (let i = 0; i < text.length; i++) {
    if ((q === '"' && text[i] === '\\') || (text[i] === "'" && q === "'" && text[i + 1] === "'")) i++;
    else if (text[i] === q) return i;
  }
  return -1;
}

/**
 * The key of a key line of clause (a), unquoted, and the text after its colon; null for any other line. The key ends
 * before the spaces and tabs that stand before the colon, as YAML reads it.
 * @param {string} text the line from its first character (column 1, or the indentation of a sub-key)
 * @returns {{ key: string, rest: string } | null}
 */
export function keyLine(text) {
  const q = text[0];
  if (q === '"' || q === "'") {
    const end = closingQuote(text.slice(1), q) + 1;
    const colon = end > 0 ? /^[ \t]*:(?=[ \t]|$)/.exec(text.slice(end + 1)) : null;
    const key = colon ? foldQuoted([text.slice(1, end)], q) : null;
    return key === null || colon === null ? null : { key, rest: text.slice(end + 1 + colon[0].length) };
  }
  const colon = /:(?=[ \t]|$)/.exec(text);
  if (!colon || KEY_FIRST_REFUSED.has(text[0])) return null;
  let end = colon.index;
  while (end > 0 && (text[end - 1] === ' ' || text[end - 1] === '\t')) end--;
  const key = text.slice(0, end);
  return key.includes(' #') ? null : { key, rest: text.slice(colon.index + 1) };
}

/**
 * One line of a plain scalar, its comment cut; null where it is outside the plain form.
 * @param {string} text the line from its first character that is no space or tab
 * @param {boolean} first whether it is the first line of the scalar
 * @returns {{ text: string, comment: boolean } | null}
 */
function plainLine(text, first) {
  const hash = text.search(/[ \t]#/);
  const cut = trim(hash < 0 ? text : text.slice(0, hash));
  const c = cut[0];
  if (first && ('-?:'.includes(c) ? endsWord(cut, 1) : PLAIN_FIRST_REFUSED.has(c))) return null;
  return /:(?:[ \t]|$)/.test(cut) ? null : { text: cut, comment: hash >= 0 };
}

/**
 * Adds a line to the folded lines of a plain scalar: after a line break, a space, or one line feed per empty line.
 * @param {string[]} parts
 * @param {number} blanks the empty lines before it
 * @param {string} text
 */
function fold(parts, blanks, text) {
  if (parts.length > 0) parts.push(blanks > 0 ? '\n'.repeat(blanks) : ' ');
  parts.push(text);
}

/**
 * A plain scalar: its lines folded, an empty line kept as a line feed; a comment ends it.
 * @param {string} head the text after the colon and its spaces, empty when the scalar starts on the next line
 * @param {HLine[]} lines
 * @param {number} n the column of its key: every line of the scalar is indented more
 * @returns {Read}
 */
function readPlain(head, lines, n) {
  const first = head === '' ? null : plainLine(head, true);
  if (head !== '' && first === null) return broken(PLAIN);
  const state = { parts: first ? [first.text] : [], blanks: 0, ended: first?.comment ?? false };
  for (const l of lines) {
    const fault = plainNext(state, l, n);
    if (fault !== '') return broken(fault);
  }
  return { ok: true, value: state.parts.join('') };
}

/**
 * The next line of a plain scalar: a blank line is counted, a comment ends the scalar, any other line is folded in.
 * @param {{ parts: string[], blanks: number, ended: boolean }} state
 * @param {HLine} l
 * @param {number} n
 * @returns {string} the form that breaks the scalar, or empty
 */
function plainNext(state, l, n) {
  const s = spacesOf(l.text);
  if (l.kind === 'blank') state.blanks++;
  else if (isCommentText(l.text)) state.ended = true;
  else if (state.ended || s <= n) return l.text[s] === '\t' && s <= n ? TAB : PLAIN;
  else {
    const line = plainLine(trim(l.text), state.parts.length === 0);
    if (line === null) return PLAIN;
    fold(state.parts, state.blanks, line.text);
    state.blanks = 0;
    state.ended = line.comment;
  }
  return '';
}

/**
 * A double- or single-quoted scalar, its continuation lines indented more than its key; after the closing quote only
 * white space and a comment, then lines that are blank or comments.
 * @param {string} head starts with the quote
 * @param {HLine[]} lines
 * @param {number} n
 * @returns {Read}
 */
function readQuoted(head, lines, n) {
  const q = head[0];
  const form = `a ${q === '"' ? 'double' : 'single'}-quoted scalar that does not follow its form`;
  const pieces = [];
  let rest = head.slice(1);
  let k = 0;
  let end = closingQuote(rest, q);
  while (end < 0) {
    pieces.push(rest);
    const l = lines[k++];
    if (!l) return broken(form);
    const s = spacesOf(l.text);
    if (l.kind !== 'blank' && s <= n) return broken(l.text[s] === '\t' ? TAB : form);
    rest = l.text;
    end = closingQuote(rest, q);
  }
  pieces.push(rest.slice(0, end));
  if (!/^(?:[ \t]*|[ \t]+#.*)$/.test(rest.slice(end + 1))) return broken(form);
  if (lines.slice(k).some((l) => l.kind !== 'blank' && !isCommentText(l.text))) return broken(form);
  const value = foldQuoted(pieces, q);
  return value === null ? broken(form) : { ok: true, value };
}

/**
 * The indentation of a block scalar's content, from its first line that is not blank; -1 where a blank line before
 * it is wider, which YAML refuses. A first line indented no more than the key leaves the content empty.
 * @param {HLine[]} lines
 * @param {number} n
 * @returns {number}
 */
function detectIndent(lines, n) {
  let widest = 0;
  for (const l of lines) {
    const s = spacesOf(l.text);
    if (!BLANK.test(l.text) && s <= n) return n + 1;
    if (!BLANK.test(l.text)) return widest > s ? -1 : s;
    widest = Math.max(widest, s);
  }
  return n + 1;
}

/**
 * The lines of a block scalar's content (null for an empty line), up to the first line indented less, which must be
 * a comment followed only by blank lines and comments; or the form that breaks it.
 * @param {HLine[]} lines
 * @param {number} indent
 * @returns {Array<string | null> | string}
 */
function blockBody(lines, indent) {
  /** @type {Array<string | null>} */
  const contents = [];
  let after = false;
  for (const { text } of lines) {
    const s = spacesOf(text);
    if (after) {
      if (!BLANK.test(text) && !isCommentText(text)) return 'a line below a block scalar that is no comment';
    } else if (s >= indent && text.length > indent) contents.push(text.slice(indent));
    else if (s === text.length) contents.push(null);
    else if (text[s] === '\t') return TAB;
    else if (text[s] === '#') after = true;
    else return 'a block scalar that does not follow its form';
  }
  return contents;
}

/**
 * The lines of a folded scalar: two lines that start with no white space fold to a space, or to one line feed per
 * empty line between them; around a line that starts with white space the line breaks stay.
 * @param {Array<string | null>} lines
 * @returns {string}
 */
function foldLines(lines) {
  let out = '';
  let blanks = 0;
  let previous = '';
  for (const line of lines) {
    if (line === null) {
      blanks++;
      continue;
    }
    const kind = line[0] === ' ' || line[0] === '\t' ? 'spaced' : 'folded';
    if (previous === '') out += '\n'.repeat(blanks);
    else if (previous === 'folded' && kind === 'folded') out += blanks > 0 ? '\n'.repeat(blanks) : ' ';
    else out += '\n'.repeat(blanks + 1);
    out += line;
    previous = kind;
    blanks = 0;
  }
  return out;
}

/**
 * A literal (`|`) or folded (`>`) scalar with its chomping: `-` strips the final line breaks, none keeps one, `+`
 * keeps them all.
 * @param {string} head
 * @param {HLine[]} lines
 * @param {number} n
 * @returns {Read}
 */
function readBlockScalar(head, lines, n) {
  const header = blockHeader(head);
  if (!header) return broken('a block scalar header that does not follow its form');
  const indent = header.digit > 0 ? n + header.digit : detectIndent(lines, n);
  if (indent < 0) return broken('a block scalar whose first blank lines are wider than its content');
  const contents = blockBody(lines, indent);
  return typeof contents === 'string' ? broken(contents) : { ok: true, value: chomped(contents, header.folded, header.chomp) };
}

/**
 * The indicators of a block scalar header: `|` or `>`, then optionally one digit 1 to 9 and one sign `-` or `+` in
 * either order, then white space and an optional comment; null where the header is none.
 * @param {string} head
 * @returns {{ folded: boolean, digit: number, chomp: string } | null}
 */
function blockHeader(head) {
  let digit = 0;
  let chomp = '';
  let i = 1;
  for (; i < 3; i++) {
    const c = head[i] ?? '';
    if (digit === 0 && c >= '1' && c <= '9') digit = Number(c);
    else if (chomp === '' && (c === '-' || c === '+')) chomp = c;
    else break;
  }
  return AFTER_INDICATORS.test(head.slice(i)) ? { folded: head[0] === '>', digit, chomp } : null;
}

/**
 * The content of a block scalar from its lines, folded or not, with its chomping: `-` strips the final line breaks,
 * none keeps one, `+` keeps them all.
 * @param {Array<string | null>} contents
 * @param {boolean} folded
 * @param {string} chomp
 * @returns {string}
 */
function chomped(contents, folded, chomp) {
  let last = contents.length - 1;
  while (last >= 0 && contents[last] === null) last--;
  if (last < 0) return chomp === '+' ? '\n'.repeat(contents.length) : '';
  const kept = contents.slice(0, last + 1);
  const body = folded ? foldLines(kept) : kept.map((line) => line ?? '').join('\n');
  if (chomp === '-') return body;
  return chomp === '+' ? body + '\n'.repeat(contents.length - last) : `${body}\n`;
}

/**
 * The value of a block when nothing stands on its key's line: no line is the empty scalar; a mapping, a sequence or
 * a line that a plain key may not start with is another node; any other first line starts a plain scalar. For `name`
 * and `description` (`scalars`), a first line may also open a quoted scalar or a plain one that starts with `-`, `?`
 * or `:` glued to a word, as YAML reads a scalar node below its key (clause (e)).
 * @param {HLine[]} lines
 * @param {number} n
 * @param {boolean} scalars
 * @returns {Read}
 */
function nextLineScalar(lines, n, scalars) {
  const at = lines.findIndex((l) => l.kind !== 'blank' && l.kind !== 'comment');
  if (at < 0) return { ok: true, value: '' };
  const text = lines[at].text.slice(spacesOf(lines[at].text));
  if (text === '-' || text.startsWith('- ')) return notScalar('a sequence');
  if (keyLine(text)) return notScalar('a mapping');
  if (text[0] === '\t') return notScalar(TAB);
  if (scalars && (text[0] === '"' || text[0] === "'")) return readQuoted(text, lines.slice(at + 1), n);
  if (scalars && '-?:'.includes(text[0]) && !endsWord(text, 1)) return readPlain('', lines, n);
  if (KEY_FIRST_REFUSED.has(text[0])) return notScalar(`a node that starts with \`${text[0]}\` on the line below its key`);
  return readPlain('', lines, n);
}

/**
 * The scalar of a block by the five forms of (e), or the form it has instead.
 * @param {string} rest the text after the key's colon
 * @param {HLine[]} lines the other lines of the block
 * @param {number} n the column of the key
 * @param {boolean} [scalars] whether a scalar node may start on the line below the key with any of the five forms
 *   (`name` and `description`); an opaque key sends such a block to rule 4 (clause (f))
 * @returns {Read}
 */
export function readScalar(rest, lines, n, scalars = false) {
  const head = rest.replace(/^[ \t]+/, '');
  if (head === '' || head.startsWith('#')) return nextLineScalar(lines, n, scalars);
  const c = head[0];
  if (c === '"' || c === "'") return readQuoted(head, lines, n);
  if (c === '|' || c === '>') return readBlockScalar(head, lines, n);
  const form = NOT_SCALAR.get(c);
  return form === undefined ? readPlain(head, lines, n) : notScalar(form);
}

/**
 * The index after the white space, line breaks and comments that start at `i`.
 * @param {string} text
 * @param {number} i
 * @returns {number}
 */
function skipSpace(text, i) {
  let j = i;
  while (j < text.length) {
    if (' \t\n'.includes(text[j])) j++;
    else if (text[j] === '#' && (j === 0 || ' \t\n'.includes(text[j - 1]))) {
      const end = text.indexOf('\n', j);
      j = end < 0 ? text.length : end;
    } else break;
  }
  return j;
}

/**
 * One scalar of a flow sequence that starts at `i`, and the index after it; null for another node.
 * @param {string} text
 * @param {number} i
 * @returns {{ value: string, end: number } | null}
 */
function flowItem(text, i) {
  const c = text[i];
  if (c === '"' || c === "'") {
    const end = closingQuote(text.slice(i + 1), c);
    const value = end < 0 ? null : foldQuoted(text.slice(i + 1, i + 1 + end).split('\n'), c);
    return value === null ? null : { value, end: i + end + 2 };
  }
  if (c === undefined || FLOW_FIRST_REFUSED.has(c) || ('-?:'.includes(c) && endsWord(text, i + 1))) return null;
  const j = flowPlainEnd(text, i);
  if (j < 0) return null;
  /** @type {string[]} */
  const parts = [];
  let blanks = 0;
  for (const part of text.slice(i, j).split('\n').map(trim)) {
    if (part === '') blanks++;
    else {
      fold(parts, blanks, part);
      blanks = 0;
    }
  }
  return { value: parts.join(''), end: j };
}

/**
 * The end of a plain scalar inside a flow sequence: the `,` or `]` after it, or the comment that ends it; -1 where
 * it holds a mapping or a bracket.
 * @param {string} text
 * @param {number} i
 * @returns {number}
 */
function flowPlainEnd(text, i) {
  let j = i;
  while (j < text.length && !',[]{}'.includes(text[j]) && !(text[j] === '#' && ' \t\n'.includes(text[j - 1]))) {
    if (text[j] === ':' && (endsWord(text, j + 1) || ',[]{}'.includes(text[j + 1]))) return -1;
    j++;
  }
  return j >= text.length || '[{}'.includes(text[j]) ? -1 : j;
}

/**
 * The scalars of a flow sequence `[...]` over the lines of a block, or null where it holds another node or text
 * follows it.
 * @param {string} head the text after the colon, from the `[`
 * @param {HLine[]} lines
 * @returns {string[] | null}
 */
export function flowSequence(head, lines) {
  const text = [head, ...lines.map((l) => l.text)].join('\n');
  const items = [];
  let i = skipSpace(text, 1);
  while (text[i] !== ']') {
    const item = flowItem(text, i);
    if (!item) return null;
    items.push(item.value);
    i = skipSpace(text, item.end);
    if (text[i] === ',') i = skipSpace(text, i + 1);
    else if (text[i] !== ']') return null;
  }
  return skipSpace(text, i + 1) === text.length ? items : null;
}
