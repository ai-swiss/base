// The steps of the gate, read from .github/workflows/ci.yml: each step of the jobs that a push to main runs on the
// gate's kind of system, in the order of the file, played or left with its reason. scripts/gate.mjs plays them,
// test/verify-docs.mjs holds the table of DEVELOPING.md to them and test/cases/ci-github-files.mjs holds this reading
// to ci.yml, so that the gate a person runs and the one CI runs are one list. A key or a condition this reader does not
// know throws: a step is never played otherwise than GitHub would play it, and never left out unseen.

import { parse } from 'yaml';

/** The jobs the gate plays, in this order. */
export const GATE_JOBS = ['verify', 'rules'];

/** The other jobs of ci.yml, each with why the gate leaves it. */
export const LEFT_JOBS = new Map([
  ['windows', 'runs test:core and test:conformance on Windows, a system the gate does not run on'],
  ['dco', 'reads the Signed-off-by trailers of pushed commits, which the commit pushed to main adds'],
]);

/** The steps that install the runner's tools, by name: the gate finds them installed (DEVELOPING.md, Prerequisites). */
export const SETUP_STEPS = new Set([
  'Test tools pinned by the lock file (playwright-core, axe-core)',
  'Headless Chromium for the browser suite',
  'REUSE tool for the licence check of test:docs',
  'Rule tools pinned by the lock file',
  'Rule tools that npm does not install (versions in rules/tools.json)',
]);

/** The one condition a step of these jobs carries: false on a push to main, the event the gate plays. */
const PULL_REQUEST_ONLY = "github.event_name == 'pull_request'";
/** The keys of a step the gate plays, beside `if`, which it evaluates. */
const PLAYED_KEYS = new Set(['name', 'run', 'shell', 'env', 'timeout-minutes']);
/** The keys of a job of the gate. */
const JOB_KEYS = new Set(['name', 'timeout-minutes', 'strategy', 'runs-on', 'steps']);

/**
 * @typedef {{ job: string, name: string, play: true, run: string, shell: 'bash' | null, env: Record<string, string>,
 *   timeoutMinutes: number, long: boolean }} PlayedStep
 * @typedef {{ job: string, name: string, play: false, why: string }} LeftStep
 * @typedef {PlayedStep | LeftStep} GateStep
 */

/**
 * Every step of the jobs of the gate, in the order of ci.yml. Throws, naming the job and the step, on a job or a step
 * the gate could not play as GitHub plays it, and on a job of ci.yml that is neither played nor left.
 * @param {string} text the workflow file
 * @returns {GateStep[]}
 */
export function gateSteps(text) {
  const jobs = parse(text)?.jobs;
  if (!jobs || typeof jobs !== 'object') throw new Error('ci.yml: no jobs');
  const unknown = Object.keys(jobs).filter((id) => !GATE_JOBS.includes(id) && !LEFT_JOBS.has(id));
  if (unknown.length > 0) throw new Error(`ci.yml: the jobs ${unknown.join(', ')} are neither played by the gate nor left by it (GATE_JOBS, LEFT_JOBS of scripts/lib/gate-steps.mjs)`);
  const gone = [...GATE_JOBS, ...LEFT_JOBS.keys()].filter((id) => !(id in jobs));
  if (gone.length > 0) throw new Error(`ci.yml has no job ${gone.join(', ')}, which scripts/lib/gate-steps.mjs names`);
  return GATE_JOBS.flatMap((id) => stepsOfJob(id, jobs[id]));
}

/** @param {string} id @param {any} job @returns {GateStep[]} */
function stepsOfJob(id, job) {
  const odd = Object.keys(job).filter((k) => !JOB_KEYS.has(k));
  if (odd.length > 0) throw new Error(`ci.yml, job ${id}: the gate does not know the keys ${odd.join(', ')}`);
  if (!Number.isInteger(job['timeout-minutes'])) throw new Error(`ci.yml, job ${id}: no timeout-minutes`);
  if (!Array.isArray(job.steps)) throw new Error(`ci.yml, job ${id}: no steps`);
  return job.steps.map((/** @type {any} */ s, /** @type {number} */ i) => stepOf(id, s, i, job['timeout-minutes']));
}

/** @param {string} job @param {any} s @param {number} i @param {number} jobMinutes @returns {GateStep} */
function stepOf(job, s, i, jobMinutes) {
  if (typeof s.uses === 'string') return { job, name: s.name ?? `uses ${s.uses.split('@')[0]}`, play: false, why: 'an action of the runner' };
  const where = `ci.yml, job ${job}, step ${i + 1}`;
  if (typeof s.name !== 'string' || typeof s.run !== 'string') throw new Error(`${where}: a step with neither uses nor a name and a run`);
  if (SETUP_STEPS.has(s.name)) return { job, name: s.name, play: false, why: 'installs a tool of the runner' };
  if (s.if !== undefined) {
    if (s.if !== PULL_REQUEST_ONLY) throw new Error(`${where} (${s.name}): the gate does not know the condition ${s.if}`);
    return { job, name: s.name, play: false, why: 'runs on a pull request only' };
  }
  const fault = playFault(s);
  if (fault !== null) throw new Error(`${where} (${s.name}): ${fault}`);
  const own = s['timeout-minutes'];
  return { job, name: s.name, play: true, run: s.run, shell: s.shell === 'bash' ? 'bash' : null, env: s.env ?? {}, timeoutMinutes: own ?? jobMinutes, long: own !== undefined };
}

/** Why the gate could not play a step as GitHub plays it, or null. @param {any} s @returns {string | null} */
function playFault(s) {
  const odd = Object.keys(s).filter((k) => !PLAYED_KEYS.has(k));
  if (odd.length > 0) return `the gate does not know the keys ${odd.join(', ')}`;
  if (s.shell !== undefined && s.shell !== 'bash') return `the gate plays bash only, not ${s.shell}`;
  const expression = Object.entries(s.env ?? {}).find(([, v]) => typeof v !== 'string' || v.includes('${{'));
  if (expression) return `env ${expression[0]} is no plain text`;
  if (s['timeout-minutes'] !== undefined && !Number.isInteger(s['timeout-minutes'])) return 'timeout-minutes is no whole number';
  return null;
}
