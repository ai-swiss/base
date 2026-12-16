// The inputs of a tool and the two points of an example that are functions of a text: whether a value fits the type
// of an input, and the cell form of what a call gave back. Every reader of an `Input:` line cuts it here, so that
// `check`, a run of the tool and the server agree on its name and its type.

import { decodeUtf8 } from '../text.mjs';
import { parseDate } from './dates.mjs';

const INPUT = /^([\s\S]+), (whole number|number|yes or no|date|text|one of [\s\S]+)$/;
const WHOLE = /^-?\d+$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;

/**
 * A text without the spaces and tabs at its two ends (F4); no other character counts as white space here.
 * @param {string} text
 * @returns {string}
 */
export function trim(text) {
  let from = 0;
  let to = text.length;
  while (from < to && (text[from] === ' ' || text[from] === '\t')) from++;
  while (to > from && (text[to - 1] === ' ' || text[to - 1] === '\t')) to--;
  return text.slice(from, to);
}

/**
 * The name and the type of the value of an `Input:` line, or null where the value is outside its grammar (E222).
 * The name is everything before the last comma and space that a type follows up to the end of the value: in
 * `size, one of small, large` the type is `one of small, large`, and in `a, b, text` the name is `a, b`. The name is
 * not trimmed.
 * @param {string} value
 * @returns {{ name: string, type: string } | null}
 */
export function cutInput(value) {
  const m = INPUT.exec(value);
  return m ? { name: m[1], type: m[2] } : null;
}

/**
 * Whether a value fits the type of an input (an example of a tool, point 1). A type that is none of the six fits no
 * value.
 * @param {string} type
 * @param {string} value
 * @returns {boolean}
 */
export function fits(type, value) {
  switch (type) {
    case 'whole number':
      return WHOLE.test(value);
    case 'number':
      return NUMBER.test(value);
    case 'yes or no':
      return value === 'yes' || value === 'no';
    case 'date':
      return parseDate(value) !== null;
    case 'text':
      return true;
    default:
      return type.startsWith('one of ') && type.length > 7 && type.slice(7).split(',').map(trim).includes(value);
  }
}

/**
 * The cell form (point 2b) of what a call wrote: each line ending (CR LF, LF or CR) replaced by one space, then the
 * spaces and tabs at the two ends removed; null where the bytes are not UTF-8, which is no result.
 * @param {Uint8Array} bytes
 * @returns {string | null}
 */
export function cellForm(bytes) {
  const text = decodeUtf8(bytes);
  return text === null ? null : trim(text.replace(/\r\n|\n|\r/g, ' '));
}
