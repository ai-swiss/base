// What the product does for each harness (CONCEPTION 5, item 5): the table `data/harnesses.tsv` gives, for each
// harness in force of the register `suite-interface/harness-files.tsv` whose file is no settings file (those are
// drafted by `connect --settings`, from data/harness-drafts.tsv), the text `connect` proposes for its file and
// the environment variables by which the product tells that a session runs in that harness (its marks). `connect`,
// the print of `start`, the remark `no harness file for <harness>` of `check`, the server and the harness table of
// START-HERE read them here, and nowhere else.

import { getData } from './data.mjs';
import { REGISTERED_HARNESSES } from './harness-files.mjs';
import { settingsFiles } from './settings/registers.mjs';

/** @typedef {{ harness: string, file: string, text: string, marks: string[] }} HarnessRow */

const COLUMNS = ['harness', 'text', 'marks'];

/** @type {HarnessRow[] | null} */
let rows = null;

/** The harnesses of the register whose file is an instruction file or a server configuration: no settings file. */
const instructionHarnesses = () => {
  const settings = new Set(settingsFiles());
  return REGISTERED_HARNESSES.filter((r) => !settings.has(r.file));
};

/**
 * The text and the marks of each harness, by harness. A table of other columns, a row with an empty cell, a harness
 * twice, or a harness that is no row in force of the register, is a defect of the data, thrown naming the file.
 * @returns {Map<string, { text: string, marks: string[] }>}
 */
function productRows() {
  const text = /** @type {string} */ (getData('harnesses.tsv'));
  const [head, ...lines] = text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  if (head.join('\t') !== COLUMNS.join('\t')) throw new Error(`data/harnesses.tsv: the columns are ${head.join(', ')}, not ${COLUMNS.join(', ')}`);
  const registered = new Set(instructionHarnesses().map((r) => r.harness));
  /** @type {Map<string, { text: string, marks: string[] }>} */
  const byName = new Map();
  for (const cells of lines) {
    const [harness, said, marks] = cells;
    if (cells.length !== COLUMNS.length || cells.some((c) => c === '')) throw new Error(`data/harnesses.tsv: the row ${harness} has not ${COLUMNS.length} cells that are not empty`);
    if (byName.has(harness)) throw new Error(`data/harnesses.tsv: the harness ${harness} has two rows`);
    if (!registered.has(harness)) throw new Error(`data/harnesses.tsv: ${harness} is no harness in force of suite-interface/harness-files.tsv whose file is no settings file`);
    // A mark `-` is none: the product cannot tell that harness from the environment.
    byName.set(harness, { text: said, marks: marks === '-' ? [] : marks.split(/[ ,]+/).filter(Boolean) });
  }
  return byName;
}

/**
 * The harnesses in force, in the order of the register, each with its file, its text and its marks; read once. A
 * harness of the register that the table of the product lacks is a defect of the data, thrown naming both files.
 * @returns {HarnessRow[]}
 */
export function harnessRows() {
  if (rows) return rows;
  const product = productRows();
  const read = instructionHarnesses().map(({ harness, file }) => {
    const row = product.get(harness);
    if (!row) throw new Error(`data/harnesses.tsv: no row for ${harness}, a harness in force of suite-interface/harness-files.tsv`);
    return { harness, file, ...row };
  });
  rows = read;
  return read;
}

/** The row in force of a harness, or null. @param {string} name */
export function harnessRow(name) {
  return harnessRows().find((r) => r.harness === name) ?? null;
}

/**
 * The harness the environment marks name, or null: the first row in register order one of whose marks is set to a
 * value that is not empty. A mark set empty names nothing, so that a caller can say that no harness runs it.
 * @param {Record<string, string | undefined>} [env]
 * @returns {HarnessRow | null}
 */
export function sessionHarness(env = process.env) {
  return harnessRows().find((r) => r.marks.some((m) => typeof env[m] === 'string' && env[m] !== '')) ?? null;
}

/** Every harness in force with its file, as one string for a hint: `claude (CLAUDE.md), gemini (GEMINI.md), ...`. */
export function harnessList() {
  return harnessRows().map((r) => `${r.harness} (${r.file})`).join(', ');
}
