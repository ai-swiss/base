#!/usr/bin/env node
// The freshness gate of the harness mappings (RELEASING.md): every row of suite-interface/harness-settings.tsv and
// data/harness-drafts.tsv was checked against its source no more than ninety days before the day of the release, and
// the reading model of each surface whose harness is played is held by readings of data/readings.tsv on the version
// the drafts name, none older than ninety days before that day (scripts/lib/model-readings.mjs). It reads the tables
// and the day given, never the clock or the network: the day is the release's, typed by the person who releases, and
// the check of a source is done by reading it, which this script does not do.
//
//   node scripts/check-settings-fresh.mjs --day <YYYY-MM-DD>     exit 1, naming each stale row and each model not
//                                                                held, if one is

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readReadings } from './build-readings.mjs';
import { isStartedScript } from './lib/entry.mjs';
import { MAX_DAYS, modelProblems } from './lib/model-readings.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DAY = /^\d{4}-\d\d-\d\d$/;
const TABLES = ['suite-interface/harness-settings.tsv', 'data/harness-drafts.tsv'];

/** The rows of a table with a header line, `#` lines being comments, as objects by column. @param {string} root @param {string} table */
function tableRows(root, table) {
  const [head, ...rows] = readFileSync(join(root, table), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  return rows.map((cells) => Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ''])));
}

/**
 * What keeps the reading models of `root` from being held on `day`: each reason, naming the file and what to run.
 * @param {string} day @param {string} [root]
 */
export function heldProblems(day, root = ROOT) {
  /** @type {string[]} */
  const problems = [];
  const readings = readReadings(readFileSync(join(root, 'data', 'readings.tsv'), 'utf8'), (where, what) => problems.push(`${where}: ${what}`));
  return [...problems, ...modelProblems({ drafts: tableRows(root, 'data/harness-drafts.tsv'), readings, day })];
}

/**
 * The rows of the two tables checked more than ninety days before `day`: `{table, row, verified}`.
 * @param {string} day @param {string} [root]
 * @returns {{ table: string, row: string, verified: string }[]}
 */
export function staleRows(day, root = ROOT) {
  if (!DAY.test(day)) throw new Error(`the day of the release is ${day}, not YYYY-MM-DD`);
  const limit = Date.parse(`${day}T00:00:00Z`) - MAX_DAYS * 86400000;
  const out = [];
  for (const table of TABLES) {
    for (const r of tableRows(root, table)) {
      if (!('verified' in r)) throw new Error(`${table} has no column verified`);
      if (!DAY.test(r.verified) || Date.parse(`${r.verified}T00:00:00Z`) < limit) out.push({ table, row: Object.values(r).slice(0, 4).join(' '), verified: r.verified });
    }
  }
  return out;
}

if (isStartedScript(import.meta.url)) {
  const at = process.argv.indexOf('--day');
  const day = at === -1 ? '' : process.argv[at + 1] ?? '';
  if (!DAY.test(day)) {
    console.error('check-settings-fresh: give the day of the release, --day YYYY-MM-DD');
    process.exit(2);
  }
  const stale = staleRows(day);
  for (const s of stale) console.error(`${s.table}: ${s.row}: checked on ${s.verified}, more than ${MAX_DAYS} days before ${day}; read its source again and move the day`);
  const unheld = heldProblems(day);
  for (const p of unheld) console.error(p);
  console.log(stale.length + unheld.length === 0
    ? `check-settings-fresh: every row was checked, and every played model read, within ${MAX_DAYS} days of ${day}`
    : `check-settings-fresh: ${stale.length} rows are stale, ${unheld.length} reasons keep a model from being held`);
  process.exitCode = stale.length + unheld.length === 0 ? 0 : 1;
}
