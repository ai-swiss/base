// The closed YAML subset of a skill header (measure M57): a header is read only if all of it is written in YAML's
// block style, with nothing a reader must guess. Allowed: block mappings and block sequences at any depth; keys plain
// or quoted, each once per mapping; the five scalar forms (plain, single-quoted, double-quoted, literal `|`, folded
// `>`); a flow sequence of scalars that closes on its line; comments and blank lines. Refused, each by name: a tab in
// the indentation, a flow mapping, an anchor, an alias, a tag, an explicit key, a directive, a flow sequence over
// several lines or holding a collection, a plain scalar that holds `: ` or ends in `:`, a line that belongs to no node.
// The values are then read by the scanner of header.mjs, as in every header; this module only says whether a header is
// inside the subset.

import { keyLine, spacesOf } from './header-scalar.mjs';

/** @typedef {{ line: number, form: string }} Fault the first line, counted in the file, and the form met there */

class Outside extends Error {
  /** @param {number} index @param {string} form */
  constructor(index, form) {
    super(form);
    this.index = index;
  }
}

const QUIET = /^ *(?:#.*)?$/;
// What may follow a backslash in a double-quoted scalar (YAML 1.2.2, 5.7), a line break aside.
const ESCAPE = /^(?:[0abt\tnvfre "/\\N_LP]|x[0-9A-Fa-f]{2}|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})/;
const BLOCK_HEADER = /^[|>](?:[1-9][+-]?|[+-][1-9]?)?(?:[ \t]+#.*)?$/;
const REFUSED_START = new Map([['{', 'a flow mapping'], ['&', 'an anchor'], ['*', 'an alias'], ['!', 'a tag'], ['%', 'a directive'], ['@', 'a reserved indicator'], ['`', 'a reserved indicator']]);

/**
 * A reading of the lines of a header, from the line after the opening `---`.
 * @typedef {{ lines: string[], i: number }} Cursor
 */

/** @param {Cursor} c */
function skipQuiet(c) {
  while (c.i < c.lines.length && QUIET.test(c.lines[c.i])) c.i++;
}

/** @param {Cursor} c @returns {number} the indentation of the next line that is not quiet, or -1 at the end */
function nextIndent(c) {
  skipQuiet(c);
  if (c.i >= c.lines.length) return -1;
  const line = c.lines[c.i];
  if (/^ *\t/.test(line)) throw new Outside(c.i, 'a tab in the indentation');
  return spacesOf(line);
}

/** @param {string} text @returns {boolean} */
const isEntry = (text) => text === '-' || text.startsWith('- ');

/** @param {string} text the text after a `# ` comment is cut @returns {string} */
const uncommented = (text) => {
  const at = text.search(/[ \t]#/);
  return trimEnd(at < 0 ? text : text.slice(0, at));
};

/** @param {string} text @returns {string} the text without the spaces and tabs that end it */
function trimEnd(text) {
  let end = text.length;
  while (end > 0 && (text[end - 1] === ' ' || text[end - 1] === '\t')) end--;
  return text.slice(0, end);
}

/** @param {string} rest what follows a closing quote @returns {boolean} whether it is nothing but a comment */
const quietAfter = (rest) => trimEnd(rest) === '' || /^[ \t]#/.test(rest.replace(/^[ \t]+(?=[ \t])/, ''));

/**
 * A quoted scalar that starts at `start` of line `c.i`: to its closing quote, on this line or below (lines indented
 * more than `ind`); after it nothing but a comment.
 * @param {Cursor} c @param {number} start @param {number} ind
 */
function quoted(c, start, ind) {
  const q = c.lines[c.i][start];
  let at = start + 1;
  for (;;) {
    const end = closingQuote(c, q, at);
    if (end >= 0) {
      if (!quietAfter(c.lines[c.i].slice(end + 1))) throw new Outside(c.i, 'text after a quoted scalar');
      c.i++;
      return;
    }
    c.i++;
    if (c.i >= c.lines.length) throw new Outside(c.i - 1, 'a quoted scalar never closed');
    const next = c.lines[c.i];
    if (next.trim() !== '' && !QUIET.test(next) && spacesOf(next) <= ind) throw new Outside(c.i, 'a quoted scalar whose next line is not indented');
    at = 0;
  }
}

/**
 * The index of the quote that closes a quoted scalar on line `c.i`, from `at`, or -1; a double-quoted escape that
 * YAML 1.2.2 does not have is outside the subset.
 * @param {Cursor} c @param {string} q @param {number} at
 */
function closingQuote(c, q, at) {
  const line = c.lines[c.i];
  for (let k = at; k < line.length; k++) {
    if (q === '"' && line[k] === '\\') {
      if (k + 1 < line.length && !ESCAPE.test(line.slice(k + 1))) throw new Outside(c.i, 'an escape that YAML does not have');
      k++;
    } else if (line[k] === q) {
      if (q !== "'" || line[k + 1] !== "'") return k;
      k++;
    }
  }
  return -1;
}

/**
 * A flow sequence that closes on its line and holds only scalars.
 * @param {Cursor} c @param {string} head the text from `[`
 */
function flow(c, head) {
  const text = uncommented(head);
  if (!text.endsWith(']')) throw new Outside(c.i, 'a flow sequence over several lines, or text after it');
  const inner = text.slice(1, -1);
  if (/[[\]{}]/.test(inner.replace(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'/g, ''))) throw new Outside(c.i, 'a flow sequence that holds a collection');
  if (/(?:^|,)[ \t]*[&*!]/.test(inner)) throw new Outside(c.i, 'an anchor, an alias or a tag in a flow sequence');
  c.i++;
}

/**
 * A plain scalar from line `c.i` and its continuation lines (indented more than `ind`, up to a comment line).
 * @param {Cursor} c @param {string} head @param {number} ind
 */
function plain(c, head, ind) {
  if (plainLine(c, head)) {
    c.i++;
    return;
  }
  c.i++;
  while (c.i < c.lines.length) {
    const line = c.lines[c.i];
    if (line.trim() === '') { c.i++; continue; }
    if (line.trimStart().startsWith('#') || spacesOf(line) <= ind) return;
    if (/^ *\t/.test(line)) throw new Outside(c.i, 'a tab in the indentation');
    const ended = plainLine(c, line.trim());
    c.i++;
    if (ended) return;
  }
}

/**
 * One line of a plain scalar: outside the subset where it holds `: ` or ends in `:`; true where a comment ends it.
 * @param {Cursor} c @param {string} text
 */
function plainLine(c, text) {
  const t = uncommented(text);
  if (/:(?:[ \t]|$)/.test(t)) throw new Outside(c.i, 'a plain scalar that holds ": " or ends in ":"');
  return t !== trimEnd(text);
}

/**
 * A literal or folded scalar: its content is indented by its digit, counted from `ind`, or else as its first line that
 * is not blank; a leading blank line wider than that, and a line indented less than the content and more than `ind`,
 * are outside the subset, since YAML refuses both.
 * @param {Cursor} c @param {string} head @param {number} ind
 */
function blockScalar(c, head, ind) {
  if (!BLOCK_HEADER.test(head)) throw new Outside(c.i, 'a block scalar header of another form');
  const digit = /^[|>][+-]?([1-9])/.exec(head)?.[1];
  c.i++;
  const content = digit ? ind + Number(digit) : firstContent(c, ind);
  for (; c.i < c.lines.length; c.i++) {
    const line = c.lines[c.i];
    const n = spacesOf(line);
    if (line.trim() === '') continue;
    if (n <= ind) return;
    if (n < content) throw new Outside(c.i, /^ *\t/.test(line) ? 'a tab in the indentation' : 'a line of a block scalar indented less than its content');
  }
}

/**
 * The indentation of the content of a block scalar with no digit: that of its first line that is not blank, from
 * line `c.i`; a leading blank line wider than it is outside the subset. -1 where the scalar holds no such line.
 * @param {Cursor} c @param {number} ind
 */
function firstContent(c, ind) {
  let widest = 0;
  for (let k = c.i; k < c.lines.length; k++) {
    const n = spacesOf(c.lines[k]);
    if (c.lines[k].trim() !== '') {
      if (n > ind && widest > n) throw new Outside(k, 'a block scalar whose leading blank line is wider than its first line');
      return n > ind ? n : -1;
    }
    widest = Math.max(widest, n);
  }
  return -1;
}

/**
 * The value written after a key or a `- `, from `head`, on line `c.i`; `ind` is the column its continuation lines and
 * its block must pass.
 * @param {Cursor} c @param {string} head @param {number} ind @param {number} start where `head` starts in the line
 */
function value(c, head, ind, start) {
  const first = head[0];
  if (head === '' || first === '#') {
    c.i++;
    block(c, ind);
    return;
  }
  const refused = REFUSED_START.get(first);
  if (refused) throw new Outside(c.i, refused);
  if ((first === '?' || first === '-') && (head.length === 1 || head[1] === ' ' || head[1] === '\t')) {
    throw new Outside(c.i, first === '?' ? 'an explicit key' : 'a sequence on the line of its key');
  }
  if (first === '|' || first === '>') return blockScalar(c, head, ind);
  if (first === '"' || first === "'") return quoted(c, start, ind);
  if (first === '[') return flow(c, head);
  plain(c, head, ind);
}

/**
 * The node below a key or a `-` that has nothing on its line: a mapping, a sequence (at the key's own column too, as
 * YAML allows under a key), a scalar, or nothing.
 * @param {Cursor} c @param {number} ind
 */
function block(c, ind) {
  const n = nextIndent(c);
  if (n < 0) return;
  const text = c.lines[c.i].slice(n);
  if (isEntry(text) && n >= ind) return sequence(c, n);
  if (n <= ind) return;
  if (keyLine(text)) return mapping(c, n);
  value(c, text, ind, n);
}

/**
 * A block mapping whose keys stand at column `ind`.
 * @param {Cursor} c @param {number} ind
 */
function mapping(c, ind) {
  const seen = new Set();
  for (;;) {
    const n = nextIndent(c);
    if (n < 0 || n < ind) return;
    const text = c.lines[c.i].slice(n);
    if (n > ind) throw new Outside(c.i, 'a line indented more than the keys of its mapping');
    if (isEntry(text)) return;
    const key = keyLine(text);
    if (!key) throw new Outside(c.i, 'a line that is no key line');
    if (seen.has(key.key)) throw new Outside(c.i, `the key \`${key.key}\` twice`);
    seen.add(key.key);
    const rest = key.rest.replace(/^[ \t]+/, '');
    value(c, rest, ind, c.lines[c.i].length - rest.length);
  }
}

/**
 * A block sequence whose entries stand at column `ind`; an entry holds a value, or a mapping or a sequence that starts
 * on its line.
 * @param {Cursor} c @param {number} ind
 */
function sequence(c, ind) {
  for (;;) {
    const n = nextIndent(c);
    if (n !== ind || !isEntry(c.lines[c.i].slice(n))) return;
    const line = c.lines[c.i];
    const start = ind + 1 + spacesOf(line.slice(ind + 1));
    const rest = line.slice(start);
    if (rest === '' || rest.startsWith('#')) {
      c.i++;
      block(c, ind);
    } else if (isEntry(rest) || keyLine(rest)) {
      // A collection that starts on the line of its `-` stands at the column of its first character.
      c.lines[c.i] = ' '.repeat(start) + rest;
      if (isEntry(rest)) sequence(c, start);
      else mapping(c, start);
    } else value(c, rest, ind, start);
  }
}

/**
 * Whether the lines of a header (the lines between its two `---` lines) are inside the closed subset: null, or the
 * first fault, with its line counted in the file (the opening `---` is line 1).
 * @param {string[]} header
 * @returns {Fault | null}
 */
export function subsetFault(header) {
  /** @type {Cursor} */
  const c = { lines: header.slice(), i: 0 };
  try {
    mapping(c, 0);
    skipQuiet(c);
    if (c.i < c.lines.length) throw new Outside(c.i, 'a line that belongs to no node');
    return null;
  } catch (error) {
    if (error instanceof Outside) return { line: error.index + 2, form: error.message };
    throw error;
  }
}
