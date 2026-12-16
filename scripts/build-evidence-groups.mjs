#!/usr/bin/env node
// The generated list of file-suite groups in docs/evidence.md and docs/fr/preuves.md, built from the bilingual
// `title` (`en`, `fr`) carried by each suite's `// check:` header in the order test/test-all.mjs runs them.
//
// usage: node scripts/build-evidence-groups.mjs [--check]
//   Writes the block between <!-- groups:begin --> and <!-- groups:end --> in docs/evidence.md and
//   docs/fr/preuves.md; with --check, writes nothing and exits 1 naming each page that differs.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkLineOf } from './lib/check-lines.mjs';
import { isStartedScript } from './lib/entry.mjs';
import { runPageBuild } from './lib/page-build.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'node scripts/build-evidence-groups.mjs';
const MARKER_BEGIN = '<!-- groups:begin -->';
const MARKER_END = '<!-- groups:end -->';
// The interface suite is played through two doors, each a group of its own written above the list.
const ABOVE_THE_LIST = new Set(['test/run-interface.mjs']);
/** @type {Array<[string, 'en' | 'fr']>} */
const TARGETS = [
  ['docs/evidence.md', 'en'],
  ['docs/fr/preuves.md', 'fr'],
];

/**
 * The title of the line `check:` of a suite, which its group in the list shows; a fault of the line, or a title
 * missing in a language or written against the French typography, stops the build.
 * @param {string} source
 * @param {string} rel
 * @returns {{ en: string, fr: string }}
 */
function titleOf(source, rel) {
  /** @type {string[]} */
  const faults = [];
  const line = checkLineOf(rel, source, (where, what) => faults.push(`${where}: ${what}`));
  if (faults.length > 0) throw new Error(faults.join('\n'));
  const title = line?.value.title;
  if (!title?.en || !title.fr) throw new Error(`${rel}: its line check: gives no title in en and fr, which its group shows`);
  if (/[\u2013\u2014\u00a0\u202f]/.test(title.fr) || / [:;!?]/.test(title.fr)) {
    throw new Error(`${rel}: the French title has a dash, a no-break space or a space before : ; ! ?`);
  }
  return { en: title.en, fr: title.fr };
}

/**
 * The suites test/test-all.mjs plays, in its order, whose group the list shows: each file it names that carries a
 * line check:, save those whose groups stand above the list. Every file of test/cases/ must be among them.
 * @param {string} root
 * @returns {string[]}
 */
function suiteFilesOfTestAll(root) {
  const testAll = readFileSync(join(root, 'test/test-all.mjs'), 'utf8');
  /** @type {string[]} */
  const ordered = [];
  const seen = new Set();
  for (const m of testAll.matchAll(/^ {2}await test\(([^\n]*)/gm)) {
    const line = m[1];
    const child = /childSuite\(\s*['"]([^'"]+)['"]/.exec(line);
    const direct = /\((test\/[A-Za-z0-9_/-]+\.mjs)\)/.exec(line);
    let rel = direct?.[1];
    if (child) rel = child[1].startsWith('test/') ? child[1] : `test/${child[1]}`;
    if (!rel || seen.has(rel) || ABOVE_THE_LIST.has(rel) || !existsSync(join(root, rel))) continue;
    // A suite with ids (needs, promises, probes, simulations) carries no line: its cases are checks of their own.
    if (checkLineOf(rel, readFileSync(join(root, rel), 'utf8'), () => {}) === null) continue;
    seen.add(rel);
    ordered.push(rel);
  }
  for (const name of readdirSync(join(root, 'test/cases')).filter((f) => f.endsWith('.mjs')).sort()) {
    const rel = `test/cases/${name}`;
    if (!seen.has(rel)) {
      throw new Error(`${rel}: case file is not played by test/test-all.mjs or lacks a check header`);
    }
  }
  return ordered;
}

/**
 * Renders the numbered Markdown list of suites in the requested language.
 * @param {Array<{ title: { en: string, fr: string } }>} headers
 * @param {'en' | 'fr'} lang
 * @returns {string}
 */
function renderGroups(headers, lang) {
  return headers.map((h, i) => `${i + 1}. ${h.title[lang]}`).join('\n');
}

/**
 * Replaces the content between MARKER_BEGIN and MARKER_END in a Markdown page.
 * @param {string} text
 * @param {string} file
 * @param {string} body
 * @returns {string}
 */
function withEvidenceGroups(text, file, body) {
  const begin = text.indexOf(MARKER_BEGIN);
  const end = text.indexOf(MARKER_END);
  if (begin === -1 || end === -1 || end < begin || text.indexOf(MARKER_BEGIN, begin + 1) !== -1 || text.indexOf(MARKER_END, end + 1) !== -1) {
    throw new Error(`${file}: expected exactly one "${MARKER_BEGIN}" followed by one "${MARKER_END}"`);
  }
  return `${text.slice(0, begin + MARKER_BEGIN.length)}\n${body}\n${text.slice(end)}`;
}

/** @param {string[]} argv */
function main(argv) {
  return runPageBuild({
    self: SELF,
    root: ROOT,
    argv,
    differs: 'its generated list of test groups differs from the check headers',
    plan: () => {
      const titles = suiteFilesOfTestAll(ROOT).map((rel) => ({ title: titleOf(readFileSync(join(ROOT, rel), 'utf8'), rel) }));
      return {
        pages: TARGETS.map(([path, lang]) => /** @type {import('./lib/page-build.mjs').PageBuild} */ ([path, (text) => withEvidenceGroups(text, path, renderGroups(titles, lang))])),
        done: `every evidence group list is the generated one (${titles.length} suites)`,
      };
    },
  });
}

if (isStartedScript(import.meta.url)) process.exitCode = main(process.argv.slice(2));
