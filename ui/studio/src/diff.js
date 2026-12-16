// The difference of two texts line by line, by longest common subsequence, and its hunks, for the view of a
// change (program §5.12, The `Thing` view).

// A text as its lines; an empty text, and no text at all (null or undefined), have none.
function linesOf(text) {
  return text === null || text === undefined || text === "" ? [] : String(text).replace(/\r\n/g, "\n").split("\n");
}

// The operations that turn the middle `aMid` into `bMid` (the lines left between the common prefix and suffix),
// numbered from `prefix`: by the table of the longest common subsequence, or, for a middle too large for the
// table, as one block removed and one block added, so that the page stays responsive.
function middleOps(aMid, bMid, prefix) {
  const ops = [];
  const midN = aMid.length;
  const midM = bMid.length;
  if (midN * midM > 250000) {
    for (let i = 0; i < midN; i++) ops.push({ type: "del", oldLine: prefix + i + 1, newLine: null, text: aMid[i] });
    for (let j = 0; j < midM; j++) ops.push({ type: "add", oldLine: null, newLine: prefix + j + 1, text: bMid[j] });
    return ops;
  }
  const dp = new Uint32Array((midN + 1) * (midM + 1));
  const stride = midM + 1;
  for (let i = midN - 1; i >= 0; i--) {
    for (let j = midM - 1; j >= 0; j--) {
      if (aMid[i] === bMid[j]) {
        dp[i * stride + j] = dp[(i + 1) * stride + (j + 1)] + 1;
      } else {
        const down = dp[(i + 1) * stride + j];
        const right = dp[i * stride + (j + 1)];
        dp[i * stride + j] = down >= right ? down : right;
      }
    }
  }
  let i = 0;
  let j = 0;
  while (i < midN || j < midM) {
    if (i < midN && j < midM && aMid[i] === bMid[j]) {
      ops.push({ type: "eq", oldLine: prefix + i + 1, newLine: prefix + j + 1, text: aMid[i] });
      i++;
      j++;
    } else if (i < midN && (j === midM || dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)])) {
      ops.push({ type: "del", oldLine: prefix + i + 1, newLine: null, text: aMid[i] });
      i++;
    } else {
      ops.push({ type: "add", oldLine: null, newLine: prefix + j + 1, text: bMid[j] });
      j++;
    }
  }
  return ops;
}

export function computeLineDiff(beforeText, afterText) {
  const a = linesOf(beforeText);
  const b = linesOf(afterText);

  const n = a.length;
  const m = b.length;

  // The common prefix and suffix are set aside first, which keeps a large document fast.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;

  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) {
    suffix++;
  }

  const aMid = a.slice(prefix, n - suffix);
  const bMid = b.slice(prefix, m - suffix);
  const ops = [];

  for (let i = 0; i < prefix; i++) {
    ops.push({ type: "eq", oldLine: i + 1, newLine: i + 1, text: a[i] });
  }

  // One push per operation: a spread of a long middle would pass the limit of arguments of a call.
  for (const op of middleOps(aMid, bMid, prefix)) ops.push(op);

  for (let i = 0; i < suffix; i++) {
    ops.push({
      type: "eq",
      oldLine: n - suffix + i + 1,
      newLine: m - suffix + i + 1,
      text: a[n - suffix + i]
    });
  }

  return ops;
}

export function buildHunks(beforeText, afterText, contextLines) {
  const ctx = typeof contextLines === "number" ? contextLines : 3;
  const ops = computeLineDiff(beforeText, afterText);
  const changedIndices = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].type !== "eq") changedIndices.push(i);
  }
  if (changedIndices.length === 0) return { hunks: [] };

  const ranges = [];
  let start = Math.max(0, changedIndices[0] - ctx);
  let end = Math.min(ops.length - 1, changedIndices[0] + ctx);

  for (let k = 1; k < changedIndices.length; k++) {
    const idx = changedIndices[k];
    const nextStart = Math.max(0, idx - ctx);
    const nextEnd = Math.min(ops.length - 1, idx + ctx);
    if (nextStart <= end + 1) {
      end = Math.max(end, nextEnd);
    } else {
      ranges.push([start, end]);
      start = nextStart;
      end = nextEnd;
    }
  }
  ranges.push([start, end]);

  const hunks = ranges.map(([s, e], index) => {
    const slice = ops.slice(s, e + 1);
    let added = 0;
    let removed = 0;
    for (const o of slice) {
      if (o.type === "add") added++;
      else if (o.type === "del") removed++;
    }
    return {
      index,
      added,
      removed,
      lines: slice
    };
  });

  return { hunks };
}

/**
 * The characters that differ inside a removed line and the added line that follows it: a run of removed lines
 * followed by a run of as many added lines is paired line by line; the longest common prefix and the longest
 * common suffix of a pair, counted in code points and never overlapping, are left plain, and what lies between is
 * marked. Any other run gets no mark. Returns one entry per line: null, or [before, marked, after] as strings
 * (program §5.12, The `Thing` view).
 */
export function pairMarks(lines) {
  const marks = lines.map(() => null);
  let i = 0;
  while (i < lines.length) {
    if (lines[i].type !== "del") {
      i++;
      continue;
    }
    let d = i;
    while (d < lines.length && lines[d].type === "del") d++;
    let a = d;
    while (a < lines.length && lines[a].type === "add") a++;
    const removed = d - i;
    const added = a - d;
    if (removed === added) {
      for (let k = 0; k < removed; k++) {
        const x = Array.from(String(lines[i + k].text));
        const y = Array.from(String(lines[d + k].text));
        let pre = 0;
        while (pre < x.length && pre < y.length && x[pre] === y[pre]) pre++;
        let suf = 0;
        while (suf < x.length - pre && suf < y.length - pre && x[x.length - 1 - suf] === y[y.length - 1 - suf]) suf++;
        const split = (cps) => [cps.slice(0, pre).join(""), cps.slice(pre, cps.length - suf).join(""), cps.slice(cps.length - suf).join("")];
        marks[i + k] = split(x);
        marks[d + k] = split(y);
      }
    }
    i = Math.max(a, i + 1);
  }
  return marks;
}
