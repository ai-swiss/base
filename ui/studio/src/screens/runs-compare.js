// Compare with on Runs: what the ways of working of two runs need, read with `at`, against the files the cases of
// the run chosen opened. The reads are apart from the computation, which is a pure function of what they gave.

import { asFailure } from "../failures.js";
import { callTool } from "../rpc.js";

// The ways of working the cases of two runs followed, each once.
function waysOfCases(runs) {
  const ways = new Set();
  for (const r of runs) {
    for (const c of Array.isArray(r.cases) ? r.cases : []) {
      const w = c.item && c.item.way_of_working;
      if (typeof w === "string" && w) ways.add(w);
    }
  }
  return [...ways];
}

// What each way of working needs, read with `at` together: `{ needByWay, unread }`, where a way whose read was
// refused or failed is left out of `needByWay` and listed in `unread` with its refusal, never read as "needs nothing".
async function readWayNeeds(ways, app) {
  const answers = await Promise.all(
    ways.map(async (way) => {
      try {
        return { way, res: await callTool("at", { address: way }, app.rpcCtx(), { silent: true, ignoreDigestDrift: true }) };
      } catch (err) {
        return { way, failure: err };
      }
    })
  );
  const needByWay = new Map();
  const unread = [];
  for (const { way, res, failure } of answers) {
    const env = res && res.envelope;
    if (failure) unread.push({ way, refusal: { failure: asFailure(failure) } });
    else if (res.notInExport || !env) unread.push({ way, refusal: { uiKey: "S.chrome.not_in_export" } });
    else if (!env.ok || !env.result) unread.push({ way, refusal: env.refusal || { uiKey: "S.refusal.other" } });
    else needByWay.set(way, new Set((Array.isArray(env.result.texts) ? env.result.texts : []).map((x) => x.address).filter(Boolean)));
  }
  return { needByWay, unread };
}

// For the cases of a run whose way of working was read: the files it needs that the case did not open, and the
// files the case opened that it does not need. A pure computation of what the reads gave.
export function compareNeedsOf(run, needByWay) {
  const neededNotOpened = new Set();
  const openedNotNeeded = new Set();
  for (const c of Array.isArray(run.cases) ? run.cases : []) {
    const it = c.item;
    if (!it || !it.way_of_working || !needByWay.has(it.way_of_working)) continue;
    const needSet = needByWay.get(it.way_of_working);
    const opened = new Set(Array.isArray(it.opened_files) ? it.opened_files : []);
    for (const n of needSet) if (!opened.has(n)) neededNotOpened.add(n);
    for (const o of opened) if (!needSet.has(o)) openedNotNeeded.add(o);
  }
  return { neededNotOpened: [...neededNotOpened].sort(), openedNotNeeded: [...openedNotNeeded].sort() };
}

// Two runs of the folder as it is now: what compareNeedsOf says of the run chosen, and `unread`, the ways of working
// that could not be read and are left out. Null when either run is of another version.
export async function loadCompareNeeds(state, app) {
  const current = app.latestCheck && app.latestCheck.result && app.latestCheck.result.semantic_tree_hash;
  if (!current || state.selectedRun.semantic_tree_hash !== current || state.compareRun.semantic_tree_hash !== current) return null;
  const { needByWay, unread } = await readWayNeeds(waysOfCases([state.selectedRun, state.compareRun]), app);
  return Object.assign(compareNeedsOf(state.selectedRun, needByWay), { unread });
}
