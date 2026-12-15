// Operation `run` (Part 1 of the program text, I.5.10 and I.6): one tool of the state run on values given by name,
// under the run clause. Before its own tests stand the general ones (the words of the call, the source, a state
// `none`); then, in this order, the first that fails being the refusal: 1. the address names a tool; 2. the values
// and the options (a value alone or two values for one input, a value outside its type, a missing value, a witness of
// another form, `--env` on a tool of level `none`); 3. the allowance file; 4. X1 (a gap, then the agreed bytes), X3,
// X2; 5. for a script, the interpreter and the private copy. A connector is never executed: when the clause holds,
// the call is printed for the harness to make.

import { randomUUID } from 'node:crypto';
import { allowancesFile as fileOfAllowances, closureOf, digestOfTool, readAllowances, today } from '../core/allowances.mjs';
import { userConfigDir } from '../core/config.mjs';
import { toolEffect } from '../core/effect.mjs';
import { RefusalError, refusalWithHint, stateContext } from '../core/envelope.mjs';
import { factsOfTree } from '../core/inforce.mjs';
import { fillMessage } from '../core/messages.mjs';
import { headEntry } from '../core/next.mjs';
import { fits } from '../core/m/tool.mjs';
import { cmpBytes } from '../core/order.mjs';
import { resolveRealpath } from '../core/paths.mjs';
import { allowanceOf, isRunWitness, noAllowanceArgument, runWitness, toolBytesNow } from '../core/run-clause.mjs';
import { appendRunOutcome, appendRunStarted, inspectRunLog, logValues, RUN_LOG_LEVELS } from '../core/run-log.mjs';
import { readDiskTree } from '../core/sources.mjs';
import { RUN_IN_COPY } from '../core/tool-copy.mjs';
import { executeToolScript, getToolInfo, RESERVED_ENV } from '../core/tool-script.mjs';
import { environmentOf } from '../core/tool-sandbox.mjs';
import { attestAtTerminal } from '../core/attest.mjs';
import { closeRun, openRun } from '../core/wrote.mjs';
import { runForm } from './forms/run.mjs';
import { refuseNone } from './partial.mjs';
import { firstStop } from './run-stop.mjs';
import { inForceOf } from './state-head.mjs';

/** The levels around whose call the program reads what the tool wrote (I.6.5); `unknown` makes no claim, so it is read too. */
const WRITING_LEVELS = new Set(['local', 'external', 'attest', 'unknown']);

/**
 * The values of a call matched to the inputs of the tool, in the order of its `Input:` lines (I.5.10). A value is
 * `<name>=<value>` where the text before its first `=` names an input; else it is a value alone, which serves a tool
 * with one input. A value alone for a tool of several inputs, or two values for one input, is R01 `form`, argument the
 * value; a value outside its type R01 `form`, argument the value; then a missing value R01 `missing`, argument the
 * names of the missing inputs. Each R01 carries the hint `hint value run`.
 * @param {Array<{ name: string, type: string }>} inputs @param {string[]} words
 * @returns {string[]}
 */
function valuesByName(inputs, words) {
  const names = inputs.map((i) => i.name);
  /** @type {Map<string, string>} */
  const given = new Map();
  for (const w of words) {
    const v = valueOf(w, names);
    if (v === null || given.has(v.name)) throw refusalWithHint('R01', 'form', w, 'hint value run');
    given.set(v.name, v.value);
  }
  for (const inp of inputs) {
    const v = given.get(inp.name);
    if (v !== undefined && !fits(inp.type, v)) throw refusalWithHint('R01', 'form', v, 'hint value run');
  }
  const missing = names.filter((n) => !given.has(n));
  if (missing.length) throw refusalWithHint('R01', 'missing', missing.join(', '), 'hint value run');
  return names.map((n) => /** @type {string} */ (given.get(n)));
}

/**
 * The input a word gives a value to, and that value: `<name>=<value>` where the name is an input's, else a value alone
 * for the one input of a tool; null for a value alone where the tool has several inputs.
 * @param {string} word @param {string[]} names
 * @returns {{ name: string, value: string } | null}
 */
function valueOf(word, names) {
  const eq = word.indexOf('=');
  if (eq !== -1 && names.includes(word.slice(0, eq))) return { name: word.slice(0, eq), value: word.slice(eq + 1) };
  return names.length === 1 ? { name: names[0], value: word } : null;
}

/**
 * Test 2 of `run`: the values of the call matched to the inputs of the tool, a witness of the run form, and the
 * names of `--env` (none for a tool of level `none`, none reserved). Throws the refusal of the first that fails.
 * @param {any} facts @param {string} address
 * @param {{ values: string[], expect: string | null, env: string[] }} call
 */
function checkedCall(facts, address, { values, expect, env }) {
  const toolInfo = getToolInfo(facts, address);
  const ordered = valuesByName(toolInfo.inputs, values);
  if (expect !== null && !isRunWitness(expect)) throw refusalWithHint('R01', 'form', expect, 'hint expect');
  const eff = toolEffect(facts, address);
  if (env.length && eff.level === 'none') throw new RefusalError('R01', 'together', 'env: a tool of level none takes no variable');
  const reserved = env.find((name) => RESERVED_ENV.has(process.platform === 'win32' ? name.toUpperCase() : name));
  if (reserved !== undefined) throw new RefusalError('R01', 'form', reserved);
  return { toolInfo, ordered, eff };
}

/** The hint of R06 `no allowance`: the line to add on the server, else the call of `allow`. @param {string} door @param {boolean} writes */
function noAllowanceHint(door, writes) {
  if (door === 'server') return 'hint run no allowance server';
  return writes ? 'hint run no allowance local' : 'hint run no allowance';
}

/** Whether a word holds a control character: such an argument enters no call (I.4.3). @param {string} w */
const hasControl = (w) => [...w].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f);

/**
 * `base run <tool> [<value>...] [--expect <run witness>] [--env <name>]... [--allowances <file>]`.
 * @param {any} stateObj the state read, from disk
 * @param {{ address: string, values?: string[], expect?: string | null, env?: string[], allowances?: string | null }} options
 * @param {any} config the configuration: interpreters, `time_limit`, `attest_time_limit`
 * @param {{ passStderr?: boolean, catalog?: any, door?: 'cli' | 'server', allowanceLines?: any[] | null,
 *   allowancesFile?: string | null, witnessPrinted?: ((w: string) => boolean) | null, inCopy?: boolean, onProgress?: ((p: any) => void) | null }} [io]
 * @returns {Promise<{ exit: 0|1, result: any, leaves?: any, head?: any[] }>}
 */
export async function opRun(stateObj, { address, values = [], expect = null, env = [] }, config, { passStderr = true, catalog = null, door = 'cli', allowanceLines = null, allowancesFile = null, witnessPrinted = null, inCopy = RUN_IN_COPY, onProgress = null } = {}) {
  if (catalog === null) throw new Error('run: no table of messages was given');
  if (stateObj.sourceKind !== 'disk') throw new RefusalError('R01', 'source', stateObj.ref.raw);
  const facts = stateObj.facts;
  refuseNone(facts);

  // 1. The address; 2. the values and the options, on every door as I.5.10 reads them: `<name>=<value>`, or a value
  // alone for a tool of one input; 3. the allowance file, read on the command line whatever the cell (the server read
  // its own at its start); 4. X1, X3 and X2 (I.6.3). The order is firstStop's, which the gates of `at` print.
  const realRoot = resolveRealpath(stateObj.rootDir);
  /** @type {{ toolInfo: any, ordered: string[], eff: any } | null} */
  let checked = null;
  const stop = firstStop(facts, address, {
    door,
    catalog,
    held: () => inForceOf(stateObj),
    lines: () => allowanceLines ?? (door === 'cli' ? readAllowances(fileOfAllowances(allowancesFile), realRoot).mine : []),
    call: () => { checked = checkedCall(facts, address, { values, expect, env }); },
  });
  if ('refusal' in stop) throw stop.refusal;
  const { toolInfo, ordered, eff } = /** @type {{ toolInfo: any, ordered: string[], eff: any }} */ (/** @type {unknown} */ (checked));

  const digest = digestOfTool(facts, address);
  const witness = runWitness(digest, address, ordered, env);
  const closure = closureOf(facts, address);
  const writes = WRITING_LEVELS.has(eff.level);
  const once = eff.level === 'external' && !eff.marks.includes('idempotent');
  /** The result of I.5.10 before the call: nothing allowed it yet and nothing ran, so `wrote` is null under a refusal. */
  const shown = {
    tool: address,
    connector: toolInfo.connector,
    inputs: toolInfo.inputs.map((/** @type {any} */ inp, /** @type {number} */ i) => [inp.name, ordered[i]]),
    effect: toolInfo.effect ?? 'unknown',
    script: toolInfo.connector === null ? toolInfo.scriptPath : null,
    closure: { files: closure.length, bytes: closure.reduce((n, f) => n + f.size, 0) },
    digest,
    allowance: null,
    environment: null,
    env: [...env].sort(cmpBytes),
    executed: null,
    code: null,
    output: null,
    wrote: null,
    witness: null,
  };
  const valueWords = shown.inputs.map(([name, value]) => `${name}=${value}`).join(' ');
  /**
   * A refusal of X2 or X3: it keeps the result of I.5.10, so that a person is shown what would run, and the sentence
   * of its `next:` entry `run-refused` is the hint of its cause (I.4.4); `call` is given under `call not shown` alone.
   * @param {string} cause @param {string} argument @param {string | null} hintKey
   * @param {{ witness?: string | null, call?: string[] | null }} [more]
   */
  const refused = (cause, argument, hintKey, { witness: shownWitness = null, call = null } = {}) => {
    const { result } = runForm({ ...shown, witness: shownWitness });
    const err = /** @type {any} */ (new RefusalError('R06', cause, argument, { result }));
    if (hintKey !== null) {
      err.nextText = fillMessage(catalog.get(hintKey), {
        address, digest, witness, values: valueWords,
        line: JSON.stringify(['allow', realRoot, address, today(), [[address, digest]]]),
      });
    }
    err.nextCall = call;
    return err;
  };

  if ('unmet' in stop) {
    if (stop.unmet === 'no allowance') throw refused('no allowance', noAllowanceArgument(stop.lines, address, eff), noAllowanceHint(door, writes));
    throw refused(stop.unmet, address, stop.unmet === 'package tool' ? 'hint run package tool' : 'hint run attest');
  }
  const { cell, line } = stop;
  if (expect !== null && expect !== witness) throw refused('witness mismatch', 'call', null);
  // On the server a witness the clause needs is one the server printed and no call used yet (`witnessPrinted` takes
  // it away): one it never printed, or one used, is a call not shown, and the refusal prints it again.
  const shownBefore = expect !== null && (cell !== 'L+witness' || witnessPrinted === null || witnessPrinted(expect));
  if ((cell === 'witness' || cell === 'L+witness') && !shownBefore) {
    const words = ['run', address, ...values, ...env.flatMap((n) => ['--env', n]), ...(allowancesFile !== null ? ['--allowances', allowancesFile] : []), '--expect', witness];
    throw refused('call not shown', `${valueWords} ${witness}`, door === 'server' ? 'hint run call not shown server' : 'hint run call not shown', {
      witness, call: words.some(hasControl) ? null : words,
    });
  }
  let allowance = allowanceOf(line, witness);
  if (cell === 'terminal') {
    const printed = toolBytesNow(stateObj.rootDir, facts, address);
    const said = await attestAtTerminal(
      { tool: address, effect: toolInfo.effect, script: shown.script, code: `${shown.closure.files} files, ${shown.closure.bytes} bytes`, digest },
      witness,
      config.attest_time_limit,
      (code) => fillMessage(catalog.get('attest prompt'), { code }),
    );
    if (said === 'no terminal') throw refused('attest needs a person', address, 'hint run attest');
    if (said !== 'yes') throw refused('not attested', address, null);
    // The code was typed: d(t) and the witness are computed again, and a byte of the tool that moved since the print
    // refuses the call.
    if (toolBytesNow(stateObj.rootDir, facts, address) !== printed) throw refused('witness mismatch', 'tool', null);
    allowance = { by: 'attested', subject: witness, date: null };
  }
  // The run witness stands where the level asks for one or the call gave it.
  const shownWitness = eff.level === 'attest' || once || expect !== null ? witness : null;

  // A connector is never executed by a program: the call is printed for the harness.
  if (toolInfo.connector !== null) {
    const result = { ...shown, allowance, executed: 'no', wrote: writes ? [] : null, witness: shownWitness, next: `${fillMessage(catalog.get('hint run connector'))} ${fillMessage(catalog.get('hint run result'))}` };
    return { exit: 0, result };
  }

  // 5. The interpreter and the private copy, then the call. A run of a writing level holds kept.lock from before it
  // reads the folder until its return has placed, and leaves a record of itself that the return removes; what the
  // tool wrote is returned on every exit, a refusal, a defect and a stop by a signal included, against the agreed
  // state read before it started (I.6.5). Every run of level local, external or attest is logged locally before the
  // act and again with its outcome (X330).
  return executeLoggedRun({
    stateObj, address, toolInfo, closure, ordered, env, eff, writes, once, door, realRoot,
    digest, shown, allowance, shownWitness, passKey: expect !== null || cell === 'terminal' ? witness : null,
    config, catalog, inCopy, passStderr, onProgress,
  });
}

/** Format a caught run error as a refusal label for the local run-log. @param {unknown} err */
const refusalLabelOf = (err) => (err instanceof RefusalError ? `${err.code} ${err.refusalCause}` : 'defect');

/**
 * What the outcome line says the tool did, from what its script call answered: `yes` once it ran (its output too long
 * to keep included), `interrupted` once it was stopped, null where it never started.
 * @param {any} execRes
 * @returns {'yes' | 'interrupted' | null}
 */
function executedOf(execRes) {
  if (!execRes) return null;
  if (execRes.status === 'ran' || execRes.status === 'not_read') return 'yes';
  return execRes.status === 'time_limit' || execRes.status === 'stopped' ? 'interrupted' : null;
}

/**
 * Finish and log a completed, errored, or signal-stopped run after `close()` has settled writes. The outcome line says
 * what the tool did, whatever the answer; one the log does not take leaves the answer as it is, with the remark
 * `kept-state-not-verified`, argument `run log` (I.3.8): a run whose tool ran is never refused for its log.
 */
async function finalizeLoggedRun(/** @type {any} */ { log, execErr, execRes, stop, wrote, head, shown, allowance, shownWitness, once, config, catalog, stateObj, passStderr }) {
  const wroteCount = (wrote ?? []).length;
  const executed = executedOf(execRes);
  const ended = async (/** @type {Record<string, unknown>} */ outcome) => {
    if (!(await endRunLog(log, { executed, wrote_count: wroteCount, ...outcome }))) head.push(headEntry('kept-state-not-verified', ['run log']));
  };
  /** @param {unknown} err @returns {never} */
  const refuse = (err) => {
    if (head.length && err instanceof RefusalError) /** @type {any} */ (err).head = head;
    throw err;
  };
  if (execErr !== null) {
    await ended({ exit: 1, code: null, refusal: refusalLabelOf(execErr) });
    refuse(execErr);
  }
  if (stop.isStopped()) {
    await ended({ executed: 'interrupted', exit: 1, code: null, refusal: null });
    stop.raise(wroteCount);
  }
  let out;
  try {
    out = finishRunAnswer({ execRes, wrote, shown, allowance, shownWitness, once, config, catalog, stateObj, head, passStderr });
  } catch (err) {
    await ended({ exit: 1, code: null, refusal: refusalLabelOf(err) });
    refuse(err);
  }
  await ended({ executed: out.result.executed, exit: out.exit, code: out.result.code, refusal: null });
  return head.length ? { ...out, head } : out;
}

/** Open a writing run under lock, logging a refusal to the local run-log on failure. */
async function openLoggedRun(/** @type {any} */ { writes, stateObj, address, timeLimits, onProgress, log, catalog }) {
  if (!writes) return null;
  try {
    return await openRun(stateObj.rootDir, { tool: address, timeLimits, onProgress });
  } catch (err) {
    const logged = await endRunLog(log, { executed: null, exit: 1, code: null, wrote_count: 0, refusal: refusalLabelOf(err) });
    if (!logged && err instanceof RefusalError) /** @type {any} */ (err).head = [headEntry('kept-state-not-verified', ['run log'])];
    throw withWayOut(err, catalog);
  }
}

/** Run the script under lock + local run-log, ensuring `close()` precedes `endRunLog()` and `endRunLog()` precedes `stop.raise()`. */
async function executeLoggedRun(/** @type {any} */ params) {
  const { stateObj, address, toolInfo, closure, ordered, env, eff, writes, door, realRoot, digest, allowance, shownWitness, passKey, config, catalog, inCopy, onProgress } = params;
  const timeLimits = { lock: config?.lock_time_limit ?? 10, rename: config?.rename_time_limit ?? 10 };
  const log = await beginRunLog(eff.level, { door, root: realRoot, tool: address, digest, witness: shownWitness, allowance, values: ordered }, timeLimits.lock);
  const opened = await openLoggedRun({ writes, stateObj, address, timeLimits, onProgress, log, catalog });
  /** @type {any[]} */
  const head = opened?.finished ? [headEntry('finished-an-interrupted-run', [opened.finished.tool, opened.finished.rows.length])] : [];
  /** @type {any[] | null} */
  let wrote = null;
  let closed = false;
  const close = async (/** @type {string} */ from) => {
    closed = true;
    const done = await wroteRows(/** @type {any} */ (opened), timeLimits, from);
    wrote = done.rows;
    for (const c of done.commits) head.push(headEntry('commit-set-aside', [c.ref, c.commit, `git update-ref ${c.ref} ${c.commit}`]));
    if (done.recordLeft) head.push(headEntry('kept-state-not-verified', ['run record']));
  };
  const stop = door === 'server' ? { signal: null, isStopped: () => false, release() {}, raise() {} } : stopOnSignals();
  let execRes;
  let execErr = null;
  try {
    execRes = await executeToolScript({ rootDir: stateObj.rootDir, toolInfo, closure, values: ordered, config, level: eff.level, idempotencyKey: passKey, envNames: env, settleCopy: opened !== null && inCopy ? close : null, abort: stop.signal });
  } catch (err) {
    execErr = err;
  } finally {
    try { if (opened !== null && !closed) await close(stateObj.rootDir); } catch (closeErr) { execErr ??= closeErr; } finally { stop.release(); }
  }
  return finalizeLoggedRun({ ...params, log, execErr, execRes, stop, wrote, head });
}

/**
 * Write and flush the local execution-log `started` entry before a local/external/attest run acts (X330). A started
 * line whose append failed once its write began may stand in the log: its outcome, the refusal, is appended to close
 * it where the log takes one, and the refusal is the answer either way.
 * @param {string} level @param {any} meta @param {number} lockTimeLimit
 */
async function beginRunLog(level, meta, lockTimeLimit) {
  if (!RUN_LOG_LEVELS.has(level)) return null;
  const cfgDir = userConfigDir();
  const prev = inspectRunLog(cfgDir);
  if (prev.unknownOutcomes.length > 0) {
    process.stderr.write(`run-log: ${prev.unknownOutcomes.length} earlier run(s) have unknown outcome (${prev.file})\n`);
  }
  const call_id = randomUUID();
  const log = { cfgDir, call_id, lockTimeLimit };
  try {
    await appendRunStarted(cfgDir, { call_id, ...meta, level, values: logValues(meta.values) }, lockTimeLimit);
  } catch (err) {
    if (typeof (/** @type {any} */ (err))?.record === 'string') await endRunLog(log, { executed: null, exit: 1, code: null, wrote_count: 0, refusal: refusalLabelOf(err) });
    throw err;
  }
  return log;
}

/**
 * Write and flush the local execution-log `outcome` entry after a logged run finishes (X330): true once the log holds
 * it, false where the log refuses it, which the caller says. With no log, nothing to write.
 * @param {any} log @param {any} outcome @returns {Promise<boolean>}
 */
async function endRunLog(log, outcome) {
  if (!log) return true;
  try {
    await appendRunOutcome(log.cfgDir, { call_id: log.call_id, ...outcome }, log.lockTimeLimit);
    return true;
  } catch (err) {
    if (!(err instanceof RefusalError)) throw err;
    return false;
  }
}

/**
 * A refusal of the tests of a writing call before a tool of a writing level runs (a disk that keeps no hard links, a
 * folder this call cannot write) carries the way out for a run: where such a tool can run, and that one of level
 * `none` runs here.
 * @param {unknown} err @param {Map<string, string>} catalog
 */
function withWayOut(err, catalog) {
  if (err instanceof RefusalError && err.code === 'R05' && (err.refusalCause === 'no hard links' || err.refusalCause === 'read-only')) {
    /** @type {any} */ (err).nextText = fillMessage(catalog.get(`hint run ${err.refusalCause}`));
  }
  return err;
}

/** The signals that stop a tool, and then the program, once the return has run. */
const STOP_SIGNALS = /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP']);

/**
 * While a tool runs, a signal that would stop the program stops the tool instead, so that the return runs; the
 * program raises it again once the return has run (`raise`), and ends by it where nothing else listens for it.
 */
function stopOnSignals() {
  const controller = new AbortController();
  /** @type {NodeJS.Signals | null} */
  let caught = null;
  const handlers = STOP_SIGNALS.map((sig) => /** @type {[NodeJS.Signals, () => void]} */ ([sig, () => {
    if (caught !== null) return;
    caught = sig;
    controller.abort();
  }]));
  for (const [sig, h] of handlers) process.on(sig, h);
  return {
    signal: controller.signal,
    isStopped: () => caught !== null,
    release() {
      for (const [sig, h] of handlers) process.off(sig, h);
    },
    /** @param {number} paths */
    raise(paths) {
      if (caught === null) return;
      process.stderr.write(`base: stopped by ${caught} while a tool ran; the tool was stopped and what it wrote returned (${paths} path${paths === 1 ? '' : 's'} listed)\n`);
      process.kill(process.pid, caught);
    },
  };
}

/**
 * The answer of a call whose tool was started, once its return has run: a refusal of the run (no interpreter, an
 * unsafe copy, code not agreed, an output not read), or the result of I.5.10, with `head` (the finish of a run
 * stopped earlier).
 * @param {{ execRes: any, wrote: any[] | null, shown: any, allowance: any, shownWitness: string | null, once: boolean,
 *   config: any, catalog: Map<string, string>, stateObj: any, head: any[], passStderr: boolean }} call
 */
/** Throw the refusal corresponding to a non-executed subprocess status, if any. */
function refuseRunExecStatus(/** @type {any} */ execRes, /** @type {any[] | null} */ wrote, /** @type {Map<string, string>} */ catalog) {
  if (execRes.status === 'no_interpreter') {
    const err = /** @type {any} */ (new RefusalError('R06', 'no interpreter', execRes.argument));
    err.nextText = [catalog.get('R06 no interpreter'), execRes.argument, execRes.reason ? `(${execRes.reason})` : ''].filter(Boolean).join(' ');
    throw err;
  }
  if (execRes.status === 'unsafe') {
    const err = /** @type {any} */ (refusalWithHint('R04', 'not read', execRes.ancestor, 'hint run unsafe cache'));
    err.nextText = [catalog.get('R04 not read'), execRes.ancestor, catalog.get('hint run unsafe cache')].join(' ');
    throw err;
  }
  if (execRes.status === 'not_agreed') throw new RefusalError('R03', 'not yet agreed code', execRes.path);
  if (execRes.status === 'not_read') {
    const err = /** @type {any} */ (new RefusalError('R04', 'not read', execRes.scriptPath));
    if ((wrote ?? []).length) err.nextText = [catalog.get('R04 not read'), execRes.scriptPath, fillMessage(catalog.get('hint run wrote'))].join(' ');
    throw err;
  }
}

/** Build the `next:` sentence for a completed or interrupted run. */
function runNextSentence(/** @type {any} */ execRes, /** @type {boolean} */ interrupted, /** @type {boolean} */ once, /** @type {any[] | null} */ wrote, /** @type {Map<string, string>} */ catalog) {
  const said = [];
  if (execRes.status === 'time_limit') said.push(fillMessage(catalog.get('hint run interrupted'), { limit: execRes.limit }));
  else if (!interrupted) said.push(fillMessage(catalog.get(once ? 'hint run result once' : 'hint run result')));
  if ((wrote ?? []).length) said.push(fillMessage(catalog.get('hint run wrote')));
  return said.join(' ');
}

/** @param {any} call */
function finishRunAnswer({ execRes, wrote, shown, allowance, shownWitness, once, config, catalog, stateObj, head, passStderr }) {
  refuseRunExecStatus(execRes, wrote, catalog);
  const interrupted = execRes.status === 'time_limit' || execRes.status === 'stopped';
  if (passStderr && execRes.stderr.length > 0) process.stderr.write(execRes.stderr);
  const placed = (wrote ?? []).some((/** @type {any} */ w) => w.state !== 'written');
  const leaves = placed ? stateContext({ sourceKind: 'disk', facts: factsOfTree(readDiskTree(stateObj.rootDir, 'disk')) }, catalog) : undefined;
  const result = {
    ...shown, allowance, environment: environmentOf(config),
    executed: interrupted ? 'interrupted' : 'yes', code: interrupted ? null : execRes.code,
    output: execRes.output, wrote, witness: shownWitness, next: runNextSentence(execRes, interrupted, once, wrote, catalog),
  };
  /** @type {0 | 1} */
  const exit = !interrupted && execRes.code === 0 && execRes.output !== null ? 0 : 1;
  return { exit, result, ...(leaves ? { leaves } : {}), ...(head.length ? { head } : {}) };
}

/** The `state` of a row of wrote.mjs, by what it says (I.6.5). */
const WROTE_STATES = { 'waits for a yes': 'waits', returned: 'returned', written: 'written' };

/**
 * The member `wrote` (I.6.5): what the tool wrote, read around the call, as `[{path, agreed_set, state, reason}]`, the
 * paths of the side store and of the git directory first, then those of the agreed set, then the others, each group
 * sorted. wrote.mjs makes the returns and gives `[path, what]` per path; `reason` is why a path is not verified, or
 * where the tool's bytes of a path set aside are kept. The agreed set is the one read before the tool started.
 * @param {{ root: string, before: any, lock: any }} opened the run as openRun opened it
 * @param {{ lock: number, rename: number }} timeLimits
 * @param {string} from the folder the tool worked in, the root or a copy of it
 */
async function wroteRows(opened, timeLimits, from) {
  const { rows: settled, commits, recordLeft } = await closeRun(opened, { timeLimits, from });
  const agreed = opened.before.agreed;
  const rows = settled.map(([path, what]) => {
    const said = /^(not verified|set aside): (.*)$/s.exec(what);
    const state = said ? said[1] : WROTE_STATES[/** @type {keyof typeof WROTE_STATES} */ (what)];
    // A word of wrote.mjs this table does not know is a defect, never printed as a state.
    if (state === undefined) throw new Error(`run: wrote.mjs gave the row "${what}" for ${path}, which no state of Part 1, I.6.5 names (src/ops/run.mjs, WROTE_STATES)`);
    return { path, agreed_set: agreed.state === 'agreed' && agreed.holds(path), state, reason: said ? said[2] : null };
  });
  const group = (/** @type {{ path: string, agreed_set: boolean }} */ w) => {
    if (isStorePath(w.path)) return 0;
    return w.agreed_set ? 1 : 2;
  };
  return { rows: rows.sort((a, b) => group(a) - group(b) || cmpBytes(a.path, b.path)), commits, recordLeft };
}

/** Whether a path is of the side store or of the git directory, which wrote.mjs reads whole. @param {string} p */
const isStorePath = (p) => p === '.git' || p.startsWith('.base/') || p.startsWith('.git/');
