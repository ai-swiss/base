// The zone `What needs attention` of the Folder: `To repair` when `check` finds errors (and no other zone is drawn
// then), else the pages behind the folder with the one repair that writes them, and `Open work` with the date it
// is computed for; then, in both cases, what waits for a yes (folder-waiting.js).

import { actionButton } from "../actions.js";
import { addressNodes, el } from "../dom.js";
import { hasShowFlag } from "../fragment.js";
import { localDate, t } from "../messages.js";
import { toggleShow, updateParams } from "../navigation.js";
import { isExportMode } from "../recorded.js";
import { invalidate } from "../render.js";
import { shownTitle } from "../titles.js";
import { icon } from "../components/icons.js";
import { renderRefusalBox } from "../components/refusal.js";
import { thingAnchor } from "../components/thing-anchor.js";
import { copyAndSay } from "../components/toast.js";
import { offeredAction, stageRepair } from "./folder-actions.js";
import { codeSpans, findingCode, findingSentence } from "./folder-look.js";
import { buildOpenWorkItems, findingsByLevel, nextDueOf, pagesToWriteOf, thingsOf } from "./folder-model.js";
import { renderWaiting } from "./folder-waiting.js";

const OPEN_SHOWN = 5;

// The place, the code, the message and the argument of the finding, in the language of the page.
function copyAssistantPrompt(f) {
  return copyAndSay(t("S.folder.assistant_prompt", { code: f.code || "-", where: f.where || "-", message: f.message || "-", argument: f.argument || "-" }));
}

// The place of a finding on a line of its own, as `file:line`, with the control that copies it: what an editor
// opens the file with. The path may break at its slashes, but its last segment and the copy control stay on one
// line, so the control never stands alone under the path.
function renderPlace(where) {
  const cut = where.lastIndexOf("/") + 1;
  const copy = el(
    "button",
    { type: "button", class: "btn btn-ghost btn-sm btn-icon", "data-el": "folder-repair-copy-place", "aria-label": t("S.folder.copy_place", { where }), title: t("S.chrome.copy"), onClick: () => copyAndSay(where) },
    icon("copy")
  );
  return el(
    "span",
    { class: "repair-where" },
    el("code", { class: "repair-place" }, where.slice(0, cut), el("span", { class: "repair-place-end" }, where.slice(cut), copy))
  );
}

function openCorrect(state, f) {
  state.correctFinding = f;
  state.correctOld = f.argument || f.expected || "";
  state.correctNew = "";
  invalidate("folder.attention");
}

// The repair the page computes for one finding, or null: an export prepares no change, and most codes have no
// computed repair.
function repairButton(f, state, app, nextClass) {
  if (isExportMode()) return null;
  if (f.code === "E321" || f.code === "E322") {
    const pin = [{ op: "pin", where: String(f.where || "").replace(/\/AGENTS\.md$/, "") }];
    return el("button", { type: "button", class: nextClass(), "data-el": "folder-btn-review-pin", onClick: () => stageRepair(pin, app) }, t("S.folder.review_pin"));
  }
  if (f.code === "E302") {
    return el("button", { type: "button", class: nextClass(), "data-el": "folder-btn-correct", onClick: () => openCorrect(state, f) }, t("S.folder.correct"));
  }
  return null;
}

// The handoff to the assistant, offered on every finding as the quiet control beside the repair, if any.
function assistantButton(f) {
  return el("button", { type: "button", class: "btn", "data-el": "folder-btn-copy-assistant", onClick: () => copyAssistantPrompt(f) }, t("S.folder.copy_assistant"));
}

// One finding: its sentence, its code after it, its place, then one row of actions under them, at the left: the
// repair the page computes (filled when it is the first), then Copy for your assistant.
function renderRepairList(errors, state, app, nextClass) {
  const items = [];
  for (const f of errors) {
    const places = f.where ? [f.where] : [];
    const button = repairButton(f, state, app, nextClass);
    items.push(
      el(
        "li",
        { class: "repair-item" },
        el(
          "div",
          { class: "repair-main" },
          el("span", { class: "repair-msg" }, ...findingSentence(f)),
          " ",
          findingCode(f.code),
          ...places.map(renderPlace)
        ),
        el("div", { class: "row-actions repair-actions" }, button, assistantButton(f))
      )
    );
  }
  return el("ul", { class: "repair-list", "data-el": "folder-repair-list" }, items);
}

function textField(dataEl, labelKey, value, onValue) {
  return el(
    "label",
    { class: "field-label" },
    el("span", {}, t(labelKey)),
    el("input", { type: "text", class: "input", "data-el": dataEl, value, onInput: (ev) => onValue(ev.target.value) })
  );
}

// `Correct...`: the reference as it stands and the one that replaces it, staged in the active change.
function renderCorrectForm(state, app) {
  const submit = (ev) => {
    ev.preventDefault();
    const where = String(state.correctFinding.where || "").replace(/:\d+$/, "");
    stageRepair([{ op: "replace_reference", where, old: state.correctOld, next: state.correctNew }], app);
  };
  return el(
    "form",
    { class: "inline-form", "data-el": "folder-correct-form", onSubmit: submit },
    textField("folder-correct-old", "S.folder.correct_old", state.correctOld, (v) => { state.correctOld = v; }),
    textField("folder-correct-new", "S.folder.correct_new", state.correctNew, (v) => { state.correctNew = v; }),
    el("button", { type: "submit", class: "btn btn-primary", "data-el": "folder-correct-submit" }, t("S.folder.correct_submit"))
  );
}

// One filled button on the screen: the first repair in reading order, or the submit of `Correct...` while its form
// is open; every other repair is outlined. An export writes nothing: it draws no button that prepares a change,
// and says once why.
function renderRepairBox(errors, state, app) {
  let filledGiven = Boolean(state.correctFinding);
  const nextClass = () => {
    if (filledGiven) return "btn";
    filledGiven = true;
    return "btn btn-primary";
  };
  const list = renderRepairList(errors, state, app, nextClass);
  const withheld = isExportMode() && errors.some((f) => f.code === "E321" || f.code === "E322" || f.code === "E302");
  return el(
    "div",
    { class: "card card-danger", "data-el": "folder-to-repair" },
    el("h3", {}, t("S.folder.to_repair_count", { n: errors.length })),
    list,
    withheld ? el("p", { class: "muted" }, t("S.folder.repair_not_in_export")) : null,
    state.correctFinding ? renderCorrectForm(state, app) : null,
    // In an export nothing can be repaired: the sentence says what the view shows instead of asking for a repair.
    el("p", { class: "muted", "data-el": "folder-broken-stop" }, t(isExportMode() ? "S.chrome.export_broken" : "S.folder.broken_stop"))
  );
}

// The one date control sets the key `on`, which loads `check` again with that date.
function renderOpenHead(state, count) {
  const toggle = () => {
    state.asOfOpen = !state.asOfOpen;
    invalidate("folder.attention");
  };
  const asOfLabel = t("S.folder.as_of", { date: localDate(state.asOfDate) });
  return [
    el(
      "div",
      { class: "zone-head" },
      el("h3", {}, count > 0 ? t("S.folder.open_work_count", { n: count }) : t("S.folder.open_work")),
      isExportMode()
        ? null
        : el("button", { type: "button", class: "btn btn-ghost", "data-el": "folder-as-of-btn", "aria-expanded": state.asOfOpen ? "true" : "false", onClick: toggle }, asOfLabel)
    ),
    state.asOfOpen
      ? el("input", {
          type: "date",
          class: "input input-inline",
          "data-el": "folder-as-of-input",
          "aria-label": asOfLabel,
          value: state.asOfDate,
          onChange: (ev) => {
            const v = ev.target.value || "";
            state.asOfOpen = false;
            updateParams({ on: /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null });
          }
        })
      : null
  ];
}

// A row is a link and holds no button: it opens the thing, where the strip has the actions. A thing with no title
// of its own (a feedback file) is named by what its row says, its path under it.
function renderOpenRow(item, app, thingsByAddress) {
  const desc =
    item.type === "due"
      ? item.words
        ? t("S.folder.due_entry", { date: localDate(item.date), words: item.words })
        : t("S.folder.due_date_only", { date: localDate(item.date) })
      : item.text || "";
  const late = typeof item.age === "number" && item.age > 0;
  const age = late ? t("S.folder.age_days", { n: item.age }) : item.age === 0 ? t("S.folder.age_today") : "";
  const thing = thingsByAddress.get(item.address) || { address: item.address };
  const title = shownTitle(thing, app.titles || {});
  const untitled = title === item.address && item.type !== "due" && desc;
  return el(
    "li",
    { class: "open-work-item" },
    thingAnchor(
      item.address,
      app,
      { class: "open-work-link" },
      el("span", { class: "open-work-age" + (late ? " text-warn" : " muted") }, age),
      untitled
        ? el("span", { class: "open-work-thing" }, desc, el("span", { class: "open-work-path mono muted" }, ...addressNodes(item.address)))
        : el("span", { class: "open-work-thing" }, title),
      untitled ? null : el("span", { class: "open-work-words muted" }, desc)
    )
  );
}

function renderOpenBody(items, state, app) {
  if (items.length === 0 && isExportMode()) {
    // An export is read on other days than the one it was made; it computes no due date.
    return el("p", { class: "muted" }, t("S.folder.nothing_open_export"));
  }
  if (items.length === 0) {
    const next = nextDueOf(thingsOf(state.findEnv), state.asOfDate);
    return [
      el("p", { class: "muted" }, t("S.folder.nothing_open")),
      next ? el("p", { class: "muted" }, t("S.folder.next_date", { date: localDate(next.date), thing: shownTitle({ address: next.address }, app.titles || {}) })) : null
    ];
  }
  const showAll = hasShowFlag(app.params, "open");
  const byAddress = new Map((app.cachedThings || []).map((x) => [x.address, x]));
  return [
    el("ul", { class: "open-work-list", "data-el": "folder-open-work-list" }, (showAll ? items : items.slice(0, OPEN_SHOWN)).map((item) => renderOpenRow(item, app, byAddress))),
    items.length > OPEN_SHOWN && !showAll
      ? el("button", { type: "button", class: "btn btn-ghost", "data-el": "folder-btn-show-all-open", onClick: () => toggleShow("open") }, t("S.folder.show_all_open", { n: items.length }))
      : null
  ];
}

function renderOpenWork(state, app) {
  const items = buildOpenWorkItems(state);
  return el("div", { class: "card", "data-el": "folder-open-work" }, renderOpenHead(state, items.length), renderOpenBody(items, state, app));
}

// The remark `page behind` for the pages the program writes again: one sentence, the place of each page, and the
// one action `Update pages`, filled, which writes them all. It is no error: the box is not red. It is drawn on a
// folder with no error only, since a write of the pages alone would leave a folder with errors as it is. An export
// writes nothing and says so in place of the button.
function renderPagesBehind(pages, state, app) {
  const updatePages = isExportMode() ? null : offeredAction(state, app, "update-pages");
  return el(
    "div",
    { class: "card", "data-el": "folder-pages-behind" },
    el("h3", {}, t("S.folder.pages_behind_count", { n: pages.length })),
    el("p", { class: "repair-main" }, el("span", { class: "repair-msg" }, ...codeSpans(t("S.remark.page-behind"))), ...pages.map((r) => renderPlace(String(r.address || "")))),
    updatePages
      ? el("div", { class: "row-actions repair-actions" }, actionButton(updatePages, { class: "btn btn-primary", "data-el": "folder-btn-update-pages" }))
      : isExportMode()
        ? el("p", { class: "muted" }, t("S.folder.repair_not_in_export"))
        : null
  );
}

// What fills the zone. A refusal met by the load (of `check`, or of the dates of open items) is said here, the
// first thing the zone shows, never left to an empty page. What waits for a yes comes from `check` alone, so a folder
// with errors shows it too: a proposal or a file not yet agreed may be its repair.
export function renderAttention(state, app) {
  const errors = findingsByLevel(state.checkEnv, "error");
  const pages = pagesToWriteOf(state.checkEnv);
  return [
    el("h2", {}, t("S.folder.zone.attention")),
    state.error ? renderRefusalBox(state.error, app) : null,
    errors.length > 0 ? renderRepairBox(errors, state, app) : null,
    errors.length === 0 && pages.length > 0 ? renderPagesBehind(pages, state, app) : null,
    errors.length > 0 ? null : renderOpenWork(state, app),
    renderWaiting(state.checkEnv, app)
  ];
}
