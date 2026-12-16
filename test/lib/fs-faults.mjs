// Faults in the calls of the file system that the program makes in this process, through the live bindings of
// `node:fs` (every module imports its calls by name, and `syncBuiltinESMExports` hands each one the wrapped call).
// Only the calls on a path under one of the folders of a case count, with the calls on a descriptor opened there: the
// rest of the program (the state read, the tool's private copy) runs as it is. One pass counts the calls of an act;
// each fault point then plays the act again on a fresh copy with one fault at one call:
//   stop   the process ends before call k: k and every later call of the case fail, so nothing more reaches the disk
//   torn   the process ends during write k: half its bytes reach the file, then as `stop`
//   fail   call k fails (EIO) without being made; the calls after it are made
//   after  call k is made, then fails (EIO): the act happened and the program is told it did not
//   full   call k and every later call that changes the disk fail (ENOSPC); reads are made
// `existsSync` never throws: under a fault it answers false.

import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { resolve, sep } from 'node:path';

/** @typedef {'stop' | 'torn' | 'fail' | 'after' | 'full'} FaultMode */
/** @typedef {{ n: number, name: string, path: string, mutates: boolean }} FsCall */
/** @typedef {{ at: number, mode: FaultMode, call: FsCall }} FaultPoint */

/** Calls whose first argument is a descriptor. */
const FD_CALLS = new Set(['closeSync', 'readSync', 'readvSync', 'writeSync', 'writevSync', 'fsyncSync', 'fdatasyncSync', 'fstatSync', 'ftruncateSync', 'fchmodSync', 'fchownSync', 'futimesSync']);
/** Calls whose first argument is a path or a descriptor. */
const PATH_OR_FD = new Set(['readFileSync', 'writeFileSync', 'appendFileSync']);
/** Calls on two paths: the case's when either is. */
const TWO_PATHS = new Set(['renameSync', 'linkSync', 'copyFileSync', 'cpSync', 'symlinkSync']);
/** Calls on one path. */
const ONE_PATH = ['accessSync', 'chmodSync', 'existsSync', 'lstatSync', 'mkdirSync', 'mkdtempSync', 'opendirSync', 'readdirSync', 'readlinkSync', 'realpathSync', 'rmSync', 'rmdirSync', 'statSync', 'statfsSync', 'truncateSync', 'unlinkSync', 'utimesSync'];
/** Calls that change what the disk holds. */
const CHANGES = new Set(['writeSync', 'writevSync', 'writeFileSync', 'appendFileSync', 'mkdirSync', 'mkdtempSync', 'renameSync', 'unlinkSync', 'rmdirSync', 'rmSync', 'linkSync', 'symlinkSync', 'copyFileSync', 'cpSync', 'ftruncateSync', 'truncateSync']);
const CREATING = fs.constants.O_CREAT | fs.constants.O_TRUNC;

/** Whether `openSync` with these flags creates or empties a file. @param {unknown} flags */
const openChanges = (flags) => (typeof flags === 'number' ? (flags & CREATING) !== 0 : typeof flags === 'string' && /[wa]/.test(flags));

/** The path a call names, resolved, or null. @param {unknown} p */
function pathOf(p) {
  if (typeof p === 'string') return resolve(p);
  if (Buffer.isBuffer(p)) return resolve(p.toString('utf8'));
  if (p instanceof URL) return resolve(p.pathname);
  return null;
}

/** The error of a fault. @param {string} code @param {string} name */
const faultError = (code, name) => Object.assign(new Error(`${code}: injected at ${name}`), { code, injected: true });

/** The bytes of a write as `writeSync` takes its arguments, and the part of them it writes. @param {any[]} args */
function writtenPart(args) {
  const [, data, a, b] = args;
  if (typeof data === 'string') {
    const bytes = Buffer.from(data, typeof b === 'string' ? /** @type {BufferEncoding} */ (b) : 'utf8');
    return { bytes, off: 0, len: bytes.length };
  }
  const off = a ?? 0;
  return { bytes: data, off, len: b ?? data.length - off };
}

/** What each fault at its call does: the code it fails with and what of the call is made first. */
const MODE_FAULTS = /** @type {const} */ ({
  stop: { code: 'ESTOPPED', part: 'none' },
  torn: { code: 'ESTOPPED', part: 'half' },
  fail: { code: 'EIO', part: 'none' },
  after: { code: 'EIO', part: 'whole' },
});

/** The real calls, taken once, before any is wrapped. */
const NAMES = ['openSync', ...FD_CALLS, ...PATH_OR_FD, ...TWO_PATHS, ...ONE_PATH].filter((n) => typeof (/** @type {any} */ (fs))[n] === 'function');
const REALS = Object.fromEntries(NAMES.map((n) => [n, /** @type {any} */ (fs)[n]]));

/** The calls of the file system made under some folders, counted or faulted. */
class FsFaults {
  /** @param {string[]} roots */
  constructor(roots) {
    this.roots = roots;
    /** @type {Map<number, string>} */
    this.fds = new Map();
    /** @type {FsCall[]} */
    this.calls = [];
    /** @type {{ at: number, mode: FaultMode } | null} */
    this.plan = null;
    this.stopped = false;
    /** @type {FsCall | null} */
    this.hit = null;
    /** Calls of the case in progress: a call Node makes inside one of them (rmSync is written in JavaScript before Node 23) is part of it, not a call of the program. */
    this.depth = 0;
  }

  /** @param {string | null} p */
  inRoots(p) {
    return p !== null && this.roots.some((r) => p === r || p.startsWith(r + sep));
  }

  /** The path a call acts on, from a descriptor, either of two paths, or one path. @param {string} name @param {any[]} args */
  pathOfCall(name, args) {
    if (FD_CALLS.has(name) || (PATH_OR_FD.has(name) && typeof args[0] === 'number')) return this.fds.get(args[0]) ?? null;
    if (TWO_PATHS.has(name)) return [pathOf(args[0]), pathOf(args[1])].find((p) => this.inRoots(p)) ?? null;
    return pathOf(args[0]);
  }

  /** The call as the case counts it, or null for a call outside the case. @param {string} name @param {any[]} args @returns {FsCall | null} */
  callOf(name, args) {
    const path = this.pathOfCall(name, args);
    if (path === null || !this.inRoots(path)) return null;
    const mutates = name === 'openSync' ? openChanges(args[1]) : CHANGES.has(name);
    return { n: this.calls.length + 1, name, path, mutates };
  }

  /** Make a call, keeping the descriptors of the case. @param {FsCall} call @param {Function} real @param {any[]} args */
  made(call, real, args) {
    const out = real.apply(fs, args);
    if (call.name === 'openSync') this.fds.set(out, call.path);
    if (call.name === 'closeSync') this.fds.delete(args[0]);
    return out;
  }

  /**
   * The fault this call meets, or null: the code it fails with and what of the call is made first (none, half its
   * bytes for a torn write, or all of it).
   * @param {FsCall} call @returns {{ code: string, part: 'none' | 'half' | 'whole' } | null}
   */
  faultOf(call) {
    const plan = this.plan;
    if (this.stopped) return { code: 'ESTOPPED', part: 'none' };
    if (plan === null) return null;
    if (plan.mode === 'full' && call.n >= plan.at && call.mutates) {
      this.hit ??= call;
      return { code: 'ENOSPC', part: 'none' };
    }
    if (call.n !== plan.at) return null;
    this.hit = call;
    if (plan.mode === 'stop' || plan.mode === 'torn') this.stopped = true;
    return MODE_FAULTS[/** @type {'stop' | 'torn' | 'fail' | 'after'} */ (plan.mode)];
  }

  /** One call of the case, made, faulted, or both. @param {FsCall} call @param {Function} real @param {any[]} args */
  play(call, real, args) {
    this.depth++;
    try {
      return this.playOne(call, real, args);
    } finally {
      this.depth--;
    }
  }

  /** @param {FsCall} call @param {Function} real @param {any[]} args */
  playOne(call, real, args) {
    this.calls.push(call);
    const fault = this.faultOf(call);
    if (fault === null) return this.made(call, real, args);
    if (fault.part === 'half') {
      const { bytes, off, len } = writtenPart(args);
      if (len > 1) real.call(fs, args[0], bytes, off, Math.floor(len / 2));
    }
    if (fault.part === 'whole') this.made(call, real, args);
    if (call.name === 'existsSync') return false;
    throw faultError(fault.code, call.name);
  }

  /** @param {string} name @param {Function} real */
  wrap(name, real) {
    const self = this;
    const wrapped = function (/** @type {any[]} */ ...args) {
      const call = self.depth > 0 ? null : self.callOf(name, args);
      return call === null ? real.apply(fs, args) : self.play(call, real, args);
    };
    const native = /** @type {any} */ (real).native;
    if (typeof native === 'function') /** @type {any} */ (wrapped).native = this.wrap(`${name}.native`, native);
    return wrapped;
  }

  /**
   * Play `fn` with the calls under the roots counted and, with `plan`, one fault; every call is given back after, and
   * every descriptor of the case still open is closed, as the end of a process closes it.
   * @template T @param {() => Promise<T>} fn @param {{ at: number, mode: FaultMode } | null} plan
   */
  async run(fn, plan) {
    Object.assign(this, { calls: [], plan, stopped: false, hit: null, depth: 0 });
    for (const n of NAMES) /** @type {any} */ (fs)[n] = this.wrap(n, REALS[n]);
    syncBuiltinESMExports();
    try {
      return { value: await fn(), error: null };
    } catch (error) {
      return { value: null, error };
    } finally {
      for (const n of NAMES) /** @type {any} */ (fs)[n] = REALS[n];
      syncBuiltinESMExports();
      for (const fd of this.fds.keys()) {
        try {
          REALS.closeSync(fd);
        } catch { /* closed already by a call the fault failed after it was made */ }
      }
      this.fds.clear();
    }
  }

  /** Play `fn` with no fault; the calls it made under the roots. @template T @param {() => Promise<T>} fn */
  async count(fn) {
    const out = await this.run(fn, null);
    return { ...out, calls: [...this.calls] };
  }

  /**
   * Play `fn` with the fault of `point`: what it returned or threw, the call the fault hit (null where the act made
   * fewer calls than `point.at`), and whether the process counts as ended (`stop`, `torn`).
   * @template T @param {() => Promise<T>} fn @param {{ at: number, mode: FaultMode }} point
   */
  async inject(fn, point) {
    const out = await this.run(fn, point);
    return { ...out, hit: this.hit, ended: point.mode === 'stop' || point.mode === 'torn' };
  }
}

/** The calls of the file system made under `roots`, counted or faulted. @param {string[]} roots */
export const fsFaults = (roots) => new FsFaults(roots);

/**
 * Every fault point of an act whose calls were counted: a stop before each call and a failure of each, a write torn at
 * each write, and, at each call that changes the disk, the call made then failed and the disk full from it on.
 * @param {FsCall[]} calls
 * @returns {FaultPoint[]}
 */
export function faultPoints(calls) {
  /** @type {FaultPoint[]} */
  const points = [];
  for (const call of calls) {
    points.push({ at: call.n, mode: 'stop', call }, { at: call.n, mode: 'fail', call });
    if (call.name === 'writeSync' || call.name === 'writevSync') points.push({ at: call.n, mode: 'torn', call });
    if (call.mutates) points.push({ at: call.n, mode: 'after', call }, { at: call.n, mode: 'full', call });
  }
  return points;
}
