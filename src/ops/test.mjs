// Operation `test` (program §2.15): the declared examples in the scope of an address (tools run by their scripts,
// finding handed to the module `finding`), or one request handed to `finding`. Plays by a model, trials, scenarios,
// the Run Store and the strict gate of finding are the bench's (scripts/bench.mjs), outside the program: it calls
// this operation for what `test` computes and adds the plays to the same result.

import { isAbsolute, resolve } from 'node:path';
import { formatFindingRow, RefusalError } from '../core/envelope.mjs';
import { fillMessage } from '../core/messages.mjs';
import { invokeModule } from '../core/subprocess.mjs';
import { cmpBytes } from '../core/order.mjs';
import { isPathAtOrBelowRoot } from '../core/paths.mjs';
import { builtinWayAddresses, resolveFinder } from './find/configured.mjs';
import { finderRegister } from './find/finders.mjs';
import { validateFindingAnswer } from './test/answers.mjs';
import { collectScopeExamples, runFindingExamples, runToolExamples } from './test/examples.mjs';
import { refuseNone, toolIncomplete } from './partial.mjs';

/**
 * The words of the command of `--finding` (program §2.15), cut as a shell cuts them and nothing more: at each run of
 * spaces and tabs outside quotes; between single quotes or double quotes every character stands as written, spaces
 * included, and the quotes are taken away; parts written side by side make one word (`a"b c"` is `ab c`). There is no
 * expansion of any kind, and a backslash is a character like any other, so a path of Windows keeps its separators.
 * A quote left open gives null: the value is outside its form.
 */
export function commandWords(text) {
  const words = [];
  let word = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === ' ' || c === '\t') {
      if (word !== null) words.push(word);
      word = null;
    } else if (c === "'" || c === '"') {
      const close = text.indexOf(c, i + 1);
      if (close === -1) return null;
      word = (word ?? '') + text.slice(i + 1, close);
      i = close;
    } else {
      word = (word ?? '') + c;
    }
  }
  if (word !== null) words.push(word);
  return words;
}

/**
 * Every key of the result of `test`, in its order, each null: each kind of call fills its own. The members of a play
 * (`played` to `scenario_checks`) stay null from `test`; the bench fills them in the same result.
 */
export function emptyTestResult() {
  return {
    request: null,
    tool_examples: null,
    passed: null,
    failed: null,
    not_executed: null,
    held: null,
    differed: null,
    tools: null,
    finding_examples: null,
    finder: null,
    hold: null,
    lack: null,
    finding_not_executed: null,
    finding: null,
    played: null,
    trials: null,
    pass_at_1_bps: null,
    pass_all_k_bps: null,
    pass_any_k_bps: null,
    need_recall_bps: null,
    need_precision_bps: null,
    way_of_working: null,
    played_by: null,
    events: null,
    rules: null,
    applied_not_delivered: null,
    not_opened: null,
    opened_not_in_need: null,
    tools_called: null,
    wrote: null,
    disk_diff: null,
    verifier_results: null,
    scenario_checks: null,
    hint: null,
  };
}

/**
 * `base test [<address>] [--request <text>] [--finding <cmd>] [--finder <name>]` (program §2.15), on a folder on disk.
 * @param {any} stateObj the state read, from disk
 * @param {{ address?: string | null, request?: string | null, finding?: string | null, finder?: string | null }} options
 * @param {any} config the configuration: its modules, finders and time limits @param {Map<string, string>} catalog
 * @param {string} standDir the folder the call is made from
 * @param {{ isServer?: boolean, allowanceLines?: any, allowancesFile?: string | null, skipBuiltInFinder?: boolean }} [server]
 * @returns {Promise<{ exit: number, result: any }>}
 */
export async function opTest(
  stateObj,
  { address = null, request = null, finding = null, finder = null },
  config,
  catalog,
  standDir,
  { isServer = false, allowanceLines = null, allowancesFile = null, skipBuiltInFinder = false } = {}
) {
  if (stateObj.sourceKind !== 'disk') {
    throw new RefusalError('R01', 'source', stateObj.ref.raw);
  }
  if (request !== null && address !== null) throw new RefusalError('R01', 'together', 'request: not with address');
  if (finder !== null && finding !== null) throw new RefusalError('R01', 'together', 'finder: not with finding');
  // AR5 C: on the server neither `--finding` nor `--finder` is accepted; on the CLI `test` judges with the shipped
  // finder by default unless `--finder <name>` or `--finding <cmd>` is given.
  const finderSpec = selectTestFinder({ stateObj, finding, finder, config, standDir, isServer, skipBuiltInFinder, isRequest: request !== null });

  const facts = stateObj.facts;
  refuseNone(facts);

  const ctx = { stateObj, config, catalog, standDir, modTimeoutMs: config.module_time_limit * 1000, allowanceLines, allowancesFile };

  // A tool set aside with its file has no example in the facts: it is not run, and the answer says so with its cause
  // (CONCEPTION 3.1.9, row `test`).
  const asideTool = address !== null && !facts.objects.has(address) && address.includes('#tool-') ? toolIncomplete(facts, address) : null;
  if (asideTool !== null) {
    const result = { ...emptyTestResult(), tool_examples: 1, passed: 0, failed: 0, not_executed: 1, held: 0, differed: 0, tools: [{ example: address, verdict: 'not executed', output: `not run: incomplete ${asideTool.code} ${asideTool.place}` }] };
    return { exit: 0, result };
  }
  if (request !== null) return findRequest(ctx, request, finderSpec);
  return testExamples(ctx, address ?? '.', finderSpec);
}

/**
 * Resolve which finder judges `test`: explicit `--finding <cmd>`, explicit `--finder <name>`, on the server with
 * `--request` the configured `modules.finding` (else null so Studio surfaces R06 `no module`), or the shipped built-in
 * finder by default on the command line.
 * @param {{ stateObj: any, finding: string | null, finder: string | null, config: any, standDir: string, isServer: boolean, skipBuiltInFinder: boolean, isRequest?: boolean }} opts
 * @returns {{ kind: 'builtin', name: string } | { kind: 'module', name: string, command: string[] } | null}
 */
function selectTestFinder({ stateObj, finding, finder, config, standDir, isServer, skipBuiltInFinder, isRequest = false }) {
  if (!isServer && finding !== null) return { kind: 'module', name: finding, command: findingCommand(stateObj, finding, standDir) };
  if (!isServer && finder !== null) return resolveFinder(finder, config);
  if (isServer && isRequest) {
    return Array.isArray(config?.modules?.finding)
      ? { kind: 'module', name: 'finding', command: config.modules.finding }
      : null;
  }
  if (skipBuiltInFinder) return null;
  return { kind: 'builtin', name: finderRegister().shipped.name };
}

/** The command of --finding, cut into words; a word that is a path lies outside the root. */
function findingCommand(stateObj, finding, standDir) {
  const words = commandWords(finding);
  if (words === null || words.length === 0) throw new RefusalError('R01', 'form', finding);
  for (const w of words) {
    if (w.includes('/') || w.includes('\\')) {
      const abs = isAbsolute(w) ? w : resolve(standDir, w);
      if (stateObj.rootDir && isPathAtOrBelowRoot(abs, stateObj.rootDir)) {
        throw new RefusalError('R07', 'inside the root', w);
      }
    }
  }
  return words;
}

/** --request: the selected finder on one sentence, not judged. */
async function findRequest(ctx, request, finderSpec) {
  const facts = ctx.stateObj.facts;
  if (!finderSpec) throw new RefusalError('R06', 'no module', 'finding');
  const found = finderSpec.kind === 'builtin'
    ? builtinWayAddresses(ctx.stateObj, request, finderSpec.name, ctx.catalog)
    : validateFindingAnswer(
      await invokeModule(
        'finding',
        finderSpec.command,
        { module: 'finding', form: 1, request, facts: facts.text },
        { cwd: ctx.standDir, root: ctx.stateObj.rootDir, timeoutMs: ctx.modTimeoutMs }
      ),
      facts
    ).found;
  const returned = found.length ? found.join(', ') : null;
  const result = { ...emptyTestResult(), request, finder: finderSpec.name, finding: [{ example: null, expected: null, returned, verdict: 'not judged' }] };
  return { exit: 0, result };
}

/**
 * The declared examples in the scope of the address: the examples of tools, then those of finding. The call fails
 * when an example of a tool fails; an example of finding that lacks never changes the exit code.
 */
async function testExamples(ctx, targetAddr, finderSpec) {
  const { stateObj, catalog } = ctx;
  const facts = stateObj.facts;

  const scopeExamples = collectScopeExamples(facts, targetAddr);
  const toolExList = scopeExamples.filter((e) => e.kind === 'tool').sort((a, b) => cmpBytes(a.address, b.address));
  const routeExList = scopeExamples.filter((e) => e.kind === 'route').sort((a, b) => cmpBytes(a.address, b.address));

  // A test of finding on a partial state is refused: its answers would rest on things set aside. The refusal prints
  // the error findings that make the state partial (CONCEPTION 3.1.9).
  if (finderSpec && routeExList.length > 0) refuseIncomplete(facts, catalog);
  const tools = await runToolExamples(stateObj, ctx.config, toolExList, { allowanceLines: ctx.allowanceLines ?? null, allowancesFile: ctx.allowancesFile ?? null });
  const found = await runFindingExamples(facts, routeExList, {
    findingCmd: finderSpec?.kind === 'module' ? finderSpec.command : null,
    builtinFind: finderSpec?.kind === 'builtin' ? (/** @type {string} */ req) => builtinWayAddresses(stateObj, req, finderSpec.name, catalog) : null,
    standDir: ctx.standDir,
    root: stateObj.rootDir,
    modTimeoutMs: ctx.modTimeoutMs,
  });
  const { hold, lack, finding_not_executed } = found;
  const { passed, failed, not_executed, held, differed } = tools;
  const result = {
    ...emptyTestResult(),
    tool_examples: toolExList.length,
    passed,
    failed,
    not_executed,
    held,
    differed,
    tools: tools.rows,
    finding_examples: routeExList.length,
    finder: routeExList.length > 0 && finderSpec ? finderSpec.name : null,
    hold,
    lack,
    finding_not_executed,
    finding: found.rows,
    // A call where no example passed, failed, held, differed or lacked says so in its hint, and, where examples of
    // finding were left, what runs them: an answer with no failure is otherwise read as a folder that passed. The exit
    // code does not change.
    hint:
      passed + failed + held + differed === 0 && hold + lack === 0
        ? [fillMessage(catalog.get('hint test none'), { t: not_executed, f: finding_not_executed }),
          ...(finding_not_executed > 0 ? [fillMessage(catalog.get('hint test finder'))] : [])].join(' ')
        : null,
  };
  // A tool of level none or read whose examples did not run (no allowance, not agreed, a gap) fails the call too.
  return { exit: failed + tools.blocked > 0 ? 1 : 0, result };
}

/**
 * The refusal of a test of finding on a partial state (R03 `incomplete`), with the error findings that make the state
 * partial (CONCEPTION 3.1.9); nothing on a valid state.
 */
export function refuseIncomplete(facts, catalog) {
  if (facts.valid) return;
  const first = facts.errorFindings()[0];
  throw new RefusalError('R03', 'incomplete', `${first.code} ${first.place}`, {
    findings: facts.errorFindings().map((f) => formatFindingRow(f, catalog)),
  });
}
