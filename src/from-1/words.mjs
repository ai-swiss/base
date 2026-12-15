// The converter's refusal and the small text helpers its parts share.

import { RefusalError } from '../core/envelope.mjs';
import { render } from './sentences.mjs';

/**
 * A refusal of the converter: a refusal of the register (RefusalError), or one of the causes that belong to the
 * converter. A hint, a sentence of the converter or `null`, is the result `{"hint": ...}`, said in the language of the
 * call when the refusal is printed (`hintFor`, as refusalWithHint of core/envelope.mjs gives it).
 */
export class Refusal extends RefusalError {
  /**
   * @param {string} code @param {string} cause @param {any} [argument]
   * @param {import('./sentences.mjs').Said | null} [hint]
   */
  constructor(code, cause, argument, hint) {
    super(code, cause, argument);
    /** @type {((catalog: { lang: string }) => string | null) | undefined} */
    this.hintFor = hint === undefined ? undefined : (catalog) => (hint === null ? null : render(catalog.lang, hint));
  }
}

// A name of 2.0 (format 3.1, Names): not empty, no `/`, no backslash, no `#`, not a dot name, no character of class
// Cc, Cf, Zl or Zp, and in normalisation form C. A value read from a file of 1.5.3 becomes a folder of the new folder
// only when it is one such name, so that it can never name a path above or beside it.
const NOT_IN_NAME_RE = /[/\\#\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
export function isOneName(value) {
  return typeof value === 'string' && value !== '' && !value.startsWith('.') && !NOT_IN_NAME_RE.test(value) && value === value.normalize('NFC');
}

/**
 * A text without the byte order mark at its start, which is no character of it, as 2.0 reads a text (format 3.1,
 * Text). Every reader of the converter that parses a text takes it through here; a file copied keeps its bytes.
 * @param {string} text
 */
export const withoutMark = (text) => (text.startsWith('\uFEFF') ? text.slice(1) : text);

/** A value of a header as one line: every run of white space one space, trimmed; nothing for null. */
export function oneLine(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\s+/g, ' ').trim();
}

/** A value of a header that is not carried, as the report lists it: a list joined by commas, a map as JSON. */
export function formatNotCarriedVal(val) {
  if (val === null || val === undefined) return '';
  if (Array.isArray(val)) return val.map((x) => oneLine(x)).join(', ');
  if (typeof val === 'object') return JSON.stringify(val);
  return oneLine(val);
}

/** A text in double quotes, with its backslashes and double quotes escaped. */
export function quoteDesc(str) {
  return '"' + str.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

/**
 * A path with `/` separators, without empty and `.` segments, each `..` taking the segment before it away. The result
 * may still start with `..` (`a/../../x` gives `../x`): it is a key for a path read, never a proof that a path stays
 * in a folder. A path written into the new folder is kept there by writeFrom of carry.mjs and confine of
 * core/paths.mjs.
 */
export function normalizePosix(p) {
  const parts = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (parts.length > 0 && parts[parts.length - 1] !== '..') parts.pop();
      else parts.push('..');
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/');
}
