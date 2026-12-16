// `Agreements` on Change: lists kept agreements from `change --back`, offering View (diff preview) and Return
// (opens `You confirm` to revert the agreement). An agreement is named by its date and the files it changed; its
// witness, which a command reads and a person does not, stays folded.

import { renderDocumentDiff } from "../components/document-diff.js";
import { el } from "../dom.js";
import { localDate, t } from "../messages.js";
import { declareRegions, invalidate, region } from "../render.js";
import { callTool } from "../rpc.js";
import { confirmWrite } from "../write.js";

declareRegions("change.agreements");

/** A count of paths of an agreement entry, or 0 where the entry has none. @param {unknown} v */
const countOf = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** An agreement entry of `change --back` (program I.5.7) as `{ witness, date, files }`, `files` the paths it added,
 * changed and removed.
 * @param {any} row
 */
function normalizeAgreement(row) {
  const r = row || {};
  return { witness: String(r.witness || ""), date: String(r.date || ""), files: countOf(r.added) + countOf(r.changed) + countOf(r.removed) };
}

/** @param {any} r */
function agreementsListOf(r) {
  if (Array.isArray(r.agreements)) return r.agreements;
  if (Array.isArray(r.kept)) return r.kept;
  return Array.isArray(r.rows) ? r.rows : [];
}

/**
 * Load the list of agreements through `change` with witnessless `back`. Records an unavailable state when the
 * server cannot list agreements without showing a blocking error banner.
 * @param {any} state @param {any} app
 */
export async function loadAgreements(state, app) {
  state.agreements = [];
  state.agreementsUnavailable = false;
  state.viewedAgreement = null;
  const res = await callTool("change", { back: "" }, app.rpcCtx(), { silent: true });
  if (!res || res.notInExport || !res.envelope || !res.envelope.ok) {
    state.agreementsUnavailable = true;
    return;
  }
  const list = agreementsListOf(res.envelope.result || {});
  state.agreements = list.map(normalizeAgreement).filter((/** @type {any} */ a) => a.witness);
}

/** @param {any} state @param {any} app @param {{ witness: string, date: string }} item */
async function viewAgreement(state, app, { witness, date }) {
  const res = await callTool("change", { back: witness }, app.rpcCtx());
  if (!res.envelope || !res.envelope.ok) return;
  const writes = (res.envelope.result && res.envelope.result.writes) || [];
  state.viewedAgreement = {
    witness,
    date,
    files: writes.map((/** @type {any} */ w) => ({ path: w.path, status: w.status, hunks: Array.isArray(w.hunks) ? w.hunks : [] }))
  };
  invalidate("change.agreements");
}

/** The day of an agreement in the words of the page, or "-" where its date cannot be read. @param {string} raw */
function agreementDay(raw) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw || "");
  return m ? localDate(m[1]) : raw || "-";
}

// The receipt of a keep returns from the agreement just made, whose date the answer of `keep` does not give.
/** @param {any} app @param {{ witness: string, date?: string }} item */
export async function returnToAgreement(app, { witness, date }) {
  const res = await callTool("change", { back: witness }, app.rpcCtx());
  if (!res.envelope || !res.envelope.ok) return;
  const title = date ? t("S.change.agreements.return_title", { date: agreementDay(date) }) : t("S.change.agreements.return_just_kept");
  confirmWrite([], res.envelope, { members: { back: witness }, title });
}

/** @param {string} witness */
function foldedWitness(witness) {
  return el("details", { class: "witness-details" }, el("summary", {}, t("S.confirm.witness")), el("code", { class: "mono witness-code" }, witness));
}

/** @param {any} item @param {any} state @param {any} app */
function renderAgreementRow(item, state, app) {
  return el(
    "li",
    { class: "edit-item" },
    el(
      "span",
      { class: "edit-label" },
      el("strong", {}, t("S.change.agreements.heading", { date: agreementDay(item.date) })),
      el("span", { class: "muted" }, t("S.change.agreements.files", { n: item.files })),
      foldedWitness(item.witness)
    ),
    el(
      "div",
      { class: "row-actions" },
      el("button", { type: "button", class: "btn btn-sm", "data-el": "agreement-btn-view", onClick: () => viewAgreement(state, app, item) }, t("S.change.agreements.view")),
      el("button", { type: "button", class: "btn btn-sm", "data-el": "agreement-btn-return", onClick: () => returnToAgreement(app, item) }, t("S.change.agreements.return"))
    )
  );
}

/** @param {any} state @param {any} app */
function renderAgreements(state, app) {
  const items = Array.isArray(state.agreements) ? state.agreements : [];
  let content;
  if (state.agreementsUnavailable) {
    content = el("p", { class: "empty-state", "data-state": "unavailable" }, t("S.change.agreements.unavailable"));
  } else if (items.length === 0) {
    content = el("p", { class: "empty-state" }, t("S.change.agreements.empty"));
  } else {
    content = el("ul", { class: "edits-list", "data-el": "change-agreements-list" }, items.map((/** @type {any} */ it) => renderAgreementRow(it, state, app)));
  }
  return [
    el("h2", {}, t("S.change.agreements.title")),
    content,
    state.viewedAgreement
      ? el(
          "div",
          { class: "card", "data-el": "agreement-preview" },
          el("p", { class: "muted" }, t("S.change.agreements.preview_title", { date: agreementDay(state.viewedAgreement.date) })),
          renderDocumentDiff({ files: state.viewedAgreement.files, interactive: false })
        )
      : null
  ];
}

/** @param {any} state @param {any} app */
export function agreementsRegion(state, app) {
  return region("change.agreements", el("section", { class: "zone", "data-el": "change-agreements-section" }), () => renderAgreements(state, app));
}
