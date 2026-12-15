#!/usr/bin/env node
// The carrier of each need: the rows of data/statements.tsv of class ring 1, ring 2 or ring 3 give the text that
// serves the need and the class of that text, and this script verifies that each carrier stands where the row says.
// The columns it reads:
//
//   class      ring 2 (a clause of Part 1 of specs/program.md, with or without the format), ring 1 (specs/format.md
//              alone) or ring 3 (served only by the reference program)
//   carrier    what serves the need: the sections I.n of Part 1, and the references of the format in square brackets,
//              [<section> <words>, <more>; <section> ...], where <section> is a section 3.n of specs/format.md and
//              <words>, up to the first comma, stand in that section; a code E/N of the format may stand alone
//   vector     one vector of suite-interface/ that holds the need, or -
//   served_by  what the reference program serves it with, each `file:<path>` (a file or folder of the repository),
//              `op:<name>` (a row in force of suite-interface/operations.tsv), `next:<id>` (an id in force of
//              suite-interface/next.tsv, whose sentence is the product's), `tool:<name>` (a tool of the server
//              with its description) or `kernel:<n>` (paragraph n of data/kernel.en.md); - where none
//
// A need has no carrier, and the script fails, when its row of ring 2 names no section of Part 1, its row of ring 1
// no reference of the format that stands, or its row of ring 3 no object that exists; and when any section,
// reference, vector or object the row names does not stand. It fails too when the text of a need, or the title of a
// check of data/checks.json that holds one, names a withdrawn mechanism (WITHDRAWN): a check states what the program
// owes today. Which checks hold each need is the index's (scripts/build-checks.mjs), read here for the count alone.
//
//   node scripts/needs-carriers.mjs           verifies, then prints the needs by class and by the state of their checks
//   node scripts/needs-carriers.mjs --check   verifies and prints one line; exit 1, with each defect, if one fails

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { isStartedScript } from './lib/entry.mjs';
import { clausesOf, splitProgram } from './program-parts.mjs';
import { TOOL_DESCRIPTIONS } from '../src/server/tools.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TABLE = 'data/statements.tsv';
const CLASSES = ['ring 2', 'ring 1', 'ring 3'];
const CODE = /\b[EN]\d{3}\b/g;
const TERM = /\b[GT]\d{1,2}\b/g;
// The words of mechanisms that the redesign withdrew: the staging directory and the call that settled it.
const WITHDRAWN = /\.base-staging|\bstaging\b|--settle/i;

/** @param {string} rel */
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

/** The rows in force of a register of suite-interface/ or data/, as objects. @param {string} rel */
function registerRows(rel) {
  const [head, ...rest] = read(rel).split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  return rest.map((c) => Object.fromEntries(head.map((h, i) => [h, c[i] ?? '']))).filter((r) => (r['withdrawn-in'] ?? '') === '');
}

/** A text compared as the carriers write it: lower case, no code font, no emphasis, one space between words. @param {string} s */
const plain = (s) => s.toLowerCase().replace(/[`*]/g, '').replace(/\s+/g, ' ').trim();

/**
 * A reader of lines in order that says whether each is prose: a fence line and the lines between two fences are not,
 * so a heading in the text of a file shown in an example opens no section.
 * @returns {(line: string) => boolean}
 */
function outsideFences() {
  let fence = '';
  return (line) => {
    const f = /^ *(`{3,}|~{3,})/.exec(line)?.[1] ?? '';
    if (f === '') return fence === '';
    if (fence === '') fence = f;
    else if (f[0] === fence[0] && f.length >= fence.length && line.trim() === f) fence = '';
    return false;
  };
}

/** The sections 3.n of specs/format.md, each as its plain text. */
function formatSections() {
  /** @type {Map<string, string[]>} */
  const sections = new Map();
  let at = null;
  const outside = outsideFences();
  for (const line of read('specs/format.md').split('\n')) {
    const prose = outside(line);
    const h = prose ? /^### (3\.\d+) /.exec(line) : null;
    if (h) {
      at = h[1];
      sections.set(at, []);
    } else if (prose && /^##? /.test(line)) at = null;
    if (at) sections.get(at)?.push(line);
  }
  return new Map([...sections].map(([k, v]) => [k, plain(v.join('\n'))]));
}

/** Every id of the vectors of suite-interface/. */
function vectorIds() {
  const dir = join(ROOT, 'suite-interface');
  const ids = new Set();
  for (const name of readdirSync(dir).filter((n) => /\.jsonl(\.gz)?$/.test(n))) {
    const raw = readFileSync(join(dir, name));
    for (const line of (name.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8').split('\n')) if (line) ids.add(JSON.parse(line).id);
  }
  return ids;
}

/** What the rows are verified against: Part 1, the format, the registers, and the checks of the index. */
function world() {
  const part1 = splitProgram(read('specs/program.md')).part1;
  const index = JSON.parse(read('data/checks.json'));
  return {
    sections: new Set(clausesOf(part1).map((c) => c.split(' ')[0])),
    format: formatSections(),
    formatText: plain(read('specs/format.md')),
    codes: new Set(registerRows('data/codes.tsv').map((r) => r.code)),
    vectors: vectorIds(),
    operations: new Set(registerRows('suite-interface/operations.tsv').map((r) => r.name)),
    nextIds: new Set(registerRows('suite-interface/next.tsv').map((r) => r.id)),
    kernelParagraphs: read('data/kernel.en.md').split(/\n\s*\n/).filter((p) => p.trim()).length,
    checks: index.checks,
  };
}

/** The texts between square brackets of a carrier, and the carrier without them. @param {string} carrier */
function bracketed(carrier) {
  const inside = [];
  let outside = '';
  let at = 0;
  for (;;) {
    const open = carrier.indexOf('[', at);
    const close = open < 0 ? -1 : carrier.indexOf(']', open);
    if (close < 0) return { inside, outside: outside + carrier.slice(at) };
    outside += carrier.slice(at, open);
    inside.push(carrier.slice(open + 1, close));
    at = close + 1;
  }
}

/**
 * One reference of the format, `3.n <words>, <more>` or a code alone: its defects, and whether it stands. A code is
 * one of data/codes.tsv that the format names; a gap rule (G1 to G4) or a property (T1 to T20) stands where the format
 * names it as a row of its table.
 * @param {string} part @param {ReturnType<typeof world>} w
 */
function refDefects(part, w) {
  const codes = [...part.matchAll(CODE)].map((c) => c[0]);
  const terms = [...part.matchAll(TERM)].map((t) => t[0]);
  const unknown = [
    ...codes.filter((c) => !w.codes.has(c) || !w.formatText.includes(c.toLowerCase())),
    ...terms.filter((t) => ![`|${t}|`, `| ${t} `, ` ${t}.`].some((form) => w.formatText.includes(form.toLowerCase()))),
  ];
  const wrong = unknown.length ? [`[${part}]: ${unknown.join(', ')} is no code, gap rule or property of specs/format.md (and data/codes.tsv for a code)`] : [];
  const number = /^3\.\d+/.exec(part)?.[0];
  if (!number) {
    if (codes.length + terms.length === 0) wrong.push(`[${part}] names neither a section 3.n of specs/format.md nor a code, gap rule or property`);
    return { wrong, stands: wrong.length === 0 };
  }
  const section = w.format.get(number);
  const words = part.slice(number.length).replace(/^,/, '').split(',')[0].replace(CODE, '').trim();
  if (section === undefined) wrong.push(`[${part}]: specs/format.md has no section ${number}`);
  else if (words && !section.includes(plain(words))) wrong.push(`[${part}]: "${words}" does not stand in section ${number} of specs/format.md`);
  return { wrong, stands: wrong.length === 0 };
}

/**
 * The references of the format in a carrier: their defects, and how many stand.
 * @param {string} carrier @param {ReturnType<typeof world>} w
 */
function ring1Refs(carrier, w) {
  const parts = bracketed(carrier).inside.flatMap((g) => g.split(';')).map((p) => p.trim()).filter(Boolean);
  const each = parts.map((p) => refDefects(p, w));
  return { wrong: each.flatMap((e) => e.wrong), standing: each.filter((e) => e.stands).length };
}

/** Whether an object of the reference program exists. @param {string} token @param {ReturnType<typeof world>} w */
function objectStands(token, w) {
  const [kind, ...rest] = token.split(':');
  const name = rest.join(':');
  if (kind === 'file') return existsSync(join(ROOT, name));
  if (kind === 'op') return w.operations.has(name);
  if (kind === 'next') return w.nextIds.has(name);
  if (kind === 'tool') return Object.hasOwn(TOOL_DESCRIPTIONS, name);
  if (kind === 'kernel') return /^[1-9]\d*$/.test(name) && Number(name) <= w.kernelParagraphs;
  return false;
}

/** The defects of the carrier of one row: what it names that does not stand, and a need with no carrier. @param {Record<string, string>} r @param {ReturnType<typeof world>} w */
function carrierDefects(r, w) {
  const wrong = [];
  if (!CLASSES.includes(r.class)) wrong.push(`the class ${r.class} is none of ${CLASSES.join(', ')}`);
  const sections = [...bracketed(r.carrier).outside.matchAll(/\bI\.\d+(?:\.\d+)?/g)].map((m) => m[0]);
  wrong.push(...sections.filter((s) => !w.sections.has(s)).map((s) => `${s} is no section of Part 1 of specs/program.md`));
  const refs = ring1Refs(r.carrier, w);
  wrong.push(...refs.wrong);
  if (r.vector !== '-' && !w.vectors.has(r.vector)) wrong.push(`${r.vector} is no vector of suite-interface/`);
  const objects = r.served_by === '-' ? [] : r.served_by.split(' ');
  wrong.push(...objects.filter((o) => !objectStands(o, w)).map((o) => `the object ${o} does not exist`));
  const carried = {
    'ring 2': sections.some((s) => w.sections.has(s)) || 'a need of ring 2 names no section of Part 1',
    'ring 1': refs.standing > 0 || 'a need of ring 1 names no reference of specs/format.md that stands',
    'ring 3': objects.some((o) => objectStands(o, w)) || 'a need of ring 3 names no object of the reference program that exists',
  }[r.class];
  if (typeof carried === 'string') wrong.push(`no carrier: ${carried}`);
  return wrong;
}

/** The state of the checks of the index that hold a need: played, played in part (some wait for a run), none played. @param {Record<string, string>} r @param {ReturnType<typeof world>} w */
function stateOf(r, w) {
  const held = w.checks.filter((/** @type {any} */ c) => c.holds.includes(r.id));
  const played = held.filter((/** @type {any} */ c) => c.run !== null).length;
  if (played === 0) return 'none played';
  return played === held.length ? 'played' : 'played in part';
}

/**
 * The rows of the table, verified: returns the defects, and for each row its class and the state of its checks.
 * @param {ReturnType<typeof world>} w
 */
function verify(w) {
  const lines = read(TABLE).split('\n').filter((l) => l && !l.startsWith('#'));
  const head = lines[0].split('\t');
  const rows = lines.slice(1).map((l) => Object.fromEntries(head.map((c, i) => [c, l.split('\t')[i] ?? '']))).filter((r) => r.class.startsWith('ring '));
  const wrong = [];
  const out = rows.map((r) => {
    wrong.push(...carrierDefects(r, w).map((x) => `${TABLE}, ${r.id}: ${x}`));
    return { need: r.id, class: r.class, state: stateOf(r, w) };
  });
  wrong.push(...withdrawnWords(rows, w));
  return { wrong, rows: out };
}

/** The needs and the checks of needs whose words name a withdrawn mechanism. @param {Record<string, string>[]} rows @param {ReturnType<typeof world>} w */
function withdrawnWords(rows, w) {
  const named = (/** @type {string} */ text) => text.match(WITHDRAWN)?.[0];
  return [
    ...rows.filter((r) => named(r.text)).map((r) => `${TABLE}, ${r.id}: its text names a withdrawn mechanism ("${named(r.text)}")`),
    ...w.checks.filter((/** @type {any} */ c) => c.id.startsWith('case:needs/') && named(c.title)).map((/** @type {any} */ c) => `data/checks.json, ${c.id}: its title names a withdrawn mechanism ("${named(c.title)}")`),
  ];
}

if (isStartedScript(import.meta.url)) {
  const check = process.argv.includes('--check');
  const { wrong, rows } = verify(world());
  for (const x of wrong) console.error(x);
  if (wrong.length) {
    console.error(`needs-carriers: ${wrong.length} defects in the needs tables; repair the row or the text each names, then run node scripts/needs-carriers.mjs --check`);
    process.exitCode = 1;
  } else if (check) {
    console.log(`needs-carriers: every one of the ${rows.length} needs of ${TABLE} has a carrier that stands`);
  } else {
    const count = (/** @type {(r: any) => boolean} */ f) => rows.filter(f).length;
    console.log(`needs-carriers: ${rows.length} needs`);
    for (const c of CLASSES) {
      const of = (/** @type {string} */ s) => count((r) => r.class === c && r.state === s);
      console.log(`  ${c}: ${count((r) => r.class === c)} (checks played ${of('played')}, played in part ${of('played in part')}, none played ${of('none played')})`);
    }
  }
}
