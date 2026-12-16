// The texts the converter carries: code spans that name a carried file become links, links lead to the new paths of
// the files they named, and the imports of Claude Code (`@path`) are found. All read a text outside its fenced code
// blocks only.

import { relativePath } from '../core/paths.mjs';
import { normalizePosix } from './words.mjs';

// An import of Claude Code, `@path`, at the start of a line or after white space.
const IMPORT_RE = /(^|\s)@(\S+)/g;

/**
 * Each line of a text outside fenced code blocks passed to `f`, which returns it changed or not; the fence lines and
 * the lines inside a block are kept. A block opens at three or more backticks or tildes, indented by three spaces at
 * most, and closes at a line of the same character, at least as long as the opening run, with nothing but spaces
 * after it (CommonMark 4.5): a block opened by four backticks holds a line of three.
 */
function mapOutsideFences(/** @type {string} */ text, /** @type {(line: string, index: number) => string} */ f) {
  /** @type {string | null} */
  let fence = null; // the opening run of the open block, or null
  return text
    .split('\n')
    .map((line, index) => {
      const fm = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fence === null) {
        if (fm && !(fm[1][0] === '`' && fm[2].includes('`'))) {
          fence = fm[1];
          return line;
        }
        return f(line, index);
      }
      if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length && fm[2].trim() === '') fence = null;
      return line;
    })
    .join('\n');
}

// A destination that is no path of the folder: an anchor alone, an absolute path, a URL with a scheme.
const NOT_A_PATH_RE = /^(#|\/|[A-Za-z][A-Za-z0-9+.-]*:)/;

/**
 * The links of Markdown of one line, `[text](destination)` (an image, `![text](destination)`, holds one), whose
 * destination is not empty and holds no white space; the text runs to the first `]`. Read by hand, in one pass, so
 * that a long line costs no backtracking.
 * @param {string} line
 * @returns {Array<{ at: number, end: number, text: string, dest: string }>}
 */
function linksIn(line) {
  const out = [];
  let i = line.indexOf('[');
  while (i !== -1) {
    const close = line.indexOf(']', i + 1);
    if (close === -1) break;
    const end = line[close + 1] === '(' ? line.indexOf(')', close + 2) : -1;
    const dest = end === -1 ? '' : line.slice(close + 2, end);
    if (dest !== '' && !/\s/.test(dest)) {
      out.push({ at: i, end: end + 1, text: line.slice(i + 1, close), dest });
      i = line.indexOf('[', end + 1);
    } else {
      i = line.indexOf('[', i + 1);
    }
  }
  return out;
}

const folderOf = (/** @type {string} */ path) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/**
 * What a conversion knows of the files a text may name.
 * @typedef {object} Names
 * @property {Map<string, string | null>} targets the new path of each carried file; null where no link may name it
 * @property {Map<string, string>} maps the face that holds what each generated map listed
 */

/**
 * The new path of the carried file a code span names, or null. A path of 1.5.3 was counted from the folder of the text,
 * from the root, or from the folder of the agent: they are tried in this order, and the first that gives a carried file
 * decides. A span that starts with `/` is kept, and so is one that names the route tests, since no link may name a file
 * of examples.
 * @param {string} span @param {string} oldPath @param {Names} names @returns {string | null}
 */
function targetOfSpan(span, oldPath, { targets }) {
  if (span.startsWith('/')) return null;
  const agentDir = /^\.ai\/agents\/[^/]+(?=\/)/.exec(oldPath)?.[0] ?? '';
  const named = [folderOf(oldPath), '', agentDir].map((dir) => normalizePosix(`${dir}/${span}`)).find((path) => targets.has(path));
  return named === undefined ? null : targets.get(named) ?? null;
}

/**
 * A text carried from `from` to `to`, outside its fenced code blocks:
 * - each code span of one word that names a carried file (targetOfSpan) is made a link to the new path of that file;
 *   one inside the text of a link is kept, since it already leads somewhere;
 * - each link whose destination, counted from the folder of the old file, named a file carried is made to lead to the
 *   new path of that file, its anchor kept; and one that named a map 1.5.3 generated, to the face that holds what the
 *   map listed. So a link that led somewhere in 1.5.3 leads to the same text in 2.0, and no link the converter moved
 *   leaves the folder or names nothing. Every other word is kept.
 * `spans` holds each code span made a link, with its line counted from 1 and the new path it leads to; `links` says
 * whether the destination of a link changed.
 * @param {string} text @param {{ from: string, to: string }} paths @param {Names} names
 * @returns {{ text: string, spans: Array<{ line: number, text: string, target: string }>, links: boolean }}
 */
export function rewriteReferences(text, { from, to }, names) {
  const oldDir = folderOf(from);
  const newDir = folderOf(to);
  /** @type {Array<{ line: number, text: string, target: string }>} */
  const spans = [];
  let links = false;

  const spansOf = (/** @type {string} */ segment, /** @type {number} */ line) =>
    segment.replace(/(^|[^`])`([^`\s]+)`(?!`)/g, (full, pre, span) => {
      const target = targetOfSpan(span, from, names);
      if (target === null) return full;
      spans.push({ line, text: span, target });
      return `${pre}[${span}](${relativePath(newDir, target)})`;
    });

  const destinationOf = (/** @type {string} */ dest) => {
    if (NOT_A_PATH_RE.test(dest)) return dest;
    const cut = dest.search(/[#?]/);
    const path = cut === -1 ? dest : dest.slice(0, cut);
    const rest = cut === -1 ? '' : dest.slice(cut);
    if (path === '') return dest;
    const old = normalizePosix(`${oldDir}/${path}`);
    const target = names.targets.get(old) ?? names.maps.get(old) ?? null;
    if (target === null) return dest;
    const now = relativePath(newDir, target) + rest;
    if (now !== dest) links = true;
    return now;
  };

  const out = mapOutsideFences(text, (line, index) => {
    let done = '';
    let at = 0;
    for (const link of linksIn(line)) {
      done += spansOf(line.slice(at, link.at), index + 1) + `[${link.text}](${destinationOf(link.dest)})`;
      at = link.end;
    }
    return done + spansOf(line.slice(at), index + 1);
  });

  return { text: out, spans, links };
}

// Claude Code reads an import, `@path`, outside fenced code blocks and code spans. `eachImport` passes every other
// stretch of a text to `f`, so that one rule finds the imports and leaves them out of the scan of old paths.
const eachImport = (text, f) =>
  mapOutsideFences(text, (line) => line.split('`').map((seg, i) => (i % 2 === 0 ? f(seg) : seg)).join('`'));
// An import names a path: a word with a `/` or a `.`.
const isImport = (t) => t.includes('/') || t.includes('.');

/** The imports of a text, in the order written. */
export function importsOf(text) {
  const found = [];
  eachImport(text, (seg) => {
    for (const m of seg.matchAll(IMPORT_RE)) if (isImport(m[2])) found.push(m[2]);
    return seg;
  });
  return found;
}

/** The text with its imports taken away, the white space before each kept. */
export function withoutImports(text) {
  return eachImport(text, (seg) => seg.replace(IMPORT_RE, (full, pre, t) => (isImport(t) ? pre : full)));
}
