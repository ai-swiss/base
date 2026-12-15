// The line difference of a file as `apply` prints it: the shortest script of removed and added lines (Myers), with
// three lines of context.

import { linesOf } from './text.mjs';

/**
 * The rows `[file, mark, text]` of the difference between two texts of a file, or none when their lines are equal.
 * Lines are compared without their endings (program §2.13, The line difference, step 1): a change of line endings
 * alone (CR LF to LF, a final line feed added or removed) gives no row here. Such a file still has other bytes, and
 * it stands under `writes`, which is where `apply` shows that change.
 * Three rules make it the same in every build (program §2.13, `apply`, The line difference):
 * 1. Among the scripts of the least length, the one test of the search below decides which is taken.
 * 2. Inside a run of changed lines, the removed lines come before the added ones.
 * 3. Three lines of context stand around every change. A mark is `=n` or `+n` with the number of the line after
 *    the change, `-n` with its number before.
 *
 * @param {string} filePath the path of the file, the first member of every row
 * @param {string} beforeText the text of the file before, decoded; the empty string for an empty file
 * @param {string} afterText the text of the file after, decoded
 * @returns {string[][]} rows `[file, mark, text]`
 * @throws {TypeError} when a text is no string
 */
export function diffFileLines(filePath, beforeText, afterText) {
  // A text that is not there is no empty file: the caller gives the two texts, the empty string for an empty file.
  if (typeof beforeText !== 'string' || typeof afterText !== 'string') {
    throw new TypeError(`diffFileLines(${filePath}): the texts before and after are strings`);
  }
  const A = linesOf(beforeText);
  const B = linesOf(afterText);

  // Lines are compared without their endings: a file in which only line endings changed has no difference.
  if (A.length === B.length && A.every((line, i) => line === B[i])) {
    return [];
  }

  return keepContext(filePath, orderRuns(readPathBack(A, B, search(A, B))));
}

// The search is that of E. W. Myers, "An O(ND) Difference Algorithm and Its Variations" (Algorithmica 1, 1986), as
// program §2.13, step 2 states it. Round D holds, for each diagonal k = -D, -D + 2, ..., D (k = x - y), the furthest
// x reached on k with D removed and added lines; it is an array of D + 1 numbers, diagonal k at index (k + D) / 2.
// Round D reads only round D - 1, so the search keeps the round before and, to read the path back, a copy of every
// `stride`-th round; the rounds between two copies are computed again from the first, when the path is read back
// through them. The memory then grows as D times the square root of N + M, not as D times N + M, and the entries
// are those of the one algorithm the program states.

/**
 * Round D from round D - 1 (`prev`; none for round 0) into `cur`. The test that chooses between the two diagonals is
 * the one of the format, used again when the path is read back. Gives the index at which x = N and y = M, or -1.
 */
function round(A, B, D, prev, cur) {
  const N = A.length;
  const M = B.length;
  for (let i = 0; i <= D; i++) {
    const k = 2 * i - D;
    let x;
    if (D === 0) x = 0;
    else if (k === -D || (k !== D && prev[i - 1] < prev[i])) x = prev[i]; // from diagonal k + 1: one line of B is added
    else x = prev[i - 1] + 1; // from diagonal k - 1: one line of A is removed
    let y = x - k;
    while (x < N && y < M && A[x] === B[y]) {
      x++;
      y++;
    }
    cur[i] = x;
    if (x >= N && y >= M) return i;
  }
  return -1;
}

/** The least D, with a copy of every `stride`-th round below it (rounds 0, stride, 2 stride, ...). */
function search(A, B) {
  const stride = Math.max(1, Math.ceil(Math.sqrt(A.length + B.length)));
  const copies = [];
  // Two buffers of N + M + 1 numbers take the rounds in turn, so that a round allocates nothing but its copy.
  const buffers = [new Int32Array(A.length + B.length + 1), new Int32Array(A.length + B.length + 1)];
  let prev = null;
  for (let D = 0; ; D++) {
    const cur = buffers[D % 2].subarray(0, D + 1);
    if (round(A, B, D, prev, cur) >= 0) return { D, stride, copies };
    if (D % stride === 0) copies.push(cur.slice());
    prev = cur;
  }
}

/** The path from (N, M) back to (0, 0), by the same test as the search, as removed, added and unchanged lines. */
function readPathBack(A, B, { D: foundD, stride, copies }) {
  const ops = [];
  let x = A.length;
  let y = B.length;
  let first = -1; // the first round of the rounds at hand
  const rounds = [];
  // The rounds between two copies are computed again into one buffer, `stride` rows of foundD numbers.
  const block = new Int32Array(Math.min(stride, foundD) * Math.max(1, foundD));
  for (let D = foundD; D > 0; D--) {
    const want = D - 1;
    if (want < first || first < 0) {
      first = want - (want % stride);
      rounds.length = 0;
      rounds.push(copies[first / stride]);
      for (let d = first + 1; d <= want; d++) {
        const row = (d - first) * foundD;
        const cur = block.subarray(row, row + d + 1);
        round(A, B, d, rounds[rounds.length - 1], cur);
        rounds.push(cur);
      }
    }
    const prev = rounds[want - first];
    const k = x - y;
    const i = (k + D) >> 1;
    let prevK;
    let prevX;
    if (k === -D || (k !== D && prev[i - 1] < prev[i])) {
      prevK = k + 1;
      prevX = prev[i];
    } else {
      prevK = k - 1;
      prevX = prev[i - 1];
    }
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      ops.push({ type: '=', aLine: x, bLine: y, text: B[y - 1] });
      x--;
      y--;
    }
    if (x === prevX) {
      ops.push({ type: '+', aLine: x, bLine: y, text: B[y - 1] });
      y--;
    } else {
      ops.push({ type: '-', aLine: x, bLine: y, text: A[x - 1] });
      x--;
    }
  }
  while (x > 0 && y > 0) {
    ops.push({ type: '=', aLine: x, bLine: y, text: B[y - 1] });
    x--;
    y--;
  }
  return ops.reverse();
}

/** Rule 2: inside every run of changed lines, the removed lines come before the added ones. */
function orderRuns(ops) {
  const ordered = [];
  let i = 0;
  while (i < ops.length) {
    if (ops[i].type === '=') {
      ordered.push(ops[i]);
      i++;
    } else {
      const dels = [];
      const adds = [];
      while (i < ops.length && ops[i].type !== '=') {
        if (ops[i].type === '-') dels.push(ops[i]);
        else adds.push(ops[i]);
        i++;
      }
      for (const d of dels) ordered.push(d);
      for (const a of adds) ordered.push(a);
    }
  }
  return ordered;
}

/** Rule 3: an equal line is kept when it stands within three lines of a removed or an added one. */
function keepContext(filePath, ordered) {
  const keep = new Uint8Array(ordered.length);
  for (let idx = 0; idx < ordered.length; idx++) {
    if (ordered[idx].type !== '=') {
      keep[idx] = 1;
      for (let c = 1; c <= 3; c++) {
        if (idx - c >= 0) keep[idx - c] = 1;
        if (idx + c < ordered.length) keep[idx + c] = 1;
      }
    }
  }
  const out = [];
  for (let idx = 0; idx < ordered.length; idx++) {
    if (!keep[idx]) continue;
    const op = ordered[idx];
    const mark = op.type === '-' ? `-${op.aLine}` : `${op.type}${op.bLine}`;
    out.push([filePath, mark, op.text]);
  }
  return out;
}
