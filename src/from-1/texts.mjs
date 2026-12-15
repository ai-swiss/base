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
function mapOutsideFences(/** @type {string} */ text, /** @type {(line: string) => string} */ f) {
  /** @type {string | null} */
  let fence = null; // the opening run of the open block, or null
  return text
    .split('\n')
    .map((line) => {
      const fm = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fence === null) {
        if (fm && !(fm[1][0] === '`' && fm[2].includes('`'))) {
          fence = fm[1];
          return line;
        }
        return f(line);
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

/**
 * A text carried from `oldFilePath` to `newFilePath`, outside its fenced code blocks:
 * - each code span of one word that names a file carried, counted from the folder of the old file, from the root, or
 *   from the folder of its agent, made a link to the new path of that file. A span that starts with `/` is kept, and
 *   so is one that names the route tests, since no link may name a file of examples, and one inside the text of a
 *   link, which already leads somewhere;
 * - each link whose destination, counted from the folder of the old file, named a file carried, made to lead to the
 *   new path of that file, its anchor kept; and one that named a map 1.5.3 generated (`mapTargets`, plan.mjs), made to
 *   lead to the face that holds what the map listed. So a link that led somewhere in 1.5.3 leads to the same text in
 *   2.0, and no link the converter moved leaves the folder or names nothing. Every other word is kept.
 * `spans` and `links` say whether each rule changed a byte.
 * @param {string} text @param {string} oldFilePath @param {string} newFilePath
 * @param {Map<string, string | null>} oldToNewLinkTarget @param {Map<string, string>} [mapTargets]
 */
export function rewriteCodeSpans(text, oldFilePath, newFilePath, oldToNewLinkTarget, mapTargets = new Map()) {
  const oldDir = oldFilePath.includes('/') ? oldFilePath.slice(0, oldFilePath.lastIndexOf('/')) : '';
  const newDir = newFilePath.includes('/') ? newFilePath.slice(0, newFilePath.lastIndexOf('/')) : '';
  const agentMatch = /^\.ai\/agents\/([^/]+)\//.exec(oldFilePath);
  const agentDir = agentMatch ? `.ai/agents/${agentMatch[1]}` : null;
  let spans = false;
  let links = false;

  const spansOf = (/** @type {string} */ segment) =>
    segment.replace(/(^|[^`])`([^`\s]+)`(?!`)/g, (full, pre, span) => {
      if (span.startsWith('/')) return full;
      const tries = [];
      if (oldDir) tries.push(normalizePosix(`${oldDir}/${span}`));
      tries.push(normalizePosix(span));
      if (agentDir) tries.push(normalizePosix(`${agentDir}/${span}`));
      for (const cand of tries) {
        if (oldToNewLinkTarget.has(cand)) {
          const targetNew = oldToNewLinkTarget.get(cand);
          if (targetNew === null) return full;
          spans = true;
          return `${pre}[${span}](${relativePath(newDir, targetNew)})`;
        }
      }
      return full;
    });

  const destinationOf = (/** @type {string} */ dest) => {
    if (NOT_A_PATH_RE.test(dest)) return dest;
    const cut = dest.search(/[#?]/);
    const path = cut === -1 ? dest : dest.slice(0, cut);
    const rest = cut === -1 ? '' : dest.slice(cut);
    if (path === '') return dest;
    const old = normalizePosix(oldDir ? `${oldDir}/${path}` : path);
    const target = oldToNewLinkTarget.get(old) ?? mapTargets.get(old) ?? null;
    if (target === null) return dest;
    const now = relativePath(newDir, target) + rest;
    if (now !== dest) links = true;
    return now;
  };

  const out = mapOutsideFences(text, (/** @type {string} */ line) => {
    let done = '';
    let from = 0;
    for (const link of linksIn(line)) {
      done += spansOf(line.slice(from, link.at)) + `[${link.text}](${destinationOf(link.dest)})`;
      from = link.end;
    }
    return done + spansOf(line.slice(from));
  });

  return { text: out, changed: spans || links, spans, links };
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
