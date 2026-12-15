#!/usr/bin/env node
// Verifies the published documentation of BASE 2.0 against the repository and the program: typography and the
// French writing rules (Markdown, HTML, French tables and JSON), internal links and anchors, EN/FR pairs, the
// counts the pages quote, REUSE.toml coverage, the npm package, the two examples, and the commands and outputs the
// pages and the specification print.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import module from 'node:module';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readState as read } from '../src/core/m/program.mjs';
import { cellForm } from '../src/core/m/tool.mjs';
import { GUIDE_RELEASE_ASSETS } from '../scripts/guide-change.mjs';
import { IGNORE_END, IGNORE_START, LICENCE_TAG, annotationsOf, inFileTags, licenceIds, readReuseToml, unionOf, withoutIgnored } from '../scripts/licences.mjs';
import { FONT_FILE, SURFACES, loadSurfaces } from '../ui/tokens/build-tokens.mjs';
import { WALKS, WORKFLOW } from '../simulations/walks.mjs';
import { readLibrary } from '../simulations/scenes/library.mjs';
import { findingValues, gitBlobSha, isLiteralBre, splitLink } from './lib/doc-checks.mjs';
import { callFaults, callsOf, docRegisters, kindsOf, registerFaults } from './lib/doc-calls.mjs';
import { pageWordFaults, programWords } from './lib/doc-words.mjs';
import { examplesOf, playExample, unreadExampleLines, writeHut } from './lib/program-examples.mjs';
import { splitProgram } from '../scripts/program-parts.mjs';
import { gateSteps } from '../scripts/lib/gate-steps.mjs';
import { withHarnessTable } from '../scripts/harness-table.mjs';
import { harnessRows } from '../src/core/harnesses.mjs';
import { usePrivateHome } from '../scripts/lib/private-home.mjs';
import { WITNESS_DIGITS, witnessForm } from '../src/core/witness.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const BASE_BIN = join(ROOT, 'dist/base.mjs');

/** git run in `dir`, its output as text. @param {string} dir @param {string[]} args @param {NodeJS.ProcessEnv} [env] */
const gitIn = (dir, args, env = process.env) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env });

// The program this suite starts keeps its user record, its allowances and its cache in a home of this run, never in
// the folders of the person who runs it (scripts/lib/private-home.mjs).
usePrivateHome();

/**
 * Edit lines given to `change --edits -` on standard input, then kept by `keep <witness> --edits -` with the witness
 * of that print: the write of a folder as a person gives it. Fails, naming the call and its answer, when either does
 * not answer. Returns the print and the keep, as JSON.
 * @param {string} dir @param {string} edits
 */
function changeThenKeep(dir, edits) {
  const shown = spawnSync(process.execPath, [BASE_BIN, '-C', dir, '--json', 'change', '--edits', '-'], { input: edits, encoding: 'utf8' });
  assert.equal(shown.status, 0, `base change --edits - in ${dir}: ${shown.stdout}${shown.stderr}`);
  const print = JSON.parse(shown.stdout);
  assert.match(String(print.result.witness), witnessForm('v3'), `base change --edits - in ${dir} printed no witness: ${shown.stdout}`);
  const done = spawnSync(process.execPath, [BASE_BIN, '-C', dir, '--json', 'keep', print.result.witness, '--edits', '-'], { input: edits, encoding: 'utf8' });
  assert.equal(done.status, 0, `base keep ${print.result.witness} --edits - in ${dir}: ${done.stdout}${done.stderr}`);
  const kept = JSON.parse(done.stdout);
  assert.equal(kept.result.outcome, 'kept', `base keep in ${dir}: ${done.stdout}`);
  return { print, kept };
}

let passed = 0;
let failed = 0;

/** @param {string} name @param {() => void} fn */
function check(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}\n  ${err instanceof Error ? err.message : String(err)}`);
    failed++;
  }
}

// The program runs on Node 22.0 (package.json "engines"); this suite needs 22.15, whose module.registerHooks lets the
// build-input check below record the modules a build step imports. An older Node fails here once, by name.
if (typeof module.registerHooks !== 'function') {
  check(`Node ${process.version} runs test/verify-docs.mjs`, () => assert.fail(`test/verify-docs.mjs needs Node 22.15 or later (module.registerHooks), and this is Node ${process.version}: install a later Node 22 or Node 24, then run npm run test:docs`));
}

// Every file under `dir` whose name ends with `ext`. Links are not followed. `.git` and `node_modules` are left out at
// any depth; `skip` names further folders by their path from the root of the repository (`docs/archive`), and each one
// must exist, so that a renamed folder is not walked by mistake.
function collectFiles(dir, ext, skip = new Set()) {
  for (const rel of skip) assert.ok(existsSync(join(ROOT, rel)), `test/verify-docs.mjs skips the folder ${rel}, which does not exist: update the list of skipped folders`);
  const walk = (folder) => {
    const out = [];
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '.git' || entry.name === 'node_modules' || skip.has(relative(ROOT, full).split(sep).join('/'))) continue;
        out.push(...walk(full));
      } else if (entry.isFile() && (!ext || entry.name.endsWith(ext))) out.push(full);
    }
    return out;
  };
  return walk(dir);
}

// next/ holds the drafts of files the gate reads, at the paths they will have, until the swap puts them in place: it is
// left out of every check of this file, as of the rules (scripts/check-rules.mjs, LEFT_OUT); REUSE.toml still covers it.
const LEFT_OUT = ['next/'];
const ALL_REPO_MD = collectFiles(ROOT, '.md', new Set(['specs', 'docs/archive', 'next']));
// The notes of the 1.x series: history, held to the typography and left out of every check on what a page says.
const ARCHIVE_MD = collectFiles(join(ROOT, 'docs/archive'), '.md');
const ALL_DOCS_HTML = [join(ROOT, 'docs/mechanisms.html'), join(ROOT, 'docs/simulations.html')];
const ALL_STANDALONE_HTML = [
  ...ALL_DOCS_HTML,
  join(ROOT, 'data/studio.html'),
  join(ROOT, 'assets/guide/pages/start/propose-adoption/proposition.html'),
  join(ROOT, 'contrib/studio-cothinker/panel.html'),
];
// The French texts that are not Markdown pages: the French tables of the two catalogs and of Studio.
const FRENCH_JSON = ['docs/mechanisms.fr.json', 'simulations/catalog.fr.json'];
const FRENCH_TSV = ['ui/studio/messages-studio.fr.tsv'];

// The two changelogs tell what earlier releases printed, so the checks on stale names and refused forms skip them.
const isChangelog = (rel) => rel === 'CHANGELOG.md' || rel === 'CHANGELOG.fr.md';

function isFrenchDoc(rel) {
  return rel.endsWith('.fr.md') || rel.startsWith('docs/fr/') || rel.startsWith('docs/archive/') || rel === 'docs/public/presse.md' || rel === FRENCH_FIRST_HALF;
}

// docs/public/assets/README.md holds the French page, then the English one from its second first-level heading on.
const FRENCH_FIRST_HALF = 'docs/public/assets/README.md';
function frenchPartOf(rel, text) {
  if (rel !== FRENCH_FIRST_HALF) return text;
  const second = [...text.matchAll(/^# .*$/gm)][1];
  assert.ok(second, `${rel}: no second first-level heading, so test/verify-docs.mjs cannot tell its French half from its English half. Restore the two halves, or change FRENCH_FIRST_HALF in test/verify-docs.mjs`);
  return text.slice(0, second.index);
}

function stripCodeBlocks(md) {
  return md.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, 'CODE');
}

// The French writing rules, on one piece of French prose with its code and its addresses taken out. `history`
// keeps the typography alone, for the archive.
const FRENCH_HOLLOW = /\ben effet\b|\bpar ailleurs\b|\bil convient de\b|\bforce est de constater\b|\bil est important de noter\b|\bvéritables?\b|\bau cœur d[eu']|\bclé de voûte\b|\blimites? honnêtes?\b/i;
const FRENCH_CONTRAST = /\bce n['’]est pas\b|\bil ne s['’]agit pas\b|\bnon pas\b|\bplutôt que\b|\bau lieu d[e']|, et non /i;
// Both genders: a feminine form presumes the gender as much as a masculine one does.
const FRENCH_ROLE_NOUN = /\b(?:utilisat(?:eur|rice)|développeu(?:r|se)|contribut(?:eur|rice)|audit(?:eur|rice)|experte?|relect(?:eur|rice)|ingénieure?|infirmi(?:er|ère)|rédact(?:eur|rice)|conseill(?:er|ère)|administrat(?:eur|rice)|débutante?|dirigeante?|direct(?:eur|rice)|planificat(?:eur|rice)|chargée? d['’]accueil)s?\b/i;
// A contrast or a role noun that states a behaviour or names a rule is accepted here, by the file and the words
// around it. An entry that no longer matches anything fails, so the list cannot outlive its lines.
const FRENCH_ACCEPTED = [
  ['TRANSLATING.fr.md', 'ou «plutôt que»', 'the page names the turn it forbids'],
  ['docs/fr/decouverte.md', 'au lieu de relire le disque', 'what the tool does, observed'],
  ['docs/fr/decouverte.md', 'au lieu de confirmer directement', 'what the assistant must do'],
  ['docs/fr/demo-60-secondes.md', 'au lieu de le présenter comme acquis', 'what the rule asks'],
  ['docs/fr/echelle-entreprise.md', ', et non un serveur web partagé', 'a limit of Studio, stated once'],
  ['simulations/catalog.fr.json', 'au lieu de 10 000 CHF', 'words of a person in a scenario'],
  ['GOVERNANCE.fr.md', 'directeur scientifique', 'the title of a named person'],
  ['docs/public/presse.md', 'directeur scientifique', 'the title of a named person'],
  ['docs/mechanisms.fr.json', "Au lieu d'un script local", 'the two forms a tool section takes'],
  ['ui/studio/messages-studio.fr.tsv', "provient d'un modèle plutôt que du programme", 'where an answer comes from'],
  ['docs/fr/co-pensee.md', 'Question directrice', 'an adjective: the question that guides, no person'],
];
const frenchAcceptedUsed = new Set();
function frenchFaults(rel, piece, { history = false } = {}) {
  const text = piece.replace(/https?:\/\/\S+/g, '');
  const faults = [];
  if (/ [;:!?»]|« /.test(text)) faults.push('a space before ; : ! ? » or after «');
  if (/\d%/.test(text)) faults.push('no space before %');
  if (history) return faults;
  const hollow = FRENCH_HOLLOW.exec(text);
  if (hollow) faults.push(`the hollow or emphatic turn "${hollow[0]}"`);
  for (const [re, what] of [[FRENCH_CONTRAST, 'the contrast turn'], [FRENCH_ROLE_NOUN, 'the gendered role noun']]) {
    const m = re.exec(text);
    if (!m) continue;
    const accepted = FRENCH_ACCEPTED.findIndex(([file, words]) => file === rel && text.includes(words));
    if (accepted !== -1) frenchAcceptedUsed.add(accepted);
    else faults.push(`${what} "${m[0].trim()}" (reword it, or add the line to FRENCH_ACCEPTED in test/verify-docs.mjs with the reason it states a fact)`);
  }
  return faults;
}

// Every string of a JSON value, with the path that leads to it.
function jsonStrings(value, path = '') {
  if (typeof value === 'string') return [[path, value]];
  if (Array.isArray(value)) return value.flatMap((v, i) => jsonStrings(v, `${path}[${i}]`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => jsonStrings(v, `${path}.${k}`));
  return [];
}

function githubSlug(headingText) {
  return headingText
    .trim()
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-');
}

function extractAnchors(filePath) {
  const anchors = new Set();
  const seen = new Map();
  // Fenced blocks hold no heading; the code written inside a heading is part of its anchor.
  const text = readFileSync(filePath, 'utf8').replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
  for (const line of text.split('\n')) {
    const m = /^#{1,6}\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    const base = githubSlug(m[1]);
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  return anchors;
}

check('Typography: no em or en dash and no no-break space in any Markdown page (archive included), TSV table, JSON source or HTML page; Swiss German ss; no dash HTML entity', () => {
  const bad = [];
  const tracked = gitIn(ROOT, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  assert.equal(tracked.status, 0, `git ls-files failed, so test/verify-docs.mjs cannot list the tables and the JSON sources: ${tracked.stderr}`);
  // The suite and the bundles are data that hold such characters on purpose (vectors, Unicode tables).
  const sources = tracked.stdout.split('\0').filter((f) => /\.(tsv|json)$/.test(f) && !f.startsWith('suite/') && !f.startsWith('test/') && !LEFT_OUT.some((dir) => f.startsWith(dir)) && f !== 'package-lock.json' && existsSync(join(ROOT, f)));
  assert.ok(sources.some((f) => f.endsWith('.tsv')) && sources.some((f) => f.endsWith('.json')), 'git ls-files lists no .tsv or no .json file: test/verify-docs.mjs would check nothing');
  const mdFiles = [...ALL_REPO_MD, ...ARCHIVE_MD].map((file) => file.slice(ROOT.length + 1));
  for (const rel of [...mdFiles, ...sources, ...ALL_STANDALONE_HTML.map((file) => file.slice(ROOT.length + 1))]) {
    const raw = readFileSync(join(ROOT, rel), 'utf8');
    const text = rel.endsWith('.md') ? stripCodeBlocks(raw) : raw;
    if (text.includes('\u2014') || text.includes('\u2013')) bad.push(`${rel}: holds an em dash or an en dash`);
    const nbsp = /[\u00a0\u202f]/.exec(raw);
    if (nbsp) bad.push(`${rel}: holds a no-break space (U+${nbsp[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}) at line ${raw.slice(0, nbsp.index).split('\n').length}; write a plain space`);
    if (rel.endsWith('.html') && /&[mn]dash;|&nbsp;|&#821[12];|&#160;|&#8239;/i.test(raw)) bad.push(`${rel}: holds a dash or no-break space HTML entity`);
    if (rel === 'MANIFESTO.de.md' && text.includes('ß')) bad.push(`${rel}: holds an Eszett (ß); write the Swiss German ss`);
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

check('French writing rules in every French page, table and JSON source: punctuation without a space, a space before %, no hollow connector, no contrast turn or gendered role noun outside the accepted lines', () => {
  const bad = [];
  const report = (rel, where, piece, opts) => {
    for (const fault of frenchFaults(rel, piece, opts)) bad.push(`${rel}${where}: ${fault} in "${piece.trim().slice(0, 90)}"`);
  };
  for (const file of [...ALL_REPO_MD, ...ARCHIVE_MD]) {
    const rel = file.slice(ROOT.length + 1);
    if (!isFrenchDoc(rel)) continue;
    const history = rel.startsWith('docs/archive/');
    /** @type {string[]} */
    const lines = stripCodeBlocks(frenchPartOf(rel, readFileSync(file, 'utf8'))).split('\n');
    lines.forEach((line) => {
      if (/^\s*\|[\s\-:|]+\|\s*$/.test(line)) return; // the separator row of a table
      const cells = /^\s*\|/.test(line) ? line.split('|').slice(1, -1) : [line];
      for (const cell of cells) report(rel, '', cell, { history });
    });
  }
  for (const rel of FRENCH_JSON) {
    for (const [path, value] of jsonStrings(JSON.parse(readFileSync(join(ROOT, rel), 'utf8')))) report(rel, path, value.replace(/`[^`]*`/g, 'CODE'));
  }
  const portal = JSON.parse(readFileSync(join(ROOT, 'scripts/portal-strings.json'), 'utf8'));
  assert.ok(portal.fr && typeof portal.fr === 'object', 'scripts/portal-strings.json has no "fr" table: test/verify-docs.mjs reads the French strings of the portal there');
  for (const [path, value] of jsonStrings(portal.fr, '.fr')) report('scripts/portal-strings.json', path, value.replace(/<[^>]+>/g, ' ').replace(/`[^`]*`/g, 'CODE'));
  for (const rel of FRENCH_TSV) {
    for (const line of readFileSync(join(ROOT, rel), 'utf8').split('\n')) {
      if (!line || line.startsWith('#')) continue;
      const [key, value = ''] = line.split('\t');
      report(rel, ` ${key}`, value.replace(/`[^`]*`/g, 'CODE'));
    }
  }
  FRENCH_ACCEPTED.forEach(([file, words], i) => {
    if (!frenchAcceptedUsed.has(i)) bad.push(`test/verify-docs.mjs: FRENCH_ACCEPTED accepts "${words}" in ${file}, and no line holds it any more: delete the entry`);
  });
  assert.equal(bad.length, 0, bad.join('\n'));
});

check('Relative links and #fragment anchors resolve in every Markdown page outside specs/ and the archive (anchors into specs/ and examples/ included), and in the static links of the two HTML pages of docs/', () => {
  const broken = [];
  const anchorCache = new Map();
  const linkRe = /(?:!?\[[^\]]*\]\(([^)\s]+)\)|<(?:a|img|source)\b[^>]*?\b(?:href|src|srcset)="([^"]+)")/g;
  for (const file of ALL_REPO_MD) {
    const rel = file.slice(ROOT.length + 1);
    const text = stripCodeBlocks(readFileSync(file, 'utf8'));
    let m;
    while ((m = linkRe.exec(text)) !== null) {
      const target = m[1] || m[2];
      if (/^(https?:|mailto:)/.test(target)) continue;
      const { path: cleanPath, fragment: frag, malformed } = splitLink(target);
      if (malformed !== undefined) {
        broken.push(`${rel} -> ${target} (malformed fragment #${malformed}: a % that starts no escape)`);
        continue;
      }
      const resolved = cleanPath ? resolve(dirname(file), cleanPath) : file;
      if (!existsSync(resolved)) {
        broken.push(`${rel} -> ${target} (missing file)`);
        continue;
      }
      if (frag && resolved.endsWith('.md')) {
        if (!anchorCache.has(resolved)) anchorCache.set(resolved, extractAnchors(resolved));
        const anchors = anchorCache.get(resolved);
        if (!anchors.has(frag.toLowerCase())) {
          broken.push(`${rel} -> ${target} (missing heading anchor #${frag})`);
        }
      }
    }
  }
  // The links a page of docs/ writes in its markup, outside its scripts and its data: the forwarding page lives
  // by them.
  for (const file of ALL_DOCS_HTML) {
    const rel = file.slice(ROOT.length + 1);
    const markup = readFileSync(file, 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<style\b[\s\S]*?<\/style>/g, '');
    for (const m of markup.matchAll(/<a\b[^>]*?\bhref="([^"]+)"/g)) {
      const target = m[1];
      if (/^(https?:|mailto:|#|data:)/.test(target)) continue;
      const path = target.split(/[?#]/)[0];
      if (!existsSync(resolve(dirname(file), path))) broken.push(`${rel} -> ${target} (missing file)`);
    }
  }
  assert.equal(broken.length, 0, broken.join('\n'));
});

// The table under "One command before pushing" of DEVELOPING.md and DEVELOPING.fr.md: its numbered rows, in their
// order, give the commands of the steps the gate plays (scripts/gate.mjs, which reads them from ci.yml) one by one, so
// the gate a page describes is the gate that runs.
check('DEVELOPING.md and DEVELOPING.fr.md: the numbered steps of the table of check:all are the steps the gate plays from ci.yml, in its order', () => {
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts['check:all'], 'node scripts/gate.mjs', 'package.json: check:all is not the gate');
  const steps = gateSteps(readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')).flatMap((s) => (s.play ? [s.run.trim()] : []));
  for (const run of steps) assert.ok(!run.includes('\n'), `ci.yml: the step "${run}" the gate plays has several lines, which no row of the table can give`);
  for (const page of ['DEVELOPING.md', 'DEVELOPING.fr.md']) {
    const rows = readFileSync(join(ROOT, page), 'utf8').split('\n').map((l) => /^\| (\d+)\. [^|]+\| `([^`]+)` \|/.exec(l)).filter((m) => m !== null);
    assert.deepEqual(rows.map((m) => Number(m[1])), steps.map((/** @type {string} */ _, /** @type {number} */ i) => i + 1), `${page}: the steps of the table of check:all are not numbered 1 to ${steps.length}`);
    assert.deepEqual(rows.map((m) => m[2]), steps, `${page}: the table of check:all does not give the steps the gate plays from ci.yml, in its order`);
  }
});

check('fr-synced translation markers match exact git blob SHA-1 of authoritative French files', () => {
  const pairs = [
    ['MANIFESTO.md', 'MANIFESTO.fr.md'],
    ['MANIFESTO.de.md', 'MANIFESTO.fr.md'],
    ['MANIFESTO.it.md', 'MANIFESTO.fr.md'],
    ['GOVERNANCE.md', 'GOVERNANCE.fr.md'],
    ['LICENSING.md', 'LICENSING.fr.md'],
  ];
  const drift = [];
  for (const [trans, fr] of pairs) {
    const expected = gitBlobSha(ROOT, fr);
    const content = readFileSync(join(ROOT, trans), 'utf8');
    const m = /<!--\s*fr-synced:\s*([0-9a-f]{40})\s*-->/.exec(content);
    if (!m) drift.push(`${trans}: missing <!-- fr-synced: ... --> marker`);
    else if (m[1] !== expected) drift.push(`${trans}: fr-synced ${m[1]} !== ${fr} blob ${expected}`);
  }
  assert.equal(drift.length, 0, drift.join('\n'));
  // The German and Italian manifestos are translated from the French one, which their marker names; the marker proves
  // the source they were made from, not that every claim made it across. These two claims of the French text are held
  // by name: the trials are not described as run in four languages, and principle 6 names the two Git calls
  // (`check --behind`, a `fetch` edit) that are the only calls the local core makes to the network.
  for (const langFile of ['MANIFESTO.de.md', 'MANIFESTO.it.md']) {
    const body = readFileSync(join(ROOT, langFile), 'utf8');
    assert.ok(!/mit Anfragen auf Französisch, Deutsch, Englisch und Italienisch|con richieste in francese, tedesco, inglese e italiano/.test(body), `${langFile}: stale 4-language trials sentence still present`);
    assert.ok(body.includes('check --behind') && body.includes('fetch'), `${langFile}: missing Git package outbound-call nuance`);
  }
});

// The pairs are found in the folders, never listed by hand: a page added in one language alone fails by name.
const ENGLISH_ONLY = new Set(['docs/format-guide.md', 'docs/mechanisms.md', 'docs/simulations.md', 'AGENTS.md', 'CLAUDE.md', 'RELEASING.md', 'contrib/README.md']);
function documentationPairs() {
  const pairs = [];
  const problems = [];
  const mdIn = (dir) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.md')).map((f) => (dir === '.' ? f : `${dir}/${f}`));
  // At the root and beside a README, the French page is X.fr.md.
  for (const rel of [...mdIn('.'), 'examples/README.md', 'examples/README.fr.md', 'contrib/README.md']) {
    if (/\.(de|it)\.md$/.test(rel)) continue;
    if (rel.endsWith('.fr.md')) {
      if (!existsSync(join(ROOT, rel.replace(/\.fr\.md$/, '.md')))) problems.push(`${rel} has no English page ${rel.replace(/\.fr\.md$/, '.md')}`);
      continue;
    }
    const fr = rel.replace(/\.md$/, '.fr.md');
    if (existsSync(join(ROOT, fr))) pairs.push([rel, fr]);
    else if (!ENGLISH_ONLY.has(rel)) problems.push(`${rel} has no French page ${fr}: write it, or add ${rel} to ENGLISH_ONLY in test/verify-docs.mjs`);
  }
  // In docs/ and docs/public/, each page names its other language in the line under its title, and the page named
  // names it back.
  const other = (rel) => {
    const m = /^\*(?:Version française|English version): \[[^\]]*\]\(([^)\s]+)\)\*$/m.exec(readFileSync(join(ROOT, rel), 'utf8'));
    return m ? relative(ROOT, resolve(dirname(join(ROOT, rel)), m[1])).split(sep).join('/') : null;
  };
  const french = new Set([...mdIn('docs/fr'), 'docs/public/presse.md']);
  for (const en of [...mdIn('docs'), 'docs/public/press.md']) {
    if (ENGLISH_ONLY.has(en)) continue;
    const fr = other(en);
    if (!fr) { problems.push(`${en} has no line "*Version française: [...](...)*" under its title: add it, or add ${en} to ENGLISH_ONLY in test/verify-docs.mjs`); continue; }
    if (!french.has(fr)) { problems.push(`${en} names ${fr} as its French page, which is no page of docs/fr/`); continue; }
    if (other(fr) !== en) problems.push(`${fr} does not name ${en} back in a line "*English version: [...](...)*"`);
    french.delete(fr);
    pairs.push([en, fr]);
  }
  for (const fr of french) problems.push(`${fr} is the French page of no English page`);
  return { pairs, problems };
}

// What two pages of a pair must share: the levels of their headings in order, and their numbers of table rows,
// list items, paragraphs, block quotes, fenced blocks and links. Each page of a pair counts as one target, so a
// link to a page and the link of the translation to the translated page are the same link.
function pageSkeleton(rel, canon) {
  const raw = readFileSync(join(ROOT, rel), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const fence = /^```[^\n]*\n[\s\S]*?^```\s*$/gm;
  const blocks = (raw.match(fence) || []).length;
  const targetsOf = (line) => [...line.matchAll(/\[[^\]]*\]\(([^)\s#]+)(?:#[^)]*)?\)/g)].map((m) => m[1]);
  const toRel = (t) => relative(ROOT, resolve(dirname(join(ROOT, rel)), t)).split(sep).join('/');
  // The line that leads to the other language is written differently in each, and is left out.
  const isLanguageSwitch = (line) => {
    const targets = targetsOf(line);
    return targets.length > 0 && !/^https?:/.test(targets[0]) && targets.every((t) => canon(toRel(t)) === canon(rel));
  };
  const lines = raw.replace(fence, '').split('\n').filter((line) => !isLanguageSwitch(line));
  const k = { headings: [], rows: 0, items: 0, paragraphs: 0, quotes: 0, blocks, external: 0, internal: [] };
  let prev = '';
  for (const line of lines) {
    const h = /^(#{1,6})\s+\S/.exec(line);
    if (h) k.headings.push(h[1].length);
    const isTable = /^\s*\|/.test(line);
    if (isTable && !/^\s*\|[\s\-:|]+\|\s*$/.test(line)) k.rows++;
    const isItem = /^\s*(?:[-*+]|\d+\.)\s+\S/.test(line);
    if (isItem) k.items++;
    const isQuote = /^\s*>/.test(line);
    if (isQuote && !/^\s*>/.test(prev)) k.quotes++;
    const prose = line.trim() !== '' && !h && !isTable && !isItem && !isQuote && !/^\s/.test(line) && !/^</.test(line);
    if (prose && (prev.trim() === '' || /^#{1,6}\s/.test(prev))) k.paragraphs++;
    prev = line;
  }
  const noCode = lines.join('\n').replace(/`[^`\n]*`/g, '');
  for (const m of noCode.matchAll(/!?\[[^\]]*\]\(([^)\s]+)\)|<(?:a|img|source)\b[^>]*?\b(?:href|src|srcset)="([^"]+)"/g)) {
    const target = m[1] || m[2];
    if (/^(https?:|mailto:)/.test(target)) { k.external++; continue; }
    const path = target.split('#')[0];
    if (path) k.internal.push(canon(toRel(path)));
  }
  k.internal.sort();
  return k;
}

check('EN/FR pairs: every page of the root, docs/, docs/public/ and examples/ has its other language (pairs found in the folders), and the two pages of a pair have the same skeleton (heading levels, table rows, list items, paragraphs, quotes, fenced blocks, links)', () => {
  const { pairs, problems } = documentationPairs();
  assert.ok(pairs.length >= 30, `only ${pairs.length} EN/FR pairs found by test/verify-docs.mjs: the rule that finds them (X.md and X.fr.md at the root, the line "*Version française: ...*" in docs/) no longer fits the pages`);
  const canonical = new Map();
  for (const [en, fr] of pairs) { canonical.set(en, en); canonical.set(fr, en); }
  // A page of the root written in German or Italian follows the French page, and is held to its skeleton too.
  const compared = [...pairs];
  for (const rel of readdirSync(ROOT).filter((f) => /\.(de|it)\.md$/.test(f))) {
    const en = rel.replace(/\.(de|it)\.md$/, '.md');
    const fr = rel.replace(/\.(de|it)\.md$/, '.fr.md');
    if (!existsSync(join(ROOT, fr))) { problems.push(`${rel} has no French page ${fr} to follow`); continue; }
    canonical.set(rel, en);
    compared.push([rel, fr]);
  }
  const canon = (rel) => canonical.get(rel) || rel;
  for (const [en, fr] of compared) {
    const a = pageSkeleton(en, canon);
    const b = pageSkeleton(fr, canon);
    const differ = (what, x, y) => { if (String(x) !== String(y)) problems.push(`${en} and ${fr} differ by ${what}: ${x} against ${y}`); };
    differ('the levels of their headings, in order', a.headings.join(''), b.headings.join(''));
    differ('their table rows', a.rows, b.rows);
    differ('their list items', a.items, b.items);
    differ('their paragraphs', a.paragraphs, b.paragraphs);
    differ('their block quotes', a.quotes, b.quotes);
    differ('their fenced blocks', a.blocks, b.blocks);
    differ('their external links', a.external, b.external);
    const onlyEn = a.internal.filter((t) => !b.internal.includes(t));
    const onlyFr = b.internal.filter((t) => !a.internal.includes(t));
    if (onlyEn.length || onlyFr.length || a.internal.length !== b.internal.length) problems.push(`${en} and ${fr} differ by the pages they link to: only in the first [${onlyEn.join(', ')}], only in the second [${onlyFr.join(', ')}], ${a.internal.length} links against ${b.internal.length}`);
  }
  assert.equal(problems.length, 0, problems.join('\n'));
});

check('A page written for everyone glosses a door at its first mention and cites no section sign', () => {
  // "Door A", a section sign and a code are words of the specification. A page whose header says it is for
  // everyone explains a door where it first names one, and sends no one to a numbered section.
  const problems = [];
  const pages = [...readdirSync(join(ROOT, 'docs')).map((f) => `docs/${f}`), ...readdirSync(join(ROOT, 'docs/fr')).map((f) => `docs/fr/${f}`)].filter((rel) => rel.endsWith('.md'));
  let forEveryone = 0;
  for (const rel of pages) {
    const raw = readFileSync(join(ROOT, rel), 'utf8');
    const audience = /^audience: "([^"]*)"$/m.exec(raw);
    if (!audience || !/\beveryone\b|\btout public\b/.test(audience[1])) continue;
    forEveryone++;
    const text = stripCodeBlocks(raw);
    if (text.includes('§')) problems.push(`${rel}: is for everyone and holds a section sign (§): name the section by its title, with a link`);
    for (const letter of ['A', 'B', 'C']) {
      const first = new RegExp(`\\b(?:Door|Porte) ${letter}\\b(.{0,12})`).exec(text);
      if (first && !/^(?: \(|,| means\b| désigne\b| is\b| est\b)/.test(first[1])) problems.push(`${rel}: is for everyone and first names "${first[0].slice(0, 7)}" without saying what it is: follow it with its gloss in brackets, as docs/discovery.md does`);
    }
  }
  assert.ok(forEveryone >= 2, `only ${forEveryone} page(s) of docs/ say audience "everyone" or "tout public": test/verify-docs.mjs reads the audience from the header line audience: "..."`);
  assert.equal(problems.length, 0, problems.join('\n'));
});

check('A Studio tab that a page names in backticks is a tab of the page today, in the language of the page (labels S.chrome.tab.* of ui/studio/messages-studio.*.tsv)', () => {
  const labels = (lang) => {
    const found = [...readFileSync(join(ROOT, `ui/studio/messages-studio.${lang}.tsv`), 'utf8').matchAll(/^S\.chrome\.tab\.[a-z]+\t(.+)$/gm)].map((m) => m[1]);
    assert.ok(found.length >= 4, `ui/studio/messages-studio.${lang}.tsv holds ${found.length} keys S.chrome.tab.*: test/verify-docs.mjs reads the tab labels there`);
    return new Set(found);
  };
  const tabs = { en: labels('en'), fr: labels('fr') };
  // Labels a tab once had. One that is a label again is no longer stale.
  const retired = ['Change', 'Explore', 'Try & Test', 'Git & Drafts', 'Help & Docs', 'Modifier', 'Explorer', 'Tester', 'Historique Git', 'Aide & Docs'];
  const named = /(?:onglets?|écrans?|\btabs?|\bscreens?) `([A-ZÉ][\p{L} &]*)`|`([A-ZÉ][\p{L} &]*)`(?: \/ `[^`\n]*`)* (?:tabs?|screens?|onglets?)\b/gu;
  const problems = [];
  const look = (rel, text, lang) => {
    for (const name of retired) {
      if (!tabs[lang].has(name) && text.includes(`\`${name}\``)) problems.push(`${rel}: names the Studio tab \`${name}\`, which is no tab today (${[...tabs[lang]].join(', ')})`);
    }
    for (const m of text.matchAll(named)) {
      const name = m[1] || m[2];
      if (!tabs[lang].has(name) && !retired.includes(name)) problems.push(`${rel}: "${m[0]}" names a screen or tab that ui/studio/messages-studio.${lang}.tsv does not hold (${[...tabs[lang]].join(', ')})`);
    }
  };
  for (const file of ALL_REPO_MD) {
    const rel = file.slice(ROOT.length + 1);
    if (isChangelog(rel) || rel.startsWith('examples/')) continue;
    const text = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
    look(rel, isFrenchDoc(rel) ? frenchPartOf(rel, text) : text, isFrenchDoc(rel) ? 'fr' : 'en');
  }
  assert.equal(problems.length, 0, problems.join('\n'));
});

check('HTML surfaces respect AI Swiss visual identity (official offline logo, zero Swiss cross, zero inline style, zero external resource URLs, a prefers-reduced-motion rule)', () => {
  const issues = [];
  const codeAndHtml = [
    ...ALL_STANDALONE_HTML,
    join(ROOT, 'scripts/portal.css'),
    join(ROOT, 'assets/guide/pages/work/create-a-decision-sheet/render-decision-sheet.mjs'),
  ];
  for (const file of codeAndHtml) {
    const rel = file.slice(ROOT.length + 1);
    const text = readFileSync(file, 'utf8');
    if (text.includes('swiss-mark')) issues.push(`${rel}: forbidden .swiss-mark present`);
    if (/<link[^>]+href=["']https?:/i.test(text) || /<script[^>]+src=["']https?:/i.test(text) || /<img[^>]+src=["']https?:/i.test(text) || /@import\s+["']https?:/i.test(text) || /url\(\s*["']?https?:/i.test(text)) {
      issues.push(`${rel}: loads external network resource in HTML/CSS`);
    }
    if (!text.includes('prefers-reduced-motion')) issues.push(`${rel}: missing @media (prefers-reduced-motion: reduce)`);
  }
  for (const file of [...ALL_DOCS_HTML, join(ROOT, 'scripts/portal.css')]) {
    const rel = file.slice(ROOT.length + 1);
    const text = readFileSync(file, 'utf8');
    if (/\sstyle\s*=\s*["']/i.test(text)) issues.push(`${rel}: contains inline style="..." attribute`);
    if (text.includes('!important')) issues.push(`${rel}: contains !important`);
  }
  // The portal is docs/mechanisms.html; docs/simulations.html only forwards to it (checked with the data block).
  {
    const rel = 'docs/mechanisms.html';
    const text = readFileSync(join(ROOT, rel), 'utf8');
    if (!text.includes('site-header__logo--dark') || !text.includes('site-header__logo--light') || !text.includes('data:image/png;base64,')) {
      issues.push(`${rel}: missing embedded offline light/dark AI Swiss logo`);
    }
    if (!text.includes('class="skip-link"')) issues.push(`${rel}: missing skip-link`);
  }
  assert.equal(issues.length, 0, issues.join('\n'));
});

check('Zero stale product names ("Visual Studio"), phantom contrib names, or v1.x commands across public docs and HTML', () => {
  const forbidden = /\b(Visual Studio|play-adapter|base-eval-judge|base-pre-commit|base-gateway-audit|specs\/RELEASE\.md|specs\/current\/|trust\/licence\.md|start\/obtenir-base\.md)\b/;
  const hits = [];
  for (const file of [...ALL_REPO_MD, ...ALL_DOCS_HTML]) {
    const rel = file.slice(ROOT.length + 1);
    if (isChangelog(rel)) continue;
    const text = readFileSync(file, 'utf8');
    const m = forbidden.exec(text);
    if (m) hits.push(`${rel}: stale/forbidden token "${m[0]}"`);
  }
  assert.equal(hits.length, 0, hits.join('\n'));
});

check('Generated docs/cli-reference.md and docs/fr/reference-cli.md match live `dist/base.mjs help` output verbatim', () => {
  const helpOut = spawnSync(process.execPath, [BASE_BIN, 'help'], { encoding: 'utf8' });
  assert.equal(helpOut.status, 0, helpOut.stderr);
  const expected = helpOut.stdout.trimEnd();
  assert.ok(readFileSync(join(ROOT, 'docs/cli-reference.md'), 'utf8').includes(expected), 'docs/cli-reference.md out of sync with `base help`');
  assert.ok(readFileSync(join(ROOT, 'docs/fr/reference-cli.md'), 'utf8').includes(expected), 'docs/fr/reference-cli.md out of sync with `base help`');
});

check('Every docs/*.md, docs/fr/*.md, and docs/public/press*.md page carries a valid BASE 2.0 metadata header (track, audience, role, next) with resolving next paths', () => {
  const validTracks = new Set(['start', 'practice', 'governance', 'science', 'reference']);
  const validRoles = new Set(['walkthrough', 'tutorial', 'rationale', 'guide', 'thesis', 'summary', 'reference', 'audit-record', 'limits', 'press-kit']);
  const docFiles = [
    ...readdirSync(join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`),
    ...readdirSync(join(ROOT, 'docs/fr')).filter((f) => f.endsWith('.md')).map((f) => `docs/fr/${f}`),
    'docs/public/press.md',
    'docs/public/presse.md',
  ];
  const rootBytes = Buffer.from('# Docs\nBASE: 2.0.\n', 'utf8');
  const errors = [];
  for (const rel of docFiles) {
    const raw = readFileSync(join(ROOT, rel), 'utf8');
    const lines = raw.split('\n');
    if (lines[0] !== '---') {
      errors.push(`${rel}: missing line-1 BASE 2.0 "---" metadata header`);
      continue;
    }
    const close = lines.indexOf('---', 1);
    if (close <= 1) {
      errors.push(`${rel}: unclosed or empty "---" metadata header`);
      continue;
    }
    const headerOnly = Buffer.from(`${lines.slice(0, close + 1).join('\n')}\n# Title\n`, 'utf8');
    const out = read(new Map([['AGENTS.md', rootBytes], ['page.md', headerOnly]]), [], []);
    if (!out.facts.includes('\n["state","valid"]\n')) {
      errors.push(`${rel}: header failed BASE 2.0 format reader: ${out.facts}`);
      continue;
    }
    const meta = new Map();
    for (const factLine of out.facts.trimEnd().split('\n')) {
      const arr = JSON.parse(factLine);
      if (arr[0] === 'meta' && arr[1] === 'page.md') meta.set(arr[2], arr[3]);
    }
    for (const key of ['track', 'audience', 'role', 'next']) {
      if (!meta.has(key) || !meta.get(key).trim()) errors.push(`${rel}: missing or empty meta key "${key}"`);
    }
    if (meta.has('track') && !validTracks.has(meta.get('track'))) {
      errors.push(`${rel}: invalid track "${meta.get('track')}"`);
    }
    if (meta.has('role') && !validRoles.has(meta.get('role'))) {
      errors.push(`${rel}: invalid role "${meta.get('role')}"`);
    }
    if (meta.has('next')) {
      for (const target of meta.get('next').split(',').map((s) => s.trim()).filter(Boolean)) {
        if (!existsSync(join(ROOT, target))) errors.push(`${rel}: next path "${target}" does not exist`);
      }
    }
  }
  assert.equal(errors.length, 0, errors.join('\n'));
});

// The files of the working tree that Git tracks or would track: every one needs a licence.
function reuseFiles() {
  const ls = gitIn(ROOT, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  assert.equal(ls.status, 0, `git ls-files failed, so test/verify-docs.mjs cannot list the files REUSE.toml must cover: ${ls.stderr}`);
  return ls.stdout.split('\0').filter(Boolean);
}

check('REUSE.toml covers 100% of non-ignored files on disk with disjoint annotations and shipped LICENSES/ texts', () => {
  const blocks = readReuseToml(ROOT).map((a) => ({ ...a, license: a.expression }));
  for (const b of blocks) {
    for (const id of b.licences) {
      assert.ok(existsSync(join(ROOT, 'LICENSES', `${id}.txt`)), `REUSE.toml:${b.line} references missing LICENSES/${id}.txt`);
    }
  }
  const files = reuseFiles();
  const uncovered = [];
  const overlapped = [];
  for (const f of files) {
    const matches = annotationsOf(blocks, f);
    if (matches.length === 0) uncovered.push(f);
    else if (matches.length > 1) overlapped.push(`${f} (${matches.map((m) => `REUSE.toml:${m.line} ${m.license}`).join(' + ')})`);
  }
  assert.equal(uncovered.length, 0, `Uncovered files in REUSE.toml:\n${uncovered.join('\n')}`);
  assert.equal(overlapped.length, 0, `Overlapping annotations in REUSE.toml:\n${overlapped.join('\n')}`);

  // The build copies the two tables of messages of Studio into data/ byte for byte: the same bytes, one licence.
  const licenceOf = (f) => (blocks.find((b) => b.regexes.some((re) => re.test(f))) || {}).license;
  for (const lang of ['en', 'fr']) {
    const source = `ui/studio/messages-studio.${lang}.tsv`;
    const copy = `data/messages-studio.${lang}.tsv`;
    assert.ok(readFileSync(join(ROOT, source)).equals(readFileSync(join(ROOT, copy))), `${copy} is not the byte copy of ${source}: run npm run build`);
    assert.equal(licenceOf(copy), licenceOf(source), `REUSE.toml gives ${copy} the licence ${licenceOf(copy)} and its source ${source} the licence ${licenceOf(source)}: the same bytes carry one licence, so move ${copy} to the annotation of ${source}`);
  }

  // The text font travels inside other files as a data URI. Each file that holds its bytes names OFL-1.1.
  const fontFile = FONT_FILE;
  const fontBase64 = readFileSync(join(ROOT, fontFile)).toString('base64');
  const namesOfl = (f) => annotationsOf(blocks, f).some((b) => b.licences.includes('OFL-1.1'));
  assert.ok(namesOfl(fontFile), `REUSE.toml: ${fontFile} must be under OFL-1.1`);
  const carriers = files.filter((f) => f !== fontFile && existsSync(join(ROOT, f)) && statSync(join(ROOT, f)).isFile() && readFileSync(join(ROOT, f)).includes(fontBase64));
  const unnamed = carriers.filter((f) => !namesOfl(f));
  assert.equal(unnamed.length, 0, `These files embed ${fontFile} and REUSE.toml does not name OFL-1.1 for them. Move each to an annotation whose SPDX-License-Identifier ends with "AND OFL-1.1", then run npm run test:docs:\n${unnamed.join('\n')}`);
  // The other direction holds when every expected surface is declared in ui/tokens/surfaces/: before that, a file
  // may be declared ahead of the build that puts the font in it, and the run names those files.
  const declaredOnly = files.filter((f) => f !== fontFile && f !== 'LICENSES/OFL-1.1.txt' && namesOfl(f) && !carriers.includes(f));
  if (loadSurfaces().length === SURFACES.length) {
    assert.equal(declaredOnly.length, 0, `REUSE.toml names OFL-1.1 for these files and they do not embed ${fontFile}. Move each back to the annotation of its own licence, then run npm run test:docs:\n${declaredOnly.join('\n')}`);
  } else if (declaredOnly.length > 0) {
    console.log(`note  REUSE.toml names OFL-1.1 for ${declaredOnly.length} file(s) that do not embed ${fontFile}: ${declaredOnly.join(', ')}. This fails once all ${SURFACES.length} surfaces are declared in ui/tokens/surfaces/.`);
  }
});

// The built files and the build script that names what each one carries (`--inputs`). A built file declares the
// union of the licences of what it carries: in REUSE.toml, and in the banner a bundle opens with.
const BUILT_FILES = [
  ['data/guide.edits', 'scripts/bundle.mjs'],
  ['dist/base-from-1.mjs', 'scripts/bundle.mjs'],
  ['dist/base.mjs', 'scripts/bundle.mjs'],
  ['docs/mechanisms.html', 'scripts/build-catalogs.mjs'],
  ['docs/simulations.html', 'scripts/build-catalogs.mjs'],
];
// The only files that state their licence in their own text: the bundles, which travel alone.
const IN_FILE_LICENCE = ['dist/base-from-1.mjs', 'dist/base.mjs', 'specs/format.md', 'specs/program.md'];

check('Each built file declares the union of the licences of what it carries (REUSE.toml, and the banner of each bundle)', () => {
  const annotations = readReuseToml(ROOT);
  const carried = {};
  for (const script of [...new Set(BUILT_FILES.map(([, s]) => s))]) {
    const run = spawnSync(process.execPath, [join(ROOT, script), '--inputs'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(run.status, 0, `node ${script} --inputs failed, so test/verify-docs.mjs cannot learn what its outputs carry: ${run.stderr || run.stdout}`);
    const reported = JSON.parse(run.stdout);
    const expected = BUILT_FILES.filter(([, s]) => s === script).map(([f]) => f);
    assert.deepEqual(Object.keys(reported).sort(), expected, `node ${script} --inputs reports ${Object.keys(reported).join(', ')}, and test/verify-docs.mjs expects ${expected.join(', ')}: correct BUILT_FILES in test/verify-docs.mjs, then run npm run test:docs`);
    Object.assign(carried, reported);
  }
  const problems = [];
  const sameSet = (a, b) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);
  for (const [file] of BUILT_FILES) {
    const union = unionOf(annotations, carried[file], file);
    const found = annotationsOf(annotations, file);
    const declared = found[found.length - 1];
    const why = union.licences.map((id) => `${id} from ${union.carriers.get(id).slice(0, 3).join(', ')}${union.carriers.get(id).length > 3 ? ', ...' : ''}`).join('; ');
    if (!declared) {
      problems.push(`${file}: no annotation of REUSE.toml covers it. Add one with SPDX-License-Identifier = "${union.expression}", then run npm run test:docs`);
      continue;
    }
    if (declared.expression !== union.expression) {
      problems.push(`REUSE.toml:${declared.line} declares ${file} "${declared.expression}", and what it carries makes "${union.expression}" (${why}). Move ${file} to an annotation with SPDX-License-Identifier = "${union.expression}", then run npm run test:docs`);
    }
    if (!sameSet(declared.copyrights, union.copyrights)) {
      problems.push(`REUSE.toml:${declared.line} gives ${file} the notices ${JSON.stringify(declared.copyrights)}, and what it carries has ${JSON.stringify(union.copyrights)}. Move ${file} to an annotation with SPDX-FileCopyrightText = ${JSON.stringify(union.copyrights)}, then run npm run test:docs`);
    }
    if (IN_FILE_LICENCE.includes(file)) {
      const tags = inFileTags(readFileSync(join(ROOT, file), 'utf8').split('\n').slice(0, 40).join('\n'));
      if (tags.licences.length !== 1 || tags.licences[0] !== union.expression || !sameSet(tags.copyrights, union.copyrights)) {
        problems.push(`${file} opens with the licence ${JSON.stringify(tags.licences)} and the notices ${JSON.stringify(tags.copyrights)}, and what it carries makes "${union.expression}" with ${JSON.stringify(union.copyrights)}: run npm run build`);
      }
    }
  }
  assert.equal(problems.length, 0, problems.join('\n'));
});

check('Only the bundles state a licence in their own text, and every licence they state is licence ids joined by AND', () => {
  const problems = [];
  for (const f of reuseFiles()) {
    const abs = join(ROOT, f);
    if (!existsSync(abs) || !statSync(abs).isFile()) continue;
    const bytes = readFileSync(abs);
    if (bytes.includes(0)) continue; // a binary file: REUSE reads its licence from REUSE.toml only
    const lines = withoutIgnored(bytes.toString('utf8')).split('\n');
    lines.forEach((line, i) => {
      const at = line.indexOf(LICENCE_TAG);
      if (at < 0) return;
      const expression = line.slice(at + LICENCE_TAG.length).trim();
      if (!IN_FILE_LICENCE.includes(f)) {
        problems.push(`${f}:${i + 1} holds "${LICENCE_TAG} ${expression}", which REUSE reads as the licence of ${f} in place of REUSE.toml. Put the line between ${IGNORE_START} and ${IGNORE_END}, or assemble the tag as scripts/licences.mjs does, then run npm run test:docs`);
        return;
      }
      try {
        for (const id of licenceIds(expression, `${f}:${i + 1}`)) {
          if (!existsSync(join(ROOT, 'LICENSES', `${id}.txt`))) problems.push(`${f}:${i + 1} names the licence ${id}, and LICENSES/${id}.txt is missing`);
        }
      } catch (err) {
        problems.push(err.message);
      }
    });
  }
  assert.equal(problems.length, 0, problems.join('\n'));
});

// The reference tool. CI installs reuse 6.3.0 and must run it; elsewhere a run without it says so and how to get it.
const REUSE_BIN = process.env.BASE_REUSE || 'reuse';
const reuseMissing = spawnSync(REUSE_BIN, ['--version'], { encoding: 'utf8' }).error?.code === 'ENOENT';
if (reuseMissing && !process.env.CI) {
  console.log(`SKIP  reuse lint: ${REUSE_BIN} is not installed. Install reuse 6.3.0 (pip install reuse==6.3.0), or set BASE_REUSE to its path, then run npm run test:docs`);
} else {
  check('reuse lint: the repository complies with the REUSE specification', () => {
    assert.ok(!reuseMissing, `${REUSE_BIN} is not installed, and a CI run must run reuse lint: install reuse 6.3.0 (pip install reuse==6.3.0) in the job before npm run test:docs`);
    // The tool starts no worker processes: some sandboxes refuse them.
    const run = spawnSync(REUSE_BIN, ['--root', ROOT, '--no-multiprocessing', 'lint'], { encoding: 'utf8' });
    assert.equal(run.status, 0, `reuse lint reports that the repository does not comply with REUSE. Correct what it names, then run npm run test:docs:\n${run.stdout}${run.stderr}`);
  });
}

// The build steps of package.json ("build" and "build:catalogs") run below under this recorder, loaded with
// `node --import`. It keeps every file a step reads, every folder it lists, every module it imports and every
// absolute path it hands to a child program, and it turns every write of the step into nothing. A file system call it
// cannot follow is reported and thrown, never passed through unrecorded. A child program the step starts (the
// build of the catalogs runs `base help` and `base find`) runs without the recorder: what it reads is known only by
// the absolute paths the step hands it, and a write it made would be real. The children started today only read.
const BUILD_INPUT_RECORDER = `
import fs from 'node:fs';
import childProcess from 'node:child_process';
import module from 'node:module';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = process.env.BASE_VERIFY_BUILD_INPUTS;
const writeReal = fs.writeFileSync;
const reads = new Set();
const listed = new Set();
const handed = new Set();
const written = new Set();
const unsupported = [];
const toPath = (p) => {
  if (p instanceof URL) return fileURLToPath(p);
  if (Buffer.isBuffer(p)) return resolve(p.toString());
  if (typeof p === 'string') return resolve(p);
  return null;
};
const read = (p) => { const a = toPath(p); if (a && !written.has(a)) reads.add(a); };
const refuse = (what) => { unsupported.push(what); throw new Error('test/verify-docs.mjs cannot record ' + what); };
const handled = new Set();
const wrap = (obj, name, before) => {
  const real = obj[name];
  handled.add(name);
  obj[name] = function (...args) { before(...args); return real.apply(this, args); };
};
for (const name of ['readFileSync', 'statSync', 'lstatSync', 'accessSync']) wrap(fs, name, (p) => read(p));
wrap(fs, 'readdirSync', (p) => { const a = toPath(p); if (a && !written.has(a)) listed.add(a); });
wrap(fs, 'openSync', (p, flags) => {
  if (flags !== undefined && flags !== 'r') refuse('fs.openSync with flags ' + String(flags));
  read(p);
});
const existsReal = fs.existsSync;
handled.add('existsSync');
fs.existsSync = (p) => { const r = existsReal(p); if (r) read(p); return r; };
for (const name of ['writeFileSync', 'appendFileSync', 'mkdirSync', 'chmodSync', 'rmSync', 'rmdirSync', 'unlinkSync', 'utimesSync', 'truncateSync']) {
  handled.add(name);
  fs[name] = (p) => { const a = toPath(p); if (a) written.add(a); return undefined; };
}
handled.add('copyFileSync');
fs.copyFileSync = (src, dest) => { read(src); const a = toPath(dest); if (a) written.add(a); };
const passThrough = new Set(['closeSync', 'fstatSync', 'readSync', 'realpathSync']);
for (const name of Object.keys(fs)) {
  if (typeof fs[name] !== 'function' || !/^[a-z]/.test(name) || handled.has(name) || passThrough.has(name)) continue;
  fs[name] = () => refuse('fs.' + name);
}
for (const name of Object.keys(fs.promises)) {
  if (typeof fs.promises[name] === 'function') fs.promises[name] = () => refuse('fs.promises.' + name);
}
const hand = (file, args, opts) => {
  const list = Array.isArray(args) ? args : [];
  const options = Array.isArray(args) ? opts : args;
  for (const s of [file, ...list]) if (typeof s === 'string' && isAbsolute(s)) handed.add(s);
  if (options && options.cwd) handed.add(toPath(options.cwd));
};
for (const name of ['execFileSync', 'spawnSync', 'execFile', 'spawn', 'fork']) wrap(childProcess, name, hand);
for (const name of ['execSync', 'exec']) childProcess[name] = () => refuse('child_process.' + name + ' (a shell command line)');
if (typeof module.registerHooks === 'function') {
  module.registerHooks({
    resolve(specifier, context, nextResolve) {
      const r = nextResolve(specifier, context);
      if (r.url.startsWith('file:')) reads.add(fileURLToPath(r.url));
      return r;
    },
  });
} else {
  unsupported.push('the modules it imports: module.registerHooks is missing in Node ' + process.version + ' (Node 22.15 or later has it)');
}
module.syncBuiltinESMExports();
process.on('exit', () => {
  writeReal(out, JSON.stringify({ reads: [...reads], listed: [...listed], handed: [...handed], unsupported }));
});
`;

function buildSteps() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const steps = [];
  for (const name of ['build', 'build:catalogs']) {
    const cmd = pkg.scripts && pkg.scripts[name];
    assert.ok(typeof cmd === 'string', `package.json has no "${name}" script, and test/verify-docs.mjs records what that script reads: restore it, or change the list of build scripts in the check`);
    for (const part of cmd.split('&&').map((s) => s.trim())) {
      const m = /^node ([\w./-]+\.m?js)$/.exec(part);
      assert.ok(m, `package.json "${name}" runs "${part}", and test/verify-docs.mjs records only steps written "node <script>": write the step that way, or teach the check to record it`);
      steps.push(m[1]);
    }
  }
  return steps;
}

check('Every file a build step reads (npm run build, npm run build:catalogs) is tracked by Git, so a clean checkout builds', () => {
  const git = (...args) => {
    const r = gitIn(ROOT, args);
    assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`);
    return r.stdout.split('\0').filter(Boolean);
  };
  const tracked = new Set(git('ls-files', '-z'));
  const toRel = (abs) => relative(ROOT, abs).split(sep).join('/');
  const inTree = (rel) => rel !== '' && !rel.startsWith('../') && rel !== '..' && !isAbsolute(rel) && rel !== '.git' && !rel.startsWith('.git/');
  const recorderUrl = `data:text/javascript,${encodeURIComponent(BUILD_INPUT_RECORDER)}`;
  const problems = [];
  const tmp = mkdtempSync(join(tmpdir(), 'base-build-inputs-'));
  try {
    for (const step of buildSteps()) {
      const outFile = join(tmp, `${step.replace(/[^\w]/g, '_')}.json`);
      const run = spawnSync(process.execPath, ['--import', recorderUrl, join(ROOT, step)], {
        cwd: ROOT,
        encoding: 'utf8',
        env: { ...process.env, BASE_VERIFY_BUILD_INPUTS: outFile },
      });
      assert.ok(existsSync(outFile), `node ${step} ran under the recorder of test/verify-docs.mjs but left no list of what it read (exit ${run.status}): ${run.stderr || run.stdout}`);
      const rec = JSON.parse(readFileSync(outFile, 'utf8'));
      for (const u of rec.unsupported) problems.push(`${step} uses ${u}, which the recorder of test/verify-docs.mjs cannot follow: teach BUILD_INPUT_RECORDER that call, or read with readFileSync and readdirSync`);
      assert.equal(run.status, 0, `node ${step} failed while test/verify-docs.mjs recorded what it reads (its writes were turned off): ${run.stderr || run.stdout}\n${problems.join('\n')}`);
      const needTracked = (abs, how) => {
        const rel = toRel(abs);
        if (!inTree(rel) || !existsSync(abs) || statSync(abs).isDirectory()) return;
        if (!tracked.has(rel)) problems.push(`${rel} is ${how} ${step} but is not tracked by Git, so a clean checkout cannot build it: run git add ${rel} (or stop the build from reading it)`);
      };
      needTracked(join(ROOT, step), 'the build step');
      for (const abs of rec.reads) needTracked(abs, 'read by');
      for (const abs of rec.listed) {
        const dir = toRel(abs);
        if (!inTree(dir)) continue;
        const children = new Set(git('ls-files', '-z', '--others', '--exclude-standard', '--', dir).map((f) => `${dir}/${f.slice(dir.length + 1).split('/')[0]}`));
        for (const child of children) if (!rec.reads.includes(join(ROOT, child))) problems.push(`${child} is untracked in ${dir}/, a folder that ${step} lists, so a clean checkout builds without it: run git add ${child}, or delete it`);
      }
      for (const abs of rec.handed) {
        const rel = toRel(abs);
        if (!inTree(rel) || !existsSync(abs)) continue;
        if (!statSync(abs).isDirectory()) { needTracked(abs, 'handed to a child program by'); continue; }
        for (const f of git('ls-files', '-z', '--others', '--exclude-standard', '--', rel)) {
          problems.push(`${f} is untracked in ${rel}/, a folder that ${step} hands to a child program, so a clean checkout builds without it: run git add ${f}, or delete it`);
        }
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  assert.equal(problems.length, 0, [...new Set(problems)].join('\n'));
});

// Files that tools leave behind. Git ignores some of them (.gitignore lists .DS_Store), but a zip or a tarball
// made from the working tree carries them, and none of them belongs in the repository.
const STRAY_FILES = [
  [(n) => n === '.DS_Store', 'a macOS Finder file'],
  [(n) => n.startsWith('._'), 'a macOS resource-fork file'],
  [(n) => n === 'Thumbs.db' || n === 'desktop.ini', 'a Windows Explorer file'],
  [(n) => n.endsWith('~') || n.startsWith('.#') || /^#.*#$/.test(n) || /\.(swp|swo|bak)$/.test(n), 'an editor backup'],
  [(n) => /\.(orig|rej)$/.test(n), 'a leftover of a merge or a patch'],
];

check('No stray file on disk (.DS_Store, ._*, Thumbs.db, desktop.ini, editor backups, *.orig, *.rej) anywhere outside .git/ and node_modules/', () => {
  const found = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const full = join(dir, e.name);
      const rel = relative(ROOT, full).split(sep).join('/');
      const hit = STRAY_FILES.find(([test]) => test(e.name));
      if (hit) found.push(`${rel} is ${hit[1]}, a stray file: delete it (rm '${rel}'), since a zip or tarball made from the working tree would carry it`);
      else if (e.isDirectory()) walk(full);
    }
  };
  walk(ROOT);
  assert.equal(found.length, 0, found.join('\n'));
});

check('npm package manifest has its SPDX license expression, excludes docs/public/ bloat, and includes docs, examples & entry pages', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.license, 'Apache-2.0 AND CC-BY-4.0 AND Unicode-3.0 AND OFL-1.1', 'package.json "license": the SPDX expression of the four licences of LICENSING.md');
  assert.ok(!pkg.files.includes('docs/'), 'package.json files must not bundle docs/public/ binaries');
  const required = [
    'docs/*.md', 'docs/fr/*.md', 'docs/mechanisms.json',
    'docs/public/assets/base-logo-light.png', 'docs/public/assets/base-logo-dark.png', 'docs/public/assets/base-cognitive-sovereignty.png',
    'REUSE.toml', 'dist/base.mjs', 'dist/SHA256SUMS', 'contrib/', 'examples/',
    'START-HERE.md', 'START-HERE.fr.md', 'GOVERNANCE.fr.md', 'MANIFESTO.fr.md',
  ];
  const missing = required.filter((entry) => !pkg.files.includes(entry));
  assert.deepEqual(missing, [], `package.json "files" lacks ${missing.join(', ')}: the package ships these pages and files, so add each entry back`);
});

check('The npm package as npm lists it (npm pack --dry-run --json): no node_modules, no test, no lock file, no development dependency at run time, and every relative link of a page it ships leads to a file it ships', () => {
  const pack = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(pack.status, 0, `npm pack --dry-run --json failed in ${ROOT}, so test/verify-docs.mjs cannot read the list of the package: ${pack.error ? pack.error.message : pack.stderr}`);
  let listed;
  try {
    listed = JSON.parse(pack.stdout)[0].files.map((f) => f.path);
  } catch (err) {
    assert.fail(`npm pack --dry-run --json printed no list test/verify-docs.mjs can read (${err.message}): ${pack.stdout.slice(0, 200)}`);
  }
  assert.ok(listed.includes('dist/base.mjs') && listed.includes('README.md'), `npm pack --dry-run --json lists neither dist/base.mjs nor README.md among its ${listed.length} files`);
  const shipped = new Set(listed);
  const problems = [];
  for (const path of listed) {
    if (/(^|\/)node_modules\//.test(path)) problems.push(`${path}: a file of node_modules would ship`);
    if (path.startsWith('test/')) problems.push(`${path}: a test file would ship`);
    if (/(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(path)) problems.push(`${path}: a lock file would ship`);
  }
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  for (const key of ['dependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies', 'bundledDependencies']) {
    if (pkg[key] && Object.keys(pkg[key]).length > 0) problems.push(`package.json "${key}" names ${Object.keys(pkg[key]).join(', ')}: the published program has no dependency, the test tools go in devDependencies`);
  }
  // A page read from the package follows its links inside the package. A folder counts when it ships a file.
  const shipsUnder = (dir) => listed.some((path) => path.startsWith(`${dir}/`));
  const linkRe = /(?:!?\[[^\]]*\]\(([^)\s]+)\)|<(?:a|img|source)\b[^>]*?\b(?:href|src|srcset)="([^"]+)")/g;
  for (const page of listed.filter((path) => path.endsWith('.md') && !path.startsWith('specs/') && !path.startsWith('examples/') && !path.startsWith('contrib/'))) {
    const text = stripCodeBlocks(readFileSync(join(ROOT, page), 'utf8'));
    for (const m of text.matchAll(linkRe)) {
      const target = (m[1] || m[2]).split('#')[0];
      if (!target || /^(https?:|mailto:)/.test(target)) continue;
      const rel = relative(ROOT, resolve(dirname(join(ROOT, page)), target)).split(sep).join('/');
      if (!shipped.has(rel) && !shipsUnder(rel)) problems.push(`${page} links to ${rel}, which the package does not ship: write the link as an address of the repository (https://github.com/ai-swiss/base/...), or add the file to "files" in package.json`);
    }
  }
  assert.equal(problems.length, 0, [...new Set(problems)].join('\n'));
});

// The two changelogs follow Keep a Changelog: changes not yet released stand under `## [Unreleased]`
// (`## [Non publié]` in French), each release under `## [<version>] - <YYYY-MM-DD>`, and every bracketed title has
// its link reference, so that it renders as a link. Under an entry, a section is one of the six categories of the
// format, in the language of the page and in this order.
const CHANGELOG_FORMS = {
  'CHANGELOG.md': { unreleased: 'Unreleased', categories: ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'] },
  'CHANGELOG.fr.md': { unreleased: 'Non publié', categories: ['Ajouté', 'Modifié', 'Déprécié', 'Retiré', 'Corrigé', 'Sécurité'] },
};
function changelogEntries(rel) {
  const { unreleased } = CHANGELOG_FORMS[rel];
  const entries = [];
  for (const line of readFileSync(join(ROOT, rel), 'utf8').split('\n')) {
    if (!line.startsWith('## [')) continue;
    if (line === `## [${unreleased}]`) { entries.push({ line, label: unreleased, dated: false }); continue; }
    const m = /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/.exec(line);
    entries.push(m ? { line, label: m[1], date: m[2], dated: true } : { line, label: null, dated: false });
  }
  return entries;
}
const versionOrder = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

check('CHANGELOG.md and CHANGELOG.fr.md follow Keep a Changelog: [Unreleased] / [Non publié] or [<version>] - <date> with a link reference, the six categories only, the same entries and sections in both, and no released version newer than package.json', () => {
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  const bad = [];
  const shapes = {};
  for (const [rel, { unreleased, categories }] of Object.entries(CHANGELOG_FORMS)) {
    const text = readFileSync(join(ROOT, rel), 'utf8');
    const entries = changelogEntries(rel);
    if (entries.length === 0) bad.push(`${rel}: no entry: write "## [${unreleased}]" above the changes not yet released`);
    entries.forEach((e, i) => {
      if (e.label === null) bad.push(`${rel}: "${e.line}" is neither "## [${unreleased}]" nor "## [<version>] - <YYYY-MM-DD>"`);
      else if (!e.dated && i > 0) bad.push(`${rel}: "${e.line}" is not the first entry; changes not yet released stand at the top`);
      else if (!new RegExp(`^\\[${e.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]: https://\\S+$`, 'm').test(text)) bad.push(`${rel}: "${e.line}" has no link reference "[${e.label}]: https://...", so its title renders as plain text`);
    });
    const dated = entries.filter((e) => e.dated);
    if (dated.length > 0 && versionOrder(dated[0].label, version) > 0) bad.push(`${rel}: the entry ${dated[0].label} is newer than package.json (${version})`);
    if (entries[0] && entries[0].dated && dated[0].label !== version) bad.push(`${rel}: the first entry is the release ${dated[0].label} and package.json says ${version}: write ${version} in each place (RELEASING.md, step 1)`);
    // The sections of each entry, read up to the next second-level heading.
    const shape = [];
    let current = null;
    for (const line of text.split('\n')) {
      if (line.startsWith('## ')) { current = line.startsWith('## [') ? { dated: !line.endsWith(`[${unreleased}]`), sections: [] } : null; if (current) shape.push(current); continue; }
      if (!current || !line.startsWith('### ')) continue;
      const name = line.slice(4).trim();
      const at = categories.indexOf(name);
      if (at === -1) bad.push(`${rel}: "### ${name}" is not a category of Keep a Changelog (${categories.join(', ')}); put its items under one of them`);
      else if (current.sections.length > 0 && categories.indexOf(current.sections.at(-1)) >= at) bad.push(`${rel}: "### ${name}" comes twice or out of the order ${categories.join(', ')}`);
      current.sections.push(name);
    }
    shapes[rel] = shape.map((s) => `${s.dated ? 'release' : 'unreleased'}: ${s.sections.map((n) => categories.indexOf(n)).join(',')}`);
  }
  const [en, fr] = Object.keys(CHANGELOG_FORMS);
  if (JSON.stringify(shapes[en]) !== JSON.stringify(shapes[fr])) bad.push(`${en} and ${fr} differ in their entries or sections:\n  ${shapes[en].join(' | ')}\n  ${shapes[fr].join(' | ')}`);
  const labels = (rel) => changelogEntries(rel).map((e) => (e.dated ? `${e.label} - ${e.date}` : 'unreleased'));
  if (JSON.stringify(labels(en)) !== JSON.stringify(labels(fr))) bad.push(`${en} and ${fr} list other entries: ${labels(en).join(', ')} against ${labels(fr).join(', ')}`);
  assert.equal(bad.length, 0, `${bad.join('\n')}\nSee https://keepachangelog.com and RELEASING.md, step 1.`);
});

// A sentence of a manifesto that speaks of measurements links to the page where they are recorded: the evidence
// record in the language of the manifesto, or in English for the translations that have none.
const MANIFESTO_MEASURES = {
  'MANIFESTO.fr.md': [/\bmesures?\b/i, 'docs/fr/preuves.md'],
  'MANIFESTO.md': [/\bmeasurements?\b|\bmeasured\b/i, 'docs/evidence.md'],
  'MANIFESTO.de.md': [/\bMessungen?\b|\bgemessen\b/, 'docs/evidence.md'],
  'MANIFESTO.it.md': [/\bmisurazion[ei]\b|\bmisurat[aoie]\b/i, 'docs/evidence.md'],
};

check('Every sentence of a manifesto that speaks of measurements links to the evidence record (docs/fr/preuves.md in French, docs/evidence.md in the translations)', () => {
  const bad = [];
  const onDisk = readdirSync(ROOT).filter((f) => /^MANIFESTO(\.[a-z]{2})?\.md$/.test(f)).sort();
  assert.deepEqual(onDisk, Object.keys(MANIFESTO_MEASURES).sort(), `the manifestos on disk (${onDisk.join(', ')}) are not those of MANIFESTO_MEASURES in test/verify-docs.mjs: give a new language its words of measurement and its evidence page there`);
  for (const [rel, [words, evidence]] of Object.entries(MANIFESTO_MEASURES)) {
    const prose = readFileSync(join(ROOT, rel), 'utf8').replace(/```[\s\S]*?```/g, '').replace(/^<!--.*-->$/gm, '');
    const sentences = prose.split(/\n\s*\n/).flatMap((para) => para.split(/(?<=[.!?»])\s+/));
    const measured = sentences.filter((s) => words.test(s));
    if (measured.length === 0) bad.push(`${rel}: no sentence speaks of measurements any more (${words}); if the claim is gone, remove its entry from MANIFESTO_MEASURES in test/verify-docs.mjs`);
    for (const s of measured) {
      if (!s.includes(`](${evidence})`) && !s.includes(`](${evidence}#`)) bad.push(`${rel}: a sentence speaks of measurements and does not link to ${evidence}: ${s.trim().slice(0, 140)}`);
    }
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// An e-mail address written as an example sits on a domain that no one can register (RFC 2606 and RFC 6761); the
// one real domain a page may name is the project's own, for its contacts.
const EXAMPLE_MAIL_DOMAIN = /(?:^|\.)(?:example|test|invalid|localhost)$|(?:^|\.)example\.(?:com|net|org)$/i;
const PROJECT_MAIL_DOMAIN = 'a-i.swiss';

check('Every e-mail address in a page, the specification, a catalog, a table or an example is on a domain reserved for examples (.example, .test, .invalid, example.com) or is a contact of the project (a-i.swiss)', () => {
  const tracked = gitIn(ROOT, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  assert.equal(tracked.status, 0, `git ls-files failed, so test/verify-docs.mjs cannot list the files to read: ${tracked.stderr}`);
  const files = tracked.stdout.split('\0').filter((f) => f && existsSync(join(ROOT, f)) && !f.startsWith('suite/') && !f.startsWith('test/') && !f.startsWith('dist/') && !f.startsWith('docs/archive/') && !LEFT_OUT.some((dir) => f.startsWith(dir)) && f !== 'package-lock.json'
    && (/\.(md|json|tsv|html)$/.test(f) || f.startsWith('examples/')));
  assert.ok(files.includes('docs/demo-60-seconds.md') && files.includes('examples/dupont-quotes/examples.md'), 'git ls-files lists neither docs/demo-60-seconds.md nor examples/dupont-quotes/examples.md: test/verify-docs.mjs would check nothing');
  const bad = [];
  for (const rel of files) {
    const text = readFileSync(join(ROOT, rel), 'utf8');
    for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})\b/g)) {
      const domain = m[1].toLowerCase();
      if (EXAMPLE_MAIL_DOMAIN.test(domain) || domain === PROJECT_MAIL_DOMAIN) continue;
      bad.push(`${rel}:${text.slice(0, m.index).split('\n').length}: ${m[0]} is on ${domain}, which someone can register: write it on .example (billing@dupont.example)`);
    }
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

check('No page tells the reader to write into a fixed path under /tmp: a throwaway copy takes the folder that mktemp -d makes, and a folder to keep is named beside the clone', () => {
  const bad = [];
  for (const file of ALL_REPO_MD) {
    const rel = file.slice(ROOT.length + 1);
    if (rel.startsWith('test/')) continue;
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (/(?:^|[\s'"`(=>:])\/tmp(?:\/|\b)/.test(line)) bad.push(`${rel}:${i + 1}: names a fixed path under /tmp, which another person or an earlier run may hold: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.equal(bad.length, 0, `${bad.join('\n')}\nUse d=$(mktemp -d) and "$d" for a throwaway copy, or a folder beside the clone (../my-atelier) for one the reader keeps.`);
});

check('One version number: package.json, package-lock.json, PROGRAM_VERSION of src/core/version.mjs, clientInfo of ui/studio/src/rpc.js, the program as built and the first entry of both changelogs once it is released', () => {
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  assert.ok(/^\d+\.\d+\.\d+$/.test(version), `package.json: version "${version}" is not three numbers`);
  const places = [];
  const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8'));
  places.push(['package-lock.json "version"', lock.version], ['package-lock.json packages[""].version', lock.packages && lock.packages[''] && lock.packages[''].version]);
  const read = (rel, re) => { const m = re.exec(readFileSync(join(ROOT, rel), 'utf8')); return m ? m[1] : null; };
  places.push(['src/core/version.mjs PROGRAM_VERSION', read('src/core/version.mjs', /^export const PROGRAM_VERSION = '([^']+)';$/m)]);
  // The page takes its client version from package.json at build time (ui/studio/build.mjs): the built page says it.
  places.push(['data/studio.html STUDIO_VERSION (clientInfo of ui/studio/src/rpc.js)', read('data/studio.html', /^const STUDIO_VERSION = "([^"]+)";$/m)]);
  // A changelog says the version only in a dated entry: an entry not yet released has no number (Keep a
  // Changelog), and the check of the headings below holds its dated entries to the version of package.json.
  for (const rel of Object.keys(CHANGELOG_FORMS)) {
    const first = changelogEntries(rel)[0];
    if (first && first.dated) places.push([`${rel}, first entry`, first.label]);
  }
  const built = spawnSync(process.execPath, [BASE_BIN, 'version', '--json'], { encoding: 'utf8' });
  let builtVersion = null;
  try { builtVersion = JSON.parse(built.stdout).result.program; } catch { /* told below, as a place that says nothing */ }
  places.push(['dist/base.mjs version --json, member result.program', builtVersion]);
  const wrong = places.filter(([, v]) => v !== version).map(([where, v]) => `${where} says ${v === null || v === undefined ? 'nothing test/verify-docs.mjs can read' : v}`);
  assert.equal(wrong.length, 0, `package.json says ${version}, and:\n${wrong.join('\n')}\nWrite ${version} in each place (RELEASING.md, step 1), then run npm run build.`);
});

check('The two catalogs, their generated pages and the two indexes are present, and each catalog has its French table entry for entry', () => {
  for (const rel of ['docs/mechanisms.html', 'docs/simulations.html', 'docs/mechanisms.md', 'docs/simulations.md', 'docs/cli-reference.md', 'examples/README.md', 'contrib/README.md']) {
    assert.ok(existsSync(join(ROOT, rel)), `${rel} is missing: run npm run build:catalogs for a generated page, or restore the file`);
  }
  const cat = JSON.parse(readFileSync(join(ROOT, 'docs/mechanisms.json'), 'utf8'));
  const catFr = JSON.parse(readFileSync(join(ROOT, 'docs/mechanisms.fr.json'), 'utf8'));
  assert.ok(cat.primitives.length > 0 && cat.pillars.length > 0 && cat.mechanisms.length > 0, 'docs/mechanisms.json: primitives, pillars or mechanisms is empty');
  const missingFr = cat.mechanisms.map((m) => m.id).filter((id) => !catFr.mechanisms || !catFr.mechanisms[id]);
  assert.deepEqual(missingFr, [], `docs/mechanisms.fr.json has no French text for these mechanisms of docs/mechanisms.json: ${missingFr.join(', ')}`);
  const sims = JSON.parse(readFileSync(join(ROOT, 'simulations/catalog.json'), 'utf8'));
  const simsFr = JSON.parse(readFileSync(join(ROOT, 'simulations/catalog.fr.json'), 'utf8'));
  assert.ok(sims.personas.length > 0 && sims.simulations.length > 0, 'simulations/catalog.json: personas or simulations is empty');
  const missingSimFr = sims.simulations.map((x) => x.id).filter((id) => !simsFr.simulations || !simsFr.simulations[id]);
  assert.deepEqual(missingSimFr, [], `simulations/catalog.fr.json has no French text for these simulations of simulations/catalog.json: ${missingSimFr.join(', ')}`);
});

check('docs/mechanisms.html renders no empty section: every key its page reads is a non-empty text on every mechanism, with its French text and that of every simulation', () => {
  const html = readFileSync(join(ROOT, 'docs/mechanisms.html'), 'utf8');
  const dataMatch = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(dataMatch, 'docs/mechanisms.html: no embedded data block (run npm run build:catalogs)');
  const data = JSON.parse(dataMatch[1]);
  // The keys the client reads as m.<key> are taken from its source. The page script also holds the Markdown
  // reader of Studio, where `m` is a match of a regular expression, not a mechanism.
  const pageScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
  const scripts = readFileSync(join(ROOT, 'scripts/portal-client.js'), 'utf8');
  assert.ok(pageScripts.includes(scripts), 'docs/mechanisms.html does not hold scripts/portal-client.js as it is: run npm run build:catalogs');
  assert.ok(Array.isArray(data.sections) && data.sections.length > 0, 'docs/mechanisms.html: the page lists no text section (data.sections)');
  assert.ok(scripts.includes('DATA.sections'), 'docs/mechanisms.html: the render script does not draw data.sections');
  // Keys read through the section list, plus every key the render script reads directly as m.<key>.
  const keys = new Set(data.sections.map((s) => s.key));
  for (const m of scripts.matchAll(/\bm\.([A-Za-z_]\w*)/g)) keys.add(m[1]);
  const empty = [];
  for (const mech of data.mechanisms) {
    for (const key of keys) {
      const v = mech[key];
      const ok = (typeof v === 'string' && v.trim() !== '') || (Array.isArray(v) && v.length > 0);
      if (!ok) empty.push(`${mech.id || '?'}: "${key}" is read by the page and is missing or empty`);
    }
  }
  const catalog = JSON.parse(readFileSync(join(ROOT, 'docs/mechanisms.json'), 'utf8')).mechanisms.length;
  const simulations = JSON.parse(readFileSync(join(ROOT, 'simulations/catalog.json'), 'utf8')).simulations.length;
  assert.equal(data.mechanisms.length, catalog, `docs/mechanisms.html holds ${data.mechanisms.length} mechanisms, docs/mechanisms.json ${catalog}: run npm run build:catalogs`);
  assert.equal(empty.length, 0, `docs/mechanisms.html would render empty sections:\n${empty.join('\n')}`);
  assert.ok(data.fr && data.fr.mechanisms && Object.keys(data.fr.mechanisms).length === catalog, `docs/mechanisms.html: DATA.fr does not hold the French text of the ${catalog} mechanisms (run npm run build:catalogs)`);
  assert.ok(data.fr.simulations && Object.keys(data.fr.simulations).length === simulations, `docs/mechanisms.html: DATA.fr does not hold the French text of the ${simulations} simulations (run npm run build:catalogs)`);
  assert.ok(!scripts.includes(' · EN)'), 'docs/mechanisms.html: stale "· EN)" marker left in French UI strings');
});

check('docs/mechanisms.md mirrors docs/mechanisms.json, entry by entry', () => {
  const cat = JSON.parse(readFileSync(join(ROOT, 'docs/mechanisms.json'), 'utf8'));
  const md = readFileSync(join(ROOT, 'docs/mechanisms.md'), 'utf8');
  const parts = [
    (m) => `### ${m.name}`,
    (m) => `*${m.tagline}*`,
    (m) => `**What it is.** ${m.what}`,
    (m) => `**Why it matters.** ${m.why}`,
    (m) => `**Real-world ask.** "${m.user_says}"`,
    (m) => `**What BASE does.** ${m.base_does}`,
    (m) => `**Guarantee.** ${m.guarantee}`,
    (m) => `**Honest limit.** ${m.limit}`,
    (m) => `**Example (${m.example_title}):**`,
    (m) => '```text\n' + m.example_code + '\n```',
  ];
  const drift = [];
  for (const m of cat.mechanisms) {
    for (const part of parts) {
      const text = part(m);
      if (!md.includes(text)) drift.push(`${m.id}: docs/mechanisms.md lacks ${JSON.stringify(text.slice(0, 90))}`);
    }
  }
  // The primitives and the pillars are rendered by the page too; their names and summaries are mirrored.
  for (const p of cat.primitives) {
    const [n, name] = p.name.split(/\. (.*)/s);
    const text = `${n}. **${name}**: ${p.summary}`;
    if (!md.includes(text)) drift.push(`primitive ${p.id}: docs/mechanisms.md lacks ${JSON.stringify(text.slice(0, 90))}`);
  }
  for (const p of cat.pillars) {
    const text = `## Pillar ${p.order}: ${p.name}\n\n${p.summary}\n`;
    if (!md.includes(text)) drift.push(`pillar ${p.id}: docs/mechanisms.md lacks ${JSON.stringify(text.slice(0, 90))}`);
  }
  // An excerpt said to be present in the English kernels is in each of them, word for word: the catalog once quoted a
  // sentence that one kernel wrote otherwise, and nothing said so.
  const kernels = ['kernel.en.md', 'kernel.pages.en.md'].map((f) => [f, readFileSync(join(ROOT, 'data', f), 'utf8').replace(/\s+/g, ' ')]);
  for (const m of cat.mechanisms) {
    const at = m.example_code.indexOf('# Excerpt present in the English kernels:');
    if (at === -1) continue;
    const quoted = /"([^"]+)"/.exec(m.example_code.slice(at).split('\n').slice(1).map((l) => l.replace(/^#\s?/, '')).join(' '));
    if (!quoted) { drift.push(`${m.id}: an excerpt of the English kernels quotes nothing`); continue; }
    const excerpt = quoted[1].replace(/\s+/g, ' ').trim();
    for (const [f, text] of kernels) if (!text.includes(excerpt)) drift.push(`${m.id}: the excerpt said to be in the English kernels is not in data/${f}: ${JSON.stringify(excerpt)}`);
  }
  // The HTML page says, as the Markdown does, that its examples are abridged and what `base` stands for.
  const html = readFileSync(join(ROOT, 'docs/mechanisms.html'), 'utf8');
  for (const sentence of ['The examples use an illustrative hut folder, and their outputs are abridged', '`base` stands for `node dist/base.mjs` run from a clone of the repository']) {
    if (!md.includes(sentence)) drift.push(`docs/mechanisms.md lacks ${JSON.stringify(sentence)}`);
    if (!html.includes(sentence.replace(/`([^`]+)`/g, '<code>$1</code>'))) drift.push(`docs/mechanisms.html lacks ${JSON.stringify(sentence)}`);
  }
  assert.equal(drift.length, 0, drift.join('\n'));
});

check('Public docs cite no form that the program refuses (a grant that allow refuses, change --from without a reference) and promise no human confirmation that the witness cannot prove, no write that only the assistant can withhold, and no offline program', () => {
  const forms = [
    [/change --from\s+(?!disk\b|dir:|rev:|facts:|<)\S/, '`change --from` takes a reference: disk, dir:<folder>, rev:<revision> or facts:<file> (`--from HEAD` is R01 form)'],
    [/\b2PC\b/, 'a write is previewed and then confirmed with its witness; "2PC" is jargon that promises more'],
    [/human (?:2PC )?confirmation|certify that a human reviewed|before a human approves/i, 'a witness proves that the change shown is the change written, never that a person confirmed it (docs/limits.md)'],
    [/\ballow\s+\\?"(?:[^"\n]*\((?:attest|unknown)\)|\*\\?"|\*\s*\((?:local|external)\)|[^"\n]*\.\*[\s"(])/, 'a grant takes the level none, read, local or external, never attest or unknown, and `*` takes none or read, with no trailing `.*` (R06 invalid grant)'],
    [/Nothing in your folder will be modified|Rien ne sera modifié dans votre dossier/, 'BASE cannot promise what an assistant does: say that the page asks the assistant (START-HERE, README)'],
    [/\boffline, deterministic\b|hors ligne et déterministe|zero unsolicited network/i, '`packages --behind` and a `fetch` edit run git on a network (docs/trust.md, way 3): the program is local, not offline'],
    [/ce qu'un aperçu a imprimé, pas que/, 'French writing rules: no "X, pas Y"; say what the witness proves, then what it does not'],
    [/zero heuristic ranking|tiny and Boolean/i, '`find` orders its rows by the finder it ships, words-1, with the near rule and the common words (specs/program.md 2.8): only `find --exact` is Boolean'],
  ];
  const hits = [];
  for (const file of [...ALL_REPO_MD, join(ROOT, 'docs/mechanisms.json'), join(ROOT, 'simulations/catalog.json')]) {
    const rel = file.slice(ROOT.length + 1);
    if (isChangelog(rel)) continue;
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const [re, why] of forms) if (re.test(line)) hits.push(`${rel}:${i + 1}: ${why}: ${line.trim().slice(0, 100)}`);
    });
  }
  assert.equal(hits.length, 0, hits.join('\n'));
});

// The pages a reader is given: the root pages, docs/, docs/fr/ and the press kit. Each names only words the program
// has (test/lib/doc-words.mjs); the archive and the two changelogs tell what earlier editions had.
const WORD_PAGES = [
  ...readdirSync(ROOT).filter((f) => /^(?:README|START-HERE|SECURITY|ARCHITECTURE|MANIFESTO)[\w.-]*\.md$/.test(f)),
  ...['docs', 'docs/fr'].flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith('.md')).map((f) => `${d}/${f}`)),
  'docs/public/press.md',
  'docs/public/presse.md',
];

check('Every page names only words the program has: each call of base and each --option is an operation of data/operations.tsv or an option of data/options.tsv (or of the other program the code calls, or of a script its line names), each data/<file> it cites exists, and no word retired before 2.0 stands outside the archive and the changelogs', () => {
  const words = programWords(ROOT);
  const faults = WORD_PAGES.flatMap((rel) => pageWordFaults(words, readFileSync(join(ROOT, rel), 'utf8')).map((f) => `${rel}:${f.line}: ${f.word}: ${f.why}`));
  assert.equal(faults.length, 0, `${faults.length} words that the program does not have: say what this version does (specs/program.md, data/operations.tsv, data/options.tsv)\n${faults.join('\n')}`);
});

// The pages a reader is given anywhere in the repository, the specification and the four catalogs the portal is built
// from print calls of base and cite refusals, codes, pages of the guide and versions: each call is one the program
// reads as written, and each citation stands in its register (test/lib/doc-calls.mjs). A changelog speaks of this
// release in its first section, where Removed names the words of earlier ones; the kernels of 1.x kept under data/ are
// the texts an earlier release wrote, which `start` recognises; docs/reviews/ holds notes on translations.
const CALL_PAGES = [...ALL_REPO_MD.map((/** @type {string} */ f) => f.slice(ROOT.length + 1).split(sep).join('/')), 'specs/format.md', 'specs/program.md'].filter(
  (rel) => !/^(?:test|docs\/reviews)\//.test(rel) && !/^data\/kernel\.[\w.]*pre-2\.0\./.test(rel)
);
const CALL_CATALOGS = ['docs/mechanisms.json', 'docs/mechanisms.fr.json', 'simulations/catalog.json', 'simulations/catalog.fr.json'];

/** The first section of a changelog, the release it is about, without its section Removed; the other lines empty. @param {string} text */
function currentSection(text) {
  const lines = text.split('\n');
  const first = lines.findIndex((l) => l.startsWith('## '));
  const next = lines.findIndex((l, i) => i > first && l.startsWith('## '));
  let removed = false;
  return lines
    .map((l, i) => {
      if (l.startsWith('### ')) removed = /^### (?:Removed|Retiré)$/.test(l);
      return i > first && (next < 0 || i < next) && !removed ? l : '';
    })
    .join('\n');
}

/** The example folders, each a folder of examples/ that holds an AGENTS.md, or one of a group of them (examples/packs/). */
function exampleFolders() {
  const holds = (/** @type {string} */ rel) => existsSync(join(ROOT, rel, 'AGENTS.md'));
  return readdirSync(join(ROOT, 'examples'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => (holds(`examples/${d.name}`) ? [`examples/${d.name}`] : readdirSync(join(ROOT, 'examples', d.name)).map((e) => `examples/${d.name}/${e}`).filter(holds)));
}

/** Each text of a catalog, by its path in the JSON. @param {any} value @param {string} [path] @returns {[string, string][]} */
function catalogTexts(value, path = '') {
  if (typeof value === 'string') return [[path, value]];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([k, v]) => catalogTexts(v, `${path}.${k}`));
}

check('Every call of base that a page, the specification or a catalog prints is read by the program as written (readCommandLine of src/cli.mjs: its words, the forms of their values, and for at the kinds its options take), and every refusal, finding code, range of codes, page of the guide and version of Unicode it cites stands in its register', () => {
  const work = mkdtempSync(join(tmpdir(), 'base-docs-calls-'));
  try {
    writeHut(ROOT, join(work, 'hut'));
    const examples = exampleFolders();
    assert.ok(examples.length >= 5, `the examples whose addresses the pages call: ${examples.join(', ')}`);
    const folders = new Map([['the hut of the specification', kindsOf(join(work, 'hut'))], ...examples.map((e) => /** @type {[string, any]} */ ([e, kindsOf(join(ROOT, e))]))]);
    const registers = docRegisters(ROOT);
    const faultsOf = (/** @type {string} */ where, /** @type {string} */ text) => [
      ...callsOf(text).flatMap((c) => callFaults(c, folders)),
      ...registerFaults(text, registers),
    ].map((f) => `${where}:${f.line}: ${f.word}: ${f.why}`);
    const faults = [
      ...CALL_PAGES.flatMap((rel) => faultsOf(rel, (isChangelog(rel) ? currentSection : (/** @type {string} */ t) => t)(readFileSync(join(ROOT, rel), 'utf8')))),
      ...CALL_CATALOGS.flatMap((rel) => catalogTexts(JSON.parse(readFileSync(join(ROOT, rel), 'utf8'))).flatMap(([path, text]) => faultsOf(`${rel} ${path}`, text))),
    ];
    assert.equal(faults.length, 0, `${faults.length} calls the program refuses or citations its registers do not hold: write what this version reads (specs/program.md 2.4, 2.7, 3.1)\n${faults.join('\n')}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// `test --play` copies the folder so that file writes land in the copies; the scripts it runs keep the user's rights
// and network (specs/program.md, `test --play`: "not an OS process or network container"). A page that calls
// these copies a sandbox promises a confinement the program does not give.
check('No page or catalog calls the copies of test --play a sandbox: a sentence about --play or the Run Store says "sandbox" only to say it is none', () => {
  const aboutPlay = /--play|\brun[- ]store\b|magasin d['’]exécutions/i;
  const sandboxWord = /\bsandbox(?:ed|es|ing)?\b|cloisonn|bac à sable/i;
  const negated = /\bnot an? (?:OS |system )?(?:process(?: or |\/)network )?(?:process )?(?:sandbox|container)|\bnot OS-sandboxed\b|\bno (?:OS|system) sandbox|\b(?:pas|ni|aucun) (?:un )?bac à sable|\bsans bac à sable|\bpas confinés? dans un bac à sable|n['’]est (?:ni )?(?:pas )?(?:un )?(?:bac à sable|conteneur)/i;
  const hits = [];
  const judge = (where, unit) => {
    const text = unit.replace(/`[^`\n]*`/g, ' ');
    if (aboutPlay.test(unit) && sandboxWord.test(text) && !negated.test(text)) hits.push(`${where}: ${unit.trim().slice(0, 140)}`);
  };
  for (const file of ALL_REPO_MD) {
    const rel = file.slice(ROOT.length + 1);
    if (isChangelog(rel)) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      for (const sentence of line.split(/(?<=[.;!?])\s+/)) judge(`${rel}:${i + 1}`, sentence);
    });
  }
  // In a catalog, every text of the entry of the Run Store speaks of the copies of --play.
  for (const rel of ['docs/mechanisms.json', 'docs/mechanisms.fr.json', 'simulations/catalog.json', 'simulations/catalog.fr.json']) {
    const walk = (value, path, inRunStore) => {
      if (typeof value === 'string') {
        if (!/\.(?:id|mechanisms\[\d+\])$/.test(path)) for (const sentence of value.split(/(?<=[.;!?])\s+/)) judge(`${rel} ${path}`, inRunStore ? `--play ${sentence}` : sentence);
      } else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`, inRunStore));
      else if (value && typeof value === 'object') {
        const runStore = inRunStore || value.id === 'sandboxed-evaluation-run-store';
        for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`, runStore || k === 'sandboxed-evaluation-run-store');
      }
    };
    walk(JSON.parse(readFileSync(join(ROOT, rel), 'utf8')), '', false);
  }
  assert.equal(hits.length, 0, `say what --play does instead: its copies take the file writes of a trial, and the scripts keep your rights and network (docs/limits.md). Run npm run test:docs after the change.\n${hits.join('\n')}`);
});

// No harness runs the calls on the examples: a mark set empty names none (data/harnesses.tsv), so that the remark on
// the harness file of the session that runs this script never reaches a count of remarks.
const NO_HARNESS_ENV = { ...process.env, ...Object.fromEntries(harnessRows().flatMap((r) => r.marks).map((m) => [m, ''])) };

check('Example examples/dupont-quotes passes check (0 errors, 0 remarks), VAT lookup, a call not shown refused (R06), and the run of the demo tool with the witness of its print, whose output is its gives cell and the line the demo pages quote', () => {
  const c = spawnSync(process.execPath, [BASE_BIN, '-C', join(ROOT, 'examples/dupont-quotes'), 'check'], { encoding: 'utf8', env: NO_HARNESS_ENV });
  assert.equal(c.status, 0, c.stdout + c.stderr);
  assert.ok(c.stdout.includes('remarks: 0'), c.stdout);

  const vat = spawnSync(process.execPath, [BASE_BIN, '-C', join(ROOT, 'examples/dupont-quotes'), 'at', 'vat.md#swiss-vat-rates[standard]'], { encoding: 'utf8' });
  assert.equal(vat.status, 0, vat.stdout + vat.stderr);
  assert.ok(vat.stdout.includes('8.1%'), `base at vat.md#swiss-vat-rates[standard] does not print the standard rate 8.1%: ${vat.stdout}`);

  // An external tool that is not idempotent runs on the command line with the witness of the call that was shown.
  const call = ['run', 'dispatch#tool-send-quote', 'recipient=billing@dupont.example', 'quote_id=Q-2026-041'];
  const denied = spawnSync(process.execPath, [BASE_BIN, '-C', join(ROOT, 'examples/dupont-quotes'), ...call], { encoding: 'utf8' });
  const witness = new RegExp(`^witness: (r3:[0-9a-f]{${WITNESS_DIGITS}})$`, 'm').exec(denied.stdout)?.[1];
  assert.ok(witness, `the refused call prints no witness: ${denied.stdout}`);
  assert.equal(denied.status, 2, `base run dispatch#tool-send-quote without its effect allowed exits ${denied.status}, not 2: ${denied.stdout}${denied.stderr}`);
  assert.ok((denied.stdout + denied.stderr).includes('R06'), `base run dispatch#tool-send-quote without its effect allowed is not refused with R06: ${denied.stdout}${denied.stderr}`);

  const allowed = spawnSync(process.execPath, [BASE_BIN, '-C', join(ROOT, 'examples/dupont-quotes'), ...call, '--expect', witness], { encoding: 'utf8' });
  assert.equal(allowed.status, 0, allowed.stdout + allowed.stderr);
  // `base test` never runs a tool with an `Effect:` line, so the `gives` cell of the example row is held here: the
  // output of the authorized call, read by the rule `test` applies to a cell, is that cell, byte for byte.
  const skill = readFileSync(join(ROOT, 'examples/dupont-quotes/dispatch/SKILL.md'), 'utf8').split('\n');
  const rows = skill.filter((l) => l.startsWith('| billing@dupont.example | Q-2026-041 |'));
  assert.equal(rows.length, 1, 'dispatch/SKILL.md has one example row for billing@dupont.example and Q-2026-041');
  const gives = rows[0].split('|').slice(1, -1).map((c) => c.trim()).pop();
  const allowedJson = spawnSync(process.execPath, [BASE_BIN, '-C', join(ROOT, 'examples/dupont-quotes'), ...call, '--expect', witness, '--json'], { encoding: 'utf8' });
  const output = JSON.parse(allowedJson.stdout).result.output;
  assert.equal(cellForm(Buffer.from(output, 'utf8')), gives, 'the output of send-quote.mjs is the gives cell of its example row');
  assert.ok(allowed.stdout.split('\n').includes('output: ' + gives + '\\n'), `the text form prints the gives cell: ${gives}`);
  // The two demo pages quote the refusal and the output line as the program prints them: a message or a script
  // changed without them would leave a page that promises other bytes.
  const refusedLine = (denied.stdout + denied.stderr).split('\n').find((l) => l.startsWith('refused: R06 call not shown: '));
  const outputLine = allowed.stdout.split('\n').find((l) => l.startsWith('output: '));
  assert.ok(refusedLine && outputLine, 'the demo calls print a refusal line and an output line');
  for (const page of ['docs/demo-60-seconds.md', 'docs/fr/demo-60-secondes.md']) {
    const lines = readFileSync(join(ROOT, page), 'utf8').split('\n');
    assert.ok(lines.includes(refusedLine), `${page} quotes the refusal R06 as the program prints it: ${refusedLine}`);
    assert.ok(lines.includes(outputLine), `${page} quotes the output line as the program prints it: ${outputLine}`);
  }
  kernelHeldBy('examples/dupont-quotes/AGENTS.md', 'kernel.en.md');
});

check('Example C1 of specs/program.md and the report of the hut printed under "Deterministic report" are what check and check --json print in the hut of the suite today', () => {
  // Both are copies of program output written by hand into the specification, and no extraction rewrites them: a
  // message, a remark or a notice that changes without them fails here, with the line that differs.
  const spec = readFileSync(join(ROOT, 'specs/program.md'), 'utf8');
  const atC1 = spec.indexOf('*Example C1.* `base check` in the hut exits 0:');
  assert.ok(atC1 !== -1, 'specs/program.md: no Example C1');
  const c1 = /^[^\n]*\n\n```\n([\s\S]*?)```\n/.exec(spec.slice(atC1));
  assert.ok(c1, 'specs/program.md: Example C1 has no block right after its line');
  const atReport = spec.indexOf('**Deterministic report (`check --json`).**');
  assert.ok(atReport !== -1, 'specs/program.md: no paragraph "Deterministic report"');
  const rep = /^[^\n]*\n\n```json\n([^\n]*)\n```\n\nThat is the report of the hut \(Example C1\)\./.exec(spec.slice(atReport));
  assert.ok(rep, 'specs/program.md: the paragraph "Deterministic report" has no one-line JSON block followed by "That is the report of the hut (Example C1)."');
  const lineOf = (offset) => spec.slice(0, offset).split('\n').length;
  const work = mkdtempSync(join(tmpdir(), 'base20-doc-c1-'));
  try {
    // The hut is the vector `text:3` of the suite [format 3.7, A second worked example], written out file by file.
    const hut = join(work, 'hut');
    const vector = gunzipSync(readFileSync(join(ROOT, 'suite/vectors.jsonl.gz'))).toString('utf8').split('\n')
      .filter((l) => l.includes('"text:3"')).map((l) => JSON.parse(l)).find((v) => v.id === 'text:3');
    assert.ok(vector, 'suite/vectors.jsonl.gz holds no vector text:3');
    for (const [p, b64] of Object.entries(vector.files)) {
      mkdirSync(dirname(join(hut, p)), { recursive: true });
      writeFileSync(join(hut, p), Buffer.from(b64, 'base64'));
    }
    const live = spawnSync(process.execPath, [BASE_BIN, '-C', hut, 'check'], { encoding: 'utf8', env: NO_HARNESS_ENV });
    assert.equal(live.status, 0, `check in the hut exits ${live.status}: ${live.stderr}`);
    if (live.stdout !== c1[1]) {
      const a = c1[1].split('\n');
      const b = live.stdout.split('\n');
      let k = 0;
      while (k < a.length && k < b.length && a[k] === b[k]) k++;
      const at = lineOf(atC1) + 3 + k;
      assert.fail(`Example C1 differs at line ${at} of specs/program.md:\n  spec: ${(a[k] || '').slice(0, 160)}\n  live: ${(b[k] || '').slice(0, 160)}`);
    }
    // The report is the answer of `check --json`, written by the caller where it wants it: each member the printed
    // report holds is that member of the answer (the summary as an object of its columns), and the state and digest
    // are those of its envelope.
    const out = join(work, 'check.json');
    const r = spawnSync(process.execPath, [BASE_BIN, '-C', hut, '--json', 'check'], { encoding: 'utf8', env: NO_HARNESS_ENV });
    assert.equal(r.status, 0, `check --json in the hut exits ${r.status}: ${r.stderr}`);
    writeFileSync(out, r.stdout);
    const answer = JSON.parse(readFileSync(out, 'utf8'));
    const printed = JSON.parse(rep[1]);
    const asAnswered = {
      state: answer.state,
      digest: answer.digest,
      summary: answer.result.summary[0],
      ...Object.fromEntries(['tree_hash', 'semantic_tree_hash', 'errors', 'notices', 'findings', 'due', 'remarks'].map((k) => [k, answer.result[k]])),
    };
    const at = lineOf(atReport) + 3;
    for (const [member, value] of Object.entries(asAnswered)) {
      assert.deepEqual(printed[member], value, `the report at line ${at} of specs/program.md differs from check --json in its member ${member}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// `check` cannot see a kernel that lost a sentence: the head text of an example's root face is compared here, byte for
// byte, with the data file it was written from (`kernel.en.md` for Dupont, the pages variant `kernel.pages.en.md` for
// the hut and the packs, whose head line declares `Views:`), in the form `base start` writes: the title, the head
// line, one empty line, then the kernel (CONCEPTION 5, item 1). An example is the folder `start` writes, and `start`
// writes no harness file: a copy gets one from `base connect` (5, item 5), so no example holds a `CLAUDE.md`.
function kernelHeldBy(example, file) {
  assert.ok(!existsSync(join(ROOT, dirname(example), 'CLAUDE.md')), `${dirname(example)}/CLAUDE.md: an example holds no harness file, which start does not write`);
  const [title, head, blank, ...rest] = readFileSync(join(ROOT, example), 'utf8').replace(/\r\n/g, '\n').split('\n');
  assert.ok(/^# \S/.test(title) && /^BASE: 2\.0\./.test(head) && blank === '', `${example}: the face does not open with its title, its BASE: line and one empty line`);
  assert.equal(/\bViews:/.test(head), file.startsWith('kernel.pages.'), `${example}: its head line and the kernel variant data/${file} disagree on the view`);
  const kernel = readFileSync(join(ROOT, 'data', file), 'utf8');
  assert.ok(rest.join('\n').startsWith(kernel), `${example}: the head text is not data/${file} byte for byte`);
}

/**
 * A copy of an example outside the repository, agreed as a person agrees it (`change`, then the `keep` call its print
 * gives), and an allowance file, outside every root, that holds the line `base allow` writes for each tool named.
 * @param {string} example @param {string[]} tools
 */
function agreedCopy(example, tools) {
  const dir = join(mkdtempSync(join(tmpdir(), 'base20-doc-agreed-')), 'folder');
  cpSync(join(ROOT, example), dir, { recursive: true });
  const shown = spawnSync(process.execPath, [BASE_BIN, '-C', dir, 'change'], { encoding: 'utf8', env: NO_HARNESS_ENV });
  const keep = /Yes: base (keep v3:[0-9a-f]+[^;\n]*)/.exec(shown.stdout);
  assert.ok(keep, `${example}: the print of change gives no keep call: ${shown.stdout}${shown.stderr}`);
  const kept = spawnSync(process.execPath, [BASE_BIN, '-C', dir, ...keep[1].trim().split(' ')], { encoding: 'utf8', env: NO_HARNESS_ENV });
  assert.equal(kept.status, 0, `${example}: base ${keep[1]}: ${kept.stdout}${kept.stderr}`);
  const allowances = join(mkdtempSync(join(tmpdir(), 'base20-doc-allow-')), 'allowances.jsonl');
  for (const tool of tools) {
    const digest = JSON.parse(spawnSync(process.execPath, [BASE_BIN, '-C', dir, '--json', 'allow', tool, '--allowances', allowances], { encoding: 'utf8', env: NO_HARNESS_ENV }).stdout).result.digest;
    const written = spawnSync(process.execPath, [BASE_BIN, '-C', dir, 'allow', tool, '--expect', digest, '--allowances', allowances], { encoding: 'utf8', env: NO_HARNESS_ENV });
    assert.equal(written.status, 0, `${example}: base allow ${tool} --expect: ${written.stdout}${written.stderr}`);
  }
  return { dir, allowances };
}

check('AGENTS.md quotes the two-turn demo as docs/demo-60-seconds.md plays it, and names the surfaces among the groups of npm test', () => {
  const agents = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8');
  const demo = readFileSync(join(ROOT, 'docs/demo-60-seconds.md'), 'utf8').split('\n').map((l) => l.trim());
  const line = agents.split('\n').find((l) => l.includes('two-turn Dupont SA demo'));
  assert.ok(line, 'AGENTS.md: no line for the two-turn Dupont SA demo');
  const calls = [...line.matchAll(/`(node dist\/base\.mjs [^`]+)`/g)].map((m) => m[1]);
  assert.ok(calls.length > 0, 'AGENTS.md: the line of the two-turn demo quotes no call');
  const missing = calls.filter((c) => !demo.includes(c));
  assert.equal(missing.length, 0, `AGENTS.md quotes calls that docs/demo-60-seconds.md does not play: ${missing.join(' | ')}`);
  const testLine = agents.split('\n').find((l) => l.includes('`npm test`'));
  assert.ok(testLine && /\bsurfaces\b/.test(testLine), 'AGENTS.md: the line of npm test does not name the surfaces suite, which test/test-all.mjs runs');
});

// The lists of the browser suite, loaded once. They import no browser: the journeys are plain objects.
const E2E = await (async () => {
  try {
    const { JOURNEYS, SURFACES } = await import('./e2e/journeys/index.mjs');
    const { WIDTHS, THEMES, LANGS } = await import('./e2e/states.mjs');
    return { JOURNEYS, SURFACES, WIDTHS, THEMES, LANGS };
  } catch (error) {
    return { error };
  }
})();

check('Every count of docs/evidence.md and docs/fr/preuves.md is the one the sources give (suite, test files, journeys of the browser suite, CI matrix), no other number stands in the two pages outside the private measurements, and the claim line and the data-el count of the specification are the live ones', () => {
  const enFmt = (n) => n.toLocaleString('en-US');
  const frFmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

  const manifestLines = readFileSync(join(ROOT, 'suite/MANIFEST'), 'utf8').trimEnd().split('\n');
  const manifestFiles = manifestLines.filter((l) => /^[0-9a-f]{64} {2}\d+ {2}\S+$/.test(l)).length;
  const mCounts = new Map(
    manifestLines
      .map((l) => /^([a-z ]+) (0|[1-9][0-9]*)$/.exec(l))
      .filter(Boolean)
      .map((m) => [m[1], Number(m[2])])
  );
  // suite/codes.tsv of 2.0: a line `#` that says what it is, the names of its columns, then one row per code; a row
  // with a value under `withdrawn-in` is a withdrawn code, which no vector raises.
  const codeRows = readFileSync(join(ROOT, 'suite/codes.tsv'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const codeColumns = String(codeRows.shift()).split('\t');
  const withdrawnAt = codeColumns.indexOf('withdrawn-in');
  assert.ok(codeColumns[0] === 'code' && withdrawnAt !== -1, `suite/codes.tsv: the columns are ${codeColumns.join(', ')}; code first and withdrawn-in are expected`);
  const codes = codeRows.map((l) => l.split('\t')).filter((c) => (c[withdrawnAt] ?? '') === '').map((c) => c[0]);
  const namesLines = readFileSync(join(ROOT, 'suite/names.tsv'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const namesCount = namesLines.length - 1; // exclude header row (`raw\texpected`)
  assert.equal(namesCount, mCounts.get('cases of a name'), 'names.tsv data row count !== suite/MANIFEST');

  const rawVectors = existsSync(join(ROOT, 'suite/vectors.jsonl'))
    ? readFileSync(join(ROOT, 'suite/vectors.jsonl'), 'utf8')
    : gunzipSync(readFileSync(join(ROOT, 'suite/vectors.jsonl.gz'))).toString('utf8');
  let totalVec = 0, pageVec = 0, openVec = 0, blindFacts = 0, blindDelivery = 0, blindPages = 0;
  const raisedCodes = new Set();
  const findingCodeRe = /\["finding","([EN]\d{3})"/g;
  for (const line of rawVectors.split('\n')) {
    if (!line) continue;
    const v = JSON.parse(line);
    totalVec++;
    if ('readings' in v) openVec++;
    if (Array.isArray(v.blind) && v.blind.length > 0) blindFacts++;
    if (Array.isArray(v.blind_delivery) && v.blind_delivery.length > 0) blindDelivery++;
    if ('pages' in v) {
      pageVec++;
      if (Array.isArray(v.pages_blind) && v.pages_blind.length > 0) blindPages++;
    }
    if (typeof v.facts === 'string') {
      for (const m of v.facts.matchAll(findingCodeRe)) raisedCodes.add(m[1]);
    }
  }
  const provFacts = totalVec - blindFacts;
  const provPages = pageVec - blindPages;
  assert.equal(totalVec, mCounts.get('vectors'), 'vectors.jsonl count !== suite/MANIFEST');
  assert.equal(pageVec, mCounts.get('page vectors'), 'page vectors count !== suite/MANIFEST');
  assert.equal(openVec, mCounts.get('open vectors'), 'open vectors count !== suite/MANIFEST');
  // E116 is raised for an entry whose bytes could not be read, or a text above the limit of a reader (600 MB): neither
  // fits a pure-data line of vectors.jsonl, so E116 is exercised by disk test suites (`format-reading.mjs`).
  const NO_VECTOR_YET = new Set(['E116']);
  // N420 is raised by a program's own list of conflicted-copy suffixes, which the suite does not hold (format 3.1, A
  // conflicted copy): no vector of suite/ raises it, by design, and test/cases/conflict-copies.mjs holds its cases.
  const BY_A_PROGRAM_LIST = new Set(['N420']);
  assert.deepEqual([...BY_A_PROGRAM_LIST].filter((c) => raisedCodes.has(c)), [], 'a code of BY_A_PROGRAM_LIST in test/verify-docs.mjs is raised by a vector of suite/: the suite holds no list of conflicted copies');
  const unraised = codes.filter((c) => !raisedCodes.has(c) && !NO_VECTOR_YET.has(c) && !BY_A_PROGRAM_LIST.has(c));
  assert.deepEqual([...NO_VECTOR_YET].filter((c) => raisedCodes.has(c)), [], 'a code of NO_VECTOR_YET in test/verify-docs.mjs is raised by a vector now: take it out of the list');
  assert.deepEqual(unraised, [], `suite/codes.tsv codes never raised in vectors.jsonl: ${unraised.join(', ')}`);

  // A count read from a source by its form. A form that the file no longer uses counts nothing, and says so here.
  const countIn = (rel, re, what, text = readFileSync(join(ROOT, rel), 'utf8')) => {
    const n = (text.match(re) || []).length;
    assert.ok(n > 0, `${rel} holds no ${what} written as ${re}, the form test/verify-docs.mjs counts: change that pattern in test/verify-docs.mjs to the form the file uses now`);
    return n;
  };
  // A suite counts its own cases with the expression it hands createSuite as `declares`; the count here uses that
  // same expression, read from the file, so that a suite that moves its cases into a block is still counted.
  const declaredIn = (rel, what) => {
    const text = readFileSync(join(ROOT, rel), 'utf8');
    const m = /\bcreateSuite\(\{[^\n]*?\bdeclares: \/((?:\\.|[^/\\\n])+)\/([a-z]*)/.exec(text);
    assert.ok(m, `${rel}: no createSuite({ ..., declares: /.../ }) on one line, which test/verify-docs.mjs reads to count its ${what}s: write the call on one line`);
    return countIn(rel, new RegExp(m[1], m[2]), what, text);
  };
  const testGroups = declaredIn('test/test-all.mjs', 'test group');
  const contribSrc = readFileSync(join(ROOT, 'test/test-contrib.mjs'), 'utf8');
  const contribTests = declaredIn('test/test-contrib.mjs', 'test');
  const annexDVectors = countIn('test/test-contrib.mjs', /^\s*id:\s*\d+,/gm, 'Annex D vector', contribSrc.slice(0, contribSrc.indexOf('const PYTHON_ANNEX_D')));
  const studioTests = declaredIn('test/test-studio-units.mjs', 'test');
  const guideAssetTests = declaredIn('test/test-guide-assets.mjs', 'test');

  // The browser suite: its journeys are counted from its own lists, and the widths, themes and languages are those
  // of its sweep.
  assert.ok(!E2E.error, `test/verify-docs.mjs could not load test/e2e/journeys/index.mjs and test/e2e/states.mjs to count the journeys: ${E2E.error && E2E.error.message}`);
  for (const [name, list] of Object.entries(E2E)) {
    assert.ok(Array.isArray(list) && list.length > 0, `the browser suite no longer exports the list ${name} (JOURNEYS and SURFACES of test/e2e/journeys/index.mjs, WIDTHS, THEMES and LANGS of test/e2e/states.mjs): change E2E in test/verify-docs.mjs to where the journeys are listed now`);
  }
  const studioJourneys = E2E.JOURNEYS.length;
  const surfaceJourneys = E2E.SURFACES.length;
  assert.deepEqual([...E2E.THEMES].sort(), ['dark', 'light'], 'test/e2e/states.mjs sweeps other themes than light and dark: the row of npm run test:e2e in docs/evidence.md and docs/fr/preuves.md says "light and dark", so rewrite it there and in test/verify-docs.mjs');
  assert.deepEqual([...E2E.LANGS].sort(), ['en', 'fr'], 'test/e2e/states.mjs sweeps other languages than en and fr: the row of npm run test:e2e in docs/evidence.md and docs/fr/preuves.md says "English and French", so rewrite it there and in test/verify-docs.mjs');
  const list = (items, and) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} ${and} ${items.at(-1)}` : String(items[0]));
  const runSrc = readFileSync(join(ROOT, 'test/e2e/run.mjs'), 'utf8');
  const axeTags = /const AXE_TAGS = \[([^\]]*)\]/.exec(runSrc);
  assert.ok(axeTags && ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'].every((tag) => axeTags[1].includes(`'${tag}'`)), 'test/e2e/run.mjs no longer runs axe with the tags of WCAG 2.0, 2.1 and 2.2 at levels A and AA (const AXE_TAGS): the two evidence pages say "WCAG 2.2 A and AA", so rewrite that there and in test/verify-docs.mjs');

  // The machines of CI, from its matrix.
  const ciSrc = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  const osNames = { 'ubuntu-latest': 'Ubuntu', 'macos-latest': 'macOS', 'windows-latest': 'Windows' };
  const machines = new Map();
  for (const m of ciSrc.matchAll(/^ +- os: (\S+)\n +node-version: '(\d+)'$/gm)) {
    assert.ok(osNames[m[1]], `.github/workflows/ci.yml runs on ${m[1]}, a machine test/verify-docs.mjs has no name for: add it to osNames there`);
    machines.set(osNames[m[1]], [...(machines.get(osNames[m[1]]) || []), `Node ${m[2]}`]);
  }
  assert.ok(machines.size > 0, '.github/workflows/ci.yml holds no matrix entry written "- os: <name>" then "node-version: \'<n>\'", the form test/verify-docs.mjs reads: change that pattern in test/verify-docs.mjs');
  const ciMachines = [...machines].map(([os, nodes]) => `${os} (${nodes.join(', ')})`);

  const elementsRaw = readFileSync(join(ROOT, 'ui/studio/test/elements.tsv'), 'utf8');
  const dataElCount = elementsRaw.split('\n').filter((l) => l && !l.startsWith('#')).length;
  const elementsHeader = /\((\d+) elements\)/.exec(elementsRaw.split('\n')[0]);
  assert.ok(elementsHeader && Number(elementsHeader[1]) === dataElCount, `ui/studio/test/elements.tsv header mismatch (${dataElCount})`);

  const probeIds = [...readFileSync(join(ROOT, 'test/probes.mjs'), 'utf8').matchAll(/await probe\(['"](P\d+):/g)].map((m) => m[1]);
  const probeCount = probeIds.length;
  const lastProbe = probeIds.at(-1);

  const workflowIds = [...readFileSync(join(ROOT, 'test/simulations.mjs'), 'utf8').matchAll(/await runSim\(['"](W\d+):/g)].map((m) => m[1]);
  const workflowCount = workflowIds.length;
  const lastWorkflow = workflowIds.at(-1);

  const simCat = JSON.parse(readFileSync(join(ROOT, 'simulations/catalog.json'), 'utf8'));
  const simCount = simCat.simulations.length;
  const personaCount = simCat.personas.length;
  const firstSim = simCat.simulations[0].id;
  const lastSim = simCat.simulations.at(-1).id;
  // The maps themselves, imported: a simulation bound twice counts once, and one bound nowhere is missing.
  const simBound = new Set([...Object.keys(WORKFLOW), ...Object.keys(WALKS)].filter((id) => /^SIM-\d+$/.test(id)));
  const simWorkflowBound = Object.keys(WORKFLOW).length;
  const simInlineWalks = Object.keys(WALKS).length;
  // A simulation with no assertion at tier 0 (no_tier0) is decided in conversation alone and is bound to nothing here.
  const simPlayed = simCat.simulations.filter((/** @type {{ id: string, no_tier0?: string }} */ s) => !s.no_tier0);
  const simUnbound = simPlayed.map((/** @type {{ id: string }} */ s) => s.id).filter((/** @type {string} */ id) => !simBound.has(id));
  assert.deepEqual(simUnbound, [], 'simulations/walks.mjs: the workflows (WORKFLOW) and walks (WALKS) do not bind these simulations of simulations/catalog.json');
  assert.equal(simBound.size, simPlayed.length, 'simulations/walks.mjs: WORKFLOW and WALKS bind simulations that simulations/catalog.json does not hold, or one with no tier 0');

  // The library of conversation scenes: its scenes, those with German and Italian twins, its grading checks.
  const scenes = readLibrary(ROOT);
  const sceneCount = scenes.scenes.length;
  const sceneThreeTwins = scenes.scenes.filter((s) => s.twins.de && s.twins.it).length;
  const gradingCount = scenes.checks.length;

  const mechCat = JSON.parse(readFileSync(join(ROOT, 'docs/mechanisms.json'), 'utf8'));
  const mechCount = mechCat.mechanisms.length;
  const pillarCount = mechCat.pillars.length;

  const guideEdits = readFileSync(join(ROOT, 'data/guide.edits'), 'utf8')
    .trimEnd()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const guideWrites = guideEdits.filter((op) => Array.isArray(op) && op[0] === 'write');
  const guideAssets = GUIDE_RELEASE_ASSETS.length;
  const guidePages = guideWrites.length - guideAssets;
  const pagePaths = guideWrites.slice(0, guidePages).map((op) => String(op[2]));
  const guideMd = pagePaths.filter((path) => path.endsWith('.md')).length;
  const guideJson = pagePaths.filter((path) => path.endsWith('.json')).length;
  assert.equal(guideMd + guideJson, guidePages, `data/guide.edits: its ${guidePages} guide pages are not all .md or .json files, which the two evidence pages say they are`);

  const evEn = readFileSync(join(ROOT, 'docs/evidence.md'), 'utf8');
  const evFr = readFileSync(join(ROOT, 'docs/fr/preuves.md'), 'utf8');
  const toolVec = mCounts.get('cases of a tool');
  const noStateVec = mCounts.get('maps that are no state');
  const notVec = mCounts.get('lines that are no vector');

  const requiredEn = [
    `on ${list(ciMachines, 'and')}`,
    `(${mechCount} mechanisms in ${pillarCount} pillars), the ${simCount} persona simulations`,
    `${testGroups} test groups`,
    `(${guidePages} guide pages + ${guideAssets} assets = ${guideWrites.length} entries), whose ${guidePages} pages are ${guideMd} Markdown pages and ${guideJson} JSON templates`,
    `${contribTests} Contrib tests`,
    `${guideAssetTests} guide asset tests`,
    `${studioTests} Studio unit tests (\`test/test-studio-units.mjs\`: the register of the ${dataElCount} \`data-el\` identifiers`,
    `${studioJourneys} Studio journeys in headless Chromium (Playwright), at ${list(E2E.WIDTHS, 'and')} px wide, in light and dark, in English and French, axe-core WCAG 2.2 A and AA with zero violations, the ${dataElCount} \`data-el\` identifiers of the register all drawn. ${surfaceJourneys} more journeys play the pages that are not Studio`,
    `${probeCount} probes (\`P01\` to \`${lastProbe}\`)`,
    `\`${probeCount} probes\` in \`test/probes.mjs\``,
    `\`${annexDVectors}\` Annex D integer vectors`,
    `${workflowCount} deterministic CLI, MCP stdio, HTTP Studio, multi-root, Co-thinker, Run Store, work-ledger, and tracker-sync workflows (\`W1\` to \`${lastWorkflow}\`)`,
    `${simCount} scenarios (\`${firstSim}\` to \`${lastSim}\`) across ${personaCount} archetypes: ${simWorkflowBound} exercise the underlying \`W*\` end-to-end workflows (\`test/simulations.mjs\`) and ${simInlineWalks} execute protocol walks written in the bench itself`,
    `each of the ${simInlineWalks} walks writes a \`base.run-store.v1\` entry; the ${simWorkflowBound} workflows write none`,
    `${sceneCount} scenes, each with its French twin and ${sceneThreeTwins} with German and Italian twins, graded on the ${gradingCount} checks of \`simulations/scenes/checks.json\``,
    `\`suite/MANIFEST\` SHA-256 verification (${manifestFiles} files)`,
    `\`${enFmt(totalVec)}/${enFmt(totalVec)}\` format vectors (including \`${enFmt(pageVec)}/${enFmt(pageVec)}\` byte-identical view page vectors)`,
    `\`${toolVec}/${toolVec}\` tool vectors`,
    `\`${noStateVec}/${noStateVec}\` invalid-state vectors`,
    `\`${namesCount}/${namesCount}\` non-UTF-8 entry name replacements`,
    `\`${notVec}/${notVec}\` malformed line refusals`,
    `${raisedCodes.size} of the ${codes.length} codes of the register (\`suite/codes.tsv\`)`,
    `${enFmt(blindFacts)} of the ${enFmt(totalVec)} vectors (facts, member \`blind\`)`,
    `${enFmt(blindDelivery)} of them (delivery, member \`blind_delivery\`)`,
    `${enFmt(blindPages)} of the ${enFmt(pageVec)} page vectors (member \`pages_blind\`)`,
    `${enFmt(provFacts)} vectors (facts) and ${enFmt(provPages)} page vectors`,
    `\`open vectors ${openVec}\` in \`suite/MANIFEST\``,
  ];
  const requiredFr = [
    `sur ${list(ciMachines, 'et')}`,
    `(${mechCount} mécanismes en ${pillarCount} piliers), les ${simCount} simulations de profils`,
    `${testGroups} groupes de tests`,
    `(${guidePages} pages de guide + ${guideAssets} actifs = ${guideWrites.length} entrées), dont les ${guidePages} pages sont ${guideMd} pages Markdown et ${guideJson} modèles JSON`,
    `${contribTests} tests Contrib`,
    `${guideAssetTests} tests des actifs du guide`,
    `${studioTests} tests unitaires de Studio (\`test/test-studio-units.mjs\`: le registre des ${dataElCount} identifiants \`data-el\``,
    `${studioJourneys} parcours de Studio dans Chromium sans interface (Playwright), aux largeurs ${list(E2E.WIDTHS, 'et')} px, en clair et en sombre, en français et en anglais, axe-core WCAG 2.2 A et AA sans aucune violation, les ${dataElCount} identifiants \`data-el\` du registre tous dessinés. ${surfaceJourneys} autres parcours jouent les pages hors de Studio`,
    `${probeCount} sondes (\`P01\` à \`${lastProbe}\`)`,
    `\`${probeCount} sondes\` de \`test/probes.mjs\``,
    `\`${annexDVectors}\` vecteurs entiers de l'Annexe D`,
    `${workflowCount} parcours déterministes CLI, MCP stdio, HTTP Studio, multi-racines, Compagnon (\`studio-cothinker\`), magasin d'exécutions, registre de travail et synchronisation de tickets (\`W1\` à \`${lastWorkflow}\`)`,
    `${simCount} scénarios (\`${firstSim}\` à \`${lastSim}\`) répartis sur ${personaCount} profils: ${simWorkflowBound} s'appuient sur les parcours \`W*\` et ${simInlineWalks} exécutent des parcours de protocole écrits dans le banc lui-même`,
    `chacun de ces ${simInlineWalks} parcours de protocole écrit une entrée \`base.run-store.v1\`; les ${simWorkflowBound} parcours \`W*\` n'en écrivent pas`,
    `${sceneCount} scènes, chacune avec sa jumelle française et ${sceneThreeTwins} avec des jumelles allemande et italienne, notées sur les ${gradingCount} contrôles de \`simulations/scenes/checks.json\``,
    `Vérification SHA-256 de \`suite/MANIFEST\` (${manifestFiles} fichiers)`,
    `\`${frFmt(totalVec)}/${frFmt(totalVec)}\` vecteurs de format (dont \`${frFmt(pageVec)}/${frFmt(pageVec)}\` cartes identiques octet pour octet)`,
    `\`${toolVec}/${toolVec}\` vecteurs d'outils`,
    `\`${noStateVec}/${noStateVec}\` vecteurs d'états invalides`,
    `\`${namesCount}/${namesCount}\` remplacements de noms non UTF-8`,
    `\`${notVec}/${notVec}\` lignes négatives refusées`,
    `${raisedCodes.size} des ${codes.length} codes du registre (\`suite/codes.tsv\`)`,
    `${frFmt(blindFacts)} des ${frFmt(totalVec)} vecteurs (faits, membre \`blind\`)`,
    `${frFmt(blindDelivery)} d'entre eux (livraison, membre \`blind_delivery\`)`,
    `${frFmt(blindPages)} des ${frFmt(pageVec)} vecteurs de cartes (membre \`pages_blind\`)`,
    `${frFmt(provFacts)} autres vecteurs (faits) et ${frFmt(provPages)} vecteurs de cartes`,
    `\`open vectors ${openVec}\` dans \`suite/MANIFEST\``,
  ];

  const drift = [];
  // A sentence that a page holds with another number is quoted beside the one the sources give.
  const held = (page, text, phrase) => {
    if (text.includes(phrase)) return;
    const shape = new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\d+/g, '\\d+'));
    const found = shape.exec(text);
    drift.push(found
      ? `${page} says "${found[0]}", and the sources give "${phrase}": write the second`
      : `${page} lacks the sentence "${phrase}" (its numbers are those of the sources today)`);
  };
  for (const phrase of requiredEn) held('docs/evidence.md', evEn, phrase);
  for (const phrase of requiredFr) held('docs/fr/preuves.md', evFr, phrase);

  // The groups of npm run test:core are listed one per line under a heading of their own, so that the count of the
  // table can be matched to its items; and section 1 holds the one list of reproducible files, the list
  // scripts/verify-reproducible.mjs builds twice.
  const reproSrc = readFileSync(join(ROOT, 'scripts/verify-reproducible.mjs'), 'utf8');
  const builtList = /const BUILT = \[([^\]]*)\]/.exec(reproSrc);
  assert.ok(builtList, 'scripts/verify-reproducible.mjs no longer lists its files as "const BUILT = [...]", the form test/verify-docs.mjs reads: change that pattern in test/verify-docs.mjs');
  const reproFiles = [...[...builtList[1].matchAll(/'([^']+)'/g)].map((m) => m[1]), 'dist/SHA256SUMS'];
  for (const [page, text, groupsHeading] of [['docs/evidence.md', evEn, '### Groups of `npm run test:core`'], ['docs/fr/preuves.md', evFr, '### Groupes de `npm run test:core`']]) {
    const at = text.indexOf(`\n${groupsHeading}\n`);
    if (at === -1) { drift.push(`${page} lacks the heading "${groupsHeading}" under which each group of test/test-all.mjs has its line`); continue; }
    const items = text.slice(at + groupsHeading.length + 2).split(/\n#/)[0].split('\n').filter((l) => /^\d+\. /.test(l)).length;
    if (items !== testGroups) drift.push(`${page}: the list under "${groupsHeading}" has ${items} lines, and test/test-all.mjs runs ${testGroups} groups: give each group its line`);
    const one = text.slice(text.indexOf('\n## 1. '), text.indexOf('\n## 2. '));
    const missing = reproFiles.filter((rel) => !one.includes(`\`${rel}\``));
    if (missing.length) drift.push(`${page}, section 1: the list of reproducible files lacks ${missing.join(', ')}, which scripts/verify-reproducible.mjs builds twice`);
  }

  // Every other number of the two pages: outside the measurements of the private archive, which no file of the
  // repository can recompute and which the page presents as such, a number is either part of a sentence above or
  // a fixed name (a version, a code, an identifier, a section of the page).
  const fixedNames = [
    /^## \d+\. /gm, /\(?sections? \d\)?/g, /(?:BASE|issue|édition) `?2\.0(?:\.0)?`?/g, /(?:exit code|le code) `\d`/g, /`2\.0\.0`/g, /\b1\.5\.3\b/g, /\bSHA-(?:1|256)\b/g, /\bUTF-8\b/g,
    /\bWCAG 2\.2\b/g, /\bv?1\.x\b/g, /\b[EN]\d{3}\b/g, /\bR0\d\b/g, /\bP\d{2}\b/g, /\bW\d+\b/g, /\bSIM-\d+\b/g, /--tier \d/g, /\b(?:Tier|palier) \d\b/g,
    /\b(?:Tier 1 and Tier 2|paliers 1 et 2)\b/g, /\bNode \d+\b/g, /\bPython 3\b/g,
    // The number of an ordered list item and the target of a link are places, not counts.
    /^\d+\. /gm, /\]\([^)\s]*\)/g,
    // What a probe is, said in its row: the size of the lattice, of the number and of the bench it plays.
    /\b11-point\b|\b11 points\b/g, /\b1-hop\b|\b1 saut\b/g, /\b60-digit\b|\b60 chiffres\b/g, /\b500-object\b|\b500 objets\b/g,
  ];
  const unverified = (page, text, phrases, privateFrom, privateTo, privateLine) => {
    const a = text.indexOf(privateFrom);
    const b = text.indexOf(privateTo);
    assert.ok(a !== -1 && b > a, `${page}: no section "${privateFrom}" followed by "${privateTo}", the bounds test/verify-docs.mjs gives the private measurements`);
    // What is set aside is blanked in place (every character but a line feed becomes a space), so that an offset in
    // `rest` is the offset in the page and the line reported is the line of the number that was kept.
    const blank = (piece) => piece.replace(/[^\n]/g, ' ');
    const frontEnd = text.indexOf('\n---\n', 4) + 5;
    let rest = blank(text.slice(0, frontEnd)) + text.slice(frontEnd, a) + blank(text.slice(a, b)) + text.slice(b);
    rest = rest.split('\n').map((l) => (l.startsWith(privateLine) ? blank(l) : l)).join('\n');
    for (const phrase of phrases) rest = rest.split(phrase).join(blank(phrase));
    // A code span that holds a letter is a path, a command or a name, never a count.
    rest = rest.replace(/`[^`\n]*`/g, (span) => (/[A-Za-z]/.test(span) ? blank(span) : span));
    for (const re of fixedNames) rest = rest.replace(re, blank);
    const reported = new Set();
    for (const m of rest.matchAll(/[^\s|(]*\d[^\s|)]*/g)) {
      if (reported.has(m[0])) continue;
      reported.add(m[0]);
      drift.push(`${page}:${text.slice(0, m.index).split('\n').length}: the number in "${m[0]}" is recomputed by no sentence of test/verify-docs.mjs: add its sentence to requiredEn and requiredFr there with the count read from its source, or write the line without the number`);
    }
  };
  unverified('docs/evidence.md', evEn, requiredEn, '\n## 5. ', '\n## 6. ', '- **No adoption numbers');
  unverified('docs/fr/preuves.md', evFr, requiredFr, '\n## 5. ', '\n## 6. ', "- **Aucun chiffre d'adoption");

  const progSpec = readFileSync(join(ROOT, 'specs/program.md'), 'utf8');
  const specDataEls = [...progSpec.matchAll(/\b(\d+) `?data-el`?/g)].map((m) => Number(m[1]));
  if (specDataEls.length < 2) drift.push('specs/program.md: the acceptance gate of 5.16 and the row "the Studio" of 10.2 should each say "<n> `data-el`"');
  for (const n of specDataEls) if (n !== dataElCount) drift.push(`specs/program.md says ${n} \`data-el\`, and ui/studio/test/elements.tsv holds ${dataElCount}: write ${dataElCount} in the acceptance gate of 5.16 and in the row "the Studio" of 10.2`);

  const verOut = spawnSync(process.execPath, [BASE_BIN, 'version'], { encoding: 'utf8' });
  assert.equal(verOut.status, 0, verOut.stderr);
  const claimLine = verOut.stdout.split('\n').find((l) => l.startsWith('claim: '));
  assert.ok(claimLine, 'base version printed no claim: line');
  for (const rel of ['docs/conformance.md', 'docs/fr/conformite.md']) {
    if (!readFileSync(join(ROOT, rel), 'utf8').split('\n').includes(claimLine)) {
      drift.push(`${rel}: quoted claim line differs from live \`base version\`: ${claimLine}`);
    }
  }

  const registryAllowlist = new Set([
    'docs/evidence.md',
    'docs/fr/preuves.md',
    'docs/conformance.md',
    'docs/fr/conformite.md',
    'docs/mechanisms.md',
    'CHANGELOG.md',
    'CHANGELOG.fr.md',
  ]);
  const volatileRe = /\b\d[\d, ]*\s+(?:probes|sondes|test groups|groupes(?: de tests)?|Studio (?:static|unit) (?:checks|tests)|contrôles statiques Studio|tests unitaires de Studio|(?:Studio )?journeys|parcours de Studio|format vectors|vecteurs de format|conformance checks|vérifications(?: normatives)?)\b|\b\d[\d, ]*\s+(?:identifiants\s+)?`?data-el\b|\b\d+-page shaping guide\b|\bguide de façonnage de \d+ pages\b|\ball \d+ entries in the \[Catalog\b|\bles \d+ entrées du \[Catalogue\b/;
  const staleCodeRangeRe = /E101[`'"]?\s*(?:\.\.|to|à)\s*[`'"]?E411\b/;
  const badCoThinkingRe = /(?<!human[-\s])(?<!humain[-\s])\bAI co-thinking\b/i;
  for (const file of ALL_REPO_MD) {
    const rel = file.slice(ROOT.length + 1);
    if (rel.startsWith('examples/')) continue;
    const text = readFileSync(file, 'utf8');
    if (!registryAllowlist.has(rel)) {
      const m = volatileRe.exec(text);
      if (m) drift.push(`${rel}: repeats volatile count "${m[0]}" (keep live counts in docs/evidence.md and docs/fr/preuves.md only)`);
    }
    if (!isChangelog(rel) && staleCodeRangeRe.test(text)) {
      drift.push(`${rel}: cites stale error upper bound E411 instead of E412`);
    }
    if (badCoThinkingRe.test(text)) {
      drift.push(`${rel}: says "AI co-thinking" without "human-" first`);
    }
  }

  assert.equal(drift.length, 0, drift.join('\n'));
});

check('The trust pages name every way out (a tool with no Effect: line runs only by an allowance that names its address) and say what Ignore: does to a symbolic link, as the program does it', () => {
  // A tool with no `Effect:` line makes no claim: the second way out says that it runs only by an allowance naming
  // its own address (promise T16), and never that it is taken as pure or runs with no grant.
  for (const [page, words, stale] of [
    ['docs/trust.md', ['no `Effect:` line', 'an allowance that names its own address'], /taken as pure|with no grant|--allow-effect|--effect/],
    ['docs/fr/confiance-et-donnees.md', ['sans ligne `Effect:`', 'une autorisation qui nomme sa propre adresse'], /tenu pour pur|sans autorisation et|--allow-effect|--effect/],
  ]) {
    const text = readFileSync(join(ROOT, page), 'utf8');
    const way2 = /\n {2}2\. ([^\n]*)/.exec(text);
    for (const w of words) assert.ok(way2 && way2[1].includes(w), `${page}: the second way out does not say "${w}"`);
    assert.ok(!stale.test(text), `${page}: still says what the program no longer does: ${stale.exec(text)?.[0]}`);
    assert.ok(!/including paths hidden by `Ignore:`|y compris sous `Ignore:`/.test(text), `${page}: says that a link under a path that Ignore: removes is refused, which the program does not do`);
  }
  // Played on a folder, a link under an ignored path is not read and raises nothing; any other link is E101.
  const tmp = mkdtempSync(join(tmpdir(), 'base20-doc-ignsym-'));
  try {
    writeFileSync(join(tmp, 'AGENTS.md'), '# Ign\nBASE: 2.0.\nIgnore: scratch\n', 'utf8');
    writeFileSync(join(tmp, 'target.txt'), 'x\n', 'utf8');
    mkdirSync(join(tmp, 'scratch'));
    symlinkSync('../target.txt', join(tmp, 'scratch', 'link.md'));
    symlinkSync('target.txt', join(tmp, 'toplink.md'));
    const c = spawnSync(process.execPath, [BASE_BIN, '-C', tmp, 'check'], { encoding: 'utf8' });
    assert.ok(/toplink\.md {2}E101 /.test(c.stdout), c.stdout);
    assert.ok(!/scratch\/link\.md/.test(c.stdout), `a link under an ignored path was read: ${c.stdout}`);
    assert.ok(readFileSync(join(ROOT, 'docs/trust.md'), 'utf8').includes('An entry under a path that `Ignore:` removes is not read and raises nothing'), 'docs/trust.md: the sentence on Ignore: and links is missing');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

check('The optional "break the table" step of both demos removes the else row and makes check report E275 (exit 1)', () => {
  // The step is copied by readers as written: read the pattern from each demo and replay it on a fresh copy.
  for (const page of ['docs/demo-60-seconds.md', 'docs/fr/demo-60-secondes.md']) {
    const text = readFileSync(join(ROOT, page), 'utf8');
    const m = /grep -v '([^']+)' examples\/dupont-quotes\/vat\.md > "\$d\/vat\.md"\n/.exec(text);
    assert.ok(m, `${page}: the break-the-table step (grep -v '...' examples/dupont-quotes/vat.md > "$d/vat.md") is missing`);
    for (const line of ['d=$(mktemp -d)\n', 'cp -R examples/dupont-quotes/. "$d"\n', 'node dist/base.mjs -C "$d" check\n', 'rm -r "$d"']) {
      assert.ok(text.includes(line), `${page}: the break-the-table step lacks the line ${JSON.stringify(line.trim())}`);
    }
    // The replay matches the pattern as plain text, which is what grep does only when it holds no metacharacter.
    assert.ok(isLiteralBre(m[1]), `${page}: the grep -v pattern ${JSON.stringify(m[1])} holds a character that a basic regular expression reads as an operator (\\ . [ ] * ^ $), so test/verify-docs.mjs cannot replay it as text: write a pattern without one`);
    const vat = readFileSync(join(ROOT, 'examples/dupont-quotes/vat.md'), 'utf8');
    const kept = vat.split('\n').filter((line) => !line.includes(m[1]));
    assert.equal(vat.split('\n').length - kept.length, 1, `${page}: the pattern ${JSON.stringify(m[1])} must remove exactly one line of examples/dupont-quotes/vat.md`);
    const tmp = mkdtempSync(join(tmpdir(), 'base20-doc-demo-'));
    try {
      cpSync(join(ROOT, 'examples/dupont-quotes'), tmp, { recursive: true });
      writeFileSync(join(tmp, 'vat.md'), kept.join('\n'), 'utf8');
      const c = spawnSync(process.execPath, [BASE_BIN, '-C', tmp, 'check'], { encoding: 'utf8' });
      assert.equal(c.status, 1, c.stdout + c.stderr);
      assert.ok(/vat\.md:3 {2}E275 /.test(c.stdout), c.stdout);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
});

check('Example examples/mountain-hut passes check (0 errors, 0 notices), its tool examples run only once agreed and allowed (3 passed; without the allowance none runs and test exits 1), and rule-override why', () => {
  const c = spawnSync(process.execPath, [BASE_BIN, '-C', join(ROOT, 'examples/mountain-hut'), 'check'], { encoding: 'utf8', env: NO_HARNESS_ENV });
  assert.equal(c.status, 0, c.stdout + c.stderr);
  // Its tool declares its `Effect:` line, so no notice N407 is left (MIGRATION 4.4, item 9).
  assert.ok(c.stdout.includes('errors: 0') && c.stdout.includes('notices: 0') && !c.stdout.includes('N407'), c.stdout);

  // Its tool is of level none: `test` runs its examples in an agreed copy once the tool is allowed. Without the
  // allowance no example runs, each says why, and the call exits 1: a tool of level none not run is a test that failed.
  const tool = 'reception/pricing-tools#tool-calc-stay';
  const { dir, allowances } = agreedCopy('examples/mountain-hut', [tool]);
  try {
    const none = join(dirname(allowances), 'none.jsonl');
    const blocked = spawnSync(process.execPath, [BASE_BIN, '-C', dir, 'test', '--allowances', none], { encoding: 'utf8', env: NO_HARNESS_ENV });
    assert.equal(blocked.status, 1, blocked.stdout + blocked.stderr);
    assert.ok(blocked.stdout.includes('not executed: 3') && blocked.stdout.split('not run: no allowance').length === 4, blocked.stdout);
    const t = spawnSync(process.execPath, [BASE_BIN, '-C', dir, 'test', '--allowances', allowances], { encoding: 'utf8', env: NO_HARNESS_ENV });
    assert.equal(t.status, 0, t.stdout + t.stderr);
    assert.ok(t.stdout.includes('passed: 3') && t.stdout.includes('failed: 0') && t.stdout.includes('not executed: 0'), t.stdout);
  } finally {
    rmSync(dirname(dir), { recursive: true, force: true });
    rmSync(dirname(allowances), { recursive: true, force: true });
  }

  const w = spawnSync(process.execPath, [BASE_BIN, '-C', join(ROOT, 'examples/mountain-hut'), 'why', '.#standard-evening-dinner-timing', 'kitchen/plan-evening-half-board-service'], { encoding: 'utf8' });
  assert.equal(w.status, 0, w.stdout + w.stderr);
  assert.ok(w.stdout.includes('answer: replaced'), w.stdout);
  kernelHeldBy('examples/mountain-hut/AGENTS.md', 'kernel.pages.en.md');
});

check('Universal starter Mounts packages (examples/packs/co-thinking and incident-hygiene) pass check, their tool examples pass once agreed and allowed, and live holder mounting + override', () => {
  for (const [slug, expectedPassed, tool] of /** @type {Array<[string, number, string]>} */ ([['co-thinking', 7, 'triage-task#tool-readiness-score'], ['incident-hygiene', 3, 'triage-incident#tool-sla-budget']])) {
    const packDir = join(ROOT, 'examples', 'packs', slug);
    const c = spawnSync(process.execPath, [BASE_BIN, '-C', packDir, 'check'], { encoding: 'utf8', env: NO_HARNESS_ENV });
    assert.equal(c.status, 0, c.stdout + c.stderr);
    // Its one tool declares its `Effect:` line: no finding at all.
    assert.ok(c.stdout.includes('errors: 0') && c.stdout.includes('notices: 0') && !c.stdout.includes(`${tool}  N407`), c.stdout);

    // Its tool is of level none: in an agreed copy where it is allowed, `test` passes every example row.
    const { dir, allowances } = agreedCopy(`examples/packs/${slug}`, [tool]);
    try {
      const t = spawnSync(process.execPath, [BASE_BIN, '-C', dir, 'test', '--allowances', allowances], { encoding: 'utf8', env: NO_HARNESS_ENV });
      assert.equal(t.status, 0, t.stdout + t.stderr);
      assert.ok(t.stdout.includes(`passed: ${expectedPassed}`) && t.stdout.includes('failed: 0') && t.stdout.includes('not executed: 0'), t.stdout);
    } finally {
      rmSync(dirname(dir), { recursive: true, force: true });
      rmSync(dirname(allowances), { recursive: true, force: true });
    }
    kernelHeldBy(`examples/packs/${slug}/AGENTS.md`, 'kernel.pages.en.md');
  }

  // Mount both universal packages into a fresh holder folder, adopt them, override a replaceable rule, and verify E312 on mandatory rule
  const holder = mkdtempSync(join(tmpdir(), 'base20-holder-packs-'));
  try {
    // The edit lines read the state in force: the packages copied into the empty holder are started and pinned in
    // the one first agreement, since a package that stands on the disk alone is no part a `pin` line can name.
    cpSync(join(ROOT, 'examples/packs/co-thinking'), join(holder, 'shared/co-thinking'), { recursive: true });
    cpSync(join(ROOT, 'examples/packs/incident-hygiene'), join(holder, 'shared/incident-hygiene'), { recursive: true });

    changeThenKeep(holder, '["start","Global Team"]\n["pin","shared/co-thinking"]\n["pin","shared/incident-hygiene"]\n');
    // That keep named the face alone: the files of the two packages, copied by hand, are agreed by the print of
    // `change` with no argument, which proposes them, and its keep. Until then the state in force holds no package.
    const agreePkgs = JSON.parse(spawnSync(process.execPath, [BASE_BIN, '-C', holder, '--json', 'change'], { encoding: 'utf8' }).stdout);
    assert.deepEqual(agreePkgs.result.files.map((/** @type {any} */ x) => x.path.split('/').slice(0, 2).join('/')).filter((/** @type {string} */ p, /** @type {number} */ i, /** @type {string[]} */ a) => a.indexOf(p) === i), ['shared/co-thinking', 'shared/incident-hygiene'], JSON.stringify(agreePkgs.result.files));
    const keptPkgs = spawnSync(process.execPath, [BASE_BIN, '-C', holder, '--json', 'keep', agreePkgs.result.witness], { encoding: 'utf8' });
    assert.equal(JSON.parse(keptPkgs.stdout).result?.outcome, 'kept', keptPkgs.stdout);

    // Each `pin` wrote the `Mounts:` line of its package (program §2.13, the table of edits); adopt both packages
    // and override a replaceable rule while adding a local way of working
    const rootFace = readFileSync(join(holder, 'AGENTS.md'), 'utf8');
    for (const pkg of ['shared/co-thinking', 'shared/incident-hygiene']) {
      assert.ok(rootFace.includes(`\nMounts: ${pkg} sha256:`), `pin ${pkg} wrote no Mounts: line:\n${rootFace.slice(0, 400)}`);
    }
    const updatedFace = rootFace.replace(
      'BASE: 2.0.\n',
      'BASE: 2.0.\nAdopts: shared/co-thinking\nAdopts: shared/incident-hygiene\n',
    ) + '\n## Rules\n\n### Page PagerDuty within five minutes on any S1\nReplaces: shared/incident-hygiene#escalate-incidents-within-the-severity-window\n\nPage the primary responder within 5 minutes.\n\n## Ways of working\n\n### Ship Release\nUse when: deploying a production release.\n\nFollow [Triage](shared/co-thinking/triage-task) and [Incidents](shared/incident-hygiene/triage-incident).\n';
    // The face is written by a kept change: a file written by hand after the first agreement is not in force.
    changeThenKeep(holder, JSON.stringify(['write', 'file', 'AGENTS.md', updatedFace]) + '\n');

    const chk = spawnSync(process.execPath, [BASE_BIN, '-C', holder, 'check'], { encoding: 'utf8' });
    assert.equal(chk.status, 0, chk.stdout + chk.stderr);
    assert.ok(chk.stdout.includes('errors: 0'), chk.stdout);

    const whyRes = spawnSync(process.execPath, [BASE_BIN, '-C', holder, 'why', 'shared/incident-hygiene#escalate-incidents-within-the-severity-window', 'ship-release'], { encoding: 'utf8' });
    assert.equal(whyRes.status, 0, whyRes.stdout + whyRes.stderr);
    assert.ok(whyRes.stdout.includes('answer: replaced'), whyRes.stdout);

    // Attempting to replace a mandatory rule (without May be replaced.) must raise E312
    writeFileSync(
      join(holder, 'AGENTS.md'),
      updatedFace.replace(
        'Replaces: shared/incident-hygiene#escalate-incidents-within-the-severity-window',
        'Replaces: shared/co-thinking#never-invent-facts-figures-or-citations',
      ),
      'utf8',
    );
    const chkBad = spawnSync(process.execPath, [BASE_BIN, '-C', holder, 'check'], { encoding: 'utf8' });
    assert.equal(chkBad.status, 1, chkBad.stdout + chkBad.stderr);
    assert.ok(chkBad.stdout.includes('E312'), chkBad.stdout);
  } finally {
    rmSync(holder, { recursive: true, force: true });
  }
});

// The files that a quickstart page writes with a here-document, by path: `cat > <path> <<'EOF'` replaces, `cat >> <path>`
// adds. Read from the blocks `console` of the page, in the convention that test/quickstart-play.mjs plays.
function quickstartWrites(text) {
  const writes = [];
  for (const m of text.matchAll(/^\$ cat (>>?) (\S+) <<'EOF'\n([\s\S]*?)^EOF$/gm)) writes.push({ adds: m[1] === '>>', path: m[2], body: m[3] });
  return writes;
}

check('Quickstart, EN and FR: test/quickstart-play.mjs plays each page as written in a fresh folder (every command, its exit code and the lines shown), and the gap that step 6 describes in the ranges of the page\'s table is E275 with exit 1', () => {
  const played = spawnSync(process.execPath, [join(ROOT, 'test/quickstart-play.mjs')], { encoding: 'utf8' });
  assert.equal(played.status, 0, played.stdout + played.stderr);
  for (const page of ['docs/quickstart.md', 'docs/fr/demarrage-rapide.md']) {
    const text = readFileSync(join(ROOT, page), 'utf8');
    const fr = page.includes('/fr/');
    assert.ok((fr ? /Un tableau dont les plages laissent un trou.*est une erreur.*code 1/ : /A table with a gap in its ranges.*is an error.*exits with 1/).test(text), `${page}: no longer says that check reports a gap in the ranges of a table as an error and exits with 1; test/verify-docs.mjs replays that sentence`);
    const table = quickstartWrites(text).find((w) => !w.adds && /^(Table|Ranges|Plages): /m.test(w.body));
    assert.ok(table, `${page}: writes no file with a table of ranges for the gap to be played on`);
    const open = /^\| (\d+)\.\. \|/m.exec(table.body);
    assert.ok(open, `${page}: the table of ${table.path} has no last row "<n>.." for the gap example to shorten`);
    const tmp = mkdtempSync(join(tmpdir(), 'base20-doc-qs-'));
    try {
      writeFileSync(join(tmp, 'AGENTS.md'), '# Quickstart\nBASE: 2.0.\n', 'utf8');
      writeFileSync(join(tmp, table.path), table.body, 'utf8');
      const sound = spawnSync(process.execPath, [BASE_BIN, '-C', tmp, 'check'], { encoding: 'utf8' });
      assert.equal(sound.status, 0, `${page}: check of the table as written: ${sound.stdout}${sound.stderr}`);
      // The gap: the last row starts one value later, so the value it started at is answered by no row.
      writeFileSync(join(tmp, table.path), table.body.replace(open[0], `| ${Number(open[1]) + 1}.. |`), 'utf8');
      const gap = spawnSync(process.execPath, [BASE_BIN, '-C', tmp, 'check'], { encoding: 'utf8' });
      assert.equal(gap.status, 1, `${page}: check with the gap: ${gap.stdout}${gap.stderr}`);
      assert.deepEqual(findingValues(gap.stdout, table.path, 'E275'), [open[1]], `${page}: check does not name the value ${open[1]} that the gap leaves out:\n${gap.stdout}`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
});

check('Quickstart, EN and FR: no command of a page replaces AGENTS.md, so the fixed text that start wrote stays in it', () => {
  // A page that told the reader to write AGENTS.md whole again would drop the kernel that start wrote. Every
  // here-document that names AGENTS.md adds to it, and none of them writes a title or a BASE: line.
  for (const page of ['docs/quickstart.md', 'docs/fr/demarrage-rapide.md']) {
    const writes = quickstartWrites(readFileSync(join(ROOT, page), 'utf8')).filter((w) => w.path === 'AGENTS.md');
    assert.ok(writes.length >= 2, `${page}: only ${writes.length} here-document(s) write AGENTS.md; the rule and the way of working are expected`);
    for (const w of writes) {
      assert.ok(w.adds, `${page}: a command replaces AGENTS.md (cat > AGENTS.md), so it would drop the text that start wrote: add to it with cat >> AGENTS.md`);
      assert.ok(!/^# /m.test(w.body) && !/^BASE:/m.test(w.body), `${page}: a text added to AGENTS.md holds a title or a BASE: line, which start already wrote`);
    }
  }
});

check('Every guide page that START-HERE.md and START-HERE.fr.md name, in the fixed text they carry, is a page that the shipped guide folder opens', () => {
  // 2.0 reads the guide as a BASE folder (`base -C <guide> at <page>`), where 1.x read it with `base data`. The two
  // pages name guide pages only inside the kernel they carry.
  const guide = join(ROOT, 'assets/guide/pages');
  const missing = [];
  let cited = 0;
  for (const page of ['START-HERE.md', 'START-HERE.fr.md']) {
    const text = readFileSync(join(ROOT, page), 'utf8');
    assert.ok(!/`base data\b/.test(text), `${page}: names base data, which 2.0 withdrew: the guide is read with base -C <guide> find and at`);
    for (const m of text.matchAll(/`((?:shape|verify|work|start)\/[a-z0-9-]+|reading-a-print|speaking-and-consent)`/g)) {
      cited++;
      const r = spawnSync(process.execPath, [BASE_BIN, '-C', guide, 'at', m[1]], { encoding: 'utf8' });
      if (r.status !== 0 || !r.stdout.includes(`== ${m[1]} |`)) missing.push(`${page}: base -C <guide> at ${m[1]} exits ${r.status} and opens no such page`);
    }
  }
  assert.ok(cited >= 4, `only ${cited} guide pages named in START-HERE.md and START-HERE.fr.md; the kernel of each names two`);
  assert.equal(missing.length, 0, missing.join('\n'));
});

check('START-HERE.md and START-HERE.fr.md: the model of AGENTS.md, filled in as it stands, passes check with no error, the fixed text under it is the kernel of its language as it stands, its length is said right, and the table of harness files is the generated one', () => {
  // Without the program an assistant copies this model and the fixed text, and nothing checks what it wrote. The
  // model is read from the page, each `<...>` is filled and the folder is checked. The fixed text is compared with the
  // kernel file itself: a kernel that changes without the two pages fails here, by name. A sentence directly under a
  // rule's heading is the first line of its text in 2.0 (format 3.4), so the pages say no check refuses it.
  const play = (agentsText, harness) => {
    const tmp = mkdtempSync(join(tmpdir(), 'base20-doc-door-a-'));
    try {
      writeFileSync(join(tmp, 'AGENTS.md'), agentsText, 'utf8');
      mkdirSync(dirname(join(tmp, harness.file)), { recursive: true });
      writeFileSync(join(tmp, harness.file), `${harness.text}\n`, 'utf8');
      return spawnSync(process.execPath, [BASE_BIN, '-C', tmp, 'check'], { encoding: 'utf8' });
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  };
  const harnesses = harnessRows();
  assert.ok(harnesses.length >= 1, 'suite-interface/harness-files.tsv: no row in force');
  for (const [page, lang, rules, about] of [['START-HERE.md', 'en', '\n## Rules\n', /about ([\d,]+) words/g], ['START-HERE.fr.md', 'fr', '\n## Règles\n', /environ ([\d ]+) mots/g]]) {
    const text = readFileSync(join(ROOT, page), 'utf8');
    const kernel = readFileSync(join(ROOT, `data/kernel.${lang}.md`), 'utf8');
    const kernelWords = kernel.split(/\s+/).filter((w) => w !== '').length;
    const said = [...text.matchAll(about)].map((m) => Number(m[1].replace(/[ ,]/g, '')));
    assert.ok(said.length >= 1, `${page}: does not say how long the fixed text is`);
    for (const w of said) assert.ok(Math.abs(w - kernelWords) <= 60, `${page}: says the fixed text is about ${w} words; data/kernel.${lang}.md has ${kernelWords}`);
    assert.ok(withHarnessTable(text, /** @type {string} */ (lang)) === text, `${page}: its table of harness files is not the generated one: run node scripts/harness-table.mjs`);
    const blocks = [...text.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map((m) => [m[1], m[2]]);
    assert.deepEqual(blocks.map((b) => b[0]), ['markdown', 'text'], `${page}: holds the model of AGENTS.md and the fixed text, in that order`);
    const [[, agentsModel], [, fixed]] = blocks;
    assert.ok(fixed === kernel, `${page}: the fixed text is not data/kernel.${lang}.md as it stands: copy the file there unchanged`);
    const lines = agentsModel.split('\n');
    assert.ok(lines[1] === 'BASE: 2.0.' && lines[2] === '' && /^<[^<>]+>$/.test(lines[3]), `${page}: the model of AGENTS.md does not open with its title, \`BASE: 2.0.\`, a blank line and the place of the fixed text`);
    lines[3] = kernel.replace(/\n$/, '');
    let n = 0;
    const agents = lines.join('\n').replace(/<[^<>]+>/g, () => `Text ${++n}`);
    assert.ok(agents.includes(rules), `${page}: the model of AGENTS.md has no heading ${rules.trim()} for the first rule`);
    const ok = play(agents, harnesses[0]);
    assert.equal(ok.status, 0, `${page}: ${ok.stdout}${ok.stderr}`);
    assert.ok(ok.stdout.includes('(0 errors'), `${page}: ${ok.stdout}`);
    assert.ok(/ 1 rule,/.test(ok.stdout), `${page}: the first rule of the model is not read as one rule: ${ok.stdout}`);
    const ruleHead = /^### .*\n\n/m.exec(agents.slice(agents.indexOf(rules)));
    const noBlank = play(agents.replace(ruleHead[0], ruleHead[0].replace('\n\n', '\n')), harnesses[0]);
    assert.ok(noBlank.status === 0 && noBlank.stdout.includes('(0 errors'), `${page}: a rule with no blank line under its heading is read with no error in 2.0: ${noBlank.stdout}`);
    assert.ok(!/refuses a sentence placed directly under a heading|refuse une phrase posée juste sous un titre/.test(text), `${page}: says the check refuses a sentence directly under a heading, which 2.0 reads as the first line of the text`);
  }
});

check('The data block of docs/mechanisms.html holds no literal "<" and matches the embedded Markdown guides byte for byte; docs/simulations.html carries no data and forwards to it', () => {
  // The catalogs and the guides are embedded once, in the portal. The second address is a short page that sends
  // the reader to the simulations view, by script and by a link for a browser without scripts.
  const forward = readFileSync(join(ROOT, 'docs/simulations.html'), 'utf8');
  assert.ok(!forward.includes('<script id="data"'), 'docs/simulations.html: carries a data block; the data lives in docs/mechanisms.html only (run npm run build:catalogs)');
  assert.ok(forward.includes('href="mechanisms.html#simulations"') && forward.includes("location.replace('mechanisms.html'"), 'docs/simulations.html: does not forward to mechanisms.html#simulations by script and by link (run npm run build:catalogs)');
  // A "<!--" followed later by "<script" inside a <script type="application/json"> block puts the HTML parser in its
  // double-escaped state: the block then swallows the rendering script and the page shows nothing, with no error.
  for (const page of ['docs/mechanisms.html']) {
    const html = readFileSync(join(ROOT, page), 'utf8');
    const m = /<script id="data" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    assert.ok(m, `${page}: no data block`);
    assert.ok(!m[1].includes('<'), `${page}: the data block holds a literal "<" at offset ${m[1].indexOf('<')}`);
    const parsed = JSON.parse(m[1]);
    assert.ok(Array.isArray(parsed.docs) && parsed.docs.length >= 30, `${page}: embedded docs list missing`);
    for (const d of parsed.docs) {
      const diskRaw = readFileSync(join(ROOT, d.path), 'utf8');
      assert.equal(d.raw, diskRaw, `${page}: embedded ${d.path} is stale (run npm run build:catalogs)`);
    }
  }
});

check('Example P8 of specs/program.md (a first face, Door A): the lines it prints for AGENTS.md and the size it gives are what base start writes in an empty folder today', () => {
  // The example prints the kernel `none` line by line as start writes it, and the size of AGENTS.md: no extraction
  // rewrites it, so a kernel that changes without it fails here, by name. The block is the print of the edit line
  // `start`; the lines of its patch after `+++ b/AGENTS.md` and its hunk header, each `+<text>`, are held against the
  // file that `base start Hut`, then `keep <witness> --edits .proposed/start.edits`, writes.
  const spec = readFileSync(join(ROOT, 'specs/program.md'), 'utf8');
  const at = spec.indexOf('*Example P8 (a first face, Door A).*');
  assert.ok(at !== -1, 'specs/program.md: no Example P8');
  const m = /```\n([\s\S]*?)```\n\nAfter the write `AGENTS\.md` holds ([\d,]+) bytes/.exec(spec.slice(at));
  assert.ok(m, 'specs/program.md: Example P8 has no block followed by the size of AGENTS.md');
  const block = m[1].split('\n');
  const from = block.indexOf('+++ b/AGENTS.md');
  assert.ok(from !== -1 && /^@@ -0,0 \+1,\d+ @@$/.test(block[from + 1] ?? ''), 'specs/program.md: Example P8 prints no patch that adds AGENTS.md');
  const shownLines = block.slice(from + 2).filter((l) => l.startsWith('+')).map((l, k) => [l, String(k + 1), l.slice(1)]);
  assert.ok(shownLines.length > 0, 'specs/program.md: Example P8 prints no line of AGENTS.md');
  const tmp = mkdtempSync(join(tmpdir(), 'base20-doc-p8-'));
  try {
    const shown = spawnSync(process.execPath, [BASE_BIN, '-C', tmp, '--json', 'start', 'Hut'], { encoding: 'utf8' });
    assert.equal(shown.status, 0, shown.stdout + shown.stderr);
    const w = JSON.parse(shown.stdout).result.witness;
    const done = spawnSync(process.execPath, [BASE_BIN, '-C', tmp, '--json', 'keep', w, '--edits', '.proposed/start.edits'], { encoding: 'utf8' });
    assert.equal(done.status, 0, done.stdout + done.stderr);
    const written = readFileSync(join(tmp, 'AGENTS.md'), 'utf8').replace(/\n$/, '').split('\n');
    assert.equal(written.length, shownLines.length, `AGENTS.md holds ${written.length} lines, Example P8 prints ${shownLines.length}`);
    shownLines.forEach(([, , text], k) => assert.equal(written[k], text, `Example P8 differs from AGENTS.md at line ${k + 1}`));
    const size = readFileSync(join(tmp, 'AGENTS.md')).length;
    assert.equal(size.toLocaleString('en-US'), m[2], `AGENTS.md holds ${size} bytes, Example P8 says ${m[2]}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

check('X235: static allowlist for clock (Date.now / new Date), file mtime, and process.env reads in src/', () => {
  const ALLOWED = new Set([
    'src/cli.mjs',
    'src/core/allowances.mjs',
    'src/core/config.mjs',
    'src/core/consent.mjs',
    'src/core/fsport.mjs',
    'src/core/git.mjs',
    'src/core/gitbind.mjs',
    'src/core/harnesses.mjs',
    'src/core/lock.mjs',
    'src/core/met.mjs',
    'src/core/next.mjs',
    'src/core/plain.mjs',
    'src/core/programs.mjs',
    'src/core/run-log.mjs',
    'src/core/subprocess.mjs',
    'src/core/sync-store.mjs',
    'src/core/tool-sandbox.mjs',
    'src/core/tool-script.mjs',
    'src/core/wrote.mjs',
    'src/ops/change.mjs',
    'src/ops/check.mjs',
    'src/server/export-audit.mjs',
    'src/ops/check/root-remarks.mjs',
    'src/ops/state-head.mjs',
    'src/ops/undo.mjs',
    'src/server/audit.mjs',
  ]);
  const PATTERN = /\bDate\.now\b|\bnew\s+Date\b|\.mtime(?:Ms|Ns)?\b|\bprocess\.env\b/;
  const walk = (dir) => {
    const out = [];
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walk(abs));
      else if (ent.name.endsWith('.mjs')) out.push(abs);
    }
    return out;
  };
  const found = new Set();
  for (const abs of walk(join(ROOT, 'src'))) {
    const rel = relative(ROOT, abs).split(sep).join('/');
    const text = readFileSync(abs, 'utf8');
    if (PATTERN.test(text)) found.add(rel);
  }
  const unexpected = [...found].filter((f) => !ALLOWED.has(f)).sort();
  const stale = [...ALLOWED].filter((f) => !found.has(f)).sort();
  assert.deepEqual(unexpected, [], `X235: unallowlisted clock/mtime/env read(s) in src/: ${unexpected.join(', ')}`);
  assert.deepEqual(stale, [], `X235: stale allowlist entry(ies) in test/verify-docs.mjs: ${stale.join(', ')}`);
});

check('X119 (XP16): no-program pages (EN & FR) carry the two registry anchors and the M-PORTES tier-3 slot', () => {
  for (const rel of ['docs/without-the-program.md', 'docs/fr/sans-le-programme.md']) {
    const abs = join(ROOT, rel);
    assert.ok(existsSync(abs), `missing ${rel}`);
    const text = readFileSync(abs, 'utf8');
    assert.ok(text.includes('<!-- base:no-program-no-kept -->'), `${rel}: missing <!-- base:no-program-no-kept -->`);
    assert.ok(text.includes('<!-- base:no-program-no-witness -->'), `${rel}: missing <!-- base:no-program-no-witness -->`);
    assert.ok(text.includes('<!-- base:m-portes-tier-3 -->'), `${rel}: missing <!-- base:m-portes-tier-3 -->`);
  }
});

check('Every example of Part 1 of specs/program.md (the interface) prints the bytes shown, with the exit code shown, on its folder', () => {
  // The examples are copies of program output written into the ring 2 text, and no extraction rewrites them
  // (test/lib/program-examples.mjs says how each is played). An example line in a form the reader does not take fails
  // too, so that none is skipped in silence.
  const spec = readFileSync(join(ROOT, 'specs/program.md'), 'utf8');
  const { part1, part1Line } = splitProgram(spec);
  const unread = unreadExampleLines(part1).map((n) => n + part1Line - 1);
  assert.deepEqual(unread, [], `specs/program.md: an example of Part 1 at line ${unread.join(', ')} is not of the form "*Example I-<n>.* In the hut, \`base <arguments>\` exits <code>:", a blank line, one fenced block`);
  const examples = examplesOf(part1).map((e) => ({ ...e, line: e.line + part1Line - 1 }));
  assert.ok(examples.length >= 3, `Part 1 of specs/program.md holds ${examples.length} examples; at least three are played here`);
  const differ = examples.map((e) => playExample(e, { repo: ROOT, bin: BASE_BIN })).filter((d) => d !== null);
  assert.deepEqual(differ, [], differ.join('\n'));
});

/** As check, for a case that waits on the server core. @param {string} name @param {() => Promise<void>} fn */
async function checkAsync(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}\n  ${/** @type {Error} */ (err).message}`);
    failed++;
  }
}

// Example U2 of the Studio (5.9) is played on the server core, as the page calls it: the agreed hut, a server started
// without --write, and the call of change that the example names. The print carries the witness and the patch that
// Example P7 of 2.13 prints for the same edit line, and the verdict R06 `no permission` that keep would meet.
await checkAsync('Example U2 of specs/program.md: on a server without --write, the change the Studio sends prints the patch and the witness of Example P7, refused no permission', async () => {
  const spec = readFileSync(join(ROOT, 'specs/program.md'), 'utf8');
  const u2 = /^\*Example U2\.\*.*$/m.exec(spec)?.[0];
  assert.ok(u2, 'specs/program.md: no line *Example U2.* (5.9)');
  const sent = /`change` with `(\{"edits":.*?\})`/.exec(u2);
  assert.ok(sent, 'specs/program.md: Example U2 names no call of change with its edits');
  const p7 = /^\*Example P7 [^\n]*\n\n```\n([\s\S]*?)\n```/m.exec(spec);
  assert.ok(p7, 'specs/program.md: Example P7 (2.13) has no block right after its line');
  const witness = /Witness (\S+)/.exec(p7[1])?.[1];
  const patch = p7[1].includes('--- a/') ? `${p7[1].slice(p7[1].indexOf('--- a/'))}\n` : null;
  assert.ok(witness && patch, 'specs/program.md: the block of Example P7 holds no witness line or no patch');
  const work = mkdtempSync(join(tmpdir(), 'base-docs-u2-'));
  try {
    const hut = join(work, 'hut');
    writeHut(ROOT, hut);
    const shown = spawnSync(process.execPath, [BASE_BIN, '--json', '-C', hut, 'change'], { encoding: 'utf8' });
    const first = JSON.parse(shown.stdout).result?.witness;
    assert.equal(spawnSync(process.execPath, [BASE_BIN, '-C', hut, 'keep', first], { encoding: 'utf8' }).status, 0, 'the hut could not be given its first agreement');
    const { loadConfig } = await import('../src/core/config.mjs');
    const { createMcpCore } = await import('../src/server/core.mjs');
    const { isProposalWitness } = await import('../src/core/witness.mjs');
    const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: hut, rootDir: hut });
    const core = createMcpCore(/** @type {any} */ ({ rootDir: hut, folders: null, config, catalog, packageDir: ROOT }));
    const answer = /** @type {any} */ (await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'change', arguments: JSON.parse(sent[1]) } }), undefined));
    const r = answer.response.result.structuredContent;
    assert.equal(r.refusal, null, `the change of Example U2 is refused: ${JSON.stringify(r.refusal)}`);
    assert.equal(r.result.refused, 'no permission', 'on a server without --write the print of Example U2 does not say that keep would meet R06 no permission');
    assert.ok(isProposalWitness(r.result.witness), `the print of Example U2 carries no witness: ${r.result.witness}`);
    assert.equal(r.result.witness, witness, 'the witness of Example U2 is not the one Example P7 prints for the same edit line');
    assert.equal(r.result.patch, patch, 'the patch of Example U2 is not the one Example P7 prints');
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

/** The columns of data/statements.tsv, in order. */
const STATEMENT_COLUMNS = ['id', 'text', 'carrier', 'declared', 'limit_ref', 'level', 'class', 'source', 'vector', 'served_by', 'see', 'also', 'note'];
/** The form of each family of statement ids, with the classes its statements take. */
const STATEMENT_FAMILIES = [
  { form: /^C\d{2}$/, classes: new Set(['robustness', 'scope']) },
  { form: /^B[12]\.[A-Z]+\d+[a-z]?$/, classes: new Set(['ring 1', 'ring 2', 'ring 3']) },
  { form: /^P\.[A-Za-z][\w-]*$/, classes: new Set(['promise']) },
];
const STATEMENT_CLASSES = new Set(STATEMENT_FAMILIES.flatMap((f) => [...f.classes]));
const CLAIM_CLASSES = STATEMENT_FAMILIES[0].classes;
const DECLARED_STANCES = new Set(['limit', 'argued', '-']);
const COMPUTED_LEVELS = new Set(['proved', 'tested', 'measured', 'not measured']);

/** Read data/statements.tsv as rows keyed by column, each with its line number and its number of cells.
 * @returns {{ line: number, width: number, cells: Record<string, string> }[]} */
function readStatements() {
  const lines = readFileSync(join(ROOT, 'data', 'statements.tsv'), 'utf8').split('\n');
  const rows = lines.map((text, i) => ({ text, line: i + 1 })).filter((r) => r.text !== '' && !r.text.startsWith('#'));
  assert.equal(rows[0]?.text, STATEMENT_COLUMNS.join('\t'), 'data/statements.tsv: the header must name the thirteen columns in order');
  return rows.slice(1).map(({ text, line }) => {
    const values = text.split('\t');
    return { line, width: values.length, cells: Object.fromEntries(STATEMENT_COLUMNS.map((c, i) => [c, values[i] ?? ''])) };
  });
}

/** Why a reference to a file, with an optional anchor of a Markdown heading, does not stand; null when it stands.
 * @param {string} ref */
function referenceFault(ref) {
  const [page, anchor] = ref.split('#');
  if (!existsSync(join(ROOT, page))) return `${ref} names no file`;
  // An anchor names a heading: a renamed section would leave the statement with nothing behind it.
  if (anchor !== undefined && page.endsWith('.md') && !extractAnchors(join(ROOT, page)).has(anchor)) return `${ref} names no heading of ${page}`;
  return null;
}

/** The faults of the id, the class and the text of one statement, and for a claim of its carrier and its evidence.
 * @param {Record<string, string>} s */
function identityFaults(s) {
  const faults = [];
  const family = STATEMENT_FAMILIES.find((f) => f.form.test(s.id));
  if (!STATEMENT_CLASSES.has(s.class)) faults.push(`class ${s.class} is none of ${[...STATEMENT_CLASSES].join(', ')}`);
  if (!family) faults.push('the id is of no form: Cnn, B1.x, B2.x or P.<id>');
  else if (!family.classes.has(s.class)) faults.push(`class ${s.class} is not a class of its id (${[...family.classes].join(', ')})`);
  if (s.text.length < 10) faults.push('the text is empty');
  if (!CLAIM_CLASSES.has(s.class)) return faults;
  if (s.see === '-') faults.push('a claim names no evidence in see');
  for (const ref of [s.carrier, ...s.see.split(' ').filter((x) => x !== '-')]) {
    const fault = referenceFault(ref);
    if (fault) faults.push(fault);
  }
  return faults;
}

/** The faults of the declared stance, the level and the limit reference of one statement.
 * @param {Record<string, string>} s */
function stanceFaults(s) {
  const faults = [];
  if (!DECLARED_STANCES.has(s.declared)) faults.push(`declared ${s.declared} is none of limit, argued, -`);
  else if (s.declared !== '-' && s.level !== '-') faults.push(`declared ${s.declared}, so its level is -, not ${s.level}`);
  else if (s.declared === '-' && !COMPUTED_LEVELS.has(s.level)) faults.push(`level ${s.level} is none of ${[...COMPUTED_LEVELS].join(', ')}`);
  if (s.declared === 'limit' && s.limit_ref === '-') faults.push('a limit names no limit_ref');
  const fault = s.limit_ref === '-' ? null : referenceFault(s.limit_ref);
  if (fault) faults.push(fault);
  return faults;
}

/** The faults of every row of data/statements.tsv on its own: its width, its id given once, its identity, its stance.
 * @param {ReturnType<typeof readStatements>} rows */
function statementFaults(rows) {
  const seen = new Set();
  const faults = [];
  for (const { line, width, cells } of rows) {
    const own = width === STATEMENT_COLUMNS.length ? [...identityFaults(cells), ...stanceFaults(cells)] : [`${width} columns, not ${STATEMENT_COLUMNS.length}`];
    if (seen.has(cells.id)) own.push('the id is given twice');
    seen.add(cells.id);
    faults.push(...own.map((f) => `data/statements.tsv:${line}: ${cells.id}: ${f}`));
  }
  return faults;
}

/** The faults between the statements and the checks of data/checks.json that hold them.
 * @param {ReturnType<typeof readStatements>} rows */
function holdingFaults(rows) {
  const index = JSON.parse(readFileSync(join(ROOT, 'data', 'checks.json'), 'utf8'));
  assert.equal(index.schema, 'base.checks.v2', 'data/checks.json is not schema base.checks.v2: run npm run build');
  /** @type {Map<string, { id: string, run: unknown }[]>} */
  const holders = new Map();
  for (const c of index.checks) for (const id of c.holds) holders.set(id, [...(holders.get(id) ?? []), c]);
  const faults = [];
  for (const { line, cells: s } of rows) {
    const held = holders.get(s.id) ?? [];
    // A limit says what BASE does not do: a check that held it would claim the contrary.
    if (s.declared === 'limit' && held.length > 0) faults.push(`data/statements.tsv:${line}: ${s.id} is a limit, and ${held.map((c) => c.id).join(', ')} holds it`);
    if (CLAIM_CLASSES.has(s.class) && (s.level === 'tested' || s.level === 'proved') && !held.some((c) => c.run !== null)) faults.push(`data/statements.tsv:${line}: ${s.id} is ${s.level}, and no check of data/checks.json that runs holds it`);
  }
  return faults;
}

check('Statements registry data/statements.tsv: thirteen columns, ids unique and of their form, valid classes, stances and levels, carriers, evidence and limit references that stand; no check holds a limit, a tested or proved claim is held by a check that runs, and at least 20 claims', () => {
  const rows = readStatements();
  const faults = [...statementFaults(rows), ...holdingFaults(rows)];
  assert.equal(faults.length, 0, `fix data/statements.tsv, or the checks that hold its statements:\n${faults.join('\n')}`);
  const claims = rows.filter((r) => CLAIM_CLASSES.has(r.cells.class)).length;
  assert.ok(claims >= 20, `expected at least 20 statements of class robustness or scope in data/statements.tsv, got ${claims}`);
});

// The audit recipe of docs/team.md, section 7, and of its French pair: the worked example names a copy of the hut kept
// in Git as `hut`, agreed on 1 March and changed on 1 April by the sentence AUDIT_APRIL. Played as the page writes it on
// that copy, the git line names the commit of the date it gives, and the base line gives on it the texts `at` gave on
// 1 March, of which the page prints lines.
const AUDIT_PAGES = ['docs/team.md', 'docs/fr/equipe.md'];
const AUDIT_APRIL = 'Tell the cook in person.';
const AUDIT_RULE = 'verify with the kitchen before confirming half-board.';

/** The date, the address and the printed lines of the worked example of a page. @param {string} rel */
function auditRecipe(rel) {
  const text = readFileSync(join(ROOT, rel), 'utf8');
  const git = /^\$ R=\$\(git -C hut rev-list -1 --first-parent --before="([^"]+)" HEAD\)$/m.exec(text);
  const base = /^\$ base -C hut --state rev:\$R at (\S+)\n([\s\S]*?)^```/m.exec(text);
  assert.ok(git && base, `${rel}: no worked example of the audit recipe ($ R=$(git -C hut rev-list -1 --first-parent --before="<date>" HEAD), then $ base -C hut --state rev:$R at <address>)`);
  assert.ok(text.includes(AUDIT_APRIL), `${rel}: the worked example does not name the change of 1 April, "${AUDIT_APRIL}"`);
  return { date: git[1], address: base[1], shown: base[2].split('\n').filter((l) => l !== '') };
}

/** `base at <address>` on the hut, on the disk or on a revision. @param {string} hut @param {string} address @param {string} [rev] */
function auditAt(hut, address, rev) {
  const state = rev ? ['--state', `rev:${rev}`] : [];
  const human = spawnSync(process.execPath, [BASE_BIN, '-C', hut, ...state, 'at', address], { encoding: 'utf8', env: NO_HARNESS_ENV });
  const json = spawnSync(process.execPath, [BASE_BIN, '-C', hut, '--json', ...state, 'at', address], { encoding: 'utf8', env: NO_HARNESS_ENV });
  assert.equal(json.status, 0, `base at ${address} ${state.join(' ')}: ${json.stdout}${json.stderr}`);
  return { lines: human.stdout.split('\n'), texts: JSON.parse(json.stdout).result.texts };
}

/** A copy of the hut kept in Git: one commit on 1 March, the change of AUDIT_APRIL on 1 April. @param {string} address */
function auditHut(address) {
  const hut = join(mkdtempSync(join(tmpdir(), 'base20-doc-audit-')), 'hut');
  cpSync(join(ROOT, 'examples/mountain-hut'), hut, { recursive: true });
  /** @param {string[]} args @param {string} [date] */
  const git = (args, date) => {
    const r = gitIn(hut, args, { ...process.env, ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  git(['init', '-q']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'March'], '2026-03-01T09:00:00+01:00');
  const march = auditAt(hut, address).texts;
  const face = readFileSync(join(hut, 'AGENTS.md'), 'utf8');
  assert.ok(face.includes(AUDIT_RULE), `examples/mountain-hut/AGENTS.md no longer holds "${AUDIT_RULE}", the end of the rule the audit example changes`);
  writeFileSync(join(hut, 'AGENTS.md'), face.replace(AUDIT_RULE, `${AUDIT_RULE} ${AUDIT_APRIL}`));
  git(['commit', '-q', '-am', 'April'], '2026-04-01T09:00:00+02:00');
  return { hut, git, march };
}

check('docs/team.md and docs/fr/equipe.md, section 7: the audit recipe, played as written on a copy of the hut kept in Git, gives the texts of the date it names, and the page prints lines of that answer', () => {
  const [recipe, ...pairs] = AUDIT_PAGES.map(auditRecipe);
  for (const [i, pair] of pairs.entries()) assert.deepEqual(pair, recipe, `${AUDIT_PAGES[i + 1]}: the worked example differs from the one of ${AUDIT_PAGES[0]}`);
  const { hut, git, march } = auditHut(recipe.address);
  const past = auditAt(hut, recipe.address, git(['rev-list', '-1', '--first-parent', `--before=${recipe.date}`, 'HEAD']));
  assert.deepEqual(past.texts, march, `the recipe at ${recipe.date} does not give the texts of 1 March`);
  assert.ok(JSON.stringify(auditAt(hut, recipe.address).texts).includes(AUDIT_APRIL), 'without --state, at does not give the rule of 1 April: the example shows no change');
  const missing = recipe.shown.filter((l) => !past.lines.includes(l));
  assert.deepEqual(missing, [], `lines the page prints that the recipe does not: ${missing.join(' | ')}`);
});

const TRANSLATION_REVIEW_STATUSES = new Set(['reviewed', 'awaiting-native-review']);
const TRANSLATION_REVIEW_HEADER = 'file\tsha256\tstatus\treview\tdate\tnote';

/** @returns {string[]} */
function shippedTranslatedTables() {
  const prog = readdirSync(join(ROOT, 'data'))
    .filter((f) => /^messages-([a-z]{2,3})\.tsv$/.test(f) && f !== 'messages-en.tsv')
    .sort()
    .map((f) => `data/${f}`);
  const studio = readdirSync(join(ROOT, 'ui/studio'))
    .filter((f) => /^messages-studio\.([a-z]{2,3})\.tsv$/.test(f) && f !== 'messages-studio.en.tsv')
    .sort()
    .map((f) => `ui/studio/${f}`);
  return [...prog, ...studio];
}

/** @param {string} rel */
function sha256OfFile(rel) {
  return createHash('sha256').update(readFileSync(join(ROOT, rel))).digest('hex');
}

/** @param {string} line @param {number} num @param {Set<string>} seen */
function parseTranslationReviewRow(line, num, seen) {
  const cols = line.split('\t');
  if (cols.length !== 6) return { fault: `docs/reviews/translations.tsv:${num}: expected 6 tab-separated columns, got ${cols.length}`, file: null };
  const [file, sha, status, review, date] = cols;
  if (seen.has(file)) return { fault: `docs/reviews/translations.tsv:${num}: duplicate row for ${file}`, file };
  seen.add(file);
  if (!/^[0-9a-f]{64}$/.test(sha)) return { fault: `docs/reviews/translations.tsv:${num}: invalid sha256 for ${file}`, file };
  if (!TRANSLATION_REVIEW_STATUSES.has(status)) return { fault: `docs/reviews/translations.tsv:${num}: unknown status ${status} for ${file}`, file };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { fault: `docs/reviews/translations.tsv:${num}: invalid date ${date} for ${file}`, file };
  if (status === 'reviewed' && (!review.startsWith('docs/reviews/') || !existsSync(join(ROOT, review)))) {
    return { fault: `docs/reviews/translations.tsv:${num}: reviewed row for ${file} must name an existing file under docs/reviews/`, file };
  }
  // A review covers the bytes it read: a table changed since is reviewed again, or marked as awaiting its review.
  if (status === 'reviewed' && !readFileSync(join(ROOT, review), 'utf8').includes(sha)) {
    return { fault: `docs/reviews/translations.tsv:${num}: ${review} does not name the sha256 ${sha} of ${file}: review the table as it is now, or mark it awaiting-native-review`, file };
  }
  if (status === 'awaiting-native-review' && review !== 'pending-native-review') {
    return { fault: `docs/reviews/translations.tsv:${num}: awaiting-native-review row for ${file} must set review to pending-native-review`, file };
  }
  if (!existsSync(join(ROOT, file))) return { fault: `docs/reviews/translations.tsv:${num}: ${file} does not exist`, file };
  const actual = sha256OfFile(file);
  if (actual !== sha) return { fault: `docs/reviews/translations.tsv:${num}: ${file} has sha256 ${actual}, ledger records ${sha}`, file };
  return { fault: null, file };
}

check('Translation review ledger docs/reviews/translations.tsv: one current sha256 row per shipped translated table, with its review file or awaiting-native-review mark', () => {
  const ledger = join(ROOT, 'docs/reviews/translations.tsv');
  assert.ok(existsSync(ledger), 'docs/reviews/translations.tsv is missing: add one row per shipped translated table with its sha256 and review status');
  const lines = readFileSync(ledger, 'utf8').trimEnd().split('\n');
  assert.equal(lines[0], TRANSLATION_REVIEW_HEADER, `docs/reviews/translations.tsv:1 must be "${TRANSLATION_REVIEW_HEADER}"`);
  /** @type {Set<string>} */
  const seen = new Set();
  const faults = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i] || lines[i].startsWith('#')) continue;
    const { fault } = parseTranslationReviewRow(lines[i], i + 1, seen);
    if (fault) faults.push(fault);
  }
  const shipped = new Set(shippedTranslatedTables());
  for (const rel of shipped) if (!seen.has(rel)) faults.push(`docs/reviews/translations.tsv: missing row for shipped table ${rel} (sha256 ${sha256OfFile(rel)})`);
  for (const rel of seen) if (!shipped.has(rel)) faults.push(`docs/reviews/translations.tsv: ${rel} is not a shipped translated table`);
  assert.deepEqual(faults, [], `docs/reviews/translations.tsv has ${faults.length} fault(s):\n${faults.join('\n')}`);
});

console.log(`\nDOCS VERIFICATION SUMMARY: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
