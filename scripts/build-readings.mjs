#!/usr/bin/env node
// Writes the cells of data/kernels.tsv and data/platforms.tsv that a measure decides, from the readings that the
// runners append to data/readings.tsv, so that no state of a kernel or a platform is written by hand:
//
//   kernels.tsv    verdict, date and measured-on of each kernel: its last reading (check kernel:<file>), `measured:
//                  pass`, `measured: fail` or `trial`, with the date and the digest of the text it read, and the
//                  harness, model, arm, conversations and scores its environment names (a conversation measure,
//                  simulations/scenes/readings.mjs); not measured with no reading
//   platforms.tsv  status, evidence, date and measured-on of each platform and of the git versions played (check
//                  platform:<name>, git:tested, which the watch writes for the check case:git-matrix): `measured`
//                  where its last reading passed on a build named by its digest (scripts/lib/program-digest.mjs), `not
//                  measured` otherwise, its note as the evidence; a row with no reading is written by hand, and cannot
//                  say `measured`
//
// The program joins each row on the digest of what it holds (src/core/kernels.mjs shownVerdict, src/core/agreed.mjs
// platformState): a reading made on another text or another build shows as `not measured on this build`.
//
// A reading is one line of data/readings.tsv, never rewritten: check, subject (the digest it ran on, or a commit for
// a reading made before a measure named a digest), environment (key=value separated by spaces), verdict (pass, fail,
// trial, or void where the instrument could not decide, which decides no cell), rule (what decides the verdict), run
// (the command), date, earlier (how many readings of the same check came before), note.
//
//   node scripts/build-readings.mjs            writes the cells
//   node scripts/build-readings.mjs --check    writes nothing; exits 1 if a cell is not the one the readings give

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isStartedScript } from './lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const COMMAND = 'node scripts/build-readings.mjs';
export const READINGS_FILE = 'data/readings.tsv';
export const READING_COLUMNS = ['check', 'subject', 'environment', 'verdict', 'rule', 'run', 'date', 'earlier', 'note'];
// A trial is a run of a measure that decides nothing yet: a kernel reads `trial`, a platform stays not measured. A void
// reading is a run whose instrument could not decide (no engine, a machine too loaded, a run stopped): it is kept, and
// the last decided reading stands.
const VERDICTS = ['pass', 'fail', 'trial', 'void'];
// The checks of the index whose reading is that of a row of data/platforms.tsv, by the check that row reads.
/** @type {Record<string, string>} */
export const ROW_READINGS = { 'case:git-matrix': 'git:tested' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;

/**
 * @typedef {Record<string, string>} Reading
 * @typedef {(where: string, what: string) => void} Problem
 */

/** The rows of a TSV text with a header line, `#` lines being comments, each with its line. @param {string} text */
function rowsOf(text) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l !== '' && !l.startsWith('#'));
  const head = at === -1 ? [] : lines[at].split('\t');
  return { head, at, lines, rows: lines.map((l, i) => ({ line: i + 1, cells: l.split('\t') })).filter((r, i) => i > at && lines[i] !== '' && !lines[i].startsWith('#')) };
}

/** The readings, each of its form, or a problem for each that is not. @param {string} text @param {Problem} problem @returns {Reading[]} */
export function readReadings(text, problem) {
  const { head, rows } = rowsOf(text);
  if (head.join('\t') !== READING_COLUMNS.join('\t')) problem(`${READINGS_FILE}:1`, `the header is not ${READING_COLUMNS.join('<TAB>')}`);
  return rows.flatMap(({ line, cells }) => {
    const where = `${READINGS_FILE}:${line}`;
    if (cells.length !== READING_COLUMNS.length) {
      problem(where, `${cells.length} cells, ${READING_COLUMNS.length} are expected`);
      return [];
    }
    const r = Object.fromEntries(READING_COLUMNS.map((c, i) => [c, cells[i]]));
    if (!/^[a-z]+:\S+$/.test(r.check)) problem(where, `the check ${JSON.stringify(r.check)} is not <kind>:<name>`);
    if (!VERDICTS.includes(r.verdict)) problem(where, `the verdict ${JSON.stringify(r.verdict)} is none of ${VERDICTS.join(', ')}`);
    if (!DAY.test(r.date)) problem(where, `the date ${JSON.stringify(r.date)} is not YYYY-MM-DD`);
    if (!/^\d+$/.test(r.earlier)) problem(where, `earlier is ${JSON.stringify(r.earlier)}, not a count`);
    return [{ ...r, line: String(line) }];
  });
}

/** The check a reading of the check `id` of the index is written under. @param {string} id */
export const readingIdOf = (id) => ROW_READINGS[id] ?? id;

/** The last decided reading of a check (a void one decides nothing): the latest date, and of two of one date the later line. @param {Reading[]} readings @param {string} check */
export function lastReading(readings, check) {
  return readings.filter((r) => r.check === check && r.verdict !== 'void').reduce((/** @type {Reading | null} */ last, r) => (last === null || r.date >= last.date ? r : last), null);
}

// The cells of a row of data/kernels.tsv that its last reading writes.
const KERNEL_CELLS = ['harness', 'model', 'date', 'arm', 'conversations', 'scores', 'measured-on', 'verdict'];

/** The value of a key of the environment of a reading (`key=value` separated by spaces), or the empty string. @param {Reading} r @param {string} key */
const envValue = (r, key) => r.environment.split(' ').find((kv) => kv.startsWith(`${key}=`))?.slice(key.length + 1) ?? '';

/**
 * The cells a reading gives a kernel: the harness, the model, the date, the arm and the number of conversations of the
 * measure, its scores, the digest of the text it read and the verdict. A reading that names no digest of the text it
 * read measures no text, and counts as none.
 * @param {Reading | null} r
 */
function kernelCells(r) {
  if (!r || !DIGEST.test(r.subject)) return ['', '', '', '', '', '', '', 'not measured'];
  const verdict = r.verdict === 'trial' ? 'trial' : `measured: ${r.verdict}`;
  return [envValue(r, 'harness'), envValue(r, 'model'), r.date, envValue(r, 'arm'), envValue(r, 'conversations'), envValue(r, 'scores'), r.subject, verdict];
}

/** The cells a reading gives a platform: status, evidence, date, measured-on. @param {Reading} r */
function platformCells(r) {
  const measured = r.verdict === 'pass' && DIGEST.test(r.subject);
  return measured ? ['measured', r.note, r.date, r.subject] : ['not measured', r.note, '', ''];
}

/**
 * A table with the cells the readings decide set, every other byte as it was.
 * @param {string} text @param {string[]} columns the columns the readings write @param {(row: Record<string, string>) => string[] | null} cellsOf
 */
function withCells(text, columns, cellsOf) {
  const { head, lines, at } = rowsOf(text);
  return lines.map((l, i) => {
    if (i <= at || l === '' || l.startsWith('#')) return l;
    const cells = l.split('\t');
    const given = cellsOf(Object.fromEntries(head.map((h, j) => [h, cells[j] ?? ''])));
    if (given) columns.forEach((c, j) => { cells[head.indexOf(c)] = given[j]; });
    return cells.join('\t');
  }).join('\n');
}

/** The check whose readings decide a row of platforms.tsv, or null for a row no reading decides. @param {Record<string, string>} row */
function platformCheck(row) {
  if (row.kind === 'platform') return `platform:${row.name}`;
  return row.kind === 'git' && row.name === 'tested' ? 'git:tested' : null;
}

/**
 * The two tables as the readings make them, with each problem: a reading that is not of its form, a reading of a
 * kernel made on another digest than its text's is kept and shown as such by the program; a row no reading decides
 * that says measured.
 * @param {{ readings: string, kernels: string, platforms: string }} texts @param {Problem} problem
 */
export function buildReadings(texts, problem) {
  const readings = readReadings(texts.readings, problem);
  const kernels = withCells(texts.kernels, KERNEL_CELLS, (row) => kernelCells(lastReading(readings, `kernel:${row.file}`)));
  const platforms = withCells(texts.platforms, ['status', 'evidence', 'date', 'measured-on'], (row) => {
    const check = platformCheck(row);
    const last = check ? lastReading(readings, check) : null;
    if (last) return platformCells(last);
    if (row.status === 'measured') problem('data/platforms.tsv', `${row.kind} ${row.name} says measured and no reading of data/readings.tsv decides it`);
    return null;
  });
  const platformRows = rowsOf(texts.platforms);
  const platformChecks = platformRows.rows.map((r) => platformCheck(Object.fromEntries(platformRows.head.map((h, j) => [h, r.cells[j] ?? '']))));
  const decided = new Set([...platformChecks.filter((c) => c !== null), ...rowsOf(texts.kernels).rows.map((r) => `kernel:${r.cells[0]}`)]);
  for (const r of readings.filter((x) => /^(kernel|platform|git):/.test(x.check) && !decided.has(x.check))) problem(`${READINGS_FILE}:${r.line}`, `${r.check} names no row of data/kernels.tsv or data/platforms.tsv`);
  return { kernels, platforms };
}

/** The three texts of `root`. @param {string} root */
export const readTexts = (root) => ({ readings: readFileSync(join(root, READINGS_FILE), 'utf8'), kernels: readFileSync(join(root, 'data/kernels.tsv'), 'utf8'), platforms: readFileSync(join(root, 'data/platforms.tsv'), 'utf8') });

/** What differs between the tables of `root` and the build of its readings, with the problems of the readings. @param {string} root */
export function readingsProblems(root) {
  /** @type {string[]} */
  const problems = [];
  const texts = readTexts(root);
  const built = buildReadings(texts, (where, what) => problems.push(`${where}: ${what}`));
  for (const name of /** @type {const} */ (['kernels', 'platforms'])) if (built[name] !== texts[name]) problems.push(`data/${name}.tsv: a cell that a reading decides is not the one data/readings.tsv gives: run ${COMMAND}`);
  return { problems, built };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
    console.error(`scripts/build-readings.mjs: the argument ${args.join(' ')} is not read here. Usage: ${COMMAND} [--check]`);
    process.exit(2);
  }
  const { problems, built } = readingsProblems(ROOT);
  const own = problems.filter((p) => !p.endsWith(`run ${COMMAND}`));
  if (own.length > 0 || (args[0] === '--check' && problems.length > 0)) {
    console.error(`${(args[0] === '--check' ? problems : own).join('\n')}\nbuild-readings: nothing was written.`);
    process.exit(1);
  }
  if (args[0] === '--check') {
    console.log('build-readings --check: the verdicts of data/kernels.tsv and the states of data/platforms.tsv are those data/readings.tsv gives.');
    return;
  }
  writeFileSync(join(ROOT, 'data/kernels.tsv'), built.kernels);
  writeFileSync(join(ROOT, 'data/platforms.tsv'), built.platforms);
  console.log('build-readings: wrote the verdicts of data/kernels.tsv and the states of data/platforms.tsv from data/readings.tsv.');
}

if (isStartedScript(import.meta.url)) main();
