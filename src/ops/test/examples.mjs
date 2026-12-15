// The declared examples of `test` (program §2.15): those in the scope of the address, the examples of tools run by
// their scripts, and the examples of finding handed to the module `finding`.

import { namesNothing } from '../../core/addresses.mjs';
import { RefusalError, refusalWithHint } from '../../core/envelope.mjs';
import { splitRowAddress } from '../../core/facts.mjs';
import { cellForm, fits } from '../../core/m/tool.mjs';
import { toolIncomplete } from '../partial.mjs';
import { inForceOf } from '../state-head.mjs';
import { invokeModule } from '../../core/subprocess.mjs';
import { executeToolScript, getToolInfo } from '../../core/tool-script.mjs';
import { allowancesFile as fileOfAllowances, closureOf, digestOfTool, readAllowances } from '../../core/allowances.mjs';
import { toolEffect } from '../../core/effect.mjs';
import { resolveRealpath } from '../../core/paths.mjs';
import { coverageCell, inPackage, listingLine, noAllowanceArgument, notAgreedCause } from '../../core/run-clause.mjs';
import { validateFindingAnswer } from './answers.mjs';

/**
 * The examples in the scope of an address: all those of a part and the parts below it; those of tools held by a way
 * of working or know-how, and the examples of finding that test it; those of a tool; one example; those of a file of
 * examples. Any other address is refused.
 */
export function collectScopeExamples(facts, addr) {
  if (facts.parts.has(addr)) {
    const inPart = (p) => addr === '.' || p === addr || p.startsWith(addr + '/');
    return facts.examples.filter((e) => inPart(e.part));
  }
  const obj = facts.objects.get(addr);
  if (obj) {
    if (obj.kind === 'way') {
      const toolEx = facts.examples.filter((e) => e.kind === 'tool' && e.address.startsWith(addr + '#'));
      const routeExAddrs = new Set(
        (facts.edgesTo.get(addr) || []).filter((e) => e.label === 'tests').map((e) => e.from)
      );
      const routeEx = facts.examples.filter((e) => e.kind === 'route' && routeExAddrs.has(e.address));
      return [...toolEx, ...routeEx];
    }
    if (obj.kind === 'tool') {
      return facts.examples.filter((e) => e.kind === 'tool' && e.address.startsWith(addr + '['));
    }
    throw new RefusalError('R02', 'kind', addr);
  }
  const singleEx = facts.examples.find((e) => e.address === addr);
  if (singleEx) return [singleEx];
  const fObj = facts.files.get(addr);
  if (fObj) {
    if (fObj.cls === 'examples') {
      return facts.examples.filter((e) => e.file === addr);
    }
    throw new RefusalError('R02', 'kind', addr);
  }
  throw namesNothing(facts, addr);
}

/**
 * Why the examples of a tool are not run, or null (CONCEPTION 4.4, What `test` answers): the refusal `run` would give
 * (`incomplete`, `not yet agreed code`, `no allowance` with d(t) and the `allow` command, `package tool`), `level
 * <level>` above `read`, or `connector`. `test` reads the same allowances by the same test L.
 * @param {any} stateObj @param {string} toolAddr @param {any} toolInfo @param {any[]} mine the allowance lines of
 *   this root
 * @returns {string | null}
 */
function notRunReason(stateObj, toolAddr, toolInfo, mine) {
  const facts = stateObj.facts;
  const incomplete = toolIncomplete(facts, toolAddr);
  if (incomplete !== null) return `not run: incomplete ${incomplete.code} ${incomplete.place}`;
  if (toolInfo.connector !== null) return 'not run: connector';
  const eff = toolEffect(facts, toolAddr);
  if (coverageCell(eff, 'test') === 'never') return `not run: level ${eff.level}`;
  const notAgreed = notAgreedCause(facts, inForceOf(stateObj), toolAddr);
  if (notAgreed !== null) return `not run: not yet agreed code ${notAgreed.argument}`;
  const digest = digestOfTool(facts, toolAddr);
  const listed = listingLine(mine, toolAddr, digest, 'L', inPackage(facts, toolAddr));
  if (listed.packageRefused) return 'not run: package tool';
  if (listed.line === null) return `not run: no allowance ${noAllowanceArgument(mine, toolAddr, eff)} ${digest}: base allow ${toolAddr} --expect ${digest}`;
  return null;
}

/**
 * Each example of a tool, in address order. A tool that is not run gives each example the verdict `not executed` with
 * its cause, and, for a tool of level `none` or `read`, counts as a failure of the call. A tool of level `none` that
 * is run: `failed` when an input does not fit its type, when the script fails or writes no UTF-8, else `passed` when
 * its output, in the form of a cell, is the cell the example expects. A tool of level `read` reads outside the state:
 * its verdicts are `held` and `differed`, counted apart, and never change the exit. A script past its time or one that
 * cannot be read refuses the whole call.
 * @param {any} stateObj @param {any} config @param {any[]} toolExList @param {{ allowanceLines?: any[] | null,
 *   allowancesFile?: string | null }} [opts]
 */
export async function runToolExamples(stateObj, config, toolExList, { allowanceLines = null, allowancesFile = null } = {}) {
  const facts = stateObj.facts;
  const counts = { passed: 0, failed: 0, not_executed: 0, held: 0, differed: 0, blocked: 0 };
  const rows = [];
  const verdict = (ex, what, output) => {
    counts[what === 'not executed' ? 'not_executed' : what]++;
    rows.push({ example: ex.address, verdict: what, output });
  };
  const mine = toolExList.length === 0 ? [] : (allowanceLines ?? readAllowances(fileOfAllowances(allowancesFile), resolveRealpath(stateObj.rootDir)).mine);
  // Why a tool is not run is a function of the tool, asked once for all its examples.
  /** @type {Map<string, string | null>} */
  const reasons = new Map();
  // A tool of level none or read that is not run is a test that did not pass: the call exits 1.
  const block = (/** @type {string} */ toolAddr, /** @type {any} */ toolInfo) => {
    const level = toolEffect(facts, toolAddr).level;
    if ((level === 'none' || level === 'read') && toolInfo.connector === null) counts.blocked++;
  };
  for (const ex of toolExList) {
    const { base: toolAddr } = splitRowAddress(ex.address);
    const toolInfo = getToolInfo(facts, toolAddr);
    const tRows = facts.rowsByTable.get(toolAddr) || [];
    // The facts give every example of a tool a `row` line with one cell per input and the `gives` cell (format 3.7,
    // The `row` line); a row that lacks or has other cells is a defect of the facts, never an example run on guesses.
    const exRow = tRows.find((r) => r.kind === 'row' && r.line === ex.line);
    if (!exRow) throw new Error(`the facts hold no row line ${ex.line} for the example ${ex.address}`);
    const cells = exRow.cells;
    if (cells.length !== toolInfo.inputs.length + 1) {
      throw new Error(`the row of the example ${ex.address} has ${cells.length} cells, not one per input and gives (${toolInfo.inputs.length + 1})`);
    }
    const inputVals = cells.slice(0, -1);
    const expectedGives = cells[cells.length - 1];

    if (!reasons.has(toolAddr)) reasons.set(toolAddr, notRunReason(stateObj, toolAddr, toolInfo, mine));
    const notRun = /** @type {string | null} */ (reasons.get(toolAddr));
    if (notRun !== null) {
      verdict(ex, 'not executed', notRun);
      block(toolAddr, toolInfo);
      continue;
    }
    const badInput = misfitInput(toolInfo, inputVals);
    if (badInput !== null) {
      verdict(ex, 'failed', badInput);
      continue;
    }

    const level = toolEffect(facts, toolAddr).level;
    const execRes = await executeToolScript({
      rootDir: stateObj.rootDir,
      toolInfo,
      closure: closureOf(facts, toolAddr),
      values: inputVals,
      config,
      level,
    });
    if (execRes.status === 'no_interpreter') {
      verdict(ex, 'not executed', `not run: no interpreter ${execRes.argument}`);
      block(toolAddr, toolInfo);
      continue;
    }
    if (execRes.status === 'unsafe') throw refusalWithHint('R04', 'not read', execRes.ancestor, 'hint run unsafe cache');
    if (execRes.status === 'not_agreed') {
      verdict(ex, 'not executed', `not run: not yet agreed code ${execRes.path}`);
      block(toolAddr, toolInfo);
      continue;
    }
    if (execRes.status === 'not_read') {
      throw new RefusalError('R04', 'not read', execRes.scriptPath);
    }
    const read = level === 'read';
    // A run past its time limit is a result, never a refusal (Part 1, I.6.4): the example did not give its row.
    if (execRes.status === 'time_limit') {
      verdict(ex, read ? 'differed' : 'failed', `stopped at the time limit, ${execRes.limit} s`);
      continue;
    }
    if (execRes.code !== 0) {
      verdict(ex, read ? 'differed' : 'failed', execRes.code === null ? `signal ${execRes.signal}` : `code ${execRes.code}`);
      continue;
    }
    if (execRes.output === null) {
      verdict(ex, read ? 'differed' : 'failed', 'not UTF-8');
      continue;
    }
    const normOut = cellForm(Buffer.from(execRes.output, 'utf8'));
    const same = normOut === expectedGives;
    verdict(ex, read ? (same ? 'held' : 'differed') : same ? 'passed' : 'failed', normOut);
  }
  return { ...counts, rows };
}

/** The first input of a tool that its value does not fit, as `<name>: <value> is no <type>`, or null. */
function misfitInput(toolInfo, inputVals) {
  for (let i = 0; i < toolInfo.inputs.length; i++) {
    const inp = toolInfo.inputs[i];
    const val = inputVals[i] ?? '';
    if (!fits(inp.type, val)) return `${inp.name}: ${val} is no ${inp.type}`;
  }
  return null;
}

/** The ways of working an example of finding tests: none means that the request finds none. */
export function testedTargets(facts, exAddress) {
  return (facts.edgesFrom.get(exAddress) || []).filter((e) => e.label === 'tests').map((e) => e.to);
}

/**
 * Each example of finding, judged by the built-in finder or handed to the module `finding` one after the other: it
 * holds when the finder returns every way of working the example tests (or none, for an example that tests none).
 * Without a finder none is executed. The module is started from the folder the call stands in, and is never a program
 * found in the root of the folder tested.
 * @param {any} facts @param {any[]} routeExList
 * @param {{ findingCmd: string[] | null, builtinFind?: ((req: string) => string[]) | null, standDir: string, root: string | null, modTimeoutMs: number }} opts
 */
export async function runFindingExamples(facts, routeExList, { findingCmd, builtinFind = null, standDir, root, modTimeoutMs }) {
  const counts = { hold: 0, lack: 0, finding_not_executed: 0 };
  const rows = [];
  for (const ex of routeExList) {
    const targets = testedTargets(facts, ex.address);
    if (!findingCmd && !builtinFind) {
      counts.finding_not_executed++;
      rows.push({ example: ex.address, expected: ex.expected, returned: null, verdict: 'not executed' });
      continue;
    }
    const found = builtinFind
      ? builtinFind(ex.input)
      : validateFindingAnswer(
        await invokeModule(
          'finding',
          findingCmd,
          { module: 'finding', form: 1, request: ex.input, facts: facts.text },
          { cwd: standDir, root, timeoutMs: modTimeoutMs }
        ),
        facts
      ).found;
    const retSet = new Set(found);
    const ok = targets.length === 0 ? found.length === 0 : targets.every((t) => retSet.has(t));
    if (ok) counts.hold++;
    else counts.lack++;
    rows.push({ example: ex.address, expected: ex.expected, returned: found.length ? found.join(', ') : null, verdict: ok ? 'holds' : 'lacks' });
  }
  return { ...counts, rows };
}
