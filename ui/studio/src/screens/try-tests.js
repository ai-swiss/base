// The answer of `test` (`Run declared examples`, `Test finder`, `Play a request`): the counts said in sentences,
// every list drawn as a table with its headings and verdicts in the interface language, the other members named
// the same way. The answer of the program stays whole in the program's raw answer.

import { el, formatCellValue, inEnglish } from "../dom.js";
import { t, hasMessage, getCurrentLang } from "../messages.js";
import { shownTitle } from "../titles.js";
import { partsSentence } from "./runs-format.js";

const TEST_COUNTS = ["tool_examples", "passed", "failed", "not_executed", "finding_examples", "hold", "lack", "finding_not_executed"];
const TEST_VERDICT_COLUMNS = new Set(["verdict", "reported", "fits", "what"]);
const TEST_REASONS = new Set(["connector", "effect", "no interpreter"]);
const TEST_BPS = new Set(["pass_at_1_bps", "pass_all_k_bps", "pass_any_k_bps", "need_recall_bps", "need_precision_bps"]);

// The words of the family S.try.test.* for a name of the program; a name the register lacks is shown as it is,
// followed in another language by the words that say it is English (as the Folder says it), never as an empty cell.
// `testWord` gives them as one string, for an attribute; `testWordNode` as what an element shows, the name of the
// program marked as English.
const wordKey = (/** @type {string} */ prefix, /** @type {unknown} */ name) => prefix + String(name).replace(/ /g, "_");
const asSaid = (/** @type {unknown} */ name) => String(name).replace(/_/g, " ");

/** @param {string} prefix @param {unknown} name */
export function testWord(prefix, name) {
  if (hasMessage(wordKey(prefix, name))) return t(wordKey(prefix, name));
  return getCurrentLang() === "en" ? asSaid(name) : asSaid(name) + " " + t("S.chrome.in_english");
}

/** @param {string} prefix @param {unknown} name */
function testWordNode(prefix, name) {
  if (hasMessage(wordKey(prefix, name)) || getCurrentLang() === "en") return testWord(prefix, name);
  return [inEnglish(asSaid(name)), " " + t("S.chrome.in_english")];
}

// A verdict with a mark beside its word, so that a passed example, a failed one and one that did not run are told
// apart at a glance; the word stays, the mark is decoration.
const VERDICT_MARKS = { passed: ["\u2713", "ok"], holds: ["\u2713", "ok"], failed: ["\u2717", "bad"], lacks: ["\u2717", "bad"], error: ["\u2717", "bad"], "not executed": ["\u00b7", "none"], skipped: ["\u00b7", "none"] };

function verdictCell(value) {
  const mark = VERDICT_MARKS[value];
  if (!mark) return testWordNode("S.try.test.verdict.", value);
  return el("span", { class: "verdict verdict-" + mark[1] }, el("span", { class: "verdict-mark", "aria-hidden": "true" }, mark[0]), " ", testWordNode("S.try.test.verdict.", value));
}

// An example and a way of working are named in words, the title or the sentence, with the address in small type
// below it, so that two examples with the same title stay apart. `none` stays the word for nothing.
// The class `named-cell` gives the cell the width of a short line, which its table keeps in a narrow window by
// scrolling inside its box.
function namedCell(name, address) {
  if (!name || name === address) return el("span", { class: "named-cell mono" }, address);
  return el("span", { class: "named-cell" }, name, el("br"), el("span", { class: "mono muted card-address" }, address));
}

function exampleName(address, app, sentences) {
  const open = address.indexOf("[");
  const tool = open > 0 && address.endsWith("]") ? address.slice(0, open) : null;
  const sentence = sentences && typeof sentences[address] === "string" ? sentences[address] : null;
  if (tool === null) return sentence || "";
  const values = sentence || address.slice(open + 1, -1).split(",").join(", ");
  const title = shownTitle({ address: tool }, app.titles);
  return title && title !== tool ? title + " (" + values + ")" : values;
}

function testCell(column, value, row, columns, app, sentences) {
  if (value === null || value === undefined || value === "") return "-";
  if (column === "example" && typeof value === "string" && app) return namedCell(exampleName(value, app, sentences), value);
  if (column === "verdict" && typeof value === "string") return verdictCell(value);
  if (TEST_VERDICT_COLUMNS.has(column) && typeof value === "string") return testWordNode("S.try.test.verdict.", value);
  if (column === "output" && typeof value === "string" && TEST_REASONS.has(value)) {
    const verdict = row[columns.indexOf("verdict")];
    if (verdict === "not executed") return testWordNode("S.try.test.reason.", value);
  }
  if ((column === "expected" || column === "returned" || column === "opened") && value === "none") return t("S.try.test.value.none");
  if ((column === "expected" || column === "returned" || column === "opened" || column === "way_of_working") && typeof value === "string" && app) {
    return namedCell(shownTitle({ address: value }, app.titles), value);
  }
  return formatCellValue(value);
}

// The columns of a table of a result as the page shows them: the first, what is judged, then the column that judges
// it (`verdict`, `reported`, `fits`, `what`), then the others in the order of the program. The verdict stays next
// to its example, on screen in a narrow window, where the other columns would push it out of the frame. Returns
// the indexes of `cols` in that order; the raw answer of the program keeps its own order.
export function columnOrder(cols) {
  const order = cols.map((_, i) => i);
  const judge = order.filter((i) => i > 0 && TEST_VERDICT_COLUMNS.has(cols[i]));
  if (cols.length === 0 || TEST_VERDICT_COLUMNS.has(cols[0])) return order;
  return [0, ...judge, ...order.filter((i) => i > 0 && !judge.includes(i))];
}

function countSentences(res) {
  const out = [];
  if (typeof res.tool_examples === "number" && res.tool_examples > 0) {
    out.push(el("p", {}, partsSentence("S.try.test.tools_summary", res.tool_examples, [["S.try.test.part.passed", res.passed], ["S.try.test.part.failed", res.failed], ["S.try.test.part.not_executed", res.not_executed]])));
  }
  if (typeof res.finding_examples === "number" && res.finding_examples > 0) {
    const none = res.finding_examples > 0 && res.finding_not_executed === res.finding_examples;
    out.push(
      el(
        "p",
        {},
        none
          ? t("S.try.test.finding_not_run", { n: res.finding_examples })
          : partsSentence("S.try.test.finding_summary", res.finding_examples, [["S.try.test.part.hold", res.hold], ["S.try.test.part.lack", res.lack], ["S.try.test.part.not_executed", res.finding_not_executed]])
      )
    );
  }
  return out;
}

// The rows of a list with those that did not run after the others, each group in the order of the program.
export function runRowsFirst(rows, cols) {
  const v = cols.indexOf("verdict");
  const idle = (row) => (Array.isArray(row) ? v >= 0 && row[v] === "not executed" : Boolean(row && typeof row === "object" && row.verdict === "not executed"));
  return rows.filter((r) => !idle(r)).concat(rows.filter(idle));
}

function listTable(name, rows, cols, app, sentences) {
  let derivedCols = cols;
  if (derivedCols.length === 0) {
    derivedCols = rows[0] && typeof rows[0] === "object" && !Array.isArray(rows[0]) ? Object.keys(rows[0]) : [];
  }
  const shown = columnOrder(derivedCols);
  return [
    el("h3", {}, testWordNode("S.try.test.list.", name)),
    el(
      "div",
      { class: "table-scroll" },
      el(
        "table",
        { class: "data-table stack-narrow" },
        derivedCols.length > 0 ? el("thead", {}, el("tr", {}, shown.map((i) => el("th", { scope: "col" }, testWordNode("S.try.test.col.", derivedCols[i]))))) : null,
        el(
          "tbody",
          {},
          runRowsFirst(rows, derivedCols).map((row) => {
            let cells = [row];
            if (Array.isArray(row)) cells = row;
            else if (row && typeof row === "object") cells = derivedCols.map((c) => row[c]);
            const at = derivedCols.length === cells.length ? shown : cells.map((_, i) => i);
            // Each cell carries the heading of its column: in a narrow window a row is drawn as a block, each value
            // under its heading, rather than a table cut at the right edge (screens.css).
            return el("tr", {}, at.map((i) => el("td", { "data-label": testWord("S.try.test.col.", derivedCols[i] ?? "") }, testCell(derivedCols[i], cells[i], cells, derivedCols, app, sentences))));
          })
        )
      )
    )
  ];
}

// A rate of the program, in hundredths of a percent, as the interface language writes a percent. Each language
// places its own sign; a no-break space the platform puts before it is written as a plain space.
export function percentOf(bps, lang) {
  try {
    return new Intl.NumberFormat(lang || "en", { style: "percent", maximumFractionDigits: 2 }).format(bps / 10000).replace(/[\u00a0\u202f]/g, " ");
  } catch (_) {
    return String(bps / 100) + "%";
  }
}

function memberValue(key, value, app) {
  if (!TEST_BPS.has(key) || typeof value !== "number") return String(value);
  return percentOf(value, app.lang);
}

export function renderTestResult(res, columns, app, sentences) {
  const members = el("dl", { class: "facts-dl" });
  const tables = [];
  for (const [k, v] of Object.entries(res)) {
    if (v === null || v === undefined || TEST_COUNTS.includes(k)) continue;
    if (Array.isArray(v)) {
      if (v.length > 0) tables.push(...listTable(k, v, Array.isArray(columns[k]) ? columns[k] : [], app, sentences));
    } else if (typeof v !== "object") {
      members.appendChild(el("dt", {}, testWordNode("S.try.test.member.", k)));
      members.appendChild(el("dd", {}, memberValue(k, v, app)));
    }
  }
  return el("section", { class: "try-result" }, countSentences(res), members.childNodes.length > 0 ? members : null, tables);
}
