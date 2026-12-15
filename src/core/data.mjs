// The data files the program carries (DATA_NAMES; program Annex C, The data files). Run from the source tree, they
// are read from ../../data/ on first use; in the bundle, scripts/bundle.mjs puts their bytes in place of the
// sentinel of EMBEDDED_DATA, so the program reads no file of its own at run time.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256Prefixed } from './hash.mjs';
import { cmpBytes } from './order.mjs';
import { parseStrictJson } from './safe-json.mjs';

/** The names of the data files the program carries. */
export const DATA_NAMES = [
  'MANIFEST',
  'casefold.txt',
  'ccc.txt',
  'chars.txt',
  'codes.tsv',
  'compose.txt',
  'conflict-names.tsv',
  'decomp.txt',
  'effects.tsv',
  'find-constants.tsv',
  'finders.tsv',
  'function-words.tsv',
  'guide.edits',
  'guarded-calls.tsv',
  'harness-drafts.tsv',
  'harness-files.tsv',
  'harness-keys.tsv',
  'harness-profile.tsv',
  'harness-settings.tsv',
  'harnesses.tsv',
  'help.de.txt',
  'help.en.txt',
  'help.fr.txt',
  'help.it.txt',
  'ignorable.txt',
  'kernel.de.md',
  'kernel.en.md',
  'kernel.fr.md',
  'kernel.it.md',
  'kernel.pages.de.md',
  'kernel.pages.en.md',
  'kernel.pages.fr.md',
  'kernel.pages.it.md',
  'kernel.pages.pre-2.0.en.md',
  'kernel.pre-2.0.en.md',
  'kernel.server.de.md',
  'kernel.server.en.md',
  'kernel.server.fr.md',
  'kernel.server.it.md',
  'kernels.tsv',
  'kinds.tsv',
  'lines.tsv',
  'messages-de.tsv',
  'messages-en.tsv',
  'messages-fr.tsv',
  'messages-it.tsv',
  'messages-studio.de.tsv',
  'messages-studio.en.tsv',
  'messages-studio.fr.tsv',
  'messages-studio.it.tsv',
  'names-refused.tsv',
  'next.tsv',
  'operations.tsv',
  'options.tsv',
  'page-text.tsv',
  'platforms.tsv',
  'protocols.tsv',
  'refusals.tsv',
  'sfold.tsv',
  'statements.tsv',
  'studio.html',
  'trust-differences.tsv',
  'words.tsv',
];

// scripts/bundle.mjs replaces this sentinel with the map of every file of DATA_NAMES.
const EMBEDDED_DATA = /*__BASE_EMBEDDED_DATA__*/ null;

const cache = new Map();

function devDataDir() {
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, '..', '..', 'data');
}

/** Whether the program carries a data file of this name. */
export function hasData(name) {
  if (EMBEDDED_DATA !== null) return Object.prototype.hasOwnProperty.call(EMBEDDED_DATA, name);
  return DATA_NAMES.includes(name) && existsSync(join(devDataDir(), name));
}

// The first line of the help of another language: the digest of the English help it was written for.
const HELP_SOURCE = /^# source sha256:[0-9a-f]{64} help\.en\.txt$/;

/** The help as printed, without the line that names the English help it was written for. @param {string} text */
export function helpBody(text) {
  const nl = text.indexOf('\n');
  return nl !== -1 && HELP_SOURCE.test(text.slice(0, nl)) ? text.slice(nl + 1) : text;
}

/** The help in the language of the call, `help.<lang>.txt` where the program carries it, else the English one. */
export function helpText(/** @type {string} */ lang) {
  const name = `help.${lang}.txt`;
  return helpBody(getData(hasData(name) ? name : 'help.en.txt'));
}

/** The text of a data file. A name the program does not carry is a defect, and is thrown as one. */
export function getData(name) {
  if (cache.has(name)) return cache.get(name);
  let text;
  if (EMBEDDED_DATA !== null) {
    if (!Object.prototype.hasOwnProperty.call(EMBEDDED_DATA, name)) {
      throw new Error(`Unknown embedded data file: ${name}`);
    }
    text = EMBEDDED_DATA[name];
  } else {
    const p = join(devDataDir(), name);
    text = readFileSync(p, 'utf8');
  }
  cache.set(name, text);
  return text;
}

/**
 * The folder that holds data/ and assets/: the repository when the program runs from its source, the folder above
 * dist/ when it runs as the bundle (the release lays the guide out beside it as the repository does).
 */
function releaseRoot() {
  const here = dirname(fileURLToPath(import.meta.url));
  return EMBEDDED_DATA !== null ? resolve(here, '..') : resolve(here, '..', '..');
}

/** The guide as the release ships it, a BASE folder (CONCEPTION 5, item 4): the folder `base version` names. */
export const guideFolder = () => join(releaseRoot(), 'assets', 'guide', 'pages');

/** The guide as one file of edit lines, which `change --edits` proposes as the part `guide/` of a folder. */
export const guideEditsFile = () => join(releaseRoot(), 'data', 'guide.edits');

let guideCache = null;

function loadGuideEntriesMap() {
  if (!guideCache) guideCache = parseGuideEdits(getData('guide.edits'));
  return guideCache;
}

/**
 * The pages and assets of the guide from the text of `guide.edits`: a map from each path to its text, ended by a
 * line feed. Every line that is not blank is `["write","file",<path>,<text>]`, and no path stands twice: a second
 * line for one path would replace the first without a word, so the file is refused with the line that repeats it.
 *
 * @param {string} raw the text of `guide.edits`
 * @returns {Map<string, string>}
 */
export function parseGuideEdits(raw) {
  const map = new Map();
  const lines = raw.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    let arr;
    try {
      arr = parseStrictJson(line);
    } catch (err) {
      throw new Error(`guide.edits line ${i + 1}: invalid JSON (${err.message})`);
    }
    if (!Array.isArray(arr) || arr[0] !== 'write' || arr[1] !== 'file' || typeof arr[2] !== 'string' || typeof arr[3] !== 'string') {
      throw new Error(`guide.edits line ${i + 1}: expected ["write","file",path,text]`);
    }
    if (map.has(arr[2])) throw new Error(`guide.edits line ${i + 1}: the path ${arr[2]} stands on an earlier line too`);
    map.set(arr[2], arr[3].endsWith('\n') ? arr[3] : arr[3] + '\n');
  }
  return map;
}

/** The pages and assets of the guide, from `guide.edits`: `{ name, digest, bytes }` in the order of their paths. */
export function listGuideEntries() {
  const m = loadGuideEntriesMap();
  return [...m.entries()]
    .sort((a, b) => cmpBytes(a[0], b[0]))
    .map(([name, text]) => {
      const buf = Buffer.from(text, 'utf8');
      return { name, digest: sha256Prefixed(buf), bytes: buf.length };
    });
}

/** The text of one path of the guide, ended by a line feed, or null. */
export function getGuideEntry(relPath) {
  const m = loadGuideEntriesMap();
  if (!m.has(relPath)) return null;
  return m.get(relPath);
}

/** The names of the data files this build carries, in the order of their bytes; no file is read. */
export function dataNames() {
  return [...(EMBEDDED_DATA !== null ? Object.keys(EMBEDDED_DATA) : DATA_NAMES)].sort(cmpBytes);
}

/** Every data file as `{ name, digest, bytes }`: what `base data` prints. */
export function listData() {
  const names = dataNames();
  return names.map((name) => {
    const text = getData(name);
    const buf = Buffer.from(text, 'utf8');
    return { name, digest: sha256Prefixed(buf), bytes: buf.length };
  });
}

/** The rows of a table of tab-separated cells; an empty line is no row. */
function parseTsv(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    rows.push(line.split('\t'));
  }
  return rows;
}

/** @type {Array<Record<string, string>> | null} */
let operationsCache = null;

/**
 * The rows in force of `operations.tsv`, one object per operation or command, read once (program Annex C.2): its
 * first line names the columns, each cell is read by the name of its column, and a row withdrawn in a release (its
 * cell `withdrawn-in` not empty) is none. The name, kind, arguments and options of each row are those that
 * src/ops/table.mjs declares, which scripts/extract-data.mjs checks.
 */
export function getOperationsTable() {
  if (!operationsCache) {
    const [head, ...rows] = parseTsv(getData('operations.tsv'));
    const at = (/** @type {string} */ column) => {
      const i = head.indexOf(column);
      if (i < 0) throw new Error(`operations.tsv has no column ${column}`);
      return i;
    };
    const cell = (/** @type {string[]} */ cells, /** @type {string} */ column) => cells[at(column)] ?? '';
    operationsCache = rows.filter((cells) => cell(cells, 'withdrawn-in') === '').map((cells) => ({
      name: cell(cells, 'name'),
      kind: cell(cells, 'kind'),
      args: cell(cells, 'arguments'),
      opts: cell(cells, 'options'),
      onInvalid: cell(cells, 'on-invalid'),
      sources: cell(cells, 'sources'),
      permission: cell(cells, 'permission'),
      purpose: cell(cells, 'purpose'),
      ring: cell(cells, 'ring'),
    }));
  }
  return operationsCache;
}
