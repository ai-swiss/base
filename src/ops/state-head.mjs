// The state lines of an answer (Part 1 of the program text, I.3.4, I.4.2 rows 2 to 11): what the agreed state, the
// side store, the user record and `.proposed/` say about the root, as entries of `head`, in the order of the table of
// I.4.2. One function for every operation and both doors. A lookup takes them with the state in force it answers on
// (lookup.mjs); every other operation takes them after its call, so that a writing call describes the folder as it
// leaves it (I.4.1); a non-answer carries those that hold (I.4.2).
//
// The lines stand on a call that reads the root's disk, or the state in force of the root (`--state in-force`). A
// query on another state (`dir:`, `rev:`, `facts:`) consults no agreed state and carries none (I.3.8, What a call
// consults).

import { lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { newerThanTested } from '../core/agreed.mjs';
import { agreedSet, factsOfTree, stateInForce } from '../core/inforce.mjs';
import { headEntry } from '../core/next.mjs';
import { cmpBytes } from '../core/order.mjs';
import { readDiskTree } from '../core/sources.mjs';

/** @typedef {{ id: string, label: string, arguments: string[], text: string | null }} HeadEntry */

const QUERIES = new Set(['find', 'at', 'why', 'check', 'facts']);
const FIRST_MEETING_ON = new Set(['find', 'at', 'why', 'change']);
const PROPOSED_ON = new Set(['find', 'at', 'check', 'change']);
// The calls that give the agreed set to the state lines, which then say `agreed-outside-base` under git (I.3.5).
const OUTSIDE_BASE_ON = new Set(['check', 'change']);
/** The nine operations of the interface; the product's other commands carry no state line. */
const STANDARD_OPERATIONS = new Set(['find', 'at', 'why', 'check', 'facts', 'change', 'keep', 'undo', 'run']);
const PROPOSED = '.proposed';

/**
 * Whether a state read is the root's disk, or its state in force: the states whose answers carry state lines.
 * @param {any} st
 */
export function readsRootDisk(st) {
  return Boolean(st && st.sourceKind === 'disk' && st.rootDir && st.files && (st.ref?.kind === 'disk' || st.ref?.kind === 'in-force'));
}

/** The disk of a state read: the state itself, or the disk under its state in force. @param {any} st */
const diskOf = (st) => st.disk ?? { files: st.files, other: st.other, dots: st.dots, facts: st.facts };

/**
 * The state in force of a state read from the root's disk, read once per state read: the reading `heldInForce` that a
 * caller made once for many calls on a state nothing writes (the export, src/server/export.mjs), or the one an earlier
 * step of the same call made. A state read lives for one call, so nothing outlives the call it was read for (4.6).
 * @param {any} st
 */
export function inForceOf(st) {
  if (!st.heldInForce) {
    const d = diskOf(st);
    st.heldInForce = stateInForce(st.rootDir, d, d.facts);
  }
  return st.heldInForce;
}

/**
 * The disk of the root as a call leaves it: read again, with its facts.
 * @param {string} root
 */
export function diskNow(root) {
  const tree = readDiskTree(root, 'disk');
  return { files: tree.files, other: tree.other, dots: tree.dots, facts: factsOfTree(tree) };
}

/** A date-time of RFC 3339 in UTC, to the second. @param {Date} d */
const dateTime = (d) => `${d.toISOString().slice(0, 19)}Z`;

/** This user, where the platform gives owners; else null. */
const thisUser = () => (typeof process.getuid === 'function' ? process.getuid() : null);

/**
 * The files of `.proposed/` of the root: those that wait as this user's proposal (`<path>.txt`, and the `.edits`
 * files of the product), and those not counted as a waiting proposal (I.5.7, Where a proposal waits): a file that
 * the tree of `HEAD` holds, or that stands in a root this user has not met, or whose owner is not this user. Who wrote
 * such a file is not known: only that nothing ties it to this user's proposal.
 * @param {string} root @param {any} K the agreed state @param {boolean} met
 * @returns {{ texts: string[], edits: { r: string, mtime: number }[], left: string[], newest: number }}
 */
function proposedFiles(root, K, met) {
  const out = { texts: /** @type {string[]} */ ([]), edits: /** @type {{ r: string, mtime: number }[]} */ ([]), left: /** @type {string[]} */ ([]), newest: 0 };
  const me = thisUser();
  for (const r of filesUnder(join(root, PROPOSED))) {
    if (!r.endsWith('.txt') && !r.endsWith('.edits')) continue;
    const st = lstatSync(join(root, PROPOSED, r));
    const inHead = K.binding === 'git' && K.state === 'agreed' && K.holds(`${PROPOSED}/${r}`);
    if (inHead || !met || (me !== null && st.uid !== me)) {
      out.left.push(`${PROPOSED}/${r}`);
      continue;
    }
    out.newest = Math.max(out.newest, st.mtimeMs);
    if (r.endsWith('.edits')) out.edits.push({ r, mtime: st.mtimeMs });
    else out.texts.push(r);
  }
  out.texts.sort(cmpBytes);
  out.edits.sort((a, b) => cmpBytes(a.r, b.r));
  out.left.sort(cmpBytes);
  return out;
}

/**
 * The regular files below a folder, as paths relative to it written with `/`, `.gitignore` of the folder left out;
 * none where the folder is absent or cannot be read.
 * @param {string} dir @returns {string[]}
 */
function filesUnder(dir) {
  /** @type {string[]} */
  const found = [];
  const walk = (/** @type {string} */ rel) => {
    let entries;
    try {
      entries = readdirSync(join(dir, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const r = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory()) walk(r);
      else if (e.isFile() && r !== '.gitignore') found.push(r);
    }
  };
  walk('');
  return found;
}

/**
 * The arguments of `not-yet-agreed` (I.4.2 row 10): the number of files; the first three paths, sorted, joined by
 * `, `; the newest modification time among them, to the second; then the owner of that file where the platform gives
 * one and it is not this user (its user id, the one the system gives).
 * @param {string} root @param {string[]} paths sorted
 */
function notYetAgreedArguments(root, paths) {
  let newest = null;
  for (const p of paths) {
    let st;
    try {
      st = lstatSync(join(root, p));
    } catch {
      continue;
    }
    if (newest === null || st.mtimeMs > newest.mtimeMs) newest = st;
  }
  const args = [String(paths.length), paths.slice(0, 3).join(', ')];
  if (newest !== null) {
    args.push(dateTime(newest.mtime));
    const me = thisUser();
    if (me !== null && newest.uid !== me) args.push(String(newest.uid));
  }
  return args;
}

/**
 * The line of the agreed state's own list (agreed.mjs gives each as `{id, line}`) split into its arguments.
 * @param {{ id: string | null, line: string }} l
 * @returns {string[]}
 */
function argumentsOfLine(l) {
  const rest = (/** @type {string} */ label) => (l.line.startsWith(label) ? l.line.slice(label.length).trim() : '');
  if (l.id === 'busy') return [rest('busy:')];
  if (l.id === 'displaced') return rest('saves moved to the undone store:').split(', ').filter((p) => p !== '');
  if (l.id === 'replaced-elsewhere') {
    const m = /your keep of (\S+) is not in force( \(not verified\))?/.exec(l.line);
    return m ? [m[1], ...(m[2] ? ['not verified'] : [])] : [];
  }
  return [];
}

/** The ids of the head lines that stand after the remarks in the table of I.4.2 (rows 14 to 16), the remarks first. */
const FROM_THE_REMARKS = new Set(['page-behind', 'kept-state-not-verified', 'the-git-index-was-not-updated', 'finished-an-interrupted-keep', 'finished-an-interrupted-run', 'commit-set-aside', 'git-newer-than-tested', 'since', 'trust']);

/**
 * A head with the remarks of the state read set at their row (I.4.2, row 14): before the first remark of the call or
 * the first line of rows 15 and 16, else at the end; a remark the call gives already is not given twice.
 * @param {HeadEntry[]} head @param {HeadEntry[]} remarks
 */
export function withRemarks(head, remarks) {
  const key = (/** @type {HeadEntry} */ h) => JSON.stringify([h.id, h.arguments]);
  const have = new Set(head.map(key));
  const add = remarks.filter((r) => !have.has(key(r)));
  if (add.length === 0) return head;
  const at = head.findIndex((h) => FROM_THE_REMARKS.has(h.id));
  return at < 0 ? [...head, ...add] : [...head.slice(0, at), ...add, ...head.slice(at)];
}

/**
 * The remarks the agreed state gives for every answer that uses its paths (I.3.5, A path under a filter): under git,
 * `kept-state-not-verified` with the attribute and its value, once per attribute and value, sorted; then, under a git
 * newer than every version played, `git-newer-than-tested` with the version.
 * @param {any} K @param {any} inForce
 * @returns {HeadEntry[]}
 */
function stateRemarks(K, inForce) {
  if (K.binding !== 'git') return [];
  const newer = K.gitVersion && newerThanTested(K.gitVersion) ? [headEntry('git-newer-than-tested', [K.gitVersion])] : [];
  if (K.state !== 'agreed' || typeof K.remarks !== 'function') return newer;
  const said = new Set(/** @type {string[]} */ (K.remarks([...inForce.agreed].sort(cmpBytes))));
  return [...[...said].sort(cmpBytes).map((line) => headEntry('kept-state-not-verified', [line.replace(/^kept state not verified: /, '')])), ...newer];
}

/**
 * The state lines of an answer of `op` on the state `st` (rows 2 to 11 of I.4.2), the remarks of the agreed state
 * (row 14, which `withRemarks` places), and the files of `.proposed/` that wait as this user's proposal. `f` is the
 * state in force already computed for this disk, when the caller has it; `disk` the disk as the call leaves it, for a
 * writing call.
 * @param {string} op @param {any} st
 * @param {{ f?: any, disk?: any }} [opts]
 * @returns {{ head: HeadEntry[], remarks: HeadEntry[], proposed: ReturnType<typeof proposedFiles> | null, f: any }}
 */
/** Extract the optional fork recovery and store strangers from agreed state lines. @param {any[]} lines */
function lineExtras(lines) {
  return {
    recovery: lines.find((l) => l.id === 'replaced-elsewhere')?.recovery ?? null,
    strangers: lines.find((l) => l.id === 'store-strangers')?.strangers ?? null,
  };
}

/** @param {string} op @param {any} st @param {{ f?: any, disk?: any }} [opts] */
export function stateHead(op, st, { f = null, disk = null } = {}) {
  if (!STANDARD_OPERATIONS.has(op) || !readsRootDisk(st)) return { head: [], remarks: [], proposed: null, f: null, recovery: null, strangers: null };
  const inForce = f ?? (disk === null ? inForceOf(st) : stateInForce(st.rootDir, disk, disk.facts));
  const K = inForce.K;
  const lines = K.lines(OUTSIDE_BASE_ON.has(op) ? { agreed: agreedSet(inForce.facts) } : undefined);
  const met = !lines.some((/** @type {any} */ l) => l.id === 'first-meeting');
  const head = [...caseLines(op, K, inForce, met), ...storeLines(lines)];
  if (K.state === 'agreed' && inForce.notAgreed.length > 0) head.push(headEntry('not-yet-agreed', notYetAgreedArguments(st.rootDir, inForce.notAgreed)));
  const proposed = PROPOSED_ON.has(op) ? proposedFiles(st.rootDir, K, met) : null;
  for (const file of proposed?.left ?? []) head.push(headEntry('not-a-waiting-proposal', [file]));
  return { head, remarks: stateRemarks(K, inForce), proposed, f: inForce, ...lineExtras(lines) };
}

/**
 * Rows 2 to 4 of I.4.2: no agreed state (on a query), an agreed state that cannot be read, a first meeting with the
 * number of agreed paths that differ from K (on find, at, why and change).
 * @param {string} op @param {any} K @param {any} inForce @param {boolean} met
 * @returns {HeadEntry[]}
 */
function caseLines(op, K, inForce, met) {
  const head = [];
  if (K.state === 'none' && QUERIES.has(op)) head.push(headEntry('no-agreed-state'));
  if (K.state === 'unreadable') head.push(headEntry('agreed-state-unreadable', [K.cause]));
  if (!met && FIRST_MEETING_ON.has(op)) {
    const n = inForce.notMet?.length ?? inForce.notAgreed.filter((/** @type {string} */ p) => K.holds(p)).length;
    head.push(headEntry('first-meeting', n > 0 ? [n] : []));
  }
  return head;
}

/**
 * Rows 5 to 9 of I.4.2, from the lines of the agreed state and its side store, in the order of the table: each with
 * its arguments as the binding gives them, else read from its line.
 * @param {any[]} lines
 * @returns {HeadEntry[]}
 */
function storeLines(lines) {
  const head = [];
  for (const id of ['replaced-elsewhere', 'agreed-outside-base', 'placing-incomplete', 'busy', 'displaced']) {
    for (const l of lines.filter((/** @type {any} */ x) => x.id === id)) head.push(headEntry(id, Array.isArray(l.arguments) ? l.arguments : argumentsOfLine(l)));
  }
  return head;
}
