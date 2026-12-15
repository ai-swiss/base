// The digests of 3.3 (Digests): of a thing's text, of a part, of a need. Digests are written `sha256:` and 64
// lower-case hexadecimal digits.

import { digestOfFileList, sha256Hex } from '../hash.mjs';
import { cmpBytes } from '../order.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./lex.mjs').Lexed} Lexed
 */

/**
 * The digest of a thing's text: its lines `first` to `last` (counted from 1) joined by line feeds, the lines of a
 * whole-line comment left out, since such a comment is not read (3.1.3).
 * @param {FileRec} file @param {number} first @param {number} last
 * @returns {string}
 */
export function textDigest(file, first, last) {
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = file.lex;
  const skip = new Uint8Array(lines.length);
  if (lexed) for (const c of lexed.comments) if (c.whole) skip.fill(1, c.first, c.last + 1);
  const kept = [];
  for (let i = first - 1; i < last; i++) if (!skip[i]) kept.push(lines[i]);
  return `sha256:${sha256Hex(kept.join('\n'))}`;
}

/**
 * The digest of a part: one line `<hex>  <relative path>` per file at or below its folder that is no view, sorted by
 * the bytes of the relative path. A file whose bytes could not be read counts with an empty digest.
 * @param {string} dir
 * @param {FileRec[]} sorted every file of F', sorted by the bytes of its path
 * @returns {string}
 */
export function partDigest(dir, sorted) {
  const prefix = dir === '' ? '' : `${dir}/`;
  /** @type {Array<[string, string]>} */
  const entries = [];
  for (const file of sorted) {
    if (file.cls === 'view' || !file.path.startsWith(prefix)) continue;
    entries.push([file.path.slice(prefix.length), file.digest ?? '']);
  }
  entries.sort((a, b) => cmpBytes(a[0], b[0]));
  return digestOfFileList(entries);
}

/**
 * The digest of a need: one line `<digest>  <address>` per member, sorted by the bytes of the address.
 * @param {Array<[string, string]>} members digest and address taken in the package of the target
 * @returns {string}
 */
export function needDigest(members) {
  const sorted = [...members].sort((a, b) => cmpBytes(a[1], b[1]));
  const lines = sorted.map(([digest, address]) => `${digest}  ${address}\n`).join('');
  return `sha256:${sha256Hex(lines)}`;
}
