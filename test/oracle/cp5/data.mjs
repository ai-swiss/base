// The data files the program carries (DATA_NAMES; program Annex C, The data files). Run from the source tree, they
// are read from ../../data/ on first use; in the bundle, scripts/bundle.mjs puts their bytes in place of the
// sentinel of EMBEDDED_DATA, so the program reads no file of its own at run time.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256Prefixed } from './hash.mjs';
import { cmpBytes } from './order.mjs';

/** The names of the data files the program carries. */
export const DATA_NAMES = [
  'MANIFEST',
  'casefold-16.0.0.txt',
  'chars-16.0.0.txt',
  'codes.tsv',
  'guide.change',
  'help.en.txt',
  'kernel.loop.en.md',
  'kernel.none.en.md',
  'kernel.pages-3.en.md',
  'kernel.server.en.md',
  'kernels.tsv',
  'messages-en.tsv',
  'messages-program.en.tsv',
  'messages-studio.en.tsv',
  'messages-studio.fr.tsv',
  'operations.tsv',
  'refusals.tsv',
  'studio.html',
];

// scripts/bundle.mjs replaces this sentinel with the map of every file of DATA_NAMES.
const EMBEDDED_DATA = /*__BASE_EMBEDDED_DATA__*/ null;

const cache = new Map();

function devDataDir() {
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, 'data');
}

/** Whether the program carries a data file of this name. */
export function hasData(name) {
  if (EMBEDDED_DATA !== null) return Object.prototype.hasOwnProperty.call(EMBEDDED_DATA, name);
  return DATA_NAMES.includes(name) && existsSync(join(devDataDir(), name));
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

let guideCache = null;

function loadGuideEntriesMap() {
  if (!guideCache) guideCache = parseGuideChange(getData('guide.change'));
  return guideCache;
}

/**
 * The pages and assets of the guide from the text of `guide.change`: a map from each path to its text, ended by a
 * line feed. Every line that is not blank is `["write","file",<path>,<text>]`, and no path stands twice: a second
 * line for one path would replace the first without a word, so the file is refused with the line that repeats it.
 *
 * @param {string} raw the text of `guide.change`
 * @returns {Map<string, string>}
 */
export function parseGuideChange(raw) {
  const map = new Map();
  const lines = raw.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    let arr;
    try {
      arr = JSON.parse(line);
    } catch (err) {
      throw new Error(`guide.change line ${i + 1}: invalid JSON (${err.message})`);
    }
    if (!Array.isArray(arr) || arr[0] !== 'write' || arr[1] !== 'file' || typeof arr[2] !== 'string' || typeof arr[3] !== 'string') {
      throw new Error(`guide.change line ${i + 1}: expected ["write","file",path,text]`);
    }
    if (map.has(arr[2])) throw new Error(`guide.change line ${i + 1}: the path ${arr[2]} stands on an earlier line too`);
    map.set(arr[2], arr[3].endsWith('\n') ? arr[3] : arr[3] + '\n');
  }
  return map;
}

/** The pages and assets of the guide, from `guide.change`: `{ name, digest, bytes }` in the order of their paths. */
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

/** Every data file as `{ name, digest, bytes }`: what `base data` prints. */
export function listData() {
  const names = [...(EMBEDDED_DATA !== null ? Object.keys(EMBEDDED_DATA) : DATA_NAMES)].sort(cmpBytes);
  return names.map((name) => {
    const text = getData(name);
    const buf = Buffer.from(text, 'utf8');
    return { name, digest: sha256Prefixed(buf), bytes: buf.length };
  });
}

/** The rows of a table of tab-separated cells; an empty line is no row. */
export function parseTsv(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    rows.push(line.split('\t'));
  }
  return rows;
}
