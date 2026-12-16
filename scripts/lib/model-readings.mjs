// The readings that hold the reading models of the harness surfaces (src/core/settings/surfaces/): each case of a
// model whose harness is played has a reading in data/readings.tsv, check `model:<surface>/<case>`, its subject the
// digest of the case with the decision the model gives it, taken on the harness version data/harness-drafts.tsv names
// for the file (scripts/real-harness-settings.mjs --models). A model is held where every case has, on that version,
// a last decided reading that passed, no more than ninety days before the day given. Reads tables, never the clock.

import { createHash } from 'node:crypto';

import { SURFACES } from '../../src/core/settings/surfaces/index.mjs';

/** @typedef {import('../../src/core/settings/surfaces/index.mjs').Surface} Surface @typedef {import('../../src/core/settings/surfaces/index.mjs').Case} Case */

/** How old a reading may be, in days before the day given: the limit of the settings registers. */
export const MAX_DAYS = 90;
/** The version cell of a row that no played harness holds. */
const UNMEASURED = '-';

/** The check of data/readings.tsv a case is read under. @param {Surface} s @param {Case} c */
export const caseCheck = (s, c) => `model:${s.id}/${c.name}`;

/** The digest of a case with the decision its model gives it: a reading of another case or another decision is none of it. @param {Surface} s @param {Case} c */
export function caseDigest(s, c) {
  const text = JSON.stringify({ surface: s.id, file: s.file, name: c.name, value: c.value, act: c.act, decision: s.decide(c.value, c.act) });
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
}

/** The members of an environment cell, `key=value` separated by spaces. @param {string} cell */
const envOf = (cell) => Object.fromEntries(cell.split(' ').map((kv) => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]));

/**
 * The last decided reading of a case on a version, or null: the latest date, and of two of one date the later line.
 * @param {Record<string, string>[]} readings @param {Surface} s @param {Case} c @param {string} version
 */
function lastOf(readings, s, c, version) {
  const check = caseCheck(s, c);
  const digest = caseDigest(s, c);
  const of = readings.filter((r) => r.check === check && r.subject === digest && r.verdict !== 'void' && envOf(r.environment).version === version);
  return of.reduce((/** @type {Record<string, string> | null} */ last, r) => (last === null || r.date >= last.date ? r : last), null);
}

/**
 * The version the rows of a surface's file name, or the reason they name none it can be held on.
 * @param {Surface} s @param {Record<string, string>[]} drafts
 * @returns {{ version: string } | { problem: string | null }}
 */
function namedVersion(s, drafts) {
  const versions = [...new Set(drafts.filter((r) => r.harness === s.harness && r.file === s.file).map((r) => r.version))];
  const rows = `data/harness-drafts.tsv: the rows of ${s.harness} ${s.file}`;
  if (versions.length !== 1) return { problem: `${rows} name ${versions.length} versions (${versions.join(', ')}), one is expected` };
  const [version] = versions;
  if (s.probe === null) return { problem: version === UNMEASURED ? null : `${rows} name the version ${version}, and no case of its model is played: write ${UNMEASURED}` };
  if (version === UNMEASURED) return { problem: `${rows} name no version, and its model is played by ${s.probe}: name the version its readings hold` };
  return { version };
}

/**
 * What keeps one case from being held on a version by `limit`, or null.
 * @param {Record<string, string>[]} readings @param {Surface} s @param {Case} c @param {string} version @param {string} day
 */
function caseProblem(readings, s, c, version, day) {
  const last = lastOf(readings, s, c, version);
  const check = caseCheck(s, c);
  if (last === null) return `data/readings.tsv: no reading of ${check} on ${s.harness} ${version}: run node scripts/real-harness-settings.mjs --models --host ${s.harness} --readings`;
  if (last.verdict !== 'pass') return `data/readings.tsv:${last.line}: ${s.harness} ${version} decides ${check} otherwise than its model (${last.note}): correct the model and the drafts`;
  const limit = Date.parse(`${day}T00:00:00Z`) - MAX_DAYS * 86400000;
  return Date.parse(`${last.date}T00:00:00Z`) < limit ? `data/readings.tsv:${last.line}: ${check} was read on ${last.date}, more than ${MAX_DAYS} days before ${day}: play it again` : null;
}

/**
 * What keeps the models from being held: the version the rows of each surface's file name, and for a played surface
 * each case with no passing reading on that version, or one older than ninety days before `day`.
 * @param {{ drafts: Record<string, string>[], readings: Record<string, string>[], day: string, surfaces?: Surface[] }} given
 * @returns {string[]}
 */
export function modelProblems({ drafts, readings, day, surfaces = SURFACES }) {
  return surfaces.flatMap((s) => {
    const named = namedVersion(s, drafts);
    if (!('version' in named)) return named.problem === null ? [] : [named.problem];
    if (s.cases.length === 0) return [`${s.id}: the model of a played surface has no case`];
    return s.cases.flatMap((c) => caseProblem(readings, s, c, named.version, day) ?? []);
  });
}
