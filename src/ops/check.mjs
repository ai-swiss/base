// Operation `check` (Part 1 of the program text, I.5.5): whether the state is valid, the summary line, each finding
// with the reach of an error, the three numbers of a partial state, what falls due by --on, the product's remarks,
// ranked, and the remark `page-behind` for a stale page in the head.

import { resolve } from 'node:path';
import { inspectAuditFile } from '../core/audit-inspect.mjs';
import { RefusalError } from '../core/envelope.mjs';
import { headEntry } from '../core/next.mjs';
import { computeSemanticTreeHash, computeTreeHash } from '../core/facts.mjs';
import { fillMessage } from '../core/messages.mjs';
import { fits } from '../core/m/tool.mjs';
import { cmpBytes } from '../core/order.mjs';
import { FORMAT_VERSION, ISSUE } from '../core/version.mjs';
import { computePagesFromFacts } from '../core/views.mjs';
import { inspectRunLog } from '../core/run-log.mjs';
import { computeRemarks } from './check/remarks.mjs';
import { rootRemarks } from './check/root-remarks.mjs';
import { settingRemarks } from './check/setting-remarks.mjs';
import { checkForm } from './forms/check.mjs';
import { auditStore } from './check/store-audit.mjs';
import { undoneMember } from './check/undone.mjs';
import { isWithheldUnit, unitsOut, unreadText } from './partial.mjs';

/** The columns of the one row of `summary`: the text form and the verify report read it by these names. */
export const SUMMARY_COLUMNS = ['valid', 'parts', 'ways', 'followed_only', 'rules', 'tables', 'tools', 'information', 'errors', 'notices'];
// The kind of object each count of the summary counts: the four kinds of the facts, with the tables (information
// objects with a `Table:` line) counted apart from the other information; `ways` the ways of working that are
// offered, `followed_only` those that carry the mark (the `not-offered` lines).
const SUMMARY_KINDS = { ways: 'way', followed_only: 'way', rules: 'rule', tables: 'table', tools: 'tool', information: 'information' };
const COUNTED = { way: 'ways', rule: 'rules', table: 'tables', tool: 'tools', information: 'information' };

/**
 * `check --pin sha256:<digest>`, the declared binding: the state read must be the one the digest names. The facts are
 * computed once from the bytes read, so the state digest of those facts is the digest of the bytes the answer reads.
 * @param {any} stateObj the state read @param {string | null} pin
 * @throws {RefusalError} R01 `form` for a pin of another form; R03 `served state differs from the pinned one`, with
 *   both digests, when the state read is another
 */
export function checkPin(stateObj, pin) {
  if (pin === null) return;
  /** @type {any} */
  const form = pin;
  if (!/^sha256:[0-9a-f]{64}$/.test(pin)) throw new RefusalError('R01', 'form', form);
  /** @type {any} */
  const both = `${stateObj.facts?.digest ?? null} ${pin}`;
  if (stateObj.facts?.digest !== pin) throw new RefusalError('R03', 'served state differs from the pinned one', both);
}

/**
 * `base check [--on <date>]` (Part 1, I.5.5): whether the state is valid, with its findings. The answer is the one
 * report: `check --json` prints it whole.
 * @param {any} stateObj the state read
 * @param {{ on?: string|null }} options a date for the member `due`
 * @param {Map<string, string>} catalog the messages
 * @returns {{ exit: 0|1, result: object, head: any[] }} the members of I.5.5 in their order, and the
 *   head entries `page-behind`; exit 1 iff an error finding stands
 * @throws {RefusalError} R01 `form` for a date outside its form
 */
export function opCheck(stateObj, { on = null }, catalog) {
  if (on !== null && !fits('date', on)) {
    throw new RefusalError('R01', 'form', on);
  }

  const facts = stateObj.facts;
  // An error with its reach: the ways of working and the parts that have a gap by it, and its repair; a notice has
  // three null (I.5.5).
  const errorRows = facts.errorFindings().map((f) => [f.place, f.code, catalog.get(f.code), f.arg, ...reachOf(facts, f, catalog)]);
  const noticeRows = facts.noticeFindings().map((f) => [f.place, f.code, catalog.get(f.code), f.arg, null, null, null]);
  const errors = errorRows.length;
  const notices = noticeRows.length;
  // On every state that is not none: what falls due, with the `Due:` lines that stand inside an out unit apart; the
  // remark `page behind` for a page that is stale or missing, which is no fault (format 3.9; CONCEPTION 3.1.9).
  const due = on !== null && !facts.none ? dueRows(facts, on) : null;
  const dueUnread = on !== null && !facts.none ? dueUnreadRows(stateObj) : null;
  const behind = facts.none ? [] : pageBehind(facts, catalog);
  // The remarks on the root (its kernel, its harness file) follow `page behind`, as their rows follow it in lines.tsv.
  const root = rootRemarks(stateObj, catalog);
  // The settings files of the harnesses, read by the interface alone (I.10), after the remarks on the root.
  const settings = settingRemarks(stateObj, catalog);
  const storeAudit = auditStore(stateObj);
  const logRemarks = stateObj.sourceKind === 'disk' ? localLogRemarks(stateObj.rootDir) : [];
  const remarks = facts.none ? [] : [...(facts.valid ? computeRemarks(facts, catalog) : []), ...behind, ...root.rows, ...settings.rows, ...storeAudit.remarks, ...logRemarks];
  // The product's advice on the whole answer stands last among its remarks, with no address: what to say of a check
  // that found nothing wrong, and the due fields not looked at for want of a date.
  const advice = checkAdvice(facts, on, errors, remarks, catalog);
  if (advice !== null) remarks.push(['advice', null, null, advice]);

  const result = {
    summary: [summaryRow(facts, errors, notices)],
    errors,
    notices,
    findings: [...errorRows, ...noticeRows],
    partial: partialNumbers(facts),
    due,
    due_unread: dueUnread,
    remarks,
    tree_hash: computeTreeHash(facts),
    semantic_tree_hash: computeSemanticTreeHash(facts),
    undone: undoneMember(stateObj),
    ...(storeAudit.audit ? { store_audit: storeAudit.audit } : {}),
  };

  // The remark `page-behind` of the head, once per page path, with the path and one of four words (I.5.5).
  const head = [...behind.map(([, path, word]) => headEntry('page-behind', [path, word])), ...root.head, ...settings.head];
  return { exit: errors > 0 ? 1 : 0, result, head };
}

/** Remark row for the local run-log if relevant for `rootDir` (X330). @param {string | null} rootDir */
function runLogRemark(rootDir) {
  if (!rootDir) return null;
  const runLog = inspectRunLog(undefined, rootDir);
  const relevant = runLog.exists && (runLog.forRoot > 0 || runLog.unknownOutcomes.length > 0 || runLog.hasFragment || runLog.chainBroken);
  if (!relevant) return null;
  const notes = [runLog.unknownOutcomes.length > 0 ? `${runLog.unknownOutcomes.length} unknown outcome(s)` : `${runLog.records} record(s)`];
  if (runLog.hasFragment) notes.push('fragment present');
  if (runLog.chainBroken) notes.push('chain broken');
  return ['run-log', runLog.file, `${runLog.bytes} bytes`, notes.join('; ')];
}

/** Remark row for `BASE_AUDIT` when orphan started entries, fragments or a broken chain exist (program 4.7). */
function auditRemark() {
  const auditEnv = process.env.BASE_AUDIT;
  if (!auditEnv || auditEnv === '-') return null;
  const abs = resolve(auditEnv);
  try {
    const info = inspectAuditFile(abs);
    if (!info.exists) return null;
    if (info.unreadable) return ['audit', abs, null, 'unreadable'];
    const parts = [];
    if (info.unknownOutcomes.length > 0) parts.push(`${info.unknownOutcomes.length} unknown outcome(s)`);
    if (info.hasFragment || info.fragments.length > 0) parts.push('fragment present');
    if (info.chainBreak !== null) parts.push(`chain broken at line ${info.chainBreak}`);
    return parts.length > 0 ? ['audit', abs, null, parts.join('; ')] : null;
  } catch {
    return ['audit', abs, null, 'unreadable'];
  }
}

/** Remarks for the local execution log (X330) and configured BASE_AUDIT file (X232). @param {string | null} rootDir */
function localLogRemarks(rootDir) {
  return [runLogRemark(rootDir), auditRemark()].filter(Boolean);
}

/** The verify report of a check (`base.verify-report.v1`), aligned on `checkForm` named objects. */
export function buildVerifyReportObject(facts, checkResult, onDate) {
  const shaped = checkForm(checkResult).result;
  return {
    schema: 'base.verify-report.v1',
    base: FORMAT_VERSION,
    issue: ISSUE,
    state: facts.state,
    digest: facts.digest,
    tree_hash: shaped.tree_hash,
    semantic_tree_hash: shaped.semantic_tree_hash,
    on: onDate ?? null,
    summary: shaped.summary[0],
    errors: shaped.errors,
    notices: shaped.notices,
    findings: shaped.findings,
    due: shaped.due,
    remarks: shaped.remarks,
  };
}

/**
 * The remark `page behind`: each page of the state, by the one page function, that is missing or differs from what
 * stands at its path. A stale page is no fault: the state stays what it is, and `check` exits as without pages
 * (format 3.9, clause 7).
 */
/** @param {any} facts @param {any} catalog */
function pageBehind(facts, catalog) {
  const rows = [];
  const computedPages = computePagesFromFacts(facts);
  const message = fillMessage(catalog.get('remark page behind'));
  for (const path of [...computedPages.keys()].sort(cmpBytes)) {
    const existing = facts.files.get(path);
    if (!existing) rows.push(['page behind', path, 'missing', message]);
    else if (existing.digest !== computedPages.get(path).digest) rows.push(['page behind', path, 'differs', message]);
  }
  return rows;
}

/**
 * The reach of an error finding (Part 1, I.5.5): the number of ways of working and of parts that have a gap by it,
 * and the product's sentence for its repair.
 * @param {any} facts @param {any} f @param {any} catalog
 */
function reachOf(facts, f, catalog) {
  const by = facts.gaps.filter((/** @type {any} */ g) => g.code === f.code && g.place === f.place).map((/** @type {any} */ g) => g.x);
  const xs = [...new Set(by)];
  const parts = xs.filter((/** @type {any} */ x) => facts.parts.has(x)).length;
  return [xs.length - parts, parts, catalog.get(f.code) ?? ''];
}

/**
 * The three numbers of a state (I.5.5, `partial`): units out, things with a gap, things sound (ways of working and
 * parts); on a state none, none of either.
 * @param {any} facts
 */
function partialNumbers(facts) {
  if (facts.none) return { out: 0, gaps: 0, sound: 0 };
  const things = [...facts.parts.keys(), ...[...facts.objects.values()].filter((/** @type {any} */ o) => o.kind === 'way').map((/** @type {any} */ o) => o.address)];
  const gapped = things.filter((/** @type {any} */ x) => facts.gapsOf.has(x)).length;
  return { out: unitsOut(facts).length, gaps: facts.gapsOf.size, sound: things.length - gapped };
}

/**
 * The `Due:` lines that stand inside an out unit, found by the token alone, read literally, whatever their date, as
 * `{unit, path, line, text}`: the unit, the path, the line number and the line through `show`. A unit whose text is
 * never printed (a package, an entry of the withheld list) gives one entry with `text` null.
 */
/** A line that holds the token `Due:`, after its indent and a list mark, read literally. @param {string} line */
function isDueLine(line) {
  const t = line.trimStart();
  return (/^[-*+]\s/.test(t) ? t.slice(2).trimStart() : t).startsWith('Due:');
}

/** @param {any} stateObj */
function dueUnreadRows(stateObj) {
  const facts = stateObj.facts;
  const read = new Set(facts.fields.filter((/** @type {any} */ f) => f.token === 'Due').map((/** @type {any} */ f) => `${facts.objects.get(f.address)?.file ?? ''}:${f.line}`));
  const rows = [];
  const seen = new Set();
  for (const out of unitsOut(facts)) {
    if (isWithheldUnit(out)) {
      rows.push({ unit: out.address, path: null, line: null, text: null });
      continue;
    }
    const path = out.place.replace(/:\d+$/, '');
    const bytes = stateObj.files?.get(path);
    if (!bytes || seen.has(path)) continue;
    seen.add(path);
    const lines = bytes.toString('latin1').split(/\r\n|\n|\r/);
    lines.forEach((/** @type {any} */ line, /** @type {any} */ i) => {
      if (!isDueLine(line) || read.has(`${path}:${i + 1}`)) return;
      rows.push({ unit: out.address, path, line: i + 1, text: unreadText({ files: new Map([[path, Buffer.from(line, 'latin1')]]) }, path, out.code) });
    });
  }
  return rows;
}

/**
 * The column of the summary an object is counted in: tables apart from the other information, and the ways of
 * working that carry the mark apart from those that are offered.
 * @param {any} o @param {Set<string>} notOffered
 */
function countedName(o, notOffered) {
  const sort = o.kind === 'table' ? 'table' : o.factsKind;
  if (sort === 'way' && notOffered.has(o.address)) return 'followed_only';
  return COUNTED[sort];
}

/** The one row of `summary`. A state none has no objects, and every count of things is null. */
function summaryRow(facts, errors, notices) {
  const counts = { valid: errors === 0, parts: null, errors, notices };
  for (const name of Object.keys(SUMMARY_KINDS)) counts[name] = null;
  if (!facts.none) {
    counts.parts = facts.parts.size;
    for (const name of Object.keys(SUMMARY_KINDS)) counts[name] = 0;
    for (const o of facts.objects.values()) {
      const name = countedName(o, facts.notOffered);
      if (name) counts[name]++;
    }
  }
  return SUMMARY_COLUMNS.map((/** @type {any} */ name) => counts[name]);
}

/** The `Due:` fields whose date is on or before `on`, by date then address, with the words after the date. */
function dueRows(facts, on) {
  const rows = [];
  for (const f of facts.fields) {
    if (f.token !== 'Due') continue;
    const m = /^(\d{4}-\d{2}-\d{2})(?:\s+(.*))?$/.exec(f.value.trim());
    if (!m || m[1] > on) continue;
    const words = m[2] ? m[2].trim() : '';
    rows.push([m[1], f.address, words === '' ? null : words]);
  }
  return rows.sort((/** @type {any} */ a, /** @type {any} */ b) => cmpBytes(a[0], b[0]) || cmpBytes(a[1], b[1]));
}

/**
 * The advice of a check, or null. Without --on no due field was looked at, and the advice counts them: the program
 * reads no clock, so it never says which are due. With no error and at least one remark, a second sentence names the
 * remarks as suggestions, never as faults, so that a session asked whether the folder is clean says so.
 */
function checkAdvice(facts, on, errors, remarks, catalog) {
  let hint = null;
  if (on === null && facts.valid) {
    const dueFields = facts.fields.filter((/** @type {any} */ f) => f.token === 'Due').length;
    if (dueFields > 0) hint = fillMessage(catalog.get('hint check due'), { n: dueFields });
  }
  if (errors === 0 && remarks !== null && remarks.length > 0) {
    const said = fillMessage(catalog.get('hint check remarks'));
    hint = hint === null ? said : `${hint} ${said}`;
  }
  return hint;
}
