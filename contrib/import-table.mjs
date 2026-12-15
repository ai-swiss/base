#!/usr/bin/env node
// Lossless CSV / pasted-cells -> BASE 2.0 `Table:` converter without any language model (X317).
// Computes exact decimal column sums (BigInt fixed-point, zero floating point) and SHA-256 per-column digests so
// the person can verify equality against their spreadsheet before saying yes. Passes the resulting `Table:` document
// through `base change --put <file>` (saving a keepable waiting file under `.proposed/`, never writing without yes).
//
//   node contrib/import-table.mjs [-C <folder>] --input <file|-> --file <target.md> --title <title>
//                                 --keys <c1,c2> [--ranges <cols>] [--decides <cols>] [--delimiter <,|tab|;>]
//                                 [--decimal-comma] [--base <path>] [--json]
//
// A column is summed with the decimal point; in a semicolon file, a column whose cells read only with a decimal comma
// is summed with the comma, the convention of the spreadsheets that write `;`. Elsewhere such a column is not summed
// and is named, since `1,100` may be a thousand: `--decimal-comma` reads every column with the comma.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { fail, readWords, runMain } from "./lib/cli.mjs";
import { DEFAULT_BASE, runBase } from "./lib/program.mjs";

const MODULE_NAME = "import-table";
// The number at the start of a cell, by its decimal mark: the digits, the fraction and an exponent.
const NUM_PREFIX_RE = {
  ".": /^([+-]?)(?:(\d+)(?:\.(\d+))?|\.(\d+))(?:[eE]([+-]?\d+))?/,
  ",": /^([+-]?)(?:(\d+)(?:,(\d+))?|,(\d+))(?:[eE]([+-]?\d+))?/,
};
// A title is one heading line: a control character (a line feed above all) would add lines to the document.
function hasControlChar(/** @type {string} */ s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c <= 0x1f || c === 0x7f) return true;
  }
  return false;
}
const UNIT_TAIL_RE = /^(?:[ \t]*[A-Za-z%€£¥$°µμ][^\s|]*)?$/;
const MAX_SCI_EXP = 1000;
const DELIMITER_CELL_RE = /^:?-+:?$/;

/** Strip an optional UTF-8 BOM and normalize CRLF/CR to LF. @param {string} text */
function normalizeText(text) {
  const noBom = text.startsWith("\uFEFF") ? text.slice(1) : text;
  return noBom.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/** Count unquoted delimiter occurrences in the first line so quoted commas never hide a semicolon CSV. @param {string} firstLine */
function detectDelimiter(firstLine) {
  let inQuotes = false;
  let tabs = 0;
  let commas = 0;
  let semis = 0;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (inQuotes) {
      if (ch === '"' && firstLine[i + 1] === '"') i++;
      else if (ch === '"') inQuotes = false;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === "\t") {
      tabs++;
    } else if (ch === ",") {
      commas++;
    } else if (ch === ";") {
      semis++;
    }
  }
  if (tabs > 0) return "\t";
  if (commas === 0 && semis > 0) return ";";
  return ",";
}

/** Advance the RFC 4180 scanner by one character at `index`, returning the next index. */
function stepRecord(/** @type {any} */ st, /** @type {string} */ text, /** @type {number} */ i, /** @type {string} */ delim) {
  const ch = text[i];
  if (st.inQuotes) {
    if (ch === '"' && text[i + 1] === '"') { st.cell += '"'; return i + 2; }
    if (ch === '"') { st.inQuotes = false; st.afterQuote = true; return i + 1; }
    st.cell += ch;
    return i + 1;
  }
  if (st.afterQuote) {
    if (ch === delim) { st.row.push(st.cell); st.cell = ""; st.afterQuote = false; return i + 1; }
    if (ch === "\n") { st.row.push(st.cell); st.records.push(st.row); st.row = []; st.cell = ""; st.afterQuote = false; return i + 1; }
    throw new Error("unexpected character after closing quote");
  }
  if (ch === '"' && st.cell === "") { st.inQuotes = true; return i + 1; }
  if (ch === delim) { st.row.push(st.cell); st.cell = ""; return i + 1; }
  if (ch === "\n") { st.row.push(st.cell); st.records.push(st.row); st.row = []; st.cell = ""; return i + 1; }
  st.cell += ch;
  return i + 1;
}

/**
 * Scan RFC 4180 records with delimiter `delim`, rejecting unclosed quotes and characters after a closing quote.
 * @param {string} text @param {string} delim
 * @returns {string[][]}
 */
function scanRecords(text, delim) {
  const st = { records: /** @type {string[][]} */ ([]), row: /** @type {string[]} */ ([]), cell: "", inQuotes: false, afterQuote: false };
  for (let i = 0; i < text.length; ) i = stepRecord(st, text, i, delim);
  if (st.inQuotes) throw new Error("unclosed quote in tabular input");
  if (st.cell !== "" || st.row.length > 0 || st.afterQuote) { st.row.push(st.cell); st.records.push(st.row); }
  return st.records;
}

/** Parse one RFC 4180 delimited table into `{ headers, rows, delimiter }`. @param {string} raw @param {{ delimiter?: string }} [opts] */
export function parseTabular(raw, opts = {}) {
  const text = normalizeText(raw);
  const firstNl = text.indexOf("\n");
  const firstLine = firstNl === -1 ? text : text.slice(0, firstNl);
  const delim = opts.delimiter ?? detectDelimiter(firstLine);
  const nonEmpty = scanRecords(text, delim).filter((r) => !(r.length === 1 && r[0] === ""));
  if (nonEmpty.length < 2) throw new Error("tabular input needs a header row and at least one data row");
  const headers = nonEmpty[0];
  const rows = nonEmpty.slice(1);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length !== headers.length) {
      throw new Error(`row ${i + 2} has ${rows[i].length} cells, expected ${headers.length}`);
    }
  }
  return { headers, rows, delimiter: delim };
}

/**
 * Parse one decimal cell (with optional scientific notation and optional tight/spaced unit) into exact BigInt parts.
 * @param {string} raw @param {"." | ","} mark the decimal mark of the column
 * @returns {{ sign: bigint, digits: bigint, scale: number, unit: string } | null}
 */
function parseDecimalCell(raw, mark) {
  const s = raw.trim();
  const m = NUM_PREFIX_RE[mark].exec(s);
  if (!m) return null;
  const unit = s.slice(m[0].length);
  if (!UNIT_TAIL_RE.test(unit)) return null;
  const sign = m[1] === "-" ? -1n : 1n;
  const intPart = m[2] ?? "0";
  const fracPart = m[3] ?? m[4] ?? "";
  const exp = m[5] ? Number.parseInt(m[5], 10) : 0;
  if (!Number.isFinite(exp) || Math.abs(exp) > MAX_SCI_EXP) return null;
  const rawDigits = `${intPart}${fracPart}`;
  const rawScale = fracPart.length - exp;
  const digits = rawScale < 0 ? BigInt(rawDigits) * (10n ** BigInt(-rawScale)) : BigInt(rawDigits);
  const scale = rawScale < 0 ? 0 : rawScale;
  return { sign, digits, scale, unit };
}

/**
 * Exact decimal sum over a list of cell strings using BigInt scaled arithmetic (zero floating point).
 * Treats a trailing `-` cell (an `else` fallback row) as empty when at least one numeric cell precedes it.
 * Returns the formatted exact sum (preserving common unit formatting and the decimal mark), or null if the column is
 * not numeric with that mark.
 * @param {string[]} cells @param {"." | ","} [mark]
 */
export function exactDecimalSum(cells, mark = ".") {
  const effective = cells.length > 1 && cells[cells.length - 1].trim() === "-" ? cells.slice(0, -1) : cells;
  if (effective.length === 0) return null;
  /** @type {Array<{ sign: bigint, digits: bigint, scale: number, unit: string }>} */
  const parsed = [];
  let maxScale = 0;
  /** @type {string | undefined} */
  let commonUnit = undefined;
  for (const raw of effective) {
    const p = parseDecimalCell(raw, mark);
    if (!p) return null;
    if (commonUnit === undefined) commonUnit = p.unit;
    else if (commonUnit !== p.unit) return null;
    if (p.scale > maxScale) maxScale = p.scale;
    parsed.push(p);
  }
  let total = 0n;
  for (const p of parsed) {
    total += p.sign * p.digits * (10n ** BigInt(maxScale - p.scale));
  }
  const neg = total < 0n;
  const digits = (neg ? -total : total).toString().padStart(maxScale + 1, "0");
  const formatted = maxScale === 0 ? digits : `${digits.slice(0, digits.length - maxScale)}${mark}${digits.slice(digits.length - maxScale)}`;
  return `${neg ? "-" : ""}${formatted}${commonUnit ?? ""}`;
}

/**
 * The sum of one column and its decimal mark, or why a column that reads as numbers with a decimal comma is not summed.
 * `comma` is `"yes"` (`--decimal-comma`: the comma only), `"semicolon"` (a `;` file: the point, else the comma) or
 * `"no"` (the point only).
 * @param {string[]} vals @param {"yes" | "semicolon" | "no"} comma
 * @returns {{ decimalSum: string | null, decimalMark: "." | "," | null, unsummed: "decimal-comma" | null }}
 */
function columnSum(vals, comma) {
  const marks = /** @type {const} */ ({ yes: [","], semicolon: [".", ","], no: ["."] })[comma];
  for (const mark of marks) {
    const sum = exactDecimalSum(vals, mark);
    if (sum !== null) return { decimalSum: sum, decimalMark: mark, unsummed: null };
  }
  const commaOnly = comma === "no" && exactDecimalSum(vals, ",") !== null;
  return { decimalSum: null, decimalMark: null, unsummed: commaOnly ? "decimal-comma" : null };
}

/**
 * Compute per-column exact decimal sum (when numeric) and exact SHA-256 byte checksum (for every column).
 * @param {string[]} headers @param {string[][]} rows @param {{ comma?: "yes" | "semicolon" | "no" }} [opts]
 */
export function columnChecksums(headers, rows, { comma = "no" } = {}) {
  return headers.map((column, colIdx) => {
    const vals = rows.map((r) => r[colIdx]);
    const h = createHash("sha256");
    for (const v of vals) h.update(`${Buffer.byteLength(v, "utf8")}:${v}\n`, "utf8");
    return {
      column,
      rows: vals.length,
      ...columnSum(vals, comma),
      sha256: `sha256:${h.digest("hex")}`,
    };
  });
}

/**
 * Refuse a title that would add lines to the document and a column word that names no column of the input: either
 * would be written as it was typed, unchecked, where every cell is checked.
 * @param {{ title: string, keys: string[], ranges: string[], decides: string[] }} opts @param {string[]} headers
 */
function checkTableWords({ title, keys, ranges, decides }, headers) {
  if (title.trim() === "" || hasControlChar(title)) fail(2, "usage", "--title is one line of text, with no control character");
  if (keys.length === 0) fail(2, "usage", "--keys names at least one column");
  for (const [word, names] of /** @type {const} */ ([["--keys", keys], ["--ranges", ranges], ["--decides", decides]])) {
    for (const name of names) {
      if (!headers.includes(name)) fail(2, "usage", `${word} ${name} names no column of the input (${headers.join(", ")})`);
    }
  }
}

/** Escape `|` as `\|` strictly matching BASE 2.0 `cutRow` (which never unescapes `\\`). @param {string} s */
const escapeCell = (s) => s.replace(/\|/g, "\\|");

/** Refuse cells that cannot survive byte-for-byte through BASE 2.0 `cutRow`/`tableOf`. @param {string} val @param {string} rowLabel @param {string} colLabel */
function assertRoundTrippableCell(val, rowLabel, colLabel) {
  if (/[\r\n]/.test(val)) {
    throw new Error(`${rowLabel}, column "${colLabel}": embedded newline cannot survive in a BASE Markdown table`);
  }
  if (val !== val.trim()) {
    throw new Error(`${rowLabel}, column "${colLabel}": leading or trailing whitespace cannot survive in a BASE Markdown table`);
  }
}

/** Split one Markdown table row using the exact semantics of BASE 2.0 `src/core/m/table.mjs:cutRow`. @param {string} line */
function cutBaseRow(line) {
  const t = line.trim();
  if (t.length < 2 || !t.startsWith("|") || !t.endsWith("|") || t.endsWith("\\|")) return null;
  /** @type {string[]} */
  const cells = [];
  let cell = "";
  for (const c of t.slice(1)) {
    if (c !== "|") cell += c;
    else if (cell.endsWith("\\")) cell = `${cell.slice(0, -1)}|`;
    else {
      cells.push(cell.trim());
      cell = "";
    }
  }
  return cells;
}

/** Parse a BASE 2.0 `Table:` Markdown block using the exact rules of `tableOf`/`cutRow`. @param {string} markdown */
export function parseBaseTable(markdown) {
  const tableLines = normalizeText(markdown).split("\n").filter((l) => l.trim().startsWith("|"));
  if (tableLines.length < 3) throw new Error("no Markdown table found");
  const parsedRows = tableLines.map((l) => cutBaseRow(l));
  if (parsedRows.some((r) => r === null)) throw new Error("invalid Markdown table row");
  const clean = /** @type {string[][]} */ (parsedRows);
  const [headers, delimiter, ...rows] = clean;
  if (headers.includes("") || new Set(headers).size !== headers.length) throw new Error("empty or duplicate header cell");
  if (!delimiter.every((c) => DELIMITER_CELL_RE.test(c))) throw new Error("invalid table delimiter row");
  if (clean.some((r) => r.length !== headers.length)) throw new Error("inconsistent table row width");
  return { headers, rows };
}

/** Verify that every header and data cell survives rendering and `parseBaseTable` byte-for-byte. @param {string[]} headers @param {string[][]} rows @param {string} rendered */
function verifyRoundTrip(headers, rows, rendered) {
  const back = parseBaseTable(rendered);
  for (let c = 0; c < headers.length; c++) {
    if (back.headers[c] !== headers[c]) {
      throw new Error(`row 1, column "${headers[c]}": header did not survive Markdown round-trip`);
    }
  }
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < headers.length; c++) {
      if (back.rows[r]?.[c] !== rows[r][c]) {
        throw new Error(`row ${r + 2}, column "${headers[c]}": cell did not survive Markdown round-trip`);
      }
    }
  }
}

/** Render a BASE 2.0 `Table:` Markdown section from headers and rows, refusing any non-round-trippable cell.
 * @param {string[]} headers @param {string[][]} rows
 * @param {{ title: string, keys: string[], ranges?: string[], decides?: string[], heading?: string }} opts
 */
export function renderBaseTable(headers, rows, { title, keys, ranges = [], decides = [], heading = "##" }) {
  if (headers.includes("") || new Set(headers).size !== headers.length) {
    throw new Error("row 1: headers must be non-empty and unique");
  }
  headers.forEach((h, idx) => assertRoundTrippableCell(h, "row 1", h || `#${idx + 1}`));
  rows.forEach((r, rIdx) => r.forEach((v, cIdx) => assertRoundTrippableCell(v, `row ${rIdx + 2}`, headers[cIdx])));
  const lines = [`${heading} ${title}`, `Table: ${keys.join(", ")}`];
  if (ranges.length > 0) lines.push(`Ranges: ${ranges.join(", ")}`);
  if (decides.length > 0) lines.push(`Decides: ${decides.join(", ")}`);
  lines.push("");
  lines.push(`| ${headers.map(escapeCell).join(" | ")} |`);
  lines.push(`| ${headers.map(() => "---").join(" | ")} |`);
  for (const r of rows) lines.push(`| ${r.map(escapeCell).join(" | ")} |`);
  lines.push("");
  const rendered = lines.join("\n");
  verifyRoundTrip(headers, rows, rendered);
  return rendered;
}

/** @param {string | undefined} v */
function splitCsvFlag(v) {
  if (!v) return [];
  return v.split(",").map((s) => s.trim()).filter(Boolean);
}

/** @param {string[]} argv */
function parseArgs(argv) {
  const w = /** @type {Record<string, any>} */ (readWords(argv, {
    "-C": "value", "--input": "value", "--file": "value", "--title": "value",
    "--keys": "value", "--ranges": "value", "--decides": "value", "--delimiter": "value",
    "--base": "value", "--json": "switch", "--decimal-comma": "switch",
  }));
  if (!w["--input"]) fail(2, "usage", "--input <file|-> is required");
  if (!w["--title"]) fail(2, "usage", "--title <title> is required");
  if (!w["--keys"]) fail(2, "usage", "--keys <col1,col2> is required");
  if (w["-C"] && !w["--file"]) fail(2, "usage", "--file <target.md> is required with -C");
  let delimiter;
  if (w["--delimiter"] !== undefined) {
    if (w["--delimiter"] === "tab") delimiter = "\t";
    else if (w["--delimiter"] === "," || w["--delimiter"] === ";") delimiter = w["--delimiter"];
    else fail(2, "usage", "--delimiter must be ',', ';' or 'tab'");
  }
  return {
    folder: w["-C"] ? resolve(w["-C"]) : null,
    input: w["--input"],
    file: w["--file"] ?? null,
    title: w["--title"],
    keys: splitCsvFlag(w["--keys"]),
    ranges: splitCsvFlag(w["--ranges"]),
    decides: splitCsvFlag(w["--decides"]),
    delimiter,
    decimalComma: Boolean(w["--decimal-comma"]),
    base: w["--base"] ?? null,
    json: Boolean(w["--json"]),
  };
}

/** Preview the rendered document through `base change --put <file>` (creates `.proposed/<file>.txt`). @param {any} opts @param {string} doc */
function previewViaBase(opts, doc) {
  if (!opts.folder) return null;
  const r = runBase(opts.base ?? DEFAULT_BASE, opts.folder, [...(opts.json ? ["--json"] : []), "change", "--put", opts.file], /** @type {any} */ ({ input: doc }));
  if (r.error) fail(3, "base", r.error.message);
  if (r.status !== 0 && r.status !== 1) fail(3, "base", r.stderr.trim() || `exit ${r.status}`);
  return r.stdout;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  let raw = "";
  try {
    raw = opts.input === "-" ? readFileSync(0, "utf8") : readFileSync(resolve(opts.input), "utf8");
  } catch (err) {
    fail(3, "input", `cannot read ${opts.input}: ${/** @type {Error} */ (err).message}`);
  }
  /** @type {{ headers: string[], rows: string[][], delimiter: string }} */
  let parsed = { headers: [], rows: [], delimiter: "," };
  try {
    parsed = parseTabular(raw, { delimiter: opts.delimiter });
  } catch (err) {
    fail(2, "input", /** @type {Error} */ (err).message);
  }
  checkTableWords(opts, parsed.headers);
  let block = "";
  try {
    block = renderBaseTable(parsed.headers, parsed.rows, { ...opts, heading: "#" });
  } catch (err) {
    fail(2, "input", /** @type {Error} */ (err).message);
  }
  /** @type {"yes" | "no" | "semicolon"} */
  /** @type {'yes' | 'no' | 'semicolon'} */
  let comma = "no";
  if (opts.decimalComma) comma = "yes";
  else if (parsed.delimiter === ";") comma = "semicolon";
  const checksums = columnChecksums(parsed.headers, parsed.rows, { comma });
  const changeOut = previewViaBase(opts, block);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ rows: parsed.rows.length, columns: checksums, table: block, change: changeOut ? JSON.parse(changeOut) : null })}\n`);
    return;
  }
  process.stdout.write(`rows: ${parsed.rows.length}\n`);
  for (const c of checksums) {
    let sumPart = "";
    if (c.decimalSum !== null) sumPart = `sum=${c.decimalSum}, `;
    else if (c.unsummed === "decimal-comma") sumPart = "not summed: its cells read only with a decimal comma (--decimal-comma reads them so), ";
    process.stdout.write(`column ${c.column}: ${sumPart}${c.sha256}\n`);
  }
  process.stdout.write(changeOut ?? `\n${block}`);
}

runMain(import.meta.url, MODULE_NAME, main);
