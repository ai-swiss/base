// The model checker of the layer under consent: an explicit-state search, breadth first, over the steps of
// src/core/consent.mjs with the store of the plain binding (src/core/plain.mjs), run unchanged on the file system of
// test/consent/memfs.mjs. Every interleaving of the actors is explored; at every state the whole machine crashes (a
// process crash: the file system keeps every call; or, under `power`, every state a power cut can leave), and one
// process may be killed at any step while the others go on.
//
// Invariants, checked on every step and on every end:
//  I1 consent: the agreed state moves only to apply(K, P_i) for a writer i that printed on that K.
//  I2 no lost update: a writer told `kept` is agreed; two writers that printed on one K are never both agreed; no
//     byte of a save disappears (it stays on its path, or in the undone store or a file set aside).
//  I3 old or new: K is readable in every state, after every crash, and is the old state or a legal new one.
//  I4 loud: a refused call agreed nothing; a path whose bytes are neither K's nor a save's is covered by a state
//     line (a lock left is no cover: it says nothing about a path) or named by an outcome; a save moved off its path
//     is named.
//  I5 live: after the finish, a fresh print and keep answers `kept`; otherwise the state is counted as stuck, with
//     its cause. A `kept.lock` left by a crash inside its window of three calls is the one stuck state the design
//     accepts (a person removes it, as git's `index.lock`).
//
// Scenarios: the lab's (conflict, disjoint, hand, newfile, removal, single, undohand, livefix, livefixhand), the
// three added by the verification (kills in a single-writer scenario, `killAll`; two finishers after a keep killed at
// each step, `twofix*` with `prefix`; a program that writes into an open file, `handfd`, a stated limit), and those of
// Part 1 of the program text: a removal of bytes K cannot give back, which go to the undone store (`removalnew`); a
// file of role `n` left in `aside/` for an absent path, which the finish removes (`nleft`); the return of a file after
// a tool, by the placing routine under the finish, with the bytes the file held before the call kept in the undone
// store and those the tool wrote waiting under `.proposed/` (`toolret`, and `toolrethand` with a save meanwhile).
// `mustKeep` lists bytes that must stand somewhere at every end, after every crash and every finish. A path that
// another program holds open (`B`, Windows' lock, which the volumes of this machine cannot play) makes the placing of a
// keep leave it `blocked by another program` (`blocked`, and `blockedhand` where that program saves other bytes
// meanwhile): at every end each answer says `placing-incomplete` while the path holds bytes that are not K's, and once
// the program closed, the next writing call places the agreed bytes with no new yes, or leaves the save, announced.
// A link onto a path that fails (`LF`: the path and how many links onto it fail, as a full or read-only folder, a
// quota or a lock makes them fail) is the same case seen from step 6 of the placing routine: the old bytes go back
// under their name before anything set aside is removed (`linkfail`, `linkfailhand`, `linkfailnew` for a path K did
// not hold); where the link back fails too, they stay in `aside/` and the state line says so (`linkfail2`).
//  I6 never nothing: at every end with no crash, a path that K held before and holds after holds bytes; a path left
//     absent by a link fault that failed the link back too is announced, and the bytes that stood there (its old
//     bytes, or a save) stand in `aside/`.
//  I7 a reason names what the system answered: a link refused for want of permission or space (`LF` with its code) is
//     `not written`, a link refused by a sharing lock (EBUSY) is `blocked by another program`.
//  I9 no step back: at an end with no crash and nothing pending, a path K holds never holds the text an earlier
//     agreement gave it (a finish that read K before a keep agreed must not place the bytes that keep replaced).
//  I8 K never names bytes the store cannot give back: every digest of K has its object (`RF` makes the rename of an
//     object, of an intent or of an entry of the undone store fail: `objfail`, `pendfail`, `uwfail`).
//
// A path left by a fault stays with the agreement that a later keep makes on another path, until it is placed
// (`blockedthen`, `linkfailthen`). `undo --drop` (`P`, the entries it drops, under `kept.lock` as the call holds it)
// runs beside a keep that moves the same bytes to the undone store again (`purge`), that appends to the day it
// rewrites (`purgetoday`), and beside a finish (`purgefix`): `mustEntry` names bytes whose entry, once the step named has
// run (from the start where none is named), keeps its line of that date and its object at every end and after every
// finish. On a volume where two spellings open one
// entry (`CI`), a keep that changes the case of a name alone gives the entry the new spelling before its intent goes,
// and a finish after a cut does it too (`respell`). Three writers, and two finishers beside a live keep: `three`,
// `livetwo`. Each state is stored as a digest of its key.
//
//   node test/consent/check.mjs <scenario> [--power ordered|weak] [--kill-all] [--prefix <k>] [--cap <n>] [--max-states <n>]

import { createHash } from 'node:crypto';
import { casePairs, initFinish, initKeep, initPurge, initReturn, initUndo, makeSteps, witnessTag } from '../../src/core/consent.mjs';
import { agreedLinesOf, applyNamedFiles, parseManifest, plainStore, serializeManifest } from '../../src/core/plain.mjs';
import { proposalWitness } from '../../src/core/witness.mjs';
import { isStartedScript } from '../../scripts/lib/entry.mjs';
import { MemFS } from './memfs.mjs';

const sha = (/** @type {Uint8Array} */ b) => createHash('sha256').update(b).digest('hex');
const B = (/** @type {string | null} */ s) => (s === null ? null : Buffer.from(s, 'utf8'));
const NOW = '2027-01-01T00:00:00.000Z';
const store = plainStore({ side: '.base', now: () => NOW });
const steps = makeSteps(store);

const K0 = { 'a.md': 'A0', 'b.md': 'B0' };
const SCENARIOS = {
  conflict: { W1: { 'a.md': 'A1' }, W2: { 'a.md': 'A2' } },
  disjoint: { W1: { 'a.md': 'A1' }, W2: { 'b.md': 'B2' } },
  hand: { W1: { 'a.md': 'A1', 'b.md': 'B1' }, H: ['b.md', 'Bh'] },
  newfile: { W1: { 'c.md': 'C1' }, H: ['c.md', 'Ch'] },
  removal: { W1: { 'b.md': null }, H: ['b.md', 'Bh'] },
  single: { W1: { 'a.md': 'A1', 'b.md': null, 'c.md': 'C1' } },
  nested: { W1: { 'd/e.md': 'E1', 'b.md': null } },
  undohand: { U: ['a.md', 'Ax'], H: ['a.md', 'Ah'] },
  livefix: { W1: { 'a.md': 'A1', 'b.md': 'B1' }, R: true },
  livefixhand: { W1: { 'a.md': 'A1' }, R: true, H: ['a.md', 'Ah'] },
  twofix1: { W1: { 'a.md': 'A1' }, R: true, R2: true },
  twofix1rm: { W1: { 'b.md': null }, R: true, R2: true },
  twofixhand: { W1: { 'a.md': 'A1' }, R: true, R2: true, H: ['a.md', 'Ah'] },
  twofixundo: { U: ['a.md', 'Ax'], R: true, R2: true },
  twofixpurge: { X: { 'j.md': 'J0' }, U0: [['j.md', 'J0', '2026-11-01T00:00:00.000Z'], ['j.md', 'J0', '2026-11-01T18:00:00.000Z']], P: { entries: ['j.md\u00002026-11-01T00:00:00.000Z'] }, R: true, R2: true, mustKeep: ['J0'], mustEntry: [['J0', '2026-11-01T18:00:00.000Z', null]] },
  twofixreturn: { X: { 'a.md': 'At', '.proposed/a.md.txt': 'At' }, T: { 'a.md': ['At', 'Ap'] }, R: true, R2: true, mustKeep: ['At'], mustKeepAfter: { Ap: 'T:rPriorDirSync' } },
  handfd: { W1: { 'a.md': 'A1', 'b.md': 'B1' }, H: ['b.md', 'Bh'], FD: true },
  nolinks: { W1: { 'a.md': 'A1' }, noLinks: true },
  blocked: { W1: { 'a.md': 'A1', 'b.md': 'B1' }, B: 'a.md' },
  blockedhand: { W1: { 'a.md': 'A1' }, B: 'a.md', H: ['a.md', 'Ah'] },
  linkfail: { W1: { 'a.md': 'A1', 'b.md': 'B1' }, LF: ['a.md', 1] },
  linkfail2: { W1: { 'a.md': 'A1', 'b.md': 'B1' }, LF: ['a.md', Infinity] },
  linkfailhand: { W1: { 'a.md': 'A1' }, LF: ['a.md', 1], H: ['a.md', 'Ah'] },
  linkfailnew: { W1: { 'c.md': 'C1' }, LF: ['c.md', 1] },
  // A finish runs while the links onto the path still fail: it leaves what it cannot place where it stands.
  linkfail2fix: { W1: { 'a.md': 'A1' }, LF: ['a.md', Infinity], R: true },
  linkfailhandfix: { W1: { 'a.md': 'A1' }, LF: ['a.md', Infinity], H: ['a.md', 'Ah'], R: true },
  linkfailspace: { W1: { 'a.md': 'A1', 'b.md': 'B1' }, LF: ['a.md', 1, 'ENOSPC'] },
  linkbusy: { W1: { 'a.md': 'A1' }, LF: ['a.md', 1, 'EBUSY'] },
  // A second keep, of another path, while the first path stays held: the path goes with the agreement in force.
  blockedthen: { W1: { 'a.md': 'A1' }, W2: { 'b.md': 'B2' }, B: 'a.md' },
  linkfailthen: { W1: { 'a.md': 'A1' }, W2: { 'b.md': 'B2' }, LF: ['a.md', Infinity, 'ENOSPC'] },
  // The first rename into objects/ is the copy of the manifest in force; the second, the object of a.md.
  manifestfail: { W1: { 'a.md': 'A1' }, RF: ['.base/objects/', 1, 'EBUSY'] },
  objfail: { W1: { 'a.md': 'A1' }, RF: [`.base/objects/${sha(B('A1'))}`, 1, 'EBUSY'] },
  pendfail: { W1: { 'a.md': 'A1', 'b.md': 'B1' }, RF: ['.base/pending/', 1, 'EBUSY'] },
  uwfail: { X: { 'j.md': 'J0' }, W1: { 'j.md': null }, RF: ['.base/undone/objects/', 1, 'EBUSY'], mustKeep: ['J0'] },
  respell: { W1: { 'a.md': null, 'A.md': 'A0' }, CI: true },
  purge: { X: { 'j.md': 'J0' }, U0: [['j.md', 'J0', '2026-11-01T00:00:00.000Z']], W1: { 'j.md': null }, P: { entries: ['j.md\u00002026-11-01T00:00:00.000Z'] }, mustKeep: ['J0'], mustEntry: [['J0', NOW, 'W1:uwObjSync']] },
  purgetoday: { X: { 'j.md': 'J0' }, U0: [['k.md', 'K9', NOW]], W1: { 'j.md': null }, P: { entries: [`k.md\0${NOW}`] }, mustKeep: ['J0'], mustEntry: [['J0', NOW, 'W1:uwObjSync']] },
  // The drop beside a finish of an interrupted keep that may meet the files of the drop in `aside/`.
  purgefix: { X: { 'j.md': 'J0' }, U0: [['j.md', 'J0', '2026-11-01T00:00:00.000Z'], ['j.md', 'J0', '2026-11-01T18:00:00.000Z']], P: { entries: ['j.md\u00002026-11-01T00:00:00.000Z'] }, R: true, mustKeep: ['J0'], mustEntry: [['J0', '2026-11-01T18:00:00.000Z', null]] },
  three: { W1: { 'a.md': 'A1' }, W2: { 'b.md': 'B2' }, W3: { 'a.md': 'A3' } },
  livetwo: { W1: { 'a.md': 'A1', 'b.md': 'B1' }, R: true, R2: true },
  removalnew: { X: { 'j.md': 'J0' }, W1: { 'j.md': null }, mustKeep: ['J0'] },
  nleft: { N: { '.base/aside/fix.T9-0.n.zz.md': 'Z9' }, W1: { 'a.md': 'A1' } },
  // `Ap` stands only in the memory of the call until it is written aside: it must stand once that write is synced.
  toolret: { X: { 'a.md': 'At', '.proposed/a.md.txt': 'At' }, T: { 'a.md': ['At', 'Ap'] }, mustKeep: ['At'], mustKeepAfter: { Ap: 'T:rPriorDirSync' } },
  toolrethand: { X: { 'a.md': 'At', '.proposed/a.md.txt': 'At' }, T: { 'a.md': ['At', 'Ap'] }, H: ['a.md', 'Ah'], mustKeep: ['At'], mustKeepAfter: { Ap: 'T:rPriorDirSync' } },
};

// ---- the state of the model, read without operations
/** @param {any} fs */
function readK(fs) {
  const b = fs.peek('.base/kept');
  if (b === null) return null;
  const m = parseManifest(b);
  return m.corrupt ? { corrupt: m.corrupt } : m;
}
const klines = (/** @type {any} */ K) => (K === null ? 'NONE' : K.corrupt ? 'CORRUPT' : agreedLinesOf(K.files));
const headId = (/** @type {any} */ fs) => {
  const b = fs.peek('.base/kept');
  return b === null ? 'none' : sha(b);
};
/** The witness of a print, by the product's own functions: a change of the witness is a change of the model. @param {any} K @param {Map<string, Uint8Array | null>} P */
function witnessOf(K, P) {
  // No agreed state, or one that cannot be read, has no agreed lines.
  /** @type {Array<[string, string]>} */
  const agreed = K && K.files ? [...K.files].map(([p, f]) => [p, f.sha]) : [];
  return proposalWitness(agreed, [...P].map(([p, b]) => [p, b === null ? 'absent' : sha(b)]));
}

/** The lines of the day manifests of the undone store, as src/core/undone.mjs reads them. @param {any} fs */
function undoneLines(fs) {
  const out = [];
  for (const f of fs.files().filter((/** @type {string} */ x) => /^\.base\/undone\/\d{4}-\d{2}-\d{2}\.jsonl$/.test(x))) {
    for (const l of fs.peek(f).toString('utf8').split('\n').filter(Boolean)) {
      try {
        out.push(JSON.parse(l));
      } catch { /* a line cut by a power loss: no entry */ }
    }
  }
  return out;
}

/** What a lookup sees: K, the state lines, and the paths whose bytes are not K's. @param {any} fs */
function lookup(fs) {
  const K = readK(fs);
  const an = [];
  const files = fs.files();
  if (K && K.corrupt) return { K, anomalies: ['agreed state unreadable'], notAgreed: [], busy: false };
  const tag = K && K.witness ? `.base/pending/${witnessTag(K.witness)}.` : null;
  if ((tag && files.some((/** @type {string} */ f) => f.startsWith(tag) && !f.endsWith('.tmp'))) || files.some((/** @type {string} */ f) => f.startsWith('.base/aside/'))) {
    an.push('placing incomplete (the next writing call finishes it)');
  }
  const displaced = undoneLines(fs).filter((e) => e.why === 'displaced' && fs.peek(`.base/undone/objects/${e.sha256}`) !== null);
  if (displaced.length) an.push(`saves moved to the undone store: ${displaced.map((e) => e.path).join(', ')}`);
  const busy = files.includes('.base/kept.lock');
  const kfiles = K ? K.files : new Map();
  const paths = new Set([...kfiles.keys(), ...files.filter((/** @type {string} */ p) => !p.startsWith('.'))]);
  const notAgreed = [...paths].filter((p) => {
    const d = fs.peek(p);
    return (d === null ? 'absent' : sha(d)) !== (kfiles.has(p) ? kfiles.get(p).sha : 'absent');
  }).sort();
  return { K, anomalies: an, notAgreed, busy };
}

/** @param {any} fs @param {Record<string, string>} files */
function setup(fs, files) {
  for (const d of ['.base', '.base/objects', '.base/pending', '.base/aside', '.base/undone', '.base/undone/objects']) fs._mkdir(d);
  const kf = new Map();
  for (const [p, t] of Object.entries(files)) {
    const buf = Buffer.from(t, 'utf8');
    fs.write(p, buf);
    fs.write(`.base/objects/${sha(buf)}`, buf);
    kf.set(p, { sha: sha(buf), size: buf.length });
  }
  fs.write('.base/kept', serializeManifest({ files: kf, witness: 'v3:setup', previous: null, date: '2026-12-01T00:00:00.000Z' }));
}

// A deep copy that keeps bytes and maps as they are: the locals of a step are cloned at every branch of the search.
/** @param {any} v @returns {any} */
function clone(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return Buffer.from(v);
  if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, clone(x)]));
  if (v instanceof Set) return new Set([...v].map(clone));
  if (Array.isArray(v)) return v.map(clone);
  /** @type {Record<string, any>} */
  const o = {};
  for (const k of Object.keys(v)) o[k] = clone(v[k]);
  return o;
}
const keyReplacer = (_k, v) => (v instanceof Map || v instanceof Set ? [...v] : v && v.type === 'Buffer' && Array.isArray(v.data) ? `b:${Buffer.from(v.data).toString('latin1')}` : v);

/**
 * Check one scenario. Returns the counts, the violations by kind with one trace each, the stuck states by cause,
 * and `capped` when an enumeration of power-cut states was cut short.
 */
export function checkScenario(scen, { power = null, killAll = false, prefix = 0, cap = 1 << 14, maxStates = Infinity } = {}) {
  const SC = SCENARIOS[scen];
  if (!SC) throw new Error(`no scenario ${scen}: ${Object.keys(SCENARIOS).join(', ')}`);
  const fs0 = new MemFS({ noLinks: Boolean(SC.noLinks), blocked: SC.B ? [SC.B] : [], linkFail: SC.LF ? [SC.LF] : [], renameFail: SC.RF ? [SC.RF] : [], caseless: Boolean(SC.CI) });
  // The path that a fault holds: once the cause is gone, the next writing call places it.
  const heldPath = SC.B || (SC.LF && SC.LF[0]) || null;
  setup(fs0, K0);
  for (const [p, t] of Object.entries({ ...(SC.X || {}), ...(SC.N || {}) })) {
    for (let d = p.slice(0, p.lastIndexOf('/')); d.includes('/') || (d !== '' && !fs0.dirs.has(d)); d = d.slice(0, d.lastIndexOf('/'))) {
      if (!fs0.dirs.has(d)) fs0._mkdir(d);
      if (!d.includes('/')) break;
    }
    fs0.write(p, B(t));
  }
  for (const [p, t, date] of SC.U0 || []) {
    fs0.append(`.base/undone/${date.slice(0, 10)}.jsonl`, B(`${JSON.stringify({ date, path: p, sha256: sha(B(t)), size: B(t).length, why: 'removed' })}\n`));
    fs0.write(`.base/undone/objects/${sha(B(t))}`, B(t));
  }
  const procs0 = [];
  for (const who of ['W1', 'W2', 'W3']) if (SC[who]) procs0.push({ who, kind: 'writer', pc: 'print', L: { P: new Map(Object.entries(SC[who]).map(([p, t]) => [p, B(t)])) } });
  if (SC.H) procs0.push({ who: 'H', kind: 'hand', pc: 'h0', L: {} });
  if (SC.R) procs0.push({ who: 'R', kind: 'finish', pc: 'go', L: {} });
  if (SC.R2) procs0.push({ who: 'S', kind: 'finish', pc: 'go', L: {} });
  if (SC.U) {
    fs0.write(SC.U[0], B(SC.U[1]));
    procs0.push({ who: 'U', kind: 'undo', pc: 'print', L: {} });
  }
  if (SC.T) procs0.push({ who: 'T', kind: 'return', pc: 'print', L: {} });
  if (SC.P) procs0.push({ who: 'P', kind: 'purge', pc: 'go', L: {} });
  fs0.baseline();
  // The paths the writers name, for I6.
  const namedPaths = new Set(['W1', 'W2', 'W3'].flatMap((who) => Object.keys(SC[who] || {})));
  const handBytes = SC.H ? B(SC.H[1]) : null;
  const handKey = handBytes ? handBytes.toString('latin1') : null;

  const violations = new Map();
  const stuck = new Map();
  let states = 0;
  let crashes = 0;
  let crashStatesN = 0;
  let capped = false;
  let truncated = false;
  const addV = (kind, trace) => {
    if (!violations.has(kind)) violations.set(kind, { count: 0, example: trace.slice(0, 1500) });
    violations.get(kind).count++;
  };
  const addStuck = (kind, trace) => {
    if (!stuck.has(kind)) stuck.set(kind, { count: 0, example: trace.slice(0, 600) });
    stuck.get(kind).count++;
  };

  const kByLines = new Map([[klines(readK(fs0)), readK(fs0).files]]);

  function step(p, fs, viol) {
    if (p.kind === 'hand') {
      const [path] = SC.H;
      if (SC.FD) { // a program that opens the file, then writes into the open handle
        if (p.pc === 'h0') {
          p.L.ino = fs.names.get(path);
          p.pc = 'h1';
        } else {
          if (p.L.ino !== undefined) {
            fs.inodes.set(p.L.ino, handBytes);
            fs.log.push({ t: 'data', ino: p.L.ino, op: ['data', p.L.ino, handBytes] });
          } else {
            fs.write(path, handBytes); // the file was not there when it was opened: the program creates it
          }
          p.pc = null;
          p.L.out = { kind: 'saved' };
        }
        return;
      }
      if (p.pc === 'h0') { fs.write('.~edit', handBytes); p.pc = 'h0s'; }
      else if (p.pc === 'h0s') { fs.fsync('.~edit'); p.pc = 'h1'; }
      else if (p.pc === 'h1') { p.L.replaced = fs.peek(path); fs.rename('.~edit', path); p.pc = 'h1s'; }
      else { fs.fsync('.'); p.pc = null; p.L.out = { kind: 'saved' }; }
      return;
    }
    if (p.kind === 'finish' && p.pc === 'go') {
      p.L = initFinish({ who: p.who });
      p.pc = p.L.pc;
      return;
    }
    // The operation holds `kept.lock` around the drop; the model runs it without, so the interleavings that lock
    // excludes are explored too, under the drop's own `undone/purge.lock`.
    if (p.kind === 'purge' && p.pc === 'go') {
      p.L = initPurge({ who: p.who, rule: SC[p.who] });
      p.pc = p.L.pc;
      return;
    }
    if (p.pc === 'print') { // `change`: reads K whole, read only, and prints the witness
      const K = readK(fs);
      if (p.kind === 'return') {
        const ret = new Map(Object.entries(SC.T).map(([q, [tool, prior]]) => [q, { tool: sha(B(tool)), prior: B(prior) }]));
        p.L = { ...initReturn({ who: p.who, ret, base: headId(fs) }), printedOn: klines(K) };
      } else if (p.kind === 'undo') {
        const d = fs.peek(SC.U[0]);
        p.L = { ...initUndo({ who: p.who, seen: new Map([[SC.U[0], d === null ? 'absent' : sha(d)]]), base: headId(fs), witness: `u3:${sha(klines(K)).slice(0, 32)}` }), printedOn: klines(K) };
      } else {
        // A named path K does not hold whose bytes stand on the disk: the print read them as in force (a file that
        // binds nothing), and the placing takes them as the bytes it replaces (src/ops/keep.mjs, `exempt`).
        const exempt = new Map();
        for (const q of p.L.P.keys()) if (SC.X && Object.hasOwn(SC.X, q) && K && !K.files.has(q) && fs.peek(q) !== null) exempt.set(q, { bytes: fs.peek(q), hand: false });
        // One target for two spellings, probed as src/ops/keep.mjs probes it: the new spelling takes the old one's bytes.
        const respell = casePairs(p.L.P).filter(([a, b]) => fs.names.get(fs._at(a)) !== undefined && fs.names.get(fs._at(a)) === fs.names.get(fs._at(b)));
        for (const [a, b] of respell) exempt.set(b, { bytes: fs.peek(a), hand: false });
        p.L = { ...initKeep({ who: p.who, named: p.L.P, witness: witnessOf(K, p.L.P), base: headId(fs), exempt: exempt.size ? exempt : null, respell }), printedOn: klines(K) };
      }
      p.pc = p.L.pc;
      return;
    }
    const f = steps[p.pc];
    if (!f) {
      viol(`no step ${p.pc}`);
      p.pc = null;
      return;
    }
    const before = fs.ops;
    const at = p.pc;
    try {
      p.pc = f(p.L, fs);
    } catch (e) {
      viol(`exception at ${at}: ${e.message}`);
      p.pc = null;
      p.L.out = { kind: 'exception' };
    }
    if (fs.ops - before > 1) viol(`step ${at} made ${fs.ops - before} calls`);
  }

  const legalNext = (procs, prevLines, newK) => procs.some((p) => p.kind === 'writer' && p.L.printedOn === prevLines
    && agreedLinesOf(applyNamedFiles(kByLines.get(prevLines), p.L.P)) === agreedLinesOf(newK.files));

  function checkTransition(st, ns, mover, trace) {
    const K1 = readK(st.fs);
    const K2 = readK(ns.fs);
    const l1 = klines(K1);
    const l2 = klines(K2);
    if (l2 === 'CORRUPT' || l2 === 'NONE') addV('I3 agreed state unreadable after a step', trace);
    // A new manifest is an agreement even where its agreed lines are the old ones (a keep that removes a path K never
    // held writes a new manifest with the same lines).
    if ((l1 !== l2 || headId(st.fs) !== headId(ns.fs)) && l2 !== 'CORRUPT') {
      kByLines.set(l1, K1.files);
      if (!legalNext(st.procs, l1, K2)) addV('I1/I2 agreed state moved without a matching yes', trace);
      else mover.committed = (mover.committed || 0) + 1;
    }
  }
  const contentsEverywhere = (fs) => new Set(fs.files().map((p) => fs.peek(p).toString('latin1')));
  const outLine = (o) => {
    const left = [...(o.notPlaced || []), ...(o.finishNotPlaced || [])].map((n) => [n.path, n.reason].join(' ')).join(', ');
    const notes = (o.notes || []).map((n) => [n.path, n.note].join(' ')).join(', ');
    return `${o.kind}:${o.cause || ''} ${o.argument || ''} ${left} ${notes}`;
  };

  /** The outcomes of a state: those of its processes, and those of the calls run after it (`extra`). */
  const outcomesOf = (procs, extra) => procs.filter((p) => p.L.out).map((p) => p.L.out).concat(extra);

  function finalChecks(fs, procs, trace, phase, extra = []) {
    const K = readK(fs);
    if (!K || K.corrupt) {
      addV(`I3 agreed state unreadable (${phase})`, trace);
      return;
    }
    const lk = lookup(fs);
    const outs = outcomesOf(procs, extra).map(outLine);
    for (const [p, f] of K.files) if (fs.peek(`.base/objects/${f.sha}`) === null) addV(`I8 the agreed state names bytes the store cannot give back: ${p} (${phase})`, trace);
    if (K.previous && fs.peek(`.base/objects/${K.previous}`) === null) addV(`I8 the agreed state names a previous manifest the store cannot give back (${phase})`, trace);
    reasonsSaid(outcomesOf(procs, extra), trace, phase);
    const settled = phase === 'end' || / after the finish$|^the next writing call/.test(phase);
    if (settled) {
      entriesKept(fs, trace, phase);
      spellings(fs, K, lk, outs, trace, phase);
    }
    const up = procs.find((p) => p.kind === 'undo');
    writersSaid(procs, trace);
    const handDone = procs.some((p) => p.kind === 'hand' && p.pc === null);
    if (handKey !== null && handDone && !contentsEverywhere(fs).has(handKey)) addV(`I2 a save was lost (${phase})`, trace);
    for (const b of SC.mustKeep || []) if (!contentsEverywhere(fs).has(B(b).toString('latin1'))) addV(`I2 bytes K cannot give back were lost: ${b} (${phase})`, trace);
    for (const [b, after] of Object.entries(SC.mustKeepAfter || {})) {
      if (trace.split(' > ').includes(after) && !contentsEverywhere(fs).has(B(b).toString('latin1'))) addV(`I2 bytes K cannot give back were lost: ${b} (${phase})`, trace);
    }
    if (phase === 'end') neverNothing(fs, lk, trace);
    const hp = procs.find((p) => p.kind === 'hand');
    const handReplacedEdit = hp && hp.L.replaced && hp.L.replaced.toString('latin1') === (SC.U && SC.U[1]);
    if (SC.U && !contentsEverywhere(fs).has(B(SC.U[1]).toString('latin1')) && !handReplacedEdit) addV(`I2 the edit undone was lost (${phase})`, trace);
    const h = SC.H && SC.H[0];
    const shownByUndo = Boolean(up && up.L.seen && handBytes !== null && [...up.L.seen.values()].includes(sha(handBytes)));
    const covered = lk.anomalies.length > 0;
    if (h && handDone && !shownByUndo && !covered && (fs.peek(h) === null || fs.peek(h).toString('latin1') !== handKey)
      && contentsEverywhere(fs).has(handKey) && !outs.some((o) => o.includes(h))) addV(`I4 a save was moved off its path silently (${phase})`, trace);
    for (const p of lk.notAgreed) {
      const d = fs.peek(p);
      if (handKey !== null && d && d.toString('latin1') === handKey) continue;
      if (SC.U && d && d.toString('latin1') === SC.U[1]) continue;
      // A file the scenario put on the disk outside K (a file that binds nothing, the bytes a tool wrote) is no
      // divergence the layer made: lookups say `not yet agreed` for it.
      if (SC.X && d && d.toString('latin1') === SC.X[p]) continue;
      // The return after a tool writes no intent file (it agrees nothing): a path it left, after a power cut took a
      // save that was not yet synced, is announced by every lookup as `not yet agreed` (I.3.3), the line of the model
      // does not compute.
      if (SC.T && Object.hasOwn(SC.T, p) && !procs.some((q) => q.kind === 'return' && q.L.out)) continue;
      if (covered) continue;
      // I9: an answer that names the path does not excuse a text an earlier agreement held standing where K holds another.
      if (phase === 'end' && d && K.files.has(p) && fs.peek(`.base/objects/${sha(d)}`) !== null) addV(`I9 an earlier agreed text stands on ${p} over the agreement in force, and no placing is pending (${phase})`, trace);
      if (outs.some((o) => o.includes(p))) continue;
      addV(`I4 silent divergence: ${p} is neither agreed nor a save, and nothing says so (${phase})`, trace);
    }
  }

  /** I2 and I4 of the writers: told kept is agreed, told refused is not, and two that printed on one K are not both agreed. */
  function writersSaid(/** @type {any[]} */ procs, /** @type {string} */ trace) {
    for (const p of procs) {
      if (p.kind !== 'writer' || !p.L.out) continue;
      if (p.L.out.kind.startsWith('kept') && !p.committed) addV('I2 told kept but never agreed', trace);
      if (p.L.out.kind === 'refused' && p.committed) addV('I4 told refused but agreed', trace);
    }
    const k0lines = klines(readK(fs0));
    if (procs.filter((p) => p.kind === 'writer' && p.committed && p.L.printedOn === k0lines).length > 1) addV('I2 two writers that printed on one K were both agreed', trace);
  }

  /**
   * I7: the reason given for the path a link fault holds is the one its code names (`EBUSY`: a sharing lock).
   * @param {any[]} outcomes @param {string} trace @param {string} phase
   */
  function reasonsSaid(outcomes, trace, phase) {
    if (!SC.LF) return;
    const [path, , code = 'EACCES'] = SC.LF;
    const want = code === 'EBUSY' ? 'blocked by another program' : 'not written';
    const held = new Set(['blocked by another program', 'not written']);
    for (const o of outcomes) {
      for (const n of [...(o.notPlaced || []), ...(o.finishNotPlaced || [])]) {
        if (n.path === path && held.has(n.reason) && n.reason !== want) addV(`I7 a link refused with ${code} was answered "${n.reason}", not "${want}" (${phase})`, trace);
      }
    }
  }

  /**
   * The entries `mustEntry` names (bytes, date, the step after which they stand): a line of that date naming their
   * digest stands in a day manifest, and their object in the undone store.
   * @param {any} fs @param {string} trace @param {string} phase
   */
  function entriesKept(fs, trace, phase) {
    for (const [b, date, after] of SC.mustEntry || []) {
      if (after !== null && !trace.split(' > ').includes(after)) continue;
      const h = sha(B(b));
      const line = undoneLines(fs).some((e) => e.sha256 === h && e.date === date);
      const object = fs.peek(`.base/undone/objects/${h}`) !== null;
      if (!line || !object) addV(`I2 an entry of the undone store lost its ${line ? 'object' : 'line'}: ${b} of ${date} (${phase})`, trace);
    }
  }

  /**
   * On a caseless volume, an entry that K names under another spelling keeps the old one only where an answer or a state
   * line says so.
   * @param {any} fs @param {any} K @param {any} lk @param {string[]} outs @param {string} trace @param {string} phase
   */
  function spellings(fs, K, lk, outs, trace, phase) {
    if (!SC.CI) return;
    for (const q of K.files.keys()) {
      const old = fs.files().find((/** @type {string} */ f) => f !== q && f.toLowerCase() === q.toLowerCase());
      if (old === undefined || lk.anomalies.length > 0 || outs.some((o) => o.includes(q) || o.includes(old))) continue;
      addV(`I4 the entry of ${q} keeps the spelling ${old}, and nothing says so (${phase})`, trace);
    }
  }

  /**
   * I6: a path K held before the run and holds at its end holds bytes on the disk. A link fault that also failed the
   * link back (`linkfail2`, or `linkfailhand` where the one link that fails is the link back of the save) may leave it
   * absent only with the bytes that stood there, its old bytes or the save, in `aside/`, and the state line that says so.
   * @param {any} fs @param {any} lk @param {string} trace
   */
  function neverNothing(fs, lk, trace) {
    const K = readK(fs);
    const before = /** @type {Record<string, string>} */ (K0);
    for (const p of namedPaths) {
      if (!before[p] || !K.files.has(p) || fs.peek(p) !== null) continue;
      const kept = fs.files().some((/** @type {string} */ f) => f.startsWith('.base/aside/') && [before[p], handKey].includes(fs.peek(f).toString('latin1')));
      const announced = lk.anomalies.some((/** @type {string} */ a) => a.startsWith('placing incomplete'));
      if (SC.LF && p === SC.LF[0] && kept && announced) continue;
      addV(`I6 a path K holds was left with no bytes${kept ? '' : ', and its old bytes stand nowhere aside'}: ${p}`, trace);
    }
  }

  /**
   * The end of a scenario with a path a fault holds: a lookup while it is held, then the cause goes (the program that
   * held it closes, the folder can be written again) and the next writing call (a finish alone, which every writing
   * call runs first) places it with no new yes. A save of the program that held it stays on the path, announced; any
   * other bytes than K's there are a violation.
   * @param {any} fs @param {any[]} procs @param {string} trace
   */
  function afterClose(fs, procs, trace) {
    const K = readK(fs);
    if (!K || K.corrupt) return;
    const want = K.files.has(heldPath) ? K.files.get(heldPath).sha : 'absent';
    const digestAt = () => {
      const b = fs.peek(heldPath);
      return b === null ? 'absent' : sha(b);
    };
    const isSave = () => handKey !== null && fs.peek(heldPath) !== null && fs.peek(heldPath).toString('latin1') === handKey;
    if (digestAt() !== want && !isSave() && !lookup(fs).anomalies.some((a) => a.startsWith('placing incomplete'))) {
      addV('I4 a path left held holds bytes that are not agreed and no answer says placing-incomplete (end, the path still held)', trace);
    }
    fs.unblock();
    const r = /** @type {any} */ ({ who: 'F', kind: 'finish', pc: 'go', L: {} });
    runAlone(fs, r);
    finalChecks(fs, procs, `${trace} > CLOSED`, 'the next writing call, once the cause is gone', r.L.out ? [r.L.out] : []);
    neverNothing(fs, lookup(fs), `${trace} > CLOSED`);
    if (digestAt() !== want && !isSave()) addV('I5 the next writing call did not place a path left held, once its cause was gone', `${trace} > CLOSED`);
    if (lookup(fs).anomalies.some((a) => a.startsWith('placing incomplete'))) addStuck('state line left after the finish: placing incomplete', `${trace} > CLOSED`);
  }

  function runAlone(fs, p, limit = 2000) {
    let n = 0;
    while (p.pc !== null && n++ < limit) step(p, fs, (v) => addV(`I3 recovery: ${v}`, ''));
    if (p.pc !== null) addV('I5 recovery does not end', '');
  }

  function recoverAndProbe(fs, procs, trace, phase) {
    // A crash ends the program that held the path too, and the cause of a failed link: the finish meets neither.
    fs.unblock();
    finalChecks(fs, procs, trace, `${phase}, before the finish`);
    const r = { who: 'F', kind: 'finish', pc: 'go', L: {} };
    runAlone(fs, r);
    // A purge lock left by a crashed `undo --drop` stands until released; the next finish then cleans its aside files.
    if (fs.peek('.base/undone/purge.lock') !== null && SC.P) {
      fs.unlink('.base/undone/purge.lock');
      r.pc = 'go';
      r.L = {};
      runAlone(fs, r);
    }
    finalChecks(fs, procs, trace, `${phase}, after the finish`, r.L.out ? [r.L.out] : []);
    const lk2 = lookup(fs);
    for (const a of lk2.anomalies) addStuck(`state line left after the finish: ${a.split(':')[0]}`, trace);
    const K = readK(fs);
    if (!K || K.corrupt) return;
    const w = { who: 'W9', kind: 'writer', pc: 'print', L: { P: new Map([['z.md', B('Z9')]]) } };
    runAlone(fs, w);
    if (!w.L.out || !w.L.out.kind.startsWith('kept')) addStuck(`fresh keep after the finish: ${w.L.out ? `${w.L.out.kind} ${w.L.out.cause || ''}` : 'no outcome'}`, trace);
  }

  // A state is stored as the digest of its key: memory holds 27 characters a state, never the state.
  const keyOf = (st) => createHash('sha1').update(`${st.fs.key()}#${JSON.stringify(st.procs.map((p) => [p.pc, p.L, p.committed || 0, p.dead || 0]), keyReplacer)}#${st.killed || 0}`).digest('base64');
  let killed0 = 0;
  if (prefix) { // the first writer runs alone for `prefix` steps and dies: then every interleaving of the others
    const w = procs0.find((p) => p.who === 'W1');
    for (let k = 0; k < prefix && w.pc !== null; k++) step(w, fs0, () => {});
    if (w.pc === null) return { scenario: scen, done: true };
    w.dead = 1;
    killed0 = 1;
  }
  const start = { fs: fs0, procs: procs0, trace: prefix ? [`PREFIX ${prefix}`] : [], killed: killed0 };
  const seen = new Set([keyOf(start)]);
  let frontier = [start];
  const t0 = Date.now();
  while (frontier.length) {
    const nextF = [];
    for (const st of frontier) {
      if (++states > maxStates) {
        truncated = true;
        break;
      }
      const live = st.procs.filter((p) => p.pc !== null && !p.dead);
      if (!live.length) {
        if (st.killed) recoverAndProbe(st.fs.clone(), clone(st.procs), st.trace.join(' > '), 'end with a killed process');
        else finalChecks(st.fs, st.procs, st.trace.join(' > '), 'end');
        if (!st.killed && heldPath) afterClose(st.fs.clone(), clone(st.procs), st.trace.join(' > '));
        continue;
      }
      crashes++;
      if (!power) {
        recoverAndProbe(st.fs.clone(), clone(st.procs).map((p) => ({ ...p, dead: p.pc !== null ? 1 : 0 })), `${st.trace.join(' > ')} > CRASH`, 'machine crash');
      } else {
        const cs = st.fs.crashStates(power, cap);
        if (cs.capped) capped = true;
        for (const c of cs) {
          crashStatesN++;
          const K = readK(c);
          if (!K || K.corrupt) {
            addV('I3 a power cut leaves the agreed state unreadable', `${st.trace.join(' > ')} > POWER`);
            continue;
          }
          const okLines = [klines(readK(fs0)), ...st.procs.filter((p) => p.kind === 'writer' && p.L.printedOn).map((p) => agreedLinesOf(applyNamedFiles(kByLines.get(p.L.printedOn) || readK(fs0).files, p.L.P)))];
          if (!okLines.includes(klines(K))) addV('I3 a power cut leaves an agreed state that is neither old nor new', `${st.trace.join(' > ')} > POWER`);
          const procs = clone(st.procs).map((p) => ({ ...p, dead: p.pc !== null ? 1 : 0, committed: p.committed && headId(c) !== headId(fs0) ? p.committed : 0 }));
          recoverAndProbe(c, procs, `${st.trace.join(' > ')} > POWER`, 'power cut');
        }
      }
      for (let i = 0; i < st.procs.length; i++) {
        const p = st.procs[i];
        if (p.pc === null || p.dead) continue;
        const ns = { fs: st.fs.clone(), procs: clone(st.procs), trace: st.trace.concat(`${p.who}:${p.pc}`), killed: st.killed };
        const mover = ns.procs[i];
        step(mover, ns.fs, (v) => addV(`I3 ${v}`, ns.trace.join(' > ')));
        checkTransition(st, ns, mover, ns.trace.join(' > '));
        const k = keyOf(ns);
        if (!seen.has(k)) {
          seen.add(k);
          nextF.push(ns);
        }
        const writers = st.procs.filter((q) => ['writer', 'undo', 'return', 'purge'].includes(q.kind)).length;
        if (!st.killed && !power && (killAll || writers > 1 || SC.R) && p.kind !== 'hand') {
          const ks = { fs: st.fs.clone(), procs: clone(st.procs), trace: st.trace.concat(`KILL ${p.who}`), killed: 1 };
          ks.procs[i].dead = 1;
          const kk = keyOf(ks);
          if (!seen.has(kk)) {
            seen.add(kk);
            nextF.push(ks);
          }
        }
      }
    }
    if (truncated) break;
    frontier = nextF;
  }
  return {
    scenario: scen,
    power,
    killAll,
    prefix,
    states,
    crashes,
    crashStates: crashStatesN,
    capped,
    truncated,
    seconds: (Date.now() - t0) / 1000,
    violations: Object.fromEntries(violations),
    stuck: Object.fromEntries(stuck),
  };
}

/**
 * The stuck causes the design accepts: a `kept.lock` left by a crash inside its window, which a person removes (as
 * git's `index.lock`), and a save kept in the undone store, which the state line names until the person handles it.
 */
const ACCEPTED_STUCK = [/^fresh keep after the finish: refused busy$/, /^state line left after the finish: saves moved to the undone store$/];

/**
 * The stated limit of every candidate (verification of 3 December, section 1.2): a program that writes into a file it
 * opened before the placing can lose that write. Only the scenario `handfd` may show it, and only as this violation.
 */
const STATED_LIMIT = /^I2 a save was lost /;

/** What is wrong with a result: violations, unaccepted stuck states, a capped enumeration. Empty when it passes. */
export function problemsOf(res) {
  if (res.done) return [];
  const out = [];
  const where = `${res.scenario}${res.power ? ` --power ${res.power}` : ''}${res.killAll ? ' --kill-all' : ''}${res.prefix ? ` --prefix ${res.prefix}` : ''}`;
  for (const [k, v] of Object.entries(res.violations)) {
    if (res.scenario === 'handfd' && STATED_LIMIT.test(k)) continue;
    out.push(`${where}: ${v.count} x ${k}\n    ${v.example}`);
  }
  for (const [k, v] of Object.entries(res.stuck)) {
    const volume = res.scenario === 'nolinks' && /refused no hard links$/.test(k); // every keep there is refused, by design
    if (!volume && !ACCEPTED_STUCK.some((r) => r.test(k))) out.push(`${where}: stuck ${v.count} x ${k}\n    ${v.example}`);
  }
  if (res.capped) out.push(`${where}: the enumeration of power-cut states was capped, so this run checked a sample of them only (raise --cap)`);
  return out;
}

/** One line of a result, for the log of a run: states, crash states, time, and what is accepted. */
export function summaryOf(res) {
  if (res.done) return `${res.scenario} --prefix ${res.prefix}: the keep ends before this kill point`;
  const accepted = Object.entries(res.stuck).map(([k, v]) => `${v.count} ${k}`).join('; ');
  const limit = res.scenario === 'handfd' ? Object.entries(res.violations).map(([k, v]) => `${v.count} ${k} (stated limit)`).join('; ') : '';
  return `${res.scenario}${res.power ? ` --power ${res.power}` : ''}${res.killAll ? ' --kill-all' : ''}${res.prefix ? ` --prefix ${res.prefix}` : ''}: ${res.states} states, ${res.crashStates || res.crashes} crash states${res.truncated ? `, BOUNDED at ${res.states} states` : ''}${res.capped ? ', CAPPED' : ''}, ${res.seconds} s${accepted ? `; accepted: ${accepted}` : ''}${limit ? `; ${limit}` : ''}`;
}

if (isStartedScript(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  const res = checkScenario(args[0], { power: opt('--power'), killAll: args.includes('--kill-all'), prefix: Number(opt('--prefix') || 0), cap: Number(opt('--cap') || 1 << 14), maxStates: Number(opt('--max-states') || Infinity) });
  console.log(JSON.stringify(res, null, 1));
}
