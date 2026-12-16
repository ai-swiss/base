// The run chosen on Runs: its head with the choice of a run to compare with, its two tabs (Cases and Record), the
// comparison with the other run, and the trace of the case chosen.

import { renderRawCall } from "../components/call-details.js";
import { renderRefusalBox } from "../components/refusal.js";
import { renderTab, renderTablist } from "../components/tabs.js";
import { el, formatCellValue } from "../dom.js";
import { t } from "../messages.js";
import { updateParams } from "../navigation.js";
import { invalidate, redraw, region } from "../render.js";
import { shownTitle } from "../titles.js";
import { formatDuration, formatRunAllK, formatRunCounted, formatVerdict, localWhen, runChoiceLabel, runExampleCounts, sameMinute, trialsOf } from "./runs-format.js";
import { openBlob, readCaseTrace, renderOpenBlob, traceRegion } from "./runs-trace.js";

function renderDetailHead(state, app) {
  const run = state.selectedRun;
  const seconds = sameMinute(state.runs);
  return el(
    "div",
    { class: "zone-head" },
    el("h2", {}, run.started_at ? localWhen(run.started_at, seconds) : run.id || app.params.run),
    state.runs.length > 1
      ? el(
          "label",
          { class: "inline-select-label" },
          t("S.runs.compare_with"),
          el(
            "select",
            { class: "select", "data-el": "runs-compare-select", onChange: (ev) => updateParams({ with: ev.target.value }) },
            el("option", { value: "" }, t("S.runs.compare_none")),
            state.runs
              .filter((r) => r.id !== (run.id || app.params.run))
              .map((r) => el("option", { value: r.id, selected: app.params.with === r.id }, runChoiceLabel(r, seconds)))
          )
        )
      : null
  );
}

function chooseTab(state, tab) {
  state.detailTab = tab;
  invalidate("runs.detail");
}

function renderDetailTabs(state) {
  return renderTablist(
    {},
    renderTab("runs-tab-cases", state.detailTab !== "record", t("S.runs.tab.cases"), () => chooseTab(state, "cases"), { "aria-controls": "runs-panel-cases" }),
    renderTab("runs-tab-record", state.detailTab === "record", t("S.thing.tab.record"), () => chooseTab(state, "record"), { "aria-controls": "runs-panel-record" })
  );
}

// The record of a run in words: when, which module, which commit, how long, and its counts.
function renderRunRecord(run) {
  const rows = [];
  const add = (key, v) => {
    if (v === undefined || v === null || v === "") return;
    rows.push(el("dt", {}, t(key)), el("dd", {}, String(v)));
  };
  add("S.runs.col.when", run.started_at ? localWhen(run.started_at) : "");
  add("S.runs.col.module", run.module_id);
  add("S.runs.filter.commit", run.git_rev);
  add("S.runs.col.time", typeof run.duration_ms === "number" ? formatDuration(run.duration_ms) : "");
  add("S.runs.col.hold", formatRunCounted(run));
  if ((trialsOf(run) || 0) > 1) add("S.runs.col.all_k", formatRunAllK(run));
  add("S.runs.trials", run.trials);
  for (const sentence of runExampleCounts(run)) add(sentence.key, sentence.text);
  return el("dl", { class: "facts-dl" }, rows);
}

// The recorded files of the run, each with its button Open; the one opened is shown under them.
function renderBlobs(state, app) {
  const run = state.selectedRun;
  const blobs = run.blobs && typeof run.blobs === "object"
    ? Object.entries(run.blobs).filter(([, sha]) => typeof sha === "string" && sha.startsWith("sha256:"))
    : [];
  if (blobs.length === 0) return null;
  return el(
    "div",
    { class: "trace-row" },
    el("h3", {}, t("S.runs.blobs")),
    el(
      "div",
      { class: "row-actions" },
      blobs.map(([name, sha]) =>
        el("button", { type: "button", class: "btn", onClick: () => openBlob(state, app, run.id, name, sha) }, t("S.runs.open_blob") + " · " + name)
      )
    ),
    region("runs.blob", el("div", { "data-region": "runs.blob" }), () => renderOpenBlob(state, app))
  );
}

function renderRecordPanel(state, app) {
  const run = state.selectedRun;
  return el(
    "div",
    { id: "runs-panel-record", class: "record-panel", role: "tabpanel", "aria-labelledby": "runs-tab-record" },
    renderRunRecord(run),
    renderBlobs(state, app),
    renderRawCall(run.record || run.call || run)
  );
}

// The choice of a case starts the read of its trace (the draw only shows what is held) and gives the focus back to
// the button of the case, which the redraw has replaced.
export function chooseCase(state, app, id) {
  if (app.params.case === id) return;
  readCaseTrace(state, app, id);
  updateParams({ case: id });
  redraw("runs.detail");
  const again = document.querySelector("#runs-panel-cases button[aria-current='true']");
  if (again) again.focus();
}

// A case is chosen by the button that names it; a click anywhere on its row does the same for a pointer.
function renderCaseRow(c, state, app) {
  const chosen = app.params.case === c.id;
  return el(
    "tr",
    {
      class: "clickable-row" + (chosen ? " row-selected" : ""),
      onClick: (ev) => {
        if (ev.target && typeof ev.target.closest === "function" && ev.target.closest("button")) return;
        chooseCase(state, app, c.id);
      }
    },
    el(
      "td",
      { class: "mono" },
      el("button", { type: "button", class: "btn-link case-open", "aria-current": chosen ? "true" : null, onClick: () => chooseCase(state, app, c.id) }, formatCellValue(c.id))
    ),
    el("td", {}, formatVerdict(c.verdict)),
    el("td", { class: "mono" }, formatCellValue(c.opened))
  );
}

function renderCasesPanel(state, app) {
  const run = state.selectedRun;
  const cases = Array.isArray(run.cases) ? run.cases : [];
  // No case was played by a model: what the run counted leads, in words (the examples counted without a model),
  // and the sentence that no model played comes under it, in place of a table of headings alone.
  const counted = runExampleCounts(run);
  const body = cases.length === 0
    ? el(
        "div",
        { class: "runs-no-case" },
        counted.map((sentence) => el("p", {}, sentence.text)),
        el("p", { class: counted.length > 0 ? "muted" : null }, t("S.runs.no_case"))
      )
    : el(
        "div",
        { class: "table-scroll", "data-region-label": t("S.runs.tab.cases") },
        el(
          "table",
          { class: "data-table" },
          el(
            "thead",
            {},
            el("tr", {}, el("th", { scope: "col" }, t("S.runs.col.case")), el("th", { scope: "col" }, t("S.runs.col.hold")), el("th", { scope: "col" }, t("S.runs.trace.opened")))
          ),
          el("tbody", {}, cases.map((c) => renderCaseRow(c, state, app)))
        )
      );
  return el("div", { id: "runs-panel-cases", role: "tabpanel", "aria-labelledby": "runs-tab-cases" }, body);
}

// The cases whose verdict differs between the two runs, or that only one of them played.
function changedCaseCount(run, cmp) {
  const mapCases = (r) => new Map((Array.isArray(r.cases) ? r.cases : []).map((c) => [c.id, c]));
  const casesA = mapCases(run);
  const casesB = mapCases(cmp);
  let changed = 0;
  for (const id of new Set([...casesA.keys(), ...casesB.keys()])) {
    const a = casesA.get(id);
    const b = casesB.get(id);
    if (!a || !b || a.verdict !== b.verdict) changed++;
  }
  return changed;
}

function compareNote(run, cmp) {
  const hashA = run.semantic_tree_hash || "";
  const hashB = cmp.semantic_tree_hash || "";
  if (!hashA || !hashB) return t("S.runs.diff.unknown");
  if (hashA !== hashB) return t("S.runs.diff.folder");
  if (run.module_id !== cmp.module_id) return t("S.runs.diff.module");
  return t("S.runs.diff.variation");
}

function renderAddressList(titleKey, addresses) {
  if (!addresses || addresses.length === 0) return null;
  return el("div", { class: "trace-row" }, el("h3", {}, t(titleKey)), el("ul", { class: "trace-list" }, addresses.map((a) => el("li", { class: "mono" }, a))));
}

function renderCompareBox(state, app) {
  const run = state.selectedRun;
  const cmp = state.compareRun;
  const changed = changedCaseCount(run, cmp);
  const needs = state.compareNeeds;
  return el(
    "div",
    { class: "compare-box" },
    el("p", {}, compareNote(run, cmp)),
    el("p", {}, t("S.runs.compare_counts", { a: formatRunCounted(run), b: formatRunCounted(cmp) })),
    // No case changed is said in words: a zero never stands alone (law 7 of the look).
    el("p", { class: "muted" }, changed === 0 ? t("S.runs.diff.changed_none") : t("S.runs.diff.changed", { n: changed })),
    renderAddressList("S.runs.needed_not_opened", needs && needs.neededNotOpened),
    renderAddressList("S.runs.opened_not_needed", needs && needs.openedNotNeeded),
    // A way of working that could not be read is said with its refusal: its cases are left out of the two lists.
    (needs && Array.isArray(needs.unread) ? needs.unread : []).map((u) =>
      el("div", { class: "trace-row" }, el("p", {}, t("S.runs.needs_unread", { way: shownTitle({ address: u.way }, app.titles) })), renderRefusalBox(u.refusal, app))
    )
  );
}

// What the region `runs.detail` holds.
export function renderRunDetail(state, app) {
  return [
    renderDetailHead(state, app),
    renderDetailTabs(state),
    state.detailTab === "record" ? renderRecordPanel(state, app) : renderCasesPanel(state, app),
    state.compareRun ? renderCompareBox(state, app) : null,
    state.compareRefusal ? renderRefusalBox(state.compareRefusal, app) : null,
    traceRegion(state, app)
  ];
}
