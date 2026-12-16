// What the screens show of one thing beside the answer of `at`: its field and meta lines, its links both ways, the
// references of its lines, the reach of a rule, the examples of a tool, the rows of a table and what the row asked
// decides. The answer of `at` (Part 1 of the program text, I.5.3) holds the texts, the delivery lines and the walk;
// every other fact is a line of `facts`, read once per state here, in one call that an export records.

import { callTool } from "./rpc.js";
import { app } from "./state.js";
import { compareUtf8Bytes } from "./text.js";

// The relations of the one call of `facts` the thing screens read.
export const THING_RELATIONS = ["candidate", "delivered", "edge", "example", "field", "meta", "name", "need", "not-offered", "object", "part", "ref", "replaced", "row", "uses"];

/**
 * The lines of THING_RELATIONS for the state the page shows, once per root and baseline digest: `{ ok, lines }`, or
 * `{ ok: false, refusal, notInExport }`.
 * @param {any} ctx
 */
export async function loadThingFacts(ctx) {
  const key = ((ctx && ctx.root) || "") + "|" + (app.baseline.digest || "");
  if (app.thingFacts.key === key && app.thingFacts.value && app.baseline.digest) return app.thingFacts.value;
  const res = await callTool("facts", { relations: THING_RELATIONS }, ctx, { silent: true });
  if (res.notInExport) return { ok: false, notInExport: true, refusal: null, lines: [] };
  const env = res.envelope;
  if (!env.ok || !env.result || !Array.isArray(env.result.lines)) return { ok: false, notInExport: false, refusal: env.refusal || null, lines: [] };
  const lines = env.result.lines.map((/** @type {any} */ l) => (typeof l === "string" ? JSON.parse(l) : l)).filter(Array.isArray);
  const value = { ok: true, notInExport: false, refusal: null, lines };
  app.thingFacts = /** @type {any} */ ({ key, value });
  return value;
}

/** @typedef {any[]} Line a line of the facts as its JSON array */

/** Two rows by their last member, a line number. @param {any[]} a @param {any[]} b */
const byLine = (a, b) => a[a.length - 1] - b[b.length - 1];

/**
 * The entry of an answer of `at` (an envelope adapted by envelope.js) completed with the facts of its thing; null
 * where there is no entry. A refusal of `facts` is the refusal of the whole read, never an entry drawn without them.
 * @param {any} env @param {any} ctx
 * @returns {Promise<{ entry: any, refusal: any }>}
 */
export async function thingOfAnswer(env, ctx) {
  const entries = env && env.ok && env.result && Array.isArray(env.result.entries) ? env.result.entries : [];
  const entry = entries[0] || null;
  if (!entry) return { entry: null, refusal: null };
  const facts = await loadThingFacts(ctx);
  if (facts.notInExport) return { entry: null, refusal: { uiKey: "S.chrome.not_in_export" } };
  if (!facts.ok) return { entry: null, refusal: facts.refusal || { uiKey: "S.refusal.other" } };
  return { entry: completeThing(entry, facts.lines), refusal: null };
}

/**
 * An entry of `at` (envelope.js) with what the facts say of its thing: its `raw` gains the members of factsOfThing,
 * and the entry its kind, part, title, the sentence under it, its `Effect:` line, its `Due:` lines, and for a table or
 * a row the header and rows the page draws. Changes the entry in place and returns it.
 * @param {any} entry @param {any[][]} lines
 */
export function completeThing(entry, lines) {
  const facts = factsOfThing(entry, lines);
  const raw = Object.assign(entry.raw || {}, facts);
  entry.raw = raw;
  const field = (/** @type {string} */ name) => {
    const row = raw.fields.find((/** @type {any[]} */ f) => f[0] === name);
    return row ? String(row[1] ?? "") : "";
  };
  entry.kind = facts.kind;
  entry.fields = raw.fields;
  if (facts.part !== undefined) entry.part = facts.part;
  entry.title = field("title") || entry.title || "";
  entry.summary = field("Use when") || facts.description || entry.summary || "";
  entry.effect = field("Effect") || entry.effect || "";
  entry.due = raw.fields.filter((/** @type {any[]} */ f) => f[0] === "Due").map((/** @type {any[]} */ f) => {
    const value = String(f[1] || "").trim();
    const day = value.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? { date: day, words: value.slice(10).trim() } : { date: value, words: "" };
  });
  if (Array.isArray(raw.header) && Array.isArray(raw.rows) && raw.header.length > 0) {
    const cell = (/** @type {any} */ c) => (Array.isArray(c) ? c.join(", ") : String(c ?? ""));
    entry.header = raw.header.map(cell);
    entry.rows = raw.rows.map((/** @type {any[]} */ r) => ({ line: r[0], cells: r[1].map(cell) }));
  }
  return entry;
}

/**
 * What the facts say of the thing an entry of `at` names, in the members the screens read: `kind` (a passage, a
 * record, a table, a row, an example and a file apart), `part`, `first`, `last`, `description`, `names`, `fields`,
 * `meta`, `links`, `linked_from`, `references`, `used_by`, for a rule `candidate_for`, `delivered_to`, `reach` and
 * `rule_references`, for a tool or a part `examples`, for a part what it holds (partHoldings), for a record its need then and now, for a table its `header` and
 * `rows`, for a row its `table`, `row`, `keys`, `decides` and `matched`.
 * @param {any} entry an entry adapted from the answer of `at` (envelope.js) @param {Line[]} lines the facts lines
 * @returns {Record<string, any>}
 */
function factsOfThing(entry, lines) {
  const a = String(entry.address || "");
  const of = (/** @type {string} */ rel) => lines.filter((l) => l[0] === rel);
  const texts = Array.isArray(entry.texts) ? entry.texts : [];
  const out = identityOf(entry, a, lines);
  if (out.first === undefined && texts[0]) Object.assign(out, { first: texts[0].first, last: texts[0].last });
  const isTable = out.kind === "table";
  out.names = of("name").filter((l) => l[1] === a).map((l) => [l[2]]);
  out.fields = of("field").filter((l) => l[1] === a).map((l) => [l[2], l[3], l[4]]).sort(byLine);
  out.meta = of("meta").filter((l) => l[1] === a).map((l) => [l[2], l[3], l[4]]).sort(byLine);
  const edges = of("edge");
  out.links = edges.filter((l) => l[1] === a).map((l) => [l[2], l[3]]);
  out.linked_from = edges.filter((l) => l[3] === a || (isTable && l[3].startsWith(a + "["))).map((l) => [l[1], l[2]]);
  out.references = referencesOf(of("ref"), entry.file, out);
  out.used_by = usedByOf(lines)(a, isTable).map((u) => [u]);
  Object.assign(out, membersOfKind(out, a, lines, texts));
  return out;
}

/**
 * The ways of working that use a thing (program 2.7, `used_by`): those with a `uses` line on its address or, for a
 * table, on one of its rows, each once, in the order of their first line. Returned as a function of the address, so
 * that a list of things reads the lines once.
 * @param {Line[]} lines @returns {(address: string, isTable: boolean) => string[]}
 */
function usedByOf(lines) {
  /** @type {Map<string, [number, string][]>} */
  const direct = new Map();
  /** @type {Map<string, [number, string][]>} */
  const viaRows = new Map();
  const add = (/** @type {Map<string, [number, string][]>} */ map, /** @type {string} */ key, /** @type {[number, string]} */ use) => map.set(key, (map.get(key) ?? []).concat([use]));
  lines.forEach((l, i) => {
    if (l[0] !== "uses") return;
    add(direct, l[2], [i, l[1]]);
    const at = String(l[2]).indexOf("[");
    if (at > 0) add(viaRows, l[2].slice(0, at), [i, l[1]]);
  });
  return (address, isTable) => {
    const uses = (direct.get(address) ?? []).concat(isTable ? viaRows.get(address) ?? [] : []).sort((x, y) => x[0] - y[0]);
    return [...new Set(uses.map((u) => u[1]))];
  };
}

/**
 * What a card shows of each thing beside the row of `find` (program 5.11, zone 4): `examples`, the number of `tests`
 * edges that name a way of working and of `example` lines of a tool, and `usedBy`, what `used_by` gives a thing.
 * @param {Line[]} lines @returns {{ examples: (address: string, kind: string) => number | null, usedBy: (address: string, isTable: boolean) => string[] }}
 */
export function countsOfThings(lines) {
  /** @type {Map<string, number>} */
  const tests = new Map();
  /** @type {Map<string, number>} */
  const ofTool = new Map();
  const count = (/** @type {Map<string, number>} */ map, /** @type {string} */ key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const l of lines) {
    if (l[0] === "edge" && l[2] === "tests") count(tests, l[3]);
    if (l[0] === "example" && l[2] === "tool" && String(l[1]).indexOf("[") > 0) count(ofTool, l[1].slice(0, l[1].indexOf("[")));
  }
  const examples = (/** @type {string} */ address, /** @type {string} */ kind) => {
    if (kind === "way of working") return tests.get(address) ?? 0;
    if (kind === "tool") return ofTool.get(address) ?? 0;
    return null;
  };
  return { examples, usedBy: usedByOf(lines) };
}

/**
 * What an address names, by the facts: its kind, and its part and lines where an object, a row or an example line
 * gives them.
 * @param {any} entry @param {string} a @param {Line[]} lines @returns {Record<string, any>}
 */
function identityOf(entry, a, lines) {
  const objects = new Map(lines.filter((l) => l[0] === "object").map((l) => [l[1], l]));
  const obj = objects.get(a);
  const rowAt = a.indexOf("[");
  const table = !obj && rowAt > 0 && objects.has(a.slice(0, rowAt)) ? a.slice(0, rowAt) : null;
  const example = lines.find((l) => l[0] === "example" && l[1] === a);
  if (entry.label === "part") return { kind: "part" };
  if (example) return { kind: "example", part: example[3], first: example[5], last: example[5], type: example[2], expected: example[7] };
  if (table) return { kind: "row", part: /** @type {Line} */ (objects.get(table))[3], table };
  if (!obj) return { kind: "file" };
  const fields = lines.filter((l) => l[0] === "field" && l[1] === a);
  return { kind: kindOfObject(obj, fields), part: obj[3], first: obj[5], last: obj[6], description: obj[7] === "" ? null : obj[7], digest: obj[8] };
}

/**
 * The references written in the lines of the thing, or in all its file for a whole file, by line then column.
 * @param {Line[]} refs @param {string} file @param {Record<string, any>} out
 */
function referencesOf(refs, file, out) {
  const whole = out.kind === "file" || out.kind === "information";
  const inLines = (/** @type {Line} */ l) => l[2] >= (out.first ?? 0) && l[2] <= (out.last ?? Infinity);
  return refs
    .filter((l) => l[1] === file && (whole || inLines(l)))
    .sort((x, y) => x[2] - y[2] || x[3] - y[3])
    .map((l) => [l[2], l[3], l[4], l[5], l[6]]);
}

/**
 * The members of one kind: the reach of a rule, the examples of a tool or a part, a record, a table, a row.
 * @param {Record<string, any>} out @param {string} a @param {Line[]} lines @param {any[]} texts
 * @returns {Record<string, any>}
 */
function membersOfKind(out, a, lines, texts) {
  const examples = lines.filter((l) => l[0] === "example");
  if (out.kind === "rule") return ruleReach(a, lines);
  if (out.kind === "tool") return { examples: examples.filter((l) => l[2] === "tool" && l[1].startsWith(a + "[")).map((l) => [l[1], l[6], l[7]]) };
  if (out.kind === "part") return Object.assign(partHoldings(a, lines), { examples: examples.filter((l) => l[3] === a).map((l) => [l[1]]) });
  if (out.kind === "record") return recordNeed(a, lines);
  if (out.kind === "table") return tableRows(a, lines);
  if (out.kind === "row") return Object.assign(tableRows(out.table, lines), rowDecision(out.table, a, texts[0] ? texts[0].first : null, lines));
  return {};
}

/**
 * What a part holds (program 5, the members of a part): its parts with their titles, its rules with the number of
 * ways of working each is delivered to, its ways of working with the number of rules delivered to each, those followed
 * only apart (`followed-only`, the `not-offered` lines), and its files of information; each list in byte order.
 * @param {string} part @param {Line[]} lines @returns {Record<string, any[]>}
 */
function partHoldings(part, lines) {
  const byFirst = (/** @type {any[]} */ x, /** @type {any[]} */ y) => compareUtf8Bytes(String(x[0]), String(y[0]));
  const count = (/** @type {number} */ at, /** @type {string} */ x) => lines.filter((l) => l[0] === "delivered" && l[at] === x).length;
  const followedOnly = new Set(lines.filter((l) => l[0] === "not-offered").map((l) => l[1]));
  const held = lines.filter((l) => l[0] === "object" && l[3] === part);
  const of = (/** @type {string} */ kind) => held.filter((l) => l[2] === kind);
  const ways = of("way");
  return {
    parts: lines.filter((l) => l[0] === "part" && l[2] === part).map((l) => [l[1], l[3]]).sort(byFirst),
    rules: of("rule").map((l) => [l[1], l[7], count(1, l[1])]).sort(byFirst),
    ways_of_working: ways.filter((l) => !followedOnly.has(l[1])).map((l) => [l[1], l[7], count(2, l[1])]).sort(byFirst),
    "followed-only": ways.filter((l) => followedOnly.has(l[1])).map((l) => [l[1], l[7]]).sort(byFirst),
    // A passage is part of its file: the file stands for it.
    information: of("information").filter((l) => !String(l[1]).includes("#")).map((l) => [l[1]]).sort(byFirst)
  };
}

/** The kind the page names an object by. @param {Line} obj @param {Line[]} fields @returns {string} */
function kindOfObject(obj, fields) {
  if (obj[2] === "way") return "way of working";
  if (obj[2] !== "information") return obj[2];
  const tokens = new Set(fields.map((f) => f[2]));
  if (tokens.has("Table")) return "table";
  if (tokens.has("Record")) return "record";
  return String(obj[1]).includes("#") ? "passage" : "information";
}

/**
 * The reach of a rule: its candidate and delivered counts, per part of the ways it reaches, and what it cites.
 * @param {string} rule @param {Line[]} lines
 */
function ruleReach(rule, lines) {
  const objects = new Map(lines.filter((l) => l[0] === "object").map((l) => [l[1], l]));
  const of = (/** @type {string} */ rel) => lines.filter((l) => l[0] === rel && l[1] === rule);
  /** @type {Map<string, { del: number, rep: number }>} */
  const byPart = new Map();
  const at = (/** @type {string} */ x) => {
    const o = objects.get(x);
    const p = o ? o[3] : x;
    const counts = byPart.get(p) ?? { del: 0, rep: 0 };
    byPart.set(p, counts);
    return counts;
  };
  const cands = of("candidate");
  const dels = of("delivered");
  for (const c of cands) at(c[2]);
  for (const d of dels) at(d[2]).del++;
  for (const r of of("replaced")) at(r[2]).rep++;
  const kindOf = (/** @type {string} */ x) => {
    const o = objects.get(x);
    if (o) return kindOfObject(o, lines.filter((l) => l[0] === "field" && l[1] === x));
    return x.includes("[") ? "row" : "part";
  };
  const byFirst = (/** @type {any[]} */ x, /** @type {any[]} */ y) => compareUtf8Bytes(String(x[0]), String(y[0]));
  return {
    candidate_for: cands.length,
    delivered_to: dels.length,
    reach: [...byPart.entries()].sort(byFirst).map(([p, v]) => [p, v.del, v.rep]),
    rule_references: of("edge").filter((l) => l[2] !== "replaces" && l[2] !== "applies-to").map((l) => [l[3], kindOf(l[3])]).sort(byFirst)
  };
}

/**
 * A record: the need it recorded, the need of its way of working today, and whether the two are the same.
 * @param {string} record @param {Line[]} lines
 */
function recordNeed(record, lines) {
  const field = lines.find((l) => l[0] === "field" && l[1] === record && l[2] === "Record");
  const edge = lines.find((l) => l[0] === "edge" && l[1] === record && l[2] === "records");
  const need = edge ? lines.find((l) => l[0] === "need" && l[1] === edge[3]) : null;
  const recorded = field ? field[3] : null;
  const today = need ? need[2] : null;
  return { recorded_need: recorded, need_today: today, current: recorded !== null && recorded === today ? "yes" : "no" };
}

/**
 * The header and the rows of a table, each cell a list of one, as the screens draw them.
 * @param {string} table @param {Line[]} lines
 */
function tableRows(table, lines) {
  const rows = lines.filter((l) => l[0] === "row" && l[1] === table);
  const header = rows.find((l) => l[3] === "header");
  return {
    header: (header ? header.slice(4) : []).map((/** @type {any} */ c) => [c]),
    rows: rows.filter((l) => l[3] === "row").sort((x, y) => x[2] - y[2]).map((l) => [l[2], l.slice(4).map((/** @type {any} */ c) => [c])])
  };
}

/**
 * What the row that answers decides: its key cells against the values asked, and its decided cells. Which row answers
 * is the program's answer, the line of the text `at` gives for the row; the page reads its cells and decides nothing.
 * Facts that lack the row line, a header column or the `Table:` field are a defect of the program, said as one,
 * never drawn as an empty cell.
 * @param {string} table @param {string} address @param {number | null} line @param {Line[]} lines
 */
export function rowDecision(table, address, line, lines) {
  const rows = lines.filter((l) => l[0] === "row" && l[1] === table);
  const header = rows.find((l) => l[3] === "header");
  const answer = rows.find((l) => l[3] === "row" && l[2] === line);
  if (!header || !answer) throw new Error(`no row line for ${address} at line ${line}`);
  const fieldList = (/** @type {string} */ token) => {
    const f = lines.find((l) => l[0] === "field" && l[1] === table && l[2] === token);
    return f ? String(f[3]).split(",").map((x) => x.trim()) : null;
  };
  const keyColumns = fieldList("Table");
  if (!keyColumns) throw new Error(`no Table field for ${table}`);
  const names = header.slice(4);
  const cell = (/** @type {string} */ col) => {
    const i = names.indexOf(col);
    if (i === -1 || 4 + i >= answer.length) throw new Error(`no column ${col} in the header of ${table}`);
    return answer[4 + i];
  };
  const values = address.slice(address.indexOf("[") + 1, -1).split(",");
  if (values.length !== keyColumns.length) throw new Error(`${address} gives ${values.length} values for ${keyColumns.length} key columns`);
  const keys = keyColumns.map((col, i) => [col, cell(col), values[i]]);
  const decides = (fieldList("Decides") || []).map((col) => [col, cell(col)]);
  return { table, row: line, matched: keys.some((k) => k[1] === "else") ? "else" : "key", keys, decides };
}
