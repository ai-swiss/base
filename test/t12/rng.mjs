// A seeded random source (mulberry32): the same seed draws the same folder and the same edit on every machine, so
// that a seed printed with a failure replays it.

/**
 * @typedef {object} Rng
 * @property {() => number} next a number in [0, 1)
 * @property {(n: number) => number} int a whole number in [0, n)
 * @property {<T>(list: readonly T[]) => T} pick
 * @property {(p: number) => boolean} chance
 */

/**
 * @param {number} seed a whole number of 32 bits
 * @returns {Rng}
 */
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (/** @type {number} */ n) => Math.floor(next() * n);
  return {
    next,
    int,
    pick: (list) => {
      if (list.length === 0) throw new Error('test/t12/rng.mjs: pick from an empty list');
      return list[int(list.length)];
    },
    chance: (p) => next() < p,
  };
}

/**
 * The seed of one pair, from the seed of the run, the kind of unit and the number of the pair.
 * @param {number} run @param {number} kind @param {number} index
 * @returns {number}
 */
export function pairSeed(run, kind, index) {
  let h = (Math.imul(run >>> 0, 0x9e3779b1) ^ Math.imul(kind + 1, 0x85ebca6b) ^ Math.imul(index + 1, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
}
