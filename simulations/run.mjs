#!/usr/bin/env node
// Runs the simulations of simulations/catalog.json, by tier.
// - Tier 0: every simulation, each on a fresh folder with dist/base.mjs: a workflow of test/simulations.mjs or a
//   protocol walk (simulations/walks.mjs). A simulation with no assertion at tier 0 (`no_tier0`) is decided in
//   conversation alone, by the scenes of simulations/scenes/ that play it: it is named, with why, never played here. `npm test` plays every workflow, so the whole tier 0 bench plays the walks
//   and names each bound workflow without playing it again; `--workflows` plays them here too, and so do tier 1, any
//   selection (`--id`, `--persona`, ...) and `--failed`.
// - Tier 1: the simulations whose workflows talk to local mock servers (TIER1_IDS).
// - Tier 2: one question of a live model playing the persona, up to four turns of a live assistant using real `base`
//   calls, three mechanical checks (simulations/live.mjs, which says which key goes to which host). It needs a key,
//   a model, and a selection or `--all`; without them it exits 2, never a pass.
// With `--out <dir>`, every simulation played writes one entry in a `base.run-store.v1` directory, which the Runs
// screen of Studio reads, whether it passed or failed. A workflow builds its folders inside test/simulations.mjs, so
// its entry has no folder digests. `--failed` plays again each simulation whose latest entry failed, and says so and
// exits 0 when there is none.
//
//   node simulations/run.mjs [--tier 0|1|2] [--id <SIM-nn|slug>[,...]] [--persona <id>] [--stage <id>] [--door <id>]
//     [--surface <id>] [--mechanism <id>] [--workflows] [--out <runs-dir>] [--failed] [--all]
//   node simulations/run.mjs --list
//   node simulations/run.mjs --diff <runA> <runB> --out <runs-dir>
// The values of a filter are the ids of the axes of test/checks/axes.json: a persona and a stage of this catalog, a
// door of docs/mechanisms.json ("Door B"), a surface of axes.json, a mechanism of docs/mechanisms.json. A word it does
// not know, a word given twice, a value that names nothing, or a selection that keeps no simulation ends it with exit
// 2. `npm run checks` (test/checks.mjs) selects across every kind of check by the same axes.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { RefusalError } from '../src/core/envelope.mjs';
import { gitRevision, keepRun, makeRunId, openStore, summaryOf, writeBlob } from '../scripts/bench/run-store.mjs';
import { indexLineOf, opRuns } from '../src/core/run-store.mjs';
import { baseClient, ROOT } from './base-call.mjs';
import { LIVE_KEYS, LiveRefusal, playLive, resolveLiveConfig } from './live.mjs';
import { TIER1_IDS, WALKS, WORKFLOW } from './walks.mjs';
import { usePrivateHome } from '../scripts/lib/private-home.mjs';

// Every folder of the bench is a temporary one: the program it starts, and the agreement a walk makes in this process,
// keep the user record, the allowances and the cache in a home of this run, never in the person's folders.
usePrivateHome();

const CATALOG = JSON.parse(readFileSync(join(ROOT, 'simulations/catalog.json'), 'utf8'));
const MECHANISMS = JSON.parse(readFileSync(join(ROOT, 'docs/mechanisms.json'), 'utf8'));
const AXES = JSON.parse(readFileSync(join(ROOT, 'test/checks/axes.json'), 'utf8'));
const valuesOf = (axis) => AXES.axes.find((a) => a.id === axis).values.map((v) => v.id);

// The values each filter may take, read where each axis takes its values; an `--id` may also be a slug.
const FILTER_VALUES = {
  id: CATALOG.simulations.flatMap((s) => [s.id, s.slug]),
  persona: CATALOG.personas.map((p) => p.id),
  stage: CATALOG.stages.map((s) => s.id),
  door: MECHANISMS.doors.map((d) => d.id),
  surface: valuesOf('surface'),
  mechanism: MECHANISMS.mechanisms.map((m) => m.id),
};

function usage(message) {
  console.error(`simulations/run.mjs: ${message}`);
  process.exit(2);
}

// The command line, read once.
function parseArgs(argv) {
  const values = { '--tier': 'tier', '--id': 'id', '--persona': 'persona', '--stage': 'stage', '--door': 'door', '--surface': 'surface', '--mechanism': 'mechanism', '--out': 'out' };
  const switches = { '--list': 'list', '--failed': 'failed', '--workflows': 'workflows', '--all': 'all' };
  const opts = { tier: '0', id: null, persona: null, stage: null, door: null, surface: null, mechanism: null, out: null, list: false, failed: false, workflows: false, all: false, diff: null };
  const seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (seen.has(a)) usage(`${a} is given twice`);
    seen.add(a);
    if (a === '--diff') {
      const [rA, rB] = [argv[i + 1], argv[i + 2]];
      if (!rA || !rB || rA.startsWith('--') || rB.startsWith('--')) usage('--diff requires <runA> <runB>');
      opts.diff = [rA, rB];
      i += 2;
    } else if (Object.hasOwn(values, a)) {
      if (i + 1 >= argv.length || argv[i + 1] === '' || argv[i + 1].startsWith('--')) usage(`${a} requires a value`);
      opts[values[a]] = argv[++i];
    } else if (Object.hasOwn(switches, a)) {
      opts[switches[a]] = true;
    } else {
      usage(`unknown argument: ${a}`);
    }
  }
  if (!['0', '1', '2'].includes(opts.tier)) usage('--tier takes 0, 1 or 2');
  opts.tier = Number(opts.tier);
  if (opts.id !== null) opts.id = opts.id.split(',');
  for (const [axis, known] of Object.entries(FILTER_VALUES)) {
    const given = axis === 'id' ? opts.id ?? [] : opts[axis] === null ? [] : [opts[axis]];
    const unknown = given.filter((v) => !known.includes(v));
    if (unknown.length > 0) usage(`--${axis} ${unknown.join(', ')} names no ${axis}; the values are ${known.join(', ')}`);
  }
  opts.filtered = [opts.id, opts.persona, opts.stage, opts.door, opts.surface, opts.mechanism].some((v) => v !== null);
  if (opts.all && (opts.tier !== 2 || opts.filtered || opts.failed)) usage('--all is the whole bench at --tier 2, with no other selection');
  // Every simulation of tier 2 calls a metered model: the whole bench is played only when asked for by name.
  if (opts.tier === 2 && !opts.all && !opts.filtered && !opts.failed && !opts.list && !opts.diff) {
    usage(`--tier 2 calls a metered model for each simulation: select some (--id, --persona, --stage, --door, --surface, --mechanism, --failed) or give --all for the ${CATALOG.simulations.length}`);
  }
  return opts;
}

const OPTS = parseArgs(process.argv.slice(2));

/** The SIM ids whose latest entry in the store failed: read through the reader of the Runs screen, `opRuns`. */
function failedInStore(runsDir) {
  let listing;
  try {
    listing = opRuns(resolve(runsDir), {}, runsDir);
  } catch (err) {
    if (!(err instanceof RefusalError)) throw err;
    usage(`--failed: the run store ${runsDir} could not be read (${err.code} ${err.refusalCause}${err.argument ? ` ${err.argument}` : ''})`);
  }
  const latest = new Map();
  for (const row of listing.runs) {
    const m = typeof row.module_id === 'string' ? /^sim:tier\d:(SIM-\d+)\b/.exec(row.module_id) : null;
    if (!m) continue;
    const prev = latest.get(m[1]);
    if (!prev || String(row.started_at) > String(prev.started_at)) latest.set(m[1], row);
  }
  return new Set([...latest].filter(([, row]) => row.failed > 0 || row.lack > 0).map(([simId]) => simId));
}

function selected({ out: runsDir, id, persona, stage, door, surface, mechanism, tier, failed }) {
  let failedSet = null;
  if (failed) {
    // --failed reads the run store of a previous run; without it the selection would silently be all.
    if (!(runsDir && existsSync(join(runsDir, 'index.jsonl')))) {
      usage(`--failed needs the run store of a previous run: ${runsDir ? join(runsDir, 'index.jsonl') : '<--out>/index.jsonl'} not found`);
    }
    failedSet = failedInStore(runsDir);
    if (failedSet.size === 0) {
      console.log(`--failed: no simulation failed in its latest entry of ${runsDir}; nothing to play.`);
      process.exit(0);
    }
  }
  return CATALOG.simulations.filter((s) => {
    if (failedSet && !failedSet.has(s.id)) return false;
    if (tier === 1 && !TIER1_IDS.has(s.id)) return false;
    if (id && !id.includes(s.id) && !id.includes(s.slug)) return false;
    if (persona && s.persona !== persona) return false;
    if (stage && s.stage !== stage) return false;
    if (door && s.door !== door) return false;
    if (surface && !s.surface.includes(surface)) return false;
    if (mechanism && !s.mechanisms.includes(mechanism)) return false;
    return true;
  });
}

// Plays the given workflows of test/simulations.mjs in one child and returns, for each, its duration and `fault`:
// null when it passed, the lines it printed when it failed. A workflow that printed no line of its own fails with the
// end of the whole output.
function runWorkflows(ids) {
  const r = spawnSync(process.execPath, [join(ROOT, 'test/simulations.mjs'), '--only', ids.join(',')], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: 600000,
    killSignal: 'SIGTERM',
  });
  const out = (r.stdout || '') + (r.stderr || '');
  const outcome = new Map();
  for (const id of ids) {
    const line = new RegExp(`^(PASS|FAIL) +\\[ *(\\d+) ms\\] ${id}:.*$`, 'm').exec(out);
    if (line && line[1] === 'PASS') outcome.set(id, { ms: Number(line[2]), fault: null });
    else if (line) outcome.set(id, { ms: Number(line[2]), fault: out.slice(line.index, line.index + 1200) });
    else outcome.set(id, { ms: 0, fault: `test/simulations.mjs printed no line for ${id} (exit ${r.status ?? r.signal}${r.error ? `, ${r.error.message}` : ''}):\n${out.slice(-1200)}` });
  }
  return outcome;
}

const NO_SNAPSHOT = { rootDigest: null, semHash: null, factsText: null, reportText: null };

// The digests and texts of the folder a simulation left, for its entry in the run store; NO_SNAPSHOT when it left no
// folder (a workflow builds its folders inside test/simulations.mjs). A folder whose facts or check give no JSON fails
// the run with the call that gave none: an entry with empty digests would read as a folder that was fine.
function folderSnapshot(base) {
  if (!existsSync(join(base.cwd, 'AGENTS.md'))) return NO_SNAPSHOT;
  const fj = base.json(['facts']);
  const cj = base.json(['check']);
  return {
    rootDigest: fj.digest || null,
    semHash: cj.result?.semantic_tree_hash || null,
    factsText: Array.isArray(fj.result?.lines) ? fj.result.lines.map((l) => JSON.stringify(l)).join('\n') + '\n' : null,
    reportText: JSON.stringify(cj.result || cj, null, 2) + '\n',
  };
}

/** One entry of the store for one simulation played: a `base.run.v1` run of one item, built as the bench `--out` builds it. */
function writeStore(runsDir, { sim, tier, moduleId, status, durationMs, checks, detail, snap, gitRev }) {
  if (!runsDir) return null;
  const absOut = resolve(runsDir);
  const traceBlob = writeBlob(absOut, JSON.stringify({ simulation: sim.id, tier, moduleId, status, checks, detail }, null, 2) + '\n');
  const factsBlob = snap.factsText ? writeBlob(absOut, snap.factsText) : null;
  const reportBlob = snap.reportText ? writeBlob(absOut, snap.reportText) : null;
  const diffBlob = writeBlob(absOut, '');
  const now = new Date();
  const pass = status === 'pass';
  const bps = pass ? 10000 : 0;
  const run = {
    schema: 'base.run.v1',
    run_id: makeRunId(now),
    started_at: now.toISOString(),
    duration_ms: durationMs,
    git_rev: gitRev,
    module_id: moduleId,
    root_digest: snap.rootDigest,
    semantic_tree_hash: snap.semHash,
    arguments: { simulation: sim.id, persona: sim.persona, stage: sim.stage, door: sim.door, surface: sim.surface, tier },
    trials: 1,
    summary: summaryOf({
      passed: pass ? 1 : 0, failed: pass ? 0 : 1, hold: pass ? 1 : 0, lack: pass ? 0 : 1,
      pass_at_1_bps: bps, pass_all_k_bps: bps, pass_any_k_bps: bps, need_recall_bps: null, need_precision_bps: null,
    }),
    scenario_checks: {
      checked: checks.length,
      hold: checks.filter((c) => c[2] === 'holds').length,
      lack: checks.filter((c) => c[2] === 'lacks').length,
      not_reported: checks.filter((c) => c[2] !== 'holds' && c[2] !== 'lacks').length,
    },
    items: [{
      example: sim.id,
      request: sim.user_goal,
      trial: 1,
      holds: pass,
      way_of_working: sim.slug,
      opened_files: [],
      applied_rules: [],
      tool_calls: detail?.toolCalls || [],
      wrote: [],
      disk_diff: [],
      verifier_results: [],
      scenario_checks: checks,
      need_recall_bps: null,
      need_precision_bps: null,
      duration_ms: durationMs,
      trace: traceBlob,
    }],
    blobs: { facts: factsBlob, report: reportBlob, diff: diffBlob },
  };
  keepRun(absOut, run, indexLineOf(run));
  return run.run_id;
}

function diffTwoRuns(runsDir, idA, idB) {
  if (!runsDir) usage('--diff <runA> <runB> needs --out <runs-dir>, the store that holds both runs');
  const loadRun = (id) => {
    try {
      return opRuns(resolve(runsDir), { run_id: id }, runsDir).run;
    } catch (err) {
      if (!(err instanceof RefusalError)) throw err;
      return usage(`--diff: ${runsDir} holds no readable run ${id} (${err.code} ${err.refusalCause})`);
    }
  };
  const a = loadRun(idA);
  const b = loadRun(idB);
  const cause = a.semantic_tree_hash !== b.semantic_tree_hash
    ? 'folder state differs'
    : a.module_id !== b.module_id
      ? 'module/model differs'
      : 'same folder and module (variation)';
  console.log(`Run A: ${a.run_id}  module=${a.module_id}  pass_at_1_bps=${a.summary.pass_at_1_bps}`);
  console.log(`Run B: ${b.run_id}  module=${b.module_id}  pass_at_1_bps=${b.summary.pass_at_1_bps}`);
  console.log(`Cause: ${cause}`);
  console.log(`Delta: ${(b.summary.pass_at_1_bps ?? 0) - (a.summary.pass_at_1_bps ?? 0)} bps`);
}

/** What plays a simulation at tier 0: its workflow, its walk, or none, decided in conversation alone. @param {{ id: string, no_tier0?: string }} s */
function playedBy(s) {
  const workflow = /** @type {Record<string, string>} */ (WORKFLOW)[s.id];
  if (workflow) return `workflow ${workflow}`;
  if (s.id in WALKS) return 'protocol walk';
  return s.no_tier0 ? 'conversation' : 'unbound';
}

function list() {
  for (const s of CATALOG.simulations) {
    const how = playedBy(s);
    console.log(`${s.id}  ${s.persona.padEnd(18)} ${s.stage.padEnd(20)} ${how.padEnd(14)} ${s.title}`);
  }
  console.log(`\n${CATALOG.simulations.length} simulations, ${CATALOG.personas.length} personas, tiers 0/1/2`);
}

/** The store is opened before any simulation is played: one that cannot be written ends the bench here. */
function openStoreOrExit(runsDir) {
  if (!runsDir) return;
  try {
    openStore(resolve(runsDir), runsDir);
  } catch (err) {
    if (!(err instanceof RefusalError)) throw err;
    console.error(`--out ${runsDir}: the run store could not be written (${err.code} ${err.refusalCause}).`);
    process.exit(2);
  }
}

function liveConfigOrExit() {
  let cfg;
  try {
    cfg = resolveLiveConfig(process.env);
  } catch (err) {
    if (err instanceof LiveRefusal) usage(`tier 2: ${err.message}. Nothing was sent.`);
    throw err;
  }
  if (!cfg) usage(`tier 2 requires one of ${LIVE_KEYS.join(', ')}; refusing to report a pass`);
  console.log(`tier 2: ${cfg.key}, ${cfg.protocol} at ${cfg.host}, persona ${cfg.userModel}, assistant ${cfg.agentModel}`);
  return cfg;
}

/** One simulation on a fresh folder: `{ moduleId, checks, detail, ms }`, or an error carrying what it knows. */
async function playOne(sim, { tier, liveCfg, workflowOutcome, cwd }) {
  const base = baseClient(cwd);
  if (tier >= 2) {
    const persona = CATALOG.personas.find((p) => p.id === sim.persona);
    // A real folder, so that the assistant calls the real `base`.
    if (WALKS[sim.id]) await WALKS[sim.id](cwd, base);
    else {
      base.changeKeep([
        ['start', `Live ${sim.id}`],
        ['write', 'way of working', sim.slug, `### ${sim.title}\nUse when: ${sim.user_goal}\n\n1. Verify facts with base find and base at.\n`],
      ]);
    }
    return { ...(await playLive({ sim, persona, cfg: liveCfg, base })), ms: 0, base };
  }
  if (WORKFLOW[sim.id]) {
    const { ms, fault } = workflowOutcome.get(WORKFLOW[sim.id]);
    if (fault !== null) throw Object.assign(new Error(fault), { ms, checks: [['workflow', WORKFLOW[sim.id], 'lacks']] });
    return { moduleId: null, checks: [['workflow', WORKFLOW[sim.id], 'holds']], detail: { mode: `tier${tier}` }, ms, base };
  }
  if (WALKS[sim.id]) return { moduleId: null, checks: await WALKS[sim.id](cwd, base), detail: { mode: `tier${tier}` }, ms: 0, base };
  throw new Error(`${sim.id} is bound to no workflow and no walk (simulations/walks.mjs)`);
}

async function main() {
  const runsDir = OPTS.out;
  if (OPTS.diff) return diffTwoRuns(runsDir, ...OPTS.diff);
  if (OPTS.list) return list();

  const tier = OPTS.tier;
  const sims = selected(OPTS);
  if (sims.length === 0) usage(`no simulation of simulations/catalog.json is kept by ${process.argv.slice(2).join(' ')}${OPTS.tier === 1 ? ' at tier 1, which plays only ' + [...TIER1_IDS].join(', ') : ''}`);
  openStoreOrExit(runsDir);
  const liveCfg = tier >= 2 ? liveConfigOrExit() : null;

  // A workflow is played here when it is asked for: `--workflows`, tier 1, a selection or `--failed`. The whole bench
  // leaves it to `npm test`, which plays every workflow, and names it.
  const replay = OPTS.workflows || tier === 1 || OPTS.filtered || OPTS.failed;
  const bound = tier < 2 ? sims.filter((s) => WORKFLOW[s.id]) : [];
  const workflowOutcome = replay && bound.length > 0 ? runWorkflows(bound.map((s) => WORKFLOW[s.id])) : null;

  const gitRev = gitRevision(ROOT);
  let failed = 0;
  let named = 0;
  let spoken = 0;
  for (const sim of sims) {
    if (tier < 2 && sim.no_tier0) {
      spoken++;
      console.log(`SCENES [ no tier 0 ] ${sim.id} ${sim.title}: ${sim.no_tier0}`);
      continue;
    }
    if (tier < 2 && WORKFLOW[sim.id] && !workflowOutcome) {
      named++;
      console.log(`BOUND [  npm test ] ${sim.id} ${sim.title}: workflow ${WORKFLOW[sim.id]} of test/simulations.mjs`);
      continue;
    }
    const t0 = Date.now();
    const cwd = mkdtempSync(join(tmpdir(), 'base-sim-'));
    const fallbackModule = `sim:tier${tier}:${sim.id}:${sim.persona}`;
    try {
      const played = await playOne(sim, { tier, liveCfg, workflowOutcome, cwd });
      const ms = Date.now() - t0 + played.ms;
      const snap = folderSnapshot(played.base);
      writeStore(runsDir, { sim, tier, moduleId: played.moduleId ?? fallbackModule, status: 'pass', durationMs: ms, checks: played.checks, detail: played.detail, snap, gitRev });
      console.log(`PASS  [${String(ms).padStart(5)}ms] ${sim.id} ${sim.title}`);
    } catch (err) {
      failed++;
      const ms = Date.now() - t0 + (err.ms ?? 0);
      let snap = NO_SNAPSHOT;
      try {
        snap = folderSnapshot(baseClient(cwd));
      } catch (snapErr) {
        console.error(`      ${snapErr.message}`);
      }
      writeStore(runsDir, {
        sim, tier, moduleId: err.moduleId ?? fallbackModule, status: 'fail', durationMs: ms,
        checks: Array.isArray(err.checks) ? err.checks : [['run', sim.id, 'lacks']],
        detail: { ...(err.detail ?? {}), error: String(err.message || err) }, snap, gitRev,
      });
      console.error(`FAIL  [${String(ms).padStart(5)}ms] ${sim.id} ${sim.title}`);
      console.error(`      ${err.message || err}`);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
  const boundNote = named > 0 ? `; ${named} bound to workflows that npm test plays, not played here (--workflows plays them)` : '';
  const spokenNote = spoken > 0 ? `; ${spoken} decided in conversation alone, by its scenes` : '';
  console.log(`\nSIM BENCH (tier ${tier}): ${sims.length - named - spoken - failed} passed, ${failed} failed${boundNote}${spokenNote}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(`simulations/run.mjs: the bench stopped on an error of its own: ${err?.stack || err}`);
  process.exit(1);
});
