// Thing: the middle tab of a rule (its delivery and the question Why), of a table, a tool, a part, a record and any
// other kind. `renderRowAnswer` and `renderTableGrid` are also drawn by Try, read only: on that path they define no
// region of Thing and invalidate none.

import { renderRawCall } from "../components/call-details.js";
import { renderRefusalBox } from "../components/refusal.js";
import { el, formatCellValue } from "../dom.js";
import { t, hasMessage, reasonLabel } from "../messages.js";
import { navigate } from "../navigation.js";
import { isExportMode } from "../recorded.js";
import { declareRegions, invalidate, region } from "../render.js";
import { callTool } from "../rpc.js";
import { shownTitle } from "../titles.js";
import { renderEditableCell, renderRenewButton } from "./thing-edit.js";
import { gateSentence, nameOf, renderLinkList, section, thingLink } from "./thing-links.js";
import { toolInputs } from "./try-model.js";

declareRegions("thing.table", "thing.why");
// --- The middle tab of a rule ---

function deliveredCount(raw) {
  if (typeof raw.delivered_to === "number") return raw.delivered_to;
  return Array.isArray(raw.delivered_to) ? raw.delivered_to.length : null;
}

// The number `delivered_to` first, then one line per `delivered` line of `facts` whose rule is this one, each with
// its own `Why`, the reach, what the rule cites, and the question `Why` for any other way of working. A count that
// disagrees with `facts` is noticed by the load (thing.js), never by this draw.
export function renderRuleTab(entry, state, app) {
  const raw = entry.raw || {};
  const out = [];
  const count = deliveredCount(raw);
  if (count !== null) out.push(el("p", { class: "lead" }, t("S.thing.delivered_to", { n: count })));
  const facts = state.facts;
  if (facts && facts.ok) {
    const mine = facts.delivered.filter((d) => d.rule === entry.address).map((d) => d.way);
    if (mine.length > 0) out.push(renderLinkList(mine, facts.titles, (way) => whyButton(entry, state, app, String(way))));
  } else if (facts && facts.notInExport) {
    out.push(el("p", { class: "muted" }, t("S.chrome.not_in_export")));
  } else if (facts && facts.refusal) {
    out.push(renderRefusalBox(facts.refusal, app));
  }
  if (typeof raw.candidate_for === "number") out.push(el("p", { class: "muted" }, t("S.thing.candidate_for", { n: raw.candidate_for })));
  if (Array.isArray(raw.reach) && raw.reach.length > 0) out.push(section(t("S.thing.reach"), renderReachTable(raw.reach, app)));
  if (Array.isArray(raw.rule_references) && raw.rule_references.length > 0) {
    out.push(section(t("S.thing.rule_references"), renderLinkList(raw.rule_references, app.titles)));
  }
  if (!isExportMode()) out.push(renderWhyForm(entry, state, app));
  out.push(region("thing.why", el("div", { "data-region": "thing.why" }), () => (state.whyResult ? renderWhyResult(state.whyResult, app) : null)));
  return out;
}

// `Why` beside a way of working the rule is delivered to: the question asked for that way, with no name to type.
function whyButton(entry, state, app, way) {
  return el(
    "button",
    {
      type: "button",
      class: "btn btn-sm",
      "data-el": "thing-why-way",
      "aria-label": t("S.thing.why_of", { way: shownTitle({ address: way }, app.titles) }),
      onClick: () => {
        state.whyTarget = way;
        return askWhy(entry, state, app);
      }
    },
    t("S.thing.why_btn")
  );
}

async function askWhy(entry, state, app) {
  if (!state.whyTarget.trim()) return;
  const res = await callTool("why", { rule: entry.address, way_of_working: state.whyTarget.trim() }, app.rpcCtx());
  state.whyResult = res.envelope;
  invalidate("thing.why");
}

function renderWhyForm(entry, state, app) {
  const ways = new Set();
  for (const th of app.cachedThings || []) if (th.kind === "way of working") ways.add(th.address);
  if (state.facts && state.facts.ok) for (const d of state.facts.delivered) ways.add(d.way);
  return el(
    "form",
    {
      class: "inline-form",
      "data-el": "thing-why-form",
      onSubmit: (ev) => {
        ev.preventDefault();
        return askWhy(entry, state, app);
      }
    },
    el("label", { class: "field-label", for: "thing-why-input" }, t("S.thing.why_label")),
    el(
      "div",
      { class: "row-inline" },
      el("input", {
        type: "text",
        id: "thing-why-input",
        class: "input",
        "data-el": "thing-why-input",
        list: "thing-why-ways",
        value: state.whyTarget,
        onInput: (ev) => {
          state.whyTarget = ev.target.value;
        }
      }),
      el("datalist", { id: "thing-why-ways" }, Array.from(ways).sort().map((w) => el("option", { value: w }, shownTitle({ address: w }, app.titles)))),
      el("button", { type: "submit", class: "btn", "data-el": "thing-why-submit" }, t("S.thing.why_btn"))
    )
  );
}

// The reach of a rule: one row per part, with the ways of working it is delivered to and replaced in.
export function renderReachTable(reach, app) {
  const head = el("tr", {}, el("th", { scope: "col" }, t("S.kind.part")), el("th", { scope: "col" }, t("S.thing.delivered")), el("th", { scope: "col" }, t("S.thing.replaced")));
  const partName = (a) => (a === "." ? nameOf(app)(".") : shownTitle({ address: a, kind: "part" }, app.titles));
  const rows = reach.map((r) => {
    const [part, col1, col2] = Array.isArray(r) ? [r[0], r[1], r[2]] : [r.x ?? r.part, r.answer ?? r.delivered, r.replacer ?? r.replaced];
    return el("tr", {}, el("td", {}, partName(part)), el("td", {}, String(col1 ?? "-")), el("td", {}, String(col2 ?? "-")));
  });
  return el("div", { class: "table-scroll" }, el("table", { class: "data-table" }, el("thead", {}, head), el("tbody", {}, rows)));
}

// The words of an edge kind of the format: `cites`, `hands-to`, `replaces`...
export function edgeLabel(kind) {
  const key = "S.edge." + String(kind);
  return hasMessage(key) ? t(key) : String(kind);
}

// The answer first, in a whole sentence; then what explains it, as named facts, never numbered.
export function renderWhyResult(env, app) {
  if (!env.ok) return renderRefusalBox(env.refusal, app);
  const r = env.result || {};
  const answerKey = "S.why.answer." + String(r.answer || "").replace(/[^a-z]+/g, "_");
  const rows = [];
  const add = (labelKey, value) => rows.push(el("dt", {}, t(labelKey)), el("dd", {}, value));
  if (r.reason) add("S.why.reason", reasonLabel(r.reason, nameOf(app)));
  if (r.replacer) add("S.why.replacer", thingLink(r.replacer, app.titles));
  if (Array.isArray(r.scope) && r.scope.length > 0) {
    const scopeText = (/** @type {string | string[] | { target?: string }} */ x) => {
      if (Array.isArray(x)) return String(x[0]);
      if (x && typeof x === "object") return String(x.target ?? "");
      return String(x);
    };
    add(
      "S.why.scope",
      el("ul", { class: "plain-list" }, r.scope.map((/** @type {string | string[] | { target?: string }} */ x) => el("li", {}, scopeText(x))))
    );
  }
  if (Array.isArray(r.chain) && r.chain.length > 0) {
    const chainAddr = (/** @type {string | string[] | { part?: string }} */ c) => {
      if (Array.isArray(c)) return c[0];
      if (c && typeof c === "object") return c.part;
      return c;
    };
    add(
      "S.why.chain",
      r.chain.map((/** @type {string | string[] | { part?: string }} */ c) => shownTitle({ address: chainAddr(c), kind: "part" }, app.titles)).join(" > ")
    );
  }
  return el(
    "div",
    { class: "why-result", role: "status" },
    el("p", { class: "lead" }, t(answerKey, { way: shownTitle({ address: r.way_of_working }, app.titles) })),
    rows.length > 0 ? el("dl", { class: "facts-dl why-dl" }, rows) : null,
    renderRawCall(r)
  );
}

// --- The middle tab of a table, a tool, a part, a record and anything else ---

// The grid of a table. Thing draws the same grid, editable, in its region `thing.table`; Try draws it read only.
export function renderTableGrid(entry, state, editable) {
  return el("div", { class: "table-scroll", "data-el": "thing-table-grid" }, tableOf(entry, state, editable));
}

function tableOf(entry, state, editable) {
  const header = Array.isArray(entry.header) ? entry.header : [];
  const rows = Array.isArray(entry.rows) ? entry.rows : [];
  const answering = typeof entry.raw?.row === "number" ? entry.raw.row : null;
  const cell = (row, rIdx, cIdx) => (editable ? renderEditableCell(entry, state, row, rIdx, cIdx, header) : el("td", {}, formatCellValue(row.cells[cIdx])));
  return el(
    "table",
    { class: "data-table" },
    el("thead", {}, el("tr", {}, header.map((h) => el("th", { scope: "col" }, h)))),
    el(
      "tbody",
      {},
      rows.map((row, rIdx) => el("tr", { class: answering !== null && row.line === answering ? "row-answering" : "" }, row.cells.map((_, cIdx) => cell(row, rIdx, cIdx))))
    )
  );
}

export function renderTableTab(entry, state) {
  const parts = [];
  if (Array.isArray(entry.header) && Array.isArray(entry.rows)) {
    const editable = !isExportMode();
    const host = el("div", { class: "table-scroll", "data-el": "thing-table-grid" });
    // How to edit a cell is said above the grid, before the person looks for it; the row `else` under it, as Try
    // says it.
    if (editable) parts.push(el("p", { class: "hint", "data-el": "thing-cell-hint" }, t("S.thing.cell_hint")));
    parts.push(editable ? region("thing.table", host, () => tableOf(entry, state, true)) : renderTableGrid(entry, state, false));
    if (entry.rows.some((row) => Array.isArray(row.cells) && row.cells.includes("else"))) parts.push(el("p", { class: "hint" }, t("S.thing.rows_else")));
  }
  parts.push(...renderRowAnswer(entry.raw || {}));
  return parts;
}

// The row that answers, in one sentence: the values given quoted, the row named by its key cells as the table
// writes them (`else` for the row of every other value), and what it decides (`decides`).
export function renderRowAnswer(raw) {
  const decides = Array.isArray(raw.decides)
    ? raw.decides.map((d) => (Array.isArray(d) ? String(d[0]) + " = " + String(d[1] ?? "") : String(d))).join(", ")
    : "";
  const keys = Array.isArray(raw.keys) ? raw.keys.filter(Array.isArray) : [];
  if (raw.matched === "else") {
    const given = keys.map((k) => k[2]).filter((v) => v !== undefined && v !== null && v !== "").map((v) => t("S.chrome.quoted", { v: String(v) }));
    return [el("p", { class: "answer-line", role: "status" }, t(given.length === 1 ? "S.try.row_else" : "S.try.row_else_many", { values: given.join(", ") || "-", decides: decides || "-" }))];
  }
  if (keys.length === 0 && !decides) return [];
  return [el("p", { class: "answer-line", role: "status" }, t("S.try.row_answer", { row: keys.map((k) => String(k[1])).join(", ") || "-", decides: decides || "-" }))];
}

function exampleRow(entry, ex, app) {
  // `at` gives an example as [address, inputs, expected], the inputs as a list or as one text cut at LF.
  const values = Array.isArray(ex[1]) ? ex[1].map((v) => (Array.isArray(v) ? v[0] : v)) : typeof ex[1] === "string" ? ex[1].split("\n") : [];
  const tryIt = () => {
    app.tryPrefill = { mode: "tool", address: entry.address, values: values.map(String) };
    navigate("try", {});
  };
  return el(
    "tr",
    {},
    el("td", { class: "mono example-value" }, values.join(", ")),
    el("td", { class: "mono example-value" }, formatCellValue(ex[2])),
    el("td", {}, !isExportMode() && app.tools.has("run") ? el("button", { type: "button", class: "btn", onClick: tryIt }, t("S.thing.try_this")) : null)
  );
}

export function renderToolTab(entry, app) {
  const raw = entry.raw || {};
  const out = [];
  const fields = Array.isArray(raw.fields) ? raw.fields : [];
  const inputs = toolInputs(entry);
  if (inputs.length > 0) {
    out.push(section(t("S.thing.inputs"), el("ul", {}, inputs.map((i) => el("li", {}, el("code", { class: "mono" }, i.name), i.hint ? el("span", { class: "field-hint" }, i.hint) : null)))));
  }
  const effect = fields.find((f) => Array.isArray(f) && f[0] === "Effect");
  if (effect) out.push(el("p", { class: "effect-line" }, t("S.thing.effect", { effect: String(effect[1] ?? "") })));
  // Where the person's yes will be asked when this tool runs: its gate, under its Effect: line.
  const gate = gateSentence(raw, entry.address);
  if (gate) out.push(el("p", { class: "effect-line" }, gate));
  const examples = Array.isArray(raw.examples) ? raw.examples : [];
  if (examples.length === 0) {
    out.push(el("p", { class: "muted" }, t("S.thing.none")));
    return out;
  }
  const head = el("tr", {}, el("th", { scope: "col" }, t("S.thing.example_inputs")), el("th", { scope: "col" }, t("S.thing.example_expected")), el("th", { scope: "col" }, ""));
  // The values wrap inside their cells, so that the button of each row stays inside the table at any width.
  out.push(el("div", { class: "table-scroll" }, el("table", { class: "data-table examples-table" }, el("thead", {}, head), el("tbody", {}, examples.map((ex) => exampleRow(entry, ex, app))))));
  return out;
}

export function renderPartTab(entry, app) {
  const raw = entry.raw || {};
  const out = [];
  const list = (key, label) => {
    if (Array.isArray(raw[key]) && raw[key].length > 0) out.push(section(label, renderLinkList(raw[key], app.titles)));
  };
  list("parts", t("S.folder.parts"));
  list("rules", t("S.thing.rules"));
  list("ways_of_working", t("S.thing.ways"));
  list("followed-only", t("S.thing.ways_followed_only"));
  list("information", t("S.kind.information"));
  if (out.length === 0) out.push(el("p", { class: "muted" }, t("S.thing.none")));
  return out;
}

export function renderSourceTab(entry, app) {
  const raw = entry.raw || {};
  const out = [];
  out.push(el("p", {}, t("S.thing.source_lines", { file: raw.file || "-", first: raw.first ?? "-", last: raw.last ?? "-" })));
  if (Array.isArray(raw.meta) && raw.meta.length > 0) {
    out.push(section(t("S.thing.meta"), el("dl", { class: "facts-dl" }, raw.meta.flatMap((m) => [el("dt", {}, String(m[0])), el("dd", {}, formatCellValue(m[1]))]))));
  }
  out.push(section(t("S.thing.linked_from"), renderLinkList(raw.linked_from || [], app.titles)));
  return out;
}

// A record: `at` gives the way of working (the edge `records`), the digest the record holds (`recorded_need`),
// the digest of that way today (`need_today`) and `current` (`yes` or `no`).
export function renderRecordTab(entry, state, app) {
  const raw = entry.raw || {};
  const isBehind = raw.current === "no";
  const recordsEdge = Array.isArray(raw.links) ? raw.links.find((l) => Array.isArray(l) && l[0] === "records") : null;
  const facts = [];
  if (recordsEdge) facts.push(el("dt", {}, t("S.thing.record.under")), el("dd", {}, thingLink(String(recordsEdge[1]), app.titles)));
  if (raw.recorded_need) facts.push(el("dt", {}, t("S.thing.record.recorded")), el("dd", { class: "mono" }, String(raw.recorded_need)));
  if (isBehind && raw.need_today) facts.push(el("dt", {}, t("S.thing.record.today")), el("dd", { class: "mono" }, String(raw.need_today)));
  return [
    facts.length > 0 ? el("dl", { class: "facts-dl" }, facts) : null,
    el(
      "div",
      { class: "record-status row-actions", "data-el": "thing-record-status" },
      el("span", {}, isBehind ? t("S.thing.record.behind") : t("S.thing.record.current")),
      isBehind && !isExportMode() ? renderRenewButton(state) : null
    ),
    ...renderSourceTab(entry, app)
  ];
}
