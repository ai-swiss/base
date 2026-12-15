// The pieces the forms of Try are made of: a row of chips under its label, the suggestions of a field, and the
// fields of values. A field of values writes to the state as the person types and asks for no redraw.

import { el } from "../dom.js";
import { t } from "../messages.js";
import { shownTitle } from "../titles.js";

// A chip. `active` is true or false for a chip that marks the choice shown, undefined for one that fills a field.
export function chip(label, onClick, active) {
  return el(
    "button",
    {
      type: "button",
      class: "filter-chip",
      "aria-pressed": active === undefined ? null : active ? "true" : "false",
      onClick
    },
    label
  );
}

// How many chips a picker offers, at most: the things of the folder (ways of working, tables, tools) and the
// sentences of its examples. More would push the field and Run out of the first screen; the field's suggestions
// list every thing anyway.
export const THING_CHIPS_AT_MOST = 14;
export const SENTENCE_CHIPS_AT_MOST = 8;

// What a picker holds: its label, then its chips. The host of the picker (pickerHost) names the group for a screen
// reader with the same label.
export function pickerParts(labelKey, chips) {
  return [el("span", { class: "field-label" }, t(labelKey)), el("div", { class: "chip-group" }, chips)];
}

export function pickerHost(labelKey) {
  return el("div", { class: "try-picker", role: "group", "aria-label": t(labelKey) });
}

export function pickerBox(labelKey, chips) {
  const host = pickerHost(labelKey);
  for (const part of pickerParts(labelKey, chips)) host.appendChild(part);
  return host;
}

export function datalistFor(id, items, app) {
  return el(
    "datalist",
    { id },
    items.map((x) => el("option", { value: x.address }, shownTitle(x, app.titles)))
  );
}

// The most values of a column offered as chips under its field; more are offered as suggestions only.
const CHIPS_AT_MOST = 8;

// One field per name, side by side, for values held as one line each: `read()` gives the lines as they stand,
// `write(text)` keeps them. A name is a text, or {name, hint, options}: `hint` is said beside the name (the type
// of an input), and `options` are the values the field is known to take (those a table lists), offered as the
// suggestions of the field and, when they are few, as chips under it. `onPick` draws the fields again after a chip
// has filled one.

export function namedValueFields(names, idPrefix, read, write, onPick) {
  const fields = names.map((n) => (typeof n === "string" ? { name: n } : n));
  const lines = () => String(read() || "").split("\n");
  const current = lines();
  const set = (i, value) => write(fields.map((_, j) => (j === i ? value : lines()[j] || "")).join("\n"));
  return el(
    "div",
    { class: "try-grid-fields" },
    fields.map((f, i) => {
      const options = Array.isArray(f.options) ? f.options : [];
      const listId = options.length > 0 ? idPrefix + i + "-values" : null;
      return el(
        "div",
        { class: "try-field" },
        el(
          "label",
          { class: "field-label" },
          // The space keeps the name and its hint two words in the accessible name of the field ("nights number").
          el("span", {}, f.name, f.hint ? [" ", el("span", { class: "field-hint" }, f.hint)] : null),
          el("input", { type: "text", id: idPrefix + i, class: "input", list: listId, value: current[i] || "", onInput: (ev) => set(i, ev.target.value) })
        ),
        listId ? el("datalist", { id: listId }, options.map((v) => el("option", { value: v }))) : null,
        options.length > 0 && options.length <= CHIPS_AT_MOST
          ? el(
              "div",
              { class: "chip-group", role: "group", "aria-label": t("S.try.listed_values", { name: f.name }) },
              options.map((v) =>
                chip(v, () => {
                  set(i, v);
                  if (onPick) onPick();
                }, (current[i] || "") === v)
              )
            )
          : null
      );
    })
  );
}

// The values as free lines, when there is no name to give each one.
export function valueLinesField(id, value, write) {
  return el(
    "label",
    { class: "field-label" },
    el("span", {}, t("S.try.input.values")),
    el("textarea", { id, class: "textarea", rows: "3", value, onInput: (ev) => write(ev.target.value) })
  );
}
