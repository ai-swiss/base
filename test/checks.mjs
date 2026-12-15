#!/usr/bin/env node
// One runner for every check of BASE: `npm run checks -- <selection>`.
//
//   node test/checks.mjs [--mechanism <id>]... [--persona <id>]... [--stage <id>]... [--door <id>]... [--surface <id>]...
//     [--language <id>]... [--kind <id>]... [--id <check>]... [--holds <statement>]... [--requires <need>]... [--list]
//     [--failed] [--out <runs-dir>] [--readings [--from <records>]]
//
// It selects from the index data/checks.json (scripts/build-checks.mjs): the values of one axis add up, the axes
// narrow each other, and with no axis every check is selected but the conversations, which wait for a live model and
// are selected only when --kind conversation or --id names them. --holds C05 selects the checks that hold that statement of
// data/statements.tsv. --requires network keeps the checks that need what it names (none, browser, network, model,
// privileged: test/checks/axes.json); the gate plays none and browser, the watch (.github/workflows/watch.yml) network
// and privileged. The checks are then handed to the runner of their kind with that runner's own selection
// (run-conformance --clause, needs, promises, probes and test/simulations.mjs --only, simulations/run.mjs --id,
// test/e2e/run.mjs --only; a file of test/ played alone), one child per runner, and each check gets its verdict from
// the line its runner prints for it, or a file from its exit.
//
// Nothing is skipped silently. An unknown value or check id, an empty selection, or an index that is not the build of
// its sources ends the run with exit 2 and a sentence. A check whose runner cannot run here (no browser for the
// journeys) fails, with the command to run it where it can. A case that today's program does not pass is KNOWN, with
// its finding, and fails the run only if it holds (its mark is then to be taken off). A conversation is PENDING, with
// what it waits for and its last reading: counted apart, never played here, never a pass. --list names the scenes of
// each conversation, the checks that grade them and its last reading. `--kind conversation --readings --from <records>`
// reads a folder of graded records that a harness outside the repository made (simulations/scenes/readings.mjs) and
// appends one reading per conversation check and environment, and per kernel, to data/readings.tsv; a record that
// does not name the digests of the program and of the kernel it played refuses the whole folder, exit 2. With --out, every check played writes one entry of a
// base.run-store.v1 store, which the Runs screen of Studio reads; --failed plays again the checks whose latest entry
// there failed. With --readings, each check played that needs a network, a model or a privileged machine appends one
// reading to data/readings.tsv (test/lib/watch.mjs), on the digest of the program the tree builds, and a verdict that
// differs from the last reading of the same check in the same environment is an ALARM, which fails the run. A check
// that could not decide (its runner says it cannot run here with exit 2, or it was stopped before it ended) fails the
// run and is read as void, never as a failed measure.
//
// Exit 0: every check selected passed or failed as known. Exit 1: one failed, or an alarm. Exit 2: the call is refused.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { isStartedScript } from '../scripts/lib/entry.mjs';
import { RefusalError } from '../src/core/envelope.mjs';
import { gitRevision, keepRun, makeRunId, openStore, summaryOf, writeBlob } from '../scripts/bench/run-store.mjs';
import { indexLineOf, opRuns } from '../src/core/run-store.mjs';
import { describeProblems, indexChecks, loadInputs, renderIndex } from '../scripts/build-checks.mjs';
import { browsersPath, homeGuard, startingHome } from '../scripts/lib/private-home.mjs';
import { REPO_ROOT } from './lib/harness.mjs';
import { appendReadings, subjectOf } from './lib/watch.mjs';
import { READINGS_FILE, readReadings } from '../scripts/build-readings.mjs';
import { RecordsRefusal, readingsFrom } from '../simulations/scenes/readings.mjs';
import { readLibrary } from '../simulations/scenes/library.mjs';

const AXES = ['mechanism', 'persona', 'stage', 'door', 'surface', 'language', 'kind'];
const USAGE = 'Usage: node test/checks.mjs [--mechanism <id>]... [--persona <id>]... [--stage <id>]... [--door <id>]... [--surface <id>]... [--language <id>]... [--kind <id>]... [--id <check>]... [--holds <statement>]... [--requires <need>]... [--list] [--failed] [--out <runs-dir>] [--readings [--from <records>]]';
// The options that take a value, each to the list it fills, and those that take none.
const LISTS = { id: 'ids', holds: 'holds', requires: 'requires' };
const FLAGS = ['list', 'failed', 'readings'];
// The options that take one value, given once.
const SINGLES = ['out', 'from'];
const KINDS = ['vector', 'case', 'model', 'journey', 'state', 'conversation'];
// The longest a runner may take: the browser suite plays its journeys and its sweep in about 15 minutes at most.
const RUNNER_MS = 1200000;
// The suites whose cases are checks by their id, played together by --only.
const ID_SUITES = ['test/needs.mjs', 'test/promises.mjs', 'test/probes.mjs', 'test/simulations.mjs'];

/**
 * @typedef {{ verdict: string, ms: number, detail: string, undecided?: true }} Verdict
 * @typedef {{ id: string, title: string, kind: string, run: string[] | null, holds: string[], axes: Record<string, string[]>,
 *   requires: string, exhaustive?: boolean, known_failure?: string, verdict?: string, waits_for?: string, clause?: string, state?: string, source: string,
 *   scenes?: string[], graded_by?: string[], reading?: Record<string, string> | null }} Check
 * @typedef {{ shown: string, status: number | null, out: string, fault: string | null, undecided?: true }} Child
 */

/** @param {string} sentence @returns {never} */
function refuse(sentence) {
  console.error(`test/checks.mjs: ${sentence}`);
  process.exit(2);
}

/** The list of `opts` that the option `name` fills, or undefined. @param {any} opts @param {string} name @returns {string[] | undefined} */
const listOf = (opts, name) => (AXES.includes(name) ? opts.axes[name] : opts[/** @type {Record<string, string>} */ (LISTS)[name]]);

/** Whether a call that names --from reads the records of a measure: --readings of the conversations, nothing played. @param {{ readings: boolean, axes: Record<string, string[]>, list: boolean, failed: boolean, out: string | null }} opts */
const readsRecords = (opts) => opts.readings && opts.axes.kind.join() === 'conversation' && !opts.list && !opts.failed && !opts.out;

/** @param {string[]} argv */
export function parseArgs(argv) {
  const opts = { axes: Object.fromEntries(AXES.map((a) => [a, /** @type {string[]} */ ([])])), ids: /** @type {string[]} */ ([]), holds: /** @type {string[]} */ ([]), requires: /** @type {string[]} */ ([]), list: false, failed: false, readings: false, out: /** @type {string | null} */ (null), from: /** @type {string | null} */ (null) };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const name = a.startsWith('--') ? a.slice(2) : '';
    const list = listOf(opts, name);
    const value = argv[i + 1];
    const single = /** @type {'out' | 'from' | undefined} */ (SINGLES.find((x) => x === name));
    if ((list || single) && (value === undefined || value.startsWith('--'))) refuse(`${a} needs a value. ${USAGE}`);
    if (list) list.push(...argv[++i].split(','));
    else if (single && opts[single] === null) opts[single] = argv[++i];
    else if (FLAGS.includes(name) && !opts[/** @type {'list' | 'failed' | 'readings'} */ (name)]) opts[/** @type {'list' | 'failed' | 'readings'} */ (name)] = true;
    else refuse(`the argument ${a} is not read here, or is given twice. ${USAGE}`);
  }
  const refusal = optionsRefusal(opts);
  if (refusal) refuse(refusal);
  return opts;
}

/** Why options that each stand are refused together, or null. @param {Parameters<typeof readsRecords>[0] & { from: string | null }} opts */
function optionsRefusal(opts) {
  if (opts.failed && !opts.out) return '--failed reads the store of a previous run: give it with --out <runs-dir>.';
  if (opts.from !== null && !readsRecords(opts)) return '--from <records> reads the graded records of a conversation measure: it goes with --kind conversation --readings alone, and a selection of conversation checks.';
  return null;
}

/** The index, built again from its sources and held to data/checks.json, which must be its build. */
async function loadIndex() {
  const index = indexChecks(await loadInputs(REPO_ROOT));
  if (index.problems.length > 0) refuse(`the checks or the statements have problems; run node scripts/build-checks.mjs and correct them:\n${describeProblems(index.problems)}`);
  const file = join(REPO_ROOT, 'data/checks.json');
  if (!existsSync(file) || readFileSync(file, 'utf8') !== renderIndex(index)) refuse('data/checks.json is not the build of its sources: run node scripts/build-checks.mjs (or npm run build), then this command again.');
  return index;
}

/**
 * @typedef {{ axes: Record<string, string[]>, ids: string[], holds?: string[], requires?: string[] }} Selection
 * @typedef {{ checks: Check[], values: Record<string, string[]> }} Indexed
 */
/** A refusal for values no axis, id, statement or need of the index knows, or null. @param {Indexed} index @param {Required<Selection>} selection */
function unknownOf(index, { axes, ids, holds, requires }) {
  const needs = requires.filter((v) => !index.values.requires.includes(v));
  if (needs.length > 0) return `--requires ${needs.join(', ')} names no need; test/checks/axes.json gives ${index.values.requires.join(', ')}`;
  for (const a of AXES) {
    const unknown = axes[a].filter((v) => !index.values[a].includes(v));
    if (unknown.length > 0) return `--${a} ${unknown.join(', ')} names no ${a}; test/checks/axes.json gives the ${a} values ${index.values[a].join(', ')}`;
  }
  const byId = new Set(index.checks.map((c) => c.id));
  const strays = ids.filter((id) => !byId.has(id));
  if (strays.length > 0) return `--id ${strays.join(', ')} names no check of data/checks.json (node test/checks.mjs --list lists them)`;
  const unheld = holds.filter((s) => !index.checks.some((c) => c.holds.includes(s)));
  if (unheld.length > 0) return `--holds ${unheld.join(', ')} names no statement that a check of data/checks.json holds (data/statements.tsv lists the statements)`;
  return null;
}

/** Whether a check is kept by the ids, the statements and the needs asked. A conversation is kept only by name. @param {Check} c @param {Required<Selection>} selection */
function keptBy(c, { axes, ids, holds, requires }) {
  if (ids.length > 0 && !ids.includes(c.id)) return false;
  if (holds.length > 0 && !holds.some((s) => c.holds.includes(s))) return false;
  if (requires.length > 0 && !requires.includes(c.requires)) return false;
  return c.kind !== 'conversation' || axes.kind.includes('conversation') || ids.includes(c.id);
}

/** The checks the axes, ids, statements and needs select, or a refusal that says why none is. @param {Indexed} index @param {Selection} selection @returns {{ checks: Check[], refusal?: undefined } | { refusal: string, checks?: undefined }} */
export function select(index, { axes, ids, holds = [], requires = [] }) {
  const unknown = unknownOf(index, { axes, ids, holds, requires });
  if (unknown) return { refusal: unknown };
  const kept = index.checks.filter((c) => {
    if (!keptBy(c, { axes, ids, holds, requires })) return false;
    if (axes.kind.length > 0 && !axes.kind.includes(c.kind)) return false;
    return AXES.slice(0, -1).every((a) => axes[a].length === 0 || axes[a].some((v) => (c.axes[a] ?? []).includes(v)));
  });
  if (kept.length === 0) {
    const asked = [...AXES.flatMap((a) => axes[a].map((v) => `--${a} ${v}`)), ...ids.map((id) => `--id ${id}`), ...holds.map((s) => `--holds ${s}`), ...requires.map((v) => `--requires ${v}`)].join(' ');
    return { refusal: `no check of data/checks.json is selected by ${asked}: each value names checks, and together they keep none` };
  }
  return { checks: kept };
}

// ---------------------------------------------------------------------------------------------------------------
// The runners. Each plays the checks of its kind in one child and reads one verdict per check from what it prints.

// Each runner starts under homeGuard of scripts/lib/private-home.mjs, its home and configuration and cache folders on a
// sentinel: a runner that writes there fails every check it was given, with the paths. BASE_CHECK_LIMIT_MS tells it
// when it will be stopped, so that a check with a budget of its own (test/git-matrix.mjs) ends before. Two needs are
// found from the person's home: docker keeps its configuration there (its context names the engine, DOCKER_CONFIG),
// and the browsers of Playwright are there by default (PLAYWRIGHT_BROWSERS_PATH). A runner is given the first only for
// a check that needs the network, the git matrix, the second only for a check that needs a browser, and every other
// runner sees no path into that home.
/** @param {string[]} args @param {{ timeoutMs?: number, needs?: string[] }} [opts] @returns {Child} */
function runChild(args, { timeoutMs = RUNNER_MS, needs = [] } = {}) {
  const guard = homeGuard();
  const env = {
    ...guard.env,
    BASE_CHECK_LIMIT_MS: String(timeoutMs),
    DOCKER_CONFIG: needs.includes('network') ? dockerConfig() : undefined,
    PLAYWRIGHT_BROWSERS_PATH: needs.includes('browser') ? browsersPath() : undefined,
  };
  const r = spawnSync(process.execPath, args, { cwd: REPO_ROOT, env, encoding: 'utf8', timeout: timeoutMs, killSignal: 'SIGTERM', maxBuffer: 128 * 1024 * 1024 });
  const shown = `node ${args.join(' ')}`;
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  try {
    guard.check(`\`${shown}\``);
  } catch (err) {
    return { shown, status: r.status, out, fault: /** @type {Error} */ (err).message };
  }
  if (r.error && /** @type {NodeJS.ErrnoException} */ (r.error).code === 'ETIMEDOUT') return { shown, status: null, out, fault: `\`${shown}\` did not end within ${timeoutMs / 1000} s`, undecided: true };
  if (r.error) return { shown, status: null, out, fault: `\`${shown}\` could not be started: ${r.error.message}`, undecided: true };
  return { shown, status: r.status, out, fault: null };
}

// The person's docker configuration: the one their environment names, or the folder docker reads in the home this
// process started with (HOME names the private home here).
const dockerConfig = () => process.env.DOCKER_CONFIG ?? join(startingHome(), '.docker');

/** What the checks a runner plays need of the person's home. @param {Check[]} cs */
const needsOf = (cs) => cs.map((c) => c.requires);

// A case prints its verdict with its duration; test/e2e/run.mjs prints each state of its sweep indented, with none.
const VERDICT = /^(?: {6})?(PASS|FAIL|KNOWN) +(?:\[ *(\d+) ?ms\] )?/;

/** The verdict of one check from the output of its runner, `at` being the line that names it or -1. @param {Child} run @param {Check} c @param {string[]} lines @param {number} at @returns {Verdict} */
function verdictAt(run, c, lines, at) {
  if (run.fault) return { verdict: 'FAIL', ms: 0, detail: run.fault, ...(run.undecided ? { undecided: true } : {}) };
  if (run.status === 2 && at === -1) return cannotRunHere(run, c, 0);
  // A runner stopped by a signal (status null) before it named a check decided nothing of it.
  if (at === -1) return { verdict: 'FAIL', ms: 0, detail: `\`${run.shown}\` printed no verdict for it (exit ${run.status}):\n${run.out.slice(-1200)}`, ...(run.status === null ? { undecided: true } : {}) };
  const [, verdict, ms] = /** @type {RegExpExecArray} */ (VERDICT.exec(lines[at]));
  // The verdict line and the indented lines under it; a verdict printed indented stands alone.
  const next = lines[at].startsWith(' ') ? 0 : lines.slice(at + 1).findIndex((l) => !l.startsWith('      '));
  return { verdict, ms: Number(ms ?? 0), detail: lines.slice(at, next === -1 ? lines.length : at + 1 + next).join('\n') };
}

/** The verdicts a runner printed for `checks`: `line(check)` is the text that follows the verdict and its duration. @param {Child} run @param {Check[]} checks @param {(c: Check) => string} line */
function verdicts(run, checks, line) {
  const lines = run.out.split('\n');
  return new Map(checks.map((c) => [c.id, verdictAt(run, c, lines, lines.findIndex((l) => VERDICT.test(l) && l.replace(VERDICT, '').startsWith(line(c))))]));
}

/**
 * The verdicts that the output of a child gives, read as the runners read them: for a test of the runner on a suite
 * of its own, whose known failures do not depend on which check of the repository is still known.
 * @param {{ shown: string, status: number | null, out: string }} run @param {Check[]} checks @param {(c: Check) => string} line
 */
export const verdictsOf = (run, checks, line) => verdicts({ ...run, fault: null }, checks, line);

/** The verdict of a check whose runner ended with exit 2, which says it cannot run here. @param {Child} run @param {Check} c @param {number} ms @returns {Verdict} */
function cannotRunHere(run, c, ms) {
  return { verdict: 'FAIL', ms, detail: `could not run here: ${run.out.trim().split('\n').slice(-3).join(' ').replace(/\.$/, '')}. Run \`${(c.run ?? []).join(' ')}\` where it can run.`, undecided: true };
}

/**
 * The verdict of a file played alone: its exit, with the last line it printed when it passed and the end of what it
 * printed when it failed; exit 2 says it cannot run here.
 * @param {Check} c @returns {Verdict}
 */
function fileVerdict(c) {
  const t0 = Date.now();
  const run = runChild(/** @type {string[]} */ (c.run).slice(1), { needs: needsOf([c]) });
  const ms = Date.now() - t0;
  if (run.fault) return { verdict: 'FAIL', ms, detail: run.fault, ...(run.undecided ? { undecided: true } : {}) };
  if (run.status === 0) return { verdict: 'PASS', ms, detail: run.out.trim().split('\n').pop() ?? '' };
  if (run.status === 2) return cannotRunHere(run, c, ms);
  if (run.status === null) return { verdict: 'FAIL', ms, detail: `\`${run.shown}\` was stopped by a signal:\n${run.out.slice(-1200)}`, undecided: true };
  return { verdict: 'FAIL', ms, detail: `\`${run.shown}\` ended with exit ${run.status}:\n${run.out.slice(-1200)}` };
}

const localId = (/** @type {Check} */ c) => c.id.slice(c.id.lastIndexOf('/') + 1).replace(/^[a-z]+:/, '');

/** The cases of a suite with ids, played together by --only. @param {string} suite @param {Check[]} cs */
const bySuite = (suite, cs) => verdicts(runChild([suite, '--only', cs.map(localId).join(',')], { needs: needsOf(cs) }), cs, (c) => `${localId(c)}:`);

/** @type {Record<string, (cs: Check[]) => Map<string, Verdict>>} */
const RUNNERS = {
  vector: (cs) => verdicts(runChild(['test/run-conformance.mjs', ...cs.flatMap((c) => ['--clause', /** @type {string} */ (c.clause)])]), cs, (c) => `clause ${c.clause}:`),
  case: (cs) => {
    const out = new Map();
    for (const suite of ID_SUITES) {
      const of = cs.filter((c) => c.run?.[1] === suite);
      if (of.length > 0) for (const [k, v] of bySuite(suite, of)) out.set(k, v);
    }
    // simulations/run.mjs prints "PASS  [  123ms] SIM-05 <title>".
    const sims = cs.filter((c) => c.id.startsWith('case:sim/'));
    if (sims.length > 0) for (const [k, v] of verdicts(runChild(['simulations/run.mjs', '--tier', '0', '--workflows', '--id', sims.map(localId).join(',')]), sims, (c) => `${localId(c)} `)) out.set(k, v);
    for (const c of cs.filter((x) => !out.has(x.id))) out.set(c.id, fileVerdict(c));
    return out;
  },
  model: (cs) => new Map(cs.map((c) => [c.id, fileVerdict(c)])),
  // test/e2e/run.mjs prints a journey by its title and a state as "state <id>:".
  journey: (cs) => verdicts(runChild(['test/e2e/run.mjs', '--only', cs.map((c) => c.id.slice('journey:'.length)).join(',')], { needs: needsOf(cs) }), cs, (c) => c.title),
  state: (cs) => verdicts(runChild(['test/e2e/run.mjs', '--only', cs.map((c) => /** @type {string} */ (c.state)).join(',')], { needs: needsOf(cs) }), cs, (c) => `state ${c.state}:`),
  conversation: (cs) => new Map(cs.map((c) => [c.id, { verdict: 'PENDING', ms: 0, detail: [`waits for ${c.waits_for}`, ...(c.reading ? [readingLine(c)] : [])].join('\n') }])),
};

/** Plays the checks and returns their verdicts, kind by kind. @param {Check[]} chosen */
export function play(chosen) {
  const results = new Map();
  for (const kind of KINDS) {
    const of = chosen.filter((c) => c.kind === kind);
    if (of.length > 0) for (const [k, v] of RUNNERS[kind](of)) results.set(k, v);
  }
  return results;
}

// ---------------------------------------------------------------------------------------------------------------
// The store.

/** @param {string} out */
function storeOrRefuse(out) {
  try {
    openStore(resolve(out), out);
  } catch (err) {
    if (!(err instanceof RefusalError)) throw err;
    refuse(`--out ${out}: the run store could not be written (${err.code} ${err.cause}).`);
  }
}

/** @param {string} out */
function failedInStore(out) {
  if (!existsSync(join(out, 'index.jsonl'))) refuse(`--failed needs the run store of a previous run: ${join(out, 'index.jsonl')} not found.`);
  const latest = new Map();
  for (const row of opRuns(resolve(out), {}, out).runs) {
    const m = typeof row.module_id === 'string' ? /^check:(.+)$/.exec(row.module_id) : null;
    if (!m) continue;
    const prev = latest.get(m[1]);
    if (!prev || String(row.started_at) > String(prev.started_at)) latest.set(m[1], row);
  }
  return new Set([...latest].filter(([, row]) => row.failed > 0 || row.lack > 0).map(([id]) => id));
}

/** @param {string} out @param {Check} check @param {Verdict} result @param {string | null} gitRev */
function keepEntry(out, check, result, gitRev) {
  const absOut = resolve(out);
  const pass = result.verdict !== 'FAIL';
  const now = new Date();
  const trace = writeBlob(absOut, `${JSON.stringify({ check: check.id, verdict: result.verdict, detail: result.detail }, null, 2)}\n`);
  const bps = pass ? 10000 : 0;
  const run = {
    schema: 'base.run.v1',
    run_id: makeRunId(now),
    started_at: now.toISOString(),
    duration_ms: result.ms,
    git_rev: gitRev,
    module_id: `check:${check.id}`,
    root_digest: null,
    semantic_tree_hash: null,
    arguments: { check: check.id, kind: check.kind, axes: check.axes, verdict: result.verdict, known_failure: check.known_failure ?? null },
    trials: 1,
    summary: summaryOf({ passed: pass ? 1 : 0, failed: pass ? 0 : 1, hold: pass ? 1 : 0, lack: pass ? 0 : 1, pass_at_1_bps: bps, pass_all_k_bps: bps, pass_any_k_bps: bps, need_recall_bps: null, need_precision_bps: null }),
    scenario_checks: { checked: 1, hold: pass ? 1 : 0, lack: pass ? 0 : 1, not_reported: 0 },
    items: [{
      example: check.id, request: check.title, trial: 1, holds: pass, way_of_working: check.kind, opened_files: [], applied_rules: [], tool_calls: [], wrote: [], disk_diff: [], verifier_results: [],
      scenario_checks: [['check', check.id, pass ? 'holds' : 'lacks']], need_recall_bps: null, need_precision_bps: null, duration_ms: result.ms, trace,
    }],
    blobs: { facts: null, report: null, diff: writeBlob(absOut, '') },
  };
  keepRun(absOut, run, indexLineOf(run));
}

// ---------------------------------------------------------------------------------------------------------------

/** @param {Check} c */
function marksOf(c) {
  const marks = c.holds.length > 0 ? [` holds=${c.holds.join(',')}`] : [];
  if (c.requires !== 'none') marks.push(` requires=${c.requires}`);
  if (c.known_failure) marks.push(` known_failure=${c.known_failure}`);
  return marks.join('');
}

// One verdict: a failure with its detail, a known failure with its finding, a pending check with what it waits for.
/** @param {Check} c @param {Verdict} r */
function printVerdict(c, r) {
  const head = `${r.verdict.padEnd(5)} ${c.id}  ${c.title}`;
  const indented = (/** @type {string} */ detail) => `${head}\n      ${detail.split('\n').join('\n      ')}`;
  if (r.verdict === 'FAIL') console.error(indented(r.detail));
  else if (r.verdict === 'KNOWN') console.log(indented(`known failure ${c.known_failure}`));
  else if (r.verdict === 'PENDING') console.log(indented(r.detail));
  else console.log(head);
}

/** @type {ReturnType<typeof subjectOf> | undefined} */
let hereProgram;
/** The digest of the program the tree builds, read once. */
const programHere = () => (hereProgram ??= subjectOf(REPO_ROOT));

/** The last reading of a conversation check, in one line. @param {Check} c */
function readingLine(c) {
  if (!c.reading) return 'last reading: none';
  const line = `last reading: ${c.reading.verdict} on ${c.reading.date}, kernel ${c.reading.subject}, ${c.reading.environment}; ${c.reading.note}`;
  // A reading names the program it played: one the tree no longer builds shows that it measured another build.
  const played = /(?:^| )program=(sha256:[0-9a-f]{64})/.exec(c.reading.environment)?.[1];
  const here = programHere();
  return played && 'digest' in here && played !== here.digest ? `${line}; not measured on this build, whose program is ${here.digest}` : line;
}

/** @param {Check[]} checks */
function printList(checks) {
  for (const c of checks) {
    const axes = AXES.slice(0, -1).filter((a) => c.axes[a]).map((a) => `${a}=${c.axes[a].join(',')}`).join(' ');
    const how = c.run ? c.run.join(' ') : `${c.verdict}: waits for ${c.waits_for}`;
    const scenes = c.kind === 'conversation' ? `\n      scenes: ${c.scenes?.join(', ') || 'none'}\n      graded by: ${c.graded_by?.join(', ') || 'none'}\n      ${readingLine(c)}` : '';
    console.log(`${c.id}  ${c.title}\n      ${axes}${marksOf(c)}${scenes}\n      ${how}  (${c.source})`);
  }
  const byKind = KINDS.map((k) => `${checks.filter((c) => c.kind === k).length} ${k}`).join(', ');
  console.log(`\n${checks.length} checks selected (${byKind}).`);
}

/** The checks the call selects, with --failed applied, or null when --failed leaves none. @param {ReturnType<typeof parseArgs>} opts @param {any} index */
function chosenOf(opts, index) {
  const picked = select(index, opts);
  if (picked.refusal) refuse(picked.refusal);
  const checks = /** @type {Check[]} */ (picked.checks);
  if (!opts.failed) return checks;
  const failed = failedInStore(/** @type {string} */ (opts.out));
  const chosen = checks.filter((c) => failed.has(c.id));
  if (chosen.length > 0) return chosen;
  console.log(`--failed: no check of this selection failed in its latest entry of ${opts.out}; nothing to play.`);
  return null;
}

/** The readings of a run, appended to data/readings.tsv, with its alarms printed: their number. @param {Check[]} chosen @param {Map<string, Verdict>} results @param {string} subject */
function readingsOf(chosen, results, subject) {
  const { written, alarms } = appendReadings(REPO_ROOT, chosen, results, subject);
  console.log(`readings: ${written} appended to data/readings.tsv on ${subject}`);
  for (const a of alarms) console.error(a);
  return alarms.length;
}

/** Plays the checks chosen, prints and keeps each verdict, appends the readings asked: the exit code. @param {ReturnType<typeof parseArgs>} opts @param {Check[]} chosen @param {string | null} subject */
function playChosen(opts, chosen, subject) {
  const t0 = Date.now();
  const results = play(chosen);
  const gitRev = opts.out ? gitRevision(REPO_ROOT) : null;
  const count = { PASS: 0, FAIL: 0, KNOWN: 0, PENDING: 0 };
  for (const c of chosen) {
    const r = /** @type {Verdict} */ (results.get(c.id));
    count[/** @type {keyof typeof count} */ (r.verdict)]++;
    printVerdict(c, r);
    // A pending check was not played: the store, which keeps runs, gets no entry for it.
    if (opts.out && r.verdict !== 'PENDING') keepEntry(opts.out, c, r, gitRev);
  }
  const pending = count.PENDING ? `, ${count.PENDING} pending` : '';
  const alarms = subject ? readingsOf(chosen, results, subject) : 0;
  const alarmed = alarms > 0 ? `; ${alarms} alarms` : '';
  console.log(`\nCHECKS: ${count.PASS} passed, ${count.FAIL} failed, ${count.KNOWN} known failures${pending}, of ${chosen.length} selected, ${((Date.now() - t0) / 1000).toFixed(1)} s${alarmed}`);
  return count.FAIL === 0 && alarms === 0 ? 0 : 1;
}

/**
 * The readings of a conversation measure, read from its graded records and appended to data/readings.tsv: their
 * number, or exit 2 with the sentence that refuses the records.
 * @param {Check[]} chosen @param {string} from
 */
function conversationReadings(chosen, from) {
  if (!existsSync(join(resolve(from), 'measure.json'))) refuse(`--from ${from}: no measure.json there; a folder of graded records names its measure`);
  const file = join(REPO_ROOT, READINGS_FILE);
  const readings = readReadings(readFileSync(file, 'utf8'), (where, what) => refuse(`${where}: ${what}; no reading was appended`));
  const counted = new Map();
  const earlier = (/** @type {string} */ check) => {
    const n = counted.get(check) ?? readings.filter((r) => r.check === check).length;
    counted.set(check, n + 1);
    return n;
  };
  const kernelRows = readFileSync(join(REPO_ROOT, 'data/kernels.tsv'), 'utf8').split('\n').map((l) => l.split('\t')).filter((c) => /^sha256:/.test(c[2] ?? ''));
  const conversations = JSON.parse(readFileSync(join(REPO_ROOT, 'simulations/conversations.json'), 'utf8')).conversations;
  const asked = new Set(chosen.map((c) => c.id.slice('conversation:'.length)));
  let lines;
  try {
    lines = readingsFrom({
      root: REPO_ROOT, from: resolve(from), checks: conversations.filter((/** @type {{ id: string }} */ c) => asked.has(c.id)),
      scenes: new Map(readLibrary(REPO_ROOT).scenes.map((s) => [s.id, s])), kernelFiles: new Map(kernelRows.map((c) => [c[2], c[0]])), earlier,
    });
  } catch (err) {
    if (err instanceof RecordsRefusal) refuse(`--from ${from}: ${err.message}`);
    throw err;
  }
  appendFileSync(file, `${lines.join('\n')}\n`);
  console.log(`readings: ${lines.length} appended to ${READINGS_FILE} from the records of ${from}; node scripts/build-readings.mjs and node scripts/build-checks.mjs (or npm run build) write what they decide.`);
  return 0;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const chosen = chosenOf(opts, await loadIndex());
  if (chosen === null) return 0;
  if (opts.from !== null) return conversationReadings(chosen, opts.from);
  if (opts.list) {
    printList(chosen);
    return 0;
  }
  const subject = opts.readings ? subjectOf(REPO_ROOT) : null;
  if (subject && 'refusal' in subject) refuse(subject.refusal);
  if (opts.out) storeOrRefuse(opts.out);
  return playChosen(opts, chosen, subject ? subject.digest : null);
}

if (isStartedScript(import.meta.url)) {
  main().then((code) => process.exit(code), (err) => {
    console.error(`test/checks.mjs stopped on an error of its own: ${err?.stack || err}`);
    process.exit(1);
  });
}
