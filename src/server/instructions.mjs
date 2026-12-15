// The member `instructions` of the server (program 4.1): a line that names the served folders, a blank line, then the
// server text of the folders' language (8.1). One documented host keeps the first 4,096 characters of the member,
// counted in UTF-16 code units, the length of a JavaScript string; the line of folders is bounded, so the member at its
// worst stays under that count, which a test of the release holds for every language.

import { serverKernel } from '../core/kernels.mjs';

/** The most characters the member holds, under the 4,096 one host keeps. */
export const INSTRUCTIONS_MAX = 4095;
/** The most characters the line of folders holds, whatever the names. */
export const FOLDER_LINE_MAX = 200;
/** What stands between the line of folders and the server text. */
const GAP = '\n\n';

/** Unicode line/paragraph separators and bidirectional controls that break or reorder a line. */
const BIDI_OR_SEP = /[\u0085\u2028\u2029\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;
/** Whether a string holds a C0 control or DEL character. @param {string} s */
function hasControl(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return true;
  }
  return false;
}
/** Whether a name can stand in the line as it is. @param {string} n */
const listable = (n) => n !== '' && !hasControl(n) && !BIDI_OR_SEP.test(n);

/**
 * The line of folders: `folders: ` and the names in the order given, joined by a comma and a space, as many whole names
 * as fit in FOLDER_LINE_MAX, then ` and <n> more` for the others; it ends with a full stop, so that it reads right
 * when a host turns line feeds into spaces. Where not even the first name fits, the line gives the count, and each
 * answer names its folder (4.2).
 * @param {string[]} names
 */
export function folderLine(names) {
  const end = (/** @type {number} */ left) => (left > 0 ? ` and ${left} more.` : '.');
  const shown = [];
  for (const name of names) {
    if (!listable(name)) continue;
    const line = `folders: ${[...shown, name].join(', ')}${end(names.length - shown.length - 1)}`;
    if (line.length > FOLDER_LINE_MAX) break;
    shown.push(name);
  }
  if (shown.length === 0) return `folders: ${names.length}, named in each answer.`;
  return `folders: ${shown.join(', ')}${end(names.length - shown.length)}`;
}

/**
 * The language of the server text: the one every served folder's kernel shares, else English. A folder whose kernel
 * could not be read counts as none.
 * @param {Array<string | null>} languages
 */
export function sharedLanguage(languages) {
  const first = languages[0] ?? null;
  return first !== null && languages.every((l) => l === first) ? first : 'en';
}

/**
 * The member `instructions` for these folders and this language.
 * @param {string[]} names @param {string} lang
 */
export function instructionsText(names, lang) {
  return `${folderLine(names)}${GAP}${serverKernel(lang).text}`;
}
