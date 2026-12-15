// `Not yet agreed` on Change: the files of the disk that the agreed state does not hold as they are, as `change` with
// no argument prints them (Part 1, I.5.7). The section shows the `trust:` lines and the verdict of the ratchet first,
// then the Impact card of the print, as for an edit made in Studio, then the files; Keep opens `You confirm` and calls `keep` with the witness of that print, and Undo asks first and
// calls `undo` with it, which puts the agreed bytes back and stores the files it replaces (CONCEPTION 7.3).

import { renderVerdict } from "../components/confirm-sheet.js";
import { showToast } from "../components/toast.js";
import { el } from "../dom.js";
import { t } from "../messages.js";
import { reload } from "../navigation.js";
import { openAskDialog } from "../overlays.js";
import { invalidate, region } from "../render.js";
import { callTool } from "../rpc.js";
import { canWrite, confirmWrite, keptAtTerminal } from "../write.js";
import { renderImpact } from "./change-impact.js";

// The list names this many files at most; the count says the rest.
const SHOWN = 12;

// The print of the disk against the agreed state, read without a word on the screen when it fails.
/** @param {any} state @param {any} app */
export async function loadDisk(state, app) {
  const res = await callTool("change", {}, app.rpcCtx(), { silent: true });
  state.diskEnv = res.envelope && res.envelope.ok ? res.envelope : null;
}

// The files a print of the disk names, or none when the disk is the agreed state.
/** @param {any} env @returns {{ path: string, status: string }[]} */
export function diskFiles(env) {
  const r = (env && env.result) || {};
  if (!r.witness) return [];
  return (r.writes || []).map((/** @type {any} */ w) => ({ path: w.path, status: w.status })).filter((/** @type {any} */ w) => w.path);
}

/** @param {any} state @param {any} app @param {string} witness */
async function undoNow(state, app, witness) {
  const res = await callTool("undo", { witness }, app.rpcCtx());
  if (!res.envelope.ok) {
    state.diskRefusal = res.envelope.refusal || { uiKey: "S.refusal.other" };
    invalidate("change.disk");
    return null;
  }
  showToast("S.change.disk.undone", { n: diskFiles(state.diskEnv).length });
  return reload();
}

// Keep, or the copy of the command where the page does not keep: it opens `You confirm` on the print of the disk.
/** @param {any} env @param {boolean} writable */
function keepButton(env, writable) {
  const label = writable && !env.result.refused ? t("S.change.disk.keep") : t("S.change.copy_cli");
  const onClick = () => confirmWrite([], env, { members: {}, title: t("S.change.disk.title") });
  return el("button", { type: "button", class: "btn btn-primary", "data-el": "change-disk-keep", onClick }, label);
}

/** @param {any} state @param {any} app */
function renderDisk(state, app) {
  const env = state.diskEnv;
  const files = diskFiles(env);
  if (files.length === 0) return [];
  const r = env.result;
  const rest = files.length - SHOWN;
  const writable = canWrite();
  return [
    el("h2", {}, t("S.change.disk.title")),
    el("p", { class: "muted" }, t("S.change.disk.lead", { n: files.length })),
    renderVerdict({ trust: r.trust, refused: r.refused, gained: r.findings && r.findings.gained }),
    renderImpact(r, []),
    el(
      "ul",
      { class: "confirm-writes-list", "data-el": "change-disk-files" },
      files.slice(0, SHOWN).map((f) => el("li", {}, el("code", {}, f.path), el("span", { class: "muted" }, " " + t("S.confirm.what." + f.status)))),
      rest > 0 ? el("li", { class: "muted" }, t("S.change.disk.more", { n: rest })) : null
    ),
    el(
      "div",
      { class: "row-inline" },
      r.refused && !keptAtTerminal(r.refused) ? null : keepButton(env, writable),
      writable
        ? el(
            "button",
            {
              type: "button",
              // No button is red, this one and the answer of its question included: red says an error or a refusal (law 6).
              class: "btn",
              "data-el": "change-disk-undo",
              onClick: () =>
                openAskDialog({
                  text: t("S.change.disk.undo_ask", { n: files.length }),
                  items: files.slice(0, SHOWN).map((f) => f.path),
                  yes: t("S.change.disk.undo"),
                  no: t("S.change.disk.undo_no"),
                  onYes: () => undoNow(state, app, r.witness)
                })
            },
            t("S.change.disk.undo")
          )
        : null
    ),
    state.diskRefusal ? el("p", { class: "muted", role: "status" }, t("S.change.disk.undo_refused")) : null
  ];
}

// The section is the host of the region `change.disk`; it is empty while the disk is the agreed state.
/** @param {any} state @param {any} app */
export function diskRegion(state, app) {
  return region("change.disk", el("section", { class: "zone", "data-el": "change-disk-section" }), () => renderDisk(state, app));
}
