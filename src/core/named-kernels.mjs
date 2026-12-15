// The kernel in a print (CONCEPTION 5, item 1, the named line): where the lines of a kernel of `kernels.tsv` stand
// whole in what a print of `change` shows, it shows one line for them, the named line of the row, its digest and the
// call that prints the text whole, so that a first agreement prints each line of a new file once and the kernel as
// one line. A withdrawn text is named too, so that the replace that repairs it prints as two named lines. The JSON
// form keeps every byte; this is the text form's.

import { callText } from './next.mjs';
import { kernelTexts, withdrawnKernels } from './kernels.mjs';

/** @typedef {{ lines: string[], said: string }} ShownKernel */

/** @type {ShownKernel[] | null} */
let shown = null;

/** Each kernel, withdrawn ones included, with its lines and the one line that stands for them, the longest first. @returns {ShownKernel[]} */
function kernels() {
  shown ??= [...kernelTexts(), ...withdrawnKernels()].sort((a, b) => b.text.length - a.text.length).map(({ row, text }) => ({
    lines: text.split('\n'),
    said: `${row.named}  ${row.digest}  whole: ${callText(['data', row.file])}`,
  }));
  return shown;
}

/** Whether the lines of a kernel stand at an index of a list. @param {string[]} lines @param {number} i @param {ShownKernel} k */
const standsAt = (lines, i, k) => k.lines.every((l, j) => lines[i + j] === l);

/**
 * A list of lines with each run that is a kernel whole made its one line.
 * @param {string[]} lines @returns {string[]}
 */
export function withNamedKernels(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const k = kernels().find((x) => standsAt(lines, i, x));
    out.push(k ? k.said : lines[i]);
    i += k ? k.lines.length : 1;
  }
  return out;
}

/** Whether every line of `need` stands in `side`, with at least one line. @param {string[]} side @param {string[]} need */
const holdsAll = (side, need) => need.length > 0 && need.every((l) => side.includes(l));

/**
 * Whether a kernel pair `(from, to)` matches the removed and added lines of a changed thing: `removed` holds every
 * line of `from` absent from `to`, `added` holds every line of `to` absent from `from`, and neither side touches a
 * line the two kernels share.
 * @param {Set<string>} from @param {Set<string>} to @param {string[]} removed @param {string[]} added
 */
function matchesKernelSwap(from, to, removed, added) {
  const onlyFrom = [...from].filter((l) => !to.has(l));
  const onlyTo = [...to].filter((l) => !from.has(l));
  if (from.size > 0 && !holdsAll(removed, onlyFrom)) return false;
  if (to.size > 0 && !holdsAll(added, onlyTo)) return false;
  return ![...from].some((l) => to.has(l) && (removed.includes(l) || added.includes(l)));
}

/**
 * The collapsed sides for one candidate kernel pair `(a, b)` (`-1` means no kernel on that side), or `null` when the
 * pair does not match `removed` and `added`.
 * @param {ShownKernel[]} all @param {Set<string>[]} sets @param {number} a @param {number} b @param {string[]} removed @param {string[]} added
 */
function tryKernelSwap(all, sets, a, b, removed, added) {
  /** @type {Set<string>} */
  const none = new Set();
  const from = a < 0 ? none : sets[a];
  const to = b < 0 ? none : sets[b];
  if (!matchesKernelSwap(from, to, removed, added)) return null;
  return {
    removed: a < 0 ? removed : collapse(removed, from, all[a].said),
    added: b < 0 ? added : collapse(added, to, all[b].said),
  };
}

/**
 * The lines removed and added of a thing changed, where one kernel gives way to another: the removed lines that are
 * the lines of the first and no line of the second, all of them, and the added lines that are the lines of the second
 * and no line of the first, all of them, with no line the two share among either. Each side then shows its kernel as
 * its one line, where its first line stood. A side that holds only part of a kernel shows its lines as they are.
 * @param {string[]} removed @param {string[]} added @returns {{ removed: string[], added: string[] }}
 */
export function changeWithNamedKernels(removed, added) {
  const all = kernels();
  const sets = all.map((k) => new Set(k.lines.filter((l) => l !== '')));
  // Test two-sided kernel swaps (a >= 0, b >= 0) before one-sided additions/removals so cross-language swaps collapse both.
  const order = [...all.keys(), -1];
  for (const a of order) {
    for (const b of order) {
      if (a === b) continue;
      const hit = tryKernelSwap(all, sets, a, b, removed, added);
      if (hit) return hit;
    }
  }
  return { removed, added };
}

/** The lines with those of a set made one line, where the first of them stood. @param {string[]} lines @param {Set<string>} set @param {string} said */
function collapse(lines, set, said) {
  const at = lines.findIndex((l) => set.has(l));
  return [...lines.slice(0, at), said, ...lines.slice(at).filter((l) => !set.has(l))];
}

/** Whether the line at an index opens the part of one file: `--- `, then `+++ `, then a hunk. @param {string[]} patch @param {number} i */
const opensFile = (patch, i) => (patch[i] ?? '').startsWith('--- ') && (patch[i + 1] ?? '').startsWith('+++ ') && (patch[i + 2] ?? '').startsWith('@@');

/**
 * The lines of a unified difference as a print shows them: in the part of a file that is new (`--- /dev/null`), each
 * run of added lines that is a kernel whole is one added line, its named line.
 * @param {string[]} patch @returns {string[]}
 */
export function patchWithNamedKernels(patch) {
  const out = [];
  let created = false;
  let i = 0;
  while (i < patch.length) {
    const line = patch[i];
    if (opensFile(patch, i)) {
      created = line === '--- /dev/null';
      out.push(line, patch[i + 1]);
      i += 2;
    } else if (created && line.startsWith('+')) {
      let end = i;
      while (end < patch.length && patch[end].startsWith('+')) end++;
      out.push(...withNamedKernels(patch.slice(i, end).map((l) => l.slice(1))).map((l) => `+${l}`));
      i = end;
    } else {
      out.push(line);
      i++;
    }
  }
  return out;
}

/** Added lines of each new file (`--- /dev/null`) in a unified difference, keyed by file path. @param {string[]} patch @returns {Map<string, Set<string>>} */
export function newFileLines(patch) {
  /** @type {Map<string, Set<string>>} */
  const byFile = new Map();
  /** @type {Set<string> | null} */
  let current = null;
  patch.forEach((line, i) => {
    if (opensFile(patch, i)) {
      if (line === '--- /dev/null') {
        const path = patch[i + 1].replace(/^\+\+\+ (?:b\/)?/, '');
        current = byFile.get(path) ?? new Set();
        byFile.set(path, current);
      } else {
        current = null;
      }
    } else if (current !== null && line.startsWith('+') && !opensFile(patch, i - 1)) {
      current.add(line.slice(1));
    }
  });
  return byFile;
}
