// The edit `replace`: one text of a file, found exactly once, becomes another. The file is read as text and nothing
// else about it is known, so no other kind of edit may write in the same file in the same change.

import { isText } from '../../../core/text.mjs';
import { note, refuseNames } from '../change.mjs';
import { isDotOrEscape } from '../paths.mjs';

/** Bounds and similarity threshold for nearest-line suggestions on refused edits (X110). */
export const NEAR_LINE_MAX_LINES = 2000;
export const NEAR_LINE_MAX_BYTES = 262144;
export const NEAR_LINE_MIN_SIMILARITY = 0.6;

/** Dice coefficient over character bigrams, in [0, 1]. @param {string} a @param {string} b */
function diceSimilarity(a, b) {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (x === '' || y === '') return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const counts = new Map();
  for (let i = 0; i < x.length - 1; i++) {
    const bg = x.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < y.length - 1; i++) {
    const bg = y.slice(i, i + 2);
    const n = counts.get(bg) ?? 0;
    if (n > 0) {
      overlap++;
      counts.set(bg, n - 1);
    }
  }
  return (2 * overlap) / (x.length - 1 + (y.length - 1));
}

/**
 * Bounded search for the closest existing line in `norm` to the first line of `oldNorm`.
 * Returns `{ line, text }` only when similarity meets `NEAR_LINE_MIN_SIMILARITY`, else `null` (X110).
 * @param {string} norm @param {string} oldNorm
 * @returns {{ line: number, text: string } | null}
 */
function findNearestLine(norm, oldNorm) {
  const target = oldNorm.split('\n')[0];
  if (!target.trim()) return null;
  const lines = norm.split('\n');
  let bestScore = 0;
  let best = null;
  let seenBytes = 0;
  const limit = Math.min(lines.length, NEAR_LINE_MAX_LINES);
  for (let i = 0; i < limit; i++) {
    const lineText = lines[i];
    seenBytes += Buffer.byteLength(lineText, 'utf8') + 1;
    if (seenBytes > NEAR_LINE_MAX_BYTES) break;
    const score = diceSimilarity(target, lineText);
    if (score > bestScore) {
      bestScore = score;
      best = { line: i + 1, text: lineText };
    }
  }
  return bestScore >= NEAR_LINE_MIN_SIMILARITY ? best : null;
}

function validate(ed, c) {
  const { before, files } = c;
  const [path, oldText, newText] = ed.args;
  if (isDotOrEscape(path)) note(c, ed, 'dot name', path);
  if (before.isIgnored(path) || !files.has(path)) refuseNames(ed, path);
  if (before.valid && before.facts.files.get(path)?.cls === 'view') note(c, ed, 'view');
  if (before.isInsideMounted(path, false)) note(c, ed, 'inside a package');
  if (!oldText) note(c, ed, 'other kind');
  // The place of the old text is looked for in a file that is text, and only there: bytes that are no text have none.
  let span = null;
  if (!isText(files.get(path))) note(c, ed, 'not text');
  else if (oldText) {
    const norm = files.get(path).toString('utf8').replace(/\r\n/g, '\n');
    const oldNorm = oldText.replace(/\r\n/g, '\n');
    const idx = norm.indexOf(oldNorm);
    if (idx === -1) {
      const nearest = findNearestLine(norm, oldNorm);
      note(c, ed, 'not found', path, { result: { file: path, searched: oldText, nearest_line: nearest } });
    } else if (norm.indexOf(oldNorm, idx + 1) !== -1) {
      note(c, ed, 'ambiguous', path, { result: { file: path, searched: oldText } });
    } else span = [idx, idx + oldNorm.length];
  }
  c.plan.recordReplace(ed, path, oldText, newText, span);
}

/** Where each replace of a file writes, as the check found it: `{ start, end, newNorm }`, sorted by place. */
function spansOf(reps) {
  return reps
    .map((r) => ({ start: r.span[0], end: r.span[1], newNorm: r.newText.replace(/\r\n/g, '\n') }))
    .sort((a, b) => a.start - b.start);
}

/**
 * The offset in `raw` of each offset of its text with CR LF read as LF: one more entry than that text has characters,
 * so the end of a span maps too.
 * @param {string} raw
 */
function rawOffsets(raw) {
  const at = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '\r' && raw[i + 1] === '\n') continue; // the LF that follows stands for both
    at.push(raw[i] === '\n' && raw[i - 1] === '\r' ? i - 1 : i);
  }
  at.push(raw.length);
  return at;
}

/** The ending of the line of `raw` that holds offset `i`: CR LF or LF, LF where that line has none. */
function endingOfLineAt(/** @type {string} */ raw, /** @type {number} */ i) {
  const nl = raw.indexOf('\n', i);
  return nl > 0 && raw[nl - 1] === '\r' ? '\r\n' : '\n';
}

// The replaces are carried out file by file, as the check grouped them, on the bytes of the file: texts are compared
// with CR LF read as LF, every line outside a replaced span keeps its own ending, and a line break of the new text
// takes the ending of the line where the span starts (Part 1, I.5.7, `--edit`). In one file they are written from the
// last place to the first, so the offsets of the earlier ones still hold.
function execute(eds, c) {
  const { files, editor } = c;
  for (const [path, reps] of c.plan.replaceFiles) {
    const raw = files.get(path).toString('utf8');
    const at = rawOffsets(raw);
    let text = raw;
    for (const s of spansOf(reps).reverse()) {
      const start = at[s.start];
      const end = at[s.end];
      const spanRaw = raw.slice(start, end);
      const eol = spanRaw.includes('\r\n') ? '\r\n' : endingOfLineAt(raw, start);
      text = text.slice(0, start) + s.newNorm.replace(/\n/g, eol) + text.slice(end);
    }
    editor.putBytesNow(path, Buffer.from(text, 'utf8'));
  }
}

export const replace = { worksOnInvalidState: () => true, places: (args) => [args[0]], validate, execute };
