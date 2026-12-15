// The guide folder, its pages, and the line format of data/guide.edits (program Annex B and C.6).
//
// The guide ships as a BASE folder, assets/guide/pages/ (CONCEPTION 5, item 4): its root face carries `BASE: 2.0.`
// so that `check` reads the folder alone as valid, and `base version` names it. Each page is a file of that folder,
// at its path without the leading `guide/`, and so is each release asset, at the place the guide installs it. Nothing
// else is the source of a page: scripts/bundle.mjs writes data/guide.edits from these files (one line per page, in
// the order of GUIDE_PAGE_PATHS, then one line per release asset), and scripts/extract-data.mjs compares Annex B of
// specs/program.md with them and holds data/guide.edits to their build. Both read the pages and write the lines
// through this module, and so do the tests that read a page.
//
// data/guide.edits installs the guide as the part `guide/` of a person's folder (`base change --edits`), not as a
// package: the line of the root face therefore leaves out its `BASE:` line, which below a root would declare a
// package that no part mounts (E322). The folder and the file hold the same bytes otherwise.
//
// A page file is the text of its page followed by one line feed, as Annex B prints it; the line of the page carries
// the text without that line feed, as C.6 writes it. A page file is valid UTF-8 and holds no carriage return and no
// other control character than a line feed or a tab, and its text does not end with a line feed: the reader refuses
// any other file, naming it, so that a page never changes on its way into data/guide.edits.
//
// A line is the JSON array ["write","file",<path>,<text>] with no space outside a string. Inside a string `"`,
// `\`, a line feed and a tab are escaped; every other character is written as itself, never as `\u` and
// digits. No other control character may appear, so this encoder refuses one rather than choose an escape the
// specification does not print.

import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The guide folder, which holds the page files and the release assets, from the root of the repository. */
export const GUIDE_PAGES_DIR = 'assets/guide/pages';

/** The pages of Annex B, in the order Annex B prints them and data/guide.edits writes them. */
export const GUIDE_PAGE_PATHS = Object.freeze([
  'guide/AGENTS.md',
  'guide/examples.md',
  'guide/shape-this-folder/SKILL.md',
  'guide/kind-choice.md',
  'guide/grammar-card.md',
  'guide/reading-a-print/SKILL.md',
  'guide/speaking-and-consent/SKILL.md',
  'guide/start/AGENTS.md',
  'guide/start/propose-adoption/SKILL.md',
  'guide/start/start-from-nothing/SKILL.md',
  'guide/start/start-from-documents/SKILL.md',
  'guide/start/come-from-the-last-release/SKILL.md',
  'guide/shape/AGENTS.md',
  'guide/shape/change-one-line/SKILL.md',
  'guide/shape/put-a-figure-in-a-table/SKILL.md',
  'guide/shape/bring-in-a-table/SKILL.md',
  'guide/shape/add-a-rule/SKILL.md',
  'guide/shape/add-a-way-of-working/SKILL.md',
  'guide/shape/correct-a-mistake/SKILL.md',
  'guide/shape/structure-documents/SKILL.md',
  'guide/shape/move-rename-split/SKILL.md',
  'guide/shape/integrate-a-tool/SKILL.md',
  'guide/shape/configure-studio/SKILL.md',
  'guide/shape/configure-studio/config.example.json',
  'guide/shape/tidy-up/SKILL.md',
  'guide/verify/AGENTS.md',
  'guide/verify/test-a-lock/SKILL.md',
  'guide/verify/pre-commit-and-review/SKILL.md',
  'guide/verify/lock-down-for-end-users/SKILL.md',
  'guide/verify/bring-in-a-package/SKILL.md',
  'guide/verify/set-up-a-harness/SKILL.md',
  'guide/work/AGENTS.md',
  'guide/work/say-that-nothing-fits/SKILL.md',
  'guide/work/keep-a-journal/SKILL.md',
  'guide/work/delegate-to-branches/SKILL.md',
  'guide/work/create-a-decision-sheet/SKILL.md',
  'guide/work/create-a-decision-sheet/decision-spec.example.json',
  'guide/work/run-a-work-ledger/SKILL.md',
  'guide/work/run-a-work-ledger/templates/brief.md',
  'guide/work/run-a-work-ledger/templates/rows.json',
  'guide/work/run-a-work-ledger/templates/LEDGER.md',
  'guide/work/run-a-work-ledger/templates/STATE.md',
  'guide/work/run-a-work-ledger/templates/DECISIONS.md',
  'guide/work/run-a-work-ledger/templates/lane-rules.md',
  'guide/work/run-a-work-ledger/templates/state.json',
  'guide/work/run-a-work-ledger/templates/decisions.json',
]);

/**
 * The release assets of the guide, after its pages in data/guide.edits (C.6): the path each is written at, beside the
 * page that links it, and its file in the guide folder, at that same place.
 */
export const GUIDE_RELEASE_ASSETS = Object.freeze(
  ['guide/start/propose-adoption/proposition.html', 'guide/work/create-a-decision-sheet/render-decision-sheet.mjs', 'guide/work/run-a-work-ledger/prog.mjs'].map(
    (path) => Object.freeze([path, `assets/guide/pages/${path.slice('guide/'.length)}`])
  )
);

/** The page of the root face, the one whose installed line leaves out the `BASE:` line of the folder. */
export const GUIDE_ROOT_PAGE = 'guide/AGENTS.md';

/** The head line that makes the guide folder a BASE folder of its own. */
export const GUIDE_HEAD_LINE = 'BASE: 2.0.';

/** The first lines of data/guide.edits are the pages of Annex B, one per line; the release assets follow. */
export const GUIDE_PAGES = GUIDE_PAGE_PATHS.length;

const PAGE_PREFIX = 'guide/';
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/**
 * The text of a string as C.6 writes it, between its quotation marks.
 * Escapes `"`, `\`, a line feed and a tab; writes every other character as itself.
 * @param {string} str
 * @returns {string}
 * @throws {Error} on any other control character, and on a lone surrogate, which UTF-8 cannot write
 */
export function encodeChangeString(str) {
  let out = '"';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    const ch = str[i];
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\t') out += '\\t';
    else if (code < 0x20) {
      throw new Error(`the control character U+${hex(code)} at offset ${i}, which program Annex C.6 does not write`);
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length && isLowSurrogate(str.charCodeAt(i + 1))) {
      out += ch + str[i + 1];
      i++;
    } else if (code >= 0xd800 && code <= 0xdfff) {
      throw new Error(`the lone surrogate U+${hex(code)} at offset ${i}, which UTF-8 cannot write`);
    } else out += ch;
  }
  return out + '"';
}

/** @param {number} code */
const isLowSurrogate = (code) => code >= 0xdc00 && code <= 0xdfff;
/** @param {number} code */
const hex = (code) => code.toString(16).toUpperCase().padStart(4, '0');

/**
 * One line of data/guide.edits, without its line feed.
 * @param {string} path
 * @param {string} text
 */
export const guideLine = (path, text) => `["write","file",${encodeChangeString(path)},${encodeChangeString(text)}]`;

/**
 * The file of a page, from the root of the repository.
 * @param {string} path a path of GUIDE_PAGE_PATHS
 */
export function pageFile(path) {
  if (!path.startsWith(PAGE_PREFIX)) throw new Error(`${path}: a page of the guide starts with ${PAGE_PREFIX}`);
  return `${GUIDE_PAGES_DIR}/${path.slice(PAGE_PREFIX.length)}`;
}

/**
 * The bytes of a file as text, refused unless they are valid UTF-8. A byte order mark is kept as a character.
 * @param {string} abs
 * @param {string} name the file as the message names it
 */
export function readStrictUtf8(abs, name) {
  try {
    return STRICT_UTF8.decode(readFileSync(abs));
  } catch (e) {
    if (e instanceof TypeError) throw new Error(`${name} is not valid UTF-8 (a lone surrogate or a broken sequence): write it again as UTF-8`, { cause: e });
    throw e;
  }
}

/**
 * The text of one page from the content of its file: the content without its last line feed.
 * @param {string} content
 * @param {string} name the file as the message names it
 */
function pageTextOf(content, name) {
  const fix = 'write the page again, then run npm run build';
  const cr = content.indexOf('\r');
  if (cr >= 0) throw new Error(`${name}: a carriage return at offset ${cr}; a page ends its lines with a line feed alone: ${fix}`);
  if (!content.endsWith('\n')) throw new Error(`${name} does not end with a line feed: ${fix}`);
  const text = content.slice(0, -1);
  if (text === '' || text.endsWith('\n')) throw new Error(`${name} ends with an empty line, which no line of data/guide.edits can carry (C.6): ${fix}`);
  return text;
}

/**
 * The content of the file of a page: its text and one line feed. pageTextOf is its inverse.
 * @param {string} text
 */
export const pageFileContent = (text) => `${text}\n`;

/** @typedef {{ path: string, file: string, text: string, line: string }} GuidePage */

/**
 * One page, read from its file.
 * @param {string} root the root of the repository
 * @param {string} path a path of GUIDE_PAGE_PATHS
 * @returns {GuidePage}
 */
export function readGuidePage(root, path) {
  const file = pageFile(path);
  let stat;
  try {
    stat = lstatSync(join(root, file));
  } catch {
    throw new Error(`${file}, the page ${path} of GUIDE_PAGE_PATHS in scripts/guide-change.mjs, is missing: restore it, or remove its path from the list`);
  }
  if (!stat.isFile()) throw new Error(`${file} is not a plain file: a page of the guide is one`);
  const text = pageTextOf(readStrictUtf8(join(root, file), file), file);
  let line;
  try {
    line = guideLine(path, path === GUIDE_ROOT_PAGE ? installedRootText(text, file) : text);
  } catch (e) {
    throw new Error(`${file} holds ${/** @type {Error} */ (e).message}: write the page again, then run npm run build`, { cause: e });
  }
  return { path, file, text, line };
}

/**
 * The text of the root face as the guide installs it, a part of another folder: the page without the line
 * `BASE: 2.0.` directly under its title. A root face without that line is refused, since the folder would then not be
 * a BASE folder of its own and `check` on it would answer E232.
 * @param {string} text the page text
 * @param {string} file the file as the message names it
 */
export function installedRootText(text, file) {
  const lines = text.split('\n');
  if (!lines[0].startsWith('# ') || lines[1] !== GUIDE_HEAD_LINE) {
    throw new Error(`${file} does not hold the line ${GUIDE_HEAD_LINE} directly under its title: the guide ships as a BASE folder, so its root face declares it; write the line back`);
  }
  return [lines[0], ...lines.slice(2)].join('\n');
}

/**
 * Every page of the guide, in the order of GUIDE_PAGE_PATHS. A file of the guide folder that is neither a page of the
 * list nor a release asset is refused, so that nothing is left out of data/guide.edits in silence.
 * @param {string} root the root of the repository
 * @returns {GuidePage[]}
 */
export function readGuidePages(root) {
  const listed = new Set(GUIDE_PAGE_PATHS.map(pageFile));
  if (listed.size !== GUIDE_PAGE_PATHS.length) throw new Error('scripts/guide-change.mjs: GUIDE_PAGE_PATHS names a page twice');
  const assets = new Set(GUIDE_RELEASE_ASSETS.map(([, file]) => file));
  const unlisted = filesUnder(root, GUIDE_PAGES_DIR).filter((f) => !listed.has(f) && !assets.has(f));
  if (unlisted.length > 0) {
    throw new Error(`${unlisted.join(', ')}: no page of GUIDE_PAGE_PATHS and no release asset in scripts/guide-change.mjs; add its path to the list where Annex B prints it, or remove the file`);
  }
  return GUIDE_PAGE_PATHS.map((path) => readGuidePage(root, path));
}

/**
 * The files under a folder, as paths from the root, links and other non-folders included.
 * @param {string} root
 * @param {string} dir
 * @returns {string[]}
 */
function filesUnder(root, dir) {
  /** @type {string[]} */
  const out = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...filesUnder(root, rel));
    else out.push(rel);
  }
  return out;
}

/**
 * The lines of a text of guide.edits form, read back: each line a `write file` of a path and a text, written as C.6
 * writes it. An empty line, a line that is not that array, or one written with other spaces or escapes is refused,
 * naming its number.
 * @param {string} raw the text of the file
 * @param {string} name the file as the message names it
 * @returns {{ path: string, text: string, line: string }[]}
 */
export function decodeGuideChange(raw, name) {
  if (raw === '') return [];
  if (!raw.endsWith('\n')) throw new Error(`${name} does not end with a line feed (C.6): run npm run build`);
  return raw.slice(0, -1).split('\n').map((line, idx) => {
    const where = `${name} line ${idx + 1}`;
    if (line === '') throw new Error(`${where} is empty; C.6 writes no empty line: run npm run build`);
    let arr;
    try {
      arr = JSON.parse(line);
    } catch {
      throw new Error(`${where} is not JSON`);
    }
    if (!Array.isArray(arr) || arr.length !== 4 || arr[0] !== 'write' || arr[1] !== 'file' || typeof arr[2] !== 'string' || typeof arr[3] !== 'string') {
      throw new Error(`${where} is no ["write","file",<path>,<text>]`);
    }
    let written;
    try {
      written = guideLine(arr[2], arr[3]);
    } catch (e) {
      throw new Error(`${where} (${arr[2]}) holds ${/** @type {Error} */ (e).message}`, { cause: e });
    }
    if (written !== line) throw new Error(`${where} is not written as C.6 says (spaces or escapes)`);
    return { path: arr[2], text: arr[3], line };
  });
}
