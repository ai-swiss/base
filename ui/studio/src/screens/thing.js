// Thing: one thing of the folder. Its load, the frame of the screen, the header and its actions, the strip of open
// work and the bar at the foot of the window (the editor's, else the draft's). The tabs and their panels are in
// thing-tabs.js; every edit in place is in thing-edit.js; the drawer of an extension is in thing-drawer.js.
//
// Each part is a region of its own: a change redraws the part that shows it and nothing else.
//
// One filled button at most: the one of the form or of the editor that is open, else `Preview change` of the
// draft. Every other button of the screen is outlined or plain.

import { actionButton, defineActions } from "../actions.js";
import { icon } from "../components/icons.js";
import { renderKindPill } from "../components/pills.js";
import { renderRefusalBox } from "../components/refusal.js";
import { renderTablist } from "../components/tabs.js";
import { el } from "../dom.js";
import { unmountAllExtensions } from "../extensions.js";
import { t, localDate, labelOf } from "../messages.js";
import { navigate } from "../navigation.js";
import { openAiBridge } from "../overlays.js";
import { isExportMode } from "../recorded.js";
import { declareRegions, region } from "../render.js";
import { callTool, fetchDrafts } from "../rpc.js";
import { canWrite } from "../write.js";
import { FULL_LIST_LIMIT } from "../find-all.js";
import { markFolderChanged } from "../state.js";
import { cardTitleAndSubtitle, loadDeliveredAndTitles, sameWords, shownTitle, toolName } from "../titles.js";
import { drawerExtension, toggleThingDrawer } from "./thing-drawer.js";
import {
  closeFeedbackItem,
  draftBase,
  editorKeyDown,
  openDueForm,
  ownText,
  removeDueDate,
  renderActionForm,
  renderEditBar,
  thingTyped,
  toggleFeedbackForm,
  toggleTextEditor,
  writeKindFor
} from "./thing-edit.js";
import { thingAnchor } from "../components/thing-anchor.js";
import { thingLink } from "./thing-links.js";
import { thingOfAnswer } from "../thing-facts.js";
import { renderTabButtons, renderTabPanel } from "./thing-tabs.js";

declareRegions("thing.header", "thing.refusal", "thing.work", "thing.action", "thing.tabs", "thing.panel", "thing.draftbar");

// --- Load ---

function newState(at) {
  return {
    at,
    entry: null,
    facts: null,
    fromEntry: null,
    refusal: null,
    notInExport: false,
    textMode: "readable",
    whyResult: null,
    whyTarget: "",
    feedbackHappened: "",
    feedbackExpected: "",
    feedbackReporter: "",
    openFeedback: [],
    // The form open under the header, or the editor in the text: "edit_text", "set_due", "feedback", or null.
    activeAction: null,
    actionValue: "",
    actionWords: "",
    cellEdit: null,
    fieldDrafts: {},
    draftRestored: /** @type {null | "current" | "stale"} */ (null),
    draftHeld: false,
    draftUnsaved: false
  };
}

// `delivered_to` is checked against `facts` before the first draw, so that the notice of a stale view and the
// unmount of the extensions come with it.
function checkDelivered(state) {
  if (!state.entry || state.entry.kind !== "rule") return;
  const raw = state.entry.raw || {};
  const count = typeof raw.delivered_to === "number" ? raw.delivered_to : Array.isArray(raw.delivered_to) ? raw.delivered_to.length : null;
  const mine = state.facts.delivered.filter((d) => d.rule === state.entry.address);
  if (count !== null && mine.length !== count) {
    markFolderChanged();
    unmountAllExtensions();
  }
}

function feedbackItem(item, open, metaRows) {
  const file = item.split("#")[0];
  const mine = metaRows.filter((m) => m.address === item || m.address === file);
  const get = (k) => {
    const hit = mine.find((m) => m.key === k);
    return hit ? String(hit.value ?? "") : "";
  };
  const hit = open.find((h) => h.address === item || h.address === file);
  return { path: file, reporter: get("reporter"), reported: get("reported"), text: (hit && hit.description) || item };
}

// The open items of feedback that link to this thing, asked only when `linked_from` names a file of `feedback/`.
// A refusal R02 of `find` (no part of that name) means no open item and is not shown; any other is.
async function loadOpenFeedback(state, app) {
  const linked = Array.isArray(state.entry.raw && state.entry.raw.linked_from) ? state.entry.raw.linked_from : [];
  const fbLinks = linked.map((l) => (Array.isArray(l) ? l[0] : l)).filter((a) => typeof a === "string" && a.startsWith("feedback/"));
  if (fbLinks.length === 0 || isExportMode()) return;
  const fbRes = await callTool("find", { part: "feedback", meta: ["status=open"], limit: FULL_LIST_LIMIT }, app.rpcCtx());
  if (!fbRes.envelope.ok) {
    if (fbRes.envelope.refusal && fbRes.envelope.refusal.code !== "R02") state.refusal = fbRes.envelope.refusal;
    return;
  }
  const open = (fbRes.envelope.result && fbRes.envelope.result.hits) || [];
  const openSet = new Set(open.map((h) => h.address));
  const items = fbLinks.filter((a) => openSet.has(a) || openSet.has(a.split("#")[0]));
  if (items.length === 0) return;
  // Without the meta lines an item is still listed, by its words alone, and the refusal is said.
  const metaRes = await callTool("facts", { relations: ["meta"] }, app.rpcCtx());
  if (!metaRes.envelope.ok) state.refusal = metaRes.envelope.refusal || { uiKey: "S.refusal.other" };
  const metaRows = (metaRes.envelope.ok && metaRes.envelope.result && metaRes.envelope.result.relations && metaRes.envelope.result.relations.meta) || [];
  for (const item of items) state.openFeedback.push(feedbackItem(item, open, metaRows));
}

// With `from` in the fragment: the thing as it was in that state, for the lines that changed since. The state may
// not hold the thing: that answer is not said, and the tab Text then shows no comparison.
async function loadFrom(state, app) {
  if (!app.params.from || isExportMode()) return;
  const prevAt = await callTool("at", { address: state.at, state: app.params.from }, app.rpcCtx(), { silent: true, ignoreDigestDrift: true });
  if (prevAt.envelope.ok && prevAt.envelope.result) {
    const prevEntries = prevAt.envelope.result.entries || [];
    state.fromEntry = prevEntries[0] || prevAt.envelope.result || null;
  }
}

// Reads `at` and `from` of the fragment; `tab` is read by the draw alone.
async function loadThingScreen(app) {
  const at = app.params.at || "";
  const state = newState(at);
  if (!at) return state;
  const atRes = await callTool("at", { address: at }, app.rpcCtx());
  if (atRes.notInExport) {
    state.notInExport = true;
    return state;
  }
  if (!atRes.envelope.ok) {
    state.refusal = atRes.envelope.refusal || null;
    return state;
  }
  // The answer of `at`, with what the facts say of the thing beside it (thing-facts.js).
  const thing = await thingOfAnswer(atRes.envelope, app.rpcCtx());
  if (thing.refusal) {
    state.refusal = thing.refusal;
    return state;
  }
  state.entry = thing.entry;
  if (!state.entry) return state;
  // Titles and the list `Delivered to`: `facts` once for the baseline digest.
  state.facts = await loadDeliveredAndTitles(app.rpcCtx());
  if (state.facts && state.facts.ok) {
    app.setTitles(state.facts.titles);
    checkDelivered(state);
  }
  // The title the header shows, also read by the tab Text to leave out a first heading that says it again: a value
  // of the load, never written by a draw.
  state.shownTitle = thingTitle(state.entry, titlesOf(state, app)).title;
  await loadOpenFeedback(state, app);
  await loadFrom(state, app);
  if (!isExportMode() && canWrite() && /** @type {any} */ (state.entry).file) await restoreDraft(state, app);
  return state;
}

/**
 * The draft of this thing, typed in a tab that closed before its edit was taken, opened again in the editor: said
 * `current` where it was typed on the text the file holds now, `stale` where the file changed since, so that its
 * preview is read as undoing those changes too. Drafts that cannot be read are said under the header.
 * @param {any} state @param {any} app
 */
export async function restoreDraft(state, app) {
  const read = await fetchDrafts(app.rpcCtx());
  if (!read.ok) {
    state.refusal = { uiKey: "S.thing.draft.unread" };
    return;
  }
  const entry = /** @type {any} */ (state.entry);
  const mine = read.drafts.find((/** @type {any} */ d) => d.address === entry.address && d.file === entry.file);
  if (!mine || mine.text === ownText(entry)) return;
  state.actionValue = mine.text;
  state.activeAction = /** @type {any} */ ("edit_text");
  state.draftHeld = true;
  state.draftRestored = mine.base === draftBase(entry) ? "current" : "stale";
}

// --- Actions ---

function dueDates(entry) {
  return Array.isArray(entry.due) ? entry.due : [];
}

function sendToTry(entry, app) {
  if (entry.kind === "table") app.tryPrefill = { mode: "row", query: entry.address, values: "" };
  else if (entry.kind === "tool") app.tryPrefill = { mode: "tool", address: entry.address, values: [] };
  else app.tryPrefill = { mode: "walk", query: entry.address };
  navigate("try", {});
}

// The actions of the thing as it stands. `new_date` takes the date it replaces (the first by default).
function thingActions(state, app) {
  const entry = state && state.entry;
  if (!entry) return [];
  const writes = !isExportMode();
  const drawerExt = drawerExtension(app);
  const canTry = writes && ["way of working", "table", "tool"].includes(entry.kind);
  const title = thingTitle(entry, titlesOf(state, app)).title;
  return [
    writes && writeKindFor(entry) && ownText(entry) !== null
      ? { id: "edit_text", label: t("S.thing.act.edit_text"), run: () => toggleTextEditor(state, app) }
      : null,
    canTry ? { id: "try", label: t("S.folder.card.try"), run: () => sendToTry(entry, app) } : null,
    drawerExt ? { id: "drawer", label: labelOf(drawerExt), run: () => toggleThingDrawer() } : null,
    // Shape with your assistant keeps its place whether or not an extension adds a drawer beside it.
    writes ? { id: "ai", label: t("S.ai.btn"), run: () => openAiBridge({ address: entry.address, title }) } : null,
    writes ? { id: "add_feedback", label: t("S.thing.act.add_feedback"), run: () => toggleFeedbackForm(state) } : null,
    writes ? { id: "new_date", label: t("S.thing.act.new_date"), run: (due) => openDueForm(state, due || dueDates(entry)[0]) } : null,
    writes && dueDates(entry).length > 0 ? { id: "remove_date", label: t("S.thing.act.remove_date"), run: () => removeDueDate(state) } : null,
    app.pendingEdits.length > 0 ? { id: "preview_change", label: t("S.thing.preview_change"), run: () => navigate("change", {}) } : null
  ].filter(Boolean);
}

defineActions("thing", thingActions);

function actionOf(state, app, id) {
  return thingActions(state, app).find((a) => a.id === id) || null;
}

// A button of an action whose words differ from its label (the mark of the assistant before it). An extension's
// button carries no mark: the mark says the assistant.
function markedButton(action, attrs) {
  return el("button", Object.assign({ type: "button", class: "btn", onClick: () => action.run() }, attrs), icon("spark"), action.label);
}

// --- Header ---

// The `title` field first; else a thing written under a heading, other than a way of working, is named by its
// heading line; else its title. A way of working keeps its title (its `Use when` text) on its page as on the
// cards, the walk and the palette: the facts give no heading line of it.
function thingTitle(entry, titles) {
  const own = ownText(entry);
  const first = own ? own.split("\n")[0] : "";
  const headingLine = entry.kind !== "way of working" && /^#{1,6}\s/.test(first) ? first.replace(/^#{1,6}\s+/, "") : "";
  const cardMeta = cardTitleAndSubtitle(entry, titles);
  const named = entry.kind === "way of working" ? cardMeta.title : titles[entry.address] || entry.title || headingLine || shownTitle(entry, titles);
  const title = entry.kind === "tool" ? toolName(named) : named;
  const said = typeof entry.summary === "string" ? entry.summary : "";
  const description = entry.kind === "way of working" && cardMeta.when ? cardMeta.when : entry.kind === "tool" ? toolName(said) : said;
  return { title, description };
}

function titlesOf(state, app) {
  return (state.facts && state.facts.titles) || app.titles || {};
}

function headerMain(entry, state, app) {
  const { title, description } = thingTitle(entry, titlesOf(state, app));
  return el(
    "div",
    { class: "thing-header-main" },
    el("div", { class: "thing-kicker" }, renderKindPill(entry.kind), title !== entry.address && entry.address !== "." ? el("span", { class: "thing-address" }, entry.address) : null),
    el("h1", {}, title),
    description && !sameWords(description, title)
      ? el("p", { class: "muted" }, entry.kind === "way of working" ? [el("strong", {}, t("S.folder.when_prefix") + " "), description] : description)
      : null
  );
}

function headerActions(state, app) {
  const act = (id) => actionOf(state, app, id);
  const edit = act("edit_text");
  const tryIt = act("try");
  const drawer = act("drawer");
  const ai = act("ai");
  const feedback = act("add_feedback");
  const newDate = act("new_date");
  const open = (what) => (state.activeAction === what ? "true" : "false");
  return el(
    "div",
    { class: "row-actions thing-header-actions" },
    edit ? actionButton(edit, { "data-el": "thing-btn-edit", "aria-expanded": open("edit_text") }) : null,
    tryIt ? actionButton(tryIt, { "data-el": "thing-btn-try" }) : null,
    drawer ? actionButton(drawer, { "data-el": "thing-btn-ext-drawer", "aria-expanded": app.thingDrawerOpen ? "true" : "false" }) : null,
    ai ? markedButton(ai, { "data-el": "thing-btn-ai" }) : null,
    feedback ? actionButton(feedback, { class: "btn btn-ghost", "data-el": "thing-btn-add-feedback", "aria-expanded": open("feedback") }) : null,
    // A thing that has a date offers `New date...` beside it, in the strip: the head offers it for a thing with none.
    newDate && dueDates(state.entry).length === 0 ? actionButton(newDate, { class: "btn btn-ghost", "data-el": "thing-btn-add-date", "aria-expanded": open("set_due") }) : null
  );
}

function drawHeader(state, app) {
  return [headerMain(state.entry, state, app), headerActions(state, app)];
}

function renderBreadcrumb(entry, state, app) {
  const partAddr = entry.part || (entry.raw && entry.raw.part) || "";
  return el(
    "nav",
    { class: "thing-breadcrumb", "aria-label": t("S.chrome.tab.folder") },
    el("button", { type: "button", class: "btn btn-ghost", "data-el": "thing-btn-back", onClick: () => navigate("folder", {}) }, icon("arrow-left"), t("S.thing.back")),
    partAddr && partAddr !== "." && partAddr !== entry.address ? [el("span", { class: "muted", "aria-hidden": "true" }, "/"), thingLink(partAddr, titlesOf(state, app), "part")] : null
  );
}

// --- Open work ---

function dueRow(d, state, app) {
  const newDate = actionOf(state, app, "new_date");
  const remove = actionOf(state, app, "remove_date");
  const words = d.words ? t("S.folder.due_entry", { date: localDate(d.date), words: d.words }) : t("S.folder.due_date_only", { date: localDate(d.date) });
  return el(
    "div",
    { class: "strip-row" },
    el("span", {}, words),
    newDate && remove
      ? el(
          "div",
          { class: "row-actions" },
          el("button", { type: "button", class: "btn", "data-el": "thing-btn-new-date", onClick: () => newDate.run(d) }, newDate.label),
          actionButton(remove, { class: "btn btn-ghost", "data-el": "thing-btn-remove-date" })
        )
      : null
  );
}

// A date of the folder (YYYY-MM-DD) as the dates of the strip are written; any other text as it is.
function shownDate(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(text)) ? localDate(text) : String(text);
}

// An item of feedback is named by what it says, its file being the tooltip of the link; it is settled by `Mark as
// handled`, which closes the feedback and never the strip.
function feedbackRow(fb, state, app) {
  const said = fb.text && fb.text !== fb.path ? fb.text : shownTitle({ address: fb.path }, titlesOf(state, app));
  return el(
    "div",
    { class: "strip-row" },
    el(
      "span",
      {},
      thingAnchor(fb.path, app, { tab: null, class: "btn btn-link", title: fb.path, "data-el": "thing-feedback-link" }, said),
      fb.reporter || fb.reported ? el("span", { class: "muted" }, " · " + [fb.reporter, fb.reported ? shownDate(fb.reported) : ""].filter(Boolean).join(" · ")) : null
    ),
    !isExportMode()
      ? el("button", { type: "button", class: "btn", "data-el": "thing-btn-close-feedback", onClick: () => closeFeedbackItem(state, fb.path) }, t("S.thing.close_feedback"))
      : null
  );
}

// The dates due and the open items of feedback, with what can be done to each.
function drawWorkStrip(state, app) {
  const dates = dueDates(state.entry);
  if (dates.length === 0 && state.openFeedback.length === 0) return null;
  return el(
    "section",
    { class: "card open-work-strip", "data-el": "thing-open-work-strip" },
    dates.map((d) => dueRow(d, state, app)),
    state.openFeedback.map((fb) => feedbackRow(fb, state, app))
  );
}

// --- The bar at the foot of the window ---

// While the text is edited, the bar of the editor; else, with edits drafted, the bar of the draft. `Preview change`
// of the draft is filled unless a form of the header is open, whose own button is then the filled one.
function drawFootBar(state, app) {
  if (state.activeAction === "edit_text") return renderEditBar(state);
  const preview = actionOf(state, app, "preview_change");
  if (!preview) return null;
  const n = app.pendingEdits.length;
  return el(
    "div",
    { class: "draft-bar", "data-el": "thing-draft-bar", role: "status" },
    el("span", {}, t("S.thing.draft", { n })),
    actionButton(preview, { class: state.activeAction ? "btn" : "btn btn-primary", "data-el": "thing-btn-preview-change" })
  );
}

// --- The screen ---

function drawEmpty() {
  return el(
    "section",
    { class: "card empty-state", "data-el": "thing-empty" },
    el("h1", {}, t("S.chrome.tab.thing")),
    el("p", {}, t("S.thing.empty")),
    el("button", { type: "button", class: "btn", onClick: () => navigate("folder", {}) }, icon("arrow-left"), t("S.chrome.tab.folder"))
  );
}

function hostOf(name) {
  return el("div", { "data-region": name });
}

function drawThing(state, app) {
  if (!state || !state.at) return drawEmpty();
  if (state.notInExport) return el("div", { class: "screen-thing" }, el("p", { class: "muted" }, t("S.chrome.not_in_export")));
  if (state.refusal && !state.entry) return el("div", { class: "screen-thing" }, renderRefusalBox(state.refusal, app));
  const entry = state.entry;
  if (!entry) return el("div", { class: "muted" }, t("S.chrome.tab.thing"));
  return el(
    "div",
    { class: "screen-thing" },
    renderBreadcrumb(entry, state, app),
    region("thing.header", el("header", { class: "thing-header", "data-el": "thing-header" }), () => drawHeader(state, app)),
    region("thing.refusal", hostOf("thing.refusal"), () => (state.refusal ? renderRefusalBox(state.refusal, app) : null)),
    region("thing.work", hostOf("thing.work"), () => drawWorkStrip(state, app)),
    region("thing.action", hostOf("thing.action"), () => renderActionForm(state, app)),
    region("thing.tabs", renderTablist({ "data-el": "thing-tabs" }), () => renderTabButtons(entry, app, state)),
    region("thing.panel", hostOf("thing.panel"), () => renderTabPanel(entry, state, app)),
    region("thing.draftbar", hostOf("thing.draftbar"), () => drawFootBar(state, app))
  );
}

// Escape, outside a field that takes it itself: it leaves the editor when the text is being edited, else it closes
// the drawer of the extension.
function onKeyDown(ev, state, app) {
  if (ev.key !== "Escape" || !state || !state.entry) return;
  if (state.activeAction === "edit_text") {
    ev.preventDefault();
    editorKeyDown(ev, state, app);
  } else if (app.thingDrawerOpen && drawerExtension(app)) {
    ev.preventDefault();
    toggleThingDrawer(false);
  }
}

// Only the tab is drawn without a load: the load reads `at` and `from`, never `tab`.
function viewRegions(keys) {
  return keys.every((k) => k === "tab") ? ["thing.tabs", "thing.panel"] : null;
}

export const thingScreen = { load: loadThingScreen, draw: drawThing, viewRegions, onKeyDown, typedText: thingTyped };
