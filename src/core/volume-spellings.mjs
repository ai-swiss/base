// The spellings under which some volume opens a path it holds (specs/program.md 4.3, the door key): what the server
// door must refuse and what a drafted harness setting must ask or deny. Each change of a segment takes its choices
// from a source given to it: a seeded one draws mixes for the cases, a fixed one gives the decisive spellings that
// `connect --settings` judges a draft by.

/**
 * @typedef {object} Choices
 * @property {(n: number) => number} int a whole number in [0, n)
 * @property {<T>(list: readonly T[]) => T} pick
 * @property {(p: number) => boolean} chance
 */

/** The 8.3 short name Windows would give a long name. @param {string} name */
function shortName(name) {
  const dot = name.lastIndexOf('.');
  const letters = (/** @type {string} */ s) => s.normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const ext = dot > 0 ? letters(name.slice(dot + 1)).slice(0, 3) : '';
  const base = letters(dot > 0 ? name.slice(0, dot) : name).slice(0, 6) || 'X';
  return ext === '' ? `${base}~1` : `${base}~1.${ext}`;
}

/** Changes of one segment, each a spelling that some volume opens as the segment. @type {Array<(s: string, r: Choices) => string>} */
export const SEGMENT = [
  (s, r) => [...s].map((c) => (r.chance(0.5) ? c.toUpperCase() : c.toLowerCase())).join(''), // APFS, NTFS
  (s) => s.normalize('NFD'), // APFS, HFS+
  (s, r) => s + r.pick(['.', ' ', '. ', ' .', '..']), // Win32
  (s) => s.replaceAll('i', 'ı'), // NTFS upper-cases ı as I
  (s, r) => { const at = r.int(s.length + 1); return s.slice(0, at) + r.pick(['‌', '‍', '‎', '﻿', '‪']) + s.slice(at); }, // HFS+
  (s) => s.replaceAll('k', 'K').replaceAll('s', 'ſ'), // APFS: the Kelvin sign and the long s fold to k and s
  (s) => s.replaceAll('ss', 'ß').replaceAll('SS', 'ẞ'), // APFS folds ß to ss
  (s) => s.replaceAll('ß', 'ss').replaceAll('ﬁ', 'fi'), // and ﬁ to fi
  (s) => s.replaceAll('fi', 'ﬁ'),
  (s) => shortName(s), // Windows 8.3
  (s, r) => s + r.pick(['::$DATA', ':x', ':$DATA']), // NTFS streams
];

/** A fixed source of choices: the `k`-th of each list and each position, letters alternating in case. @param {number} k @returns {Choices} */
function fixed(k) {
  let n = k;
  return { int: (m) => n++ % m, pick: (list) => list[n++ % list.length], chance: () => n++ % 2 === 0 };
}

/** How many fixed sources each change is played with: enough to give each choice of the longest list once. */
const FIXED_DRAWS = 5;

/**
 * The decisive spellings of a path: the path itself, then each change on one segment at a time, played with each fixed
 * source. A function of the path alone.
 * @param {string} path
 * @returns {string[]}
 */
export function decisiveSpellings(path) {
  const segments = path.split('/');
  const out = new Set([path]);
  for (const change of SEGMENT) {
    for (let at = 0; at < segments.length; at++) {
      for (let k = 0; k < FIXED_DRAWS; k++) out.add(segments.map((s, i) => (i === at ? change(s, fixed(k)) : s)).join('/'));
    }
  }
  return [...out];
}
