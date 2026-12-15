// The states of the exhaustive search of T12, up to the bound of PREUVES 5.1 item 12: two parts (the root and `k`),
// three rules, two ways of working of which one follows the other, one package (`k`, when its face declares it).
// A state is four slots, each a file with a content drawn from a finite alphabet: the root face `AGENTS.md`, the
// face `k/AGENTS.md`, the skill file `k/s/SKILL.md`, and one more entry of `k` (a misnamed face `k/Agent.md`, an
// unreadable `k/x.md`, or a plain `k/x.md`). The base relations of the annex are computed from the slots: what a
// test raises in a file depends on that file's slot alone, and what the resolver gives on which things exist.
//
// Where the things stand: rule r1 and way w1 in the root face; rules r2 and r3 in the face of k; way w2 in the
// skill folder k/s (in part k when k has a face, in the root part otherwise, so that a rename that G4 covers can
// change its chain). Their features: r1 `Applies to: k`; r2 `Applies to: s`; r3 `Replaces: ..#r1` (r1 has
// `May be replaced.`); w1 `Follows: k/s`; w2 `Follows: ../../w1`; the root's head `Adopts: k` or `Adopts: k#r3`, and
// `Mounts: k` with a pin of one of two contents of the folder k (K0, K1), so that a pin is equal exactly when the
// folder holds those bytes.

/**
 * @typedef {'ok' | 'e201' | 'e230'} FaceStatus e201: out as a file, its head still read; e230: nothing read
 * @typedef {{ out: boolean, text: number, opt: boolean }} ThingSlot `opt`: the feature of the thing (scope,
 *   replacement or `Follows:` line) is written
 * @typedef {{ status: FaceStatus, adopts: string | null, mounts: string | null, r1: ThingSlot | null,
 *   w1: ThingSlot | null }} RootSlot
 * @typedef {{ status: FaceStatus, declared: boolean, r2: ThingSlot | null, r3: ThingSlot | null }} KSlot
 * @typedef {{ status: 'ok' | 'e201' | 'e250', w2: ThingSlot | null }} SkillSlot e250: a header never closed, nothing read
 * @typedef {'Agent.md' | 'x.md unreadable' | 'x.md'} EntrySlot
 * @typedef {{ fa: RootSlot, fk: KSlot | null, fs: SkillSlot | null, fe: EntrySlot | null }} AbstractState
 * @typedef {{ fa: RootSlot[], fk: Array<KSlot | null>, fs: Array<SkillSlot | null>, fe: Array<EntrySlot | null> }} Alphabet
 */

/**
 * The contents of a thing: missing, out, or there with or without its feature, in one or two texts.
 * @param {boolean} texts whether a thing that is not out has two texts @param {boolean} [bare] whether it may be
 *   there without its feature
 * @returns {Array<ThingSlot | null>}
 */
function thingSlots(texts, bare = true) {
  /** @type {Array<ThingSlot | null>} */
  const out = [null, { out: true, text: 0, opt: false }];
  for (const opt of bare ? [false, true] : [true]) for (const text of texts ? [0, 1] : [0]) out.push({ out: false, text, opt });
  return out;
}

/** A thing of a file that is out whole: only whether it is there counts. */
const PRESENT = /** @type {Array<ThingSlot | null>} */ ([null, { out: false, text: 0, opt: false }]);

/**
 * Every combination of the values of some fields.
 * @param {Record<string, readonly unknown[]>} dims @returns {Array<Record<string, unknown>>}
 */
function product(dims) {
  /** @type {Array<Record<string, unknown>>} */
  let all = [{}];
  for (const [name, values] of Object.entries(dims)) all = all.flatMap((o) => values.map((v) => ({ ...o, [name]: v })));
  return all;
}

/** The contents of the folder k that the two pins name. */
const K_PINNED = ['K0', 'K1'];

/**
 * The alphabet of each slot. `full` is the bound of PREUVES. `small` is the sample that runs at every commit: one
 * text per rule, a thing there only with its feature, fewer head lines, no plain entry in k.
 * @param {'full' | 'small'} bound
 * @returns {Alphabet}
 */
export function alphabet(bound) {
  const full = bound === 'full';
  const heads = { adopts: full ? [null, 'k', 'k#r3'] : [null, 'k#r3'], mounts: full ? [null, ...K_PINNED] : [null, 'K0'] };
  const fa = [
    { status: 'e230', adopts: null, mounts: null, r1: null, w1: null },
    ...product({ status: ['e201'], ...heads, r1: full ? PRESENT : [PRESENT[1]], w1: full ? PRESENT : [PRESENT[1]] }),
    ...product({ status: ['ok'], ...heads, r1: thingSlots(false, full), w1: thingSlots(false, full) }),
  ];
  const fk = [
    null,
    { status: 'e230', declared: false, r2: null, r3: null },
    ...product({ status: ['e201'], declared: [false, true], r2: full ? PRESENT : [PRESENT[1]], r3: full ? PRESENT : [PRESENT[1]] }),
    ...product({ status: ['ok'], declared: [false, true], r2: thingSlots(full, full), r3: thingSlots(full, full) }),
  ];
  const fs = [
    null,
    { status: 'e250', w2: null },
    { status: 'e201', w2: PRESENT[1] },
    ...product({ status: ['ok'], w2: thingSlots(true, full).slice(1) }),
  ];
  return {
    fa: /** @type {RootSlot[]} */ (fa),
    fk: /** @type {Array<KSlot | null>} */ (fk),
    fs: /** @type {Array<SkillSlot | null>} */ (fs),
    fe: full ? [null, 'Agent.md', 'x.md unreadable', 'x.md'] : [null, 'Agent.md', 'x.md unreadable'],
  };
}

/**
 * Whether the folder k holds the content a pin names: K0 and K1 are the face of k declared, not out, with r2 and r3
 * there, and the skill file with w2, each not out, with no feature, all in text 0 (K0) or 1 (K1), and no other
 * entry.
 * @param {AbstractState} s @param {string} name
 */
export function pinEqual(s, name) {
  const text = K_PINNED.indexOf(name);
  const { fk, fs } = s;
  if (fk === null || fk.status !== 'ok' || !fk.declared || fs === null || fs.status !== 'ok' || s.fe !== null) return false;
  return [fk.r2, fk.r3, fs.w2].every((t) => t !== null && !t.out && !t.opt && t.text === text);
}
