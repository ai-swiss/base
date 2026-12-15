// The port of the steps of src/core/consent.mjs on the disk. Each method is one act on the file system (a few
// system calls at most), counted in `calls`; `onCall`, given by a test, is told of each before it is made, so a crash
// test can kill the process before any of them. Paths are relative to the root (`/` separated), or absolute for a
// side store that lies outside it (under git, in the git directory).
//
// Nothing is read through a link: a regular file is opened with O_NOFOLLOW and O_NONBLOCK and checked by fstat, and
// any other entry reads as NOT_REGULAR, which equals no digest. Every write is a new file or a truncation of one
// opened the same way.

import { createHash, randomBytes } from 'node:crypto';
import {
  closeSync,
  constants as C,
  fchmodSync,
  fstatSync,
  fsyncSync,
  ftruncateSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  renameSync,
  rmdirSync,
  statfsSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { NOT_REGULAR, READ_ONLY } from './consent.mjs';
import { fileId, numbersFile, otherId, realPath, sameFile, sameId, sameVolume } from './file-identity.mjs';

import { cmpBytes } from './order.mjs';

/** A wait that blocks this thread: the step machines of the agreed state are synchronous. */
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const WINDOWS = process.platform === 'win32';
const NOFOLLOW = C.O_NOFOLLOW ?? 0;
const NONBLOCK = C.O_NONBLOCK ?? 0;
const MAX_RENAME_TRIES = 200;
const LEFT_TEMP_MIN_MS = 3_600_000;
const LEFT_TEMP_AFTER_LIMITS = 10;
const ECRYPTFS_MAGIC = 0xf15f;
const ECRYPTFS_NAME_MAX = 143;
const WIN_PATH_MAX = 259;
/**
 * The codes of a rename/link/unlink that another program blocks for a while: a file held open or delete-pending, which
 * Windows answers with EBUSY, EPERM or EACCES. Elsewhere EPERM and EACCES are the folder's permission, answered at once.
 */
const WIN_BLOCKED = new Set(['EBUSY', 'EPERM', 'EACCES']);
const POSIX_BLOCKED = new Set(['EBUSY', 'ETXTBSY']);
const BLOCKED = WINDOWS ? WIN_BLOCKED : POSIX_BLOCKED;
/** Monotonic deadline in nanoseconds (`process.hrtime.bigint()`). */
const monoDeadline = (/** @type {number} */ seconds) => process.hrtime.bigint() + BigInt(Math.max(0, Math.round(seconds * 1000))) * 1_000_000n;
/** Effective single-component filename byte limit (143 on Linux eCryptfs, else 255). */
function detectNameMax(/** @type {string} */ dir) {
  if (process.platform === 'linux') {
    try { if (statfsSync(dir).type === ECRYPTFS_MAGIC) return ECRYPTFS_NAME_MAX; } catch { /* default 255 */ }
  }
  return 255;
}
/** Effective full-path length cap (259 on Windows without `\\?\`, null on POSIX). */
function resolvePathMax(/** @type {string} */ root, /** @type {boolean} */ windows, /** @type {number | null | undefined} */ given) {
  if (given !== undefined) return given;
  return windows && !root.startsWith('\\\\?\\') ? WIN_PATH_MAX : null;
}

/** Run `op` retrying transient blocked error codes on a monotonic clock until `limitSec` elapses. */
function retryBlocked(/** @type {() => void} */ op, /** @type {Set<string>} */ blocked, /** @type {number} */ limitSec, /** @type {number} */ delayMs, /** @type {boolean} */ allowRetry, /** @type {(code: string) => string} */ onExhaust) {
  const deadline = allowRetry ? monoDeadline(limitSec) : 0n;
  const maxTries = Math.max(MAX_RENAME_TRIES, Math.ceil((limitSec * 1000) / Math.max(1, delayMs)) + 1);
  for (let tries = 0; ; tries++) {
    try {
      op();
      return 'ok';
    } catch (err) {
      const code = /** @type {any} */ (err).code || 'error';
      if (!allowRetry || !blocked.has(code)) return code;
      if (process.hrtime.bigint() >= deadline || tries >= maxTries) return onExhaust(code);
      sleepSync(delayMs);
    }
  }
}

/** The seconds a rename, link or unlink that another program blocks is tried again, where no `rename_time_limit` is given. */
const DEFAULT_RENAME_TIME_LIMIT = 10;

/**
 * Remove a file that no port holds (a lock file) with the bounded retry of `FsPort.unlink`: on Windows a file another
 * program holds for a moment is tried again. Returns 'ok' or the code of the failure. `unlinkOnce` and `windows` are
 * named by a test alone, to inject a fault or to prove the branch of a platform it does not run on.
 * @param {string} abs @param {{ limitSec?: number, unlinkOnce?: (abs: string) => void, windows?: boolean }} [opts]
 */
export function unlinkRetryingBlocked(abs, { limitSec = DEFAULT_RENAME_TIME_LIMIT, unlinkOnce = unlinkSync, windows = WINDOWS } = {}) {
  return retryBlocked(() => unlinkOnce(abs), windows ? WIN_BLOCKED : POSIX_BLOCKED, limitSec, 25, windows, (code) => code);
}

/** A path encoded flat in `aside/`, matching consent.mjs. */
const flatStorePath = (/** @type {string} */ p) => p.replace(/%/g, '%25').replace(/\//g, '%2F');
/** The codes of a file that cannot be made for want of permission: a folder or a volume that is read-only. */
const DENIED = new Set(['EACCES', 'EPERM', 'EROFS']);
/** The codes of a volume that makes no hard link on the initial volume probe (EPERM/EACCES stay excluded once probe passes: X223). */
const NO_LINKS_PROBE = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EMLINK', 'EXDEV', 'EACCES']);
/** Closed list of error codes meaning "this volume/handle does not support fsync" (X211). */
const UNSUPPORTED_FSYNC = new Set(['EINVAL', 'ENOTSUP', 'EOPNOTSUPP', 'EBADF']);

/** The sentence of a volume that keeps no links (addendum of 3 December, item 3). */
const NO_LINKS_SENTENCE = 'this volume makes no hard links: move the folder to a disk that keeps links';

/** Flush a file descriptor, ignoring only the closed list of unsupported-volume error codes. @param {number} fd */
export function fsyncFdSafe(fd) {
  try { fsyncSync(fd); } catch (err) {
    if (!UNSUPPORTED_FSYNC.has(/** @type {any} */ (err).code)) throw err;
  }
}

/** Flush a parent directory on non-Windows systems. @param {string} dir */
function fsyncDirSafe(dir) {
  if (WINDOWS) return;
  let dfd;
  try {
    dfd = openSync(dir, C.O_RDONLY | NOFOLLOW);
    fsyncFdSafe(dfd);
  } catch (err) {
    if (!UNSUPPORTED_FSYNC.has(/** @type {any} */ (err).code)) throw err;
  } finally {
    if (dfd !== undefined) closeSync(dfd);
  }
}

/**
 * Single flushed & verified atomic write primitive (X215): creates a temp file in the destination directory, writes
 * all bytes, fsyncs before close, optionally re-reads on a fresh descriptor to verify SHA-256, renames into place
 * (refusing EXDEV with no copy), and fsyncs the parent directory.
 * @param {string} absPath @param {Uint8Array | string} data @param {{ verify?: boolean, mode?: number }} [opts]
 */
export function writeAtomicVerified(absPath, data, { verify = false, mode = 0o666 } = {}) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
  const expectedSha = createHash('sha256').update(bytes).digest('hex');
  const dir = dirname(absPath);
  const tmp = join(dir, `.base-tmp.${process.pid}.${randomBytes(6).toString('hex')}`);
  let placed = false;
  try {
    const fd = openSync(tmp, C.O_WRONLY | C.O_CREAT | C.O_EXCL | NOFOLLOW, mode);
    try { writeAll(fd, bytes); fsyncFdSafe(fd); } finally { closeSync(fd); }
    if (verify) {
      const readBack = readNoFollow(tmp);
      if (!Buffer.isBuffer(readBack) || createHash('sha256').update(readBack).digest('hex') !== expectedSha) {
        throw Object.assign(new Error(`read-back verification failed for ${absPath}`), { code: 'EIO' });
      }
    }
    renameSync(tmp, absPath);
    placed = true;
    fsyncDirSafe(dir);
    return { ok: true, sha256: expectedSha };
  } finally {
    if (!placed) unlinkSafe(tmp);
  }
}

/** Safe single-call unlink helper routed through fsport (X215). @param {string} abs */
export function unlinkSafe(abs) {
  try { unlinkSync(abs); return true; } catch { return false; }
}

/** Safe single-call rmdir helper routed through fsport (X215). @param {string} abs */
export function rmdirSafe(abs) {
  try { rmdirSync(abs); return true; } catch { return false; }
}

/** Safe single-call mkdir helper routed through fsport (X215). @param {string} abs */
export function mkdirSafe(abs) {
  try { mkdirSync(abs); return 'ok'; } catch (err) { return /** @type {any} */ (err).code || 'error'; }
}

/** Exclusive file creation helper routed through fsport (X215, X212). @param {string} abs @param {Uint8Array | string} data */
export function createExclSafe(abs, data) {
  let fd;
  try {
    fd = openSync(abs, C.O_WRONLY | C.O_CREAT | C.O_EXCL | NOFOLLOW, 0o600);
  } catch (err) {
    return /** @type {any} */ (err).code || 'error';
  }
  let ok = false;
  try {
    if (data && data.length > 0) writeAll(fd, Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8'));
    ok = true;
    return 'ok';
  } catch (err) {
    return /** @type {any} */ (err).code || 'error';
  } finally {
    closeSync(fd);
    if (!ok) unlinkSafe(abs);
  }
}

/** Rename helper routed through fsport (X215, X212). @param {string} from @param {string} to */
export function renameSafe(from, to) {
  try { renameSync(from, to); return 'ok'; } catch (err) { return /** @type {any} */ (err).code || 'error'; }
}

/** Unlink `abs` only if its `(dev:ino)` and optional SHA-256 still match. @param {string} abs @param {string | null} expectedId @param {string | null} [expectedSha] */
function unlinkIfIdentitySafe(abs, expectedId, expectedSha = null) {
  try {
    const st = lstatSync(abs, { bigint: true });
    const id = fileId(st);
    if (expectedId && otherId(id, expectedId)) return 'mismatch';
    // A volume that numbers no file proves nothing by the number: only the digest can prove the file is the one made.
    if (expectedId && !sameId(id, expectedId) && !expectedSha) return 'mismatch';
    if (expectedSha) {
      const b = readNoFollow(abs);
      if (!Buffer.isBuffer(b) || createHash('sha256').update(b).digest('hex') !== expectedSha) return 'mismatch';
    }
    unlinkSync(abs);
    return 'ok';
  } catch (err) {
    return /** @type {any} */ (err).code || 'error';
  }
}

/** Write bytes into an already-held file (e.g. git `index.lock`), flush descriptor, and close (X212, X215). @param {string} abs @param {Uint8Array} bytes */
export function writeHeldFileSynced(abs, bytes) {
  // Windows/libuv rejects O_TRUNC without O_CREAT with EINVAL; open O_WRONLY and truncate via ftruncateSync.
  const fd = openSync(abs, C.O_WRONLY | NOFOLLOW, 0o600);
  try {
    ftruncateSync(fd, 0);
    writeAll(fd, bytes);
    fsyncFdSafe(fd);
  } finally {
    closeSync(fd);
  }
}

/** Flush parent directory of `abs` routed through fsport (X212, X215). @param {string} abs */
export function fsyncParentSafe(abs) {
  fsyncDirSafe(dirname(abs));
}

/** Whether `p` lies at or below `root`, both real paths. */
function under(p, root) {
  const r = relative(root, p);
  return r === '' || (!r.startsWith('..') && !isAbsolute(r));
}

export class DiskPort {
  /**
   * @param {string} root the real path of the root
   * @param {{ sideRoot?: string, lockTimeLimit?: number, renameTimeLimit?: number, onCall?: ((n: number, what: string, p: string) => void) | null,
   *   record?: ((rec: object) => boolean | void) | null, gitignore?: boolean, windows?: boolean, nameMax?: number | null, pathMax?: number | null }} opts
   *   `sideRoot` is the folder the side store must lie in (the root, or the git directory); `gitignore` writes
   *   `.gitignore` holding `*` in a side store it makes (the plain binding).
   */
  constructor(root, opts = {}) {
    // Real paths: every containment test compares real paths, and a root given through a link (/tmp on macOS) is
    // never taken for a place outside itself.
    const windows = opts.windows ?? WINDOWS;
    this.root = realOr(root);
    this.sideRoot = realOr(opts.sideRoot ?? root);
    this.lockTimeLimit = opts.lockTimeLimit ?? 10;
    this.renameTimeLimit = opts.renameTimeLimit ?? DEFAULT_RENAME_TIME_LIMIT;
    this.onCall = opts.onCall ?? null;
    this.recordUser = opts.record ?? null;
    this.gitignore = opts.gitignore ?? true;
    this._windows = windows;
    this._blocked = windows ? WIN_BLOCKED : POSIX_BLOCKED;
    this.nameMax = opts.nameMax ?? detectNameMax(this.root);
    this.pathMax = resolvePathMax(this.root, windows, opts.pathMax);
    this.calls = 0;
    this.syncs = 0;
    this.remarks = new Set();
  }

  abs(p) {
    if (isAbsolute(p)) return p;
    return p === '.' ? this.root : join(this.root, ...p.split('/'));
  }

  _call(what, p) {
    this.calls++;
    if (this.onCall) this.onCall(this.calls, what, p);
  }

  exists(p) {
    this._call('lstat', p);
    try {
      lstatSync(this.abs(p));
      return true;
    } catch {
      return false;
    }
  }

  /** A file another program holds for a moment (Windows answers a sharing violation) is read again, for `rename_time_limit` at most. */
  read(p) {
    this._call('read', p);
    return readNoFollow(this.abs(p), { retries: this._windows ? Math.min(MAX_RENAME_TRIES, Math.ceil(this.renameTimeLimit * 40)) : 0 });
  }

  /**
   * The temporary files of the side store that a stopped call left: an intent, and in the plain binding an object or
   * a lock, before its rename. A call writes and renames such a file within its time limits, so one older than
   * `LEFT_TEMP_AFTER_LIMITS` of them, an hour at least, belongs to no call that still runs.
   * @param {string} S @param {boolean} plain @returns {string[]}
   */
  leftTemps(S, plain) {
    this._call('readdir', `${S} temporary files`);
    const olderThan = Date.now() - Math.max(LEFT_TEMP_MIN_MS, LEFT_TEMP_AFTER_LIMITS * (this.lockTimeLimit + this.renameTimeLimit) * 1000);
    const places = [[`${S}/pending`, (/** @type {string} */ n) => n.endsWith('.tmp')]];
    if (plain) places.push([`${S}/objects`, (n) => n.startsWith('tmp.')], [S, (n) => n.startsWith('kept.lock.tmp.')]);
    const out = [];
    for (const [dir, isTemp] of /** @type {Array<[string, (n: string) => boolean]>} */ (places)) {
      let names;
      try { names = readdirSync(this.abs(dir)); } catch { continue; }
      for (const n of names.filter(isTemp).sort(cmpBytes)) {
        try {
          const st = lstatSync(this.abs(`${dir}/${n}`));
          if (st.isFile() && st.mtimeMs < olderThan) out.push(`${dir}/${n}`);
        } catch { /* gone meanwhile: its call renamed or removed it */ }
      }
    }
    return out;
  }

  readdir(d) {
    this._call('readdir', d);
    try {
      return readdirSync(this.abs(d)).sort(cmpBytes);
    } catch {
      return null;
    }
  }

  write(p, bytes, modeFrom = null) {
    this._call('write', p);
    const abs = this.abs(p);
    let mode = null;
    if (!WINDOWS && modeFrom) {
      try {
        const st = lstatSync(this.abs(modeFrom));
        if (st.isFile()) mode = st.mode & 0o777;
      } catch {
        // Target absent or unreadable: keep default creation mode.
      }
    }
    let fd;
    try {
      fd = openSync(abs, C.O_WRONLY | C.O_CREAT | C.O_TRUNC | NOFOLLOW, 0o666);
    } catch (err) {
      return /** @type {any} */ (err).code || 'error';
    }
    let ok = false;
    try {
      writeAll(fd, bytes);
      if (mode !== null) fchmodSync(fd, mode);
      ok = true;
      return 'ok';
    } catch (err) {
      return /** @type {any} */ (err).code || 'error';
    } finally {
      closeSync(fd);
      if (!ok) unlinkSafe(abs);
    }
  }

  /**
   * Bytes added at the end of a file, made where absent, in one write of the file opened for appending. The answer is
   * the identity of the file written (`identity`), so the caller can tell that the name still opens it.
   */
  append(p, bytes) {
    this._call('append', p);
    const fd = openSync(this.abs(p), C.O_WRONLY | C.O_CREAT | C.O_APPEND | NOFOLLOW, 0o666);
    try {
      writeAll(fd, bytes);
      return fileId(fstatSync(fd, { bigint: true }));
    } finally {
      closeSync(fd);
    }
  }

  /** The identity of the file a name opens (volume and file number), or null where there is none. */
  identity(p) {
    this._call('lstat', p);
    try {
      return fileId(lstatSync(this.abs(p), { bigint: true }));
    } catch {
      return null;
    }
  }

  /** Whether two names open one file on this volume: one target under two spellings. */
  sameEntry(p, q) {
    this._call('lstat', `${p} ${q}`);
    return sameEntry(this.abs(p), this.abs(q));
  }

  createExcl(p, bytes) {
    this._call('create', p);
    const abs = this.abs(p);
    let fd;
    try {
      fd = openSync(abs, C.O_WRONLY | C.O_CREAT | C.O_EXCL | NOFOLLOW, 0o666);
    } catch (err) {
      if (err.code === 'EEXIST') return 'EEXIST';
      throw err;
    }
    let ok = false;
    try {
      writeAll(fd, bytes);
      ok = true;
    } finally {
      closeSync(fd);
      if (!ok) unlinkSafe(abs);
    }
    return 'ok';
  }

  rename(a, b) {
    this._call('rename', `${a} -> ${b}`);
    try {
      renameSync(this.abs(a), this.abs(b));
      return 'ok';
    } catch (err) {
      return err.code || 'error';
    }
  }

  /** A rename that another program blocks is retried for `rename_time_limit` seconds on a monotonic clock, then answered `blocked`. */
  renameWait(a, b) {
    this._call('rename', `${a} -> ${b}`);
    const from = this.abs(a);
    const to = this.abs(b);
    return retryBlocked(() => renameSync(from, to), this._blocked, this.renameTimeLimit, 50, true, () => 'blocked');
  }

  /**
   * Hard-link `a` to `b`: on SMB/NFS re-reads `(dev:ino)` after `EEXIST` to detect a lost-reply retransmit;
   * on Windows retries transient antivirus/delete-pending sharing locks boundedly with a monotonic clock.
   */
  link(a, b) {
    this._call('link', `${a} -> ${b}`);
    const absA = this.abs(a);
    const absB = this.abs(b);
    const r = retryBlocked(() => linkSync(absA, absB), this._blocked, this.renameTimeLimit, 25, this._windows, (code) => code);
    if (r === 'EEXIST') return sameEntry(absA, absB) ? 'ok' : 'EEXIST';
    return r;
  }

  /** Remove `p`; on Windows retries delete-pending / held-handle locks boundedly before returning the cause. */
  unlink(p) {
    this._call('unlink', p);
    const abs = this.abs(p);
    return retryBlocked(() => unlinkSync(abs), this._blocked, this.renameTimeLimit, 25, this._windows, (code) => (code === 'EBUSY' ? 'blocked' : code));
  }

  /** Unlink `p` only if its `(dev:ino)` identity and optional SHA-256 still match. @param {string} p @param {string | null} expectedId @param {string | null} [expectedSha] */
  unlinkIfIdentity(p, expectedId, expectedSha = null) {
    this._call('unlink', p);
    const abs = this.abs(p);
    let answer = 'ok';
    const blocked = retryBlocked(() => {
      answer = unlinkIfIdentitySafe(abs, expectedId, expectedSha);
      if (this._blocked.has(answer)) throw Object.assign(new Error(answer), { code: answer });
    }, this._blocked, this.renameTimeLimit, 25, this._windows, (code) => code);
    return blocked === 'ok' ? answer : blocked;
  }

  mkdir(d) {
    this._call('mkdir', d);
    try {
      mkdirSync(this.abs(d));
      return 'ok';
    } catch (err) {
      if (err.code === 'EEXIST') return 'EEXIST';
      return /** @type {any} */ (err).code || 'error';
    }
  }

  fsync(p) {
    this._call('fsync', p);
    return this._sync(this.abs(p));
  }

  _sync(abs) {
    let st;
    try {
      st = lstatSync(abs);
    } catch (err) {
      return /** @type {any} */ (err).code === 'ENOENT' ? 'ok' : (/** @type {any} */ (err).code || 'error');
    }
    if (st.isSymbolicLink()) return 'ELOOP';
    // The runtime flushes no folder on Windows: a limit of the platform, stated once, never a remark
    // on every keep. For regular files, Win32 FlushFileBuffers requires write access (O_RDWR).
    if (st.isDirectory() && this._windows) return 'ok';
    let fd;
    try {
      fd = openSync(abs, (this._windows ? C.O_RDWR : C.O_RDONLY) | NOFOLLOW);
    } catch (err) {
      const code = /** @type {any} */ (err).code || 'error';
      if (UNSUPPORTED_FSYNC.has(code) || code === 'EACCES') {
        this.remarks.add('kept state not verified: sync');
        return 'unsupported';
      }
      return code;
    }
    try {
      fsyncSync(fd);
      this.syncs++;
      return 'ok';
    } catch (err) {
      const code = /** @type {any} */ (err).code || 'error';
      if (UNSUPPORTED_FSYNC.has(code)) {
        this.remarks.add('kept state not verified: sync');
        return 'unsupported';
      }
      return code;
    } finally {
      closeSync(fd);
    }
  }

  syncParents(paths) {
    this._call('fsync', 'parents');
    let firstErr = 'ok';
    for (const d of new Set(paths.map((p) => dirname(this.abs(p))))) {
      const r = this._sync(d);
      if (r !== 'ok' && r !== 'unsupported' && firstErr === 'ok') firstErr = r;
    }
    return firstErr;
  }

  /**
   * The safety test of the side store (CONCEPTION 4.2): it and each folder of it is a real folder inside the real
   * path of `sideRoot`, no link, and none writable by anyone who cannot write the root folder. Returns the first
   * component that fails, or null. Where the runtime gives no mode bits (Windows), nothing is refused and the remark
   * `kept state not verified` is made.
   */
  unsafeSide(S) {
    this._call('safety', S);
    return unsafeEntries(this.abs(S), this.sideRoot, this.root, this.remarks);
  }

  /**
   * The volume test, once before any write: the side store and the folder are on one volume, and that volume makes
   * hard links. A probe file is made and linked in the side store and both are removed; a side store this test had
   * to make is removed again when the volume is refused. Where the side store, or a file in it, cannot be made for
   * want of permission, the answer is READ_ONLY: nothing was written, and the caller names whom to send the proposal.
   * A side store that is no folder (a file where it goes) cannot be written in: the answer names its path,
   * `{ notWritten }`, and nothing was written.
   */
  probeLinks(S) {
    this._call('probe', S);
    const side = this.abs(S);
    let made = false;
    try {
      if (!lstatSync(side).isDirectory()) return { notWritten: side };
    } catch {
      try {
        mkdirSync(side);
      } catch (err) {
        if (DENIED.has(/** @type {any} */ (err).code)) return READ_ONLY;
        return { notWritten: side, code: /** @type {any} */ (err).code || 'error' };
      }
      made = true;
    }
    try {
      if (!sameVolume(statSync(side, { bigint: true }), statSync(this.root, { bigint: true }))) return 'the side store lies on another volume than the folder';
      return this._probeIn(side);
    } finally {
      if (made && this._refusedVolume(side)) rmdirSafe(side);
    }
  }

  /** A probe file made in the side store, linked and removed: null where the volume makes hard links, else why not. */
  _probeIn(side) {
    const probe = join(side, `link-probe.${process.pid}.${randomBytes(6).toString('hex')}`);
    try {
      writeFileSync(probe, '', { flag: 'wx' });
    } catch (err) {
      if (DENIED.has(/** @type {any} */ (err).code)) return READ_ONLY;
      return { notWritten: probe, code: /** @type {any} */ (err).code || 'error' };
    }
    try {
      linkSync(probe, `${probe}.l`);
      unlinkSync(`${probe}.l`);
      return null;
    } catch (err) {
      const code = /** @type {any} */ (err).code;
      if (NO_LINKS_PROBE.has(code)) return NO_LINKS_SENTENCE;
      return { notWritten: probe, code: code || 'error' };
    } finally {
      unlinkSafe(probe);
    }
  }

  _refusedVolume(side) {
    try {
      return readdirSync(side).length === 0;
    } catch {
      return false;
    }
  }

  ensureSide(S) {
    this._call('mkdir', S);
    const side = this.abs(S);
    // The closed list of the side store (I.3.8): `objects/` and `.gitignore` in the plain binding alone.
    const plainOnly = this.gitignore ? [join(side, 'objects')] : [];
    for (const d of [side, ...plainOnly, join(side, 'pending'), join(side, 'aside'), join(side, 'undone'), join(side, 'undone', 'objects')]) {
      try {
        mkdirSync(d);
      } catch (err) {
        if (/** @type {any} */ (err).code !== 'EEXIST') return /** @type {any} */ (err).code || 'error';
      }
    }
    if (this.gitignore) {
      try {
        writeFileSync(join(side, '.gitignore'), '*\n', { flag: 'wx' });
      } catch (err) {
        if (/** @type {any} */ (err).code !== 'EEXIST') return /** @type {any} */ (err).code || 'error';
      }
    }
    return 'ok';
  }

  /**
   * First store or target path that exceeds the volume's filename byte limit (255, or 143 on eCryptfs) or full path
   * limit (259 on Windows without `\\?\`), accounting for the 64-hex witness in `aside/` and `pending/`.
   * @param {string} S @param {string} tag @param {string} who @param {string[]} names
   */
  pathTooLong(S, tag, who, names) {
    const side = this.abs(S);
    const pendingName = `${tag}.${who}.tmp`;
    if (Buffer.byteLength(pendingName) > this.nameMax) return `${S}/pending/${pendingName}`;
    if (this.pathMax !== null) {
      if (join(side, 'pending', pendingName).length > this.pathMax) return `${S}/pending/${pendingName}`;
      if (join(side, 'objects', '0'.repeat(64)).length > this.pathMax) return `${S}/objects`;
      if (join(side, 'undone', 'objects', '0'.repeat(64)).length > this.pathMax) return `${S}/undone/objects`;
    }
    for (const p of names) {
      const aside = `${tag}.${who}x.o.${flatStorePath(p)}`;
      if (Buffer.byteLength(aside) > this.nameMax || p.split('/').some((seg) => Buffer.byteLength(seg) > this.nameMax)) return p;
      if (this.pathMax !== null && (join(side, 'aside', aside).length > this.pathMax || this.abs(p).length > this.pathMax)) return p;
    }
    return null;
  }

  /** The first component of the target's folders, from the root down, that is a link, junction, mount point, or no folder; or null. */
  unsafePath(p) {
    this._call('path test', p);
    return unsafeComponentOnPath(this.root, p, { checkLast: false });
  }

  missingDirs(p) {
    const out = [];
    const segs = p.split('/');
    for (let i = segs.length - 1; i > 0; i--) {
      const d = segs.slice(0, i).join('/');
      try {
        lstatSync(this.abs(d));
        break;
      } catch {
        out.unshift(d);
      }
    }
    return out;
  }

  /** The real path of a placed file, where it lies outside the root's real path; else null. */
  realOutside(p) {
    this._call('realpath', p);
    let real;
    try {
      real = realPath(this.abs(p));
    } catch {
      return null;
    }
    return under(real, this.root) ? null : real;
  }

  /**
   * Remove a file placed outside the root only when proven to share inode and bytes with `tmp`.
   * @param {string} outside @param {string} tmp @param {Buffer} expectedBytes
   */
  removeOutsideIfSame(outside, tmp, expectedBytes) {
    this._call('unlinkOutside', outside);
    try {
      const stTmp = lstatSync(this.abs(tmp), { bigint: true });
      const stOut = lstatSync(outside, { bigint: true });
      if (!stTmp.isFile() || !stOut.isFile() || !sameFile(stTmp, stOut)) return false;
      const got = readNoFollow(outside);
      if (!Buffer.isBuffer(got) || Buffer.compare(got, expectedBytes) !== 0) return false;
      const stAgain = lstatSync(outside, { bigint: true });
      if (!stAgain.isFile() || !sameFile(stTmp, stAgain)) return false;
      const parent = dirname(outside);
      if (realPath(parent) !== parent) return false;
      unlinkSync(outside);
      return true;
    } catch {
      return false;
    }
  }

  /** The wait for a lock that stands: true while `lock_time_limit` seconds have not passed on a monotonic clock. */
  wait(L) {
    if (L.lockDeadline === undefined) L.lockDeadline = monoDeadline(this.lockTimeLimit);
    if (process.hrtime.bigint() >= L.lockDeadline) return false;
    sleepSync(50);
    return true;
  }

  /** One call of git, counted as one act of the port. */
  git(what, fn) {
    this._call('git', what);
    return fn();
  }

  /**
   * The line of the user record, after the agreement. A record that cannot be written leaves the agreement as it
   * stands: the call carries the remark `kept state not verified: user record`, and the root is met again as a first
   * meeting. A record written whose folder could not be synced (the writer returns false) carries the remark
   * `kept state not verified: sync` (I.5.8 (iv)): the line stands.
   */
  record(rec) {
    this._call('record', 'met.jsonl');
    if (!this.recordUser) return true;
    try {
      if (this.recordUser(rec) === false) this.remarks.add('kept state not verified: sync');
      return true;
    } catch {
      this.remarks.add('kept state not verified: user record');
      return false;
    }
  }
}

/** A file opened without O_NOFOLLOW on a volume that gives no file index: nothing proves it is the file tested. */
class FileIdentityUnprovenError extends Error {
  /** @param {string} abs */
  constructor(abs) {
    super(`no file index on this volume, so the file opened cannot be proven to be the file tested: ${abs}`);
    this.code = 'ENOFILEID';
    this.path = abs;
  }
}

/**
 * Open a regular file without following a link, verifying `fstat` and Windows bigint `dev`/`ino` identity, then pass
 * the open descriptor to `onFd`. Returns `null` when absent, `NOT_REGULAR` for any non-regular entry. Without
 * O_NOFOLLOW, a volume that gives no file index throws `FileIdentityUnprovenError`: the read is refused.
 * @template T
 * `noFollowFlag` is the platform's O_NOFOLLOW, 0 where it has none, and `statusOf` the status a stat is read as; a
 * caller names them only to prove the branch of a platform or a volume it does not run on.
 * @param {string} abs
 * @param {{ retries?: number, retryDelayMs?: number, maxBytes?: number, noFollowFlag?: number, statusOf?: (st: import('node:fs').BigIntStats) => import('./file-identity.mjs').FileStatus }} opts
 * @param {(fd: number, st: import('node:fs').BigIntStats) => T} onFd
 * @returns {T | null | typeof NOT_REGULAR}
 */
function openRegularNoFollow(abs, { retries = 0, retryDelayMs = 25, maxBytes = Infinity, noFollowFlag = NOFOLLOW, statusOf = (st) => st }, onFd) {
  for (let attempt = 0; ; attempt++) {
    let lst = null;
    if (noFollowFlag === 0) {
      try {
        lst = lstatSync(abs, { bigint: true });
      } catch (err) {
        const code = /** @type {any} */ (err)?.code;
        if (code === 'ENOENT' || code === 'ENOTDIR') return null;
        if (attempt < retries && BLOCKED.has(code)) { sleepSync(retryDelayMs); continue; }
        throw err;
      }
      if (lst.isSymbolicLink() || !lst.isFile()) return NOT_REGULAR;
    }
    let fd;
    try {
      fd = openSync(abs, C.O_RDONLY | noFollowFlag | NONBLOCK);
    } catch (err) {
      const code = /** @type {any} */ (err)?.code;
      if (code === 'ENOENT' || code === 'ENOTDIR') return null;
      if (code === 'ELOOP' || code === 'EISDIR' || code === 'ENXIO') return NOT_REGULAR;
      if (attempt < retries && BLOCKED.has(code)) { sleepSync(retryDelayMs); continue; }
      throw err;
    }
    try {
      const st = fstatSync(fd, { bigint: true });
      if (!st.isFile()) return NOT_REGULAR;
      if (lst !== null) {
        const tested = statusOf(lst);
        const opened = statusOf(st);
        if (!numbersFile(tested) || !numbersFile(opened)) throw new FileIdentityUnprovenError(abs);
        if (!sameFile(tested, opened)) return NOT_REGULAR;
      }
      if (Number(st.size) > maxBytes) {
        const err = /** @type {any} */ (new Error(`too large for this reader: ${st.size} bytes`));
        err.code = 'EFBIG';
        err.size = Number(st.size);
        throw err;
      }
      return onFd(fd, st);
    } finally {
      closeSync(fd);
    }
  }
}

/**
 * The bytes of a regular file opened without following a link: null where there is no entry, NOT_REGULAR for any
 * other entry (a link, a folder, a FIFO). Where the OS lacks O_NOFOLLOW (Windows), verifies bigint `dev`/`ino`
 * identity between pre-open lstat and post-open fstat. Optional bounded retries on sharing violations and byte cap.
 * @param {string} abs
 * @param {{ retries?: number, retryDelayMs?: number, maxBytes?: number, noFollowFlag?: number, statusOf?: (st: import('node:fs').BigIntStats) => import('./file-identity.mjs').FileStatus }} [opts]
 */
/** Stream a regular file in 64 KiB chunks under O_NOFOLLOW, throwing EFBIG above `maxBytes`. */
function streamRegularNoFollow(
  /** @type {string} */ abs,
  /** @type {{ retries?: number, retryDelayMs?: number, maxBytes?: number }} */ opts,
  /** @type {(chunk: Buffer) => void} */ onChunk,
) {
  const maxBytes = opts.maxBytes ?? Infinity;
  return openRegularNoFollow(abs, opts, (fd) => {
    const buf = Buffer.alloc(1 << 16);
    let total = 0;
    for (;;) {
      const n = readSync(fd, buf, 0, buf.length, null);
      if (n === 0) break;
      total += n;
      if (total > maxBytes) {
        const err = /** @type {Error & { code?: string, size?: number }} */ (new Error(`too large for this reader: ${total} bytes`));
        err.code = 'EFBIG';
        err.size = total;
        throw err;
      }
      onChunk(buf.subarray(0, n));
    }
    return total;
  });
}

export function readNoFollow(abs, opts = {}) {
  /** @type {Buffer[]} */
  const chunks = [];
  const res = streamRegularNoFollow(abs, opts, (chunk) => { chunks.push(Buffer.from(chunk)); });
  return typeof res === 'number' ? Buffer.concat(chunks) : res;
}

/**
 * Stream the SHA-256 digest and byte size of a regular file in 64 KiB chunks under O_NOFOLLOW without holding the
 * file contents in memory. Returns `{ sha256, size }`, `null` when absent, or `NOT_REGULAR` for other entries.
 * @param {string} abs
 * @param {{ retries?: number, retryDelayMs?: number, maxBytes?: number }} [opts]
 * @returns {{ sha256: string, size: number } | null | typeof NOT_REGULAR}
 */
export function hashNoFollow(abs, opts = {}) {
  const hash = createHash('sha256');
  const res = streamRegularNoFollow(abs, opts, (chunk) => { hash.update(chunk); });
  return typeof res === 'number' ? { sha256: hash.digest('hex'), size: res } : res;
}

/**
 * Read a regular file through `readNoFollow`, throwing a standard fs error (`ENOENT` / `ELOOP`) when absent or not
 * regular. Used by product callers in place of raw `readFileSync` so no read follows a symlink.
 * @param {string} abs
 * @returns {Buffer}
 */
export function readRegularBytes(abs) {
  const bytes = readNoFollow(abs);
  if (bytes === null) {
    const err = /** @type {any} */ (new Error(`ENOENT: no such file: ${abs}`));
    err.code = 'ENOENT';
    throw err;
  }
  if (bytes === NOT_REGULAR) {
    const err = /** @type {any} */ (new Error(`ELOOP: not a regular file: ${abs}`));
    err.code = 'ELOOP';
    throw err;
  }
  return bytes;
}

/**
 * Whether a rename that answered an error was made all the same, as a volume that answers after it acted can do: the
 * temporary file is gone and the target holds the bytes written to it.
 * @param {string} tmp @param {string} target @param {Buffer} bytes
 */
function renameLanded(tmp, target, bytes) {
  try {
    if (lstatSync(tmp, { throwIfNoEntry: false }) !== undefined) return false;
    const now = readNoFollow(target);
    return Buffer.isBuffer(now) && now.equals(bytes);
  } catch {
    return false;
  }
}

/**
 * Rename a temporary file that holds `bytes` onto its target. A rename that answers an error and was made all the same
 * is made, never refused; any other error is thrown.
 * @param {string} tmp @param {string} target @param {Buffer} bytes @param {(from: string, to: string) => void} [rename]
 */
export function renameMade(tmp, target, bytes, rename = renameSync) {
  try {
    rename(tmp, target);
  } catch (err) {
    if (!renameLanded(tmp, target, bytes)) throw err;
  }
}

/**
 * Read a regular UTF-8 file through `readNoFollow`, throwing when absent or not regular.
 * @param {string} abs
 * @returns {string}
 */
export function readRegularUtf8(abs) {
  return readRegularBytes(abs).toString('utf8');
}

/**
 * Whether two absolute names open one file: the probe of one target for two spellings, made on the disk and never
 * assumed from the platform.
 * @param {string} a @param {string} b
 */
export function sameEntry(a, b) {
  try {
    const sa = lstatSync(a, { bigint: true });
    const sb = lstatSync(b, { bigint: true });
    return sameFile(sa, sb);
  } catch {
    return false;
  }
}

/** @param {string} p */
function realOr(p) {
  try {
    return realPath(p);
  } catch {
    return p;
  }
}

/** @param {number} fd @param {Uint8Array | Buffer} bytes */
function writeAll(fd, bytes) {
  const b = Buffer.from(bytes);
  let off = 0;
  while (off < b.length) off += writeSync(fd, b, off, b.length - off);
}

/**
 * The first entry of the side store that is unsafe, as a path relative to the root where it lies in it; or null.
 * A side store that does not exist yet is safe: it is made with the permission bits of the root folder.
 * @param {string} side @param {string} sideRoot @param {string} root @param {string[] | null} [remarks]
 */
export function unsafeEntries(side, sideRoot, root, remarks) {
  let rootSt;
  try {
    rootSt = statSync(root);
  } catch {
    return root;
  }
  let realSideRoot;
  try {
    realSideRoot = realPath(sideRoot);
  } catch {
    return sideRoot;
  }
  const shown = (abs) => (under(abs, root) ? relative(root, abs).split(sep).join('/') : abs);
  const entries = [side, join(side, 'objects'), join(side, 'pending'), join(side, 'aside'), join(side, 'undone'), join(side, 'undone', 'objects'), join(side, 'kept')];
  for (const e of entries) {
    let st;
    try {
      st = lstatSync(e);
    } catch {
      continue;
    }
    if (st.isSymbolicLink()) return shown(e);
    if (!st.isDirectory() && !st.isFile()) return shown(e);
    let real;
    try {
      real = realPath(e);
    } catch {
      return shown(e);
    }
    if (!under(real, realSideRoot)) return shown(e);
    if (WINDOWS) {
      remarks.add('kept state not verified');
      continue;
    }
    if (writableByOthers(st, rootSt)) return shown(e);
  }
  return null;
}

/** Whether an lstat entry matches the allowed type for a path component (folders above; file or folder at leaf). */
function isEntryKindSafe(st, isLast) {
  if (st.isSymbolicLink()) return false;
  return isLast ? (st.isFile() || st.isDirectory()) : st.isDirectory();
}

/** Whether `cur` stays inside `realRoot` when resolved natively, failing closed on error. */
function staysUnderRealRoot(cur, realRoot, realpath) {
  try { return under(realpath(cur), realRoot); } catch { return false; }
}

/**
 * The first existing component of `p` under `root` that is a symlink, junction, cross-device mount point, escape past
 * `realPath(root)`, or wrong entry type; or null when every existing component is safe. Fails closed if
 * `root` itself cannot be stat'd or resolved.
 * @param {string} root @param {string} p @param {{ checkLast?: boolean, lstat?: typeof lstatSync, realpath?: typeof realPath }} [opts]
 */
export function unsafeComponentOnPath(root, p, { checkLast = false, lstat = lstatSync, realpath = realPath } = {}) {
  const segs = p.split('/');
  const limit = checkLast ? segs.length : segs.length - 1;
  if (limit <= 0) return null;
  let rootSt;
  let realRoot;
  try {
    rootSt = lstat(root, { bigint: true });
    realRoot = realpath(root);
  } catch {
    return segs[0];
  }
  let cur = root;
  for (let i = 0; i < limit; i++) {
    cur = join(cur, segs[i]);
    let st;
    try { st = lstat(cur, { bigint: true }); } catch { return null; }
    const last = i === segs.length - 1;
    if (!isEntryKindSafe(st, last) || !sameVolume(st, rootSt) || !staysUnderRealRoot(cur, realRoot, realpath)) {
      return segs.slice(0, i + 1).join('/');
    }
  }
  return null;
}

/** Read a regular file as Buffer without following links, or null when absent or unreadable. @param {string} abs */
export function readOrNull(abs) {
  try { return readRegularBytes(abs); } catch { return null; }
}

/** Whether someone who cannot write the root folder can write this entry: its owner, its group, or everyone. @param {any} st @param {any} rootSt */
function writableByOthers(st, rootSt) {
  const me = typeof process.getuid === 'function' ? process.getuid() : null;
  if (st.uid !== rootSt.uid && st.uid !== me && st.uid !== 0) return true;
  if ((st.mode & 0o002) && !(rootSt.mode & 0o002)) return true;
  if ((st.mode & 0o020) && !((rootSt.mode & 0o020) && rootSt.gid === st.gid)) return true;
  return false;
}
