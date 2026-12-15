// The table of harness files of each START-HERE page, generated: one row per instruction file in force, its file from the
// register suite-interface/harness-files.tsv and its text from the table of the product data/harnesses.tsv, read
// through src/core/harnesses.mjs as `connect` reads them. The page that an assistant reads first and the program then
// never drift apart.
//
// usage: node scripts/harness-table.mjs [--check]
//   Writes the table into every START-HERE page (START-HERE.md, START-HERE.<lang>.md, and their drafts under next/);
//   with --check, writes nothing and exits 1 naming each page whose table differs.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { harnessRows } from '../src/core/harnesses.mjs';
import { isStartedScript } from './lib/entry.mjs';
import { runPageBuild } from './lib/page-build.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'node scripts/harness-table.mjs';
// The header of the table in each language of a START-HERE page: the cells harness, file, its text.
const HEADS = {
  en: ['Harness', 'File', 'Its text'],
  fr: ['Harnais', 'Fichier', 'Son texte'],
  de: ['Host', 'Datei', 'Sein Text'],
  it: ['Ambiente', 'File', 'Il suo testo'],
};
const START_HERE = /^START-HERE(?:\.([a-z]{2}))?\.md$/;

/** The header line of the table in a language; a language with no header here is a defect, named. @param {string} lang */
function headLine(lang) {
  const head = HEADS[/** @type {keyof typeof HEADS} */ (lang)];
  if (!head) throw new Error(`${SELF}: no header of the table of harness files for the language ${lang}: add its three cells to HEADS`);
  return `| ${head.join(' | ')} |`;
}

// A merged server entry (`merge:`) is no text an assistant drafts: it names a server the assistant cannot start, and
// `base connect` proposes it, and `base keep` writes it. The page lists the instruction files alone.
const isInstructionFile = (/** @type {{ text: string }} */ r) => !r.text.startsWith('merge:');

/** The table of the instruction files in a language, its lines joined by line feeds, with no last line feed. @param {string} lang */
export function harnessTable(lang) {
  const rows = harnessRows().filter(isInstructionFile).map((r) => `| \`${r.harness}\` | \`${r.file}\` | \`${r.text}\` |`);
  return [headLine(lang), '|---|---|---|', ...rows].join('\n');
}

/**
 * Where the table of harness files of a page stands: from its header line to the last line that starts with `|`
 * after it, as `[first, end]` of its lines; null when the page has no header line.
 * @param {string[]} lines @param {string} lang
 */
function tableAt(lines, lang) {
  const at = lines.indexOf(headLine(lang));
  if (at < 0) return null;
  let end = at + 1;
  while (end < lines.length && lines[end].startsWith('|')) end++;
  return [at, end];
}

/**
 * A page with its table of harness files replaced by the generated one. A page with no header line of the table is
 * refused by name: the table has no place to go.
 * @param {string} page @param {string} lang
 */
export function withHarnessTable(page, lang) {
  const lines = page.split('\n');
  const place = tableAt(lines, lang);
  if (place === null) throw new Error(`no table of harness files: the page has no line "${headLine(lang)}" where the table goes`);
  return [...lines.slice(0, place[0]), harnessTable(lang), ...lines.slice(place[1])].join('\n');
}

/** Every START-HERE page of a tree, with its language: `[path, lang]`. @param {string} root */
function startHerePages(root) {
  /** @type {[string, string][]} */
  const pages = [];
  for (const dir of ['', 'next']) {
    if (!existsSync(join(root, dir))) continue;
    for (const name of readdirSync(join(root, dir)).sort()) {
      const m = START_HERE.exec(name);
      if (m) pages.push([dir === '' ? name : `${dir}/${name}`, m[1] ?? 'en']);
    }
  }
  return pages;
}

/**
 * The rule harness-table of scripts/check-rules.mjs: per START-HERE page, the lines of its table that differ from the
 * generated one, counted over the longer of the two; a page with no table counts every line of the generated one.
 * @param {string} root
 */
export function measureHarnessTables(root) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const [path, lang] of startHerePages(root)) {
    const lines = readFileSync(join(root, path), 'utf8').split('\n');
    const place = tableAt(lines, lang);
    const got = place === null ? [] : lines.slice(place[0], place[1]);
    const want = harnessTable(lang).split('\n');
    const n = Math.max(want.length, got.length) - want.filter((l, i) => got[i] === l).length;
    if (n > 0) counts.set(path, n);
  }
  return counts;
}

/** @param {string[]} argv */
function main(argv) {
  return runPageBuild({
    self: SELF,
    root: ROOT,
    argv,
    differs: 'its table of harness files is not the one of suite-interface/harness-files.tsv and data/harnesses.tsv',
    plan: () => ({
      pages: startHerePages(ROOT).map(([path, lang]) => /** @type {import('./lib/page-build.mjs').PageBuild} */ ([path, (text) => withHarnessTable(text, lang)])),
      done: 'every table of harness files is the generated one',
    }),
  });
}

if (isStartedScript(import.meta.url)) process.exitCode = main(process.argv.slice(2));
