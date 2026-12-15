// X203: Seeded differential conformance between `DiskPort` (real temp folder) and `MemFS` (model port).
// Plays identical sequences of port operations — including errors (EEXIST, ENOENT, EISDIR on rename onto dir,
// link onto existing, append, identity, sameEntry, renameWait, unlinkIfIdentity) — and compares exact answers & trees.

import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DiskPort } from '../../src/core/fsport.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { cmpBytes } from '../../src/core/order.mjs';
import { MemFS } from './memfs.mjs';

/** Simple deterministic PRNG (Mulberry32). @param {number} seed */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normalize concrete values strictly without collapsing distinct POSIX error codes (M10). @param {any} v */
function norm(v) {
  if (Buffer.isBuffer(v)) return `buf:${v.toString('hex')}`;
  if (Array.isArray(v)) return `arr:${v.join(',')}`;
  return String(v);
}

/** Snapshot a real directory into sorted `path=hex` lines. @param {string} root */
function snapDisk(root) {
  /** @type {string[]} */
  const files = [];
  const walk = (/** @type {string} */ rel) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) files.push(`${p}=${readFileSync(join(root, p)).toString('hex')}`);
    }
  };
  walk('');
  return files.sort(cmpBytes);
}

/** Snapshot MemFS into sorted `path=hex` lines. @param {MemFS} mem */
function snapMem(mem) {
  return mem.files().map((p) => `${p}=${/** @type {Buffer} */ (mem.peek(p)).toString('hex')}`).sort(cmpBytes);
}

const NAMES = ['a.txt', 'b.txt', 'c.txt', 'd/x.txt', 'd/y.txt'];
const DIRS = ['d', 'e'];

/** Exercise `unlinkIfIdentity` symmetrically on both ports (mismatch then matching identity+digest). */
function testUnlinkIfIdentity(/** @type {DiskPort} */ disk, /** @type {MemFS} */ mem, /** @type {string} */ p) {
  const dId = disk.identity(p);
  const mId = mem.identity(p);
  if (Boolean(dId) !== Boolean(mId)) return { label: `identity ${p}`, dr: String(Boolean(dId)), mr: String(Boolean(mId)) };
  if (dId === null) {
    return { label: `unlinkIfIdentity absent ${p}`, dr: disk.unlinkIfIdentity(p, '0:0'), mr: mem.unlinkIfIdentity(p, 0) };
  }
  const wrongD = disk.unlinkIfIdentity(p, `${dId}x`);
  const wrongM = mem.unlinkIfIdentity(p, Number(mId) + 99999);
  if (wrongD !== wrongM) return { label: `unlinkIfIdentity mismatch ${p}`, dr: wrongD, mr: wrongM };
  const bytes = disk.read(p);
  const sha = Buffer.isBuffer(bytes) ? sha256Hex(bytes) : null;
  return { label: `unlinkIfIdentity match ${p}`, dr: disk.unlinkIfIdentity(p, dId, sha), mr: mem.unlinkIfIdentity(p, mId, sha) };
}

/** Execute one numbered port operation on a port instance. */
function applyOp(/** @type {any} */ port, /** @type {number} */ op, /** @type {string} */ a, /** @type {string} */ b, /** @type {string} */ d, /** @type {Buffer} */ payload) {
  const table = [
    () => ({ label: `write ${a}`, res: port.write(a, payload) }),
    () => ({ label: `read ${a}`, res: port.read(a) }),
    () => ({ label: `exists ${a}`, res: port.exists(a) }),
    () => ({ label: 'readdir d', res: port.readdir('d') }),
    () => ({ label: `mkdir ${d}`, res: port.mkdir(d) }),
    () => ({ label: `createExcl ${a}`, res: port.createExcl(a, payload) }),
    () => ({ label: `rename ${a}->${b}`, res: port.rename(a, b) }),
    () => ({ label: `rename-onto-dir ${a}->${d}`, res: port.rename(a, d) }),
    () => ({ label: `renameWait ${a}->${b}`, res: port.renameWait(a, b, {}) }),
    () => ({ label: `link ${a}->${b}`, res: port.link(a, b) }),
    () => ({ label: `unlink ${a}`, res: port.unlink(a) }),
    () => ({ label: `sameEntry ${a} ${b}`, res: port.sameEntry(a, b) }),
    () => ({ label: `identity ${a}`, res: port.identity(a) !== null }),
    () => ({ label: `append ${a}`, res: port.append(a, payload) !== null ? 'ok' : 'err' }),
  ];
  return table[op]();
}

/** Run one seeded operation sequence on both DiskPort and MemFS. */
function playSeed(/** @type {number} */ seed, /** @type {number} */ steps, /** @type {string[]} */ mismatches) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `base-diff-${seed}-`)));
  const disk = new DiskPort(dir);
  const mem = new MemFS();
  const next = rng(seed);
  const pick = (/** @type {string[]} */ arr) => arr[Math.floor(next() * arr.length)];
  try {
    disk.mkdir('d');
    mem.mkdir('d');
    for (let i = 0; i < steps; i++) {
      const op = Math.floor(next() * 15);
      const a = pick(NAMES);
      const b = pick(NAMES);
      const d = pick(DIRS);
      const payload = Buffer.from(`v${seed}-${i}\n`);
      if (op === 14) {
        const u = testUnlinkIfIdentity(disk, mem, a);
        if (norm(u.dr) !== norm(u.mr)) mismatches.push(`seed ${seed} step ${i} (${u.label}): disk=${norm(u.dr)} mem=${norm(u.mr)}`);
        continue;
      }
      const dr = applyOp(disk, op, a, b, d, payload);
      const mr = applyOp(mem, op, a, b, d, payload);
      // On Windows NTFS, MoveFileEx onto an existing directory returns EPERM where POSIX returns EISDIR.
      const drRes = process.platform === 'win32' && dr.label.startsWith('rename-onto-dir ') && dr.res === 'EPERM' ? 'EISDIR' : dr.res;
      if (norm(drRes) !== norm(mr.res)) mismatches.push(`seed ${seed} step ${i} (${dr.label}): disk=${norm(drRes)} mem=${norm(mr.res)}`);
    }
    const ds = snapDisk(dir);
    const ms = snapMem(mem);
    if (JSON.stringify(ds) !== JSON.stringify(ms)) {
      mismatches.push(`seed ${seed} tree mismatch:\n  disk=${JSON.stringify(ds)}\n  mem=${JSON.stringify(ms)}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Run differential conformance across multiple seeds (X203).
 * @param {{ seeds?: number[], stepsPerSeed?: number }} [opts]
 */
export function runDifferentialPorts({ seeds = [1, 7, 42], stepsPerSeed = 30 } = {}) {
  /** @type {string[]} */
  const mismatches = [];
  for (const seed of seeds) playSeed(seed, stepsPerSeed, mismatches);
  return { seeds: seeds.length, totalOps: seeds.length * stepsPerSeed, mismatches };
}
