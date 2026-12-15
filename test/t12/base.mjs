// The base relations of the Datalog annex for one state of the exhaustive search (test/t12/universe.mjs). Each base
// relation is what a reader gives in its stratum, with every test run on everything (the annex keeps the findings of
// its own domain). A place is written `<id>@line`; a finding's unit is the id of a thing, a reference, a file, or
// the folder `k`.

import { pinEqual } from './universe.mjs';

/**
 * @typedef {import('./universe.mjs').AbstractState} AbstractState
 * @typedef {import('./universe.mjs').ThingSlot} ThingSlot
 * @typedef {Map<string, string[][]>} Base
 */

export const FA = 'AGENTS.md';
export const FK = 'k/AGENTS.md';
export const FS = 'k/s/SKILL.md';
/** @param {AbstractState} s */
export const feOf = (s) => (s.fe === null ? null : `k/${s.fe.split(' ')[0]}`);

/**
 * Each thing: its file, whether it stands in the folder k, its kind, the reference its feature writes, and what
 * that reference names.
 */
const THINGS = {
  '.#r1': { file: FA, inK: false, kind: 'rule', ref: 'r1.applies', names: 'k', line: 'scope' },
  w1: { file: FA, inK: false, kind: 'way', ref: 'w1.follows', names: 'k/s', line: 'follows' },
  'k#r2': { file: FK, inK: true, kind: 'rule', ref: 'r2.applies', names: 'k/s', line: 'scope' },
  'k#r3': { file: FK, inK: true, kind: 'rule', ref: 'r3.replaces', names: '.#r1', line: 'replaces' },
  'k/s': { file: FS, inK: true, kind: 'way', ref: 'w2.follows', names: 'w1', line: 'follows' },
};

/** @param {AbstractState} s @param {string} id @returns {ThingSlot | null} */
export function slotOf(s, id) {
  if (id === '.#r1') return s.fa.r1;
  if (id === 'w1') return s.fa.w1;
  if (id === 'k/s') return s.fs?.w2 ?? null;
  return (id === 'k#r2' ? s.fk?.r2 : s.fk?.r3) ?? null;
}

/** A file is read for its things unless it is missing or stopped at E230 or E250. @param {AbstractState} s @param {string} f */
function readable(s, f) {
  if (f === FA) return s.fa.status !== 'e230';
  if (f === FK) return s.fk !== null && s.fk.status !== 'e230';
  return s.fs !== null && s.fs.status !== 'e250';
}

/** The things a state holds, with their slots and their parts. @param {AbstractState} s */
function thingsIn(s) {
  return Object.entries(THINGS)
    .map(([id, t]) => ({ id, ...t, part: t.inK && s.fk !== null ? 'k' : '.', slot: slotOf(s, id) }))
    .filter((t) => t.slot !== null && readable(s, t.file));
}

/** Collects tuples by relation. */
class Facts {
  constructor() {
    /** @type {Base} */
    this.base = new Map();
  }

  /** @param {string} name @param {...string} args */
  add(name, ...args) {
    const list = this.base.get(name) ?? [];
    list.push(args);
    this.base.set(name, list);
  }
}

/** The root, the folder k and the entries, by where they stand. @param {AbstractState} s @param {Facts} b */
function stratum0(s, b) {
  const fe = feOf(s);
  const files = [...(s.fk ? [FK] : []), ...(s.fs ? [FS] : []), ...(fe ? [fe] : [])];
  const inK = ['k', 'k#r2', 'k#r3', 'k/s', 'r2.applies', 'r3.replaces', 'w2.follows', ...files];
  const atRoot = ['.', FA, '.#r1', 'w1', 'r1.applies', 'w1.follows', 'adopts', 'mounts'];
  for (const x of [...atRoot, ...inK]) b.add('at_or_below', x, '.');
  for (const x of inK) b.add('at_or_below', x, 'k');
  for (const f of [FA, ...files]) b.add('at_or_below', f, f);
  b.add('stands_in', FA, '.');
  b.add('stands_in', 'k', '.');
  b.add('file_class', FA, 'face');
  b.add('part', '.');
  b.add('face_of', FA, '.');
  b.add('part_chain', '.', '.');
  if (s.fa.status !== 'e230') b.add('declared', '.');
  if (fe) {
    b.add('stands_in', fe, 'k');
    b.add('file_class', fe, 'information');
  }
  if (s.fs) {
    b.add('stands_in', 'k/s', 'k');
    b.add('stands_in', FS, 'k/s');
    b.add('file_class', FS, 'skill');
  }
  if (!s.fk) return;
  b.add('stands_in', FK, 'k');
  b.add('file_class', FK, 'face');
  b.add('part', 'k');
  b.add('face_of', FK, 'k');
  b.add('part_chain', 'k', 'k');
  if (declaredK(s)) b.add('declared', 'k');
  else b.add('part_chain', '.', 'k');
}

/** @param {AbstractState} s */
const declaredK = (s) => s.fk !== null && s.fk.status !== 'e230' && s.fk.declared;

/** Stage 1: the entry of k. @param {AbstractState} s @param {Facts} b */
function stratum1(s, b) {
  const fe = feOf(s);
  if (s.fe === 'Agent.md') {
    b.add('f1', 'E105', `${fe}`, 'entry', `${fe}`);
    b.add('rename_reserved', `${fe}`);
  } else if (s.fe === 'x.md unreadable') {
    b.add('f1', 'E116', `${fe}`, 'entry', `${fe}`);
  }
}

/** Stage 2: file faults, item faults, things, references as written. @param {AbstractState} s @param {Facts} b */
function stratum2(s, b) {
  for (const [f, status] of [[FA, s.fa.status], [FK, s.fk?.status], [FS, s.fs?.status]]) {
    if (status === 'e201') b.add('raw2', 'E201', `${f}@line`, 'file', `${f}`, `${f}`);
    if (status === 'e230' || status === 'e250') b.add('raw2', status.toUpperCase(), `${f}`, 'file', `${f}`, `${f}`);
  }
  for (const [id, t] of Object.entries(THINGS)) b.add('inside', id, t.file);
  things2(s, b);
  if (s.fa.status === 'e230') return;
  if (s.fa.adopts !== null) {
    reference(b, 'adopts', s.fa.adopts, FA);
    b.add('adopts_line', '.', 'adopts');
  }
  if (s.fa.mounts !== null) {
    reference(b, 'mounts', 'k', FA);
    b.add('mount_line', 'mounts', 'k');
  }
}

/** Stage 2 on the things: kinds, files, parts, item faults, the line of each feature. @param {AbstractState} s @param {Facts} b */
function things2(s, b) {
  for (const t of thingsIn(s)) {
    const slot = /** @type {ThingSlot} */ (t.slot);
    b.add('thing_kind', t.id, t.kind);
    b.add('thing_file', t.id, t.file);
    b.add('part_of', t.id, t.part);
    if (slot.out) b.add('raw2', 'E212', `${t.id}@line`, 'item', t.id, t.file);
    if (!slot.opt) continue;
    reference(b, t.ref, t.names, t.id);
    if (t.line === 'scope') b.add('scope_line', t.id, t.ref);
    else if (t.line === 'replaces') b.add('replaces_line', t.id, t.ref);
    else b.add('feeding', t.id, t.ref);
  }
}

/** @param {Facts} b @param {string} r @param {string} names @param {string} holder */
function reference(b, r, names, holder) {
  b.add('reference', r);
  b.add('ref_place', r, `${r}@line`);
  b.add('ref_names', r, names);
  b.add('inside', r, holder);
}

/**
 * Stratum 3b: what the resolver gives each reference, a reference out of the package (E324), the mount line (E320,
 * E322). @param {AbstractState} s @param {Facts} b
 */
function stratum3b(s, b) {
  const exists = new Set([...thingsIn(s).map((t) => t.id), ...(s.fk ? ['k'] : [])]);
  const refs = [...thingsIn(s).filter((t) => /** @type {ThingSlot} */ (t.slot).opt).map((t) => ({ r: t.ref, names: t.names, unit: t.id, inK: t.inK }))];
  if (s.fa.status !== 'e230' && s.fa.adopts !== null) refs.push({ r: 'adopts', names: s.fa.adopts, unit: 'adopts', inK: false });
  for (const { r, names, unit, inK } of refs) {
    b.add('refusal_unit', r, 'item', unit);
    if (exists.has(names)) {
      b.add('resolver_target', r, names);
      if (inK && declaredK(s) && !names.startsWith('k')) b.add('raw3b', 'E324', `${r}@line`, 'package', 'k');
    } else {
      b.add('resolver_refuses', r, 'E302');
    }
  }
  mountLine(s, b);
}

/** E320 and E322: the mount line of the root and the face of k. @param {AbstractState} s @param {Facts} b */
function mountLine(s, b) {
  const mounted = s.fa.status !== 'e230' && s.fa.mounts !== null;
  if (mounted && !declaredK(s)) {
    if (s.fk === null && s.fs === null && s.fe === null) b.add('raw3b', 'E320', 'mounts@line', 'item', 'mounts');
    else b.add('raw3b', 'E320', 'mounts@line', 'package', 'k');
  }
  if (!mounted && declaredK(s)) b.add('raw3b', 'E322', FK, 'package', 'k');
}

/**
 * The base relations of a state.
 * @param {AbstractState} s
 * @returns {Base}
 */
export function baseOf(s) {
  const b = new Facts();
  stratum0(s, b);
  stratum1(s, b);
  stratum2(s, b);
  stratum3b(s, b);
  if (s.fa.status !== 'e230' && s.fa.mounts !== null && !pinEqual(s, s.fa.mounts)) b.add('pin_differs', 'k');
  return b.base;
}
