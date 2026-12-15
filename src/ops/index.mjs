// The call of each operation on a state, read by the command line and by the server alike (program §2.2, §4.2). What
// an operation takes, its arguments and its options, is declared once in table.mjs; this module adds what it does.
// It sits above the operations and below the two surfaces: core/ never imports it.
//
// A call receives what differs between the two surfaces in `ctx`: the table of messages and the configuration, the
// folder the call stands in, how the state named by `from` is read, whether a script's standard error is passed
// on, the options of `test` on the server, and the language `--lang` names.

import { opAllow } from './allow.mjs';
import { opAt } from './at.mjs';
import { opChange } from './change.mjs';
import { opConnect } from './connect.mjs';
import { checkPin, opCheck } from './check.mjs';
import { opCheckPackages } from './check/packages.mjs';
import { opFacts } from './facts.mjs';
import { withGates } from './gates.mjs';
import { runConfiguredFind } from './find/configured.mjs';
import { opKeep } from './keep.mjs';
import { opRun } from './run.mjs';
import { opStart } from './start.mjs';
import { OPERATION_TABLE } from './table.mjs';
import { opTest } from './test.mjs';
import { opUndo } from './undo.mjs';
import { opWhy } from './why.mjs';
import { lookupState } from './lookup.mjs';
import { isNonAnswer, RefusalError } from '../core/envelope.mjs';
import { withResultForm } from './forms.mjs';
import { withNextLines } from './next-lines.mjs';
import { stateHead } from './state-head.mjs';

/**
 * The arguments of `change` and `keep` with the text of their edit lines: the command line reads the file `--edits`
 * names (or standard input for `-`) and passes the text as `ctx.editsText`; the server takes the text itself.
 * @param {Record<string, any>} a @param {any} ctx
 */
const withEdits = (a, ctx) => ({ ...a, edits: ctx.editsText !== undefined ? ctx.editsText : (a.edits ?? null) });

/**
 * What a surface gives a call beside the state and the arguments. The state and the configuration are those that
 * core/ reads and builds; they are not typed here.
 * @typedef {{ catalog: any, config: any, standDir: string, passStderr: boolean, loadFrom: (ref: string) => any,
 *   readStdin?: () => Buffer, editsText?: string | null, readEditsText?: (() => string) | null,
 *   lang?: string | null, door?: 'cli' | 'server' | { write?: boolean, run?: boolean }, wait?: boolean, allowFetch?: boolean, readPut?: any, onProgress?: ((ev: any) => void) | null,
 *   runOptions?: { allowanceLines: (st: any) => string[] | null, witnessPrinted?: any },
 *   testOptions?: Record<string, any> }} CallContext
 *   testOptions: any, lang?: string | null, editsText?: string, readStdin?: () => Buffer,
 *   allowFetch?: boolean, edits_file?: string, wait?: boolean, runOptions?: any, onProgress?: any, readPut?: any, door?: any }} CallContext
 * @typedef {(state: any, args: Record<string, any>, ctx: CallContext) => any} OperationCall
 */

/**
 * Operation name -> call(state, args, ctx), for every operation of the table and no other.
 * @type {Record<string, OperationCall>}
 */
export const OPERATION_CALLS = {
  facts: (st, a, ctx) => opFacts(st, a.relations, ctx.catalog),
  // The lookups answer on the state in force E (CONCEPTION 4.1.3): no text that nobody agreed is delivered. The gates
  // of `at` read what `run` would read on this door: the disk, and its allowance lines; `--brief` gives none (2.7).
  at: async (st, a, ctx) => withGates(
    st,
    await lookupState('at', st, (e) => opAt(e, { addresses: Array.isArray(a.address) ? a.address : [a.address], body: a.body, brief: a.brief, pack: a.pack }, ctx.catalog), ctx.catalog),
    a.brief ? null : { door: ctx.runOptions ? 'server' : 'cli', lines: ctx.runOptions?.allowanceLines(st) ?? null, runOffered: typeof ctx.door === 'object' && ctx.door.run === true },
  ),
  find: (st, a, ctx) => lookupState('find', st, (e) => runConfiguredFind(e, a, ctx.catalog, { lang: ctx.lang ?? null, config: ctx.config, standDir: ctx.standDir }), ctx.catalog),
  why: (st, a, ctx) => lookupState('why', st, (e) => opWhy(e, a.rule, a.way_of_working ?? null, ctx.catalog), ctx.catalog),
  // `--packages` and `--behind` ask for the listing of the packages in place of the findings; `--behind` alone asks
  // the origins of that same listing.
  // Under `--pin` the state read is the one the pin names, or the call is refused (the declared binding).
  check: (st, a, ctx) => {
    checkPin(st, a.pin ?? null);
    return a.packages || a.behind
      ? opCheckPackages(st, { behind: a.behind, on: a.on }, ctx.config)
      : opCheck(st, { on: a.on }, ctx.catalog);
  },
  change: (st, a, ctx) => opChange(st, withEdits(a, ctx), ctx),
  keep: (st, a, ctx) => opKeep(st, ctx.readEditsText ? { ...a, edits: null } : withEdits(a, ctx), ctx),
  undo: (st, a, ctx) => opUndo(st, a, ctx),
  start: (st, a, ctx) => opStart(st, a, ctx),
  connect: (st, a, ctx) => opConnect(st, { harness: String(a.harness ?? ''), settings: a.settings === true, set: a.set ?? [] }, ctx),
  // On the command line the allowances are read from the file of `--allowances` or the user's; on the server from the
  // lines read once at its start (`ctx.runOptions`), and from nowhere else.
  run: (st, a, ctx) => opRun(st, /** @type {any} */ (a), ctx.config, {
    passStderr: ctx.passStderr, catalog: ctx.catalog, door: ctx.runOptions ? 'server' : 'cli',
    allowanceLines: ctx.runOptions?.allowanceLines(st) ?? null, allowancesFile: a.allowances ?? null,
    witnessPrinted: ctx.runOptions?.witnessPrinted ?? null, onProgress: ctx.onProgress ?? null,
  }),
  test: (st, a, ctx) => opTest(st, a, ctx.config, ctx.catalog, ctx.standDir, {
    ...ctx.testOptions, allowanceLines: ctx.runOptions?.allowanceLines(st) ?? null, allowancesFile: a.allowances ?? null,
  }),
  allow: (st, a, ctx) => opAllow(st, a, { catalog: ctx.catalog, config: ctx.config }),
};

/**
 * A non-answer with the state lines that hold before its own head lines (Part 1, I.4.2); any other error as it is.
 * @param {string} op @param {any} st @param {unknown} err
 */
function withStateLines(op, st, err) {
  if (!(err instanceof RefusalError) || !isNonAnswer(err.code, err.refusalCause)) return err;
  const own = /** @type {any} */ (err).head ?? [];
  /** @type {any} */ (err).head = [...stateHead(op, st).head, ...own];
  return err;
}

// Every answer says what comes next by one function, on the command line and on the server alike (CONCEPTION 4.6),
// then takes the form of its operation (Part 1, I.5): the `next:` lines read the result as the operation computed it.
// A non-answer carries the state lines of the root.
for (const [name, call] of Object.entries(OPERATION_CALLS)) {
  OPERATION_CALLS[name] = async (st, a, ctx) => {
    let out;
    try {
      out = await call(st, a, ctx);
    } catch (err) {
      throw withStateLines(name, st, err);
    }
    // The server door is the one that names its permissions in `door`.
    return withResultForm(name, withNextLines(name, st, a, out, ctx.catalog, { onServer: ctx.door !== undefined }));
  };
}

// A name of the table without a call, or a call without a row, is a defect of the program, said when it loads.
const named = OPERATION_TABLE.map((o) => o.name).join(' ');
const called = Object.keys(OPERATION_CALLS).join(' ');
if (named !== called) {
  throw new Error(`src/ops/index.mjs: the calls (${called}) are not the operations of src/ops/table.mjs (${named}), in the same order`);
}
