// What a person can do on Try now: run the mode shown, and save its answer as an example when that is offered. The
// buttons of the screen and the group `Do` of the palette are both drawn from this list.

import { defineActions } from "../actions.js";
import { t } from "../messages.js";
import { MODES, canRun, folderIsBroken, shownMode } from "./try-model.js";
import { executeTryAction } from "./try-run.js";
import { openSave, saveOffered } from "./try-save.js";

// A panel of an extension, and a broken folder, have no Run.
function runAction(state, app) {
  const mode = shownMode(state);
  if (mode.startsWith("ext:") || folderIsBroken(app)) return null;
  return {
    id: "run",
    label: t((MODES[mode] || MODES.walk).btn),
    enabled: canRun(state) && !state.running,
    run: () => executeTryAction(state, app)
  };
}

function saveAction(state, app) {
  if (!saveOffered(state) || state.saveOpen) return null;
  return { id: "save-example", label: t("S.try.save_example"), enabled: !state.saving, run: () => openSave(state, app) };
}

export function tryActions(state, app) {
  return [runAction(state, app), saveAction(state, app)].filter(Boolean);
}

defineActions("try", tryActions);
