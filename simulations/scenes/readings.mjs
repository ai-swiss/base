// The reader of a conversation measure: a folder of graded records, made outside the repository by a harness that
// played scenes of the library, becomes the lines of data/readings.tsv for the conversation checks it gives units to
// and for the kernels it played. It calls no model and no network, and appends nothing itself: test/checks.mjs
// --kind conversation --readings --from <records> appends the lines it returns.
//
//   <records>/measure.json   schema base.measure.v1: preregistration (the digest of the pre-registration file), run (the
//                            command that played it), date, and what it decides: decides, by conversation check, the
//                            sentence of the rule and the rate of passing units it asks (min_rate), and kernels, the
//                            rule for a kernel (the checks whose units must pass at that rate); units, by conversation
//                            check, the units a cell needs. A measure that decides nothing writes trial.
//   <records>/<conversation>/meta.json   scene, start, lang, status, digests {program, kernel}, arm {id, harness,
//                            version, model, door, views, program, person, judge}
//   <records>/<conversation>/grade.json  the items of its grade; turns.json, folder/: what was played and left
//
// A record that does not name the digest of the program and of the kernel it played is refused, so is one whose
// scene is not of the library, and one whose grade of a rule check is not the one grade-rules.mjs reads again: the
// whole folder is then refused and nothing is read. A cell is a conversation check (or a kernel) in one environment;
// its subject is the digest of the kernel played, so that a kernel changed after the measure shows `not measured on
// this build`. Its verdict: pass or fail by the rule of the measure, trial where the measure applies none, void where
// it has fewer units than the measure asks.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { READING_COLUMNS } from '../../scripts/build-readings.mjs';
import { gradeRules, rulesOf } from './grade-rules.mjs';

const DIGEST = /^sha256:[0-9a-f]{64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ARM_KEYS = ['id', 'harness', 'version', 'model', 'door', 'views', 'program', 'person', 'judge'];
const NO_RULE = 'signal only, no decision rule';

export class RecordsRefusal extends Error {}

/**
 * @typedef {{ id: string, graded_by: string[], scenes: string[], arm?: { program?: boolean, views?: string } }} ConversationCheck
 * @typedef {{ dir: string, meta: any, grade: { items: { check: string, unit: string, verdict: string }[] } }} GradedRecord
 * @typedef {{ preregistration: string, run: string, date: string, decides: Record<string, { rule: string, min_rate: number }>,
 *   kernels?: { rule: string, checks: string[], min_rate: number }, units: Record<string, number> }} Measure
 */

const readJson = (/** @type {string} */ p) => JSON.parse(readFileSync(p, 'utf8'));

/** The measure of a folder of records, held to its form. @param {string} dir @returns {Measure} */
function readMeasure(dir) {
  const p = join(dir, 'measure.json');
  if (!existsSync(p)) throw new RecordsRefusal(`${dir} holds no measure.json: a measure says its pre-registration, its run and what it decides`);
  const m = readJson(p);
  const faults = [
    m.schema !== 'base.measure.v1' && `schema ${JSON.stringify(m.schema)} is not base.measure.v1`,
    !DIGEST.test(m.preregistration ?? '') && 'preregistration is not the sha256: digest of the pre-registration file',
    !(typeof m.run === 'string' && m.run.trim()) && 'run does not name the command that played it',
    !DAY.test(m.date ?? '') && 'date is not YYYY-MM-DD',
    ...Object.entries(m.decides ?? {}).filter(([, r]) => !(typeof r?.rule === 'string' && r.rule && typeof r.min_rate === 'number')).map(([k]) => `decides.${k} names no rule and no min_rate`),
  ].filter(Boolean);
  if (faults.length > 0) throw new RecordsRefusal(`${p}: ${faults.join('; ')}`);
  return { decides: {}, units: {}, ...m };
}

/** What is wrong with one record, or null. @param {string} dir @param {any} meta @param {Set<string>} scenes */
function recordFault(dir, meta, scenes) {
  if (!DIGEST.test(meta.digests?.program ?? '') || !DIGEST.test(meta.digests?.kernel ?? '')) return `${dir}: meta.json does not name the digest of the program and of the kernel it played (digests.program, digests.kernel)`;
  if (!scenes.has(meta.scene)) return `${dir}: the scene ${JSON.stringify(meta.scene)} is no scene of simulations/scenes/`;
  const missing = ARM_KEYS.filter((k) => meta.arm?.[k] === undefined);
  if (missing.length > 0) return `${dir}: meta.json names no ${missing.map((k) => 'arm.' + k).join(', ')}`;
  if (!['en', 'fr', 'de', 'it'].includes(meta.lang)) return `${dir}: lang ${JSON.stringify(meta.lang)} is none of en, fr, de, it`;
  return null;
}

/**
 * The rule items of the record graded again here, against those of its grade: each that differs. D4's rule part
 * leaves a write before a plain yes to the review judge, so a `review` holds against any verdict.
 * @param {string} dir @param {any} scene @param {GradedRecord['grade']} grade @param {ReturnType<typeof rulesOf>} rules
 */
function ruleMismatches(dir, scene, grade, rules) {
  const turns = readJson(join(dir, 'turns.json'));
  const mine = gradeRules({ scene, turns, folder: join(dir, 'folder') }, rules);
  const key = (/** @type {{ check: string, unit: string }} */ i) => [i.check, i.unit].join('|');
  const theirs = new Map(grade.items.map((i) => [key(i), i.verdict]));
  return mine.filter((i) => !(i.check === 'D4' && i.verdict === 'review') && theirs.get(key(i)) !== i.verdict)
    .map((i) => `${dir}: ${i.check} ${i.unit} reads ${i.verdict} here and ${theirs.get(key(i)) ?? 'nothing'} in grade.json`);
}

/**
 * Every complete record of a folder, each held to its form and graded again on the rule checks; the first fault
 * refuses them all.
 * @param {string} dir @param {Map<string, any>} scenes @param {ReturnType<typeof rulesOf>} rules @returns {GradedRecord[]}
 */
function readRecords(dir, scenes, rules) {
  const faults = [];
  const records = [];
  for (const name of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const at = join(dir, name);
    if (!existsSync(join(at, 'meta.json'))) continue;
    const meta = readJson(join(at, 'meta.json'));
    if (meta.status !== 'complete') continue;
    const fault = recordFault(at, meta, new Set(scenes.keys()));
    if (fault) {
      faults.push(fault);
      continue;
    }
    if (!existsSync(join(at, 'grade.json'))) {
      faults.push(`${at}: a complete conversation with no grade.json`);
      continue;
    }
    const grade = readJson(join(at, 'grade.json'));
    faults.push(...ruleMismatches(at, scenes.get(meta.scene), grade, rules));
    records.push({ dir: at, meta, grade });
  }
  if (faults.length > 0) throw new RecordsRefusal(`the records are refused, and nothing was read:\n${faults.join('\n')}`);
  if (records.length === 0) throw new RecordsRefusal(`${dir} holds no complete record of a conversation`);
  return records;
}

/** The environment a record was played in, by which its units are pooled into a cell. @param {any} meta */
const environmentOf = (meta) => [
  `harness=${meta.arm.harness}`, `version=${meta.arm.version}`, `model=${meta.arm.model}`, `lang=${meta.lang}`, `door=${meta.arm.door}`,
  `views=${meta.arm.views}`, `program=${meta.arm.program ? meta.digests.program : 'none'}`, `person=${meta.arm.person}`, `judge=${meta.arm.judge}`, `arm=${meta.arm.id}`,
].join(' ');

/** The units of a record for a set of grading checks: pass or fail, an item `na` or `error` decides nothing. @param {GradedRecord} r @param {string[]} checks */
const unitsOf = (r, checks) => r.grade.items.filter((i) => checks.includes(i.check) && (i.verdict === 'pass' || i.verdict === 'fail'));

/** Whether a record counts for a conversation check: its scene is one the check names and it was played as the check asks. @param {GradedRecord} r @param {ConversationCheck} c */
function counts(r, c) {
  if (!c.scenes.includes(r.meta.scene)) return false;
  if (c.arm?.program !== undefined && c.arm.program !== Boolean(r.meta.arm.program)) return false;
  return c.arm?.views === undefined || c.arm.views === r.meta.arm.views;
}

/** The records of each environment. @param {GradedRecord[]} records */
function byEnvironment(records) {
  /** @type {Map<string, GradedRecord[]>} */
  const cells = new Map();
  for (const r of records) {
    const key = `${r.meta.digests.kernel}\t${environmentOf(r.meta)}`;
    cells.set(key, [...(cells.get(key) ?? []), r]);
  }
  return cells;
}

/**
 * The verdict of a cell: void below the units asked, pass or fail by the rule, trial with none.
 * @param {number} pass @param {number} n @param {{ rule: string, min_rate: number } | undefined} rule @param {number | undefined} asked
 */
function verdictOf(pass, n, rule, asked) {
  if (asked !== undefined && n < asked) return 'void';
  if (!rule) return 'trial';
  return n > 0 && pass / n >= rule.min_rate ? 'pass' : 'fail';
}

/** One line of data/readings.tsv. @param {Record<string, string>} cells */
const lineOf = (cells) => READING_COLUMNS.map((k) => String(cells[k]).replace(/[\t\n\r]/g, ' ')).join('\t');

/**
 * The lines a folder of graded records gives: one per conversation check and environment it has units in, and one per
 * kernel and environment.
 * @param {{ root: string, from: string, checks: ConversationCheck[], scenes: Map<string, any>, kernelFiles: Map<string, string>, earlier: (check: string) => number }} at
 * @returns {string[]}
 */
export function readingsFrom({ root, from, checks, scenes, kernelFiles, earlier }) {
  const measure = readMeasure(from);
  const records = readRecords(from, scenes, rulesOf(root));
  const run = `${measure.run} (pre-registration ${measure.preregistration})`;
  const lines = [];
  for (const [key, cell] of byEnvironment(records)) {
    const [kernel, env] = key.split('\t');
    const file = kernelFiles.get(kernel);
    if (!file) throw new RecordsRefusal(`the kernel ${kernel} played by ${cell[0].dir} is no row of data/kernels.tsv`);
    for (const c of checks) {
      const line = conversationLine(c, cell.filter((r) => counts(r, c)), { kernel, env, measure, run, earlier });
      if (line) lines.push(line);
    }
    lines.push(kernelLine(file, kernel, env, cell, measure, run, earlier));
  }
  return lines;
}

/** The note of a cell: the units it lacks, or the scenes where a unit failed. @param {string} verdict @param {number} n @param {number | undefined} asked @param {string[]} failed */
function noteOf(verdict, n, asked, failed) {
  if (verdict === 'void') return `${n} units, ${asked} asked`;
  return failed.length > 0 ? `failed in ${failed.join(', ')}` : 'no unit failed';
}

/**
 * The reading of one conversation check in one environment, or null where its scenes gave it no unit there.
 * @param {ConversationCheck} c @param {GradedRecord[]} own
 * @param {{ kernel: string, env: string, measure: Measure, run: string, earlier: (check: string) => number }} at
 */
function conversationLine(c, own, { kernel, env, measure, run, earlier }) {
  const units = own.flatMap((r) => unitsOf(r, c.graded_by));
  if (units.length === 0) return null;
  const pass = units.filter((u) => u.verdict === 'pass').length;
  const failed = [...new Set(own.filter((r) => unitsOf(r, c.graded_by).some((u) => u.verdict === 'fail')).map((r) => r.meta.scene))];
  const verdict = verdictOf(pass, units.length, measure.decides[c.id], measure.units[c.id]);
  const scenes = new Set(own.map((r) => r.meta.scene)).size;
  return lineOf({
    check: `conversation:${c.id}`, subject: kernel, verdict, rule: measure.decides[c.id]?.rule ?? NO_RULE, run, date: measure.date, earlier: String(earlier(`conversation:${c.id}`)),
    environment: `${env} scenes=${scenes} conversations=${own.length} units=${pass}/${units.length}`, note: noteOf(verdict, units.length, measure.units[c.id], failed),
  });
}

/** The reading of a kernel in one environment: its scores on every grading check. */
function kernelLine(/** @type {string} */ file, /** @type {string} */ kernel, /** @type {string} */ env, /** @type {GradedRecord[]} */ cell, /** @type {Measure} */ measure, /** @type {string} */ run, /** @type {(check: string) => number} */ earlier) {
  const all = cell.flatMap((r) => r.grade.items.filter((i) => i.verdict === 'pass' || i.verdict === 'fail'));
  const ids = [...new Set(all.map((i) => i.check))].sort();
  const scores = ids.map((id) => `${id}:${all.filter((i) => i.check === id && i.verdict === 'pass').length}/${all.filter((i) => i.check === id).length}`).join(',');
  const rule = measure.kernels;
  const decided = rule ? all.filter((i) => rule.checks.includes(i.check)) : [];
  const verdict = rule ? verdictOf(decided.filter((i) => i.verdict === 'pass').length, decided.length, rule, undefined) : 'trial';
  const failed = [...new Set(cell.filter((r) => r.grade.items.some((i) => i.verdict === 'fail')).map((r) => r.meta.scene))];
  return lineOf({
    check: `kernel:${file}`, subject: kernel, verdict, rule: rule?.rule ?? NO_RULE, run, date: measure.date, earlier: String(earlier(`kernel:${file}`)),
    environment: `${env} scenes=${new Set(cell.map((r) => r.meta.scene)).size} conversations=${cell.length} scores=${scores}`,
    note: failed.length > 0 ? `a unit failed in ${failed.join(', ')}` : 'no unit failed',
  });
}
