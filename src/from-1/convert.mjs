// The conversion of a folder of 1.5.3 into a new folder of the format 2.0 (program §9.2): every file is read, the
// plan is made, each file is carried by its row, μ is the last step, the questions are raised, and the whole new
// folder is shown as a print with a witness. The new folder is written only by a second call that carries that
// witness, the yes of the person to exactly what was shown.

import { basename } from 'node:path';
import { harnessRow } from '../core/harnesses.mjs';
import { sha256Hex } from '../core/hash.mjs';
import { cmpBytes } from '../core/order.mjs';
import { fold } from '../core/m/program.mjs';
import { isTitle, rootHead } from '../core/root-head.mjs';
import { isText } from '../core/text.mjs';
import { isProposalWitness, proposalWitness, witnessMatches } from '../core/witness.mjs';
import {
  convertAgent, convertOther, convertRefusedToolSheet, convertRouteTests, convertSkill, convertToolSheet, newConversion,
} from './carry.mjs';
import { checkFolders, walkFolder } from './folder.mjs';
import { preReleaseRoot } from './heads.mjs';
import { AGENT_RE, GENERATED_MARK, HEAD_TEXTS, ROUTE_TESTS, SCAFFOLD_RE, SKILL_RE } from './layout.mjs';
import { lastStep } from './last-step.mjs';
import { planPaths } from './plan.mjs';
import { claudeQuestions, numberQuestions, pathQuestions } from './questions.mjs';
import { isSaid, render, said } from './sentences.mjs';
import { Refusal, withoutMark } from './words.mjs';
import { writeNewFolder } from './write.mjs';
import { parseStrictJson } from '../core/safe-json.mjs';


/**
 * Convert the folder `folderArg` into the new folder `outArg`, and return the report as `{ result, columns }`. With
 * no `expect` nothing is written: the report holds the whole new folder (`files`, `patch`) and its witness. With
 * `expect`, the witness computed now must equal it, and the new folder is written; another witness writes nothing.
 * `repin` is the person's yes to rewriting the `Mounts:` pins that the last step changed. `title` is the title of the
 * new root, in place of the one the folder read gives. `lang` is the language of the kernel written and of the report,
 * one of sentences.mjs.
 * @param {string} folderArg @param {string} outArg
 * @param {{ expect?: string | null, repin?: boolean, title?: string | null, call?: string | (() => string), lang?: string }} [options] `call` is the call to
 *   repeat with the witness, as the person typed it, for the line `next`
 */
export function convertFrom1(folderArg, outArg, { expect = null, repin = false, title = null, call = '', lang = 'en' } = {}) {
  if (expect !== null && !isProposalWitness(expect)) throw new Refusal('R01', 'form', `expect: ${expect}`);
  const { srcAbs, outAbs, srcReal } = checkFolders(folderArg, outArg);
  const titles = { asked: title, folderName: basename(srcReal) };
  checkTitles(titles, folderArg);
  const src = readSource(srcAbs);
  const oldPaths = [...src.inputFiles.keys()].sort(cmpBytes);
  // The report counts and lists the links with the files, in the order of the old paths.
  const listedPaths = [...oldPaths, ...src.links, ...src.others.keys()].sort(cmpBytes);
  const filesRead = listedPaths.length;

  const cv = newConversion(src, planPaths(oldPaths, src));
  for (const p of listedPaths) {
    cv.current = p;
    carryOne(cv, p);
  }

  // The examples files, from the headers and then from the route tests.
  for (const [exPath, list] of [...cv.examplesByFile.entries()].sort((a, b) => cmpBytes(a[0], b[0]))) {
    if (list.length === 0) continue;
    cv.writeFrom(exPath, Buffer.from(list.map((x) => x.line).join('\n') + '\n', 'utf8'), cv.examplesOrigin.get(exPath));
  }

  writeRoot(cv, titles, lang);

  refuseOnePath(cv.outputFiles);
  const last = lastStep(cv.outputFiles, { repin });
  const questions = numberQuestions(cv, listedPaths, pathQuestions(cv, oldPaths), claudeQuestions(cv), last.questions);
  const witness = witnessOf(last.files);

  // Everything is read and computed; only a call that carries the witness of this very folder writes it.
  /** @type {Array<[string, string]>} */
  let notFlushed = [];
  if (expect !== null) {
    if (!witnessMatches(expect, witness)) throw new Refusal('R05', 'changed since shown', 'conversion');
    notFlushed = writeNewFolder(outAbs, outArg, last.files);
  }
  return reportOf(cv, { filesRead, questions, last, witness, written: expect !== null, notFlushed, call }, lang);
}

/**
 * Refused (R01 `form`) before anything is read: a title asked that is no title; with none asked, a name of the folder
 * read that is none, since it would be the title of the new root.
 * @param {{ asked: string | null, folderName: string }} titles @param {string} folderArg
 */
function checkTitles({ asked, folderName }, folderArg) {
  if (!isTitle(asked ?? folderName)) throw new Refusal('R01', 'form', asked === null ? `folder: ${folderArg}` : `title: ${asked}`);
}

/**
 * The head texts of the root of 2.0 (program 9.2, The root): `AGENTS.md` as `start` writes it, in the language of the
 * call, with what followed the kernel of the pre-release after it where the folder read holds the root of a
 * pre-release of 2.0. Its title is the one asked, else that of the pre-release, else the name of the folder read. Where 1.5.3 generated a `CLAUDE.md`, the `CLAUDE.md` that
 * `connect claude` proposes takes its place; a folder read with none gets none, since a harness file is `connect`'s.
 * @param {any} cv @param {{ asked: string | null, folderName: string }} titles @param {string} lang
 */
function writeRoot(cv, { asked, folderName }, lang) {
  const pre = cv.src.preRelease;
  const title = asked ?? pre?.title ?? folderName;
  const rest = pre ? cv.rewrite(pre.rest, 'AGENTS.md', 'AGENTS.md').text : '';
  cv.writeFrom('AGENTS.md', Buffer.from(rootHead(title, lang, pre?.pages ?? false) + rest, 'utf8'), pre ? 'AGENTS.md' : null);
  if (pre) cv.carry('AGENTS.md', 'AGENTS.md', 'what pre-release root');
  if (cv.src.isGenerated('CLAUDE.md')) {
    const claude = harnessRow('claude');
    if (claude === null) throw new Error('data/harness-files.tsv holds no row in force for the harness claude');
    cv.writeFrom(claude.file, Buffer.from(`${claude.text}\n`, 'utf8'), null);
  }
}

/** A sentence of the converter, or a text it holds as written, in the language of the report. @param {string} lang */
const sayIn = (lang) => (/** @type {unknown} */ v) => (isSaid(v) ? render(lang, v) : v);

/**
 * The report of a conversion (program §9.1, Output): the four numbers and four lists, then the new folder, its
 * witness and, when nothing was written yet, the call that writes it and the whole new folder as a patch.
 * @param {any} cv
 * @param {{ filesRead: number, questions: any[][], last: ReturnType<typeof lastStep>, witness: string, written: boolean,
 *   notFlushed: Array<[string, string]>, call: string | (() => string) }} at
 * @param {string} lang
 */
function reportOf(cv, { filesRead, questions, last, witness, written, notFlushed, call }, lang) {
  const files = last.files;
  const say = sayIn(lang);
  const paths = [...files.keys()].sort(cmpBytes);
  return {
    result: {
      files_read: filesRead,
      files_carried: cv.carriedSet.size,
      files_not_carried: filesRead - cv.carriedSet.size,
      files_written: files.size,
      carried: cv.carried
        .sort((/** @type {string[]} */ a, /** @type {string[]} */ b) => cmpBytes(a[0], b[0]) || cmpBytes(a[1], b[1]))
        .map((/** @type {any[]} */ [before, after, what]) => ({ before, after, what: say(what) })),
      questions: questions.map((/** @type {any} */ q) => (Array.isArray(q) ? { number: q[0], kind: q[1], after: q[2], text: say(q[3]) } : q)),
      not_carried: cv.notCarried.map((/** @type {any[]} */ [before, reason]) => ({ before, reason: say(reason) })),
      links_made: cv.linksMade
        .sort((/** @type {any[]} */ a, /** @type {any[]} */ b) => cmpBytes(a[0], b[0]) || a[1] - b[1])
        .map((/** @type {any[]} */ [before, line, text, destination]) => ({ before, line, text, destination })),
      files: paths.map((p) => ({ path: p, lines: linesOf(files.get(p) ?? Buffer.alloc(0)), digest: `sha256:${sha256Hex(files.get(p) ?? Buffer.alloc(0))}` })),
      follows_written: last.follows,
      pins: last.pins.map((/** @type {any} */ p) => (Array.isArray(p) ? { face: p[0], line: p[1], package: p[2], pinned: p[3], now: p[4], repinned: p[5] } : p)),
      records_now_predate_it: last.records,
      written: written ? 'yes' : 'no',
      not_flushed: notFlushed.map((/** @type {any} */ e) => (Array.isArray(e) ? { path: e[0], cause: e[1] } : e)),
      in_force: say(said(written ? 'in force written' : 'in force shown')),
      witness,
      next: written ? null : [typeof call === 'function' ? call() : call, '--expect', witness].join(' '),
      patch: written ? null : patchOf(files),
    },
  };
}

/** The number of lines of a text file, or null for a file that is not text. @param {Buffer} buf */
function linesOf(buf) {
  if (!isText(buf)) return null;
  const text = buf.toString('utf8');
  if (text === '') return 0;
  return text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

/**
 * The witness of a new folder: the witness of a proposal (I.5.7) with no agreed line and one entry, path and SHA-256,
 * per file, as it is computed for a first agreement. It moves when one byte or one path of the new folder
 * moves.
 * @param {Map<string, Buffer>} files
 */
function witnessOf(files) {
  return proposalWitness([], [...files.keys()].map((p) => [p, sha256Hex(files.get(p) ?? Buffer.alloc(0))]));
}

/**
 * A line of a text shown in the patch: each control character of C0, DEL and C1 but the tab is written as JSON writes
 * it, so the print moves no cursor and colours no terminal (program §2.3, rule 7). The JSON form holds the bytes.
 * @param {string} line
 */
function shown(line) {
  let out = '';
  for (const ch of line) {
    const c = ch.charCodeAt(0);
    const control = (c < 0x20 && c !== 0x09) || (c >= 0x7f && c <= 0x9f);
    if (!control) out += ch;
    else out += c === 0x0d ? '\\r' : '\\u' + c.toString(16).padStart(4, '0');
  }
  return out;
}

/**
 * The whole new folder as a unified difference against nothing: every file added, with every line, in the order of
 * the paths; a file that is not text is one line with its size.
 * @param {Map<string, Buffer>} files
 */
function patchOf(files) {
  const out = [];
  for (const [p, buf] of [...files].sort((a, b) => cmpBytes(a[0], b[0]))) {
    if (!isText(buf)) {
      out.push(`Binary file b/${p} added (${buf.length} bytes)`);
      continue;
    }
    out.push('--- /dev/null', `+++ b/${p}`);
    const n = linesOf(buf);
    if (n === 0) continue;
    const text = buf.toString('utf8');
    const lines = (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n');
    out.push(`@@ -0,0 +1,${n} @@`, ...lines.map((l) => `+${shown(l)}`));
    if (!text.endsWith('\n')) out.push('\\ No newline at end of file');
  }
  return out.join('\n') + '\n';
}

/**
 * Refused (R01 `same path`) before the print: a new file at a path that is also a folder of another new file
 * (`ag` beside `ag/AGENTS.md`), which no disk holds; and two new paths, or two of their folders, that are one name once
 * folded as the format folds a name (case, and the form of the letters): the disks of macOS and Windows hold them as
 * one, so what they would hold is not what was shown, and git gives them back apart. The hint names the two.
 * @param {Map<string, Buffer>} outputFiles
 */
function refuseOnePath(outputFiles) {
  const folders = new Set();
  for (const rel of outputFiles.keys()) {
    for (let i = rel.indexOf('/'); i !== -1; i = rel.indexOf('/', i + 1)) folders.add(rel.slice(0, i));
  }
  for (const rel of [...outputFiles.keys()].sort(cmpBytes)) {
    if (folders.has(rel)) throw new Refusal('R01', 'same path', rel);
  }
  /** @type {Map<string, string>} */
  const byName = new Map();
  for (const path of [...folders, ...outputFiles.keys()].sort(cmpBytes)) {
    const key = fold(path);
    const first = byName.get(key);
    if (first !== undefined) throw new Refusal('R01', 'same path', path, said('hint one name', { first, second: path }));
    byName.set(key, path);
  }
}

/**
 * The files read and how they are read. A file below `.ai/` or a head text of the root (HEAD_TEXTS) that holds the
 * mark of a generated file, and a path that holds a dot name beside a leading `.ai/`, are not carried and take part
 * in no mapping (program §9.2, Every mapping). `preRelease` is the root of a pre-release of 2.0, or null.
 */
function readSource(srcAbs) {
  const { files: inputFiles, links, others } = walkFolder(srcAbs);
  const readUtf8 = (p) => {
    const buf = inputFiles.get(p);
    if (!isText(buf)) throw new Refusal('R04', 'not read', p);
    return buf.toString('utf8');
  };
  const readJson = (p) => {
    try {
      return parseStrictJson(withoutMark(readUtf8(p)));
    } catch (err) {
      if (err instanceof Refusal) throw err;
      throw new Refusal('R04', 'not read', p);
    }
  };
  const isGenerated = (p) => (p.startsWith('.ai/') || HEAD_TEXTS.includes(p)) && inputFiles.has(p) && inputFiles.get(p).includes(GENERATED_MARK);
  const hasDotName = (p) => (p.startsWith('.ai/') ? p.slice(4) : p).split('/').some((s) => s.startsWith('.'));
  // A name with a backslash is no name of the format (E103) and is a separator on Windows: no file is carried there.
  const hasBackslash = (p) => p.includes('\\');
  const isScaffold = (p) => SCAFFOLD_RE.test(p);
  const mapped = (p) => !isGenerated(p) && !hasDotName(p) && !hasBackslash(p) && !isScaffold(p);
  const root = inputFiles.get('AGENTS.md');
  const preRelease = root && !isGenerated('AGENTS.md') && isText(root) ? preReleaseRoot(root) : null;
  return { inputFiles, links, others, readUtf8, readJson, isGenerated, hasDotName, hasBackslash, isScaffold, mapped, preRelease };
}

/** One file or link read, carried by the first mapping that takes its path (program §9.2, Every mapping). */
function carryOne(cv, p) {
  const { src, plan } = cv;
  if (src.links.has(p)) {
    cv.notCarried.push([p, said('reason link')]);
    return;
  }
  if (src.others.has(p)) {
    cv.notCarried.push([p, src.others.get(p)]);
    return;
  }
  if (src.isGenerated(p)) {
    cv.notCarried.push([p, said('reason generated')]);
    return;
  }
  if (src.hasDotName(p)) {
    cv.notCarried.push([p, said('reason dot name')]);
    return;
  }
  if (src.hasBackslash(p)) {
    cv.notCarried.push([p, said('reason backslash')]);
    return;
  }
  if (src.isScaffold(p)) {
    cv.notCarried.push([p, said('reason scaffold')]);
    return;
  }
  // The root of a pre-release is written with the root of 2.0 (writeRoot).
  if (p === 'AGENTS.md' && src.preRelease) return;
  let m;
  if ((m = AGENT_RE.exec(p))) {
    convertAgent(cv, p, m[1]);
  } else if ((m = SKILL_RE.exec(p))) {
    convertSkill(cv, p, { agent: m[1], isComp: m[2] === 'competences', origName: m[3] });
  } else if (plan.toolSheets.has(p)) {
    convertToolSheet(cv, p);
  } else if (plan.refusedToolSheets.has(p)) {
    convertRefusedToolSheet(cv, p);
  } else if (plan.scriptToTarget.has(p)) {
    const target = plan.scriptToTarget.get(p);
    cv.writeFrom(target, src.inputFiles.get(p), p);
    cv.carry(p, target, 'what script');
  } else if (p === ROUTE_TESTS) {
    convertRouteTests(cv, p);
  } else {
    convertOther(cv, p);
  }
}
