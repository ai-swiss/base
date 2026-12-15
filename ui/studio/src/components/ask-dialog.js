// A question of the page with two answers, in the theme and the language of the page: the answer that keeps what
// is there is the filled one and has the focus first, Escape gives it, and Enter answers only on the button that
// has the focus. Every question of the page asks before losing something (leave an editor, discard edits), so the
// other answer is a plain outline, never red (law 6: red says an error or a refusal): sight and keyboard point to the
// same safe answer.

import { el } from "../dom.js";
import { closeAskDialog } from "../overlays.js";
import { trapFocus } from "./dialog.js";

export function renderAskDialog(ask) {
  if (!ask) return null;
  const keep = el(
    "button",
    { type: "button", class: "btn btn-primary", "data-el": "ask-dialog-keep", onClick: () => closeAskDialog(false) },
    ask.no
  );
  const dialog = el(
    "div",
    {
      class: "modal-card modal-ask",
      "data-el": "ask-dialog",
      role: "alertdialog",
      "aria-modal": "true",
      "aria-labelledby": "ask-dialog-text",
      tabIndex: "-1",
      onKeyDown: (ev) => trapFocus(ev, ev.currentTarget)
    },
    el(
      "div",
      { class: "modal-body" },
      el("p", { id: "ask-dialog-text" }, ask.text),
      Array.isArray(ask.items) && ask.items.length > 0 ? el("ul", { class: "ask-dialog-items" }, ask.items.map((x) => el("li", {}, x))) : null
    ),
    el(
      "div",
      { class: "modal-footer" },
      keep,
      el(
        "button",
        { type: "button", class: "btn", "data-el": "ask-dialog-yes", onClick: () => closeAskDialog(true) },
        ask.yes
      )
    )
  );
  // The first answer gets the focus once, when the dialog opens; a later render keeps the focus where it is.
  if (!ask.focused) {
    ask.focused = true;
    setTimeout(() => {
      try { keep.focus(); } catch { /* The dialog closed before its turn: there is nothing to focus. */ }
    }, 0);
  }
  return el("div", { class: "modal-backdrop" }, dialog);
}
