// The checked table (F: 3.4, an information file, step 4): one case per code E270 to E277, a decision table that
// passes, a row address answered and one refused, a range table of dates and one of numbers with a unit; the cut of
// a row and the cells of a range column; and the dates of the format.

import assert from 'node:assert/strict';
import { civilFromDays, dueValue, parseDate } from '../../src/core/m/dates.mjs';
import { answeringRow, checkTable, cutRow, rangeCell, tableOf } from '../../src/core/m/table.mjs';

/** @typedef {import('../../src/core/m/table.mjs').Table} Table */
/** @typedef {import('../../src/core/m/table.mjs').Fields} Fields */

/**
 * The table of rows written from line 10 of a file: header, delimiter, then the rows.
 * @param {...string} rows
 * @returns {Table}
 */
function table(...rows) {
  const made = tableOf(rows.map((text, i) => ({ line: 10 + i, text })));
  assert.ok(made, 'the lines form a table');
  return made;
}

/**
 * @param {string} tableField
 * @param {string | null} [ranges]
 * @param {string | null} [decides]
 * @returns {Fields}
 */
const fields = (tableField, ranges = null, decides = null) => ({ table: tableField, ranges, decides });

/**
 * The findings of a table, each as `code argument`.
 * @param {Table | null} t
 * @param {Fields} f
 * @returns {string[]}
 */
const found = (t, f) => checkTable(t, f).findings.map((x) => (x.argument === '' ? x.code : `${x.code} ${x.argument}`));

const PRICES = ['| Party | People | Price |', '|---|---:|---|', '| club | ..9 | 10 |', '| club | 10.. | 8 |', '| else | * | 12 |'];

/** @type {Array<[string, () => (void | Promise<void>)]>} */
export const cases = [
  ['cutRow: cells trimmed, \\| a bar inside a cell, a line that is no row', () => {
    assert.deepEqual(cutRow('  | a \\| b |c|'), ['a | b', 'c']);
    for (const line of ['|', '| a \\|', 'a | b |', '']) assert.equal(cutRow(line), null, line);
  }],
  ['tableOf: one line of the run makes it no table', () => {
    const at = (/** @type {string[]} */ lines) => tableOf(lines.map((text, i) => ({ line: i + 1, text })));
    assert.equal(at(['| a | |', '|---|---|']), null);
    assert.equal(at(['| a | a |', '|---|---|']), null);
    assert.equal(at(['| a | b |', '| x | y |']), null);
    assert.equal(at(['| a | b |', '|---|---|', '| 1 |']), null);
    assert.equal(at(['| a |']), null);
    assert.deepEqual(at(['| a |', '|:-:|']), { header: { line: 1, cells: ['a'] }, rows: [] });
  }],
  ['E270: Table: and no table follows', () => assert.deepEqual(found(null, fields('A')), ['E270'])],
  ['E271: a named column missing, an empty name, a name twice', () => {
    const t = table(...PRICES);
    assert.deepEqual(found(t, fields('Party, Guests')), ['E271']);
    assert.deepEqual(found(t, fields('Party,')), ['E271']);
    assert.deepEqual(found(t, fields('Party', null, 'Party')), ['E271']);
  }],
  ['E272: Ranges: naming no key column', () => {
    assert.deepEqual(found(table(...PRICES), fields('Party', 'People')), ['E272']);
    assert.deepEqual(checkTable(table(...PRICES), fields('Party, People', 'People, People')).findings, []);
  }],
  ['E273: an empty key cell; two rows with one key', () => {
    assert.deepEqual(found(table('| A | B |', '|---|---|', '|  | 1 |'), fields('A')), ['E273']);
    assert.deepEqual(found(table('| A | B |', '|---|---|', '| 7 | 1 |', '| 7 | 2 |'), fields('A', 'A')), ['E273']);
    assert.deepEqual(found(table('| A | B |', '|---|---|', '| 7 | 1 |', '| 007 | 2 |'), fields('A', 'A')), []);
  }],
  ['E274: no value of a range column, numbers mixed with dates, two units; an empty range cell is both', () => {
    assert.deepEqual(found(table('| A |', '|---|', '| ten |'), fields('A', 'A')), ['E274']);
    assert.deepEqual(found(table('| A |', '|---|', '| 1 |', '| 2027-01-01 |'), fields('A', 'A')), ['E274']);
    assert.deepEqual(found(table('| A |', '|---|', '| 1 kg |', '| 2 g |'), fields('A', 'A')), ['E274']);
    assert.deepEqual(found(table('| A |', '|---|', '|  |'), fields('A', 'A')), ['E273', 'E274']);
  }],
  ['E275: a combination that no row answers, with its witness', () => {
    const t = table('| Party | People | Price |', '|---|---|---|', '| club | ..9 | 10 |', '| club | 12.. | 8 |', '| else | * | 12 |');
    assert.deepEqual(found(t, fields('Party, People', 'People', 'Price')), ['E275 club, 10']);
    assert.deepEqual(found(table('| Party | People | Price |', '|---|---|---|'), fields('Party, People', 'People', 'Price')), ['E275 else, 0']);
  }],
  ['E276: a combination that two rows answer, with the two smallest lines', () => {
    const t = table('| Party | People | Price |', '|---|---|---|', '| club | ..10 | 10 |', '| club | 10.. | 8 |', '| else | * | 12 |');
    assert.deepEqual(found(t, fields('Party, People', 'People', 'Price')), ['E276 club, 10 (lines 12, 13)']);
  }],
  ['E277: more than 100,000 combinations, their number as its argument', () => {
    const rows = Array.from({ length: 400 }, (_, i) => `| a${i} | b${i} | x |`);
    assert.deepEqual(found(table('| A | B | C |', '|---|---|---|', ...rows), fields('A, B', null, 'C')), ['E277 160801']);
    // Forty key columns of two values and else each: 3^40 combinations, a number above 2^53, written exactly.
    const names = Array.from({ length: 40 }, (_, c) => `K${c}`);
    const wide = names.map((_, i) => `| ${names.map((__, c) => (c === i ? 'y' : 'x')).join(' | ')} | z |`);
    const t = table(`| ${names.join(' | ')} | D |`, `|${'---|'.repeat(41)}`, ...wide);
    assert.deepEqual(found(t, fields(names.join(', '), null, 'D')), ['E277 12157665459056928801']);
  }],
  ['a decision table that passes, a row address answered and one refused', () => {
    const t = table(...PRICES);
    const { findings, keys } = checkTable(t, fields('Party, People', 'People', 'Price'));
    assert.deepEqual(findings, []);
    assert.ok(keys);
    assert.deepEqual(keys[1], { index: 1, range: true, kind: 'number', unit: '', scale: 0 });
    const checked = { rows: t.rows, keys };
    assert.equal(answeringRow(checked, ['club', '12'])?.line, 13);
    assert.equal(answeringRow(checked, ['school', '3'])?.line, 14);
    assert.equal(answeringRow(checked, ['club', '9.5']), null);
    assert.equal(answeringRow(checked, ['club']), null);
  }],
  ['a range table of dates', () => {
    const closed = table('| Day | Rate |', '|---|---|', '| 0001-01-01..2027-06-30 | low |', '| 2027-07-01.. | high |');
    const { findings, keys } = checkTable(closed, fields('Day', 'Day', 'Rate'));
    assert.deepEqual(findings, []);
    assert.ok(keys);
    assert.equal(answeringRow({ rows: closed.rows, keys }, ['2027-07-01'])?.line, 13);
    assert.equal(answeringRow({ rows: closed.rows, keys }, ['2027-02-29']), null);
    const gap = table('| Day | Rate |', '|---|---|', '| ..2027-06-29 | low |', '| 2027-07-01.. | high |');
    assert.deepEqual(found(gap, fields('Day', 'Day', 'Rate')), ['E275 2027-06-30']);
  }],
  ['a range table of numbers with a unit', () => {
    const closed = table('| Weight | Fee |', '|---|---|', '| ..2.5 kg | 5 |', '| 2.6.. kg | 9 |');
    const { findings, keys } = checkTable(closed, fields('Weight', 'Weight', 'Fee'));
    assert.deepEqual(findings, []);
    assert.ok(keys);
    assert.deepEqual(keys[0], { index: 0, range: true, kind: 'number', unit: ' kg', scale: 1 });
    assert.equal(answeringRow({ rows: closed.rows, keys }, ['2.6 kg'])?.line, 13);
    assert.equal(answeringRow({ rows: closed.rows, keys }, ['2.55 kg']), null);
    assert.equal(answeringRow({ rows: closed.rows, keys }, ['2.6']), null);
    const gap = table('| Weight | Fee |', '|---|---|', '| ..2.4 kg | 5 |', '| 2.6.. kg | 9 |');
    assert.deepEqual(found(gap, fields('Weight', 'Weight', 'Fee')), ['E275 2.5 kg']);
  }],
  ['rangeCell: the forms of a cell of a range column', () => {
    assert.equal(rangeCell('0.5..2.5 kg')?.type, 'number');
    assert.equal(rangeCell('8.1..%')?.type, 'number');
    assert.equal(rangeCell('0001-01-01..')?.type, 'date');
    for (const cell of ['..', '5..3', '1 kg..2 lb', '2027-01-01..5', '0000-12-31', '+1', '1,5']) assert.equal(rangeCell(cell), null, cell);
  }],
  ['dates: the calendar of the format, and the value of Due:', () => {
    assert.equal(parseDate('1970-01-01'), 0n);
    assert.equal(civilFromDays(/** @type {bigint} */ (parseDate('0001-01-01'))), '0001-01-01');
    assert.equal(civilFromDays(/** @type {bigint} */ (parseDate('9999-12-31'))), '9999-12-31');
    for (const text of ['2027-02-29', '2027-13-01', '0000-01-01', '２０２７-03-01', '2027-3-01']) assert.equal(parseDate(text), null, text);
    assert.ok(dueValue('2027-03-01') && dueValue('2027-03-01  the audit') && !dueValue('2027-03-01x') && !dueValue('2027-03-01 '));
  }],
];
