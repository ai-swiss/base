// The facts of a folder as the modules of contrib/ read them: the columns of each relation they use, one reader of
// facts text (one JSON array per line, as a finding module receives it), and one reader of the facts envelope of
// `base --json facts`. The program writes the facts (2.1 of specs/program.md); this file only names the columns.

import { Failure } from "./cli.mjs";

/** The column of each name, per relation, for the relations the modules read. */
export const COLUMNS = {
  part: { address: 1, parent: 2, title: 3 },
  object: { address: 1, kind: 2, part: 3, file: 4, from: 5, to: 6, description: 7, digest: 8 },
  field: { address: 1, token: 2, value: 3, line: 4 },
  meta: { address: 1, key: 2, value: 3 },
  file: { path: 1, kind: 2, bytes: 3, digest: 4 },
  uses: { way: 1, thing: 2 },
  delivered: { rule: 1, way: 2 },
  example: { address: 1 },
  edge: { from: 1, kind: 2, to: 3 },
  "not-offered": { way: 1 },
};

// The columns that hold text, per relation. A row whose text column is something else is not the program's, and
// is refused at its line instead of failing later as a type error far from it.
const TEXT_COLUMNS = {
  part: ["address"],
  object: ["address", "kind", "part"],
  field: ["address", "token"],
  meta: ["address", "key"],
  file: ["path", "kind"],
  uses: ["way", "thing"],
  delivered: ["rule", "way"],
  example: ["address"],
  edge: ["to"],
  "not-offered": ["way"],
};

/** A facts line that is not a fact of the program. Its message names the line. */
export class FactsError extends Error {}

/**
 * The row as an object with one member per named column of its relation, `relation` included; null for a relation
 * this file does not name. `where` names the line in an error.
 */
export function readRow(row, where) {
  if (!Array.isArray(row) || row.length === 0 || typeof row[0] !== "string") throw new FactsError(`invalid facts line ${where}`);
  const columns = COLUMNS[row[0]];
  if (!columns) return null;
  const named = { relation: row[0] };
  for (const [name, index] of Object.entries(columns)) named[name] = row[index];
  for (const name of TEXT_COLUMNS[row[0]]) {
    if (typeof named[name] !== "string") throw new FactsError(`invalid facts line ${where}: ${row[0]} ${name} is not text`);
  }
  return named;
}

/** The rows of facts text, each one checked by `readRow`; an empty line is skipped. Throws `FactsError`. */
export function parseFactsText(text) {
  const rows = [];
  const lines = String(text).split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].length === 0) continue;
    let row;
    try {
      row = JSON.parse(lines[i]);
    } catch {
      throw new FactsError(`invalid facts line ${i + 1}`);
    }
    readRow(row, i + 1);
    rows.push(row);
  }
  return rows;
}

/** Every row of `rows` read by `readRow`, relations this file does not name left out. Throws `FactsError`. */
export function namedRows(rows) {
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const named = readRow(rows[i], i + 1);
    if (named) out.push(named);
  }
  return out;
}

/**
 * The facts lines of an envelope of `base --json facts` that the caller has read and found without refusal.
 * An envelope without them is the failure `base` of code 3: the program did not answer as it says it does.
 */
export function factsLinesOf(envelope, what) {
  const lines = envelope?.result?.lines;
  if (!Array.isArray(lines)) throw new Failure(3, "base", `${what} gave no result.lines`);
  return lines;
}
