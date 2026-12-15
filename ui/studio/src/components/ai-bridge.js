// The prompt for an assistant: a dialog that composes, from the thing shown and a goal the person types, the text
// to paste into an AI assistant that works on the folder through the program, and copies it. It calls no model. It
// holds the presets, the field, the prompt and Copy prompt, nothing else: how to connect a desktop client is the
// business of the documentation, which can name the paths of this machine.

import { icon } from "./icons.js";
import { el } from "../dom.js";
import { t } from "../messages.js";
import { closeAiBridge } from "../overlays.js";
import { declareRegions, invalidate, region } from "../render.js";
import { focusDialog, trapFocus } from "./dialog.js";
import { copyAndSay } from "./toast.js";

declareRegions("bridge.prompt", "bridge.footer");

const PRESETS = ["rule", "table", "way", "fix"];

// A goal that ends on its colon (a preset with nothing after it) is a sentence still to finish.
export function goalUnfinished(goal) {
  return /:\s*$/.test(String(goal || ""));
}

// The text to paste, for the thing the dialog was opened on or for the folder. The person's words are quoted, so
// they never run into the fixed instruction that follows; a sentence still to finish is left out.
export function bridgePrompt(bridge, app) {
  const folder = (app.titles && app.titles["."]) || app.activeRootName() || "BASE";
  const typed = String(bridge.goal || "").trim();
  const goal = typed && !goalUnfinished(typed) ? t("S.chrome.quoted", { v: typed }) : "";
  const address = bridge.address || "";
  return address
    ? t("S.ai.prompt.thing", { folder, name: bridge.title || address, address, goal: goal || t("S.ai.goal.thing") })
    : t("S.ai.prompt.folder", { folder, goal: goal || t("S.ai.goal.folder") });
}

// What the person types changes the prompt and the button, never the field itself, which keeps its caret.
function goalChanged(bridge, goal) {
  bridge.goal = goal;
  invalidate("bridge.prompt", "bridge.footer");
}

function renderBody(bridge, app) {
  const goalField = el("textarea", { id: "ai-bridge-goal", class: "textarea", rows: "2", value: bridge.goal || "", onInput: (ev) => goalChanged(bridge, ev.target.value) });
  return el(
    "div",
    { class: "modal-body" },
    el("p", { class: "muted" }, t("S.ai.lead")),
    el(
      "div",
      { class: "chip-group" },
      PRESETS.map((name) =>
        el(
          "button",
          {
            type: "button",
            class: "filter-chip",
            onClick: () => {
              goalField.value = t("S.ai.preset_goal." + name);
              goalChanged(bridge, goalField.value);
            }
          },
          t("S.ai.preset." + name)
        )
      )
    ),
    el("label", { class: "field-label" }, el("span", {}, t("S.ai.goal_label")), goalField),
    region("bridge.prompt", el("div", { class: "cli-box" }), () => el("code", {}, bridgePrompt(bridge, app)))
  );
}

// Copy is the filled button, except while the goal is a sentence still to finish: it is then outlined, and a line
// says what is missing.
function renderFooter(bridge, app) {
  const unfinished = goalUnfinished(bridge.goal);
  return [
    unfinished ? el("span", { class: "muted confirm-key-hint" }, t("S.ai.goal_unfinished")) : null,
    el("button", { type: "button", class: "btn btn-ghost", onClick: () => closeAiBridge() }, t("S.chrome.close")),
    el(
      "button",
      {
        type: "button",
        class: unfinished ? "btn" : "btn btn-primary",
        "data-el": "ai-bridge-copy",
        onClick: () => copyAndSay(bridgePrompt(bridge, app))
      },
      t("S.ai.copy_btn")
    )
  ];
}

export function renderAiBridgeDialog(bridge, app) {
  if (!bridge) return null;
  const dialog = el(
    "div",
    {
      class: "modal-card modal-sheet",
      "data-el": "ai-bridge-dialog",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "ai-bridge-title",
      tabIndex: "-1",
      onKeyDown: (ev) => trapFocus(ev, ev.currentTarget)
    },
    el(
      "div",
      { class: "modal-header" },
      el("h2", { id: "ai-bridge-title" }, bridge.title ? t("S.ai.title_thing", { title: bridge.title }) : t("S.ai.title")),
      el("button", { type: "button", class: "btn btn-ghost btn-icon", "aria-label": t("S.chrome.close"), onClick: () => closeAiBridge() }, icon("close"))
    ),
    renderBody(bridge, app),
    region("bridge.footer", el("div", { class: "modal-footer" }), () => renderFooter(bridge, app))
  );
  focusDialog(dialog);
  return el(
    "div",
    {
      class: "modal-backdrop",
      onClick: (ev) => {
        if (ev.target === ev.currentTarget) closeAiBridge();
      }
    },
    dialog
  );
}
