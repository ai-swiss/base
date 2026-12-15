// The parts of test/e2e/run.mjs that need no browser, apart so that test/e2e/selftest.mjs can hold them: the list of
// journeys held against the folder that holds them, the end of a journey (every close tried, a journey that ran out
// of time awaited), and the faults of the top bar that a screen of the sweep keeps.

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// The modules of test/e2e/journeys/ that hold no journey: the list itself and what the journeys share.
export const JOURNEY_HELPERS = ['index.mjs', 'flow.mjs'];

/**
 * @typedef {{ id: string, run: Function }} Journey
 */

/** @param {unknown} v @returns {v is Journey} */
const isJourney = (v) => typeof v === 'object' && v !== null && typeof (/** @type {Journey} */ (v).id) === 'string' && typeof (/** @type {Journey} */ (v).run) === 'function';

// The faults of the list of journeys, one sentence each: a module of `dir` that holds a journey the list leaves out,
// a module that holds no journey and is not a helper, and an id that two journeys share or two states share. A
// journey and a state may share an id (try, page0, rich): --only then plays both, the journey and the screens of the
// state. An empty list is a list that plays every journey of the folder once.
/**
 * @param {string} dir
 * @param {Journey[]} listed
 * @param {{ helpers?: string[], stateIds?: string[] }} [options]
 */
export async function journeyListFaults(dir, listed, { helpers = JOURNEY_HELPERS, stateIds = [] } = {}) {
  const faults = [];
  // A journey is listed when the list holds it or a copy of it: journeys/index.mjs lists each with its axes added
  // (`{ ...j, axes }`), a new object that keeps the journey's own `run`.
  const inList = new Set(listed.map((j) => j.run));
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.mjs') && !helpers.includes(name)).sort()) {
    const exported = Object.entries(await import(pathToFileURL(join(dir, file)).href)).filter(([, v]) => isJourney(v));
    if (exported.length === 0) faults.push(`journeys/${file} holds no journey and is not a helper (${helpers.join(', ')}): list it as a helper in test/e2e/lib/runner.mjs or take it out`);
    const left = exported.filter(([, j]) => !inList.has(j.run));
    faults.push(...left.map(([name, j]) => `journeys/${file} exports the journey ${j.id} (${name}), which journeys/index.mjs does not list`));
  }
  faults.push(...sharedIds('journeys', listed.map((j) => j.id)), ...sharedIds('states', stateIds));
  return faults;
}

// A sentence for each id that more than one of `ids` holds.
/** @param {string} what @param {string[]} ids */
function sharedIds(what, ids) {
  /** @type {Map<string, number>} */
  const seen = new Map();
  for (const id of ids) seen.set(id, (seen.get(id) || 0) + 1);
  return [...seen].filter(([, n]) => n > 1).map(([id, n]) => `the id ${id} names ${n} ${what}, where --only and the log need one`);
}

// Runs every close in turn, whatever the ones before did, and returns a sentence for each that failed.
/** @param {Array<[string, () => Promise<unknown>]>} closers */
export async function closeAll(closers) {
  const faults = [];
  for (const [what, close] of closers) {
    try {
      await close();
    } catch (err) {
      faults.push(`${what} did not close: ${String(err && /** @type {Error} */ (err).message || err).split('\n')[0]}`);
    }
  }
  return faults;
}

// Whether `promise` settles within `ms`, either way.
/** @param {Promise<unknown>} promise @param {number} ms */
export function settlesWithin(promise, ms) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  return Promise.race([
    promise.then(() => true, () => true),
    new Promise((done) => { timer = setTimeout(() => done(false), ms); }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * @typedef {{ kind: 'outside' | 'overflow' | 'cut' | 'over', part: string, other?: string }} BarFault
 */

// The faults of the top bar a screen of the sweep keeps. `meeting` lists the pairs of parts whose boxes meet in both
// directions: J17 reads the bar as one row, where a part stands over the next when they meet across; a screen of the
// sweep may hold its tabs in a row of their own, so two parts stand over one another only where they meet. Under
// 640 px `inLine` holds the names of the row of tabs, which scrolls sideways: what it holds past its edges is no
// fault there.
/**
 * @param {BarFault[]} faults
 * @param {{ meeting: Array<[string, string]>, inLine?: Set<string> | null }} where
 */
export function keepBarFaults(faults, { meeting, inLine = null }) {
  return faults.filter((f) => {
    if (f.kind === 'over') return meeting.some(([a, b]) => a === f.part && b === f.other);
    if (!inLine) return true;
    return !(inLine.has(f.part) && (f.kind !== 'cut' || inLine.has(/** @type {string} */ (f.other))));
  });
}
