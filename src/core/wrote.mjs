// What a tool of level `local` or above wrote (program, Part 1, I.6.5). A run holds `kept.lock` from before it reads
// the folder until its return has placed, so no keep or undo moves K between the two reads; it leaves a record of its
// run in the side store before the tool starts, which the return removes, and which the next writing call finishes
// where the program was stopped before its return.
//
// Around the call the program reads every file at or below the root, the side store and, under git, the parts of the
// git directory that git or the consent layer reads as configuration or as the agreed state (`HEAD`, `index`,
// `config`, `packed-refs`, `refs/`, `info/`, `hooks/`, the side store), wherever git keeps them; they are named
// `.git/<part>` in the rows. The rest of `.git/` is not read. Each path falls in one class:
//
// | class (predicate)          | paths                                                         | after the call            |
// |----------------------------|---------------------------------------------------------------|---------------------------|
// | `toEarlier`                | the side store outside its objects, the git parts, a `.git`   | its bytes before the call |
// |                            | file at the root                                              | the tool's kept `.aside`  |
// | `storeObject`              | an object of the side store                                   | one that stood is put     |
// |                            |                                                               | back; a new one stays     |
// | `toAgreed`                 | an instruction file, a harness file                           | K's bytes, by the placing |
// | (none)                     | every other file                                              | stays as written          |
//
// `listedFirst` names the paths of the side store and of the git directory, which `wrote` lists first. Every return
// is made against K as read before the tool started.

import { randomBytes } from 'node:crypto';
import { closeSync, constants as C, copyFileSync, existsSync, fchmodSync, linkSync, mkdirSync, openSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MISSING, finishAgreed, lockAgreed, openAgreed, refusalOf, releaseWriteLock, returnAgreed, testsAgreed } from './agreed.mjs';
import { RefusalError, refusalWithHint } from './envelope.mjs';
import { fsyncFdSafe, fsyncParentSafe, unlinkSafe } from './fsport.mjs';
import { absOf, digest, inSideStore, listedFirst, lstatOrNull, placeOf, placesOf, PROPOSED, readNow, RECORD, snapshot, storeObject, toAgreed, toEarlier } from './wrote-snapshot.mjs';
import { parseStrictJson } from './safe-json.mjs';

export { snapshot };

const NOFOLLOW = C.O_NOFOLLOW ?? 0;

/** The most numbered names a kept copy takes before the call gives up on it. */
const KEPT_NAMES = 1000;

/** Check that no existing directory segment under `.proposed/` is a link or non-directory. */
function hasLinkUnderProposed(/** @type {string} */ root, /** @type {string} */ rel) {
  let at = root;
  for (const seg of [PROPOSED, ...rel.split('/').slice(0, -1)]) {
    at = join(at, seg);
    const st = lstatOrNull(at);
    if (st !== null && !st.isDirectory()) return true;
  }
  return false;
}

/** Find an identical or free slot under `.proposed/` and place `bytes` there. */
function placeInProposedSlot(/** @type {string} */ root, /** @type {string} */ rel, /** @type {Buffer} */ bytes, /** @type {string} */ suffix, /** @type {boolean} */ only) {
  const max = only ? 1 : KEPT_NAMES;
  for (let n = 1; n <= max; n++) {
    const name = n === 1 ? `${rel}${suffix}` : `${rel}.${n}${suffix}`;
    const target = join(root, PROPOSED, name);
    const there = lstatOrNull(target);
    if (there !== null) {
      if (there.isFile() && readNow(target)?.equals(bytes)) return { at: `${PROPOSED}/${name}` };
      if (only) return { taken: true };
      continue;
    }
    if (placeNew(target, bytes)) return { at: `${PROPOSED}/${name}` };
  }
  return { fault: 'no free name to keep it' };
}

/** @typedef {{ bytes: Buffer, mode: number } | { link: string }} Earlier */

/**
 * Keep bytes under `.proposed/`, at `<rel>` or at the first free numbered name `<stem>.<n><suffix>`.
 * @param {string} root @param {string} rel @param {Buffer} bytes @param {{ suffix: string, only?: boolean }} name
 * @returns {{ at?: string, taken?: boolean, fault?: string }}
 */
function keepUnderProposed(root, rel, bytes, { suffix, only = false }) {
  if (hasLinkUnderProposed(root, rel)) return { fault: 'link on the path' };
  try {
    mkdirSync(dirname(join(root, PROPOSED, rel)), { recursive: true });
    try { writeFileSync(join(root, PROPOSED, '.gitignore'), '*\n', { flag: 'wx' }); } catch (err) {
      if (/** @type {any} */ (err).code !== 'EEXIST') throw err;
    }
    return placeInProposedSlot(root, rel, bytes, suffix, only);
  } catch (err) {
    return { fault: /** @type {any} */ (err).code ?? 'not written' };
  }
}

/** Write bytes at a path that does not exist, by a temporary file linked to it; false where another file took it. */
function placeNew(/** @type {string} */ target, /** @type {Buffer} */ bytes) {
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  const fd = openSync(tmp, C.O_WRONLY | C.O_CREAT | C.O_EXCL | NOFOLLOW, 0o666);
  try {
    let off = 0;
    while (off < bytes.length) off += writeSync(fd, bytes, off, bytes.length - off);
    // The bytes are durable before a name is given to them: a power cut never leaves the name on an empty file.
    fsyncFdSafe(fd);
  } catch (err) {
    closeSync(fd);
    unlinkSafe(tmp);
    throw err;
  }
  closeSync(fd);
  try {
    linkSync(tmp, target);
    fsyncParentSafe(target);
    return true;
  } catch (err) {
    if (/** @type {any} */ (err).code === 'EEXIST') return false;
    throw err;
  } finally {
    unlinkSafe(tmp);
  }
}

/** A new file with these bytes and mode, flushed before it is closed: the rename that follows never publishes a file whose bytes a power cut can lose. */
function writeSyncedNew(/** @type {string} */ at, /** @type {Buffer} */ bytes, /** @type {number} */ mode) {
  const fd = openSync(at, C.O_WRONLY | C.O_CREAT | C.O_EXCL | NOFOLLOW, 0o600);
  try {
    let off = 0;
    while (off < bytes.length) off += writeSync(fd, bytes, off, bytes.length - off);
    fchmodSync(fd, mode);
    fsyncFdSafe(fd);
  } finally {
    closeSync(fd);
  }
}

/**
 * Put a path back to what it held before the call, absent where it held nothing, by temporary file and rename in its
 * own folder. Every existing folder on the path below `base` is a real folder. Returns null, or why it could not be
 * done.
 * @param {string} base @param {string} rel @param {Earlier | undefined} was
 */
function putBack(base, rel, was) {
  const at = join(base, rel);
  let dir = base;
  for (const seg of rel.split('/').slice(0, -1)) {
    dir = join(dir, seg);
    const st = lstatOrNull(dir);
    if (st !== null && !st.isDirectory()) return 'link on the path';
  }
  const now = lstatOrNull(at);
  if (now !== null && now.isDirectory()) return 'a folder on the path';
  try {
    if (was === undefined) {
      if (now !== null) unlinkSync(at);
      return null;
    }
    mkdirSync(dirname(at), { recursive: true });
    const tmp = `${at}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      if ('link' in was) symlinkSync(was.link, tmp);
      else writeSyncedNew(tmp, was.bytes, was.mode & 0o7777);
      renameSync(tmp, at);
    } catch (err) {
      unlinkSafe(tmp);
      throw err;
    }
    fsyncParentSafe(at);
    return null;
  } catch (err) {
    return /** @type {any} */ (err).code ?? 'not written';
  }
}

/**
 * The return of one path put back to its earlier bytes: the tool's bytes, read where the tool worked (`from`), kept
 * under `.proposed/` as `<path>.aside`, then the path put back. Its row: `set aside: <where>`, `returned` where the
 * tool removed it, or `not verified: <reason>`.
 * @param {string} root @param {any} before @param {string} p @param {string} from
 */
function setAside(root, before, p, from) {
  const now = readNow(absOf(before.places, from, p));
  let kept = null;
  if (now !== null) {
    const k = keepUnderProposed(root, p, now, { suffix: '.aside' });
    if (k.fault) return `not verified: ${k.fault}`;
    kept = k.at;
  }
  const fault = putBack(...placeOf(before.places, root, p), before.earlier.get(p));
  if (fault) return `not verified: ${fault}`;
  return kept === null ? 'returned' : `set aside: ${kept}`;
}

/**
 * The return of an object of the side store: one that stood before the call and that the tool removed or changed is
 * put back, from the link the record of the run holds or from bytes of the call with the same digest; one the tool
 * made stays (an object no manifest names is no part of K). Its row: `returned`, `written`, or `not verified`.
 * @param {string} root @param {any} before @param {string} p @param {string} from
 */
function returnObject(root, before, p, from) {
  const was = before.get(p);
  if (was === undefined || was.startsWith('link') || was.startsWith('unreadable')) return written(root, from, before, p);
  const bytes = [before.objects?.get(p), ...before.held.values()]
    .map((b) => (typeof b === 'string' ? readNow(b) : b ?? null))
    .find((b) => b !== null && digest(b) === was);
  if (bytes === undefined) return 'not verified: object changed in place, no copy kept';
  const fault = putBack(...placeOf(before.places, root, p), { bytes, mode: 0o644 });
  return fault ? `not verified: ${fault}` : 'returned';
}

/** The row of a path the tool may write: `written` where it wrote the root, else what bringing it back gives. */
function written(/** @type {string} */ root, /** @type {string} */ from, /** @type {any} */ before, /** @type {string} */ p) {
  return from === root ? 'written' : bringBack(root, from, before, p);
}

/**
 * Bring a path the tool wrote in a copy of the folder back into the root: its bytes and mode, its link, or its
 * removal, by the same put back as a guarded path. A path that another writer changed in the folder during the call
 * is left as that writer left it. Its row: `written`, or `not verified: <reason>`.
 * @param {string} root @param {string} from @param {any} before @param {string} p
 */
function bringBack(root, from, before, p) {
  if (kindNow(absOf(before.places, root, p)) !== kindOf(before.get(p))) return 'not verified: changed in the folder during the call';
  const there = absOf(before.places, from, p);
  const st = lstatOrNull(there);
  /** @type {Earlier | undefined} */
  let was;
  if (st?.isSymbolicLink()) was = { link: readlinkSync(there) };
  else if (st !== null) {
    const bytes = readNow(there);
    if (bytes === null) return 'not verified: not read in the copy';
    was = { bytes, mode: st.mode };
  }
  const fault = putBack(...placeOf(before.places, root, p), was);
  return fault ? `not verified: ${fault}` : 'written';
}

/** What a path holds now, as a snapshot names it: its digest, `link`, or undefined where it is absent. @param {string} at */
function kindNow(at) {
  const there = lstatOrNull(at);
  if (there === null) return undefined;
  if (there.isSymbolicLink()) return 'link';
  const bytes = readNow(at);
  return bytes === null ? null : digest(bytes);
}

/** A value of a snapshot, a link of any target named `link`. @param {string | undefined} v */
function kindOf(v) {
  return v !== undefined && v.startsWith('link') ? 'link' : v;
}

/**
 * The rows of `wrote` for a call, and the returns it makes. Each row is `[path, what]`: `waits for a yes`, `returned`,
 * `set aside: <where>`, `written`, or `not verified: <reason>`. `before` is the snapshot taken before the tool started,
 * with the agreed state of that moment. `from` is the folder the tool worked in, the root or a copy of it, which
 * `after` read; from a copy, a path the tool may write is brought back into the root, and every other is returned
 * from the copy's bytes, so that its bytes never stand in the folder. `held`: the caller holds `kept.lock` already.
 * @param {string} root @param {ReturnType<typeof snapshot>} before @param {Map<string, string>} after
 * @param {{ timeLimits?: { lock: number, rename: number }, from?: string, held?: boolean }} [opts]
 * @returns {Promise<Array<[string, string]>>}
 */
export async function settleWrites(root, before, after, { timeLimits = { lock: 10, rename: 10 }, from = root, held = false } = {}) {
  const paths = [...new Set([...before.keys(), ...after.keys()])].filter((p) => before.get(p) !== after.get(p));
  paths.sort((a, b) => {
    if (listedFirst(a) !== listedFirst(b)) return listedFirst(a) ? -1 : 1;
    return Buffer.compare(Buffer.from(a), Buffer.from(b));
  });
  /** @type {Map<string, string>} */
  const rows = new Map();
  const toReturn = [];
  const inStore = [];
  for (const p of paths) {
    const now = after.get(p);
    if (now !== undefined && now.startsWith('unreadable')) rows.set(p, `not verified: ${p} (${now})`);
    else if (inSideStore(p)) inStore.push(p);
    else if (toEarlier(p)) rows.set(p, setAside(root, before, p, from));
    else if (listedFirst(p) || !toAgreed(p)) rows.set(p, written(root, from, before, p));
    else toReturn.push(p);
  }
  if (toReturn.length || inStore.length) {
    for (const [p, what] of await returnFiles(root, before, { toReturn, inStore, from }, { timeLimits, held })) rows.set(p, what);
  }
  return paths.map((p) => /** @type {[string, string]} */ ([p, /** @type {string} */ (rows.get(p))]));
}

/**
 * The return of the side store and of the files a tool may not change, as a writing call: under `kept.lock`, the side
 * store first, so that the finish and the placing read it as it stood before the call; its rows by path.
 * @param {string} root @param {any} before @param {{ toReturn: string[], inStore: string[], from: string }} paths
 * @param {{ timeLimits: any, held: boolean }} opts
 */
async function returnFiles(root, before, { toReturn, inStore, from }, { timeLimits, held }) {
  const all = [...inStore, ...toReturn];
  const notVerified = (/** @type {string} */ why) => new Map(all.map((p) => [p, `not verified: ${why}`]));
  const tests = testsAgreed(root, { names: toReturn, timeLimits });
  const refused = refusalOf(tests, root, { readOnly: () => '.' });
  if (refused) return notVerified(`${refused.code} ${refused.refusalCause}`);
  let lock = null;
  if (!held) {
    try {
      lock = await lockAgreed(root, { timeLimit: timeLimits.lock });
    } catch (err) {
      return notVerified(`${/** @type {any} */ (err).code} ${/** @type {any} */ (err).refusalCause ?? 'not read'}`);
    }
  }
  try {
    const rows = new Map(inStore.map((p) => [p, storeObject(p) ? returnObject(root, before, p, from) : setAside(root, before, p, from)]));
    if (toReturn.length === 0) return rows;
    finishAgreed(root, { tested: true, timeLimits });
    for (const [p, what] of placeReturns(root, before, toReturn, { timeLimits, from })) rows.set(p, what);
    return rows;
  } finally {
    if (lock !== null) releaseWriteLock(lock);
  }
}

/**
 * Under the lock, after the finish: each path's row against K as it stood before the call, and the placing. K is the
 * copy read before the call; a run finished after a stop reads it again, once the side store is back, and a K that is
 * not the one the record names is said for every path.
 */
function placeReturns(/** @type {string} */ root, /** @type {any} */ before, /** @type {string[]} */ toReturn, /** @type {{ timeLimits: any, from: string }} */ { timeLimits, from }) {
  const K = before.agreed ?? openAgreed(root);
  const rows = new Map();
  const ret = new Map();
  const moved = before.agreed === null && before.agreedId !== (K.state === 'agreed' ? K.id : null);
  for (const p of toReturn) {
    const one = moved ? backToEarlier(root, before, p, from, 'changed since shown') : returnOf(root, K, before, p, from);
    rows.set(p, one.row);
    if (one.entry) ret.set(p, one.entry);
  }
  if (ret.size === 0) return rows;
  const out = returnAgreed(root, { ret, base: K.state === 'agreed' ? K.id : 'none', tested: true, timeLimits });
  if (out.kind === 'refused') for (const p of ret.keys()) rows.set(p, `not verified: ${out.cause}`);
  for (const n of out.notPlaced ?? []) rows.set(n.path, `not verified: ${n.reason}`);
  return rows;
}

/**
 * The bytes a tool left in an instruction file wait under `.proposed/<path>.txt`; where a text of another wait stands
 * there, they are kept under `.proposed/<path>.aside` instead, and the row says where. `{ row, fault }`.
 * @param {string} root @param {string} p @param {Buffer} bytes
 */
function keepToolText(root, p, bytes) {
  const waits = keepUnderProposed(root, p, bytes, { suffix: '.txt', only: true });
  if (waits.at) return { row: 'waits for a yes', fault: null };
  if (waits.fault) return { row: null, fault: waits.fault };
  const aside = keepUnderProposed(root, p, bytes, { suffix: '.aside' });
  return aside.fault ? { row: null, fault: aside.fault } : { row: `set aside: ${aside.at}`, fault: null };
}

/**
 * Where K cannot give a path its agreed bytes: the tool's bytes are kept as `keepToolText` keeps them, and the path
 * goes back to the bytes it held before the call, absent where it held none, so that no text of the tool stays in it.
 * The row is `not verified` with `why`.
 * @param {string} root @param {any} before @param {string} p @param {string} from @param {string} why
 */
function backToEarlier(root, before, p, from, why) {
  const now = readNow(join(from, p));
  if (now !== null) {
    const kept = keepToolText(root, p, now);
    if (kept.fault) return { row: `not verified: ${kept.fault}`, entry: null };
  }
  const was = before.held.get(p);
  const fault = putBack(root, p, was ? { bytes: was, mode: 0o644 } : undefined);
  return { row: `not verified: ${fault ?? why}`, entry: null };
}

/**
 * What the return of one path takes: its row, and the entry of the placing (`tool`, the bytes the tool left, null
 * where it removed the file; `prior`, the bytes the file held before the call where K cannot give them back).
 * @param {string} root @param {any} K @param {any} before @param {string} p @param {string} from
 */
function returnOf(root, K, before, p, from) {
  const kb = K.state === 'agreed' && K.holds(p) ? K.bytes(p) : null;
  if (kb === MISSING) return backToEarlier(root, before, p, from, MISSING);
  const now = readNow(join(from, p));
  const held = before.held.get(p) ?? null;
  const givenBack = held !== null && kb !== null && held.equals(kb);
  const prior = held !== null && !givenBack && !(now !== null && held.equals(now)) ? held : null;
  if (now === null) return { row: 'returned', entry: { tool: null, prior } };
  const kept = keepToolText(root, p, now);
  if (kept.fault) return { row: `not verified: ${kept.fault}`, entry: null };
  return { row: kept.row, entry: { tool: now, prior } };
}

// ---------------------------------------------------------------------------------------------------------------
// The run: its lock, its record, its return, and the finish of a run the program was stopped in.

/**
 * The start of a run of a writing level: the tests of a writing call, `kept.lock` held until `closeRun`, the finish of
 * a run stopped before its return, the snapshot, then the record of this run in the side store. A refusal of the
 * tests, of the lock (R05 `busy`) or of the record comes before the tool starts, and leaves nothing.
 * @param {string} root @param {{ tool: string, timeLimits: { lock: number, rename: number }, onProgress?: ((p: any) => void) | null }} opts
 * @returns {Promise<{ root: string, before: any, lock: any, finished: { tool: string, rows: Array<[string, string]> } | null }>}
 */
export async function openRun(root, { tool, timeLimits, onProgress = null }) {
  const refused = refusalOf(testsAgreed(root, { timeLimits }), root, { readOnly: () => '.' });
  if (refused) throw refused;
  const lock = await lockAgreed(root, { timeLimit: timeLimits.lock, call: `run ${tool}`, onProgress });
  try {
    const finished = await finishRun(root, { timeLimits, held: true });
    const before = snapshot(root);
    writeRecord(before, tool);
    return { root, before, lock, finished };
  } catch (err) {
    releaseWriteLock(lock);
    throw err;
  }
}

/**
 * The return of a run: what the tool wrote, read in `from` (the root, or the copy it worked in), returned as
 * `settleWrites` returns it; then the record removed and the lock given back. Where the return throws, the record
 * stays for the next writing call to finish, and the lock is given back all the same. A record that cannot be removed
 * once the return placed stays too, `recordLeft` says so: the next writing call finishes it and finds the folder
 * returned already.
 * @param {{ root: string, before: any, lock: any }} run @param {{ timeLimits: any, from?: string }} opts
 */
export async function closeRun(run, { timeLimits, from = run.root }) {
  try {
    const rows = await settleWrites(run.root, run.before, snapshot(from, { agreed: false, places: run.before.places }), { timeLimits, from, held: true });
    let recordLeft = false;
    try {
      dropRecord(run.before.places);
    } catch {
      recordLeft = true;
    }
    return { rows, commits: commitsSetAside(run.root, run.before, rows), recordLeft };
  } finally {
    releaseWriteLock(run.lock);
  }
}

/** A ref line of git: the name of a commit, alone. */
const REF_LINE = /^([0-9a-f]{40}|[0-9a-f]{64})\n?$/;

/** Extract `[ref, commit]` pairs from one set-aside ref or packed-refs file. */
function refsFromAsideFile(/** @type {string} */ p, /** @type {string} */ text) {
  if (p === '.git/packed-refs') return packedLines(text);
  const m = REF_LINE.exec(text);
  return m ? [[p.slice('.git/'.length), m[1]]] : [];
}

/**
 * The commits a return set aside with the refs that named them.
 * @param {string} root @param {any} before @param {Array<[string, string]>} rows
 * @returns {Array<{ ref: string, commit: string }>}
 */
function commitsSetAside(root, before, rows) {
  const earlier = (/** @type {string} */ p) => {
    const e = before.earlier.get(p);
    return e && 'bytes' in e ? e.bytes.toString('utf8') : '';
  };
  const packedBefore = new Map(packedLines(earlier('.git/packed-refs')));
  /** @type {Array<{ ref: string, commit: string }>} */
  const out = [];
  for (const [p, what] of rows) {
    const at = /^set aside: (.+)$/.exec(what);
    if (!at || !(p.startsWith('.git/refs/') || p === '.git/packed-refs')) continue;
    const text = readNow(join(root, at[1]))?.toString('utf8') ?? '';
    for (const [ref, commit] of refsFromAsideFile(p, text)) {
      const was = REF_LINE.exec(earlier(`.git/${ref}`))?.[1] ?? packedBefore.get(ref) ?? null;
      if (commit !== was) out.push({ ref, commit });
    }
  }
  return out;
}

/** The refs a `packed-refs` text names, `[ref, commit]`. @param {string} text @returns {Array<[string, string]>} */
function packedLines(text) {
  return text.split('\n').map((l) => /^([0-9a-f]{40}|[0-9a-f]{64}) (refs\/\S+)$/.exec(l)).filter((m) => m !== null).map((m) => /** @type {[string, string]} */ ([/** @type {any} */ (m)[2], /** @type {any} */ (m)[1]]));
}

/**
 * Finish the return of a run the program was stopped in (a signal it could not catch, a crash, a power cut), where
 * its record stands: the folder is returned against the snapshot the record holds, as the return of that run would
 * have, then the record is removed. Null where no record stands. `held`: the caller holds `kept.lock`; else it is
 * taken here for the time of the finish. A record that cannot be read refuses the call (R04 `not read`, the record).
 * @param {string} root @param {{ timeLimits: any, held?: boolean }} opts
 * @returns {Promise<{ tool: string, rows: Array<[string, string]> } | null>}
 */
export async function finishRun(root, { timeLimits, held = false }) {
  const places = placesOf(root);
  const dir = join(places.side, RECORD);
  if (!existsSync(dir)) return null;
  // A run writes its record under the lock, `pending.json` last: a record with none is removed only by the holder of
  // the lock, so never while its run is still writing it.
  const lock = held ? null : await lockAgreed(root, { timeLimit: timeLimits.lock });
  try {
    if (!existsSync(join(dir, 'pending.json'))) {
      dropRecord(places); // the leftovers of a record whose return ended, or that was never written whole
      return null;
    }
    const { tool, before } = readRecord(places);
    const rows = await settleWrites(places.root, before, snapshot(places.root, { agreed: false, places }), { timeLimits, held: true });
    dropRecord(places);
    return { tool, rows };
  } finally {
    if (lock !== null) releaseWriteLock(lock);
  }
}

/**
 * The record of a run, in `<side store>/run/`: `pending.json`, written last, names the tool, K's id and the snapshot;
 * `f/<n>` holds the bytes of each file the snapshot keeps; `o/<n>` a hard link to each object of the side store, so
 * that an object the tool removes or renames can be put back. A record that cannot be written refuses the run (R04
 * `not read`, hint `not written`) before the tool starts.
 * @param {any} before @param {string} tool
 */
function writeRecord(before, tool) {
  const dir = join(before.places.side, RECORD);
  let n = 0;
  const keep = (/** @type {Buffer} */ bytes) => {
    const name = `f/${n++}`;
    writeFileSync(join(dir, name), bytes, { mode: 0o600, flag: 'wx' });
    return name;
  };
  /** @type {Map<string, string>} */
  const objects = new Map();
  try {
    dropRecord(before.places);
    mkdirSync(join(dir, 'f'), { recursive: true });
    mkdirSync(join(dir, 'o'));
    const earlier = [...before.earlier].map(([p, e]) => ('link' in e ? [p, null, null, e.link] : [p, keep(e.bytes), e.mode, null]));
    const held = [...before.held].map(([p, b]) => [p, keep(b)]);
    for (const p of before.keys()) {
      if (!storeObject(p) || before.get(p).startsWith('link') || before.get(p).startsWith('unreadable')) continue;
      const name = `o/${n++}`;
      const at = absOf(before.places, before.places.root, p);
      try {
        linkSync(at, join(dir, name));
      } catch {
        copyFileSync(at, join(dir, name));
      }
      objects.set(p, join(dir, name));
    }
    const record = { tool, agreed: before.agreed?.state === 'agreed' ? before.agreed.id : null, started: new Date().toISOString(), process: process.pid, paths: [...before], earlier, held, objects: [...objects].map(([p, at]) => [p, at.slice(dir.length + 1).replace(/\\/g, '/')]) };
    const tmp = join(dir, `pending.${process.pid}.tmp`);
    writeFileSync(tmp, `${JSON.stringify(record)}\n`, { mode: 0o600, flag: 'wx' });
    renameSync(tmp, join(dir, 'pending.json'));
  } catch {
    // A record left whole or in part has no `pending.json`: the next writing call removes it (finishRun).
    try { dropRecord(before.places); } catch { /* see above */ }
    throw refusalWithHint('R04', 'not read', dir, 'hint not written');
  }
  before.objects = objects;
}

/**
 * The snapshot a record holds, as `snapshot` gives it, with `agreed` null (K is read again once the side store is
 * back) and `agreedId`, the id of K when the run started.
 * @param {any} places
 */
function readRecord(places) {
  const dir = join(places.side, RECORD);
  const file = join(dir, 'pending.json');
  try {
    const r = parseStrictJson(readFileSync(file, 'utf8'));
    const at = (/** @type {string} */ name) => {
      if (!/^[fo]\/\d+$/.test(name)) throw new Error(`no file of the record: ${name}`);
      return join(dir, name);
    };
    const before = Object.assign(new Map(/** @type {Array<[string, string]>} */ (r.paths.map((/** @type {[unknown, unknown]} */ [p, v]) => [String(p), String(v)]))), {
      held: new Map(r.held.map((/** @type {[string, string]} */ [p, f]) => [p, readFileSync(at(f))])),
      earlier: new Map(r.earlier.map((/** @type {any[]} */ [p, f, mode, link]) => [p, f === null ? { link: String(link) } : { bytes: readFileSync(at(f)), mode: Number(mode) }])),
      objects: new Map(r.objects.map((/** @type {[string, string]} */ [p, f]) => [p, at(f)])),
      agreed: null,
      agreedId: r.agreed ?? null,
      places,
    });
    if (typeof r.tool !== 'string') throw new Error('no tool');
    return { tool: r.tool, before };
  } catch {
    throw new RefusalError('R04', 'not read', file);
  }
}

/**
 * Remove the record of a run, `pending.json` first: cut or refused half way, what is left is no record, and the next
 * writing call removes it (finishRun), where a `pending.json` without its files could never be read again. A record that
 * cannot be removed is R04 `not read`, argument the record, hint `hint not written`.
 * @param {any} places
 */
function dropRecord(places) {
  const dir = join(places.side, RECORD);
  try {
    rmSync(join(dir, 'pending.json'), { force: true });
    rmSync(dir, { recursive: true, force: true });
  } catch {
    throw refusalWithHint('R04', 'not read', dir, 'hint not written');
  }
}
