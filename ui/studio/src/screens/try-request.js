// The form of every mode but `Run a tool`: the chips that fill the field, the field of the
// request, and the values of a table row. The field of the request keeps its node while the person types: what it
// changes is drawn by the regions beside it, never by the form.

import { el } from "../dom.js";
import { t } from "../messages.js";
import { declareRegions, invalidate, redraw, region } from "../render.js";
import { cardTitleAndSubtitle } from "../titles.js";
import { MODES, fetchRowKeys, suggestionsFor } from "./try-model.js";
import { executeTryAction } from "./try-run.js";
import { SENTENCE_CHIPS_AT_MOST, THING_CHIPS_AT_MOST, chip, datalistFor, namedValueFields, pickerBox, pickerHost, pickerParts, valueLinesField } from "./try-fields.js";

declareRegions("try.picks", "try.values");

// A chip of a thing fills the field: a way of working is walked at once, a table shows its key columns.
async function pickThing(state, app, mode, address) {
  state.query = address;
  invalidate("try.form");
  if (mode === "row") {
    await fetchRowKeys(state, app);
    invalidate("try.form");
    return;
  }
  await executeTryAction(state, app);
}

function thingChips(state, app, mode, items) {
  return items.slice(0, THING_CHIPS_AT_MOST).map((it) =>
    chip(cardTitleAndSubtitle(it, app.titles).title, () => pickThing(state, app, mode, it.address), state.query.trim() === it.address)
  );
}

// A sentence of a declared example fills the field and runs. The chip shows the whole sentence, on more lines
// where it must: a sentence cut in the middle of a word says nothing.
function sampleChips(state, app) {
  return state.sampleRequests.slice(0, SENTENCE_CHIPS_AT_MOST).map((reqStr) =>
    chip(reqStr, () => {
      state.query = reqStr;
      invalidate("try.form");
      return executeTryAction(state, app);
    })
  );
}

// A table address that the person leaves: its key columns replace the field of free values, and its chip is marked.
// A table already read is not drawn again: the focus has just entered a field of its values.
async function tableLeft(state, app) {
  const before = state.rowKeys;
  await fetchRowKeys(state, app);
  if (state.rowKeys !== before) invalidate("try.picks", "try.values");
}

// The field of an address shows, greyed until typed over, the address of a thing of the folder of that kind, so
// that the person sees what an address looks like here.
export function addressExample(items) {
  return items.length > 0 ? t("S.try.address_example", { address: items[0].address }) : null;
}

function requestField(state, app, mode, listId, items) {
  const hasList = items.length > 0;
  return el(
    "label",
    { class: "field-label" },
    el("span", {}, t(MODES[mode].input)),
    el("input", {
      type: "text",
      id: "try-input-" + mode,
      class: "input",
      list: hasList ? listId : null,
      placeholder: mode === "walk" || mode === "row" ? addressExample(items) : null,
      value: state.query,
      onInput: (ev) => {
        state.query = ev.target.value;
      },
      onChange: mode === "row" ? () => tableLeft(state, app) : mode === "walk" ? () => invalidate("try.picks") : null
    })
  );
}

// The values of a row: one field per key column once the table is known, each with the values the table lists
// for it, else free lines.
function rowValueFields(state) {
  const known = state.rowKeys && state.rowKeys.table === state.query.trim() ? state.rowKeys : null;
  // Run waits for a value of each key column: the button and its sentence follow each key typed, drawn at once, so
  // that Enter right after a value finds Run already on (a form does not submit through a disabled button).
  const write = (text) => {
    state.values = text;
    redraw("try.run");
  };
  if (known && known.columns.length > 0) return namedValueFields(known.columns, "try-row-col-", () => state.values, write, () => invalidate("try.values"));
  return valueLinesField("try-input-row-values", state.values, write);
}

export function renderRequestInputs(state, app, mode) {
  const items = suggestionsFor(mode, app);
  const listId = "try-suggest-" + mode;
  const thingPicker = (mode === "walk" || mode === "row") && items.length > 0;
  const samplePicker = (mode === "words" || mode === "finder") && state.sampleRequests.length > 0;
  // The field comes first, then the chips that fill it: the examples of the folder are offered after it.
  return [
    requestField(state, app, mode, listId, items),
    thingPicker
      ? region("try.picks", pickerHost(mode === "walk" ? "S.try.pick_way" : "S.try.pick_table"), () =>
          pickerParts(mode === "walk" ? "S.try.pick_way" : "S.try.pick_table", thingChips(state, app, mode, items))
        )
      : null,
    samplePicker ? pickerBox("S.try.pick_example", sampleChips(state, app)) : null,
    datalistFor(listId, items, app),
    mode === "row" ? region("try.values", el("div", { "data-region": "try.values" }), () => rowValueFields(state)) : null
  ];
}
