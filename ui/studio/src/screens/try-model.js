// The state of Try and what it reads from the program before a run: the modes, the suggestions of the fields, the
// key columns of a table, and a tool with its effect. No DOM.

import { asFailure } from "../failures.js";
import { inputTypeLabel } from "../messages.js";
import { isExportMode } from "../recorded.js";
import { callTool } from "../rpc.js";
import { findAll, followedOnlyCards, withCards } from "../find-all.js";
import { loadDeliveredAndTitles } from "../titles.js";
import { thingOfAnswer } from "../thing-facts.js";

// The word examples.md writes for a request that opens no way of working: a value of the field of the way when an
// answer is saved as an example, never the address of a thing.
export const NO_WAY = "none";

export const MODES = {
  walk: { nav: "S.try.nav.walk", input: "S.try.input.way", btn: "S.try.btn.walk", dataEl: "try-nav-walk" },
  words: { nav: "S.try.nav.words", input: "S.try.input.words", btn: "S.try.btn.search", dataEl: "try-nav-words" },
  row: { nav: "S.try.nav.row", input: "S.try.input.table", btn: "S.try.btn.check_row", dataEl: "try-nav-row" },
  tool: { nav: "S.try.nav.tool", input: "S.try.input.tool", btn: "S.try.btn.run", dataEl: "try-nav-tool" },
  examples: { nav: "S.try.nav.examples", input: "S.try.input.scope", btn: "S.try.btn.run_examples", dataEl: "try-nav-examples" },
  finder: { nav: "S.try.nav.finder", input: "S.try.input.sentence", btn: "S.try.btn.test_finder", dataEl: "try-nav-finder" }
};

// The state the screen opens with: a card or a thing that sends to Try names its mode, its address and its values.
export function initialState(prefill, at) {
  const p = prefill || {};
  const tool = p.mode === "tool";
  return {
    mode: p.mode || "walk",
    query: p.query !== undefined ? String(p.query) : at,
    values: p.values !== undefined && !tool ? String(p.values) : "",
    rowKeys: null,
    toolAddress: tool && p.address ? String(p.address) : "",
    toolArgs: tool && Array.isArray(p.values) ? p.values.map(String).join("\n") : "",
    toolExpect: "",
    toolEntry: null,
    toolEntryAddress: "",
    toolLoading: false,
    toolDebounce: null,
    effectConfirmed: false,
    sampleRequests: [],
    running: false,
    resultEnv: null,
    resultArgs: null,
    ranQuery: "",
    exampleSentences: {},
    error: null,
    saveOpen: false,
    saveWay: "",
    saveError: null,
    saving: false
  };
}

// An export answers only the calls it recorded: of the panels of Try, only the walk of a way of working, whose `at`
// it records. The others are not drawn, rather than drawn to answer that they are absent.
export function shownMode(state) {
  return isExportMode() ? "walk" : state.mode || "walk";
}

export function simulateExtensions(app) {
  return isExportMode() ? [] : (app.config.extensions || []).filter((e) => e.slot === "simulate-panel");
}

export function isModelMode(mode) {
  return mode === "finder";
}

// A broken folder: every panel says so and sends nothing.
export function folderIsBroken(app) {
  const c = app.latestCheck;
  return Boolean(c && c.result && typeof c.result.errors === "number" && c.result.errors > 0);
}

export function effectOf(entry) {
  if (!entry) return "";
  const fields = (entry.raw && entry.raw.fields) || [];
  const row = fields.find((f) => Array.isArray(f) && f[0] === "Effect");
  return row ? String(row[1] || "") : String(entry.effect || "");
}

export function isAttest(effect) {
  return /\(\s*attest\s*\)/.test(String(effect || ""));
}

// The values typed for a row, one per line, trimmed, the empty lines left out.
export function rowValues(state) {
  return String(state.values || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

// Why `Check a table row` cannot run yet, as a message and its values, or null. A value holding `,`, `[` or `]`
// would change the address of the row it is written into, so it is refused rather than sent. Once the key columns
// of the table are known, each needs its value: without them the program would answer the whole table.
export function rowProblem(state) {
  const odd = rowValues(state).find((v) => /[,[\]]/.test(v));
  if (odd) return { key: "S.try.row_value_refused", vars: { value: odd } };
  const known = state.rowKeys && state.rowKeys.table === String(state.query || "").trim() ? state.rowKeys : null;
  if (!known) return null;
  const lines = String(state.values || "").split("\n");
  const missing = known.columns.find((c, i) => !String(lines[i] || "").trim());
  return missing ? { key: "S.try.row_value_needed", vars: { column: missing.name } } : null;
}

// A tool runs once its entry is read for the address in the field, and, when it declares an effect, once the person
// has ticked it; no grant covers an `(attest)` tool, so it never runs from here. A row runs once rowProblem has
// nothing to say.
export function canRun(state) {
  if (shownMode(state) === "row") return rowProblem(state) === null;
  if (shownMode(state) !== "tool") return true;
  if (!state.toolAddress) return false;
  if (state.toolLoading || state.toolEntryAddress !== state.toolAddress) return false;
  const effect = effectOf(state.toolEntry);
  if (!effect) return true;
  if (isAttest(effect)) return false;
  return state.effectConfirmed;
}

export function suggestionsFor(mode, app) {
  const things = app.cachedThings || [];
  if (mode === "walk") return things.filter((x) => x.kind === "way of working");
  if (mode === "row") return things.filter((x) => x.kind === "table");
  if (mode === "tool") return things.filter((x) => x.kind === "tool");
  return [];
}

// The name of an input: the value of its `Input:` line up to the last comma and space that a type follows to the end
// of the value, as the program cuts it: `size, one of small, large` is the input `size`, `a, b, text` the input
// `a, b`.
const INPUT_VALUE = /^(.+), (whole number|number|yes or no|date|text|one of .+)$/s;
export function cutInputName(value) {
  const m = INPUT_VALUE.exec(value);
  return m ? m[1] : value;
}

// The inputs of a tool for its form: each name with the type its `Input:` line declares, when it declares one.
export function toolInputs(entry) {
  const fields = (entry && entry.raw && entry.raw.fields) || [];
  return fields
    .filter((f) => Array.isArray(f) && f[0] === "Input" && f[1])
    .map((f) => {
      const value = String(f[1]);
      const name = cutInputName(value);
      return { name, hint: name === value ? "" : inputTypeLabel(value.slice(name.length + 2)) };
    });
}

// The values of a run as the program reads them (I.5.10): the field of each input sends `<name>=<value>`, its whole
// text being the value (a text that starts with `<name>=` keeps it), so that a tool of several inputs gets each value
// at its name; an empty field sends nothing. Without the inputs of the tool,
// the lines go as typed, one value each.
/** @param {any} entry @param {string} toolArgs @returns {string[]} */
export function runValues(entry, toolArgs) {
  const lines = String(toolArgs || "").split(/\r?\n/).map((s) => s.trim());
  const names = toolInputNames(entry);
  if (names.length === 0) return lines.filter(Boolean);
  return lines
    .map((value, i) => ({ name: names[i], value }))
    .filter((v) => v.name && v.value !== "")
    .map((v) => v.name + "=" + v.value);
}

export function toolInputNames(entry) {
  const fields = (entry && entry.raw && entry.raw.fields) || [];
  return fields.filter((f) => Array.isArray(f) && f[0] === "Input").map((f) => cutInputName(String(f[1] || ""))).filter(Boolean);
}

// An example of finding is named by its sentence; an example of a tool by its values, each after the name of its
// input (`nights = 1, guests = 8, rate_chf = 86`), the inputs read from the `field` lines in the order of their
// lines, each name cut by `cutInputName`. A value with no input stays bare.
export function readExampleSentences(lines) {
  const inputs = new Map();
  for (const l of lines) {
    if (!Array.isArray(l) || l[0] !== "field" || l[2] !== "Input" || typeof l[3] !== "string") continue;
    if (!inputs.has(l[1])) inputs.set(l[1], []);
    inputs.get(l[1]).push([Number(l[4]) || 0, cutInputName(l[3])]);
  }
  const out = {};
  for (const l of lines) {
    if (!Array.isArray(l) || l[0] !== "example" || typeof l[6] !== "string" || !l[6]) continue;
    if (l[2] === "tool" && l[1].indexOf("[") > 0) {
      const names = (inputs.get(l[1].slice(0, l[1].indexOf("["))) || []).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      out[l[1]] = l[6].split("\n").map((v, i) => (names[i] ? names[i] + " = " + v : v)).join(", ");
    } else {
      out[l[1]] = l[6];
    }
  }
  return out;
}

// A call that never reached the program, as a refusal of the page, to be shown where the person acted. An error of
// the page itself is thrown on, to the banner of the page.
export function unreachedRefusal(err) {
  const failure = asFailure(err);
  if (failure.kind === "internal") throw err;
  return { failure: failure };
}

// A refusal of a read that belongs to no control is said in the banner of the page; that of a broken folder (R03)
// is not, since every panel says it.
function noticeRefusal(app, env) {
  if (!env.ok && env.refusal && env.refusal.code !== "R03") app.noticeRefusal = env.refusal;
}

// The things of the folder, for the chips and the suggestions of the fields, read once for the root shown.
export async function loadThings(app) {
  if (app.cachedThings && app.cachedThings.length > 0) return;
  const res = await findAll(app.rpcCtx(), {}, { silent: true });
  if (res.notInExport) return;
  noticeRefusal(app, res.envelope);
  if (!res.envelope.ok) return;
  app.cachedThings = withCards(res.envelope, await followedOnlyOf(app, res.counts)).result.hits;
}

// The cards of the ways of working that are followed only, which `find` never lists; a refused read of the facts
// that hold them is said in the banner, and the list then goes without them.
/** @param {any} app @param {any} counts */
async function followedOnlyOf(app, counts) {
  const res = await callTool("facts", { relations: ["not-offered"] }, app.rpcCtx(), { silent: true });
  if (res.notInExport) return [];
  noticeRefusal(app, res.envelope);
  const rels = res.envelope.ok && res.envelope.result && res.envelope.result.relations;
  const followedOnly = new Set((rels && rels.notOffered) || []);
  if (followedOnly.size === 0) return [];
  const facts = await loadDeliveredAndTitles(app.rpcCtx());
  if (!facts.ok) {
    if (!facts.notInExport) noticeRefusal(app, { ok: false, refusal: facts.refusal || { uiKey: "S.refusal.other" } });
    return [];
  }
  return followedOnlyCards(facts.objects, facts.delivered, followedOnly, null, counts);
}

// The sentences of the examples of finding, for the chips of the panels that take a sentence; each once.
export async function loadSampleRequests(app) {
  const res = await callTool("facts", { relations: ["example"] }, app.rpcCtx(), { silent: true });
  noticeRefusal(app, res.envelope);
  const rows = res.envelope.ok && res.envelope.result && res.envelope.result.relations && res.envelope.result.relations.example;
  const seen = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (Array.isArray(r) && r[2] === "route" && typeof r[6] === "string" && r[6].trim()) seen.add(r[6].trim());
  }
  return [...seen];
}

const cellText = (c) => String(Array.isArray(c) ? c[0] ?? "" : c ?? "");

// The key columns of a table as `at` gives it with its body: the names of its `Table:` line, each with the values
// its rows list in that column, in the order of the rows and once each. `else` is the row of every other value,
// not a value to type.
export function keyColumns(entry) {
  const field = entry && entry.kind === "table" && Array.isArray(entry.fields) ? entry.fields.find((f) => Array.isArray(f) && f[0] === "Table") : null;
  if (!field) return [];
  const header = (Array.isArray(entry.header) ? entry.header : []).map(cellText);
  const rows = Array.isArray(entry.rows) ? entry.rows : [];
  return String(field[1]).split(",").map((s) => s.trim()).filter(Boolean).map((name) => {
    const at = header.indexOf(name);
    const options = [];
    for (const row of at < 0 ? [] : rows) {
      const cells = Array.isArray(row) && Array.isArray(row[1]) ? row[1] : row && Array.isArray(row.cells) ? row.cells : [];
      const value = cellText(cells[at]);
      if (value && value !== "else" && !options.includes(value)) options.push(value);
    }
    return { name, options };
  });
}

// `Check a table row`: the key columns of the table and the values it lists, from one `at` with the body of the
// table. An address that names no table leaves the field of free values, and the run then says why. A read that
// another address has overtaken is dropped.
export async function fetchRowKeys(state, app) {
  const table = state.query.trim();
  if (!table || table.includes("[") || (state.rowKeys && state.rowKeys.table === table)) return;
  const res = await callTool("at", { address: [table] }, app.rpcCtx());
  if (state.query.trim() !== table) return;
  const thing = res.notInExport ? { entry: null } : await thingOfAnswer(res.envelope, app.rpcCtx());
  if (state.query.trim() !== table) return;
  const columns = keyColumns(thing.entry);
  state.rowKeys = columns.length > 0 ? { table, columns } : null;
}

// The tool as `at` gives it: its `Effect:` line (none, attest, or a grant to allow) and its text. An address that
// names no tool leaves no entry, and the run then says why. A read that another address has overtaken is dropped.
export async function fetchToolEntry(state, app) {
  const target = state.toolAddress;
  state.toolEntry = null;
  state.toolEntryAddress = "";
  if (!target) {
    state.toolLoading = false;
    return;
  }
  state.toolLoading = true;
  const res = await callTool("at", { address: [target] }, app.rpcCtx(), { silent: true });
  if (state.toolAddress !== target) return;
  state.toolLoading = false;
  state.toolEntryAddress = target;
  const thing = res.notInExport ? { entry: null } : await thingOfAnswer(res.envelope, app.rpcCtx());
  if (state.toolAddress !== target) return;
  state.toolEntry = thing.entry;
}
