// X243: Prototype & comparative model check of the three lock designs on MemFS, with and without a sync actor:
//   (i)   File lock (`kept.lock` born whole via atomic `link`, released via X241 safe release);
//   (ii)  Finish-from-lock (abandoned `kept.lock` holds complete flushed manifest naming `previous`; next writer
//         finishes by renaming into `kept` if `previous === pointer`, else unlinks stale lock and retries);
//   (iii) Lock-free (`next/<prev-hash>` exclusive hard link as commit point, immutable `objects/<hash>`).

import { createHash } from 'node:crypto';
import { parseManifest, serializeManifest } from '../../src/core/plain.mjs';
import { MemFS } from './memfs.mjs';

const sha = (/** @type {Buffer} */ b) => createHash('sha256').update(b).digest('hex');
const BFS_CAP = 20000;

/** Build initial store for a design. @param {'design-i' | 'design-ii' | 'design-iii'} design */
export function makeAgreedReplica(design = 'design-i') {
  const fs = new MemFS();
  fs.ensureSide('.base');
  if (design === 'design-iii') fs._mkdir('.base/next');
  const a0 = Buffer.from('A0\n');
  const h0 = sha(a0);
  fs.write('a.md', a0);
  fs.write(`.base/objects/${h0}`, a0);
  const m0 = serializeManifest({ files: new Map([['a.md', { sha: h0, size: a0.length }]]), witness: `v3:${'0'.repeat(64)}`, previous: null, date: '2026-12-01T00:00:00.000Z' });
  const m0h = sha(m0);
  fs.write(`.base/objects/${m0h}`, m0);
  fs.write('.base/kept', m0);
  fs.baseline();
  return { fs, m0h };
}

/** Build a new manifest buffer replacing `prevId` with `content`. */
function nextManifest(/** @type {string} */ prevId, /** @type {string} */ content, /** @type {string} */ who) {
  const b = Buffer.from(content);
  const h = sha(b);
  const raw = serializeManifest({ files: new Map([['a.md', { sha: h, size: b.length }]]), witness: `v3:${who.padEnd(64, '0').slice(0, 64)}`, previous: prevId, date: '2026-12-06T00:00:00.000Z' });
  return { bytes: b, objHash: h, raw, id: sha(raw) };
}

/** Shared compare-and-rename tail for designs (i) and (ii). @param {any} p @param {MemFS} fs */
function stepLockCompareRename(p, fs) {
  const L = p.L;
  if (p.pc === 'wObj') { fs.write(`.base/objects/${L.m.objHash}`, L.m.bytes); fs.write(`.base/objects/${L.m.id}`, L.m.raw); p.pc = 'wTmp'; return true; }
  if (p.pc === 'wTmp') { fs.write(L.tmp, L.m.raw); fs.fsync(L.tmp); p.pc = 'link'; return true; }
  if (p.pc === 'cmp') {
    const cur = fs.peek('.base/kept');
    if (!cur || sha(cur) !== L.base) { fs.unlinkIfIdentity('.base/kept.lock', L.lockId, L.m.id); p.out = 'changed'; p.pc = null; return true; }
    p.pc = 'ren';
    return true;
  }
  if (p.pc === 'ren') {
    const r = fs.rename('.base/kept.lock', '.base/kept');
    if (r === 'ok') { fs.fsync('.base'); p.out = 'kept'; }
    else {
      const cur = fs.peek('.base/kept');
      p.out = cur && sha(cur) === L.m.id ? 'kept' : 'changed';
    }
    p.pc = null;
    return true;
  }
  return false;
}

/** Step one writer under design (i): atomic `link(tmp, kept.lock)` -> compare -> rename. @param {any} p @param {MemFS} fs */
function stepDesignI(p, fs) {
  if (stepLockCompareRename(p, fs)) return;
  const r = fs.link(p.L.tmp, '.base/kept.lock');
  fs.unlink(p.L.tmp);
  if (r !== 'ok') { p.out = 'busy'; p.pc = null; return; }
  p.L.lockId = fs.identity('.base/kept.lock');
  p.pc = 'cmp';
}

/** Resolve a standing `kept.lock` under design (ii) without deleting a live commit that has not yet been decided. */
function finishStandingLock(/** @type {MemFS} */ fs) {
  const lk = fs.peek('.base/kept.lock');
  const cur = fs.peek('.base/kept');
  if (!lk || !cur) return;
  const lkId = fs.identity('.base/kept.lock');
  const lkSha = sha(lk);
  const lm = parseManifest(lk);
  if (!lm.corrupt && lm.previous === sha(cur) && fs.peek(`.base/objects/${lkSha}`)) {
    fs.rename('.base/kept.lock', '.base/kept');
    fs.fsync('.base');
  } else if (lm.corrupt || lm.previous !== sha(cur)) {
    // Only unlink a lock whose base is already stale (can never legally commit) by exact identity+digest!
    fs.unlinkIfIdentity('.base/kept.lock', lkId, lkSha);
  }
}

/** Step one writer under design (ii): finish-from-lock on EEXIST, preserving live writers' commits. @param {any} p @param {MemFS} fs */
function stepDesignII(p, fs) {
  if (stepLockCompareRename(p, fs)) return;
  const r = fs.link(p.L.tmp, '.base/kept.lock');
  if (r === 'ok') { fs.unlink(p.L.tmp); p.L.lockId = fs.identity('.base/kept.lock'); p.pc = 'cmp'; return; }
  finishStandingLock(fs);
  fs.unlink(p.L.tmp);
  p.out = 'changed';
  p.pc = null;
}

/** Step one writer under design (iii): lock-free exclusive hard link `next/<prev>` -> object. @param {any} p @param {MemFS} fs */
function stepDesignIII(p, fs) {
  const L = p.L;
  if (p.pc === 'wObj') { fs.write(`.base/objects/${L.m.objHash}`, L.m.bytes); fs.write(`.base/objects/${L.m.id}`, L.m.raw); fs.fsync(`.base/objects/${L.m.id}`); p.pc = 'commit'; return; }
  if (p.pc === 'commit') {
    if (fs.link(`.base/objects/${L.m.id}`, `.base/next/${L.base}`) !== 'ok') { p.out = 'changed'; p.pc = null; return; }
    fs.fsync('.base/next');
    p.pc = 'ptr';
    return;
  }
  fs.write(L.tmp, L.m.raw);
  fs.rename(L.tmp, '.base/kept');
  p.out = 'kept';
  p.pc = null;
}

/** Check invariants on a terminal state of a design. */
function judgeDesign(/** @type {'design-i' | 'design-ii' | 'design-iii'} */ design, /** @type {MemFS} */ fs, /** @type {any[]} */ procs, /** @type {string} */ m0h) {
  /** @type {string[]} */
  const violations = [];
  const kept = procs.filter((p) => p.out === 'kept');
  if (kept.length > 1) violations.push(`two writers both told kept (${kept.map((p) => p.who).join(',')})`);
  const k = fs.peek('.base/kept');
  if (!k) return { violations: [...violations, 'kept pointer missing'], stuck: true };
  const m = parseManifest(k);
  if (m.corrupt) violations.push(`corrupt kept: ${m.corrupt}`);
  else for (const [, info] of m.files) if (!fs.peek(`.base/objects/${info.sha}`)) violations.push(`missing object ${info.sha}`);
  if (design === 'design-iii' && kept.length === 1 && !fs.peek(`.base/next/${m0h}`)) violations.push('design-iii kept without next/ link');
  // Check liveness: after all actors stop, can a fresh writer commit without manual intervention?
  const probeFs = fs.clone();
  const curK = probeFs.peek('.base/kept');
  const curId = curK ? sha(curK) : m0h;
  const fresh = { who: 'F', pc: 'wObj', out: null, L: { base: curId, tmp: '.base/tmp.F', m: nextManifest(curId, 'FRESH\n', 'f') } };
  const stepFn = stepFnOf(design);
  for (let s = 0; s < 10 && fresh.pc !== null; s++) stepFn(fresh, probeFs);
  // If a lock still blocks a fresh writer, mark stuck (design-ii finishes abandoned locks on the next writer's retry).
  const stuck = probeFs.peek('.base/kept.lock') !== null || (fresh.out === 'busy');
  return { violations, stuck };
}

/** Select the step function for a design. @param {'design-i' | 'design-ii' | 'design-iii'} design */
function stepFnOf(design) {
  if (design === 'design-i') return stepDesignI;
  return design === 'design-ii' ? stepDesignII : stepDesignIII;
}

/** Build canonical BFS state key. @param {any} cur */
function bfsKey(cur) {
  const procPart = cur.procs.map((/** @type {any} */ p) => `${p.who}:${p.pc}:${p.out}`).join(',');
  return `${cur.fs.key()}|${procPart}|${cur.syncDone}`;
}

/** Enqueue normal and crash transitions for each active process. */
function enqueueTransitions(/** @type {any[]} */ queue, /** @type {any} */ cur, /** @type {(p: any, fs: MemFS) => void} */ stepFn) {
  for (let i = 0; i < cur.procs.length; i++) {
    if (cur.procs[i].pc === null) continue;
    const fs1 = cur.fs.clone();
    const procs1 = cur.procs.map((/** @type {any} */ p) => ({ ...p, L: { ...p.L } }));
    stepFn(procs1[i], fs1);
    queue.push({ fs: fs1, procs: procs1, syncDone: cur.syncDone });
    const procs2 = cur.procs.map((/** @type {any} */ p) => ({ ...p, L: { ...p.L } }));
    procs2[i].pc = null;
    procs2[i].out = 'killed';
    queue.push({ fs: cur.fs.clone(), procs: procs2, syncDone: cur.syncDone });
  }
}

/** Enqueue one remote-lock delivery transition from the sync actor (X222). */
function enqueueSyncLock(/** @type {any[]} */ queue, /** @type {any} */ cur, /** @type {string} */ m0h) {
  const fsS = cur.fs.clone();
  const remoteM = nextManifest(m0h, 'REMOTE\n', '9');
  fsS.write(`.base/objects/${remoteM.objHash}`, remoteM.bytes);
  fsS.write(`.base/objects/${remoteM.id}`, remoteM.raw);
  fsS.write('.base/kept.lock', remoteM.raw);
  queue.push({ fs: fsS, procs: cur.procs.map((/** @type {any} */ p) => ({ ...p, L: { ...p.L } })), syncDone: true });
}

/** Merge violations from a terminal state into `violations`; returns 1 if stuck else 0. */
function recordTerminal(/** @type {'design-i' | 'design-ii' | 'design-iii'} */ design, /** @type {any} */ cur, /** @type {string} */ m0h, /** @type {string[]} */ violations) {
  const j = judgeDesign(design, cur.fs, cur.procs, m0h);
  for (const v of j.violations) if (!violations.includes(v)) violations.push(v);
  return j.stuck ? 1 : 0;
}

/** Run BFS exploration of one lock design, explicitly reporting `capped` if BFS_CAP is reached (M10). */
function exploreDesign(/** @type {'design-i' | 'design-ii' | 'design-iii'} */ design, /** @type {boolean} */ withSync) {
  const { fs: fs0, m0h } = makeAgreedReplica(design);
  const stepFn = stepFnOf(design);
  const procs0 = [
    { who: 'W1', pc: 'wObj', out: null, L: { base: m0h, tmp: '.base/tmp.W1', m: nextManifest(m0h, 'A1\n', '1') } },
    { who: 'W2', pc: 'wObj', out: null, L: { base: m0h, tmp: '.base/tmp.W2', m: nextManifest(m0h, 'A2\n', '2') } },
  ];
  const seen = new Set();
  /** @type {any[]} */
  const queue = [{ fs: fs0, procs: procs0, syncDone: false }];
  /** @type {string[]} */
  const violations = [];
  let stuckCount = 0;

  while (queue.length > 0 && seen.size < BFS_CAP) {
    const cur = queue.shift();
    const key = bfsKey(cur);
    if (seen.has(key)) continue;
    seen.add(key);
    if (cur.procs.every((/** @type {any} */ p) => p.pc === null)) {
      stuckCount += recordTerminal(design, cur, m0h, violations);
      continue;
    }
    enqueueTransitions(queue, cur, stepFn);
    if (withSync && !cur.syncDone && design !== 'design-iii' && cur.fs.peek('.base/kept.lock') === null) {
      enqueueSyncLock(queue, cur, m0h);
    }
  }
  return { states: seen.size, capped: queue.length > 0, violations, stuckCount };
}

/** Compare all three lock designs symmetrically under the pre-registered admission rule of X243 (no asymmetric exemptions). */
export function compareLockDesigns() {
  /** @type {Array<'design-i' | 'design-ii' | 'design-iii'>} */
  const ids = ['design-i', 'design-ii', 'design-iii'];
  const designs = ids.map((id) => {
    const noSync = exploreDesign(id, false);
    const withSync = exploreDesign(id, true);
    const admittedWithoutSync = !noSync.capped && noSync.violations.length === 0 && noSync.stuckCount === 0;
    const admittedWithSync = !withSync.capped && withSync.violations.length === 0 && withSync.stuckCount === 0;
    return {
      id,
      statesWithoutSync: noSync.states, cappedWithoutSync: noSync.capped, violationsWithoutSync: noSync.violations, stuckWithoutSync: noSync.stuckCount,
      statesWithSync: withSync.states, cappedWithSync: withSync.capped, violationsWithSync: withSync.violations, stuckWithSync: withSync.stuckCount,
      admittedWithoutSync, admittedWithSync,
    };
  });
  let selected = 'design-i';
  if (designs[1].admittedWithoutSync && designs[1].admittedWithSync) selected = 'design-ii';
  else if (designs[2].admittedWithoutSync && designs[2].admittedWithSync) selected = 'design-iii';
  else if (designs[1].admittedWithoutSync) selected = 'design-ii';
  return {
    reduction: 'canonical state key (sorted filenames + content bytes + process PCs, inode numbers abstracted)',
    designs,
    selected,
  };
}
