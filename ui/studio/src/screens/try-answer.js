// The answer of the last run of the panel: its refusal, or what it found drawn in words by mode, then the offer to
// save it as an example. Drawn again when a run ends; the field of the save form keeps its node while the person
// types.

import { actionButton, findAction } from "../actions.js";
import { renderCallDetails, renderRawCall } from "../components/call-details.js";
import { renderRefusalBox } from "../components/refusal.js";
import { el } from "../dom.js";
import { t, hasMessage } from "../messages.js";
import { declareRegions, region } from "../render.js";
import { shownTitle } from "../titles.js";
import { renderRowAnswer, renderTableGrid } from "./thing-middle.js";
import { renderWayTab } from "./thing-tabs.js";
import { tryActions } from "./try-actions.js";
import { renderFound } from "./try-found.js";
import { NO_WAY, effectOf, isAttest, shownMode } from "./try-model.js";
import { saveOffered, stageSentenceExample } from "./try-save.js";
import { renderTestResult } from "./try-tests.js";

declareRegions("try.save");

// The written forms of an `Effect:` line that give a level of the chain a grant can name (effects.tsv of the format):
// the first word of the parenthetical, `(idempotent)`, `(reversible)` or none giving `external`. `attest` and a line
// with no capability give no grant.
const GRANT_LEVEL = /^([a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+)(?: \(([^()]*)\))?:/;
/** The grant whose list would hold a tool of this `Effect:` line, or null where none can. @param {string} effect */
export function grantOfEffect(effect) {
  const m = GRANT_LEVEL.exec(String(effect || ""));
  if (!m) return null;
  const first = (m[2] || "").split(",")[0].trim();
  const level = ["none", "read", "local", "attest"].includes(first) ? first : "external";
  return level === "attest" ? null : `${m[1]} (${level})`;
}

// R06 `package tool`, `call not shown` and their kin name the declared line and the grant it needs, read from its
// `Effect:` line, and offer no way to grant it: a tool that no grant can cover (attest, no capability) gets the
// sentence of attest, or the general one.
function effectRefusal(r, state, app) {
  const res = r.result || {};
  const effect = String(res.effect || effectOf(state.toolEntry) || "");
  const grant = grantOfEffect(effect);
  let sentence = t("S.try.effect_general");
  if (isAttest(effect)) sentence = t("S.try.attest", { effect });
  else if (grant !== null) sentence = t("S.try.effect_refused", { effect, grant });
  return renderRefusalBox(Object.assign({}, r, { uiText: sentence }), app);
}

// A folder with no module is in its usual state, not in fault: one plain sentence that names the panel, in the
// style of a notice, then the fixed words of the guidance folded under it, then the call.
function noModuleNotice(r, state) {
  const finder = shownMode(state) === "finder";
  return el(
    "div",
    { class: "notice-box", "data-el": "try-no-module", role: "status" },
    el("p", {}, t(finder ? "S.try.no_module_finder" : "S.try.no_module_short")),
    el("details", { class: "call-details" }, el("summary", {}, t("S.try.no_module_how")), el("p", {}, t("S.try.no_module"))),
    renderCallDetails(r)
  );
}

// R06 `no allowance`: no line of the allowance file the server read at its start lists the tool as it is now. The
// hint of the program ends with the one line that would allow it, which only the person who starts Studio can add;
// a hint with no such line is shown as the program wrote it.
/**
 * The allowance line a refusal of the run clause offers, in the text of its `next:` entry `run-refused` (or, from a
 * program of the earlier form, its result's `hint`); "" when none.
 */
function lineToAllow(r) {
  const entry = (r.next || []).find((n) => n.id === "run-refused");
  const text = entry && typeof entry.text === "string" ? entry.text : r.result && typeof r.result.hint === "string" ? r.result.hint : "";
  const at = text.indexOf('["allow",');
  return at >= 0 ? text.slice(at) : "";
}
function noAllowanceRefusal(r, state, app) {
  const res = r.result || {};
  const effect = String(res.effect || effectOf(state.toolEntry) || "");
  return renderRefusalBox(Object.assign({}, r, { uiText: t("S.try.no_allowance", { effect, line: lineToAllow(r) }) }), app);
}

function renderTryRefusal(state, app) {
  const r = state.error;
  // A refusal of X2 or X3 keeps the result of the run (Part 1, I.5.10: its `closure` marks it). Where its `next:`
  // entry holds the line that would allow the tool, that line is shown for whoever starts Studio to add; otherwise
  // the grant its `Effect:` line needs is named, as the refusal of the effect. No cause word is read here.
  if (r.code === "R06" && lineToAllow(r) !== "") return noAllowanceRefusal(r, state, app);
  if (r.code === "R06" && r.result && Object.prototype.hasOwnProperty.call(r.result, "closure")) return effectRefusal(r, state, app);
  if (r.code === "R06" && r.cause === "no module") return noModuleNotice(r, state);
  return renderRefusalBox(r, app);
}

// `Run a tool`: the output first, at the size of the text, under the sentence that says what ran; then, folded,
// the script, the values, the effect and the grant it needed, and the exit code. A tool that declares no effect
// ran and gave its output, nothing more: the sentence about what happened outside is for a tool with an effect.
export function renderRunResult(res) {
  const rows = [];
  const add = (key, value, mono) => {
    if (value === undefined || value === null || value === "") return;
    rows.push(el("dt", {}, t(key)), el("dd", { class: mono ? "mono pre-wrap" : "" }, String(value)));
  };
  const executedKey = res.executed === "yes" && !res.effect ? "S.try.run.executed_plain" : "S.try.run.executed_" + res.executed;
  const said = hasMessage(executedKey) ? t(executedKey) : String(res.executed ?? "");
  const output = typeof res.output === "string" ? res.output.replace(/\n$/, "") : res.output;
  add("S.try.run.script", res.script, true);
  // `inputs` is `[{name, value}]` (Part 1, I.5.10).
  if (Array.isArray(res.inputs) && res.inputs.length > 0) {
    add(
      "S.try.run.inputs",
      res.inputs.map((i) => (Array.isArray(i) ? `${i[0]} = ${i[1]}` : i && typeof i === "object" ? `${i.name} = ${i.value}` : String(i))).join(", ")
    );
  }
  add("S.try.run.effect", res.effect);
  // The grant that covered the call, where a grant line did.
  add("S.try.run.grant", res.allowance && res.allowance.by === "grant" ? res.allowance.subject : null);
  add("S.try.run.code", res.code);
  return el(
    "section",
    { class: "try-result" },
    said ? el("p", {}, said) : null,
    output !== undefined && output !== null && output !== ""
      ? el("div", { class: "try-output", "data-el": "try-run-output" }, el("h3", {}, t("S.try.run.output")), el("pre", { class: "try-output-text" }, String(output)))
      : null,
    rows.length > 0 ? el("details", { class: "call-details" }, el("summary", {}, t("S.try.run.detail")), el("dl", { class: "facts-dl" }, rows)) : null,
    renderRawCall(res)
  );
}

// The walk of a way of working opens with one sentence: what an assistant reads for it, in how many steps, and
// that nothing was missing (a walk with a file that cannot be read is refused, never drawn).
export function walkLead(entry) {
  const raw = (entry && entry.raw) || entry || {};
  const steps = Array.isArray(raw.walk) ? raw.walk.length : 0;
  return steps > 0 ? el("p", { class: "lead", "data-el": "try-walk-lead" }, t("S.try.walk_lead", { n: steps })) : null;
}

// `Check a table row`: the answer in one sentence, then the table with the row that answers marked.
function renderRowResult(res, app) {
  const entry = (res.entries && res.entries[0]) || res;
  const grid = Array.isArray(entry.header) && Array.isArray(entry.rows) ? renderTableGrid(entry, {}, false) : null;
  return [el("section", { class: "try-result" }, renderRowAnswer(entry.raw || res), grid), renderRawCall(entry.raw || res)];
}

function renderResult(state, app) {
  const env = state.resultEnv;
  const res = env.result || {};
  const mode = shownMode(state);
  if (mode === "walk") {
    const entry = (res.entries && res.entries[0]) || res;
    return el("section", { class: "try-result" }, el("h2", {}, shownTitle(entry, app.titles)), walkLead(entry), ...renderWayTab(entry, app));
  }
  if (mode === "words") return renderFound(state, app);
  if (mode === "row") return renderRowResult(res, app);
  if (mode === "tool") return renderRunResult(res);
  return [renderTestResult(res, env.columns || {}, app, state.exampleSentences), renderRawCall(res)];
}

// The way of working the sentence is for, proposed from the answer and open to change, then Stage example.
function saveForm(state, app) {
  const ways = (app.cachedThings || []).filter((x) => x.kind === "way of working");
  return el(
    "form",
    {
      class: "inline-form",
      onSubmit: (ev) => {
        ev.preventDefault();
        return stageSentenceExample(state, app);
      }
    },
    el(
      "label",
      { class: "field-label" },
      el("span", {}, t("S.try.save_example_target")),
      el("input", {
        type: "text",
        id: "try-save-way",
        class: "input",
        list: "try-save-ways",
        value: state.saveWay,
        onInput: (ev) => {
          state.saveWay = ev.target.value;
        }
      })
    ),
    el("datalist", { id: "try-save-ways" }, el("option", { value: NO_WAY }), ways.map((w) => el("option", { value: w.address }, shownTitle(w, app.titles)))),
    el("button", { type: "submit", class: "btn btn-primary" }, t("S.try.save_example_confirm"))
  );
}

function renderSaveExample(state, app) {
  if (!saveOffered(state)) return null;
  return region("try.save", el("div", { class: "save-example" }), () => [
    state.saveOpen ? saveForm(state, app) : actionButton(findAction(tryActions(state, app), "save-example"), { class: "btn", "data-el": "try-btn-save-example" }),
    state.saveError ? renderRefusalBox(state.saveError, app) : null
  ]);
}

export function renderAnswer(state, app) {
  return [
    state.error ? renderTryRefusal(state, app) : null,
    state.resultEnv ? [renderResult(state, app), renderSaveExample(state, app)] : null
  ];
}
