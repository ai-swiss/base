// What an answer says next (CONCEPTION 4.6, items 1 and 5): the plain sentence of each head line, and the `next:`
// lines of the register `next.tsv`, computed from the operation, its arguments, its head lines and its result. One
// function for the command line and the server, so that both doors print the same lines; a refusal gets its lines in
// makeRefusalEnvelope (core/envelope.mjs) from the same register.
//
// The `call` of a line is the list of the words after `base`, or null. A clause that names the guide is added only
// where the guide folder of this release can be reached.

import { existsSync, lstatSync } from 'node:fs';
import { basename, join } from 'node:path';

import { guideFolder } from '../core/data.mjs';
import { probeEnvironment } from '../core/environment.mjs';
import { sessionHarness } from '../core/harnesses.mjs';
import { metLineOf } from '../core/met.mjs';
import { fillMessage } from '../core/messages.mjs';
import { callText, nextLine, nextLineOf, orderNext, quoteWord, stateSentence } from '../core/next.mjs';
import { detectConflictCopies } from '../core/sync-store.mjs';
import { auditStore } from './check/store-audit.mjs';
import { kernelClause, rootKernel } from './root-kernel.mjs';
import { diskNow, readsRootDisk, stateHead, withRemarks } from './state-head.mjs';

/** @typedef {import('../core/next.mjs').NextLine} NextLine */

const INFORMATION_KINDS = new Set(['information', 'passage', 'table', 'record', 'row']);
// The head lines whose `next:` line is `not-agreed` (4.6, register).
const NOT_AGREED_LINES = new Set(['not-yet-agreed', 'no-agreed-state', 'agreed-state-unreadable']);
const PROPOSED = '.proposed';
const LOOKUPS = new Set(['find', 'at', 'why']);

/** The guide folder of this release, or null where it cannot be reached. */
function reachableGuide() {
  const g = guideFolder();
  return existsSync(g) ? g : null;
}

/**
 * The lines the state lines bring, whatever the operation (Part 1, I.4.3): `first-meeting`, `replaced-elsewhere`
 * and `not-agreed` call `change`; `not-agreed` calls nothing where the agreed state cannot be read under git, whose
 * repair comes first; `not-a-waiting-proposal` calls nothing.
 * @param {any} catalog @param {any[]} head @param {any} K the agreed state read, or null
 * @returns {NextLine[]}
 */
/** Build extra recovery sentences and first call for `replaced-elsewhere` from X132 `forkRecovery`. */
function replacedExtras(/** @type {any} */ recovery) {
  if (!recovery?.found || !Array.isArray(recovery.paths) || recovery.paths.length === 0) return { call: ['change'], extra: [] };
  const calls = recovery.paths.map((/** @type {any} */ p) => p.call).filter(Array.isArray);
  const extra = recovery.paths.map((/** @type {any} */ p) => {
    if (p.call) return `${p.path}: ${callText(p.call)}`;
    if (p.both_changed) return `${p.path}: changed on both sides (compare before applying)`;
    return `${p.path}: object missing in store`;
  });
  return { call: calls[0] ?? ['change'], extra };
}

/** @param {any} catalog @param {any[]} head @param {any} K @param {any} [recovery] @returns {NextLine[]} */
function headNext(catalog, head, K, recovery = null) {
  const out = [];
  for (const h of head) {
    if (h.id === 'first-meeting') out.push(nextLine(catalog, 'first-meeting', { call: ['change'], extra: differClause(catalog, h) }));
    else if (h.id === 'replaced-elsewhere') {
      const { call, extra } = replacedExtras(recovery);
      out.push(nextLine(catalog, 'replaced-elsewhere', { values: { date: h.arguments[0]?.slice(0, 10) ?? '-' }, call, extra }));
    } else if (h.id === 'agreed-state-unreadable' && K?.binding === 'git') out.push(nextLine(catalog, 'not-agreed', { variant: 'git' }));
    else if (h.id === 'not-yet-agreed' && h.arguments[3]) out.push(nextLine(catalog, 'not-agreed', { variant: 'owner', values: { date: h.arguments[2].slice(0, 10), owner: h.arguments[3] }, call: ['change'] }));
    else if (NOT_AGREED_LINES.has(h.id)) out.push(nextLine(catalog, 'not-agreed', { call: ['change'] }));
    else if (h.id === 'not-a-waiting-proposal') out.push(nextLine(catalog, 'not-a-waiting-proposal'));
  }
  return out;
}

/**
 * The clause of a first meeting where texts agreed elsewhere are not the files on the disk: their number, the
 * argument of the state line (Part 1, I.4.2, row 4); none where every text is as agreed.
 * @param {any} catalog @param {any} h the head line `first-meeting`
 * @returns {string[]}
 */
function differClause(catalog, h) {
  const n = h.arguments[0];
  return n ? [nextLine(catalog, 'first-meeting', { variant: 'differ', values: { n } }).text] : [];
}

/**
 * A clause that names the guide, or none where the guide cannot be reached (CONCEPTION 4.6, item 5). The clause is a
 * command of the command line with the path of the guide on this machine, so the server door gives none: a session
 * there runs no command, and the path names the machine's user.
 * @param {any} catalog @param {string} id @param {(guide: string) => Record<string, any>} opts @param {boolean} onServer
 * @returns {string[]}
 */
function guideClause(catalog, id, opts, onServer) {
  if (onServer) return [];
  const guide = reachableGuide();
  return guide === null ? [] : [nextLine(catalog, id, { variant: 'guide', ...opts(guide) }).text];
}

/** @typedef {(r: any, ctx: { op: string, args: Record<string, any>, out: any, catalog: any, said: any, st?: any, onServer?: boolean }) => NextLine[]} Lines */

/**
 * The call of `find` again with every part of the catalogue (Part 1, I.4.3): the same words and options, and
 * `--limit <catalogue_total>`; null where the catalogue is whole.
 * @param {any} r @param {Record<string, any>} a
 */
function wholeCatalogueCall(r, a) {
  if (!(Number.isInteger(r.catalogue_total) && Number.isInteger(r.catalogue_shown)) || r.catalogue_shown >= r.catalogue_total) return null;
  return [
    'find', ...(a.words ?? []),
    ...(a.exact ? ['--exact'] : []),
    ...(a.part ? ['--part', a.part] : []),
    ...(a.kind ? ['--kind', a.kind] : []),
    ...(a.meta ?? []).flatMap((/** @type {string} */ m) => ['--meta', m]),
    '--limit', String(r.catalogue_total),
  ];
}

/** @type {Lines} */
function findLines(r, { args, catalog, onServer }) {
  const call = wholeCatalogueCall(r, args);
  if ((r.rows ?? []).length > 0) return [nextLine(catalog, 'find-rows', { call, extra: (r.common ?? []).length > 0 ? [catalog.get('next find-rows exact')] : [] })];
  return [nextLine(catalog, 'find-none', { call, extra: guideClause(catalog, 'find-none', (guide) => ({ values: { guide: quoteWord(guide) } }), Boolean(onServer)) })];
}

/** @type {Lines} */
function atLines(r, { catalog }) {
  const tidy = r.tidy ? [nextLine(catalog, 'tidy')] : [];
  if (r.kind === 'way of working') return [nextLine(catalog, 'at-way'), ...tidy];
  return [...(INFORMATION_KINDS.has(r.kind) ? [nextLine(catalog, 'at-information')] : []), ...tidy];
}

/** Whether a `change` names no source: then it shows every binding file that differs, and `undo` may return them. */
const namesNoSource = (/** @type {Record<string, any>} */ a) => (a.only ?? []).length + (a.put ?? []).length + (a.edit ?? []).length === 0 && !a.edits_file && !a.edits && !a.back && !a.pages;

/**
 * Whether this user owns every file that `undo` of a print would return (Part 1, I.4.3, `change-stopped`): the paths
 * of `--only`, or with no argument every path that differs from the agreed state. A platform that gives no owner
 * leaves it to the person.
 * @param {string} root @param {string[]} paths
 */
function ownsEvery(root, paths) {
  if (typeof process.getuid !== 'function') return true;
  const me = process.getuid();
  return paths.every((p) => {
    try {
      return lstatSync(join(root, p)).uid === me;
    } catch {
      return true;
    }
  });
}

/**
 * The call of `change-stopped`: after a print with no argument or `--only` whose files this user owns, the `undo` of
 * its witness with the same `--only`; else none.
 * @param {any} r @param {Record<string, any>} args @param {any} said
 */
function stoppedCall(r, args, said) {
  if (!r.witness || !said?.f || !namesNoSourceOrOnly(args)) return null;
  const only = args.only ?? [];
  const paths = only.length > 0 ? only : said.f.notAgreed;
  return ownsEvery(said.f.K.root ?? '', paths) ? ['undo', r.witness, ...only.flatMap((/** @type {string} */ p) => ['--only', p])] : null;
}

/** Whether a `change` names no source but `--only`. */
const namesNoSourceOrOnly = (/** @type {Record<string, any>} */ a) => (a.put ?? []).length + (a.edit ?? []).length === 0 && !a.edits_file && !a.edits && !a.back && !a.pages && !a.from;

/** The cause `refused` of a print on a server started without the permission to write (decision 1 A of 4 Dec). */
const NO_PERMISSION = 'no permission';

/**
 * The doors that cannot write say that nothing of the print is written, noted or kept, each in its own sentence: a
 * folder that cannot be written, and a server that may not write.
 * @type {Record<string, string>}
 */
const STOPPED_VARIANTS = { 'read-only': 'read-only', [NO_PERMISSION]: 'no-permission' };

/**
 * The line `change-stopped` of a print that `keep` would refuse, with the call that returns the disk where it has one.
 * @param {any} r @param {{ op: string, args: Record<string, any>, catalog: any, said: any, onServer?: boolean }} ctx
 */
function stoppedLine(r, { op, args, catalog, said, onServer }) {
  // A server started without the permission to write offers no `undo` either: its line names no call.
  const call = op === 'change' && r.refused !== NO_PERMISSION ? stoppedCall(r, args, said) : null;
  const extra = guideClause(catalog, 'change-stopped', (guide) => ({ call: ['-C', guide, 'at', 'reading-a-print'] }), Boolean(onServer));
  if (call !== null) extra.unshift(nextLine(catalog, 'change-stopped', { variant: 'undo', call }).text);
  return nextLine(catalog, 'change-stopped', { variant: STOPPED_VARIANTS[r.refused] ?? null, values: { reason: r.refused }, call, extra });
}

/**
 * `start` writes no harness file: where the marks of the register name the harness of this session, its print names
 * the call that proposes that file, for after its keep (CONCEPTION 4.6, item 5; 5, item 5); else nothing.
 * @param {any} catalog @returns {string[]}
 */
function connectClause(catalog) {
  const harness = sessionHarness();
  return harness === null ? [] : [nextLine(catalog, 'change-print', { variant: 'connect', call: ['connect', harness.harness] }).text];
}

/** @type {Lines} */
function changeLines(r, { op, args, out, catalog, said }) {
  // `change --from` compares two states: no proposal, no witness, no line of its own.
  if (args.from || !Object.hasOwn(r, 'witness')) return [];
  // A door that cannot write says who can keep the print, and that nothing of it is written, noted or kept.
  if (r.refused) return [stoppedLine(r, { op, args, catalog, said })];
  if (!r.witness) return [nextLine(catalog, 'unchanged')];
  // The call of `keep` with the same arguments, as `change` wrote it (a text given on standard input names the file it
  // waits in under `.proposed/`); `start` writes its line to `.proposed/start.edits`.
  const own = (out.next ?? []).find((/** @type {any} */ n) => n.id === 'change-print' && Array.isArray(n.call));
  if (!own && op !== 'start') throw new Error('change printed a witness and handed no call of its keep');
  const call = own?.call ?? ['keep', r.witness, '--edits', `${PROPOSED}/start.edits`];
  return [nextLine(catalog, 'change-print', { call, extra: printClauses(r, op, args, catalog) })];
}

/**
 * The clauses of the line `change-print` after its sentence: a first agreement, a text that waits nowhere, the undo of
 * the disk after a print with no source, the harness file after `start`.
 * @param {any} r @param {string} op @param {Record<string, any>} args @param {any} catalog
 * @returns {string[]}
 */
function printClauses(r, op, args, catalog) {
  const extra = r.agreement || r.case ? [catalog.get('next change-print first')] : [];
  // A text given as a file outside `.proposed/` waits nowhere: a break in the conversation would lose the proposal.
  if (r.texts_wait_nowhere) extra.push(catalog.get('next change-print stdin'));
  // On a first agreement no text is agreed for the disk to return to: undo would only take the folder's texts away.
  if (op === 'change' && namesNoSource(args) && r.case !== 'first agreement') extra.push(nextLine(catalog, 'change-print', { variant: 'undo', call: ['undo', r.witness] }).text);
  if (op === 'start') extra.push(...connectClause(catalog));
  return extra;
}

/**
 * The line of a path that `keep` kept and did not place, with its reason. A path left blocked by another program or
 * behind a link still holds the bytes the agreement replaced: the intent file stays, and the replay of the keep places
 * it at once once the cause is gone (its finish comes before its replay test, I.5.8), as the next writing call does.
 * @param {any} catalog @param {any} n @param {string} witness
 */
function notPlacedLine(catalog, n, witness) {
  const path = n.path ?? n;
  const reason = n.reason ?? '';
  if (reason === 'changed during keep') return nextLine(catalog, 'keep-partial', { variant: 'changed', values: { path } });
  return nextLine(catalog, 'keep-partial', { values: { path, reason }, call: ['keep', witness] });
}

/** @type {Lines} */
function keepLines(r, { catalog, onServer }) {
  if (!Object.hasOwn(r, 'outcome')) return [];
  if (r.outcome === 'set aside') return [];
  if (r.outcome === 'unchanged') return [nextLine(catalog, 'unchanged')];
  if (r.outcome === 'placed, not agreed') return [nextLine(catalog, 'keep-not-agreed')];
  const extra = guideClause(catalog, 'keep-done', (guide) => ({ call: ['-C', guide, 'at', 'shape/correct-a-mistake'] }), Boolean(onServer));
  return [nextLine(catalog, 'keep-done', { call: ['change', '--back', r.witness], extra }), ...(r.not_placed ?? []).slice(0, 1).map((/** @type {any} */ n) => notPlacedLine(catalog, n, r.witness))];
}

/** @type {Lines} */
function undoLines(r, { out, catalog }) {
  if (r.outcome === 'returned' || r.outcome === 'returned; not returned') return [nextLine(catalog, 'undo-done', { call: ['undo', '--list'] })];
  const back = (out.next ?? []).find((/** @type {any} */ n) => Array.isArray(n.call) && n.call[0] === 'change');
  if (r.outcome === null && back) return [nextLineOf('unchanged', `agreements: ${callText(back.call)}`, back.call)];
  if (r.outcome !== 'unchanged') return [];
  return [nextLine(catalog, 'unchanged', back ? { extra: [nextLine(catalog, 'unchanged', { variant: 'back', call: back.call }).text] } : {})];
}

/** @type {Lines} */
function runLines(r, { catalog }) {
  if (!Object.hasOwn(r, 'executed')) return [];
  // The line that 4.4 prints for the result, then the sentence of the register.
  let said = catalog.get('hint run result');
  if (typeof r.next === 'string') said = r.next;
  else if (Array.isArray(r.next)) said = r.next.join(' ');
  // The register's clause follows a whole sentence here, so it starts as a sentence does.
  const clause = catalog.get('next run-result');
  return [nextLineOf('run-result', `${said} ${clause.charAt(0).toUpperCase()}${clause.slice(1)}`)];
}

// The notices and the remarks whose repair `check` proposes as one change (4.6, register, `tidy`).
const TIDY_NOTICES = new Set(['N405', 'N408', 'N419', 'N421', 'N425', 'N426', 'N427', 'N428', 'N429']);
const TIDY_REMARKS = new Set(['page behind', 'no harness file for']);

/** @type {Lines} */
function checkLines(r, { catalog, st }) {
  if (st?.facts?.none && typeof st.rootDir === 'string') {
    if (existsSync(join(st.rootDir, '.ai', 'agents'))) {
      return [nextLineOf('no-base-folder', catalog.get('hint start 1x'), null)];
    }
    const title = basename(st.rootDir) || 'My Folder';
    return [nextLineOf('no-base-folder', fillMessage(catalog.get('hint check start'), { call: `base start ${quoteWord(title)}` }), ['start', title])];
  }
  const remarks = r.remarks ?? [];
  const missingHarness = remarks.find((/** @type {any} */ x) => (Array.isArray(x) ? x[0] : x?.kind) === 'no harness file for');
  let harnessName = null;
  if (missingHarness) harnessName = Array.isArray(missingHarness) ? missingHarness[2] : missingHarness.argument;
  // A settings file that nobody agreed carries a repair: agree to it, or put the agreed text back (I.10).
  const unagreedSetting = (/** @type {any} */ x) => (Array.isArray(x) ? x[0] === 'harness setting' && x[2] === 'not agreed' : x?.kind === 'harness setting' && x?.argument === 'not agreed');
  const repairs = remarks.some((/** @type {any} */ x) => TIDY_REMARKS.has(Array.isArray(x) ? x[0] : x?.kind) || unagreedSetting(x))
    || (r.findings ?? []).some((/** @type {any} */ n) => TIDY_NOTICES.has(Array.isArray(n) ? n[1] : n?.code));
  if (!repairs) return [];
  return [nextLine(catalog, 'tidy', harnessName ? { call: ['connect', String(harnessName)] } : {})];
}

/** The lines of each operation that has some, by its name. @type {Record<string, Lines>} */
const OPERATION_LINES = { find: findLines, at: atLines, change: changeLines, start: changeLines, connect: changeLines, keep: keepLines, undo: undoLines, run: runLines, check: checkLines };

/**
 * The lines of the operation itself.
 * @param {string} op @param {Record<string, any>} args @param {any} out @param {any} catalog @param {any} said
 * @param {any} st @param {boolean} onServer
 * @returns {NextLine[]}
 */
function operationNext(op, args, out, catalog, said, st, onServer) {
  const r = out?.result;
  if (!r || typeof r !== 'object' || !Object.hasOwn(OPERATION_LINES, op)) return [];
  return OPERATION_LINES[op](r, { op, args, out, catalog, said, st, onServer });
}

/**
 * The state lines of an answer, set first in its head: those a lookup was given (`stateRead`, lookup.mjs), else those
 * of the root taken now. A call that wrote gives `leaves` (answerEnvelope): its head, like its envelope, describes the
 * folder as it leaves it (Part 1, I.4.1), read again here; a call that wrote nothing leaves the folder it read.
 * @param {string} op @param {any} st @param {any} out
 */
function stateReadBy(op, st, out) {
  const given = out.stateRead ?? null;
  delete out.stateRead;
  if (given !== null) return given;
  const said = stateHead(op, st, out.leaves && readsRootDisk(st) ? { disk: diskNow(st.rootDir) } : {});
  out.head = withRemarks([...said.head, ...(out.head ?? [])], said.remarks);
  return said;
}

/**
 * The calls that show again what waits under `.proposed/` as this user's proposal, one per form: the texts in one
 * `change --put ...`, then each `.edits` file, sorted by path; none where nothing waits.
 * @param {any} waiting the files of `.proposed/` the state head read, or null
 * @returns {string[][]}
 */
function waitingCalls(waiting) {
  if (!waiting) return [];
  const texts = waiting.texts.length ? [['change', ...waiting.texts.flatMap((/** @type {string} */ r) => ['--put', `${r.slice(0, -'.txt'.length)}=${PROPOSED}/${r}`])]] : [];
  return [...texts, ...waiting.edits.map((/** @type {any} */ e) => ['change', '--edits', `${PROPOSED}/${e.r}`])];
}

/**
 * The line `proposal-waiting` while this user's proposal waits: the first of its calls, and the others said after it.
 * @param {any} waiting @param {any} catalog @param {string | null} [agreedDate]
 * @returns {NextLine[]}
 */
function waitingLines(waiting, catalog, agreedDate = null) {
  const calls = waitingCalls(waiting);
  if (calls.length === 0) return [];
  const date = typeof agreedDate === 'string' && agreedDate.length >= 10 ? agreedDate.slice(0, 10) : '-';
  return [nextLine(catalog, 'proposal-waiting', { values: { date }, call: calls[0], extra: calls.slice(1).map((c) => callText(c)) })];
}

// The operations that carry `no-kernel` (4.6, register: "the four").
const NO_KERNEL_ON = new Set(['find', 'at', 'check', 'change']);

/**
 * The line `no-kernel` where the root face of the state read starts with no kernel the program carries (CONCEPTION 5,
 * item 1): the product's sentence, then the first sentence of paragraph 4 of the kernel of the language of the call,
 * read from that kernel's file. None where the state has no root face to read.
 * @param {string} op @param {any} st @param {any} catalog
 * @returns {NextLine[]}
 */
function kernelNext(op, st, catalog) {
  if (!NO_KERNEL_ON.has(op) || rootKernel(st) !== null) return [];
  return [nextLine(catalog, 'no-kernel', { values: { clause: kernelClause(catalog.lang) } })];
}

/**
 * The state lines, the head lines with their plain sentences and the `next:` lines of an answer, set on it in place.
 * A lookup brings the state lines it was given (`stateRead`, lookup.mjs); every other operation of the interface
 * takes them here, after its call.
 * @param {string} op @param {any} st the state the call read @param {Record<string, any>} args @param {any} out @param {any} catalog
 */
/**
 * Attach `last_agreed`, git `store_audit`, and X105 `environment` to `check` reusing `K` (0 extra git calls), and
 * `proposals`: every form that waits, which the one call of `proposal-waiting` cannot carry (a page draws each).
 */
function enrichCheck(/** @type {any} */ st, /** @type {any} */ out, /** @type {any} */ K, /** @type {any} */ catalog, /** @type {any} */ proposed) {
  if (Object.hasOwn(out.result, 'packages')) return;
  out.result.proposals = waitingCalls(proposed);
  if (K?.state === 'agreed') {
    const dt = K.date ?? K.committed ?? null;
    if (dt) out.result.last_agreed = dt;
  }
  if (!out.result.store_audit && K?.binding === 'git') {
    const a = auditStore(st, K);
    if (a.audit) out.result.store_audit = a.audit;
  }
  out.result.environment = probeEnvironment(st.rootDir, { probeLinks: false, lang: catalog?.lang ?? 'en', gitVersionValue: K?.gitVersion ?? null });
}

/** Attach `last_agreed` to `find` when the agreed state moved since `met.jsonl` (X115, M9). */
function enrichFind(/** @type {any} */ st, /** @type {any} */ out, /** @type {any} */ K) {
  if (K?.state !== 'agreed') return;
  const mine = metLineOf(st.rootDir);
  const plainMoved = K.binding === 'plain' && Boolean(mine?.manifest) && mine.manifest !== K.id;
  const gitMoved = K.binding === 'git' && Boolean(mine?.date && K.committed) && K.committed !== mine.date;
  if (plainMoved || gitMoved) out.result.last_agreed = K.date ?? K.committed ?? null;
}

/** Build `next:` lines for X113 conflict copies and X220 conflicted store copies. */
function syncExtraLines(/** @type {string} */ op, /** @type {any} */ st, /** @type {any} */ out, /** @type {any} */ said, /** @type {any} */ K) {
  /** @type {NextLine[]} */
  const extra = [];
  if ((op === 'check' || op === 'find' || op === 'change') && st.files instanceof Map) {
    const copies = detectConflictCopies(st.rootDir, st.files, K);
    if (copies.length > 0) {
      if (op === 'check' && !Object.hasOwn(out.result, 'packages')) out.result.conflict_copies = copies;
      const summary = copies.map((c) => c.notice).join('; ');
      extra.push(nextLineOf('tidy', `${summary} (${callText(copies[0].next_drop)})`, copies[0].next_drop));
    }
  }
  for (const kc of said.strangers?.kept_conflicts ?? []) {
    const call = ['keep', '--set-aside', kc.name];
    const recCalls = (kc.recovery?.paths ?? []).map((/** @type {any} */ p) => (p.call ? callText(p.call) : null)).filter(Boolean);
    const recSuffix = recCalls.length ? ` (${recCalls.join('; ')})` : '';
    extra.push(nextLineOf('replaced-elsewhere', `conflicted store copy ${kc.name}${recSuffix}: ${callText(call)}`, call));
  }
  return extra;
}

/** Enrich `check` and `find` results reusing `said.f.K` with zero extra git calls (X105, X113, X115, X216, X220). */
function enrichWithAgreed(/** @type {string} */ op, /** @type {any} */ st, /** @type {any} */ out, /** @type {any} */ said, /** @type {any} */ catalog) {
  if (!out.result || !readsRootDisk(st)) return [];
  const K = said.f?.K ?? null;
  if (op === 'check') enrichCheck(st, out, K, catalog, said.proposed);
  if (op === 'find') enrichFind(st, out, K);
  return syncExtraLines(op, st, out, said, K);
}

/** @param {string} op @param {any} st @param {Record<string, any>} args @param {any} out @param {any} catalog */
export function withNextLines(op, st, args, out, catalog, { onServer = false } = {}) {
  if (!out || typeof out !== 'object') return out;
  const said = stateReadBy(op, st, out);
  const extra = enrichWithAgreed(op, st, out, said, catalog);
  const head = (out.head ?? []).map((/** @type {any} */ h) => ({ ...h, text: h.text ?? stateSentence(catalog, h.id) }));
  const lines = [...headNext(catalog, head, said.f?.K ?? null, said.recovery ?? null), ...operationNext(op, args, out, catalog, said, st, onServer), ...extra];
  // A lookup on a partial state (Part 1, I.5.1): the repair first, as one change, under the id `set-aside`.
  if (LOOKUPS.has(op) && typeof out.result?.partial_repair === 'string') lines.push(nextLine(catalog, 'set-aside', { values: { repair: out.result.partial_repair } }));
  if (!(op === 'change' && out.result?.witness)) lines.push(...waitingLines(said.proposed, catalog, said.f?.K?.date ?? null));
  out.head = head;
  out.next = orderedWithKernel(lines, kernelNext(op, st, catalog));
  return out;
}

/**
 * Filter and rewrite `next:` lines for the MCP server door: no `next:` entry may name a CLI-only command or
 * a tool that the server does not offer (such as `base data`).
 * @param {NextLine[]} next
 * @param {Set<string>} offeredTools
 * @returns {NextLine[]}
 */
export function serverNextLines(next, offeredTools) {
  return (next ?? []).map((entry) => {
    const call = Array.isArray(entry.call) && offeredTools.has(entry.call[0]) ? entry.call : null;
    const text = String(entry.text ?? '').replace(/\bbase\s+data\b[^;\n]*/g, 'the guide resource');
    return { ...entry, text, call };
  });
}

/**
 * The `next:` lines in the order of the register, the line of the product `no-kernel` among them only where the ids
 * of ring 2 leave it a place (Part 1, I.4.3: its condition is the product's, so it never displaces one of theirs).
 * @param {NextLine[]} lines @param {NextLine[]} kernel
 */
function orderedWithKernel(lines, kernel) {
  const own = lines.find((l) => !['first-meeting', 'replaced-elsewhere', 'not-agreed', 'proposal-waiting', 'not-a-waiting-proposal'].includes(l.id))?.id ?? null;
  const standard = orderNext(lines, own);
  const room = standard.length + kernel.length <= 4 && standard[0]?.id !== 'no-base-folder';
  return kernel.length > 0 && room ? orderNext([...lines, ...kernel], own) : standard;
}
