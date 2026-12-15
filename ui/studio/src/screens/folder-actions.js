// The actions of the Folder that act on the folder as a whole: Start on Page 0, `Shape with AI`, `Update pages...`
// and `Check for updates`. Their buttons and the group `Do` of the palette both run them from here.
//
// Every repair puts its edits in the active change and opens `Change`, which previews them: writing goes through
// `Write...` there and nowhere else. Start alone writes from this screen, through the sheet of write.js.

import { defineActions } from "../actions.js";
import { t } from "../messages.js";
import { navigate } from "../navigation.js";
import { openAiBridge } from "../overlays.js";
import { isExportMode } from "../recorded.js";
import { invalidate } from "../render.js";
import { callTool } from "../rpc.js";
import { canWrite, confirmWrite, previewEdits } from "../write.js";
import { findingsByLevel, packagesOf, pagesToWriteOf, startTitleOf } from "./folder-model.js";

export function stageRepair(edits, app) {
  for (const e of edits) app.addPendingEdit(e);
  navigate("change", {});
}

// A refusal of the preview is said under the buttons of Page 0; a preview that passes opens `You confirm`, which
// names the files and writes on a click.
async function startFolder(state, app) {
  const edits = [{ op: "start", title: startTitleOf(state, app.activeRootName()) }];
  const preview = await previewEdits(edits);
  if (!preview.ok) {
    state.error = preview.refusal;
    invalidate("page0.controls");
    return;
  }
  confirmWrite(edits, preview.envelope, { title: t("S.start.sheet_title"), plain: true });
}

// The list asks again whether each package is behind its newest tag; a refusal keeps the list shown and says why.
async function checkUpdates(state, app) {
  const res = await callTool("check", { packages: true, behind: true }, app.rpcCtx());
  if (res.notInExport) state.packagesError = { uiKey: "S.chrome.not_in_export" };
  else if (!res.envelope.ok) state.packagesError = res.envelope.refusal || { uiKey: "S.refusal.other" };
  else {
    state.packagesEnv = res.envelope;
    state.packagesError = null;
  }
  invalidate("folder.packages");
}

// Page 1 with all its zones: a folder that is a BASE, with no error to repair and no view open.
function isPlainPage1(state) {
  return !state.page0 && !state.activeView && findingsByLevel(state.checkEnv, "error").length === 0;
}

export function folderActions(state, app) {
  return [
    state.page0 && canWrite() ? { id: "start", label: t("S.start.action"), run: () => startFolder(state, app) } : null,
    isPlainPage1(state) && !isExportMode() ? { id: "shape-ai", label: t("S.ai.btn"), run: () => openAiBridge({}) } : null,
    !state.page0 && !isExportMode() && findingsByLevel(state.checkEnv, "error").length === 0 && pagesToWriteOf(state.checkEnv).length > 0
      ? { id: "update-pages", label: t("S.folder.update_pages"), run: () => stageRepair([{ op: "rebuild_pages" }], app) }
      : null,
    isPlainPage1(state) && packagesOf(state).length > 0 && app.tools.has("run")
      ? { id: "check-updates", label: t("S.folder.check_updates"), run: () => checkUpdates(state, app) }
      : null
  ];
}

// The action `id` if the screen offers it now, else null: its button is drawn only where it is offered, so the
// button and the palette never disagree.
export function offeredAction(state, app, id) {
  return folderActions(state, app).find((a) => a && a.id === id) || null;
}

defineActions("folder", folderActions);
