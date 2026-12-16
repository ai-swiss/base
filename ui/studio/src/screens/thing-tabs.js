// Thing: the strip of tabs (Text, a middle tab that depends on the kind, Details), the panel of the tab shown, and
// the middle tab of a way of working. Each other panel has its module: thing-text.js, thing-middle.js
// and thing-details.js; what edits in a panel comes from thing-edit.js.
//
// `renderWayTab` is also drawn by Try, read only.

import { renderRawCall } from "../components/call-details.js";
import { renderTab } from "../components/tabs.js";
import { el } from "../dom.js";
import { t, kindLabel, reasonLabel } from "../messages.js";
import { updateParams } from "../navigation.js";
import { renderDetailsTab } from "./thing-details.js";
import { nameOf, renderLinkList, section, thingLink } from "./thing-links.js";
import { renderPartTab, renderRecordTab, renderRuleTab, renderSourceTab, renderTableTab, renderToolTab } from "./thing-middle.js";
import { renderTextTab } from "./thing-text.js";

function middleTabLabel(kind) {
  if (kind === "way of working") return t("S.thing.tab.way");
  if (kind === "rule") return t("S.thing.tab.rule");
  if (kind === "table" || kind === "row") return t("S.thing.tab.table");
  if (kind === "tool") return t("S.thing.tab.tool");
  if (kind === "record") return t("S.thing.tab.record");
  if (kind === "part") return t("S.thing.tab.part");
  return t("S.thing.tab.source");
}

function defaultTab(kind) {
  return kind === "rule" || kind === "part" || kind === "table" || kind === "row" ? "delivery" : "text";
}

// The tab shown: the one of the fragment, else Text when a draft was restored, else the kind default.
/** @param {any} entry @param {any} app @param {any} [state] */
export function shownTab(entry, app, state) {
  if (app.params.tab) return app.params.tab;
  if (state && state.draftRestored) return "text";
  return defaultTab(entry.kind);
}

// The tabs of a thing, for the tab list that holds them. A tab is a key of the fragment that no load reads.
/** @param {any} entry @param {any} app @param {any} [state] */
export function renderTabButtons(entry, app, state) {
  const tab = shownTab(entry, app, state);
  const tabBtn = (key, label) =>
    renderTab("thing-tab-" + key, tab === key, label, () => updateParams({ tab: key }), { "data-el": "thing-tab-" + key, "aria-controls": "thing-panel-" + key });
  return [tabBtn("text", t("S.thing.tab.text")), tabBtn("delivery", middleTabLabel(entry.kind)), tabBtn("facts", t("S.thing.tab.facts"))];
}

// The panel of the tab shown.
export function renderTabPanel(entry, state, app) {
  const tab = shownTab(entry, app, state);
  if (tab === "text") return renderTextTab(entry, state, app);
  if (tab === "delivery") return renderDeliveryTab(entry, state, app);
  return renderDetailsTab(entry, state, app);
}


// --- The middle tab of a way of working ---

function walkSums(walk) {
  let l = 0;
  let b = 0;
  for (const step of walk) {
    const lines = Array.isArray(step) ? step[4] : step?.lines;
    const bytes = Array.isArray(step) ? step[5] : step?.bytes;
    if (typeof lines === "number") l += lines;
    if (typeof bytes === "number") b += bytes;
  }
  return { s: walk.length, l, b };
}

export function renderWayTab(entry, app) {
  const raw = entry.raw || {};
  const out = [];
  const walk = Array.isArray(raw.walk) ? raw.walk : [];
  if (walk.length > 0) {
    out.push(el("p", { class: "muted" }, t("S.thing.walk_summary", walkSums(walk))));
    out.push(renderWalkList(walk, app));
  }
  const reasonOf = (row, idx, prop) => {
    if (Array.isArray(row)) return row[idx];
    if (row && typeof row === "object") return row[prop];
    return "";
  };
  const reasonList = (rows, idx, prop) =>
    renderLinkList(rows, app.titles, (row) => {
      const why = reasonOf(row, idx, prop);
      return why ? el("span", { class: "muted reason" }, " · " + reasonLabel(why, nameOf(app))) : null;
    });
  // The section says what it lists; its order is the order of `delivered` in the answer of `at`.
  if (Array.isArray(raw.delivered)) out.push(section(t("S.thing.delivered_rules"), reasonList(raw.delivered, 2, "reason")));
  // `replaced` is `{ rule, title, replacer }`: the reason shown is the rule that replaces it.
  if (Array.isArray(raw.replaced) && raw.replaced.length > 0) {
    const rows = raw.replaced.map((r) => {
      const replacer = reasonOf(r, 2, "replacer");
      const why = replacer ? "replaced by " + String(replacer) : "";
      if (Array.isArray(r)) return [r[0], r[1], why];
      if (r && typeof r === "object") return Object.assign({}, r, { reason: why });
      return r;
    });
    out.push(section(t("S.thing.replaced"), reasonList(rows, 2, "reason")));
  }
  if (Array.isArray(raw.read_not_delivered) && raw.read_not_delivered.length > 0) {
    out.push(section(t("S.thing.read_not_delivered"), reasonList(raw.read_not_delivered, 1, "cause")));
  }
  if (Array.isArray(raw.delivered_from_beside) && raw.delivered_from_beside.length > 0) {
    out.push(section(t("S.thing.delivered_from_beside"), reasonList(raw.delivered_from_beside, 1, "reason")));
  }
  // The program's raw answer closes the panel, as it closes every answer.
  if (walk.length > 0) out.push(renderRawCall(entry.raw || walk));
  return out;
}

// The walk as numbered steps: what is read, its title, the file and the reason in words. The size of each step
// stays in the program's raw answer; the sums stand above the list. Each piece after the title carries its own
// separator, so that a piece that wraps takes its separator along; in a narrow window each piece takes its own
// line and the separator is not drawn (screens.css), so that no line starts with it.
export function renderWalkList(walk, app) {
  return el(
    "ol",
    { class: "walk-list" },
    walk.map((step) => {
      const [reads, address, file, note] = Array.isArray(step)
        ? [step[1], step[2], step[3], step[6]]
        : [step.label, step.address, step.file, step.note];
      return el(
        "li",
        { class: "walk-step" },
        el(
          "span",
          { class: "walk-step-body" },
          el("span", { class: "kind-word" }, kindLabel(reads)),
          " ",
          reads === "page" || reads === "face" ? el("span", {}, nameOf(app)(address)) : thingLink(String(address), app.titles, reads),
          file ? el("span", { class: "muted walk-piece" }, el("span", { class: "walk-sep", "aria-hidden": "true" }, " · "), file) : null,
          note ? el("span", { class: "reason walk-piece" }, el("span", { class: "walk-sep", "aria-hidden": "true" }, " · "), reasonLabel(note, nameOf(app))) : null
        )
      );
    })
  );
}


function deliveryParts(entry, state, app) {
  const kind = entry.kind;
  if (kind === "way of working") return renderWayTab(entry, app);
  if (kind === "rule") return renderRuleTab(entry, state, app);
  if (kind === "table" || kind === "row") return renderTableTab(entry, state);
  if (kind === "tool") return renderToolTab(entry, app);
  if (kind === "part") return renderPartTab(entry, app);
  if (kind === "record") return renderRecordTab(entry, state, app);
  return renderSourceTab(entry, app);
}

// The tab already names the panel; no heading repeats it.
function renderDeliveryTab(entry, state, app) {
  const panel = el("section", { id: "thing-panel-delivery", class: "thing-panel", role: "tabpanel", "aria-labelledby": "thing-tab-delivery", "data-el": "thing-delivery-panel" });
  for (const p of deliveryParts(entry, state, app)) if (p) panel.appendChild(p);
  return panel;
}
