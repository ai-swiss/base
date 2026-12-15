// The recorded files of a run (blobs) and the trace of a case: read with `runs trace`, and the trace said in words.
// A blob the program refuses, or a call that fails, is said where the blob was asked for, never left blank.

import { renderRawCall } from "../components/call-details.js";
import { renderRefusalBox } from "../components/refusal.js";
import { el } from "../dom.js";
import { asFailure } from "../failures.js";
import { t, hasMessage } from "../messages.js";
import { invalidate, region } from "../render.js";
import { callTool } from "../rpc.js";
import { formatVerdict } from "./runs-format.js";

// A blob as `{ text }`, or `{ refusal }` with what the program or the network said instead. It never throws: an
// answer with no envelope (a recorded call with no structured content) or with no result is said as a refusal, so
// that a blob asked for never stays pending.
export async function readBlob(runId, sha, app, options) {
  let res;
  try {
    res = await callTool("runs", { action: "trace", run_id: runId, blob_sha256: sha }, app.rpcCtx(), options);
  } catch (err) {
    return { refusal: { failure: asFailure(err) } };
  }
  if (res.notInExport || !res.envelope) return { refusal: { uiKey: "S.chrome.not_in_export" } };
  if (!res.envelope.ok) return { refusal: res.envelope.refusal || { uiKey: "S.refusal.other" } };
  const result = res.envelope.result;
  if (!result || typeof result !== "object") return { refusal: { uiKey: "S.refusal.other" } };
  return { text: typeof result.text === "string" ? result.text : JSON.stringify(result, null, 2) };
}

function parseTraceEvents(rawBlob) {
  if (typeof rawBlob !== "string" || !rawBlob.trim()) return { events: [], reply: null };
  const events = [];
  let reply = null;
  for (const line of rawBlob.split("\n")) {
    const tLine = line.trim();
    if (!tLine) continue;
    try {
      const parsed = JSON.parse(tLine);
      if (Array.isArray(parsed) && parsed[0] === "replied" && typeof parsed[2] === "string") reply = parsed[2];
      else events.push(parsed);
    } catch {
      // A line that is not JSON is shown as it was written.
      events.push(tLine);
    }
  }
  return { events, reply };
}

// Each member in words: a list of entries, an entry being its values joined, a verdict translated.
function itemText(x) {
  if (x === null || x === undefined) return "-";
  if (Array.isArray(x)) return x.map((v) => (v === "holds" || v === "lacks" ? formatVerdict(v) : itemText(v))).join(" · ");
  if (typeof x === "object") return Object.entries(x).map(([k, v]) => k.replace(/_/g, " ") + ": " + itemText(v)).join(" · ");
  return String(x);
}

function traceField(labelKey, val) {
  if (val === undefined || val === null || val === "" || (Array.isArray(val) && val.length === 0)) return null;
  const body = Array.isArray(val)
    ? el("ul", { class: "trace-list" }, val.map((x) => el("li", {}, itemText(x))))
    : el("p", { class: "pre-wrap" }, itemText(val));
  return el("div", { class: "trace-row" }, el("h4", {}, t(labelKey)), body);
}

// A verifier result is `[id, verdict, detail]`: said as its verdict and its id. A detail in words is shown; a
// detail that is a bare code stays in the program's raw answer with the rest of the record.
function verifierLines(obj) {
  const verifiers = Array.isArray(obj.verifier_results) ? obj.verifier_results : [];
  return verifiers.map((v) =>
    Array.isArray(v)
      ? t("S.runs.trace.verifier", { id: String(v[0] ?? ""), verdict: formatVerdict(v[1]) }) + (typeof v[2] === "string" && /\s/.test(v[2].trim()) ? " · " + v[2] : "")
      : itemText(v)
  );
}

// What a check checked, in words (S.runs.check_kind.<kind>); a kind with no sentence is shown as the program names it.
function checkWhat(kind, id) {
  const k = String(kind ?? "");
  const name = k && hasMessage("S.runs.check_kind." + k) ? t("S.runs.check_kind." + k) : k.replace(/_/g, " ");
  return id === null || id === undefined || id === "" ? name : name + " " + String(id);
}

// The checks of the scenario, `scenario_checks` `[key, subject, verdict]` and `checks` `[kind, id, verdict]`: what
// was checked, then its verdict (`Check of the way of working W16: passed`).
function checkLines(obj) {
  const checks = []
    .concat(Array.isArray(obj.scenario_checks) ? obj.scenario_checks.map((c) => (Array.isArray(c) ? [c[0], c[1], c[2]] : c)) : [])
    .concat(Array.isArray(obj.checks) ? obj.checks : []);
  return checks.map((c) =>
    Array.isArray(c) ? t("S.runs.trace.check", { what: checkWhat(c[0], c[1]), verdict: String(formatVerdict(c[2])).toLowerCase() }) : itemText(c)
  );
}

// One item of `items` in words, with the events of its blob `trace`, one JSON array per line.
function renderStructuredTrace(item, rawTraceText) {
  const obj = item && typeof item === "object" && !Array.isArray(item) ? item : {};
  const parsedBlob = parseTraceEvents(rawTraceText);
  const reply = traceField("S.runs.trace.reply", parsedBlob.reply);
  // The reply of the model is never judged by the program, whatever the checks above say: the sentence stands
  // under the reply and speaks of it alone.
  if (reply) reply.appendChild(el("p", { class: "muted" }, t("S.runs.trace.not_judged")));
  const rows = [
    traceField("S.runs.trace.opened", obj.way_of_working),
    traceField("S.runs.trace.opened_files", obj.opened_files),
    traceField("S.runs.trace.applied_rules", obj.applied_rules),
    traceField("S.runs.trace.tool_calls", obj.tool_calls),
    traceField("S.runs.trace.wrote", obj.wrote),
    traceField("S.runs.trace.disk_diff", obj.disk_diff),
    traceField("S.runs.trace.verifiers", verifierLines(obj)),
    traceField("S.runs.trace.scenarios", checkLines(obj)),
    traceField("S.runs.trace.events", parsedBlob.events),
    reply
  ].filter(Boolean);
  return el(
    "div",
    {},
    rows.length ? el("div", { class: "trace-grid" }, ...rows) : null,
    renderRawCall(rawTraceText ? { item: obj, trace: rawTraceText } : obj)
  );
}

// The case named by `case` in the run shown, or null.
function shownCase(state, app) {
  const cases = state.selectedRun && Array.isArray(state.selectedRun.cases) ? state.selectedRun.cases : [];
  return (app.params.case && cases.find((c) => c.id === app.params.case)) || null;
}

// The trace blob of a case is read when the case is chosen (`readCaseTrace`, from the handler of the choice or from
// the load of a fragment that names a case) and kept in `state.traces` by its digest, so that choosing it again needs
// no read. The draw only shows what is held: it never starts a read.
export function readCaseTrace(state, app, caseId) {
  const cases = state.selectedRun && Array.isArray(state.selectedRun.cases) ? state.selectedRun.cases : [];
  const found = caseId ? cases.find((c) => c.id === caseId) : null;
  const sha = found && found.trace;
  if (!sha || state.traces.has(sha)) return null;
  state.traces.set(sha, { pending: true });
  return readBlob(state.runId, sha, app).then((answer) => {
    state.traces.set(sha, answer);
    invalidate("runs.trace");
  });
}

function heldTrace(state, sha) {
  if (!sha) return { text: "" };
  const held = state.traces.get(sha);
  return held && !held.pending ? held : null;
}

function renderTraceViewer(state, app) {
  const found = shownCase(state, app);
  if (!found) return null;
  const held = heldTrace(state, found.trace || null);
  if (!held) return el("p", { class: "muted", role: "status" }, t("S.runs.trace.reading"));
  return el(
    "section",
    { class: "trace-viewer", "data-el": "runs-trace-viewer" },
    el("h3", {}, t("S.runs.trace.case", { id: found.id })),
    renderStructuredTrace(found.item || found, held.text || ""),
    held.refusal ? renderRefusalBox(held.refusal, app) : null
  );
}

export function traceRegion(state, app) {
  return region("runs.trace", el("div", { "data-region": "runs.trace" }), () => renderTraceViewer(state, app));
}

// The blob opened from the Record tab: its name, then its text or why it could not be read.
export function renderOpenBlob(state, app) {
  const blob = state.openBlob;
  if (!blob) return null;
  return el(
    "div",
    {},
    el("p", { class: "muted mono" }, blob.name),
    blob.refusal ? renderRefusalBox(blob.refusal, app) : el("pre", { class: "code-preview" }, blob.text || "")
  );
}

export async function openBlob(state, app, runId, name, sha) {
  state.openBlob = Object.assign({ name }, await readBlob(runId, sha, app, { silent: true }));
  invalidate("runs.blob");
}
