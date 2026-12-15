// The normaliser of the reader (format 3.3): NFD, NFKD, NFC, NFKC and the test for form C, computed from the suite's
// tables by the algorithms of Unicode Standard Annex 15, never by the runtime. Hangul syllables are computed. A code
// point the tables do not hold has combining class 0 and neither decomposes nor composes, so it acts as a starter
// that blocks: the form C test of a whole text then equals the test of each run between such code points.

/**
 * @typedef {Object} NormalisationData the tables of one identity, already cut at its version
 * @property {(cp: number) => number} ccc the canonical combining class of a code point (0 where none is given)
 * @property {Map<number, { compat: boolean, to: number[] }>} decomp the one-step decompositions
 * @property {Map<number, number>} pairs `a * 0x110000 + b` -> the primary composite of a and b
 * @property {Set<number>} excluded the full composition exclusions
 * @typedef {Object} Normaliser
 * @property {(s: string) => string} nfd
 * @property {(s: string) => string} nfkd
 * @property {(s: string) => string} nfc
 * @property {(s: string) => string} nfkc
 * @property {(s: string) => boolean} isNfc
 */

const S_BASE = 0xac00;
const L_BASE = 0x1100;
const V_BASE = 0x1161;
const T_BASE = 0x11a7;
const L_COUNT = 19;
const V_COUNT = 21;
const T_COUNT = 28;
const N_COUNT = V_COUNT * T_COUNT;
const S_COUNT = L_COUNT * N_COUNT;
const PAIR = 0x110000;

const YES = 0;
const NO = 1;
const MAYBE = 2;

/**
 * A string from code points, in slices, so that no call takes more arguments than a runtime allows.
 * @param {number[]} cps
 * @returns {string}
 */
function fromCodePoints(cps) {
  let out = '';
  for (let i = 0; i < cps.length; i += 4096) out += String.fromCodePoint(...cps.slice(i, i + 4096));
  return out;
}

/**
 * The full decompositions of every code point with a mapping, the mappings applied until none is left.
 * @param {NormalisationData['decomp']} decomp
 * @param {boolean} compat whether compatibility mappings apply too
 * @returns {Map<number, number[]>}
 */
function fullDecompositions(decomp, compat) {
  /** @type {Map<number, number[]>} */
  const full = new Map();
  /** @param {number} cp @returns {number[]} */
  const expand = (cp) => {
    const known = full.get(cp);
    if (known) return known;
    const d = decomp.get(cp);
    if (!d || (d.compat && !compat)) return [cp];
    const out = d.to.flatMap(expand);
    full.set(cp, out);
    return out;
  };
  for (const cp of decomp.keys()) expand(cp);
  return full;
}

/**
 * Sorts each run of non-starters by combining class, keeping the order of equal classes (canonical ordering).
 * @param {number[]} cps
 * @param {(cp: number) => number} ccc
 */
function canonicalOrder(cps, ccc) {
  let i = 0;
  while (i < cps.length) {
    if (ccc(cps[i]) === 0) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < cps.length && ccc(cps[j]) !== 0) j++;
    if (j - i > 1) {
      const run = cps.slice(i, j).sort((x, y) => ccc(x) - ccc(y));
      for (let k = 0; k < run.length; k++) cps[i + k] = run[k];
    }
    i = j;
  }
}

/**
 * Canonical composition (UAX 15, D117), in place: each character that is not blocked from the last starter and
 * forms a primary composite with it replaces that starter.
 * @param {number[]} cps a canonically ordered decomposition
 * @param {(cp: number) => number} ccc
 * @param {(a: number, b: number) => number} compose the composite of a and b, or -1
 * @returns {number[]}
 */
function canonicalCompose(cps, ccc, compose) {
  /** @type {number[]} */
  const out = [];
  let starter = -1;
  let last = 0;
  for (const cp of cps) {
    const c = ccc(cp);
    if (starter >= 0 && (starter === out.length - 1 || (last !== 0 && last < c))) {
      const composite = compose(out[starter], cp);
      if (composite >= 0) {
        out[starter] = composite;
        continue;
      }
    }
    if (c === 0) starter = out.length;
    out.push(cp);
    last = c;
  }
  return out;
}

/**
 * @typedef {Object} Prepared the tables of a normaliser, with the full decompositions computed once
 * @property {(cp: number) => number} ccc
 * @property {Map<number, number>} pairs
 * @property {Set<number>} excluded
 * @property {Map<number, number[]>} canonical the full canonical decompositions
 * @property {Map<number, number[]>} compatible the full compatibility decompositions
 * @property {Set<number>} maybeC the code points that may change a text in form C: those that may compose with
 *   the character before them (the Hangul vowels and trailing consonants included), and those whose decomposition
 *   starts with one (since Unicode 16.0.0: U+16D68 is U+16D67 U+16D67, and U+16D63 U+16D67 composes)
 * @property {Set<number>} maybeK the same for form KC, with every code point that has a decomposition added
 */

/**
 * The decomposition of a text, canonically ordered; Hangul syllables are decomposed by computation.
 * @param {Prepared} p
 * @param {string} s
 * @param {Map<number, number[]>} full the canonical or the compatibility decompositions
 * @returns {number[]}
 */
function decompose(p, s, full) {
  /** @type {number[]} */
  const out = [];
  for (const ch of s) {
    const cp = /** @type {number} */ (ch.codePointAt(0));
    const si = cp - S_BASE;
    const d = full.get(cp);
    if (si >= 0 && si < S_COUNT) {
      out.push(L_BASE + Math.floor(si / N_COUNT), V_BASE + Math.floor((si % N_COUNT) / T_COUNT));
      if (si % T_COUNT !== 0) out.push(T_BASE + (si % T_COUNT));
    } else if (d) {
      for (const x of d) out.push(x);
    } else {
      out.push(cp);
    }
  }
  canonicalOrder(out, p.ccc);
  return out;
}

/**
 * The primary composite of two code points, or -1; Hangul syllables are composed by computation.
 * @param {Map<number, number>} pairs
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function composePair(pairs, a, b) {
  const li = a - L_BASE;
  const vi = b - V_BASE;
  if (li >= 0 && li < L_COUNT && vi >= 0 && vi < V_COUNT) return S_BASE + (li * V_COUNT + vi) * T_COUNT;
  const si = a - S_BASE;
  const ti = b - T_BASE;
  if (si >= 0 && si < S_COUNT && si % T_COUNT === 0 && ti > 0 && ti < T_COUNT) return a + ti;
  return pairs.get(a * PAIR + b) ?? -1;
}

/**
 * The quick check of UAX 15: YES when the text is surely in the form, NO when it surely is not, else MAYBE.
 * @param {Prepared} p
 * @param {string} s
 * @param {Set<number>} maybe maybeC or maybeK
 * @returns {number}
 */
function quickCheck(p, s, maybe) {
  let last = 0;
  let result = YES;
  for (const ch of s) {
    const cp = /** @type {number} */ (ch.codePointAt(0));
    const c = p.ccc(cp);
    if ((c !== 0 && last > c) || p.excluded.has(cp)) return NO;
    if (maybe.has(cp)) result = MAYBE;
    last = c;
  }
  return result;
}

/**
 * A text in form C or KC.
 * @param {Prepared} p
 * @param {string} s
 * @param {boolean} compat
 * @returns {string}
 */
function composed(p, s, compat) {
  if (isAscii(s) || quickCheck(p, s, compat ? p.maybeK : p.maybeC) === YES) return s;
  const cps = decompose(p, s, compat ? p.compatible : p.canonical);
  return fromCodePoints(canonicalCompose(cps, p.ccc, (a, b) => composePair(p.pairs, a, b)));
}

/**
 * Whether every code unit of a string is below U+0080: such a string is in every normalisation form.
 * @param {string} s
 * @returns {boolean}
 */
export function isAscii(s) {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 0x7f) return false;
  return true;
}

/**
 * The normaliser over the tables of one identity.
 * @param {NormalisationData} data
 * @returns {Normaliser}
 */
export function createNormaliser(data) {
  const canonical = fullDecompositions(data.decomp, false);
  const compatible = fullDecompositions(data.decomp, true);
  const maybeC = new Set([...data.pairs.keys()].map((key) => key % PAIR));
  for (let cp = V_BASE; cp < V_BASE + V_COUNT; cp++) maybeC.add(cp);
  for (let cp = T_BASE + 1; cp < T_BASE + T_COUNT; cp++) maybeC.add(cp);
  for (const [cp, d] of canonical) if (maybeC.has(d[0])) maybeC.add(cp);
  const maybeK = new Set([...maybeC, ...compatible.keys()]);
  /** @type {Prepared} */
  const p = { ccc: data.ccc, pairs: data.pairs, excluded: data.excluded, canonical, compatible, maybeC, maybeK };
  return {
    nfd: (s) => (isAscii(s) ? s : fromCodePoints(decompose(p, s, canonical))),
    nfkd: (s) => (isAscii(s) ? s : fromCodePoints(decompose(p, s, compatible))),
    nfc: (s) => composed(p, s, false),
    nfkc: (s) => composed(p, s, true),
    isNfc: (s) => {
      if (isAscii(s)) return true;
      const quick = quickCheck(p, s, maybeC);
      return quick === MAYBE ? composed(p, s, false) === s : quick === YES;
    },
  };
}
