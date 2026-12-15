// Hints (program §2.4): the nearest word to one the program does not know, by restricted Damerau-Levenshtein
// distance of at most 2, the commands of the 1.x line, and the nearest name of base data.

import { getEnglishMessages } from './messages.mjs';
import { cmpBytes } from './order.mjs';

// The commands of the 1.x line, each with the operation of 2.0 that took its place. A first word that is one of them
// is answered with that operation, whatever its distance (program §2.4, Hints).
const EARLIER_COMMANDS = new Map([
  ['init', 'start'],
  ['status', 'check'],
  ['validate', 'check'],
  ['doctor', 'check'],
  ['markers', 'check'],
  ['route', 'find'],
  ['discover', 'find'],
  ['inventory', 'find'],
  ['tools', 'find'],
  ['open', 'at'],
  ['context', 'at'],
  ['access', 'at'],
  ['table', 'at'],
  ['invoke', 'run'],
  ['propose', 'change'],
  ['changes', 'change'],
  ['approve', 'change'],
  ['commit', 'change'],
  ['build', 'change'],
  ['promote', 'change'],
  ['route-test', 'test'],
  ['route-eval', 'test'],
  ['sonde', 'test'],
  ['import', 'check'],
  ['studio', 'serve'],
  ['update', 'version'],
  ['whereis', 'version'],
]);
// `guide` is no command of 1.x but a habit of its readers: its hint is a whole call, built by the command line
// (program §2.4, Hints, step 1).

// Pre-2.0 commands and options retired during 2.0 development (X108c): each names its 2.0 replacement call.
const RETIRED_PRE_20 = new Map([
  ['apply', 'base change / base keep <witness>'],
  ['impact', 'base change --from <state>'],
  ['packages', 'base check --packages'],
  ['--effect', 'base allow'],
]);

/**
 * Whether a word is a retired 1.x or pre-2.0 word (X108c), returning its era and replacement call; or null.
 * @param {string} word @param {boolean} isFirstWord
 * @returns {{ era: '1.x' | 'pre-2.0', replacement: string } | null}
 */
export function retiredWordInfo(word, isFirstWord) {
  if (isFirstWord && EARLIER_COMMANDS.has(word)) {
    return { era: '1.x', replacement: `base ${EARLIER_COMMANDS.get(word)}` };
  }
  if ((isFirstWord || word.startsWith('--')) && RETIRED_PRE_20.has(word)) {
    return { era: 'pre-2.0', replacement: /** @type {string} */ (RETIRED_PRE_20.get(word)) };
  }
  return null;
}

/**
 * The restricted Damerau-Levenshtein distance (optimal string alignment) of two strings, on Unicode code points, when
 * it is at most `max`, and `max + 1` otherwise. Only distances up to 2 are ever used, so a pair whose lengths differ
 * by more than `max` is not compared, and the table stops at the first two rows that hold no value of `max` or less:
 * every later value is then above `max` too, since a step from row i reads rows i - 1 and i - 2 only and adds 0 or 1.
 *
 * @param {string} aStr
 * @param {string} bStr
 * @param {number} max
 * @returns {number}
 */
export function boundedDistance(aStr, bStr, max) {
  const a = Array.from(aStr);
  const b = Array.from(bStr);
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > max) return max + 1;
  let before = null; // row i - 2
  let prev = Int32Array.from({ length: n + 1 }, (_, j) => j); // row i - 1
  let prevOver = false; // row 0 holds 0
  for (let i = 1; i <= m; i++) {
    const row = new Int32Array(n + 1);
    row[0] = i;
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      row[j] = v;
      if (v < rowMin) rowMin = v;
    }
    const over = rowMin > max;
    if (over && prevOver) return max + 1;
    before = prev;
    prev = row;
    prevOver = over;
  }
  return Math.min(prev[n], max + 1);
}

/**
 * The nearest known word (program §2.4, Hints), or null. The first step that gives a word decides: a word of an
 * earlier release, for the first word; a slip of the hand among the candidates (distance 1 or 2, a word of three
 * characters or more).
 */
export function nearestWord(word, candidates, isFirstWord) {
  // A first word that holds a space was two words typed as one (`base "data guide"`): the steps are made for
  // its first segment, which is the nearest word itself when it is one of the candidates.
  if (isFirstWord && /\s/.test(word.trim()) && word.trim() !== '') {
    const first = word.trim().split(/\s+/)[0];
    if (candidates.includes(first)) return first;
    return nearestWord(first, candidates, true);
  }
  if (isFirstWord && EARLIER_COMMANDS.has(word)) return EARLIER_COMMANDS.get(word);
  let nearest = null;
  const length = Array.from(word).length;
  if (length >= 3) {
    // Two steps in a word of three or four characters change half of it: such a word is near too much
    // (`due` would be `edge`), so it is near a candidate at one step only.
    const farthest = length >= 5 ? 2 : 1;
    let bestDist = 3;
    for (const cand of candidates) {
      const dist = boundedDistance(word, cand, farthest);
      if (dist >= 1 && dist <= farthest) {
        if (dist < bestDist || (dist === bestDist && (nearest === null || cmpBytes(cand, nearest) < 0))) {
          bestDist = dist;
          nearest = cand;
        }
      }
    }
  }
  // An option written with a word too many before its own (`--allow-write` for `--write`): the option that is
  // `--` and the last segment of the word after its last `-` (program §2.4, Hints, step 4).
  if (nearest === null && word.startsWith('--')) {
    const last = word.slice(word.lastIndexOf('-') + 1);
    if (last !== '' && word !== `--${last}` && candidates.includes(`--${last}`)) nearest = `--${last}`;
  }
  return nearest;
}

/**
 * The sentence of a hint: the message `R01 hint`, a space, the word and a question mark. A table that lacks
 * the message prints it in English, and ` [en]` then stands after the whole sentence, so that the word it
 * proposes can be copied as printed (program §7.4).
 */
export function hintSentence(nearest, catalog) {
  if (!nearest) return null;
  const english = catalog.isFallback('R01 hint');
  const msg = english ? getEnglishMessages().get('R01 hint') : catalog.get('R01 hint');
  return `${msg} ${nearest}?${english ? ' [en]' : ''}`;
}

/** The hint of an unknown word: the sentence that names the nearest of its candidates, or null where none is near. */
export function computeHint(word, candidates, isFirstWord, catalog) {
  return hintSentence(nearestWord(word, candidates, isFirstWord), catalog);
}

/**
 * The pages of the guide that a name given to `base data` reads (program §3.2, The names of a page of the guide): the
 * page whose path the name is; else every page of which the name is a shorter name, that is its path with one or more
 * of four parts left out: `guide/` at its start, the folder of its group (the first folder after `guide/`, where
 * another folder follows it), `/SKILL.md` at its end and, for a page that is a file of its own (its file is neither
 * `SKILL.md` nor `AGENTS.md`), `.md` at its end: `grammar-card` reads `guide/grammar-card.md`. In the order of their
 * bytes; one page is read, several are refused with the calls that read each.
 */
export function guidePagesNamed(name, guidePaths) {
  if (guidePaths.includes(name)) return [name];
  return guidePaths.filter((p) => guideShortNames(p).has(name)).sort(cmpBytes);
}

function guideShortNames(path) {
  const rest = path.split('/').slice(1);
  const names = new Set();
  const group = rest.length >= 3; // `shape` in shape/correct-a-mistake/SKILL.md, never `shape` in shape/AGENTS.md
  const file = rest[rest.length - 1];
  const skill = rest.length >= 2 && file === 'SKILL.md';
  const own = file.endsWith('.md') && file !== 'SKILL.md' && file !== 'AGENTS.md'; // grammar-card.md, never an AGENTS.md
  for (const dropGuide of [false, true]) {
    for (const dropGroup of group ? [false, true] : [false]) {
      for (const dropSkill of skill ? [false, true] : [false]) {
        for (const dropMd of own ? [false, true] : [false]) {
          let segs = rest.slice(dropGroup ? 1 : 0, dropSkill ? -1 : undefined);
          if (dropMd) segs[segs.length - 1] = segs[segs.length - 1].slice(0, -3);
          if (!dropGuide) segs = ['guide', ...segs];
          names.add(segs.join('/'));
        }
      }
    }
  }
  return names;
}

/**
 * The nearest name of `base data`, for the hint of a name it does not know (program §2.4, Hints, step 2: a name of
 * `data` cut short). For a name that starts with `guide/`: the path of the guide that it is, or the first, in the
 * order of their bytes, that the name leads to: a path below it, the page `<name>.md`, a path that holds its last
 * segment (or that segment without `.md`) as a folder, or a page `<segment>.md`. The four criteria are tried in this
 * order, and the first that gives a page decides. A file name that many pages share (`SKILL.md`, `AGENTS.md`) is no
 * folder, so it leads nowhere by itself: in place of the last criterion, the page that ends with the segment before
 * it and that file name (`guide/correct-a-mistake/SKILL.md`). Then a slip of the hand.
 */
export function nearestDataName(name, dataNames, guidePaths) {
  const guidePage = (given) => {
    const stem = given.replace(/\/+$/, '');
    const last = stem.slice(stem.lastIndexOf('/') + 1);
    const sorted = [...guidePaths].sort(cmpBytes);
    if (sorted.includes(stem)) return stem;
    const folders = (p) => p.split('/').slice(1, -1);
    const pageName = (p) => p.slice(p.lastIndexOf('/') + 1);
    const shared = sorted.filter((p) => pageName(p) === last + '.md').length > 1;
    const segs = stem.split('/');
    const prev = segs.length > 2 ? segs[segs.length - 2] : null;
    const sharedFile = prev !== null && sorted.filter((p) => pageName(p) === last).length > 1;
    // The criteria are tried in this order; the first that gives a page decides, and the order of the bytes
    // only chooses within it, so that `guide/x/SKILL` leads to `guide/x/SKILL.md` and not to another SKILL.md.
    const criteria = [
      (p) => p.startsWith(stem + '/'),
      (p) => p === stem + '.md',
      (p) => folders(p).includes(last) || (last.endsWith('.md') && folders(p).includes(last.slice(0, -3))),
      (p) => !shared && pageName(p) === last + '.md',
      (p) => sharedFile && p.endsWith(`/${prev}/${last}`),
    ];
    for (const test of criteria) {
      const found = sorted.find(test);
      if (found !== undefined) return found;
    }
    return null;
  };
  if (name.startsWith('guide/')) {
    const page = guidePage(name);
    if (page !== null) return page;
  }
  // A data file named without its ending (`operations` for `operations.tsv`).
  const longer = [...dataNames].sort(cmpBytes).find((n) => name !== '' && n.startsWith(name + '.'));
  if (longer) return longer;
  // A page of the guide named without `guide/` (`propose-adoption`, the word that `base guide <page>` was given):
  // the same search for `guide/<name>`, so that the hint names a page that `base data` reads.
  if (!name.startsWith('guide/') && name.replace(/\/+$/, '') !== '') {
    const page = guidePage(`guide/${name}`);
    if (page !== null) return page;
  }
  return nearestWord(name, [...dataNames, ...guidePaths], false);
}
