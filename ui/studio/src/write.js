// The one way the page writes: print the change with `change`, show the sheet `You confirm` with what the print says
// (the `trust:` lines first, and the verdict of the ratchet before Keep), and call `keep` with the witness of that
// print and the same members on a click of Keep. Every screen that writes comes through here, so a write, a refusal
// and a failure are answered the same way everywhere.
//
// What a person typed is never lost before it is written: a form is told that its edit was taken (`onTaken`) only
// once the edit is written or has joined the active change. Cancel, Escape and a failure of the call leave the
// form as it was.

import { keepCommandOf, readonlyKeepCommand } from "./change-lines.js";
import { unmountAllExtensions } from "./extensions.js";
import { t } from "./messages.js";
import { navigate, reload } from "./navigation.js";
import { closeConfirmSheet, openConfirmSheet, setConfirmSheetError } from "./overlays.js";
import { isExportMode } from "./recorded.js";
import { invalidate } from "./render.js";
import { callTool } from "./rpc.js";
import { app } from "./state.js";
import { copyAndSay } from "./components/toast.js";

export function canWrite() {
  return app.tools.has("keep") && !isExportMode();
}

// The causes of `refused` that concern this server alone (CONCEPTION 4.2, decision 1 A of 4 Dec): a server without
// `--write`, and a file kept at a terminal. The print stays a proposal that the command line keeps, so the page gives
// its command; any other cause is a verdict of the ratchet or of the binding, and the page offers no way to keep.
/** @param {any} refused */
export function keptAtTerminal(refused) {
  return refused === "no permission" || refused === "not through the server";
}

// What a keep that was not refused says, by its `outcome` (Part 1, I.5.8): `kept` names the files the print showed,
// `unchanged` says nothing was written, and the two partial outcomes name what is left. Never built from a refusal.
/** @param {any} result @param {any} files */
export function writeAckFrom(result, files) {
  const r = result || {};
  const left = (Array.isArray(r.not_placed) ? r.not_placed : []).map((/** @type {any} */ n) => (n && typeof n === "object" ? n.path : String(n)));
  return { outcome: r.outcome, reason: r.reason || "", witness: r.witness || "", files: (files || []).filter(Boolean), left };
}

// The paths a print shows, as the sheet lists them.
/** @param {any} writes @returns {string[]} */
function pathsOf(writes) {
  return (writes || []).map((/** @type {any} */ w) => (Array.isArray(w) ? w[0] : w && w.path)).filter(Boolean);
}

// A change whose only edits ask for the index pages again writes nothing but pages.
/** @param {any} edits */
export function onlyPagesChange(edits) {
  return Array.isArray(edits) && edits.length > 0 && edits.every((/** @type {any} */ e) => e && e.op === "rebuild_pages");
}

// The print of `edits`: `{ ok: true, envelope }`, or `{ ok: false, refusal }` with the refusal of the program, or the
// sentence that says an export never recorded this print.
/** @param {any[]} edits @returns {Promise<any>} */
export async function previewEdits(edits) {
  const res = await callTool("change", { edits }, app.rpcCtx());
  if (res.notInExport) return { ok: false, refusal: { uiKey: "S.chrome.not_in_export" } };
  if (!res.envelope.ok) return { ok: false, refusal: res.envelope.refusal || { uiKey: "S.refusal.other" } };
  return { ok: true, envelope: res.envelope };
}

// The object of the sheet: the title given, else the one file or the count of files.
/** @param {any} options @param {string[]} files */
function titleOf(options, files) {
  if (options.title) return options.title;
  return files.length === 1 ? t("S.confirm.object_one", { file: files[0] }) : t("S.confirm.object_many", { n: files.length });
}

/** @param {any[]} edits @param {any} envelope @param {any} options */
function sheetOf(edits, envelope, options) {
  const result = envelope.result || {};
  const writes = result.writes || [];
  const trust = Array.isArray(result.trust) ? result.trust : [];
  return {
    title: titleOf(options, pathsOf(writes)),
    witness: result.witness || "",
    trust: options.plain ? [] : trust,
    refused: result.refused || null,
    gained: result.findings && Array.isArray(result.findings.gained) ? result.findings.gained : [],
    extensionNote: options.extensionNote || null,
    previewWrites: writes,
    pages: options.plain ? [] : result.pagePaths || [],
    pagesOnly: !options.plain && onlyPagesChange(edits),
    diffFiles: options.plain ? [] : writes.map((/** @type {any} */ w) => ({ path: w.path, status: w.status, hunks: Array.isArray(w.hunks) ? w.hunks : [] }))
  };
}

// The receipt of a keep stays in a named region until the person closes it (WCAG 2.2.1), outside the sticky bar.
/** @param {any} ack */
function sayWritten(ack) {
  app.lastWrite = ack;
  invalidate("banners");
}

// After a keep that was not refused: the frames of extensions go (they were given the state before), the active
// change is empty, and the route loads again on the new state with the receipt of the keep.
/** @param {any} result @param {any} options @param {string[]} files */
function afterWritten(result, options, files) {
  unmountAllExtensions();
  app.clearPendingEdits();
  sayWritten(writeAckFrom(result, files));
  app.noticeOf = null;
  closeConfirmSheet({ loads: true, settled: true });
  if (typeof options.onTaken === "function") options.onTaken("kept");
  return reload();
}

// The folder or the proposal moved since the print (R05 `changed since shown`): nothing was written. The edit that was not yet in the active
// change joins it, so nothing typed is lost; the sentence is said, and the change is previewed again on `Change`.
// A change that is not kept (Start on Page 0) is previewed again by the reload of its own screen.
/** @param {any} refusal @param {any} options */
function afterStale(refusal, options) {
  if (options.extraEdit) {
    app.addPendingEdit(options.extraEdit);
    if (typeof options.onTaken === "function") options.onTaken();
  }
  app.lastWrite = null;
  app.noticeOf = refusal;
  closeConfirmSheet({ loads: true, settled: true });
  if (app.pendingEdits.length > 0 && app.screen !== "change") {
    navigate("change", {}, { keepNotice: true });
    return null;
  }
  return reload();
}

// `keep` with the witness of the print shown and the members of its `change`; `members` names them where the print
// was of no edit of the page (the files on the disk, `--back`).
/** @param {any[]} edits @param {string} witness @param {any} options @param {string[]} files */
async function writeNow(edits, witness, options, files) {
  const members = options.members || { edits };
  const res = await callTool("keep", Object.assign({ witness }, members), app.rpcCtx());
  const env = res.envelope;
  if (env.ok || (env.result && !env.refusal && typeof env.result.outcome === "string")) return afterWritten(env.result, options, files);
  const refusal = env.refusal || { uiKey: "S.refusal.other" };
  // The yes no longer covers what is kept: the print is shown again.
  if (refusal.code === "R05" && refusal.cause === "changed since shown") return afterStale(refusal, options);
  if (refusal.code === "R06" && refusal.cause === "no permission") {
    sayWritten(writeAckFrom({ outcome: "readonly" }, files));
  } else {
    app.lastWrite = null;
    invalidate("banners");
  }
  setConfirmSheetError(refusal);
  return null;
}

// Opens `You confirm` on a print that was not refused. `edits` is the whole change the print is of.
// Options: `title` (the object of the sheet, else the file or the count of files), `extensionNote`, `plain`
// (the sheet names the files and shows none of their lines), `extraEdit` (the one edit of `edits` that is not in
// the active change: the sheet then offers to keep it there), `onTaken` (see the head of this file), `members` (the
// members of a `change` that is no edit of the page, which `keep` takes again).
/** @param {any[]} edits @param {any} envelope @param {any} options */
export function confirmWrite(edits, envelope, options) {
  const opts = options || {};
  const sheet = sheetOf(edits, envelope, opts);
  // A print that `keep` would refuse says why and offers no Keep: the verdict stands before the button (CONCEPTION 7.3).
  const writable = canWrite() && !sheet.refused;
  const command = terminalCommand(edits, sheet, opts);
  openConfirmSheet(Object.assign(sheet, {
    readonlyCmd: command,
    confirmLabel: confirmLabelOf(writable, command),
    onKeepInBatch: opts.extraEdit
      ? () => {
          app.addPendingEdit(opts.extraEdit);
          closeConfirmSheet();
          if (typeof opts.onTaken === "function") opts.onTaken("batched");
          invalidate("chrome", "banners");
        }
      : null,
    onConfirm: async () => {
      if (writable) return writeNow(edits, sheet.witness, opts, pathsOf(sheet.previewWrites));
      if (!canWrite()) sayWritten(writeAckFrom({ outcome: "readonly" }, pathsOf(sheet.previewWrites)));
      if (!command) return null;
      await copyAndSay(command);
      return null;
    }
  }));
}

// The command that keeps the print at a terminal, where this page does not keep it; else null.
/** @param {any[]} edits @param {any} sheet @param {any} opts */
function terminalCommand(edits, sheet, opts) {
  if (canWrite() && !keptAtTerminal(sheet.refused)) return null;
  return opts.members ? readonlyKeepCommand(null, sheet.witness, opts.members) : keepCommandOf(edits, sheet.witness);
}

// The label of the button of the sheet: Keep where the page writes, the copy of the command, or none.
/** @param {boolean} writable @param {any} command */
function confirmLabelOf(writable, command) {
  if (writable) return t("S.confirm.write_btn");
  return command ? t("S.change.copy_cli") : null;
}

// Previews the active change with one more edit (or the active change alone) and opens `You confirm`. Returns
// `{ ok: true }` once the sheet is open, or `{ ok: false, refusal }` for the caller to show beside its form.
/** @param {any} extraEdit @param {any} options */
export async function previewAndConfirm(extraEdit, options) {
  /** @type {any[]} */
  const edits = app.pendingEdits.concat(extraEdit ? [extraEdit] : []);
  if (edits.length === 0) return { ok: false, refusal: null };
  const preview = await previewEdits(edits);
  if (!preview.ok) return preview;
  confirmWrite(edits, preview.envelope, Object.assign({}, options, { extraEdit: extraEdit || null }));
  return { ok: true };
}
