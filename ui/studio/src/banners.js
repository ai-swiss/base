// What the page says at the top of the main region, above the screen: that it is an export, a piece of the address
// it did not understand, that the folder changed, a call that failed, a configuration it could not read, what
// the last write did, a notice, and a refusal that belongs to no control.

import { el } from "./dom.js";
import { failureText } from "./failures.js";
import { t } from "./messages.js";
import { reload } from "./navigation.js";
import { isExportMode } from "./recorded.js";
import { invalidate } from "./render.js";
import { app as appState, isFolderChanged } from "./state.js";
import { canWrite } from "./write.js";
import { returnToAgreement } from "./screens/change-agreements.js";
import { unreadKeys } from "./screens/folder-model.js";
import { notAgreedAnchor } from "./components/changes-anchor.js";
import { refusalSentence, renderRefusalBox } from "./components/refusal.js";

/** @param {any} w */
function ackSentence(w) {
  if (w.outcome === "kept") return t("S.change.ack.yes", { files: (w.files || []).join(", ") || "-" });
  if (w.outcome === "readonly") return t("S.change.ack.readonly");
  if (w.outcome === "unchanged") return t("S.change.ack.unchanged");
  if (w.outcome === "placed, not agreed") return t("S.change.ack.not_agreed", { reason: w.reason || "-" });
  if (w.outcome === "kept; not placed") return t("S.change.ack.not_placed", { files: (w.left || []).join(", ") || "-" });
  return t("S.change.ack.other", { outcome: w.outcome == null ? "-" : String(w.outcome) });
}

// Persistent named receipt for every write outcome (WCAG 2.2.1): stays in a named region until closed.
export function renderWriteAck(lastWrite) {
  if (!lastWrite) return null;
  const close = () => {
    appState.lastWrite = null;
    invalidate("banners");
  };
  return el(
    "div",
    { class: "banner banner-info", "data-el": "banner-write-ack", role: "region", "aria-label": t("S.change.ack.region_label") },
    el("span", {}, ackSentence(lastWrite)),
    el(
      "div",
      { class: "row-actions" },
      lastWrite.outcome === "kept" && canWrite() && lastWrite.witness
        ? el("button", { type: "button", class: "btn btn-sm", "data-el": "write-ack-return", onClick: () => returnToAgreement(appState, { witness: lastWrite.witness }) }, t("S.change.agreements.return"))
        : null,
      el("button", { type: "button", class: "btn btn-sm btn-ghost", "data-el": "write-ack-close", onClick: close }, t("S.change.ack.close"))
    )
  );
}

// The folder moved under the screen drawn: Reload draws it again, and the link shows what differs from the agreed
// state now. Neither moves anything before the click. The bar is in the neutral tone: amber is kept for ages (law 6).
function renderStaleFolder() {
  return el(
    "div",
    { class: "banner banner-info", "data-el": "banner-stale-folder", role: "alert" },
    el("span", {}, t("S.chrome.stale_banner")),
    el(
      "div",
      { class: "row-actions" },
      notAgreedAnchor({ class: "banner-link", "data-el": "banner-stale-changes" }, t("S.chrome.stale_changes")),
      el("button", { type: "button", class: "btn btn-primary", "data-el": "btn-stale-reload", onClick: () => reload() }, t("S.chrome.reload"))
    )
  );
}

// A fault of the server. A screen that could not load offers Retry, which loads it again; a call that failed while
// the person worked says that what was typed is kept, and that the same button works once the server answers again
// (a reload would draw the screen afresh and lose the text).
function renderFault(app) {
  const loadFailed = Boolean(app.networkError);
  return el(
    "div",
    { class: "banner banner-danger", "data-el": "banner-network-error", role: "alert" },
    el("span", {}, failureText(app.networkError || app.callFault)),
    " ",
    loadFailed
      ? el("button", { type: "button", class: "btn", onClick: () => reload() }, t("S.chrome.retry"))
      : el("span", {}, t("S.chrome.fault_kept"))
  );
}

export function renderBanners(app) {
  const pieces = app.fragmentWarnings.concat(unreadKeys(app));
  return [
    isExportMode() ? el("div", { class: "banner banner-info", "data-el": "banner-export-notice", role: "status" }, t("S.chrome.export_notice")) : null,
    pieces.length > 0
      ? el("div", { class: "banner banner-info", "data-el": "banner-fragment-error", role: "alert" }, t("S.chrome.fragment_error", { piece: pieces.join(", ") }))
      : null,
    isFolderChanged() ? renderStaleFolder() : null,
    app.networkError || app.callFault ? renderFault(app) : null,
    app.stillRunning ? el("div", { class: "banner banner-info", role: "status" }, t("S.chrome.still_running", { tool: app.stillRunning.tool })) : null,
    // A configuration the server could not give leaves the page without its views and extensions: said, never hidden,
    // in the neutral tone (amber is kept for ages, law 6 of the look).
    app.configUnread !== null
      ? el("div", { class: "banner banner-info", "data-el": "banner-config-unread", role: "alert" }, t("S.chrome.config_unread", { status: app.configUnread }))
      : null,
    renderWriteAck(app.lastWrite),
    app.noticeOf ? el("div", { class: "banner banner-info", "data-el": "banner-notice", role: "status" }, refusalSentence(app.noticeOf)) : null,
    app.noticeRefusal ? renderRefusalBox(app.noticeRefusal, app) : null
  ];
}
