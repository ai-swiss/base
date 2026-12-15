// The checked table of a passage (F: 3.4, an information file, step 4; the rows E270 to E277 of the register): the cut
// of a row, the run of lines that forms a table, the checks (b) to (e) with the decision check and its witness, and the
// one row that answers a row address. A fault is a finding; nothing here throws on what a person wrote.

import { cmpBytes } from '../order.mjs';
import { FIRST_DAY, LAST_DAY, civilFromDays, parseDate } from './dates.mjs';
import { trim } from './tool.mjs';

/** @typedef {{ line: number, cells: string[] }} Row a line of a table, its number in the file counted from 1 */
/** @typedef {{ header: Row, rows: Row[] }} Table */
/**
 * @typedef {object} Key a key column
 * @property {number} index its place among the cells
 * @property {boolean} range whether `Ranges:` names it
 * @property {'number' | 'date' | null} kind of a range column whose cells have an end; null otherwise
 * @property {string} unit the unit as written of a range column of numbers, or empty
 * @property {number} scale the largest number of digits after the full stop in an end of the column
 */
/** @typedef {{ code: string, argument: string }} Finding */
/** @typedef {{ table: string | null, ranges: string | null, decides: string | null }} Fields */
/** @typedef {{ negative: boolean, whole: string, fraction: string, unit: string }} NumberEnd */
/**
 * @typedef {{ type: 'any' } | { type: 'rest' } | { type: 'date', low: bigint | null, high: bigint | null }
 *   | { type: 'number', unit: string, scale: number, low: NumberEnd | null, high: NumberEnd | null }} RangeCell
 */
/**
 * @typedef {object} Column a key column turned into its ordered test points
 * @property {number} points the number of test points
 * @property {Uint8Array} type per row: ANY, REST or VALUE
 * @property {Int32Array} low per row of type VALUE: its first test point
 * @property {Int32Array} high per row of type VALUE: its last test point
 * @property {Uint8Array} restAnswers per test point: 1 where `else` answers it
 * @property {(point: number) => string} write the test point as the witness writes it
 */

const LIMIT_OF_COMBINATIONS = 100000;
const ANY = 0;
const REST = 1;
const VALUE = 2;
const UNIT_CHARS = 'A-Za-z%$\\xA3\\xA5\\xB0\\xB5\\u03BC\\u2030\\u20AC';
const UNIT = new RegExp(`^(?: ?[${UNIT_CHARS}]+(?:/[${UNIT_CHARS}]+)*)?$`);
const NUMBER_START = /^(-?)(\d+)(?:\.(\d+))?/;
const DELIMITER = /^:?-+:?$/;

/**
 * The cells of a table row (F: 3.4, A table), trimmed and with `\|` read as `|`; null where the line is no row.
 * @param {string} line
 * @returns {string[] | null}
 */
export function cutRow(line) {
  const t = trim(line);
  if (t.length < 2 || !t.startsWith('|') || !t.endsWith('|') || t.endsWith('\\|')) return null;
  /** @type {string[]} */
  const cells = [];
  let cell = '';
  for (const c of t.slice(1)) {
    if (c !== '|') cell += c;
    else if (cell.endsWith('\\')) cell = `${cell.slice(0, -1)}|`;
    else {
      cells.push(trim(cell));
      cell = '';
    }
  }
  return cells;
}

/**
 * The table that a run of lines forms (header, delimiter, rows), or null where one line of the run makes it no table.
 * @param {Array<{ line: number, text: string }>} lines the run: the lead stops it at a blank, inert or heading line
 * @returns {Table | null}
 */
export function tableOf(lines) {
  /** @type {Row[]} */
  const rows = [];
  for (const { line, text } of lines) {
    const cells = cutRow(text);
    if (!cells) return null;
    rows.push({ line, cells });
  }
  if (rows.length < 2) return null;
  const [header, delimiter, ...body] = rows;
  const width = header.cells.length;
  if (header.cells.includes('') || new Set(header.cells).size !== width) return null;
  if (!delimiter.cells.every((cell) => DELIMITER.test(cell))) return null;
  return rows.every((row) => row.cells.length === width) ? { header, rows: body } : null;
}

/**
 * A numeric end of a range column, `number [ unit ]`, or null.
 * @param {string} text
 * @returns {NumberEnd | null}
 */
function numberEnd(text) {
  const m = NUMBER_START.exec(text);
  const unit = m ? text.slice(m[0].length) : '';
  if (!m || !UNIT.test(unit)) return null;
  return { negative: m[1] === '-', whole: m[2], fraction: m[3] ?? '', unit };
}

/**
 * An end as a whole number of steps 10^(-scale).
 * @param {NumberEnd} end
 * @param {number} scale at least the number of digits of its fraction
 * @returns {bigint}
 */
function scaled(end, scale) {
  const magnitude = BigInt(end.whole + end.fraction.padEnd(scale, '0'));
  return end.negative ? -magnitude : magnitude;
}

/**
 * A number of steps written in canonical decimal: no leading zero, no trailing zero of the fraction, never `-0`.
 * @param {bigint} value
 * @param {number} scale
 * @returns {string}
 */
function canonical(value, scale) {
  if (value === 0n) return '0';
  const sign = value < 0n ? '-' : '';
  const digits = (value < 0n ? -value : value).toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  let fraction = digits.slice(digits.length - scale);
  while (fraction.endsWith('0')) fraction = fraction.slice(0, -1);
  return fraction === '' ? `${sign}${whole}` : `${sign}${whole}.${fraction}`;
}

/**
 * A range `a..b`, `a..` or `..b` of dates, or null where its ends are no dates.
 * @param {string} a
 * @param {string} b
 * @returns {RangeCell | null}
 */
function dateRange(a, b) {
  const low = a === '' ? null : parseDate(a);
  const high = b === '' ? null : parseDate(b);
  if ((a !== '' && low === null) || (b !== '' && high === null)) return null;
  if (low !== null && high !== null && low > high) return null;
  return { type: 'date', low, high };
}

/**
 * A range `a..` of numbers, with an optional unit after the two full stops that equals the unit of `a` if it has one.
 * @param {string} a
 * @param {string} unit
 * @returns {RangeCell | null}
 */
function openAbove(a, unit) {
  const low = numberEnd(a);
  if (!low || (unit !== '' && low.unit !== '' && low.unit !== unit)) return null;
  return { type: 'number', unit: unit === '' ? low.unit : unit, scale: low.fraction.length, low, high: null };
}

/**
 * A range of numbers: a unit may stand on each end or once on `b`, or after `a..` alone; the two units, when both
 * are written, are equal, and `a` is not above `b`.
 * @param {string} a
 * @param {string} b
 * @returns {RangeCell | null}
 */
function numberRange(a, b) {
  if (a !== '' && (b === '' || UNIT.test(b))) return openAbove(a, b);
  const high = numberEnd(b);
  if (a === '') return high ? { type: 'number', unit: high.unit, scale: high.fraction.length, low: null, high } : null;
  const low = numberEnd(a);
  if (!low || !high || (low.unit !== '' && low.unit !== high.unit)) return null;
  const scale = Math.max(low.fraction.length, high.fraction.length);
  if (scaled(low, scale) > scaled(high, scale)) return null;
  return { type: 'number', unit: high.unit, scale, low, high };
}

/**
 * A cell of a range column: `*`, `else`, a number with an optional unit, a date, or a range; null where it is none.
 * @param {string} cell
 * @returns {RangeCell | null}
 */
export function rangeCell(cell) {
  if (cell === '*') return { type: 'any' };
  if (cell === 'else') return { type: 'rest' };
  const day = parseDate(cell);
  if (day !== null) return { type: 'date', low: day, high: day };
  const single = numberEnd(cell);
  if (single) return { type: 'number', unit: single.unit, scale: single.fraction.length, low: single, high: single };
  const cut = cell.indexOf('..');
  if (cut < 0) return null;
  const a = cell.slice(0, cut);
  const b = cell.slice(cut + 2);
  if (a === '' && b === '') return null;
  return dateRange(a, b) ?? numberRange(a, b);
}

/**
 * The cell of a range column as its two ends in steps of the column's scale (or in days), null for an open end.
 * @param {RangeCell} cell
 * @param {number} scale
 * @returns {{ low: bigint | null, high: bigint | null } | null} null for `*` and `else`
 */
function ends(cell, scale) {
  if (cell.type === 'any' || cell.type === 'rest') return null;
  if (cell.type === 'date') return { low: cell.low, high: cell.high };
  return { low: cell.low ? scaled(cell.low, scale) : null, high: cell.high ? scaled(cell.high, scale) : null };
}

/**
 * The names of a field value, cut at commas and trimmed.
 * @param {string | null} value
 * @returns {string[]}
 */
const namesOf = (value) => (value === null ? [] : value.split(',').map(trim));

/**
 * The kind, unit and scale of a range column, and whether one of its cells is no value of a range column or the
 * column mixes numbers and dates or units (E274).
 * @param {Row[]} rows
 * @param {number} index
 * @returns {{ bad: boolean, kind: 'number' | 'date' | null, unit: string, scale: number }}
 */
function rangeColumnOf(rows, index) {
  const kinds = new Set();
  const units = new Set();
  let scale = 0;
  let bad = false;
  for (const row of rows) {
    const cell = rangeCell(row.cells[index]);
    if (!cell) bad = true;
    else if (cell.type === 'date' || cell.type === 'number') {
      kinds.add(cell.type);
      if (cell.type === 'number') {
        units.add(cell.unit);
        scale = Math.max(scale, cell.scale);
      }
    }
  }
  const kind = kinds.size === 1 ? /** @type {'number' | 'date'} */ ([...kinds][0]) : null;
  return { bad: bad || kinds.size > 1 || units.size > 1, kind, unit: units.size === 1 ? [...units][0] : '', scale };
}

/**
 * The checks (b) to (e) of a table, in their order; each stop ends the checks. `keys` is null where a finding stopped
 * the checks before the key columns were known to be sound.
 * @param {Table | null} table what tableOf gave for the first line after the field block, or null where there is none
 * @param {Fields} fields the values of `Table:`, `Ranges:` and `Decides:`, or null for a line that is not there
 * @returns {{ findings: Finding[], keys: Key[] | null }}
 */
export function checkTable(table, fields) {
  if (fields.table === null) throw new Error('table.mjs: checkTable is asked for a passage with no Table: line; the caller decides that');
  /** @param {string} code @param {string} [argument] @returns {Finding} */
  const finding = (code, argument = '') => ({ code, argument });
  if (!table) return { findings: [finding('E270')], keys: null };
  const columnAt = new Map(table.header.cells.map((cell, c) => [cell, c]));
  const keyNames = namesOf(fields.table);
  const named = [...keyNames, ...namesOf(fields.decides)];
  if (named.some((name) => name === '' || !columnAt.has(name)) || new Set(named).size !== named.length) {
    return { findings: [finding('E271')], keys: null };
  }
  const ranges = namesOf(fields.ranges);
  if (ranges.some((name) => !keyNames.includes(name))) return { findings: [finding('E272')], keys: null };
  const columns = keyNames.map((name) => {
    const index = /** @type {number} */ (columnAt.get(name));
    const range = ranges.includes(name);
    const column = range ? rangeColumnOf(table.rows, index) : { bad: false, kind: null, unit: '', scale: 0 };
    return { index, range, ...column };
  });
  const empty = table.rows.some((row) => columns.some((column) => row.cells[column.index] === ''));
  const bad = columns.some((column) => column.bad);
  if (empty || bad) return { findings: [...(empty ? [finding('E273')] : []), ...(bad ? [finding('E274')] : [])], keys: null };
  /** @type {Key[]} */
  const keys = columns.map(({ index, range, kind, unit, scale }) => ({ index, range, kind, unit, scale }));
  if (fields.decides === null) return { findings: twice(table.rows, keys) ? [finding('E273')] : [], keys };
  const found = decide(table.rows, keys);
  if ('over' in found) return { findings: [finding('E277', found.over)], keys };
  const findings = [];
  if (found.none !== null) findings.push(finding('E275', found.none));
  if (found.several !== null) findings.push(finding('E276', found.several));
  return { findings, keys };
}

/**
 * Whether two rows have the same key cells, character for character.
 * @param {Row[]} rows
 * @param {Key[]} keys
 * @returns {boolean}
 */
function twice(rows, keys) {
  const seen = new Set();
  for (const row of rows) {
    const cells = JSON.stringify(keys.map((key) => row.cells[key.index]));
    if (seen.has(cells)) return true;
    seen.add(cells);
  }
  return false;
}

/**
 * A value column: its written values in the byte order of their UTF-8 form, then the value that is none of them.
 * @param {Row[]} rows
 * @param {Key} key
 * @returns {Column}
 */
function valueColumn(rows, key) {
  const cells = rows.map((row) => row.cells[key.index]);
  const values = [...new Set(cells.filter((cell) => cell !== '*' && cell !== 'else'))].sort(cmpBytes);
  const at = new Map(values.map((value, p) => [value, p]));
  const points = values.length + 1;
  const type = new Uint8Array(rows.length);
  const low = new Int32Array(rows.length);
  const restAnswers = new Uint8Array(points);
  restAnswers[points - 1] = 1;
  cells.forEach((cell, r) => {
    if (cell === '*') type[r] = ANY;
    else if (cell === 'else') type[r] = REST;
    else {
      type[r] = VALUE;
      low[r] = /** @type {number} */ (at.get(cell));
    }
  });
  return { points, type, low, high: low, restAnswers, write: (p) => (p < values.length ? values[p] : 'else') };
}

/**
 * The test points of a range column: for each end e, e - step, e and e + step (for dates, only the days of the
 * format); the number 0 alone where no cell has an end.
 * @param {Array<{ low: bigint | null, high: bigint | null } | null>} cells
 * @param {boolean} dates
 * @returns {bigint[]}
 */
function testPoints(cells, dates) {
  const all = new Set();
  const endsOf = cells.flatMap((cell) => (cell ? [cell.low, cell.high] : [])).filter((end) => end !== null);
  for (const end of endsOf) {
    for (const p of [end - 1n, end, end + 1n]) if (!dates || (p >= FIRST_DAY && p <= LAST_DAY)) all.add(p);
  }
  return all.size > 0 ? [...all].sort((a, b) => Number(a - b)) : [0n];
}

/**
 * The first index of a sorted list whose element is not below `value` (`after`: above it).
 * @param {bigint[]} sorted
 * @param {bigint} value
 * @param {boolean} after
 * @returns {number}
 */
function bound(sorted, value, after) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < value || (after && sorted[mid] === value)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * A range column: each row's run of test points, and the points that `else` answers (those no value cell answers).
 * @param {Row[]} rows
 * @param {Key} key
 * @returns {Column}
 */
function rangeColumn(rows, key) {
  const dates = key.kind === 'date';
  const cells = rows.map((row) => ends(/** @type {RangeCell} */ (rangeCell(row.cells[key.index])), key.scale));
  const sorted = testPoints(cells, dates);
  const points = sorted.length;
  const type = new Uint8Array(rows.length);
  const low = new Int32Array(rows.length);
  const high = new Int32Array(rows.length);
  const covered = new Int32Array(points + 1);
  cells.forEach((cell, r) => {
    const raw = rows[r].cells[key.index];
    if (cell === null) {
      type[r] = raw === '*' ? ANY : REST;
      return;
    }
    type[r] = VALUE;
    low[r] = cell.low === null ? 0 : bound(sorted, cell.low, false);
    high[r] = cell.high === null ? points - 1 : bound(sorted, cell.high, true) - 1;
    covered[low[r]]++;
    covered[high[r] + 1]--;
  });
  const restAnswers = new Uint8Array(points);
  for (let p = 0, depth = 0; p < points; p++) {
    depth += covered[p];
    restAnswers[p] = depth === 0 ? 1 : 0;
  }
  const write = (/** @type {number} */ p) => (dates ? civilFromDays(sorted[p]) : `${canonical(sorted[p], key.scale)}${key.unit}`);
  return { points, type, low, high, restAnswers, write };
}

/**
 * @typedef {object} Search the walk of the combinations in their order
 * @property {Row[]} rows
 * @property {Column[]} cols
 * @property {number[]} combination the test point of each column, the combination being looked at
 * @property {string | null} none the smallest combination that no row answers, written
 * @property {string | null} several the smallest combination that two rows answer, written, with their lines
 */

/**
 * The decision check (step 4 (e) and the witness of a decision table): the number of combinations, in decimal digits,
 * where there are more than 100,000 (E277); otherwise the witness of E275 and of E276, each null where there is none.
 * @param {Row[]} rows
 * @param {Key[]} keys
 * @returns {{ over: string } | { none: string | null, several: string | null }}
 */
function decide(rows, keys) {
  const cols = keys.map((key) => (key.range ? rangeColumn(rows, key) : valueColumn(rows, key)));
  const combinations = cols.reduce((n, col) => n * BigInt(col.points), 1n);
  if (combinations > BigInt(LIMIT_OF_COMBINATIONS)) return { over: String(combinations) };
  /** @type {Search} */
  const search = { rows, cols, combination: new Array(cols.length).fill(0), none: null, several: null };
  walk(search, 0, rows.map((_, r) => r));
  return { none: search.none, several: search.several };
}

/** @param {Search} s @returns {string} */
const written = (s) => s.cols.map((col, i) => col.write(s.combination[i])).join(', ');

/** @param {Search} s @returns {boolean} */
const done = (s) => s.none !== null && s.several !== null;

/**
 * The rows that answer each test point of a column with a value cell, and the rows of `*` and of `else`.
 * @param {Column} col
 * @param {number[]} candidates
 * @returns {{ answered: number[][], any: number[], rest: number[] }}
 */
function perPoint(col, candidates) {
  /** @type {number[][]} */
  const answered = Array.from({ length: col.points }, () => []);
  const any = candidates.filter((r) => col.type[r] === ANY);
  const rest = candidates.filter((r) => col.type[r] === REST);
  for (const r of candidates) {
    if (col.type[r] !== VALUE) continue;
    for (let p = col.low[r]; p <= col.high[r]; p++) answered[p].push(r);
  }
  return { answered, any, rest };
}

/**
 * The combinations from column c on, among the rows that answer the test points chosen before c.
 * @param {Search} s
 * @param {number} c
 * @param {number[]} candidates rows, in ascending order
 */
function walk(s, c, candidates) {
  const col = s.cols[c];
  if (c === s.cols.length - 1) {
    lastColumn(s, col, candidates);
    return;
  }
  const { answered, any, rest } = perPoint(col, candidates);
  for (let p = 0; p < col.points && !done(s); p++) {
    s.combination[c] = p;
    const lists = [answered[p], any, col.restAnswers[p] ? rest : []].filter((list) => list.length > 0);
    if (lists.length > 0) walk(s, c + 1, lists.length === 1 ? lists[0] : lists.flat().sort((a, b) => a - b));
    else if (s.none === null) {
      s.combination.fill(0, c + 1);
      s.none = written(s);
    }
  }
}

/**
 * For each test point of a column, the two smallest value rows that answer it; a point is closed once it has two,
 * so that each row's run skips the closed points and the work grows with the rows and the points, not their product.
 * @param {Column} col
 * @param {number[]} values rows of type VALUE, in ascending order
 * @returns {{ first: Int32Array, second: Int32Array }}
 */
function twoPerPoint(col, values) {
  const n = col.points;
  const first = new Int32Array(n).fill(-1);
  const second = new Int32Array(n).fill(-1);
  const next = new Int32Array(n + 1).map((_, p) => p);
  /** @param {number} p @returns {number} the first point at or after p that is not closed */
  const open = (p) => {
    let q = p;
    while (next[q] !== q) {
      next[q] = next[next[q]];
      q = next[q];
    }
    return q;
  };
  for (const r of values) {
    for (let p = open(col.low[r]); p <= col.high[r]; p = open(p + 1)) {
      if (first[p] < 0) first[p] = r;
      else {
        second[p] = r;
        next[p] = p + 1;
      }
    }
  }
  return { first, second };
}

/**
 * The last column: each of its test points completes a combination.
 * @param {Search} s
 * @param {Column} col
 * @param {number[]} candidates
 */
function lastColumn(s, col, candidates) {
  const any = candidates.filter((r) => col.type[r] === ANY).slice(0, 2);
  const rest = candidates.filter((r) => col.type[r] === REST).slice(0, 2);
  const { first, second } = twoPerPoint(col, candidates.filter((r) => col.type[r] === VALUE));
  const last = s.cols.length - 1;
  for (let p = 0; p < col.points && !done(s); p++) {
    const answering = [first[p], second[p], ...any, ...(col.restAnswers[p] ? rest : [])].filter((r) => r >= 0).sort((a, b) => a - b);
    s.combination[last] = p;
    if (answering.length === 0 && s.none === null) s.none = written(s);
    if (answering.length > 1 && s.several === null) {
      s.several = `${written(s)} (lines ${s.rows[answering[0]].line}, ${s.rows[answering[1]].line})`;
    }
  }
}

/**
 * The test point that a value of a row address gives in a range column, or null where it gives none (E306).
 * @param {Key} key
 * @param {string} value
 * @returns {{ at: bigint, scale: number } | null}
 */
function addressPoint(key, value) {
  const number = numberEnd(value);
  const day = number === null ? parseDate(value) : null;
  if (key.kind === 'date') return day === null ? null : { at: day, scale: 0 };
  if (key.kind === 'number') {
    if (number === null || number.unit !== key.unit || number.fraction.length > key.scale) return null;
    return { at: scaled(number, key.scale), scale: key.scale };
  }
  if (day !== null) return { at: day, scale: 0 };
  return number === null ? null : { at: scaled(number, number.fraction.length), scale: number.fraction.length };
}

/**
 * Per row, whether its cell in a key column answers a value: true or false, or `any` for `*` and `rest` for `else`.
 * @param {Row[]} rows
 * @param {Key} key
 * @param {string} value
 * @returns {Array<boolean | 'any' | 'rest'> | null} null where the value is no value of the column
 */
function keyAnswers(rows, key, value) {
  /** @param {string} cell @returns {'any' | 'rest' | null} */
  const special = (cell) => {
    if (cell === '*') return 'any';
    return cell === 'else' ? 'rest' : null;
  };
  const cells = rows.map((row) => row.cells[key.index]);
  if (!key.range) return cells.map((cell) => special(cell) ?? cell === value);
  const point = addressPoint(key, value);
  if (point === null) return null;
  return cells.map((cell) => {
    const span = ends(/** @type {RangeCell} */ (rangeCell(cell)), point.scale);
    if (span === null) return /** @type {'any' | 'rest'} */ (special(cell));
    return (span.low === null || span.low <= point.at) && (span.high === null || point.at <= span.high);
  });
}

/**
 * The one row that answers the values of a row address (one value per key column, in the order of `Table:`), or
 * null where none or several do, or a value is no value of its column (E306).
 * @param {{ rows: Row[], keys: Key[] }} table a table that checkTable passed, with its key columns
 * @param {string[]} values
 * @returns {Row | null}
 */
export function answeringRow(table, values) {
  if (values.length !== table.keys.length) return null;
  const tests = [];
  for (let k = 0; k < values.length; k++) {
    const answers = keyAnswers(table.rows, table.keys[k], values[k]);
    if (answers === null) return null;
    tests.push({ answers, rest: !answers.includes(true) });
  }
  /** @type {Row | null} */
  let found = null;
  for (let r = 0; r < table.rows.length; r++) {
    if (!tests.every((t) => t.answers[r] === true || t.answers[r] === 'any' || (t.answers[r] === 'rest' && t.rest))) continue;
    if (found !== null) return null;
    found = table.rows[r];
  }
  return found;
}
