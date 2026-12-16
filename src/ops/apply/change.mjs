// The text of a change: one edit per line, each a JSON array of strings whose first member is the word of the edit.
// A line that is no edit is refused with its number and the one reason that makes it no edit; so is, later, an edit
// that cannot be carried out.

import { RefusalError } from '../../core/envelope.mjs';
import { parseStrictJson } from '../../core/safe-json.mjs';

const WRITE_KINDS = new Set([
  'part',
  'rule',
  'way of working',
  'skill',
  'tool',
  'passage',
  'file',
]);

// The form of each edit after its word, as the table of edits of the program specification writes it, and the
// numbers of members that fit it.
const EDIT_FORMS = {
  write: ['<kind>, <address>, <text>', (n) => n === 4],
  set: ['<address>, <token>, <value>...', (n) => n >= 3],
  row: ['<address>, <cell>...', (n) => n >= 3],
  move: ['<address>, <address>', (n) => n === 3],
  convert: ['<address>, "skill" | "heading"', (n) => n === 3],
  replace: ['<path>, <old_text>, <new_text>', (n) => n === 4],
  drop: ['<address>', (n) => n === 2],
  pin: ['<address>', (n) => n === 2],
  record: ['<address>', (n) => n === 2],
  start: ['<title>, or <title>, "pages-3"', (n) => n === 2 || n === 3],
  fetch: ['<address>, <repository>, <tag>, or with a fifth string <folder>', (n) => n === 4 || n === 5],
};
// What the reason of a line that is no edit says is expected: the edit words in the order of the table, the kinds
// of a `write` in the order of theirs, and one edit written out. Read from the two tables above, so that a word
// added to one of them is named here too.
const EDIT_WORDS = `, one of: ${Object.keys(EDIT_FORMS).join(', ')}`;
const KIND_WORDS = `, one of: ${[...WRITE_KINDS].join(', ')}`;
const NOT_AN_ARRAY = 'not a JSON array, for example ["replace", "<path>", "<old_text>", "<new_text>"]';

/**
 * The edits of a change, in the order of its lines: `{ lineNo, op, args, raw }`, where `raw` is the array as read
 * (the witness is computed from it). A line of spaces and tabs is no edit and is not counted as a fault.
 */
export function parseChangeText(rawText) {
  const edits = [];
  if (!rawText) return edits;
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const line = lines[i];
    if (/^[ \t]*$/.test(line)) continue;
    const notAChange = (reason) => new RefusalError('R05', 'not a change', `${lineNo}: ${reason}`);
    let arr;
    try {
      arr = parseStrictJson(line);
    } catch {
      throw notAChange(NOT_AN_ARRAY);
    }
    if (!Array.isArray(arr)) throw notAChange(NOT_AN_ARRAY);
    if (!arr.every((x) => typeof x === 'string')) throw notAChange('a member is no string');
    // An empty array, or an empty first string, has no word to name: the reason never ends on `unknown edit `.
    if (arr.length === 0 || arr[0] === '') throw notAChange(`no edit word${EDIT_WORDS}`);
    const op = arr[0];
    if (!Object.prototype.hasOwnProperty.call(EDIT_FORMS, op)) throw notAChange(`unknown edit ${op}${EDIT_WORDS}`);
    const [form, fits] = EDIT_FORMS[op];
    if (!fits(arr.length)) throw notAChange(`${op} takes ${form}`);
    if (op === 'write' && !WRITE_KINDS.has(arr[1])) throw notAChange(`unknown kind ${arr[1]}${KIND_WORDS}`);
    edits.push({ lineNo, op, args: arr.slice(1), raw: arr });
  }
  return edits;
}

// The causes of an edit that cannot be carried out, in the order of their table in the program specification.
// When several fit one edit, the first of this order is the refusal.
const CAUSE_ORDER = [
  'invalid state', 'no such target', 'other kind', 'same target', 'target exists', 'slug', 'inside a package', 'view', 'dot name',
  'inside what is dropped', 'record in its own need', 'no container', 'not fetched', 'not found', 'ambiguous',
  'not text', 'tools remain',
];

/**
 * Note that an edit cannot be carried out, for one cause, and go on with its other tests: `c.noted` holds the
 * refusals of the edit being checked. A test that cannot be made once another has failed uses `refuse` instead.
 */
export function note(c, ed, cause, what = null, opts = {}) {
  c.noted.push(new RefusalError('R05', cause, what === null ? String(ed.lineNo) : `${ed.lineNo} ${what}`, opts));
}

/** The refusal of an edit among those noted for it: the one whose cause comes first in the table, or null. */
export function firstByTable(noted) {
  let first = null;
  for (const r of noted) {
    const rank = CAUSE_ORDER.indexOf(r.refusalCause);
    if (rank === -1) throw new Error(`apply: the cause ${r.refusalCause} has no place in the order of the causes`);
    if (first === null || rank < CAUSE_ORDER.indexOf(first.refusalCause)) first = r;
  }
  return first;
}

/** Refuse an edit (R05) with the cause and the number of its line. */
export function refuse(ed, cause) {
  throw new RefusalError('R05', cause, String(ed.lineNo));
}

/** Refuse an edit (R05) with the cause, the number of its line and which address, path or target of the edit is meant. */
export function refuseAt(ed, cause, what) {
  throw new RefusalError('R05', cause, `${ed.lineNo} ${what}`);
}

/** Refuse an edit one of whose addresses or paths names nothing, and say which. */
export function refuseNames(ed, what) {
  refuseAt(ed, 'no such target', what);
}
