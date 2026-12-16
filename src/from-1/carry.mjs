// What each file read becomes, one function per kind of file: an agent, a process or a competence, a tool sheet, the
// script of a tool, the route tests, and every other file. Each writes into the conversion `cv` the files of the new
// folder, the rows of the report and the questions of the file (program §9.2, Every mapping).

import { formatHeaderValue } from '../core/header.mjs';
import { programSuite } from '../core/m/program.mjs';
import { cmpBytes } from '../core/order.mjs';
import { relativePath, relativePathFault } from '../core/paths.mjs';
import { bodyOf, classifyHeaderKeys, listSkippedLines, parseYamlHeader } from './header.mjs';
import { BELOW_AGENT_RE, JOURNAL_RE, OLD_CONFIG_FILES, ROUTE_TESTS, SCENARIOS_RE } from './layout.mjs';
import { withFieldLines } from './mu.mjs';
import { said } from './sentences.mjs';
import { rewriteReferences } from './texts.mjs';
import { formatToolBlock, scriptlessQuestion, toolQuestions } from './tools.mjs';
import { oneLine, quoteDesc, Refusal } from './words.mjs';

/**
 * A conversion under way: the files read (`src`) and the plan, then what is written as the files are carried: the
 * new files and the old path each is written from, the rows `carried`, `not_carried` and `links_made`, the questions of
 * each file read, and the examples gathered for each file of examples.
 */
export function newConversion(src, plan) {
  const cv = {
    src,
    plan,
    carried: [],
    notCarried: [],
    linksMade: [], // [old path, line, text of the code span, new path it leads to]
    carriedSet: new Set(),
    outputFiles: new Map(), // new path -> bytes
    writtenFrom: new Map(), // new path -> old path that it is written from
    fileQuestions: [],
    examplesByFile: new Map(), // examples.md path -> [line...]
    examplesOrigin: new Map(), // examples.md path -> the old path of the first file that fed it
    oldEntryCarried: false,
    oldClaudeCarried: false,
    // The questions of a file read are kept with its path, so that those raised after the loop (kind 11) stand
    // with the other questions of the same file.
    current: null,
  };
  cv.ask = (...qs) => {
    for (const q of qs) cv.fileQuestions.push({ ...q, src: cv.current });
  };
  // Two files read never share one new path: the second would replace the first without a word. A new path is one
  // path below the new folder, in normal form, so that one path is one key here: every path is made from names
  // checked where they are read (isOneName), and a path that is not is a defect of the converter, refused before
  // anything is written.
  cv.writeFrom = (newPath, buf, oldPath) => {
    const fault = relativePathFault(newPath);
    if (fault !== null) throw new Refusal('R09', 'defect', `the new path ${JSON.stringify(newPath)} of ${oldPath} is no path below the new folder (${fault})`);
    if (cv.writtenFrom.has(newPath) && cv.writtenFrom.get(newPath) !== oldPath) throw new Refusal('R01', 'same path', newPath);
    cv.writtenFrom.set(newPath, oldPath);
    cv.outputFiles.set(newPath, buf);
  };
  // `what` is the id of its sentence (sentences.mjs), or a sentence with its values.
  cv.carry = (oldPath, newPath, what) => {
    cv.carried.push([oldPath, newPath, typeof what === 'string' ? said(what) : what]);
    cv.carriedSet.add(oldPath);
  };
  // An example whose request, in lower case and without what is no letter or digit, is already listed is left out.
  // Returns whether the line was kept.
  cv.addExample = (exFile, req, target, origin) => {
    if (!cv.examplesByFile.has(exFile)) cv.examplesByFile.set(exFile, []);
    if (!cv.examplesOrigin.has(exFile)) cv.examplesOrigin.set(exFile, origin);
    const list = cv.examplesByFile.get(exFile);
    const normKey = req.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (list.some((x) => x.normKey === normKey)) return false;
    list.push({ normKey, line: `- ${req} => ${target}` });
    return true;
  };
  cv.rewrite = rewriterOf(plan, cv.linksMade);
  return cv;
}

/**
 * How a text is carried from its old path to its new one: its code spans and links that name a carried file are made
 * to lead to the new path of that file (texts.mjs). `line` is the line of the old file where the text starts: each
 * code span made a link is a row of `linksMade`, at its line of the old file.
 * @param {any} plan @param {Array<[string, number, string, string]>} linksMade
 */
function rewriterOf(plan, linksMade) {
  const names = { targets: plan.oldToNewLinkTarget, maps: plan.mapTargets };
  return (/** @type {{ text: string, line: number }} */ { text, line }, /** @type {string} */ oldPath, /** @type {string} */ newPath) => {
    const done = rewriteReferences(text, { from: oldPath, to: newPath }, names);
    for (const s of done.spans) linksMade.push([oldPath, line + s.line - 1, s.text, s.target]);
    return done;
  };
}

const utf8Lines = (lines) => Buffer.from(lines.join('\n') + '\n', 'utf8');
// The mark of a way of working that is followed only, written as the first line of its field block (format 3.4).
const FOLLOWED_ONLY = 'Use when: (followed only)';
const headerLines = (preserved) => ['---', ...preserved.map(([k, v]) => `${k}: ${formatHeaderValue(v)}`), '---'];

/**
 * An agent: its face `AGENTS.md` from the title and the description, and the rest of its text as `about.md`.
 * @param {any} cv @param {string} p @param {string} agent
 */
export function convertAgent(cv, p, agent) {
  const hdr = parseYamlHeader(cv.src.readUtf8(p));
  const used = new Set(['title', 'description', 'use_when']);
  const preserved = hdr.hasHeader ? classifyHeaderKeys(hdr.data, used, 'part', p, cv.notCarried) : [];
  listSkippedLines(hdr, p, cv.notCarried);

  const title = oneLine(hdr.data.title) || agent;
  const desc = oneLine(hdr.data.description);
  const useWhen = oneLine(hdr.data.use_when);
  const faceLines = [`# ${title}`];
  for (const [k, v] of preserved) faceLines.push(`Meta: ${k}: ${v}`);
  faceLines.push('');
  if (desc) faceLines.push(desc);
  if (useWhen) faceLines.push(useWhen);
  if (!desc && !useWhen) faceLines.push(agent);

  const aboutBody = cv.rewrite(bodyOf(hdr), p, `${agent}/about.md`).text;
  cv.writeFrom(`${agent}/AGENTS.md`, utf8Lines(faceLines), p);
  cv.writeFrom(`${agent}/about.md`, Buffer.from(aboutBody.endsWith('\n') ? aboutBody : aboutBody + '\n', 'utf8'), p);
  cv.carry(p, `${agent}/AGENTS.md`, 'what agent face');
  cv.carry(p, `${agent}/about.md`, 'what agent rest');
  cv.ask({ kind: 1, after: `${agent}/about.md`, text: said('question agent') });
}

/**
 * A process or a competence: a skill file with its name and description, the header values kept, its keywords as
 * `Names:` lines, its `may_use` as `Uses` links, and the tools whose home it is. A competence is followed only. The
 * skill folder keeps the name of the old one, so no address is invented.
 * @param {any} cv @param {string} p @param {{ agent: string, isComp: boolean, origName: string }} which
 */
export function convertSkill(cv, p, { agent, isComp, origName }) {
  const { plan } = cv;
  const newName = origName;
  const skillFolder = `${agent}/${newName}`;
  const outPath = `${skillFolder}/SKILL.md`;

  const hdr = plan.parsedCache.get(p) || parseYamlHeader(cv.src.readUtf8(p));
  const used = new Set([
    'name', 'description', 'use_when', 'title', 'keywords', 'routing',
    'may_use', 'requires', 'allowed-tools', 'argument-hint', 'user-invocable',
  ]);
  const preserved = hdr.hasHeader ? classifyHeaderKeys(hdr.data, used, 'skill', p, cv.notCarried) : [];
  listSkippedLines(hdr, p, cv.notCarried);
  const outLines = skillHeader(hdr.data, newName, preserved);

  const body = cv.rewrite(bodyOf(hdr), p, outPath).text.replace(/\n+$/, '');
  const bodyLines = body ? body.split('\n') : [];
  if (!bodyLines.some((/** @type {string} */ l) => l.startsWith('# '))) bodyLines.unshift(`# ${oneLine(hdr.data.title) || newName}`, '');
  const keywords = Array.isArray(hdr.data.keywords) ? hdr.data.keywords.map(oneLine).filter(Boolean) : [];
  // A competence is followed only: the mark is the first line of its field block, then the `Names:` lines. They are
  // written where the reader reads the field block (withFieldLines), once the rest of the file is made.
  const fieldLines = [...(isComp ? [FOLLOWED_ONLY] : []), ...keywords.map((kw) => `Names: ${kw}`)];
  const q8 = addMayUse(bodyLines, hdr.data, skillFolder, outPath, plan.oldToNewLinkTarget);

  // The tools whose home is this skill file.
  const homeTools = (plan.toolsBySkillFolder.get(skillFolder) || []).slice().sort((a, b) => cmpBytes(a.id, b.id));
  const q6 = [];
  for (const t of homeTools) {
    bodyLines.push(...formatToolBlock(t));
    q6.push(...toolQuestions(t, skillFolder, outPath));
  }

  cv.writeFrom(outPath, withFieldLines(utf8Lines([...outLines, ...bodyLines]), fieldLines, programSuite()), p);
  cv.carry(p, outPath, isComp ? 'what competence' : 'what process');

  // The questions of a skill file come in this order: kind 2, then 8, then 6, then 3 (program §9.3, Every question
  // to the person).
  if (isComp) {
    cv.ask({ kind: 2, after: outPath, text: said('question competence') });
  }
  cv.ask(...q8, ...q6);
  if (!isComp && hdr.data.routing && typeof hdr.data.routing === 'object') routingOf(cv, hdr.data.routing, { agent, newName, outPath, p });
}

/** The header of a skill file: name, description, the three keys of Claude Code kept, the values kept. */
function skillHeader(data, newName, preserved) {
  const d1 = oneLine(data.description);
  const d2 = oneLine(data.use_when);
  const descText = [d1, d2].filter(Boolean).join(' ') || 'to be written';
  const outLines = ['---', `name: ${newName}`, `description: ${quoteDesc(descText)}`];
  for (const keptKey of ['allowed-tools', 'argument-hint', 'user-invocable']) {
    const v = data[keptKey];
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      const hv = formatHeaderValue(oneLine(v));
      if (hv !== null) outLines.push(`${keptKey}: ${hv}`);
    }
  }
  for (const [k, v] of preserved) {
    outLines.push(`${k}: ${formatHeaderValue(v)}`);
  }
  outLines.push('---');
  return outLines;
}

/**
 * Each `may_use` that names a carried file becomes a line `Uses [...]`, unless the body links to it already; one that
 * names no carried file is a question of kind 8. Returns those questions.
 */
function addMayUse(bodyLines, data, skillFolder, outPath, oldToNewLinkTarget) {
  const mayUse = Array.isArray(data.may_use) ? data.may_use : [];
  const usesLines = [];
  const q8 = [];
  for (const mu of mayUse) {
    const ms = oneLine(typeof mu === 'string' ? mu : (mu && mu.ref) || '');
    if (!ms) continue;
    const targetNew = oldToNewLinkTarget.get(ms);
    if (targetNew) {
      const rp = relativePath(skillFolder, targetNew);
      if (!bodyLines.join('\n').includes(`(${rp})`)) {
        usesLines.push(`Uses [${ms}](${rp}).`);
      }
    } else {
      q8.push({ kind: 8, after: outPath, text: said('question may use', { member: ms }) });
    }
  }
  if (usesLines.length > 0) {
    bodyLines.push('', ...usesLines);
  }
  return q8;
}

/** The routing of a process: its examples go to the examples of its agent; each `avoid_when` is a question of kind 3. */
function routingOf(cv, routing, { agent, newName, outPath, p }) {
  const exs = Array.isArray(routing.examples) ? routing.examples : [];
  for (const ex of exs) {
    const line = oneLine(ex);
    if (line && !line.includes(' => ')) cv.addExample(`${agent}/examples.md`, line, newName, p);
  }
  const avs = Array.isArray(routing.avoid_when) ? routing.avoid_when : [];
  for (const av of avs) {
    const line = oneLine(av);
    if (line) cv.ask({ kind: 3, after: outPath, text: said('question avoid', { line }) });
  }
}

/**
 * A tool sheet: its text, as information. A tool that no process or several require gets a skill folder of its own,
 * holding it; one process alone holds it otherwise (convertSkill).
 */
export function convertToolSheet(cv, p) {
  const info = cv.plan.toolSheets.get(p);
  const used = new Set(['id', 'title', 'description', 'execution']);
  const preserved = classifyHeaderKeys(info.data, used, 'information', p, cv.notCarried);
  listSkippedLines(info, p, cv.notCarried);
  const bodyRewritten = cv.rewrite(bodyOf(info), p, info.newDocPath).text;
  const docLines = preserved.length > 0 ? headerLines(preserved) : [];
  docLines.push(bodyRewritten.replace(/\n$/, ''));
  cv.writeFrom(info.newDocPath, utf8Lines(docLines), p);
  cv.carry(p, info.newDocPath, 'what tool sheet');

  const home = cv.plan.toolHomeBySheet.get(p);
  if (home === null) {
    cv.ask(scriptlessQuestion(info, info.newDocPath));
    return;
  }
  if (home.isOwnFolder) {
    const skOut = `${home.skillFolder}/SKILL.md`;
    const skLines = [
      '---',
      `name: ${info.id}`,
      `description: ${quoteDesc(info.desc || info.title)}`,
      '---',
      `# ${info.title}`,
      FOLLOWED_ONLY,
      ...formatToolBlock(cv.plan.toolsBySkillFolder.get(home.skillFolder).find((t) => t.sheetPath === p)),
    ];
    cv.writeFrom(skOut, utf8Lines(skLines), p);
    cv.carry(p, skOut, said('what tool folder', { users: home.userCount }));
    cv.ask(...toolQuestions(info, home.skillFolder, skOut));
  }
}

/**
 * The route tests: each routed test an example of its agent, each out of scope an example of none (program Annex A.4).
 * The file has one entry in `carried` per examples file that one of its tests gave a line, and none when no test did.
 * @param {any} cv @param {string} p
 */
export function convertRouteTests(cv, p) {
  const tests = cv.src.readJson(p);
  if (!Array.isArray(tests)) throw new Refusal('R04', 'not read', p);
  const fed = new Set();
  for (const t of tests) {
    const expect = t && typeof t.expect === 'object' && t.expect !== null ? t.expect : {};
    const req = oneLine(t && t.request);
    const status = oneLine(expect.status);
    if (!req || req.includes(' => ')) {
      cv.notCarried.push([p, said('reason test request', { request: req })]);
      continue;
    }
    if (status === 'routed' && oneLine(expect.process)) {
      const ag = oneLine(expect.agent);
      // The agent of a test names a folder of the new folder: only an agent of the folder read is one.
      if (ag && !cv.plan.agentFolders.has(ag)) {
        cv.notCarried.push([p, said('reason test agent', { agent: ag, request: req })]);
        continue;
      }
      const exFile = ag ? `${ag}/examples.md` : 'examples.md';
      if (cv.addExample(exFile, req, oneLine(expect.process), p)) fed.add(exFile);
    } else if (status === 'out_of_scope') {
      if (cv.addExample('examples.md', req, 'none', p)) fed.add('examples.md');
    } else {
      cv.notCarried.push([p, said('reason test outcome', { status, request: req })]);
    }
  }
  for (const exFile of [...fed].sort(cmpBytes)) cv.carry(p, exFile, 'what route tests');
  if (fed.size === 0) cv.notCarried.push([p, said('reason no example')]);
}

/**
 * Every other path below `.ai/`, the old entry file, the old configuration, and the documents of the work: the path
 * it is carried to, or null when it is not carried (with its row of `not_carried` and its questions).
 */
function destinationOf(cv, p) {
  let m;
  if ((m = BELOW_AGENT_RE.exec(p))) return `${m[1]}/${m[2]}`;
  if ((m = JOURNAL_RE.exec(p))) return `${m[1]}/${m[2]}`;
  if ((m = SCENARIOS_RE.exec(p))) return `scenarios/${m[1]}`;
  if (p.startsWith('.ai/')) {
    cv.notCarried.push([p, said('reason old program')]);
    return null;
  }
  // A root `AGENTS.md` or `CLAUDE.md` that 1.5.3 generated is not carried (convert.mjs, readSource); one written by
  // hand is the person's: the entry file is kept as information, the `CLAUDE.md` as it was written.
  if (p === 'AGENTS.md') {
    cv.oldEntryCarried = true;
    return 'about.md';
  }
  if (p === 'CLAUDE.md') {
    cv.oldClaudeCarried = true;
    return p;
  }
  if (OLD_CONFIG_FILES.includes(p)) {
    cv.notCarried.push([p, said('reason old configuration')]);
    oldConfigQuestions(cv, p);
    return null;
  }
  return p;
}

/** The fallback of `base.config.json` (kind 9) and the roots of `base.workspace.json` (kind 7) are questions. */
function oldConfigQuestions(cv, p) {
  if (p === 'base.config.json') {
    const fallback = fallbackOf(cv.src.readJson(p)?.routing?.fallback);
    if (fallback) cv.ask({ kind: 9, after: null, text: said('question fallback', { fallback }) });
  } else if (p === 'base.workspace.json') {
    cv.ask({ kind: 7, after: null, text: said('question workspace') });
  }
}

/** The fallback of `base.config.json` as one text: `agent/process` for the form of an object, the text itself for a text. */
function fallbackOf(fb) {
  if (typeof fb === 'string') return fb;
  if (fb && typeof fb === 'object' && fb.agent && fb.process) return `${fb.agent}/${fb.process}`;
  return '';
}

/**
 * A tool sheet whose `id` is not one name of 2.0: the tool is not carried, since its id would name a folder outside
 * its place, and the sheet is copied as any other file.
 */
export function convertRefusedToolSheet(cv, p) {
  cv.notCarried.push([p, said('reason tool id', { id: cv.plan.refusedToolSheets.get(p) })]);
  convertOther(cv, p);
}

/** Any other file, by the three last rows: a document with a header, any other `.md` file, any other file. */
export function convertOther(cv, p) {
  const destPath = destinationOf(cv, p);
  if (destPath === null) return;
  if (!p.endsWith('.md')) {
    cv.writeFrom(destPath, cv.src.inputFiles.get(p), p);
    cv.carry(p, destPath, 'what copied');
    return;
  }
  const txt = cv.src.readUtf8(p);
  const hdr = parseYamlHeader(txt);
  if (hdr.hasHeader && hdr.data.schema_version === 'base.resource.v1') {
    convertDocument(cv, p, destPath, hdr);
    return;
  }
  const rew = cv.rewrite({ text: txt, line: 1 }, p, destPath);
  cv.writeFrom(destPath, Buffer.from(rew.text, 'utf8'), p);
  cv.carry(p, destPath, COPIED[`${rew.spans.length > 0}${rew.links}`]);
}

// The word of a copied `.md` file: whether the converter made links of code spans, and whether it made links lead to
// the new paths of the files they named.
/** @type {Record<string, string>} */
const COPIED = {
  falsefalse: 'what copied',
  truefalse: 'what copied spans',
  falsetrue: 'what copied links',
  truetrue: 'what copied both',
};

/**
 * A document of 1.5.3 (`schema_version: base.resource.v1`): its dates of review and validity become `Due:` lines
 * below its title, and its header is reduced to the values kept. A document marked confidential or sensitive is a
 * question of kind 5.
 */
function convertDocument(cv, p, destPath, hdr) {
  const bodyRewritten = cv.rewrite(bodyOf(hdr), p, destPath).text;
  const bodyLines = bodyRewritten.replace(/\n$/, '').split('\n');
  const h1Idx = bodyLines.findIndex((l) => l.startsWith('# '));
  const used = new Set();
  const dueLines = [];
  if (h1Idx !== -1) {
    if (hdr.data.review_by) {
      used.add('review_by');
      dueLines.push(`Due: ${oneLine(hdr.data.review_by)} review by`);
    }
    if (hdr.data.valid_until) {
      used.add('valid_until');
      dueLines.push(`Due: ${oneLine(hdr.data.valid_until)} valid until`);
    }
    if (dueLines.length > 0) bodyLines.splice(h1Idx + 1, 0, ...dueLines);
  }
  const preserved = classifyHeaderKeys(hdr.data, used, 'information', p, cv.notCarried);
  listSkippedLines(hdr, p, cv.notCarried);
  const outLines = preserved.length > 0 ? headerLines(preserved) : [];
  outLines.push(...bodyLines);
  cv.writeFrom(destPath, utf8Lines(outLines), p);
  cv.carry(p, destPath, 'what document');

  const sens = oneLine(hdr.data.sensitivity || '').toLowerCase();
  if (hdr.data.confidential === true || (sens && sens !== 'internal' && sens !== 'public')) {
    cv.ask({ kind: 5, after: destPath, text: said('question confidential') });
  }
}
