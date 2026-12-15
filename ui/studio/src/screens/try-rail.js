// The rail of Try: the modes without a model, the modes with one, and one entry per extension of the slot
// simulate-panel. A choice draws the rail and the panel again; the mode already shown only clears its answer, and
// the panel of an extension already shown stays, since a new frame would start from nothing.
//
// Where the rail stands above the panel (under 1024 px), it is folded behind one button that names the mode shown,
// so that the heading, the field and Run are in the first screen; the button opens the list, and a choice folds it.

import { el } from "../dom.js";
import { t, labelOf } from "../messages.js";
import { isExportMode } from "../recorded.js";
import { invalidate } from "../render.js";
import { MODES, shownMode, simulateExtensions } from "./try-model.js";

function selectMode(state, mode) {
  const same = state.mode === mode;
  if (same && mode.startsWith("ext:")) return;
  state.mode = mode;
  state.resultEnv = null;
  state.error = null;
  state.saveOpen = false;
  state.railOpen = false;
  if (same) invalidate("try.note", "try.answer");
  else invalidate("try.rail", "try.panel");
}

function railButton(dataEl, label, active, onClick) {
  return el(
    "button",
    {
      type: "button",
      class: "rail-btn",
      "data-el": dataEl,
      "aria-current": active ? "true" : "false",
      onClick
    },
    label
  );
}

function modeButton(key, shown, state) {
  return railButton(MODES[key].dataEl, t(MODES[key].nav), shown === key, () => selectMode(state, key));
}

// The label of the mode shown, for the button of the folded rail.
function shownLabel(shown, exts) {
  if (MODES[shown]) return t(MODES[shown].nav);
  const ext = exts.find((e) => "ext:" + e.id === shown);
  return ext ? labelOf(ext) : "";
}

function railToggle(state, label) {
  return el(
    "button",
    {
      type: "button",
      class: "btn try-rail-toggle",
      "data-el": "try-rail-toggle",
      "aria-expanded": state.railOpen ? "true" : "false",
      onClick: () => {
        state.railOpen = !state.railOpen;
        invalidate("try.rail");
      }
    },
    t("S.try.mode_toggle", { mode: label })
  );
}

export function renderRail(state, app) {
  const exported = isExportMode();
  const shown = shownMode(state);
  const exts = simulateExtensions(app);
  const item = (key) => modeButton(key, shown, state);
  return [
    railToggle(state, shownLabel(shown, exts)),
    el("div", { class: "rail-group-title" }, t("S.try.group.nomodel")),
    item("walk"),
    exported ? null : [item("words"), item("row")],
    !exported && app.tools.has("run") ? [item("tool"), item("examples")] : null,
    !exported && (app.tools.has("test") || exts.length > 0) ? el("div", { class: "rail-group-title" }, t("S.try.group.model")) : null,
    !exported && app.tools.has("test") ? [item("finder")] : null,
    exts.map((ext) => railButton("try-nav-ext", labelOf(ext), shown === "ext:" + ext.id, () => selectMode(state, "ext:" + ext.id)))
  ];
}
