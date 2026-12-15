// Screen Change: the proposal of an extension, the active edits, the print of the change with its `trust:` lines
// first, the verdict of the ratchet and its hunks (Discard, Discard all, Cmd-Backspace) and what it does; the files of
// the disk that are not yet agreed, with Keep and Undo; and Compare with revision. Keep opens `You confirm` through
// write.js, which keeps, says a refusal and loads the route again.

import { actionButton, defineActions, findAction } from "../actions.js";
import { keepCommandOf } from "../change-lines.js";
import { renderVerdict } from "../components/confirm-sheet.js";
import { renderDocumentDiff } from "../components/document-diff.js";
import { renderRefusalBox } from "../components/refusal.js";
import { copyAndSay } from "../components/toast.js";
import { el } from "../dom.js";
import { t, hasMessage, labelOf } from "../messages.js";
import { reload } from "../navigation.js";
import { openAiBridge, openAskDialog } from "../overlays.js";
import { agreementsRegion, loadAgreements } from "./change-agreements.js";
import { diskRegion, loadDisk } from "./change-disk.js";
import { isExportMode } from "../recorded.js";
import { declareRegions, invalidate, redraw, region } from "../render.js";
import { callTool } from "../rpc.js";
import { shownTitle } from "../titles.js";
import { canWrite, confirmWrite, keptAtTerminal, onlyPagesChange } from "../write.js";
import { compareRegion, loadComparison } from "./change-compare.js";
import { renderImpact } from "./change-impact.js";

declareRegions("change.extension", "change.edits", "change.preview", "change.disk", "change.compare");

export async function loadChangeScreen(app) {
  const state = {
    previewEnv: null,
    refusal: null,
    notice: null,
    selectedHunk: null,
    compareFrom: app.params.from || "",
    compareEnv: null,
    compareRefusal: null,
    noGitYet: false,
    diskEnv: null,
    agreements: [],
    agreementsUnavailable: false,
    viewedAgreement: null
  };
  if (app.pendingEdits.length > 0) await previewChange(state, app);
  else if (!isExportMode()) await Promise.all([loadComparison(state, app), loadDisk(state, app), loadAgreements(state, app)]);
  return state;
}

async function previewChange(state, app) {
  state.previewEnv = null;
  state.refusal = null;
  const res = await callTool("change", { edits: app.pendingEdits }, app.rpcCtx());
  if (res.notInExport) {
    // An export answers only what was recorded when it was made: a preview it never recorded says so, and never
    // leaves the press without an answer.
    state.refusal = { uiKey: "S.chrome.not_in_export" };
  } else if (res.envelope.ok) {
    state.previewEnv = res.envelope;
  } else {
    state.refusal = res.envelope.refusal || { uiKey: "S.refusal.other" };
  }
}

function previewOk(state) {
  return Boolean(state.previewEnv && state.previewEnv.ok);
}

function previewResult(state) {
  return (state.previewEnv && state.previewEnv.result) || {};
}

function previewWitness(state) {
  return previewResult(state).witness || "";
}

function collectPreviewFiles(state) {
  return (previewResult(state).writes || []).map((w) => ({ path: w.path, status: w.status, hunks: Array.isArray(w.hunks) ? w.hunks : [] }));
}

// An edit given as written (an array, or an edit an extension proposed) in words, by the edit of the page it is.
const RAW_OPS = { write: "write_text", replace: "replace_reference", record: "renew_record", start: "start", row: "row", pin: "pin", fetch: "fetch" };

function describeRaw(raw, titles) {
  const rawOp = String(raw[0] || "");
  const rawTarget = rawOp === "write" ? String(raw[2] || "") : rawOp === "start" ? "" : String(raw[1] || "");
  if (rawOp === "set") return describeEdit({ op: "set_field", address: rawTarget, token: String(raw[2] || ""), values: raw.slice(3) }, titles);
  if (RAW_OPS[rawOp]) return describeEdit({ op: RAW_OPS[rawOp], address: rawTarget }, titles);
  return { label: t("S.change.op.raw"), title: "", target: raw.slice(0, 3).join(" ") };
}

// An edit in words: what it does, in the interface language, the title of the thing it touches as the page knows it
// (`titles`), and its address below in small type; a new title is said as the old one and the new one.
export function describeEdit(ed, titles) {
  if (Array.isArray(ed)) return { label: t("S.change.op.raw"), title: "", target: ed.slice(1, 3).join(" ") };
  if (ed && Array.isArray(ed.raw)) return describeRaw(ed.raw, titles);
  const op = String((ed && ed.op) || "");
  const key = "S.change.op." + op;
  const label = hasMessage(key) ? t(key) : t("S.change.op.other", { op });
  // `examples_file` is where an example of Try is written: the place an `add_example` edit names.
  let target = ed.address || ed.where || ed.examples_file || "";
  // The title shown on the card of the thing: its `title` line, or the description of a rule, a passage, a table
  // or a tool, or the `Use when` of a way of working (shownTitle compares the kind). No title known: the address alone.
  const shown = target ? shownTitle({ address: target }, titles) : "";
  const known = shown && shown !== target ? shown : "";
  // A new title is its own action: the title makes the address of a heading, so it is not "a field".
  if (op === "set_field" && ed.token === "title") {
    const values = Array.isArray(ed.values) ? ed.values : [];
    return { label: t("S.change.op.set_title_to", { old: known || target, new: values.length ? String(values[0]) : "" }), title: "", target };
  }
  let title = known;
  if (op === "set_field" && ed.token) title = (known || target) + " · " + (ed.labelKey ? t(ed.labelKey) : ed.label || ed.token);
  if (op === "add_feedback") target = ed.address || "";
  return { label, title, target: title === target ? "" : target };
}

function hunkSignature(path, hunk) {
  return (path || "") + "\n" + hunk.lines.map((l) => l.type + ":" + l.text).join("\n");
}

function signaturesOf(env) {
  const out = new Set();
  for (const w of (env && env.result && env.result.writes) || []) {
    for (const h of w.hunks || []) out.add(hunkSignature(w.path, h));
  }
  return out;
}

// The edits that made a hunk, as the edit objects themselves, asked of `change` by the change less one edit: an edit
// whose absence takes the hunk away made it. With one edit, that edit. The previews run together and silently:
// they are a computation of the page, not calls the person made, and stay out of `Commands`. An edit removed
// while they run is left out of the answer.
export async function ownersOf(signature, app) {
  const edits = app.pendingEdits.slice();
  if (edits.length === 1) return edits;
  const made = await Promise.all(
    edits.map(async (ed) => {
      const rest = edits.filter((other) => other !== ed);
      const res = await callTool("change", { edits: rest }, app.rpcCtx(), { silent: true });
      return res.notInExport || !res.envelope.ok || !signaturesOf(res.envelope).has(signature);
    })
  );
  return edits.filter((ed, i) => made[i] && app.pendingEdits.includes(ed));
}

// Once a block is discarded its button is gone, and the focus never falls to the page: it goes to the `Discard`
// button of the block that now stands in its place (or the last one), else to `Preview`, else to the title of
// the active edits.
function focusAfterDiscard(rank) {
  if (typeof document === "undefined") return;
  if (document.activeElement && document.activeElement !== document.body && document.body.contains(document.activeElement)) return;
  const discards = document.querySelectorAll("[data-el='diff-hunk-discard']");
  let target = discards.length > 0 ? discards[Math.min(Math.max(rank, 0), discards.length - 1)] : null;
  if (!target) target = document.querySelector("[data-el='change-btn-preview']");
  if (!target) {
    target = document.querySelector("[data-el='change-edits-section'] h1");
    if (target && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  }
  if (target && typeof target.focus === "function") target.focus();
}

async function dropEdits(owners, state, app) {
  // The rank of the block among the `Discard` buttons, taken before the block goes.
  const rank = Array.prototype.indexOf.call(document.querySelectorAll("[data-el='diff-hunk-discard']"), document.activeElement);
  app.removePendingEdits(owners);
  state.notice = null;
  if (app.pendingEdits.length > 0) await previewChange(state, app);
  else {
    state.previewEnv = null;
    state.refusal = null;
  }
  // Drawn now: the focus is placed in the new blocks on the next line. The last edit gone takes the name of the
  // extension that made the change with it.
  redraw("change.extension", "change.edits", "change.preview", "chrome");
  focusAfterDiscard(rank);
}

// Discarding a hunk takes the edits that made it out of the change (after one question) and previews the change
// again, so that what Keep... offers is always one print of change for the change as it then stands.
async function discardHunk(hKey, state, app) {
  let signature = null;
  for (const f of collectPreviewFiles(state)) {
    for (const h of f.hunks) {
      if ((f.path || "") + "#" + h.index === hKey) signature = hunkSignature(f.path, h);
    }
  }
  if (!signature) return;
  const owners = await ownersOf(signature, app);
  if (owners.length === 0) {
    state.notice = t("S.diff.discard_unknown");
    invalidate("change.edits");
    return;
  }
  const names = owners.map((ed) => {
    const d = describeEdit(ed, app.titles);
    return d.label + (d.title || d.target ? " " + (d.title || d.target) : "");
  });
  // The question is a dialog of the page, in its theme and language, never the browser's own box.
  openAskDialog({
    text: t(names.length === 1 ? "S.diff.confirm_discard_edit" : "S.diff.confirm_discard_edit_many"),
    items: names,
    yes: t("S.diff.ask_discard"),
    no: t("S.diff.ask_keep"),
    onYes: () => dropEdits(owners, state, app)
  });
}

// The key acts only while the focus is in DocumentDiff: Cmd-Backspace in a field of the screen deletes text there
// and never discards a hunk. A hunk is accepted as it is drawn, so no key accepts one.
export function handleChangeKeydown(ev, state, app) {
  if (!state || !state.selectedHunk) return false;
  if (!(ev.metaKey || ev.ctrlKey)) return false;
  if (!ev.target || typeof ev.target.closest !== "function" || !ev.target.closest("[data-el='diff-root']")) return false;
  if (ev.key !== "Backspace") return false;
  ev.preventDefault();
  discardHunk(state.selectedHunk, state, app);
  return true;
}

// The change is emptied and the route loads again, which draws the tab count and the screen from nothing.
function discardAll(app) {
  const drop = () => {
    app.clearPendingEdits();
    reload();
  };
  if (app.pendingEdits.length <= 1) return drop();
  openAskDialog({ text: t("S.diff.confirm_discard_all", { n: app.pendingEdits.length }), items: [], yes: t("S.diff.ask_discard"), no: t("S.diff.ask_keep"), onYes: drop });
}

async function previewAgain(state, app) {
  app.noticeOf = null;
  await previewChange(state, app);
  invalidate("change.edits", "change.preview", "banners");
}

// The command a read-only page gives, with the witness of the print shown.
function readonlyCommand(state, app) {
  return keepCommandOf(app.pendingEdits, previewWitness(state));
}

function openWrite(state, app) {
  const ext = app.stagedExtension;
  confirmWrite(app.pendingEdits.slice(), state.previewEnv, { extensionNote: ext ? t("S.change.ext_from", { label: labelOf(ext) }) : null });
}

// What Change offers now: Preview while there are edits, Keep once the print stands and `keep` would not refuse it,
// Copy command on a read-only page or for a print only a terminal keeps, and Discard all from two edits on: with one
// edit, its own Discard does the same.
function changeActions(state, app) {
  const actions = [];
  if (app.pendingEdits.length > 0) actions.push({ id: "preview", label: t("S.change.preview"), run: () => previewAgain(state, app) });
  const refused = previewOk(state) ? previewResult(state).refused : null;
  if (app.pendingEdits.length > 0 && previewOk(state) && (!refused || keptAtTerminal(refused))) {
    actions.push(
      canWrite() && !refused
        ? { id: "write", label: t("S.change.write"), run: () => openWrite(state, app) }
        : { id: "copy-command", label: t("S.change.copy_cli"), run: () => copyAndSay(readonlyCommand(state, app)) }
    );
  }
  if (app.pendingEdits.length > 1) actions.push({ id: "discard-all", label: t("S.diff.discard_all"), run: () => discardAll(app) });
  return actions;
}

defineActions("change", changeActions);

function renderEditItem(ed, idx, app) {
  const d = describeEdit(ed, app.titles);
  const remove = () => {
    app.removePendingEdit(idx);
    reload();
  };
  return el(
    "li",
    { class: "edit-item" },
    el("span", { class: "edit-label" }, el("strong", {}, d.label), d.title ? el("span", {}, d.title) : null, d.target ? el("span", { class: "edit-target" }, d.target) : null),
    el("button", { type: "button", class: "btn btn-sm", "data-el": "change-edit-discard", onClick: remove }, t("S.change.remove"))
  );
}

// Nothing drafted: one sentence that says where an edit comes from, and the two ways to start one from here.
function renderNoEdits() {
  return [
    el("p", { class: "empty-state" }, t("S.change.edits_empty")),
    isExportMode()
      ? null
      : el(
          "div",
          { class: "row-actions" },
          el("button", { type: "button", class: "btn", onClick: () => openAiBridge({ goal: t("S.ai.preset.rule") }) }, t("S.change.new_rule")),
          el("button", { type: "button", class: "btn", onClick: () => openAiBridge({ goal: t("S.ai.preset.way") }) }, t("S.change.new_way"))
        )
  ];
}

// The edits, then the command of a read-only page, then the buttons of the change.
function renderStagedEdits(state, app) {
  const actions = changeActions(state, app);
  const writeOrCopy = actions.find((a) => a.id === "write" || a.id === "copy-command");
  const readonly = writeOrCopy && writeOrCopy.id === "copy-command";
  const discardAll = actions.find((a) => a.id === "discard-all");
  return [
    el("p", { class: "lead" }, t("S.change.memory", { n: app.pendingEdits.length })),
    el("ul", { class: "edits-list" }, app.pendingEdits.map((ed, idx) => renderEditItem(ed, idx, app))),
    // The command is shown under the notice, the button copies exactly what is shown.
    readonly ? el("div", { class: "cli-box" }, el("p", { class: "muted" }, t("S.change.readonly_notice")), el("code", {}, readonlyCommand(state, app))) : null,
    el(
      "div",
      { class: "row-actions" },
      actionButton(findAction(actions, "preview"), { "data-el": "change-btn-preview" }),
      writeOrCopy
        ? actionButton(writeOrCopy, Object.assign({ class: "btn btn-primary" }, readonly ? { "data-el": "change-btn-copy-cli" } : { "data-el": "change-btn-write" }))
        : null,
      // Discard all is a quiet bordered button on the row of the change, pushed to its far end.
      discardAll ? actionButton(discardAll, { class: "btn row-actions-end", "data-el": "diff-discard-all" }) : null
    )
  ];
}

// What the region `change.edits` holds.
function renderEdits(state, app) {
  return [
    el("header", { class: "page-head" }, el("h1", {}, t("S.chrome.tab.change")), el("p", { class: "lead" }, t("S.change.lead"))),
    app.pendingEdits.length === 0 ? renderNoEdits() : renderStagedEdits(state, app),
    state.notice ? el("p", { class: "muted", role: "status" }, state.notice) : null,
    state.refusal ? renderRefusalBox(state.refusal, app) : null
  ];
}

// What the region `change.preview` holds: the `trust:` lines and the verdict of the ratchet, the hunks of the print,
// then what the change does.
function renderPreview(state, app) {
  const files = collectPreviewFiles(state);
  const r = previewResult(state);
  return [
    previewOk(state) ? renderVerdict({ trust: r.trust, refused: r.refused, gained: r.findings && r.findings.gained }) : null,
    files.length > 0
      ? renderDocumentDiff({
          files,
          interactive: true,
          // A hunk has its own Discard only when the change holds more than one edit: with one edit the hunks are
          // parts of it (a new title and the links that follow it), and the Discard of the edit is the one way.
          hunkDiscard: app.pendingEdits.length > 1,
          pagesOnly: onlyPagesChange(app.pendingEdits),
          selectedHunk: state.selectedHunk,
          onSelectHunk: (hKey) => {
            if (state.selectedHunk === hKey) return;
            state.selectedHunk = hKey;
            invalidate("change.preview");
          },
          onDiscard: (hKey) => discardHunk(hKey, state, app)
        })
      : null,
    previewOk(state) ? renderImpact(previewResult(state), app.pendingEdits) : null
  ];
}

// The proposal of an extension: its edits enter the active change only through Keep. Once kept, the banner names
// the extension and offers to discard the change it made. Either answer loads the route again.
function renderExtensionBanner(app) {
  const answer = (change) => () => {
    change();
    reload();
  };
  const ep = app.extensionProposal;
  if (ep) {
    return el(
      "div",
      { class: "banner banner-info", "data-el": "change-ext-banner", role: "status" },
      el("div", {}, el("strong", {}, t("S.change.ext_from", { label: ep.ext.label || ep.ext.id })), ep.note ? el("p", { class: "muted" }, ep.note) : null),
      el(
        "div",
        { class: "row-inline" },
        // `Write...` is the filled button of the screen once edits are drafted; before that, `Keep` is.
        el("button", { type: "button", class: app.pendingEdits.length > 0 ? "btn" : "btn btn-primary", onClick: answer(() => app.acceptExtensionProposal()) }, t("S.change.ext_keep")),
        el("button", { type: "button", class: "btn btn-ghost", onClick: answer(() => app.discardExtensionProposal()) }, t("S.change.ext_discard"))
      )
    );
  }
  const staged = app.stagedExtension;
  if (!staged) return null;
  return el(
    "div",
    { class: "banner banner-info", "data-el": "change-ext-banner", role: "status" },
    el("span", {}, t("S.change.ext_from", { label: labelOf(staged) })),
    el("button", { type: "button", class: "btn btn-ghost", onClick: answer(() => app.clearPendingEdits()) }, t("S.change.ext_discard"))
  );
}

export function renderChangeScreen(state, app) {
  if (!state) return el("div", { class: "muted" }, t("S.chrome.tab.change"));
  return el(
    "div",
    { class: "screen-change" },
    region("change.extension", el("div", { "data-region": "change.extension" }), () => renderExtensionBanner(app)),
    region("change.edits", el("section", { class: "zone", "data-el": "change-edits-section" }), () => renderEdits(state, app)),
    region("change.preview", el("div", { "data-region": "change.preview" }), () => renderPreview(state, app)),
    app.pendingEdits.length === 0 && !isExportMode() ? diskRegion(state, app) : null,
    app.pendingEdits.length === 0 && !isExportMode() ? agreementsRegion(state, app) : null,
    // An export holds no history and answers no new call: the form is not drawn there.
    isExportMode() ? null : compareRegion(state, app)
  );
}

// The one key of the fragment the screen reads, `from`, is read by its load.
export const changeScreen = { load: loadChangeScreen, draw: renderChangeScreen, viewRegions: () => null, onKeyDown: handleChangeKeydown };
