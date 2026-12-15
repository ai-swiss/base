// The drafts of `base connect <harness> --settings` (program 2.13): the rows of data/harness-drafts.tsv for a harness
// and the levels asked, made into the bytes of each file, or into lines printed for the person where a file cannot be
// written. A function of the table, the levels and the bytes a file holds: no clock, no network.
//
// A JSON file that is absent or empty is the entries alone; a strict JSON object gains the entries it lacks (an array
// the strings it lacks, after its own; a value only where the key is absent) and loses nothing. Any other file (a
// commented or unparsable one, an existing TOML or rule file) is printed for the person, never written.

import { getData } from '../core/data.mjs';
import { cmpBytes } from '../core/order.mjs';
import { readJson } from '../core/settings/readers.mjs';
import { LEVELS, settingsRegisters } from '../core/settings/registers.mjs';
import { GUARD, guardExpressed, surfaceOf } from '../core/settings/surfaces/index.mjs';
import { parseStrictJson } from '../core/safe-json.mjs';

/** What `read` gives for a file that stands but cannot be read as a regular file reached without a link. */
export const UNREADABLE = Symbol('unreadable');

/**
 * Whether every number of a JSON text is written back as it stands: an integer within the safe range, a decimal of at
 * most fifteen significant digits. JSON.stringify writes any other one with other digits.
 * @param {string} text
 */
function numbersKept(text) {
  const outside = text.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  for (const m of outside.matchAll(/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)) {
    const n = Number(m[0]);
    if (/^-?\d+$/.test(m[0]) ? !Number.isSafeInteger(n) : m[0].replace(/[^\d]/g, '').replace(/^0+/, '').length > 15) return false;
  }
  return true;
}

/**
 * @typedef {{ harness: string, capability: string, level: string, file: string, key: string, form: string,
 *   value: string, expressed: string, verified: string, status: string, version: string, source: string }} DraftRow
 * @typedef {{ capability: string, level: string, cls: string, expressed: string, files: { file: string, expressed: string }[] }} Chosen
 * @typedef {{ file: string, bytes: Buffer } | { file: string, snippet: string }} Drafted
 */

const COLUMNS = ['harness', 'capability', 'level', 'file', 'key', 'form', 'value', 'expressed', 'verified', 'status', 'version', 'source'];
const FORMS = new Set(['append', 'set', 'text', 'snippet', 'none']);
const EXPRESSED = new Set(['yes', 'by default', 'no']);
/** The names a person may also type: `claude` for Claude Code, `vscode` for GitHub Copilot in VS Code. */
const ALIASES = /** @type {Record<string, string>} */ ({ claude: 'claude-code', vscode: 'copilot' });

/** @type {DraftRow[] | null} */
let held = null;

/** The rows of the table, checked once against the profile: each capability and level of it, each form of the list. */
export function draftRows() {
  if (held) return held;
  const [head, ...lines] = String(getData('harness-drafts.tsv')).split('\n').filter((/** @type {string} */ l) => l !== '' && !l.startsWith('#')).map((/** @type {string} */ l) => l.split('\t'));
  if (head.join('\t') !== COLUMNS.join('\t')) throw new Error(`data/harness-drafts.tsv: the columns are ${head.join(', ')}, not ${COLUMNS.join(', ')}`);
  const capabilities = new Set(settingsRegisters().profile.map((c) => c.capability));
  const rows = lines.map((cells) => {
    const r = /** @type {DraftRow} */ (Object.fromEntries(COLUMNS.map((c, i) => [c, cells[i] ?? ''])));
    const bad = cells.length !== COLUMNS.length || !capabilities.has(r.capability) || !LEVELS.includes(/** @type {any} */ (r.level))
      || !FORMS.has(r.form) || !EXPRESSED.has(r.expressed) || !r.source.startsWith('https://') || !/^\d{4}-\d\d-\d\d$/.test(r.verified)
      || !/^\S+$/.test(r.version);
    if (bad) throw new Error(`data/harness-drafts.tsv: the row ${cells.join(' ')} breaks the columns of the table`);
    return r;
  });
  held = rows;
  return rows;
}

/** The harness a name of the command line stands for, or null. @param {string} name */
export function draftHarness(name) {
  const h = ALIASES[name] ?? name;
  return draftRows().some((r) => r.harness === h) ? h : null;
}

/** Every harness of the table, in its order, with the aliases after the name they stand for. */
export function draftHarnessList() {
  const names = [...new Set(draftRows().map((r) => r.harness))];
  return names.map((h) => [h, ...Object.keys(ALIASES).filter((a) => ALIASES[a] === h)].join(' or ')).join(', ');
}

/**
 * The level of each capability of the profile, with the changes asked (`<capability>=<level>`), how each file of the
 * harness that the rows of that level name expresses it, and how the harness does as a whole: `no` where the table has
 * no row for that level or no file holds it, `partly` where one file holds it and another, read by another surface of
 * the same tool (the Cursor CLI beside the Agents Window), cannot, else `yes` or `by default` as the files say. A file
 * whose surface has a reading model says `harness-settings` by that model, on the draft as the rows write it.
 * @param {string} harness @param {Map<string, string>} asked
 * @returns {Chosen[]}
 */
export function chosenLevels(harness, asked) {
  const rows = draftRows().filter((r) => r.harness === harness);
  const levels = settingsRegisters().profile.map((c) => ({ ...c, at: asked.get(c.capability) ?? c.level }));
  const used = rows.filter((r) => levels.some((c) => c.capability === r.capability && c.at === r.level));
  return levels.map(({ capability, at, cls }) => {
    const of = rows.filter((r) => r.capability === capability && r.level === at);
    const files = [...new Set(of.map((r) => r.file))].map((file) => {
      const surface = capability === GUARD ? surfaceOf(harness, file) : null;
      const written = used.filter((r) => r.file === file && r.form !== 'none');
      const expressed = surface === null
        ? expressedBy(of.filter((r) => r.file === file))
        : guardExpressed(surface, jsonOf(written), jsonOf(written.filter((r) => r.capability !== capability)), at);
      return { file, expressed };
    });
    return { capability, level: at, cls, expressed: overall(files), files };
  });
}

/** The JSON value the rows of a JSON file write on an empty file; null for a file of another form, read by no JSON model. @param {DraftRow[]} rows */
const jsonOf = (rows) => (rows.every((r) => r.form === 'append' || r.form === 'set') ? mergedJson({}, rows) : null);

/**
 * How the rows of one file express a capability at one level: `no` where a row says the file cannot hold it, `yes`
 * where one writes or prints, else the column of the rows. @param {DraftRow[]} of
 */
function expressedBy(of) {
  if (of.some((r) => r.expressed === 'no')) return 'no';
  return of.some((r) => r.form !== 'none') ? 'yes' : of[0].expressed;
}

/** How the files of a harness express a level together. @param {{ file: string, expressed: string }[]} files */
function overall(files) {
  const holding = files.filter((f) => f.expressed !== 'no');
  if (holding.length === 0) return 'no';
  if (holding.length < files.length) return 'partly';
  return holding.some((f) => f.expressed === 'yes') ? 'yes' : 'by default';
}

/** The rows a draft uses: those of the harness at the level chosen for their capability. @param {string} harness @param {Chosen[]} chosen */
export function usedRows(harness, chosen) {
  const level = new Map(chosen.map((c) => [c.capability, c.level]));
  return draftRows().filter((r) => r.harness === harness && level.get(r.capability) === r.level);
}

const isObj = (/** @type {any} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The object a JSON file holds with the entries of the rows added; null where a key passes through a value that is no
 * object, so that the file cannot take them without a change to what the person wrote.
 * @param {Record<string, any>} start @param {DraftRow[]} rows
 */
function mergedJson(start, rows) {
  const obj = structuredClone(start);
  for (const r of rows) if (!addRow(obj, r)) return null;
  return obj;
}

/**
 * One row added to an object: its string appended to the array at its key unless present, or its value set where the
 * key is absent. False where the key passes through a value that is no object, or ends on one that is no array.
 * @param {Record<string, any>} obj @param {DraftRow} r
 */
function addRow(obj, r) {
  const path = r.key.split('.');
  let at = obj;
  for (const seg of path.slice(0, -1)) {
    if (!Object.hasOwn(at, seg)) at[seg] = {};
    if (!isObj(at[seg])) return false;
    at = at[seg];
  }
  const last = /** @type {string} */ (path.at(-1));
  if (r.form !== 'append') {
    if (!Object.hasOwn(at, last)) at[last] = parseStrictJson(r.value);
    return true;
  }
  if (!Object.hasOwn(at, last)) at[last] = [];
  if (!Array.isArray(at[last])) return false;
  if (!at[last].includes(r.value)) at[last].push(r.value);
  return true;
}

/** The lines of a text file, the top table first, then each table in the order of its first row. @param {DraftRow[]} rows */
function textOf(rows) {
  const keys = [...new Set(rows.map((r) => r.key))];
  const tables = [...keys.filter((k) => k === ''), ...keys.filter((k) => k !== '')];
  const out = [];
  for (const t of tables) {
    if (t !== '') out.push(...(out.length ? [''] : []), `[${t}]`);
    out.push(...rows.filter((r) => r.key === t).map((r) => r.value));
  }
  return `${out.join('\n')}\n`;
}

/**
 * The lines of `snippet` rows under their key: in a TOML file the array of the table, `[a]` then `b = [ ... ]` for the
 * key `a.b`; elsewhere the member of a JSON object, `"key": { ... }`.
 * @param {string} file @param {DraftRow[]} rows
 */
function printedLines(file, rows) {
  return [...new Set(rows.map((r) => r.key))].flatMap((key) => {
    const lines = rows.filter((r) => r.key === key).map((r) => r.value);
    if (!file.endsWith('.toml')) return [`"${key}": {`, ...lines, '}'];
    const cut = key.lastIndexOf('.');
    return [`[${key.slice(0, cut)}]`, `${key.slice(cut + 1)} = [`, ...lines, ']'];
  }).join('\n') + '\n';
}

/** What a person adds by hand: the lines of the rows, under their key. @param {string} file @param {DraftRow[]} rows */
function snippetOf(file, rows) {
  if (rows.every((r) => r.form === 'snippet')) return printedLines(file, rows);
  if (rows.every((r) => r.form === 'text')) return textOf(rows);
  return `${JSON.stringify(mergedJson({}, rows), null, 2)}\n`;
}

/**
 * The draft of each file the rows name, in the order of their first row: its bytes where the program may write it,
 * else the text to add by hand. `read` gives the bytes the file holds now, null where none stands, UNREADABLE where
 * one stands that cannot be read.
 * @param {DraftRow[]} rows @param {(file: string) => Buffer | null | typeof UNREADABLE} read
 * @returns {Drafted[]}
 */
export function draftFiles(rows, read) {
  const written = rows.filter((r) => r.form !== 'none');
  const files = [...new Set(written.map((r) => r.file))];
  return files.map((file) => {
    const of = written.filter((r) => r.file === file);
    const bytes = of.some((r) => r.form === 'snippet') ? null : draftBytes(of, read(file));
    return bytes === null ? { file, snippet: snippetOf(file, of) } : { file, bytes };
  });
}

/**
 * The bytes of one drafted file, or null where it is printed instead: a file that cannot be read as a regular file
 * reached without a link, a text file that holds another text, a JSON file that is no object the reader takes whole.
 * @param {DraftRow[]} of @param {Buffer | null | typeof UNREADABLE} now
 * @returns {Buffer | null}
 */
function draftBytes(of, now) {
  if (now === UNREADABLE) return null;
  const empty = now === null || now.length === 0;
  if (of.every((r) => r.form === 'text')) {
    // A text file is written where it is absent, or where it holds the draft already: then the change is none.
    const text = Buffer.from(textOf(of), 'utf8');
    return empty || now.equals(text) ? text : null;
  }
  let start = {};
  if (!empty) {
    // Written again only where reading and writing lose nothing: the reader of I.10 takes it (no byte order mark, no
    // key twice, no deep nesting), and no number holds more digits than a JSON number keeps.
    const found = readJson(now);
    if (found === null || !numbersKept(now.toString('utf8'))) return null;
    start = found.value;
  }
  const merged = isObj(start) ? mergedJson(start, of) : null;
  return merged === null ? null : Buffer.from(`${JSON.stringify(merged, null, 2)}\n`, 'utf8');
}

/** The day, source and status of the oldest row used: what the print says the mapping was checked against. @param {DraftRow[]} rows */
export function oldestRow(rows) {
  const oldest = [...rows].sort((a, b) => cmpBytes(a.verified, b.verified))[0];
  return oldest ? { date: oldest.verified, source: oldest.source, status: oldest.status } : null;
}
