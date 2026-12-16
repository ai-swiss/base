// `Save as example...`: under a search by words, a run of a tool, or a finder result, the answer becomes an
// example staged in the active change. Nothing is written here: the change is confirmed on `Change`.

import { navigate } from "../navigation.js";
import { isExportMode } from "../recorded.js";
import { invalidate } from "../render.js";
import { callTool } from "../rpc.js";
import { NO_WAY, shownMode, toolInputNames, unreachedRefusal } from "./try-model.js";

export function saveOffered(state) {
  if (isExportMode() || !state.resultEnv) return false;
  const mode = shownMode(state);
  if (mode === "tool") return !state.resultEnv.result || state.resultEnv.result.executed === "yes";
  if (mode === "words" || mode === "finder") return Boolean(state.ranQuery.trim());
  return false;
}

// The way of working the answer found: the first way of working among the things found, else the first target of
// the finding, else the way of working played.
function foundWay(res) {
  const hitWay = (res.hits || []).find((h) => h.kind === "way of working");
  if (hitWay) return hitWay.address;
  if (Array.isArray(res.finding) && res.finding.length > 0) {
    const f0 = res.finding[0];
    let ret = "";
    if (Array.isArray(f0)) ret = f0[2];
    else if (f0 && typeof f0 === "object") ret = f0.returned;
    const firstTarget = String(ret || "").split(",")[0].trim();
    if (firstTarget && firstTarget !== "-") return firstTarget;
  }
  if (typeof res.way_of_working === "string" && res.way_of_working && res.way_of_working !== "-") return res.way_of_working;
  return "";
}

// A tool's run is staged at once; a sentence first asks for the way of working it is for.
export async function openSave(state, app) {
  if (shownMode(state) === "tool") return stageToolExample(state, app);
  state.saveWay = foundWay(state.resultEnv.result || {}) || NO_WAY;
  state.saveOpen = true;
  invalidate("try.save", "try.run");
}

// The text of a file or a thing, or the refusal that says why it could not be read.
async function readBody(address, app) {
  let res;
  try {
    res = await callTool("at", { address: [address] }, app.rpcCtx(), { silent: true });
  } catch (err) {
    return { refusal: unreachedRefusal(err) };
  }
  if (res.notInExport) return { refusal: { uiKey: "S.chrome.not_in_export" } };
  const env = res.envelope;
  if (!env || !env.ok || !env.result) return { refusal: (env && env.refusal) || { uiKey: "S.refusal.other" } };
  const entry = (env.result.entries && env.result.entries[0]) || {};
  return { entry, text: typeof entry.body === "string" ? entry.body : "" };
}

function stage(app, edit) {
  app.addPendingEdit(edit);
  invalidate("chrome");
  navigate("change", {});
}

function refuseSave(state, refusal) {
  state.saveError = refusal;
  invalidate("try.save");
}

// One staging at a time: a second press while the file is read stages nothing more.
async function once(state, work) {
  if (state.saving) return;
  state.saving = true;
  try {
    await work();
  } finally {
    state.saving = false;
  }
}

function partOfWay(address, app) {
  const hit = (app.cachedThings || []).find((x) => x.address === address);
  if (hit && typeof hit.part === "string") return hit.part;
  const i = String(address).lastIndexOf("/");
  return i > 0 ? String(address).slice(0, i) : ".";
}

// A sentence: the examples file of the part of that way of working, with one line added as its last line, or that
// one line where the part has no such file yet (R02).
export function stageSentenceExample(state, app) {
  return once(state, async () => {
    const sentence = state.ranQuery.replace(/\s+/g, " ").trim();
    const way = (state.saveWay || NO_WAY).trim() || NO_WAY;
    const part = way === NO_WAY ? "." : partOfWay(way, app);
    const file = part === "." ? "examples.md" : `${part}/examples.md`;
    const read = await readBody(file, app);
    if (read.refusal && read.refusal.code !== "R02") return refuseSave(state, read.refusal);
    stage(app, { op: "add_example", request: sentence, expected_way: way, examples_file: file, existing_text: read.text || "" });
  });
}

function tableCell(v) {
  return String(v ?? "").replace(/\n+$/, "").replace(/\n/g, " ").replace(/\|/g, "\\|").trim();
}

// Where the examples table of a tool stands in its file, from the `row` lines of `facts`, which the program
// writes for every tool whose examples table passed its checks: `{ header, last }`, the line of its header and of
// its last row (null for a table with no row yet); `{ header: null }` for a tool with no examples table; or
// `{ refusal }`. The page never looks for the table in the text itself: a tool can hold other tables.
async function examplesTableOf(tool, app) {
  let res;
  try {
    res = await callTool("facts", { relations: ["row"] }, app.rpcCtx(), { silent: true });
  } catch (err) {
    return { refusal: unreachedRefusal(err) };
  }
  if (res.notInExport) return { refusal: { uiKey: "S.chrome.not_in_export" } };
  const env = res.envelope;
  if (!env || !env.ok || !env.result || !env.result.relations) return { refusal: (env && env.refusal) || { uiKey: "S.refusal.other" } };
  const mine = env.result.relations.row.filter((r) => r.address === tool && typeof r.line === "number");
  const header = mine.find((r) => r.type === "header");
  const rows = mine.filter((r) => r.type === "row").map((r) => r.line);
  return { header: header ? header.line : null, last: rows.length > 0 ? Math.max(...rows) : null };
}

// The tool's text with the row `| <values...> | <result> |` under the last row of its examples table (under its
// delimiter when it has no row yet), or an empty line, a header, a delimiter and that row where it has no table.
// `table` is what examplesTableOf gives; the lines of the file are placed in the text by the first line of the
// text. Null when the table does not stand inside the text: the text and the facts disagree, and nothing is placed.
export function withExampleRow(entry, text, run, givenValues, table) {
  // `inputs` of a run is `[{name, value}]` (Part 1, I.5.10).
  const inputVal = (i) => {
    if (Array.isArray(i)) return i[1];
    if (i && typeof i === "object") return i.value;
    return i;
  };
  const values = (Array.isArray(run.inputs) ? run.inputs.map(inputVal) : givenValues || []).map(tableCell);
  const row = "| " + values.concat([tableCell(run.output)]).join(" | ") + " |";
  const lines = text.replace(/\n+$/, "").split("\n");
  if (table.header === null) {
    const names = toolInputNames(entry);
    lines.push("", "| " + names.concat(["gives"]).join(" | ") + " |", "|" + names.concat(["gives"]).map(() => " --- |").join(""), row);
    return lines.join("\n");
  }
  const own = Array.isArray(entry.texts) ? entry.texts.find((x) => x && x.address === entry.address) : null;
  const first = own && typeof own.first === "number" ? own.first : entry.first;
  const after = (table.last === null ? table.header + 1 : table.last) - first;
  if (typeof first !== "number" || after < 0 || after >= lines.length || !/^\s*\|/.test(lines[after])) return null;
  lines.splice(after + 1, 0, row);
  return lines.join("\n");
}

// The tool is the one that ran, whatever the field holds now.
function stageToolExample(state, app) {
  return once(state, async () => {
    const tool = state.resultArgs.address;
    const read = await readBody(tool, app);
    if (read.refusal) return refuseSave(state, read.refusal);
    const table = await examplesTableOf(tool, app);
    if (table.refusal) return refuseSave(state, table.refusal);
    const text = withExampleRow(read.entry, read.text, state.resultEnv.result || {}, state.resultArgs.values, table);
    if (text === null) return refuseSave(state, { uiKey: "S.refusal.other" });
    stage(app, { op: "add_example", tool, text });
  });
}
