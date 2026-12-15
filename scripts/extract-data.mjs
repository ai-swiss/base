#!/usr/bin/env node
// Keep data/, suite/, suite-interface/ and specs/program.md in agreement (program Annex B, Annex C, 8.2, 8.3).
//
// The data files are the source and the specification prints them. Three modes, and none writes a file whose source
// does not hold:
//
//   node scripts/extract-data.mjs --check
//       Writes nothing. Compares everything and names each file that differs; exits 1 if any does. It also holds the
//       registers to their rules (the refusal registry is closed, every message has its French row, every `next:` id
//       has its sentence) and prints the counts of the registers.
//
//   node scripts/extract-data.mjs
//       Writes the copies in data/: the files of suite/ that the reader reads by (SUITE_COPIES, against the MANIFEST of
//       suite/), and the registers of the interface (INTERFACE_COPIES), whose MANIFEST in suite-interface/ it writes
//       first. Everything else is compared only.
//
//   node scripts/extract-data.mjs --from-data
//       data/ -> specification. Refuses first, writing nothing, if a copy of suite/ or suite-interface/ differs from
//       its source, if the digest column of kernels.tsv is not the digest of the kernel files, if platforms.tsv is
//       not of the form C.8 gives, if the kernels no longer have the structure 8.2 and 8.3 print, or if a register
//       breaks its rules. Then rewrites Annex B from the page files of the guide, 8.2, 8.3, the tables C.2, C.3, C.4,
//       C.7, C.8 and C.9, the block C.5, the counts that the sentences of C.3 and C.4 give, the digest of C.6 and every
//       digest of C.1. Ends with the same comparison as --check, which must find nothing.
//
// The source of Annex B is the page files under assets/guide/pages/, in the order of GUIDE_PAGE_PATHS.
// data/guide.edits is never written here: scripts/bundle.mjs writes it, its first GUIDE_PAGES lines from those files
// and the release assets after them, and every mode holds those lines to the build of the files. Both scripts read the pages and the
// lines through scripts/guide-change.mjs.
//
// The rows of operations.tsv in force are also held against the one table of the operations, src/ops/table.mjs,
// which the command line, the server and Studio read: each row has the name, the kind, the arguments and the options
// that the table declares for the operation of the same rank, and no row or operation stands alone. The rows of
// options.tsv in force are every option that src/ops/table.mjs gives a word of the command line.
//
// Every refusal named in the text of the specification as a code and a cause in code font (R05 `not found`) is a
// row of the registry; the sentences that say a call is refused and name no code are counted, and their number may
// only fall (UNMARKED_REFUSALS_MAX).
//
// The cells of kernels.tsv and platforms.tsv that a measure decides are held to those scripts/build-readings.mjs writes
// from data/readings.tsv, so that no verdict and no state of a platform is written by hand.
//
// The two parts of the text (scripts/program-parts.mjs): the two marker lines stand once each, in order; the four
// paragraphs of Part 1 that the release reads by their bold label stand once each; the size of Part 1 in words is
// printed, measured and with no ceiling; and every clause of Part 1 is named by a vector of suite-interface/, a
// check that is reported pending, by number, until the lot that writes those vectors is closed.
//
// The Markdown forms this script reads and writes (sections, tables, blocks, block quotes, the pages of Annex B) are
// in scripts/program-markdown.mjs, functions of text alone that the tests try on a few lines. This file holds what
// names the sections of the specification, reads and writes files, compares, and the three modes.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStartedScript } from './lib/entry.mjs';
import { argumentsCell, COMMAND_OPTIONS, COMMAND_TABLE, GLOBAL_OPTIONS, OPERATION_TABLE, optionsCell, optionWord } from '../src/ops/table.mjs';
import { CONVERTER_MESSAGES } from '../src/from-1/causes.mjs';
import { measureFault, shownVerdict } from '../src/core/kernels.mjs';
import { platformMeasureFault, platformState } from '../src/core/agreed.mjs';
import { SIDE_STORE_ENTRIES } from '../src/core/sync-store.mjs';
import { programDigest } from './lib/program-digest.mjs';
import { SENTENCES } from '../src/from-1/sentences.mjs';
import { heldProblems } from './check-held.mjs';
import { readingsProblems } from './build-readings.mjs';
import { helpTwinProblems } from './check-help-twin.mjs';
import { part2Problems } from './check-part2.mjs';
import { labelProblems } from './check-labels.mjs';
import { GUIDE_PAGES, decodeGuideChange, readGuidePages } from './guide-change.mjs';
import { partsProblems, splitProgram } from './program-parts.mjs';
import { purgedNames, registerRuleProblems } from './register-rules.mjs';
import {
  extractBlockquotes,
  extractFirstCodeBlock,
  extractGuidePages,
  extractSection,
  extractTableTsv,
  fenceFor,
  replaceBetween,
  replaceBlockquotes,
  tableCells,
  tableRow,
} from './program-markdown.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BUILD_DIR = resolve(HERE, '..');
const PROGRAM_PATH = join(BUILD_DIR, 'specs', 'program.md');
const SUITE_DIR = join(BUILD_DIR, 'suite');
const INTERFACE_DIR = join(BUILD_DIR, 'suite-interface');
const DATA_DIR = join(BUILD_DIR, 'data');

// The files that Annex C prints whole, each from its file in data/: C.2 to C.5.
const SPEC_TABLES = ['operations.tsv', 'refusals.tsv', 'messages-en.tsv', 'help.en.txt'];
// The kernels (CONCEPTION 5, item 1): one text per language, its variant for a folder that declares `Views:` and the
// text the server sends, in the order of the rows of kernels.tsv. 8.2 prints the English kernel and 8.3 the two places
// where its pages variant differs; the French texts and the server texts are printed by their digests in C.1.
const KERNEL_LANGS = ['en', 'fr', 'de', 'it'];
const KERNEL_FILES = [...KERNEL_LANGS.map((l) => `kernel.${l}.md`), ...KERNEL_LANGS.map((l) => `kernel.pages.${l}.md`), ...KERNEL_LANGS.map((l) => `kernel.server.${l}.md`)];
// The texts an earlier program wrote into folders, after the rows in force (C.7): kept so that `check` names them,
// never written, and asked no measure.
const WITHDRAWN_KERNEL_FILES = ['kernel.pre-2.0.en.md', 'kernel.pages.pre-2.0.en.md'];
const KERNELS_HEADER = ['file', 'language', 'digest', 'words', 'named line', 'harness', 'model', 'date', 'arm', 'conversations', 'scores', 'measured-on', 'verdict', 'withdrawn-in'];
const DATA_SOURCED = [...KERNEL_FILES, ...WITHDRAWN_KERNEL_FILES, 'kernels.tsv', 'platforms.tsv', 'protocols.tsv', ...SPEC_TABLES];
// platforms.tsv and protocols.tsv, unlike every other table of Annex C, keep their header line: the program reads
// their columns by name.
const PLATFORMS_HEADER = ['kind', 'name', 'value', 'status', 'evidence', 'date', 'measured-on'];
const PROTOCOLS_HEADER = ['revision', 'era', 'opening', 'instructions', 'since', 'withdrawn-in'];
const C7_HEADING = '### C.7 The kernel files and `kernels.tsv`';
const KERNEL_82 = '### 8.2 The kernel';
const KERNEL_83 = '### 8.3 The pages variant';

/**
 * The paragraphs of a pages variant (decision 6e): the kernel's, with the first sentence of the second paragraph
 * replaced by the page sentences and one sentence added at the end of the fourth.
 * @param {string[]} kernel @param {string} pageSentences @param {string} last
 */
function pagesOf(kernel, pageSentences, last) {
  const p = [...kernel];
  const cut = p[1].indexOf(': ') === -1 ? -1 : p[1].search(/\. (?=[A-ZÀ-Ý])/);
  p[1] = pageSentences + p[1].slice(cut + 1);
  p[3] = `${p[3]} ${last}`;
  return p;
}
const C8_HEADING = '### C.8 `platforms.tsv`';
const C9_HEADING = '### C.9 `protocols.tsv`';
const C2_HEADING = '### C.2 `operations.tsv`';
const C3_HEADING = '### C.3 `refusals.tsv`';
const C4_HEADING = '### C.4 `messages-en.tsv`';
const C5_HEADING = '### C.5 `help.en.txt`';
// The registers of the interface (ring 2): each file of suite-interface/, hashed in its MANIFEST, is carried in data/
// byte for byte, as the tables of suite/ are.
const INTERFACE_COPIES = ['guarded-calls.tsv', 'harness-files.tsv', 'harness-profile.tsv', 'harness-settings.tsv', 'kinds.tsv', 'lines.tsv', 'next.tsv', 'operations.tsv', 'options.tsv', 'refusals.tsv', 'sfold.tsv', 'trust-differences.tsv'];
// The other files of suite-interface/ that its MANIFEST lists and data/ does not carry, since the program reads none
// of them: the register of the members of a result, the vectors of the cover test, and the files of vectors that
// test/run-interface.mjs plays.
const INTERFACE_ONLY = ['results.tsv', 'envelope.schema.json', 'cover.tsv'];
const isVectorFile = (/** @type {string} */ name) => /^[a-z]+\.jsonl(\.gz)?$/.test(name);
/** The names the MANIFEST of suite-interface/ lists, sorted: the registers, then every file of vectors there. */
const interfaceListed = () => [...INTERFACE_COPIES, ...INTERFACE_ONLY, ...readdirSync(INTERFACE_DIR).filter(isVectorFile)].sort();
// The sentences of the specification that say a call is refused, or that something refuses, and name no code in code
// font (unmarkedRefusals of scripts/program-parts.mjs says which are read). Each carries its
// code and cause; their number may only fall, and stands at 0 once the text is rewritten.
const UNMARKED_REFUSALS_MAX = 0;
// The causes in force that no vector of suite-interface/ holds, each with the reason no vector can hold it yet
// (scripts/register-rules.mjs derives the set from the vectors and fails when this list differs from it). Every run
// prints them; a cause leaves this list in the commit that writes its vector.
const CAUSES_WITHOUT_VECTOR = {
  'R05 not through the server': 'needs the server door of the interface suite',
  'R06 no permission': 'needs the server door of the interface suite',
  'R05 no hard links': 'needs a volume that makes no hard links, which the interface suite does not mount',
  'R06 not attested': 'needs a person who types a wrong code at a terminal, which the interface suite does not play',
  'R06 invalid grant': 'only allow, a command of the product, raises it: run reads a grant it cannot parse as no grant',
  'R09 defect': 'no call of a sound program gives it',
};
// The files of suite/ that the program carries in data/, byte for byte: the MANIFEST and the tables the reader reads by.
// The conflicted-copy patterns of N420 are no file of suite/: data/conflict-names.tsv is the program's own list.
export const SUITE_COPIES = ['MANIFEST', 'casefold.txt', 'ccc.txt', 'chars.txt', 'codes.tsv', 'compose.txt', 'decomp.txt', 'effects.tsv', 'harness-keys.tsv', 'ignorable.txt', 'names-refused.tsv', 'page-text.tsv', 'words.tsv'];
// Two clauses every English text holds, written out: the yes and the witness (8.1).
const KERNEL_YES_RE = /A yes covers [^.]*\. A yes answers [^.]*\./;
const KERNEL_WITNESS = 'never one of a preview made after the yes';
// The kernel is read by every session: its words are a budget. A kernel may get shorter; a word added is paid by a
// word removed in the same kernel, or the ceiling is raised here, on purpose. Counted as runs between ASCII white
// space, the one rule of C.7 (`wc -w` in the C locale).
const ASCII_SPACE = /[ \t\n\r\f\v]+/;
// Raised on purpose to the counts of the consent wording approved on 10 Dec 2026 (a wish is not a yes; a line
// written since stays where it is).
const KERNEL_WORDS_MAX = {
  'kernel.en.md': 936, 'kernel.fr.md': 1030, 'kernel.de.md': 930, 'kernel.it.md': 968,
  'kernel.pages.en.md': 972, 'kernel.pages.fr.md': 1072, 'kernel.pages.de.md': 964, 'kernel.pages.it.md': 1005,
};
// The release asks a measured pass of every kernel it ships (MIGRATION 4.13, item 5): `--check --release` only.
const RELEASE_VERDICT = 'measured: pass';
/** Whether the run is the release mode of --check. */
const RELEASE = { on: false };

const sha256 = (/** @type {Uint8Array | string} */ buf) => 'sha256:' + createHash('sha256').update(buf).digest('hex');
// A read error (a folder in the place of a file, no permission, too many open files) stops the run naming the file:
// it says nothing about the content, so it is never reported as a difference. Node's own message for some of them
// (EISDIR) does not name the file.
const readError = (abs, e) => new Error(`${relative(BUILD_DIR, abs).split(sep).join('/')} cannot be read (${e.code || e.message}); make it a readable file, then run again`);

/** @param {string} abs @param {BufferEncoding} [encoding] @returns {any} a string with an encoding, else a Buffer */
function readFile(abs, encoding) {
  try {
    return readFileSync(abs, encoding);
  } catch (e) {
    throw readError(abs, e);
  }
}

/** A file, or null when it does not exist; any other read error stops the run, naming the file. */
/** @param {string} abs @param {BufferEncoding} [encoding] @returns {any} */
function readIfPresent(abs, encoding) {
  try {
    return readFileSync(abs, encoding);
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw readError(abs, e);
  }
}

/** @param {string} name @returns {Buffer} */
const readData = (name) => readFile(join(DATA_DIR, name));
/** @param {string} name @returns {string} */
const readDataText = (name) => readFile(join(DATA_DIR, name), 'utf8');

class Problems {
  constructor(silent = false) {
    /** @type {[string, string][]} */
    this.list = [];
    this.silent = silent;
  }
  /** @param {string} file @param {string} what */
  add(file, what) {
    this.list.push([file, what]);
    if (!this.silent) console.error(`DIFFERS ${file}: ${what}`);
  }
  get any() {
    return this.list.length > 0;
  }
}

// ---------------------------------------------------------------------------
// Reading the specification

function parseC1(programText) {
  const c1 = extractSection(programText, '### C.1 The list', /\n### C\.2 /);
  const digests = new Map();
  for (const line of c1.split('\n')) {
    const m = /^\| `([^`]+)` \| [^|]+ \| [^|]+ \| `(sha256:[0-9a-f]{64})` \|$/.exec(line);
    if (m) digests.set(m[1], m[2]);
  }
  for (const name of DATA_SOURCED) {
    if (!digests.has(name)) throw new Error(`C.1 prints no digest for ${name}`);
  }
  return digests;
}

function parseC6Digest(programText) {
  const c6 = extractSection(programText, '### C.6 `guide.edits`', /\n### C\.7 /);
  const all = c6.match(/`sha256:[0-9a-f]{64}`/g) || [];
  if (all.length !== 1) throw new Error(`C.6 prints ${all.length} digests, one is expected`);
  return all[0].slice(1, -1);
}

/** Every file whose source is data/, as the specification prints it: the English kernels (8.2, 8.3) and C.2 to C.5, C.7 to C.9. */
function specKernels(programText) {
  const b82 = extractBlockquotes(extractSection(programText, KERNEL_82, /\n### 8\.3 /));
  if (b82.length !== 1) throw new Error(`8.2 holds ${b82.length} block quotes, one is expected`);
  const p82 = b82[0].split('\n\n');
  if (p82.length !== 5) throw new Error(`8.2 holds ${p82.length} paragraphs, five are expected`);
  const b83 = extractBlockquotes(extractSection(programText, KERNEL_83, /\n### 8\.4 /));
  if (b83.length !== 2) throw new Error(`8.3 holds ${b83.length} block quotes, two are expected (the page sentences, the last sentence)`);
  return new Map([
    ['kernel.en.md', p82.join('\n\n') + '\n'],
    ['kernel.pages.en.md', pagesOf(p82, b83[0], b83[1]).join('\n\n') + '\n'],
    ['kernels.tsv', headedTableFromSpec(extractSection(programText, C7_HEADING, /\n### C\.8 /), 'C.7')],
    ['platforms.tsv', headedTableFromSpec(extractSection(programText, C8_HEADING, /\n### C\.9 /), 'C.8')],
    ['protocols.tsv', headedTableFromSpec(extractSection(programText, C9_HEADING, /\n---/), 'C.9')],
    ['operations.tsv', headedTableFromSpec(extractSection(programText, C2_HEADING, /\n### C\.3 /), 'C.2')],
    ['refusals.tsv', headedTableFromSpec(extractSection(programText, C3_HEADING, /\n### C\.4 /), 'C.3')],
    ['messages-en.tsv', extractTableTsv(extractSection(programText, C4_HEADING, /\n### C\.5 /), 'C.4')],
    ['help.en.txt', extractFirstCodeBlock(extractSection(programText, C5_HEADING, /\n### C\.6 /), 'C.5')],
  ]);
}

/**
 * C.8 or C.9 as the file: its header row as the first line, then its rows.
 * @param {string} section @param {string} label
 */
function headedTableFromSpec(section, label) {
  const headerLine = section.split('\n').find((/** @type {string} */ l) => l.startsWith('|'));
  if (!headerLine) throw new Error(`${label}: the section holds no table`);
  return tableCells(headerLine).join('\t') + '\n' + extractTableTsv(section, label);
}

// ---------------------------------------------------------------------------
// Reading data/

/** The pages of the guide, read from their files; a file that no line can carry stops the run, naming it. */
const guidePages = () => readGuidePages(BUILD_DIR);

/** The first lines of data/guide.edits against the lines of the page files, byte for byte. */
function guideEditsProblems(pages, problems) {
  const lines = decodeGuideChange(readDataText('guide.edits'), 'data/guide.edits');
  const stale = pages.map((page, i) => (lines[i]?.line === page.line ? 0 : i + 1)).filter((n) => n > 0);
  if (stale.length > 0) problems.add('data/guide.edits', `line(s) ${stale.join(', ')} are not the build of the page files under assets/guide/pages/: run npm run build`);
}

/** The paragraphs of the kernel files, or a list of what breaks the structure that 8.1 to 8.3 state. */
function dataKernelStructure() {
  const broken = [];
  const paras = new Map();
  for (const name of KERNEL_FILES) {
    const text = readIfPresent(join(DATA_DIR, name), 'utf8');
    if (text === null) {
      broken.push(`${name}: data/ does not hold it`);
      continue;
    }
    if (!text.endsWith('\n') || text.endsWith('\n\n')) broken.push(`${name}: does not end with exactly one line feed`);
    const words = text.split(ASCII_SPACE).filter((w) => w !== '').length;
    if (words > KERNEL_WORDS_MAX[name]) broken.push(`${name}: ${words} words, the budget is ${KERNEL_WORDS_MAX[name]}`);
    const p = text.replace(/\n$/, '').split('\n\n');
    if (p.length !== 5) broken.push(`${name}: ${p.length} paragraphs, five are expected`);
    if (p.some((x) => x.includes('\n') || x === '')) broken.push(`${name}: a paragraph is empty or holds a line feed`);
    paras.set(name, p);
  }
  if (broken.length) return { broken, paras };
  for (const l of KERNEL_LANGS) {
    const k = paras.get(`kernel.${l}.md`);
    const v = paras.get(`kernel.pages.${l}.md`);
    for (const idx of [0, 2, 4]) if (v[idx] !== k[idx]) broken.push(`kernel.pages.${l}.md: paragraph ${idx + 1} is not the one of kernel.${l}.md`);
    const rest = k[1].slice(k[1].search(/\. (?=\S)/) + 1);
    if (!v[1].endsWith(rest)) broken.push(`kernel.pages.${l}.md: paragraph 2 is not, after its page sentences, the one of kernel.${l}.md`);
    if (!v[3].startsWith(`${k[3]} `)) broken.push(`kernel.pages.${l}.md: paragraph 4 is not the one of kernel.${l}.md and one sentence more`);
  }
  for (const name of ['kernel.en.md', 'kernel.pages.en.md']) {
    if (!KERNEL_YES_RE.test(paras.get(name)[3])) broken.push(`${name}: paragraph 4 does not hold the sentence of the yes ("A yes covers ...")`);
    if (!paras.get(name)[3].includes(KERNEL_WITNESS)) broken.push(`${name}: paragraph 4 does not hold "${KERNEL_WITNESS}"`);
  }
  return { broken, paras };
}

/**
 * The last measure and the `withdrawn-in` of one row of data/kernels.tsv: a verdict of the four with its date and the
 * digest it was measured on (src/core/kernels.mjs, measureFault), a release in `withdrawn-in` on the rows withdrawn
 * alone, and with `release` a measured pass of every row in force, made on the text this build holds. A withdrawn
 * text is never sent, so a release asks it no measure.
 * @param {Problems} problems @param {string[]} row @param {boolean} release
 */
function verdictProblems(problems, row, release) {
  const [file, , digest] = row;
  const date = row[KERNELS_HEADER.indexOf('date')];
  const [measuredOn, verdict, withdrawn] = row.slice(-3);
  const fault = measureFault({ verdict, date, measuredOn });
  if (fault) problems.add('data/kernels.tsv', `the line of ${file}: ${fault}`);
  if ((withdrawn !== '') !== WITHDRAWN_KERNEL_FILES.includes(file)) problems.add('data/kernels.tsv', `the line of ${file} gives withdrawn-in "${withdrawn}"`);
  if (!release || withdrawn !== '') return;
  const shown = shownVerdict({ verdict, date, measuredOn }, digest);
  if (shown !== RELEASE_VERDICT) problems.add('data/kernels.tsv', `the line of ${file} reads "${shown}": a release ships only kernels that read "${RELEASE_VERDICT}" on the text it holds (the light measure, lot V7d)`);
}

/** The rows of data/kernels.tsv against the kernel files; with `release`, every row must read a measured pass. */
function kernelsTsvProblems(problems, release = false) {
  const [head = [], ...rows] = readDataText('kernels.tsv').split('\n').filter((l) => l !== '').map((l) => l.split('\t'));
  if (head.join('\t') !== KERNELS_HEADER.join('\t')) problems.add('data/kernels.tsv', `its first line is not the header ${KERNELS_HEADER.join(', ')}`);
  const files = rows.map((r) => r[0]).join(' ');
  const expected = [...KERNEL_FILES, ...WITHDRAWN_KERNEL_FILES].join(' ');
  if (files !== expected) problems.add('data/kernels.tsv', `its rows are "${files}", expected "${expected}"`);
  for (const row of rows) {
    if (row.length !== KERNELS_HEADER.length) {
      problems.add('data/kernels.tsv', `the line of ${row[0]} has ${row.length} cells, ${KERNELS_HEADER.length} are expected`);
      continue;
    }
    const [file, lang, digest, words] = row;
    verdictProblems(problems, row, release);
    if (lang !== file.split('.').at(-2)) problems.add('data/kernels.tsv', `the line of ${file} gives the language ${lang}`);
    const kernel = readIfPresent(join(DATA_DIR, file));
    if (kernel === null) {
      problems.add('data/kernels.tsv', `it names ${file}, which data/ does not hold`);
      continue;
    }
    const got = sha256(kernel);
    if (got !== digest) problems.add('data/kernels.tsv', `digest of ${file}: holds ${digest}, the file is ${got}`);
    const n = String(kernel.toString('utf8').split(ASCII_SPACE).filter((w) => w !== '').length);
    if (n !== words) problems.add('data/kernels.tsv', `the line of ${file} gives ${words} words, the file has ${n}`);
  }
}

/**
 * The form of data/platforms.tsv that the program relies on (C.8): the header line, seven cells per line, a status
 * of its kind with the date and the digest of its measure where it is `measured` (src/core/agreed.mjs,
 * platformMeasureFault), the two minimums of git once each as a version, and the versions of git the matrix played
 * once, as versions joined by one space. A missing row would stop every call that reads the agreed state under git,
 * so it is named here, before a build ships it.
 */
function platformsTsvProblems(problems) {
  const FILE = 'data/platforms.tsv';
  const VERSION = /^\d+\.\d+\.\d+$/;
  const GIT_ROWS = ['read-minimum', 'write-minimum', 'tested'];
  const [head = '', ...lines] = readDataText('platforms.tsv').split('\n').filter((l) => l !== '');
  if (head !== PLATFORMS_HEADER.join('\t')) problems.add(FILE, `its first line is "${head}", expected the header "${PLATFORMS_HEADER.join(' ')}" joined by tabs`);
  const seen = new Set();
  for (const line of lines) {
    const row = line.split('\t');
    if (row.length !== PLATFORMS_HEADER.length) {
      problems.add(FILE, `the line "${line}" has ${row.length} cells, ${PLATFORMS_HEADER.length} are expected`);
      continue;
    }
    const [kind, name, value, status] = row;
    const fault = platformMeasureFault(Object.fromEntries(PLATFORMS_HEADER.map((c, i) => [c, row[i]])));
    if (fault) problems.add(FILE, `the line ${kind} ${name}: ${fault}`);
    if (kind === 'platform') {
      if (status !== 'measured' && status !== 'not measured') problems.add(FILE, `the platform ${name}: "${status}" is neither measured nor not measured`);
    } else if (kind === 'git') {
      if (!GIT_ROWS.includes(name)) problems.add(FILE, `the git line "${name}" is none of ${GIT_ROWS.join(', ')}`);
      else if (seen.has(name)) problems.add(FILE, `git ${name} stands twice`);
      seen.add(name);
      if (name === 'tested') {
        if (!value.split(' ').every((v) => VERSION.test(v))) problems.add(FILE, `git tested: "${value}" is no list of versions of three numbers joined by one space`);
        if (!['measured', 'not measured'].includes(status)) problems.add(FILE, `git tested: "${status}" is neither measured nor not measured`);
      } else if (!VERSION.test(value)) problems.add(FILE, `git ${name}: "${value}" is no version of three numbers`);
    } else {
      problems.add(FILE, `the line "${line}": its kind "${kind}" is neither platform nor git`);
    }
  }
  for (const name of GIT_ROWS) if (!seen.has(name)) problems.add(FILE, `it has no line git ${name}`);
}

/**
 * The form of data/protocols.tsv that the server relies on (C.9): the header line, six cells per line, a revision as a
 * date, a legacy revision opened by `initialize` or a modern one with no opening whose instructions come from
 * `server/discover`, and at least one of each era in force. The server refuses to start on anything else; it is
 * named here, before a build ships it.
 */
function protocolsTsvProblems(/** @type {Problems} */ problems) {
  const FILE = 'data/protocols.tsv';
  const [head = '', ...lines] = readDataText('protocols.tsv').split('\n').filter((/** @type {string} */ l) => l !== '');
  if (head !== PROTOCOLS_HEADER.join('\t')) problems.add(FILE, `its first line is "${head}", expected the header "${PROTOCOLS_HEADER.join(' ')}" joined by tabs`);
  const eras = new Set();
  for (const line of lines) {
    const wrong = protocolRowProblem(line);
    if (wrong !== null) problems.add(FILE, wrong);
    const row = line.split('\t');
    if (wrong === null && row[5] === '') eras.add(row[1]);
  }
  for (const era of ['legacy', 'modern']) if (!eras.has(era)) problems.add(FILE, `it has no ${era} revision in force`);
}

/**
 * What is wrong with one line of data/protocols.tsv, or null.
 * @param {string} line
 */
function protocolRowProblem(line) {
  const row = line.split('\t');
  if (row.length !== 6) return `the line "${line}" has ${row.length} cells, six are expected`;
  const [revision, era, opening, instructions] = row;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(revision)) return `the revision "${revision}" is no date YYYY-MM-DD`;
  const legacy = era === 'legacy' && opening === 'initialize' && instructions === 'initialize';
  const modern = era === 'modern' && opening === 'none' && instructions === 'server/discover';
  return legacy || modern ? null : `the revision ${revision}: "${era} ${opening} ${instructions}" is neither "legacy initialize initialize" nor "modern none server/discover"`;
}

// ---------------------------------------------------------------------------
// The comparisons

/** suite/ against its MANIFEST, and data/ against suite/, byte for byte. */
/** @param {Problems} problems */
function checkSuiteCopies(problems) {
  return checkCopies(problems, SUITE_DIR, 'suite', SUITE_COPIES, { manifestCopied: true });
}

/**
 * The files of a folder of the suite against the MANIFEST beside them, and their copies in data/ against them, byte
 * for byte. Returns the names whose source agrees with its MANIFEST.
 * @param {Problems} problems @param {string} dir @param {string} label @param {string[]} names
 * @param {{ manifestCopied?: boolean }} opts the MANIFEST of suite/ is itself one of the copies
 */
function checkCopies(problems, dir, label, names, { manifestCopied = false } = {}) {
  const manifestText = readIfPresent(join(dir, 'MANIFEST'), 'utf8');
  if (manifestText === null) {
    problems.add(`${label}/MANIFEST`, `does not exist: run node scripts/extract-data.mjs`);
    return new Set();
  }
  const manifest = new Map();
  for (const line of manifestText.split('\n')) {
    const m = /^([0-9a-f]{64})  (\d+)  (\S+)$/.exec(line);
    if (m) manifest.set(m[3], { hash: 'sha256:' + m[1], size: Number(m[2]) });
  }
  const sound = new Set();
  for (const name of manifestCopied ? names : interfaceListed()) {
    const buf = readFile(join(dir, name));
    if (name !== 'MANIFEST') {
      const m = manifest.get(name);
      if (!m || m.hash !== sha256(buf) || m.size !== buf.length) {
        problems.add(`${label}/${name}`, `${label}/MANIFEST says ${m?.hash} (${m?.size} B), the file is ${sha256(buf)} (${buf.length} B)${manifestCopied ? '' : ': run node scripts/extract-data.mjs'}`);
        continue;
      }
    }
    sound.add(name);
    if (!names.includes(name)) continue;
    const dataBuf = readIfPresent(join(DATA_DIR, name));
    if (dataBuf === null || !dataBuf.equals(buf)) problems.add(`data/${name}`, `is not ${label}/${name}, byte for byte`);
  }
  if (!manifestCopied) {
    const listed = [...manifest.keys()].filter((n) => !interfaceListed().includes(n));
    if (listed.length) problems.add(`${label}/MANIFEST`, `lists ${listed.join(', ')}, which is no register of INTERFACE_COPIES or INTERFACE_ONLY of scripts/extract-data.mjs and no file of vectors`);
  }
  return sound;
}

/**
 * The MANIFEST of suite-interface/: one line per register and per file of vectors, `<sha256>  <bytes>  <name>`, in
 * the order of the names.
 */
function interfaceManifest() {
  return interfaceListed().map((name) => {
    const buf = readFile(join(INTERFACE_DIR, name));
    return `${sha256(buf).slice('sha256:'.length)}  ${buf.length}  ${name}\n`;
  }).join('');
}

/** @param {Problems} problems */
function checkInterfaceCopies(problems) {
  const manifest = readIfPresent(join(INTERFACE_DIR, 'MANIFEST'), 'utf8');
  if (manifest !== null && manifest !== interfaceManifest()) problems.add('suite-interface/MANIFEST', 'is not the digests of the registers it lists: run node scripts/extract-data.mjs');
  return checkCopies(problems, INTERFACE_DIR, 'suite-interface', INTERFACE_COPIES);
}

// ---------------------------------------------------------------------------
// The registers and the tables of messages

/**
 * A register with a header line: its rows as objects by the names of the header, from the file in data/. The header
 * must be `columns` exactly; a row of another number of cells is named with its line.
 * @param {Problems} problems @param {string} name @param {string[]} columns
 * @returns {Array<Record<string, string>>}
 */
function headedRows(problems, name, columns) {
  const lines = readDataText(name).split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  if (lines[0] !== columns.join('\t')) {
    problems.add(`data/${name}`, `its header is "${lines[0]}", expected "${columns.join(' ')}" joined by tabs`);
    return [];
  }
  const rows = [];
  lines.slice(1).forEach((line, i) => {
    const cells = line.split('\t');
    if (cells.length !== columns.length) problems.add(`data/${name}`, `the row "${line}" has ${cells.length} cells, ${columns.length} are expected`);
    else if (!/^\d+\.\d+$/.test(cells[columns.indexOf('since')]) || !/^(\d+\.\d+)?$/.test(cells[columns.indexOf('withdrawn-in')])) problems.add(`data/${name}`, `row ${i + 1}: since is a release such as 2.0, withdrawn-in a release or empty`);
    else rows.push(Object.fromEntries(columns.map((c, j) => [c, cells[j]])));
  });
  return rows;
}

const inForce = (/** @type {Record<string, string>} */ r) => r['withdrawn-in'] === '';
const REFUSAL_COLUMNS = ['code', 'cause', 'ring', 'exit', 'argument', 'next', 'since', 'withdrawn-in'];
const NEXT_COLUMNS = ['id', 'operation', 'condition', 'call', 'since', 'withdrawn-in'];
const LINES_COLUMNS = ['id', 'label', 'region', 'operation', 'arguments', 'since', 'withdrawn-in'];
// The other registers of suite-interface/, held to their columns and to the form of `since` and `withdrawn-in`.
const OTHER_REGISTERS = {
  'kinds.tsv': ['value', 'kind', 'selects', 'label', 'find', 'write', 'since', 'withdrawn-in'],
  'sfold.tsv': ['first', 'last', 'class', 'script', 'since', 'withdrawn-in'],
  'harness-files.tsv': ['harness', 'file', 'since', 'withdrawn-in'],
  'harness-profile.tsv': ['capability', 'level', 'class', 'since', 'withdrawn-in'],
  'guarded-calls.tsv': ['kind', 'program', 'word', 'capability', 'since', 'withdrawn-in'],
  'harness-settings.tsv': ['file', 'format', 'key', 'reads', 'grammar', 'wrap', 'values', 'cause', 'required', 'verified', 'status', 'source', 'since', 'withdrawn-in'],
  'trust-differences.tsv': ['class', 'difference', 'since', 'withdrawn-in'],
};
const OPTIONS_COLUMNS = ['operation', 'option', 'ring', 'since', 'withdrawn-in'];
const OPERATIONS_COLUMNS = ['name', 'kind', 'arguments', 'options', 'on-invalid', 'sources', 'permission', 'purpose', 'ring', 'since', 'withdrawn-in'];
// The `next:` ids whose sentence is no row `next <id>`: `run-refused` prints the hint of its cause and door (4.4), and
// `no-kernel` the first sentence of paragraph 4 of the kernel, product data of the kernel files (CONCEPTION 4.6, 5).
const NEXT_FROM_ELSEWHERE = ['run-refused', 'no-kernel'];
// The message of the nearest word (2.4): a key of the form of a refusal that names no cause.
const NEAREST_WORD_KEY = 'R01 hint';
// What no sentence of a table of messages may say, in any language: while a proposal waits it is false (CONCEPTION 4.6).
const FALSE_SENTENCES = [/nothing (?:is|was|has been) written/i, /rien n'(?:est|a été) écrit/i, /nichts (?:ist|wurde) geschrieben/i, /non è stato scritto nulla|nulla (?:è|è stato) scritto/i];
const PLACE_RE = /\{([a-z][a-z0-9_]*)\}/g;
const placesOf = (/** @type {string} */ msg) => [...new Set(Array.from(msg.matchAll(PLACE_RE), (m) => m[0]))].sort().join(' ');

/** The rows of a table of messages: key -> message, in order; a line of another form is named. */
/** @param {Problems} problems @param {string} name */
function messageRows(problems, name) {
  const rows = new Map();
  const sources = [];
  readDataText(name).split('\n').forEach((line, i) => {
    if (line === '') return;
    if (line.startsWith('#')) {
      const m = /^# source (sha256:[0-9a-f]{64}) (\S+)$/.exec(line);
      if (m) sources.push({ digest: m[1], table: m[2] });
      return;
    }
    const cells = line.split('\t');
    if (cells.length !== 2 || cells[0] === '') problems.add(`data/${name}`, `line ${i + 1} is not <key> TAB <message>`);
    else if (rows.has(cells[0])) problems.add(`data/${name}`, `line ${i + 1}: the key ${cells[0]} stands twice`);
    else rows.set(cells[0], cells[1]);
  });
  return { rows, sources };
}

/**
 * The rules of the registers and the tables of messages, each failure named with its file. The registry of refusals
 * is closed and every cause in force has its sentence; every `next:` id in force has its sentence and every sentence
 * of a `next:` line or of a state line names an id of its register; every table of another language the program
 * ships holds every key of the English table, with the same places, and was written for the English table in use;
 * no table says that nothing is written; the options in force are those src/ops/table.mjs gives the command line;
 * and the rules of scripts/register-rules.mjs. Returns the counts the specification prints.
 * @param {Problems} problems @param {string} programText
 */
function registerProblems(problems, programText) {
  const refusals = headedRows(problems, 'refusals.tsv', REFUSAL_COLUMNS);
  const next = headedRows(problems, 'next.tsv', NEXT_COLUMNS);
  const lines = headedRows(problems, 'lines.tsv', LINES_COLUMNS);
  const options = headedRows(problems, 'options.tsv', OPTIONS_COLUMNS);
  const operations = headedRows(problems, 'operations.tsv', OPERATIONS_COLUMNS);
  for (const [name, columns] of Object.entries(OTHER_REGISTERS)) headedRows(problems, name, columns);
  resultsRegisterProblems(problems);
  const ids = {
    next: new Set(next.filter(inForce).map((r) => r.id)),
    lines: new Set(lines.filter(inForce).map((r) => r.id)),
    causes: new Set(refusals.filter(inForce).map((r) => `${r.code} ${r.cause}`)),
  };
  refusalRowProblems(refusals, ids, problems);
  const en = messageRows(problems, 'messages-en.tsv');
  englishTableProblems(en.rows, ids, problems);
  translationProblems(en, problems);
  converterProblems(problems);
  refusalGateProblems(en.rows, ids.causes, problems);
  optionProblems(options, problems);
  const rules = registerRuleProblems({
    root: BUILD_DIR,
    programText,
    registers: { 'operations.tsv': operations, 'options.tsv': options, 'refusals.tsv': refusals },
    tables: messageTables(en),
    listed: CAUSES_WITHOUT_VECTOR,
  });
  for (const [file, what] of rules.problems) problems.add(file, what);
  const keys = [...en.rows.keys()];
  const count = (/** @type {(k: string) => boolean} */ p) => keys.filter(p).length;
  return {
    waiting: rules.waiting,
    causes: ids.causes.size,
    withdrawnCauses: refusals.filter((r) => !inForce(r)).length,
    nonAnswers: refusals.filter((r) => inForce(r) && r.exit === '3' && r.next !== '').length,
    codes: new Set(refusals.filter(inForce).map((r) => r.code)).size,
    options: new Set(options.filter(inForce).map((r) => r.option)).size,
    nextIds: ids.next.size,
    lines: ids.lines.size,
    messages: en.rows.size,
    messageKinds: {
      codes: count((k) => /^[EN]\d{3}$/.test(k)),
      causes: count((k) => /^R0[1-9] /.test(k) && k !== NEAREST_WORD_KEY),
      hints: count((k) => k.startsWith('hint ') || k === NEAREST_WORD_KEY),
      remarks: count((k) => k.startsWith('remark ')),
      states: count((k) => k.startsWith('state ')),
      next: count((k) => k.startsWith('next ')),
    },
  };
}

const RESULTS_COLUMNS = ['operation', 'order', 'member', 'type', 'null', 'product', 'since', 'withdrawn-in'];
const NINE = ['find', 'at', 'why', 'check', 'facts', 'change', 'keep', 'undo', 'run'];

/**
 * The register of the members of a result, suite-interface/results.tsv: its columns, the nine operations and no other,
 * each with its members numbered from 1 in their order, no member twice, `product` yes or no.
 * @param {Problems} problems
 */
function resultsRegisterProblems(problems) {
  const FILE = 'suite-interface/results.tsv';
  const text = /** @type {string} */ (readFile(join(INTERFACE_DIR, 'results.tsv'), 'utf8'));
  const lines = text.split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  if (lines[0] !== RESULTS_COLUMNS.join('\t')) {
    problems.add(FILE, `its header is "${lines[0]}", expected "${RESULTS_COLUMNS.join(' ')}" joined by tabs`);
    return;
  }
  /** @type {Map<string, string[]>} */
  const members = new Map();
  for (const line of lines.slice(1)) {
    const [operation, order, member, , , product, since, withdrawn, ...more] = line.split('\t');
    const list = members.get(operation) ?? [];
    if (more.length > 0 || withdrawn === undefined) problems.add(FILE, `the row "${line}" has not ${RESULTS_COLUMNS.length} cells`);
    else if (!NINE.includes(operation)) problems.add(FILE, `the row "${line}": ${operation} is none of the nine operations`);
    else if (Number(order) !== list.length + 1 || list.includes(member)) problems.add(FILE, `the row "${line}": the member ${member} of ${operation} is not number ${list.length + 1}, or stands twice`);
    else if (!['yes', 'no'].includes(product) || !/^\d+\.\d+$/.test(since) || !/^(\d+\.\d+)?$/.test(withdrawn)) problems.add(FILE, `the row "${line}": product is yes or no, since a release, withdrawn-in a release or empty`);
    members.set(operation, [...list, member]);
  }
  for (const op of NINE) if (!members.has(op)) problems.add(FILE, `the operation ${op} has no member`);
}

/** @typedef {{ next: Set<string>, lines: Set<string>, causes: Set<string> }} RegisterIds */

/** The rules of the rows of the registry: no cause twice, a ring and an exit of their sets, a `next` id in force. */
function refusalRowProblems(/** @type {Record<string, string>[]} */ refusals, /** @type {RegisterIds} */ ids, /** @type {Problems} */ problems) {
  const seen = new Set();
  for (const r of refusals) {
    const key = `${r.code} ${r.cause}`;
    if (seen.has(key)) problems.add('data/refusals.tsv', `${key} stands twice: a cause is never reused`);
    seen.add(key);
    if (!/^(?:2|2\+|3)$/.test(r.ring)) problems.add('data/refusals.tsv', `${key}: the ring ${r.ring} is none of 2, 2+, 3`);
    if (!/^[1-3]$/.test(r.exit)) problems.add('data/refusals.tsv', `${key}: the exit ${r.exit} is none of 1, 2, 3`);
    if (r.next !== '' && !ids.next.has(r.next)) problems.add('data/refusals.tsv', `${key}: the next: id ${r.next} is no id in force of data/next.tsv`);
    if (r.exit === '3' && r.code === 'R03' && r.next === '' && inForce(r)) problems.add('data/refusals.tsv', `${key}: a non-answer carries the next: id it prints`);
  }
}

/** The English table against the registers: every cause and `next:` id has its sentence, and every key names one in force. */
function englishTableProblems(/** @type {Map<string, string>} */ rows, /** @type {RegisterIds} */ ids, /** @type {Problems} */ problems) {
  const FILE = 'data/messages-en.tsv';
  for (const c of ids.causes) if (!rows.has(c)) problems.add(FILE, `the cause ${c} of data/refusals.tsv has no sentence`);
  const keys = [...rows.keys()];
  for (const id of ids.next) {
    if (!NEXT_FROM_ELSEWHERE.includes(id) && !keys.some((k) => k === `next ${id}` || k.startsWith(`next ${id} `))) problems.add(FILE, `the next: id ${id} of data/next.tsv has no sentence (next ${id})`);
  }
  for (const key of keys) {
    if (/^R0[1-9] /.test(key) && key !== NEAREST_WORD_KEY && !ids.causes.has(key)) problems.add(FILE, `${key} is no cause in force of data/refusals.tsv: a withdrawn cause has no sentence`);
    const nx = /^next ([a-z-]+)(?: .+)?$/.exec(key);
    if (key.startsWith('next ') && (!nx || !ids.next.has(nx[1]))) problems.add(FILE, `${key} names no next: id in force of data/next.tsv`);
    const st = /^state ([a-z-]+)$/.exec(key);
    if (key.startsWith('state ') && (!st || !ids.lines.has(st[1]))) problems.add(FILE, `${key} names no line in force of data/lines.tsv`);
  }
}

/**
 * Every table of messages: no sentence says that nothing is written; a table of another language holds every key of the
 * English table with the same places and was written for the English table in use (its `# source` line).
 * @param {{ rows: Map<string, string> }} en @param {Problems} problems
 */
function translationProblems(en, problems) {
  const enDigest = sha256(readData('messages-en.tsv'));
  for (const name of readdirSync(DATA_DIR).filter((n) => /^messages-[a-z]{2,3}\.tsv$/.test(n)).sort()) {
    const t = name === 'messages-en.tsv' ? { ...en, sources: [] } : messageRows(problems, name);
    for (const [key, msg] of t.rows) if (FALSE_SENTENCES.some((re) => re.test(msg))) problems.add(`data/${name}`, `${key} says that nothing is written, which is false while a proposal waits`);
    if (name !== 'messages-en.tsv') oneTranslationProblems(name, t, en.rows, enDigest, problems);
  }
}

/**
 * The converter's table of sentences (src/from-1/sentences.mjs), which stands outside the registry as its causes do:
 * each language holds every id of the English table and no other, each row with the places of the English one.
 * @param {Problems} problems
 */
function converterProblems(problems) {
  const en = SENTENCES.en;
  for (const [lang, rows] of Object.entries(SENTENCES)) {
    const where = `src/from-1/sentences.mjs ${lang}`;
    for (const id of Object.keys(en)) if (!Object.hasOwn(rows, id)) problems.add(where, `has no row ${id}`);
    for (const [id, row] of Object.entries(rows)) {
      if (!Object.hasOwn(en, id)) problems.add(where, `${id} is no id of the English table`);
      else if (placesOf(row) !== placesOf(en[id])) problems.add(where, `${id}: the places ${placesOf(row) || 'none'} are not those of the English row, ${placesOf(en[id]) || 'none'}`);
    }
  }
}

/** Every table of messages of data/, the English one first, as `{name, rows}`. @param {{ rows: Map<string, string> }} en */
function messageTables(en) {
  const others = readdirSync(DATA_DIR).filter((n) => /^messages-[a-z]{2,3}\.tsv$/.test(n) && n !== 'messages-en.tsv').sort();
  return [{ name: 'messages-en.tsv', rows: en.rows }, ...others.map((name) => ({ name, rows: messageRows(new Problems(true), name).rows }))];
}

/** One table of another language against the English one. */
function oneTranslationProblems(/** @type {string} */ name, /** @type {{ rows: Map<string, string>, sources: { digest: string, table: string }[] }} */ t, /** @type {Map<string, string>} */ en, /** @type {string} */ enDigest, /** @type {Problems} */ problems) {
  const missing = [...en.keys()].filter((k) => !t.rows.has(k));
  if (missing.length) problems.add(`data/${name}`, `${missing.length} key(s) of messages-en.tsv have no row: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', ...' : ''}`);
  for (const [k, msg] of t.rows) {
    if (!en.has(k)) problems.add(`data/${name}`, `${k} is no key of messages-en.tsv`);
    else if (placesOf(msg) !== placesOf(/** @type {string} */ (en.get(k)))) problems.add(`data/${name}`, `${k}: the places ${placesOf(msg) || 'none'} are not those of the English row, ${placesOf(/** @type {string} */ (en.get(k))) || 'none'}`);
  }
  if (t.sources.length !== 1 || t.sources[0].table !== 'messages-en.tsv' || t.sources[0].digest !== enDigest) {
    problems.add(`data/${name}`, `was not written for the messages-en.tsv in use: review the rows whose English changed, then make its first line "# source ${enDigest} messages-en.tsv"`);
  }
}

const REFUSAL_DOORS_HEADER = 'code\tcause\tcli\tserver_read\tserver_write\tstudio';
const FORBIDDEN_DOOR_DEAD_END = /ask someone with a terminal|delete .* manually/i;

/**
 * Single gate on the refusal registry (X111): every active cause has its own distinct sentence in every shipped
 * language, and `data/refusal-doors.tsv` holds a non-empty actionable outcome at each of the four doors with no
 * dead-end wording on server or Studio doors.
 * @param {Map<string, string>} en @param {Set<string>} activeCauses @param {Problems} problems
 */
function refusalGateProblems(en, activeCauses, problems) {
  for (const name of readdirSync(DATA_DIR).filter((n) => /^messages-[a-z]{2,3}\.tsv$/.test(n)).sort()) {
    const rows = name === 'messages-en.tsv' ? en : messageRows(new Problems(true), name).rows;
    const seen = new Map();
    for (const key of activeCauses) {
      const msg = rows.get(key);
      if (!msg) continue;
      if (seen.has(msg)) problems.add(`data/${name}`, `${key} shares its refusal sentence with ${seen.get(msg)}`);
      else seen.set(msg, key);
    }
  }
  const FILE = 'data/refusal-doors.tsv';
  const raw = readIfPresent(join(DATA_DIR, 'refusal-doors.tsv'), 'utf8');
  if (raw === null) {
    problems.add(FILE, 'missing refusal door outcomes table');
    return;
  }
  const lines = raw.split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  if (lines[0] !== REFUSAL_DOORS_HEADER) {
    problems.add(FILE, `its header is "${lines[0]}", expected "${REFUSAL_DOORS_HEADER}"`);
    return;
  }
  const doorRows = new Map();
  for (const line of lines.slice(1)) {
    const c = line.split('\t');
    if (c.length !== 6) {
      problems.add(FILE, `row "${line}" has ${c.length} cells, 6 expected`);
      continue;
    }
    doorRows.set(`${c[0]} ${c[1]}`, { cli: c[2], server_read: c[3], server_write: c[4], studio: c[5] });
  }
  for (const key of activeCauses) {
    const d = doorRows.get(key);
    if (!d) {
      problems.add(FILE, `missing door outcome row for active refusal cause ${key}`);
      continue;
    }
    for (const col of ['cli', 'server_read', 'server_write', 'studio']) {
      if (!d[col] || d[col].trim() === '') problems.add(FILE, `empty ${col} outcome for ${key}`);
    }
    for (const col of ['server_read', 'server_write', 'studio']) {
      if (FORBIDDEN_DOOR_DEAD_END.test(d[col])) problems.add(FILE, `dead-end wording in ${col} for ${key}`);
    }
  }
}

/** The options in force of the register are every option the command line takes, and no other. */
function optionProblems(/** @type {Record<string, string>[]} */ options, /** @type {Problems} */ problems) {
  const declared = new Set([...Object.keys(GLOBAL_OPTIONS).map((w) => `* ${w}`),
    ...OPERATION_TABLE.flatMap((op) => op.options.map((o) => `${op.name} ${optionWord(o.name)}`)),
    ...Object.entries(COMMAND_OPTIONS).flatMap(([cmd, opts]) => Object.keys(opts).map((w) => `${cmd} ${w}`))]);
  const registered = new Set(options.filter(inForce).map((r) => `${r.operation} ${r.option}`));
  for (const d of declared) if (!registered.has(d)) problems.add('data/options.tsv', `${d} is an option of src/ops/table.mjs with no row in force`);
  for (const r of registered) if (!declared.has(r)) problems.add('data/options.tsv', `${r} is in force and src/ops/table.mjs declares no such option`);
}

/**
 * Every refusal the text of the specification names as a code and a cause in code font, before Annex C, is a row of
 * the registry, a message of the nearest word, or a cause of the converter; and the sentences that say a call is
 * refused and name no code stay at most UNMARKED_REFUSALS_MAX.
 */
/** @param {string} programText @param {Problems} problems @param {{ line: number, sentence: string }[]} unmarked */
function refusalSentenceProblems(programText, problems, unmarked) {
  const body = programText.slice(0, programText.indexOf('## Annex C.'));
  const rows = new Set(readDataText('refusals.tsv').split('\n').slice(1).filter(Boolean).map((l) => l.split('\t').slice(0, 2).join(' ')));
  // A purged cause may still be named where the text says what became of it, as a withdrawn row could before.
  const purged = new Set(purgedNames(BUILD_DIR).filter((p) => p.register === 'refusals.tsv').map((p) => p.name));
  const known = (/** @type {string} */ k) => rows.has(k) || purged.has(k) || k === NEAREST_WORD_KEY || Object.hasOwn(CONVERTER_MESSAGES, k);
  const named = new Set();
  for (const m of body.matchAll(/`?(R0[1-9])`? `([^`]+)`/g)) named.add(`${m[1]} ${m[2]}`);
  for (const m of body.matchAll(/`(R0[1-9]) ([^`]+)`/g)) named.add(`${m[1]} ${m[2]}`);
  for (const k of named) if (!known(k)) problems.add('specs/program.md', `the refusal ${k} is named in the text and has no row in data/refusals.tsv`);
  if (unmarked.length > UNMARKED_REFUSALS_MAX) {
    const first = unmarked[0];
    problems.add('specs/program.md', `${unmarked.length} sentences say a call is refused and name no code, more than the ${UNMARKED_REFUSALS_MAX} of UNMARKED_REFUSALS_MAX in scripts/extract-data.mjs (first, line ${first.line}: ${first.sentence.slice(0, 160)}): give each its code and cause in code font, as R05 \`changed since shown\``);
  }
  return unmarked.length;
}

// The counts that the sentences of C.3 and C.4 print, each read and written by its pattern: one group of digits.
const COUNT_SENTENCES = [
  [C3_HEADING, /\n### C\.4 /, /(\d+) causes in force/, (c) => c.causes],
  [C3_HEADING, /\n### C\.4 /, /over (\d+) codes/, (c) => c.codes],
  [C3_HEADING, /\n### C\.4 /, /(\d+) of them non-answers/, (c) => c.nonAnswers],
  [C3_HEADING, /\n### C\.4 /, /(\d+) withdrawn rows/, (c) => c.withdrawnCauses],
  [C4_HEADING, /\n### C\.5 /, /(\d+) messages of codes/, (c) => c.messageKinds.codes],
  [C4_HEADING, /\n### C\.5 /, /(\d+) of the causes in force/, (c) => c.messageKinds.causes],
  [C4_HEADING, /\n### C\.5 /, /(\d+) hints/, (c) => c.messageKinds.hints],
  [C4_HEADING, /\n### C\.5 /, /(\d+) sentences of the remarks/, (c) => c.messageKinds.remarks],
  [C4_HEADING, /\n### C\.5 /, /(\d+) plain sentences of state lines/, (c) => c.messageKinds.states],
  [C4_HEADING, /\n### C\.5 /, /(\d+) sentences of `next:` lines/, (c) => c.messageKinds.next],
  [C4_HEADING, /\n### C\.5 /, /(\d+) lines in all/, (c) => c.messages],
];

/** Each count of COUNT_SENTENCES against the registers: a sentence that does not say it, or says another number, is named. */
/** @param {string} programText @param {any} counts @param {Problems} problems */
function checkCounts(programText, counts, problems) {
  for (const [heading, end, re, of] of COUNT_SENTENCES) {
    const m = re.exec(extractSection(programText, heading, end));
    if (!m) problems.add(`specs/program.md ${heading.slice(4)}`, `the sentence above the table does not say ${re.source}`);
    else if (Number(m[1]) !== of(counts)) problems.add(`specs/program.md ${heading.slice(4)}`, `the sentence says ${m[1]} for ${re.source}, the registers hold ${of(counts)}: run node scripts/extract-data.mjs --from-data`);
  }
}

/** @param {string} programText @param {any} counts */
function rewriteCounts(programText, counts) {
  let out = programText;
  for (const [heading, end, re, of] of COUNT_SENTENCES) out = replaceBetween(out, heading, end, (sec) => sec.replace(re, (whole, n) => whole.replace(n, String(of(counts)))));
  return out;
}

/** @param {string} programText @param {Problems} problems */
function checkDataSourced(programText, problems) {
  const c1 = parseC1(programText);
  const spec = specKernels(programText);
  for (const name of DATA_SOURCED) {
    const disk = readDataText(name);
    // A French kernel is printed by its digest in C.1 alone; every other file is printed whole.
    if (spec.has(name) && spec.get(name) !== disk) {
      const table = {
        'kernels.tsv': 'is not the table C.7',
        'platforms.tsv': 'is not the table C.8, header line included',
        'protocols.tsv': 'is not the table C.9, header line included',
        'operations.tsv': 'is not the table C.2, header line included',
        'refusals.tsv': 'is not the table C.3, header line included',
        'messages-en.tsv': 'is not the table C.4',
        'help.en.txt': 'is not the block C.5',
      }[name];
      problems.add(`data/${name}`, `${table ?? 'is not the text that 8.2 and 8.3 print'}: data/ is the source, run node scripts/extract-data.mjs --from-data`);
    }
    const got = sha256(Buffer.from(disk, 'utf8'));
    if (c1.get(name) !== got) problems.add(`specs/program.md C.1 ${name}`, `the file is ${got}, C.1 prints ${c1.get(name)}: run node scripts/extract-data.mjs --from-data`);
  }
  kernelsTsvProblems(problems, RELEASE.on);
  platformsTsvProblems(problems);
  protocolsTsvProblems(problems);
  const { broken } = dataKernelStructure();
  for (const b of broken) problems.add('data/kernel.*.md', b);

  const { pages } = extractGuidePages(programText);
  const data = guidePages();
  guideEditsProblems(data, problems);
  if (pages.length !== GUIDE_PAGES) problems.add('specs/program.md Annex B', `prints ${pages.length} pages, ${GUIDE_PAGES} are expected`);
  for (let i = 0; i < GUIDE_PAGES; i++) {
    const sp = pages[i];
    const dp = data[i];
    if (!sp) break;
    if (sp.path !== dp.path) {
      problems.add('specs/program.md Annex B', `page ${i + 1} is ${sp.path}, GUIDE_PAGE_PATHS of scripts/guide-change.mjs has ${dp.path} there`);
    } else if (sp.text !== dp.text) {
      const a = sp.text.split('\n');
      const b = dp.text.split('\n');
      let k = 0;
      while (k < a.length && k < b.length && a[k] === b[k]) k++;
      problems.add(dp.file, `is not the page ${dp.path} of Annex B, from line ${k + 1} of the page`);
    }
  }
  const gotPages = sha256(Buffer.from(data.map((d) => d.line).join('\n') + '\n', 'utf8'));
  const expPages = parseC6Digest(programText);
  if (gotPages !== expPages) problems.add('specs/program.md C.6', `the lines of the ${GUIDE_PAGES} pages are ${gotPages}, C.6 prints ${expPages}`);
}

const TABLE_CELLS = ['name', 'kind', 'arguments', 'options'];

/**
 * The cells name, kind, arguments and options of each row in force of data/operations.tsv against src/ops/table.mjs,
 * row by row in their order: the operations, then the commands. The two change in one commit: an operation, a
 * command or an option is never declared on one side alone.
 * @param {Problems} problems
 */
function checkOperationTable(problems) {
  const rows = headedRows(new Problems(true), 'operations.tsv', OPERATIONS_COLUMNS).filter(inForce);
  const table = [...OPERATION_TABLE, ...COMMAND_TABLE];
  const count = Math.max(rows.length, table.length);
  for (let i = 0; i < count; i++) {
    const op = table[i];
    const row = rows[i];
    if (!op || !row) {
      const which = op ? `src/ops/table.mjs declares ${op.name} at line ${i + 1}, which data/operations.tsv lacks` : `row ${i + 1} in force (${row.name}) is no operation or command of src/ops/table.mjs`;
      problems.add('data/operations.tsv', `${which}; add it to both, or remove it from both`);
      continue;
    }
    const declared = { name: op.name, kind: op.kind, arguments: argumentsCell(op), options: optionsCell(op) };
    for (const cell of TABLE_CELLS) {
      if (row[cell] !== declared[cell]) {
        problems.add('data/operations.tsv', `row ${i + 1} in force (${row.name}): the cell ${cell} is "${row[cell]}", src/ops/table.mjs declares "${declared[cell]}"; make the two say the same`);
      }
    }
  }
}

/**
 * The form of data/agent-skills-limits.tsv (CONCEPTION 6.5): the header, four cells per row, a key of the header of a
 * skill file, and a number for a count of characters, so that the remark that reads it never meets a value it cannot use.
 * @param {Problems} problems
 */
function agentSkillsLimitsProblems(problems) {
  const FILE = 'data/agent-skills-limits.tsv';
  const [head, ...rows] = readDataText('agent-skills-limits.tsv').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  if (head !== 'key\trule\tvalue\tsource') problems.add(FILE, `its header is "${head}", expected "key rule value source" joined by tabs`);
  for (const line of rows) {
    const [key, rule, value, source, ...more] = line.split('\t');
    if (more.length > 0 || source === undefined || source === '') problems.add(FILE, `the row "${line}" is not four cells`);
    else if (!['name', 'description', 'compatibility'].includes(key)) problems.add(FILE, `the row "${line}": ${key} is no key of the header of a skill file`);
    else if (/-characters$/.test(rule) && !/^[1-9]\d*$/.test(value)) problems.add(FILE, `the row "${line}": ${value} is no whole number of characters`);
  }
}


/** Every entry of SIDE_STORE_ENTRIES stands in I.3.8, and every top-level side-store entry named in I.3.8 stands in SIDE_STORE_ENTRIES. @param {string} programText @param {Problems} problems */
function checkSideStoreList(programText, problems) {
  const sec = extractSection(programText, '### I.3.8 The side store, the user record, the locks', /\n## I\.4 /);
  const para = sec.split('\n').find((/** @type {string} */ l) => l.startsWith('**The side store**')) ?? '';
  const cut = para.indexOf('; a product that sets');
  const closedText = (cut >= 0 ? para.slice(0, cut) : para).replace(/\([^()]*\)/g, '').replace(/\([^()]*\)/g, '');
  const specEntries = new Set(
    [...closedText.matchAll(/`(\.?[a-z][a-z0-9_.-]*)\/?`/g)]
      .map((m) => m[1])
      .filter((name) => name !== '.base' && !name.startsWith('kept.lock.tmp.')),
  );
  const codeEntries = new Set(SIDE_STORE_ENTRIES);
  for (const e of codeEntries) if (!specEntries.has(e)) problems.add('specs/program.md', `I.3.8 side store closed list omits \`${e}\` from SIDE_STORE_ENTRIES (src/core/sync-store.mjs)`);
  for (const e of specEntries) if (!codeEntries.has(e)) problems.add('src/core/sync-store.mjs', `SIDE_STORE_ENTRIES omits \`${e}\` named in I.3.8 of specs/program.md`);
}

/** Repeatable CLI options listed in R01 `twice` match `kind: 'repeat'` in src/ops/table.mjs. @param {string} programText @param {Problems} problems */
function checkRepeatableOptionsList(programText, problems) {
  const allOptions = [
    ...Object.values(GLOBAL_OPTIONS),
    ...Object.values(OPERATION_TABLE).flatMap((o) => o.options),
    ...Object.values(COMMAND_TABLE).flatMap((o) => o.options),
  ];
  const fromCode = new Set(allOptions.filter((o) => typeof o === 'object' && o !== null && o.kind === 'repeat').map((o) => optionWord(/** @type {{ name: string }} */ (o).name)));
  const row = programText.split('\n').find((l) => l.startsWith('| R01 | 2 | `twice` |'));
  if (!row) { problems.add('specs/program.md', 'R01 `twice` row not found'); return; }
  const from = row.indexOf('other than the repeatable options');
  const to = row.indexOf('(two `--put`');
  if (from < 0 || to < from) { problems.add('specs/program.md', 'R01 `twice` no longer lists its repeatable options between "other than the repeatable options" and "(two `--put`"'); return; }
  const clause = row.slice(from, to);
  const fromSpec = new Set([...clause.matchAll(/`(--[a-z][a-z0-9-]*)`/g)].map((m) => m[1]));
  for (const opt of fromCode) if (!fromSpec.has(opt)) problems.add('specs/program.md', `R01 twice omits repeatable option \`${opt}\` declared in src/ops/table.mjs`);
  for (const opt of fromSpec) if (!fromCode.has(opt)) problems.add('specs/program.md', `R01 twice names \`${opt}\` which is not repeatable in src/ops/table.mjs`);
}

// The one member Part 1 cites that no register lists: `hint`, the whole result of a refusal that carries a hint
// (Part 1, The member `hint`), which suite-interface/envelope.schema.json leaves open.
const REFUSAL_RESULT_MEMBER = 'hint';

/** The names of the members the registers give: each property of the envelope schema, each member of results.tsv and each name its types write between braces. */
function registeredMembers() {
  const names = new Set([REFUSAL_RESULT_MEMBER]);
  /** @param {unknown} node */
  const walk = (node) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node === null || typeof node !== 'object') return;
    const props = /** @type {any} */ (node).properties;
    if (props !== null && typeof props === 'object' && !Array.isArray(props)) for (const k of Object.keys(props)) names.add(k);
    Object.values(node).forEach(walk);
  };
  walk(JSON.parse(String(readFile(join(INTERFACE_DIR, 'envelope.schema.json'), 'utf8'))));
  const rows = String(readFile(join(INTERFACE_DIR, 'results.tsv'), 'utf8')).split('\n').filter((/** @type {string} */ l) => l && !l.startsWith('#')).slice(1);
  for (const row of rows) {
    const [, , member, type] = row.split('\t');
    names.add(member);
    for (const braces of (type ?? '').matchAll(/\{([^{}]*)\}/g)) for (const w of braces[1].matchAll(/[a-z][a-z0-9_]*/g)) names.add(w[0]);
  }
  return names;
}

/** Every member Part 1 names (`member \`a\``, `members \`a\`, \`b\` and \`c\``) is a member a register gives. @param {string} programText @param {Problems} problems */
function checkPart1ResultMembers(programText, problems) {
  const { part1 } = splitProgram(programText);
  if (!part1) { problems.add('specs/program.md', 'Part 1 not found, so the members it cites are not checked'); return; }
  const known = registeredMembers();
  const named = /`([a-z]\w*)`(,\s*|\s+(?:and|or)\s+)?/y;
  for (const m of part1.matchAll(/\bmembers?\s+(?=`)/g)) {
    named.lastIndex = /** @type {number} */ (m.index) + m[0].length;
    for (let n = named.exec(part1); n !== null; n = n[2] ? named.exec(part1) : null) {
      if (!known.has(n[1])) problems.add('specs/program.md', `Part 1 cites the member \`${n[1]}\`, which neither suite-interface/results.tsv nor suite-interface/envelope.schema.json gives`);
    }
  }
}

/** Every comparison; returns the problems and the counts of the registers. */
/** @param {string} programText */
function checkAll(programText) {
  const problems = new Problems();
  checkSuiteCopies(problems);
  checkInterfaceCopies(problems);
  checkOperationTable(problems);
  /** @type {any} the counts of the registers, and those this function adds: unmarked, waiting, ring2 */
  const counts = registerProblems(problems, programText);
  for (const p of labelProblems(BUILD_DIR)) problems.add(p.slice(0, p.indexOf(': ')), `${p.slice(p.indexOf(': ') + 2)} (node scripts/check-labels.mjs)`);
  for (const p of heldProblems(BUILD_DIR).problems) problems.add(p.slice(0, p.indexOf(': ')), `${p.slice(p.indexOf(': ') + 2)} (node scripts/check-held.mjs)`);
  for (const p of part2Problems(programText, BUILD_DIR)) problems.add(p.slice(0, p.indexOf(': ')), `${p.slice(p.indexOf(': ') + 2)} (node scripts/check-part2.mjs)`);
  for (const p of helpTwinProblems(BUILD_DIR)) problems.add(p.slice(0, p.indexOf(': ')), `${p.slice(p.indexOf(': ') + 2)} (node scripts/check-help-twin.mjs)`);
  for (const p of readingsProblems(BUILD_DIR).problems) problems.add(p.slice(0, p.indexOf(': ')), `${p.slice(p.indexOf(': ') + 2)} (node scripts/build-readings.mjs)`);
  const parts = partsProblems(programText, BUILD_DIR);
  counts.unmarked = refusalSentenceProblems(programText, problems, parts.unmarked);
  for (const [file, what] of parts.problems) problems.add(file, what);
  counts.ring2 = parts.words === null ? 'Part 1 not found' : `Part 1 (ring 2) ${parts.words} words, measured; ${parts.clauses?.sentence}`;
  checkCounts(programText, counts, problems);
  checkDataSourced(programText, problems);
  agentSkillsLimitsProblems(problems);
  checkSideStoreList(programText, problems);
  checkRepeatableOptionsList(programText, problems);
  checkPart1ResultMembers(programText, problems);
  return { problems, counts };
}

const countLine = (/** @type {any} */ c) => `registers: ${c.causes} refusal causes in force over ${c.codes} codes (${c.nonAnswers} non-answers, ${c.withdrawnCauses} withdrawn rows), ${c.options} option names, ${c.nextIds} next: ids, ${c.lines} envelope lines, ${c.messages} messages; ${c.unmarked} refusal sentences of the specification name no code (at most ${UNMARKED_REFUSALS_MAX}); ${c.waiting.length} causes in force that no vector of suite-interface/ holds yet, each listed with its reason (${c.waiting.join('; ') || 'none'}); ${c.ring2}`;

// ---------------------------------------------------------------------------
// The three modes. Each returns its exit code.

/**
 * What each row of data/platforms.tsv shows for the program built in dist/ (C.8): its state joined on the digest of
 * that build, so a row measured on another build reads `not measured on this build`. A missing or stale bundle is
 * said; npm run check:build and build:repro hold the bundle to its sources.
 */
function platformsLine() {
  const bundle = readIfPresent(join(BUILD_DIR, 'dist', 'base.mjs'));
  if (bundle === null) return 'platforms: dist/base.mjs is not built, so no state of data/platforms.tsv is computed';
  const text = readDataText('platforms.tsv');
  let digest;
  try {
    digest = programDigest(bundle.toString('utf8'), text);
  } catch (err) {
    return `platforms: ${err instanceof Error ? err.message : String(err)}`;
  }
  const [head, ...lines] = text.split('\n').filter((l) => l !== '').map((l) => l.split('\t'));
  const rows = lines.map((cells) => Object.fromEntries(head.map((c, i) => [c, cells[i] ?? ''])));
  const states = rows.filter((r) => r.kind === 'platform' || r.name === 'tested').map((r) => `${r.kind === 'git' ? 'git tested' : r.name} ${platformState(r, digest)}`);
  return `platforms on dist/base.mjs (${digest}): ${states.join('; ')}`;
}

function modeCheck() {
  const { problems, counts } = checkAll(readFile(PROGRAM_PATH, 'utf8'));
  console.log(countLine(counts));
  console.log(platformsLine());
  if (problems.any) {
    console.error(`extract-data --check: ${problems.list.length} difference(s). Nothing was written.`);
    return 1;
  }
  console.log('extract-data --check: the specification, suite/, suite-interface/ and data/ agree.');
  return 0;
}

/** Writes the copies in data/ of suite/ and suite-interface/, and the MANIFEST of suite-interface/; compares the rest. */
function modeCopies() {
  const programText = readFile(PROGRAM_PATH, 'utf8');
  writeFileSync(join(INTERFACE_DIR, 'MANIFEST'), interfaceManifest());
  console.log('WROTE suite-interface/MANIFEST');
  const problems = new Problems();
  for (const [dir, label, names, sound] of [
    [SUITE_DIR, 'suite', SUITE_COPIES, checkSuiteCopies(new Problems(true))],
    [INTERFACE_DIR, 'suite-interface', INTERFACE_COPIES, checkInterfaceCopies(new Problems(true))],
  ]) {
    for (const name of names) {
      if (!sound.has(name)) {
        problems.add(`data/${name}`, `not written: ${label}/${name} is not the file ${label}/MANIFEST lists`);
        continue;
      }
      const buf = readFile(join(dir, name));
      writeFileSync(join(DATA_DIR, name), buf);
      console.log(`WROTE data/${name} ${sha256(buf)} (copy of ${label}/${name})`);
    }
  }
  const { problems: rest, counts } = checkAll(programText);
  for (const [file, what] of rest.list) if (!problems.list.some(([f]) => f === file)) problems.add(file, what);
  console.log(countLine(counts));
  if (problems.any) {
    console.error(`extract-data: ${problems.list.length} difference(s) left. data/ is the source of the specification: run with --from-data.`);
    return 1;
  }
  console.log('extract-data: the specification, suite/, suite-interface/ and data/ agree.');
  return 0;
}

/**
 * What --from-data checks before it rewrites anything: the copies of suite/ and suite-interface/ agree with their
 * source, the registers keep their rules, the digest column of kernels.tsv, the structure of the kernels, and the list
 * of guide pages.
 */
function fromDataRefusals(programText) {
  const pre = new Problems();
  checkSuiteCopies(pre);
  checkInterfaceCopies(pre);
  checkOperationTable(pre);
  const counts = registerProblems(pre, programText);
  kernelsTsvProblems(pre);
  platformsTsvProblems(pre);
  protocolsTsvProblems(pre);
  const { broken, paras } = dataKernelStructure();
  for (const b of broken) pre.add('data/kernel.*.md', b);
  const data = guidePages();
  guideEditsProblems(data, pre);
  const { pages } = extractGuidePages(programText);
  if (pages.length !== GUIDE_PAGES) pre.add('specs/program.md Annex B', `prints ${pages.length} pages, ${GUIDE_PAGES} are expected`);
  for (let i = 0; i < Math.min(pages.length, GUIDE_PAGES); i++) {
    if (pages[i].path !== data[i].path) pre.add('specs/program.md Annex B', `page ${i + 1} is ${pages[i].path}, GUIDE_PAGE_PATHS of scripts/guide-change.mjs has ${data[i].path} there: the list of pages is not rewritten`);
  }
  return { pre, paras, data, counts };
}

/** Annex B: each page printed again from its file, in a fence longer than any it holds. */
function rewriteAnnexB(programText, data) {
  return replaceBetween(programText, '## Annex B. The guide', /\n## Annex C\./, (annex) => {
    const { pages, lines } = extractGuidePages(`## Annex B. The guide${annex}\n## Annex C.`);
    // extractGuidePages was given the section again, so its line numbers are those of `annex`.
    const out = [];
    let cursor = 0;
    pages.forEach((p, idx) => {
      for (let k = cursor; k < p.openLine; k++) out.push(lines[k]);
      const text = data[idx].text;
      const fence = fenceFor(text);
      out.push(fence, ...text.split('\n'), fence);
      cursor = p.closeLine + 1;
    });
    for (let k = cursor; k < lines.length; k++) out.push(lines[k]);
    return out.join('\n');
  });
}

/** 8.2, the English kernel, and 8.3, the page sentences and the last sentence of its pages variant. */
function rewriteKernels(programText, paras) {
  const k = paras.get('kernel.en.md');
  const v = paras.get('kernel.pages.en.md');
  const rest = k[1].slice(k[1].search(/\. (?=\S)/) + 2);
  const pageSentences = v[1].slice(0, v[1].length - rest.length - 1);
  const last = v[3].slice(k[3].length + 1);
  const withP82 = replaceBetween(programText, KERNEL_82, /\n### 8\.3 /, (sec) => replaceBlockquotes(sec, [k]));
  return replaceBetween(withP82, KERNEL_83, /\n### 8\.4 /, (sec) => replaceBlockquotes(sec, [[pageSentences], [last]]));
}

/** C.6: the digest of the lines of the guide pages. */
function rewriteC6(programText, data) {
  const digest = sha256(Buffer.from(data.map((d) => d.line).join('\n') + '\n', 'utf8'));
  return replaceBetween(programText, '### C.6 `guide.edits`', /\n### C\.7 /, (sec) => sec.replace(/`sha256:[0-9a-f]{64}`/, '`' + digest + '`'));
}

/** C.7: the header row and the rows of the table, from data/kernels.tsv. */
const rewriteC7 = (/** @type {string} */ programText) => rewriteHeadedTable(programText, C7_HEADING, /\n### C\.8 /, 'kernels.tsv');

/**
 * C.8 or C.9: the header row and the rows of the table, from the lines of its file in data/.
 * @param {string} programText @param {string} heading @param {RegExp} end @param {string} file
 */
function rewriteHeadedTable(programText, heading, end, file) {
  return replaceBetween(programText, heading, end, (sec) => {
    const lines = sec.split('\n');
    const first = lines.findIndex((l) => l.startsWith('|'));
    let last = first;
    while (last + 1 < lines.length && lines[last + 1].startsWith('|')) last++;
    const [head, ...rows] = readDataText(file).split('\n').filter((l) => l !== '').map((l) => l.split('\t'));
    const table = [tableRow(head), `|${'---|'.repeat(head.length)}`, ...rows.map(tableRow)];
    return [...lines.slice(0, first), ...table, ...lines.slice(last + 1)].join('\n');
  });
}

/** C.1: the digest of every file whose source is data/ (DATA_SOURCED). */
function rewriteC1(programText) {
  return replaceBetween(programText, '### C.1 The list', /\n### C\.2 /, (sec) => {
    let out = sec;
    for (const name of DATA_SOURCED) {
      const re = new RegExp('^(\\| `' + name.replace(/[.\-]/g, '\\$&') + '` \\| [^|]+ \\| [^|]+ \\| `)sha256:[0-9a-f]{64}(` \\|)$', 'm');
      if (!re.test(out)) throw new Error(`C.1 has no line for ${name}`);
      out = out.replace(re, (_, a, b) => a + sha256(readData(name)) + b);
    }
    return out;
  });
}

/** C.4: the rows of the table, one per row of data/messages-en.tsv, under the header the specification prints. */
function rewriteC4(programText) {
  return replaceBetween(programText, C4_HEADING, /\n### C\.5 /, (sec) => {
    const lines = sec.split('\n');
    const first = lines.findIndex((l) => l.startsWith('|'));
    let last = first;
    while (last + 1 < lines.length && lines[last + 1].startsWith('|')) last++;
    const rows = readDataText('messages-en.tsv').split('\n').filter((l) => l !== '').map((l) => tableRow(l.split('\t')));
    return [...lines.slice(0, first + 2), ...rows, ...lines.slice(last + 1)].join('\n');
  });
}

/** C.5: the block, from data/help.en.txt, in a fence longer than any it holds. */
function rewriteC5(programText) {
  return replaceBetween(programText, C5_HEADING, /\n### C\.6 /, (sec) => {
    const lines = sec.split('\n');
    const open = lines.findIndex((l) => /^`{3,}$/.test(l));
    const close = lines.findIndex((l, i) => i > open && l === lines[open]);
    if (open === -1 || close === -1) throw new Error('C.5: the block is missing or not closed');
    const text = readDataText('help.en.txt').replace(/\n$/, '');
    const fence = fenceFor(text);
    return [...lines.slice(0, open), fence, ...text.split('\n'), fence, ...lines.slice(close + 1)].join('\n');
  });
}

function modeFromData() {
  const original = readFile(PROGRAM_PATH, 'utf8');
  const { pre, paras, data, counts } = fromDataRefusals(original);
  if (pre.any) {
    console.error(`extract-data --from-data: refused, ${pre.list.length} difference(s). Nothing was written.`);
    return 1;
  }
  const headed = (/** @type {string} */ heading, /** @type {RegExp} */ end, /** @type {string} */ file) => (/** @type {string} */ x) => rewriteHeadedTable(x, heading, end, file);
  const steps = [
    (/** @type {string} */ x) => rewriteAnnexB(x, data),
    (/** @type {string} */ x) => rewriteKernels(x, paras),
    (/** @type {string} */ x) => rewriteC6(x, data),
    rewriteC7,
    headed(C8_HEADING, /\n### C\.9 /, 'platforms.tsv'),
    headed(C9_HEADING, /\n---/, 'protocols.tsv'),
    headed(C2_HEADING, /\n### C\.3 /, 'operations.tsv'),
    headed(C3_HEADING, /\n### C\.4 /, 'refusals.tsv'),
    rewriteC4,
    rewriteC5,
    (/** @type {string} */ x) => rewriteCounts(x, counts),
    rewriteC1,
  ];
  const programText = steps.reduce((x, step) => step(x), original);
  // The round trip, before anything is written: what would be written must compare clean.
  const post = checkAll(programText);
  if (post.problems.any) {
    console.error(`extract-data --from-data: defect, the rewritten specification still differs in ${post.problems.list.length} place(s). Nothing was written.`);
    return 1;
  }
  writeFileSync(PROGRAM_PATH, programText, 'utf8');
  console.log('extract-data --from-data: wrote Annex B, 8.2, 8.3, C.2 to C.9, the counts of C.3 and C.4 and the digests of C.1 in specs/program.md; the comparison of --check finds nothing.');
  return 0;
}

/** Runs one mode and returns its exit code: 0 agreed or written, 1 a difference or an error, 2 a usage error. @param {string[]} args */
export function main(args) {
  try {
    if (args.length === 0) return modeCopies();
    if (args.length === 1 && args[0] === '--check') return modeCheck();
    if (args.length === 2 && args[0] === '--check' && args[1] === '--release') {
      RELEASE.on = true;
      return modeCheck();
    }
    if (args.length === 1 && args[0] === '--from-data') return modeFromData();
    console.error('usage: node scripts/extract-data.mjs [--check [--release] | --from-data]');
    return 2;
  } catch (err) {
    console.error(`extract-data: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}

// Run as a script, not when imported, under any path that leads to this file (a link included).
if (isStartedScript(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
