// The readers of a harness settings file (Part 1 of the program text, I.10, What is read), each a function of bytes
// alone: `json`, JSON as the strict reader of safe-json.mjs reads it; `jsonc`, the same after its comments and its trailing commas are removed;
// `toml-lines`, a line reader for the subset of TOML the mapped keys use, which is no TOML parser and claims none.
// A reader gives the value of the whole file, or null where it cannot read the file. Within a value the TOML reader
// may hold NOT_READ: a key whose value has a form it does not read, which the program reports for a mapped key and
// nowhere else.

import { parseStrictJson } from '../safe-json.mjs';

/** The value of a key whose form the reader does not read. */
export const NOT_READ = Symbol('not read');

/** The deepest nesting the TOML reader takes, as the strict JSON reader: a value deeper is not read, never a crash. */
const MAX_DEPTH = 64;

// The byte order mark is kept, so that a file that starts with one is told apart: no JSON text starts with it.
const DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** The text of bytes that are UTF-8, without a byte order mark; null for any other bytes. @param {Buffer} bytes */
function textOf(bytes) {
  try {
    const t = DECODER.decode(bytes);
    return t.startsWith('﻿') ? null : t;
  } catch {
    return null;
  }
}

/** The index of the quote that closes the string opening at `i`, or the length where none does. @param {string} text @param {number} i */
function stringEnd(text, i) {
  let j = i + 1;
  while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
  return j;
}

/** The index of the first character after `i` that is no white space. @param {string} text @param {number} i */
function nextNonBlank(text, i) {
  let k = i;
  while (k < text.length && /\s/.test(text[k])) k++;
  return k;
}

/**
 * One JSON text read by the strict reader (Part 1, I.4.1, JSON read), or null: no JSON, a key given twice (harnesses
 * differ on which one holds), a nesting deeper than 64 levels, a lone surrogate. @param {string} json
 */
function parsed(json) {
  try {
    return { value: parseStrictJson(json) };
  } catch {
    return null;
  }
}

/** Strict JSON; null where the bytes are not one JSON text the reader takes. @param {Buffer} bytes */
export function readJson(bytes) {
  const text = textOf(bytes);
  return text === null ? null : parsed(text);
}

/**
 * A text without its `//` comments to the end of their line and its `/* *\/` comments, outside strings; null for an
 * unterminated comment or string.
 * @param {string} text
 */
function withoutComments(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '"') {
      const j = stringEnd(text, i);
      if (j >= text.length) return null;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (text.startsWith('//', i)) {
      const nl = text.indexOf('\n', i);
      i = nl === -1 ? text.length : nl;
    } else if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) return null;
      out += ' ';
      i = end + 2;
    } else {
      out += text[i];
      i++;
    }
  }
  return out;
}

/** A text without each comma, outside strings, that white space alone separates from a following `]` or `}`. @param {string} text */
function withoutTrailingCommas(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '"') {
      const j = stringEnd(text, i);
      out += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    const closes = text[i] === ',' && ']}'.includes(text[nextNonBlank(text, i + 1)] ?? 'x');
    if (!closes) out += text[i];
    i++;
  }
  return out;
}

/** JSONC as JSON with comments and trailing commas; null where the result is not one JSON text. @param {Buffer} bytes */
export function readJsonc(bytes) {
  const text = textOf(bytes);
  const json = text === null ? null : withoutComments(text);
  return json === null ? null : parsed(withoutTrailingCommas(json));
}

// ---------------------------------------------------------------------------------------------------------------
// toml-lines.

class Malformed extends Error {}

const BARE_KEY = /[A-Za-z0-9_-]/;
const ESCAPES = /** @type {Record<string, string>} */ ({ b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', '"': '"', '\\': '\\' });
const SCALAR_END = /[,\]}\n\r#]/;
const isObj = (/** @type {any} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** The arrays an `[[a.b]]` header makes: the next header of the same name adds an element to them. */
const TABLE_ARRAYS = new WeakSet();

/** A cursor over the text of a TOML file. */
class Cursor {
  /** @param {string} text */
  constructor(text) {
    this.t = text;
    this.i = 0;
    this.depth = 0;
  }

  /** One level of nesting more; deeper than MAX_DEPTH, the file is not read. */
  enter() {
    if (++this.depth > MAX_DEPTH) throw new Malformed();
  }

  /** @returns {string} */
  get c() { return this.t[this.i]; }

  /** Whether the character at the cursor is one of these. @param {string} chars */
  at(chars) { return this.i < this.t.length && chars.includes(this.c); }

  /** Spaces and tabs. */
  blank() { while (this.at(' \t')) this.i++; }

  /** A comment to the end of its line. */
  comment() { if (this.at('#')) while (this.i < this.t.length && !this.at('\n')) this.i++; }

  /** Spaces, tabs, line ends and comments. */
  space() {
    for (;;) {
      this.blank();
      this.comment();
      if (!this.at('\r\n')) return;
      this.i++;
    }
  }

  /** The end of a line: white space and a comment, then a line feed or the end. */
  endOfLine() {
    this.blank();
    this.comment();
    if (this.at('\r')) this.i++;
    if (this.i < this.t.length && !this.at('\n')) throw new Malformed();
  }

  /** One character that must stand at the cursor. @param {string} ch */
  expect(ch) {
    if (!this.at(ch)) throw new Malformed();
    this.i++;
  }

  /** A dotted key: bare or quoted segments. */
  key() {
    const segs = [];
    for (;;) {
      this.blank();
      segs.push(this.at('"\'') ? this.oneLineString() : this.bareKey());
      this.blank();
      if (!this.at('.')) return segs;
      this.i++;
    }
  }

  /** A bare key, one or more of its characters. */
  bareKey() {
    const start = this.i;
    while (this.i < this.t.length && BARE_KEY.test(this.c)) this.i++;
    if (this.i === start) throw new Malformed();
    return this.t.slice(start, this.i);
  }

  /** The character an escape at the cursor stands for, the cursor after it. */
  escape() {
    const e = this.t[this.i + 1];
    if (e === 'u' || e === 'U') {
      const n = e === 'u' ? 4 : 8;
      const hex = this.t.slice(this.i + 2, this.i + 2 + n);
      const cp = /^[0-9A-Fa-f]+$/.test(hex) && hex.length === n ? parseInt(hex, 16) : -1;
      if (cp < 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) throw new Malformed();
      this.i += 2 + n;
      return String.fromCodePoint(cp);
    }
    if (e === undefined || !Object.hasOwn(ESCAPES, e)) throw new Malformed();
    this.i += 2;
    return ESCAPES[e];
  }

  /** A basic or literal string on one line. */
  oneLineString() {
    const q = this.c;
    if (this.t.startsWith(q.repeat(3), this.i)) throw new Malformed();
    this.i++;
    let s = '';
    while (!this.at(q)) {
      if (this.i >= this.t.length || this.at('\n')) throw new Malformed();
      if (q === '"' && this.at('\\')) s += this.escape();
      else s += this.t[this.i++];
    }
    this.i++;
    return s;
  }

  /** A multi-line string, which the reader skips: a basic one escapes with a backslash, so `\"` never closes it. */
  multiLine() {
    const q = this.t.slice(this.i, this.i + 3);
    let j = this.i + 3;
    while (j < this.t.length && !this.t.startsWith(q, j)) j += q[0] === '"' && this.t[j] === '\\' ? 2 : 1;
    if (j >= this.t.length) throw new Malformed();
    this.i = j + 3;
    while (this.at(q[0])) this.i++;
    return NOT_READ;
  }

  /** A word that is no string, no array and no table: `true`, `false`, or a form the reader does not read. */
  scalar() {
    const start = this.i;
    while (this.i < this.t.length && !SCALAR_END.test(this.c)) this.i++;
    const word = this.t.slice(start, this.i).trim();
    if (word === '') throw new Malformed();
    if (word === 'true' || word === 'false') return word === 'true';
    return NOT_READ;
  }

  /**
   * A value: a string, a boolean, an array of strings, or an inline table on one line of strings and booleans. Any
   * other well-delimited form is NOT_READ.
   * @returns {any}
   */
  value() {
    if (this.t.startsWith('"""', this.i) || this.t.startsWith("'''", this.i)) return this.multiLine();
    if (this.at('"\'')) return this.oneLineString();
    if (this.at('[')) return this.array();
    if (this.at('{')) return this.inlineTable();
    return this.scalar();
  }

  /** The end of one element of a list: a comma, or the closing character left for the caller. @param {string} close */
  separator(close) {
    this.space();
    if (this.at(',')) this.i++;
    else if (!this.at(close)) throw new Malformed();
  }

  /** An array, on one line or several; NOT_READ where an element is no string. */
  array() {
    this.enter();
    this.i++;
    const items = [];
    let read = true;
    for (this.space(); !this.at(']'); this.space()) {
      if (this.i >= this.t.length) throw new Malformed();
      const v = this.value();
      if (typeof v === 'string') items.push(v);
      else read = false;
      this.separator(']');
    }
    this.i++;
    this.depth--;
    return read ? items : NOT_READ;
  }

  /** An inline table: read where it stands on one line and holds strings and booleans, else NOT_READ. */
  inlineTable() {
    this.enter();
    this.i++;
    /** @type {Record<string, any>} */
    const obj = {};
    let read = true;
    for (this.space(); !this.at('}'); this.space()) {
      if (this.i >= this.t.length) throw new Malformed();
      const k = this.key();
      this.expect('=');
      this.blank();
      const before = this.i;
      const v = this.value();
      const plain = !this.t.slice(before, this.i).includes('\n') && (typeof v === 'string' || typeof v === 'boolean') && k.length === 1;
      if (plain) obj[k[0]] = v;
      else read = false;
      this.separator('}');
    }
    this.i++;
    this.depth--;
    return read ? obj : NOT_READ;
  }
}

/**
 * The table a path names below an object, made where absent; the last element of an array of tables. A path through
 * a value that is no table is a malformed file.
 * @param {Record<string, any>} root @param {string[]} path
 */
function tableAt(root, path) {
  let cur = root;
  for (const seg of path) {
    if (!Object.hasOwn(cur, seg)) cur[seg] = {};
    let next = cur[seg];
    if (Array.isArray(next) && TABLE_ARRAYS.has(next) && next.length > 0) next = next[next.length - 1];
    if (!isObj(next)) throw new Malformed();
    cur = next;
  }
  return cur;
}

/**
 * A header `[a.b]` or `[[a.b]]` at the cursor: the table the next lines write to.
 * @param {Cursor} k @param {Record<string, any>} root
 */
function header(k, root) {
  const many = k.t[k.i + 1] === '[';
  k.i += many ? 2 : 1;
  const path = k.key();
  k.expect(']');
  if (many) k.expect(']');
  k.endOfLine();
  if (!many) return tableAt(root, path);
  const parent = tableAt(root, path.slice(0, -1));
  const last = /** @type {string} */ (path.at(-1));
  if (!Object.hasOwn(parent, last)) {
    parent[last] = [];
    TABLE_ARRAYS.add(parent[last]);
  }
  if (!TABLE_ARRAYS.has(parent[last])) throw new Malformed();
  const table = {};
  parent[last].push(table);
  return table;
}

/** A line `key = value` at the cursor, written into its table; a key given twice is NOT_READ. @param {Cursor} k @param {Record<string, any>} table */
function keyLine(k, table) {
  const path = k.key();
  k.expect('=');
  k.blank();
  const v = k.value();
  k.endOfLine();
  const holder = tableAt(table, path.slice(0, -1));
  const last = /** @type {string} */ (path.at(-1));
  holder[last] = Object.hasOwn(holder, last) ? NOT_READ : v;
}

/**
 * The subset of TOML the mapped keys use, line by line: table headers `[a.b]` and `[[a.b]]`, and `key = value` lines
 * whose value is a basic or literal string, a boolean, an array of strings on one line or several, or an inline table
 * on one line of strings and booleans. Any other value is NOT_READ at its key, and the other keys are read; a key
 * given twice is NOT_READ. A line of no form, or a nesting deeper than MAX_DEPTH, is a file the reader cannot read.
 * @param {Buffer} bytes
 */
export function readTomlLines(bytes) {
  const text = textOf(bytes);
  if (text === null) return null;
  const k = new Cursor(text);
  /** @type {Record<string, any>} */
  const root = {};
  let table = root;
  try {
    for (k.space(); k.i < text.length; k.space()) {
      if (k.at('[')) table = header(k, root);
      else keyLine(k, table);
    }
    return { value: root };
  } catch (e) {
    if (e instanceof Malformed) return null;
    throw e;
  }
}

/** The reader of each format; `opaque` reads nothing. */
export const READERS = /** @type {Record<string, (b: Buffer) => { value: any } | null>} */ ({ json: readJson, jsonc: readJsonc, 'toml-lines': readTomlLines });
