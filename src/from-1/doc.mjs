// A text file as the converter μ edits it: lines that are moved, removed, rewritten and added, each remembering the
// line it was. The line map of μ (MIGRATION 6, step 1) is read from it, so conservation law 1 can find the line a CP5
// finding named in the converted text.

const ENDINGS = /\r\n|\n|\r/g;
const BOM = '﻿';
const STRICT = new TextDecoder('utf-8', { fatal: true });

/**
 * @typedef {object} Line
 * @property {string} text the line without its ending
 * @property {string} eol its ending: `\n`, `\r\n`, `\r`, or empty for a last line with none
 * @property {number} old the index it had in the file before μ, or -1 for a line μ wrote
 */

/**
 * @typedef {object} LineMap
 * @property {Int32Array} to the new index of each old line, or -1 for a line μ removed
 * @property {Set<number>} added the new indexes of the lines μ wrote
 */

export class Doc {
  /**
   * @param {string} text the decoded text, a byte order mark at offset 0 kept on the first line
   */
  constructor(text) {
    /** @type {Line[]} */
    this.lines = [];
    let from = 0;
    for (const m of text.matchAll(ENDINGS)) {
      this.lines.push({ text: text.slice(from, m.index), eol: m[0], old: this.lines.length });
      from = m.index + m[0].length;
    }
    if (from < text.length) this.lines.push({ text: text.slice(from), eol: '', old: this.lines.length });
    this.size = this.lines.length;
    this.eol = this.lines.find((l) => l.eol !== '')?.eol ?? '\n';
    this.changed = false;
  }

  /**
   * The document of a file's bytes, or null when they are not UTF-8 (μ leaves such a file alone).
   * @param {Buffer} bytes
   * @returns {Doc | null}
   */
  static of(bytes) {
    try {
      return new Doc(STRICT.decode(bytes));
    } catch {
      return null;
    }
  }

  /** The lines as a reader cuts them, with a byte order mark at offset 0 skipped. @returns {string[]} */
  texts() {
    return this.lines.map((l, i) => (i === 0 && l.text.startsWith(BOM) ? l.text.slice(1) : l.text));
  }

  /**
   * The current index of an old line, or -1.
   * @param {number} old
   * @returns {number}
   */
  indexOfOld(old) {
    return this.lines.findIndex((l) => l.old === old);
  }

  /**
   * Inserts lines μ wrote before the line at `at` (at the end when `at` is the number of lines).
   * @param {number} at @param {string[]} texts
   */
  insert(at, texts) {
    this.lines.splice(at, 0, ...texts.map((text) => ({ text, eol: this.eol, old: -1 })));
    this.changed = true;
  }

  /**
   * Removes `count` lines from `at` and returns them.
   * @param {number} at @param {number} count
   * @returns {Line[]}
   */
  remove(at, count) {
    this.changed = true;
    return this.lines.splice(at, count);
  }

  /**
   * Puts lines taken by `remove` back before the line at `at`.
   * @param {number} at @param {Line[]} lines
   */
  put(at, lines) {
    this.lines.splice(at, 0, ...lines);
    this.changed = true;
  }

  /**
   * Rewrites the text of one line; it keeps its old index.
   * @param {number} at @param {string} text
   */
  rewrite(at, text) {
    if (this.lines[at].text === text) return;
    this.lines[at].text = text;
    this.changed = true;
  }

  /**
   * The bytes of the document. A line that lost its place as the last line gains the file's line ending.
   * @returns {Buffer}
   */
  bytes() {
    const last = this.lines.length - 1;
    return Buffer.from(this.lines.map((l, i) => l.text + (l.eol === '' && i < last ? this.eol : l.eol)).join(''), 'utf8');
  }

  /** @returns {LineMap} */
  map() {
    const to = new Int32Array(this.size).fill(-1);
    const added = new Set();
    this.lines.forEach((l, i) => {
      if (l.old >= 0) to[l.old] = i;
      else added.add(i);
    });
    return { to, added };
  }
}
