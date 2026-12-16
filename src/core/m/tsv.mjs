// The two shapes of a data file of the suite. A TSV file starts with a line that starts with `#` and says what the
// file is, then the names of its columns separated by tabs; a `.txt` table starts with one `#` line. Every other line
// is a row. A file that breaks its shape is refused with its name, so a damaged table never reads as an empty one.

/**
 * @typedef {{ columns: string[], rows: string[][] }} Tsv
 */

/**
 * The lines of a data file, without their line ends and without a last empty line.
 * @param {string} text
 * @returns {string[]}
 */
function linesOfData(text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
}

/**
 * The columns and rows of a TSV file of the suite. Every row has as many cells as there are columns.
 * @param {string} text the bytes of the file, decoded
 * @param {string} name the file's name, for the message of a refusal
 * @returns {Tsv}
 */
export function readTsv(text, name) {
  const lines = linesOfData(text);
  if (lines.length < 2 || !lines[0].startsWith('#')) {
    throw new Error(`${name}: a TSV file of the suite starts with a # line and a line of column names; regenerate it`);
  }
  const columns = lines[1].split('\t');
  const rows = lines.slice(2).map((line, i) => {
    const cells = line.split('\t');
    if (cells.length !== columns.length) {
      throw new Error(`${name}: line ${i + 3} has ${cells.length} cells for ${columns.length} columns; correct the file`);
    }
    return cells;
  });
  return { columns, rows };
}

/**
 * The cells of one named column, in row order.
 * @param {Tsv} tsv
 * @param {string} column
 * @param {string} name the file's name, for the message of a refusal
 * @returns {string[]}
 */
export function columnOf(tsv, column, name) {
  const index = tsv.columns.indexOf(column);
  if (index < 0) throw new Error(`${name}: no column "${column}" (columns: ${tsv.columns.join(', ')}); regenerate the file`);
  return tsv.rows.map((row) => row[index]);
}

/**
 * The rows of a `.txt` table of the suite: every line after the first `#` line, split on single spaces.
 * @param {string} text
 * @param {string} name the file's name, for the message of a refusal
 * @returns {string[][]}
 */
export function readTable(text, name) {
  const lines = linesOfData(text);
  if (lines.length < 1 || !lines[0].startsWith('#')) {
    throw new Error(`${name}: a table of the suite starts with a # line that says what it is; regenerate it`);
  }
  return lines.slice(1).map((line) => line.split(' '));
}

/** An edition as the registers write it in `since` and `withdrawn-in`. */
const EDITION = /^\d+\.\d+(?:\.\d+)?$/;

/**
 * Whether each row of a register is in force, by its columns `since` (an edition on every row) and `withdrawn-in`
 * (empty, or the edition that withdrew the row). A row of another form is refused with its line.
 * @param {Tsv} tsv
 * @param {string} name the file's name, for the message of a refusal
 * @returns {boolean[]}
 */
export function inForce(tsv, name) {
  const since = columnOf(tsv, 'since', name);
  return columnOf(tsv, 'withdrawn-in', name).map((withdrawn, i) => {
    if (!EDITION.test(since[i]) || (withdrawn !== '' && !EDITION.test(withdrawn))) {
      throw new Error(`${name}: line ${i + 3} has since "${since[i]}" and withdrawn-in "${withdrawn}"; since is an edition, withdrawn-in is empty or an edition; correct the file`);
    }
    return withdrawn === '';
  });
}
