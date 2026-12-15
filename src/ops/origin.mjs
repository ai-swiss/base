// The origin table of a holder, `packages.md#origin` (program 6.3, 6.5): where each package was fetched from. It is
// an information file that a person may edit, so its columns are found by their names, in any order, and a column it
// lacks is named rather than read as an empty cell.

export const ORIGIN_TABLE = 'packages.md#origin';

/** The required columns of the table (5 columns for backward compatibility with existing tables). */
const REQUIRED_COLUMNS = ['Path', 'Repository', 'Tag', 'Commit', 'Folder'];
/** The columns of the table, in the order of a table that `fetch` makes (including `Tree`, X2c/A08). */
const ORIGIN_COLUMNS = ['Path', 'Repository', 'Tag', 'Commit', 'Folder', 'Tree'];

/**
 * @typedef {Record<string, string>} OriginRow the cells of one package by the names of ORIGIN_COLUMNS
 * @typedef {{ kind: string, cells: string[], line: number }} TableRow a `row` line of the facts, or the header
 * @typedef {object} OriginTable
 * @property {TableRow[]} rows every row the facts hold for the table, the header among them
 * @property {string[]} header the names of its columns, in its order
 * @property {string[]} missing the columns of ORIGIN_COLUMNS it lacks, in their order
 * @property {string[]} duplicates `Path` values that appear more than once (possible when `Table:` is not `Path` alone)
 * @property {Map<string, { row: TableRow, cell: (name: string) => string | null }>} byPath the unique rows by their `Path` cell
 */

/**
 * The origin table that the facts of a state hold, or null where they hold none.
 * @param {{ rowsByTable: Map<string, TableRow[]> }} facts
 * @returns {OriginTable | null}
 */
export function originTable(facts) {
  const rows = facts.rowsByTable.get(ORIGIN_TABLE);
  const head = rows?.find((r) => r.kind === 'header');
  if (rows === undefined || head === undefined) return null;
  const header = head.cells;
  const byPath = new Map();
  const dupSet = new Set();
  const at = header.indexOf('Path');
  for (const row of rows) {
    if (row.kind !== 'row' || at === -1 || row.cells[at] === undefined) continue;
    const key = row.cells[at];
    if (byPath.has(key) || dupSet.has(key)) {
      byPath.delete(key);
      dupSet.add(key);
      continue;
    }
    byPath.set(key, { row, cell: (/** @type {string} */ name) => (header.includes(name) ? (row.cells[header.indexOf(name)] ?? null) : null) });
  }
  return { rows, header, missing: REQUIRED_COLUMNS.filter((name) => !header.includes(name)), duplicates: [...dupSet], byPath };
}

/**
 * The cells of the row of one package, in the order of the header of the table: each column of ORIGIN_COLUMNS from
 * `origin`, and a column of the person's own as the row of that package has it, empty for a new row.
 * @param {OriginTable} table @param {OriginRow} origin
 * @returns {string[]}
 */
export function originCells(table, origin) {
  const standing = table.byPath.get(origin.Path);
  return table.header.map((name) => (ORIGIN_COLUMNS.includes(name) ? (origin[name] ?? '') : (standing?.cell(name) ?? '')));
}

/**
 * The lines of a file `packages.md` that holds the table with one row, as `fetch` makes it.
 * @param {OriginRow} origin
 * @returns {string[]}
 */
export function originFile(origin) {
  return [
    '# Packages',
    '',
    '## Origin',
    'Table: Path',
    '',
    `| ${ORIGIN_COLUMNS.join(' | ')} |`,
    `|${ORIGIN_COLUMNS.map(() => '---').join('|')}|`,
    `| ${ORIGIN_COLUMNS.map((name) => (origin[name] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`,
  ];
}
