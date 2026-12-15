#!/usr/bin/env node
// The two parts of specs/program.md. Part 1, "The interface", is ring 2: what changes a byte of a result of the nine
// standard operations in the JSON form. Part 2, "The reference program", is ring 3: it binds a program that calls
// itself the reference program, and no other. Two fixed marker lines separate them, each standing once, in this
// order; the ring 2 text is the lines strictly between the two markers ("the extract"), which a blind implementer
// receives alone with the format text and the registers of suite-interface/.
//
//   node scripts/program-parts.mjs                 prints the extract on standard output
//   node scripts/program-parts.mjs --out <file>    writes the extract to <file>
//   node scripts/program-parts.mjs --words         prints the size of the extract in words (as `wc -w` counts)
//   node scripts/program-parts.mjs --digest        prints the SHA-256 of the extract
//   node scripts/program-parts.mjs --clauses       prints the clauses of Part 1, one per line
//
// The size of ring 2 is measured and published, with no ceiling: no count of words is a test.
//
// Every clause of Part 1 is to be named by a vector of suite-interface/ (a member `clause` of a line of a `.jsonl` or
// `.jsonl.gz` file there, a clause or a list of clauses); `extract-data --check` fails on a clause with none.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { isStartedScript } from './lib/entry.mjs';

export const PART1_MARKER = '<!-- Part 1 begins: the interface, ring 2. The lines from here to the Part 2 marker are the ring 2 text. -->';
export const PART2_MARKER = '<!-- Part 2 begins: the reference program, ring 3. It binds a program that calls itself the reference program. -->';
const PROGRAM_REL = 'specs/program.md';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'node scripts/program-parts.mjs';

/**
 * The text before Part 1, Part 1 (the extract, without the marker lines) and Part 2 (without its marker line).
 * Throws with a sentence naming the file and the repair when a marker is missing, stands twice or out of order.
 * @param {string} text
 * @returns {{ head: string, part1: string, part2: string, part1Line: number }}
 */
export function splitProgram(text) {
  const lines = text.split('\n');
  const at = (/** @type {string} */ marker) => lines.reduce((/** @type {number[]} */ acc, l, i) => (l === marker ? [...acc, i] : acc), []);
  const one = at(PART1_MARKER);
  const two = at(PART2_MARKER);
  for (const [found, name] of /** @type {[number[], string][]} */ ([[one, 'Part 1'], [two, 'Part 2']])) {
    if (found.length !== 1) throw new Error(`${PROGRAM_REL}: the ${name} marker line stands ${found.length} times, it must stand once, alone on its line, as scripts/program-parts.mjs writes it`);
  }
  if (one[0] > two[0]) throw new Error(`${PROGRAM_REL}: the Part 2 marker line stands before the Part 1 marker line`);
  return {
    head: lines.slice(0, one[0]).join('\n'),
    part1: lines.slice(one[0] + 1, two[0]).join('\n'),
    part2: lines.slice(two[0] + 1).join('\n'),
    part1Line: one[0] + 2,
  };
}

/** The words of a text as `wc -w` counts them: runs of characters that are no white space. @param {string} text */
const wordsOf = (text) => (text.match(/\S+/g) ?? []).length;

/** The lines of a text with every fenced block blanked, so that no sample is read as prose. @param {string} text */
function proseLines(text) {
  const out = [];
  let fence = '';
  for (const line of text.split('\n')) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = '';
      out.push('');
    } else if (m) {
      fence = m[1];
      out.push('');
    } else out.push(line);
  }
  return out;
}

/**
 * The clauses of Part 1: each numbered section or subsection (`## I.4 Title`, `### I.4.2 Title`), named by its
 * number and title, and each paragraph or list item inside one that opens with words in bold, named by the number of
 * its section and those words without their final full stop: `I.4.2 When keep is interrupted`. Code spans keep
 * their text without the backticks.
 * @param {string} part1
 * @returns {string[]}
 */
export function clausesOf(part1) {
  const clauses = [];
  let num = '';
  const plain = (/** @type {string} */ s) => s.replace(/`/g, '').replace(/[.:]\s*$/, '').trim();
  for (const line of proseLines(part1)) {
    const h = /^#{2,4} (I(?:\.\d+)+) (.+)$/.exec(line);
    if (h) {
      num = h[1];
      clauses.push(`${num} ${plain(h[2])}`);
      continue;
    }
    const b = /^(?:[-*] |\d+\. )?\*\*(.+?)\*\*/.exec(line);
    if (b && num) clauses.push(`${num} ${plain(b[1])}`);
  }
  return clauses;
}

/**
 * The clauses that the vectors of suite-interface/ name: the member `clause` of every JSON line of its `.jsonl` and
 * `.jsonl.gz` files, a string or a list of strings. A line that is not JSON throws, with its file and line.
 * @param {string} dir
 * @returns {Set<string>}
 */
function namedClauses(dir) {
  const named = new Set();
  if (!existsSync(dir)) return named;
  for (const name of readdirSync(dir).sort()) {
    if (!/\.jsonl(\.gz)?$/.test(name)) continue;
    const raw = readFileSync(join(dir, name));
    const text = name.endsWith('.gz') ? gunzipSync(raw).toString('utf8') : raw.toString('utf8');
    text.split('\n').forEach((line, i) => {
      if (!line.trim()) return;
      let v;
      try {
        v = JSON.parse(line);
      } catch {
        throw new Error(`suite-interface/${name}:${i + 1}: the line is not JSON`);
      }
      for (const c of [v?.clause].flat()) if (typeof c === 'string') named.add(c);
    });
  }
  return named;
}

/**
 * Whether every clause of Part 1 is named by a vector of suite-interface/.
 * @param {string} part1
 * @param {{ interfaceDir: string }} where
 * @returns {{ clauses: number, unnamed: string[], stance: 'pass' | 'fail', sentence: string }}
 */
export function clauseCoverage(part1, { interfaceDir }) {
  const clauses = clausesOf(part1);
  // A vector names a clause by its name: two clauses of one name would both be held by a vector of one of them.
  const twice = duplicateClauses(clauses);
  if (twice.length > 0) return { clauses: clauses.length, unnamed: [], stance: 'fail', sentence: `Part 1 names ${twice.length} clause(s) twice (first: ${twice[0]}): give each clause a name of its own in specs/program.md` };
  const named = namedClauses(interfaceDir);
  const unnamed = clauses.filter((c) => !named.has(c));
  if (unnamed.length === 0) return { clauses: clauses.length, unnamed, stance: 'pass', sentence: `every one of the ${clauses.length} clauses of Part 1 is named by a vector of suite-interface/` };
  const list = `${unnamed.length} of the ${clauses.length} clauses of Part 1 are named by no vector of suite-interface/ (first: ${unnamed[0]})`;
  return { clauses: clauses.length, unnamed, stance: 'fail', sentence: `${list}: give each a vector, ${SELF} --clauses lists them` };
}

/** The names that stand for more than one clause of Part 1, sorted. @param {string[]} clauses */
export function duplicateClauses(clauses) {
  const seen = new Set();
  const twice = new Set();
  for (const c of clauses) (seen.has(c) ? twice : seen).add(c);
  return [...twice].sort();
}


// The four paragraphs of Part 1 that the release reads by their bold label: what holds when `keep` is interrupted,
// what a call consults and the processes it starts, what is written outside the folder, and the one list of the
// results that are a hint alone. Each opens a line of Part 1 once.
export const NAMED_PARAGRAPHS = [
  '**When `keep` is interrupted.**',
  '**What a call consults.**',
  '**What is written outside the folder.**',
  '**Results that are a hint alone.**',
];

const REFUSE_VERB = /\brefus(?:e|es|ed|ing)\b/i;
const NAMED_PAIR = /`?R0[1-9]`? `[^`]+`|`R0[1-9] [^`]+`/;

/**
 * The sentences of the text that say a call is refused, or that something refuses, and name no pair `R0n` `cause` in
 * code font. Read: the prose before Annex B, outside fenced blocks and block quotes (Annex B prints the guide pages,
 * and the block quotes of 8.2 and 8.3 print the kernel files: both are data the text quotes). A sentence ends at a
 * full stop, a question or exclamation mark followed by white space, or at a blank line.
 * @param {string} text
 * @returns {{ line: number, sentence: string }[]}
 */
export function unmarkedRefusals(text) {
  const end = text.indexOf('\n## Annex B.');
  const lines = proseLines(end === -1 ? text : text.slice(0, end)).map((l) => (/^\s*>/.test(l) ? '' : l));
  const body = lines.join('\n');
  const out = [];
  let from = 0;
  for (const sentence of body.split(/(?<=[.!?])\s+|\n\n/)) {
    const at = body.indexOf(sentence, from);
    from = at + sentence.length;
    if (REFUSE_VERB.test(sentence) && !NAMED_PAIR.test(sentence)) out.push({ line: body.slice(0, at).split('\n').length, sentence: sentence.replace(/\s+/g, ' ').trim() });
  }
  return out;
}

/**
 * What `node scripts/extract-data.mjs --check` holds of the two parts: the marker lines, the four named paragraphs,
 * the size of Part 1 in words (measured, no ceiling), the clauses of Part 1 against the vectors of suite-interface/,
 * and the refusal sentences that name no code.
 * @param {string} text the program text
 * @param {string} root the tree
 * @returns {{ problems: [string, string][], words: number | null, clauses: ReturnType<typeof clauseCoverage> | null, unmarked: { line: number, sentence: string }[] }}
 */
export function partsProblems(text, root) {
  /** @type {[string, string][]} */
  const problems = [];
  const unmarked = unmarkedRefusals(text);
  let parts;
  try {
    parts = splitProgram(text);
  } catch (e) {
    problems.push([PROGRAM_REL, (e instanceof Error ? e.message : String(e)).replace(`${PROGRAM_REL}: `, '')]);
    return { problems, words: null, clauses: null, unmarked };
  }
  const starts = parts.part1.split('\n');
  for (const label of NAMED_PARAGRAPHS) {
    const n = starts.filter((l) => l.startsWith(label)).length;
    if (n !== 1) problems.push([`${PROGRAM_REL} Part 1`, `the paragraph that opens with ${label} stands ${n} times; it must open one paragraph of Part 1`]);
  }
  const clauses = clauseCoverage(parts.part1, { interfaceDir: join(root, 'suite-interface'), });
  if (clauses.stance === 'fail') problems.push([`${PROGRAM_REL} Part 1`, clauses.sentence]);
  return { problems, words: wordsOf(parts.part1), clauses, unmarked };
}

/** @param {string[]} argv */
function main(argv) {
  const text = readFileSync(join(ROOT, PROGRAM_REL), 'utf8');
  const { part1 } = splitProgram(text);
  const extract = part1.endsWith('\n') ? part1 : part1 + '\n';
  const [flag, value] = argv;
  if (flag === undefined) process.stdout.write(extract);
  else if (flag === '--out' && value) writeFileSync(value, extract);
  else if (flag === '--words' && value === undefined) console.log(`ring 2 (Part 1 of ${PROGRAM_REL}): ${wordsOf(part1)} words`);
  else if (flag === '--digest' && value === undefined) console.log(`sha256:${createHash('sha256').update(extract).digest('hex')}  Part 1 of ${PROGRAM_REL}`);
  else if (flag === '--clauses' && value === undefined) console.log(clausesOf(part1).join('\n'));
  else {
    console.error(`${SELF}: unknown arguments ${argv.join(' ')}. Usage: ${SELF} [--out <file> | --words | --digest | --clauses]`);
    process.exitCode = 2;
  }
}

if (isStartedScript(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`${SELF}: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}
