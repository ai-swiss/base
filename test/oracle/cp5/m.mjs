// The BASE 2.0 reader: the function M of specs/format.md §3.7, the test of maps that are
// no state (§3.1), the two text functions of a tool example (§3.4) and the pages-3 generator
// (§3.9). It follows section 3 and Annex A of that specification and the data tables of the suite.
// Node.js ESM, no dependency. Clause names in comments are those of section 3.

import { getData } from './data.mjs';
import { digestOfFileList, sha256Hex, shortDigest } from './hash.mjs';
import { cmpBytes } from './order.mjs';
import { decodeUtf8 } from './text.mjs';

// ---------------------------------------------------------------------------
// 3.3 Identity: the character classes and the case folding are data of the standard.

const UNASSIGNED = 0;
const W = 1;
const I = 2;

// The tables are read on the first call that needs a character outside ASCII, and kept: a program that reads no
// such character (`base help`, `base version`, a folder written in ASCII) never parses them.
let CLASS = null; // the class of every code point, a Uint8Array of 0x110000 entries
let CASEFOLD = null; // code point -> its case folding

function loadUnicodeTables() {
  const code = { W: 1, I: 2, S: 3, O: 4 };
  const classes = new Uint8Array(0x110000);
  for (const line of getData('chars-16.0.0.txt').split('\n')) {
    const m = /^([0-9A-F]+)\.\.([0-9A-F]+) ([WISO])$/.exec(line);
    if (m) classes.fill(code[m[3]], parseInt(m[1], 16), parseInt(m[2], 16) + 1);
  }
  const folds = new Map();
  for (const line of getData('casefold-16.0.0.txt').split('\n')) {
    if (!/^[0-9A-F]+( [0-9A-F]+)+$/.test(line)) continue;
    const [from, ...to] = line.split(' ').map((h) => parseInt(h, 16));
    folds.set(from, String.fromCodePoint(...to));
  }
  CLASS = classes;
  CASEFOLD = folds;
}

/** The class of a code point (3.3): W, I, S, O, or UNASSIGNED. */
function classOf(cp) {
  if (CLASS === null) loadUnicodeTables();
  return CLASS[cp];
}

const ASCII = /^[\x00-\x7f]*$/;

function casefold(s) {
  let out = '';
  if (CASEFOLD === null) loadUnicodeTables();
  for (const ch of s) out += CASEFOLD.get(ch.codePointAt(0)) ?? ch;
  return out;
}

/** The fold of a string (3.3): what makes two spellings of one name equal. */
export function fold(s) {
  return ASCII.test(s) ? s.toLowerCase() : casefold(s.normalize('NFKC')).normalize('NFKC');
}

/** The key of a string (3.3): its fold, with only the characters of a word kept. */
export function key(s) {
  const f = fold(s);
  if (ASCII.test(f)) return f.replace(/[^0-9a-z]+/g, '');
  let out = '';
  for (const ch of f) if (classOf(ch.codePointAt(0)) === W) out += ch;
  return out;
}

/** The slug of a string (3.3): the runs of word characters of its fold, joined by `-`. */
export function slug(s) {
  const f = fold(s);
  if (ASCII.test(f)) return (f.match(/[0-9a-z]+/g) || []).join('-');
  const runs = [];
  let run = '';
  for (const ch of f) {
    if (classOf(ch.codePointAt(0)) === W) run += ch;
    else if (run) { runs.push(run); run = ''; }
  }
  if (run) runs.push(run);
  return runs.join('-');
}

// ---------------------------------------------------------------------------
// Small tools: blanks, paths, the order of code points, dates, the JSON of a fact. The order of bytes is in
// order.mjs, the digests in hash.mjs and the decoder in text.mjs, shared with the rest of the program.

const trim = (s) => s.replace(/^[ \t]+|[ \t]+$/g, '');
const BLANK = /^[ \t]*$/;
const parentOf = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const joinPath = (dir, name) => (dir === '' ? name : `${dir}/${name}`);
const inside = (path, dir) => dir === '' || path === dir || path.startsWith(`${dir}/`);

/** The order of code points, for strings that may hold a lone surrogate (3.1, case 5). */
function cmpCodePoints(a, b) {
  const x = Array.from(a);
  const y = Array.from(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const d = x[i].codePointAt(0) - y[i].codePointAt(0);
    if (d) return d;
  }
  return x.length - y.length;
}

const smallest = (list, cmp) => list.reduce((m, p) => (cmp(p, m) < 0 ? p : m));

function jsonString(s) {
  if (!/["\\\x00-\x1f]/.test(s)) return `"${s}"`;
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x22) out += '\\"';
    else if (c === 0x5c) out += '\\\\';
    else if (c === 0x08) out += '\\b';
    else if (c === 0x09) out += '\\t';
    else if (c === 0x0a) out += '\\n';
    else if (c === 0x0c) out += '\\f';
    else if (c === 0x0d) out += '\\r';
    else if (c < 0x20) out += `\\u00${c.toString(16).padStart(2, '0')}`;
    else out += s[i];
  }
  return `${out}"`;
}

function fact(...members) {
  return `[${members.map((m) => (m === null ? 'null' : typeof m === 'number' ? String(m) : jsonString(m))).join(',')}]`;
}

// Dates: days of the proleptic Gregorian calendar, counted from 1970-01-01.
function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  const s = z + 719468;
  const era = Math.floor(s / 146097);
  const doe = s - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

const FIRST_DAY = BigInt(daysFromCivil(1, 1, 1));
const LAST_DAY = BigInt(daysFromCivil(9999, 12, 31));

/** A date of the format (3.4, the row of `Due:`), as its day number, or null. */
function parseDate(s) {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1 || mo < 1 || mo > 12 || d < 1) return null;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const length = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return d > length ? null : BigInt(daysFromCivil(y, mo, d));
}

const WHOLE = /^-?[0-9]+$/;

// ---------------------------------------------------------------------------
// 3.1 Maps that are no state.

function hasLoneSurrogate(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) i++;
      else return true;
    } else if (c >= 0xdc00 && c <= 0xdfff) return true;
  }
  return false;
}

const hasDotName = (path) => path.split('/').some((s) => s.startsWith('.'));

/** The path that 3.1 names for a map that is no state, or null for a state. */
export function noState(files, other, dots) {
  const all = [...files, ...other, ...dots];
  const lone = all.filter(hasLoneSurrogate);
  if (lone.length) return smallest(lone, cmpCodePoints);
  const emptySegment = all.filter((p) => p.split('/').includes(''));
  if (emptySegment.length) return smallest(emptySegment, cmpBytes);
  const noDot = dots.filter((p) => !hasDotName(p));
  if (noDot.length) return smallest(noDot, cmpBytes);
  const f = files.filter((p) => !hasDotName(p));
  const x = other.filter((p) => !hasDotName(p));
  const inX = new Set(x);
  const both = f.filter((p) => inX.has(p));
  if (both.length) return smallest(both, cmpBytes);
  const folders = new Set();
  for (const p of [...f, ...x]) for (let d = parentOf(p); d !== '' && !folders.has(d); d = parentOf(d)) folders.add(d);
  const fileAndFolder = [...f, ...x].filter((p) => folders.has(p));
  if (fileAndFolder.length) return smallest(fileAndFolder, cmpBytes);
  return null;
}

// ---------------------------------------------------------------------------
// 3.4 An example of a tool: the two points that are functions of a text.

/** Whether a value fits the type of an input (point 1). */
export function fits(type, value) {
  if (type === 'whole number') return WHOLE.test(value);
  if (type === 'number') return /^-?[0-9]+(\.[0-9]+)?$/.test(value);
  if (type === 'yes or no') return value === 'yes' || value === 'no';
  if (type === 'date') return parseDate(value) !== null;
  if (type === 'text') return true;
  if (type.startsWith('one of ') && type.length > 7) return type.slice(7).split(',').map(trim).includes(value);
  return false;
}

/** The cell form (2b) of what a tool wrote, or null where there is no result. */
export function cellForm(bytes) {
  const text = decodeUtf8(bytes);
  if (text === null) return null;
  return trim(text.replace(/\r\n|\n|\r/g, ' '));
}

/**
 * The name and the type of the value of an `Input:` line, or null where the value is outside its grammar (3.4, The
 * grammar of each value). The name is everything before the last comma and space that a type follows up to the end
 * of the value: in `size, one of small, large` the type is `one of small, large`, in `a, b, text` the name is `a, b`.
 * Every reader of an `Input:` line cuts it here, so that `check`, `run`, `test` and the server agree.
 */
export function cutInput(value) {
  const m = INPUT.exec(value);
  return m ? { name: m[1], type: m[2] } : null;
}

// ---------------------------------------------------------------------------
// 3.4 The forms of lines and values.

const TOKENS = ['BASE', 'Adopts', 'Mounts', 'Ignore', 'Meta', 'Applies to', 'Replaces', 'Due', 'Use when', 'Names',
  'Table', 'Ranges', 'Decides', 'Record', 'Script', 'Connector', 'Input', 'Effect'];
const FLAG = 'May be replaced';
const ONE_LINE = new Set(['BASE', FLAG, 'Use when', 'Table', 'Ranges', 'Decides', 'Record', 'Script', 'Connector', 'Effect']);

const PLACE = {
  head: new Set(['BASE', 'Adopts', 'Mounts', 'Meta']),
  rootHead: new Set(['BASE', 'Adopts', 'Mounts', 'Meta', 'Ignore']),
  rule: new Set(['Meta', 'Applies to', 'Replaces', FLAG, 'Due']),
  item: new Set(['Meta', 'Due', 'Use when', 'Names']),
  skill: new Set(['Meta', 'Due', 'Names']),
  passage: new Set(['Meta', 'Due', 'Table', 'Ranges', 'Decides', 'Record']),
  tool: new Set(['Meta', 'Script', 'Connector', 'Input', 'Effect']),
};

// Tokens out of place: the keys tested in each place.
const KEYS_INSTRUCTION = new Set(['base', 'adopts', 'mounts', 'ignore', 'appliesto', 'replaces', 'usewhen', 'maybereplaced', 'meta']);
const KEYS_TOOL = new Set([...KEYS_INSTRUCTION, 'script', 'connector', 'input', 'effect']);
const KEYS_INFORMATION = new Set(['table', 'ranges', 'decides', 'record', 'due', 'meta']);
const KEYS_INFORMATION_RUN = new Set([...KEYS_INFORMATION, 'script', 'connector']);

const SECTIONS = { Rules: 'rule', 'Ways of working': 'way', 'Know-how': 'know-how' };
const SECTION_SLUG = { rule: 'rules', way: 'ways-of-working', 'know-how': 'know-how' };

const VIEW_MARK = Buffer.from('<!-- BASE view ');
const FENCE_OPEN = /^ {0,3}(?:(`{3,})[^`]*|(~{3,}).*)$/s;
const COMMENT_OPEN = /^ {0,3}<!--/;
const HEADING = /^(#{1,6})(?:[ \t](.*))?$/s;
const HEADING_FORM = /^#{1,6}(?:[ \t]|$)/;
const HEADING_LIKE_INFORMATION = /^ {1,3}#{1,6}(?:[ \t]|$)/;
const UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/;
const REFERENCE_DEFINITION = /^ {0,3}\[[^\]]+\]:/;
const LINK_TAIL = /(?:<([^<>]*)>|([^ \t()<>]+))(?:[ \t]+"[^"]*")?[ \t]*\)/y;
const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const FIELD = new RegExp(`^(${TOKENS.join('|')}):([ \\t]+)(.*)$`, 's');
const FLAG_LINE = /^May be replaced\.[ \t]*$/;
const TOKEN_IN_HEADING = new RegExp(`(?:^|[ \\t])(?:(?:${TOKENS.join('|')}):|May be replaced\\.)`);
const HEADER_KEY = '[a-z][a-z0-9-]*';
const HEADER_LINE = new RegExp(`^(${HEADER_KEY}): (.*)$`, 's');
const HEADER_LINE_UNDER = new RegExp(`^  (${HEADER_KEY}): (.*)$`, 's');
const PLAIN_FIRST_REFUSED = new Set(' \t"\'[]{}>|*&!%@#,-?`');

/** Whether the bytes of a file start with the mark of a view (3.9): such a file is a page the program wrote. */
export const isView = (bytes) => bytes.length >= 15 && bytes.subarray(0, 15).equals(VIEW_MARK);

function cutLines(text) {
  if (text === '') return [];
  const lines = text.split(/\r\n|\n|\r/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** A field line (3.4, Field lines): its token, its value and where the value starts. */
function parseField(line) {
  if (FLAG_LINE.test(line)) return { token: FLAG, value: '', at: 0 };
  const m = FIELD.exec(line);
  if (!m) return null;
  const value = m[3].replace(/[ \t]+$/, '');
  return value === '' ? null : { token: m[1], value, at: m[1].length + 1 + m[2].length };
}

/** The title of a heading line, from the text after its number signs. */
function titleOf(rest) {
  let title = trim(rest);
  const run = /#+$/.exec(title);
  if (run && (run.index === 0 || title[run.index - 1] === ' ' || title[run.index - 1] === '\t')) title = title.slice(0, run.index);
  return trim(title);
}

/** The title of a heading line (`### Tone` gives `Tone`), or null where the line is no heading. */
export function headingTitle(line) {
  const heading = HEADING.exec(line);
  return heading ? titleOf(heading[2] || '') : null;
}

/** The heading-like test of an instruction file (E204). */
function isHeadingLike(line) {
  const n = line.length;
  const ws = (c) => c === ' ' || c === '\t';
  let i = 0;
  const skip = () => { while (i < n && ws(line[i])) i++; };
  skip();
  for (;;) {
    if (line[i] === '>') { i++; skip(); continue; }
    if ((line[i] === '-' || line[i] === '*' || line[i] === '+') && ws(line[i + 1])) { i++; skip(); continue; }
    let j = i;
    while (j < n && line[j] >= '0' && line[j] <= '9') j++;
    if (j > i && (line[j] === '.' || line[j] === ')') && ws(line[j + 1])) { i = j + 1; skip(); continue; }
    break;
  }
  if (i >= n) return false;
  const first = String.fromCodePoint(line.codePointAt(i));
  if (!first.normalize('NFKC').startsWith('#') || HEADING_FORM.test(line)) return false;
  const j = i + first.length;
  if (j < n) {
    const next = String.fromCodePoint(line.codePointAt(j));
    if (!ws(next) && !next.normalize('NFKC').startsWith('#')) return false;
  }
  return true;
}

const isAsciiPunctuation = (c) => (c >= 0x21 && c <= 0x2f) || (c >= 0x3a && c <= 0x40) || (c >= 0x5b && c <= 0x60) || (c >= 0x7b && c <= 0x7e);

/** A destination with its percent escapes read, or null where that is E208. */
function percentDecode(s) {
  let text = s;
  if (s.includes('%')) {
    const bytes = [];
    for (let i = 0; i < s.length;) {
      if (s[i] === '%' && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) {
        bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
        i += 3;
      } else {
        const ch = String.fromCodePoint(s.codePointAt(i));
        for (const b of Buffer.from(ch, 'utf8')) bytes.push(b);
        i += ch.length;
      }
    }
    text = decodeUtf8(Uint8Array.from(bytes));
    if (text === null) return null;
  }
  return text === '' || text.normalize('NFC') !== text ? null : text;
}

/**
 * The inline scan of a live line that is no heading: its escapes, code spans and links,
 * in the order met. A `](` that no well-formed destination follows is a `bad` token.
 */
function inlineScan(line) {
  const tokens = [];
  const n = line.length;
  let i = 0;
  while (i < n) {
    const c = line.charCodeAt(i);
    if (c === 0x5c && i + 1 < n && isAsciiPunctuation(line.charCodeAt(i + 1))) {
      tokens.push({ type: 'escape', at: i });
      i += 2;
    } else if (c === 0x60) {
      let j = i;
      while (j < n && line.charCodeAt(j) === 0x60) j++;
      const length = j - i;
      let close = -1;
      for (let k = j; k < n;) {
        if (line.charCodeAt(k) !== 0x60) { k++; continue; }
        let e = k;
        while (e < n && line.charCodeAt(e) === 0x60) e++;
        if (e - k === length) { close = k; break; }
        k = e;
      }
      if (close < 0) i = j;
      else {
        tokens.push({ type: 'span', at: i, from: j, to: close, end: close + length });
        i = close + length;
      }
    } else if (c === 0x5d && line.charCodeAt(i + 1) === 0x28) {
      LINK_TAIL.lastIndex = i + 2;
      const m = LINK_TAIL.exec(line);
      const from = m && (m[1] !== undefined ? i + 3 : i + 2);
      const written = m && (m[1] !== undefined ? m[1] : m[2]);
      const text = m && percentDecode(written);
      if (text == null) {
        tokens.push({ type: 'bad', at: i });
        i += 2;
      } else {
        tokens.push({ type: 'link', at: i, from, to: from + written.length, text, end: LINK_TAIL.lastIndex });
        i = LINK_TAIL.lastIndex;
      }
    } else i++;
  }
  return tokens;
}

// The grammar of each value: null where the value passes, otherwise the code.
function baseValue(v) {
  const m = /^([0-9]+\.[0-9]+)\.(?: Views: ([a-z0-9-]+(?:, [a-z0-9-]+)*)\.)?$/.exec(v);
  if (!m) return 'E222';
  if (m[1] !== '2.0') return 'E234';
  return m[2] === undefined || m[2] === 'pages-3' ? null : 'E222';
}

const PINNED = /^[^ \t]+ sha256:[0-9a-f]{64}$/;
const IGNORE = /^(?:[^/.][^/]*|(?:\/[^/.][^/]*)+)$/s;
const META = new RegExp(`^(${HEADER_KEY}):[ \\t]+([^ \\t].*)$`, 's');
const EFFECT = new RegExp(`^${HEADER_KEY}(?:\\.${HEADER_KEY})+(?: \\((?:read|attest|local|local, idempotent|local, reversible|`
  + 'local, idempotent, reversible|idempotent|idempotent, reversible|reversible)\\))?:[ \\t]+[^ \\t].*$', 's');
const INPUT = /^(.+), (whole number|number|yes or no|date|text|one of .+)$/s;

const ignoreValue = (v) => IGNORE.test(v) && v !== 'AGENTS.md' && v !== '/AGENTS.md';

function dueValue(v) {
  const m = /^(.{10})(?: .+)?$/s.exec(v);
  return m !== null && parseDate(m[1]) !== null;
}

function metaValue(v) {
  const m = META.exec(v);
  return m && !m[1].startsWith('base-') ? { key: m[1], value: m[2] } : null;
}

/** The value of a header line (3.4, a skill file, steps 2 and 3), unquoted; null outside the subset. */
function headerValue(v) {
  if (v.startsWith('"')) {
    const m = /^"((?:[^"\\]|\\"|\\\\)*)"$/s.exec(v);
    return m ? m[1].replace(/\\(["\\])/g, '$1') : null;
  }
  if (v === '' || PLAIN_FIRST_REFUSED.has(v[0])) return null;
  return v.includes(': ') || v.includes(' #') || /[: \t]$/.test(v) ? null : v;
}

/** The cells of a table row (3.4, A table), or null where the line is no row. */
function cutRow(line) {
  const t = trim(line);
  const n = t.length;
  if (n < 2 || t[0] !== '|' || t[n - 1] !== '|' || t[n - 2] === '\\') return null;
  const cells = [];
  let from = 1;
  for (let k = 1; k < n; k++) {
    if (t[k] !== '|' || t[k - 1] === '\\') continue;
    cells.push(trim(t.slice(from, k).replace(/\\\|/g, '|')));
    from = k + 1;
  }
  return cells;
}

const UNIT_SUFFIX = /^( ?[A-Za-z%$\xA3\xA5\xB0\xB5\u03BC\u2030\u20AC]+(?:\/[A-Za-z%$\xA3\xA5\xB0\xB5\u03BC\u2030\u20AC]+)*)?$/;
const NUM_END = /^(-?)([0-9]+)(?:\.([0-9]+))?(.*)$/s;

/** A numeric end of a range column (`number [ unit ]`), or null. */
function parseNumEnd(s) {
  const m = NUM_END.exec(s);
  if (!m || !UNIT_SUFFIX.test(m[4])) return null;
  const frac = m[3] || '';
  return { neg: m[1] === '-', intStr: m[2], fracStr: frac, scale: frac.length, unit: m[4] };
}

function scaleNumEnd(end, targetScale) {
  const mag = BigInt(end.intStr + end.fracStr.padEnd(targetScale, '0'));
  return mag === 0n ? 0n : (end.neg ? -mag : mag);
}

function formatScaled(val, scale) {
  if (val === 0n) return '0';
  if (scale === 0) return val.toString();
  const neg = val < 0n ? '-' : '';
  const absStr = (val < 0n ? -val : val).toString().padStart(scale + 1, '0');
  const intPart = absStr.slice(0, absStr.length - scale);
  const fracPart = absStr.slice(absStr.length - scale).replace(/0+$/, '');
  return fracPart === '' ? `${neg}${intPart}` : `${neg}${intPart}.${fracPart}`;
}

/** A cell of a range column: `*`, `else` or a value with its two ends; null where it is none. */
export function rangeCell(cell) {
  if (cell === '*') return { any: true };
  if (cell === 'else') return { rest: true };
  const singleDay = parseDate(cell);
  if (singleDay !== null) return { kind: 'date', unit: '', scale: 0, low: singleDay, high: singleDay };
  const singleNum = parseNumEnd(cell);
  if (singleNum) return { kind: 'number', unit: singleNum.unit, scale: singleNum.scale, lowEnd: singleNum, highEnd: singleNum };
  const cut = cell.indexOf('..');
  if (cut < 0) return null;
  const a = cell.slice(0, cut);
  const b = cell.slice(cut + 2);
  if (a === '' && b === '') return null;
  const lowDay = a === '' ? undefined : parseDate(a);
  const highDay = b === '' ? undefined : parseDate(b);
  if (lowDay !== null && highDay !== null && (lowDay !== undefined || highDay !== undefined)) {
    if (lowDay !== undefined && highDay !== undefined && lowDay > highDay) return null;
    return { kind: 'date', unit: '', scale: 0, low: lowDay ?? null, high: highDay ?? null };
  }
  if (a !== '' && (b === '' || (b !== '' && UNIT_SUFFIX.test(b)))) {
    const lowNum = parseNumEnd(a);
    if (!lowNum) return null;
    if (b !== '' && lowNum.unit !== '' && lowNum.unit !== b) return null;
    return { kind: 'number', unit: b !== '' ? b : lowNum.unit, scale: lowNum.scale, lowEnd: lowNum, highEnd: null };
  }
  if (a === '') {
    const highNum = parseNumEnd(b);
    if (!highNum) return null;
    return { kind: 'number', unit: highNum.unit, scale: highNum.scale, lowEnd: null, highEnd: highNum };
  }
  const lowNum = parseNumEnd(a);
  const highNum = parseNumEnd(b);
  if (!lowNum || !highNum) return null;
  if (lowNum.unit !== '' && lowNum.unit !== highNum.unit) return null;
  const cellScale = Math.max(lowNum.scale, highNum.scale);
  if (scaleNumEnd(lowNum, cellScale) > scaleNumEnd(highNum, cellScale)) return null;
  return { kind: 'number', unit: highNum.unit, scale: cellScale, lowEnd: lowNum, highEnd: highNum };
}

function materializeRangeCell(raw, scale) {
  const c = rangeCell(raw);
  if (!c || c.any || c.rest || c.kind === 'date') return c;
  return {
    kind: 'number',
    low: c.lowEnd ? scaleNumEnd(c.lowEnd, scale) : null,
    high: c.highEnd ? scaleNumEnd(c.highEnd, scale) : null,
  };
}

const cmpBig = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// A binary search holds only on a list sorted by the comparator it is given, so the comparator is no default: strings
// are sorted and searched with cmpBytes, whose order differs from that of `<` (UTF-16 code units) for the characters
// from U+E000 to U+FFFF beside supplementary ones.

/** The first index of `sorted` (sorted by `cmp`) whose element is not before `value`. */
function lowerBound(sorted, value, cmp) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cmp(sorted[mid], value) < 0) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** The first index of `sorted` (sorted by `cmp`) whose element is after `value`. */
function upperBound(sorted, value, cmp) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cmp(sorted[mid], value) <= 0) lo = mid + 1; else hi = mid;
  }
  return lo;
}

const LIMIT_OF_COMBINATIONS = 100000;
const ANY = 0;
const REST = 1;
const VALUE = 2;

/**
 * The decision check of a table (3.4, an information file, step 4 (e), and The witness of a
 * decision table). Each key column is turned into its ordered test points and, for each row,
 * the run of test points its cell answers; the combinations are then walked in their order.
 */
function decide(rows, columns) {
  const cols = [];
  let combinations = 1;
  for (const column of columns) {
    const col = column.range ? rangeColumn(rows, column) : valueColumn(rows, column);
    combinations *= col.points;
    if (combinations > LIMIT_OF_COMBINATIONS) return { tooMany: true };
    cols.push(col);
  }
  const last = cols.length - 1;
  const combination = new Array(cols.length).fill(0);
  const written = () => cols.map((col, i) => col.write(combination[i])).join(', ');
  const found = { none: null, several: null };
  const done = () => found.none !== null && found.several !== null;

  const lastColumn = (col, candidates) => {
    const n = col.points;
    const first = new Int32Array(n).fill(-1);
    const second = new Int32Array(n).fill(-1);
    const next = new Int32Array(n + 1);
    for (let p = 0; p <= n; p++) next[p] = p;
    const open = (p) => {
      while (next[p] !== p) { next[p] = next[next[p]]; p = next[p]; }
      return p;
    };
    const any = [];
    const rest = [];
    for (const r of candidates) {
      if (col.type[r] === ANY) { if (any.length < 2) any.push(r); }
      else if (col.type[r] === REST) { if (rest.length < 2) rest.push(r); }
      else {
        for (let p = open(col.low[r]); p <= col.high[r]; p = open(p + 1)) {
          if (first[p] < 0) first[p] = r;
          else { second[p] = r; next[p] = p + 1; }
        }
      }
    }
    for (let p = 0; p < n && !done(); p++) {
      const answering = [first[p], second[p], ...any, ...(col.restAnswers[p] ? rest : [])].filter((r) => r >= 0).sort((a, b) => a - b);
      combination[last] = p;
      if (answering.length === 0 && found.none === null) found.none = written();
      if (answering.length > 1 && found.several === null) {
        found.several = `${written()} (lines ${rows[answering[0]].line}, ${rows[answering[1]].line})`;
      }
    }
  };

  const walk = (c, candidates) => {
    const col = cols[c];
    if (c === last) { lastColumn(col, candidates); return; }
    const answered = new Array(col.points);
    const any = [];
    const rest = [];
    for (const r of candidates) {
      if (col.type[r] === ANY) any.push(r);
      else if (col.type[r] === REST) rest.push(r);
      else for (let p = col.low[r]; p <= col.high[r]; p++) (answered[p] ||= []).push(r);
    }
    for (let p = 0; p < col.points && !done(); p++) {
      combination[c] = p;
      const lists = [answered[p] || [], any, col.restAnswers[p] ? rest : []].filter((l) => l.length);
      if (lists.length === 0) {
        if (found.none === null) { combination.fill(0, c + 1); found.none = written(); }
      } else walk(c + 1, lists.length === 1 ? lists[0] : lists.flat().sort((a, b) => a - b));
    }
  };

  walk(0, rows.map((_, r) => r));
  return found;
}

function valueColumn(rows, column) {
  const values = [...new Set(rows.map((row) => row.cells[column.index]).filter((cell) => cell !== '*' && cell !== 'else'))].sort(cmpBytes);
  const at = new Map(values.map((v, p) => [v, p]));
  const points = values.length + 1;
  const type = new Uint8Array(rows.length);
  const low = new Int32Array(rows.length);
  const restAnswers = new Uint8Array(points);
  restAnswers[points - 1] = 1;
  rows.forEach((row, r) => {
    const cell = row.cells[column.index];
    if (cell === '*') type[r] = ANY;
    else if (cell === 'else') type[r] = REST;
    else { type[r] = VALUE; low[r] = at.get(cell); }
  });
  return { points, type, low, high: low, restAnswers, write: (p) => (p < values.length ? values[p] : 'else') };
}

function rangeColumn(rows, column) {
  const scale = column.scale || 0;
  const unit = column.unit || '';
  const cells = rows.map((row) => materializeRangeCell(row.cells[column.index], scale));
  const dates = column.kind === 'date';
  const ends = new Set();
  for (const cell of cells) {
    if (cell.low != null) ends.add(cell.low);
    if (cell.high != null) ends.add(cell.high);
  }
  const all = new Set();
  for (const e of ends) for (const p of [e - 1n, e, e + 1n]) if (!dates || (p >= FIRST_DAY && p <= LAST_DAY)) all.add(p);
  const sorted = all.size ? [...all].sort(cmpBig) : [0n];
  const points = sorted.length;
  const type = new Uint8Array(rows.length);
  const low = new Int32Array(rows.length);
  const high = new Int32Array(rows.length);
  const covered = new Int32Array(points + 1);
  cells.forEach((cell, r) => {
    if (cell.any) type[r] = ANY;
    else if (cell.rest) type[r] = REST;
    else {
      type[r] = VALUE;
      low[r] = cell.low === null ? 0 : lowerBound(sorted, cell.low, cmpBig);
      high[r] = cell.high === null ? points - 1 : upperBound(sorted, cell.high, cmpBig) - 1;
      covered[low[r]]++;
      covered[high[r] + 1]--;
    }
  });
  const restAnswers = new Uint8Array(points);
  for (let p = 0, depth = 0; p < points; p++) {
    depth += covered[p];
    restAnswers[p] = depth === 0 ? 1 : 0;
  }
  return {
    points, type, low, high, restAnswers,
    write: (p) => (dates ? civilFromDays(Number(sorted[p])) : `${formatScaled(sorted[p], scale)}${unit}`),
  };
}

/** The one row that answers the values of a row address (3.5, step 7), or null. */
export function answeringRow(table, values) {
  if (values.length !== table.keys.length) return null;
  const tests = [];
  for (let k = 0; k < values.length; k++) {
    const column = table.keys[k];
    const cellsOf = table.rows.map((row) => row.cells[column.index]);
    let answers;
    if (column.range) {
      const numEnd = parseNumEnd(values[k]);
      const day = numEnd === null ? parseDate(values[k]) : null;
      const kind = column.kind ?? null;
      if (numEnd === null && day === null) return null;
      if (kind === 'date' && day === null) return null;
      if (kind === 'number' && (numEnd === null || numEnd.unit !== column.unit || numEnd.scale > column.scale)) return null;
      const effScale = kind === 'number' ? column.scale : (numEnd ? numEnd.scale : 0);
      const v = day !== null ? day : scaleNumEnd(numEnd, effScale);
      const cells = cellsOf.map((raw) => materializeRangeCell(raw, effScale));
      answers = cells.map((c) => (c.any ? ANY : c.rest ? REST : (c.low === null || c.low <= v) && (c.high === null || v <= c.high)));
    } else {
      answers = cellsOf.map((cell) => (cell === '*' ? ANY : cell === 'else' ? REST : cell === values[k]));
    }
    tests.push({ answers, rest: !answers.includes(true) });
  }
  let found = null;
  for (let r = 0; r < table.rows.length; r++) {
    if (!tests.every((t) => t.answers[r] === true || t.answers[r] === ANY || (t.answers[r] === REST && t.rest))) continue;
    if (found !== null) return null;
    found = table.rows[r];
  }
  return found;
}

// Would-be links (3.4): the four forms, each tried at a starting point.
const WOULD_BE_A = /\][ \t]*\(<?([^ \t()<>]+)/y;
const WOULD_BE_B = /[\])]\[([^\]]+)\]/y;
const WOULD_BE_C = /\]\{([^{}]+)\}/y;
const WOULD_BE_D = /<([^ \t<>]+)>/y;

function formsAt(text, i, out, onlyA = false) {
  const c = text[i];
  const tryForm = (re, kind) => {
    re.lastIndex = i;
    const m = re.exec(text);
    if (m && (re !== WOULD_BE_D || m[1].includes('/') || m[1].includes('#'))) out.push({ kind, text: m[1] });
  };
  if (c === ']') {
    tryForm(WOULD_BE_A, 'reference');
    if (!onlyA) { tryForm(WOULD_BE_B, 'label'); tryForm(WOULD_BE_C, 'reference'); }
  } else if (onlyA) return;
  else if (c === ')') tryForm(WOULD_BE_B, 'label');
  else if (c === '<') tryForm(WOULD_BE_D, 'reference');
}

function formsEverywhere(text, out) {
  for (let i = 0; i < text.length; i++) formsAt(text, i, out);
}

/** The would-be destinations of a line of an instruction file (3.4, Would-be links, steps 2 to 4). */
function wouldBeDestinations(line, everyPosition) {
  const out = [];
  if (everyPosition) { formsEverywhere(line, out); return out; }
  let at = 0;
  const upTo = (end) => { for (; at < end; at++) formsAt(line, at, out); };
  for (const token of inlineScan(line)) {
    upTo(token.at);
    if (token.type === 'escape') {
      if (line[token.at + 1] === ']') formsAt(line, token.at + 1, out, true);
      at = token.at + 2;
    } else if (token.type === 'span') {
      const content = line.slice(token.from, token.to);
      formsEverywhere(content, out);
      const trimmed = content.replace(/^ +| +$/g, '');
      if (trimmed.includes('#') && !/[ \t]/.test(trimmed)) out.push({ kind: 'reference', text: trimmed });
      at = token.end;
    } else if (token.type === 'link') {
      const close = token.end - 1;
      WOULD_BE_B.lastIndex = close;
      const m = WOULD_BE_B.exec(line);
      if (m) {
        const after = WOULD_BE_B.lastIndex;
        LINK_TAIL.lastIndex = after + 1;
        if (!(line[after] === '(' && LINK_TAIL.test(line))) out.push({ kind: 'label', text: m[1] });
      }
      at = token.end;
    } else at = token.at + 2;
  }
  upTo(line.length);
  return out;
}

// ---------------------------------------------------------------------------
// The reader.

const LINK_LABEL = (from, to) => {
  if (from !== 'way' && from !== 'know-how') return 'mentions';
  if (to === 'know-how') return 'follows';
  if (to === 'way') return 'hands-to';
  return to === 'part' || to === 'rule' ? 'mentions' : 'cites';
};
const USED_KINDS = new Set(['information', 'passage', 'table', 'record', 'row', 'tool']);
const SCOPE_KINDS = new Set(['part', 'way', 'know-how', 'information', 'passage', 'table', 'record', 'tool']);
const RESERVED_NAMES = new Set(['AGENTS.md', 'SKILL.md', 'examples.md', 'INDEX.md']);
const NEAR_STEMS = new Set(['agent', 'skill', 'example', 'index']);

class Reader {
  /** @param {Map<string, Buffer>} files @param {string[]} other @param {string[]} dots */
  constructor(files, other, dots) {
    this.given = { files, other, dots };
    this.findings = new Map();
    this.failed = false;
    this.structural = [];
    this.delivery = [];
    this.valid = false;
  }

  // -- findings

  add(code, place, argument = '') {
    this.findings.set(`${code}\n${place}\n${argument}`, fact('finding', code, place, argument));
    if (code[0] === 'E') this.failed = true;
  }

  at(code, f, index, argument = '') {
    this.add(code, `${f.path}:${index + 1}`, argument);
  }

  // -- the facts

  read() {
    this.stage0();
    const stages = [() => this.stage1(), () => this.stage2(), () => this.stage3(), () => { this.structure(); this.stage4(); }];
    let stage = 0;
    for (const run of stages) {
      stage++;
      run();
      if (this.failed) return this.facts(stage);
    }
    this.valid = true;
    return this.facts(4);
  }

  facts(stage) {
    const lines = new Set([fact('base', '2.0', '16.0.0')]);
    for (const f of this.files.values()) lines.add(fact('file', f.path, f.cls, f.bytes.length, `sha256:${f.digest}`));
    for (const line of this.findings.values()) lines.add(line);
    if (stage === 4) for (const line of this.structural) lines.add(line);
    if (this.valid) for (const line of this.delivery) lines.add(line);
    lines.add(fact('state', this.valid ? 'valid' : 'invalid', stage));
    return `${[...lines].sort(cmpBytes).join('\n')}\n`;
  }

  // -- stage 0: what is ignored (3.1)

  stage0() {
    const { files, other } = this.given;
    const ignored = createStage0IgnoreFilter((path) => files.get(path));

    this.files = new Map();
    for (const [path, bytes] of files) {
      if (ignored(path)) continue;
      const name = path.slice(path.lastIndexOf('/') + 1);
      const md = name.endsWith('.md');
      const cls = !md ? 'information' : isView(bytes) ? 'view'
        : name === 'AGENTS.md' ? 'face' : name === 'SKILL.md' ? 'skill' : name === 'examples.md' ? 'examples' : 'information';
      this.files.set(path, { path, bytes, name, dir: parentOf(path), md, cls, digest: sha256Hex(bytes) });
    }
    this.other = other.filter((path) => !ignored(path));
    this.folders = new Set();
    for (const path of [...this.files.keys(), ...this.other]) {
      for (let d = parentOf(path); d !== '' && !this.folders.has(d); d = parentOf(d)) this.folders.add(d);
    }
  }

  /** A face read at stage 0: null where it gives nothing, otherwise its patterns and whether it is declared. */
  faceAtStage0(bytes, isRoot) {
    if (isView(bytes)) return null;
    const text = decodeUtf8(bytes);
    if (text === null) return null;
    const f = { path: '', lines: cutLines(text) };
    this.lex(f, 0, { comments: false, instruction: true, scan: false }, () => {});
    const title = this.titleOfFace(f);
    if (title.failed) return null;
    const { fields } = this.takeBlock(f, title.index + 1, isRoot ? PLACE.rootHead : PLACE.head);
    const base = fields.find((fl) => fl.token === 'BASE');
    return {
      declared: Boolean(base) && baseValue(base.value) === null,
      patterns: fields.filter((fl) => fl.token === 'Ignore' && ignoreValue(fl.value)).map((fl) => fl.value),
    };
  }

  // -- stage 1: names and bytes (3.1)

  stage1() {
    for (const path of this.other) this.add('E101', path);
    this.checkNames();
    for (const f of this.files.values()) {
      if (!f.md || f.cls === 'view') {
        if (f.cls === 'view' && (f.name === 'AGENTS.md' || f.name === 'SKILL.md' || f.name === 'examples.md')) this.add('E112', f.path);
        continue;
      }
      const text = decodeUtf8(f.bytes);
      if (text === null) { this.add('E107', f.path); continue; }
      if (text.normalize('NFC') !== text) this.add('E109', f.path);
      this.checkCharacters(f, text);
      f.lines = cutLines(text);
      if (f.lines.length && f.lines[0].startsWith('<!--') && key(f.lines[0]).startsWith('baseview')) this.add('E114', f.path);
    }
  }

  checkNames() {
    const seen = new Set();
    const children = new Map();
    for (const path of [...this.files.keys(), ...this.other]) {
      let cut = -1;
      for (;;) {
        const from = cut + 1;
        cut = path.indexOf('/', from);
        const place = cut < 0 ? path : path.slice(0, cut);
        if (!seen.has(place)) {
          seen.add(place);
          const name = place.slice(from);
          const folder = from === 0 ? '' : place.slice(0, from - 1);
          this.checkName(name, place);
          let names = children.get(folder);
          if (!names) children.set(folder, names = new Map());
          const folded = fold(name);
          if (!names.has(folded)) names.set(folded, []);
          names.get(folded).push(name);
        }
        if (cut < 0) break;
      }
    }
    for (const [folder, names] of children) {
      for (const group of names.values()) if (group.length > 1) this.add('E104', joinPath(folder, smallest(group, cmpBytes)));
    }
  }

  checkName(name, place) {
    if (name.normalize('NFC') !== name) this.add('E102', place);
    for (const ch of name) {
      const cp = ch.codePointAt(0);
      if (classOf(cp) === I || classOf(cp) === UNASSIGNED || cp === 0xfffd || ch === '\\' || ch === '#') { this.add('E103', place); break; }
    }
    if (!RESERVED_NAMES.has(name)) {
      const k = key(name);
      if (k.endsWith('md') && NEAR_STEMS.has(k.slice(0, -2).replace(/s$/, ''))) this.add('E105', place);
    }
    if (!name.endsWith('.md') && fold(name).endsWith('.md')) this.add('E106', place);
  }

  /** E111: the first refused character of a text. */
  checkCharacters(f, text) {
    if (/^[\t\n\r\x20-\x7e]*$/.test(text)) return;
    const refusedAlways = (cp) => classOf(cp) === I || classOf(cp) === UNASSIGNED;
    const besideJoiner = (cp) => cp !== undefined && cp >= 0x80 && !refusedAlways(cp);
    let line = 1;
    let before;
    for (let i = 0; i < text.length;) {
      const cp = text.codePointAt(i);
      const next = i + (cp > 0xffff ? 2 : 1);
      if (cp === 0x0a || (cp === 0x0d && text.charCodeAt(next) !== 0x0a)) line++;
      else if (cp !== 0x09 && cp !== 0x0d && refusedAlways(cp)) {
        const joiner = cp === 0x200c || cp === 0x200d;
        if (!(joiner && besideJoiner(before) && besideJoiner(text.codePointAt(next)))) {
          this.add('E111', `${f.path}:${line}`, `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`);
          return;
        }
      }
      before = cp;
      i = next;
    }
  }

  // -- the lexical pass (3.4)

  /**
   * Marks each line from `start` live or inert, finds the headings and, with `scan`, makes
   * the tests of a live line that is no heading. `report(code, index)` receives the findings.
   */
  lex(f, start, { comments, instruction, scan }, report) {
    const lines = f.lines;
    const n = lines.length;
    f.start = start;
    f.live = new Uint8Array(n);
    f.headings = new Array(n).fill(null);
    f.untitled = new Uint8Array(n);
    f.inBlock = new Uint8Array(n);
    f.inZone = new Uint8Array(n);
    f.tokens = new Map();
    for (let i = start; i < n;) {
      const line = lines[i];
      const fence = FENCE_OPEN.exec(line);
      if (fence) {
        const run = fence[1] || fence[2];
        const close = new RegExp(`^ {0,3}${run[0] === '`' ? '`' : '~'}{${run.length},}[ \\t]*$`);
        let j = i + 1;
        while (j < n && !close.test(lines[j])) j++;
        if (j === n) { report('E201', i); break; }
        i = j + 1;
        continue;
      }
      const comment = COMMENT_OPEN.exec(line);
      if (comment) {
        let j = i;
        if (line.indexOf('-->', comment[0].length) < 0) {
          j = i + 1;
          while (j < n && !lines[j].includes('-->')) j++;
        }
        if (j === n) { report('E202', i); break; }
        if (comments) report('E203', i);
        i = j + 1;
        continue;
      }
      f.live[i++] = 1;
    }
    const slugs = new Set();
    for (let i = start; i < n; i++) {
      if (!f.live[i]) continue;
      const line = lines[i];
      if (comments && line.includes('<!--')) report('E203', i);
      const heading = HEADING.exec(line);
      if (heading) {
        const title = titleOf(heading[2] || '');
        if (title === '') { report('E206', i); f.untitled[i] = 1; continue; }
        const s = slug(title);
        f.headings[i] = { level: heading[1].length, title, slug: s };
        if (s === '') report('E239', i);
        else if (slugs.has(s)) report('E260', i);
        else slugs.add(s);
        if (instruction && TOKEN_IN_HEADING.test(title)) report('E224', i);
        continue;
      }
      if (!scan) continue;
      if (instruction ? isHeadingLike(line) : HEADING_LIKE_INFORMATION.test(line)) report('E204', i);
      if (UNDERLINE.test(line) && i > 0 && f.live[i - 1] && !BLANK.test(lines[i - 1])
        && !HEADING_FORM.test(lines[i - 1]) && !UNDERLINE.test(lines[i - 1])) report('E205', i);
      if (REFERENCE_DEFINITION.test(line)) report('E207', i);
      if (line.includes('`') || line.includes('](')) {
        const tokens = inlineScan(line).filter((t) => t.type !== 'escape');
        if (tokens.some((t) => t.type === 'bad')) report('E208', i);
        if (tokens.length) f.tokens.set(i, tokens);
      }
    }
  }

  lexFile(f, start, comments, instruction) {
    this.lex(f, start, { comments, instruction, scan: true }, (code, index) => this.at(code, f, index));
  }

  /** A blank line, or a heading line with no title, which every test treats as blank (3.2, F2, One code per cause). */
  blank(f, i) {
    return f.untitled[i] === 1 || BLANK.test(f.lines[i]);
  }

  /** The field block that starts at a line: the live field lines whose token the place allows. */
  takeBlock(f, from, allowed) {
    const fields = [];
    let i = from;
    for (; i < f.lines.length && f.live[i]; i++) {
      const field = parseField(f.lines[i]);
      if (!field || !allowed.has(field.token)) break;
      field.index = i;
      f.inBlock[i] = 1;
      fields.push(field);
    }
    return { fields, next: i };
  }

  /** E221 and the grammar of each value (E222, E234); gives the input names that were accepted. */
  checkValues(f, fields) {
    const seen = new Set();
    const inputs = [];
    for (const field of fields) {
      const v = field.value;
      if (ONE_LINE.has(field.token)) {
        if (seen.has(field.token)) { field.repeated = true; this.at('E221', f, field.index); continue; }
        seen.add(field.token);
      }
      let code = null;
      if (field.token === 'BASE') code = baseValue(v);
      else if (field.token === 'Mounts' || field.token === 'Record') code = PINNED.test(v) ? null : 'E222';
      else if (field.token === 'Due') code = dueValue(v) ? null : 'E222';
      else if (field.token === 'Ignore') code = ignoreValue(v) ? null : 'E222';
      else if (field.token === 'Meta') code = metaValue(v) ? null : 'E222';
      else if (field.token === 'Effect') code = EFFECT.test(v) ? null : 'E222';
      else if (field.token === 'Input') {
        const input = cutInput(v);
        if (!input || input.name === 'gives' || inputs.includes(input.name)) code = 'E222';
        else inputs.push(input.name);
      }
      field.refused = code !== null;
      if (code) this.at(code, f, field.index);
    }
    return inputs;
  }

  /** A field block with its values checked and, where the place has one, its field zone (E223). */
  block(f, from, allowed, zone = true) {
    const { fields, next } = this.takeBlock(f, from, allowed);
    const inputs = this.checkValues(f, fields);
    if (zone) {
      for (let i = next; i < f.lines.length && f.live[i] && !f.headings[i] && !this.blank(f, i); i++) {
        this.at('E223', f, i);
        f.inZone[i] = 1;
      }
    }
    return { fields, next, inputs };
  }

  /** Tokens out of place (E220), over the lines of a file from its first line after the header. */
  tokensOutOfPlace(f, keysAt) {
    for (let i = f.start; i < f.lines.length; i++) {
      if (!f.live[i] || f.headings[i] || f.untitled[i] || f.inBlock[i] || f.inZone[i]) continue;
      const line = f.lines[i];
      const keys = keysAt(i);
      const colon = line.indexOf(':');
      const before = colon > 0 ? line.slice(0, colon) : '';
      if ((before !== '' && (before.length <= 40 || Array.from(before).length <= 40) && keys.has(key(before)))
        || (keys.has('maybereplaced') && key(line) === 'maybereplaced')) this.at('E220', f, i);
    }
  }

  /** A table that starts at a line and runs to the first blank, inert or heading line before `limit`; null where there is none. */
  table(f, from, limit) {
    const lines = [];
    for (let i = from; i < limit && f.live[i] && !f.headings[i] && !this.blank(f, i); i++) {
      const cells = cutRow(f.lines[i]);
      if (!cells) return null;
      lines.push({ line: i + 1, cells });
    }
    if (lines.length < 2) return null;
    const [header, delimiter, ...rows] = lines;
    const width = header.cells.length;
    if (header.cells.includes('') || new Set(header.cells).size !== width) return null;
    if (!delimiter.cells.every((cell) => /^:?-+:?$/.test(cell))) return null;
    if (lines.some((line) => line.cells.length !== width)) return null;
    return { header, rows };
  }

  // -- stage 2: the grammar of each file (3.4)

  stage2() {
    this.parts = new Map();
    this.skills = new Map();
    this.infos = new Map();
    this.items = new Map();
    this.examples = [];
    this.faceDirs = new Set();
    this.skillDirs = new Set();
    for (const f of this.files.values()) {
      if (f.cls === 'face') this.faceDirs.add(f.dir);
      if (f.cls === 'skill') this.skillDirs.add(f.dir);
    }
    if (!this.faceDirs.has('')) this.add('E232', 'AGENTS.md');
    const insideSkillFolder = (dir) => {
      for (let d = parentOf(dir); d !== ''; d = parentOf(d)) if (this.skillDirs.has(d) && !this.faceDirs.has(d)) return true;
      return false;
    };
    for (const f of this.files.values()) {
      if (f.cls === 'face') {
        if (f.dir !== '' && insideSkillFolder(f.dir)) this.add('E262', f.path);
        this.readFace(f);
      } else if (f.cls === 'skill') {
        if (f.dir === '') this.add('E263', f.path);
        else if (this.faceDirs.has(f.dir)) this.add('E261', f.path);
        else {
          if (insideSkillFolder(f.dir)) this.add('E262', f.path);
          this.readSkill(f);
        }
      } else if (f.cls === 'examples') this.readExamples(f);
      else if (f.cls === 'information') this.readInformation(f);
    }
  }

  /** Step 2 of a face: its one title, or the argument of E230. */
  titleOfFace(f) {
    const n = f.lines.length;
    let first = 0;
    while (first < n && !(f.live[first] && !this.blank(f, first))) first++;
    const titles = [];
    for (let i = 0; i < n; i++) if (f.headings[i]?.level === 1) titles.push(i);
    if (first === n) return { failed: true, argument: '' };
    if (f.headings[first]?.level !== 1) return { failed: true, argument: String(first + 1) };
    if (titles.length !== 1) return { failed: true, argument: String(titles[1] + 1) };
    return { index: first };
  }

  readFace(f) {
    this.lexFile(f, 0, true, true);
    const title = this.titleOfFace(f);
    if (title.failed) { this.add('E230', f.path, title.argument); return; }
    const n = f.lines.length;
    const isRoot = f.dir === '';
    const levelTwo = [];
    for (let i = title.index + 1; i < n; i++) if (f.headings[i]?.level === 2) levelTwo.push(i);
    const headEnd = levelTwo.length ? levelTwo[0] : n;
    const head = this.block(f, title.index + 1, isRoot ? PLACE.rootHead : PLACE.head);
    for (let i = title.index + 1; i < headEnd; i++) if (f.headings[i]) this.at('E231', f, i);
    const base = head.fields.find((fl) => fl.token === 'BASE');
    if (isRoot && !base) this.add('E232', 'AGENTS.md');

    const address = isRoot ? '.' : f.dir;
    const part = {
      kind: 'part', address, dir: f.dir, loc: f.dir, f, title: f.headings[title.index].title, titleIndex: title.index,
      base: base ? base.value : '', declared: Boolean(base) && !base.refused, profile: Boolean(base) && base.value.includes('Views:'),
      fields: head.fields, headEnd, sections: [], rules: [], items: [], anchors: new Map(), links: [],
    };
    this.parts.set(f.dir, part);
    part.anchors.set(f.headings[title.index].slug, part);

    const seen = new Set();
    levelTwo.forEach((start, s) => {
      const end = s + 1 < levelTwo.length ? levelTwo[s + 1] : n;
      const heading = f.headings[start];
      if (heading.slug !== '' && !part.anchors.has(heading.slug)) part.anchors.set(heading.slug, part);
      const kind = SECTIONS[heading.title];
      if (!kind) { this.at('E236', f, start); return; }
      if (seen.has(kind)) return;
      seen.add(kind);
      part.sections.push({ slug: SECTION_SLUG[kind], line: start + 1 });
      const inner = [];
      for (let i = start + 1; i < end; i++) if (f.headings[i]) inner.push(i);
      const textEnd = inner.length ? inner[0] : end;
      for (let i = start + 1; i < textEnd; i++) if (!f.live[i] || !this.blank(f, i)) { this.at('E237', f, i); break; }
      const itemLines = inner.filter((i) => {
        if (f.headings[i].level === 3) return true;
        this.at('E238', f, i);
        return false;
      });
      itemLines.forEach((index, k) => {
        const stop = k + 1 < itemLines.length ? itemLines[k + 1] : end;
        const h = f.headings[index];
        const { fields } = this.block(f, index + 1, kind === 'rule' ? PLACE.rule : PLACE.item);
        let counts = false;
        for (let i = index + 1; i < stop && !counts; i++) counts = !f.inBlock[i] && (!f.live[i] || !this.blank(f, i));
        if (!counts) this.at('E240', f, index);
        if (kind === 'way' && !fields.some((fl) => fl.token === 'Use when')) this.at('E241', f, index);
        const item = {
          kind, part, f, index, end: stop, title: h.title, slug: h.slug, fields, loc: f.path, links: [],
          address: kind === 'rule' ? `${address}#${h.slug}` : joinPath(f.dir, h.slug),
          description: kind === 'rule' ? h.title : fields.find((fl) => fl.token === 'Use when' && !fl.repeated)?.value ?? '',
        };
        if (h.slug !== '' && !part.anchors.has(h.slug)) part.anchors.set(h.slug, item);
        if (kind === 'rule') {
          item.scopes = [];
          item.replaces = [];
          item.replaceable = fields.some((fl) => fl.token === FLAG);
          item.scoped = fields.some((fl) => fl.token === 'Applies to');
          part.rules.push(item);
        } else {
          part.items.push(item);
          if (h.slug !== '') this.items.set(item.address, item);
        }
      });
    });
    this.tokensOutOfPlace(f, () => KEYS_INSTRUCTION);
  }

  /** The header of a skill file (3.4, a skill file, step 2): its keys, or null where it is E250. */
  skillHeader(f) {
    const lines = f.lines;
    if (lines[0] !== '---') return null;
    const close = lines.indexOf('---', 1);
    if (close < 0) return null;
    const keys = new Map();
    let under = false;
    for (let i = 1; i < close; i++) {
      const line = lines[i];
      if (line === 'metadata:') {
        if (keys.has('metadata')) return null;
        keys.set('metadata', { line: i + 1 });
        under = true;
        continue;
      }
      let m = HEADER_LINE_UNDER.exec(line);
      let name;
      if (m) {
        if (!under) return null;
        name = `metadata.${m[1]}`;
      } else {
        m = HEADER_LINE.exec(line);
        if (!m) return null;
        name = m[1];
        under = false;
      }
      const value = headerValue(m[2]);
      if (value === null || keys.has(name)) return null;
      keys.set(name, { value, line: i + 1 });
    }
    return { keys, close };
  }

  readSkill(f) {
    const header = this.skillHeader(f);
    if (!header) { this.add('E250', f.path); return; }
    const { keys, close } = header;
    const folderName = f.dir.slice(f.dir.lastIndexOf('/') + 1);
    const metas = [];
    for (const [name, entry] of keys) {
      if (entry.value === undefined) continue;
      if (entry.value.includes('](')) this.add('E251', f.path);
      if (name === 'metadata.base-kind') continue;
      const last = name.slice(name.lastIndexOf('.') + 1);
      if (last.startsWith('base-') || key(last) === 'kind' || key(entry.value) === 'knowhow') this.add('E255', f.path);
      if (name !== 'name' && name !== 'description') metas.push({ key: name, value: entry.value, line: entry.line });
    }
    if (keys.get('name')?.value !== folderName) this.add('E252', f.path);
    if (!keys.get('description')?.value) this.add('E253', f.path);
    const marked = keys.get('metadata.base-kind');
    if (marked && marked.value !== 'know-how') this.add('E254', f.path);

    const start = close + 1;
    const n = f.lines.length;
    this.lexFile(f, start, true, true);
    const headings = [];
    for (let i = start; i < n; i++) if (f.headings[i]) headings.push(i);
    let titleIndex = -1;
    if (headings.length && f.headings[headings[0]].level === 1) {
      titleIndex = headings[0];
      for (let i = start; i < titleIndex; i++) if (!f.live[i] || !this.blank(f, i)) { titleIndex = -1; break; }
    }
    const { fields } = titleIndex >= 0 ? this.block(f, titleIndex + 1, PLACE.skill) : this.block(f, start, PLACE.skill, false);

    const skill = {
      kind: marked ? 'know-how' : 'way', address: f.dir, dir: f.dir, loc: f.dir, f, isSkill: true, fields, metas, links: [],
      name: keys.get('name'), described: keys.get('description'), description: keys.get('description')?.value ?? '',
      title: titleIndex >= 0 ? { value: f.headings[titleIndex].title, line: titleIndex + 1 } : null,
      tools: [], anchors: new Map(),
    };
    this.skills.set(f.dir, skill);

    const inTool = new Uint8Array(n);
    headings.forEach((index, h) => {
      const heading = f.headings[index];
      const isTool = heading.level === 2 && /^Tool: [^ \t]/s.test(heading.title);
      if (!isTool) {
        const colon = heading.title.indexOf(':');
        const k = colon < 0 ? '' : key(heading.title.slice(0, colon));
        if (k === 'tool' || k === 'run') this.at('E256', f, index);
        if (heading.slug !== '' && !skill.anchors.has(heading.slug)) skill.anchors.set(heading.slug, skill);
        return;
      }
      let end = n;
      for (let j = h + 1; j < headings.length; j++) if (f.headings[headings[j]].level <= 2) { end = headings[j]; break; }
      inTool.fill(1, index, end);
      const { fields: toolFields, next, inputs } = this.block(f, index + 1, PLACE.tool);
      const present = (token) => toolFields.some((fl) => fl.token === token);
      if (present('Script') === present('Connector')) this.at('E279', f, index);
      const tool = {
        kind: 'tool', address: `${f.dir}#${heading.slug}`, skill, f, index, end, title: heading.title, description: heading.title,
        fields: toolFields, loc: f.path, table: null, examples: [],
      };
      for (let i = next; i < end; i++) {
        if (!f.live[i] || f.headings[i] || !/^[ \t]*\|/.test(f.lines[i])) continue;
        const table = this.table(f, i, end);
        const expected = [...inputs, 'gives'];
        if (!table || table.header.cells.length !== expected.length || table.header.cells.some((cell, c) => cell !== expected[c])) {
          this.at('E278', f, index);
          break;
        }
        tool.table = table;
        const seen = new Set();
        for (const row of table.rows) {
          const given = row.cells.slice(0, -1).join(',');
          if (seen.has(given)) this.at('E282', f, row.line - 1);
          seen.add(given);
          tool.examples.push({ address: `${tool.address}[${given}]`, row });
        }
        break;
      }
      skill.tools.push(tool);
      if (!skill.anchors.has(heading.slug)) skill.anchors.set(heading.slug, tool);
    });
    this.tokensOutOfPlace(f, (i) => (inTool[i] ? KEYS_TOOL : KEYS_INSTRUCTION));
  }

  readInformation(f) {
    const info = { kind: 'information', address: f.path, loc: f.path, f, metas: [], passages: [], anchors: new Map(), links: [] };
    this.infos.set(f.path, info);
    if (!f.md) return;
    const lines = f.lines;
    const n = lines.length;
    let start = 0;
    if (n && lines[0] === '---') {
      const close = lines.indexOf('---', 1);
      if (close < 0) { this.add('E250', f.path); return; }
      for (let i = 1; i < close; i++) {
        const m = HEADER_LINE.exec(lines[i]);
        const value = m && !m[1].startsWith('base-') ? headerValue(m[2]) : null;
        if (value !== null) info.metas.push({ key: m[1], value, line: i + 1 });
      }
      start = close + 1;
    }
    this.lexFile(f, start, false, false);
    const headings = [];
    for (let i = start; i < n; i++) if (f.headings[i]) headings.push(i);
    const inRun = new Uint8Array(n);
    headings.forEach((index, h) => {
      const heading = f.headings[index];
      if (heading.level >= 2) for (let i = index + 1; i < n && f.live[i] && !f.headings[i] && !this.blank(f, i); i++) inRun[i] = 1;
      if (heading.slug === '') return;
      let end = n;
      for (let j = h + 1; j < headings.length; j++) if (f.headings[headings[j]].level <= heading.level) { end = headings[j]; break; }
      const { fields, next } = this.block(f, index + 1, PLACE.passage, false);
      const field = (token) => fields.find((fl) => fl.token === token);
      const passage = {
        kind: 'passage', address: `${f.path}#${heading.slug}`, info, f, index, end, title: heading.title, description: heading.title,
        fields, loc: f.path, table: null, links: [],
      };
      if (((field('Ranges') || field('Decides')) && !field('Table')) || (field('Record') && field('Table'))) this.at('E272', f, index);
      if (field('Table')) {
        passage.kind = 'table';
        passage.table = this.readTable(f, passage, next, field('Table'), field('Ranges'), field('Decides'));
      } else if (field('Record')) passage.kind = 'record';
      info.passages.push(passage);
      if (!info.anchors.has(heading.slug)) info.anchors.set(heading.slug, passage);
    });
    this.tokensOutOfPlace(f, (i) => (inRun[i] ? KEYS_INFORMATION_RUN : KEYS_INFORMATION));
  }

  /** The checks (a) to (e) of a table (3.4, an information file, step 4). */
  readTable(f, passage, from, tableField, rangesField, decidesField) {
    const raise = (code, argument = '') => { this.at(code, f, passage.index, argument); return null; };
    const names = (field) => (field ? field.value.split(',').map(trim) : []);
    let first = from;
    while (first < passage.end && f.live[first] && this.blank(f, first)) first++;
    const table = first < passage.end ? this.table(f, first, passage.end) : null;
    if (!table) return raise('E270');
    const columnOf = new Map(table.header.cells.map((cell, c) => [cell, c]));
    const keyNames = names(tableField);
    const named = [...keyNames, ...names(decidesField)];
    if (named.some((name) => name === '' || !columnOf.has(name)) || new Set(named).size !== named.length) return raise('E271');
    const ranges = names(rangesField);
    if (ranges.some((name) => name === '' || !keyNames.includes(name))) return raise('E272');
    table.keys = keyNames.map((name) => ({ index: columnOf.get(name), range: ranges.includes(name) }));
    let emptyKey = false;
    let badRange = false;
    for (const column of table.keys) {
      const kinds = new Set();
      const units = new Set();
      let maxScale = 0;
      for (const row of table.rows) {
        const cell = row.cells[column.index];
        if (cell === '') emptyKey = true;
        if (!column.range) continue;
        const value = rangeCell(cell);
        if (!value) badRange = true;
        else if (value.kind) {
          kinds.add(value.kind);
          if (value.kind === 'number') {
            units.add(value.unit);
            if (value.scale > maxScale) maxScale = value.scale;
          }
        }
      }
      if (kinds.size > 1 || units.size > 1) badRange = true;
      column.kind = kinds.size === 1 ? [...kinds][0] : null;
      column.unit = units.size === 1 ? [...units][0] : '';
      column.scale = maxScale;
    }
    if (emptyKey) raise('E273');
    if (badRange) raise('E274');
    if (emptyKey || badRange) return null;
    if (!decidesField) {
      const seen = new Set();
      for (const row of table.rows) {
        const cells = JSON.stringify(table.keys.map((column) => row.cells[column.index]));
        if (seen.has(cells)) return raise('E273');
        seen.add(cells);
      }
      return table;
    }
    const result = decide(table.rows, table.keys);
    if (result.tooMany) return raise('E277');
    if (result.none !== null) raise('E275', result.none);
    if (result.several !== null) raise('E276', result.several);
    return table;
  }

  readExamples(f) {
    if (f.dir !== '' && !this.faceDirs.has(f.dir)) { this.add('E280', f.path); return; }
    this.lexFile(f, 0, true, false);
    const slugs = new Set();
    let titled = false;
    let anExample = false;
    f.lines.forEach((line, i) => {
      if (f.live[i] && this.blank(f, i)) return;
      const heading = f.headings[i];
      if (heading && heading.level === 1 && !titled && !anExample) { titled = true; return; }
      const example = f.live[i] && !heading ? this.exampleOf(line) : null;
      if (!example) { this.at('E281', f, i); return; }
      anExample = true;
      if (slugs.has(example.slug)) { this.at('E282', f, i); return; }
      slugs.add(example.slug);
      this.examples.push({ ...example, f, index: i, address: `${f.path}#${example.slug}` });
    });
  }

  /** A line of an examples file: `- <request> => <targets>`, cut at the last ` => `. */
  exampleOf(line) {
    const cut = line.lastIndexOf(' => ');
    if (!line.startsWith('- ') || cut < 3) return null;
    const request = trim(line.slice(2, cut));
    const s = slug(request);
    if (s === '') return null;
    const from = cut + 4;
    const rest = line.slice(from);
    if (trim(rest) === 'none') return { request, slug: s, targets: [] };
    const targets = [];
    let at = from;
    for (const piece of rest.split(',')) {
      const text = trim(piece);
      if (text === '' || text === 'none') return null;
      const start = at + piece.length - piece.replace(/^[ \t]+/, '').length;
      targets.push({ text, from: start, to: start + text.length });
      at += piece.length + 1;
    }
    return { request, slug: s, targets };
  }

  // -- 3.5 the one resolver

  partOfDir(dir) {
    for (let d = dir; ; d = parentOf(d)) {
      if (this.parts.has(d)) return this.parts.get(d);
      if (d === '') return null;
    }
  }

  /** The folder of the innermost package that holds a folder, or null. */
  packageOf(dir) {
    this.packages ||= new Map();
    const walked = [];
    let found = null;
    for (let d = dir; d !== ''; d = parentOf(d)) {
      if (this.packages.has(d)) { found = this.packages.get(d); break; }
      walked.push(d);
      if (this.parts.get(d)?.declared) { found = d; break; }
    }
    for (const d of walked) this.packages.set(d, found !== null && inside(d, found) ? found : null);
    return found;
  }

  /**
   * Resolves a reference read from a file. Gives `{ outside }` for a link with a scheme,
   * `{ error }` with the code of the first step that fails, or the thing named:
   * `{ kind, address, thing, loc }`, where `loc` is the folder or the file of the thing.
   */
  resolve(f, text, isLink) {
    if (SCHEME.test(text)) return isLink ? { outside: true } : { error: 'E209' };
    if (text.startsWith('/')) return { error: 'E209' };
    const hash = text.indexOf('#');
    let path = hash < 0 ? text : text.slice(0, hash);
    let fragment = hash < 0 ? null : text.slice(hash + 1);
    let row = null;
    if (fragment !== null) {
      if (fragment.endsWith(']') && fragment.includes('[')) {
        const open = fragment.indexOf('[');
        row = fragment.slice(open + 1, -1);
        fragment = fragment.slice(0, open);
      }
      if (fragment === '' || slug(fragment) !== fragment) return { error: 'E305' };
    }
    if (path.endsWith('/')) path = path.slice(0, -1);
    let thing;
    if (path === '') {
      if (!(isLink && hash === 0)) return { error: 'E302' };
      thing = this.thingOfFile(f);
    } else {
      const segments = f.dir === '' ? [] : f.dir.split('/');
      for (const segment of path.split('/')) {
        if (segment === '') return { error: 'E302' };
        if (segment === '.') continue;
        if (segment === '..') {
          if (!segments.length) return { error: 'E300' };
          segments.pop();
        } else if (segment[0] === '.') return { error: 'E302' };
        else segments.push(segment);
      }
      const target = segments.join('/');
      const file = this.files.get(target);
      if (file) {
        if (file.cls === 'view') return { error: 'E303' };
        thing = this.thingOfFile(file);
      } else thing = this.parts.get(target) || this.skills.get(target) || this.items.get(target);
    }
    if (!thing) return { error: 'E302' };
    if (fragment !== null) {
      thing = thing.anchors?.get(fragment);
      if (!thing) return { error: 'E302' };
    }
    if (row === null) return { kind: thing.kind, address: thing.address, thing, loc: thing.loc };
    if (thing.kind !== 'table') return { error: 'E306' };
    const values = row.split(',').map(trim);
    const answer = answeringRow(thing.table, values);
    if (!answer) return { error: 'E306' };
    return { kind: 'row', address: `${thing.address}[${values.join(',')}]`, thing, loc: thing.loc, line: answer.line };
  }

  /** What a path that ends in a file names: the part of a face, the skill folder of a skill file, an information file. */
  thingOfFile(file) {
    if (file.cls === 'face') return this.parts.get(file.dir);
    if (file.cls === 'skill') return this.skills.get(file.dir);
    return file.cls === 'information' ? this.infos.get(file.path) : undefined;
  }

  // -- stage 3: everything that needs the whole folder (3.5)

  /** Resolves one reference of the state: raises the resolver's code or E324, or gives the thing named. */
  refer(f, index, from, to, text, isLink) {
    const r = this.resolve(f, text, isLink);
    if (r.outside) return null;
    if (r.error) { this.at(r.error, f, index, r.error === 'E302' ? f.lines[index].slice(from, to) : ''); return null; }
    const pkg = this.packageOf(f.dir);
    if (pkg !== null && !inside(r.loc, pkg)) { this.at('E324', f, index); return null; }
    return r;
  }

  /** The `ref` line of a reference, with its columns counted in characters, and its edge. */
  record(f, index, from, to, use, target, edge) {
    const line = f.lines[index];
    const column = (units) => (/[\ud800-\udfff]/.test(line) ? Array.from(line.slice(0, units)).length : units);
    this.structural.push(fact('ref', f.path, index + 1, column(from) + 1, column(to), use, target));
    if (edge) this.structural.push(fact('edge', edge[0], edge[1], target));
  }

  /** A reference of a field line: resolved, then tested by `accept`, which gives a code or null. */
  fieldReference(f, field, text, use, from, label, accept) {
    const r = this.refer(f, field.index, field.at, field.at + text.length, text, false);
    if (!r) return null;
    const code = r.kind === 'row' ? 'E310' : accept(r);
    if (code) { this.at(code, f, field.index); return null; }
    this.record(f, field.index, field.at, field.at + text.length, use, r.address, [from.address, label]);
    return r;
  }

  /** The links of the lines `from` to `to` of a file, as references from one thing. */
  links(f, from, to, owner) {
    for (let i = from; i < to; i++) {
      const tokens = f.tokens.get(i);
      if (!tokens) continue;
      for (const token of tokens) {
        if (token.type !== 'link') continue;
        const r = this.refer(f, i, token.from, token.to, token.text, true);
        if (!r) continue;
        this.record(f, i, token.from, token.to, 'link', r.address, [owner.address, LINK_LABEL(owner.kind, r.kind)]);
        if (r.kind === 'row') this.structural.push(fact('row', r.address, r.line, 'answer'));
        owner.links.push(r);
      }
    }
  }

  stage3() {
    let clash = false;
    for (const address of this.items.keys()) {
      if (this.files.has(address) || this.folders.has(address)) { this.add('E301', address); clash = true; }
    }
    if (clash) return;

    this.mounts();
    for (const part of this.parts.values()) this.referencesOfFace(part);
    for (const skill of this.skills.values()) this.referencesOfSkill(skill);
    for (const info of this.infos.values()) this.referencesOfInformation(info);
    for (const example of this.examples) {
      for (const target of example.targets) {
        const r = this.refer(example.f, example.index, target.from, target.to, target.text, false);
        if (!r) continue;
        if (r.kind !== 'way') { this.at('E310', example.f, example.index); continue; }
        this.record(example.f, example.index, target.from, target.to, 'example', r.address, [example.address, 'tests']);
      }
    }

    for (const f of this.files.values()) {
      if (f.cls === 'face' || f.cls === 'skill' || f.cls === 'examples') this.pathsInCodeSpans(f);
      if (f.cls === 'face' || f.cls === 'skill') this.wouldBeLinks(f);
    }
    for (const dot of this.given.dots) {
      for (let d = parentOf(dot); d !== ''; d = parentOf(d)) if (this.parts.get(d)?.declared) { this.add('E325', dot); break; }
    }
    for (const f of this.files.values()) {
      if (f.cls === 'view' && !(f.name === 'INDEX.md' && this.parts.has(f.dir) && this.hasPage(f.dir))) this.add('E410', f.path);
    }
    for (const part of this.parts.values()) {
      const page = this.files.get(joinPath(part.dir, 'INDEX.md'));
      if (page && page.cls !== 'view' && this.hasPage(part.dir)) this.add('E411', page.path);
    }
  }

  /** Whether the declaration that governs a part names the profile (3.9). */
  hasPage(dir) {
    return this.parts.get(this.packageOf(dir) ?? '').profile;
  }

  /** The `Mounts:` lines (3.5, What each use accepts, and Packages): E320 and E322. */
  mounts() {
    const lines = [];
    for (const holder of this.parts.values()) {
      for (const field of holder.fields) {
        if (field.token !== 'Mounts') continue;
        const cut = field.value.indexOf(' ');
        const text = field.value.slice(0, cut);
        const r = this.resolve(holder.f, text, false);
        const named = r.kind === 'part' ? r.thing : null;
        const alone = named !== null && named.declared && named.dir !== holder.dir && inside(named.dir, holder.dir)
          && this.packageOf(parentOf(named.dir)) === this.packageOf(holder.dir);
        lines.push({ holder, field, text, pin: field.value.slice(cut + 1), named, alone });
      }
    }
    lines.sort((a, b) => cmpBytes(a.holder.address, b.holder.address) || a.field.index - b.field.index);
    for (const line of lines) {
      const { holder, field, named } = line;
      if (!line.alone || named.mount) { this.at('E320', holder.f, field.index); continue; }
      named.mount = line;
      this.record(holder.f, field.index, field.at, field.at + line.text.length, 'Mounts', named.address, [holder.address, 'mounts']);
      this.structural.push(fact('field', named.address, 'Pin', line.pin, field.index + 1));
    }
    for (const part of this.parts.values()) {
      if (part.dir !== '' && part.declared && !part.mount) this.add('E322', part.f.path);
    }
  }

  referencesOfFace(part) {
    const f = part.f;
    part.adopted = [];
    for (const field of part.fields) {
      if (field.token !== 'Adopts') continue;
      const r = this.fieldReference(f, field, field.value, 'Adopts', part, 'adopts', (t) => {
        if (t.kind !== 'part' && t.kind !== 'rule') return 'E310';
        if (t.kind === 'rule' && t.thing.scoped) return 'E317';
        const owner = t.kind === 'rule' ? t.thing.part : t.thing;
        return inside(part.dir, owner.dir) ? 'E316' : null;
      });
      if (r) part.adopted.push(r.thing);
    }
    this.links(f, part.titleIndex + 1, part.headEnd, part);
    for (const rule of part.rules) {
      for (const field of rule.fields) {
        if (field.token === 'Applies to') {
          const r = this.fieldReference(f, field, field.value, 'Applies to', rule, 'applies-to', (t) => {
            if (!SCOPE_KINDS.has(t.kind)) return 'E310';
            if (!inside(t.loc, part.dir)) return 'E311';
            return t.thing === part ? 'E318' : null;
          });
          if (r) rule.scopes.push({ target: r, holds: false });
        } else if (field.token === 'Replaces') {
          const r = this.fieldReference(f, field, field.value, 'Replaces', rule, 'replaces', (t) => {
            if (t.kind !== 'rule' || t.thing === rule) return 'E310';
            return t.thing.replaceable ? null : 'E312';
          });
          if (r && !rule.replaces.includes(r.thing)) rule.replaces.push(r.thing);
        }
      }
      this.links(f, rule.index + 1, rule.end, rule);
    }
    for (const item of part.items) this.links(f, item.index + 1, item.end, item);
  }

  referencesOfSkill(skill) {
    const f = skill.f;
    this.links(f, f.start, f.lines.length, skill);
    for (const tool of skill.tools) {
      for (const field of tool.fields) {
        if (field.token !== 'Script') continue;
        const segments = field.value.split('/');
        const script = this.files.get(joinPath(skill.dir, field.value));
        if (segments.some((s) => s === '' || s[0] === '.') || !script || script.cls !== 'information') {
          this.at('E341', f, field.index);
          continue;
        }
        this.record(f, field.index, field.at, field.at + field.value.length, 'Script', script.path, [tool.address, 'runs']);
      }
    }
  }

  referencesOfInformation(info) {
    const f = info.f;
    if (!f.md) return;
    const first = info.passages.length ? info.passages[0].index : f.lines.length;
    this.links(f, f.start, first, info);
    info.passages.forEach((passage, p) => {
      const next = p + 1 < info.passages.length ? info.passages[p + 1].index : f.lines.length;
      for (const field of passage.fields) {
        if (field.token !== 'Record') continue;
        const text = field.value.slice(0, field.value.indexOf(' '));
        const r = this.fieldReference(f, field, text, 'Record', passage, 'records', (t) => (t.kind === 'way' ? null : 'E310'));
        if (r) passage.record = { way: r.thing, digest: field.value.slice(text.length + 1) };
      }
      this.links(f, passage.index + 1, next, passage);
    });
  }

  /** Paths in code spans (E210). */
  pathsInCodeSpans(f) {
    if (!f.tokens) return;
    for (const [index, tokens] of f.tokens) {
      const line = f.lines[index];
      for (const token of tokens) {
        if (token.type !== 'span') continue;
        if (line[token.at - 1] === '[' && line.startsWith('](', token.end)) continue;
        const content = line.slice(token.from, token.to).replace(/^ +| +$/g, '');
        if (!content.includes('/') || /[ \t]/.test(content) || SCHEME.test(content) || content[0] === '/') continue;
        const raw = content.split('/');
        if (raw.some((s) => s[0] === '.' && s !== '.' && s !== '..')) continue;
        const segments = f.dir === '' ? [] : f.dir.split('/');
        let above = false;
        for (const s of raw) {
          if (s === '' || s === '.') continue;
          if (s !== '..') segments.push(s);
          else if (segments.length) segments.pop();
          else { above = true; break; }
        }
        const path = segments.join('/');
        if (above || path === '') continue;
        if (this.files.has(path) || this.files.has(`${path}/AGENTS.md`) || this.files.has(`${path}/SKILL.md`)) this.at('E210', f, index);
      }
    }
  }

  /** Would-be links (E211). */
  wouldBeLinks(f) {
    const namesReference = (text) => {
      if (SCHEME.test(text) || text.startsWith('/')) return false;
      const r = this.resolve(f, text, true);
      return !r.error && !r.outside;
    };
    const names = (destination) => {
      if (namesReference(destination.text)) return true;
      if (destination.kind !== 'label') return false;
      const s = slug(destination.text);
      return s !== '' && namesReference(`#${s}`);
    };
    for (let i = f.start; i < f.lines.length; i++) {
      const line = f.lines[i];
      if (!/[\]<`]/.test(line)) continue;
      const everyPosition = !f.live[i] || f.headings[i] !== null;
      if (wouldBeDestinations(line, everyPosition).some(names)) this.at('E211', f, i);
    }
  }

  // -- 3.7 the structural lines

  /** The number of the last line that is not blank among the lines `index` to `end` of a thing. */
  lastLine(f, index, end) {
    let last = end;
    while (last > index + 1 && BLANK.test(f.lines[last - 1])) last--;
    return last;
  }

  digestOfLines(f, first, last) {
    return `sha256:${sha256Hex(f.lines.slice(first - 1, last).join('\n'))}`;
  }

  object(thing, kind, part, f, first, last, description, digest) {
    thing.digest = digest;
    thing.first = first;
    thing.last = last;
    this.structural.push(fact('object', thing.address, kind, part.address, f.path, first, last, description, digest));
  }

  /** The `field`, `meta` and `name` lines of a field block. */
  fieldsOf(thing, fields) {
    const out = this.structural;
    for (const field of fields) {
      const line = field.index + 1;
      const token = field.token;
      if (token === 'Meta') {
        const meta = metaValue(field.value);
        out.push(fact('meta', thing.address, meta.key, meta.value, line));
      } else if (token === 'Table' || token === 'Ranges' || token === 'Decides') {
        out.push(fact('field', thing.address, token, field.value.split(',').map(trim).join(', '), line));
      } else if (token === 'Record') {
        out.push(fact('field', thing.address, token, field.value.slice(field.value.indexOf(' ') + 1), line));
      } else if (token === 'Names') {
        out.push(fact('field', thing.address, token, field.value, line), fact('name', thing.address, field.value));
        (thing.names ||= new Set()).add(field.value);
      } else if (token !== 'Adopts' && token !== 'Mounts' && token !== 'Applies to' && token !== 'Replaces') {
        out.push(fact('field', thing.address, token, field.value, line));
      }
    }
  }

  structure() {
    const out = this.structural;
    const paths = [...this.files.keys()].sort(cmpBytes);
    const digestOfPart = (dir) => {
      const prefix = dir === '' ? '' : `${dir}/`;
      const entries = [];
      for (let i = dir === '' ? 0 : lowerBound(paths, prefix, cmpBytes); i < paths.length && paths[i].startsWith(prefix); i++) {
        entries.push([paths[i].slice(prefix.length), this.files.get(paths[i]).digest]);
      }
      return digestOfFileList(entries);
    };

    for (const part of this.parts.values()) {
      const f = part.f;
      part.parent = part.dir === '' ? null : this.partOfDir(parentOf(part.dir));
      part.digest = digestOfPart(part.dir);
      const last = this.lastLine(f, part.titleIndex, part.headEnd);
      out.push(fact('part', part.address, part.parent ? part.parent.address : null, part.title, part.base, 1, last,
        this.digestOfLines(f, 1, last), part.digest));
      out.push(fact('field', part.address, 'title', part.title, part.titleIndex + 1));
      this.fieldsOf(part, part.fields);
      for (const section of part.sections) out.push(fact('section', part.address, section.slug, section.line));
      for (const item of [...part.rules, ...part.items]) {
        const end = this.lastLine(f, item.index, item.end);
        this.object(item, item.kind, part, f, item.index + 1, end, item.description, this.digestOfLines(f, item.index + 1, end));
        this.fieldsOf(item, item.fields);
      }
    }

    for (const skill of this.skills.values()) {
      const f = skill.f;
      const part = this.partOfDir(skill.dir);
      skill.part = part;
      const last = this.lastLine(f, 0, f.lines.length);
      this.object(skill, skill.kind, part, f, 1, last, skill.description, this.digestOfLines(f, 1, last));
      if (skill.title) out.push(fact('field', skill.address, 'title', skill.title.value, skill.title.line));
      out.push(fact('field', skill.address, 'name', skill.name.value, skill.name.line));
      out.push(fact('field', skill.address, 'description', skill.description, skill.described.line));
      for (const meta of skill.metas) out.push(fact('meta', skill.address, meta.key, meta.value, meta.line));
      this.fieldsOf(skill, skill.fields);
      for (const tool of skill.tools) {
        const end = this.lastLine(f, tool.index, tool.end);
        this.object(tool, 'tool', part, f, tool.index + 1, end, tool.description, this.digestOfLines(f, tool.index + 1, end));
        this.fieldsOf(tool, tool.fields);
        if (!tool.table) continue;
        this.rows(tool.address, tool.table);
        for (const example of tool.examples) {
          const cells = example.row.cells;
          out.push(fact('example', example.address, 'tool', part.address, f.path, example.row.line, cells.slice(0, -1).join('\n'), cells[cells.length - 1]));
          out.push(fact('edge', example.address, 'tests', tool.address));
        }
      }
    }

    for (const info of this.infos.values()) {
      const f = info.f;
      const part = this.partOfDir(f.dir);
      const count = f.md ? f.lines.length : 0;
      this.object(info, 'information', part, f, count ? 1 : 0, count, '', `sha256:${f.digest}`);
      for (const meta of info.metas) out.push(fact('meta', info.address, meta.key, meta.value, meta.line));
      for (const passage of info.passages) {
        const end = this.lastLine(f, passage.index, passage.end);
        this.object(passage, passage.kind, part, f, passage.index + 1, end, passage.description, this.digestOfLines(f, passage.index + 1, end));
        this.fieldsOf(passage, passage.fields);
        if (passage.table) this.rows(passage.address, passage.table);
      }
    }

    for (const example of this.examples) {
      const expected = example.targets.length ? example.targets.map((t) => t.text).join(', ') : 'none';
      out.push(fact('example', example.address, 'route', this.partOfDir(example.f.dir).address, example.f.path, example.index + 1, example.request, expected));
    }
  }

  rows(address, table) {
    this.structural.push(fact('row', address, table.header.line, 'header', ...table.header.cells));
    for (const row of table.rows) this.structural.push(fact('row', address, row.line, 'row', ...row.cells));
  }

  // -- stage 4: what is delivered (3.6)

  /** The address of a thing in the package of a way of working (3.5, Packages). */
  static inPackage(address, pkg) {
    if (pkg === null) return address;
    if (address === pkg) return '.';
    return address.startsWith(`${pkg}#`) ? `.${address.slice(pkg.length)}` : address.slice(pkg.length + 1);
  }

  stage4() {
    const out = this.delivery;
    const rules = [];
    for (const part of this.parts.values()) rules.push(...part.rules);
    const ways = [];
    const knowHow = [];
    for (const part of this.parts.values()) for (const item of part.items) (item.kind === 'way' ? ways : knowHow).push(item);
    for (const skill of this.skills.values()) (skill.kind === 'way' ? ways : knowHow).push(skill);

    // E313: each rule that can reach itself on the graph of all `Replaces:` lines.
    for (const rule of this.rulesOnACycle(rules)) this.add('E313', rule.address);
    // E321: a pin that differs from the digest of the mounted part.
    for (const part of this.parts.values()) if (part.mount && part.mount.pin !== part.digest) this.add('E321', part.address);

    const replacers = new Map();
    for (const rule of rules) {
      for (const replaced of rule.replaces) {
        if (!replacers.has(replaced)) replacers.set(replaced, []);
        replacers.get(replaced).push(rule);
      }
    }
    const reachable = new Map();
    const reaches = (a, b) => {
      if (!reachable.has(a)) {
        const seen = new Set();
        const stack = [...a.replaces];
        while (stack.length) {
          const r = stack.pop();
          if (seen.has(r)) continue;
          seen.add(r);
          stack.push(...r.replaces);
        }
        reachable.set(a, seen);
      }
      return reachable.get(a).has(b);
    };

    const usedKnowHow = new Set();
    const met = new Set();
    const candidateOfSome = new Set();
    for (const w of ways) {
      const { part } = w;
      const pkg = this.packageOf(part.dir);
      const local = (address) => Reader.inPackage(address, pkg);
      const chain = [];
      for (let q = part; q; q = q.parent) {
        chain.unshift(q);
        if (q.dir === pkg) break;
      }
      const inChain = new Set(chain);

      // uses(w): the least set closed over the know-how that is followed.
      const uses = new Map();
      const stack = [w];
      while (stack.length) {
        for (const t of stack.pop().links) {
          if (uses.has(t.address)) continue;
          if (t.kind === 'know-how') { uses.set(t.address, t); stack.push(t.thing); }
          else if (USED_KINDS.has(t.kind)) uses.set(t.address, t);
        }
      }
      const used = new Set();
      const inFile = new Map();
      for (const t of uses.values()) {
        if (t.kind === 'know-how') used.add(t.thing);
        else if (t.kind === 'tool') { if (t.thing.skill.kind === 'know-how') used.add(t.thing.skill); }
        else {
          if (!inFile.has(t.loc)) inFile.set(t.loc, []);
          inFile.get(t.loc).push(t.thing);
        }
      }
      for (const k of used) usedKnowHow.add(k);
      const holds = (t) => {
        if (t.kind === 'part') return inChain.has(t.thing);
        if (t.kind === 'way') return t.thing === w;
        if (t.kind === 'know-how') return used.has(t.thing);
        if (t.kind === 'tool') return uses.has(t.address) || t.thing.skill === w;
        const things = inFile.get(t.loc);
        if (!things) return false;
        if (t.kind === 'information') return true;
        const p = t.thing;
        return things.some((a) => a.kind === 'information' || (p.index <= a.index && a.end <= p.end) || (a.index <= p.index && p.end <= a.end));
      };

      const candidates = new Map();
      for (const q of chain) {
        for (const rule of q.rules) {
          if (!rule.scoped) { candidates.set(rule, `inside ${q.address}`); continue; }
          for (const scope of rule.scopes) {
            if (!holds(scope.target)) continue;
            scope.holds = true;
            if (!candidates.has(rule)) candidates.set(rule, `named ${scope.target.address}`);
          }
        }
      }
      for (let c = chain.length - 1; c >= 0; c--) {
        const q = chain[c];
        for (const adopted of q.adopted) {
          const list = adopted.kind === 'rule' ? [adopted] : adopted.rules.filter((rule) => !rule.scoped);
          for (const rule of list) if (!candidates.has(rule)) candidates.set(rule, `adopted by ${q.address}`);
        }
      }

      const needs = [[w.digest, local(w.address)]];
      for (const t of uses.values()) {
        out.push(fact('uses', w.address, t.address));
        needs.push([t.thing.digest, local(t.address)]);
      }
      let delivered = 0;
      for (const [rule, reason] of candidates) {
        candidateOfSome.add(rule);
        out.push(fact('candidate', rule.address, w.address, reason));
        for (const replaced of rule.replaces) if (candidates.has(replaced)) met.add(`${rule.address}\n${replaced.address}`);
        const rivals = (replacers.get(rule) || []).filter((r) => candidates.has(r));
        if (!rivals.length) {
          out.push(fact('delivered', rule.address, w.address));
          needs.push([rule.digest, local(rule.address)]);
          (w.receives ||= []).push(rule);
          delivered++;
          continue;
        }
        const replacer = smallest(rivals, (a, b) => cmpBytes(local(a.address), local(b.address)));
        out.push(fact('replaced', rule.address, w.address, replacer.address));
        if (rivals.some((a, i) => rivals.some((b, j) => i < j && !reaches(a, b) && !reaches(b, a)))) this.add('E314', rule.address);
      }
      w.delivered = delivered;
      needs.sort((a, b) => cmpBytes(a[1], b[1]));
      w.need = `sha256:${sha256Hex(needs.map(([digest, address]) => `${digest}  ${address}\n`).join(''))}`;
      out.push(fact('need', w.address, w.need));
    }
    if (this.failed) return;

    // Notices.
    for (const info of this.infos.values()) {
      for (const passage of info.passages) {
        if (passage.record && passage.record.digest !== passage.record.way.need) this.add('N401', passage.address, passage.record.way.address);
      }
    }
    for (const rule of rules) {
      for (const replaced of rule.replaces) if (!met.has(`${rule.address}\n${replaced.address}`)) this.add('N402', rule.address, replaced.address);
      if (!rule.scoped && !candidateOfSome.has(rule)) this.add('N403', rule.address);
      for (const scope of rule.scopes) if (!scope.holds) this.add('N404', rule.address, scope.target.address);
    }
    for (const k of knowHow) if (!usedKnowHow.has(k)) this.add('N405', k.address);
    if (!this.parts.get('').profile) this.add('N406', '.');
  }

  /** The rules that lie on a cycle of `Replaces:` lines: the strongly connected components, found without recursion. */
  rulesOnACycle(rules) {
    const index = new Map();
    const low = new Map();
    const onStack = new Set();
    const stack = [];
    const found = [];
    let counter = 0;
    for (const root of rules) {
      if (index.has(root)) continue;
      const work = [[root, 0]];
      while (work.length) {
        const frame = work[work.length - 1];
        const [v] = frame;
        if (frame[1] === 0) {
          index.set(v, counter);
          low.set(v, counter++);
          stack.push(v);
          onStack.add(v);
        }
        if (frame[1] < v.replaces.length) {
          const next = v.replaces[frame[1]++];
          if (!index.has(next)) work.push([next, 0]);
          else if (onStack.has(next)) low.set(v, Math.min(low.get(v), index.get(next)));
          continue;
        }
        work.pop();
        if (work.length) {
          const parent = work[work.length - 1][0];
          low.set(parent, Math.min(low.get(parent), low.get(v)));
        }
        if (low.get(v) !== index.get(v)) continue;
        const component = [];
        let member;
        do {
          member = stack.pop();
          onStack.delete(member);
          component.push(member);
        } while (member !== v);
        if (component.length > 1 || v.replaces.includes(v)) found.push(...component);
      }
    }
    return found;
  }

  // -- 3.9 the pages of the profile pages-3

  /** The pages of a valid state: from each path to the page's text. */
  pages() {
    const pages = new Map();
    if (!this.valid) return pages;
    const things = [];
    for (const part of this.parts.values()) things.push(...part.items);
    things.push(...this.skills.values());
    for (const part of this.parts.values()) {
      if (!this.hasPage(part.dir)) continue;
      const pkg = this.packageOf(part.dir);
      pages.set(joinPath(part.dir, 'INDEX.md'), this.page(part, pkg, things));
    }
    return pages;
  }

  page(q, pkg, things) {
    const local = (address) => Reader.inPackage(address, pkg);
    const sorted = (list) => list.slice().sort((a, b) => cmpBytes(local(a.address), local(b.address)));
    const destination = (path) => path.replace(/[% ()<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
    const linkText = (text) => text.replace(/[\\[\]]/g, '\\$&');
    const relative = (path) => {
      const from = q.dir === '' ? [] : q.dir.split('/');
      const to = path.split('/');
      let common = 0;
      while (common < from.length && common < to.length - 1 && from[common] === to[common]) common++;
      return [...new Array(from.length - common).fill('..'), ...to.slice(common)].join('/');
    };
    const also = (thing) => (thing.names ? ` Also: ${[...thing.names].sort(cmpBytes).join('; ')}.` : '');
    const link = (thing) => (thing.isSkill ? destination(relative(thing.f.path)) : `AGENTS.md#${thing.slug}`);
    const entry = (thing) => `- [${linkText(local(thing.address))}](${link(thing)})`;

    const blocks = [
      `# ${q.title}`,
      'This page is a list and not the work itself. Before you act, open the way of working that fits and follow its steps. '
        + 'If no line here fits the task, go up one page and look in another part.',
    ];
    const below = sorted([...this.parts.values()].filter((part) => part.parent === q));
    if (below.length) {
      blocks.push('## Parts', below.map((part) => `- [${linkText(part.title)}](${destination(relative(joinPath(part.dir, this.hasPage(part.dir) ? 'INDEX.md' : 'AGENTS.md')))})`).join('\n'));
    }
    const own = sorted(things.filter((thing) => thing.part === q));
    const ways = own.filter((thing) => thing.kind === 'way');
    const knowHow = own.filter((thing) => thing.kind === 'know-how');
    if (ways.length) {
      blocks.push('## Ways of working', ways.map((w) => `${entry(w)}: ${w.description}${also(w)} (rules ${w.delivered}, need ${shortDigest(w.need)})`).join('\n'));
    }
    if (knowHow.length) {
      blocks.push('## Know-how', knowHow.map((k) => `${entry(k)}${k.description === '' ? '' : `: ${k.description}`}${also(k)} (text ${shortDigest(k.digest)})`).join('\n'));
    }
    const receivers = new Map();
    for (const w of ways) {
      for (const rule of w.receives || []) {
        if (!receivers.has(rule)) receivers.set(rule, []);
        receivers.get(rule).push(w);
      }
    }
    if (receivers.size) {
      blocks.push('## Rules delivered here', sorted([...receivers.keys()]).map((rule) => {
        const to = receivers.get(rule);
        const reach = to.length === ways.length ? 'to every way of working' : `only to: ${to.map((w) => local(w.address)).join(', ')}`;
        const where = `[${linkText(local(rule.address))}](${destination(relative(rule.f.path))}#${rule.slug})`;
        return `- ${rule.title} (${where}). Delivered here ${reach}.`;
      }).join('\n'));
    }
    const body = `${blocks.join('\n\n')}\n`;
    return `<!-- BASE view pages-3 sha256:${sha256Hex(body)} -->\n${body}`;
  }
}

/**
 * The one test of whether stage 0 ignores a path (3.1), given a function that returns the bytes of a face of the
 * state, or undefined where the state has no such file. Every reader of a state asks this test and no other, so
 * that no two of them ignore different paths.
 */
export function createStage0IgnoreFilter(getFaceBytes) {
  const r = new Reader(new Map(), [], []);
  const root = getFaceBytes('AGENTS.md');
  const patterns = (root && r.faceAtStage0(root, true)?.patterns) || [];
  if (!patterns.length) return () => false;
  const names = new Set(patterns.filter((p) => p[0] !== '/'));
  const paths = patterns.filter((p) => p[0] === '/').map((p) => p.slice(1));
  const declared = new Map();
  const isDeclared = (dir) => {
    if (!declared.has(dir)) {
      const face = getFaceBytes(`${dir}/AGENTS.md`);
      declared.set(dir, Boolean(face && r.faceAtStage0(face, false)?.declared));
    }
    return declared.get(dir);
  };
  const testedPath = (path) => {
    for (let cut = path.indexOf('/'); cut >= 0; cut = path.indexOf('/', cut + 1)) {
      if (isDeclared(path.slice(0, cut))) return path.slice(0, cut);
    }
    return path;
  };
  return (path) => {
    const tested = testedPath(path);
    return tested.split('/').some((s) => names.has(s)) || paths.some((q) => tested === q || tested.startsWith(`${q}/`));
  };
}

/**
 * M: the facts of a state (3.7), and with `pages` the pages of 3.9.
 * @param {Map<string, Buffer>} files the map F @param {string[]} other the set X @param {string[]} dots the set D
 * @returns {{ facts: string, pages: () => Map<string, string> }}
 */
export function read(files, other = [], dots = []) {
  const reader = new Reader(files, other, dots);
  const facts = reader.read();
  return { facts, pages: () => reader.pages() };
}
