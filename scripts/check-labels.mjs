#!/usr/bin/env node
// The labels and the `next:` ids of the program against their registers (CONCEPTION 4.6; MIGRATION 7):
//
//   - every `next:` id that a table of messages, the refusal registry or the program names is an id in force of
//     suite-interface/next.tsv;
//   - every head line that the program builds, and every plain sentence `state <id>` of a table of messages, names a
//     line in force of suite-interface/lines.tsv;
//   - every label that a message of the program quotes as printed (a span in code font that ends with a colon, such as
//     `not yet agreed:`) is a fixed label of lines.tsv.
//
// The messages of the codes of the format are left out of the third rule: they quote the keys of a header (`name:`),
// which are text of the folder and no label of an answer.
//
//   node scripts/check-labels.mjs      exits 1 and names each problem, with its file
//
// scripts/extract-data.mjs --check runs the same function, so the standing gate holds it.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isStartedScript } from './lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The rows in force of a register of suite-interface/ with a header line. @param {string} root @param {string} name */
function inForce(root, name) {
  const [head, ...rows] = readFileSync(join(root, 'suite-interface', name), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  return rows.map((r) => Object.fromEntries(head.map((c, i) => [c, r[i]]))).filter((r) => r['withdrawn-in'] === '');
}

/** The files of a folder, recursively, whose name ends with `.mjs`. @param {string} dir @returns {string[]} */
function moduleFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...moduleFiles(p));
    else if (e.endsWith('.mjs')) out.push(p);
  }
  return out;
}

/** The registers of the interface that the labels and ids are held to. @param {string} root */
function registersOf(root) {
  const lines = inForce(root, 'lines.tsv');
  // A label is the fixed text of a line up to its first colon or argument: `agreed state unreadable` for
  // `agreed state unreadable: <cause>`.
  const fixed = lines.map((r) => {
    const end = r.label.search(/[<:]/);
    return (end === -1 ? r.label : r.label.slice(0, end)).trim();
  }).filter(Boolean);
  return {
    nextIds: new Set(inForce(root, 'next.tsv').map((r) => r.id)),
    lineIds: new Set(lines.map((r) => r.id)),
    isLabel: (/** @type {string} */ text) => fixed.some((f) => text === f || text.startsWith(`${f} `)),
  };
}

// A span in code font that ends with a colon: the shape of a label quoted as printed.
const QUOTED_LABEL = /`([^`:]+):`/g;
const LABEL_WORDS = /^[a-z][a-z ,;'-]*$/;

/** The labels a program message quotes as printed that lines.tsv lacks. @param {string} name @param {string} key @param {string} message @param {ReturnType<typeof registersOf>} reg */
function quotedLabelProblems(name, key, message, reg) {
  return [...message.matchAll(QUOTED_LABEL)].filter((m) => LABEL_WORDS.test(m[1]) && !reg.isLabel(m[1]))
    .map((m) => `data/${name}: ${key} quotes the label \`${m[1]}:\`, which suite-interface/lines.tsv does not list`);
}

/**
 * The problems of the rows of one table of messages.
 * @param {string} root @param {string} name @param {ReturnType<typeof registersOf>} reg @returns {string[]}
 */
function tableProblems(root, name, reg) {
  const problems = [];
  for (const line of readFileSync(join(root, 'data', name), 'utf8').split('\n')) {
    if (line === '' || line.startsWith('#')) continue;
    const [key, message = ''] = line.split('\t');
    const nx = /^next ([a-z-]+)/.exec(key);
    if (nx && !reg.nextIds.has(nx[1])) problems.push(`data/${name}: ${key} names no next: id in force of suite-interface/next.tsv`);
    const st = /^state ([a-z-]+)$/.exec(key);
    if (st && !reg.lineIds.has(st[1])) problems.push(`data/${name}: ${key} names no line in force of suite-interface/lines.tsv`);
    if (name === 'messages-en.tsv' && !/^[EN]\d{3}$/.test(key)) problems.push(...quotedLabelProblems(name, key, message, reg));
  }
  return problems;
}

/**
 * The ids the program writes as literals: a `next:` line made by nextLine or nextLineOf, and a head line
 * `{ id: '<id>', label: ... }`.
 * @param {string} root @param {ReturnType<typeof registersOf>} reg @returns {string[]}
 */
function programProblems(root, reg) {
  const problems = [];
  for (const file of moduleFiles(join(root, 'src'))) {
    const text = readFileSync(file, 'utf8');
    const rel = relative(root, file).split('\\').join('/');
    for (const m of text.matchAll(/nextLine(?:Of)?\((?:catalog, )?'([a-z-]+)'/g)) {
      if (!reg.nextIds.has(m[1])) problems.push(`${rel}: the next: id ${m[1]} is no id in force of suite-interface/next.tsv`);
    }
    for (const m of text.matchAll(/\{ id: '([a-z-]+)', label: /g)) {
      if (!reg.lineIds.has(m[1])) problems.push(`${rel}: the head line ${m[1]} is no line in force of suite-interface/lines.tsv`);
    }
  }
  return problems;
}

/**
 * Each problem as `<file>: <what>`.
 * @param {string} root the tree to check
 * @returns {string[]}
 */
export function labelProblems(root = ROOT) {
  const reg = registersOf(root);
  const problems = readdirSync(join(root, 'data')).filter((n) => /^messages-[a-z]{2,3}\.tsv$/.test(n)).flatMap((n) => tableProblems(root, n, reg));
  for (const row of inForce(root, 'refusals.tsv')) {
    if (row.next !== '' && !reg.nextIds.has(row.next)) problems.push(`suite-interface/refusals.tsv: ${row.code} ${row.cause} names the next: id ${row.next}, which suite-interface/next.tsv does not hold in force`);
  }
  return [...problems, ...programProblems(root, reg)];
}

if (isStartedScript(import.meta.url)) {
  const problems = labelProblems();
  for (const p of problems) console.error(p);
  if (problems.length > 0) {
    console.error(`check-labels: ${problems.length} problem(s). Add the label or the id to its register in suite-interface/, or correct the text, then run node scripts/extract-data.mjs.`);
    process.exit(1);
  }
  console.log('check-labels: every label and next: id stands in its register.');
}
