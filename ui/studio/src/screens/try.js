// Screen: Try. Check without a model (walk, search by words, a table row, a tool, declared examples) and try with a
// configured model (test finder). Every result is drawn in words; the answer as the program gave
// it stays whole in the program's raw answer.
//
//   div.screen-try
//     nav.try-rail                 region try.rail     the modes
//     section.try-panel            region try.panel    the mode shown, or the frame of an extension
//       p.muted                    region try.note     whose answer the panel shows
//       form.try-form              region try.form     try-request.js, try-tool.js
//         div.row-actions          region try.run      Run
//       div                        region try.answer   try-answer.js

import { actionButton, findAction } from "../actions.js";
import { renderHelpTip } from "../components/help-tip.js";
import { el } from "../dom.js";
import { renderExtensionFrame } from "../extensions.js";
import { t } from "../messages.js";
import { isExportMode } from "../recorded.js";
import { declareRegions, region } from "../render.js";
import { tryActions } from "./try-actions.js";
import { renderAnswer } from "./try-answer.js";
import { MODES, cutInputName, fetchRowKeys, fetchToolEntry, folderIsBroken, initialState, isModelMode, loadSampleRequests, loadThings, readExampleSentences, rowProblem, shownMode, simulateExtensions } from "./try-model.js";
import { renderRail } from "./try-rail.js";
import { renderRequestInputs } from "./try-request.js";
import { runTry } from "./try-run.js";
import { columnOrder } from "./try-tests.js";
import { renderToolInputs } from "./try-tool.js";

declareRegions("try.rail", "try.panel", "try.note", "try.form", "try.run", "try.answer");

// The screen makes no call of its own when it opens, beyond the lists that fill its chips; a card or a thing that
// sends here with a tool, a table or a way of working has it read, or walked, at once.
export async function loadTryScreen(app) {
  const prefill = app.tryPrefill || null;
  app.tryPrefill = null;
  const state = initialState(prefill, app.params.at || "");
  if (!isExportMode()) {
    await loadThings(app);
    state.sampleRequests = await loadSampleRequests(app);
  }
  if (state.mode === "tool" && state.toolAddress) {
    await fetchToolEntry(state, app);
  } else if (state.mode === "row" && state.query) {
    await fetchRowKeys(state, app);
  } else if (state.mode === "walk" && state.query && prefill) {
    await runTry(state, app);
  }
  return state;
}

// Every mode has its help note beside its heading.
const MODE_HELP = { walk: "S.help.walk", words: "S.help.words", row: "S.help.table_row", tool: "S.help.effect", examples: "S.help.examples", finder: "S.help.finder" };

export function modeHelp(mode) {
  return MODE_HELP[mode] ? renderHelpTip(MODE_HELP[mode]) : null;
}

// A panel of a model says whose answer it shows only once a module has answered: before a call it says that it
// answers only through a module; after R06 `no module` the refusal speaks alone, and the line is hidden.
function noteText(state, mode) {
  if (mode === "words") return t("S.try.words_notice");
  if (!isModelMode(mode)) return t("S.try.heading.nomodel");
  if (state.error && state.error.code === "R06" && state.error.cause === "no module") return null;
  return state.resultEnv ? t("S.try.model_note") : t("S.try.model_note_before");
}

function renderNote(state, mode) {
  const host = el("p", { class: "muted" });
  return region("try.note", host, () => {
    const note = noteText(state, mode);
    host.hidden = !note;
    return note;
  });
}

// Run is the submit button of the form, so that Enter in a field runs as a press does; the submit runs the action.
function renderForm(state, app, mode) {
  const form = el("form", {
    class: "try-form",
    onSubmit: (ev) => {
      ev.preventDefault();
      return findAction(tryActions(state, app), "run").run();
    }
  });
  // Run is the filled button of the screen, except while the form that saves an example is open: its button is.
  const runButton = () => {
    const problem = mode === "row" ? rowProblem(state) : null;
    return [
      actionButton(findAction(tryActions(state, app), "run"), { type: "submit", class: state.saveOpen ? "btn" : "btn btn-primary", "data-el": "try-btn-run", onClick: null }),
      // What Run waits for, said beside it, so that a button that does nothing is never left unexplained.
      problem ? el("span", { class: "muted", "data-el": "try-run-waits", role: "status" }, t(problem.key, problem.vars)) : null
    ];
  };
  return region("try.form", form, () => [
    mode === "tool" ? renderToolInputs(state, app) : renderRequestInputs(state, app, mode),
    region("try.run", el("div", { class: "row-actions" }), runButton)
  ]);
}

function renderPanel(state, app) {
  const mode = shownMode(state);
  if (mode.startsWith("ext:")) {
    const extDef = simulateExtensions(app).find((e) => e.id === mode.slice(4));
    return extDef ? renderExtensionFrame(extDef, { screen: "try" }) : null;
  }
  const spec = MODES[mode] || MODES.walk;
  return [
    el("div", { class: "row-inline title-row" }, el("h1", {}, t(spec.nav)), modeHelp(mode)),
    renderNote(state, mode),
    folderIsBroken(app)
      ? el("p", { class: "notice" }, t(isExportMode() ? "S.chrome.export_broken" : "S.try.broken"))
      : [renderForm(state, app, mode), region("try.answer", el("div", { "data-region": "try.answer" }), () => renderAnswer(state, app))]
  ];
}

export function renderTryScreen(state, app) {
  if (!state) return el("div", { class: "muted" }, t("S.chrome.tab.try"));
  return el(
    "div",
    { class: "screen-try" },
    region("try.rail", el("nav", { class: "try-rail", "data-el": "try-rail", "aria-label": t("S.chrome.tab.try") }), () => renderRail(state, app)),
    region("try.panel", el("section", { class: "try-panel", "data-el": "try-panel" }), () => renderPanel(state, app))
  );
}

// The keys of the fragment that the load of Try does not read: it reads `at`, where the fields start, and every
// call reads `token` and `root`; `ext` chooses the screen itself. A change of any other key needs no load. Of what
// Try draws, only the links of the things found carry the fragment.
const VIEW_ONLY_KEYS = ["tab", "view", "part", "sort", "filter", "kinds", "layout", "show", "on", "from", "run", "with", "case", "doc"];

function viewRegions(keys) {
  return keys.every((k) => VIEW_ONLY_KEYS.includes(k)) ? ["try.answer"] : null;
}

// The names other modules and the tests read from the module of the screen.
export const inputName = cutInputName;
export const exampleSentences = readExampleSentences;
export const shownColumnOrder = columnOrder;

export const tryScreen = { load: loadTryScreen, draw: renderTryScreen, viewRegions };
