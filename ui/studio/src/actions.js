// The actions of a screen: what a person can do there now, each with an id, a label, whether it is enabled and what
// it runs. A screen declares them once; its buttons and the group `Do` of the palette are both drawn from that
// list, so the palette offers what the screen offers and nothing else.

import { el } from "./dom.js";

const byScreen = new Map();

// `list(state, app)` returns the actions of the screen as it stands: [{ id, label, enabled, run }].
export function defineActions(screen, list) {
  byScreen.set(screen, list);
}

// The actions of the screen shown; none while it loads.
export function screenActions(app) {
  const list = byScreen.get(app.screen);
  if (!list || !app.screenState) return [];
  return list(app.screenState, app).filter((a) => a && a.label);
}

export function findAction(actions, id) {
  const action = actions.find((a) => a.id === id);
  if (!action) throw new Error('no action "' + id + '" among ' + actions.map((a) => a.id).join(", "));
  return action;
}

// The button of an action. `attrs` gives its class and `data-el`; the label and the click are those of the action.
// `mark` is an icon drawn before the label.
export function actionButton(action, attrs, mark) {
  return el(
    "button",
    Object.assign({ type: "button", class: "btn", disabled: action.enabled === false, onClick: () => action.run() }, attrs || {}),
    mark || null,
    action.label
  );
}
