#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","files"],"mechanism":["recursive-parts"]},"title":{"en":"Converter suite (`test/test-from-1.mjs`): the two 1.5.3 folders worked through in the specification (\"Coming from the last public release\"), the old `CLAUDE.md`, carried texts that still name `.ai/`, the refusals of the converter with the hint for a workspace (`base.workspace.json`), a bundle with no dependency.","fr":"Suite du convertisseur (`test/test-from-1.mjs`): les deux dossiers 1.5.3 traités en exemple dans la spécification (section «Coming from the last public release», venir de la dernière publication), l'ancien `CLAUDE.md`, les textes repris qui nomment encore `.ai/`, les refus du convertisseur avec l'indice pour un espace de travail (`base.workspace.json`), un paquet sans dépendance."}}
// The converter dist/base-from-1.mjs (program §9, §10.2 "the converter"): the two worked examples of 9.4 on the
// folders of 1.5.3 held in test/fixtures/folders-1.5.3.json, the line 1 folder of test/fixtures/line-1.json against
// what the reader of draft 2 read on it, the print and the yes (a first call writes nothing, the call with its witness
// writes), the old CLAUDE.md, carried texts that still name a path below .ai/, links and code spans, tools with no
// `Effect:` line, the pins and records the last step μ leaves, the refusals of 9.1 with the hint for a workspace, and
// a bundle with no dependency.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT as ROOT, createSuite, runBase } from './lib/harness.mjs';
import {
  FROM1_BIN, convert as convertIn, convertAndKeep as keepIn, factsOf, fsyncProbe, listBlock, refusalOf, reportOf, rowsOf, treeDigest, writeTree,
} from './lib/from-1.mjs';
import { WITNESS_DIGITS } from '../src/core/witness.mjs';

/** @type {{ folders: Record<string, Record<string, string>> }} */
const FIXTURE = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'folders-1.5.3.json'), 'utf8'));
/** @type {{ files: Record<string, string>, draft2: { ways: string[], need: Record<string, string[]>, know_how: string[], follows: string[][] } }} */
const LINE_1 = JSON.parse(readFileSync(join(ROOT, 'test', 'fixtures', 'line-1.json'), 'utf8'));

// The cases this file declares, one `  await test(` each: the summary says how many ran of them, and
// test/test-all.mjs fails a run that ran fewer. A case that needs symbolic links is skipped, with this reason, where
// the system makes none for this process (Windows without the privilege).
const NO_LINKS = 'symbolic links cannot be made here (Windows without the privilege to make them)';
const NO_LINE_ENDING_NAMES = 'a name cannot hold a line ending here (Windows)';
const { test, finish, skip } = createSuite({ summary: 'FROM-1 SUMMARY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, allowedSkips: [NO_LINKS, NO_LINE_ENDING_NAMES] });

const work = mkdtempSync(join(tmpdir(), 'base-from-1-'));

function writeFolder(/** @type {string} */ name, at = work) {
  return writeTree(join(at, name), FIXTURE.folders[name]);
}

const convert = (/** @type {string[]} */ args, cwd = work) => convertIn(args, cwd);
const convertAndKeep = (/** @type {string[]} */ args, cwd = work) => keepIn(args, cwd);

function base(/** @type {string[]} */ args) {
  return runBase(args);
}

/**
 * What `check` answers on a folder, as JSON.
 * @param {string} dir
 * @returns {{ state: unknown[], result: { findings: string[][] } }}
 */
const checkOf = (dir) => JSON.parse(base(['-C', dir, '--json', 'check']).stdout);
/**
 * The addresses `find` gives on a folder.
 * With no words, every way of working offered (a filter, since find takes a word or a filter). @param {string} dir @param {string[]} [words]
 * @returns {string[]}
 */
const foundIn = (dir, words = []) => JSON.parse(base(['-C', dir, '--json', 'find', ...(words.length ? words : ['--kind', 'way of working', '--limit', '1000'])]).stdout).result.rows.map((/** @type {any} */ e) => e.address);

/**
 * The table of the converter's sentences, by language and id (src/from-1/sentences.mjs). Read when a case needs it, so
 * that a converter without it fails those cases and no other.
 * @returns {Promise<Record<string, Record<string, string>>>}
 */
const sentences = async () => (await import(new URL('../src/from-1/sentences.mjs', import.meta.url).href)).SENTENCES;
const PLACE = /\{[a-z][a-z0-9_]*\}/g;
/** The answer of a call made with `--json`. @param {{ stdout: string }} call @returns {any} */
const envOf = (call) => JSON.parse(call.stdout);
/** Every sentence a row gives, whatever the values of its places. @param {string} row */
const rowRe = (row) => new RegExp(`^${row.split(PLACE).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\S]*')}$`);
/** The runs of two words or more that a row prints whatever its values, outside its places and its code spans. @param {string} row */
const fixedRuns = (row) => row.replace(/`[^`]*`/g, '\0').replace(PLACE, '\0').split('\0').map((s) => s.trim()).filter((s) => s.split(/\s/).filter((w) => /\p{L}/u.test(w)).length >= 2);
/** The file of the kernel of a language, as data/kernels.tsv gives it, and its text. @param {string} lang @param {boolean} pages */
function kernelText(lang, pages) {
  const rows = readFileSync(join(ROOT, 'data', 'kernels.tsv'), 'utf8').split('\n').slice(1).filter(Boolean).map((l) => l.split('\t'));
  const row = rows.find(([file, language]) => language === lang && file.startsWith('kernel.pages.') === pages);
  assert.ok(row, `data/kernels.tsv holds no ${pages ? 'pages variant' : 'kernel'} in ${lang}`);
  return readFileSync(join(ROOT, 'data', row[0]), 'utf8');
}
/** The paths of every file below a folder, `/` between names, sorted. @param {string} dir @returns {string[]} */
function filesBelow(dir, prefix = '') {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((e) => {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    return e.isDirectory() ? filesBelow(dir, rel) : [rel];
  }).sort();
}
// The head texts that the bootstrap of 1.5.3 generated at the root, each holding the mark, as test texts.
const MARK_LINE = '<!-- BASE:generated · Généré par `base build bootstrap --write`. -->';
const HEADS_1 = {
  'AGENTS.md': `# Agents\n\n${MARK_LINE}\n\nLis \`.ai/routing/index.md\`.\n`,
  'CLAUDE.md': `# BASE\n\n${MARK_LINE}\n\n@.ai/routing/index.md\n`,
  'BASE_BOOTSTRAP.md': `# BASE: bootstrap générique\n\n${MARK_LINE}\n\nLis \`.ai/routing/index.md\`.\n`,
  '.cursor/rules/assistant.mdc': `---\ndescription: BASE\nalwaysApply: true\n---\n\n${MARK_LINE}\n\nLis \`.ai/routing/index.md\`.\n`,
};
/** The root that the `start` of the 2.0 pre-release wrote, with its kernel of test/oracle/draft-2/, and what follows. */
const preReleaseRoot = (/** @type {string} */ title, /** @type {boolean} */ pages, rest = '') =>
  `# ${title}\nBASE: 2.0.${pages ? ' Views: pages-3.' : ''}\n\n${readFileSync(join(ROOT, 'test', 'oracle', 'draft-2', pages ? 'kernel.pages-3.en.md' : 'kernel.none.en.md'), 'utf8')}${rest}`;

// Skips the case where this process cannot make a symbolic link; any other error of the probe fails it. The probe is
// a link to a folder, which Windows makes as a link of folders: unlinkSync removes it on every system, where rmSync
// refuses it there as a folder.
function linksOrSkip(/** @type {string} */ dir) {
  const probe = join(dir, '.link-probe');
  try {
    symlinkSync(dir, probe);
  } catch (/** @type {any} */ err) {
    if (err.code === 'EPERM' || err.code === 'ENOSYS') skip(NO_LINKS);
    throw err;
  }
  unlinkSync(probe);
}

try {
  await test('Example V1: starter-perso, counts, lists and files of program 9.4', async () => {
    const table = await sentences();
    writeFolder('starter-perso');
    const r = convertAndKeep(['starter-perso', '--out', 'new-v1']);
    assert.equal(r.stderr, '');
    assert.deepEqual(r.stdout.split('\n').slice(0, 4), [
      'files read: 10',
      'files carried: 7',
      'files not carried: 3',
      'files written: 11',
    ]);
    assert.deepEqual(listBlock(r.stdout, 'carried'), [
      'carried: 9',
      '  .ai/agents/concierge-base/AGENT.md  concierge-base/AGENTS.md  agent: title and description',
      '  .ai/agents/concierge-base/AGENT.md  concierge-base/about.md  agent: the rest, as information',
      '  .ai/agents/concierge-base/skills/processes/accueil/SKILL.md  concierge-base/accueil/SKILL.md  process',
      '  .ai/agents/mon-assistant/AGENT.md  mon-assistant/AGENTS.md  agent: title and description',
      '  .ai/agents/mon-assistant/AGENT.md  mon-assistant/about.md  agent: the rest, as information',
      '  .ai/routing/route-tests.json  examples.md  route tests',
      '  AGENTS.md  about.md  copied; code spans that name carried files made links',
      '  CLAUDE.md  CLAUDE.md  copied',
      '  README.md  README.md  copied; code spans that name carried files made links',
    ]);
    assert.deepEqual(listBlock(r.stdout, 'questions'), [
      'questions: 7',
      '  1  1  concierge-base/about.md  each block of these instructions: a rule (with which condition), a step of one way of working, a part of the description, or prose to keep',
      '  2  3  concierge-base/accueil/SKILL.md  avoid when: Une tâche métier précise que votre assistant sait déjà mener.',
      '  3  1  mon-assistant/about.md  each block of these instructions: a rule (with which condition), a step of one way of working, a part of the description, or prose to keep',
      '  4  9  -  the fallback was `concierge-base/accueil`: keep it as the way of working for a request that nothing fits, or drop it',
      `  5  10  -  ${table.en['question kernel']}`,
      '  6  1  about.md  the old entry file: keep as information, or drop',
      '  7  1  CLAUDE.md  `CLAUDE.md` does not import `AGENTS.md`, and imports `.ai/agents/mon-assistant/AGENT.md`, which the new folder does not have: add the line `@AGENTS.md`, keep or drop the rest',
    ]);
    const progSpec = readFileSync(join(ROOT, 'specs/program.md'), 'utf8');
    const sec94 = progSpec.slice(progSpec.indexOf('\n### 9.4 Two worked examples\n'), progSpec.indexOf('\n## 10. '));
    const v1NotCarried = Number(sec94.match(/`not_carried` has (\d+) entries/)?.[1]);
    const notCarried = listBlock(r.stdout, 'not carried');
    assert.equal(notCarried.length, v1NotCarried + 1);
    const v1HeaderEntries = v1NotCarried - 3;
    assert.equal(notCarried.filter((l) => l.includes('  header value ')).length, v1HeaderEntries);
    for (const line of [
      '  .ai/base.mjs  generated or of the old program',
      '  .cursor/rules/assistant.mdc  a dot name',
      '  base.config.json  configuration of the old program',
    ]) assert.ok(notCarried.includes(line), line);
    assert.ok(!notCarried.some((l) => l.includes('status')), 'status is preserved, never listed');

    const out = join(work, 'new-v1');
    assert.equal(
      readFileSync(join(out, 'concierge-base/accueil/SKILL.md'), 'utf8').split('\n').slice(0, 9).join('\n'),
      [
        '---',
        'name: accueil',
        'description: "Accueillir et orienter quand l\'utilisateur est perdu ou pose une question générale. Quand l\'utilisateur demande de l\'aide ou le menu d\'options."',
        'allowed-tools: Read',
        'argument-hint: "[ce que cherche l\'utilisateur, si connu]"',
        'user-invocable: true',
        'status: active',
        '---',
        '# Accueil',
      ].join('\n'),
    );
    assert.equal(
      readFileSync(join(out, 'mon-assistant/AGENTS.md'), 'utf8'),
      '# Mon assistant\nMeta: status: active\n\nVotre assistant de travail personnel: précisez son rôle au fil de l\'usage.\nQuand le travail concerne votre activité personnelle.\n',
    );
    assert.equal(readFileSync(join(out, 'examples.md'), 'utf8'), '- Combien coûte un vol pour Tokyo ? => none\n');
    assert.equal(
      readFileSync(join(out, 'concierge-base/examples.md'), 'utf8'),
      '- Quelles sont mes options? => accueil\n- Montre-moi le menu d\'aide => accueil\n',
    );
    assert.equal(readFileSync(join(out, 'CLAUDE.md'), 'utf8'), FIXTURE.folders['starter-perso']['CLAUDE.md']);
    assert.ok(readFileSync(join(out, 'AGENTS.md'), 'utf8').startsWith('# starter-perso\nBASE: 2.0.\n\n'));

    const c = base(['-C', out, '--json', 'check']);
    assert.equal(c.status, 0, c.stdout);
    const cj = JSON.parse(c.stdout);
    // The state line of 2.0 (program 2.6, fact 4). N406 is withdrawn; `allowed-tools` kept from the old header is
    // carried as written, with the notice N413 that says no harness permission is granted by it.
    assert.deepEqual(cj.state, ['valid']);
    assert.deepEqual(cj.result.findings.map((/** @type {{ place: string, code: string }} */ f) => [f.place, f.code]), [['concierge-base/accueil/SKILL.md', 'N413']]);

    const f = base(['-C', out, '--json', 'find', '--meta', 'status=active']);
    assert.equal(f.status, 0, f.stdout);
    assert.deepEqual(JSON.parse(f.stdout).result.rows.map((/** @type {{ address: string }} */ e) => e.address), ['concierge-base', 'concierge-base/accueil', 'mon-assistant']);
  });

  await test('Example V2: assistant-devis, counts, questions, tools and documents of program 9.4', () => {
    writeFolder('assistant-devis');
    const r = convertAndKeep(['assistant-devis', '--out', 'new-v2', '--json']);
    const env = JSON.parse(r.stdout);
    assert.equal(env.operation, 'from-1');
    assert.equal(env.result.written, 'yes');
    assert.deepEqual(Object.keys(env.arguments), ['folder', 'out', 'expect']);
    assert.deepEqual([env.arguments.folder, env.arguments.out], ['assistant-devis', 'new-v2']);
    assert.equal(env.state, null);
    assert.equal(env.digest, null);
    const res = env.result;
    assert.deepEqual(
      [res.files_read, res.files_carried, res.files_not_carried, res.files_written, res.carried.length, res.questions.length, res.not_carried.length],
      [32, 28, 4, 33, 31, 27, 60],
    );
    /** @type {Record<number, number>} */
    const kinds = {};
    for (const q of res.questions) kinds[q.kind] = (kinds[q.kind] || 0) + 1;
    assert.deepEqual(kinds, { 1: 4, 2: 4, 3: 8, 6: 4, 9: 1, 10: 1, 11: 5 });
    assert.deepEqual(res.questions.filter((/** @type {{ kind: number }} */ q) => q.kind === 6).map((/** @type {{ number: number, kind: number, after: string | null }} */ q) => [q.number, q.kind, q.after]), [
      [11, 6, 'assistant-devis/nouveau-devis/SKILL.md'],
      [12, 6, 'assistant-devis/nouveau-devis/SKILL.md'],
      [13, 6, 'assistant-devis/nouveau-devis/SKILL.md'],
      [14, 6, 'assistant-devis/nouveau-devis/SKILL.md'],
    ]);
    // A tool is named by the `id` of its old sheet and by its address in the new folder, which `at` opens. Its first
    // question proposes `Effect: (none)`, the one line the converter does not write itself (obligation 4).
    assert.match(res.questions[10].text, /^tool `calculer-devis` at `assistant-devis\/nouveau-devis#tool-calculer-un-devis`: it has no `Effect:` line, so what a call changes is `unknown` \(N407\); 1\.5\.3 asked for a yes before each call/);
    assert.ok(res.questions[10].text.includes('`Effect: (none)` only if a call changes nothing'));
    assert.equal(res.questions[13].text, 'tool `exporter-pdf-devis` at `assistant-devis/nouveau-devis#tool-exporter-un-devis-en-pdf`: its `Input:` lines with their types, and at least one example');
    // One question per carried text that still names a path below `.ai/`, after the other questions of its file.
    assert.deepEqual(res.questions.filter((/** @type {{ kind: number }} */ q) => q.kind === 11).map((/** @type {{ number: number, after: string | null }} */ q) => [q.number, q.after]), [
      [2, 'assistant-devis/about.md'],
      [5, 'assistant-devis/journal/SKILL.md'],
      [10, 'assistant-devis/configuration/SKILL.md'],
      [20, 'assistant-devis/nouveau-devis/SKILL.md'],
      [23, 'README.md'],
    ]);
    assert.equal(res.questions[19].text, 'the text names paths below `.ai/`, which the new folder does not have: `.ai/journal/` (now `journal/`)');
    assert.equal(res.questions[22].text, 'the text names paths below `.ai/`, which the new folder does not have: `.ai/agents/assistant-devis/` (now `assistant-devis/`), `.ai/routing/`, `.ai/base.mjs`');
    assert.deepEqual([res.questions[26].kind, res.questions[26].after], [1, 'CLAUDE.md']);
    const progSpec = readFileSync(join(ROOT, 'specs/program.md'), 'utf8');
    const sec94 = progSpec.slice(progSpec.indexOf('\n### 9.4 Two worked examples\n'), progSpec.indexOf('\n## 10. '));
    const v2HeaderValues = Number(sec94.match(/, (\d+) header values \(the five engine keys/)?.[1]);
    assert.equal(res.not_carried.filter((/** @type {{ reason: string }} */ e) => e.reason.startsWith('header value ')).length, v2HeaderValues);
    for (const entry of [
      ['.ai/routing/route-tests.json', 'a test with the outcome `needs_clarification`, which 2.0 does not have: modifier un devis existant de Dupont'],
      ['.ai/routing/route-tests.json', 'a test with the outcome `ambiguous`, which 2.0 does not have: audit de mon assistant devis'],
      ['.ai/agents/assistant-devis/templates/devis_v1.md', 'header value keywords: devis, template, trame'],
      ['.ai/journal/.gitkeep', 'a dot name'],
    ]) assert.ok(res.not_carried.some((e) => e.before === entry[0] && e.reason === entry[1]), entry.join(' '));
    assert.ok(res.carried.some((e) => e.before === '.ai/agents/assistant-devis/tools/calculer-devis_v1.py' && e.after === 'assistant-devis/nouveau-devis/calculer-devis_v1.py'));
    // The route tests have one entry per examples file they gave a line.
    assert.deepEqual(res.carried.filter((e) => e.before === '.ai/routing/route-tests.json').map((e) => e.after), ['assistant-devis/examples.md', 'examples.md']);

    const out = join(work, 'new-v2');
    const at = base(['-C', out, '--json', 'at', 'assistant-devis/nouveau-devis#tool-calculer-un-devis']);
    assert.equal(at.status, 0, at.stdout);
    const skill = readFileSync(join(out, 'assistant-devis/nouveau-devis/SKILL.md'), 'utf8');
    assert.ok(skill.includes('\nÉcris une entrée dans `.ai/journal/` selon la compétence `journal`.\n'), 'the text of the person is not rewritten');
    assert.ok(skill.endsWith([
      'Uses [entreprise/conditions-generales.md](../../entreprise/conditions-generales.md).',
      '',
      '## Tool: Calculer un devis',
      'Script: calculer-devis_v1.py',
      '',
      'Recalculer les lignes, remises, TVA et totaux d\'un devis JSON local.',
      '',
      '## Tool: Exporter un devis en PDF',
      'Script: exporter-pdf_v1.py',
      '',
      'Générer un PDF de devis à partir d\'un devis JSON local.',
      '',
    ].join('\n')), skill.slice(-600));
    assert.ok(readFileSync(join(out, 'catalogue/regles-tarification.md'), 'utf8').startsWith([
      '---',
      'description: Tarifs, remises, suppléments et règles de calcul applicables aux devis.',
      'status: active',
      'title: Règles de tarification',
      '---',
      '# Règles de tarification',
      '',
    ].join('\n')));

    const c = base(['-C', out, '--json', 'check']);
    assert.equal(c.status, 0, c.stdout);
    const cj = JSON.parse(c.stdout);
    assert.deepEqual(cj.state, ['valid']);
    // No `Effect:` line is written: each tool is `unknown`, with its notice N407.
    assert.ok(!skill.includes('Effect:'), 'the converter writes no Effect: line');
    assert.deepEqual(cj.result.findings.map((f) => [f.place, f.code]), [
      ...['communication', 'journal', 'marqueurs'].map((n) => [`assistant-devis/${n}`, 'N405']),
      ['assistant-devis/nouveau-devis#tool-calculer-un-devis', 'N407'],
      ['assistant-devis/nouveau-devis#tool-exporter-un-devis-en-pdf', 'N407'],
      ...['communication', 'configuration', 'journal', 'marqueurs', 'metier-devis', 'nouveau-devis'].map((n) => [`assistant-devis/${n}/SKILL.md`, 'N413']),
      ['concierge-base/accueil/SKILL.md', 'N413'],
    ]);
    // A competence is followed only: its skill file carries the mark and no `base-kind`, and the way of working that
    // linked it follows it by a `Follows:` line, which μ writes as the last step of the converter (program 9.2).
    const metier = readFileSync(join(out, 'assistant-devis/metier-devis/SKILL.md'), 'utf8');
    assert.ok(!metier.includes('base-kind') && /\n# [^\n]*\nUse when: \(followed only\)\n/.test(metier), metier.slice(0, 400));
    assert.ok(skill.includes('\nFollows: ../metier-devis\n'), skill.slice(0, 600));
    assert.ok(!base(['-C', out, 'facts']).stdout.includes('"N419"'), 'no link to a way of working followed only is left without its Follows: line');
    const f = base(['-C', out, '--json', 'find', '--meta', 'status=active']);
    assert.equal(f.status, 0, f.stdout + f.stderr);
    const activeMetaCount = base(['-C', out, 'facts']).stdout.split('\n').filter((l) => l.includes('"meta"') && l.includes('"status"') && l.includes('"active"')).length;
    assert.equal(JSON.parse(f.stdout).result.rows.length, activeMetaCount);
  });

  await test('The text form is the rendering of the envelope (program 2.3)', () => {
    writeFolder('starter-perso', join(work, 'text-form'));
    const text = convert(['text-form/starter-perso', '--out', 'new-v1-text']);
    assert.equal(text.status, 0, text.stderr);
    const asJson = convert(['text-form/starter-perso', '--out', 'new-v1-json', '--json']);
    assert.equal(asJson.status, 0, asJson.stdout + asJson.stderr);
    const json = JSON.parse(asJson.stdout);
    assert.ok(text.stdout.includes(`not carried: ${json.result.not_carried.length}\n`));
    for (const e of json.result.not_carried) assert.ok(text.stdout.includes(`\n  ${e.before}  ${e.reason}\n`), `${e.before}  ${e.reason}`);
  });

  await test('A symbolic link is listed, neither read nor followed, and the .git of a repository is not read (program 9.1, 9.2)', () => {
    linksOrSkip(work);
    const dir = writeFolder('starter-perso', join(work, 'with-links'));
    const outside = join(work, 'outside-the-folder');
    mkdirSync(outside);
    writeFileSync(join(outside, 'note.md'), '# Note\n');
    symlinkSync(join(outside, 'note.md'), join(dir, 'note-link.md'));
    symlinkSync(outside, join(dir, '.ai', 'agents', 'folder-link'));
    mkdirSync(join(dir, '.git'));
    writeFileSync(join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    const r = convert(['with-links/starter-perso', '--out', 'new-links', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const res = reportOf(r);
    assert.deepEqual([res.files_read, res.files_carried, res.files_not_carried, res.files_written], [12, 7, 5, 11]);
    const links = res.not_carried.filter((e) => e.reason === 'a link, not read').map((e) => e.before);
    assert.deepEqual(links, ['.ai/agents/folder-link', 'note-link.md']);
    assert.ok(!res.not_carried.some((e) => e.before.startsWith('.git')), 'nothing of .git is listed');
    assert.ok(!existsSync(join(work, 'new-links', 'note-link.md')));
    assert.ok(!existsSync(join(work, 'new-links', 'folder-link')));
  });

  await test('Refusals of program 9.1: exit 2 or 3, nothing written, the folder read unchanged', () => {
    linksOrSkip(work);
    const here = join(work, 'refusals');
    const read = writeFolder('starter-perso', here);
    const before = treeDigest(read);
    const refused = (args, code, cause, argument, exit = 2) => {
      const r = convert([...args, '--json'], here);
      assert.equal(r.status, exit, r.stdout + r.stderr);
      const env = JSON.parse(r.stdout);
      assert.deepEqual([env.refusal.code, env.refusal.cause, env.refusal.argument], [code, cause, argument]);
      assert.equal(env.exit, exit);
      if (cause === 'not 1.5.3') assert.deepEqual(env.result, { hint: null });
      else assert.equal(env.result, null);
    };

    mkdirSync(join(here, 'taken'));
    writeFileSync(join(here, 'taken', 'note.txt'), 'kept\n');
    refused(['starter-perso', '--out', 'taken'], 'R01', 'exists', 'taken');
    assert.deepEqual(readdirSync(join(here, 'taken')), ['note.txt']);
    assert.equal(readFileSync(join(here, 'taken', 'note.txt'), 'utf8'), 'kept\n');

    refused(['starter-perso', '--out', 'starter-perso/new'], 'R01', 'inside', 'starter-perso/new');
    symlinkSync(read, join(here, 'link-to-read'));
    refused(['starter-perso', '--out', 'link-to-read/new'], 'R01', 'inside', 'link-to-read/new');

    mkdirSync(join(here, 'folder-2.0'));
    writeFileSync(join(here, 'folder-2.0', 'AGENTS.md'), '# Folder\nBASE: 2.0.\n');
    refused(['folder-2.0', '--out', 'new-20'], 'R01', 'not 1.5.3', 'folder-2.0');
    refused(['no-such-folder', '--out', 'new-none'], 'R01', 'not 1.5.3', 'no-such-folder');

    const bad = writeFolder('starter-perso', join(here, 'bad-utf8'));
    writeFileSync(join(bad, 'notes.md'), Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a]));
    refused(['bad-utf8/starter-perso', '--out', 'new-bad'], 'R04', 'not read', 'notes.md', 3);

    const twice = writeFolder('starter-perso', join(here, 'one-path'));
    writeFileSync(join(twice, 'about.md'), '# About\n');
    refused(['one-path/starter-perso', '--out', 'new-one-path'], 'R01', 'same path', 'about.md');

    for (const out of ['starter-perso/new', 'new-20', 'new-none', 'new-bad', 'new-one-path']) {
      assert.ok(!existsSync(join(here, out)), `${out} was written`);
    }
    assert.equal(treeDigest(read), before, 'the folder read changed');

    const text = convert(['starter-perso', '--out', 'taken'], here);
    assert.equal(text.stdout, '');
    assert.equal(text.stderr, 'refused: R01 exists: The new folder exists. Nothing was written. taken\n');
  });

  await test('The old CLAUDE.md: a generated one is replaced by @AGENTS.md, one written by hand is kept and asked about (program 9.2, 9.3)', () => {
    const variant = (name, claude) => {
      const dir = writeFolder('starter-perso', join(work, name));
      writeFileSync(join(dir, 'CLAUDE.md'), claude);
      const r = convertAndKeep([`${name}/starter-perso`, '--out', `new-${name}`, '--json']);
      return { res: JSON.parse(r.stdout).result, out: join(work, `new-${name}`) };
    };
    const onClaude = (res) => res.questions.filter((q) => q.after === 'CLAUDE.md').map((q) => [q.kind, q.text]);

    // Generated by 1.x: its routing instructions name files the new folder does not have.
    const generated = variant('claude-generated', '# BASE\n\n<!-- BASE:generated · Généré par `base build bootstrap --write`. -->\n\n@.ai/routing/index.md\n\nLis `.ai/routing/index.md`.\n');
    assert.ok(generated.res.not_carried.some((e) => e.before === 'CLAUDE.md' && e.reason === 'generated: it holds the mark'));
    assert.ok(!generated.res.carried.some((e) => e.before === 'CLAUDE.md'));
    assert.deepEqual(onClaude(generated.res), []);
    assert.equal(readFileSync(join(generated.out, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n');
    assert.deepEqual([generated.res.files_carried, generated.res.files_not_carried, generated.res.files_written], [6, 4, 11]);
    assert.equal(base(['-C', generated.out, 'check']).status, 0);

    // Written by hand: kept byte for byte, with a question that says what it does not import and what it imports in vain.
    assert.deepEqual(onClaude(variant('claude-root', '@AGENTS.md\n').res), []);
    assert.deepEqual(onClaude(variant('claude-absent', '@AGENTS.md\n@notes/absent.md\n@README.md\n').res), [
      [1, '`CLAUDE.md` imports `notes/absent.md`, which the new folder does not have: point each to a file of the new folder, or drop it'],
    ]);
    const prose = variant('claude-prose', '# Notes\n\nLe journal est dans `.ai/journal/`; `@.ai/x.md` est du code.\n\n```\n@.ai/agents/y/AGENT.md\n```\n');
    assert.deepEqual(onClaude(prose.res), [
      [11, 'the text names paths below `.ai/`, which the new folder does not have: `.ai/journal/` (now `journal/`), `.ai/x.md`, `.ai/agents/y/AGENT.md`'],
      [1, '`CLAUDE.md` does not import `AGENTS.md`: add the line `@AGENTS.md`, keep or drop the rest'],
    ]);
    assert.equal(prose.res.questions.at(-1).after, 'CLAUDE.md', 'the question of the old CLAUDE.md closes the list');
    assert.equal(readFileSync(join(prose.out, 'CLAUDE.md'), 'utf8'), readFileSync(join(work, 'claude-prose', 'starter-perso', 'CLAUDE.md'), 'utf8'));
    assert.deepEqual(onClaude(variant('claude-two', '@.ai/agents/mon-assistant/AGENT.md\n@.ai/routing/index.md\n').res), [
      [1, '`CLAUDE.md` does not import `AGENTS.md`, and imports `.ai/agents/mon-assistant/AGENT.md` and `.ai/routing/index.md`, which the new folder does not have: add the line `@AGENTS.md`, keep or drop the rest'],
    ]);
  });

  await test('A carried text that still names a path below .ai/ raises one question, and is not rewritten (program 9.3, kind 11)', () => {
    const dir = writeFolder('starter-perso', join(work, 'old-paths'));
    const doc = '# Notes\n\nVoir [la note](.ai/journal/a.md), `.ai/base.mjs` et `.ai/agents/mon-assistant/AGENT.md`.\nLancer `node .ai/base.mjs route`: .ai/journal/a.md.\n';
    writeFileSync(join(dir, 'notes.md'), doc);
    writeFileSync(join(dir, 'outil.sh'), 'cat .ai/feedback/x.md\nls docs.ai/x a/.ai/y\n');
    writeFileSync(join(dir, 'image.bin'), Buffer.from([0xff, 0x2e, 0x61, 0x69, 0x2f, 0x78]));
    const r = convertAndKeep(['old-paths/starter-perso', '--out', 'new-old-paths', '--json']);
    const res = reportOf(r);
    const k11 = res.questions.filter((q) => q.kind === 11).map((q) => [q.after, q.text]);
    assert.deepEqual(k11, [
      ['notes.md', 'the text names paths below `.ai/`, which the new folder does not have: `.ai/journal/a.md` (now `journal/a.md`), `.ai/base.mjs`'],
      ['outil.sh', 'the text names paths below `.ai/`, which the new folder does not have: `.ai/feedback/x.md` (now `feedback/x.md`)'],
    ]);
    // The code span that named the agent became a link to where its text now is, and asks nothing.
    const written = readFileSync(join(work, 'new-old-paths', 'notes.md'), 'utf8');
    assert.equal(written, doc.replace('`.ai/agents/mon-assistant/AGENT.md`', '[.ai/agents/mon-assistant/AGENT.md](mon-assistant/about.md)'));
    // The questions of a file read stand together, in the order of the old paths (program §9.3, Every question to
    // the person).
    const order = res.questions.map((q) => q.after);
    assert.ok(order.indexOf('notes.md') > order.indexOf('mon-assistant/about.md') && order.indexOf('outil.sh') > order.indexOf('notes.md'));
  });

  await test('A workspace of 1.x is refused with a hint that names its roots (program 9.1)', () => {
    const ws = join(work, 'agence');
    writeFolder('starter-perso', join(ws, 'clients'));
    writeFileSync(join(ws, 'base.workspace.json'), JSON.stringify({ schema_version: 'base.workspace.v1', roots: [{ id: 'a', path: 'clients/starter-perso' }, { id: 'b', path: './clients/autre' }] }));
    const sentence = 'The folder read is a workspace of 1.x: each of its roots is converted alone, by one call each.';
    const j = convert(['agence', '--out', 'new-agence', '--json']);
    assert.equal(j.status, 2);
    const env = JSON.parse(j.stdout);
    assert.deepEqual([env.refusal.code, env.refusal.cause], ['R01', 'not 1.5.3']);
    assert.deepEqual(env.result, { hint: `${sentence} Its roots: agence/clients/starter-perso, agence/clients/autre.` });
    const t = convert(['agence', '--out', 'new-agence']);
    assert.equal(t.stdout, `hint: ${sentence} Its roots: agence/clients/starter-perso, agence/clients/autre.\n`);
    assert.equal(t.stderr, 'refused: R01 not 1.5.3: The folder read holds no `.ai/agents`. Nothing was written. agence\n');
    assert.ok(!existsSync(join(work, 'new-agence')));
    // The hint names a root that converts.
    assert.equal(convert(['agence/clients/starter-perso', '--out', 'new-agence-root']).status, 0);

    writeFileSync(join(ws, 'base.workspace.json'), '{ not json');
    const broken = convert(['agence', '--out', 'new-agence', '--json']);
    assert.equal(broken.status, 2, broken.stdout + broken.stderr);
    assert.deepEqual(JSON.parse(broken.stdout).result, { hint: sentence });
  });

  // Every key of a header is used, preserved or listed (program §9.2, Every mapping, Header values). A key named
  // `__proto__` is a key like any other, at the top of the header and inside a map: it has no written form, so it is
  // listed with its value.
  await test('A header key named __proto__ is listed under not_carried with its value, alone and inside a map (program 9.2, Header values)', () => {
    const dir = writeFolder('starter-perso', join(work, 'proto-key'));
    const agent = join(dir, '.ai/agents/concierge-base/AGENT.md');
    writeFileSync(agent, readFileSync(agent, 'utf8').replace('status: active\n', 'status: active\n__proto__: kept\nextra:\n  __proto__: inner\n  a: b\n'));
    const r = convertAndKeep(['proto-key/starter-perso', '--out', 'new-proto-key', '--json']);
    const rows = reportOf(r).not_carried.filter((e) => e.before === '.ai/agents/concierge-base/AGENT.md').map((e) => e.reason);
    assert.ok(rows.includes('header value __proto__: kept'), rows.join(' | '));
    assert.ok(rows.includes('header value extra: {"__proto__":"inner","a":"b"}'), rows.join(' | '));
    assert.ok(readFileSync(join(work, 'new-proto-key', 'concierge-base', 'AGENTS.md'), 'utf8').includes('Meta: status: active\n'), 'the keys beside it are still preserved');
  });

  await test('The line 1 folder: valid, each of its 24 ways of working with the need draft 2 read, its 11 competences followed only and offered by no find (need:B2-K24, need:B2-S22)', () => {
    writeTree(join(work, 'line-1'), LINE_1.files);
    const r = convertAndKeep(['line-1', '--out', 'new-line-1', '--json']);
    const res = reportOf(r);
    const out = join(work, 'new-line-1');

    // No error that the conversion could have prevented: the folder is valid, and its notices are those a person
    // settles (N405 for a competence no way of working follows, N408 for a link that left the folder in 1.5.3, N413).
    const cj = checkOf(out);
    assert.deepEqual(cj.state, ['valid']);
    assert.deepEqual([...new Set(cj.result.findings.map((f) => f.code))].sort(), ['N405', 'N408', 'N413']);
    assert.equal(cj.result.findings.filter((f) => f.code === 'N405').length, 5);

    // The scaffold `_template` is no agent: every file of it is listed, none carried.
    const scaffold = Object.keys(LINE_1.files).filter((p) => p.startsWith('.ai/agents/_template/'));
    assert.deepEqual(res.not_carried.filter((e) => e.before.startsWith('.ai/agents/_template/')).map((e) => e.before), scaffold.filter((p) => !p.includes('/.ai/')).concat(scaffold.filter((p) => p.includes('/.ai/'))).sort());
    assert.ok(!existsSync(join(out, '_template')));

    const facts = factsOf(out);
    const notOffered = facts.filter((l) => l[0] === 'not-offered').map((l) => l[1]).sort();
    const ways = facts.filter((l) => l[0] === 'object' && l[2] === 'way').map((l) => l[1]).filter((w) => !notOffered.includes(w)).sort();
    assert.deepEqual(ways, LINE_1.draft2.ways, 'the 24 ways of working of draft 2, each offered');
    assert.deepEqual(notOffered, LINE_1.draft2.know_how, 'the 11 competences, each followed only');
    const need = Object.fromEntries(ways.map((w) => [w, facts.filter((l) => (l[0] === 'uses' || l[0] === 'delivered') && l[1] === w).map((l) => `${l[0]} ${l[2]}`).sort()]));
    assert.deepEqual(need, LINE_1.draft2.need, 'the need of each way of working holds what it held in draft 2');

    // One `Follows:` line per link draft 2 labelled `follows`, none for a self-link.
    const follows = facts.filter((l) => l[0] === 'edge' && l[2] === 'follows').map((l) => [l[1], l[3]]).sort();
    assert.deepEqual(follows, LINE_1.draft2.follows.filter(([a, b]) => a !== b));
    assert.equal(res.follows_written, follows.length);
    const fieldFollows = facts.filter((l) => l[0] === 'field' && l[2] === 'Follows');
    assert.equal(fieldFollows.length, follows.length);

    // The mark on every competence, no `base-kind`, no `Effect:` line, and no address the person did not write
    // (obligations 2 to 4): each skill folder keeps the name of the old one.
    const written = res.files.map((f) => f.path);
    for (const p of written) {
      const text = readFileSync(join(out, p), 'utf8');
      assert.ok(!text.includes('base-kind'), p);
      assert.ok(!/^Effect:/m.test(text), p);
      assert.ok(!p.includes('-know-how'), p);
    }
    for (const k of LINE_1.draft2.know_how) assert.match(readFileSync(join(out, k, 'SKILL.md'), 'utf8'), /\n# [^\n]*\nUse when: \(followed only\)\n/, k);
    const objects = new Set(facts.filter((l) => l[0] === 'object').map((l) => l[1]));
    for (const p of Object.keys(LINE_1.files)) {
      const m = /^\.ai\/agents\/([^_/][^/]*)\/skills\/(?:processes|competences)\/([^/]+)\/SKILL\.md$/.exec(p);
      if (m) assert.ok(objects.has(`${m[1]}/${m[2]}`), `${p} keeps its address ${m[1]}/${m[2]}`);
    }
    assert.ok(![...objects].some((a) => a.endsWith('-know-how')));

    // `find` offers the 24 ways of working and none of the competences.
    assert.deepEqual(foundIn(out).sort(), LINE_1.draft2.ways);
    assert.equal(res.records_now_predate_it, 0);
    assert.deepEqual(res.pins, []);
  });

  await test('A first call prints the whole new folder with its witness and writes nothing; the call with that witness writes it; another witness, a changed folder or another form writes nothing', () => {
    const dir = writeFolder('starter-perso', join(work, 'yes'));
    const first = convert(['yes/starter-perso', '--out', 'new-yes', '--json']);
    assert.equal(first.status, 0, first.stderr);
    const res = reportOf(first);
    assert.equal(res.written, 'no');
    assert.ok(!existsSync(join(work, 'new-yes')));
    assert.equal(res.files.length, res.files_written);
    assert.equal(res.next, `base-from-1 yes/starter-perso --out new-yes --expect ${res.witness}`);
    // The patch adds every file with every line.
    const patch = String(res.patch);
    for (const { path, lines } of res.files) {
      const hunk = lines ? `@@ -0,0 +1,${lines} @@\n` : '';
      assert.ok(patch.includes(`--- /dev/null\n+++ b/${path}\n${hunk}`), path);
    }
    // The text form prints the same members, the patch last, as lines.
    const text = convert(['yes/starter-perso', '--out', 'new-yes']);
    assert.ok(text.stdout.includes(`\nwitness: ${res.witness}\nnext: ${res.next}\npatch:\n--- /dev/null\n+++ b/AGENTS.md\n`), text.stdout.slice(-200));
    assert.ok(text.stdout.endsWith(`${res.patch}`));

    const refused = (/** @type {string[]} */ args, /** @type {string} */ code, /** @type {string} */ cause) => {
      const r = convert(['yes/starter-perso', '--out', 'new-yes', ...args, '--json']);
      assert.equal(r.status, 2, r.stdout + r.stderr);
      const ref = JSON.parse(r.stdout).refusal; assert.deepEqual([ref.code, ref.cause], [code, cause]);
      assert.ok(!existsSync(join(work, 'new-yes')), 'nothing is written');
    };
    refused(['--expect', `v3:${'0'.repeat(WITNESS_DIGITS)}`], 'R05', 'changed since shown');
    refused(['--expect', 'v2:abc'], 'R01', 'form');
    refused(['--expect', res.witness, '--expect', res.witness], 'R01', 'twice');
    // A byte of the folder read changed after the print: the yes no longer covers what would be written.
    writeFileSync(join(dir, 'README.md'), `${readFileSync(join(dir, 'README.md'), 'utf8')}\nOne more line.\n`);
    refused(['--expect', res.witness], 'R05', 'changed since shown');
    const again = reportOf(convert(['yes/starter-perso', '--out', 'new-yes', '--json']));
    assert.notEqual(again.witness, res.witness);
    const kept = convert(['yes/starter-perso', '--out', 'new-yes', '--expect', again.witness, '--json']);
    assert.equal(kept.status, 0, kept.stdout);
    const done = reportOf(kept);
    assert.deepEqual([done.written, done.patch, done.next], ['yes', null, null]);
    for (const { path, digest } of again.files) {
      assert.equal(`sha256:${createHash('sha256').update(readFileSync(join(work, 'new-yes', path))).digest('hex')}`, digest, path);
    }
  });

  await test('A process and a competence that share a name are refused before any write: no address gets a suffix', () => {
    const dir = writeFolder('starter-perso', join(work, 'clash'));
    writeTree(dir, { '.ai/agents/concierge-base/skills/competences/accueil/SKILL.md': '---\nname: accueil\ndescription: Le ton.\n---\n# Ton\n\nCourt.\n' });
    const r = convert(['clash/starter-perso', '--out', 'new-clash', '--json']);
    assert.equal(r.status, 2, r.stdout);
    const env = JSON.parse(r.stdout);
    assert.deepEqual([env.refusal.code, env.refusal.cause], ['R01', 'same path']);
    assert.equal(env.refusal.argument, 'concierge-base/accueil/SKILL.md');
    assert.match(env.result.hint, /share the name accueil: rename one of the two folders/);
    assert.ok(!existsSync(join(work, 'new-clash')));
  });

  await test('Tools: no `Effect:` line; two scripts of one name in one skill folder each in a folder of its tool; a sheet with no script is information with a question', () => {
    const dir = writeFolder('starter-perso', join(work, 'tools'));
    const accueil = join(dir, '.ai/agents/concierge-base/skills/processes/accueil/SKILL.md');
    writeFileSync(accueil, readFileSync(accueil, 'utf8').replace('allowed-tools: Read\n', 'allowed-tools: Read\nrequires:\n  - ref: t1\n  - ref: t2\n'));
    const sheet = (/** @type {string} */ id, /** @type {string | null} */ ep) => ['---', `id: ${id}`, 'type: tool', `title: Tool ${id}`, `description: Runs ${id}.`, 'execution:', '  type: script', ...(ep ? [`  entrypoint: ${ep}`] : []), '---', '', `# Tool ${id}`, ''].join('\n');
    writeTree(dir, {
      '.ai/agents/concierge-base/tools/t1.md': sheet('t1', 'a/run.py'),
      '.ai/agents/concierge-base/tools/t2.md': sheet('t2', 'b/run.py'),
      '.ai/agents/concierge-base/tools/a/run.py': 'print(1)\n',
      '.ai/agents/concierge-base/tools/b/run.py': 'print(2)\n',
      '.ai/agents/concierge-base/tools/t3.md': sheet('t3', null),
    });
    const res = reportOf(convertAndKeep(['tools/starter-perso', '--out', 'new-tools', '--json']));
    const out = join(work, 'new-tools');
    assert.deepEqual(res.carried.filter((e) => e.what === 'script of a tool').map((e) => e.after), ['concierge-base/accueil/t1/run.py', 'concierge-base/accueil/t2/run.py']);
    const skill = readFileSync(join(out, 'concierge-base/accueil/SKILL.md'), 'utf8');
    assert.ok(skill.includes('\n## Tool: Tool t1\nScript: t1/run.py\n') && skill.includes('\n## Tool: Tool t2\nScript: t2/run.py\n'), skill.slice(-300));
    assert.ok(!skill.includes('Effect:'));
    assert.ok(!existsSync(join(out, 'concierge-base/t3')), 'a tool with no script gets no skill folder');
    assert.ok(existsSync(join(out, 'concierge-base/tools/t3.md')), 'its sheet is carried as information');
    const q = res.questions.filter((x) => x.kind === 6).map((x) => x.text);
    assert.equal(q.filter((t) => t.includes('proposes') || t.includes('write `Effect: (none)` if a call changes nothing')).length, 2);
    assert.ok(q.some((t) => t.startsWith('tool `t3`: its sheet names no script')));
    const c = checkOf(out);
    assert.deepEqual(c.state, ['valid']);
    assert.deepEqual(c.result.findings.filter((f) => f.code === 'N407').map((f) => f.place), ['concierge-base/accueil#tool-tool-t1', 'concierge-base/accueil#tool-tool-t2']);
  });

  await test('Texts: a header line the converter cannot read is listed; the mark stands where the reader reads the field block; links lead where they led', () => {
    const dir = writeFolder('starter-perso', join(work, 'texts'));
    const accueil = join(dir, '.ai/agents/concierge-base/skills/processes/accueil/SKILL.md');
    writeFileSync(accueil, readFileSync(accueil, 'utf8')
      .replace('allowed-tools: Read\n', 'allowed-tools: Read\nnaïve: y\n')
      .replace('Le point d\'entrée amical', 'Voir [la carte](../../../index.md), [le guide](../../../../../../docs/guide.md#début) et [`ton`](../../competences/ton/SKILL.md).\n\nLe point d\'entrée amical'));
    writeTree(dir, {
      '.ai/agents/concierge-base/index.md': '<!-- BASE:generated -->\n# Carte\n',
      'docs/guide.md': '# Guide\n\n## Début\n',
      '.ai/agents/concierge-base/skills/competences/ton/SKILL.md': '---\nname: ton\ndescription: Le ton.\nkeywords: [ton]\n---\n<!-- une note -->\n\n# Ton\n\nCourt et chaleureux.\n',
    });
    const res = reportOf(convertAndKeep(['texts/starter-perso', '--out', 'new-texts', '--json']));
    const out = join(work, 'new-texts');
    assert.ok(res.not_carried.some((e) => e.before.endsWith('accueil/SKILL.md') && e.reason === 'header line not read: naïve: y'), JSON.stringify(res.not_carried));
    const skill = readFileSync(join(out, 'concierge-base/accueil/SKILL.md'), 'utf8');
    assert.ok(skill.includes('Voir [la carte](../AGENTS.md), [le guide](../../docs/guide.md#début) et [`ton`](../ton/SKILL.md).'), skill);
    // A comment stands before the title of the competence, so the reader reads its field block at the first line of
    // the body: the mark and its `Names:` line stand there.
    assert.ok(readFileSync(join(out, 'concierge-base/ton/SKILL.md'), 'utf8').includes('---\nUse when: (followed only)\nNames: ton\n<!-- une note -->\n'));
    const c = checkOf(out);
    assert.deepEqual(c.state, ['valid']);
    assert.deepEqual(c.result.findings.filter((f) => f.code.startsWith('E')), []);
    assert.ok(skill.includes('\nFollows: ../ton\n'), 'the link to the competence is followed');
  });

  await test('The last step μ: a pin it changes is printed and asked about, rewritten only with --repin (E321 stays loud without it); the records that now predate their way of working are counted; no Record: line is touched', async () => {
    const { readState } = await import(new URL('../src/core/m/program.mjs', import.meta.url).href);
    const zero = `sha256:${'0'.repeat(64)}`;
    const team = (/** @type {string} */ pin, /** @type {string} */ rec) => ({
      'team/AGENTS.md': `# Team\nMounts: kit ${pin}\n\n## Ways of working\n\n### Answer a guest\nUse when: a guest writes.\n\nReply in the [tone](kit/tone).\n`,
      'team/log.md': `# Log\n\n## Checked answer\nRecord: answer-a-guest ${rec}\n\nChecked on the first day.\n`,
      'team/kit/AGENTS.md': '# Kit\nBASE: 2.0.\n\n## Rules\n\n### Be kind\n\nSay hello.\n',
      'team/kit/tone/SKILL.md': '---\nname: tone\ndescription: The tone of the hut.\nmetadata:\n  base-kind: know-how\n---\n# Tone\n\nWarm and short.\n',
    });
    // The digests as the reader reads the carried files: the package, then the need of the way of working.
    /** @param {Record<string, string>} files @returns {string[][]} */
    const read = (files) => readState(new Map(Object.entries({ 'AGENTS.md': '# r\nBASE: 2.0.\n', ...files }).map(([k, v]) => [k, Buffer.from(v)]))).facts.trim().split('\n').map((/** @type {string} */ l) => JSON.parse(l));
    const pin = String(read(team(zero, zero)).find((l) => l[0] === 'part' && l[1] === 'team/kit')?.at(-1));
    const rec = String(read(team(pin, zero)).find((l) => l[0] === 'need' && l[1] === 'team/answer-a-guest')?.[2]);
    assert.deepEqual(read(team(pin, rec)).filter((l) => l[0] === 'finding' && ['E321', 'N401'].includes(l[1])), [], 'both digests match before the conversion');
    writeTree(writeFolder('starter-perso', join(work, 'pins')), team(pin, rec));

    const shown = reportOf(convert(['pins/starter-perso', '--out', 'new-pins', '--json']));
    assert.equal(shown.pins.length, 1);
    const { face, line, package: folder, pinned: old, now, repinned } = shown.pins[0];
    assert.deepEqual([face, line, folder, old, repinned], ['team/AGENTS.md', 2, 'team/kit', pin, 'no']);
    assert.notEqual(now, pin);
    assert.equal(shown.records_now_predate_it, 1);
    assert.deepEqual(shown.questions.filter((q) => q.kind === 12).map((q) => q.after), ['team/AGENTS.md']);

    // No yes to the repin: the pin is written as it was, and `check` says E321.
    convertAndKeep(['pins/starter-perso', '--out', 'new-pins', '--json']);
    assert.ok(readFileSync(join(work, 'new-pins/team/AGENTS.md'), 'utf8').includes(`Mounts: kit ${pin}\n`));
    const loud = checkOf(join(work, 'new-pins'));
    assert.ok(loud.result.findings.some((f) => f.code === 'E321'), JSON.stringify(loud.result.findings));

    // The yes: the pin is the package's digest now; the record keeps its line and predates its way of working once.
    const yes = reportOf(convertAndKeep(['pins/starter-perso', '--out', 'new-pins-yes', '--repin', '--json']));
    assert.deepEqual([yes.pins[0].pinned, yes.pins[0].now, yes.pins[0].repinned], [pin, now, 'yes']);
    assert.deepEqual(yes.questions.filter((q) => q.kind === 12), []);
    const out = join(work, 'new-pins-yes');
    assert.ok(readFileSync(join(out, 'team/AGENTS.md'), 'utf8').includes(`Mounts: kit ${now}\n`));
    assert.equal(readFileSync(join(out, 'team/log.md'), 'utf8'), team(pin, rec)['team/log.md'], 'μ touches no Record: line');
    assert.ok(readFileSync(join(out, 'team/AGENTS.md'), 'utf8').includes('\nFollows: kit/tone\n'));
    const c = checkOf(out);
    assert.ok(!c.result.findings.some((f) => f.code === 'E321'), JSON.stringify(c.result.findings));
    assert.deepEqual(c.result.findings.filter((f) => f.code === 'N401').map((f) => f.place), ['team/log.md#checked-answer']);
  });

  // The ids and places of each language are held by node scripts/extract-data.mjs --check.
  await test('The sentences of the converter: the French by the house rules, a kernel and its pages variant per language, and each English sentence with no place quoted in program 9', async () => {
    const table = await sentences();
    const { frenchTextProblems } = await import(new URL('../scripts/catalogs/validate.mjs', import.meta.url).href);
    const ids = Object.keys(table.en);
    assert.ok(ids.length > 0);
    for (const lang of Object.keys(table)) {
      kernelText(lang, false);
      kernelText(lang, true);
    }
    for (const id of ids) assert.deepEqual(frenchTextProblems(`fr ${id}`, table.fr[id]), []);
    const program = readFileSync(join(ROOT, 'specs', 'program.md'), 'utf8');
    const section9 = program.slice(program.indexOf('\n## 9. '), program.indexOf('\n## Annex B. '));
    const unquoted = ids.filter((id) => !/\{[a-z]/.test(table.en[id]) && !section9.includes(table.en[id]));
    assert.deepEqual(unquoted, [], 'specs/program.md section 9 does not quote these sentences of src/from-1/sentences.mjs');
  });

  await test('`--lang fr`: every sentence of the report is a row of the French table and no run of the English one stands in the print; the kernel written is French; the call to repeat keeps `--lang fr`', async () => {
    const table = await sentences();
    writeFolder('assistant-devis', join(work, 'fr'));
    const env = envOf(convertAndKeep(['fr/assistant-devis', '--out', 'new-fr', '--lang', 'fr', '--json']));
    const said = [...rowsOf(env, 'not_carried').map((r) => r.reason), ...rowsOf(env, 'questions').map((q) => q.text), ...rowsOf(env, 'carried').map((c) => c.what)];
    const frRows = Object.values(table.fr).map(rowRe);
    assert.deepEqual(said.filter((s) => !frRows.some((re) => re.test(s))), [], 'a sentence of the report is no row of the French table');
    const shown = convert(['fr/assistant-devis', '--out', 'new-fr-2', '--lang', 'fr']);
    assert.equal(shown.status, 0, shown.stderr);
    const report = shown.stdout.slice(0, shown.stdout.indexOf('\npatch:\n'));
    const english = Object.entries(table.en).flatMap(([id, row]) => fixedRuns(row).filter((run) => report.includes(run)).map((run) => `${id}: ${run}`));
    assert.deepEqual(english, [], 'the French print holds English sentences of the converter');
    assert.match(report, /\nnext: base-from-1 fr\/assistant-devis --out new-fr-2 --lang fr --expect /);
    assert.equal(readFileSync(join(work, 'new-fr', 'AGENTS.md'), 'utf8'), `# assistant-devis\nBASE: 2.0.\n\n${kernelText('fr', false)}`);
    // Without `--lang` the report and the kernel are English.
    const en = envOf(convert(['fr/assistant-devis', '--out', 'new-en', '--json']));
    assert.ok(rowsOf(en, 'questions').every((q) => Object.values(table.en).some((row) => rowRe(row).test(q.text))));
  });

  await test('`--lang`: an unknown language, a second `--lang` or none after it is refused R01, nothing written; a refusal is said in the language asked', async () => {
    const table = await sentences();
    const here = join(work, 'lang');
    writeFolder('starter-perso', here);
    const refused = (/** @type {string[]} */ args) => {
      const r = convert(['--json', 'starter-perso', '--out', 'new', ...args], here);
      assert.equal(r.status, envOf(r).exit, r.stdout);
      assert.ok(!existsSync(join(here, 'new')), 'nothing is written');
      return refusalOf(envOf(r));
    };
    const es = refused(['--lang', 'es']);
    assert.deepEqual([es?.code, es?.cause, es?.argument], ['R01', 'form', 'lang: es']);
    assert.equal(refused(['--lang', 'xx'])?.cause, 'form');
    assert.equal(refused(['--lang', 'fr', '--lang', 'fr'])?.cause, 'twice');
    assert.equal(refused(['--lang'])?.cause, 'missing');
    mkdirSync(join(here, 'taken'));
    const exists = refusalOf(envOf(convert(['starter-perso', '--out', 'taken', '--lang', 'fr', '--json'], here)));
    assert.deepEqual([exists?.code, exists?.cause, exists?.message], ['R01', 'exists', table.fr['R01 exists']]);
    writeFileSync(join(here, 'starter-perso', 'notes.md'), Buffer.from([0x23, 0xff, 0x0a]));
    const notRead = refusalOf(envOf(convert(['starter-perso', '--out', 'new', '--lang', 'fr', '--json'], here)));
    const frRow = readFileSync(join(ROOT, 'data', 'messages-fr.tsv'), 'utf8').split('\n').find((l) => l.startsWith('R04 not read\t'));
    assert.deepEqual([notRead?.code, notRead?.cause, notRead?.message], ['R04', 'not read', frRow?.split('\t')[1]]);
  });

  await test('Every file the new folder holds is named in the print before `--expect`, its patch included, `CLAUDE.md` included', () => {
    const dir = writeFolder('starter-perso', join(work, 'shown'));
    writeFileSync(join(dir, 'CLAUDE.md'), HEADS_1['CLAUDE.md']);
    const first = envOf(convert(['shown/starter-perso', '--out', 'new-shown', '--json']));
    const listed = rowsOf(first, 'files').map((f) => f.path).sort();
    const patched = String(first.result.patch).split('\n').filter((l) => l.startsWith('+++ b/')).map((l) => l.slice('+++ b/'.length)).sort();
    convert(['shown/starter-perso', '--out', 'new-shown', '--expect', first.result.witness]);
    const written = filesBelow(join(work, 'new-shown'));
    assert.deepEqual(listed, written, 'the print lists the files written');
    assert.deepEqual(patched, written, 'the patch holds the files written');
    assert.ok(written.includes('CLAUDE.md'));
  });

  await test('The head texts that 1.5.3 generated are not carried and the root gets those of 2.0, each in the print; a folder with no `CLAUDE.md` gets none', async () => {
    const table = await sentences();
    const { harnessRow } = await import(new URL('../src/core/harnesses.mjs', import.meta.url).href);
    writeTree(join(work, 'heads-1'), { ...LINE_1.files, ...HEADS_1 });
    const env = envOf(convertAndKeep(['heads-1', '--out', 'new-heads-1', '--json']));
    const out = join(work, 'new-heads-1');
    const notCarried = rowsOf(env, 'not_carried');
    for (const p of Object.keys(HEADS_1)) assert.ok(notCarried.some((e) => e.before === p && e.reason === table.en['reason generated']), `${p} is not listed as generated`);
    assert.ok(!rowsOf(env, 'carried').some((e) => Object.hasOwn(HEADS_1, e.before)), 'a head text of 1.5.3 is carried');
    assert.equal(readFileSync(join(out, 'AGENTS.md'), 'utf8'), `# heads-1\nBASE: 2.0.\n\n${kernelText('en', false)}`);
    assert.equal(readFileSync(join(out, 'CLAUDE.md'), 'utf8'), `${harnessRow('claude').text}\n`);
    assert.ok(!existsSync(join(out, 'BASE_BOOTSTRAP.md')) && !existsSync(join(out, '.cursor')), 'a head text of 1.5.3 is written');
    for (const p of ['AGENTS.md', 'CLAUDE.md']) assert.ok(rowsOf(env, 'files').some((f) => f.path === p), `${p} is not in the print`);

    writeTree(join(work, 'heads-none'), LINE_1.files);
    const none = envOf(convert(['heads-none', '--out', 'new-heads-none', '--json']));
    assert.deepEqual(rowsOf(none, 'files').map((f) => f.path).filter((p) => /^(CLAUDE|GEMINI)\.md$/.test(p)), [], 'a harness file is written where the folder read had none');
  });

  await test('A root that the 2.0 pre-release started keeps its title and what follows its kernel, the kernel replaced by the one of 2.0 in the language asked, its pages variant for a folder that declares pages', async () => {
    const table = await sentences();
    const { viewsWord } = await import(new URL('../src/core/kernels.mjs', import.meta.url).href);
    const rest = '\nNotre dossier de la ligne un.\n';
    writeTree(join(work, 'pre'), { ...LINE_1.files, 'AGENTS.md': preReleaseRoot('Ligne un', false, rest), 'about.md': '# À propos\n' });
    const env = envOf(convertAndKeep(['pre', '--out', 'new-pre', '--json']));
    const out = join(work, 'new-pre');
    assert.equal(readFileSync(join(out, 'AGENTS.md'), 'utf8'), `# Ligne un\nBASE: 2.0.\n\n${kernelText('en', false)}${rest}`);
    assert.equal(readFileSync(join(out, 'about.md'), 'utf8'), '# À propos\n', 'an about.md of the folder read is carried, and meets no old entry file');
    assert.deepEqual(rowsOf(env, 'carried').filter((e) => e.before === 'AGENTS.md').map((e) => [e.after, e.what]), [['AGENTS.md', table.en['what pre-release root']]]);
    assert.ok(!rowsOf(env, 'questions').some((q) => q.text === table.en['question old entry']));
    assert.deepEqual(checkOf(out).state, ['valid']);

    writeTree(join(work, 'pre-pages'), { ...LINE_1.files, 'AGENTS.md': preReleaseRoot('Ligne un', true) });
    convertAndKeep(['pre-pages', '--out', 'new-pre-pages', '--lang', 'fr', '--json']);
    assert.equal(readFileSync(join(work, 'new-pre-pages', 'AGENTS.md'), 'utf8'), `# Ligne un\nBASE: 2.0. ${viewsWord('fr')}: pages-3.\n\n${kernelText('fr', true)}`);
  });

  await test('the pre-release roots the converter knows are the withdrawn rows of kernels.tsv', async () => {
    const { withdrawnKernels, kernelFor } = await import(new URL('../src/core/kernels.mjs', import.meta.url).href);
    const { preReleaseRoot: readRoot } = await import(new URL('../src/from-1/heads.mjs', import.meta.url).href);
    /** @type {{ row: { file: string, pages: boolean, withdrawn: string }, text: string }[]} */
    const withdrawn = withdrawnKernels();
    assert.deepEqual(withdrawn.map((k) => [k.row.file, k.row.pages, k.row.withdrawn]), [['kernel.pre-2.0.en.md', false, '2.0'], ['kernel.pages.pre-2.0.en.md', true, '2.0']]);
    for (const k of withdrawn) {
      assert.equal(`${k.text}\n`, readFileSync(join(ROOT, 'test', 'oracle', 'draft-2', k.row.pages ? 'kernel.pages-3.en.md' : 'kernel.none.en.md'), 'utf8'), `${k.row.file} is not the text the pre-release wrote`);
      const head = `# Ligne un\nBASE: 2.0.${k.row.pages ? ' Views: pages-3.' : ''}\n\n`;
      assert.deepEqual(readRoot(Buffer.from(`${head}${k.text}\nSuite.\n`)), { title: 'Ligne un', pages: k.row.pages, rest: { text: 'Suite.\n', line: `${head}${k.text}\n`.split('\n').length } });
      // The kernel in force, at the same place, is no root of the pre-release.
      assert.equal(readRoot(Buffer.from(`${head}${readFileSync(join(ROOT, 'data', kernelFor('en', k.row.pages).file), 'utf8')}`)), null);
    }
  });

  await test('A root of the pre-release with carriage returns or a byte order mark is still that root: its kernel is replaced', async () => {
    const table = await sentences();
    const rest = '\nNotre dossier.\n';
    for (const [name, root] of [['pre-crlf', preReleaseRoot('Ligne un', false, rest).replace(/\n/g, '\r\n')], ['pre-mark', `\uFEFF${preReleaseRoot('Ligne un', false, rest)}`]]) {
      writeTree(join(work, name), { ...LINE_1.files, 'AGENTS.md': root });
      const env = envOf(convertAndKeep([name, '--out', `new-${name}`, '--json']));
      assert.deepEqual(rowsOf(env, 'carried').filter((e) => e.before === 'AGENTS.md').map((e) => e.what), [table.en['what pre-release root']], name);
      assert.equal(readFileSync(join(work, `new-${name}`, 'AGENTS.md'), 'utf8'), `# Ligne un\nBASE: 2.0.\n\n${kernelText('en', false)}${rest}`, name);
    }
  });

  await test('A text with a byte order mark or carriage returns is read as 2.0 reads it, the JSON files of 1.5.3 included; a copied file keeps its bytes; an empty folder is listed, not lost', async () => {
    const table = await sentences();
    const dir = writeFolder('starter-perso', join(work, 'bytes'));
    const accueil = join(dir, '.ai/agents/concierge-base/skills/processes/accueil/SKILL.md');
    writeFileSync(accueil, `\uFEFF${readFileSync(accueil, 'utf8').replace(/\n/g, '\r\n')}`);
    for (const json of ['.ai/routing/route-tests.json', 'base.config.json']) writeFileSync(join(dir, json), `\uFEFF${readFileSync(join(dir, json), 'utf8')}`);
    const crlf = '# Notes\r\n\r\nUne ligne.\r\n';
    writeFileSync(join(dir, 'notes.md'), `\uFEFF${crlf}`);
    mkdirSync(join(dir, 'docs', 'vide'), { recursive: true });
    const env = envOf(convertAndKeep(['bytes/starter-perso', '--out', 'new-bytes', '--json']));
    const out = join(work, 'new-bytes');
    assert.ok(readFileSync(join(out, 'concierge-base/accueil/SKILL.md'), 'utf8').startsWith('---\nname: accueil\ndescription: "Accueillir'), 'the header behind a byte order mark and carriage returns is not read');
    assert.equal(readFileSync(join(out, 'notes.md'), 'utf8'), `\uFEFF${crlf}`, 'a copied file changed');
    assert.ok(rowsOf(env, 'carried').some((e) => e.before === '.ai/routing/route-tests.json'), 'the route tests behind a byte order mark are not read');
    assert.ok(rowsOf(env, 'questions').some((q) => q.kind === 9), 'the fallback of base.config.json behind a byte order mark is not read');
    assert.ok(rowsOf(env, 'not_carried').some((e) => e.before === 'docs/vide' && e.reason === table.en['reason empty folder']));
    assert.equal(env.result.files_read, env.result.files_carried + env.result.files_not_carried);
    assert.deepEqual(checkOf(out).state, ['valid']);
  });

  await test('A conversion killed at each write leaves the folder read unchanged and no new folder, and the next call names the work left over (R01 `work left`); with no kill it writes the whole folder', () => {
    const here = join(work, 'kill');
    const read = writeFolder('starter-perso', here);
    const before = treeDigest(read);
    const killer = join(work, 'kill-at.mjs');
    writeFileSync(killer, [
      "import fs from 'node:fs';",
      "import { syncBuiltinESMExports } from 'node:module';",
      'const at = Number(process.env.KILL_AT);',
      'let n = 0;',
      "for (const name of ['openSync', 'renameSync']) {",
      '  const real = fs[name];',
      "  fs[name] = (...args) => { const isWrite = name === 'renameSync' || (typeof args[1] === 'number' && (args[1] & fs.constants.O_CREAT) !== 0); if (isWrite && String(args[0]).includes('.tmp-') && ++n === at) process.kill(process.pid, 'SIGKILL'); return real(...args); };",
      '}',
      'syncBuiltinESMExports();',
    ].join('\n') + '\n');
    const shownEnv = envOf(convert(['starter-perso', '--out', 'new', '--json'], here));
    const shown = shownEnv.result;
    const keep = (/** @type {number} */ at) => spawnSync(process.execPath, ['--import', pathToFileURL(killer).href, FROM1_BIN, 'starter-perso', '--out', 'new', '--expect', shown.witness, '--json'], { cwd: here, encoding: 'utf8', env: { ...process.env, KILL_AT: String(at) } });
    let at = 1;
    for (let r = keep(at); r.status !== 0; r = keep(++at)) {
      // Windows reports a process that killed itself by its exit status, with no signal.
      if (process.platform === 'win32') assert.equal(r.stdout, '', `write ${at}: a killed conversion answered`);
      else assert.equal(r.signal, 'SIGKILL', `write ${at}: ${r.stdout}${r.stderr}`);
      assert.ok(!existsSync(join(here, 'new')), `a conversion killed at write ${at} left a new folder`);
      const left = readdirSync(here).filter((n) => n.startsWith('new.tmp-'));
      assert.equal(left.length, 1, `write ${at}: ${left.join(', ')}`);
      const next = refusalOf(envOf(convert(['starter-perso', '--out', 'new', '--expect', shown.witness, '--json'], here)));
      assert.deepEqual([next?.code, next?.cause, next?.argument], ['R01', 'work left', left[0]], `write ${at}`);
      assert.ok(!existsSync(join(here, 'new')));
      rmSync(join(here, left[0]), { recursive: true, force: true });
      assert.ok(at < 100, 'the kills never end');
    }
    assert.equal(at, shown.files_written + 2, 'a kill at each write of a file and at the rename');
    assert.deepEqual(filesBelow(join(here, 'new')), rowsOf(shownEnv, 'files').map((f) => f.path).sort());
    assert.equal(treeDigest(read), before, 'the folder read changed');
  });

  await test('Each file is flushed through a handle that may write, as Windows asks, and each folder of the new folder down to the deepest; a folder the disk cannot flush is named in `not_flushed`, and the new folder is written', () => {
    const here = join(work, 'flush');
    writeFolder('starter-perso', here);
    const probe = fsyncProbe(work);
    const shown = envOf(convert(['starter-perso', '--out', 'new', '--json'], here));
    const keep = (/** @type {string} */ out, /** @type {string} */ mode) => {
      const log = join(work, `fsync-${mode}.log`);
      const r = spawnSync(process.execPath, ['--import', pathToFileURL(probe).href, FROM1_BIN, 'starter-perso', '--out', out, '--expect', reportOf(convert(['starter-perso', '--out', out, '--json'], here)).witness, '--json'], { cwd: here, encoding: 'utf8', env: { ...process.env, FSYNC_MODE: mode, FSYNC_LOG: log } });
      const env = envOf(r);
      assert.equal(env.result?.written, 'yes', `${mode}: ${r.stdout}${r.stderr}`);
      assert.deepEqual(filesBelow(join(here, out)), rowsOf(env, 'files').map((f) => f.path).sort(), mode);
      return { env, lines: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [] };
    };
    // Every file through a handle with write access; every folder of the staging folder; then the folder above it.
    const plain = keep('new', '');
    assert.deepEqual(plain.lines.filter((l) => l.startsWith('file ') && !l.startsWith('file rw ')), [], 'a file is flushed through a read-only handle');
    assert.equal(plain.lines.filter((l) => l.startsWith('file rw ')).length, rowsOf(shown, 'files').length, 'every written file is flushed through a write handle');
    assert.deepEqual(rowsOf(plain.env, 'not_flushed'), []);
    // As on Windows: no failure, folders named neither.
    assert.deepEqual(rowsOf(keep('new-windows', 'windows').env, 'not_flushed').map((r) => r.cause).filter((c) => c !== 'EISDIR'), []);
    if (process.platform !== 'win32') {
      const staged = plain.lines.filter((l) => l.startsWith('folder ')).map((l) => l.replace(/^folder rw? .*?\.tmp-\d+\/?/, ''));
      const folders = [...new Set(rowsOf(shown, 'files').flatMap((f) => String(f.path).split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))))];
      for (const f of ['', ...folders]) assert.ok(staged.includes(f), `the folder ${f || '(new folder)'} is not flushed`);
      // A disk that flushes no folder: written, each folder named cleanly without `..` or `//`.
      const folderless = rowsOf(keep('a/b/new-folders', 'folders').env, 'not_flushed');
      assert.ok(folderless.length > folders.length && folderless.every((r) => r.cause === 'EINVAL'), JSON.stringify(folderless));
      assert.ok(folderless.every((r) => !String(r.path).includes('..') && !String(r.path).includes('//')), JSON.stringify(folderless));
      assert.ok(folderless.some((r) => r.path === 'a/b') && folderless.some((r) => r.path === 'a') && folderless.some((r) => r.path === '.'), JSON.stringify(folderless));
      // The flush that fails after the rename: the new folder is whole and written, and the answer says which folder.
      const after = keep('new-after', 'after');
      assert.deepEqual(rowsOf(after.env, 'not_flushed'), [{ path: '.', cause: 'EIO' }]);
    }
  });

  await test('Two paths of the new folder that differ in case or in the form of their letters only are refused before the print (R01 `same path`): most disks hold them as one', () => {
    const here = join(work, 'one-name');
    const read = writeFolder('starter-perso', here);
    writeTree(read, { 'Concierge-base/notes.md': '# Notes\n' });
    const caseEnv = envOf(convert(['starter-perso', '--out', 'new', '--json'], here));
    assert.deepEqual([refusalOf(caseEnv)?.code, refusalOf(caseEnv)?.cause], ['R01', 'same path'], JSON.stringify(caseEnv.refusal));
    assert.equal(typeof caseEnv.result?.hint, 'string', 'the hint names the two paths');
    const forms = writeFolder('starter-perso', join(work, 'one-form'));
    writeTree(forms, { 'café/notes.md': '# Notes\n', '.ai/agents/café/AGENT.md': '---\ntitle: Café\n---\nServir.\n' });
    const formEnv = envOf(convert(['starter-perso', '--out', 'new', '--json'], join(work, 'one-form')));
    assert.deepEqual([refusalOf(formEnv)?.code, refusalOf(formEnv)?.cause], ['R01', 'same path'], JSON.stringify(formEnv.refusal));
    assert.ok(!existsSync(join(here, 'new')) && !existsSync(join(work, 'one-form', 'new')));
  });

  await test('Each code span made a link is an entry of `links_made`, at its line of the file read, in the order of the paths and then the lines; a span that names no carried file stays and is no entry', () => {
    writeTree(join(work, 'spans'), {
      ...LINE_1.files,
      'tasks/todo.md': '# À faire\n',
      'notes.md': '---\ntitle: Notes\n---\n\n\nLis `tasks/todo.md` de chaque projet.\n\n```\n`tasks/todo.md`\n```\n`absent.md` et `tasks/todo.md`, puis [`tasks/todo.md`](tasks/todo.md).\n',
      'a-lire.md': '`notes.md`\n',
    });
    const env = envOf(convertAndKeep(['spans', '--out', 'new-spans', '--json']));
    const made = rowsOf(env, 'links_made').filter((e) => !String(e.before).startsWith('.ai/'));
    assert.deepEqual(made.map((e) => [e.before, e.line, e.text, e.destination]), [
      ['a-lire.md', 1, 'notes.md', 'notes.md'],
      ['notes.md', 6, 'tasks/todo.md', 'tasks/todo.md'],
      ['notes.md', 11, 'tasks/todo.md', 'tasks/todo.md'],
    ]);
    assert.match(readFileSync(join(work, 'new-spans', 'notes.md'), 'utf8'), /`absent\.md` et \[tasks\/todo\.md\]\(tasks\/todo\.md\), puis \[`tasks\/todo\.md`\]\(tasks\/todo\.md\)/);
  });

  await test('`--title` gives the title of the new root, before that of a pre-release root and the name of the folder; a title of no line or of two is refused R01 `form`; the witness covers it and the call to repeat keeps it', () => {
    writeFolder('starter-perso', join(work, 'titles'));
    const folder = 'titles/starter-perso';
    const rootOf = (/** @type {string} */ out) => readFileSync(join(work, out, 'AGENTS.md'), 'utf8').split('\n')[0];
    for (const bad of ['', '  ', 'Un\nDeux']) {
      const refused = refusalOf(envOf(convert([folder, '--out', 'new-title-bad', '--title', bad, '--json'])));
      assert.deepEqual([refused?.code, refused?.cause, refused?.argument], ['R01', 'form', `title: ${bad}`], JSON.stringify(bad));
      assert.ok(!existsSync(join(work, 'new-title-bad')), 'a refused title wrote the folder');
    }
    const shown = envOf(convert([folder, '--out', 'new-title', '--title', "L'atelier", '--json']));
    assert.equal(shown.arguments.title, "L'atelier");
    assert.match(JSON.stringify(shown.result), /--title/, 'the call to repeat loses the title');
    const other = refusalOf(envOf(convert([folder, '--out', 'new-title', '--expect', shown.result.witness, '--json'])));
    assert.deepEqual([other?.code, other?.cause], ['R05', 'changed since shown'], 'the yes to one title covers another');
    assert.equal(convert([folder, '--out', 'new-title', '--title', "L'atelier", '--expect', shown.result.witness, '--json']).status, 0);
    assert.equal(rootOf('new-title'), "# L'atelier");

    writeTree(join(work, 'titles', 'pre'), { ...LINE_1.files, 'AGENTS.md': preReleaseRoot('Ligne un', false) });
    convertAndKeep(['titles/pre', '--out', 'new-title-pre', '--title', 'Ligne deux', '--json']);
    assert.equal(rootOf('new-title-pre'), '# Ligne deux');
  });

  await test('A folder read whose name holds a line ending gives no title: refused R01 `form`, nothing written', () => {
    if (process.platform === 'win32') skip(NO_LINE_ENDING_NAMES);
    const here = join(work, 'title');
    const odd = 'a\nBASE: 9.9.';
    writeTree(join(here, odd), FIXTURE.folders['starter-perso']);
    const env = envOf(convert([odd, '--out', 'new', '--json'], here));
    assert.deepEqual([refusalOf(env)?.code, refusalOf(env)?.cause], ['R01', 'form'], JSON.stringify(env.refusal));
    assert.ok(!existsSync(join(here, 'new')));
  });

  await test('`--help` answers in the language asked and writes nothing, and is no word where it is the value of an option; the print says which tree is in force, before and after the yes', async () => {
    const table = await sentences();
    for (const lang of Object.keys(table)) {
      const r = convert(['--help', '--lang', lang, '--json']);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.equal(envOf(r).result.help, table[lang].help);
    }
    const text = convert(['--help']);
    assert.equal(text.status, 0);
    assert.ok(text.stdout.includes(table.en.help));
    const asValue = envOf(convert(['no-such-folder', '--out', '--help', '--json']));
    assert.equal(refusalOf(asValue)?.cause, 'not 1.5.3', '`--help` given as the new folder is read as a help');
    const jsonAsValue = convert(['no-such-folder', '--out', '--json']);
    assert.equal(jsonAsValue.status, 2);
    assert.ok(!jsonAsValue.stdout.trim().startsWith('{'), '`--json` given as the value of `--out` must print text form, not JSON');
    // Invalid UTF-8 after a pre-release kernel of draft 2 is refused R04 not read (never silently replaced with U+FFFD).
    const badUtf8 = join(work, 'bad-pre-utf8');
    writeTree(badUtf8, { '.ai/agents/a/AGENT.md': '---\ntitle: A\n---\nHi.\n' });
    const cp6Kernel = readFileSync(join(ROOT, 'data', 'kernel.en.md'), 'utf8').trim();
    writeFileSync(join(badUtf8, 'AGENTS.md'), Buffer.concat([Buffer.from(`# Bad\nBASE: 2.0.\n\n${cp6Kernel}\n\n`, 'utf8'), Buffer.from([0xff, 0xfe, 0x0a])]));
    const badRes = convert([badUtf8, '--out', join(work, 'bad-pre-utf8-out'), '--json']);
    assert.equal(badRes.status, 3, badRes.stdout + badRes.stderr);
    assert.deepEqual([refusalOf(envOf(badRes))?.code, refusalOf(envOf(badRes))?.cause, refusalOf(envOf(badRes))?.argument], ['R04', 'not read', 'AGENTS.md']);
    // base.workspace.json with a leading BOM still lists its roots in the hint of R01 not 1.5.3.
    const bomWs = join(work, 'bom-ws');
    writeTree(bomWs, { 'base.workspace.json': '\uFEFF{"roots":[{"path":"sub-a"}]}\n' });
    const wsEnv = envOf(convert([bomWs, '--out', join(work, 'bom-ws-out'), '--json']));
    assert.ok(String(wsEnv.result?.hint).includes('sub-a'), `BOM workspace hint missed roots: ${wsEnv.result?.hint}`);
    writeFolder('starter-perso', join(work, 'in-force'));
    const shown = reportOf(convert(['in-force/starter-perso', '--out', 'new-in-force', '--json']));
    assert.equal(shown.in_force, table.en['in force shown']);
    const written = reportOf(convertAndKeep(['in-force/starter-perso', '--out', 'new-in-force', '--lang', 'fr', '--json']));
    assert.equal(written.in_force, table.fr['in force written']);
  });

  await test('`check` names a folder converted by half: the root of 2.0 beside the `.ai/agents` of 1.5.3; an `.ai` it cannot search proves nothing and takes no answer down', () => {
    writeFolder('starter-perso', join(work, 'half'));
    convertAndKeep(['half/starter-perso', '--out', 'new-half', '--json']);
    const out = join(work, 'new-half');
    // The remarks of `check` have no columns in the answer: the kind is the first member of each.
    const remarks = () => /** @type {any} */ (checkOf(out)).result.remarks.map((/** @type {any} */ r) => r.kind);
    assert.ok(!remarks().includes('half converted'), 'a whole conversion is named half converted');
    writeTree(out, { '.ai/agents/mon-assistant/AGENT.md': FIXTURE.folders['starter-perso']['.ai/agents/mon-assistant/AGENT.md'] });
    assert.ok(remarks().includes('half converted'), 'check says nothing of the .ai/agents of 1.5.3 beside the root of 2.0');
    chmodSync(join(out, '.ai'), 0o000);
    try {
      const r = base(['-C', out, '--json', 'check']);
      assert.ok(r.status === 0 || r.status === 1, `check fails where .ai cannot be searched: ${r.stdout}${r.stderr}`);
    } finally {
      chmodSync(join(out, '.ai'), 0o755);
    }
  });

  await test('The converter is one file with no dependency (program 10.1)', () => {
    const src = readFileSync(FROM1_BIN, 'utf8');
    // Every static import, on one line or several, quoted either way, and every bare `import 'x'`.
    const imports = [...src.matchAll(/\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm)].map((m) => m[1] ?? m[2]);
    assert.ok(imports.length > 0);
    assert.deepEqual(imports.filter((m) => !m.startsWith('node:')), []);
    // A type of JSDoc (`@typedef {import('./x.mjs').T}`, `/** @type {import('./x.mjs').T} */`) is a comment and no
    // import at run time: the lines of comments and the JSDoc comments within a line are left out, the rest is searched.
    const dynamic = src.split('\n').filter((l) => !/^\s*(\/\*\*|\*|\/\/)/.test(l)).map((l) => l.replace(/\/\*\*.*?\*\//g, '')).filter((l) => /\brequire\(|\bimport\(/.test(l));
    assert.deepEqual(dynamic, [], 'no dynamic import or require');
    const sums = readFileSync(join(ROOT, 'dist', 'SHA256SUMS'), 'utf8');
    const digest = createHash('sha256').update(readFileSync(FROM1_BIN)).digest('hex');
    assert.ok(sums.split('\n').includes(`${digest}  base-from-1.mjs`), 'dist/SHA256SUMS holds the digest of dist/base-from-1.mjs');
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
