// The plays of the bench (scripts/bench.mjs `--play`, program §2.15): the module `conversation` plays a request in a
// sandbox, the verifiers judge the sandbox, and the events of the play are read against what the way of working needs.

import { existsSync, rmSync } from 'node:fs';
import { runWithConcurrency } from '../../src/core/concurrency.mjs';
import { fits } from '../../src/core/m/tool.mjs';
import { invokeModule } from '../../src/core/subprocess.mjs';
import { getToolInfo } from '../../src/core/tool-script.mjs';
import { opAt } from '../../src/ops/at.mjs';
import { testedTargets } from '../../src/ops/test/examples.mjs';
import { validateConversationAnswer, validateVerifierAnswer } from './answers.mjs';
import { computeSandboxDiskDiff, createCowSandbox } from './sandbox.mjs';

/**
 * One play: a sandbox of the root, the module `conversation` on the request, the disk read back, each verifier in the
 * order of the configuration, then the evaluation. The sandbox is removed whatever happens.
 *
 * `ctx`: { stateObj, config, catalog, standDir, convCmd, modTimeoutMs, scenarioList }.
 */
export async function playOnce(ctx, { playReq, playAddr, exampleAddr, trialNo, expectedTargets }) {
  const { stateObj, config, catalog, standDir, convCmd, modTimeoutMs, scenarioList } = ctx;
  const facts = stateObj.facts;
  const t0 = Date.now();
  const sandboxDir = createCowSandbox(stateObj.rootDir, stateObj.files);
  try {
    const convAns = validateConversationAnswer(
      await invokeModule(
        'conversation',
        convCmd,
        { module: 'conversation', form: 1, folder: sandboxDir, request: playReq, address: playAddr },
        { cwd: standDir, root: stateObj.rootDir, timeoutMs: modTimeoutMs }
      ),
      facts
    );

    const diskDiff = computeSandboxDiskDiff(sandboxDir, stateObj.files);
    const verifierResults = [];
    for (const vf of config.verifiers) {
      const vfTimeoutMs = (vf.time_limit ?? config.time_limit) * 1000;
      const vfAns = await invokeModule(
        `verifier:${vf.id}`,
        vf.command,
        { module: 'verifier', form: 1, id: vf.id, folder: sandboxDir, address: playAddr, request: playReq },
        { cwd: standDir, root: stateObj.rootDir, timeoutMs: vfTimeoutMs }
      );
      verifierResults.push(validateVerifierAnswer(vfAns, vf.id));
    }

    const matchedScenario =
      exampleAddr !== null
        ? scenarioList.find((s) => s.example === exampleAddr) || null
        : scenarioList.find((s) => s.request === playReq) || null;

    const evaluated = evaluatePlay({
      facts,
      stateObj,
      startAddress: playAddr,
      events: convAns.events,
      diskDiff,
      verifierResults,
      scenario: matchedScenario,
      expectedTargets,
      catalog,
    });

    return {
      example: exampleAddr,
      request: playReq,
      trial: trialNo,
      duration_ms: Date.now() - t0,
      module_id: convAns.module_id || convCmd.join(' '),
      evaluated,
    };
  } finally {
    removeSandbox(sandboxDir);
  }
}

/**
 * The sandbox removed. One that cannot be removed changes no answer, but it is a copy of the person's folder left in
 * the temporary folder: standard error names it, so that it can be removed by hand.
 */
function removeSandbox(sandboxDir) {
  try {
    rmSync(sandboxDir, { recursive: true, force: true });
  } catch (err) {
    process.stderr.write(`bench: the sandbox ${sandboxDir} could not be removed (${err.code || err.message}); remove it by hand.\n`);
    return;
  }
  if (existsSync(sandboxDir)) {
    process.stderr.write(`bench: the sandbox ${sandboxDir} is still there after its removal; remove it by hand.\n`);
  }
}

/**
 * What a play did, read from its events: the addresses opened (and the ways of working among them), the rules
 * reported as applied, the calls of tools and the files written, each in the order of the events.
 */
function readEvents(facts, events) {
  const seen = { opened: new Set(), openedWays: new Set(), applied: new Set() };
  const read = { openedList: [], openedWays: [], appliedList: [], calledEvents: [], wroteList: [] };
  for (const [kind, subject, detail] of events) {
    if (kind === 'opened') {
      if (!seen.opened.has(subject)) {
        seen.opened.add(subject);
        read.openedList.push(subject);
      }
      const o = facts.objects.get(subject);
      if (o && o.kind === 'way' && !seen.openedWays.has(subject)) {
        seen.openedWays.add(subject);
        read.openedWays.push(subject);
      }
    } else if (kind === 'applied') {
      if (!seen.applied.has(subject)) {
        seen.applied.add(subject);
        read.appliedList.push(subject);
      }
    } else if (kind === 'called') {
      read.calledEvents.push({ tool: subject, values: JSON.parse(detail) });
    } else if (kind === 'wrote') {
      read.wroteList.push(subject);
    }
  }
  return { ...read, openedSet: seen.opened, openedWaySet: seen.openedWays, appliedSet: seen.applied };
}

/**
 * The play against what its way of working needs, as `at --body` gives it: the rules delivered and whether each was
 * reported as applied, the rules applied that are not delivered, what it needs and was not opened, what was opened and
 * it does not need, and the recall and precision of the opened against the needed, in basis points.
 */
function againstNeed(stateObj, catalog, wayOfWorking, { openedSet, openedList, appliedSet, appliedList }) {
  // `at` on one way of working gives its delivered rules and, under `texts`, every member of its need in order.
  const atRes = opAt(stateObj, { addresses: [wayOfWorking] }, catalog).result;
  const delRules = atRes.delivered || [];
  const delSet = new Set(delRules.map((d) => d[0]));
  const needOrdered = (atRes.texts || []).map((t) => t.address);
  const needSet = new Set(needOrdered);
  let inter = 0;
  for (const a of needSet) if (openedSet.has(a)) inter++;
  return {
    rules: delRules.map(([r, desc]) => [r, desc, appliedSet.has(r) ? 'applied' : 'not reported']),
    applied_not_delivered: appliedList.filter((r) => !delSet.has(r)).map((r) => [r]),
    not_opened: needOrdered.filter((a) => !openedSet.has(a)).map((a) => [a]),
    opened_not_in_need: openedList.filter((a) => !needSet.has(a)).map((a) => [a]),
    need_recall_bps: needSet.size === 0 ? 10000 : Math.floor((inter * 10000) / needSet.size),
    need_precision_bps: openedSet.size === 0 ? 10000 : Math.floor((inter * 10000) / openedSet.size),
  };
}

const NO_NEED = {
  rules: null,
  applied_not_delivered: null,
  not_opened: null,
  opened_not_in_need: null,
  need_recall_bps: null,
  need_precision_bps: null,
};

/**
 * Each call of a tool against the inputs of the tool: `fits`, or the name of the first input with no value, or the
 * first value with no input, or the first value that does not fit its type.
 */
function toolCallFits(facts, { tool, values }) {
  const tInfo = getToolInfo(facts, tool);
  let fitStr = 'fits';
  if (values.length < tInfo.inputs.length) {
    fitStr = tInfo.inputs[values.length].name;
  } else if (values.length > tInfo.inputs.length) {
    fitStr = values[tInfo.inputs.length];
  } else {
    for (let i = 0; i < tInfo.inputs.length; i++) {
      if (!fits(tInfo.inputs[i].type, values[i])) {
        fitStr = `${tInfo.inputs[i].name}: ${values[i]} is no ${tInfo.inputs[i].type}`;
        break;
      }
    }
  }
  return [tool, fitStr, values.map((v) => [v])];
}

/**
 * The checks of a scenario, key by key in the order must_open, must_apply, must_call, must_not_write. A rule to apply
 * is `not reported` when the play reported no rule at all; the play writes nothing when it reported no write and the
 * sandbox did not change.
 */
function scenarioChecks(scenario, { openedSet, appliedList, appliedSet, calledEvents, wroteList }, diskDiff) {
  const checks = [];
  if (scenario.must_open) {
    for (const s of scenario.must_open) checks.push(['must_open', s, openedSet.has(s) ? 'holds' : 'lacks']);
  }
  if (scenario.must_apply) {
    for (const r of scenario.must_apply) {
      const verdict = appliedList.length === 0 ? 'not reported' : appliedSet.has(r) ? 'holds' : 'lacks';
      checks.push(['must_apply', r, verdict]);
    }
  }
  if (scenario.must_call) {
    const calledSet = new Set(calledEvents.map((c) => c.tool));
    for (const t of scenario.must_call) checks.push(['must_call', t, calledSet.has(t) ? 'holds' : 'lacks']);
  }
  if (scenario.must_not_write) {
    const ok = wroteList.length === 0 && diskDiff.length === 0;
    checks.push(['must_not_write', null, ok ? 'holds' : 'lacks']);
  }
  return checks;
}

/**
 * Whether the play holds; null when nothing judges it. It lacks when it opened a way of working that it should not
 * (for an example that tests none, any), when it did not open one it should, when a check of its scenario lacks, or
 * when a verifier failed or erred.
 */
function playHolds({ expectedTargets, scenario_checks, verifierResults, openedWays, openedWaySet }) {
  const hasVerifiers = verifierResults && verifierResults.length > 0;
  const judged = expectedTargets !== null || scenario_checks !== null || hasVerifiers;
  if (!judged) return null;
  let holds = true;
  if (expectedTargets !== null) {
    if (expectedTargets.length === 0) {
      if (openedWays.length > 0) holds = false;
    } else {
      for (const t of expectedTargets) {
        if (!openedWaySet.has(t)) holds = false;
      }
    }
  }
  if (scenario_checks && scenario_checks.some((c) => c[2] === 'lacks')) holds = false;
  if (verifierResults && verifierResults.some((v) => v[1] === 'failed' || v[1] === 'error')) holds = false;
  return holds;
}

/**
 * The evaluation of a play. Its way of working is the address played when that is one, else the first way it
 * opened. `expectedTargets` is null for a request, else the ways of working the example tests (empty for none).
 */
function evaluatePlay({ facts, stateObj, startAddress, events, diskDiff, verifierResults, scenario, expectedTargets, catalog }) {
  const read = readEvents(facts, events);
  const startObj = facts.objects.get(startAddress);
  const wayOfWorking = startObj && startObj.kind === 'way' ? startAddress : (read.openedWays[0] ?? null);
  const need = wayOfWorking ? againstNeed(stateObj, catalog, wayOfWorking, read) : NO_NEED;
  const tools_called = read.calledEvents.map((c) => toolCallFits(facts, c));
  const scenario_checks = scenario ? scenarioChecks(scenario, read, diskDiff) : null;
  const hasVerifiers = verifierResults && verifierResults.length > 0;
  const holds = playHolds({ expectedTargets, scenario_checks, verifierResults, openedWays: read.openedWays, openedWaySet: read.openedWaySet });
  return {
    way_of_working: wayOfWorking,
    openedWays: read.openedWays,
    openedList: read.openedList,
    appliedList: read.appliedList,
    events,
    rules: need.rules,
    applied_not_delivered: need.applied_not_delivered,
    not_opened: need.not_opened,
    opened_not_in_need: need.opened_not_in_need,
    tools_called,
    wrote: read.wroteList.map((p) => [p]),
    wrotePaths: read.wroteList,
    disk_diff: diskDiff,
    verifier_results: hasVerifiers ? verifierResults : null,
    scenario_checks,
    need_recall_bps: need.need_recall_bps,
    need_precision_bps: need.need_precision_bps,
    holds,
  };
}

/**
 * The plays of the examples of finding, `trials` times each, at most `jobs` at once. An example holds at trial 1, at
 * every trial, or at some trial; the three rates are counted over the examples in basis points.
 */
export async function playExamples(ctx, routeExList, { trials, jobs }) {
  const facts = ctx.stateObj.facts;
  const tasks = [];
  for (const ex of routeExList) {
    const targets = testedTargets(facts, ex.address);
    for (let t = 1; t <= trials; t++) {
      tasks.push(() => playOnce(ctx, { playReq: ex.input, playAddr: ex.part, exampleAddr: ex.address, trialNo: t, expectedTargets: targets }));
    }
  }
  const items = await runWithConcurrency(tasks, jobs);
  const byEx = new Map();
  for (const it of items) {
    if (!byEx.has(it.example)) byEx.set(it.example, []);
    byEx.get(it.example).push(it);
  }

  const rows = [];
  const atTrial1 = [];
  let t1Hold = 0;
  let allKHold = 0;
  let anyKHold = 0;
  for (const ex of routeExList) {
    const exItems = (byEx.get(ex.address) || []).sort((a, b) => a.trial - b.trial);
    const t1 = exItems[0]?.evaluated;
    const t1Ok = Boolean(t1 && t1.holds);
    if (t1Ok) t1Hold++;
    if (exItems.length > 0 && exItems.every((p) => p.evaluated.holds)) allKHold++;
    if (exItems.some((p) => p.evaluated.holds)) anyKHold++;
    atTrial1.push(t1Ok);
    const openedStr = t1 && t1.openedWays.length ? t1.openedWays.join(', ') : null;
    rows.push([ex.address, ex.expected, openedStr, t1Ok ? 'holds' : 'lacks']);
  }
  const rate = (n) => (routeExList.length > 0 ? Math.floor((n * 10000) / routeExList.length) : null);
  return {
    items,
    rows,
    atTrial1,
    pass_at_1_bps: rate(t1Hold),
    pass_all_k_bps: rate(allKHold),
    pass_any_k_bps: rate(anyKHold),
  };
}
