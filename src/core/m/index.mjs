// M, the reader of BASE 2.0 (CONCEPTION 3): one function from the bytes of a state to its facts, computed in six
// strata (3.1.5), each reading only what the strata before it wrote. A fault puts one unit out; what depends on it
// has a gap and is said to be incomplete; the rest answers.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cmpBytes } from '../order.mjs';
import { checkBytes } from './bytes.mjs';
import { parseEffects, parseHarnessKeys } from './effect.mjs';
import { emitFacts } from './facts.mjs';
import { g4Folders } from './gaps.mjs';
import { createIdentity, loadUnicodeTables, unicodeTablesFrom } from './identity.mjs';
import { formsIn, labelAll } from './labels.mjs';
import { readMounts } from './mounts.mjs';
import { checkNames, parseNamesRefused } from './names.mjs';
import { pages as pagesOf, parsePageText } from './page.mjs';
import { folderLinks, refsOfExamples, refsOfFace, refsOfInformation, refsOfSkill } from './refs.mjs';
import { Report } from './report.mjs';
import { stratum0 } from './stratum0.mjs';
import { stratum2 } from './stage2.mjs';
import { checkSpans } from './spans.mjs';
import { viewNotices } from './views.mjs';
import { scriptOf, stratum3a, stratum3b } from './stratum3.mjs';
import { columnOf, readTsv } from './tsv.mjs';
import { atOrBelow } from './paths.mjs';
import { createWords, parseWords } from './words.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Ref} Ref
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./stratum0.mjs').State} State
 */

/**
 * The tables of the suite a reader reads by.
 * @typedef {object} Suite
 * @property {import('./identity.mjs').Identity} identity
 * @property {import('./words.mjs').Words} words
 * @property {Map<string, string>} units the column `unit` of the register
 * @property {import('./names.mjs').NamesRefused} refused
 * @property {RegExp[]} conflicts the conflicted-copy patterns of the program (N420); none in a suite, which holds no
 *   such list
 * @property {import('./effect.mjs').Effects} effects
 * @property {string[]} harnessKeys
 * @property {ReturnType<typeof parsePageText>} pageText
 */

/**
 * The suite read from a folder that holds its data files; `upTo` reads the character tables up to a version.
 * @param {string} dir @param {string | null} [upTo]
 * @returns {Suite}
 */
export function loadSuite(dir, upTo = null) {
  return loadSuiteFrom((name) => readFileSync(join(dir, name), 'utf8'), upTo, loadUnicodeTables(dir));
}

/** The names of the data files of a suite that a reader reads by. */
export const SUITE_TABLES = ['codes.tsv', 'words.tsv', 'names-refused.tsv', 'effects.tsv', 'harness-keys.tsv', 'page-text.tsv', 'chars.txt', 'casefold.txt', 'ignorable.txt', 'decomp.txt', 'ccc.txt', 'compose.txt'];

/**
 * The suite read from the texts of its data files, each given by its name. The patterns of conflicted copies are a
 * program's own list (`data/conflict-names.tsv` for this one), never a table of the suite: a reader given none raises
 * no N420.
 * @param {(name: string) => string} text @param {string | null} [upTo]
 * @param {import('./identity.mjs').UnicodeTables} [tables] the character tables, already read
 * @param {{ conflicts?: RegExp[] }} [program] what the program adds to the suite
 * @returns {Suite}
 */
export function loadSuiteFrom(text, upTo = null, tables = unicodeTablesFrom(text), { conflicts = [] } = {}) {
  const identity = createIdentity(tables, upTo);
  const codes = readTsv(text('codes.tsv'), 'codes.tsv');
  const withdrawn = columnOf(codes, 'withdrawn-in', 'codes.tsv');
  const unitColumn = columnOf(codes, 'unit', 'codes.tsv');
  /** @type {Map<string, string>} */
  const units = new Map();
  columnOf(codes, 'code', 'codes.tsv').forEach((code, i) => { if (withdrawn[i] === '') units.set(code, unitColumn[i]); });
  return {
    identity, units, words: createWords(parseWords(text('words.tsv')), identity),
    refused: parseNamesRefused(text('names-refused.tsv'), identity), conflicts,
    effects: parseEffects(text('effects.tsv')), harnessKeys: parseHarnessKeys(text('harness-keys.tsv')).filter((k) => k.inForce).map((k) => k.key),
    pageText: parsePageText(text('page-text.tsv')),
  };
}

/**
 * The references of every file that stratum 2 read.
 * @param {import('./stage2.mjs').Read} stage2
 * @returns {Ref[]}
 */
function allRefs(stage2) {
  return [
    ...[...stage2.parts.values()].flatMap(refsOfFace), ...[...stage2.skills.values()].flatMap(refsOfSkill),
    ...[...stage2.infos.values()].flatMap(refsOfInformation), ...refsOfExamples(stage2.examples),
  ];
}

/**
 * The first unit, at or below a folder, of an entry out by its name in a way G4 covers or by E116: a mounted folder
 * that holds one is out as a package too.
 * @param {Report} report @param {Map<string, import('./model.mjs').Finding>} g4
 */
const entryCause = (report, g4) => (/** @type {string} */ dir) => {
  for (const [d, cause] of g4) if (atOrBelow(d, dir)) return cause;
  return report.outs.find((f) => f.code === 'E116' && atOrBelow(f.unitAddress, dir)) ?? null;
};

/**
 * M: the facts of a state, and the pages of 3.8 computed from them.
 * @param {State} state
 * @param {Suite} suite
 * @returns {{ facts: string, pages: () => Map<string, string>, remarks: Array<{ path: string, remark: string, key: string }> }}
 *   the remarks are what `check` alone prints (4.6), outside the facts
 */
export function read(state, suite) {
  const report = new Report(suite.units);
  const s0 = stratum0(state, suite);
  checkNames([...s0.files.keys()], s0.other, { ...suite, report });
  checkBytes(s0.files.values(), state.unreadable ?? new Map(), suite.identity, report);
  /** @type {Array<{ path: string, remark: string, key: string }>} */
  const remarks = [];
  const read2 = stratum2(s0.files, { ...suite, report, remarks });
  const refs = allRefs(read2);
  const g4 = g4Folders(report, suite.identity, suite.refused);
  const index = { ...read2, files: s0.files, report, slug: suite.identity.slug, folders: s0.folders, g4: (/** @type {string} */ d) => g4.get(d) ?? null, packageOf: () => null };
  stratum3a(index, refs);
  const mounts = readMounts({ parts: read2.parts, folders: s0.folders, declared: s0.declared, dots: state.dots ?? [], system: s0.system, report, entryCause: entryCause(report, g4) });
  const stage3 = { ...index, packageOf: mounts.packageOf };
  const tested = stratum3b(stage3, refs);
  folderLinks(stage3, tested);
  checkSpans({ ...stage3, identity: suite.identity }, read2);
  const tools = [...read2.skills.values()].flatMap((w) => w.tools);
  const scripts = new Map(tools.filter((t) => !report.thingOut(t, '3a')).map((t) => [t, scriptOf(stage3, t)]));
  labelAll(tested, formsIn(s0.files));
  const sorted = [...s0.files.values()].sort((a, b) => cmpBytes(a.path, b.path));
  viewNotices({ sorted, parts: read2.parts, packageOf: mounts.packageOf, report });
  const facts = emitFacts({ state, suite, s0, read: read2, report, refs: tested, mounts, scripts, sorted, g4 });
  return { facts, pages: () => pagesOf(facts, suite.pageText), remarks };
}
