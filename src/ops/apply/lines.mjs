// A file as its lines and back (X227). Every untouched line keeps its exact ending (CR LF, LF, or lone CR), a
// leading UTF-8 BOM stays, and a missing final line ending stays missing.

import { slug } from '../../core/m/program.mjs';

const BOM = '\uFEFF';

/**
 * The lines of a file without their endings, with exact per-line endings (`eols`), whether the file started with a
 * UTF-8 BOM (`bom`), whether every ending is CR LF (`crlf`), and whether the last line had an ending (`hadTrailing`).
 * Cuts lines identically to stratum0.cutLines (`\r\n`, `\n`, or lone `\r`).
 * @param {Buffer} buf
 */
export function splitFileToLines(buf) {
  let str = buf.toString('utf8');
  const bom = str.startsWith(BOM);
  if (bom) str = str.slice(1);
  if (str === '') { /** @type {string[]} */ const empty = []; return { lines: /** @type {string[]} */ ([]), eols: empty, ends: empty, bom, crlf: false, hadTrailing: false }; }
  const lines = [];
  const eols = [];
  let start = 0;
  let crlfCount = 0;
  let otherEolCount = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c === 13) {
      lines.push(str.slice(start, i));
      if (str.charCodeAt(i + 1) === 10) {
        eols.push('\r\n');
        crlfCount++;
        i++;
      } else {
        eols.push('\r');
        otherEolCount++;
      }
      start = i + 1;
    } else if (c === 10) {
      lines.push(str.slice(start, i));
      eols.push('\n');
      otherEolCount++;
      start = i + 1;
    }
  }
  const hadTrailing = start === str.length;
  if (!hadTrailing) {
    lines.push(str.slice(start));
    eols.push('');
  }
  const crlf = crlfCount > 0 && otherEolCount === 0;
  return { lines, eols, ends: eols, bom, crlf, hadTrailing };
}

/**
 * Replace `deleteCount` lines of `fp` from `start` by `items`, preserving per-line `eols`.
 * @param {{ lines: string[], eols: string[], crlf?: boolean, hadTrailing?: boolean }} fp
 * @param {number} start @param {number} deleteCount @param {string[]} items
 */
export function spliceFileLines(fp, start, deleteCount, items) {
  const defaultEol = fp.crlf ? '\r\n' : '\n';
  const removedEols = fp.eols.slice(start, start + deleteCount);
  const isAtEnd = start + deleteCount >= fp.lines.length;
  const newEols = items.map((_, i) => {
    const isNewLast = isAtEnd && i === items.length - 1;
    if (isNewLast && fp.hadTrailing === false) return '';
    if (i < removedEols.length && removedEols[i] !== '') return removedEols[i];
    return defaultEol;
  });
  if (items.length > 0 && start === fp.lines.length && start > 0 && fp.eols[start - 1] === '') {
    fp.eols[start - 1] = defaultEol;
  }
  fp.lines.splice(start, deleteCount, ...items);
  fp.eols.splice(start, deleteCount, ...newEols);
  if (fp.lines.length > 0 && fp.hadTrailing === false && isAtEnd) fp.eols[fp.eols.length - 1] = '';
}

/**
 * The bytes of a file from its lines. When `meta` carries `eols`, `bom` and `hadTrailing`, every untouched line keeps
 * its exact original bytes and ending.
 * @param {string[]} lines
 * @param {boolean | string[]} [crlf]
 * @param {{ bom?: boolean, eols?: string[], hadTrailing?: boolean }} [meta]
 */
export function joinLinesToBuf(lines, crlf = false, meta = undefined) {
  if (Array.isArray(crlf)) return joinLinesToBuf(lines, false, { eols: crlf });
  const sep = crlf ? '\r\n' : '\n';
  const prefix = meta?.bom ? BOM : '';
  if (lines.length === 0) return Buffer.from(meta?.hadTrailing === false ? prefix : `${prefix}${sep}`, 'utf8');
  if (meta?.eols && meta.eols.length === lines.length) {
    let out = prefix;
    for (let i = 0; i < lines.length; i++) out += lines[i] + meta.eols[i];
    return Buffer.from(out, 'utf8');
  }
  const tail = meta?.hadTrailing === false ? '' : sep;
  return Buffer.from(`${prefix}${lines.join(sep)}${tail}`, 'utf8');
}

/** The slug of the heading that is the first line of a text, or `''` when that line is no heading. @param {string} text */
export function headingSlug(text) {
  const firstLine = text.split('\n')[0] || '';
  const m = /^#{1,6}[ \t]+(.+?)[ \t]*$/.exec(firstLine);
  return m ? slug(m[1]) : '';
}
