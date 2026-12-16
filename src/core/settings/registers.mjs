// The three registers of the harness settings (Part 1 of the program text, I.10), read once and held to their closed
// lists: `harness-profile.tsv`, the fifteen capabilities with their level and class; `guarded-calls.tsv`, the calls
// an allow rule must not cover and the programs that start another; `harness-settings.tsv`, the keys of each settings
// file that the program reads. A row that breaks a list is a defect of the data, thrown naming the file and the row.

import { getData } from '../data.mjs';
import { HARNESS_FILES } from '../harness-files.mjs';

/** The levels of the profile, narrowest first. */
export const LEVELS = /** @type {const} */ (['deny', 'ask', 'allow']);
/** The eight causes (I.10), in the order the clause gives them. */
const CAUSES = /** @type {const} */ (['yes-call allowed', 'agreed state allowed', 'any command allowed', 'no person answers', 'runs by itself', 'server trusted', 'protection missing', 'not read']);
const FORMATS = new Set(['json', 'jsonc', 'toml-lines', 'opaque']);
const READS = new Set(['allow-commands', 'allow-tools', 'mode', 'flag', 'runs', 'entries', 'opaque']);
const GRAMMARS = new Set(['star', 'prefix', 'prefix-colon', 'opaque']);
const STATUSES = new Set(['verified in docs', 'argued']);
const DAY = /^\d{4}-\d\d-\d\d$/;

/**
 * @typedef {{ capability: string, level: typeof LEVELS[number], cls: 'G' | 'P' }} Capability
 * @typedef {{ program: string, word: string, capability: string }} GuardedCall
 * @typedef {{ file: string, format: string, key: string, reads: string, grammar: string, wrap: string,
 *   values: string[], cause: string, required: string[], verified: string, status: string, source: string }} SettingRow
 */

/**
 * The rows in force of a register of data/, as objects by the names of its columns, after its header is checked.
 * @param {string} name @param {string[]} columns
 * @returns {Record<string, string>[]}
 */
function rowsOf(name, columns) {
  const [head, ...rows] = String(getData(name)).split('\n').filter((/** @type {string} */ l) => l !== '' && !l.startsWith('#')).map((/** @type {string} */ l) => l.split('\t'));
  if (head.join('\t') !== columns.join('\t')) throw new Error(`data/${name}: the columns are ${head.join(', ')}, not ${columns.join(', ')}`);
  return rows.map((cells) => {
    if (cells.length !== columns.length) throw new Error(`data/${name}: the row ${cells.join(' ')} has ${cells.length} cells, not ${columns.length}`);
    return Object.fromEntries(columns.map((c, i) => [c, cells[i]]));
  }).filter((r) => r['withdrawn-in'] === '');
}

const fail = (/** @type {string} */ name, /** @type {Record<string, string>} */ r, /** @type {string} */ why) => {
  throw new Error(`data/${name}: the row ${Object.values(r).join(' ').trim()} ${why}`);
};
const split = (/** @type {string} */ cell) => (cell === '' ? [] : cell.split('|'));

/** @type {{ profile: Capability[], calls: GuardedCall[], launchers: Set<string>, runners: Set<string>, settings: SettingRow[] } | null} */
let held = null;

/** The capabilities of harness-profile.tsv, each level and class of its list. */
function profileRows() {
  return rowsOf('harness-profile.tsv', ['capability', 'level', 'class', 'since', 'withdrawn-in']).map((r) => {
    if (!LEVELS.includes(/** @type {any} */ (r.level))) fail('harness-profile.tsv', r, `has the level ${r.level}, not one of ${LEVELS.join(', ')}`);
    if (r.class !== 'G' && r.class !== 'P') fail('harness-profile.tsv', r, `has the class ${r.class}, not G or P`);
    return /** @type {Capability} */ ({ capability: r.capability, level: r.level, cls: r.class });
  });
}

/** The rows of guarded-calls.tsv by kind: each call names a capability of the profile and a word. @param {Set<string>} capabilities */
function guardedRows(capabilities) {
  const guarded = rowsOf('guarded-calls.tsv', ['kind', 'program', 'word', 'capability', 'since', 'withdrawn-in']);
  for (const r of guarded) if (r.kind !== 'call' && r.kind !== 'launcher' && r.kind !== 'runner') fail('guarded-calls.tsv', r, `has the kind ${r.kind}, not call, launcher or runner`);
  const calls = guarded.filter((r) => r.kind === 'call').map((r) => {
    if (!capabilities.has(r.capability) || r.word === '') fail('guarded-calls.tsv', r, 'names no capability of the profile, or no word');
    return { program: r.program, word: r.word, capability: r.capability };
  });
  const of = (/** @type {string} */ kind) => new Set(guarded.filter((r) => r.kind === kind).map((r) => r.program));
  return { calls, launchers: of('launcher'), runners: of('runner') };
}

/** What a row of harness-settings.tsv breaks among the closed lists, or null. @param {Record<string, string>} r @param {Set<string>} files */
function settingProblem(r, files) {
  if (!files.has(r.file)) return 'names a file that is no harness file of harness-files.tsv';
  if (!FORMATS.has(r.format)) return `has the format ${r.format}`;
  if (!READS.has(r.reads)) return `reads ${r.reads}`;
  if ((r.format === 'opaque') !== (r.reads === 'opaque')) return 'is opaque in its format or its reading, not both';
  if (!DAY.test(r.verified) || !STATUSES.has(r.status) || !r.source.startsWith('https://')) return 'has no day, status or https source';
  if (r.reads === 'allow-commands') return GRAMMARS.has(r.grammar) && r.cause === '' ? null : 'reads allow-commands with no grammar of the list, or with a cause the cover test gives';
  return CAUSES.includes(/** @type {any} */ (r.cause)) ? null : `gives the cause ${r.cause}, which is none of the eight`;
}

/** The rows of harness-settings.tsv, each held to the closed lists, one format per file. */
function settingRows() {
  const files = new Set(HARNESS_FILES);
  const columns = ['file', 'format', 'key', 'reads', 'grammar', 'wrap', 'values', 'cause', 'required', 'verified', 'status', 'source', 'since', 'withdrawn-in'];
  const settings = rowsOf('harness-settings.tsv', columns).map((r) => {
    const why = settingProblem(r, files);
    if (why) fail('harness-settings.tsv', r, why);
    return { file: r.file, format: r.format, key: r.key, reads: r.reads, grammar: r.grammar, wrap: r.wrap, values: split(r.values), cause: r.cause, required: split(r.required), verified: r.verified, status: r.status, source: r.source };
  });
  // One file is read by one reader: two formats for one file would read its bytes two ways.
  for (const f of new Set(settings.map((s) => s.file))) {
    if (new Set(settings.filter((s) => s.file === f).map((s) => s.format)).size !== 1) throw new Error(`data/harness-settings.tsv: the file ${f} has two formats`);
  }
  return settings;
}

/** The three registers, read and checked once. */
export function settingsRegisters() {
  if (held) return held;
  const profile = profileRows();
  const { calls, launchers, runners } = guardedRows(new Set(profile.map((c) => c.capability)));
  held = { profile, calls, launchers, runners, settings: settingRows() };
  return held;
}

/** The `file` of harness-files.tsv of each settings file, in register order. */
export function settingsFiles() {
  return [...new Set(settingsRegisters().settings.map((s) => s.file))];
}
