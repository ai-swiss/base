// The envelope every operation answers with (program §2.2), and its refusals: the error that carries one, its exit
// code from refusals.tsv, and the envelope of a refused call (program §2.4).

import { getData } from './data.mjs';
import { fillMessage } from './messages.mjs';
import { nextLine, nextLineOf, stateSentence } from './next.mjs';
import { ENVELOPE_FORM, FORMAT_VERSION, ISSUE } from './version.mjs';

let _refusalRows = null;

/** The columns of the refusal registry, in their order (CONCEPTION 6.4, 7.4). */
export const REFUSAL_COLUMNS = ['code', 'cause', 'ring', 'exit', 'argument', 'next', 'since', 'withdrawn-in'];

/**
 * The rows of the refusal registry, from the text of `refusals.tsv`: its first line names the columns of
 * REFUSAL_COLUMNS, and every other line is one row of eight cells, `<code> <cause>` -> the row. The exit is written in
 * decimal digits, the ring is 2, 2+ or 3, `since` is a release and `withdrawn-in` a release or empty; a row of another
 * form, a cause given twice, or a header of other columns is a defect of the data, refused with its line, never read
 * as an exit that is no number.
 *
 * @param {string} text the text of `refusals.tsv`
 * @returns {Map<string, { code: string, cause: string, ring: string, exit: number, argument: string, next: string, since: string, withdrawnIn: string }>}
 */
export function parseRefusalRows(text) {
  const rows = new Map();
  const lines = text.split('\n');
  if (lines[0] !== REFUSAL_COLUMNS.join('\t')) {
    throw new Error(`refusals.tsv line 1: expected the header ${REFUSAL_COLUMNS.join(' ')} joined by tabs: ${JSON.stringify(lines[0])}`);
  }
  lines.forEach((line, i) => {
    if (i === 0 || line === '') return;
    const cells = line.split('\t');
    const [code, cause, ring, exit, argument, next, since, withdrawnIn] = cells;
    const wrong = refusalRowProblem(cells) ?? (rows.has(`${code} ${cause}`) ? 'this code and cause stand on an earlier line' : null);
    if (wrong) throw new Error(`refusals.tsv line ${i + 1}: ${wrong}: ${JSON.stringify(line)}`);
    rows.set(`${code} ${cause}`, { code, cause, ring, exit: Number(exit), argument, next, since, withdrawnIn });
  });
  return rows;
}

/** What is wrong with the cells of one row of the registry, or null. @param {string[]} cells */
function refusalRowProblem(cells) {
  const [code, cause, ring, exit, , , since, withdrawnIn] = cells;
  if (cells.length !== REFUSAL_COLUMNS.length) return `${cells.length} cells, ${REFUSAL_COLUMNS.length} are expected`;
  if (!/^R0[1-9]$/.test(code) || cause === '') return 'a code R01 to R09 and a cause are expected';
  if (!/^(?:2|2\+|3)$/.test(ring)) return `the ring ${JSON.stringify(ring)} is none of 2, 2+, 3`;
  if (!/^(?:0|[1-9]\d*)$/.test(exit)) return `the exit ${JSON.stringify(exit)} is no whole number in digits`;
  if (!/^\d+\.\d+$/.test(since) || !/^(?:\d+\.\d+)?$/.test(withdrawnIn)) return 'since is a release such as 2.0, and withdrawn-in a release or empty';
  return null;
}

/** The registry the program carries, read once. */
function refusalRows() {
  if (!_refusalRows) _refusalRows = parseRefusalRows(getData('refusals.tsv'));
  return _refusalRows;
}

/**
 * The exit code of a refusal, from its row of `refusals.tsv` (program §2.4). The registry is closed: a refusal with no
 * row, or with a row withdrawn in a release, is a defect of the program, never printed as a refusal.
 */
function getRefusalExit(code, cause) {
  const row = refusalRows().get(`${code} ${cause}`);
  if (row === undefined) throw new Error(`the refusal ${code} ${cause} has no row in refusals.tsv`);
  if (row.withdrawnIn !== '') throw new Error(`the refusal ${code} ${cause} was withdrawn in ${row.withdrawnIn} (refusals.tsv)`);
  return row.exit;
}

/**
 * Whether a refusal is a non-answer (Part 1, I.4.4): a row of code R03 whose exit is 3, which carries the state lines
 * that hold (I.4.2) and the `next:` id its row names.
 * @param {string} code @param {string} cause
 */
export function isNonAnswer(code, cause) {
  return code === 'R03' && getRefusalExit(code, cause) === 3;
}

/**
 * A refusal: its code, cause and argument, and what its envelope carries beside them when the refusal knows it (a
 * result with its columns, findings, the state, digest and source of the state that was read). The cause of the
 * register is the member `refusalCause`: the member `cause` of an Error holds the error that led to it, and is left
 * to that meaning.
 */
export class RefusalError extends Error {
  /** @param {string} code @param {string} cause @param {any} [argument] @param {any} [opts] */
  constructor(code, cause, argument = null, opts = {}) {
    super(`${code} ${cause}`);
    this.code = code;
    this.refusalCause = cause;
    this.argument = argument;
    this.result = opts.result ?? null;
    this.findings = opts.findings ?? null;
    this.state = opts.state;
    this.digest = opts.digest;
    this.source = opts.source;
  }
}

/**
 * A refusal whose result is `{"hint": <the message hintCode>}` (program §2.4): the hint says why, where the cause
 * alone would leave the caller to guess (a folder that is not there, a revision git does not give, a witness
 * outside its form). The message is filled in the language of the call, when the refusal is printed.
 */
export function refusalWithHint(code, cause, argument, hintCode, values = {}) {
  const err = new RefusalError(code, cause, argument);
  err.hintFor = (catalog) => fillMessage(catalog.get(hintCode), values);
  return err;
}

/**
 * The envelope of an answer, its members in their fixed order (form 3).
 * @param {{ operation?: string | null, argumentsObj?: Record<string, any>, source?: string, state?: any,
 *   digest?: string | null, exit?: number, refusal?: any | null, findings?: any[], result?: any, head?: any[], next?: any[] }} parts
 */
export function makeEnvelope({
  operation = null,
  argumentsObj = {},
  source = 'disk',
  state = null,
  digest = null,
  exit = 0,
  refusal = null,
  findings = [],
  result = null,
  head = [],
  next = [],
}) {
  // Form 3 (AR2 B): named objects everywhere, no `columns` member; `head` and `next` follow `result`.
  return {
    base: FORMAT_VERSION,
    issue: ISSUE,
    form: ENVELOPE_FORM,
    format: FORMAT_VERSION,
    operation,
    arguments: argumentsObj,
    source,
    state,
    digest,
    exit,
    refusal,
    findings,
    result,
    head,
    next,
  };
}

/**
 * A finding as the envelope carries it (form 3, AR2 B): `{ place, code, message, argument }`.
 * @param {{ place: string, code: string, arg: any }} f
 * @param {{ get: (code: string) => string }} catalog
 */
export function formatFindingRow(f, catalog) {
  return { place: f.place, code: f.code, message: catalog.get(f.code), argument: f.arg };
}

/**
 * What a call carries once its state is taken, for its answer and for a refusal after it: the source, the state and
 * digest of the facts, and the error findings of that state in the language of the call (none for a valid state).
 * @param {{ sourceKind: string, facts: any }} stateObj
 * @param {any} catalog
 * @returns {{ source: string, state: any, digest: string, errorFindings: any[] }}
 */
export function stateContext(stateObj, catalog) {
  return {
    source: stateObj.sourceKind,
    state: stateObj.facts.state,
    digest: stateObj.facts.digest,
    errorFindings: stateObj.facts.valid ? [] : stateObj.facts.errorFindings().map((/** @type {any} */ f) => formatFindingRow(f, catalog)),
  };
}

/**
 * The envelope of an operation that answered, the same on the command line and on the server: its arguments, the
 * state it read, its exit, the error findings of that state whatever the operation (an answer on an invalid state
 * names its errors), and its result.
 * @param {string} operation
 * @param {Record<string, any>} argumentsObj
 * @param {{ source: string, state: any, digest: string, errorFindings: any[] }} context what stateContext gives
 * @param {{ exit: number, result: any, head?: any[], next?: any[], leaves?: { state: any, digest: string, errorFindings: any[] } }} out
 *   what the operation answered; a writing call that changed the folder gives in `leaves` what stateContext gives for
 *   the folder as it leaves it, since its envelope describes that folder and not the one it read
 */
export function answerEnvelope(operation, argumentsObj, context, out) {
  const left = out.leaves ?? context;
  return makeEnvelope({
    operation,
    argumentsObj,
    source: context.source,
    state: left.state,
    digest: left.digest,
    exit: out.exit,
    findings: left.errorFindings,
    result: out.result,
    head: out.head,
    next: out.next,
  });
}

const WORD_CAUSES = new Set(['unknown word', 'missing', 'too many', 'twice']);

/**
 * The `next:` lines of a refusal (Part 1, I.4.3, "Which ids"): a non-answer carries the id its row names and no other;
 * any other refusal of `change` carries `change-stopped`, of `keep` `keep-refused`, of `run` `run-refused`, whatever
 * its code; a refusal of another operation carries none. The sentence holds the repair: the hint of the cause where
 * the product has one, else its sentence and argument.
 * @param {any} err @param {string | null} op @param {string} msg the sentence of the cause @param {any} result @param {any} catalog
 */
function refusalNext(err, op, msg, result, catalog) {
  const row = refusalRows().get(`${err.code} ${err.refusalCause}`);
  const arg = err.argument === null || err.argument === undefined ? '' : String(err.argument);
  let repair = arg === '' ? msg : `${msg} ${arg}`;
  if (typeof result?.hint === 'string') repair = result.hint;
  if (row.next !== '') return [nonAnswerNext(row.next, err.refusalCause, arg || repair, catalog)];
  if (op === null || !Object.hasOwn(REFUSED_LINES, op)) return [];
  if ((op === 'start' || op === 'connect') && NO_NEXT_CODES.has(err.code)) return [];
  return [REFUSED_LINES[op]({ err, repair, result, catalog })];
}

// The product's commands `start` and `connect` keep the lines of the earlier register: a refusal of their words
// carries none, so its hint stays in the result (the harnesses `connect` takes, for an unknown one); any other refusal
// is that of the `change` they spell.
const NO_NEXT_CODES = new Set(['R01', 'R02', 'R07', 'R08', 'R09']);
// A server without the permission to write says so in one sentence of its own, never with the refusal glued after it.
const isNoWrite = (/** @type {any} */ err) => err.code === 'R06' && err.refusalCause === 'no permission' && err.argument === 'write';
/** The line of a refused operation, by its name. @type {Record<string, (o: { err: any, repair: string, result: any, catalog: any }) => any>} */
const REFUSED_LINES = {
  keep: ({ err, repair, catalog }) => (isNoWrite(err)
    ? nextLine(catalog, 'keep-refused', { variant: 'no-permission' })
    : nextLine(catalog, 'keep-refused', { values: { reason: repair }, extra: err.refusalCause === 'changed since shown' ? [catalog.get('next keep-refused changed')] : [] })),
  // A text not met here is agreed by the print of `change` that names it, before any print of its pages.
  change: ({ err, repair, catalog }) => nextLine(catalog, 'change-stopped', { values: { reason: repair }, call: err.refusalCause === 'not met here' ? ['change'] : null }),
  start: ({ repair, catalog }) => nextLine(catalog, 'change-stopped', { values: { reason: repair } }),
  connect: ({ repair, catalog }) => nextLine(catalog, 'change-stopped', { values: { reason: repair } }),
  run: ({ err, repair, result }) => nextLineOf('run-refused', runRepair(err, result, repair), Array.isArray(err.nextCall) ? err.nextCall : null),
};

/** The sentence of `run-refused`: the one the refusal of `run` carries, else the repair of its cause. @param {any} err @param {any} result @param {string} repair */
function runRepair(err, result, repair) {
  if (typeof err.nextText === 'string') return err.nextText;
  return typeof result?.next === 'string' ? result.next : repair;
}

/** A result without its member `hint`, or null where nothing else is left. @param {Record<string, any>} result */
function withoutHint(result) {
  const rest = Object.fromEntries(Object.entries(result).filter(([k]) => k !== 'hint'));
  return Object.keys(rest).length > 0 ? rest : null;
}

/**
 * The line of a non-answer, by the id its row names: `no-base-folder` (with a fault on the head line, its variant),
 * `set-aside` with the repair (`withheld`, its variant), or the id alone.
 * @param {string} id @param {string} cause @param {string} repair @param {any} catalog
 */
function nonAnswerNext(id, cause, repair, catalog) {
  if (id === 'no-base-folder') return nextLine(catalog, id, { variant: /^E2(?:22|34)\b/.test(repair) ? 'fault' : null });
  if (id === 'set-aside') return nextLine(catalog, id, { variant: cause === 'withheld' ? 'withheld' : null, values: { repair } });
  return nextLine(catalog, id);
}

/**
 * The envelope of a refused call. `ctx` holds what the caller knew when the refusal was thrown (operation, arguments,
 * and the state if one was read); what the refusal itself carries comes first.
 */
export function makeRefusalEnvelope(err, ctx, catalog) {
  const code = err.code;
  const cause = err.refusalCause;
  const exit = getRefusalExit(code, cause);
  const msg = catalog.get(`${code} ${cause}`);
  const refusal = { code, cause, message: msg, argument: err.argument ?? null };
  const findings = err.findings ?? ctx.findings ?? [];
  const state = err.state !== undefined ? err.state : (ctx.state ?? null);
  const digest = err.digest !== undefined ? err.digest : (ctx.digest ?? null);
  const source = err.source !== undefined ? err.source : (ctx.source ?? 'disk');
  // A call refused while its words are read has the arguments `{}`: they were not read to the end (Part 1, I.4.1).
  const wordsRefusal = code === 'R01' && WORD_CAUSES.has(cause);
  // A refusal that carries `hintFor` (refusalWithHint, or a reference with no prefix) has its hint made here, in
  // the language of the call, on every surface alike.
  let result = !err.result && typeof err.hintFor === 'function' ? { hint: err.hintFor(catalog) } : (err.result ?? null);
  const next = refusalNext(err, ctx.operation ?? null, msg, result, catalog);
  // A hint stands in one place (I.4.4): the sentence of the `next:` entry where the refusal has one, else the result
  // `{"hint": <sentence>}`; a refusal with no hint has the result null.
  if (result && Object.hasOwn(result, 'hint') && (next.length > 0 || result.hint === null)) result = withoutHint(result);
  // A non-answer carries the state lines that hold, and R03 `incomplete` of `run` the lines `incomplete` of its tool
  // (I.4.2); no other refusal carries a head line.
  const headed = isNonAnswer(code, cause) || (ctx.operation === 'run' && code === 'R03' && cause === 'incomplete');
  const head = headed ? (err.head ?? []).map((/** @type {any} */ h) => ({ ...h, text: h.text ?? stateSentence(catalog, h.id) })) : [];
  return makeEnvelope({
    next,
    head,
    operation: ctx.operation ?? null,
    argumentsObj: wordsRefusal ? {} : (ctx.argumentsObj ?? {}),
    source,
    state,
    digest,
    exit,
    refusal,
    findings,
    result,
  });
}
