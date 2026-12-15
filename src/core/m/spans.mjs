// Two writings of stratum 3b that look like references and are none (F: 3.4): a code span that names a file, a part or
// a skill folder (N425), and in an instruction file a would-be link whose destination names something (N426). A
// Markdown processor shows each as text or code, with the meaning the person wrote; BASE follows neither, so each is a
// notice wherever it stands, and nothing goes out.

import { wouldBeDestinations } from './inline.mjs';
import { lineAt } from './item.mjs';
import { joinPath } from './paths.mjs';
import { resolve } from './resolve.mjs';
import { trimBoth } from './trim.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./stratum3.mjs').Stage3} Stage3
 * @typedef {(index: number) => Thing | 'carried' | 'none' | null} Owner what holds a line, or null where the line is
 *   not tested
 */

/**
 * Whether a text starts with a scheme: a letter, letters, digits, `+`, `.` or `-`, then a colon.
 * @param {string} text
 */
function hasScheme(text) {
  const colon = text.indexOf(':');
  return colon > 0 && /^[A-Za-z][A-Za-z0-9+.-]*$/.test(text.slice(0, colon));
}

/**
 * The path a code span names, from the folder of its file, or null where its content is no such path.
 * @param {string} content @param {string} dir
 * @returns {string | null}
 */
function spanPath(content, dir) {
  const text = trimBoth(content, ' ');
  if (!text.includes('/') || /[ \t]/.test(text) || hasScheme(text) || text.startsWith('/')) return null;
  const raw = text.split('/');
  if (raw.some((s) => s.startsWith('.') && s !== '.' && s !== '..')) return null;
  const segments = dir === '' ? [] : dir.split('/');
  for (const s of raw) {
    if (s === '' || s === '.') continue;
    if (s !== '..') segments.push(s);
    else if (segments.length > 0) segments.pop();
    else return null;
  }
  return segments.length > 0 ? segments.join('/') : null;
}

/**
 * N425 on the code spans of a file; its argument is the trimmed content of the span.
 * @param {Stage3} s @param {FileRec} file @param {Owner} owner
 */
function codeSpans(s, file, owner) {
  const lines = /** @type {string[]} */ (file.lines);
  for (const [i, tokens] of /** @type {Lexed} */ (file.lex).tokens) {
    if (owner(i) === null) continue;
    for (const t of tokens) {
      if (t.type !== 'span' || (lines[i][t.at - 1] === '[' && lines[i].startsWith('](', /** @type {number} */ (t.end)))) continue;
      const content = lines[i].slice(t.from, t.to);
      const path = spanPath(content, file.dir);
      if (path && (s.files.has(path) || s.files.has(joinPath(path, 'AGENTS.md')) || s.files.has(joinPath(path, 'SKILL.md')))) s.report.notice('N425', lineAt(file, i), trimBoth(content, ' '));
    }
  }
}

/**
 * N426 on the lines of an instruction file, once per line; its argument is the first destination that names something.
 * @param {Stage3 & { identity: import('./identity.mjs').Identity }} s @param {FileRec} file @param {Owner} owner
 */
function wouldBeLinks(s, file, owner) {
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = /** @type {Lexed} */ (file.lex);
  const names = (/** @type {string} */ text) => {
    if (hasScheme(text) || text.startsWith('/')) return false;
    const outcome = resolve(file, text, true, s, '3a');
    return !('refused' in outcome) && !('outside' in outcome);
  };
  lines.forEach((line, i) => {
    if (owner(i) === null || !/[\]<`]/.test(line)) return;
    const everyPosition = !lexed.live[i] || lexed.headings[i] !== null;
    const found = wouldBeDestinations(line, everyPosition, s.identity.isNfc).find((d) => {
      if (names(d.text)) return true;
      const slug = d.kind === 'label' ? s.slug(d.text) : '';
      return slug !== '' && names(`#${slug}`);
    });
    if (found) s.report.notice('N426', lineAt(file, i), found.text);
  });
}

/**
 * N425 and N426 over the faces, skill files and examples files that stratum 3a left in.
 * @param {Stage3 & { identity: import('./identity.mjs').Identity }} s @param {import('./stage2.mjs').Read} read
 */
export function checkSpans(s, read) {
  const keep = (/** @type {Thing} */ t) => (s.report.thingOut(t, '3a') ? null : t);
  for (const part of read.parts.values()) {
    const file = part.face;
    if (!file.lex || part.titleIndex < 0 || s.report.fileOut(file, '3a')) continue;
    const items = [...part.rules, ...part.ways];
    /** @type {Owner} */
    const owner = (i) => {
      if (i <= part.titleIndex) return null;
      const item = items.find((t) => t.index <= i && i < t.end) ?? part.heads.find((h) => h.index === i);
      if (!item) return 'carried';
      if (s.report.thingOut(item, '3a')) return null;
      return item.kind === 'rule' && i !== item.index ? 'none' : item;
    };
    codeSpans(s, file, owner);
    wouldBeLinks(s, file, owner);
  }
  for (const way of read.skills.values()) {
    if (!way.file.lex || s.report.fileOut(way.file, '3a')) continue;
    /** @type {Owner} */
    const owner = (i) => keep(way.tools.find((t) => t.index <= i && i < t.end) ?? way);
    codeSpans(s, way.file, owner);
    wouldBeLinks(s, way.file, owner);
  }
  for (const ex of read.examples) {
    if (!ex.file.lex) continue;
    codeSpans(s, ex.file, (i) => (i === ex.index ? keep(ex) : null));
  }
}
