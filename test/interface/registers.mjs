// The registers of suite-interface/ against Part 1 of specs/program.md, which stands for what a row means: the
// members of each result (results.tsv against the member tables of I.5), the trust classes (trust-differences.tsv
// against the table of I.5.7), the harness files (harness-files.tsv against I.3.1, and against what the program
// reads), the head lines (lines.tsv against the tables of I.4.2: each id, and the standard operations it stands on)
// and the `next:` ids (next.tsv against the table of calls of I.4.3, and the condition of each id against the
// outcomes of `keep` and `undo` that give it, I.5.8 and I.5.9). Each function returns the sentences of what differs,
// empty when all holds.
//
//   node test/interface/registers.mjs     the five comparisons on this tree; exit 1, with each difference, if one fails

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HARNESS_FILES } from '../../src/core/inforce.mjs';
import { isStartedScript } from '../../scripts/lib/entry.mjs';
import { splitProgram } from '../../scripts/program-parts.mjs';

/** The rows in force of a register with a header line, as objects. @param {string} root @param {string} name */
function rows(root, name) {
  const [head, ...rest] = readFileSync(join(root, 'suite-interface', name), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  return rest.map((cells) => Object.fromEntries(head.map((c, i) => [c, cells[i]]))).filter((r) => r['withdrawn-in'] === '');
}

/** The names in code font of a cell of a table: `a`, `b` -> [a, b]. @param {string} cell */
const names = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

/**
 * The rows of the first table of a section of Part 1 whose header starts with `first`: arrays of cells.
 * @param {string} part1 @param {string} heading the heading line of the section, from its start @param {string} first
 */
function tableOf(part1, heading, first) {
  const at = part1.indexOf(`\n${heading}`);
  if (at === -1) throw new Error(`Part 1 has no section ${heading}`);
  const next = part1.slice(at + 1).search(/\n#{2,3} I\./);
  const text = part1.slice(at + 1, next === -1 ? undefined : at + 1 + next).split('\n');
  const start = text.findIndex((l) => l.startsWith(`| ${first}`));
  if (start === -1) throw new Error(`the section ${heading} of Part 1 has no table whose header starts with ${first}`);
  const out = [];
  for (const line of text.slice(start + 2)) {
    if (!line.startsWith('|')) break;
    out.push(line.slice(1, -1).split(' | ').map((c) => c.trim()));
  }
  return out;
}

const SECTIONS = { find: '### I.5.2', at: '### I.5.3', why: '### I.5.4', check: '### I.5.5', change: '### I.5.7', keep: '### I.5.8', undo: '### I.5.9', run: '### I.5.10' };

/** results.tsv against the member tables of Part 1, member by member in order. @param {string} root @param {string} part1 */
export function resultsAgainstPart1(root, part1) {
  const reg = rows(root, 'results.tsv');
  const wrong = [];
  for (const [op, heading] of Object.entries(SECTIONS)) {
    const stated = tableOf(part1, heading, 'Member').flatMap((cells) => names(cells[0]));
    const held = reg.filter((r) => r.operation === op).map((r) => r.member);
    if (JSON.stringify(stated) !== JSON.stringify(held)) wrong.push(`suite-interface/results.tsv: the members of ${op} are ${held.join(', ')}; Part 1 (${heading}) states ${stated.join(', ')}`);
  }
  if (JSON.stringify(reg.filter((r) => r.operation === 'facts').map((r) => r.member)) !== '["lines"]') wrong.push('suite-interface/results.tsv: the result of facts has one member, lines (I.5.6)');
  return wrong;
}

/** trust-differences.tsv against the table of the trust classes of I.5.7, in order. @param {string} root @param {string} part1 */
export function trustAgainstPart1(root, part1) {
  const stated = tableOf(part1, '### I.5.7', '`class`').map((cells) => names(cells[0])[0]);
  const held = rows(root, 'trust-differences.tsv').map((r) => r.class);
  return JSON.stringify(stated) === JSON.stringify(held) ? [] : [`suite-interface/trust-differences.tsv holds ${held.join(', ')}; Part 1 (I.5.7) states ${stated.join(', ')}`];
}

/**
 * harness-files.tsv against I.3.1 (the files it names in this edition), and the harness files the program reads
 * against the register: every row, a file under a dot folder (`.github/copilot-instructions.md`) included.
 * @param {string} root @param {string} part1
 */
export function harnessAgainstPart1(root, part1) {
  const sentence = /In this edition they are (.+?), each at the root\./.exec(part1);
  if (!sentence) return ['Part 1 (I.3.1) no longer says which files are the harness files in this edition'];
  const stated = names(sentence[1]);
  const held = rows(root, 'harness-files.tsv').map((r) => r.file);
  const wrong = [];
  if (JSON.stringify(stated) !== JSON.stringify(held)) wrong.push(`suite-interface/harness-files.tsv holds ${held.join(', ')}; Part 1 (I.3.1) states ${stated.join(', ')}`);
  if (JSON.stringify([...HARNESS_FILES]) !== JSON.stringify(held)) wrong.push(`the program reads the harness files ${HARNESS_FILES.join(', ')}; the register holds ${held.join(', ')} (src/core/harness-files.mjs)`);
  return wrong;
}

const STANDARD = ['find', 'at', 'why', 'check', 'facts', 'change', 'keep', 'undo', 'run'];
const QUERIES = ['find', 'at', 'why', 'check', 'facts'];
const WRITING_CALLS = ['keep', 'undo', 'run'];

/**
 * The standard operations a cell "Stands on" of I.4.2 names, by the terms of I.2: every operation (or every answer),
 * the queries, the writing calls, and the operations it names in code font.
 * @param {string} cell
 */
function standsOn(cell) {
  if (/\bevery (operation|answer)\b/.test(cell)) return [...STANDARD];
  const named = new Set(names(cell).filter((n) => STANDARD.includes(n)));
  if (/\b(every query|the queries)\b/.test(cell)) for (const q of QUERIES) named.add(q);
  if (/\bevery writing call\b/.test(cell)) for (const w of WRITING_CALLS) named.add(w);
  return STANDARD.filter((op) => named.has(op));
}

/** The standard operations of the column `operation` of a register row: `*` is every one; product operations are left out. @param {string} cell */
const operationsOf = (cell) => (cell === '*' ? [...STANDARD] : STANDARD.filter((op) => cell.split(' ').includes(op)));

/**
 * lines.tsv against the tables of head lines and remarks of I.4.2: every id stated has its row, and the row stands on
 * the standard operations its cell "Stands on" names, and on no other.
 * @param {string} root @param {string} part1
 */
export function linesAgainstPart1(root, part1) {
  const held = new Map(rows(root, 'lines.tsv').map((r) => [r.id, r]));
  const head = tableOf(part1, '### I.4.2', '| `id`').flatMap((cells) => names(cells[1]).map((id) => ({ id, on: cells[2] })));
  const remarks = tableOf(part1, '### I.4.2', '`id`').flatMap((cells) => names(cells[0]).slice(0, 1).map((id) => ({ id, on: cells[1] })));
  const wrong = [];
  for (const { id, on } of [...head, ...remarks]) {
    const r = held.get(id);
    if (!r) wrong.push(`suite-interface/lines.tsv has no row in force for ${id}, which Part 1 (I.4.2) states`);
    else {
      if (r.arguments === '' && id !== 'trust') wrong.push(`suite-interface/lines.tsv: the row ${id} has no arguments, which Part 1 (I.4.2) gives`);
      const stated = standsOn(on);
      const listed = operationsOf(r.operation);
      if (stated.join(' ') !== listed.join(' ')) wrong.push(`suite-interface/lines.tsv: the row ${id} stands on ${listed.join(' ') || 'no standard operation'}; Part 1 (I.4.2) states ${stated.join(' ') || 'none'} ("${on}")`);
    }
  }
  return wrong;
}

/**
 * next.tsv against Part 1: each id that the table of calls of I.4.3 names has its row, whose call is not empty; and
 * each outcome of `keep` and `undo` (I.5.8, I.5.9) that gives an id is named, word for word, by the condition of that
 * id's row.
 * @param {string} root @param {string} part1
 */
export function nextAgainstPart1(root, part1) {
  const held = new Map(rows(root, 'next.tsv').map((r) => [r.id, r]));
  const stated = tableOf(part1, '### I.4.3', '`id`').flatMap((cells) => names(cells[0]).filter((n) => /^[a-z-]+$/.test(n)));
  const wrong = [];
  for (const id of stated) if (!held.get(id)?.call) wrong.push(`suite-interface/next.tsv has no row in force with a call for ${id}, which Part 1 (I.4.3) states`);
  for (const r of held.values()) if (!r.call) wrong.push(`suite-interface/next.tsv: the row ${r.id} has no call (null where it names none)`);
  for (const heading of ['### I.5.8', '### I.5.9']) wrong.push(...outcomesAgainstNext(held, tableOf(part1, heading, '`outcome`'), heading.slice(4)));
  return wrong;
}

/**
 * The rows of a table of outcomes (`outcome`, When, Exit, `next:` id) against next.tsv: the condition of the id of
 * each outcome names that outcome.
 * @param {Map<string, Record<string, string>>} held @param {string[][]} table @param {string} clause
 */
function outcomesAgainstNext(held, table, clause) {
  const wrong = [];
  for (const cells of table) {
    const [outcome] = names(cells[0]);
    const [id] = names(cells[3]);
    if (!outcome || !id) continue;
    const condition = held.get(id)?.condition;
    if (condition === undefined) wrong.push(`suite-interface/next.tsv has no row in force for ${id}, which Part 1 (${clause}) gives to the outcome ${outcome}`);
    else if (!condition.includes(outcome)) wrong.push(`suite-interface/next.tsv: the condition of ${id} ("${condition}") does not name the outcome ${outcome}, which Part 1 (${clause}) gives it`);
  }
  return wrong;
}

if (isStartedScript(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { part1 } = splitProgram(readFileSync(join(root, 'specs', 'program.md'), 'utf8'));
  const wrong = [resultsAgainstPart1, trustAgainstPart1, harnessAgainstPart1, linesAgainstPart1, nextAgainstPart1].flatMap((f) => f(root, part1));
  for (const w of wrong) console.error(w);
  console.log(wrong.length === 0 ? 'registers: suite-interface/ agrees with Part 1 of specs/program.md' : `registers: ${wrong.length} differences; repair the register or the clause each names, then run node test/interface/registers.mjs again`);
  process.exitCode = wrong.length === 0 ? 0 : 1;
}
