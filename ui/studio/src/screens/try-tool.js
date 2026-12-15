// The form of `Run a tool`: the chips of the tools, the field of the address, and what the tool read for that
// address asks for: its example rows, its inputs, the confirmation code, and its effect. The field of the address
// keeps its node while the person types; the tool it names is read a moment after the last key, and drawn beside it.

import { el } from "../dom.js";
import { t } from "../messages.js";
import { declareRegions, invalidate, region } from "../render.js";
import { cardTitleAndSubtitle } from "../titles.js";
import { effectOf, fetchToolEntry, isAttest, suggestionsFor, toolInputs } from "./try-model.js";
import { THING_CHIPS_AT_MOST, chip, datalistFor, namedValueFields, pickerBox, pickerHost, pickerParts, valueLinesField } from "./try-fields.js";
import { addressExample } from "./try-request.js";

declareRegions("try.picks", "try.tool", "try.args", "try.effect");

const READ_AFTER_MS = 180;

async function pickTool(state, app, address) {
  state.toolAddress = address;
  state.effectConfirmed = false;
  await fetchToolEntry(state, app);
  invalidate("try.form");
}

function toolChips(state, app, items) {
  return items.slice(0, THING_CHIPS_AT_MOST).map((it) =>
    chip(cardTitleAndSubtitle(it, app.titles).title, () => pickTool(state, app, it.address), state.toolAddress === it.address)
  );
}

// The tool named by the field is read, then drawn, unless the field has changed since.
async function readTyped(state, app, address) {
  await fetchToolEntry(state, app);
  if (state.toolAddress === address) invalidate("try.picks", "try.tool", "try.run");
}

function addressTyped(state, value) {
  state.toolAddress = value.trim();
  state.effectConfirmed = false;
  if (state.toolDebounce) clearTimeout(state.toolDebounce);
  state.toolDebounce = null;
  invalidate("try.run");
}

function addressField(state, app, items) {
  const hasList = items.length > 0;
  return el(
    "label",
    { class: "field-label" },
    el("span", {}, t("S.try.input.tool")),
    el("input", {
      type: "text",
      id: "try-input-tool",
      class: "input",
      list: hasList ? "try-suggest-tool" : null,
      placeholder: addressExample(items),
      value: state.toolAddress,
      onInput: (ev) => {
        addressTyped(state, ev.target.value);
        const address = state.toolAddress;
        state.toolDebounce = setTimeout(() => {
          state.toolDebounce = null;
          // The screen that typed it may have gone: its state is then no longer the one shown, and nothing is read.
          if (app.screenState === state) readTyped(state, app, address);
        }, READ_AFTER_MS);
      },
      // Leaving the field reads the tool at once, unless that address is read or being read: the inputs it drew
      // are where the focus has just gone, and they are not drawn again.
      onChange: (ev) => {
        const address = ev.target.value.trim();
        if (address === state.toolAddress && (state.toolEntryAddress === address || (state.toolLoading && !state.toolDebounce))) return null;
        addressTyped(state, ev.target.value);
        return readTyped(state, app, state.toolAddress);
      }
    })
  );
}

// An example row of the tool fills its inputs.
function exampleRowChips(state) {
  const rows = state.toolEntry && state.toolEntry.raw && Array.isArray(state.toolEntry.raw.examples) ? state.toolEntry.raw.examples : [];
  if (rows.length === 0) return null;
  return pickerBox(
    "S.try.pick_example_row",
    rows.slice(0, 6).map((ex) => {
      const vals = Array.isArray(ex[1]) ? ex[1].map((v) => String(Array.isArray(v) ? v[0] : v)) : typeof ex[1] === "string" ? ex[1].split("\n") : [];
      return chip(vals.join(", "), () => {
        state.toolArgs = vals.join("\n");
        invalidate("try.args");
      });
    })
  );
}

function argFields(state) {
  const inputs = toolInputs(state.toolEntry);
  const write = (text) => {
    state.toolArgs = text;
  };
  if (inputs.length > 0) return namedValueFields(inputs, "try-tool-arg-", () => state.toolArgs, write);
  return valueLinesField("try-input-tool-values", state.toolArgs, write);
}

// The witness that binds a call to what was shown matters only for a tool with an effect: it is a technical detail,
// folded as the witness is in the sheet, after the tick of the effect, and it stays open while it holds a value.
function expectField(state) {
  const effect = effectOf(state.toolEntry);
  if (!effect || isAttest(effect)) return null;
  return el(
    "details",
    { class: "witness-details", open: Boolean(state.toolExpect) },
    el("summary", {}, t("S.try.input.expect_detail")),
    el(
      "label",
      { class: "field-label" },
      el("span", {}, t("S.try.input.expect")),
      el("input", {
        type: "text",
        id: "try-input-tool-expect",
        class: "input mono",
        value: state.toolExpect,
        onInput: (ev) => {
          state.toolExpect = ev.target.value;
        }
      })
    )
  );
}

function effectBanner(...children) {
  return el("div", { class: "effect-banner", "data-el": "try-effect-banner", role: "note" }, ...children);
}

// No grant covers an `(attest)` tool, so no server runs it: one fixed sentence, and Run stays off. Any other
// effect is run only once the person ticks it, and the tick is cleared after each run.
function effectPart(state) {
  const effect = effectOf(state.toolEntry);
  if (!effect) return null;
  if (isAttest(effect)) return effectBanner(t("S.try.attest", { effect }));
  return region("try.effect", effectBanner(), () =>
    el(
      "label",
      { class: "checkbox-label" },
      el("input", {
        type: "checkbox",
        class: "checkbox",
        "data-el": "try-effect-checkbox",
        checked: state.effectConfirmed,
        onChange: (ev) => {
          state.effectConfirmed = ev.target.checked;
          invalidate("try.run");
        }
      }),
      el("span", {}, t("S.try.effect_banner", { effect }))
    )
  );
}

function toolEntryParts(state) {
  return [
    exampleRowChips(state),
    region("try.args", el("div", { "data-region": "try.args" }), () => argFields(state)),
    effectPart(state),
    expectField(state)
  ];
}

export function renderToolInputs(state, app) {
  const items = suggestionsFor("tool", app);
  return [
    items.length > 0 ? region("try.picks", pickerHost("S.try.pick_tool"), () => pickerParts("S.try.pick_tool", toolChips(state, app, items))) : null,
    addressField(state, app, items),
    datalistFor("try-suggest-tool", items, app),
    region("try.tool", el("div", { "data-region": "try.tool" }), () => toolEntryParts(state))
  ];
}
