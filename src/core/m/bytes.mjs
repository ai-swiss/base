// Stratum 1, the bytes (3.1.2 to 3.1.4): what cannot be read (E116), what is not UTF-8 (E107), and the characters
// of a text. An instruction file and an examples file are judged whole here (E109, E111, unit `file`); where a
// character of class U stands in one, and every character test of an information file, is decided by place when the
// file is read at stage 2, from the per-line answers of `lineChars`.

import { codePoint, lineChars } from './chars.mjs';
import { cutLines, textOf } from './stratum0.mjs';

/**
 * @typedef {import('./identity.mjs').Identity} Identity
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./report.mjs').Report} Report
 */

/**
 * The largest text this reader holds, in bytes: a JavaScript string of this many UTF-16 units still fits the
 * runtime, and a UTF-8 text never decodes to more units than it has bytes. A reader states it in its claim.
 */
const LARGEST_TEXT = 536870888;


/**
 * E109 and E111 of an instruction file or an examples file: each once per file, E111 at the first refused character.
 * Every line is read until both are found, so that neither hides the other, whatever their order (F3).
 * @param {FileRec} file
 * @param {string[]} lines
 * @param {Identity} identity
 * @param {Report} report
 */
function judgeWhole(file, lines, identity, report) {
  let nfc = true;
  /** @type {{ line: number, cp: number } | null} */
  let refused = null;
  for (let i = 0; i < lines.length && (nfc || refused === null); i++) {
    const chars = lineChars(lines[i], identity);
    if (!chars.nfc) nfc = false;
    if (refused === null && chars.invisible !== null) refused = { line: i + 1, cp: chars.invisible };
  }
  if (refused !== null) report.error('E111', `${file.path}:${refused.line}`, codePoint(refused.cp), '1', { kind: 'file', file });
  if (!nfc) report.error('E109', file.path, '', '1', { kind: 'file', file });
}

/**
 * Stratum 1 on the bytes of every file of F': E116, E107, and for an instruction file or an examples file E109 and
 * E111. Sets the text and the lines of every `.md` file that is no view and is UTF-8.
 * @param {Iterable<FileRec>} files
 * @param {Map<string, string>} unreadable
 * @param {Identity} identity
 * @param {Report} report
 */
export function checkBytes(files, unreadable, identity, report) {
  for (const file of files) {
    if (file.bytes === null) {
      report.error('E116', file.path, unreadable.get(file.path) ?? 'this file could not be read', '1', { kind: 'entry', path: file.path });
      continue;
    }
    if (!file.md || file.cls === 'view') continue;
    if (file.bytes.length > LARGEST_TEXT) {
      report.error('E116', file.path, `too large for this reader: ${file.bytes.length} bytes`, '1', { kind: 'entry', path: file.path });
      continue;
    }
    const text = textOf(file.bytes);
    if (text === null) {
      report.error('E107', file.path, '', '1', { kind: 'file', file });
      continue;
    }
    file.text = text;
    file.lines = cutLines(text);
    if (file.cls !== 'information') judgeWhole(file, file.lines, identity, report);
  }
}
