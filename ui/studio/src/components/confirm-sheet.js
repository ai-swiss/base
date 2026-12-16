// The sheet `You confirm`: what a keep will change, file by file, with the witness of its print, before the one click
// that keeps. Enter never writes while it is open: the keep takes a click on Keep.

import { icon } from "./icons.js";
import { el } from "../dom.js";
import { t, hasMessage } from "../messages.js";
import { closeConfirmSheet } from "../overlays.js";
import { focusDialog, trapFocus } from "./dialog.js";
import { renderDocumentDiff } from "./document-diff.js";
import { renderRefusalBox } from "./refusal.js";
import { copyAndSay } from "./toast.js";

// Enter activates the focused button or summary, and does nothing anywhere else (such as the diff that holds
// initial focus when the sheet opens, so pressing Enter out of habit never writes).
/** @param {any} target */
export function blocksEnter(target) {
  const safe = target && (target.tagName === "SUMMARY" || target.tagName === "BUTTON");
  return !safe;
}

// What happens to a file, in the words of the page where it has them.
/** @param {any} what */
function whatText(what) {
  const whatKey = "S.confirm.what." + what;
  return hasMessage(whatKey) ? t(whatKey) : String(what);
}

// The files written: each with what happens to it, and whether it is a page the program writes again.
/** @param {any} sheet */
function renderWrites(sheet) {
  const rows = Array.isArray(sheet.previewWrites) ? sheet.previewWrites : [];
  if (rows.length === 0) return null;
  return el(
    "div",
    {},
    el("h3", {}, t("S.confirm.writes")),
    el(
      "ul",
      { class: "confirm-writes-list" },
      rows.map((/** @type {any} */ w) => {
        const path = Array.isArray(w) ? w[0] : w.path;
        const what = Array.isArray(w) ? w[1] : w.status || w.action || "";
        const isPage = sheet.pagesOnly === true || (Array.isArray(sheet.pages) && sheet.pages.includes(path));
        return el(
          "li",
          {},
          el("code", {}, String(path || "")),
          what ? el("span", { class: "muted" }, " " + whatText(what)) : null,
          isPage ? el("span", { class: "muted" }, " · " + t("S.confirm.page_updated")) : null
        );
      })
    )
  );
}

// The witness is folded, never removed.
/** @param {any} sheet */
function renderWitness(sheet) {
  if (!sheet.witness) return null;
  return el(
    "details",
    { class: "witness-details" },
    el("summary", {}, t("S.confirm.witness")),
    el(
      "div",
      { class: "witness-row" },
      el("p", { class: "muted witness-help" }, t("S.help.witness")),
      el("code", { class: "mono witness-code" }, sheet.witness),
      el("button", { type: "button", class: "btn btn-ghost", onClick: () => copyAndSay(sheet.witness) }, t("S.chrome.copy"))
    )
  );
}

/** @param {any} sheet */
function renderFooter(sheet) {
  const busy = Boolean(sheet.busy);
  return el(
    "div",
    { class: "modal-footer" },
    el("button", { type: "button", class: "btn btn-ghost", disabled: busy, onClick: () => closeConfirmSheet() }, t("S.confirm.cancel")),
    sheet.onKeepInBatch
      ? el("button", { type: "button", class: "btn", "data-el": "confirm-btn-batch", disabled: busy, onClick: () => sheet.onKeepInBatch() }, t("S.confirm.batch_btn"))
      : null,
    // Enter writes nothing in the sheet, a guard against a key pressed out of habit: the sheet says which keys write,
    // beside Write, and Write is described by that sentence.
    // A print that `keep` would refuse has no Keep: Cancel is the one way out of the sheet.
    sheet.confirmLabel === null ? null : el("span", { class: "muted confirm-key-hint", id: "confirm-key-hint" }, t("S.confirm.key_hint")),
    sheet.confirmLabel === null
      ? null
      : el(
          "button",
          {
            type: "button",
            class: "btn btn-primary",
            "data-el": "confirm-btn-write",
            "aria-describedby": "confirm-key-hint",
            disabled: busy,
            onClick: () => sheet.onConfirm && sheet.onConfirm()
          },
          sheet.confirmLabel || t("S.confirm.write_btn")
        )
  );
}

// The verdict of the ratchet when `keep` would refuse, with the error findings it would add.
/** @param {any} sheet @param {any[]} gained */
function renderRefused(sheet, gained) {
  const refusedKey = "S.change.refused." + String(sheet.refused || "").replace(/[^a-z]+/g, "_");
  const said = hasMessage(refusedKey) ? t(refusedKey) : t("S.change.refused.other", { cause: String(sheet.refused) });
  const findings = gained.length > 0
    ? el("ul", {}, gained.map((f) => el("li", {}, el("code", {}, String(f[1] || "")), " " + String(f[0] || "") + " " + String(f[2] || ""))))
    : null;
  return el("div", { class: "banner banner-error", "data-el": "change-refused", role: "alert" }, el("strong", {}, said), findings);
}

// What the print says before any file: each difference that widens what can happen without a new yes (the `trust:`
// lines, Part 1, I.5.7), then the verdict of the ratchet when `keep` would refuse, with the error findings it would
// add. Both stand before the button that keeps.
/** @param {any} sheet */
export function renderVerdict(sheet) {
  const trust = Array.isArray(sheet.trust) ? sheet.trust : [];
  const gained = Array.isArray(sheet.gained) ? sheet.gained : [];
  return [
    trust.length > 0
      ? el(
          "div",
          { class: "trust-block", "data-el": "change-trust", role: "note" },
          el("h3", {}, t("S.change.trust_title", { n: trust.length })),
          el("ul", {}, trust.map((/** @type {any} */ x) => el("li", { "data-class": String(x.class || "") }, String(x.text || x.class || ""))))
        )
      : null,
    sheet.refused ? renderRefused(sheet, gained) : null
  ];
}

/** @param {any} sheet @param {any} app */
export function renderConfirmSheet(sheet, app) {
  if (!sheet) return null;
  const dialog = el(
    "div",
    {
      class: "modal-card modal-sheet",
      "data-el": "confirm-sheet",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "confirm-sheet-title",
      tabIndex: "-1",
      onKeyDown: (/** @type {any} */ ev) => trapFocus(ev, ev.currentTarget)
    },
    el(
      "div",
      { class: "modal-header" },
      // The sheet is titled by what it writes: "You confirm:" and its object.
      el("h2", { id: "confirm-sheet-title" }, t("S.confirm.title", { object: sheet.title || t("S.confirm.object_change") })),
      // One Cancel, at the foot; the top holds a close button without words, which does the same.
      el(
        "button",
        {
          type: "button",
          class: "btn btn-ghost btn-icon",
          "data-el": "confirm-sheet-close",
          "aria-label": t("S.chrome.close"),
          title: t("S.chrome.close"),
          disabled: Boolean(sheet.busy),
          onClick: () => closeConfirmSheet()
        },
        icon("close")
      )
    ),
    el(
      "div",
      { class: "modal-body" },
      // When Keep would refuse the print, the verdict stands first; on valid changes renderVerdict is null so the diff stands first and takes initial focus.
      renderVerdict(sheet),
      sheet.diffFiles && sheet.diffFiles.length > 0
        ? renderDocumentDiff({ files: sheet.diffFiles, interactive: false, pagesOnly: sheet.pagesOnly === true, focusable: true })
        : null,
      sheet.summary ? el("p", { class: "confirm-summary" }, sheet.summary) : null,
      sheet.extensionNote ? el("p", { class: "confirm-ext-note" }, sheet.extensionNote) : null,
      renderWrites(sheet),
      renderWitness(sheet),
      sheet.readonlyCmd
        ? el("div", { class: "cli-box" }, el("p", { class: "muted" }, t("S.change.readonly_notice")), el("code", {}, sheet.readonlyCmd))
        : null,
      sheet.error ? renderRefusalBox(sheet.error, app) : null
    ),
    renderFooter(sheet)
  );
  const initialFocus = (dialog.querySelector && dialog.querySelector("[data-el='diff-root']")) || dialog;
  focusDialog(dialog, initialFocus);
  // The guard on Enter is the page's keydown handler (main.js), the one place that holds it for the sheet.
  return el("div", { class: "modal-backdrop" }, dialog);
}
