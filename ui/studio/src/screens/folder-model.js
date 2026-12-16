// What the screen Folder reads from the envelopes its load holds: the findings of `check`, the things of `find`,
// the packages, the items of Open work, and the title Start gives a folder that is not a BASE yet. No DOM.

import { compareUtf8Bytes, daysBetweenIso } from "../text.js";
import { t } from "../messages.js";

export function findingsByLevel(checkEnv, level) {
  const list = (checkEnv && checkEnv.result && checkEnv.result.findings) || [];
  return list.filter((f) => f && f.level === level);
}

// A folder without its root AGENTS.md is not a BASE yet: the screen is Page 0.
export function isPage0Check(checkEnv) {
  if (!checkEnv || !checkEnv.result || !Array.isArray(checkEnv.result.findings)) return false;
  return checkEnv.result.findings.some(
    (f) => f && f.code === "E232" && (f.where === "AGENTS.md" || String(f.where || "").endsWith("/AGENTS.md"))
  );
}

export function thingsOf(findEnv) {
  if (!findEnv || !findEnv.result) return [];
  return Array.isArray(findEnv.result.hits) ? findEnv.result.hits : [];
}

// Whether the cards of the full list carry the counts of the facts of a thing (find-all.js): `examples` and `used_by`.
/** @param {any} findEnv */
export function countsRead(findEnv) {
  return Boolean(findEnv && findEnv.result && findEnv.result.counted);
}

// The pieces of the address the Folder could not act on once loaded: `lacks=example` where no count was read, so the
// key keeps everything (program 5.5).
/** @param {any} app @returns {string[]} */
export function unreadKeys(app) {
  const state = app.screen === "folder" ? app.screenState : null;
  const listed = Boolean(state && !state.activeView && state.findEnv && state.findEnv.ok);
  return listed && app.params.lacks === "example" && !countsRead(state.findEnv) ? ["lacks=example"] : [];
}

export function packagesOf(state) {
  return (state.packagesEnv && state.packagesEnv.result && state.packagesEnv.result.packages) || [];
}

// The remark `page behind` of `check`: a page that is missing or differs from the page computed from the folder. It
// is no error and blocks nothing. A page the program can write again (`missing`, `differs`) is shown with its repair;
// a page of a mounted package (`published missing`, `published differs`) only its publisher repairs.
const PAGE_BEHIND = "page behind";

function isPageToWrite(r) {
  return Boolean(r) && r.kind === PAGE_BEHIND && (r.argument === "missing" || r.argument === "differs");
}

function remarksOf(checkEnv) {
  return (checkEnv && checkEnv.result && checkEnv.result.remarkList) || [];
}

// The pages the next write of the pages refreshes, from the remarks of `check`.
export function pagesToWriteOf(checkEnv) {
  return remarksOf(checkEnv).filter(isPageToWrite);
}

// A remark of `check` on a harness settings file (program 2.11): one per setting that lets something happen without
// the person's yes, its argument `agreed` or `not agreed`. Waiting for your yes shows those not agreed, and the
// Folder keeps a standing line for each agreed one, never folded away: what was given up stays in sight.
const SETTING = "harness setting";

/** The remarks on settings of one state, `agreed` or `not agreed`: `{file, sentence}`. @param {any} checkEnv @param {string} state */
export function settingsOf(checkEnv, state) {
  return remarksOf(checkEnv)
    .filter((/** @type {any} */ r) => r.kind === SETTING && r.argument === state)
    .map((/** @type {any} */ r) => ({ type: /** @type {const} */ ("setting"), file: String(r.address || ""), sentence: r.message }));
}

// A record made under a text that changed since waits for a person to renew it or keep it as history: What needs
// attention shows it under `Waiting for your yes`, and Worth a look leaves it out.
const STALE_RECORD = "N401";

// The notices of `check`, then its remarks in the rank `check` gives them, but for the pages to write and the stale
// records, which What needs attention shows.
export function lookItemsOf(checkEnv) {
  const notices = findingsByLevel(checkEnv, "notice").filter((/** @type {any} */ f) => f.code !== STALE_RECORD);
  const remarks = remarksOf(checkEnv).filter((r) => !isPageToWrite(r) && r.kind !== SETTING);
  return notices.map((f) => ({ type: "notice", finding: f })).concat(remarks.map((r) => ({ type: "remark", remark: r })));
}

// The files of `.proposed/` that wait as this person's proposal, from the member `proposals` of `check`: one call per
// form, the line `proposal-waiting` carrying only the first. A text as `--put <path>=<file>`, which the page opens;
// each file of edit lines as `--edits <file>`, which only the command line reads.
/** @param {any} checkEnv @returns {Array<{ type: "proposal", path: string, file: string } | { type: "edits", file: string }>} */
function waitingProposalsOf(checkEnv) {
  const calls = checkEnv && checkEnv.result && Array.isArray(checkEnv.result.proposals) ? checkEnv.result.proposals : [];
  /** @type {Array<{ type: "proposal", path: string, file: string } | { type: "edits", file: string }>} */
  const out = [];
  for (const words of calls) {
    const call = Array.isArray(words) ? words.map(String) : [];
    for (let i = 1; i + 1 < call.length; i += 2) {
      const value = call[i + 1];
      const eq = value.indexOf("=");
      if (call[i] === "--put" && eq > 0) out.push({ type: "proposal", path: value.slice(0, eq), file: value.slice(eq + 1) });
      else if (call[i] === "--edits") out.push({ type: "edits", file: value });
    }
  }
  return out;
}

// The state line `not-yet-agreed` of `check` (Part 1, I.4.2 row 10): the number of files that differ from their
// agreed bytes, harness files included, and the first three of them; null when every file is agreed.
/** @param {any} checkEnv @returns {{ type: "not-agreed", n: number, paths: string } | null} */
function notYetAgreedOf(checkEnv) {
  const line = ((checkEnv && checkEnv.head) || []).find((/** @type {any} */ h) => h && h.id === "not-yet-agreed");
  const args = line && Array.isArray(line.arguments) ? line.arguments : [];
  const n = Number(args[0]);
  return Number.isInteger(n) && n > 0 ? { type: "not-agreed", n, paths: String(args[1] || "") } : null;
}

// What waits for a yes, from the one `check` the Folder makes: the proposals of this person, the files not yet
// agreed, and the records made under a text that changed since, in that order.
/** @param {any} checkEnv */
export function waitingOf(checkEnv) {
  const notAgreed = notYetAgreedOf(checkEnv);
  const records = findingsByLevel(checkEnv, "notice")
    .filter((/** @type {any} */ f) => f.code === STALE_RECORD && f.where)
    .map((/** @type {any} */ f) => ({ type: /** @type {const} */ ("record"), address: String(f.where), finding: f }));
  return [...waitingProposalsOf(checkEnv), ...(notAgreed ? [notAgreed] : []), ...settingsOf(checkEnv, "not agreed"), ...records];
}

// The name of the folder, never a path: the last segment of the name of the root.
// The name of the folder for Page 0: the last segment of the root as the server names it, else a fallback word.
export function page0TitleName(rootName) {
  const raw = rootName || "";
  const segs = String(raw).replace(/\\/g, "/").split("/").filter(Boolean);
  return segs[segs.length - 1] || t("S.start.title_fallback");
}

// The title Start writes: what the person typed, else the name of the folder.
export function startTitleOf(state, rootName) {
  const fallback = page0TitleName(rootName);
  return (state.startTitle !== null && state.startTitle !== undefined ? state.startTitle : fallback).trim() || fallback;
}

function ageOf(item) {
  return item.age === null || item.age === undefined || Number.isNaN(item.age) ? -Infinity : item.age;
}

// Open work: the `due` rows of `check` with `on`, and the open items of `feedback/` with their `reported` date
// from the `meta` relation. The age is in days to the date asked; the oldest first, an item without a date last.
export function buildOpenWorkItems(state) {
  const items = [];
  const asOf = state.asOfDate;
  const dueList = (state.checkEnv && state.checkEnv.result && state.checkEnv.result.dueList) || [];
  for (const row of dueList) {
    items.push({ type: "due", address: row.address, date: row.date, words: row.words || "", age: daysBetweenIso(row.date, asOf) });
  }
  const reported = new Map();
  for (const m of state.metaRows || []) {
    if (m && m.key === "reported" && typeof m.value === "string") reported.set(m.address, m.value.trim().slice(0, 10));
  }
  for (const hit of thingsOf(state.feedbackEnv)) {
    if (!hit || hit.kind === "part") continue;
    const day = reported.get(hit.address) || "";
    const age = /^\d{4}-\d{2}-\d{2}$/.test(day) ? daysBetweenIso(day, asOf) : null;
    items.push({ type: "feedback", address: hit.address, text: hit.description || hit.summary || "", age });
  }
  items.sort((x, y) => {
    const ax = ageOf(x);
    const ay = ageOf(y);
    if (ax !== ay) return ay - ax;
    return compareUtf8Bytes(String(x.address || ""), String(y.address || ""));
  });
  return items;
}

// The next date after the one asked, from the `due` column of `found`.
export function nextDueOf(things, asOf) {
  let best = null;
  for (const th of things) {
    const d = typeof th.due === "string" ? th.due.slice(0, 10) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d <= asOf) continue;
    if (!best || d < best.date || (d === best.date && compareUtf8Bytes(th.address, best.address) < 0)) best = { date: d, address: th.address };
  }
  return best;
}

// What the zone `What this folder knows how to do` shows: a way of working, followed only or not.
export function isWay(x) {
  return x.kind === "way of working";
}
