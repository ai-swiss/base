// `Compare with revision` on Change: what `change` with `from` says differs between a saved version (or a folder) and the
// folder now. The field keeps its node while the person types; a submit draws the form again with its answer.

import { renderHelpTip } from "../components/help-tip.js";
import { renderRefusalBox } from "../components/refusal.js";
import { el } from "../dom.js";
import { t } from "../messages.js";
import { invalidate, region } from "../render.js";
import { callTool } from "../rpc.js";

// Empty is the last saved version; a name with no `:` is a saved version of the history (`rev:`); a text with `:`
// is passed as written (`dir:<path>`). The person types no prefix.
export function revisionOf(typed) {
  const text = String(typed || "").trim();
  if (text === "") return "rev:HEAD";
  if (text.includes(":")) return text;
  return "rev:" + text;
}

// A folder with no history (R04) says so in a sentence; any other refusal is shown under the form.
function takeAnswer(state, res, asked) {
  state.compareEnv = res.envelope.ok ? res.envelope : null;
  state.comparedWith = String(asked || "").trim();
  const refusal = res.envelope.ok ? null : res.envelope.refusal || { uiKey: "S.refusal.other" };
  state.noGitYet = Boolean(refusal && refusal.code === "R04");
  state.compareRefusal = refusal && !state.noGitYet ? refusal : null;
}

// The comparison the screen opens with, against the revision of `from`; never in an export, which holds no history.
export async function loadComparison(state, app) {
  const res = await callTool("change", { from: revisionOf(state.compareFrom) }, app.rpcCtx(), { silent: true });
  takeAnswer(state, res, state.compareFrom);
  // The last saved revision itself cannot be read: the folder has none yet, and there is nothing to compare with.
  state.noRevision = state.noGitYet && String(state.compareFrom || "").trim() === "";
}

// One comparison at a time: the button waits while it runs, the old answer goes at once, and an answer for a
// revision the field no longer names is dropped.
export async function compareNow(state, app) {
  if (state.comparing) return;
  const asked = state.compareFrom;
  state.comparing = true;
  state.compareEnv = null;
  state.compareRefusal = null;
  state.noGitYet = false;
  invalidate("change.compare");
  try {
    const res = await callTool("change", { from: revisionOf(asked) }, app.rpcCtx());
    if (state.compareFrom === asked) takeAnswer(state, res, asked);
  } finally {
    state.comparing = false;
    invalidate("change.compare");
  }
}

// The answer opens with what was compared and how many files differ, then lists them, each as the print says it
// changes (envelope.js reads the files of the print with its patch).
export function renderCompareResult(result, comparedWith) {
  const files = (Array.isArray(result.writes) ? result.writes : []).filter((w) => w && w.path).map((w) => [w.path, w.status || "changed"]);
  if (files.length === 0) return el("p", { class: "muted", role: "status" }, t("S.change.compare_same"));
  const rev = comparedWith ? comparedWith : t("S.change.compare_last");
  return el(
    "div",
    { role: "status", "data-el": "change-compare-result" },
    el("p", {}, t("S.change.compare_since", { rev, n: files.length })),
    el("ul", { class: "confirm-writes-list" }, files.map(([f, what]) => el("li", {}, el("code", {}, f), el("span", { class: "muted" }, " " + t("S.confirm.what." + what)))))
  );
}

// A folder with no saved revision has nothing to compare with: the sentence stands alone, with no field.
function renderCompareBody(state, app) {
  if (state.noRevision) {
    return [el("h2", {}, t("S.change.compare_title")), el("p", { class: "muted", role: "status", "data-el": "change-no-revision" }, t("S.change.no_git"))];
  }
  return [
    el("div", { class: "row-inline" }, el("h2", {}, el("label", { for: "change-compare-input" }, t("S.change.compare_title"))), renderHelpTip("S.help.compare_rev")),
    el(
      "div",
      { class: "field-row" },
      el("input", {
        id: "change-compare-input",
        type: "text",
        class: "input",
        placeholder: t("S.change.compare_placeholder"),
        value: state.compareFrom,
        onInput: (ev) => {
          state.compareFrom = ev.target.value;
        }
      }),
      el("button", { type: "submit", class: "btn", disabled: Boolean(state.comparing) }, t("S.change.compare_btn"))
    ),
    state.noGitYet && !state.compareEnv ? el("p", { class: "muted", role: "status" }, t("S.change.no_git")) : null,
    state.compareEnv && state.compareEnv.result ? renderCompareResult(state.compareEnv.result, state.comparedWith) : null,
    state.compareRefusal ? renderRefusalBox(state.compareRefusal, app) : null
  ];
}

// The form is the host of the region `change.compare`.
export function compareRegion(state, app) {
  const form = el("form", {
    class: "inline-form compare-form",
    "data-el": "change-compare-form",
    onSubmit: (ev) => {
      ev.preventDefault();
      return compareNow(state, app);
    }
  });
  return region("change.compare", form, () => renderCompareBody(state, app));
}
