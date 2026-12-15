// Thing: the tab Details, every member of the answer of `at` read only, each said in the words of the page.

import { el, formatCellValue } from "../dom.js";
import { t, kindLabel, reasonLabel, memberLabel } from "../messages.js";
import { isExportMode } from "../recorded.js";
import { sameWords, shownTitle, toolName } from "../titles.js";
import { renderFieldRows } from "./thing-edit.js";
import { nameOf } from "./thing-links.js";
import { edgeLabel, renderReachTable } from "./thing-middle.js";
// How the members that name things are said: a kind by its name, an address by its title, a link by the words of
// its edge, a reference by its line. Their JSON stays in the program's raw answer. What a rule cites is said once,
// under `rule_references`, with the lines of its text that cite it.
function memberWords(raw, app, citedLines) {
  const name = (a) => shownTitle({ address: String(a) }, app.titles);
  const listed = (row) => name(Array.isArray(row) ? row[0] : row);
  return {
    kind: (v) => kindLabel(v),
    part: (v) => (v === "." ? nameOf(app)(".") : name(v)),
    links: (row) => edgeLabel(row[0]) + " " + name(row[1]),
    linked_from: (row) => name(row[0]) + (row[1] ? " · " + edgeLabel(row[1]) : ""),
    references: (row) => [t("S.thing.ref_line", { line: row[0], target: name(row[4]) }), referenceUse(row[3])],
    rule_references: (row) =>
      name(row[0]) + (row[1] ? " · " + kindLabel(row[1]) : "") + (citedLines.has(String(row[0])) ? " · " + t("S.thing.cited_at", { lines: citedLines.get(String(row[0])).join(", ") }) : ""),
    uses: (row) => name(row[0]) + (row[1] ? " · " + kindLabel(row[1]) : ""),
    applicable_rules: listed,
    used_by: listed,
    chain: (row) => nameOf(app)(row[0]) + (row[1] ? " · " + row[1] : ""),
    delivered: (row) => name(row[0]) + (row[2] ? " · " + reasonLabel(row[2], nameOf(app)) : ""),
    tools: listed,
    current: (v) => yesOrNo(v === "yes")
  };
}

function yesOrNo(yes) {
  return t(yes ? "S.value.yes" : "S.value.no");
}

// How a reference is used, said after its line when it is not a plain link: a reference of an examples file by the
// kind `example`, any other by the token of its field line, quoted as the file writes it.
function referenceUse(use) {
  if (!use || use === "link") return null;
  if (use === "example") return " · " + kindLabel("example");
  return [" · ", el("code", { class: "field-token" }, use + ":")];
}

// A value of a list member as one line: the values of an example, which the program gives one per line, are said
// as the Examples tab says them, separated by commas.
function cellWords(x) {
  return typeof x === "string" && x !== "" ? x.replace(/\r?\n/g, ", ") : formatCellValue(x);
}

// The value of one member: scalars as text (in mono type only for an address, a path or a command), lists as
// lists, an object as `name: value` pairs.
function memberValue(k, v, raw, worded, app) {
  const MONO = new Set(["address", "file", "path", "script", "connector"]);
  if (k === "delivered_to" && typeof v === "number" && typeof raw.candidate_for === "number") return el("dd", {}, t("S.thing.delivered_of", { n: v, of: raw.candidate_for }));
  if (k === "reach" && Array.isArray(v) && v.length > 0) return el("dd", {}, renderReachTable(v, app));
  if (worded[k] && Array.isArray(v) && v.length > 0) return el("dd", {}, el("ul", { class: "plain-list" }, v.map((item) => el("li", {}, Array.isArray(item) ? worded[k](item) : worded[k]([item])))));
  if (worded[k] && typeof v === "string") return el("dd", {}, worded[k](v));
  if (typeof v === "boolean") return el("dd", {}, yesOrNo(v));
  if (Array.isArray(v)) {
    if (v.length === 0) return el("dd", {}, el("span", { class: "muted" }, "-"));
    return el("dd", {}, el("ul", { class: "plain-list" }, v.map((item) => el("li", { class: "mono" }, Array.isArray(item) ? item.map(cellWords).join(" · ") : cellWords(item)))));
  }
  if (typeof v === "object") {
    const pair = ([kk, vv]) => memberLabel(kk) + ": " + (vv !== null && typeof vv === "object" ? Object.values(vv).map((x) => formatCellValue(x)).join(" · ") : formatCellValue(vv));
    return el("dd", {}, Object.entries(v).map(pair).join(" · ") || "-");
  }
  return el("dd", { class: MONO.has(k) ? "mono" : "" }, String(v));
}

// The members of the result that Details lists, as [name, value], and the lines of the text that cite each
// address of `rule_references`. `delivered_to` and `candidate_for` of a rule are said together; `links` and
// `references` keep only what the lines of `rule_references` do not already say; a description that is the title
// of the thing (or, for a way of working, its `Use when:` line, which the field row says) is not said twice. A pure
// function of the answer and the titles.
export function shownMembers(entry, titles) {
  const raw = entry.raw || {};
  const skip = new Set(["texts", "fields", "meta", "header", "rows", "walk"]);
  const together = typeof raw.delivered_to === "number" && typeof raw.candidate_for === "number";
  const cited = new Set(Array.isArray(raw.rule_references) ? raw.rule_references.map((r) => String(Array.isArray(r) ? r[0] : r)) : []);
  const citedLines = new Map();
  for (const r of Array.isArray(raw.references) ? raw.references : []) {
    if (Array.isArray(r) && cited.has(String(r[4]))) citedLines.set(String(r[4]), (citedLines.get(String(r[4])) || []).concat([r[0]]));
  }
  const notCited = { links: (row) => !(Array.isArray(row) && cited.has(String(row[1]))), references: (row) => !(Array.isArray(row) && cited.has(String(row[4]))) };
  const shownName = shownTitle({ address: entry.address }, titles);
  const useWhen = (Array.isArray(raw.fields) ? raw.fields : []).filter((f) => Array.isArray(f) && f[0] === "Use when").map((f) => String(f[1] ?? ""));
  const saysAgain = (v) => v === shownName || v === entry.title || sameWords(toolName(v), shownName) || useWhen.some((w) => sameWords(w, v));
  const members = [];
  for (const [k, v] of Object.entries(raw)) {
    if (skip.has(k) || v === null || v === undefined || (together && k === "candidate_for")) continue;
    if (k === "description" && typeof v === "string" && saysAgain(v)) continue;
    const kept = notCited[k] && Array.isArray(v) && cited.size > 0 ? v.filter(notCited[k]) : v;
    // An empty list says nothing: its row is left out rather than drawn with a dash.
    if (Array.isArray(kept) && kept.length === 0) continue;
    members.push([k, kept]);
  }
  return { members, citedLines };
}

// The members a person rarely reads (fingerprints, the chain of parts): listed under a closed group of their own,
// after the fields that can be edited and the members that say what the thing is.
export const TECHNICAL_MEMBERS = new Set(["need", "need_today", "recorded_need", "script_digest", "chain"]);

function memberRows(members, raw, worded, app) {
  return members.flatMap(([k, v]) => [el("dt", {}, memberLabel(k)), memberValue(k, v, raw, worded, app)]);
}

export function renderDetailsTab(entry, state, app) {
  const panel = el("section", { id: "thing-panel-facts", class: "thing-panel", role: "tabpanel", "aria-labelledby": "thing-tab-facts", "data-el": "thing-facts-panel" });
  if (!isExportMode()) panel.appendChild(el("p", { class: "hint" }, t("S.thing.inline_hint")));
  const raw = entry.raw || {};
  const { members, citedLines } = shownMembers(entry, app.titles);
  const worded = memberWords(raw, app, citedLines);
  const plain = members.filter(([k]) => !TECHNICAL_MEMBERS.has(k));
  const technical = members.filter(([k]) => TECHNICAL_MEMBERS.has(k));
  panel.appendChild(el("dl", { class: "facts-dl" }, renderFieldRows(entry, state), memberRows(plain, raw, worded, app)));
  if (technical.length > 0) {
    panel.appendChild(
      el("details", { class: "call-details", "data-el": "thing-details-technical" }, el("summary", {}, t("S.thing.details_technical")), el("dl", { class: "facts-dl" }, memberRows(technical, raw, worded, app)))
    );
  }
  return panel;
}
