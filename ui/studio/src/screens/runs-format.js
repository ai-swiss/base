// A run in words: its moment in the local time, its counts, its duration and the verdict of a case. No DOM but
// the <time> element of a moment.

import { el, formatCellValue } from "../dom.js";
import { compareUtf8Bytes } from "../text.js";
import { t, localMoment } from "../messages.js";

// A moment of `started_at` (UTC in the file) in the local time and the language of the page.
export function localWhen(iso, seconds) {
  if (typeof iso !== "string" || !iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return localMoment(d, { dateStyle: "medium", timeStyle: seconds ? "medium" : "short" });
  } catch (_) {
    // A language the browser cannot format falls back to its own form of the moment.
    return d.toLocaleString();
  }
}

// The same moment as a <time> element, which the style keeps on one line.
export function whenNode(iso, seconds) {
  return el("time", { datetime: iso }, localWhen(iso, seconds));
}

// Whether two runs of a list start in the same minute: their moments then show their seconds, so that no two
// rows, and no two choices of `Compare with`, read the same.
export function sameMinute(runs) {
  const seen = new Set();
  for (const r of runs) {
    if (typeof r.started_at !== "string") continue;
    const minute = r.started_at.slice(0, 16);
    if (seen.has(minute)) return true;
    seen.add(minute);
  }
  return false;
}

// A run offered by `Compare with`: its moment, its module, then its counts where they are known; never `-`.
export function runChoiceLabel(r, seconds) {
  const parts = [r.started_at ? localWhen(r.started_at, seconds) : String(r.id || "")];
  if (r.module_id) parts.push(String(r.module_id));
  if (getRunCounts(r)) parts.push(formatRunHold(r));
  return parts.join(" · ");
}

export function formatDuration(ms) {
  if (typeof ms !== "number" || Number.isNaN(ms)) return "-";
  if (ms < 1000) return t("S.runs.time_ms", { n: Math.round(ms) });
  return t("S.runs.time_s", { n: (ms / 1000).toFixed(1) });
}

export function getRunBps(r) {
  if (!r) return null;
  if (typeof r.pass_at_1_bps === "number" && !Number.isNaN(r.pass_at_1_bps)) return r.pass_at_1_bps;
  if (r.summary && typeof r.summary.pass_at_1_bps === "number" && !Number.isNaN(r.summary.pass_at_1_bps)) {
    return r.summary.pass_at_1_bps;
  }
  return null;
}

// The counts of a run, read as the store writes them on the line of the index and in the summary of run.json:
// trial 1 of what was played, `hold` of `hold + lack`; for a run that played nothing, its tool examples, `passed`
// of `passed + failed`. A line of the index that holds none of these counts shows `-`: the page derives no count
// from the number of trials, and from a rate only in `formatRunAllK`, where it says why the count is exact.
function countOf(v) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

export function getRunCounts(r) {
  if (!r) return null;
  const s = r.summary && typeof r.summary === "object" ? r.summary : r;
  const hold = countOf(s.hold);
  const lack = countOf(s.lack);
  if (hold !== null && lack !== null && hold + lack > 0) return { passed: hold, total: hold + lack };
  const passed = countOf(s.passed);
  const failed = countOf(s.failed);
  if (passed !== null && failed !== null && passed + failed > 0) return { passed, total: passed + failed };
  return null;
}

export function trialsOf(r) {
  return countOf(r && (r.trials ?? (r.summary && r.summary.trials)));
}

// `In all {k} trials`: of the things played, those that held in every trial, from `pass_all_k_bps` and the counts
// of trial 1. `-` for a run of one trial, or when the line keeps no count.
//
// The one count the page derives from a rate: the store keeps `pass_all_k_bps` and no count of its own. A rate in
// basis points rounds to the nearest 1/10000, so `bps * total / 10000` is off by less than half a case, and rounds to
// the exact count, while the total stays under 10000; past that the cell says `-` rather than a count that may be
// wrong by one.
export const ALL_K_EXACT_BELOW = 10000;

export function formatRunAllK(r) {
  const trials = trialsOf(r);
  if (trials === null || trials <= 1) return "-";
  const s = r.summary && typeof r.summary === "object" ? r.summary : r;
  const hold = countOf(s.hold);
  const lack = countOf(s.lack);
  const bps = countOf(s.pass_all_k_bps ?? r.pass_all_k_bps);
  if (hold === null || lack === null || hold + lack === 0 || bps === null) return "-";
  const total = hold + lack;
  if (total >= ALL_K_EXACT_BELOW) return "-";
  return t("S.runs.ratio", { a: Math.round((bps * total) / 10000), b: total });
}

// Counts, never a rate with a per cent sign.
export function formatRunHold(r) {
  const counts = getRunCounts(r);
  return counts ? t("S.runs.ratio", { a: counts.passed, b: counts.total }) : "-";
}

// What the counts of a run count: the cases a model played (the run has a pass rate), else the finding examples the
// finding module found (`hold` and `lack` with no play), else the tool examples that passed. Null with no count.
export function runCountKind(r) {
  if (!getRunCounts(r)) return null;
  const s = r.summary && typeof r.summary === "object" ? r.summary : r;
  const hold = countOf(s.hold);
  const lack = countOf(s.lack);
  if (hold !== null && lack !== null && hold + lack > 0) return getRunBps(r) !== null ? "played" : "found";
  return "passed";
}

// The counts of a run with what they count, for the list and the record (`3 of 4 finding examples found`); `-`
// with no count. The trend says what its bars count in its title and keeps formatRunHold.
export function formatRunCounted(r) {
  const kind = runCountKind(r);
  if (!kind) return "-";
  const counts = getRunCounts(r);
  return t("S.runs.count." + kind, { n: counts.passed, b: counts.total });
}

// Runs of one list that started in the same second, numbered from the oldest: a map of run id to its number, for the
// runs that share their second with another. The moment alone would read the same for them.
export function sameSecondOrder(runs) {
  const groups = new Map();
  for (const r of runs) {
    if (typeof r.started_at !== "string" || r.started_at.length < 19) continue;
    const second = r.started_at.slice(0, 19);
    if (!groups.has(second)) groups.set(second, []);
    groups.get(second).push(r);
  }
  const order = new Map();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => compareUtf8Bytes(String(a.started_at) + String(a.id || ""), String(b.started_at) + String(b.id || "")));
    group.forEach((r, i) => order.set(r.id, i + 1));
  }
  return order;
}

// The two counts of a run alone (`1/1`), for a bar of the trend on a narrow screen; the same counts as formatRunHold.
export function formatRunHoldShort(r) {
  const counts = getRunCounts(r);
  return counts ? counts.passed + "/" + counts.total : "-";
}

export function formatVerdict(v) {
  if (v === "holds") return t("S.runs.verdict.holds");
  if (v === "lacks") return t("S.runs.verdict.lacks");
  if (v === "not judged") return t("S.runs.verdict.not_judged");
  return formatCellValue(v);
}

// The count of a kind of example and the counts that are not zero, in one sentence: a zero is not said, because the
// sentence lists what happened and the head count already gives the whole.
export function partsSentence(headKey, n, parts) {
  const said = parts.filter(([, c]) => c > 0).map(([k, c]) => t(k, { n: c }));
  const list = said.length <= 1 ? said.join("") : t("S.try.test.part.and", { a: said.slice(0, -1).join(", "), b: said[said.length - 1] });
  return t(headKey, { n, parts: list });
}

// The examples a run counted without a model: its tool examples and its finding examples, those not run included,
// each said by the sentence of Try. Empty for a run whose summary keeps no such count.
export function runExampleCounts(run) {
  const s = run && run.summary && typeof run.summary === "object" ? run.summary : {};
  const out = [];
  const tools = countOf(s.tool_examples);
  if (tools !== null && tools > 0) {
    const passed = countOf(s.passed) || 0;
    const failed = countOf(s.failed) || 0;
    out.push({ key: "S.try.test.list.tools", text: partsSentence("S.try.test.tools_summary", tools, [["S.try.test.part.passed", passed], ["S.try.test.part.failed", failed], ["S.try.test.part.not_executed", Math.max(0, tools - passed - failed)]]) });
  }
  const finding = countOf(s.finding_examples);
  if (finding !== null && finding > 0) {
    const hold = countOf(s.hold) || 0;
    const lack = countOf(s.lack) || 0;
    out.push({ key: "S.try.test.list.finding", text: partsSentence("S.try.test.finding_summary", finding, [["S.try.test.part.hold", hold], ["S.try.test.part.lack", lack], ["S.try.test.part.not_executed", Math.max(0, finding - hold - lack)]]) });
  }
  return out;
}
