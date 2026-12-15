#!/usr/bin/env node
// The legal texts of the repository, held to what LICENSING.md says: node scripts/check-legal.mjs [--root <folder>]
//
// It needs no tool beside Node and git. It does not replace `reuse lint`, which npm run test:docs runs where the
// tool is installed; it holds what that tool does not read: that the licence texts are the published ones, that the
// text of the standard and the two suites carry the licences decided on 5 December 2026, that the same bytes carry
// one licence, and that the pages a lawyer reads (NOTICE, LICENSING, TRADEMARKS, GOVERNANCE, CONTRIBUTING) say the
// points they must say and hold no blank left to fill.
//
// Every check prints one line, `ok` or `FAIL`, and a failure says what to change. The run ends with status 1 when
// one check fails, and with status 2 when it could not run (a file it reads is missing, REUSE.toml is in a form
// scripts/licences.mjs does not read). It reads the files git tracks or would track; where the folder is no git
// checkout, it reads every file under it and says so.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { usePrivateHome } from './lib/private-home.mjs';

const args = process.argv.slice(2);
const rootAt = args.indexOf('--root');
const ROOT = resolve(rootAt >= 0 ? args[rootAt + 1] : join(dirname(fileURLToPath(import.meta.url)), '..'));

// The published texts, as read on 5 December 2026 at the address beside each: the SHA-256 of the file LICENSES/ ships.
/** @type {Record<string, [string, string]>} */
const PUBLISHED = {
  'Apache-2.0': ['cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30', 'https://www.apache.org/licenses/LICENSE-2.0.txt'],
  'CC-BY-4.0': ['9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411', 'https://creativecommons.org/licenses/by/4.0/legalcode.txt'],
  'MIT': ['b85dcd3e453d05982552c52b5fc9e0bdd6d23c6f8e844b984a88af32570b0cc0', 'https://opensource.org/license/mit'],
  'OFL-1.1': ['262481e844521b326f5ecd053e59b98c8b2da78c8ee1bdbb6e8174305e54935a', 'https://raw.githubusercontent.com/rsms/inter/master/LICENSE.txt'],
  'Unicode-3.0': ['e7a93b009565cfce55919a381437ac4db883e9da2126fa28b91d12732bc53d96', 'https://www.unicode.org/license.txt'],
};

// Known third-party files and folders that must never take the BASE copyright holder alone.
/** @type {Array<[string, string, string[]]>} */
const THIRD_PARTY_HOLDERS = [
  ['test/fixtures/mcp-schema/', 'Model Context Protocol', ['SOURCES.tsv']],
  ['ui/tokens/fonts/', 'The Inter Project Authors', []],
  ['data/studio.html', 'The Inter Project Authors', []],
  ['assets/guide/pages/start/propose-adoption/proposition.html', 'The Inter Project Authors', []],
  ['assets/guide/pages/work/create-a-decision-sheet/render-decision-sheet.mjs', 'The Inter Project Authors', []],
  ['contrib/studio-cothinker/panel.html', 'The Inter Project Authors', []],
  ['data/guide.edits', 'The Inter Project Authors', []],
  ['docs/mechanisms.html', 'The Inter Project Authors', []],
  ['dist/base.mjs', 'The Inter Project Authors', []],
  ['CODE_OF_CONDUCT.md', 'Contributor Covenant', []],
  ['CODE_OF_CONDUCT.fr.md', 'Contributor Covenant', []],
  ['data/casefold.txt', 'Unicode, Inc.', []],
  ['data/ccc.txt', 'Unicode, Inc.', []],
  ['data/chars.txt', 'Unicode, Inc.', []],
  ['data/compose.txt', 'Unicode, Inc.', []],
  ['data/decomp.txt', 'Unicode, Inc.', []],
  ['data/ignorable.txt', 'Unicode, Inc.', []],
  ['suite/casefold.txt', 'Unicode, Inc.', []],
  ['suite/ccc.txt', 'Unicode, Inc.', []],
  ['suite/chars.txt', 'Unicode, Inc.', []],
  ['suite/compose.txt', 'Unicode, Inc.', []],
  ['suite/decomp.txt', 'Unicode, Inc.', []],
  ['suite/ignorable.txt', 'Unicode, Inc.', []],
  ['test/oracle/cp5/data/', 'Unicode, Inc.', []],
  ['dist/base.mjs', 'Unicode, Inc.', []],
  ['dist/base-from-1.mjs', 'Unicode, Inc.', []],
];

// The decision of 5 December 2026: the licence of the text of the standard, and the licences a file of a suite may carry.
const STANDARD_TEXT = { under: 'specs/', expression: 'CC-BY-4.0' };
const SUITES = { under: ['suite/', 'suite-interface/'], expressions: ['Apache-2.0', 'Unicode-3.0'] };
// Folders where the build or a checkpoint keeps byte copies of the files of a suite.
const COPIES_UNDER = ['suite/', 'suite-interface/', 'data/', 'test/oracle/'];

// The pages a lawyer reads, and what each must say. A phrase is searched as written, in the page named.
const LEGAL_PAGES = ['NOTICE', 'LICENSING.md', 'LICENSING.fr.md', 'TRADEMARKS.md', 'TRADEMARKS.fr.md', 'GOVERNANCE.md', 'GOVERNANCE.fr.md', 'CONTRIBUTING.md', 'CONTRIBUTING.fr.md'];
const MUST_SAY = [
  ['LICENSING.md', 'no patent licence', 'the patent limit of the text of the standard'],
  ['LICENSING.fr.md', 'aucune licence de brevet', 'the patent limit of the text of the standard'],
  ['LICENSING.md', 'art. 100', 'the limit Swiss law sets to an exclusion of liability'],
  ['LICENSING.fr.md', 'art. 100', 'the limit Swiss law sets to an exclusion of liability'],
  ['LICENSING.md', 'TRADEMARKS.md', 'where the rules of the name are'],
  ['LICENSING.fr.md', 'TRADEMARKS.fr.md', 'where the rules of the name are'],
  ['NOTICE', 'CHE-338.248.751', 'the publisher and its register number'],
  ['LICENSING.md', 'CHE-338.248.751', 'the publisher and its register number'],
  ['LICENSING.fr.md', 'CHE-338.248.751', 'the publisher and its register number'],
  ['GOVERNANCE.md', 'CHE-338.248.751', 'the publisher and its register number'],
  ['GOVERNANCE.fr.md', 'CHE-338.248.751', 'the publisher and its register number'],
  ['NOTICE', 'Unicode, Inc.', 'the notice of the Unicode tables'],
  ['NOTICE', 'The Inter Project Authors', 'the notice of the text font'],
  ['NOTICE', 'LICENSES/', 'where the licence texts are'],
  ['GOVERNANCE.md', 'TRADEMARKS.md', 'where the rules of the name are'],
  ['GOVERNANCE.fr.md', 'TRADEMARKS.fr.md', 'where the rules of the name are'],
  ['GOVERNANCE.md', 'sole editor', 'who publishes an edition of the standard'],
  ['GOVERNANCE.fr.md', 'seule à éditer', 'who publishes an edition of the standard'],
  ['CONTRIBUTING.md', 'developercertificate.org', 'the Developer Certificate of Origin'],
  ['CONTRIBUTING.fr.md', 'developercertificate.org', 'the Developer Certificate of Origin'],
  ['CONTRIBUTING.md', 'Signed-off-by', 'the line a commit carries'],
  ['CONTRIBUTING.fr.md', 'Signed-off-by', 'the line a commit carries'],
  ['TRADEMARKS.md', 'conformance.md', 'where the rules of a conformance claim are'],
  ['TRADEMARKS.fr.md', 'conformite.md', 'where the rules of a conformance claim are'],
];
// A blank left for the maintainer: the release does not go out with one.
const BLANKS = ['[TO COMPLETE', '[À COMPLÉTER'];
// What the npm package must carry of these pages.
const PACKAGED = ['LICENSE', 'NOTICE', 'LICENSES/', 'LICENSING.md', 'LICENSING.fr.md', 'TRADEMARKS.md', 'TRADEMARKS.fr.md', 'REUSE.toml'];

/** @param {string} message @returns {never} */
function stop(message) {
  console.error(`check-legal could not run: ${message}`);
  process.exit(2);
}

/** @param {string} rel */
function read(rel) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) return null;
  return readFileSync(abs);
}

function resolveOnPath(/** @type {string} */ name) {
  const sep = process.platform === 'win32' ? ';' : ':';
  const fileName = process.platform === 'win32' ? `${name}.exe` : name;
  for (const dir of (process.env.PATH ?? '').split(sep)) {
    const candidate = dir ? join(dir, fileName) : '';
    if (candidate && existsSync(candidate)) return candidate;
  }
  return null;
}

function listFiles() {
  // The listing is the repository's alone: git then reads no configuration or global ignore file of the person.
  usePrivateHome();
  const gitBin = resolveOnPath('git');
  const ls = gitBin ? spawnSync(gitBin, ['-C', ROOT, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', timeout: 30000 }) : { status: 1, stdout: '' };
  if (ls.status === 0 && existsSync(join(ROOT, '.git'))) return { files: ls.stdout.split('\0').filter(Boolean), how: 'the files git tracks or would track' };
  /** @type {string[]} */
  const out = [];
  /** @param {string} rel */
  const walk = (rel) => {
    for (const entry of readdirSync(join(ROOT, rel), { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const child = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) out.push(child);
    }
  };
  walk('');
  return { files: out.sort(), how: 'every file under the folder, which is no git checkout' };
}

const licencesModule = join(ROOT, 'scripts', 'licences.mjs');
if (!existsSync(licencesModule)) stop(`${licencesModule} is missing: --root must name the root of the repository`);
const { IGNORE_END, IGNORE_START, LICENCE_TAG, annotationsOf, readReuseToml, withoutIgnored } = await import(pathToFileURL(licencesModule).href);

/** @type {Array<{ expression: string, licences: string[], copyrights?: string[], line?: number }>} */
let annotations;
try {
  annotations = readReuseToml(ROOT);
} catch (err) {
  stop(err instanceof Error ? err.message : String(err));
}
const { files, how } = listFiles();
/** @param {string} f @returns {string | null} */
const expressionOfFile = (f) => {
  const found = annotationsOf(annotations, f);
  return found.length === 1 ? found[0].expression : null;
};

let failed = 0;
/** @param {string} name @param {string[]} problems */
function check(name, problems) {
  if (problems.length === 0) {
    console.log(`ok    ${name}`);
    return;
  }
  failed++;
  console.log(`FAIL  ${name}`);
  for (const p of problems) console.log(`      ${p}`);
}

console.log(`check-legal reads ${files.length} files of ${ROOT} (${how}).`);

// 1. The licence texts are the published ones, and each licence named has its text.
{
  const problems = [];
  const named = new Set(annotations.flatMap((a) => a.licences));
  for (const id of [...named].sort()) {
    const bytes = read(`LICENSES/${id}.txt`);
    if (bytes === null) {
      problems.push(`REUSE.toml names ${id} and LICENSES/${id}.txt is missing: add the published text of the licence`);
      continue;
    }
    if (!PUBLISHED[id]) {
      problems.push(`REUSE.toml names ${id}, and scripts/check-legal.mjs holds no digest of its published text: read the text at its publisher, then add its SHA-256 and its address to PUBLISHED`);
      continue;
    }
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (digest !== PUBLISHED[id][0]) problems.push(`LICENSES/${id}.txt is not the text published at ${PUBLISHED[id][1]} (SHA-256 ${digest}, expected ${PUBLISHED[id][0]}): put the published text back, byte for byte`);
  }
  for (const f of files.filter((x) => x.startsWith('LICENSES/'))) {
    const id = f.slice('LICENSES/'.length).replace(/\.txt$/, '');
    if (!named.has(id)) problems.push(`${f} is the text of a licence that no annotation of REUSE.toml names: remove the file, or name the files under that licence`);
  }
  const licence = read('LICENSE');
  const apache = read('LICENSES/Apache-2.0.txt');
  if (licence === null) problems.push('LICENSE is missing: it is the copy of LICENSES/Apache-2.0.txt that hosting sites read');
  else if (apache !== null && !licence.equals(apache)) problems.push('LICENSE is not the byte copy of LICENSES/Apache-2.0.txt: copy the file again');
  check('The licence texts shipped are the published texts, one per licence named, and none is unused', problems);
}

// 2. Every file has one annotation.
{
  const problems = [];
  for (const f of files) {
    const found = annotationsOf(annotations, f);
    if (found.length === 0) problems.push(`${f} has no licence: add it to the annotation of its licence in REUSE.toml`);
    else if (found.length > 1) problems.push(`${f} is under ${found.length} annotations (REUSE.toml lines ${found.map((/** @type {{ line?: number }} */ a) => a.line).join(', ')}): keep one`);
  }
  check('Every file has its licence and its copyright notice in REUSE.toml, once', problems);
}

// 3. The decision on the standard: its text under one licence, its suites under the licence of code.
{
  const problems = [];
  const text = files.filter((f) => f.startsWith(STANDARD_TEXT.under));
  if (text.length === 0) problems.push(`no file under ${STANDARD_TEXT.under}: the text of the standard is expected there`);
  for (const f of text) {
    const e = expressionOfFile(f);
    if (e !== STANDARD_TEXT.expression) problems.push(`${f} is declared "${e}", and the text of the standard is under ${STANDARD_TEXT.expression} alone (LICENSING.md, "The standard"): move it to that annotation`);
  }
  for (const under of SUITES.under) {
    const suite = files.filter((f) => f.startsWith(under));
    if (suite.length === 0) problems.push(`no file under ${under}: a suite is expected there`);
    for (const f of suite) {
      const e = expressionOfFile(f);
      if (!e || !SUITES.expressions.includes(e)) problems.push(`${f} is declared "${e}", and a file of a suite is under ${SUITES.expressions.join(' or ')} (LICENSING.md, "The standard"): move it to that annotation`);
    }
  }
  check('The text of the standard is under CC-BY-4.0 alone, and the two suites are under Apache-2.0 (their Unicode tables under Unicode-3.0)', problems);
}

// 4. The same bytes carry one licence, in the folders that hold copies of the files of a suite.
{
  const problems = [];
  /** @type {Map<string, string[]>} */
  const byDigest = new Map();
  for (const f of files.filter((x) => COPIES_UNDER.some((u) => x.startsWith(u)))) {
    const bytes = read(f);
    if (bytes === null || bytes.length === 0) continue;
    const digest = createHash('sha256').update(bytes).digest('hex');
    const list = byDigest.get(digest) ?? [];
    list.push(f);
    byDigest.set(digest, list);
  }
  for (const same of byDigest.values()) {
    const expressions = new Set(same.map(expressionOfFile));
    if (expressions.size > 1) {
      const desc = same.map((f) => `${f} ("${expressionOfFile(f)}")`).join(' and ');
      problems.push(`${desc} hold the same bytes under different licences: give them one annotation`);
    }
    /** @param {string} f */
    const holdersOf = (f) => {
      const a = annotationsOf(annotations, f);
      return a.length === 1 ? [...(a[0].copyrights || [])].sort().join(' | ') : '';
    };
    const holderSets = new Set(same.map(holdersOf));
    if (holderSets.size > 1) {
      const desc = same.map((f) => `${f} (${holdersOf(f)})`).join(' and ');
      problems.push(`${desc} hold the same bytes under different copyright holders: align REUSE.toml`);
    }
  }
  check('A table copied byte for byte from a suite carries the licence of the suite', problems);
}

// 5. A licence tag written in a file is the licence REUSE.toml gives that file.
{
  const problems = [];
  for (const f of files) {
    const bytes = read(f);
    if (bytes === null || bytes.includes(0)) continue;
    const head = withoutIgnored(bytes.subarray(0, 8192).toString('utf8'));
    for (const line of head.split('\n')) {
      const at = line.indexOf(LICENCE_TAG);
      if (at < 0) continue;
      const stated = line.slice(at + LICENCE_TAG.length).replace(/-->\s*$/, '').trim();
      const declared = expressionOfFile(f);
      if (stated !== declared) problems.push(`${f} states "${stated}" in its own text and REUSE.toml declares "${declared}": make them equal, or put the line between ${IGNORE_START} and ${IGNORE_END} if it describes another file`);
    }
  }
  for (const f of files.filter((x) => x.startsWith(STANDARD_TEXT.under) && x.endsWith('.md'))) {
    const head = (read(f) || Buffer.alloc(0)).subarray(0, 8192).toString('utf8');
    if (!head.includes(`${LICENCE_TAG} ${STANDARD_TEXT.expression}`)) problems.push(`${f} does not state its licence in its first lines: a text of the standard travels alone, so it opens with its copyright notice and "${LICENCE_TAG} ${STANDARD_TEXT.expression}" in a comment`);
  }
  check('A file that states its licence states the one REUSE.toml gives it, and each text of the standard states its own', problems);
}

// 6. The pages a lawyer reads exist, say their points, and hold no blank.
{
  const problems = [];
  for (const page of LEGAL_PAGES) {
    const bytes = read(page);
    if (bytes === null) {
      problems.push(`${page} is missing`);
      continue;
    }
    const text = bytes.toString('utf8');
    for (const blank of BLANKS) {
      const at = text.indexOf(blank);
      if (at >= 0) problems.push(`${page} holds a blank left for the maintainer: "${text.slice(at, text.indexOf(']', at) + 1)}". Write the answer in its place before the release`);
    }
  }
  for (const [page, phrase, what] of MUST_SAY) {
    const bytes = read(page);
    if (bytes !== null && !bytes.toString('utf8').includes(phrase)) problems.push(`${page} no longer says ${what} (the words "${phrase}" are not in it): write the point back, or change MUST_SAY in scripts/check-legal.mjs with the new words`);
  }
  const notice = (read('NOTICE') || Buffer.alloc(0)).toString('utf8');
  const main = (annotationsOf(annotations, `${STANDARD_TEXT.under}format.md`)[0] || { copyrights: [] }).copyrights[0];
  if (main && !notice.includes(main)) problems.push(`NOTICE does not hold the copyright notice of REUSE.toml, "${main}": write the same notice in both`);
  check('NOTICE, LICENSING, TRADEMARKS, GOVERNANCE and CONTRIBUTING exist, say their points, and hold no blank', problems);
}

// 7. LICENSING lists the standard and the suites under the licence REUSE.toml gives them.
{
  const problems = [];
  for (const page of ['LICENSING.md', 'LICENSING.fr.md']) {
    const bytes = read(page);
    if (bytes === null) continue;
    const sections = bytes.toString('utf8').split(/\n(?=## )/);
    /** @param {string} file */
    const sectionOf = (file) => sections.find((s) => s.includes(`\`LICENSES/${file}\``) && s.includes('\n- `'));
    const apache = sectionOf('Apache-2.0.txt');
    const cc = sectionOf('CC-BY-4.0.txt');
    if (!apache || !cc) {
      problems.push(`${page}: no section lists the files under LICENSES/Apache-2.0.txt, or none lists those under LICENSES/CC-BY-4.0.txt`);
      continue;
    }
    for (const folder of SUITES.under) {
      if (!apache.includes(`\`${folder}\``)) problems.push(`${page}: the section of Apache-2.0 does not list \`${folder}\``);
      if (cc.split('\n').some((l) => l.startsWith(`- \`${folder}\``))) problems.push(`${page}: the section of CC-BY-4.0 still lists \`${folder}\``);
    }
    if (!cc.split('\n').some((l) => l.startsWith(`- \`${STANDARD_TEXT.under}\``))) problems.push(`${page}: the section of CC-BY-4.0 does not list \`${STANDARD_TEXT.under}\``);
  }
  check('LICENSING lists the text of the standard under CC-BY-4.0 and the two suites under Apache-2.0, in both languages', problems);
}

// 8. The npm package names the licences of the files it ships and carries the legal pages.
{
  const problems = [];
  const bytes = read('package.json');
  if (bytes === null) problems.push('package.json is missing');
  else {
    const pkg = JSON.parse(bytes.toString('utf8'));
    // Test-only third-party licences (such as MIT on test/fixtures/mcp-schema/) are not shipped in the npm package.
    const testOnlyLicences = new Set(['MIT']);
    const named = [...new Set(annotations.flatMap((a) => a.licences))].filter((id) => !testOnlyLicences.has(id)).sort();
    const stated = String(pkg.license || '').split(' AND ').map((s) => s.trim()).filter(Boolean).sort();
    if (named.join(' ') !== stated.join(' ')) problems.push(`package.json "license" names ${stated.join(', ')}, and the shipped licences of REUSE.toml are ${named.join(', ')}: write the shipped licences joined by AND`);
    for (const f of PACKAGED) if (!(pkg.files || []).includes(f)) problems.push(`package.json "files" does not list ${f}: the package must carry it`);
  }
  check('The npm package names the licences of REUSE.toml and carries the legal pages', problems);
}

// 9. Third-party files keep their own copyright holder (never the BASE copyright holder alone), including any
// subdirectory that carries its own third-party LICENSE file.
{
  const problems = [];
  const baseHolder = (annotationsOf(annotations, `${STANDARD_TEXT.under}format.md`)[0] || { copyrights: [] }).copyrights[0] || '';
  for (const [target, expectedHolder, ownFiles] of THIRD_PARTY_HOLDERS) {
    const matched = files.filter((f) => (target.endsWith('/') ? f.startsWith(target) : f === target))
      .filter((f) => !ownFiles.some((own) => f === `${target}${own}`));
    if (matched.length === 0) {
      problems.push(`no file matched third-party rule ${target}`);
      continue;
    }
    for (const f of matched) {
      const found = annotationsOf(annotations, f);
      if (found.length !== 1) continue;
      const holders = found[0].copyrights || [];
      if (!holders.some((/** @type {string} */ h) => h.includes(expectedHolder))) {
        problems.push(`${f} is attributed to ${JSON.stringify(holders)} instead of naming third-party holder "${expectedHolder}" in REUSE.toml`);
      }
      if (baseHolder && holders.length === 1 && holders[0] === baseHolder) {
        problems.push(`${f} is a third-party file and must not take the BASE copyright holder "${baseHolder}"`);
      }
    }
  }
  for (const licFile of files.filter((f) => f.endsWith('/LICENSE') && !f.startsWith('LICENSES/'))) {
    const found = annotationsOf(annotations, licFile);
    const holders = found.length === 1 ? (found[0].copyrights || []) : [];
    if (baseHolder && (holders.length === 0 || (holders.length === 1 && holders[0] === baseHolder))) {
      problems.push(`${licFile} is a third-party LICENSE file and must carry its third-party holder in REUSE.toml, not "${baseHolder}"`);
    }
  }
  check('Third-party files keep their own copyright holder and never take the BASE holder alone', problems);
}

// 10. Standalone release of dist/base.mjs carries NOTICE and the three licence texts it embeds (Apache-2.0, OFL-1.1, Unicode-3.0).
{
  const problems = [];
  const wfPath = '.github/workflows/release-assets.yml';
  const wfBytes = read(wfPath);
  const requiredAssets = [
    ['NOTICE', 'NOTICE'],
    ['LICENSES/Apache-2.0.txt', 'Apache-2.0.txt'],
    ['LICENSES/OFL-1.1.txt', 'OFL-1.1.txt'],
    ['LICENSES/Unicode-3.0.txt', 'Unicode-3.0.txt'],
  ];
  if (wfBytes === null) {
    problems.push(`${wfPath} is missing: standalone releases of base.mjs must attach NOTICE and embedded licence texts`);
  } else {
    const wf = wfBytes.toString('utf8');
    if (wf.includes('base.mjs')) {
      for (const [srcRel, assetName] of requiredAssets) {
        if (!wf.includes(srcRel)) problems.push(`${wfPath} ships base.mjs without staging ${srcRel}`);
        if (!new RegExp(`files=\\([^)]*\\b${assetName.replace(/\./g, '\\.')}\\b`).test(wf)) {
          problems.push(`${wfPath} ships base.mjs without ${assetName} in files=(...)`);
        }
        if (!new RegExp(`want="[^"]*\\b${assetName.replace(/\./g, '\\.')}\\b`).test(wf)) {
          problems.push(`${wfPath} ships base.mjs without checking ${assetName} in want="..."`);
        }
      }
    }
  }
  check('Standalone release of base.mjs attaches NOTICE and Apache-2.0, OFL-1.1, Unicode-3.0 licence texts', problems);
}

if (failed > 0) {
  console.log(`check-legal: ${failed} check(s) failed.`);
  process.exit(1);
}
console.log('check-legal: every check passed.');
