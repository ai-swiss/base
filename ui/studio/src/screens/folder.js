// Screen: Folder. Page 0 for a folder that is not a BASE yet (page0.js); else Page 1: the title of the folder,
// then its zones (What needs attention, What this folder knows how to do, Worth a look, Everything else, Mounted
// packages), or a view of the configuration in place of the zones below the first.

import { actionButton } from "../actions.js";
import { el } from "../dom.js";
import { todayIsoDate } from "../text.js";
import { t } from "../messages.js";
import { getExportAudit, isExportMode } from "../recorded.js";
import { declareRegions, region } from "../render.js";
import { callTool } from "../rpc.js";
import { FULL_LIST_LIMIT, findAll, followedOnlyCards, withCards } from "../find-all.js";
import { loadDeliveredAndTitles } from "../titles.js";
import { icon } from "../components/icons.js";
import { renderViewTable } from "../components/view-table.js";
import { renderAllZone } from "./folder-all.js";
import { renderAttention } from "./folder-attention.js";
import { filterThingsForView } from "./folder-filter.js";
import { offeredAction } from "./folder-actions.js";
import { renderLook } from "./folder-look.js";
import { findingsByLevel, isPage0Check, page0TitleName, thingsOf } from "./folder-model.js";
import { renderPackages } from "./folder-packages.js";
import { renderWays } from "./folder-ways.js";
import { renderPage0 } from "./page0.js";

declareRegions("folder.attention");

function initialState(app) {
  const keepFiltersOpen = app.keepFolderFiltersOpen === true;
  app.keepFolderFiltersOpen = false;
  return {
    page0: false,
    checkEnv: null,
    findEnv: null,
    feedbackEnv: null,
    // The rows of `meta`, null while not read: a view whose `find` was filtered by meta on the server needs none.
    metaRows: null,
    packagesEnv: null,
    packagesError: null,
    startPreview: null,
    startPreviewTitle: null,
    startTitle: null,
    expandedWrites: {},
    asOfDate: /^\d{4}-\d{2}-\d{2}$/.test(app.params.on || "") ? app.params.on : todayIsoDate(),
    asOfOpen: false,
    correctFinding: null,
    correctOld: "",
    correctNew: "",
    bringPkgOpen: false,
    bringPkgPath: "",
    bringPkgRepo: "",
    bringPkgTag: "",
    bringPkgFolder: "",
    // A chip of the side panel that loaded the screen again keeps the panel open.
    mobileFilterOpen: keepFiltersOpen,
    error: null
  };
}

// The rows of `meta`, or the refusal that withheld them beside no rows.
async function loadMetaRows(app) {
  const res = await callTool("facts", { relations: ["meta"] }, app.rpcCtx());
  const rels = res.envelope.ok && res.envelope.result && res.envelope.result.relations;
  return { rows: (rels && rels.meta) || [], refusal: res.envelope.ok ? null : res.envelope.refusal };
}

// What each call of the full list adds: the `part` and `meta` of a view that asks for them, nothing in an export,
// which recorded the full list alone.
export function findArgsFor(viewDef) {
  if (isExportMode()) return {};
  const args = {};
  const where = viewDef && viewDef.where && typeof viewDef.where === "object" ? viewDef.where : null;
  if (where && where.part && where.part !== ".") args.part = where.part;
  if (where && where.meta && typeof where.meta === "object") {
    const meta = Object.entries(where.meta).map(([k, v]) => k + "=" + v);
    if (meta.length > 0) args.meta = meta;
  }
  return args;
}

function viewNeedsMeta(viewDef) {
  const isMeta = (c) => typeof c === "string" && c.startsWith("meta.");
  return (
    (Array.isArray(viewDef.columns) && viewDef.columns.some(isMeta)) ||
    (Array.isArray(viewDef.group_by) && viewDef.group_by.some(isMeta)) ||
    isMeta(viewDef.group_by)
  );
}

// The open items of `feedback/` are asked for only when `found` lists the part `feedback`: a folder without that
// part gets no call, so no refusal R02 is sent on every load.
async function loadOpenFeedback(state, things, app) {
  if (!things.some((x) => x.kind === "part" && x.address === "feedback")) return;
  const fbRes = await callTool("find", { part: "feedback", meta: ["status=open"], limit: FULL_LIST_LIMIT }, app.rpcCtx());
  state.feedbackEnv = fbRes.envelope;
  if (thingsOf(state.feedbackEnv).length === 0) return;
  const meta = await loadMetaRows(app);
  state.metaRows = meta.rows;
  if (meta.refusal) state.error = meta.refusal;
}

// The ways of working that are followed only, as the `not-offered` lines of the facts give them: the page never
// computes that fact itself. A refused read is said; an export that did not record the call marks none.
async function loadFollowedOnly(state, app) {
  const res = await callTool("facts", { relations: ["not-offered"] }, app.rpcCtx());
  if (res.notInExport) return new Set();
  if (!res.envelope.ok) {
    if (!state.error) state.error = res.envelope.refusal || { uiKey: "S.refusal.other" };
    return new Set();
  }
  const rels = res.envelope.result && res.envelope.result.relations;
  return new Set((rels && rels.notOffered) || []);
}

// The cards of the ways of working that are followed only, kept by the `part` and `meta` the calls of `find` were
// limited to, as `find` keeps its rows, with the `counts` of the full list. A meta condition reads the `meta` lines,
// loaded here when none are held. Cards that cannot be made, for want of the facts that hold them, are said by the
// refusal of those facts.
/** @param {any} state @param {any} app @param {any} facts @param {Set<string>} followedOnly @param {any} args @param {any} counts */
async function addFollowedOnly(state, app, facts, followedOnly, args, counts) {
  if (followedOnly.size === 0 || !state.findEnv || !state.findEnv.ok) return;
  if (!facts.ok) {
    if (!state.error && !facts.notInExport) state.error = facts.refusal || { uiKey: "S.refusal.other" };
    return;
  }
  if (args.meta && state.metaRows === null) {
    const rows = await loadMetaRows(app);
    state.metaRows = rows.rows;
    if (rows.refusal && !state.error) state.error = rows.refusal;
  }
  const keep = keptBy(args, state.metaRows || []);
  state.findEnv = withCards(state.findEnv, followedOnlyCards(facts.objects, facts.delivered, followedOnly, keep, counts));
}

// Whether a card is in the part of `args` and has a `meta` line for each `<key>=<value>` of `args`.
function keptBy(args, metaRows) {
  const part = args.part || "";
  const pairs = (args.meta || []).map((m) => [m.slice(0, m.indexOf("=")), m.slice(m.indexOf("=") + 1)]);
  const hasMeta = (address, [k, v]) => metaRows.some((m) => m.address === address && m.key === k && String(m.value) === v);
  const inPart = (p) => !part || p === part || p.startsWith(part + "/");
  return (card) => inPart(String(card.part || "")) && pairs.every((pair) => hasMeta(card.address, pair));
}

// Page 1: the things, the packages and the titles, then what Open work or the view needs beside them. A way of
// working that is followed only is no row of `find`: its card, made from the facts, carries the mark `followedOnly`.
async function loadPage1(state, app) {
  const viewDef = app.params.view ? (app.config.views || []).find((v) => v.id === app.params.view) : null;
  const args = findArgsFor(viewDef);
  const [findRes, pkgRes, facts, followedOnly] = await Promise.all([
    findAll(app.rpcCtx(), args),
    callTool("check", { packages: true }, app.rpcCtx()),
    loadDeliveredAndTitles(app.rpcCtx()),
    loadFollowedOnly(state, app)
  ]);
  state.findEnv = findRes.envelope;
  state.packagesEnv = pkgRes.envelope;
  // A list that was refused is said, never drawn as a list with nothing in it.
  if (findRes.envelope && !findRes.envelope.ok) state.error = findRes.envelope.refusal || { uiKey: "S.refusal.other" };
  await addFollowedOnly(state, app, facts, followedOnly, args, findRes.counts);
  if (pkgRes.envelope && !pkgRes.envelope.ok) state.packagesError = pkgRes.envelope.refusal || { uiKey: "S.refusal.other" };
  if (facts && facts.ok) app.setTitles(facts.titles);
  const things = thingsOf(state.findEnv);
  if (!viewDef) {
    app.cachedThings = things;
    await loadOpenFeedback(state, things, app);
    return state;
  }
  state.activeView = viewDef;
  // A refused read is said, and the view then holds no meta rows: its meta columns are empty and its meta
  // condition passes no row, under the refusal that says why.
  if (viewNeedsMeta(viewDef) && state.metaRows === null) {
    const meta = await loadMetaRows(app);
    state.metaRows = meta.rows;
    if (meta.refusal && !state.error) state.error = meta.refusal;
  }
  return state;
}

// `check` with `on` (the key `on`, or today's date of the browser) on a live server; without `on` in an export,
// whose recorded `check` has no arguments. A folder that is not a BASE previews Start; a folder with errors stops
// at `check`, and only asks the titles, so that the top bar names the folder by its title.
export async function loadFolderScreen(app) {
  const state = initialState(app);
  const checkRes = await callTool("check", isExportMode() ? {} : { on: state.asOfDate }, app.rpcCtx());
  if (checkRes.notInExport) {
    state.notInExport = true;
    return state;
  }
  state.checkEnv = checkRes.envelope;
  app.latestCheck = state.checkEnv;
  if (!state.checkEnv.ok && state.checkEnv.refusal) {
    state.error = state.checkEnv.refusal;
    return state;
  }
  if (isPage0Check(state.checkEnv)) {
    state.page0 = true;
    if (!isExportMode()) {
      const prev = await callTool("change", { edits: [{ op: "start", title: page0TitleName(app.activeRootName()) }] }, app.rpcCtx());
      state.startPreview = prev.envelope;
      state.startPreviewTitle = page0TitleName(app.activeRootName());
    }
    return state;
  }
  if (findingsByLevel(state.checkEnv, "error").length > 0) {
    const facts = await loadDeliveredAndTitles(app.rpcCtx());
    if (facts && facts.ok && facts.titles && typeof facts.titles["."] === "string" && facts.titles["."]) app.setTitles(facts.titles);
    return state;
  }
  return loadPage1(state, app);
}

function renderViewZone(state, app) {
  const rowsNow = () => filterThingsForView(thingsOf(state.findEnv), state.activeView, state.metaRows, app.titles, app.params.filter);
  return renderViewTable(state.activeView, rowsNow, app);
}

/** Render one collapsible audit list when non-empty. @param {string} title @param {string[]} lines */
function auditDetails(title, lines) {
  if (!lines.length) return null;
  return el("details", {}, el("summary", {}, title), el("ul", {}, lines.map((l) => el("li", {}, l))));
}

/** Render the dated audit section on exported pages (tables, tools, deliveries, agreements, claims). */
function renderExportAuditZone() {
  const audit = getExportAudit();
  if (!audit) return null;
  const tblLines = (audit.tables || []).map((/** @type {any} */ x) => {
    let st = t("S.export.audit.unchecked");
    if (x.complete && x.nonOverlapping) st = t("S.export.audit.proved");
    else if (x.checked) st = t("S.export.audit.checked");
    return `${x.address} (${st})`;
  });
  const toolLines = (audit.tools || []).map((/** @type {any} */ x) => `${x.address}: ${x.effect} (${x.level})`);
  const delivLines = (audit.deliveries || []).map((/** @type {any} */ x) => `${x.way}: ${(x.rules || []).join(", ") || "-"}`);
  const agrLines = (audit.agreements || []).map((/** @type {any} */ x) => `${x.date || "-"} · ${x.witness || x.id || "-"}`);
  const claimLines = audit.claims_present
    ? (audit.claims || []).map((/** @type {any} */ x) => `${x.id} [${x.level}]: ${x.text}`)
    : [t("S.export.audit.claims_missing", { file: audit.claims_missing || "data/statements.tsv" })];
  return el(
    "section",
    { class: "zone" },
    el("h2", {}, t("S.export.audit.title")),
    el("p", { class: "muted mono" }, t("S.export.audit.meta", { date: audit.date || "-", program: audit.program || "-", fp: audit.digest || "-" })),
    el("p", {}, t("S.export.audit.summary", { tcount: tblLines.length, tools: toolLines.length, deliveries: delivLines.length, agreements: agrLines.length })),
    auditDetails(t("S.export.audit.tables"), tblLines),
    auditDetails(t("S.export.audit.tools"), toolLines),
    auditDetails(t("S.export.audit.deliveries"), delivLines),
    auditDetails(t("S.export.audit.agreements"), agrLines),
    auditDetails(t("S.export.audit.claims"), claimLines)
  );
}

export function renderFolderScreen(state, app) {
  if (!state) return el("div", { class: "muted" }, t("S.chrome.tab.folder"));
  if (state.page0) return el("div", { class: "screen-folder page0-wrap" }, renderPage0(state, app));
  const title = (app.titles && app.titles["."]) || app.activeRootName() || t("S.chrome.tab.folder");
  const shape = offeredAction(state, app, "shape-ai");
  // The title of the folder, and beside it the one action on the folder as a whole.
  const heading = el(
    "header",
    { class: "screen-head", "data-el": "folder-head" },
    el("h1", {}, title),
    shape ? actionButton(shape, { class: "btn", "data-el": "folder-btn-ai" }, icon("spark")) : null
  );
  // An export that never recorded `check` has nothing to show: it says so, never an empty page.
  if (state.notInExport) return el("div", { class: "screen-folder" }, heading, el("p", { class: "muted" }, t("S.chrome.not_in_export")));
  const attention = region("folder.attention", el("section", { class: "zone", "data-el": "folder-zone-attention" }), () => renderAttention(state, app));
  // A folder with errors to repair shows nothing else: the rest would be drawn from a state that is not valid.
  if (findingsByLevel(state.checkEnv, "error").length > 0) return el("div", { class: "screen-folder" }, heading, attention);
  if (state.activeView) return el("div", { class: "screen-folder" }, heading, attention, renderViewZone(state, app));
  return el(
    "div",
    { class: "screen-folder" },
    heading,
    attention,
    renderWays(state, app),
    renderLook(state, app),
    renderAllZone(state, app),
    renderPackages(state, app),
    isExportMode() ? renderExportAuditZone() : null
  );
}

// The keys of the fragment that only change how the Folder draws what it has loaded (none is read by its load),
// and the regions that draw each. With a view open, the view draws the filter and the sort in its rows.
const PAGE_REGIONS = {
  layout: ["folder.layout", "folder.results"],
  part: ["folder.filters", "folder.ways", "folder.count", "folder.results"],
  kinds: ["folder.filters", "folder.count", "folder.results"],
  lacks: ["folder.filters", "folder.ways", "folder.count", "folder.results"],
  show: ["folder.attention", "folder.look", "folder.legend"],
  filter: ["folder.ways", "folder.count", "folder.results"],
  sort: ["folder.results"]
};
const VIEW_REGIONS = { layout: [], part: [], kinds: [], lacks: [], show: ["folder.attention"], filter: ["view.rows"], sort: ["view.rows"] };

function viewRegions(keys, app) {
  if (!keys.every((k) => k in PAGE_REGIONS)) return null;
  const byKey = app.screenState && app.screenState.activeView ? VIEW_REGIONS : PAGE_REGIONS;
  return [...new Set(keys.flatMap((k) => byKey[k]))];
}

// Words typed on the Folder and not yet put in a change: a title for Start, a reference corrected, a package to bring.
// The page asks before it goes while it holds one.
/** @param {any} state */
function folderTyped(state) {
  if (!state) return false;
  const typed = (/** @type {unknown} */ v) => String(v ?? "").trim() !== "";
  if (state.startTitle !== null && state.startTitle !== undefined) return true;
  if (state.correctFinding && typed(state.correctNew)) return true;
  return [state.bringPkgPath, state.bringPkgRepo, state.bringPkgTag, state.bringPkgFolder].some(typed);
}

export const folderScreen = { load: loadFolderScreen, draw: renderFolderScreen, viewRegions, typedText: folderTyped };
