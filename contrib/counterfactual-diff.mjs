#!/usr/bin/env node
// The decision tables of a folder compared across two states: the state on disk and the state `--from` names
// (`rev:`, `dir:` or `facts:`, read by `base --state`). Every table found in both states is evaluated on the same
// boundary points, the two sides of every end of every range plus the values of the other keys and `else`, and
// each point whose decided outcome differs is a witness.
//
//   node contrib/counterfactual-diff.mjs -C <folder> --from <state> [--table <address>] [--max-witnesses <n>]
//     [--limit <n>] [--lang en|fr] [--json] [--base <path>]
//
// The dates, numbers and units below read a cell as 3.4 and 3.5 of specs/format.md do, and `evaluateRow`
// answers as the row answering of the program (`answeringRow`): test-contrib checks both against the program on
// the boundary points of the tables of the examples. The program exports no function to a module, so the reading
// is written here a second time.

import { fail, readWords, runMain, wholeNumber, oneOf } from "./lib/cli.mjs";
import { factsLinesOf } from "./lib/facts.mjs";
import { DEFAULT_BASE, compareBytes, readEnvelope, refusalFailure } from "./lib/program.mjs";

const MODULE_NAME = "counterfactual-diff";
const DEFAULT_LIMIT = 50000;
const DEFAULT_MAX_WITNESSES = 20;

// Dates as a count of days, numbers as whole numbers at a scale: no floating point, so two tables compare exactly.

function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  const s = z + 719468;
  const era = Math.floor(s / 146097);
  const doe = s - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const FIRST_DAY = BigInt(daysFromCivil(1, 1, 1));
const LAST_DAY = BigInt(daysFromCivil(9999, 12, 31));

function parseDate(s) {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1 || mo < 1 || mo > 12 || d < 1) return null;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const length = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return d > length ? null : BigInt(daysFromCivil(y, mo, d));
}

const UNIT_SUFFIX = /^( ?[A-Za-z%$\xA3\xA5\xB0\xB5\u03BC\u2030\u20AC]+(?:\/[A-Za-z%$\xA3\xA5\xB0\xB5\u03BC\u2030\u20AC]+)*)?$/;
const NUM_END = /^(-?)([0-9]+)(?:\.([0-9]+))?(.*)$/s;

function parseNumEnd(s) {
  const m = NUM_END.exec(s);
  if (!m || !UNIT_SUFFIX.test(m[4])) return null;
  const frac = m[3] || "";
  return { neg: m[1] === "-", intStr: m[2], fracStr: frac, scale: frac.length, unit: m[4] };
}

function scaleNumEnd(end, targetScale) {
  const mag = BigInt(end.intStr + end.fracStr.padEnd(targetScale, "0"));
  return mag === 0n ? 0n : (end.neg ? -mag : mag);
}

function formatScaled(val, scale) {
  if (val === 0n) return "0";
  if (scale === 0) return val.toString();
  const neg = val < 0n ? "-" : "";
  const absStr = (val < 0n ? -val : val).toString().padStart(scale + 1, "0");
  const intPart = absStr.slice(0, absStr.length - scale);
  const fracPart = absStr.slice(absStr.length - scale).replace(/0+$/, "");
  return fracPart === "" ? `${neg}${intPart}` : `${neg}${intPart}.${fracPart}`;
}

function minDecimalScale(val, scale) {
  if (val === 0n || scale === 0) return 0;
  const absStr = (val < 0n ? -val : val).toString().padStart(scale + 1, "0");
  const fracPart = absStr.slice(absStr.length - scale).replace(/0+$/, "");
  return fracPart.length;
}

/** A cell of a range column: `*`, `else`, or a date or number with its two ends; null when it is none. */
function parseRangeCell(cell) {
  if (cell === "*") return { any: true };
  if (cell === "else") return { rest: true };
  const singleDay = parseDate(cell);
  if (singleDay !== null) return { kind: "date", unit: "", scale: 0, low: singleDay, high: singleDay };
  const singleNum = parseNumEnd(cell);
  if (singleNum) return { kind: "number", unit: singleNum.unit, scale: singleNum.scale, lowEnd: singleNum, highEnd: singleNum };
  const cut = cell.indexOf("..");
  if (cut < 0) return null;
  const a = cell.slice(0, cut);
  const b = cell.slice(cut + 2);
  if (a === "" && b === "") return null;
  const lowDay = a === "" ? undefined : parseDate(a);
  const highDay = b === "" ? undefined : parseDate(b);
  if (lowDay !== null && highDay !== null && (lowDay !== undefined || highDay !== undefined)) {
    if (lowDay !== undefined && highDay !== undefined && lowDay > highDay) return null;
    return { kind: "date", unit: "", scale: 0, low: lowDay ?? null, high: highDay ?? null };
  }
  if (a !== "" && (b === "" || (b !== "" && UNIT_SUFFIX.test(b)))) {
    const lowNum = parseNumEnd(a);
    if (!lowNum) return null;
    if (b !== "" && lowNum.unit !== "" && lowNum.unit !== b) return null;
    return { kind: "number", unit: b !== "" ? b : lowNum.unit, scale: lowNum.scale, lowEnd: lowNum, highEnd: null };
  }
  if (a === "") {
    const highNum = parseNumEnd(b);
    if (!highNum) return null;
    return { kind: "number", unit: highNum.unit, scale: highNum.scale, lowEnd: null, highEnd: highNum };
  }
  const lowNum = parseNumEnd(a);
  const highNum = parseNumEnd(b);
  if (!lowNum || !highNum) return null;
  if (lowNum.unit !== "" && lowNum.unit !== highNum.unit) return null;
  const cellScale = Math.max(lowNum.scale, highNum.scale);
  if (scaleNumEnd(lowNum, cellScale) > scaleNumEnd(highNum, cellScale)) return null;
  return { kind: "number", unit: highNum.unit, scale: cellScale, lowEnd: lowNum, highEnd: highNum };
}

const cmpBig = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The decision tables of a state from its facts lines: those with `Table:` and `Decides:`, in a valid state.
 * Each key carries its `kind`, `unit` and `scale` as the program derives them, and `cells`, its cell in each row,
 * read once (a range cell parsed, another cell as written).
 */
export function extractDecisionTables(factLines) {
  let valid = false;
  const tableObjects = new Set();
  const fieldsByAddr = new Map();
  const rowsByAddr = new Map();

  for (const row of factLines) {
    const rel = row[0];
    if (rel === "state") {
      valid = row[1] === "valid";
    } else if (rel === "object" && row[2] === "information") {
      // A table is an `information` object with a `Table` field line; one without it is passed over below.
      tableObjects.add(row[1]);
    } else if (rel === "field") {
      const addr = row[1];
      if (!fieldsByAddr.has(addr)) fieldsByAddr.set(addr, []);
      fieldsByAddr.get(addr).push({ token: row[2], value: row[3], line: row[4] });
    } else if (rel === "row" && (row[3] === "header" || row[3] === "row")) {
      const addr = row[1];
      if (!rowsByAddr.has(addr)) rowsByAddr.set(addr, []);
      rowsByAddr.get(addr).push({ line: row[2], kind: row[3], cells: row.slice(4) });
    }
  }

  const tables = new Map();
  if (!valid) return { valid: false, tables };

  for (const addr of [...tableObjects].sort(compareBytes)) {
    const fields = fieldsByAddr.get(addr) || [];
    const getList = (tok) => {
      const f = fields.find((x) => x.token === tok);
      return f ? f.value.split(",").map((s) => s.trim()) : null;
    };
    const keyNames = getList("Table");
    const decidesNames = getList("Decides");
    if (!keyNames || !decidesNames || decidesNames.length === 0) continue;
    const rangeSet = new Set(getList("Ranges") || []);
    const allRows = (rowsByAddr.get(addr) || []).slice().sort((a, b) => a.line - b.line);
    const headerRow = allRows.find((r) => r.kind === "header");
    if (!headerRow) continue;
    const dataRows = allRows.filter((r) => r.kind === "row");
    const colIdx = new Map(headerRow.cells.map((c, idx) => [c, idx]));

    const keys = keyNames.map((name) => {
      const index = colIdx.get(name);
      const isRange = rangeSet.has(name);
      let kind = null;
      let unit = "";
      let scale = 0;
      const cells = dataRows.map((r) => (isRange ? parseRangeCell(r.cells[index]) : r.cells[index]));
      if (isRange) {
        for (const parsed of cells) {
          if (parsed && parsed.kind) {
            kind = parsed.kind;
            if (parsed.kind === "number") {
              unit = parsed.unit;
              if (parsed.scale > scale) scale = parsed.scale;
            }
          }
        }
      }
      return { name, index, range: isRange, kind, unit, scale, cells };
    });

    const decides = decidesNames.map((name) => ({ name, index: colIdx.get(name) }));
    tables.set(addr, { address: addr, keys, decides, rows: dataRows });
  }

  return { valid: true, tables };
}

/**
 * The one row of `table` that answers the point `probePoint` (one value of `boundaryPoints` per key), as
 * `{ line, decides }`, or null when no row or more than one answers. A number with more decimals than its column
 * is outside the table, as in the program.
 */
export function evaluateRow(table, probePoint) {
  const ANY = 0;
  const REST = 1;
  const tests = [];
  for (let k = 0; k < table.keys.length; k++) {
    const col = table.keys[k];
    const p = probePoint[k];
    let answers;
    if (col.range) {
      if (p.kind === "date") {
        const v = p.day;
        answers = col.cells.map((c) =>
          c.any ? ANY : c.rest ? REST : (c.low === null || c.low <= v) && (c.high === null || v <= c.high),
        );
      } else {
        if (col.kind === "number" && minDecimalScale(p.scaled, p.scale) > col.scale) return null;
        const v = p.scaled;
        answers = col.cells.map((c) => {
          if (c.any) return ANY;
          if (c.rest) return REST;
          const low = c.lowEnd ? scaleNumEnd(c.lowEnd, p.scale) : null;
          const high = c.highEnd ? scaleNumEnd(c.highEnd, p.scale) : null;
          return (low === null || low <= v) && (high === null || v <= high);
        });
      }
    } else {
      answers = col.cells.map((raw) => (raw === "*" ? ANY : raw === "else" ? REST : !p.isOther && raw === p.value));
    }
    tests.push({ answers, rest: !answers.includes(true) });
  }

  let found = null;
  for (let r = 0; r < table.rows.length; r++) {
    const matches = tests.every(
      (t) => t.answers[r] === true || t.answers[r] === ANY || (t.answers[r] === REST && t.rest),
    );
    if (!matches) continue;
    if (found !== null) return null;
    found = table.rows[r];
  }
  if (!found) return null;
  return {
    line: found.line,
    decides: table.decides.map((d) => [d.name, found.cells[d.index]]),
  };
}

/**
 * The points on which one key column is tested, the same column `before` and `after`: `{ points }`, each point
 * with the `label` a person reads, or `{ incompatible }` when the two columns are no longer of one kind or one unit.
 * For a range, the day or the number at each end and one step on either side; for another key, every value written
 * in either table, then `else`.
 */
export function boundaryPoints(before, after) {
  if (!before.range) {
    const vals = new Set();
    for (const c of [...before.cells, ...after.cells]) if (c !== "*" && c !== "else") vals.add(c);
    const points = [...vals].sort(compareBytes).map((v) => ({ isOther: false, value: v, label: v }));
    points.push({ isOther: true, value: "", label: "else" });
    return { points };
  }
  if (before.kind && after.kind && before.kind !== after.kind) {
    return { incompatible: `column ${before.name} changed kind (${before.kind} -> ${after.kind})` };
  }
  const kind = before.kind || after.kind || "number";
  if (kind === "date") {
    const pts = new Set();
    for (const c of [...before.cells, ...after.cells]) {
      for (const e of [c.low, c.high]) {
        if (e == null) continue;
        for (const p of [e - 1n, e, e + 1n]) if (p >= FIRST_DAY && p <= LAST_DAY) pts.add(p);
      }
    }
    // A column with no end at all (only `*` and `else`) is still tested once, on a day of no importance.
    const days = pts.size ? [...pts].sort(cmpBig) : [BigInt(daysFromCivil(2027, 1, 1))];
    return { points: days.map((d) => ({ kind: "date", day: d, label: civilFromDays(Number(d)) })) };
  }
  if (before.kind === "number" && after.kind === "number" && before.unit !== after.unit) {
    return {
      incompatible: `column ${before.name} changed unit (${JSON.stringify(before.unit)} -> ${JSON.stringify(after.unit)})`,
    };
  }
  const unit = after.kind === "number" ? after.unit : before.unit;
  const scale = Math.max(before.scale, after.scale);
  const pts = new Set();
  for (const c of [...before.cells, ...after.cells]) {
    for (const e of [c.lowEnd, c.highEnd]) {
      if (!e) continue;
      const v = scaleNumEnd(e, scale);
      pts.add(v - 1n);
      pts.add(v);
      pts.add(v + 1n);
    }
  }
  const nums = pts.size ? [...pts].sort(cmpBig) : [0n];
  return {
    points: nums.map((n) => ({ kind: "number", scaled: n, scale, label: `${formatScaled(n, scale)}${unit}` })),
  };
}

/**
 * The outcome flips of every decision table between two states, given as their facts lines. A table found in one
 * state only is `added` or `removed`; one whose keys or decided columns changed is `schema-changed`; the others are
 * walked over the product of their boundary points, `limit` points at most, keeping `maxWitnesses` witnesses.
 */
export function computeCounterfactualDiff(beforeLines, afterLines, options = {}) {
  const limit = options.limit ?? DEFAULT_LIMIT;
  const maxWitnesses = options.maxWitnesses ?? DEFAULT_MAX_WITNESSES;
  const filterTable = options.table ?? null;

  const before = extractDecisionTables(beforeLines);
  const after = extractDecisionTables(afterLines);

  if (!before.valid || !after.valid) {
    return {
      compared: false,
      reason: !before.valid && !after.valid ? "both states invalid" : !before.valid ? "from state invalid" : "current state invalid",
      tables: [],
    };
  }

  const allAddrs = new Set([...before.tables.keys(), ...after.tables.keys()]);
  // A table named and found in neither state is a mistake in the request: "0 table checked, nothing
  // changed" would read as a clean comparison.
  if (filterTable !== null && !allAddrs.has(filterTable)) {
    throw Object.assign(new Error(`no decision table ${filterTable} in either state`), { code: "NO_SUCH_TABLE" });
  }
  const results = [];

  for (const addr of [...allAddrs].sort(compareBytes)) {
    if (filterTable && addr !== filterTable) continue;
    const tA = before.tables.get(addr);
    const tB = after.tables.get(addr);
    if (!tA) {
      results.push({ address: addr, status: "added", flips_count: 0, witnesses: [], incompatible: null });
      continue;
    }
    if (!tB) {
      results.push({ address: addr, status: "removed", flips_count: 0, witnesses: [], incompatible: null });
      continue;
    }

    const sameKeys =
      tA.keys.length === tB.keys.length &&
      tA.keys.every((k, i) => k.name === tB.keys[i].name && k.range === tB.keys[i].range);
    const sameDecides =
      tA.decides.length === tB.decides.length &&
      tA.decides.every((d, i) => d.name === tB.decides[i].name);

    if (!sameKeys || !sameDecides) {
      results.push({
        address: addr,
        status: "schema-changed",
        flips_count: 0,
        witnesses: [],
        incompatible: !sameKeys ? "key columns changed" : "decided columns changed",
      });
      continue;
    }

    const colDomains = [];
    let incompatibleReason = null;
    // A BigInt: ten keys of fifty points each are already past the integers a Number holds exactly.
    let totalCombinations = 1n;
    for (let i = 0; i < tA.keys.length; i++) {
      const domain = boundaryPoints(tA.keys[i], tB.keys[i]);
      if (domain.incompatible) {
        incompatibleReason = domain.incompatible;
        break;
      }
      colDomains.push(domain.points);
      totalCombinations *= BigInt(domain.points.length);
    }

    if (incompatibleReason) {
      results.push({
        address: addr,
        status: "schema-changed",
        flips_count: 0,
        witnesses: [],
        incompatible: incompatibleReason,
      });
      continue;
    }

    const truncated = totalCombinations > BigInt(limit);
    let walked = 0;
    let flipsCount = 0;
    const witnesses = [];

    // One point of the walk. A side where no row answers gives null, never a string: a cell may hold any text.
    const probe = (tuple) => {
      walked++;
      const ansA = evaluateRow(tA, tuple);
      const ansB = evaluateRow(tB, tuple);
      if (!ansA && !ansB) return;
      const diffCols = [];
      for (let d = 0; d < tA.decides.length; d++) {
        const colName = tA.decides[d].name;
        const valA = ansA ? ansA.decides[d][1] : null;
        const valB = ansB ? ansB.decides[d][1] : null;
        if (valA !== valB) diffCols.push({ column: colName, before: valA, after: valB });
      }
      if (diffCols.length > 0) {
        flipsCount++;
        if (witnesses.length < maxWitnesses) {
          witnesses.push({
            inputs: tA.keys.map((k, idx) => [k.name, tuple[idx].label]),
            before_line: ansA ? ansA.line : null,
            after_line: ansB ? ansB.line : null,
            changes: diffCols,
          });
        }
      }
    };

    // Every point in order when they fit in --limit. Otherwise --limit points spread evenly over that order, the
    // k-th being the point of rank floor(k * total / limit): the first key then runs over all its values, where
    // stopping the walk at --limit would never leave its first value.
    const count = truncated ? BigInt(limit) : totalCombinations;
    for (let k = 0n; k < count; k++) {
      let rank = truncated ? (k * totalCombinations) / count : k;
      const tuple = new Array(colDomains.length);
      for (let depth = colDomains.length - 1; depth >= 0; depth--) {
        const size = BigInt(colDomains[depth].length);
        tuple[depth] = colDomains[depth][Number(rank % size)];
        rank /= size;
      }
      probe(tuple);
    }
    results.push({
      address: addr,
      status: flipsCount > 0 ? "flipped" : "unchanged",
      evaluated_points: walked,
      truncated,
      flips_count: flipsCount,
      witnesses,
      incompatible: null,
    });
  }

  return { compared: true, reason: null, tables: results };
}

// Text of the folder as a Markdown code span: the fence is longer than any run of backticks inside it, and a pipe is
// escaped so that a table cell holds it. A mention or a link inside a code span reaches nobody, so the text that
// ci-impact posts to a pull request cannot notify a person.
export function codeSpan(value) {
  const text = String(value).replace(/[\r\n]+/g, " ").replace(/\|/g, "\\|");
  const longest = Math.max(0, ...(text.match(/`+/g) || []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

// Text of the folder as Markdown text: every character that Markdown or a table reads is escaped, and an `@` is
// followed by a zero-width space so that it mentions nobody.
export function markdownText(value) {
  return String(value)
    .replace(/[\r\n]+/g, " ")
    .replace(/[\\`*_{}[\]()#+!|<>~]/g, (c) => `\\${c}`)
    .replace(/@/g, "@&#8203;");
}

export function formatCounterfactualMarkdown(diff, lang = "en") {
  const fr = lang === "fr";
  // A side where no row answers is null in the data; in the text it is said, outside any code span.
  const valueText = (v) => (v === null ? (fr ? "*aucune ligne*" : "*no row*") : codeSpan(v));
  if (!diff.compared) {
    return fr
      ? `### Écarts contrefactuels sur les tableaux\n\nNon calculés (${diff.reason}).\n`
      : `### Counterfactual decision-table diffs\n\nNot computed (${diff.reason}).\n`;
  }
  const active = diff.tables.filter((t) => t.status !== "unchanged");
  if (active.length === 0) {
    return fr
      ? `### Écarts contrefactuels sur les tableaux\n\nAucun changement de décision détecté sur les tableaux vérifiés (${diff.tables.length} tableau(x) contrôlé(s)).\n`
      : `### Counterfactual decision-table diffs\n\nNo decision outcome changed across ${diff.tables.length} checked decision table(s).\n`;
  }

  const lines = [
    fr ? "### Écarts contrefactuels sur les tableaux" : "### Counterfactual decision-table diffs",
    "",
  ];
  for (const t of active) {
    const address = codeSpan(t.address);
    if (t.status === "added") {
      lines.push(fr ? `- ${address}: nouveau tableau de décision.` : `- ${address}: new decision table.`);
    } else if (t.status === "removed") {
      lines.push(fr ? `- ${address}: tableau de décision supprimé.` : `- ${address}: decision table removed.`);
    } else if (t.status === "schema-changed") {
      lines.push(
        fr
          ? `- ${address}: structure modifiée (${markdownText(t.incompatible)}).`
          : `- ${address}: schema changed (${markdownText(t.incompatible)}).`,
      );
    } else if (t.status === "flipped") {
      lines.push(
        fr
          ? `- ${address}: **${t.flips_count}** point(s) frontière changent de décision (sur ${t.evaluated_points} testés${t.truncated ? ", tronqué" : ""}):`
          : `- ${address}: **${t.flips_count}** boundary point(s) changed outcome (out of ${t.evaluated_points} tested${t.truncated ? ", truncated" : ""}):`,
      );
      for (const w of t.witnesses) {
        const inp = w.inputs.map(([k, v]) => `${k}=${v}`).join(", ");
        const chg = w.changes.map((c) => `${markdownText(c.column)}: ${valueText(c.before)} -> ${valueText(c.after)}`).join("; ");
        const loc = `${w.before_line ? `L${w.before_line}` : "none"} -> ${w.after_line ? `L${w.after_line}` : "none"}`;
        lines.push(`  - ${codeSpan(`[${inp}]`)}: ${chg} (${loc})`);
      }
    }
  }
  return lines.join("\n") + "\n";
}

// The facts lines of one state. The state is the person's word, so a refusal of the program (a revision that does
// not exist, a folder that is not declared) ends the module with code 2, under the cause the program gave.
function loadFactsLines(basePath, folder, state) {
  const envelope = readEnvelope(basePath, folder, [...(state ? ["--state", state] : []), "facts"]);
  if (envelope.refusal) throw refusalFailure(envelope, 2);
  return factsLinesOf(envelope, "facts");
}

function main() {
  const words = readWords(process.argv.slice(2), {
    "-C": "value",
    "--from": "value",
    "--table": "value",
    "--max-witnesses": "value",
    "--limit": "value",
    "--lang": "value",
    "--json": "switch",
    "--base": "value",
  });
  if (words["--from"] === undefined) fail(2, "usage", "missing required --from <rev:...|dir:...|facts:...>");
  const folder = words["-C"] ?? null;
  const basePath = words["--base"] ?? DEFAULT_BASE;
  const lang = oneOf("--lang", words["--lang"] ?? "en", ["en", "fr"]);
  // The JSON answer holds no text in a language.
  if (words["--json"] === true && words["--lang"] !== undefined) fail(2, "usage", "--lang does not apply with --json");
  const options = {
    table: words["--table"] ?? null,
    maxWitnesses: words["--max-witnesses"] === undefined ? DEFAULT_MAX_WITNESSES : wholeNumber("--max-witnesses", words["--max-witnesses"]),
    limit: words["--limit"] === undefined ? DEFAULT_LIMIT : wholeNumber("--limit", words["--limit"]),
  };

  const beforeLines = loadFactsLines(basePath, folder, words["--from"]);
  const afterLines = loadFactsLines(basePath, folder, null);
  let diff;
  try {
    diff = computeCounterfactualDiff(beforeLines, afterLines, options);
  } catch (err) {
    if (err.code !== "NO_SUCH_TABLE") throw err;
    fail(2, "usage", err.message);
  }
  process.stdout.write(words["--json"] ? JSON.stringify(diff) + "\n" : formatCounterfactualMarkdown(diff, lang));
}

runMain(import.meta.url, MODULE_NAME, main);
