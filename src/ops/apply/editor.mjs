// The editor of a change: it edits the files of the change by line, and keeps, beside each line, which line of the
// state before stands there now.
//
// Every edit is read against the state before: an address names lines of the facts, and an earlier edit of the same
// change may have shifted them, moved their file, or carried them into another file. An edit, and the rewriting of
// the references, therefore ask where a line of the facts stands now (`whereNow`), so two edits never shift each
// other. A line of the facts that the change took away or wrote again stands nowhere: that is an answer, never a
// place guessed. A line that the change wrote stands for no line of the state before; it can be given a mark, so
// that a later edit finds it again.
//
// What the lines of a file stand for belongs to its bytes and not to its path: a file that a move puts at another
// path, with the same bytes, keeps it.

import { joinLinesToBuf, splitFileToLines } from './lines.mjs';

// The sections of a face, in the order the grammar card gives them; a new section goes above the first that follows it.
const FACE_SECTIONS = ['## Rules', '## Ways of working', '## Know-how'];

export class LineEditor {
  /** @param {Map<string, Buffer>} files the files of the change, as the state before has them: the editor reads and writes them */
  constructor(files) {
    this.files = files;
    // The path each buffer had in the state before. A buffer that is not here was written by the change.
    this.origin = new Map([...files].map(([path, buf]) => [buf, path]));
    this.tracked = new Map(); // buffer -> { lines, crlf, was, origin }
    this.pathNow = new Map(); // path of the state before -> path now, for a file that a move carried
    this.carried = new Map(); // `${path of the state before}\n${line}` -> { path, mark } of a line carried into another file
    this.nextMark = -1; // marks are negative, line numbers positive
    // The new things of one kind that the change added to one file, by the mark of the last line of the last one
    // added: the next goes below it, so new things stand in the order of the lines of the change.
    this.lastAdded = new Map(); // `${path}\n${kind}` -> mark
  }

  /**
   * The file as it stands now: `{ lines, crlf, was, origin }`. `was[i]` lists what line `i` stands for: its number
   * in the file `origin` of the state before, and marks. Bytes that the change wrote stand for nothing.
   */
  /** @param {string} path */
  linesNow(path) {
    const buf = this.files.get(path);
    if (!buf) throw new Error(`missing file buffer: ${path}`);
    let t = this.tracked.get(buf);
    if (!t) {
      const fp = splitFileToLines(buf);
      const origin = this.origin.get(buf) ?? null;
      t = { lines: fp.lines, eols: fp.eols, bom: fp.bom, crlf: fp.crlf, hadTrailing: fp.hadTrailing, was: fp.lines.map((_, i) => (origin === null ? [] : [i + 1])), origin };
      this.tracked.set(buf, t);
    }
    return t;
  }

  /** Give a path the bytes that `t` describes. */
  #store(path, t, buf) {
    this.tracked.delete(this.files.get(path));
    this.tracked.set(buf, t);
    this.files.set(path, buf);
  }

  /** Put a file of the state before at another path, as it stands now. The caller removes it from its old path. */
  moveFile(pathBefore, buf, to) {
    this.files.set(to, buf);
    this.pathNow.set(pathBefore, to);
  }

  /**
   * Where line `line` of the file `pathBefore` of the state before stands now: `{ path, index }`, or null when the
   * change removed that line or wrote it again.
   */
  whereNow(pathBefore, line) {
    const carried = this.carried.get(`${pathBefore}\n${line}`);
    const path = carried ? carried.path : (this.pathNow.get(pathBefore) ?? pathBefore);
    if (!this.files.has(path)) return null;
    const t = this.linesNow(path);
    if (!carried && t.origin !== pathBefore) return null;
    const index = this.#indexOf(t, carried ? carried.mark : line);
    return index === -1 ? null : { path, index };
  }

  /**
   * What the line at `index` of a file stands for once it is carried into the file `to`: a line of the state before
   * is found again there by `whereNow`.
   */
  carry(path, index, to) {
    const t = this.linesNow(path);
    return t.was[index].map((id) => {
      if (id < 0) return id;
      const mark = this.nextMark--;
      this.carried.set(`${t.origin}\n${id}`, { path: to, mark });
      return mark;
    });
  }

  /** The index of the line of `t` that stands for `id` (a line number of its origin, or a mark), or -1. */
  #indexOf(t, id) {
    // A file that no edit touched has each line where it was.
    if (id > 0 && t.was[id - 1]?.includes(id)) return id - 1;
    return t.was.findIndex((w) => w.includes(id));
  }

  /** The number (1-indexed) of the line of a file that carries a mark; a mark that is gone is a defect. */
  lineOfMark(path, mark) {
    const i = this.#indexOf(this.linesNow(path), mark);
    if (i === -1) throw new Error(`apply: a line that the change wrote in ${path} is no longer there when a later edit needs it`);
    return i + 1;
  }

  /**
   * `whereNow` for a line that an edit must write at: one that is gone is a defect of the program, since the check
   * of a change refuses two edits that name the same thing.
   */
  placeNow(pathBefore, line) {
    const where = this.whereNow(pathBefore, line);
    if (!where) throw new Error(`apply: line ${line} of ${pathBefore} is no longer in the file where an edit needs it`);
    return where;
  }

  /** The path now of a file of the state before, or null when the change removed it or wrote it whole. */
  pathOf(pathBefore) {
    const path = this.pathNow.get(pathBefore) ?? pathBefore;
    const buf = this.files.get(path);
    if (!buf) return null;
    const origin = this.tracked.get(buf)?.origin ?? this.origin.get(buf) ?? null;
    return origin === pathBefore ? path : null;
  }

  /** Whether the change put a file at another path or carried lines into another file. */
  get movedLines() {
    return this.pathNow.size > 0 || this.carried.size > 0;
  }

  /** Replace `deleteCount` lines from index `start` by `items`; `was` says what each new line stands for (nothing, unless given). */
  spliceLines(path, start, deleteCount, items, was = items.map(() => [])) {
    const t = this.linesNow(path);
    const defaultEol = t.crlf ? '\r\n' : '\n';
    const insertEol = deleteCount === 0 && t.eols[start] && t.eols[start] !== '' ? t.eols[start] : defaultEol;
    const removedEols = t.eols.slice(start, start + deleteCount);
    const isAtEnd = start + deleteCount >= t.lines.length;
    const newEols = items.map((_, i) => {
      const isNewLast = isAtEnd && i === items.length - 1;
      if (isNewLast && !t.hadTrailing) return '';
      if (i < removedEols.length && removedEols[i] !== '') return removedEols[i];
      return insertEol;
    });
    // If appending after an existing last line that lacked a trailing EOL, give that prior line the default EOL.
    if (items.length > 0 && start === t.lines.length && start > 0 && t.eols[start - 1] === '') {
      t.eols[start - 1] = defaultEol;
    }
    t.lines.splice(start, deleteCount, ...items);
    t.eols.splice(start, deleteCount, ...newEols);
    t.was.splice(start, deleteCount, ...was);
    if (t.lines.length > 0 && !t.hadTrailing && isAtEnd) {
      t.eols[t.eols.length - 1] = '';
    }
    this.#store(path, t, joinLinesToBuf(t.lines, t.crlf, t));
  }

  /** Give the line at `index` another text; it stands for what it stood for. */
  setLineNow(path, index, text) {
    this.spliceLines(path, index, 1, [text], [this.linesNow(path).was[index]]);
  }

  /**
   * What the lines `next` stand for when they take the place of the lines of `t`: the lines before the first that
   * differs and after the last that differs keep what they stood for; between them, a line keeps it only where as
   * many lines stand as before.
   */
  #wasOfRewritten(t, next) {
    const { lines, was } = t;
    let head = 0;
    while (head < lines.length && head < next.length && lines[head] === next[head]) head++;
    let tail = 0;
    while (tail < lines.length - head && tail < next.length - head && lines[lines.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
    const removed = lines.length - head - tail;
    const added = next.length - head - tail;
    return [
      ...was.slice(0, head),
      ...Array.from({ length: added }, (_, i) => (removed === added ? was[head + i] : [])),
      ...was.slice(was.length - tail),
    ];
  }

  /** Replace the lines of a file by those a helper computed; untouched lines keep their exact endings and identity. */
  putLinesNow(path, next) {
    const t = this.linesNow(path);
    const { lines, eols } = t;
    let head = 0;
    while (head < lines.length && head < next.length && lines[head] === next[head]) head++;
    let tail = 0;
    while (tail < lines.length - head && tail < next.length - head && lines[lines.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
    const defaultEol = t.crlf ? '\r\n' : '\n';
    const midCount = next.length - head - tail;
    const oldMid = eols.slice(head, lines.length - tail);
    const midEols = Array.from({ length: midCount }, (_, i) => (i < oldMid.length && oldMid[i] !== '' ? oldMid[i] : defaultEol));
    const headEols = eols.slice(0, head);
    if (midCount > 0 && tail === 0 && head > 0 && headEols[head - 1] === '') {
      headEols[head - 1] = defaultEol;
    }
    t.eols = [...headEols, ...midEols, ...eols.slice(eols.length - tail)];
    if (t.eols.length > 0 && !t.hadTrailing && tail === 0) t.eols[t.eols.length - 1] = '';
    t.was = this.#wasOfRewritten(t, next);
    t.lines = next.slice();
    this.#store(path, t, joinLinesToBuf(t.lines, t.crlf, t));
  }

  /**
   * Give a file the bytes that an edit computed from its text, endings included; a line that did not change keeps
   * what it stands for.
   */
  putBytesNow(path, buf) {
    const t = this.linesNow(path);
    const fp = splitFileToLines(buf);
    this.#store(path, { lines: fp.lines, eols: fp.eols, bom: fp.bom, crlf: fp.crlf, hadTrailing: fp.hadTrailing, was: this.#wasOfRewritten(t, fp.lines), origin: t.origin }, buf);
  }

  /**
   * Write a file whole from lines; `was` says what each stands for (nothing, unless given: lines carried from
   * another file).
   */
  writeWhole(path, buf, was = null) {
    this.files.set(path, buf);
    if (was) this.linesNow(path).was = was;
  }

  /** Mark the line at `index`, written by this change, so that a later edit finds it again; returns the mark. */
  markLine(path, index) {
    const mark = this.nextMark--;
    this.linesNow(path).was[index].push(mark);
    return mark;
  }

  /** Remove the lines `first` to `last` (1-indexed, as they stand now), with the blank lines that only they needed. */
  dropLinesNow(path, first, last) {
    const out = this.linesNow(path).lines;
    const delStart = first - 1;
    let belowEnd = last;
    while (belowEnd < out.length && out[belowEnd].trim() === '') belowEnd++;
    if (belowEnd < out.length) {
      this.spliceLines(path, delStart, belowEnd - delStart, []);
    } else {
      // No line with text follows: the blank lines directly above go too.
      let aboveStart = delStart;
      while (aboveStart > 0 && out[aboveStart - 1].trim() === '') aboveStart--;
      this.spliceLines(path, aboveStart, out.length - aboveStart, []);
    }
  }

  /**
   * Add lines at the end of a file, after one empty line: the blank lines that ended the file go (a tool, a
   * passage). `was` says what each line stands for (nothing, unless given).
   */
  appendAtEndNow(path, blockLines, was = blockLines.map(() => [])) {
    const out = this.linesNow(path).lines;
    let end = out.length;
    while (end > 0 && out[end - 1].trim() === '') end--;
    const gap = end > 0 ? [''] : [];
    this.spliceLines(path, end, out.length - end, [...gap, ...blockLines], [...gap.map(() => []), ...was]);
  }

  /**
   * Insert a new heading block into a face: below line `after` (1-indexed, as it stands now) when it is not 0,
   * otherwise directly below the heading of its section, or in a new section. `was` says what each line of the
   * block stands for (nothing, unless given). Returns the index of the last line of the block.
   */
  insertIntoFaceNow(path, sectionHeading, blockLines, after, was = blockLines.map(() => [])) {
    const out = this.linesNow(path).lines;
    const place = (insertAt, prefix, suffix) => {
      this.spliceLines(path, insertAt, 0, [...prefix, ...blockLines, ...suffix], [...prefix.map(() => []), ...was, ...suffix.map(() => [])]);
      return insertAt + prefix.length + blockLines.length - 1;
    };
    if (after > 0) {
      return place(after, out[after - 1].trim() !== '' ? [''] : [], after < out.length && out[after].trim() !== '' ? [''] : []);
    }
    const secIdx = out.findIndex((l) => l.trim() === sectionHeading);
    if (secIdx !== -1) {
      const insertAt = secIdx + 1;
      return place(insertAt, [''], insertAt < out.length && out[insertAt].trim() !== '' ? [''] : []);
    }
    const later = FACE_SECTIONS.slice(FACE_SECTIONS.indexOf(sectionHeading) + 1);
    const laterIdx = out.findIndex((l) => later.includes(l.trim()));
    if (laterIdx !== -1) {
      const prefix = laterIdx > 0 && out[laterIdx - 1].trim() !== '' ? [''] : [];
      return place(laterIdx, [...prefix, sectionHeading, ''], ['']);
    }
    let end = out.length;
    while (end > 0 && out[end - 1].trim() === '') end--;
    this.spliceLines(path, end, out.length - end, []);
    return place(end, [...(end > 0 ? [''] : []), sectionHeading, ''], []);
  }

  /**
   * Below which line (1-indexed, as it stands now) a new thing of a kind goes: the last one this change added
   * there, otherwise the last one of the state before that still stands there, otherwise 0. `thingsBefore` gives
   * the things of that kind that a file of the state before held.
   */
  belowLast(path, kind, thingsBefore) {
    const mark = this.lastAdded.get(`${path}\n${kind}`);
    if (mark !== undefined) return this.lineOfMark(path, mark);
    const t = this.linesNow(path);
    if (t.origin === null) return 0;
    for (const o of thingsBefore(t.origin).sort((a, b) => b.last - a.last)) {
      const i = this.#indexOf(t, o.last);
      if (i !== -1) return i + 1;
    }
    return 0;
  }

  /**
   * Insert the lines of a thing of a kind into its section of a face, below the last of its kind, and remember it
   * as the last. `was` says what each line stands for (nothing, unless given).
   */
  addLinesToFace(path, sectionHeading, kind, blockLines, thingsBefore, was = undefined) {
    const end = this.insertIntoFaceNow(path, sectionHeading, blockLines, this.belowLast(path, kind, thingsBefore), was);
    this.lastAdded.set(`${path}\n${kind}`, this.markLine(path, end));
  }

  /**
   * Change or add a row of a table of the file `fileBefore` of the state before. `tableRows` are the rows the facts
   * hold for the table (the header among them); the row whose key cells are those of `cells` is rewritten, and a
   * new row goes below the last row of the table as it stands now.
   */
  upsertTableRow(fileBefore, tableAddress, tableRows, keyColIndices, cells) {
    const tRows = tableRows.slice().sort((a, b) => a.line - b.line);
    const hdr = tRows.find((r) => r.kind === 'header');
    const dataRows = tRows.filter((r) => r.kind === 'row');
    const normCells = cells.map((c) => c.trim());
    const formatted = '| ' + cells.map((c) => c.replace(/\|/g, '\\|')).join(' | ') + ' |';

    const match = dataRows.find((r) => keyColIndices.every((ci) => r.cells[ci] === normCells[ci]));
    if (match) {
      const { path, index } = this.placeNow(fileBefore, match.line);
      this.setLineNow(path, index, formatted);
      return;
    }
    const path = hdr ? this.placeNow(fileBefore, hdr.line).path : this.pathOf(fileBefore);
    const key = `${path}\nrow ${tableAddress}`;
    let insertAfter;
    if (this.lastAdded.has(key)) insertAfter = this.lineOfMark(path, this.lastAdded.get(key));
    else {
      const standing = dataRows.map((r) => this.whereNow(fileBefore, r.line)).filter(Boolean);
      // A table with no row gets its first below the delimiter row, which is the line after the header.
      if (standing.length > 0) insertAfter = standing[standing.length - 1].index + 1;
      else insertAfter = hdr ? this.placeNow(fileBefore, hdr.line).index + 2 : this.linesNow(path).lines.length;
    }
    this.spliceLines(path, insertAfter, 0, [formatted]);
    this.lastAdded.set(key, this.markLine(path, insertAfter));
  }
}
