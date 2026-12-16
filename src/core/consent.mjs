// The layer under consent: how an agreement is committed, how its texts are placed, and how an interrupted one is
// finished. One algorithm for both bindings, git's own (program, Part 1, I.3.6, I.3.8 and I.5.8):
//
//   0. the tests that need no state and write nothing: the side store is safe, the volume keeps hard links, no name
//      set aside passes 255 bytes;
//   1. finish: if the intent file of the agreement in force stands (`pending/<tag>.<token>`), place its texts
//      again from the objects (idempotent, no yes: the yes already covered them, and a path is placed only where the
//      disk still holds the bytes that agreement replaced); drop the intents that can never commit; resolve the
//      files left aside by a placing that was cut (role `o` first, sorted, then every file of role `n` removed);
//   2. read the agreed pointer (K), the replay test, the compare with the state the print was made on, the disk test;
//   3. write the new objects (content-addressed, synced), then the intent file, synced;
//   4. commit by compare and swap on the pointer (the store's steps: `kept.lock` by exclusive creation, compare,
//      rename, as `git update-ref <new> <old>` does under git); a lost race is `changed since shown`;
//   5. place each named path by the one placing routine: move the target aside, compare, then `link()` the new
//      bytes in, so a name another program wrote meanwhile is never overwritten;
//   6. sync the parents of the placed targets, give a target that changes the case of its name alone the new
//      spelling, remove the intent file; it stays where a path is left that still holds the bytes the agreement
//      replaced (blocked by another program, not written, a link on the path), so every answer says
//      `placing-incomplete` and the next writing call places it, with no new yes, in its finish (step 1). A keep whose
//      finish leaves such a path writes it in its own intent (`left`, with the bytes the disk may still hold), so the
//      path goes with each later agreement until a finish places it; so does each named path whose bytes the print
//      compared with are not K's, so that a finish places it over those bytes.
//
// Each step makes at most one call of the file-system port `fs` and keeps every local in `L`, so a state is (label,
// L, files): the same code runs on the disk (src/core/fsport.mjs) and on the model of test/consent/, whose checker
// explores every interleaving and every crash. A step returns the label of the next step, or null once `L.out`
// holds the outcome.
//
// The undone store keeps every byte a placing moves that K cannot give back: a manifest per day (`undone/<day>.jsonl`,
// one JSON line per entry: date-time, path, digest, size, why) over content-addressed objects (`undone/objects/
// <sha256>`). The line is written and synced before the object is renamed into place, so a cut between the two leaves
// the file set aside (which the next finish moves again) and a line whose object is absent (which no reader lists).
// The line is appended, and the append is checked to stand in the file the day's name opens: a drop that replaced
// that file meanwhile gets the line appended again. Nothing leaves the store but by `undo --drop` (the purge below,
// under `undone/purge.lock`), which loses no entry written while it runs: it replaces a day file by rename and then adds what was
// appended to the file it replaced, and it moves an object to a name of its own, reads every line again, and puts the
// object back where a line names it.

import { createHash } from 'node:crypto';
import { idNumbersNoFile, sameId } from './file-identity.mjs';
import { cmpBytes } from './order.mjs';
import { decodeUtf8 } from './text.mjs';
import { parseStrictJson } from './safe-json.mjs';

/** What a read gives for an entry that is no regular file (a link, a folder, a FIFO): never equal to a digest. */
export const NOT_REGULAR = 'not a regular file';

/**
 * Total parser for a `pending/` intent file: requires strict UTF-8 and a plain JSON object with a string or
 * null `base` field. Never throws; returns `{ base }` or `null`.
 * @param {Buffer | Uint8Array} bytes
 * @returns {{ base: string | null } | null}
 */
export function parseIntent(bytes) {
  if (!bytes) return null;
  const text = decodeUtf8(Buffer.from(bytes));
  if (text === null) return null;
  let parsed;
  try {
    parsed = parseStrictJson(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (!Object.prototype.hasOwnProperty.call(parsed, 'base')) return null;
  if (parsed.base !== null && typeof parsed.base !== 'string') return null;
  return { base: parsed.base };
}

/** What the volume test gives where the root or the side store cannot be written: the caller names whom to ask. */
export const READ_ONLY = 'read-only';

/** The SHA-256 of bytes, as 64 hexadecimal digits. @param {Uint8Array} bytes */
export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * The digest of what a read gave: `absent`, the mark of an entry that is no regular file, or the store's digest.
 * @param {{ digest: (path: string, read: Uint8Array) => string }} store
 * @param {string} path
 * @param {Uint8Array | null | undefined | typeof NOT_REGULAR} read
 */
function digestOf(store, path, read) {
  if (read === null || read === undefined) return 'absent';
  if (read === NOT_REGULAR) return NOT_REGULAR;
  return store.digest(path, read);
}

/** The name a witness takes in a file name: the colon is no character of a name on every file system. @param {string} w */
export function witnessTag(w) {
  return String(w).replace(/[^A-Za-z0-9]/g, '-');
}

/** A path in a flat file name: `%` and `/` written as `%25` and `%2F`, so that it reads back whole. @param {string} p */
function flatPath(p) {
  return p.replace(/%/g, '%25').replace(/\//g, '%2F');
}
/** @param {string} f */
function unflatPath(f) {
  return f.replace(/%2F/g, '/').replace(/%25/g, '%');
}

// The roles of a file in `aside/`: `o` the bytes a placing moved off a path, `n` new bytes (removed by a finish), `d` a
// second name of a day manifest a purge rewrites, `u` an object of the undone store a purge may drop.
const ASIDE_RE = /^([^.]+)\.([^.]+)\.([ondu])\.(.+)$/;
const ROLE_ORDER = { o: 0, d: 1, u: 2, n: 3 };
/** Whether a file of `aside/` is one of `undo --drop` (role `d` or `u`). @param {string} f */
const ofDrop = (f) => ['d', 'u'].includes(ASIDE_RE.exec(f)?.[3] ?? '');
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.jsonl$/;
const DIGEST = /^[0-9a-f]{64}$/;

/** Whether a name of `undone/` is a day manifest. @param {string} name */
export const isUndoneDay = (name) => DAY_FILE.test(name);

/**
 * A line of a day manifest as an entry `{ date, path, sha256, size, why }`, or null for a line of another shape.
 * @param {string} raw @returns {any}
 */
export function undoneEntryOf(raw) {
  let v;
  try {
    v = parseStrictJson(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object' || typeof v.date !== 'string' || typeof v.path !== 'string' || typeof v.sha256 !== 'string' || !DIGEST.test(v.sha256)) return null;
  if (!Number.isSafeInteger(v.size) || Math.sign(v.size) === -1 || typeof v.why !== 'string') return null;
  return { date: v.date, path: v.path, sha256: v.sha256, size: v.size, why: v.why };
}

/** The lines of a file's bytes, none for a file that is absent or no regular file. @param {any} b */
const linesOf = (b) => (b === null || b === NOT_REGULAR ? [] : Buffer.from(b).toString('utf8').split('\n').filter(Boolean));

/** Whether a line of a day manifest is one of the entries a drop names (`path\0date`). */
function chosenBy(/** @type {any} */ rule, /** @type {string} */ raw) {
  const e = undoneEntryOf(raw);
  return e !== null && rule.entries.includes(`${e.path}\0${e.date}`);
}

/** The longest name a file system gives an entry, in bytes: a name set aside that would pass it is refused first. */
const NAME_MAX = 255;

/** The name of a file set aside for path `p` (its longest form, the one a swap takes). @param {string} tag @param {string} who @param {string} p */
function asideName(tag, who, p) {
  return `${tag}.${who}x.o.${flatPath(p)}`;
}

/** The day manifest of the undone store a date-time falls in. @param {string} dateTime */
function undoneDay(dateTime) {
  return `${String(dateTime).slice(0, 10)}.jsonl`;
}

/** The remark of a write that stands and that a sync after it did not confirm (I.5.8, (iv)). */
const SYNC_NOT_CONFIRMED = 'kept state not verified: sync';

/**
 * The outcome of a run: its kind and members, with what the call observed besides (notes), what its finish left, and
 * the remark of a sync that failed once the call had written.
 * @param {Record<string, any>} L @param {string} kind @param {Record<string, any>} [extra]
 */
function out(L, kind, extra = {}) {
  const remarks = [...(extra.remarks ?? L.remarks ?? []), ...(L.durabilityUnconfirmed && kind !== 'refused' ? [SYNC_NOT_CONFIRMED] : [])];
  L.out = { kind, ...extra, remarks, notes: L.notes || [], finishNotPlaced: L.finishNp || [], touched: Boolean(L.touched) };
  return null;
}

/** The outcome lines of the paths a placing left, in one sorted list. @param {{ np: Array<{ path: string }> }} L */
function notPlaced(L) {
  return [...L.np].sort((a, b) => cmpBytes(a.path, b.path));
}

/** Human-readable detail for an OS/filesystem fault code. @param {string | null} code */
function faultDetail(code) {
  if (code === 'ENOSPC') return 'no space left';
  if (code === 'ESTALE') return 'stale network file handle (ESTALE)';
  if (code === 'ENAMETOOLONG') return 'path too long';
  return code || null;
}

/**
 * The reason a placing gives for a write the file system refused, by what it answered: a sharing lock is another
 * program's; a stale network file handle names itself; any other code is `not written`.
 * @param {string} code
 */
function refusedWrite(code) {
  if (code === 'blocked' || code === 'EBUSY' || code === 'ETXTBSY') return 'blocked by another program';
  if (code === 'ESTALE') return 'stale file handle';
  return 'not written';
}

/**
 * The reasons for which a path left still holds the bytes the agreement replaced, for a cause outside its bytes. The
 * intent file then stays, and the finish of the next writing call places that path once the cause is gone. A path
 * left `changed during keep` holds bytes another program saved: they stand as not yet agreed, and no finish would
 * place over them.
 */
const LEAVING = new Set(['blocked by another program', 'not written', 'link on the path', 'stale file handle']);
const leavesIntent = (/** @type {Array<{ reason: string }>} */ np) => np.some((n) => LEAVING.has(n.reason));

/**
 * The paths an intent file carries (`left`), with the bytes the disk may still hold there: none for a file that is
 * not of that shape, which a person put there.
 * @param {any} bytes @returns {Array<{ path: string, old: string }>}
 */
function leftOf(bytes) {
  let v;
  try {
    v = parseStrictJson(linesOf(bytes)[0] ?? '');
  } catch {
    return [];
  }
  const left = v && Array.isArray(v.left) ? v.left : [];
  return left.filter((/** @type {any} */ e) => e && typeof e.path === 'string' && typeof e.old === 'string');
}

/** The bytes of an intent file: the pointer it stands on and, where a finish left paths, those paths. */
function intentBytes(/** @type {string} */ base, /** @type {Array<{ path: string, old: string }>} */ left) {
  const v = left.length ? { base, left: left.map(({ path, old }) => ({ path, old })) } : { base };
  return Buffer.from(`${JSON.stringify(v)}\n`);
}

/**
 * The steps of the layer over a store. The store gives the side store `S`, the digest of a path's bytes, the steps
 * that read the pointer and the previous state, the object paths, the commit steps, and the record of the user.
 */
/**
 * The step table of the consent state machine: each entry takes the machine's mutable local frame `L` and the
 * filesystem/git port `fs` and returns the next step name or `null` when finished.
 * @typedef {(L: Record<string, any>, fs: Record<string, any>) => string | null} ConsentStep
 */
/** @param {Record<string, any>} store */
export function makeSteps(store) {
  const S = store.side;
  const PENDING = `${S}/pending`;
  const ASIDE = `${S}/aside`;
  const UNDONE = `${S}/undone`;
  const now = store.now || (() => new Date().toISOString());
  const name = (/** @type {{ names: string[], i: number }} */ L) => L.names[L.i];
  const kd = (/** @type {{ files: Map<string, { sha: string }> } | null} */ K, /** @type {string} */ p) => (K && K.files.has(p) ? /** @type {{ sha: string }} */ (K.files.get(p)).sha : 'absent');
  /** The agreed objects a placing of these paths reads: one read of the store for them all, before the first. */
  const agreedIds = (/** @type {any} */ K, /** @type {string[]} */ paths) => paths.map((p) => kd(K, p)).filter((h) => h !== 'absent');
  // An abort goes through the store's own clean-up step where it has one (under git, the temporary index is removed),
  // then to the removal of the intent file and the refusal.
  /** @param {Record<string, any>} L @param {string} cause @param {string | null} [argument] @param {string | null} [code] */
  const abort = (L, cause, argument = null, code = null) => {
    const detail = faultDetail(code);
    L.abort = { cause, argument, ...(code ? { code, detail } : {}) };
    return store.abortStep || 'unPending';
  };
  const badWrite = (/** @type {unknown} */ r) => typeof r === 'string' && r !== 'ok';
  const badSync = (/** @type {unknown} */ r) => typeof r === 'string' && r !== 'ok' && r !== 'unsupported';
  const intent = (/** @type {{ w: string, who: string }} */ L) => `${PENDING}/${witnessTag(L.w)}.${L.who}`;
  // The pointer whose bytes a placing puts on the disk: the agreement this call made, else the one it read.
  const placedId = (/** @type {{ agreed?: boolean, newId: string, headId: string }} */ L) => (L.agreed ? L.newId : L.headId);
  const movedAside = (/** @type {string[]} */ names, /** @type {string} */ p) => names.some((f) => {
    const m = ASIDE_RE.exec(f);
    return m !== null && m[3] === 'o' && m[4] === flatPath(p);
  });

  /** @type {Record<string, ConsentStep>} */
  const steps = {
    ...(store.extraSteps || {}),
    // ---- 0. the side store is safe, the volume keeps links, the folders of the side store stand
    start(L, fs) {
      const unsafe = fs.unsafeSide(S);
      if (unsafe) return out(L, 'refused', { cause: 'unsafe kept state', argument: unsafe });
      const tag = witnessTag(L.w || 'fix');
      const long = typeof fs.pathTooLong === 'function'
        ? fs.pathTooLong(S, tag, L.who, L.names || [])
        : (L.names || []).find((p) => Buffer.byteLength(asideName(tag, L.who, p)) > NAME_MAX);
      if (long !== undefined && long !== null) return out(L, 'refused', { cause: 'not read', argument: long, code: 'ENAMETOOLONG', detail: 'path too long' });
      return 'volume';
    },
    volume(L, fs) {
      const fault = fs.probeLinks(S);
      if (fault === READ_ONLY) return out(L, 'refused', { cause: 'read-only', argument: null });
      if (fault?.notWritten) return out(L, 'refused', { cause: 'not written', argument: fault.notWritten, ...(fault.code ? { code: fault.code, detail: faultDetail(fault.code) } : {}) });
      if (fault) return out(L, 'refused', { cause: 'no hard links', argument: fault });
      return 'ensure';
    },
    ensure(L, fs) {
      const r = fs.ensureSide(S);
      if (badWrite(r)) return out(L, 'refused', { cause: 'not written', argument: S, code: r, detail: faultDetail(r) });
      return L.mode === 'tests' ? out(L, 'ready') : 'rfHead';
    },

    // ---- 1. finish: roll the agreement in force forward if its intent file stands
    ...store.headSteps('rfHead', 'rfCheck'),
    rfCheck(L, fs) {
      const w = L.K && L.K.witness;
      const listed = w ? fs.readdir(PENDING) || [] : [];
      const tag = w ? `${witnessTag(w)}.` : null;
      L.rfFiles = tag ? listed.filter((f) => f.startsWith(tag) && !f.endsWith('.tmp')) : [];
      if (!L.rfFiles.length) return 'gcList';
      L.rf = { names: null, i: 0, w, placed: 0, left: new Map(), j: 0 };
      L.touched = true;
      return 'rfLeft';
    },
    // The paths the intent files of the agreement carry, left by an earlier agreement, with the bytes they may hold.
    rfLeft(L, fs) {
      const f = L.rfFiles[L.rf.j++];
      if (f === undefined) return 'rfPrev';
      for (const { path, old } of leftOf(fs.read(`${PENDING}/${f}`))) L.rf.left.set(path, old);
      return 'rfLeft';
    },
    ...store.prevSteps('rfPrev', 'rfNames'),
    rfNames(L) {
      const all = new Set([...L.K.files.keys(), ...L.prev.files.keys()]);
      const changed = [...all].filter((p) => kd(L.K, p) !== kd(L.prev, p));
      // The bytes an intent file carries for a path stand before those the agreement replaced there.
      L.rf.old = new Map([...changed.map((p) => /** @type {[string, string]} */ ([p, kd(L.prev, p)])), ...L.rf.left]);
      L.carried = L.rf.left;
      L.rf.names = placeOrder([...L.rf.old.keys()].sort(cmpBytes), (p) => kd(L.K, p) === 'absent');
      // A path that leaves and a path placed that differ by case alone: one entry on this disk is respelled, not removed.
      L.rf.cand = casePairs(new Map(changed.map((p) => [p, kd(L.K, p) === 'absent' ? null : Buffer.alloc(0)])));
      L.rf.respell = [];
      return 'rfProbe';
    },
    rfProbe(L, fs) {
      const pair = L.rf.cand.shift();
      if (pair === undefined) {
        L.rf.skip = new Set(L.rf.respell.map(([a]) => a));
        return 'rfAhead';
      }
      if (fs.sameEntry(pair[0], pair[1])) L.rf.respell.push(pair);
      return 'rfProbe';
    },
    rfAhead(L, fs) {
      store.readAhead(fs, agreedIds(L.K, L.rf.names));
      return 'rfLoop';
    },
    rfLoop(L) {
      const r = L.rf;
      if (r.i >= r.names.length) return 'rfSync';
      const p = r.names[r.i];
      if (r.skip.has(p)) {
        L.pl = null;
        return 'rfNext';
      }
      L.pl = { p, old: r.old.get(p), nw: kd(L.K, p), bytes: null, back: 'rfNext' };
      return L.pl.nw === 'absent' ? 'pRead' : 'pObj';
    },
    rfNext(L) {
      if (L.pl && L.pl.placed) L.rf.placed++;
      L.rf.i++;
      return 'rfLoop';
    },
    rfSync(L, fs) {
      if (badSync(fs.syncParents(L.rf.names))) L.durabilityUnconfirmed = true;
      return respellOf(L, L.rf.respell, 'rfDone');
    },
    rfDone(L, fs) {
      // A path still held: the intent stays for the next writing call, nothing is finished, and a keep of this call
      // carries the path in its own intent.
      if (leavesIntent(L.np)) {
        L.left = L.np.filter((n) => LEAVING.has(n.reason) && L.rf.old.has(n.path)).map((n) => ({ path: n.path, old: L.rf.old.get(n.path) }));
        L.rfFiles = [];
        L.rf = null;
        return 'gcList';
      }
      fs.unlink(`${PENDING}/${L.rfFiles.shift()}`);
      if (L.rfFiles.length) return 'rfDone';
      L.finished = { witness: L.rf.w, placed: L.rf.placed };
      L.rf = null;
      return 'gcList';
    },
    // An intent can go once it can never be needed: its base is not the pointer (it lost its compare and swap, or it
    // won and a later agreement stands on it) and it is not the intent of the agreement in force. The pointer never
    // comes back to a value it left, since each state names the one it replaced; and a keep that commits on top of
    // an agreement has finished that agreement first, at its own start. The intent is read first and the pointer
    // after it, so a pointer that differs has moved since the intent was written.
    gcList(L, fs) {
      L.gc = (fs.readdir(PENDING) || []).filter((f) => !f.endsWith('.tmp'));
      return 'gcOne';
    },
    gcOne(L, fs) {
      const f = L.gc.shift();
      if (!f) return 'tmpList';
      L.gcf = f;
      const c = fs.read(`${PENDING}/${f}`);
      if (c === null || c === NOT_REGULAR) return 'gcOne';
      const parsed = parseIntent(c);
      if (!parsed) return 'gcOne'; // written by temporary file and rename: a file that does not parse was put there by hand
      L.gcBase = parsed.base;
      return 'gcHead';
    },
    gcHead(L, fs) {
      const head = store.pointerOf(fs);
      const ofHead = head.witness !== null && L.gcf.startsWith(`${witnessTag(head.witness)}.`);
      return head.id !== L.gcBase && !ofHead ? 'gcDel' : 'gcOne';
    },
    gcDel(L, fs) {
      fs.unlink(`${PENDING}/${L.gcf}`);
      return 'gcOne';
    },
    // The temporary files a call that was stopped left (an object, a lock or an intent before its rename): the port
    // lists those old enough that no call still writes them.
    tmpList(L, fs) {
      L.tmp = typeof fs.leftTemps === 'function' ? fs.leftTemps(S, store.kind === 'plain') : [];
      return 'tmpOne';
    },
    tmpOne(L, fs) {
      const f = L.tmp.shift();
      if (f === undefined) return 'asList';
      fs.unlink(f);
      return 'tmpOne';
    },
    // Files left aside by a placing or a purge that was cut: those of role `o`, sorted by name, then `d`, `u` and `n`.
    // An o-file whose path is absent: K's bytes are put back where the file holds bytes of an object, else the file
    // itself (somebody's save). An o-file whose path is present is dropped when it holds an object's bytes, else moved
    // to the undone store and named. A d-file gives back to its day the lines the day lacks; a u-file goes back to the
    // undone store where a line names it, as the purge decides. Every n-file is then removed: a live placer whose new
    // bytes are collected writes them again (pLinkNew).
    asList(L, fs) {
      const role = (/** @type {string} */ x) => /** @type {Record<string, number>} */ (ROLE_ORDER)[ASIDE_RE.exec(x)[3]];
      L.as = (fs.readdir(ASIDE) || []).filter((x) => ASIDE_RE.test(x)).sort((a, b) => role(a) - role(b) || cmpBytes(a, b));
      if (L.as.length) L.touched = true;
      return L.as.some(ofDrop) ? 'asGate' : 'asOne';
    },
    // The files of `undo --drop` are its own while it holds `undone/purge.lock`: they are read after they are listed,
    // so a file listed while no purge lock stands is one a drop that ended left behind.
    asGate(L, fs) {
      if (fs.exists(`${UNDONE}/purge.lock`)) L.as = L.as.filter((x) => !ofDrop(x));
      return 'asOne';
    },
    asOne(L, fs) {
      const f = L.as.shift();
      if (!f) {
        // What the finish left is the finish's: the outcome of the call's own placing names its own paths only.
        L.finishNp = (L.finishNp || []).concat(L.np);
        L.np = [];
        if (L.mode !== 'finish') return afterFinishOf(L);
        return out(L, L.finished ? 'finished' : 'nothing', { finished: L.finished, notPlaced: L.finishNp.sort((a, b) => cmpBytes(a.path, b.path)), remarks: L.remarks });
      }
      const m = ASIDE_RE.exec(f);
      L.asf = f;
      // A file of a purge whose name holds no day or no digest was put there by a person: it stays, and is named.
      if (m[3] === 'd') return isUndoneDay(m[4]) ? ((L.dl = { own: `${ASIDE}/${f}`, day: m[4] }), 'asDayRead') : 'asOne';
      if (m[3] === 'u') return DIGEST.test(m[4]) ? ((L.ob = { h: m[4], own: `${ASIDE}/${f}`, back: 'asOne' }), 'oAside') : 'asOne';
      L.asName = `${m[1]}.${m[2]}.${m[4]}`;
      L.asp = unflatPath(m[4]);
      L.aso = m[3] === 'o';
      L.asd = fs.read(L.asp);
      return 'asRead';
    },
    asRead(L, fs) {
      L.asb = fs.read(`${ASIDE}/${L.asf}`);
      return L.asb === null || L.asb === NOT_REGULAR ? 'asOne' : 'asObj';
    },
    asObj(L, fs) {
      if (!L.aso) return 'asDel';
      const isObj = store.isObject(fs, L.asp, L.asb);
      if (L.asd !== null) {
        if (isObj) return 'asDel';
        // The bytes an intent file carried for the path are those its keep replaced there, not a save: they go to the
        // undone store as a placing sends them.
        return L.carried?.get(L.asp) === store.digest(L.asp, L.asb) ? 'asRemoved' : 'asUndone';
      }
      if (!isObj) return 'asLinkBack';
      return 'asFresh';
    },
    // K was read before the file was listed: a keep that agreed since moved this file aside for its own placing, and
    // the bytes of the K read here are the ones it replaces. The file is then left to that keep, or to a later finish.
    asFresh(/** @type {any} */ L, /** @type {any} */ fs) {
      if (store.pointerId(fs) !== L.headId) return 'asOne';
      const nw = kd(L.K, L.asp);
      if (nw === 'absent') return 'asDel';
      L.pl = { p: L.asp, old: 'absent', nw, bytes: null, back: 'asPlaced', resume: true };
      return 'pObj';
    },
    // The file set aside goes once its path holds bytes; where the placing could not link them, it stays.
    asPlaced(/** @type {any} */ L, /** @type {any} */ fs) {
      return fs.read(L.asp) === null ? 'asOne' : 'asDel';
    },
    // A save put back: where its path was made meanwhile, the save goes to the undone store, named; where the link
    // fails for another cause, it stays aside, and the state line says so.
    asLinkBack(L, fs) {
      const r = fs.link(`${ASIDE}/${L.asf}`, L.asp);
      if (r === 'ok') {
        L.np.push({ path: L.asp, reason: 'changed during keep' });
        return 'asDel';
      }
      return r === 'EEXIST' ? 'asUndone' : 'asOne';
    },
    asDel(L, fs) {
      fs.unlink(`${ASIDE}/${L.asf}`);
      return 'asOne';
    },
    asRemoved(L) {
      return toUndone(L, `${ASIDE}/${L.asf}`, L.asp, L.asb, 'removed', 'asOne');
    },
    asUndone(L) {
      L.notes.push({ path: L.asp, note: 'moved to the undone store' });
      return toUndone(L, `${ASIDE}/${L.asf}`, L.asp, L.asb, 'displaced', 'asOne');
    },
    // The second name of a day a purge was rewriting: the lines the day lacks go back to it (a line the purge dropped
    // comes back, and a later purge drops it again), then the name goes.
    asDayRead(L, fs) {
      L.dl.bytes = fs.read(L.dl.own);
      return L.dl.bytes === null || L.dl.bytes === NOT_REGULAR ? 'asOne' : 'asDayCur';
    },
    asDayCur(L, fs) {
      const has = new Set(linesOf(fs.read(`${UNDONE}/${L.dl.day}`)));
      const lack = linesOf(L.dl.bytes).filter((l) => !has.has(l));
      if (!lack.length) return 'asDel';
      L.ap = { day: L.dl.day, bytes: Buffer.from(lack.map((l) => `${l}\n`).join('')), back: 'asDel', onFail: 'asOne' };
      return 'apLine';
    },

    // ---- 2. the tests of keep: replay, the state the print was made on, the disk
    replayTest(L) {
      L.i = 0;
      return L.K && L.K.witness === L.w ? 'replay' : 'base';
    },
    replay(L, fs) {
      const p = name(L);
      if (digestOf(store, p, fs.read(p)) !== kd(L.K, p)) {
        L.i = 0;
        return 'base';
      }
      return ++L.i < L.names.length ? 'replay' : out(L, 'unchanged', { finished: L.finished, notPlaced: notPlaced(L) });
    },
    base(L) {
      L.i = 0;
      if (L.headId !== L.base) return out(L, 'refused', { cause: 'changed since shown', argument: 'agreed state', finished: L.finished });
      return L.names.length ? 'disk' : 'noop';
    },
    noop(L) {
      return out(L, 'unchanged', { finished: L.finished, notPlaced: notPlaced(L) });
    },
    disk(L, fs) {
      const p = name(L);
      // The old spelling of a target that a case-only rename names twice: its entry is the new spelling's (4.1.8).
      if (L.skip && L.skip.has(p)) return ++L.i < L.names.length ? 'disk' : ((L.i = 0), store.beforeObjects(L));
      const d = fs.read(p);
      const dd = digestOf(store, p, d);
      const pd = L.P.get(p) === null ? 'absent' : store.digest(p, L.P.get(p));
      // Pages are exempt from this test (4.1.4): a page holds the bytes the print showed, and a page edited by hand goes
      // to the undone store when it is replaced.
      const shown = L.exempt && L.exempt.has(p) ? digestOf(store, p, L.exempt.get(p).bytes) : null;
      if (dd !== kd(L.K, p) && dd !== pd && dd !== shown) return out(L, 'refused', { cause: 'also changed on the disk', argument: p, finished: L.finished });
      if (++L.i < L.names.length) return 'disk';
      L.i = 0;
      return store.beforeObjects(L);
    },
    // Under git, a commit that must be git's own (a signing key, a filter on a shown path): the texts are placed
    // and nothing is agreed; the person's commit agrees them.
    placeOnly(L) {
      L.wroteIntent = false;
      L.newK = store.applyNamed(L);
      L.prev = L.K;
      L.K = L.newK;
      L.rf = { names: placeOrder(L.names, (p) => kd(L.K, p) === 'absent'), i: 0, w: L.w, own: true };
      return 'ownLoop';
    },

    // ---- 3. objects, then the intent file
    obj(L, fs) {
      const t = L.P.get(name(L));
      if (t !== null) {
        const r = fs.write(store.objTmp(L), t);
        if (badWrite(r)) return abortWith(L, store.objTmp(L), 'not written', store.objPath(name(L), store.digest(name(L), t)), r);
      }
      return 'objSync';
    },
    objSync(L, fs) {
      if (L.P.get(name(L)) !== null) {
        const r = fs.fsync(store.objTmp(L));
        if (badSync(r)) return abortWith(L, store.objTmp(L), 'not written', store.objPath(name(L), store.digest(name(L), L.P.get(name(L)))), r);
      }
      return 'objRen';
    },
    // An object whose rename is refused is no object: nothing is agreed on bytes the store cannot give back.
    objRen(L, fs) {
      const p = name(L);
      const t = L.P.get(p);
      if (t !== null) {
        const target = store.objPath(p, store.digest(p, t));
        const r = fs.renameWait(store.objTmp(L), target, L);
        if (r !== 'ok') return abortWith(L, store.objTmp(L), 'not written', target, r);
        return 'objVerify';
      }
      return ++L.i < L.names.length ? 'obj' : 'objDirSync';
    },
    // Each newly written object is read back on a fresh descriptor and SHA-256 verified before agreement.
    objVerify(L, fs) {
      const p = name(L);
      const t = L.P.get(p);
      const h = store.digest(p, t);
      if (store.readObject(fs, p, h) === null) return abort(L, 'not written', store.objPath(p, h), 'EIO');
      return ++L.i < L.names.length ? 'obj' : 'objDirSync';
    },
    objDirSync(L, fs) {
      const r = fs.fsync(store.objDir);
      if (badSync(r)) return abort(L, 'not written', store.objDir, r);
      return 'pend';
    },
    // The paths the finish of this call left, but those this keep names, go with the agreement it makes; so does each
    // named path whose bytes the print compared with are not K's (a file that binds nothing, a page), with those bytes:
    // a finish places it over them as this keep does, where the bytes K replaced would leave it unplaced and unsaid.
    pend(L, fs) {
      const left = new Map((L.left || []).filter((e) => !L.P.has(e.path)).map((e) => [e.path, e]));
      L.carries = left.size > 0;
      for (const [path, shown] of L.exempt || []) {
        const old = shown.bytes === null ? 'absent' : store.digest(path, shown.bytes);
        if (old !== kd(L.K, path)) left.set(path, { path, old });
      }
      const r = fs.write(`${intent(L)}.tmp`, intentBytes(L.headId, [...left.values()].sort((a, b) => cmpBytes(a.path, b.path))));
      if (badWrite(r)) return abortWith(L, `${intent(L)}.tmp`, 'not written', intent(L), r);
      return 'pendSync';
    },
    pendSync(L, fs) {
      const r = fs.fsync(`${intent(L)}.tmp`);
      if (badSync(r)) return abortWith(L, `${intent(L)}.tmp`, 'not written', intent(L), r);
      return 'pendRen';
    },
    // With no intent file, a cut placing would leave paths that differ from K and that no state line names.
    pendRen(L, fs) {
      const r = fs.renameWait(`${intent(L)}.tmp`, intent(L), L);
      if (r === 'ok') { L.intentPath = intent(L); return 'pendDirSync'; }
      return abortWith(L, `${intent(L)}.tmp`, 'not written', intent(L), r);
    },
    // The temporary file of a write that was refused goes before the refusal.
    dropTmp(L, fs) {
      fs.unlink(L.abortWith.tmp);
      return abort(L, L.abortWith.cause, L.abortWith.argument, L.abortWith.code);
    },
    pendDirSync(L, fs) {
      const r = fs.fsync(PENDING);
      if (badSync(r)) return abort(L, 'not written', PENDING, r);
      return 'c0';
    },

    // ---- 4. commit by compare and swap (the store's steps c0 ...), then 'committed' or an abort
    ...store.commitSteps('c0', 'committed', abort, abortWith),
    committed(L, fs) {
      L.agreed = true;
      fs.record(store.record(L));
      L.prev = L.K;
      L.K = L.newK;
      L.rf = { names: placeOrder(L.names, (p) => kd(L.K, p) === 'absent'), i: 0, w: L.w, own: true };
      return 'ownLoop';
    },
    ownLoop(L) {
      const r = L.rf;
      if (r.i >= r.names.length) return 'ownSync';
      const p = r.names[r.i];
      if (L.skip && L.skip.has(p)) return 'ownNext';
      const page = L.exempt && L.exempt.has(p) ? L.exempt.get(p) : null;
      L.pl = { p, old: page ? digestOf(store, p, page.bytes) : kd(L.prev, p), nw: kd(L.K, p), bytes: L.P.get(p), back: 'ownNext', keepOld: page ? page.hand : false };
      return 'pRead';
    },
    ownNext(L) {
      L.rf.i++;
      return 'ownLoop';
    },
    ownSync(L, fs) {
      const r = fs.syncParents(L.names);
      if (badSync(r) && L.agreed) L.durabilityUnconfirmed = true;
      return respellOf(L, L.respell, store.afterPlacing ? store.afterPlacing(L) : 'unPending');
    },
    unPending(L, fs) {
      if (L.wroteIntent !== false && (L.abort || (!leavesIntent(L.np) && !L.carries))) fs.unlink(intent(L));
      if (L.abort) return out(L, 'refused', { ...L.abort, finished: L.finished });
      if (L.notAgreed) return out(L, 'placed, not agreed', { reason: L.notAgreed, finished: L.finished, notPlaced: notPlaced(L), commands: L.commands || [] });
      const np = notPlaced(L);
      return out(L, np.length ? 'kept; not placed' : 'kept', { finished: L.finished, notPlaced: np });
    },

    // ---- 5. placing one path (L.pl), shared by the finish, the keep's own placing and undo. Aside files are named
    // by the agreement and the process (<tag>.<who>.o.<path>): each is written once, and any later placer of the
    // same agreement finds it (a move cut between its two halves).
    pObj(L, fs) {
      L.pl.bytes = store.readObject(fs, L.pl.p, L.pl.nw);
      return L.pl.bytes === null || L.pl.bytes === NOT_REGULAR ? 'pMissing' : 'pRead';
    },
    // Agreed bytes that cannot be had are placed nowhere: the path stands as it is, and lookups say so.
    pMissing(L) {
      L.notes.push({ path: L.pl.p, note: 'agreed bytes missing' });
      return L.pl.back;
    },
    pRead(L, fs) {
      const pl = L.pl;
      const d = fs.read(pl.p);
      const tag = witnessTag(L.rf ? L.rf.w : L.w || 'fix');
      pl.tmp = `${ASIDE}/${tag}.${L.who}.n.${flatPath(pl.p)}`;
      pl.aside = `${ASIDE}/${tag}.${L.who}.o.${flatPath(pl.p)}`;
      const dd = digestOf(store, pl.p, d);
      if (dd === pl.nw) return pl.back;
      if (d === null && pl.old !== 'absent' && !pl.gone) return 'pGone';
      if (dd !== pl.old) {
        L.np.push({ path: pl.p, reason: 'changed during keep' });
        return pl.back;
      }
      return pl.nw === 'absent' ? 'pAside' : 'pSafe';
    },
    // A path that held bytes and is absent. Where a file of role `o` stands for it, another placer is between its two
    // moves; in the finish of an interrupted keep an absent path receives the agreed bytes (I.5.8, (iii)). Else a
    // person removed the file during the call: it is read once more, and left as it stands (step 1).
    pGone(/** @type {any} */ L, /** @type {any} */ fs) {
      const finishing = Boolean(L.rf) && !L.rf.own;
      if (!finishing && !movedAside(fs.readdir(ASIDE) || [], L.pl.p)) {
        L.pl.gone = true;
        return 'pRead';
      }
      L.pl.resume = true;
      L.pl.then = 'pSafe';
      return 'pFresh';
    },
    // New bytes are linked onto a path this call did not move aside only while the agreement they belong to is still
    // in force: a keep that agreed since is placing its own bytes there, and would find these in its way.
    pFresh(/** @type {any} */ L, /** @type {any} */ fs) {
      if (store.pointerId(fs) === placedId(L)) return L.pl.then;
      L.np.push({ path: L.pl.p, reason: 'changed during keep' });
      return 'pDropTmp';
    },
    // No write goes through a link: every existing component of the target's path is a real folder, inside the
    // root; the missing folders are made, one per step.
    pSafe(L, fs) {
      const bad = fs.unsafePath(L.pl.p);
      if (bad) {
        L.np.push({ path: L.pl.p, reason: 'link on the path' });
        return L.pl.back;
      }
      L.pl.dirs = fs.missingDirs(L.pl.p);
      return 'pMkdir';
    },
    pMkdir(L, fs) {
      const d = L.pl.dirs.shift();
      if (d === undefined) return 'pTmp';
      const r = fs.mkdir(d);
      if (r !== 'ok' && r !== 'EEXIST') {
        L.np.push({ path: L.pl.p, reason: refusedWrite(r) });
        return L.pl.back;
      }
      return 'pMkdir';
    },
    pTmp(L, fs) {
      const r = fs.write(L.pl.tmp, L.pl.bytes, L.pl.resume ? L.pl.aside : L.pl.p);
      if (badWrite(r)) {
        L.np.push({ path: L.pl.p, reason: refusedWrite(r) });
        return 'pDropTmp';
      }
      return 'pTmpSync';
    },
    pTmpSync(L, fs) {
      const r = fs.fsync(L.pl.tmp);
      if (badSync(r)) {
        L.np.push({ path: L.pl.p, reason: refusedWrite(r) });
        return 'pDropTmp';
      }
      return L.pl.old === 'absent' || L.pl.resume ? 'pLinkNew' : 'pAside';
    },
    // A move refused leaves p as it stands, with the reason the system gave; a path gone meanwhile is another placer's,
    // between its two moves.
    pAside(L, fs) {
      const r = fs.renameWait(L.pl.p, L.pl.aside, L);
      if (r === 'ENOENT') {
        L.pl.resume = true;
        L.pl.then = 'pLinkNew';
        return L.pl.nw === 'absent' ? L.pl.back : 'pFresh';
      }
      if (r !== 'ok') {
        L.np.push({ path: L.pl.p, reason: r === 'blocked' ? 'blocked by another program' : refusedWrite(r) });
        return 'pDropTmp';
      }
      L.pl.moved = true;
      // Under undo the bytes moved are the person's edit, which K cannot give back: the move is made durable, both
      // of its folders, before a new name is linked at the path.
      return L.mode === 'undo' ? 'pAsideSync' : 'pCmp';
    },
    pAsideSync(L, fs) {
      if (badSync(fs.syncParents([L.pl.p]))) L.durabilityUnconfirmed = true;
      return 'pAsideDirSync';
    },
    pAsideDirSync(L, fs) {
      if (badSync(fs.fsync(ASIDE))) L.durabilityUnconfirmed = true;
      return 'pCmp';
    },
    pCmp(L, fs) {
      const b = fs.read(L.pl.aside);
      if (b === null) {
        L.pl.resume = true; // a finisher handled it
        L.pl.moved = false;
        L.pl.then = 'pLinkNew';
        return L.pl.nw === 'absent' ? L.pl.back : 'pFresh';
      }
      const a = digestOf(store, L.pl.p, b);
      if (a === L.pl.old || a === L.pl.nw) {
        if (L.pl.nw === 'absent') L.pl.placed = true;
        return L.pl.nw === 'absent' ? 'pDropOld' : 'pLinkNew';
      }
      return 'pBack'; // somebody's save was moved aside: it goes back
    },
    pLinkNew(L, fs) {
      const r = fs.link(L.pl.tmp, L.pl.p);
      if (r === 'ENOENT' && (L.pl.retry = (L.pl.retry || 0) + 1) < 3) {
        L.pl.resume = true; // our temporary file was collected: write it again
        return 'pTmp';
      }
      if (r !== 'ok') {
        L.pl.code = r;
        return 'pRecheck';
      }
      return 'pReal';
    },
    // After the placing the real path of the written file must lie under the root's: a link swapped for an
    // ancestor during the write is found here; the file placed outside is removed when proven identical, and reported.
    pReal(L, fs) {
      const outside = fs.realOutside(L.pl.p);
      if (outside) {
        const removed = fs.removeOutsideIfSame(outside, L.pl.tmp, L.pl.bytes);
        const detail = removed ? `written at ${outside} and removed` : `written at ${outside} and left there`;
        L.np.push({ path: L.pl.p, reason: `link on the path, ${detail}` });
        L.notes.push({ path: L.pl.p, note: detail });
      } else L.pl.placed = true;
      if (L.mode === 'return') return 'pParentSync';
      return L.pl.moved ? 'pDropOld' : 'pDropTmp';
    },
    // No intent file stands for a return after a tool: its placed file is made durable before the bytes moved aside
    // go, so a power cut leaves the old bytes or the new ones on the path.
    pParentSync(L, fs) {
      if (badSync(fs.syncParents([L.pl.p]))) L.durabilityUnconfirmed = true;
      return L.pl.moved ? 'pDropOld' : 'pDropTmp';
    },
    // The link of the new bytes failed (step 6). Where the path holds other bytes, another program made the name
    // meanwhile: they stay, `changed during keep`. Where it is absent, the cause is the file system's (a folder that
    // cannot be written, a full volume, a lock): the old bytes moved aside go back under their name by link() before
    // anything set aside is removed, and the path is left with the reason the system's answer names (`not written`,
    // or `blocked by another program` for a sharing lock), so the intent stays and the next writing call places it.
    // Where it holds the very bytes this placing replaces, a slower call that places an earlier agreement put them back:
    // the path is moved aside and compared again, so the agreement in force is the one that stands.
    pRecheck(L, fs) {
      const d = digestOf(store, L.pl.p, fs.read(L.pl.p));
      if (d === L.pl.nw) return L.pl.moved ? 'pDropOld' : 'pDropTmp';
      if (d === L.pl.old && d !== 'absent' && (L.pl.again = (L.pl.again || 0) + 1) < 3) {
        L.pl.resume = false;
        return 'pAside';
      }
      if (d !== 'absent') {
        L.np.push({ path: L.pl.p, reason: 'changed during keep' });
        return L.pl.moved ? 'pDropOld' : 'pDropTmp';
      }
      L.np.push({ path: L.pl.p, reason: refusedWrite(L.pl.code) });
      return L.pl.moved ? 'pPutBack' : 'pDropTmp';
    },
    // A name made meanwhile is another program's save: the old bytes then go as after any placing. A link back that
    // fails too leaves them in `aside/`, where the state line `placing-incomplete` names them and the finish of the
    // next writing call resolves them; nothing set aside is removed.
    pPutBack(/** @type {any} */ L, /** @type {any} */ fs) {
      const r = fs.link(L.pl.aside, L.pl.p);
      if (r === 'ok') return 'pBackSync';
      if (r !== 'EEXIST') return 'pDropTmp';
      L.np.pop();
      L.np.push({ path: L.pl.p, reason: 'changed during keep' });
      return 'pDropOld';
    },
    // The old bytes moved aside are read once more before they go: a program that wrote into the open file after
    // the compare is caught here, and its bytes are kept and named. Bytes that K cannot give back are never lost: they
    // go to the undone store (always under undo, where they are the person's edit).
    pDropOld(L, fs) {
      const b = fs.read(L.pl.aside);
      const a = b === null || b === NOT_REGULAR ? 'absent' : digestOf(store, L.pl.p, b);
      L.pl.oldBytes = a === 'absent' ? null : b;
      if (a !== 'absent' && a !== L.pl.old && a !== L.pl.nw) return 'pUndone';
      if (a === 'absent' || L.pl.saved) return 'pUnlinkOld';
      return L.pl.keepOld ? 'pKeepOld' : 'pIsObj';
    },
    pIsObj(L, fs) {
      return store.isObject(fs, L.pl.p, L.pl.oldBytes) ? 'pUnlinkOld' : 'pKeepOld';
    },
    pKeepOld(L) {
      let why = 'removed';
      if (L.mode === 'undo') why = 'returned';
      else if (L.pl.keepOld) why = 'replaced';
      return toUndone(L, L.pl.aside, L.pl.p, L.pl.oldBytes, why, 'pDropTmp');
    },
    pUnlinkOld(L, fs) {
      fs.unlink(L.pl.aside);
      return 'pDropTmp';
    },
    pBack(L, fs) {
      L.np.push({ path: L.pl.p, reason: 'changed during keep' });
      const r = fs.link(L.pl.aside, L.pl.p);
      if (r === 'EEXIST') return 'pSwap';
      return r === 'ok' ? 'pBackSync' : 'pDropTmp';
    },
    // The save put back is made durable on its path before its other name goes: a power cut never keeps the removal
    // of the name aside without the link back.
    pBackSync(L, fs) {
      if (badSync(fs.syncParents([L.pl.p]))) L.durabilityUnconfirmed = true;
      return 'pUnlinkAside';
    },
    // A finisher placed the agreed bytes while the person's save was aside: the save wins the path.
    pSwap(L, fs) {
      L.pl.aside2 = L.pl.aside.replace(`.${L.who}.o.`, `.${L.who}x.o.`);
      return fs.rename(L.pl.p, L.pl.aside2) === 'ok' ? 'pSwapRead' : 'pBack';
    },
    pSwapRead(L, fs) {
      L.pl.b2 = fs.read(L.pl.aside2);
      return L.pl.b2 !== null && L.pl.b2 !== NOT_REGULAR ? 'pSwapCmp' : 'pSwapBack';
    },
    pSwapCmp(L, fs) {
      return store.isObject(fs, L.pl.p, L.pl.b2) ? 'pSwapPut' : 'pSwapBack';
    },
    // A finisher may have moved the save to the undone store meanwhile (its link is then ENOENT): the bytes this
    // call swapped off the path go back on it, so the path never ends with no bytes.
    pSwapPut(L, fs) {
      const r = fs.link(L.pl.aside, L.pl.p);
      if (r === 'ok') return 'pSwapDrop';
      return r === 'ENOENT' ? 'pSwapRestore' : 'pUndoneRead';
    },
    pSwapRestore(/** @type {any} */ L, /** @type {any} */ fs) {
      return fs.link(L.pl.aside2, L.pl.p) === 'ok' ? 'pSwapDrop' : 'pUndoneRead';
    },
    pSwapDrop(L, fs) {
      fs.unlink(L.pl.aside2);
      return 'pUnlinkAside';
    },
    pSwapBack(L, fs) {
      fs.link(L.pl.aside2, L.pl.p); // a newer save: it keeps the path
      return 'pUndoneRead';
    },
    pUnlinkAside(L, fs) {
      fs.unlink(L.pl.aside);
      return 'pDropTmp';
    },
    pUndoneRead(L, fs) {
      const b = fs.read(L.pl.aside);
      if (b === null || b === NOT_REGULAR) return 'pDropTmp';
      L.pl.oldBytes = b;
      return 'pUndone';
    },
    pUndone(L) {
      L.notes.push({ path: L.pl.p, note: 'moved to the undone store' });
      return toUndone(L, L.pl.aside, L.pl.p, L.pl.oldBytes, 'displaced', 'pDropTmp');
    },

    // ---- the undone store: the line of the day, synced with its folder, then the object renamed into place
    // A rename refused leaves the bytes where they stand in `aside/`: the state line names them, and the next finish
    // moves them again.
    uwRen(L, fs) {
      const r = fs.rename(L.uw.from, `${UNDONE}/objects/${L.uw.h}`);
      if (r !== 'ok') {
        const back = L.uw.back;
        L.uw = null;
        return back;
      }
      return 'uwObjSync';
    },
    // The entry stands once its object is durable under its name; before that, a power cut leaves the move cut.
    uwObjSync(L, fs) {
      if (badSync(fs.fsync(`${UNDONE}/objects`))) L.durabilityUnconfirmed = true;
      return 'uwDropFrom';
    },
    // Two names of one file, which a crash between the moves of a save leaves aside: a rename of the second onto the
    // object changes nothing (POSIX), and the name left would say `placing-incomplete` for ever.
    uwDropFrom(L, fs) {
      const { from, back } = L.uw;
      fs.unlink(from);
      L.uw = null;
      return back;
    },
    // ---- one target for two spellings: each segment of the old spelling that differs by case alone takes the new one,
    // from the root down, by a rename that moves no byte (L.rs: the pairs, the pair and the segment, the step after).
    // A rename refused leaves the path with its reason, so the intent stays and a later finish gives the spelling.
    rsNext(L) {
      const r = L.rs;
      if (r.k >= r.pairs.length) return r.back;
      if (r.i >= r.pairs[r.k][1].split('/').length) {
        r.k++;
        r.i = 0;
        return 'rsNext';
      }
      return 'rsDir';
    },
    rsDir(L, fs) {
      const r = L.rs;
      const [a, b] = r.pairs[r.k].map((x) => x.split('/'));
      const names = fs.readdir(b.slice(0, r.i).join('/') || '.') || [];
      if (a[r.i] !== b[r.i] && names.includes(a[r.i]) && !names.includes(b[r.i])) return 'rsRen';
      r.i++;
      return 'rsNext';
    },
    rsRen(L, fs) {
      const r = L.rs;
      const [a, b] = r.pairs[r.k].map((x) => x.split('/'));
      const at = b.slice(0, r.i);
      const res = fs.rename([...at, a[r.i]].join('/'), [...at, b[r.i]].join('/'));
      if (res === 'ok') {
        r.i++;
        return 'rsNext';
      }
      L.np.push({ path: r.pairs[r.k][1], reason: res === 'ENOENT' ? 'changed during keep' : refusedWrite(res) });
      return 'rsSkip';
    },
    // The other segments of a pair whose rename was refused stay as they are: the pair is said, and done.
    rsSkip(L) {
      L.rs.k++;
      L.rs.i = 0;
      return 'rsNext';
    },

    // ---- the purge of the undone store (`undo --drop`): the days that hold a line it drops are read, each such day is
    // rewritten, then each object no line names any more is removed.
    ...purgeSteps(S),
    pDropTmp(L, fs) {
      if (L.pl.nw !== 'absent') fs.unlink(L.pl.tmp);
      return L.pl.back;
    },

    // ---- undo <witness>: the disk back to K for the shown paths; what it replaces goes to the undone store
    uTest(L) {
      if (L.headId !== L.base) return out(L, 'refused', { cause: 'changed since shown', argument: 'agreed state', finished: L.finished });
      L.i = 0;
      return L.names.length ? 'uDisk' : 'uSync';
    },
    uDisk(L, fs) {
      const p = name(L);
      const d = fs.read(p);
      if (digestOf(store, p, d) !== L.seen.get(p)) return out(L, 'refused', { cause: 'changed since shown', argument: 'proposal', finished: L.finished });
      L.now.set(p, digestOf(store, p, d));
      if (++L.i < L.names.length) return 'uDisk';
      L.i = 0;
      L.uNames = placeOrder(L.names, (q) => kd(L.K, q) === 'absent');
      return 'uAhead';
    },
    uAhead(L, fs) {
      store.readAhead(fs, agreedIds(L.K, L.uNames));
      return 'uLoop';
    },
    uLoop(L) {
      if (L.i >= L.uNames.length) return 'uSync';
      const p = L.uNames[L.i];
      // The old spelling of a target two spellings name is never removed: the entry takes the new one (uSync).
      if (L.skip && L.skip.has(p)) return 'uNext';
      L.pl = { p, old: L.now.get(p), nw: kd(L.K, p), bytes: null, back: 'uNext', keepOld: true };
      if (L.pl.old === L.pl.nw) return 'uNext';
      return L.pl.nw === 'absent' ? 'pRead' : 'pObj';
    },
    uNext(L) {
      L.i++;
      return 'uLoop';
    },
    uSync(L, fs) {
      if (badSync(fs.syncParents(L.names))) L.durabilityUnconfirmed = true;
      return respellOf(L, L.respell, 'uDone');
    },
    uDone(L) {
      const np = notPlaced(L);
      return out(L, np.length ? 'returned; not returned' : 'returned', { finished: L.finished, notPlaced: np });
    },

    // ---- the return of files after a tool (I.6.5): under kept.lock, after the finish, each path the tool wrote or
    // removed goes back to K's bytes, or to absent where K holds none, by the placing routine. The bytes the file held
    // before the call that K cannot give back go to the undone store first; the bytes the tool wrote wait under
    // `.proposed/` (written by the caller before this run), so the file moved aside is removed.
    rTest(L) {
      if (L.headId !== L.base) return out(L, 'refused', { cause: 'changed since shown', argument: 'agreed state', finished: L.finished });
      L.i = 0;
      return 'rAhead';
    },
    rAhead(L, fs) {
      store.readAhead(fs, agreedIds(L.K, L.names));
      return 'rLoop';
    },
    rLoop(L) {
      if (L.i >= L.names.length) return 'rSync';
      const p = name(L);
      const e = L.ret.get(p);
      L.pl = { p, old: e.tool, nw: kd(L.K, p), bytes: null, back: 'rNext', saved: true };
      return e.prior !== null ? 'rPrior' : 'rPlace';
    },
    rPrior(L, fs) {
      const e = L.ret.get(name(L));
      // A name of its own: the placing of the same path sets the tool's bytes aside under the name of the call.
      L.rPriorFile = `${ASIDE}/${witnessTag('fix')}.${L.who}p.o.${flatPath(name(L))}`;
      const r = fs.write(L.rPriorFile, e.prior);
      if (badWrite(r)) {
        L.np.push({ path: name(L), reason: refusedWrite(r) });
        return 'rPriorDrop';
      }
      return 'rPriorSync';
    },
    rPriorSync(L, fs) {
      const r = fs.fsync(L.rPriorFile);
      if (badSync(r)) {
        L.np.push({ path: name(L), reason: refusedWrite(r) });
        return 'rPriorDrop';
      }
      return 'rPriorDirSync';
    },
    rPriorDirSync(L, fs) {
      const r = fs.fsync(ASIDE);
      if (badSync(r)) {
        L.np.push({ path: name(L), reason: refusedWrite(r) });
        return 'rPriorDrop';
      }
      const e = L.ret.get(name(L));
      return toUndone(L, L.rPriorFile, name(L), e.prior, 'returned', 'rPlace');
    },
    rPriorDrop(L, fs) {
      fs.unlink(L.rPriorFile);
      return 'rNext';
    },
    rPlace(L) {
      if (L.pl.old === L.pl.nw) return 'rNext';
      return L.pl.nw === 'absent' ? 'pRead' : 'pObj';
    },
    rNext(L) {
      L.i++;
      return 'rLoop';
    },
    rSync(L, fs) {
      if (badSync(fs.syncParents(L.names))) L.durabilityUnconfirmed = true;
      return out(L, 'returned', { finished: L.finished, notPlaced: notPlaced(L) });
    },
  };

  /** Move a file of the side store to the undone store: its line first, then the object (see the header). */
  function toUndone(L, from, p, bytes, why, back) {
    const date = now();
    const h = sha256(bytes);
    L.uw = { from, h, back };
    L.ap = { day: undoneDay(date), bytes: Buffer.from(`${JSON.stringify({ date, path: p, sha256: h, size: bytes.length, why })}\n`), back: 'uwRen', onFail: back };
    return 'apLine';
  }
  /** A refusal that first removes `tmp`, the temporary file of the write refused. */
  function abortWith(L, tmp, cause, argument, code = null) {
    L.abortWith = { tmp, cause, argument, code };
    return 'dropTmp';
  }
  steps._store = store;
  return steps;
}

/** Order paths for placing: removals first in byte order, then writes, so case-only moves always move the old spelling aside before linking the new one on any file system (Part 1, I.5.8, step 5). */
function placeOrder(/** @type {string[]} */ names, /** @type {(p: string) => boolean} */ isRemoved) {
  const gone = [];
  const kept = [];
  for (const p of names) (isRemoved(p) ? gone : kept).push(p);
  return [...gone, ...kept];
}

/** The respelling of `pairs` ([old, new]) where there are any, then `back`. */
function respellOf(/** @type {any} */ L, /** @type {Array<[string, string]>} */ pairs, /** @type {string} */ back) {
  if (!pairs || !pairs.length) return back;
  L.rs = { pairs, k: 0, i: 0, back };
  return 'rsNext';
}

/**
 * The steps of the purge of the undone store over a side store `S`, and the steps that decide the fate of an object
 * it moved aside (shared with the finish, which resolves the files of a purge that was cut).
 *
 * A day is rewritten under a second name of its own in `aside/` (role `d`): the lines the rule keeps are written to a
 * new file that replaces the day by rename; then the lines appended to the old file meanwhile, read through the
 * second name, are appended to the new one, and the second name goes. An object is moved to a name of its own (role
 * `u`); the second names of every day in `aside/`, then the days, are read again; it goes back where a line names it,
 * else it is removed. A writer appends its line before it renames its object into place, and checks that its line
 * stands in the day's file: so no line written before the object can be missed, whatever the purge is doing.
 * @param {string} S
 */
export function purgeSteps(S) {
  return { ...appendSteps(S), ...daySteps(S), ...rewriteSteps(S), ...objectSteps(S) };
}

const isBadWrite = (/** @type {any} */ r) => typeof r === 'string' && r !== 'ok';
/**
 * Whether the answer of a port's `append` cannot stand for the file written: the code of an append that failed (an
 * errno code such as `EIO`), or an identity on disk whose file number is 0, which a volume that numbers no file gives
 * to every file and which so proves nothing in `apCheck`. Any other answer is the identity of the file written, as that
 * port's `identity` gives it; an identity on disk is a string too, so `isBadWrite` cannot tell the two apart.
 */
const isAppendFault = (/** @type {unknown} */ r) => r == null || (typeof r === 'string' && /^E[A-Z0-9]+$/.test(r)) || idNumbersNoFile(r);
const isBadSync = (/** @type {any} */ r) => typeof r === 'string' && r !== 'ok' && r !== 'unsupported';

/** The steps that append lines to a day of the undone store and check that they stand there. @param {string} S */
function appendSteps(S) {
  const UNDONE = `${S}/undone`;
  const failAppend = (/** @type {any} */ L) => {
    const fail = L.ap.onFail || L.ap.back;
    L.uw = null;
    L.ap = null;
    return fail;
  };
  return {
    // Lines appended to a day (L.ap: the day, the bytes, the step after), synced with the folder; the append is made
    // again until the file it went into is the one the day's name opens, since a purge may have replaced that file.
    // A volume that numbers no file is seen on the folder before any line is written, so that a finish that tries
    // again appends no second copy of a line that could never be proved.
    apLine(/** @type {any} */ L, /** @type {any} */ fs) {
      if (idNumbersNoFile(fs.identity(UNDONE))) return failAppend(L);
      return 'apWrite';
    },
    apWrite(/** @type {any} */ L, /** @type {any} */ fs) {
      L.ap.id = fs.append(`${UNDONE}/${L.ap.day}`, L.ap.bytes);
      if (isAppendFault(L.ap.id)) return failAppend(L);
      return 'apSync';
    },
    apSync(/** @type {any} */ L, /** @type {any} */ fs) {
      if (isBadSync(fs.fsync(`${UNDONE}/${L.ap.day}`))) return failAppend(L);
      return 'apDirSync';
    },
    apDirSync(/** @type {any} */ L, /** @type {any} */ fs) {
      if (isBadSync(fs.fsync(UNDONE))) return failAppend(L);
      return 'apCheck';
    },
    apCheck(/** @type {any} */ L, /** @type {any} */ fs) {
      if (!sameId(fs.identity(`${UNDONE}/${L.ap.day}`), L.ap.id)) return 'apLine';
      const back = L.ap.back;
      L.ap = null;
      return back;
    },
  };
}

/** The days of the undone store, sorted. @param {string} UNDONE @param {any} fs */
const daysOf = (UNDONE, fs) => (fs.readdir(UNDONE) || []).filter(isUndoneDay).sort(cmpBytes);

/** The steps of the drop that acquire its own `undone/purge.lock`, read the days, and pick each matching day. @param {string} S */
function daySteps(S) {
  const ASIDE = `${S}/aside`;
  const UNDONE = `${S}/undone`;
  const PURGE_LOCK = `${UNDONE}/purge.lock`;
  return {
    dLock(/** @type {any} */ L, /** @type {any} */ fs) {
      const r = fs.createExcl(PURGE_LOCK, Buffer.from(String(L.who)));
      if (r === 'ok') { L.purgeLock = PURGE_LOCK; return 'dList'; }
      if (r === 'EEXIST' && fs.wait(L, 'lock')) return 'dLock';
      return out(L, 'refused', { cause: r === 'EEXIST' ? 'busy' : 'not written', argument: PURGE_LOCK });
    },
    dList(/** @type {any} */ L, /** @type {any} */ fs) {
      L.days = daysOf(UNDONE, fs);
      L.di = 0;
      L.hit = [];
      L.gone = [];
      return 'dScan';
    },
    dScan(/** @type {any} */ L, /** @type {any} */ fs) {
      const day = L.days[L.di++];
      if (day === undefined) {
        L.di = 0;
        return 'dNext';
      }
      if (linesOf(fs.read(`${UNDONE}/${day}`)).some((raw) => chosenBy(L.rule, raw))) L.hit.push(day);
      return 'dScan';
    },
    dNext(/** @type {any} */ L) {
      const day = L.hit[L.di++];
      if (day === undefined) {
        L.hashes = [...new Set(L.gone.map((/** @type {any} */ e) => e.sha256))].sort(cmpBytes);
        L.oi = 0;
        return 'oNext';
      }
      L.day = { name: day, path: `${UNDONE}/${day}`, own: `${ASIDE}/fix.${L.who}.d.${day}`, tmp: `${ASIDE}/fix.${L.who}.n.${day}` };
      return 'dLink';
    },
  };
}

/**
 * The steps that rewrite one day under a second name of its own: the kept lines replace it by rename, then what was
 * appended to the old file meanwhile goes to the new one. @param {string} S
 */
function rewriteSteps(S) {
  const ASIDE = `${S}/aside`;
  const UNDONE = `${S}/undone`;
  return {
    dLink(/** @type {any} */ L, /** @type {any} */ fs) {
      return fs.link(L.day.path, L.day.own) === 'ok' ? 'dLinkSync' : 'dNext';
    },
    dLinkSync: (/** @type {any} */ _L, /** @type {any} */ fs) => (isBadSync(fs.fsync(ASIDE)) ? 'dUnlinkOwn' : 'dRead'),
    // A second name a finish took meanwhile: that finish gave the day its lines back, and this day is left as it is.
    dRead(/** @type {any} */ L, /** @type {any} */ fs) {
      const b = fs.read(L.day.own);
      if (b === null || b === NOT_REGULAR) return 'dNext';
      L.day.bytes = b;
      L.day.kept = linesOf(b).filter((raw) => !chosenBy(L.rule, raw));
      L.day.gone = linesOf(b).filter((raw) => chosenBy(L.rule, raw));
      return L.day.kept.length ? 'dTmp' : 'dUnlinkDay';
    },
    dTmp: (/** @type {any} */ L, /** @type {any} */ fs) => (isBadWrite(fs.write(L.day.tmp, Buffer.from(L.day.kept.map((/** @type {string} */ l) => `${l}\n`).join('')))) ? 'dDropTmp' : 'dTmpSync'),
    dTmpSync: (/** @type {any} */ L, /** @type {any} */ fs) => (isBadSync(fs.fsync(L.day.tmp)) ? 'dDropTmp' : 'dRename'),
    dDropTmp: (/** @type {any} */ L, /** @type {any} */ fs) => { fs.unlink(L.day.tmp); return 'dUnlinkOwn'; },
    // A rename refused leaves the day whole: nothing of it is dropped, and the new file stays for a finish to remove.
    dRename: (/** @type {any} */ L, /** @type {any} */ fs) => (fs.rename(L.day.tmp, L.day.path) === 'ok' ? 'dDone' : 'dDropTmp'),
    dUnlinkDay: (/** @type {any} */ L, /** @type {any} */ fs) => (fs.unlink(L.day.path) === 'ok' ? 'dDone' : 'dUnlinkOwn'),
    dDone(/** @type {any} */ L) {
      for (const raw of L.day.gone) L.gone.push(undoneEntryOf(raw));
      return 'dDirSync';
    },
    dDirSync(/** @type {any} */ L, /** @type {any} */ fs) {
      if (isBadSync(fs.fsync(UNDONE))) L.durabilityUnconfirmed = true;
      return 'dAgain';
    },
    // What was appended to the old file between its read and its replacement goes to the new one.
    dAgain(/** @type {any} */ L, /** @type {any} */ fs) {
      const b = fs.read(L.day.own);
      if (b === null || b === NOT_REGULAR || b.length <= L.day.bytes.length) return 'dUnlinkOwn';
      L.ap = { day: L.day.name, bytes: Buffer.from(b.subarray(L.day.bytes.length)), back: 'dUnlinkOwn', onFail: 'dNext' };
      return 'apLine';
    },
    dUnlinkOwn: (/** @type {any} */ L, /** @type {any} */ fs) => { fs.unlink(L.day.own); return 'dNext'; },
  };
}

/** The steps that decide the fate of an object a drop moved aside: back where a line names it, else removed. @param {string} S */
function objectSteps(S) {
  const ASIDE = `${S}/aside`;
  const UNDONE = `${S}/undone`;
  return {
    oNext(/** @type {any} */ L) {
      const h = L.hashes[L.oi++];
      if (h === undefined) return 'oUnlock';
      L.ob = { h, own: `${ASIDE}/fix.${L.who}.u.${h}`, back: 'oNext' };
      return 'oMove';
    },
    oUnlock(/** @type {any} */ L, /** @type {any} */ fs) {
      if (L.purgeLock) { fs.unlink(L.purgeLock); L.purgeLock = null; }
      return out(L, 'dropped', { dropped: new Set(L.gone.map((/** @type {any} */ e) => `${e.path}\0${e.sha256}`)).size });
    },
    oMove(/** @type {any} */ L, /** @type {any} */ fs) {
      return fs.rename(`${UNDONE}/objects/${L.ob.h}`, L.ob.own) === 'ok' ? 'oAside' : L.ob.back;
    },
    // The lines a purge holds under a second name are read before the days, since they reach the days only later.
    oAside(/** @type {any} */ L, /** @type {any} */ fs) {
      L.ob.files = (fs.readdir(ASIDE) || []).filter((f) => ASIDE_RE.exec(f)?.[3] === 'd').map((f) => `${ASIDE}/${f}`);
      L.ob.days = false;
      return 'oRead';
    },
    oRead(/** @type {any} */ L, /** @type {any} */ fs) {
      const f = L.ob.files.shift();
      if (f === undefined) return L.ob.days ? 'oUnlink' : 'oDays';
      return linesOf(fs.read(f)).some((raw) => undoneEntryOf(raw)?.sha256 === L.ob.h) ? 'oBack' : 'oRead';
    },
    oDays(/** @type {any} */ L, /** @type {any} */ fs) {
      L.ob.files = daysOf(UNDONE, fs).map((d) => `${UNDONE}/${d}`);
      L.ob.days = true;
      return 'oRead';
    },
    oBack(/** @type {any} */ L, /** @type {any} */ fs) {
      fs.rename(L.ob.own, `${UNDONE}/objects/${L.ob.h}`);
      return L.ob.back;
    },
    oUnlink(/** @type {any} */ L, /** @type {any} */ fs) {
      fs.unlink(L.ob.own);
      return L.ob.back;
    },
  };
}

/** Where each mode goes once the finish is done. */
function afterFinishOf(L) {
  if (L.mode === 'keep') return 'replayTest';
  if (L.mode === 'undo') return 'uTest';
  if (L.mode === 'return') return 'rTest';
  return null;
}

/**
 * The locals of a keep: the named paths of D' with their bytes (null: absent), its witness, the state it was shown on.
 * `respell` lists the pairs [old, new] of a case-only rename that the disk holds as one entry: the old spelling is
 * neither tested nor removed, and the entry takes the new spelling once placed.
 */
export function initKeep({ who, named, witness, base, notAgreed = null, exempt = null, respell = [], tested = false }) {
  const skip = respell.length ? new Set(respell.map(([old]) => old)) : null;
  return { mode: 'keep', who, P: new Map(named), w: witness, base, names: [...named.keys()].sort(cmpBytes), i: 0, np: [], notes: [], notAgreed, exempt, skip, respell, pc: tested ? 'ensure' : 'start' };
}
/** The locals of a finish alone; `names`, where given, are the paths the call that runs it will place (step 1). */
export function initFinish({ who, tested = false }) {
  return { mode: 'finish', who, np: [], notes: [], w: null, names: [], pc: tested ? 'ensure' : 'start' };
}
/**
 * The locals of the tests of step 1 alone (the side store, the volume, the names set aside for `names`): they write
 * nothing but the folders of the side store, and end `ready` or `refused`.
 */
export function initTests({ who, names = [], witness = null }) {
  return { mode: 'tests', who, np: [], notes: [], w: witness, names: [...names], pc: 'start' };
}
/**
 * The locals of an undo: the named paths with the digests the print showed on the disk. `respell` as for a keep: the
 * pairs [old, new] that the disk holds as one entry, whose old spelling is never removed.
 */
export function initUndo({ who, seen, base, witness, respell = [], tested = false }) {
  const skip = respell.length ? new Set(respell.map(([old]) => old)) : null;
  return { mode: 'undo', who, seen: new Map(seen), now: new Map(), w: witness, base, names: [...seen.keys()].sort(cmpBytes), i: 0, np: [], notes: [], skip, respell, pc: tested ? 'ensure' : 'start' };
}
/**
 * The locals of the return of files after a tool: by path, `tool` (the digest of what the tool left, `absent` where it
 * removed the file) and `prior` (the bytes the file held before the call where K cannot give them back, else null).
 */
export function initReturn({ who, ret, base, tested = false }) {
  return { mode: 'return', who, ret: new Map(ret), w: null, base, names: [...ret.keys()].sort(cmpBytes), i: 0, np: [], notes: [], pc: tested ? 'ensure' : 'start' };
}

/**
 * The pairs of paths of a proposal that may be one target under two spellings: a path that leaves and a path placed
 * whose names differ by case alone, as [old, new]. Only a probe of the disk says whether they are one entry there.
 * @param {Map<string, Buffer | null>} named
 * @returns {Array<[string, string]>}
 */
export function casePairs(named) {
  const removed = [...named].filter(([, b]) => b === null).map(([p]) => p);
  const pairs = /** @type {Array<[string, string]>} */ ([]);
  for (const [q, b] of named) {
    if (b === null) continue;
    const p = removed.find((r) => r !== q && r.toLowerCase() === q.toLowerCase());
    if (p !== undefined) pairs.push([p, q]);
  }
  return pairs;
}

/**
 * The locals of `undo --drop` (the purge of the undone store, guarded by `undone/purge.lock` against a finish):
 * `rule` is `{ entries }`, the entries it drops as `path\0date`.
 */
export function initPurge({ who, rule }) {
  return { mode: 'purge', who, rule, np: [], notes: [], w: null, names: [], pc: 'dLock' };
}

/** Best-effort cleanup of call-owned temp/intent/lock names after a pre-commit POSIX error. */
function cleanupAfterFault(store, L, fs) {
  const safe = (/** @type {() => void} */ fn) => { try { fn(); } catch { /* never mask original fault */ } };
  if (L.lockTmp) safe(() => fs.unlink(L.lockTmp));
  if (L.lockId && store?.lock) safe(() => (fs.unlinkIfIdentity ? fs.unlinkIfIdentity(store.lock, L.lockId, L.newId) : fs.unlink(store.lock)));
  if (L.purgeLock) safe(() => fs.unlink(L.purgeLock));
  if (L.intentPath) safe(() => fs.unlink(L.intentPath));
  if (store?.cleanupFault) safe(() => store.cleanupFault(L, fs));
}

/** Check whether the agreed pointer already moved to `L.newId` before concluding pre-agreement refusal. */
function pointerAlreadyMoved(/** @type {any} */ store, /** @type {any} */ L, /** @type {any} */ fs) {
  if (L.agreed) return true;
  if (!L.newId || !store?.pointerId) return false;
  try { return store.pointerId(fs) === L.newId; } catch { return false; }
}

/** Whether `pc` is a step of the placing of the path `L.pl` names (the routine, or its move to the undone store). */
function placingStep(/** @type {any} */ L, /** @type {string} */ pc) {
  if (!L.pl || L.pl.faulted) return false;
  return /^p[A-Z]/.test(pc) || (/^(ap|uw)[A-Z]/.test(pc) && Boolean(L.uw) && L.uw.from === L.pl.aside);
}

/**
 * The step after a POSIX error a port step threw at `pc`, or null once `L.out` holds the outcome. Inside the placing of
 * a path, that path is left with the reason the code names and the call goes on to the next one: what stands aside
 * stays for the finish, and the answer names the path. Outside a placing, a call that agreed says so, with every path
 * it did not reach, and its intent stays; a call that agreed nothing removes what it made and is refused.
 */
function faultStep(/** @type {any} */ store, /** @type {any} */ L, /** @type {any} */ fs, /** @type {any} */ err, /** @type {string} */ pc) {
  const code = err?.code;
  if (typeof code !== 'string') throw err;
  if (placingStep(L, pc)) {
    L.pl.faulted = true;
    L.uw = null;
    L.ap = null;
    if (!L.np.some((/** @type {any} */ n) => n.path === L.pl.p)) L.np.push({ path: L.pl.p, reason: refusedWrite(code) });
    return L.pl.back;
  }
  if (pointerAlreadyMoved(store, L, fs)) {
    L.agreed = true;
    L.durabilityUnconfirmed = true;
    const own = L.rf && L.rf.own ? L.rf : null;
    const reached = own ? own.names.slice(0, own.i) : [];
    const said = new Set([...reached, ...L.np.map((/** @type {any} */ n) => n.path), ...(L.skip ?? [])]);
    for (const p of own ? own.names : L.names ?? []) if (!said.has(p)) L.np.push({ path: p, reason: refusedWrite(code) });
    const np = notPlaced(L);
    return out(L, np.length ? 'kept; not placed' : 'kept', { finished: L.finished, notPlaced: np });
  }
  cleanupAfterFault(store, L, fs);
  const detail = faultDetail(code);
  return out(L, 'refused', { cause: 'not written', code, detail, argument: err?.path ?? detail, finished: L.finished });
}

/** Run a machine to its end on a port; `limit` bounds the steps, so a step that loops is a defect, never a hang. */
export function runSteps(steps, L, fs, limit = 1_000_000) {
  let pc = L.pc;
  let n = 0;
  while (pc !== null) {
    if (++n > limit) throw new Error(`the consent steps did not end within ${limit} steps (at ${pc})`);
    const f = steps[pc];
    if (!f) throw new Error(`no step ${pc}`);
    try {
      pc = f(L, fs);
    } catch (err) {
      pc = faultStep(steps._store, L, fs, err, pc);
    }
  }
  return L.out;
}
