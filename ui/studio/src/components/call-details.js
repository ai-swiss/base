// What the program was asked and what it answered, as it gave it: the calls of the screen as commands, and the
// raw answer of one call.

import { el } from "../dom.js";
import { t } from "../messages.js";
import { getScreenCalls } from "../state.js";

export function renderCallDetails(refusal) {
  if (!refusal) return null;
  const rows = [];
  const push = (/** @type {string} */ labelKey, /** @type {unknown} */ value, english = false) => {
    if (value === undefined || value === null || value === "") return;
    rows.push(el("dt", {}, t(labelKey)), el("dd", { class: "mono", lang: english ? "en" : null }, String(value)));
  };
  // The code and the cause are fixed English words of the program, in every language of the page.
  push("S.refusal.code", [refusal.code, refusal.cause].filter(Boolean).join(" "), true);
  push("S.refusal.message", refusal.message);
  push("S.refusal.argument", refusal.argument ?? refusal.detail);
  if (refusal.hint) push("S.refusal.hint", refusal.hint);
  if (rows.length === 0) return null;
  return el(
    "details",
    { class: "call-details" },
    el("summary", {}, t("S.chrome.the_call")),
    el("dl", { class: "call-dl" }, rows)
  );
}

// The answer as the program gave it, intact: the JSON of the result, and the hint of the program (in the language
// of the server) as its own line when there is one.
export function renderRawCall(value, hint) {
  let text;
  try {
    text = JSON.stringify(value, null, 2);
  } catch (_) {
    text = String(value);
  }
  return el(
    "details",
    { class: "call-details" },
    el("summary", {}, t("S.chrome.the_call")),
    hint ? el("dl", { class: "call-dl" }, el("dt", {}, t("S.refusal.hint")), el("dd", { class: "mono" }, String(hint))) : null,
    el("pre", { class: "code-preview call-json" }, text === undefined ? "null" : text)
  );
}

// The calls the screen has made, as the commands that make them. `open` keeps the list unfolded across a redraw.
export function renderCommandsDisclosure(open) {
  const calls = getScreenCalls();
  if (calls.length === 0) return null;
  return el(
    "details",
    { class: "commands-bar", "data-el": "commands-disclosure", open: Boolean(open) },
    el("summary", {}, t("S.chrome.commands")),
    el("ul", { class: "commands-list", "data-el": "commands-list" }, calls.map((call) => el("li", {}, el("code", {}, call.command))))
  );
}
