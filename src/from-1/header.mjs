// The header of a file of 1.5.3: the subset of YAML that 1.5.3 wrote, read into plain values, and the sorting of its
// keys into those the converter uses, those it keeps as header values and those it lists (program Annex A.2, The
// header).

import { formatHeaderValue } from '../core/header.mjs';
import { key as baseKey } from '../core/m/program.mjs';
import { cmpBytes } from '../core/order.mjs';
import { said } from './sentences.mjs';
import { formatNotCarriedVal, oneLine, withoutMark } from './words.mjs';
import { parseStrictJson } from '../core/safe-json.mjs';

// A line `key: rest`. The key holds letters, digits, `_`, `.` and `-`.
const KEY_LINE_RE = /^([A-Za-z0-9_.-]+):(.*)$/;
// The indicator of a block scalar: `|` or `>`, then at most one chomping indicator (`+`, `-`) and one indentation
// indicator (a digit 1 to 9), in either order.
const BLOCK_SCALAR_RE = /^[|>](?:[+-]?[1-9]?|[1-9][+-])$/;
// A whole item of a flow list between quotes, up to its comma or the end: `''` is one quote between single quotes, a
// backslash escapes between double quotes. A quote with no such end opens nothing.
const QUOTED_ITEM_RE = /\s*(?:'(?:[^']|'')*'|"(?:[^"\\]|\\.)*")\s*(?=,|$)/y;

const ENGINE_KEYS = new Set(['schema_version', 'id', 'type', 'scope', 'sensitivity', 'confidential']);

// Keys that the converter writes itself in a skill file, or that the format refuses there: a header value under
// one of them is listed and not preserved (program §9.2, Every mapping, Header values).
const SKILL_RESERVED = new Set([
  'name',
  'description',
  'metadata',
  'allowed-tools',
  'argument-hint',
  'user-invocable',
  'kind',
]);

const GENERAL_RESERVED = new Set(['kind']);
const KEY_RE = /^[a-z][a-z0-9-]*$/;

const indentOf = (/** @type {string} */ line) => line.match(/^ */)[0].length;

/**
 * Give a map read from a header one more key. The key is defined, never assigned: assigning `__proto__` would change
 * the prototype of the map and leave it without the key, and a key of a header that is lost is in no row of the report.
 */
function setKey(map, key, value) {
  Object.defineProperty(map, key, { value, enumerable: true, writable: true, configurable: true });
}

/**
 * The header between a first line `---` and the next line `---` (or a last line `---` with no newline), and the body
 * after it; the header may be empty. A text without one has no header, and all of it is the body. Each key is a
 * scalar, a block scalar (`|` or `>`, with a chomping and an indentation indicator or not), or a list or a map on the
 * indented lines below it. `skipped` holds every line of the header that gave no value, in the order of the text: a
 * line in column 1 that is no key line of this subset (`naïve: y`, a key with a space), and an indented line of a list
 * or a map that is neither an item nor a key line. The report lists each, so that no line is lost without a word. A
 * byte order mark at the start is no character of the text, as 2.0 reads one (format 3.1, Text).
 * `bodyLine` is the line of the text, counted from 1, where the body starts.
 * @param {string} text
 * @returns {{ hasHeader: boolean, data: Record<string, any>, body: string, bodyLine: number, skipped: string[] }}
 */
export function parseYamlHeader(text) {
  const norm = withoutMark(text).replace(/\r\n/g, '\n');
  if (!norm.startsWith('---\n')) return { hasHeader: false, data: {}, body: norm, bodyLine: 1, skipped: [] };
  // From the newline that ends the first line, so that an empty header (`---` on the next line) is found.
  const endIdx = norm.indexOf('\n---\n', 3);
  const endAtEof = endIdx === -1 && norm.endsWith('\n---') ? norm.length - 4 : endIdx;
  if (endAtEof === -1) return { hasHeader: false, data: {}, body: norm, bodyLine: 1, skipped: [] };

  const rawYaml = norm.slice(4, endAtEof);
  const body = endIdx !== -1 ? norm.slice(endIdx + 5) : '';
  const lines = rawYaml.split('\n');
  /** @type {Record<string, any>} */
  const data = {};
  /** @type {string[]} */
  const skipped = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) {
      i++;
      continue;
    }
    const m = KEY_LINE_RE.exec(line);
    if (!m) {
      skipped.push(line);
      i++;
      continue;
    }
    const key = m[1];
    const rest = m[2].trim();
    if (BLOCK_SCALAR_RE.test(rest)) {
      const block = readBlockScalar(lines, i + 1, rest);
      setKey(data, key, block.value);
      i = block.next;
    } else if (rest !== '') {
      setKey(data, key, parseScalar(rest));
      i++;
    } else {
      const { children, next } = childLines(lines, i + 1);
      i = next;
      if (children.length === 0) setKey(data, key, null);
      else if (children[0].trim().startsWith('- ')) setKey(data, key, parseBlockList(children, skipped));
      else setKey(data, key, parseBlockMap(children, skipped));
    }
  }
  const bodyLine = norm.slice(0, norm.length - body.length).split('\n').length;
  return { hasHeader: true, data, body, bodyLine, skipped };
}

/**
 * The body of a text without the empty lines at its start, and the line of the text where it then starts.
 * @param {{ body: string, bodyLine: number }} hdr @returns {{ text: string, line: number }}
 */
export function bodyOf({ body, bodyLine }) {
  const text = body.replace(/^\n+/, '');
  return { text, line: bodyLine + body.length - text.length };
}

/**
 * A scalar: null (empty, `null`, `~`), true, false, a quoted string (single quotes doubled inside; double quotes
 * read as JSON where they can be), a flow list `[a, b]`, or the text as written.
 */
function parseScalar(raw) {
  const s = raw.trim();
  if (s === '' || s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if ((s.startsWith('"') && s.endsWith('"') && s.length >= 2) || (s.startsWith("'") && s.endsWith("'") && s.length >= 2)) {
    if (s.startsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
    try { return parseStrictJson(s); } catch { return s.slice(1, -1); }
  }
  if (s.startsWith('[') && s.endsWith(']')) return parseFlowList(s.slice(1, -1).trim());
  return s;
}

/**
 * The items of a flow list, cut at its commas, each read as a scalar. As in YAML, a quote opens a quoted item only as
 * its first character, so the apostrophe of `aujourd'hui` is a letter like any other, and a comma inside a quoted item
 * cuts nothing.
 */
function parseFlowList(/** @type {string} */ inner) {
  const items = [];
  let at = 0;
  while (at < inner.length) {
    QUOTED_ITEM_RE.lastIndex = at;
    const comma = inner.indexOf(',', QUOTED_ITEM_RE.test(inner) ? QUOTED_ITEM_RE.lastIndex : at);
    const end = comma === -1 ? inner.length : comma;
    items.push(parseScalar(inner.slice(at, end)));
    at = end + 1;
  }
  return items;
}

/**
 * The indented lines of a block scalar, from `start` to the first line with no indent. Each keeps what it has past the
 * indent its indicator gives, else past the indent of the first; the empty lines at the end are dropped whatever the
 * chomping indicator, since a value of a header is carried on one line. `>` joins the lines by spaces, `|` by newlines.
 */
function readBlockScalar(lines, start, indicator) {
  const block = [];
  let i = start;
  const digit = /[1-9]/.exec(indicator);
  let baseIndent = digit ? Number(digit[0]) : null;
  while (i < lines.length) {
    const l = lines[i];
    if (l.trim() === '') {
      block.push('');
      i++;
      continue;
    }
    const ind = indentOf(l);
    if (ind === 0) break;
    if (baseIndent === null) baseIndent = ind;
    block.push(l.slice(Math.min(baseIndent, ind)));
    i++;
  }
  while (block.length > 0 && block[block.length - 1] === '') block.pop();
  return { value: indicator.startsWith('>') ? block.join(' ').trim() : block.join('\n'), next: i };
}

/** The lines below a key that start with a space, from `start`; empty lines and comments are skipped. */
function childLines(lines, start) {
  const children = [];
  let i = start;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim() || l.trim().startsWith('#')) {
      i++;
      continue;
    }
    if (!l.startsWith(' ')) break;
    children.push(l);
    i++;
  }
  return { children, next: i };
}

/**
 * A block list: each `- ` item a scalar, or a map whose first key is on the item's line and whose other keys are on
 * the more indented lines after it.
 */
function parseBlockList(/** @type {string[]} */ children, /** @type {string[]} */ skipped) {
  const arr = [];
  let ci = 0;
  while (ci < children.length) {
    const cl = children[ci];
    const trimmed = cl.trim();
    if (!trimmed.startsWith('- ')) {
      skipped.push(cl);
      ci++;
      continue;
    }
    const itemVal = trimmed.slice(2).trim();
    const kv = KEY_LINE_RE.exec(itemVal);
    if (!kv) {
      arr.push(parseScalar(itemVal));
      ci++;
      continue;
    }
    const obj = {};
    setKey(obj, kv[1], parseScalar(kv[2]));
    const itemIndent = indentOf(cl);
    ci++;
    while (ci < children.length && indentOf(children[ci]) > itemIndent && !children[ci].trim().startsWith('- ')) {
      const skv = KEY_LINE_RE.exec(children[ci].trim());
      if (skv) setKey(obj, skv[1], parseScalar(skv[2]));
      else skipped.push(children[ci]);
      ci++;
    }
    arr.push(obj);
  }
  return arr;
}

/**
 * A block map: each `key: value` a scalar; a key with nothing after it holds the more indented lines below it, read as
 * a list of scalars when the first is an item, else as a map of scalars.
 */
function parseBlockMap(/** @type {string[]} */ children, /** @type {string[]} */ skipped) {
  const obj = {};
  let ci = 0;
  while (ci < children.length) {
    const cl = children[ci];
    const baseInd = indentOf(cl);
    const kv = KEY_LINE_RE.exec(cl.trim());
    ci++;
    if (!kv) {
      skipped.push(cl);
      continue;
    }
    const sk = kv[1];
    const sr = kv[2].trim();
    if (sr !== '') {
      setKey(obj, sk, parseScalar(sr));
      continue;
    }
    const sub = [];
    while (ci < children.length && indentOf(children[ci]) > baseInd) {
      sub.push(children[ci].trim());
      ci++;
    }
    if (sub.length > 0 && sub[0].startsWith('- ')) {
      for (const x of sub) if (!x.startsWith('- ')) skipped.push(x);
      setKey(obj, sk, sub.filter((x) => x.startsWith('- ')).map((x) => parseScalar(x.slice(2))));
    } else if (sub.length > 0) {
      const subObj = {};
      for (const sl of sub) {
        const sm = KEY_LINE_RE.exec(sl);
        if (sm) setKey(subObj, sm[1], parseScalar(sm[2]));
        else skipped.push(sl);
      }
      setKey(obj, sk, subObj);
    } else {
      setKey(obj, sk, null);
    }
  }
  return obj;
}

/**
 * Each line of a header that gave no value, as a row of `not_carried` of the file read.
 * @param {{ skipped?: string[] }} hdr @param {string} oldPath @param {Array<[string, import('./sentences.mjs').Said]>} notCarried
 */
export function listSkippedLines(hdr, oldPath, notCarried) {
  for (const line of hdr.skipped ?? []) notCarried.push([oldPath, said('reason header line', { line: line.trim() })]);
}

/**
 * A header value listed under `not_carried`, with `<key>: <value>`, by which the listed values of one header are sorted.
 * @param {string} oldPath @param {string} key @param {unknown} raw
 * @returns {[string, import('./sentences.mjs').Said, string]}
 */
function headerValue(oldPath, key, raw) {
  const value = formatNotCarriedVal(raw);
  return [oldPath, said('reason header value', { key, value }), `${key}: ${value}`];
}

/**
 * Sorts each key of a header into used, preserved or listed (program §9.2, Every mapping, Header values). Pushes the
 * listed ones to `notCarried` and returns the preserved ones as [written key, value as one line].
 */
export function classifyHeaderKeys(data, usedKeys, targetKind, oldPath, notCarried) {
  const reserved = targetKind === 'skill' ? SKILL_RESERVED : GENERAL_RESERVED;
  const byWrittenKey = new Map(); // written key -> [{ origKey, val }]
  const listed = [];

  for (const k of Object.keys(data).sort(cmpBytes)) {
    if (usedKeys.has(k)) continue;
    const val = data[k];
    if (ENGINE_KEYS.has(k)) {
      listed.push(headerValue(oldPath, k, val));
      continue;
    }
    const isScalar = typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean';
    if (!isScalar) {
      listed.push(headerValue(oldPath, k, val));
      continue;
    }
    const valOneLine = oneLine(val);
    const wk = KEY_RE.test(k) ? k : k.toLowerCase().replace(/_/g, '-');
    if (
      !KEY_RE.test(wk) ||
      wk.startsWith('base-') ||
      reserved.has(wk) ||
      valOneLine === '' ||
      valOneLine.includes('](') ||
      (targetKind === 'skill' && baseKey(valOneLine) === 'knowhow') ||
      (targetKind !== 'part' && formatHeaderValue(valOneLine) === null)
    ) {
      listed.push(headerValue(oldPath, k, val));
      continue;
    }
    if (!byWrittenKey.has(wk)) byWrittenKey.set(wk, []);
    byWrittenKey.get(wk).push({ origKey: k, val: valOneLine, raw: val });
  }

  const preserved = [];
  for (const [wk, list] of [...byWrittenKey.entries()].sort((a, b) => cmpBytes(a[0], b[0]))) {
    if (list.length > 1) {
      for (const item of list) {
        listed.push(headerValue(oldPath, item.origKey, item.raw));
      }
    } else {
      preserved.push([wk, list[0].val]);
    }
  }
  listed.sort((a, b) => cmpBytes(a[2], b[2]));
  for (const [path, reason] of listed) notCarried.push([path, reason]);
  return preserved;
}
