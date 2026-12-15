#!/usr/bin/env node
// The examples of specs/format.md: each clause of test/checks/clauses.tsv that vectors.jsonl plays shows one vector of
// that clause, one with a finding and the fewest lines of plain text, as a block after the paragraph that states the clause: its
// id, its files (their text when they hold at most 16 lines, else their paths and line counts, the bytes being in the
// suite), then the `finding`, `out`, `gap` and `state` lines of its facts, at most 12. The vectors stay the pinned
// archive; the blocks are written from them, so an example cannot say other than its vector.
//
//   node scripts/format-examples.mjs           write the blocks into specs/format.md (a generated part of it)
//   node scripts/format-examples.mjs --check   say each difference between the blocks and the vectors; write nothing

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { cmpBytes } from '../src/core/order.mjs';
import { isStartedScript } from './lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = 'specs/format.md';
const BEGIN = '<!-- example: ';
const END = '<!-- end of the example -->';
const SHOWN = new Set(['finding', 'out', 'gap', 'state']);
const MOST_LINES = 16;
const MOST_FACTS = 12;

/**
 * Clauses whose name in the suite is not the bold start of a paragraph of the text: the paragraph that states each
 * now (a section's own clause is stated by the first paragraph under its heading, written here with `§`).
 */
const ANCHORS = new Map([
  ['3.2 A state that is invalid in stage 4', 'Out, gaps and the state, in the facts'],
  ['3.2 F6. No limit on size', 'F6. One limit on size'],
  ['3.2 Stages', '§'],
  ["3.3 A reader normalises with the suite's tables, never with its runtime's", "A reader normalises with the suite's tables"],
  ['3.4 The field zone', 'The field block'],
  ['3.4 The run under a heading', 'The lines of a thing'],
  ['3.6 What is delivered', '§'],
  ['3.7 The facts', '§'],
  ['3.9 Views', '§'],
  ['3.9 Where a page stands', 'What a page is on disk'],
]);

/** The clauses that vectors.jsonl plays, in the order of the table. */
function clauses() {
  const lines = readFileSync(join(ROOT, 'test/checks/clauses.tsv'), 'utf8').split('\n');
  if (lines[0] !== 'clause\tfile\tmechanisms\tholds') throw new Error('test/checks/clauses.tsv: line 1 is not clause, file, mechanisms, holds; scripts/format-examples.mjs reads that header');
  return lines.slice(1).filter(Boolean).map((l) => l.split('\t')).filter((c) => c[1] === 'vectors.jsonl').map((c) => c[0]);
}

/**
 * Whether a text holds no control character but the line feed and the tab, no delete and no byte order mark.
 * @param {string} text
 */
function plainText(text) {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if ((c < 0x20 && c !== 0x0a && c !== 0x09) || c === 0x7f || c === 0xfeff) return false;
  }
  return true;
}

/**
 * The files of a vector as text, or null where one is no plain text: not UTF-8, a control character other than the
 * line feed and the tab, no final line feed.
 * @param {Record<string, string>} files
 * @returns {Array<[string, string]> | null}
 */
function plainFiles(files) {
  /** @type {Array<[string, string]>} */
  const out = [];
  for (const [path, b64] of Object.entries(files).sort(([a], [b]) => cmpBytes(a, b))) {
    const bytes = Buffer.from(b64, 'base64');
    const text = bytes.toString('utf8');
    if (!Buffer.from(text, 'utf8').equals(bytes) || !plainText(text) || !text.endsWith('\n')) return null;
    if (!plainText(path) || path.includes('\n')) return null;
    out.push([path, text]);
  }
  return out;
}

/** @typedef {{ id: string, files: Array<[string, string]>, facts: string[], lines: number, size: number }} Example */

/** One with a finding line, the point of most clauses, first. @param {Example} e */
const silent = (e) => (e.facts.some((l) => l.startsWith('["finding"')) ? 0 : 1);

/** Whether an example comes before another: one with a finding, then fewer lines, fewer bytes, the smaller id. @param {Example} a @param {Example} b */
const before = (a, b) => silent(a) - silent(b) || a.lines - b.lines || a.size - b.size || cmpBytes(a.id, b.id);

/**
 * The example of each clause: of its vectors whose files are plain text, one with a finding where there is one, and
 * of those the one with the fewest lines.
 * @returns {Map<string, Example>}
 */
function examples() {
  const gz = readFileSync(join(ROOT, 'suite/vectors.jsonl.gz'));
  /** @type {Map<string, Example>} */
  const best = new Map();
  for (const line of gunzipSync(gz).toString('utf8').split('\n')) {
    if (line === '') continue;
    const v = JSON.parse(line);
    if (typeof v.facts !== 'string') continue;
    const files = plainFiles(v.files);
    if (!files) continue;
    const lines = files.reduce((n, [, t]) => n + t.split('\n').length - 1, 0);
    const size = files.reduce((n, [p, t]) => n + Buffer.byteLength(p) + Buffer.byteLength(t), 0);
    const facts = v.facts.split('\n').filter((/** @type {string} */ l) => l !== '' && SHOWN.has(String(JSON.parse(l)[0])));
    const candidate = { id: v.id, files, facts, lines, size };
    const held = best.get(v.clause);
    if (!held || before(candidate, held) < 0) best.set(v.clause, candidate);
  }
  return best;
}

/** The fence of a block: backticks, as every fence of the text, one more than the longest run that starts a line of its content. @param {string[]} lines */
function fenceOf(lines) {
  const longest = Math.max(2, ...lines.map((l) => /^ {0,3}(`+)/.exec(l)?.[1].length ?? 0));
  return '`'.repeat(longest + 1);
}

/**
 * The lines of the block of one clause, indented for a list item.
 * @param {string} clause @param {Example} ex @param {string} indent
 */
function blockOf(clause, ex, indent) {
  const files = ex.lines <= MOST_LINES
    ? ex.files.flatMap(([path, text]) => [`-- ${path}`, ...text.slice(0, -1).split('\n')])
    : ex.files.map(([path, text]) => `-- ${path} (${text.split('\n').length - 1} lines, in the suite)`);
  const facts = ex.facts.length <= MOST_FACTS ? ex.facts : [...ex.facts.slice(0, MOST_FACTS), `(and ${ex.facts.length - MOST_FACTS} more such lines)`];
  const body = [...files, '-- facts: the finding, out, gap and state lines', ...facts];
  const fence = fenceOf(body);
  const lines = [`${BEGIN}${clause} -->`, `*Example:* the vector \`${ex.id}\` of the suite, its files, and the lines of its facts that say what it holds.`, '', `${fence}text`, ...body, fence, END];
  return ['', ...lines.map((l) => (l === '' ? '' : indent + l))];
}

/** The text without its example blocks and the blank line written before each. @param {string[]} lines */
function stripped(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trimStart().startsWith(BEGIN)) { out.push(lines[i]); continue; }
    if (out.length > 0 && out[out.length - 1] === '') out.pop();
    while (i < lines.length && lines[i].trim() !== END) i++;
  }
  return out;
}

/** Whether a line belongs to the paragraph above it: a table row, a list item, an indented or quoted line. @param {string} l */
const continues = (l) => /^(\||\s+\S|-\s|\d+\.\s|>)/.test(l);

/**
 * The index of the line after which a clause's block stands: the paragraph that states it, with the table, the list
 * or the quote that follows it; for a list item, the item's line itself.
 * @param {string[]} lines @param {string} clause
 * @returns {{ at: number, indent: string }}
 */
function placeOf(lines, clause) {
  const number = clause.split(' ')[0];
  const title = ANCHORS.get(clause) ?? clause.slice(number.length + 1);
  const start = lines.findIndex((l) => l.startsWith(`### ${number} `));
  if (start < 0) throw new Error(`${TEXT}: no section ${number} for the clause «${clause}»`);
  let end = lines.findIndex((l, i) => i > start && l.startsWith('### '));
  if (end < 0) end = lines.length;
  const bold = `**${title}`;
  const at = title === '§'
    ? lines.findIndex((l, i) => i > start && i < end && l !== '' && !l.startsWith('#'))
    : lines.findIndex((l, i) => i > start && i < end && l.replace(/^(\s*(-|\d+\.)\s+)/, '').startsWith(bold));
  if (at < 0) throw new Error(`${TEXT}: section ${number} has no paragraph that starts with **${title}** for the clause «${clause}»; give it its anchor in ANCHORS of scripts/format-examples.mjs`);
  const item = /^(\s*(?:-|\d+\.)\s+)/.exec(lines[at]);
  if (item) return { at, indent: ' '.repeat(item[1].length) };
  let last = at;
  for (let i = at + 1; i < end; i++) {
    const next = lines.slice(i).find((l) => l !== '');
    if (lines[i] === '' ? next !== undefined && continues(next) && !next.trimStart().startsWith(BEGIN) : continues(lines[i])) { if (lines[i] !== '') last = i; } else break;
  }
  return { at: last, indent: '' };
}

/** The text with a block for every clause, from the text with or without its blocks. @param {string} text */
export function withExamples(text) {
  const lines = stripped(text.split('\n'));
  const chosen = examples();
  /** @type {Array<{ at: number, indent: string, block: string[] }>} */
  const inserts = [];
  for (const clause of clauses()) {
    const ex = chosen.get(clause);
    if (!ex) throw new Error(`suite/vectors.jsonl.gz: no vector of the clause «${clause}» has files in plain text; scripts/format-examples.mjs cannot show one`);
    const { at, indent } = placeOf(lines, clause);
    inserts.push({ at, indent, block: blockOf(clause, ex, indent) });
  }
  // At one line, the block of a list item stands first, nearest its item: it is spliced last.
  inserts.sort((a, b) => b.at - a.at || a.indent.length - b.indent.length);
  for (const { at, block } of inserts) lines.splice(at + 1, 0, ...block);
  return lines.join('\n');
}

function main() {
  const path = join(ROOT, TEXT);
  const text = readFileSync(path, 'utf8');
  const want = withExamples(text);
  if (process.argv.includes('--check')) {
    if (want === text) { console.log(`format-examples --check: the ${clauses().length} examples of ${TEXT} are those of the vectors.`); return; }
    const a = text.split('\n'), b = want.split('\n');
    const i = a.findIndex((l, k) => l !== b[k]);
    console.error(`DIFFERS ${TEXT} line ${i + 1}: the text has ${JSON.stringify(a[i] ?? '')}, the vectors give ${JSON.stringify(b[i] ?? '')}: run node scripts/format-examples.mjs (under the lot's lock)`);
    process.exit(1);
  }
  writeFileSync(path, want);
  console.log(`format-examples: ${clauses().length} examples written into ${TEXT}.`);
}

if (isStartedScript(import.meta.url)) main();
