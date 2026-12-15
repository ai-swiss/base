// The questions of a conversion that are raised once every file is carried (program §9.3): kind 11 for a carried
// text that still names paths below `.ai/`, kind 1 for the old entry files, and the numbering of all of them.

import { isText } from '../core/text.mjs';
import { AGENT_RE, ROUTE_TESTS } from './layout.mjs';
import { said } from './sentences.mjs';
import { importsOf, withoutImports } from './texts.mjs';
import { normalizePosix } from './words.mjs';

// A path below `.ai/` named in a text: `.ai/` at the start of a word, then the characters a path may hold here.
// `.ai/` starts a word when no letter, digit, `_`, `.`, `/` or `-` stands before it (so `x.ai/` and `a/.ai/` name no
// such path). The path ends at white space, at a quote or a typographic quote (`'"«»“”‘’` and the backtick), at a
// bracket of any kind, and at `|,;*$\`, which close a path in prose, a table or a command. test/cases/paths-containment.mjs
// holds a table of texts and the paths found in them.
const WORD_BEFORE = String.raw`A-Za-z0-9_.\/-`;
const ENDS_PATH = String.raw`\s` + '`' + String.raw`'"()\[\]<>{}|,;*$\\` + '«»“”‘’';
export const OLD_PATH_RE = new RegExp(String.raw`(?<![${WORD_BEFORE}])\.ai\/[^${ENDS_PATH}]*`, 'g');
// A link of Markdown, `[text](destination)`.
const LINK_RE = /\[([^\]\n]*)\]\(([^)\s]+)\)/g;

/**
 * The new path of a path of 1.5.3 that a text names, where the converter knows it: a file read has the path it was
 * carried to; a folder or a file that is not there has the path that the mappings give to what lies there (program
 * §9.2, Every mapping).
 */
function newPathFinder(cv, oldPaths) {
  const { inputFiles, links, mapped } = cv.src;
  const { oldToNewLinkTarget } = cv.plan;
  const agentNames = new Set();
  for (const p of oldPaths) {
    const m = AGENT_RE.exec(p);
    if (m && mapped(p)) agentNames.add(m[1]);
  }
  return (written) => {
    const q = normalizePosix(written);
    const asWritten = (x) => (written.endsWith('/') ? `${x}/` : x);
    if (inputFiles.has(q) || links.has(q)) {
      const target = oldToNewLinkTarget.get(q);
      return target && cv.outputFiles.has(target) ? target : null;
    }
    let m;
    if ((m = /^\.ai\/(journal|feedback)(\/.*)?$/.exec(q))) return asWritten(`${m[1]}${m[2] ?? ''}`);
    if ((m = /^\.ai\/experiments\/scenarios(\/.*)?$/.exec(q))) return asWritten(`scenarios${m[1] ?? ''}`);
    if ((m = /^\.ai\/agents\/([^/]+)(\/.*)?$/.exec(q)) && agentNames.has(m[1])) {
      const rest = m[2] ?? '';
      const skill = /^\/skills\/(processes|competences)\/([^/]+)(\/.*)?$/.exec(rest);
      if (skill) return asWritten(`${m[1]}/${skill[2]}${skill[3] ?? ''}`);
      if (/^\/skills(\/|$)/.test(rest)) return null;
      return asWritten(`${m[1]}${rest}`);
    }
    return null;
  };
}

/**
 * Kind 11: a carried text that still names a path below `.ai/`. The text is the person's and is not rewritten; the
 * question names each path once, in the order of the text, with its new path where it is known. The text of a link
 * whose destination is a file of the new folder is no such path: the converter made most of those from code spans,
 * and the link leads where it should. The imports of the old `CLAUDE.md` are asked about by claudeQuestions.
 * Returns the questions by old path.
 */
export function pathQuestions(cv, oldPaths) {
  const newPathOf = newPathFinder(cv, oldPaths);
  const oldPathQuestions = new Map(); // old path -> [question...]
  for (const [before, after] of cv.carried) {
    if (before === ROUTE_TESTS) continue;
    const buf = cv.outputFiles.get(after);
    if (!buf || !isText(buf)) continue;
    const dir = after.includes('/') ? after.slice(0, after.lastIndexOf('/')) : '';
    let text = buf.toString('utf8').replace(LINK_RE, (full, label, dest) => {
      const target = normalizePosix(`${dir}/${dest.replace(/[#?].*$/, '')}`);
      return cv.outputFiles.has(target) ? `[](${dest})` : full;
    });
    if (before === 'CLAUDE.md') text = withoutImports(text);
    const named = [];
    for (const m of text.matchAll(OLD_PATH_RE)) {
      const written = m[0].replace(/[.:!?]+$/, '');
      if (!named.includes(written)) named.push(written);
    }
    if (named.length === 0) continue;
    const paths = named.map((w) => {
      const now = newPathOf(w);
      return now ? said('path now', { path: w, now }) : `\`${w}\``;
    });
    if (!oldPathQuestions.has(before)) oldPathQuestions.set(before, []);
    oldPathQuestions.get(before).push({
      kind: 11,
      after,
      text: said('question old paths', { paths }),
    });
  }
  return oldPathQuestions;
}

/**
 * The old entry files (kind 1): the old `AGENTS.md`, kept as information; the old `CLAUDE.md`, kept as it was
 * written: say if it does not import the new root, and which of its imports name a file the new folder does not
 * have, since Claude Code skips such an import without a word.
 */
export function claudeQuestions(cv) {
  const closing = [];
  if (cv.oldEntryCarried) {
    closing.push({ kind: 1, after: 'about.md', text: said('question old entry') });
  }
  if (cv.oldClaudeCarried) {
    const imports = importsOf(cv.outputFiles.get('CLAUDE.md').toString('utf8'));
    const importsRoot = imports.some((t) => normalizePosix(t) === 'AGENTS.md');
    const absent = [];
    for (const t of imports) {
      if (t.startsWith('/') || t.startsWith('~')) continue;
      if (!cv.outputFiles.has(normalizePosix(t)) && !absent.includes(t)) absent.push(t);
    }
    const named = absent.map((t) => `\`${t}\``);
    const files = named.length > 1 ? said('and', { first: named.slice(0, -1), last: named[named.length - 1] }) : named[0];
    let text = null;
    if (!importsRoot && absent.length > 0) text = said('question claude both', { files });
    else if (!importsRoot) text = said('question claude root');
    else if (absent.length > 0) text = said('question claude absent', { files });
    if (text) closing.push({ kind: 1, after: 'CLAUDE.md', text });
  }
  return closing;
}

/**
 * The questions, numbered in this order: file by file in the order of the paths read, the questions of the file and
 * its question of kind 11; then kind 10; then those of the old entry files; then those of the last step (kind 12).
 * Each row is [number, kind, after, text] (program §9.3, Every question to the person).
 * @typedef {{ kind: number, after: string | null, text: import('./sentences.mjs').Said }} Question
 * @param {any} cv @param {string[]} listedPaths @param {Map<string, Question[]>} oldPathQuestions
 * @param {Question[]} closing @param {Question[]} [last]
 */
export function numberQuestions(cv, listedPaths, oldPathQuestions, closing, last = []) {
  const bySource = new Map();
  for (const q of cv.fileQuestions) {
    if (!bySource.has(q.src)) bySource.set(q.src, []);
    bySource.get(q.src).push(q);
  }
  const allQuestions = [
    ...listedPaths.flatMap((p) => [...(bySource.get(p) ?? []), ...(oldPathQuestions.get(p) ?? [])]),
    { kind: 10, after: null, text: said('question kernel') },
    ...closing,
    ...last,
  ];
  return allQuestions.map((q, idx) => [idx + 1, q.kind, q.after, q.text]);
}
