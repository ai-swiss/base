// The file system of the model: names (path -> inode), inodes (inode -> bytes), explicit folders, and the port of
// src/core/fsport.mjs on top of them, so the steps of src/core/consent.mjs run here unchanged. Every call counts one
// operation (`ops`), which lets the checker hold each step to one call. Every change is logged as `entry` (a name in
// a folder, durable once that folder is synced) or `data` (the bytes of an inode, durable once the file is synced),
// so that a power cut can be enumerated in the manner of ALICE (crashStates). `blocked` holds the paths another
// program keeps open as Windows does: a rename that moves one of them fails until `unblock`, and `renameWait` answers
// `blocked`, as src/core/fsport.mjs does once `rename_time_limit` has passed. `linkFail` makes a link onto a path fail
// with an error of the file system (EACCES unless another code is given), and not a name that stands, for its next n
// calls (Infinity: until `unblock`); `renameFail` does the same for a rename whose target starts with a prefix.
// `caseless` plays a volume where two spellings of a name that differ by case alone open one entry (APFS, NTFS).

import { createHash } from 'node:crypto';
import { NOT_REGULAR } from '../../src/core/consent.mjs';

const parent = (/** @type {string} */ p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '.');
const bytesKey = (/** @type {Uint8Array} */ b) => Buffer.from(b).toString('latin1');
/** A fault as `[key, count, code]`, kept as key -> [count, code]. @param {Iterable<any[]>} list */
const faultsOf = (list) => new Map([...list].map(([k, n, code = 'EACCES']) => [k, [n, code]]));
/** The next answer of a fault and what is left of it; null where none stands. @param {Map<string, any[]>} faults @param {string} k */
function consume(faults, k) {
  const f = faults.get(k);
  if (!f || f[0] <= 0) return null;
  if (f[0] === 1) faults.delete(k);
  else faults.set(k, [f[0] - 1, f[1]]);
  return f[1];
}

export class MemFS {
  /**
   * @param {{ noLinks?: boolean, blocked?: Iterable<string>, linkFail?: Iterable<any[]>, renameFail?: Iterable<any[]>,
   *   caseless?: boolean, persistentFault?: { afterOp: number, code: string, classes: string[] } | null,
   *   ambiguousFault?: { op: string, nth: number, code: string } | null,
   *   indeterminatePaths?: Set<string> | null }} [opts]
   */
  constructor({ noLinks = false, blocked = [], linkFail = [], renameFail = [], caseless = false, persistentFault = null, ambiguousFault = null, indeterminatePaths = null } = {}) {
    this.blocked = new Set(blocked);
    this.linkFail = faultsOf(linkFail);
    this.renameFail = faultsOf(renameFail);
    this.caseless = caseless;
    this.persistentFault = persistentFault;
    this.ambiguousFault = ambiguousFault;
    this.ambiguousSeen = 0;
    this.indeterminatePaths = indeterminatePaths ? new Set(indeterminatePaths) : null;
    this.names = new Map();
    this.inodes = new Map();
    this.dirs = new Set(['.']);
    this.nextIno = 1;
    /** @type {Array<Record<string, unknown>>} */
    this.log = [];
    this.ops = 0;
    this.noLinks = noLinks;
    this.base = null;
  }

  /** Check persistent fault (X201): returns error code once `ops >= afterOp` for a matching class. @param {string} cls */
  _persistent(cls) {
    const pf = this.persistentFault;
    if (pf && this.ops >= pf.afterOp && pf.classes.includes(cls)) return pf.code;
    return null;
  }

  /** Check ambiguous fault (X201): returns error code AFTER mutation took effect on disk. @param {string} op */
  _ambiguous(op) {
    const af = this.ambiguousFault;
    if (!af || af.op !== op) return null;
    this.ambiguousSeen++;
    return this.ambiguousSeen === af.nth ? af.code : null;
  }

  /** The faults as they stand, in the form the constructor takes. */
  _opts() {
    const list = (/** @type {Map<string, any[]>} */ m) => [...m].map(([k, f]) => [k, ...f]);
    return {
      noLinks: this.noLinks, blocked: this.blocked, linkFail: list(this.linkFail), renameFail: list(this.renameFail),
      caseless: this.caseless, persistentFault: this.persistentFault, ambiguousFault: this.ambiguousFault,
      indeterminatePaths: this.indeterminatePaths,
    };
  }

  /** The name a path opens: on a caseless volume, the spelling that stands for it; else the path itself. @param {string} p */
  _at(p) {
    if (!this.caseless || this.names.has(p) || this.dirs.has(p)) return p;
    const fold = p.toLowerCase();
    for (const k of [...this.names.keys(), ...this.dirs]) if (k.toLowerCase() === fold) return k;
    return p;
  }

  clone() {
    const c = new MemFS(this._opts());
    c.names = new Map(this.names);
    c.inodes = new Map(this.inodes);
    c.dirs = new Set(this.dirs);
    c.nextIno = this.nextIno;
    c.log = this.log.slice();
    c.base = this.base;
    return c;
  }

  /** The visible state, inode numbers abstracted away. */
  key() {
    const f = [...this.names].map(([p, i]) => `${p}=${bytesKey(this.inodes.get(i))}`).sort();
    const faults = [...this.linkFail, ...this.renameFail].map(([p, [n, code]]) => `${p}:${n}:${code}`).join(',');
    const held = faults ? `|f:${faults}` : '';
    return `${[...this.dirs].sort().join(',')}|${f.join('\u0001')}${held}`;
  }

  files() {
    return [...this.names.keys()].sort();
  }

  /** A read that is no operation: for the checker's view, never for a step. @param {string} p */
  peek(p) {
    const i = this.names.get(this._at(p));
    return i === undefined ? null : Buffer.from(this.inodes.get(i));
  }

  /** @param {string} p */
  _ensureParent(p) {
    if (!this.dirs.has(this._at(parent(p)))) throw Object.assign(new Error(`ENOENT parent ${p}`), { code: 'ENOENT' });
  }

  // ---- the port
  /** @param {string} p */
  exists(p) {
    this.ops++;
    if (this.indeterminatePaths?.has(p)) throw Object.assign(new Error(`EIO ${p}`), { code: 'EIO', path: p });
    const at = this._at(p);
    return this.names.has(at) || this.dirs.has(at);
  }
  /** @param {string} p */
  read(p) {
    this.ops++;
    if (this.dirs.has(this._at(p))) return NOT_REGULAR;
    return this.peek(p);
  }
  /** The entry a name opens, compared by its identity: what an append wrote into is still what the name opens. @param {string} p */
  identity(p) {
    this.ops++;
    return this.names.get(this._at(p)) ?? null;
  }
  /** Whether two names open one entry (one target for two spellings). @param {string} p @param {string} q */
  sameEntry(p, q) {
    this.ops++;
    const [a, b] = [this.names.get(this._at(p)), this.names.get(this._at(q))];
    return a !== undefined && a === b;
  }
  /** @param {string} d */
  readdir(d) {
    this.ops++;
    if (this.indeterminatePaths?.has(d)) throw Object.assign(new Error(`EIO ${d}`), { code: 'EIO', path: d });
    d = this._at(d);
    if (!this.dirs.has(d)) return null;
    const pre = d === '.' ? '' : `${d}/`;
    const out = new Set();
    for (const p of [...this.names.keys(), ...this.dirs]) {
      if (p !== d && p.startsWith(pre) && !p.slice(pre.length).includes('/')) out.add(p.slice(pre.length));
    }
    return [...out].sort();
  }
  /** @param {string} p @param {Uint8Array | string} bytes */
  write(p, bytes) {
    this.ops++;
    const pf = this._persistent('write');
    if (pf) return pf;
    p = this._at(p);
    if (this.dirs.has(p)) return 'EISDIR';
    this._ensureParent(p);
    let i = this.names.get(p);
    if (i === undefined) {
      i = this.nextIno++;
      this.names.set(p, i);
      this.inodes.set(i, Buffer.alloc(0));
      this.log.push({ t: 'entry', dir: parent(p), op: ['create', p, i] });
    }
    const b = Buffer.from(bytes);
    this.inodes.set(i, b);
    this.log.push({ t: 'data', ino: i, op: ['data', i, b] });
    return 'ok';
  }
  /** Bytes added at the end of the entry the name opens (made where absent); the answer is that entry's identity. @param {string} p @param {Uint8Array | string} bytes */
  append(p, bytes) {
    const before = this.peek(p) ?? Buffer.alloc(0);
    const r = this.write(p, Buffer.concat([before, Buffer.from(bytes)]));
    return r === 'ok' ? this.names.get(this._at(p)) : r;
  }
  /** @param {string} p @param {Uint8Array | string} bytes */
  createExcl(p, bytes) {
    const at = this._at(p);
    if (this.names.has(at) || this.dirs.has(at)) {
      this.ops++;
      return 'EEXIST';
    }
    const r = this.write(p, bytes);
    return typeof r === 'string' ? r : 'ok';
  }
  rename(a, b) {
    this.ops++;
    const pf = this._persistent('rename');
    if (pf) return pf;
    a = this._at(a);
    const i = this.names.get(a);
    if (i === undefined) {
      if (this.dirs.has(a)) return this.names.has(this._at(b)) ? 'ENOTDIR' : 'EISDIR';
      return 'ENOENT';
    }
    const fault = [...this.renameFail.keys()].find((k) => b.startsWith(k));
    if (fault !== undefined) return consume(this.renameFail, fault);
    // A rename that changes the case alone keeps the entry under its new spelling; any other target name is replaced.
    // POSIX rename(2): if `a` and `to` are hard links to the exact same inode (same spelling or two names), it is a no-op.
    const to = this._at(b) === a ? b : this._at(b);
    if (this.dirs.has(to)) return 'EISDIR';
    this._ensureParent(to);
    if (this.names.get(to) === i && to !== b) return this._ambiguous('rename') ?? 'ok';
    if (this.names.get(to) === i && a !== to) return this._ambiguous('rename') ?? 'ok';
    this.names.delete(a);
    this.names.set(to, i);
    this.log.push({ t: 'entry', dir: parent(a), dir2: parent(to), op: ['rename', a, to, i] });
    return this._ambiguous('rename') ?? 'ok';
  }
  renameWait(a, b) {
    if (this.blocked.has(a)) {
      this.ops++;
      return 'blocked';
    }
    return this.rename(a, b);
  }

  /** The program that held the blocked paths closes them, and the faults of the links and renames are gone. */
  unblock() {
    this.blocked.clear();
    this.linkFail.clear();
    this.renameFail.clear();
  }
  link(a, b) {
    this.ops++;
    const pf = this._persistent('link');
    if (pf) return pf;
    if (this.noLinks) return 'EPERM';
    const code = consume(this.linkFail, b);
    if (code !== null) return code;
    const i = this.names.get(this._at(a));
    if (i === undefined) return 'ENOENT';
    const at = this._at(b);
    if (this.names.has(at) || this.dirs.has(at)) return 'EEXIST';
    this._ensureParent(b);
    this.names.set(b, i);
    this.log.push({ t: 'entry', dir: parent(b), op: ['link', a, b, i] });
    return this._ambiguous('link') ?? 'ok';
  }
  unlink(p) {
    this.ops++;
    p = this._at(p);
    if (this.dirs.has(p)) return process.platform === 'darwin' ? 'EPERM' : 'EISDIR';
    if (!this.names.has(p)) return 'ENOENT';
    this.names.delete(p);
    this.log.push({ t: 'entry', dir: parent(p), op: ['unlink', p] });
    return this._ambiguous('unlink') ?? 'ok';
  }
  /** Identity- and digest-checked unlink matching DiskPort.unlinkIfIdentity (X202, X213). @param {string} p @param {any} expectedId @param {string | null} [expectedSha] */
  unlinkIfIdentity(p, expectedId, expectedSha = null) {
    this.ops++;
    p = this._at(p);
    const ino = this.names.get(p);
    if (ino === undefined) return 'ENOENT';
    if (expectedId !== null && expectedId !== undefined && ino !== expectedId) return 'mismatch';
    if (expectedSha) {
      const b = this.inodes.get(ino);
      if (!b || createHash('sha256').update(b).digest('hex') !== expectedSha) return 'mismatch';
    }
    this.names.delete(p);
    this.log.push({ t: 'entry', dir: parent(p), op: ['unlink', p] });
    return this._ambiguous('unlink') ?? 'ok';
  }
  mkdir(d) {
    this.ops++;
    return this._mkdir(d);
  }
  _mkdir(d) {
    if (this.dirs.has(this._at(d)) || this.names.has(this._at(d))) return 'EEXIST';
    this._ensureParent(d);
    this.dirs.add(d);
    this.log.push({ t: 'entry', dir: parent(d), op: ['mkdir', d] });
    return 'ok';
  }
  fsync(p) {
    this.ops++;
    const pf = this._persistent('fsync');
    if (pf) return pf;
    this._sync(p);
    return this._ambiguous('fsync') ?? 'ok';
  }
  _sync(p) {
    if (this.dirs.has(p)) this.log.push({ t: 'sync-dir', dir: p });
    else {
      const i = this.names.get(p);
      if (i !== undefined) this.log.push({ t: 'sync-file', ino: i });
    }
  }
  syncParents(paths) {
    this.ops++;
    for (const d of new Set(paths.map(parent))) if (this.dirs.has(d)) this._sync(d);
  }
  unsafeSide() {
    this.ops++;
    return null;
  }
  probeLinks() {
    this.ops++;
    return this.noLinks ? 'this volume makes no hard links: move the folder to a disk that keeps links' : null;
  }
  ensureSide(S) {
    this.ops++;
    for (const d of [S, `${S}/objects`, `${S}/pending`, `${S}/aside`, `${S}/undone`, `${S}/undone/objects`]) if (!this.dirs.has(d)) this._mkdir(d);
  }
  unsafePath() {
    this.ops++;
    return null;
  }
  missingDirs(p) {
    const out = [];
    for (let d = parent(p); d !== '.' && !this.dirs.has(d); d = parent(d)) out.unshift(d);
    return out;
  }
  realOutside() {
    this.ops++;
    return null;
  }
  removeOutsideIfSame() {
    this.ops++;
    return false;
  }
  wait() {
    return false;
  }
  record(rec) {
    this.ops++;
    this.records = this.records || [];
    this.records.push(rec);
  }

  /** Mark the present state durable (setup). */
  baseline() {
    this.base = { names: new Map(this.names), inodes: new Map(this.inodes), dirs: new Set(this.dirs) };
    this.log = [];
  }

  /**
   * The states a power cut can leave here, under a persistence model, deduplicated by key:
   *  'ordered': entries persist as a prefix of their order (journaled metadata, as APFS and ext4 ordered); data of
   *             a file persists only once synced, else maybe;
   *  'weak':    any subset of entries and of data, closed under the syncs.
   * At most `cap` combinations are built; above it the result says `capped: true`, and the caller must report it.
   */
  _addTorn(out, ec, dc, optD) {
    for (const dk of optD) {
      if (!dc.has(dk)) continue;
      const buf = this.log[dk].op[2];
      if (buf.length > 1) {
        const half = this._replay(ec, dc, new Map([[dk, buf.subarray(0, Math.floor(buf.length / 2))]]));
        out.set(half.key(), half);
      }
    }
  }

  _mandatoryOps() {
    const mand = new Set();
    this.log.forEach((r, k) => {
      if (r.t === 'sync-dir') for (let j = 0; j < k; j++) { const e = this.log[j]; if (e.t === 'entry' && (e.dir === r.dir || e.dir2 === r.dir)) mand.add(j); }
      if (r.t === 'sync-file') for (let j = 0; j < k; j++) { const e = this.log[j]; if (e.t === 'data' && e.ino === r.ino) mand.add(j); }
    });
    return mand;
  }

  crashStates(model = 'ordered', cap = 1 << 14, { torn = false } = {}) {
    const entries = [];
    const datas = [];
    this.log.forEach((r, k) => { if (r.t === 'entry') entries.push(k); else if (r.t === 'data') datas.push(k); });
    const mand = this._mandatoryOps();
    const optE = entries.filter((k) => !mand.has(k));
    const optD = datas.filter((k) => !mand.has(k));
    let capped = false;
    let entryChoices;
    if (model === 'ordered') {
      const lastMand = Math.max(-1, ...entries.filter((k) => mand.has(k)).map((k) => entries.indexOf(k)));
      entryChoices = [];
      for (let n = lastMand + 1; n <= entries.length; n++) entryChoices.push(new Set(entries.slice(0, n)));
    } else {
      const sub = subsets(optE, cap);
      capped = capped || sub.capped;
      entryChoices = sub.map((s) => new Set([...s, ...entries.filter((k) => mand.has(k))]));
    }
    const dsub = subsets(optD, cap);
    capped = capped || dsub.capped;
    const dataChoices = dsub.map((s) => new Set([...s, ...datas.filter((k) => mand.has(k))]));
    const out = new Map();
    let count = 0;
    outer: for (const ec of entryChoices) {
      for (const dc of dataChoices) {
        if (++count > cap) { capped = true; break outer; }
        const st = this._replay(ec, dc, null);
        out.set(st.key(), st);
        if (torn) this._addTorn(out, ec, dc, optD);
      }
    }
    const res = [...out.values()];
    res.capped = capped;
    return res;
  }

  _replay(entrySet, dataSet, tornMap = null) {
    const m = new MemFS(this._opts());
    m.names = new Map(this.base.names);
    m.inodes = new Map(this.base.inodes);
    m.dirs = new Set(this.base.dirs);
    m.nextIno = this.nextIno;
    this.log.forEach((r, k) => {
      if (r.t === 'entry' && entrySet.has(k)) {
        const [o, a, b] = r.op;
        if (o === 'create') m.names.set(a, b);
        else if (o === 'rename') {
          const i = r.op[3];
          if (m.names.get(a) === i) m.names.delete(a);
          m.names.set(b, i);
        } else if (o === 'link') m.names.set(b, r.op[3]);
        else if (o === 'unlink') m.names.delete(a);
        else if (o === 'mkdir') m.dirs.add(a);
      } else if (r.t === 'data' && dataSet.has(k)) {
        m.inodes.set(r.op[1], tornMap?.get(k) ?? r.op[2]);
      }
    });
    for (const [, i] of m.names) if (!m.inodes.has(i)) m.inodes.set(i, Buffer.alloc(0));
    // A name whose folder did not persist is gone with it.
    for (const p of [...m.names.keys()]) if (!m.dirs.has(parent(p))) m.names.delete(p);
    m.baseline();
    return m;
  }
}

/** Every subset of `arr`, or, above `cap`, the singletons, all-but-one, none and all, marked `capped`. */
function subsets(arr, cap) {
  if (arr.length > 20 || 2 ** arr.length > cap) {
    const out = [[], arr.slice()];
    for (const x of arr) {
      out.push([x]);
      out.push(arr.filter((y) => y !== x));
    }
    out.capped = true;
    return out;
  }
  const out = [];
  for (let m = 0; m < 2 ** arr.length; m++) out.push(arr.filter((_, k) => (m >> k) & 1));
  out.capped = false;
  return out;
}
