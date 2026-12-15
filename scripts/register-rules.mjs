// The rules of the registers of suite-interface/ that read more than one file: the names purged before the first
// edition, the ring of each operation and option against Part 1, one name per cause and one sentence per cause, the
// count of the server's tools that Part 2 writes, and the causes that no vector holds. scripts/extract-data.mjs calls
// registerRuleProblems in every mode; each rule returns `[file, what]` pairs, and each `what` says how to settle it.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_TOOLS } from '../src/ops/table.mjs';
import { expectedRefusals, readVectors } from './interface-vectors.mjs';
import { splitProgram } from './program-parts.mjs';

/** @typedef {Record<string, string>} Row */
/** @typedef {[string, string]} Problem */

// The first release that publishes the registers: a row withdrawn in it, or before it, was never published, so it
// leaves its register and its name is listed in PURGED_FILE, which keeps it from being reused.
const FIRST_PUBLISHED = '2.0';
const PURGED_FILE = 'rules/purged-names.tsv';
const PURGED_COLUMNS = ['register', 'name', 'since', 'purged-in'];
/** How each register names a row: the name the purged list holds. @type {Record<string, (r: Row) => string>} */
const NAME_OF = {
  'operations.tsv': (r) => r.name,
  'options.tsv': (r) => `${r.operation} ${r.option}`,
  'refusals.tsv': (r) => `${r.code} ${r.cause}`,
};
const RINGS = ['2', '3'];
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen'];
const TOOLS_HEADING = '### 4.2 The tools';
const TOOLS_COUNT = /\*\*(\w+) tools at most\*\*/;
const inForce = (/** @type {Row} */ r) => r['withdrawn-in'] === '';
const released = (/** @type {string} */ v) => v.split('.').map(Number);
const notAfter = (/** @type {string} */ a, /** @type {string} */ b) => {
  const [x, y] = [released(a), released(b)];
  return x[0] < y[0] || (x[0] === y[0] && x[1] <= y[1]);
};

/**
 * The purged names, `{register, name, since, purged-in}` each, from PURGED_FILE: the rows that left a register before
 * its first edition. The rule withdrawn-options and the cases read them too.
 * @param {string} root
 * @returns {Row[]}
 */
export function purgedNames(root) {
  const [head, ...rows] = readFileSync(join(root, PURGED_FILE), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  if (head !== PURGED_COLUMNS.join('\t')) throw new Error(`${PURGED_FILE}: its header is "${head}", expected "${PURGED_COLUMNS.join(' ')}" joined by tabs`);
  return rows.map((line) => {
    const cells = line.split('\t');
    if (cells.length !== PURGED_COLUMNS.length || !Object.hasOwn(NAME_OF, cells[0])) throw new Error(`${PURGED_FILE}: the row "${line}" is not four cells with a register of ${Object.keys(NAME_OF).join(', ')}`);
    return Object.fromEntries(PURGED_COLUMNS.map((c, i) => [c, cells[i]]));
  });
}

/**
 * No row of a register was withdrawn before the first edition, and no row reuses a purged name.
 * @param {string} root @param {Record<string, Row[]>} registers every row of each register, by file name
 * @returns {Problem[]}
 */
function purgedProblems(root, registers) {
  const out = /** @type {Problem[]} */ ([]);
  const purged = purgedNames(root);
  for (const [file, rows] of Object.entries(registers)) {
    const gone = new Set(purged.filter((p) => p.register === file).map((p) => p.name));
    for (const r of rows) {
      const name = NAME_OF[file](r);
      if (gone.has(name)) out.push([`suite-interface/${file}`, `${name} is a name purged before ${FIRST_PUBLISHED} (${PURGED_FILE}): a purged name is never used again, give the row another name`]);
      else if (!inForce(r) && notAfter(r['withdrawn-in'], FIRST_PUBLISHED)) out.push([`suite-interface/${file}`, `${name} was withdrawn in ${r['withdrawn-in']}, before any edition published it: remove the row and list ${name} in ${PURGED_FILE}`]);
    }
  }
  return out;
}

/**
 * The ring of each row of operations.tsv and options.tsv: 2 or 3; an operation is ring 2 iff Part 1 states it (its
 * section I.5.n); an option is ring 2 only on a name of ring 2, or on every name, and only if Part 1 names it.
 * @param {Row[]} operations @param {Row[]} options @param {string} part1
 * @returns {Problem[]}
 */
function ringProblems(operations, options, part1) {
  const out = /** @type {Problem[]} */ ([]);
  const stated = new Set([...part1.matchAll(/^### I\.5\.\d+ `([a-z]+)`$/gm)].map((m) => m[1]));
  const ringOf = new Map(operations.filter(inForce).map((r) => [r.name, r.ring]));
  for (const r of operations.filter(inForce)) {
    const want = stated.has(r.name) ? '2' : '3';
    if (r.ring !== want) out.push(['suite-interface/operations.tsv', `${r.name}: the ring is "${r.ring}", and is ${want}, since Part 1 ${want === '2' ? 'states' : 'does not state'} the operation (### I.5.n)`]);
  }
  for (const r of options.filter(inForce)) {
    const key = `${r.operation} ${r.option}`;
    const named = new RegExp(`\`[^\`\\n]*(?<![\\w-])${r.option.replace(/-/g, '\\-')}(?![\\w-])[^\`\\n]*\``).test(part1);
    if (!RINGS.includes(r.ring)) out.push(['suite-interface/options.tsv', `${key}: the ring is "${r.ring}", none of 2, 3`]);
    else if (r.ring === '2' && r.operation !== '*' && ringOf.get(r.operation) !== '2') out.push(['suite-interface/options.tsv', `${key}: ring 2 on ${r.operation}, an operation of ring ${ringOf.get(r.operation) ?? 'none'}: write 3`]);
    else if (r.ring === '2' && !named) out.push(['suite-interface/options.tsv', `${key}: ring 2, and Part 1 names no ${r.option}: write 3, or state the option in Part 1`]);
  }
  return out;
}

/** No two causes in force share one name, under one code or two. @param {Row[]} refusals @returns {Problem[]} */
function causeNameProblems(refusals) {
  const codes = new Map();
  for (const r of refusals.filter(inForce)) codes.set(r.cause, [...(codes.get(r.cause) ?? []), r.code]);
  return [...codes].filter(([, c]) => c.length > 1).map(([cause, c]) => ['suite-interface/refusals.tsv', `the cause name "${cause}" stands under ${c.join(' and ')}: a caller reads the cause alone, so each name stands once; rename all but one`]);
}

/**
 * No two causes in force share one sentence in a table of messages: each says its own cause.
 * @param {Row[]} refusals @param {{ name: string, rows: Map<string, string> }[]} tables
 * @returns {Problem[]}
 */
function sharedSentenceProblems(refusals, tables) {
  const out = /** @type {Problem[]} */ ([]);
  const causes = refusals.filter(inForce).map((r) => `${r.code} ${r.cause}`);
  for (const { name, rows } of tables) {
    const bySentence = new Map();
    for (const c of causes) if (rows.has(c)) bySentence.set(rows.get(c), [...(bySentence.get(rows.get(c)) ?? []), c]);
    for (const keys of bySentence.values()) if (keys.length > 1) out.push([`data/${name}`, `${keys.join(', ')} share one sentence: write for each a sentence that names its own cause`]);
  }
  return out;
}

/** The count of the server's tools that Part 2 4.2 writes is the length of SERVER_TOOLS. @param {string} programText @returns {Problem[]} */
function serverToolCountProblems(programText) {
  const at = programText.indexOf(`\n${TOOLS_HEADING}\n`);
  const section = at === -1 ? '' : programText.slice(at + 1, programText.indexOf('\n### ', at + 1));
  const m = TOOLS_COUNT.exec(section);
  const want = `**${NUMBER_WORDS[SERVER_TOOLS.length] ?? SERVER_TOOLS.length} tools at most**`;
  if (!m) return [['specs/program.md 4.2', `the section names no count of the form ${want}; SERVER_TOOLS of src/ops/table.mjs holds ${SERVER_TOOLS.length} tools`]];
  if (NUMBER_WORDS.indexOf(m[1]) !== SERVER_TOOLS.length) return [['specs/program.md 4.2', `says ${m[0]}, and SERVER_TOOLS of src/ops/table.mjs holds ${SERVER_TOOLS.length} tools: write ${want}`]];
  return [];
}

/**
 * The causes in force that no vector of suite-interface/ holds, against the hand list `listed` (cause -> why no vector
 * holds it): every such cause of ring 2 or 2+ is listed, and every listed cause has its row in force and no vector.
 * A cause of ring 3 that no vector holds is the product's, held by the cases of test/, and is listed only while a
 * vector is due for it.
 * @param {string} interfaceDir @param {Row[]} refusals @param {Record<string, string>} listed
 * @returns {{ problems: Problem[], waiting: string[] }}
 */
function vectorCauseProblems(interfaceDir, refusals, listed) {
  const held = expectedRefusals(readVectors(interfaceDir));
  const rows = new Map(refusals.filter(inForce).map((r) => [`${r.code} ${r.cause}`, r]));
  const problems = /** @type {Problem[]} */ ([]);
  const where = 'CAUSES_WITHOUT_VECTOR of scripts/extract-data.mjs';
  for (const [key, r] of rows) {
    if (!held.has(key) && r.ring !== '3' && !Object.hasOwn(listed, key)) problems.push(['suite-interface/refusals.tsv', `${key} (ring ${r.ring}) is held by no vector of suite-interface/: write one in test/interface/vectors/ and run node test/interface/generate.mjs, or list it in ${where} with the reason no vector can hold it`]);
  }
  for (const key of Object.keys(listed)) {
    if (!rows.has(key)) problems.push(['scripts/extract-data.mjs', `${where} lists ${key}, which is no cause in force of suite-interface/refusals.tsv: remove it from the list`]);
    else if (held.has(key)) problems.push(['scripts/extract-data.mjs', `${where} lists ${key}, and a vector of suite-interface/ holds it: remove it from the list`]);
  }
  return { problems, waiting: Object.entries(listed).filter(([k]) => rows.has(k) && !held.has(k)).map(([k, why]) => `${k}: ${why}`) };
}

/**
 * Every rule of this module.
 * @param {{ root: string, programText: string, registers: Record<string, Row[]>, tables: { name: string, rows: Map<string, string> }[], listed: Record<string, string> }} input
 * @returns {{ problems: Problem[], waiting: string[] }}
 */
export function registerRuleProblems({ root, programText, registers, tables, listed }) {
  let part1;
  try {
    part1 = splitProgram(programText).part1;
  } catch (e) {
    return { problems: [['specs/program.md', /** @type {Error} */ (e).message]], waiting: [] };
  }
  const refusals = registers['refusals.tsv'];
  const vectors = vectorCauseProblems(join(root, 'suite-interface'), refusals, listed);
  return {
    problems: [
      ...purgedProblems(root, registers),
      ...ringProblems(registers['operations.tsv'], registers['options.tsv'], part1),
      ...causeNameProblems(refusals),
      ...sharedSentenceProblems(refusals, tables),
      ...serverToolCountProblems(programText),
      ...vectors.problems,
    ],
    waiting: vectors.waiting,
  };
}
