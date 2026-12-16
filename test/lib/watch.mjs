// The readings a run of test/checks.mjs --readings appends to data/readings.tsv: one per check played that needs
// what the gate does not have (a network, a model, a privileged machine), on the program the tree builds, with an
// alarm for each whose verdict differs from its last decided reading in the same environment. A check that could not
// decide is read as void: it raises no alarm and decides no row. A check that measures a row of data/platforms.tsv is
// read under that row (readingIdOf of scripts/build-readings.mjs).

import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { READINGS_FILE, READING_COLUMNS, lastReading, readReadings, readingIdOf } from '../../scripts/build-readings.mjs';
import { isControl } from '../../scripts/lib/check-lines.mjs';
import { programDigest } from '../../scripts/lib/program-digest.mjs';

/** What a check may require that the gate does not have: the checks the watch plays and records. */
const WATCHED = ['network', 'model', 'privileged'];

/** The environment of a reading made here: the system, the machine and the Node that ran it. */
export const hereEnvironment = () => `os=${process.platform} arch=${process.arch} node=${process.versions.node}`;

/**
 * The digest of the program the tree builds (scripts/lib/program-digest.mjs), which every reading names as its subject;
 * a refusal sentence when dist/base.mjs is not built.
 * @param {string} root @returns {{ digest: string } | { refusal: string }}
 */
export function subjectOf(root) {
  const bundle = join(root, 'dist', 'base.mjs');
  if (!existsSync(bundle)) return { refusal: '--readings names the program each reading ran: build dist/base.mjs first (npm run build)' };
  return { digest: programDigest(readFileSync(bundle, 'utf8'), readFileSync(join(root, 'data', 'platforms.tsv'), 'utf8')) };
}

// A tab or a line break in a cell would start another cell or another reading; every control character becomes a space.
const cellOf = (/** @type {string} */ text) => [...text].map((ch) => (isControl(ch) ? ' ' : ch)).join('');

/**
 * The line of a reading for one check played, and its alarm when the last reading of the same check in the same
 * environment gave another verdict.
 * @param {{ id: string, run: string[] | null }} c @param {{ verdict: string, detail: string, undecided?: true }} r
 * @param {{ readings: Record<string, string>[], subject: string, environment: string, date: string }} at
 */
function readingOf(c, r, at) {
  let verdict = 'fail';
  if (r.verdict === 'PASS') verdict = 'pass';
  else if (r.undecided) verdict = 'void';
  const check = readingIdOf(c.id);
  const same = at.readings.filter((x) => x.check === check && x.environment === at.environment);
  const last = verdict === 'void' ? null : lastReading(same, check);
  // The note is the first line of the detail under the verdict line, which says why a check failed.
  const note = r.verdict === 'KNOWN' ? 'a known failure' : r.detail.split('\n').map((l) => l.trim()).find((l) => l !== '' && !/^(PASS|FAIL|KNOWN)\b/.test(l)) ?? '-';
  const cells = { check, subject: at.subject, environment: at.environment, verdict, rule: 'the verdict its runner gives', run: (c.run ?? []).join(' ') || '-', date: at.date, earlier: String(same.length), note: note.slice(0, 300) };
  const line = READING_COLUMNS.map((k) => cellOf(cells[/** @type {keyof typeof cells} */ (k)])).join('\t');
  const alarm = last && last.verdict !== verdict ? `ALARM ${check}: ${verdict} here, ${last.verdict} at its last reading of ${last.date} on ${last.subject} (${at.environment})` : null;
  return { line, alarm };
}

/**
 * Appends a reading for each check played that the watch records, and returns the alarms.
 * @param {string} root @param {{ id: string, run: string[] | null, requires: string }[]} played
 * @param {Map<string, { verdict: string, detail: string, undecided?: true }>} results @param {string} subject
 */
export function appendReadings(root, played, results, subject) {
  const file = join(root, READINGS_FILE);
  const readings = readReadings(readFileSync(file, 'utf8'), (where, what) => {
    throw new Error(`${where}: ${what}; no reading was appended`);
  });
  const at = { readings, subject, environment: hereEnvironment(), date: new Date().toISOString().slice(0, 10) };
  const made = played.filter((c) => WATCHED.includes(c.requires) && results.get(c.id) && results.get(c.id)?.verdict !== 'PENDING').map((c) => readingOf(c, /** @type {{ verdict: string, detail: string }} */ (results.get(c.id)), at));
  if (made.length > 0) appendFileSync(file, `${made.map((m) => m.line).join('\n')}\n`);
  return { written: made.length, alarms: made.flatMap((m) => (m.alarm ? [m.alarm] : [])) };
}
