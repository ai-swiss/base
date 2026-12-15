// Screen Runs: the trend of the pass rate, the chips of module_id and git_rev, the list of runs, and the run chosen
// (runs-detail.js) with the comparison of two runs and the trace of a case (runs-trace.js).
//
// The load reads `run` and `with` from the fragment. `filter` and `case` only change what is drawn from what the
// load holds (the trace of a case is read when the case is chosen), so they redraw regions without a load.

import { renderHelpTip } from "../components/help-tip.js";
import { renderRefusalBox } from "../components/refusal.js";
import { copyAndSay } from "../components/toast.js";
import { el, formatCellValue, isNarrow } from "../dom.js";
import { quoteCliWord } from "../cli-command.js";
import { compareUtf8Bytes } from "../text.js";
import { t } from "../messages.js";
import { updateParams } from "../navigation.js";
import { declareRegions, region } from "../render.js";
import { callTool } from "../rpc.js";
import { loadCompareNeeds } from "./runs-compare.js";
import { renderRunDetail } from "./runs-detail.js";
import { readCaseTrace } from "./runs-trace.js";
import { formatDuration, formatRunAllK, formatRunHold, formatRunHoldShort, getRunBps, getRunCounts, localWhen, sameMinute, sameSecondOrder, trialsOf, whenNode } from "./runs-format.js";

declareRegions("runs.trend", "runs.chips.module", "runs.chips.rev", "runs.list", "runs.detail", "runs.trace", "runs.blob");

// Many modules: a selector in place of one chip each, so the list stays one line.
const CHIP_LIMIT = 6;

// The key `filter` holds `module=<id>;rev=<rev>`, each value percent-encoded, so that a module id or a revision that
// holds `;` or `=` is kept whole. A value that does not decode is taken as written.
function decodeFilterValue(v) {
  try {
    return decodeURIComponent(v);
  } catch (_) {
    return v;
  }
}

export function parseRunsFilterParam(raw) {
  let mod = "";
  let rev = "";
  for (const part of String(raw || "").split(";")) {
    if (part.startsWith("module=")) mod = decodeFilterValue(part.slice(7));
    else if (part.startsWith("rev=")) rev = decodeFilterValue(part.slice(4));
  }
  return { mod, rev };
}

export function encodeRunsFilterParam(mod, rev) {
  const parts = [];
  if (mod) parts.push("module=" + encodeURIComponent(mod));
  if (rev) parts.push("rev=" + encodeURIComponent(rev));
  return parts.join(";");
}

async function getRun(runId, app) {
  const res = await callTool("runs", { action: "get", run_id: runId }, app.rpcCtx());
  if (res.notInExport) return { refusal: { uiKey: "S.chrome.not_in_export" } };
  if (!res.envelope.ok) return { refusal: res.envelope.refusal || { uiKey: "S.refusal.other" } };
  return { run: res.envelope.result };
}

// The count of errors in the report of the run, shown in the column `Folder` of its row; null when the run keeps
// no report or its report gives no count, and the row then says `an earlier version` without a number.
async function loadReportErrors(run, app) {
  const sha = run.blobs && run.blobs.report;
  if (!sha) return null;
  const res = await callTool("runs", { action: "trace", run_id: app.params.run, blob_sha256: sha }, app.rpcCtx(), { silent: true });
  if (res.notInExport || !res.envelope.ok || typeof res.envelope.result?.text !== "string") return null;
  let report;
  try {
    report = JSON.parse(res.envelope.result.text);
  } catch (_) {
    return null;
  }
  if (typeof report?.summary?.errors === "number") return report.summary.errors;
  return typeof report?.errors === "number" ? report.errors : null;
}

export async function loadRunsScreen(app) {
  const state = {
    runs: [],
    runsDir: "",
    runId: app.params.run || "",
    selectedRun: null,
    runRefusal: null,
    compareRun: null,
    compareRefusal: null,
    compareNeeds: null,
    selectedReportErrors: null,
    detailTab: "cases",
    // The trace blobs of the cases shown, by digest: `{ text }`, `{ refusal }`, or `{ pending: true }` while read.
    traces: new Map(),
    openBlob: null,
    refusal: null
  };
  if (!app.tools.has("runs")) return state;

  const listRes = await callTool("runs", { action: "list" }, app.rpcCtx());
  if (listRes.notInExport) {
    state.refusal = { uiKey: "S.chrome.not_in_export" };
    return state;
  }
  if (!listRes.envelope.ok) {
    state.refusal = listRes.envelope.refusal || { uiKey: "S.refusal.other" };
    return state;
  }
  const result = listRes.envelope.result || {};
  state.runsDir = result.dir || "";
  state.runs = Array.isArray(result.runs) ? result.runs : [];

  if (app.params.run) {
    const got = await getRun(app.params.run, app);
    state.selectedRun = got.run || null;
    state.runRefusal = got.refusal || null;
    if (state.selectedRun) state.selectedReportErrors = await loadReportErrors(state.selectedRun, app);
  }
  if (app.params.with) {
    const got = await getRun(app.params.with, app);
    state.compareRun = got.run || null;
    state.compareRefusal = got.refusal || null;
  }
  if (state.selectedRun && state.compareRun) state.compareNeeds = await loadCompareNeeds(state, app);
  if (state.selectedRun && app.params.case) await readCaseTrace(state, app, app.params.case);
  return state;
}

function visibleRunsOf(state, app) {
  const { mod, rev } = parseRunsFilterParam(app.params.filter);
  return state.runs.filter((r) => (!mod || r.module_id === mod) && (!rev || r.git_rev === rev));
}

// One bar per run, oldest first, its height from pass_at_1_bps, its label the counts.
function renderTrendBar(r, app) {
  const bps = getRunBps(r);
  const pct = Math.max(0, Math.min(100, bps / 100));
  // Without counts a bar has no label under it, and its tooltip says the rate in words only where it is whole:
  // a `-` under a full bar read as if nothing had been counted.
  const counted = getRunCounts(r) !== null;
  const holdLabel = counted ? formatRunHold(r) : bps >= 10000 ? t("S.runs.all_passed") : bps <= 0 ? t("S.runs.none_passed") : "";
  const shortHold = counted ? formatRunHoldShort(r) : "";
  const tip = localWhen(r.started_at) + (holdLabel ? ": " + holdLabel : "");
  const ariaName = shortHold && !tip.includes(shortHold) ? tip + " · " + shortHold : tip;
  return el(
    "div",
    { role: "listitem" },
    el(
      "button",
      {
        type: "button",
        class: "trend-bar-btn",
        title: tip,
        "aria-label": ariaName,
        "aria-current": app.params.run === r.id ? "true" : null,
        onClick: () => updateParams({ run: r.id, case: "" })
      },
      el("span", { class: "trend-bar-track" }, el("span", { class: "trend-bar-fill", style: { height: pct + "%" } })),
      // The label of a bar stays on one line; in a narrow window it is written with its counts alone. The button
      // says the whole sentence to a reader of the screen, so both visible forms are hidden from it.
      el(
        "span",
        { class: "trend-bar-label mono", "aria-hidden": "true" },
        el("span", { class: "trend-bar-label-long" }, counted ? holdLabel : ""),
        el("span", { class: "trend-bar-label-short" }, counted ? formatRunHoldShort(r) : "")
      )
    )
  );
}

// The runs of the trend, oldest first, in the byte order the rest of the screen sorts by.
export function trendRuns(state, app) {
  return visibleRunsOf(state, app)
    .filter((r) => getRunBps(r) !== null)
    .sort((a, b) => compareUtf8Bytes(String(a.started_at || a.id), String(b.started_at || b.id)));
}

function renderTrend(state, app) {
  const rated = trendRuns(state, app);
  if (rated.length === 0) return null;
  return el(
    "section",
    { class: "zone runs-trend", "data-el": "runs-trend" },
    el("h2", {}, t("S.runs.trend_title")),
    el("div", { class: "trend-bars", role: "list" }, rated.slice(-20).map((r) => renderTrendBar(r, app)))
  );
}

function setFilter(app, change) {
  const current = parseRunsFilterParam(app.params.filter);
  const next = Object.assign(current, change);
  updateParams({ filter: encodeRunsFilterParam(next.mod, next.rev) });
}

function renderModuleChips(modules, app) {
  const { mod } = parseRunsFilterParam(app.params.filter);
  const label = el("span", { class: "muted chip-label" }, t("S.runs.filter.module"));
  if (modules.length > CHIP_LIMIT) {
    return [
      label,
      el(
        "select",
        { class: "select", "aria-label": t("S.runs.filter.module"), onChange: (ev) => setFilter(app, { mod: ev.target.value }) },
        el("option", { value: "" }, t("S.runs.filter.all_modules", { n: modules.length })),
        modules.map((m) => el("option", { value: m, selected: mod === m }, m))
      )
    ];
  }
  return [
    label,
    modules.map((m) =>
      el(
        "button",
        {
          type: "button",
          class: "filter-chip",
          "aria-pressed": mod === m ? "true" : "false",
          onClick: () => setFilter(app, { mod: mod === m ? "" : m })
        },
        m
      )
    )
  ];
}

function renderRevChips(revs, app) {
  const { rev } = parseRunsFilterParam(app.params.filter);
  return [
    el("span", { class: "muted chip-label" }, t("S.runs.filter.commit")),
    renderHelpTip("S.help.commit"),
    revs.map((rv) =>
      el(
        "button",
        {
          type: "button",
          class: "filter-chip mono",
          "aria-pressed": rev === rv ? "true" : "false",
          onClick: () => setFilter(app, { rev: rev === rv ? "" : rv })
        },
        rv.includes("+dirty") ? rv.slice(0, 8) + "+dirty" : rv.slice(0, 8)
      )
    )
  ];
}

function moduleChoices(state) {
  return Array.from(new Set(state.runs.map((r) => r.module_id).filter(Boolean))).sort(compareUtf8Bytes);
}

// One group of chips for module_id, one for git_rev; each group is a region, drawn again when the filter changes.
function renderFilters(state, app) {
  const modules = moduleChoices(state);
  const revs = Array.from(new Set(state.runs.map((r) => r.git_rev).filter(Boolean))).sort(compareUtf8Bytes);
  return el(
    "div",
    { class: "runs-filters" },
    modules.length > 0
      ? region("runs.chips.module", el("div", { class: "chip-group", "data-el": "runs-chips-module" }), () => renderModuleChips(modules, app))
      : null,
    revs.length > 0
      ? region("runs.chips.rev", el("div", { class: "chip-group", "data-el": "runs-chips-rev" }), () => renderRevChips(revs, app))
      : null
  );
}

// The words of the column `Folder`: this version of the folder, or an earlier one with the count of errors of its
// report when the run is the one chosen.
function folderText(r, state, app) {
  const current = app.latestCheck && app.latestCheck.result && app.latestCheck.result.semantic_tree_hash;
  if (Boolean(current) && r.semantic_tree_hash === current) return t("S.runs.state.this");
  const errs = state.selectedRun && state.selectedRun.id === r.id ? state.selectedReportErrors : null;
  return errs === 1 ? t("S.runs.state.earlier_one", { n: 1 })
    : typeof errs === "number" && errs > 1 ? t("S.runs.state.earlier_many", { n: errs })
    : t("S.runs.state.earlier");
}

// The moment of a run as the list says it: with its seconds when two runs share a minute, and with its number when
// two runs share a second, so that no two rows read the same.
function whenOf(r, seconds, order) {
  if (!r.started_at) return formatCellValue(r.id);
  const n = order.get(r.id);
  return n ? [whenNode(r.started_at, seconds), " ", t("S.runs.same_second", { n })] : whenNode(r.started_at, seconds);
}

// The moment opens the run: a button in the first cell, so that the row is reached and pressed as one control, and a
// click anywhere on the row does the same for a pointer.
function openRunButton(r, app, content) {
  const chosen = app.params.run === r.id;
  return el(
    "button",
    { type: "button", class: "btn-link run-open", "aria-current": chosen ? "true" : null, onClick: () => updateParams({ run: r.id, case: "" }) },
    content
  );
}

// The columns in their order, those of program 5.14. `In all trials` stands only when a run listed has more than one
// trial. On a narrow screen `Passed` comes right after `When`, so that the result of a run is seen without scrolling
// the table sideways. `Passed` holds `{a} of {b}` as 5.14 writes it; the note under the table says what it counts.
export function runColumns(visibleRuns, state, app) {
  const seconds = sameMinute(visibleRuns);
  const order = sameSecondOrder(visibleRuns);
  const columns = [
    { id: "when", label: "S.runs.col.when", cell: (r) => el("td", {}, openRunButton(r, app, whenOf(r, seconds, order))) },
    { id: "module", label: "S.runs.col.module", cell: (r) => el("td", {}, formatCellValue(r.module_id)) },
    { id: "folder", label: "S.runs.col.folder", cell: (r) => el("td", {}, folderText(r, state, app)) },
    { id: "hold", label: "S.runs.col.hold", cell: (r) => el("td", { class: "mono" }, formatRunHold(r)) },
    { id: "all_k", label: "S.runs.col.all_k", cell: (r) => el("td", { class: "mono" }, formatRunAllK(r)) },
    { id: "time", label: "S.runs.col.time", cell: (r) => el("td", { class: "mono" }, formatDuration(r.duration_ms)) }
  ];
  const hasTrials = visibleRuns.some((r) => (trialsOf(r) || 0) > 1);
  const shown = columns.filter((c) => c.id !== "all_k" || hasTrials);
  if (isNarrow()) shown.splice(1, 0, shown.splice(3, 1)[0]);
  return shown;
}

function renderRunRow(r, columns, app) {
  const chosen = app.params.run === r.id;
  return el(
    "tr",
    {
      class: "clickable-row" + (chosen ? " row-selected" : ""),
      onClick: (ev) => {
        if (ev.target && typeof ev.target.closest === "function" && ev.target.closest("button")) return;
        updateParams({ run: r.id, case: "" });
      }
    },
    columns.map((c) => c.cell(r))
  );
}

// What the region `runs.list` holds: the table of the runs the filter keeps, and under it what `Passed` counts.
function renderRunTable(state, app) {
  const visibleRuns = visibleRunsOf(state, app);
  const columns = runColumns(visibleRuns, state, app);
  return [
    el(
      "div",
      { class: "table-scroll table-nowrap", "data-region-label": t("S.chrome.tab.runs") },
      el(
        "table",
        { class: "data-table" },
        el("thead", {}, el("tr", {}, columns.map((c) => el("th", { scope: "col" }, t(c.label))))),
        el("tbody", {}, visibleRuns.map((r) => renderRunRow(r, columns, app)))
      )
    ),
    el("p", { class: "muted runs-counted-note" }, t("S.runs.counted_note"))
  ];
}

// No run yet: what the screen lists and how a run comes to be. A run is written by the bench of the repository of
// BASE (scripts/bench.mjs, outside the program: program §2.15), never by `base` itself. The command is copied only
// when the program names the folder of runs: the page never puts a placeholder in what it copies. Without it, the
// place of the folder is shown apart from the command and the button copies a request for the assistant instead.
const BENCH_OUT = "node scripts/bench.mjs --out";
export function noRunsCommand(runsDir) {
  return runsDir ? `${BENCH_OUT} ${quoteCliWord(runsDir)}` : null;
}

function renderNoRuns(state) {
  const command = noRunsCommand(state.runsDir);
  const prompt = t("S.runs.empty_prompt");
  return el(
    "section",
    { class: "zone", "data-el": "runs-empty" },
    el("p", { class: "empty-state" }, state.runsDir ? t("S.runs.empty", { dir: state.runsDir }) : t("S.runs.empty_default"), " ", t("S.runs.empty_how")),
    el(
      "div",
      { class: "cli-box" },
      command ? el("code", {}, command) : [el("code", {}, BENCH_OUT), " ", el("var", { class: "cli-placeholder" }, t("S.runs.dir_placeholder"))]
    ),
    el("p", { class: "muted" }, t("S.runs.empty_assistant")),
    el(
      "div",
      { class: "row-actions" },
      el(
        "button",
        { type: "button", class: "btn", "data-el": "runs-empty-copy", onClick: () => copyAndSay(command || prompt) },
        command ? t("S.runs.copy_command") : t("S.folder.copy_assistant")
      )
    )
  );
}

export function renderRunsScreen(state, app) {
  if (!state) return el("div", { class: "muted" }, t("S.chrome.tab.runs"));
  const heading = el("header", { class: "page-head" }, el("h1", {}, t("S.chrome.tab.runs")), el("p", { class: "lead" }, t("S.runs.lead")));
  if (state.refusal) return el("div", { class: "screen-runs" }, heading, renderRefusalBox(state.refusal, app));
  if (state.runs.length === 0) return el("div", { class: "screen-runs" }, heading, renderNoRuns(state));
  return el(
    "div",
    { class: "screen-runs" },
    heading,
    region("runs.trend", el("div", { "data-region": "runs.trend" }), () => renderTrend(state, app)),
    renderFilters(state, app),
    region("runs.list", el("section", { class: "card", "data-el": "runs-list" }), () => renderRunTable(state, app)),
    state.selectedRun
      ? region("runs.detail", el("section", { class: "card runs-detail", "data-el": "runs-detail" }), () => renderRunDetail(state, app))
      : null,
    state.runRefusal ? renderRefusalBox(state.runRefusal, app) : null
  );
}

// The module selector keeps its node while it has the focus: the person who chose a module is still on it.
function moduleSelectHasFocus() {
  const active = typeof document !== "undefined" ? document.activeElement : null;
  return Boolean(active && active.tagName === "SELECT" && active.closest("[data-el='runs-chips-module']"));
}

function viewRunsRegions(keys) {
  const regions = [];
  for (const key of keys) {
    if (key === "case") regions.push("runs.detail");
    else if (key === "filter") {
      regions.push("runs.trend", "runs.chips.rev", "runs.list");
      if (!moduleSelectHasFocus()) regions.push("runs.chips.module");
    } else return null;
  }
  return regions;
}

export const runsScreen = { load: loadRunsScreen, draw: renderRunsScreen, viewRegions: viewRunsRegions };
