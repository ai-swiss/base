// The decisions on the vectors that break a conservation law (MIGRATION 6, step 4), made by hand and kept in two
// tables beside this file, from which the generator writes the column `decision` of `suite/conservation.tsv`:
//   decisions.tsv  one line per kind of break: `accepted` and its ground (the clause of CONCEPTION or the ruling that
//                  makes it a change of 2.0), for every vector of that kind or for the vectors it names
//   fixed.tsv      the breaks a fix of the reader removed, each as it was listed, with the fix; they stay in the
//                  history and a run fails if one breaks again
// A break that no line decides is `open`. An edition is not released with one: the runner of the suite fails on it
// (test/run-conformance.mjs, clause conservation).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tsv } from './write.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DECISIONS = 'scripts/suite/decisions.tsv';
const FIXED = 'scripts/suite/fixed.tsv';

/** @typedef {{ law: string, kind: string, ids: Set<string> | null, decision: string, ground: string }} Rule */
/** @typedef {{ id: string, law: string, line: string, cause: string, fix: string }} Fixed */

/**
 * The kind of a break, by which decisions.tsv decides it: for law 1, the CP5 code, `->`, and the codes found at its
 * place now (`nothing`, or `line removed` where μ removed the line); for law 2, its cause as written.
 * @param {string} law @param {string} line @param {string} cause
 * @returns {string}
 */
export function kindOf(law, line, cause) {
  if (law !== '1') return cause;
  const code = JSON.parse(line)[1];
  if (cause === 'its line was removed by mu') return `${code} -> line removed`;
  const there = /\(there: ([^)]*)\)$/.exec(cause);
  return `${code} -> ${there ? there[1] : 'nothing'}`;
}

/**
 * The data lines of a table, each cut at tabs; the first line is a comment and the second the columns.
 * @param {string} name @param {string[]} columns
 * @returns {string[][]}
 */
function rowsOf(name, columns) {
  const lines = readFileSync(join(HERE, name.slice('scripts/suite/'.length)), 'utf8').split('\n').filter((l) => l !== '');
  if (!lines[0]?.startsWith('# ') || lines[1] !== columns.join('\t')) throw new Error(`${name}: the first line is a comment and the second the columns ${columns.join(', ')}`);
  return lines.slice(2).map((l, i) => {
    const row = l.split('\t');
    if (row.length !== columns.length || row.some((c) => c === '')) throw new Error(`${name} line ${i + 3}: ${columns.length} columns, none empty`);
    return row;
  });
}

/** @returns {Rule[]} the lines of decisions.tsv, in order */
function rules() {
  return rowsOf(DECISIONS, ['law', 'kind', 'ids', 'decision', 'ground']).map(([law, kind, ids, decision, ground], i) => {
    if (decision !== 'accepted') throw new Error(`${DECISIONS} line ${i + 3}: the decision is accepted (a removed break goes in ${FIXED})`);
    return { law, kind, ids: ids === '*' ? null : new Set(ids.split(' ')), decision, ground };
  });
}

/** @returns {Fixed[]} the lines of fixed.tsv */
function fixedBreaks() {
  return rowsOf(FIXED, ['id', 'law', 'line', 'cause', 'fix']).map(([id, law, line, cause, fix]) => ({ id, law, line, cause, fix }));
}

/**
 * The rows of conservation.tsv: every break of this run with its decision and ground (`open` and an empty ground
 * where no line decides it), and every break of fixed.tsv as `fixed`.
 * @param {string[][]} breaks id, law, line, cause
 * @returns {string[][]} id, law, line, cause, decision, ground
 */
export function decide(breaks) {
  const all = rules();
  const decided = breaks.map(([id, law, line, cause]) => {
    const kind = kindOf(law, line, cause);
    const rule = all.find((r) => r.law === law && r.kind === kind && (r.ids === null || r.ids.has(id)));
    return rule ? [id, law, line, cause, rule.decision, rule.ground] : [id, law, line, cause, 'open', '-'];
  });
  return [...decided, ...fixedBreaks().map((f) => [f.id, f.law, f.line, f.cause, 'fixed', f.fix])];
}

/**
 * The text of conservation.tsv from its rows.
 * @param {string[][]} rows as decide gives them
 * @returns {string}
 */
export function conservationText(rows) {
  const what = 'vectors that break a conservation law (MIGRATION 6, step 4), each decided by hand in scripts/suite/decisions.tsv and fixed.tsv';
  return tsv(what, ['id', 'law', 'line', 'cause', 'decision', 'ground'], rows);
}
