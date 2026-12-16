// A run of the mode shown: the call it makes, its answer or refusal kept in the state, and the answer drawn and
// brought into view. One run at a time: a press while a run is under way starts nothing.

import { invalidate, redraw } from "../render.js";
import { callTool } from "../rpc.js";
import { thingOfAnswer } from "../thing-facts.js";
import { canRun, readExampleSentences, rowValues, runValues, shownMode, unreachedRefusal } from "./try-model.js";

// The call of the mode shown, or null when its field is empty.
function callFor(state) {
  const mode = shownMode(state);
  const query = state.query;
  const call = (tool, args) => ({ mode, query, tool, args });
  if (mode === "walk") return query.trim() ? call("at", { address: [query.trim()] }) : null;
  if (mode === "words") {
    // The words of the input, split on ASCII white space, as the command line gives them.
    const words = query.split(/[\t\n\f\r ]+/).filter(Boolean);
    return words.length > 0 ? call("find", { words }) : null;
  }
  if (mode === "row") {
    const table = query.trim();
    if (!table) return null;
    // rowProblem keeps `,`, `[` and `]` out of the values, so that each value stays one key of the address.
    const values = rowValues(state);
    const target = values.length > 0 && !table.includes("[") ? `${table}[${values.join(",")}]` : table;
    return call("at", { address: [target] });
  }
  if (mode === "tool") {
    const args = { address: state.toolAddress, values: runValues(state.toolEntry, state.toolArgs) };
    if (state.toolExpect.trim()) args.expect = state.toolExpect.trim();
    return call("run", args);
  }
  if (mode === "examples") return call("test", { address: query.trim() || "." });
  if (mode === "finder") return call("test", { request: query.trim() });
  return null;
}

// An example of finding is named by its sentence, read once from the `example` lines of `facts`; a refusal leaves
// the addresses, which stay under each sentence anyway.
async function readSentences(app) {
  const res = await callTool("facts", { relations: ["example", "field"] }, app.rpcCtx(), { silent: true });
  const lines = !res.notInExport && res.envelope.ok && res.envelope.result && Array.isArray(res.envelope.result.lines) ? res.envelope.result.lines : [];
  return readExampleSentences(lines);
}

async function answerCall(state, app, call) {
  const res = await callTool(call.tool, call.args, app.rpcCtx());
  // The person chose another mode while the call ran: its answer is not for the panel shown.
  if (shownMode(state) !== call.mode) return;
  // The tick of an effect is given for one run.
  if (call.mode === "tool") state.effectConfirmed = false;
  if (res.notInExport) {
    state.error = { uiKey: "S.chrome.not_in_export" };
    return;
  }
  if (!res.envelope.ok) {
    state.error = res.envelope.refusal || { uiKey: "S.refusal.other" };
    return;
  }
  // A row and a walk are drawn from the answer of `at` and the facts of its thing.
  if (call.tool === "at") {
    const thing = await thingOfAnswer(res.envelope, app.rpcCtx());
    if (shownMode(state) !== call.mode) return;
    if (thing.refusal) {
      state.error = thing.refusal;
      return;
    }
  }
  state.resultEnv = res.envelope;
  state.resultArgs = call.args;
  state.ranQuery = call.query;
  if (call.mode === "examples") state.exampleSentences = await readSentences(app);
}

// Runs the mode shown and keeps its answer, a refusal, or a call that never reached the program, in the state;
// draws nothing. Returns whether a call was made.
export async function runTry(state, app) {
  const call = callFor(state);
  if (!call) return false;
  state.error = null;
  state.resultEnv = null;
  state.saveOpen = false;
  state.saveError = null;
  try {
    await answerCall(state, app, call);
  } catch (err) {
    const refusal = unreachedRefusal(err);
    if (shownMode(state) === call.mode) state.error = refusal;
  }
  return true;
}

// The press of Run, or of a chip that runs: Run is off while the call is under way, then the answer is drawn. The
// chips are drawn with it: the one whose address the field holds is marked, whether a chip or the keyboard put it
// there.
export async function executeTryAction(state, app) {
  if (state.running || !canRun(state)) return;
  state.running = true;
  invalidate("try.run");
  let ran = false;
  try {
    ran = await runTry(state, app);
  } finally {
    state.running = false;
    redraw("try.note", "try.picks", "try.answer", "try.run", "try.effect");
  }
  if (ran) revealAnswer();
}

// An answer that arrives below the fold (in a narrow window the rail of the modes fills the first screen) is
// brought into view, and its title takes the focus, so that the press is seen to have done something. The header
// sticks to the top and covers what lies under it, so the title is measured against the bottom of the header,
// never against the top of the window: the answer is left where it is only when its title is whole between the
// header and the bottom of the window, and is otherwise scrolled to just below the header, whatever the height of
// the header (one line in a wide window, more in a narrow one or with several roots). Only on the arrival of an
// answer: typing never moves the page.
function revealAnswer() {
  if (typeof document === "undefined") return;
  const host = document.querySelector("[data-region='try.answer']");
  const answer = host && host.firstElementChild;
  if (!answer) return;
  // The title of the answer, or its first line when it has none (the sentence of a row): never the whole answer,
  // which can be taller than the window and would then move a page whose answer already shows.
  const target = answer.querySelector("h1, h2, h3") || answer.firstElementChild || answer;
  const header = document.querySelector("[data-el='chrome-header']");
  const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  const title = target.getBoundingClientRect();
  if (title.top >= headerBottom && title.bottom <= window.innerHeight) return;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.classList.add("answer-focus");
  target.focus({ preventScroll: true });
  window.scrollTo({ top: Math.max(0, window.scrollY + answer.getBoundingClientRect().top - headerBottom - 8) });
}
