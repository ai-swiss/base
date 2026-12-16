// Page 0: a folder that is not a BASE yet. The files Start would add, each with its lines on a click, the title
// field, and Start, or on a read-only page the command that does the same.

import { actionButton } from "../actions.js";
import { el } from "../dom.js";
import { hasMessage, t } from "../messages.js";
import { isExportMode } from "../recorded.js";
import { declareRegions, redraw, region, invalidate } from "../render.js";
import { callTool } from "../rpc.js";
import { canWrite } from "../write.js";
import { copyPromptButton } from "../components/copy-prompt.js";
import { renderHelpTip } from "../components/help-tip.js";
import { icon } from "../components/icons.js";
import { renderRefusalBox } from "../components/refusal.js";
import { copyAndSay } from "../components/toast.js";
import { offeredAction } from "./folder-actions.js";
import { page0TitleName, startTitleOf } from "./folder-model.js";

declareRegions("page0.adds", "page0.inventory", "page0.controls");

function previewWrites(state) {
  const preview = state.startPreview;
  return preview && preview.result && Array.isArray(preview.result.writes) ? preview.result.writes : [];
}

// The lines of one file of a preview, from the `+` entries of its hunks, joined as they are written.
function previewLinesOf(w) {
  if (typeof w.newText === "string") return w.newText;
  const hunks = Array.isArray(w.hunks) ? w.hunks : [];
  const added = [];
  for (const h of hunks) for (const l of h.lines || []) if (l.type === "add") added.push(l.text);
  return added.length > 0 ? added.join("\n") : null;
}

// The row button is drawn again by the click; the focus goes back to the button of the same row.
function toggleRow(state, idx) {
  state.expandedWrites = Object.assign({}, state.expandedWrites, { [idx]: !(state.expandedWrites && state.expandedWrites[idx]) });
  const hadFocus = document.activeElement && document.activeElement.classList.contains("page0-row-btn");
  redraw("page0.inventory");
  const again = document.querySelectorAll(".page0-row-btn")[idx];
  if (hadFocus && again) again.focus();
}

function renderInventoryRow(w, idx, state) {
  const expanded = Boolean(state.expandedWrites && state.expandedWrites[idx]);
  const jobKey = "S.start.job." + w.path;
  const jobText = hasMessage(jobKey) ? t(jobKey) : "";
  const fileLines = expanded ? previewLinesOf(w) : null;
  return el(
    "li",
    { class: "page0-inventory-row", "data-el": "page0-inventory-row" },
    el(
      "button",
      { type: "button", class: "row-btn page0-row-btn", "aria-expanded": expanded ? "true" : "false", onClick: () => toggleRow(state, idx) },
      icon(expanded ? "chevron-down" : "chevron-right"),
      el("code", { class: "page0-file-name" }, w.path),
      jobText ? el("span", { class: "muted page0-file-job" }, jobText) : null
    ),
    !expanded
      ? null
      : fileLines !== null
      ? el("pre", { class: "page0-preview code-preview", "data-el": "page0-inventory-preview" }, fileLines)
      : el("p", { class: "page0-preview muted", "data-el": "page0-inventory-preview" }, t("S.start.no_lines"))
  );
}

function renderInventory(state) {
  const writes = previewWrites(state);
  if (writes.length === 0) return null;
  return el("ul", { class: "page0-inventory", "data-el": "page0-inventory" }, writes.map((w, idx) => renderInventoryRow(w, idx, state)));
}

// On a read-only page the command shown carries the witness of a preview: a new title is previewed again when
// the field is left, and the inventory and the command then show that title.
async function previewTitle(state, app, value) {
  if (canWrite() || isExportMode()) return;
  const title = String(value).trim() || page0TitleName(app.activeRootName());
  if (title === state.startPreviewTitle) return;
  const prev = await callTool("change", { edits: [{ op: "start", title }] }, app.rpcCtx());
  state.startPreview = prev.envelope;
  state.startPreviewTitle = title;
  invalidate("page0.adds", "page0.inventory", "page0.controls");
}

function renderTitleField(state, app) {
  return el(
    "label",
    { class: "field-label" },
    el("span", {}, t("S.start.title")),
    el("input", {
      type: "text",
      class: "input",
      "data-el": "page0-title-input",
      value: state.startTitle !== null ? state.startTitle : page0TitleName(app.activeRootName()),
      onInput: (ev) => {
        state.startTitle = ev.target.value;
      },
      onChange: (ev) => previewTitle(state, app, ev.target.value)
    })
  );
}

// The change Start makes, one JSON line that `base change --edits -` prints as it is, with the witness of the preview
// shown when that preview is of this very title; without it the command previews only.
function readonlyCommand(state, app) {
  const preview = state.startPreview;
  const title = startTitleOf(state, app.activeRootName());
  const payload = JSON.stringify(["start", title]);
  const witness =
    preview && preview.ok && preview.result && typeof preview.result.witness === "string" && state.startPreviewTitle === title ? preview.result.witness : "";
  const cmd = "printf '%s\\n' '" + payload.replace(/'/g, "'\\''") + "'" + (witness ? " | base keep '" + witness + "' --edits -" : " | base change --edits -");
  return { cmd, witness };
}

function copyCliButton(cmd) {
  return el("button", { type: "button", class: "btn", "data-el": "page0-btn-copy-cli", onClick: () => copyAndSay(cmd) }, t("S.change.copy_cli"));
}

// Start on a page that writes. On a read-only page the main way is the prompt for an assistant, filled, under the
// sentence that says how to open Studio so that it writes; the command that does the start by hand comes after,
// with its own quiet button.
function renderControls(state, app) {
  const start = offeredAction(state, app, "start");
  const title = startTitleOf(state, app.activeRootName());
  if (start) {
    return [
      el("div", { class: "row-actions page0-actions" }, actionButton(start, { class: "btn btn-primary btn-lg", "data-el": "page0-btn-start" }), copyPromptButton(title)),
      state.error ? renderRefusalBox(state.error, app) : null
    ];
  }
  const command = readonlyCommand(state, app);
  return [
    el("p", { class: "page0-readonly-lead" }, t("S.chrome.readonly_why")),
    el("div", { class: "row-actions page0-actions" }, copyPromptButton(title, { filled: true })),
    el(
      "div",
      { class: "cli-box", "data-el": "page0-readonly-cli" },
      el("p", { class: "muted" }, t(command.witness ? "S.start.readonly_hint" : "S.start.readonly_preview_hint")),
      el("code", {}, command.cmd),
      el("div", { class: "row-actions" }, copyCliButton(command.cmd))
    ),
    state.error ? renderRefusalBox(state.error, app) : null
  ];
}

function addsText(state) {
  const n = previewWrites(state).length;
  return t("S.start.adds", { n });
}

export function renderPage0(state, app) {
  return el(
    "section",
    { class: "page0-card", "data-el": "page0-card" },
    el("h1", { "data-el": "page0-heading" }, t("S.start.head", { title: page0TitleName(app.activeRootName()) })),
    state.startPreview
      ? region("page0.adds", el("p", { class: "page0-adds", "data-el": "page0-adds" }), () => addsText(state))
      : null,
    region("page0.inventory", el("div", { "data-region": "page0.inventory" }), () => renderInventory(state)),
    el("p", { class: "page0-guarantee", "data-el": "page0-guarantee" }, t("S.start.guarantee")),
    renderTitleField(state, app),
    region("page0.controls", el("div", { "data-region": "page0.controls" }), () => renderControls(state, app)),
    // The code of the finding, for whoever reads the standard, with one sentence behind its "?".
    el(
      "div",
      { class: "row-inline page0-check-row" },
      el("span", { class: "muted page0-check-code", "data-el": "page0-check-code" }, t("S.start.check_line", { code: "E232" })),
      renderHelpTip("S.help.check_line", { code: "E232" })
    )
  );
}
