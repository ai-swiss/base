// The bench (program §2.15, the bench outside the program): `test` with the six options that are not the program's.
// `--play` plays requests through the module `conversation` in sandboxes, `--trials` and `--jobs` repeat and spread
// the plays, `--scenarios` checks what a play did, `--out` keeps each call in a Run Store that `serve --runs` reads,
// and `--strict-finding` makes an example of finding that lacks fail the call. What `test` computes is computed by
// the operation `test` itself (src/ops/test.mjs); the bench adds the plays to the same result, so the envelope, the
// result and the store keep the form the program and Studio read.

import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { namesNothing } from '../../src/core/addresses.mjs';
import { runWithConcurrency } from '../../src/core/concurrency.mjs';
import { RefusalError } from '../../src/core/envelope.mjs';
import { displayKind } from '../../src/core/facts.mjs';
import { cmpBytes } from '../../src/core/order.mjs';
import { isPathInsideState } from '../../src/core/paths.mjs';
import { buildVerifyReportObject, opCheck } from '../../src/ops/check.mjs';
import { refuseNone, toolIncomplete } from '../../src/ops/partial.mjs';
import { emptyTestResult, opTest, refuseIncomplete } from '../../src/ops/test.mjs';
import { collectScopeExamples } from '../../src/ops/test/examples.mjs';
import { playExamples, playOnce } from './play.mjs';
import { writeRun } from './run-store.mjs';
import { parseScenarios } from './scenarios.mjs';

/**
 * @typedef {{ address: string | null, play: boolean, request: string | null, jobs: number | string,
 *   trials: number | string, out: string | null, strict_finding: boolean, scenarios: string | null,
 *   finding: string | null }} BenchArguments
 */

/**
 * The arguments of a bench call, each member present, in the order a run of the store keeps them (`arguments` of
 * `run.json`): the three of `test`, and the six of the bench in their places.
 * @param {Partial<BenchArguments>} given
 * @returns {BenchArguments}
 */
export function benchArguments(given) {
  return {
    address: given.address ?? null,
    play: given.play ?? false,
    request: given.request ?? null,
    jobs: given.jobs ?? 1,
    trials: given.trials ?? 1,
    out: given.out ?? null,
    strict_finding: given.strict_finding ?? false,
    scenarios: given.scenarios ?? null,
    finding: given.finding ?? null,
  };
}

/**
 * One call of the bench on a folder on disk. Without `--play`, the answer of `test` (with the gate of
 * `--strict-finding`); with `--play` and `--request`, the request played `trials` times; with `--play` alone, the
 * examples of `test` and each example of finding in scope played.
 * @param {any} stateObj the state read, from disk
 * @param {BenchArguments} args
 * @param {any} config @param {any} catalog @param {string} standDir the folder the call stands in
 * @returns {Promise<{ exit: number, result: any }>}
 * @throws {RefusalError} R01 `form` or `together` for the six options; R04 `not read` for a scenarios file; and every
 *   refusal of `test`; R06 `no module` (`conversation`) for a play with no module `conversation`
 */
export async function benchTest(stateObj, args, config, catalog, standDir) {
  const startWall = Date.now();
  const { address, play, request, jobs, trials, out, strict_finding, scenarios, finding } = args;
  if (stateObj.sourceKind !== 'disk') throw new RefusalError('R01', 'source', stateObj.ref.raw);
  refuseOptions(args);
  const absOut = out === null ? null : outsideRoot(stateObj, out, standDir);

  const facts = stateObj.facts;
  refuseNone(facts);
  const scenarioList = scenarios === null ? [] : readScenarios(facts, scenarios, standDir);
  /** @type {(resultObj: any, playItems: any[], moduleId: string | null) => void} */
  const store = (resultObj, playItems, moduleId) => {
    if (absOut === null) return;
    writeRun({
      absOut, out, facts, startWall, args, trials, resultObj, playItems, moduleId, rootDir: stateObj.rootDir,
      reportText: () => {
        const chk = opCheck(stateObj, { on: null }, catalog);
        return JSON.stringify(buildVerifyReportObject(facts, chk.result, null)) + '\n';
      },
    });
  };
  const testOf = (/** @type {{ address?: string | null, request?: string | null }} */ call) =>
    opTest(stateObj, {
      address: null,
      request: null,
      ...call,
      finding,
      finder: finding === null && config.modules.finding ? 'finding' : null,
    }, config, catalog, standDir, {
      skipBuiltInFinder: play && finding === null && !config.modules.finding,
    });

  if (!play) {
    const answer = await testOf({ address, request });
    store(answer.result, [], null);
    return strict_finding && answer.result.lack > 0 ? { ...answer, exit: 1 } : answer;
  }
  const ctx = {
    stateObj, config, catalog, standDir,
    convCmd: config.modules.conversation || null,
    modTimeoutMs: config.module_time_limit * 1000,
    scenarioList,
  };
  if (!ctx.convCmd) throw new RefusalError('R06', 'no module', 'conversation');
  if (request !== null) return playRequest(ctx, request, address ?? '.', { trials, jobs }, store);
  return playScope(ctx, address, { trials, jobs, strict_finding, hasFinder: finding !== null || Boolean(config.modules.finding) }, testOf, store);
}

/** The six options of the bench: each in its form, and each with what it needs (R01 `form`, R01 `together`). */
function refuseOptions({ address, play, request, jobs, trials, scenarios }) {
  if (!Number.isInteger(jobs) || /** @type {number} */ (jobs) < 1) throw new RefusalError('R01', 'form', `jobs: ${jobs}`);
  if (!Number.isInteger(trials) || /** @type {number} */ (trials) < 1) throw new RefusalError('R01', 'form', `trials: ${trials}`);
  if (play) return;
  if (request !== null && address !== null) throw new RefusalError('R01', 'together', 'request: needs play, or no address');
  if (/** @type {number} */ (trials) > 1) throw new RefusalError('R01', 'together', 'trials: needs play');
  if (scenarios !== null) throw new RefusalError('R01', 'together', 'scenarios: needs play');
}

/** The value of --out, made absolute; it lies outside the state. */
function outsideRoot(stateObj, out, standDir) {
  const absOut = isAbsolute(out) ? out : resolve(standDir, out);
  if (stateObj.rootDir && isPathInsideState(absOut, stateObj.rootDir)) {
    throw new RefusalError('R01', 'form', `out: ${out} (inside the state)`);
  }
  return absOut;
}

/** The scenarios of --scenarios, read from the file it names, counted from the folder the call stands in. */
function readScenarios(facts, scenarios, standDir) {
  const absScen = isAbsolute(scenarios) ? scenarios : resolve(standDir, scenarios);
  let rawScen;
  try {
    rawScen = readFileSync(absScen, 'utf8');
  } catch {
    throw new RefusalError('R04', 'not read', scenarios);
  }
  return parseScenarios(rawScen, scenarios, facts);
}

/**
 * --play with --request: the request played on a way of working or a part, `trials` times. The answer is the first
 * trial; the three rates say whether it held at trial 1, at every trial, at some trial.
 */
async function playRequest(ctx, request, targetAddr, { trials, jobs }, store) {
  const facts = ctx.stateObj.facts;
  const isPart = facts.parts.has(targetAddr);
  const tObj = facts.objects.get(targetAddr);
  if (!isPart && (!tObj || tObj.kind !== 'way')) {
    if (tObj) throw new RefusalError('R02', 'kind', `${targetAddr} ${displayKind(tObj.kind)}`);
    if (facts.files.has(targetAddr)) throw new RefusalError('R02', 'kind', `${targetAddr} file`);
    throw namesNothing(facts, targetAddr);
  }

  const tasks = [];
  for (let t = 1; t <= trials; t++) {
    tasks.push(() => playOnce(ctx, { playReq: request, playAddr: targetAddr, exampleAddr: null, trialNo: t, expectedTargets: null }));
  }
  const playItems = await runWithConcurrency(tasks, jobs);
  const t1 = playItems[0].evaluated;
  // Nothing judged at trial 1 (no scenario names the request, no verifier): no rate; else each is all or nothing.
  const rate = (/** @type {boolean} */ held) => (held ? 10000 : 0);
  const judged = t1.holds !== null;
  const result = {
    ...emptyTestResult(),
    request,
    trials,
    pass_at_1_bps: judged ? rate(t1.holds) : null,
    pass_all_k_bps: judged ? rate(playItems.every((p) => p.evaluated.holds)) : null,
    pass_any_k_bps: judged ? rate(playItems.some((p) => p.evaluated.holds)) : null,
    need_recall_bps: t1.need_recall_bps,
    need_precision_bps: t1.need_precision_bps,
    way_of_working: t1.way_of_working,
    played_by: 'module conversation',
    events: t1.events,
    rules: t1.rules,
    applied_not_delivered: t1.applied_not_delivered,
    not_opened: t1.not_opened,
    opened_not_in_need: t1.opened_not_in_need,
    tools_called: t1.tools_called,
    wrote: t1.wrote,
    disk_diff: t1.disk_diff,
    verifier_results: t1.verifier_results,
    scenario_checks: t1.scenario_checks,
  };

  store(result, playItems, playItems[0].module_id);
  return { exit: 0, result, columns: playColumns(t1) };
}

/** The columns of the lists of one play: those it always holds, and those of the lists it filled. */
function playColumns(t1) {
  /** @type {Record<string, string[]>} */
  const columns = {
    events: ['kind', 'subject', 'detail'],
    tools_called: ['tool', 'fits', 'values'],
    wrote: ['path'],
    disk_diff: ['path', 'what'],
  };
  const filled = {
    rules: ['rule', 'description', 'reported'],
    applied_not_delivered: ['rule'],
    not_opened: ['address'],
    opened_not_in_need: ['address'],
    verifier_results: ['verifier_id', 'verdict', 'detail'],
    scenario_checks: ['key', 'subject', 'verdict'],
  };
  for (const [name, names] of Object.entries(filled)) if (t1[name] !== null) columns[name] = names;
  return columns;
}

/**
 * --play alone: the examples of `test` in the scope of the address, then the plays of its examples of finding.
 * Without a module `finding`, an example of finding holds or lacks by its play at trial 1: it counts there, and no
 * longer among those that nothing executed, so that `hold`, `lack` and `finding_not_executed` add up to
 * `finding_examples`; its row of `finding` still says that the module `finding` did not execute it. The call fails
 * when an example of a tool fails, or with --strict-finding when one of finding lacks.
 */
async function playScope(ctx, address, { trials, jobs, strict_finding, hasFinder }, testOf, store) {
  const facts = ctx.stateObj.facts;
  const asideTool = address !== null && !facts.objects.has(address) && address.includes('#tool-') ? toolIncomplete(facts, address) : null;
  if (asideTool !== null) return testOf({ address });
  const routeExList = collectScopeExamples(facts, address ?? '.')
    .filter((e) => e.kind === 'route')
    .sort((a, b) => cmpBytes(a.address, b.address));
  // A play of finding on a partial state is refused before anything runs, as `test` refuses its finder there.
  if (routeExList.length > 0) refuseIncomplete(facts, ctx.catalog);

  const answer = await testOf({ address });
  const plays = await playExamples(ctx, routeExList, { trials, jobs });
  const base = answer.result;
  let { hold, lack, finding_not_executed } = base;
  if (!hasFinder) {
    for (const ok of plays.atTrial1) {
      if (ok) hold++;
      else lack++;
    }
    finding_not_executed -= plays.atTrial1.length;
  }
  const result = {
    ...base,
    hold,
    lack,
    finding_not_executed,
    played: plays.rows.map((r) => (Array.isArray(r) ? { example: r[0], expected: r[1], opened: r[2], verdict: r[3] } : r)),
    trials,
    pass_at_1_bps: plays.pass_at_1_bps,
    pass_all_k_bps: plays.pass_all_k_bps,
    pass_any_k_bps: plays.pass_any_k_bps,
    hint: null,
  };
  store(result, plays.items, plays.items.length > 0 ? plays.items[0].module_id : null);
  const exit = base.failed > 0 || (strict_finding && lack > 0) ? 1 : 0;
  return { exit, result };
}
