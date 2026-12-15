// The header of a skill file (3.7 of the design, clauses (a) to (h)): a line scanner that takes two values, `name` and
// `description`, and gives every other key to the facts as an opaque value; and the header of an information file,
// each of whose lines gives a `meta` line or nothing. A fault a person wrote is a finding, never a throw.
//
// The scanner reads in two passes. The first cuts the header into the blocks of its keys (clauses (a), (b), (d)) and
// tracks quotes and flow brackets on every line of every block, refusing in column 1 what clause (c) refuses. The
// second reads the value of each block: the five scalar forms of (e) (header-scalar.mjs), the four rules of (f), the
// keys of (g), and the tests of (h).

import { sha256Hex } from '../hash.mjs';
import { BLANK, flowSequence, isCommentText, keyLine, readScalar, spacesOf } from './header-scalar.mjs';
import { subsetFault } from './header-subset.mjs';
import { trim } from './tool.mjs';

/**
 * @typedef {object} Finding
 * @property {string} code
 * @property {string} argument as the register gives it: the key for N413, empty for the others
 * @property {string} message the variable part of the message: the clause and the form for E250, the repair for
 *   E255 at `metadata.base-kind`; empty otherwise
 */
/** @typedef {{ value: string, line: number }} Value */
/** @typedef {{ key: string, value: string, line: number }} Meta */
/** @typedef {{ remark: string, key: string }} Remark */
/**
 * @typedef {object} Header
 * @property {number} close the index in `lines` of the closing `---` line, or -1
 * @property {Value | null} name with the line of its key, counted from 1
 * @property {Value | null} description
 * @property {Meta[]} metas the opaque keys and the keys of a harness, in written order
 * @property {Finding[]} findings E250 alone, or any of E251, E252, E253, E255 and N413
 * @property {Remark[]} remarks
 */
/** @typedef {import('./header-scalar.mjs').HLine} HLine */
/** @typedef {{ key: string, line: number, raw: string, rest: string, lines: HLine[] }} Block rest: after the colon */
/** @typedef {{ quote: string, flow: number, last: string, nodeStart: boolean }} Lexer */
/** @typedef {{ i: number, text: string, nodeStart: boolean, last: string }} Step the reading of one line */
/**
 * @typedef {object} Pass the state of the first pass
 * @property {Block[]} blocks
 * @property {Block | null} cur
 * @property {Lexer} lx
 * @property {number} textIndent a line indented more than this column is text; -1 when no scalar holds the lines
 * @property {number} pending the same column for a value that starts on the next line, or -1
 */
/** @typedef {Omit<Header, 'close'>} Values */

const CLOSERS = /^[\]}][\]} \t]*(?:[ \t]#.*)?$/;
const NOT_VERIFIED = 'opaque block not verified';
const KIND_MOVED = 'this key left the format in 2.0: remove it and write `Use when: (followed only)` under the title';
const MISSING = 'a header missing: line 1 is not `---`';
const NOT_CLOSED = 'a header not closed: no line `---` follows line 1';
const INFO_LINE = /^([a-z][a-z0-9-]*): (.*)$/;
const INFO_RESERVED = /^(base-[a-z0-9-]*):(?:[ \t]|$)/;
const INFO_PLAIN_FIRST_REFUSED = new Set(' \t"\'[]{}>|*&!%@#,-?`');

/** A refusal of the scanner (E250); caught in scanHeader, never seen by a caller. */
class Refusal extends Error {}

/** @param {string} message @returns {Finding} */
const e250 = (message) => ({ code: 'E250', argument: '', message });

/** @param {string} key @returns {Finding} */
const e255 = (key) => ({ code: 'E255', argument: '', message: key === 'metadata.base-kind' ? KIND_MOVED : '' });

/** @param {Lexer} lx @returns {boolean} */
const isOpen = (lx) => lx.quote !== '' || lx.flow > 0;

/** @param {string} text @param {number} i @returns {boolean} */
const endsWord = (text, i) => i >= text.length || text[i] === ' ' || text[i] === '\t';

/** @param {Step} st */
function skipWord(st) {
  while (st.i < st.text.length && st.text[st.i] !== ' ' && st.text[st.i] !== '\t') st.i++;
}

/**
 * One character while a quote is open: it closes by the quoting rules of (e).
 * @param {Lexer} lx
 * @param {Step} st
 */
function stepQuote(lx, st) {
  const c = st.text[st.i];
  if ((lx.quote === '"' && c === '\\') || (lx.quote === "'" && c === "'" && st.text[st.i + 1] === "'")) st.i++;
  else if (c === lx.quote) {
    lx.quote = '';
    st.nodeStart = false;
    st.last = 'closed';
  }
  st.i++;
}

/**
 * One character inside a flow collection: brackets are counted, and a node starts after `[`, `{`, `,` or `: `.
 * @param {Lexer} lx
 * @param {Step} st
 */
function stepFlow(lx, st) {
  const c = st.text[st.i];
  if (st.nodeStart && (c === '!' || c === '&')) {
    skipWord(st);
    return;
  }
  if (c === '[' || c === '{') {
    lx.flow++;
    st.nodeStart = true;
  } else if (c === ']' || c === '}') {
    lx.flow--;
    st.nodeStart = false;
    st.last = 'closed';
  } else if (c === ',' || (c === ':' && endsWord(st.text, st.i + 1))) st.nodeStart = true;
  else if (st.nodeStart && (c === '"' || c === "'")) lx.quote = c;
  else st.nodeStart = false;
  st.i++;
}

/**
 * One character of block structure: a quote or a flow bracket opens only where a node starts (rule *Structure*).
 * @param {Lexer} lx
 * @param {Step} st
 */
function stepBlock(lx, st) {
  const c = st.text[st.i];
  if (st.nodeStart && (c === '!' || c === '&')) {
    skipWord(st);
    return;
  }
  if (st.nodeStart && (c === '-' || c === '?') && endsWord(st.text, st.i + 1)) st.last = 'dash';
  else if (st.nodeStart && '"\'[{'.includes(c)) {
    if (c === '[' || c === '{') lx.flow = 1;
    else lx.quote = c;
    st.last = '';
  } else {
    st.nodeStart = c === ':' && endsWord(st.text, st.i + 1);
    st.last = st.nodeStart ? 'key' : 'plain';
  }
  st.i++;
}

/**
 * Reads one line of structure; `lx.last` then says how it ends: `plain`, `key`, `dash`, `closed`, or empty.
 * @param {Lexer} lx
 * @param {string} text the line without its indentation
 * @param {boolean} nodeStart whether a node may start at its first character; inside a flow collection the line
 *   goes on from where the line above ended
 * @returns {string} the line with its comment cut
 */
function lexLine(lx, text, nodeStart) {
  /** @type {Step} */
  const st = { i: 0, text, nodeStart: lx.quote === '' && lx.flow > 0 ? lx.nodeStart : nodeStart, last: '' };
  while (st.i < st.text.length) {
    const c = st.text[st.i];
    if (lx.quote !== '') stepQuote(lx, st);
    else if (c === '#' && (st.i === 0 || endsWord(st.text, st.i - 1))) st.text = st.text.slice(0, st.i);
    else if (c === ' ' || c === '\t') st.i++;
    else if (lx.flow > 0) stepFlow(lx, st);
    else stepBlock(lx, st);
  }
  lx.last = isOpen(lx) ? '' : st.last;
  lx.nodeStart = st.nodeStart;
  return st.text;
}

/**
 * The column that the lines of a scalar ending on this line must be indented more than: the key on the line whose
 * value it is, else the last `-` of the line; -1 when the line holds neither.
 * @param {string} raw
 * @returns {number}
 */
function blockColumn(raw) {
  let column = spacesOf(raw);
  let rest = raw.slice(column);
  let dash = -1;
  while (rest === '-' || rest.startsWith('- ')) {
    dash = column;
    const step = 1 + spacesOf(rest.slice(1));
    column += step;
    rest = rest.slice(step);
  }
  const hash = rest.search(/[ \t]#/);
  const core = trim(hash < 0 ? rest : rest.slice(0, hash));
  return core !== '' && /:(?:[ \t]|$)/.test(core) ? column : dash;
}

/**
 * After a line of structure: does a block scalar or a plain scalar hold the lines below it (rule *Text* of (c))?
 * @param {Pass} pass
 * @param {string} raw
 * @param {boolean} top whether the line is a key line in column 1
 */
function after(pass, raw, top) {
  const before = pass.pending;
  pass.pending = -1;
  const lx = pass.lx;
  if (isOpen(lx)) return;
  if (lx.last === 'key' || lx.last === 'dash') {
    pass.pending = top ? 0 : blockColumn(raw);
    return;
  }
  if (lx.last !== 'plain') return;
  const column = top ? 0 : blockColumn(raw);
  if (column >= 0) pass.textIndent = column;
  else pass.textIndent = before >= 0 ? before : spacesOf(raw) - 1;
}

/**
 * The form clause (c) names for a line in column 1 that starts no key, or empty.
 * @param {string} text
 * @returns {string}
 */
function refusedForm(text) {
  if (text.startsWith('? ')) return 'a line that starts with `? `';
  if (text.startsWith('{') || text.startsWith('[')) return 'a flow collection in column 1';
  if (text === '...') return 'the line `...`';
  if (text.startsWith('--- ')) return 'a line `---` with content';
  if (text.startsWith('%')) return 'a directive';
  return '';
}

/**
 * A line in column 1 while a quote or a flow collection is open (E250, but for a line of closing brackets), or a
 * comment of (h); true where the line is taken.
 * @param {Pass} pass
 * @param {string} text
 * @param {number} line
 * @returns {boolean}
 */
function closesOrComments(pass, text, line) {
  const lx = pass.lx;
  if (lx.quote !== '') throw new Refusal('clause (c): a line in column 1 while a quoted scalar is open');
  if (lx.flow > 0 && !CLOSERS.test(text)) throw new Refusal('clause (c): a line in column 1 while a flow collection is open');
  if (lx.flow === 0 && !text.startsWith('#')) return false;
  pass.cur?.lines.push({ text, line, kind: lx.flow > 0 ? 'closer' : 'comment' });
  if (lx.flow > 0) {
    lexLine(lx, text, false);
    pass.pending = -1;
  }
  return true;
}

/**
 * A line in column 1: a key line, a `-` line, a comment, a line of closing brackets, or E250.
 * @param {Pass} pass
 * @param {string} text
 * @param {number} line
 */
function columnOne(pass, text, line) {
  const lx = pass.lx;
  if (closesOrComments(pass, text, line)) return;
  if (text === '-' || text.startsWith('- ')) {
    if (!pass.cur) throw new Refusal('clause (c): a sequence entry before the first key');
    pass.cur.lines.push({ text, line, kind: 'structure' });
    lexLine(lx, text, true);
    after(pass, text, false);
    return;
  }
  const refused = refusedForm(text);
  if (refused !== '') throw new Refusal(`clause (c): ${refused}`);
  const key = keyLine(text);
  if (!key) throw new Refusal('clause (c): a line in column 1 that is no key line');
  if (pass.blocks.some((block) => block.key === key.key)) throw new Refusal(`clause (d): the key \`${key.key}\` twice`);
  pass.cur = { key: key.key, line, raw: text, rest: key.rest, lines: [] };
  pass.blocks.push(pass.cur);
  lexLine(lx, key.rest, true);
  if (!isOpen(lx) && lx.last === '') lx.last = 'key';
  after(pass, text, true);
}

/**
 * The first pass: the blocks of the keys, in written order, each line marked with how it was read.
 * @param {string[]} lines
 * @param {number} close
 * @returns {Block[]}
 */
function structure(lines, close) {
  /** @type {Pass} */
  const pass = { blocks: [], cur: null, lx: { quote: '', flow: 0, last: '', nodeStart: false }, textIndent: -1, pending: -1 };
  for (let i = 1; i < close; i++) {
    const text = lines[i];
    const line = i + 1;
    const ind = spacesOf(text);
    if (BLANK.test(text)) pass.cur?.lines.push({ text, line, kind: 'blank' });
    else if (pass.textIndent >= 0 && ind > pass.textIndent) pass.cur?.lines.push({ text, line, kind: 'text' });
    else if (ind === 0) {
      pass.textIndent = -1;
      columnOne(pass, text, line);
    } else if (pass.cur) {
      pass.textIndent = -1;
      const open = isOpen(pass.lx);
      pass.cur.lines.push({ text, line, kind: open ? 'open' : 'structure' });
      lexLine(pass.lx, text.slice(ind), !open);
      after(pass, text, false);
    } else if (!isCommentText(text)) throw new Refusal('clause (b): an indented line before the first key');
  }
  return pass.blocks;
}

/**
 * `sha256:` and the digest of the lines of a block, the key line included, joined by line feeds; the blank lines and
 * the comment lines in column 1 that end the block are no line of it.
 * @param {string} raw the key line
 * @param {HLine[]} lines
 * @returns {string}
 */
function digestOf(raw, lines) {
  let end = lines.length;
  while (end > 0 && (lines[end - 1].kind === 'blank' || lines[end - 1].kind === 'comment')) end--;
  return `sha256:${sha256Hex([raw, ...lines.slice(0, end).map((l) => l.text)].join('\n'))}`;
}

/**
 * A flow collection whose brackets close on the key's line (rule 3), as written without its comment; or null.
 * @param {string} head
 * @returns {string | null}
 */
function inLine(head) {
  /** @type {Lexer} */
  const lx = { quote: '', flow: 0, last: '', nodeStart: true };
  const cut = lexLine(lx, head, true);
  return isOpen(lx) || lx.last !== 'closed' ? null : trim(cut);
}

/**
 * The value an opaque block gives by rules 1, 3 and 4 of (f), and whether `check` gives the remark.
 * @param {string} raw the key line
 * @param {string} rest the text after the colon
 * @param {HLine[]} lines
 * @param {number} n the column of the key
 * @returns {{ value: string, remark: boolean }}
 */
function opaqueValue(raw, rest, lines, n) {
  const head = rest.replace(/^[ \t]+/, '');
  const quiet = lines.every((l) => l.kind === 'blank' || l.kind === 'comment' || (l.kind === 'structure' && isCommentText(l.text)));
  if (head.startsWith('[') || head.startsWith('{')) {
    const written = quiet ? inLine(head) : null;
    return { value: written ?? digestOf(raw, lines), remark: false };
  }
  const read = readScalar(rest, lines, n);
  if (read.ok) return { value: read.value, remark: false };
  if (!read.scalar) return { value: digestOf(raw, lines), remark: false };
  const oneLine = head !== '' && !head.startsWith('#') && quiet;
  return { value: oneLine ? trim(head) : digestOf(raw, lines), remark: true };
}

/**
 * The sub-keys of a mapping of one level (rule 2), each with its own block; null where the block is no such mapping.
 * @param {HLine[]} lines
 * @returns {Block[] | null}
 */
function mappingOf(lines) {
  const first = lines.find((l) => l.kind !== 'blank' && l.kind !== 'comment');
  if (!first || first.kind !== 'structure') return null;
  const m = spacesOf(first.text);
  /** @type {Block[]} */
  const subs = [];
  for (const l of lines) {
    const s = spacesOf(l.text);
    if (l.kind === 'structure' && s <= m) {
      const key = s === m ? keyLine(l.text.slice(m)) : null;
      if (!key) return null;
      subs.push({ key: key.key, line: l.line, raw: l.text, rest: key.rest, lines: [] });
    } else if (subs.length > 0) subs[subs.length - 1].lines.push(l);
  }
  return subs;
}

/**
 * @param {Values} out
 * @param {string} key
 * @param {{ value: string, remark: boolean }} given
 * @param {number} line
 */
function pushMeta(out, key, given, line) {
  out.metas.push({ key, value: given.value, line });
  if (given.remark) out.remarks.push({ remark: NOT_VERIFIED, key });
}

/**
 * E255 for each key that starts with `base-` on a line of structure of a block, at any depth: a key line of (a) after
 * the line's indentation and its `- ` entries. Lines of text and of an open quote or flow collection hold no key.
 * @param {string} key the key of the block, for the message
 * @param {HLine[]} lines
 * @param {Values} out
 */
function reservedBelow(key, lines, out) {
  for (const l of lines) {
    if (l.kind !== 'structure') continue;
    let text = l.text.slice(spacesOf(l.text));
    while (text === '-' || text.startsWith('- ')) text = text.slice(1 + spacesOf(text.slice(1)));
    const sub = keyLine(text);
    if (sub && sub.key.startsWith('base-')) out.findings.push(e255(`${key}.${sub.key}`));
  }
}

/**
 * An opaque key (f): its `meta` lines, a mapping of one level giving one per sub-key. A key that starts with `base-`
 * is reserved at every depth of the block (h).
 * @param {Block} block
 * @param {Values} out
 */
function opaqueBlock(block, out) {
  const head = block.rest.replace(/^[ \t]+/, '');
  const subs = head === '' || head.startsWith('#') ? mappingOf(block.lines) : null;
  if (!subs) {
    reservedBelow(block.key, block.lines, out);
    pushMeta(out, block.key, opaqueValue(block.raw, block.rest, block.lines, 0), block.line);
    return;
  }
  const seen = new Set();
  for (const sub of subs) {
    const key = `${block.key}.${sub.key}`;
    if (sub.key.startsWith('base-')) out.findings.push(e255(key));
    else {
      if (seen.has(sub.key)) out.remarks.push({ remark: NOT_VERIFIED, key });
      seen.add(sub.key);
      reservedBelow(key, sub.lines, out);
      pushMeta(out, key, opaqueValue(sub.raw, sub.rest, sub.lines, spacesOf(sub.raw)), sub.line);
    }
  }
}

/**
 * A block sequence of scalars, joined by a comma and a space; or the form it has instead. A comment line between two
 * entries is no node.
 * @param {HLine[]} lines
 * @returns {{ value: string } | { form: string }}
 */
function blockSequence(lines) {
  const form = { form: 'a sequence of other nodes than scalars' };
  const first = lines.find((l) => l.kind !== 'blank' && l.kind !== 'comment');
  const d = first ? spacesOf(first.text) : 0;
  /** @type {Array<{ rest: string, lines: HLine[] }>} */
  const entries = [];
  for (const l of lines) {
    const s = spacesOf(l.text);
    const t = l.text.slice(d);
    if (l.kind === 'structure' && s === d && (t === '-' || t.startsWith('- '))) entries.push({ rest: t.slice(1), lines: [] });
    else if (entries.length > 0 && (l.kind !== 'structure' || s > d)) entries[entries.length - 1].lines.push(l);
    else if (l.kind !== 'blank' && l.kind !== 'comment' && !isCommentText(l.text)) return form;
  }
  const values = [];
  for (const entry of entries) {
    const read = readScalar(entry.rest, entry.lines, d);
    if (!read.ok) return form;
    values.push(read.value);
  }
  return { value: values.join(', ') };
}

/**
 * A key a harness reads as a permission or a hook (g), with N413: a scalar or a sequence of scalars, given in clear;
 * a block mapping, as a harness writes its hooks, given by the digest of rule 4 of (f), its keys reserved as in an
 * opaque block.
 * @param {Block} block
 * @param {Values} out
 */
function harnessBlock(block, out) {
  const head = block.rest.replace(/^[ \t]+/, '');
  /** @type {{ value: string } | { form: string }} */
  let given;
  if ((head === '' || head.startsWith('#')) && mappingOf(block.lines) !== null) {
    reservedBelow(block.key, block.lines, out);
    given = { value: digestOf(block.raw, block.lines) };
  } else if (head.startsWith('[')) {
    const items = flowSequence(head, block.lines);
    given = items === null ? { form: 'a flow sequence of other nodes than scalars' } : { value: items.join(', ') };
  } else {
    const read = readScalar(block.rest, block.lines, 0);
    if (read.ok) given = { value: read.value };
    else given = read.form === 'a sequence' ? blockSequence(block.lines) : { form: read.form };
  }
  if ('form' in given) throw new Refusal(`clause (g): \`${block.key}\` is ${given.form}`);
  out.metas.push({ key: block.key, value: given.value, line: block.line });
  out.findings.push({ code: 'N413', argument: block.key, message: '' });
}

/**
 * `name` or `description` (e): one of the five scalar forms, else E250 with the form named.
 * @param {Block} block
 * @param {Values} out
 */
function twoValues(block, out) {
  const read = readScalar(block.rest, block.lines, 0, true);
  if (!read.ok) throw new Refusal(`clause (e): \`${block.key}\` is ${read.form}`);
  const value = { value: read.value, line: block.line };
  if (block.key === 'name') out.name = value;
  else out.description = value;
}

/**
 * The second pass: the value of each block, then the tests of (h).
 * @param {Block[]} blocks
 * @param {string} folderName
 * @param {Set<string>} harness
 * @returns {Values}
 */
function readBlocks(blocks, folderName, harness) {
  /** @type {Values} */
  const out = { name: null, description: null, metas: [], findings: [], remarks: [] };
  for (const block of blocks) {
    if (block.key === 'name' || block.key === 'description') twoValues(block, out);
    else if (block.key.startsWith('base-')) out.findings.push(e255(block.key));
    else if (harness.has(block.key)) harnessBlock(block, out);
    else opaqueBlock(block, out);
  }
  /** @param {string} code @returns {Finding} */
  const finding = (code) => ({ code, argument: '', message: '' });
  if (out.name?.value.includes('](') || out.description?.value.includes('](')) out.findings.push(finding('E251'));
  if (out.name?.value !== folderName) out.findings.push(finding('E252'));
  if (!out.description?.value) out.findings.push(finding('E253'));
  return out;
}

/**
 * The two readers of a header, behind one switch (measure M57): `opaque`, the opaque blocks of DV10 A', which give
 * every key outside the two values a value by rules 1 to 4 of (f); `subset`, which first refuses with E250 a header
 * not written inside the closed YAML subset of header-subset.mjs, then reads it the same way. The integration sets
 * READER to the one the measure names.
 * @typedef {'opaque' | 'subset'} HeaderReader
 */
/** @type {HeaderReader} */
export const READER = 'subset';

/**
 * The header of a skill file, read by clauses (a) to (h). An E250 stops the reading: it is then the one finding,
 * and nothing is read.
 * @param {string[]} lines the lines of the file, without their line ends
 * @param {string} folderName the name of the skill folder
 * @param {Iterable<string>} harnessKeys the keys of `harness-keys.tsv`
 * @param {HeaderReader} [reader] READER, or the other one for the measure and its tests
 * @returns {Header}
 */
export function scanHeader(lines, folderName, harnessKeys, reader = READER) {
  /** @type {Values} */
  const nothing = { name: null, description: null, metas: [], findings: [], remarks: [] };
  if (lines[0] !== '---') return { close: -1, ...nothing, findings: [e250(MISSING)] };
  const close = lines.indexOf('---', 1);
  if (close < 0) return { close: -1, ...nothing, findings: [e250(NOT_CLOSED)] };
  const fault = reader === 'subset' ? subsetFault(lines.slice(1, close)) : null;
  if (fault) return { close, ...nothing, findings: [e250(`the closed subset: ${fault.form} (line ${fault.line})`)] };
  try {
    return { close, ...readBlocks(structure(lines, close), folderName, new Set(harnessKeys)) };
  } catch (error) {
    if (error instanceof Refusal) return { close, ...nothing, findings: [e250(error.message)] };
    throw error;
  }
}

/**
 * A value of the header of an information file, plain or double-quoted (Annex A, `hvalue`), unquoted; or null.
 * @param {string} value
 * @returns {string | null}
 */
function infoValue(value) {
  if (value.startsWith('"')) {
    if (value.length < 2 || !value.endsWith('"')) return null;
    // Linear scan: avoids regex backtracking stack overflow on multi-megabyte values (X225).
    const out = [];
    for (let i = 1; i < value.length - 1; i++) {
      const ch = value[i];
      if (ch === '"') return null;
      if (ch === '\\') {
        const next = value[++i];
        if (i >= value.length - 1 || (next !== '"' && next !== '\\')) return null;
        out.push(next);
      } else {
        out.push(ch);
      }
    }
    return out.join('');
  }
  if (value === '' || INFO_PLAIN_FIRST_REFUSED.has(value[0])) return null;
  return value.includes(': ') || value.includes(' #') || /[: \t]$/.test(value) ? null : value;
}

/**
 * The header of an information file (F: 3.4, an information file, step 1): each line between the two `---` lines of
 * the form `key: value` whose key does not start with `base-` gives a `meta` line; a line whose key starts with
 * `base-` gives N422 with the key, and is read no further; every other line gives nothing and raises nothing. A
 * header left open is E250; a file whose line 1 is not `---` has no header (`close` -1, nothing).
 * @param {string[]} lines
 * @returns {{ close: number, metas: Meta[], findings: Finding[], notices: Array<Finding & { line: number }> }}
 */
export function scanInformationHeader(lines) {
  if (lines[0] !== '---') return { close: -1, metas: [], findings: [], notices: [] };
  const close = lines.indexOf('---', 1);
  if (close < 0) return { close: -1, metas: [], findings: [e250(NOT_CLOSED)], notices: [] };
  /** @type {Meta[]} */
  const metas = [];
  /** @type {Array<Finding & { line: number }>} */
  const notices = [];
  for (let i = 1; i < close; i++) {
    const reserved = INFO_RESERVED.exec(lines[i]);
    if (reserved) {
      notices.push({ code: 'N422', argument: reserved[1], message: '', line: i + 1 });
      continue;
    }
    const m = INFO_LINE.exec(lines[i]);
    const value = m ? infoValue(m[2]) : null;
    if (m && value !== null) metas.push({ key: m[1], value, line: i + 1 });
  }
  return { close, metas, findings: [], notices };
}
