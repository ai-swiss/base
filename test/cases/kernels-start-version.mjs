#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["pages","cli"],"mechanism":["generated-navigation-maps","post-compaction-reentry"],"language":["en","fr","de","it"]},"title":{"en":"Kernel tests (`test/cases/kernels-start-version.mjs`): `start` writes the kernel of the call's language and the pages variant with `Vues:` in French, `keep` removes the proposed start edits, `version` lists the four kernel files, the folder language read from a rewrapped kernel, the server instructions with the folder names first.","fr":"Tests des noyaux (`test/cases/kernels-start-version.mjs`): `start` écrit le noyau de la langue de l'appel et la variante des pages avec `Vues:` en français, `keep` retire les modifications proposées par `start`, `version` liste les quatre fichiers de noyau, la langue du dossier lue dans un noyau remis en forme, les instructions du serveur avec les noms des dossiers en tête."}}
// Cases of the kernels of 2.0 (CONCEPTION 5, item 1; decision 3 D): one text per language and its pages variant,
// written by `start` in the language of the call, listed by `version`, read back as the language of the folder, sent
// by the server after the names of its folders, shown by a print as their named line, and swapped for each other by a
// change that adds or removes `Views:`.

import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { REPO_ROOT, createSuite, runNode } from '../lib/harness.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opFind } from '../../src/ops/find.mjs';

const { test, finish } = createSuite({ summary: 'KERNELS START VERSION', source: new URL(import.meta.url), declares: /^await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const DATA = (/** @type {string} */ name) => readFileSync(join(REPO_ROOT, 'data', name), 'utf8');
const work = mkdtempSync(join(tmpdir(), 'base-v7a-kernels-'));
const base = (/** @type {string[]} */ args, /** @type {string} */ input = '') => runNode(CLI, args, { timeoutMs: 120000, env: { BASE_CONFIG: '' }, input });
const json = (/** @type {string[]} */ args) => JSON.parse(base(['--json', ...args]).stdout);
// The texts an earlier program wrote into folders, withdrawn in 2.0: the rows of kernels.tsv with a withdrawn-in.
const WITHDRAWN = ['kernel.pre-2.0.en.md', 'kernel.pages.pre-2.0.en.md'];
let n = 0;
const empty = () => {
  const dir = join(work, `f${n++}`);
  mkdirSync(dir);
  return dir;
};

/** `start` then the `keep` its print gives, run as printed; returns the folder. @param {string[]} lang @param {string[]} extra */
function started(lang, extra = []) {
  const dir = empty();
  const shown = json([...lang, '-C', dir, 'start', 'Atelier', ...extra]);
  const call = shown.next.find((/** @type {any} */ x) => x.id === 'change-print')?.call;
  assert.ok(Array.isArray(call), `start gives no keep call: ${JSON.stringify(shown.next)}`);
  const kept = base(['-C', dir, ...call]);
  assert.equal(kept.status, 0, `the keep call of start, run as printed, fails: ${kept.stderr}`);
  return dir;
}

await test('start writes the kernel of the language of the call, and its keep runs as printed', () => {
  const en = started([]);
  assert.equal(readFileSync(join(en, 'AGENTS.md'), 'utf8'), `# Atelier\nBASE: 2.0.\n\n${DATA('kernel.en.md')}`);
  const fr = started(['--lang', 'fr']);
  assert.equal(readFileSync(join(fr, 'AGENTS.md'), 'utf8'), `# Atelier\nBASE: 2.0.\n\n${DATA('kernel.fr.md')}`);
  assert.deepEqual(readdirSync(fr).filter((f) => !f.startsWith('.')), ['AGENTS.md']);
  // The file of edit lines that start left in .proposed/ is removed by its keep, as a text a --put read from there.
  for (const dir of [en, fr]) assert.ok(!readdirSync(join(dir, '.proposed')).includes('start.edits'), `${dir}: keep left .proposed/start.edits`);
});

await test('start with pages-3 writes the pages variant and the token Views: in the language of that kernel', () => {
  const en = started([], ['pages-3']);
  assert.ok(readFileSync(join(en, 'AGENTS.md'), 'utf8').startsWith(`# Atelier\nBASE: 2.0. Views: pages-3.\n\n${DATA('kernel.pages.en.md')}`));
  const fr = started(['--lang', 'fr'], ['pages-3']);
  assert.ok(readFileSync(join(fr, 'AGENTS.md'), 'utf8').startsWith(`# Atelier\nBASE: 2.0. Vues: pages-3.\n\n${DATA('kernel.pages.fr.md')}`));
  assert.ok(readdirSync(fr).includes('INDEX.md'), 'no page written under Vues: pages-3.');
});

await test('version lists the kernel files of kernels.tsv, the server texts among them, with their digest and verdict', () => {
  const v = json(['version']).result;
  assert.deepEqual(v.kernels.map((/** @type {any} */ k) => k.file), ['kernel.en.md', 'kernel.fr.md', 'kernel.de.md', 'kernel.it.md', 'kernel.pages.en.md', 'kernel.pages.fr.md', 'kernel.pages.de.md', 'kernel.pages.it.md', 'kernel.server.en.md', 'kernel.server.fr.md', 'kernel.server.de.md', 'kernel.server.it.md', ...WITHDRAWN]);
  const verdicts = new Map(DATA('kernels.tsv').split('\n').filter((l) => l !== '').slice(1).map((l) => {
    const c = l.split('\t');
    return [c[0], c[12]];
  }));
  assert.ok(v.kernels.every((/** @type {any} */ k) => /^sha256:[0-9a-f]{64}$/.test(k.digest) && k.verdict === verdicts.get(k.file)));
});

await test('a kernel measured on another text than the file the build holds shows not measured on this build in version, with the date and digest of the measure, and keeps its notice in start', () => {
  const copy = join(work, 'build-copy');
  for (const part of ['src', 'data']) cpSync(join(REPO_ROOT, part), join(copy, part), { recursive: true });
  cpSync(join(REPO_ROOT, 'package.json'), join(copy, 'package.json'));
  const tsv = join(copy, 'data', 'kernels.tsv');
  const [head, ...rows] = readFileSync(tsv, 'utf8').split('\n').filter((l) => l !== '').map((l) => l.split('\t'));
  const [file, digest, date, on, verdict] = ['file', 'digest', 'date', 'measured-on', 'verdict'].map((c) => head.indexOf(c));
  const other = `sha256:${'1'.repeat(64)}`;
  // The French kernel measured on its own text, the German one on another text, the Italian one unmeasured.
  const measure = (/** @type {string[]} */ r, /** @type {string} */ onto) => r.map((c, i) => ({ [date]: '2026-12-09', [on]: onto, [verdict]: 'measured: pass' })[i] ?? c);
  const unmeasured = (/** @type {string[]} */ r) => r.map((c, i) => ({ [date]: '', [on]: '', [verdict]: 'not measured' })[i] ?? c);
  const edited = rows.map((r) => ({ 'kernel.fr.md': measure(r, r[digest]), 'kernel.de.md': measure(r, other), 'kernel.it.md': unmeasured(r) })[r[file]] ?? r);
  writeFileSync(tsv, [head, ...edited].map((r) => `${r.join('\t')}\n`).join(''));
  const run = (/** @type {string[]} */ args) => JSON.parse(runNode(join(copy, 'src', 'cli.mjs'), ['--json', ...args], { timeoutMs: 120000, env: { BASE_CONFIG: '' } }).stdout);
  const shown = new Map(run(['version']).result.kernels.map((/** @type {any} */ k) => [k.file, k.verdict]));
  assert.equal(shown.get('kernel.fr.md'), 'measured: pass', 'a pass measured on the text the build holds is not shown');
  assert.equal(shown.get('kernel.de.md'), `not measured on this build (last measured 2026-12-09 on ${other})`, 'a pass measured on another text is shown as measured');
  assert.equal(shown.get('kernel.it.md'), 'not measured');
  // A translated kernel without a measure of its own text keeps the notice of start; the French one, measured, has none.
  const notice = (/** @type {string} */ lang) => JSON.stringify(run(['--lang', lang, '-C', empty(), 'start', 'Atelier']));
  assert.ok(notice('de').includes('kernel: de translation, not measured'), 'start in German says nothing of its kernel measured on another text');
  assert.ok(!notice('fr').includes('kernel: fr translation, not measured'), 'start in French says not measured of a kernel measured on its text');
  // A measure with no date or no digest of what it read is a defect of the build.
  const badTrial = (/** @type {string[]} */ r) => r.map((c, i) => ({ [date]: '', [on]: '', [verdict]: 'trial' })[i] ?? c);
  writeFileSync(tsv, [head, ...rows.map((r) => (r[file] === 'kernel.it.md' ? badTrial(r) : r))].map((r) => `${r.join('\t')}\n`).join(''));
  assert.equal(run(['version']).refusal?.code, 'R09', 'a trial with no date and no measured-on is read');
});

await test('the language of a folder is the language of the kernel its root starts with: the finder words-1 takes the function words of that language', () => {
  /** The rows of function words that apply. @param {string} dir */
  const dropped = (dir) => {
    writeFileSync(join(dir, 'repas.md'), '# Repas\n\nLe repas avec dessert.\n');
    const state = loadState('disk', /** @type {any} */ ({ standDir: dir, foundRoot: dir }));
    return opFind(state, { words: ['repas', 'avec'] }, createMessageCatalog('en'), /** @type {any} */ ({ finder: 'words-1' })).result.function_words;
  };
  assert.deepEqual(dropped(started([])), ['en'], 'a folder whose root holds the English kernel is not read as English');
  assert.deepEqual(dropped(started(['--lang', 'fr'])), ['fr'], 'a folder whose root holds the French kernel is not read as French');
  assert.deepEqual(dropped(started(['--lang', 'fr'], ['pages-3'])), ['fr'], 'a folder whose root holds the French pages variant is not read as French');
  // A kernel an editor rewrapped (each sentence on its own line, CR LF line ends) is still the kernel of its language.
  const rewrapped = started(['--lang', 'fr']);
  const face = readFileSync(join(rewrapped, 'AGENTS.md'), 'utf8');
  writeFileSync(join(rewrapped, 'AGENTS.md'), face.replace(/\. (?=[A-ZÀ-Ý])/g, '.\n').replace(/\n/g, '\r\n'));
  assert.deepEqual(dropped(rewrapped), ['fr'], 'a French kernel rewrapped by an editor is no longer read as French');
});

/** The member `instructions` that `base serve` sends from a folder, with the words of `serve` given. @param {string} dir @param {string[]} [words] */
function instructionsOf(dir, words = []) {
  const input = `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } })}\n`;
  const r = base(['-C', dir, 'serve', ...words], input);
  return JSON.parse(r.stdout.split('\n')[0]).result.instructions;
}
// One host keeps the first 4,096 characters of the member, counted in UTF-16 code units (the length of a string).
const HOST_KEEPS = 4096;

await test('the server sends the line of folders first, then the server text of the language of its folders, under the 4,096 characters a host keeps', () => {
  /** @type {Array<[string, string[]]>} */
  const langs = [['en', []], ['fr', ['--lang', 'fr']]];
  for (const [lang, words] of langs) {
    const dir = started(words);
    const instructions = instructionsOf(dir);
    assert.ok(instructions.startsWith(`folders: ${basename(dir)}.\n\n`), `${lang}: ${instructions.slice(0, 80)}`);
    assert.ok(instructions.endsWith(DATA(`kernel.server.${lang}.md`).trimEnd()), `${lang}: the member does not end with data/kernel.server.${lang}.md`);
    assert.ok(instructions.length < HOST_KEEPS, `${lang}: ${instructions.length} characters`);
  }
});

await test('the line of folders at its worst: names that fill it end with "and n more"; the member stays under 4,096 in each language, and a folder of another language makes it English', () => {
  const en = started([]);
  const fr = started(['--lang', 'fr']);
  const many = (/** @type {string} */ dir) => Array.from({ length: 40 }, (_, i) => ['--folders', `${'a-long-folder-name-'.repeat(2)}${i}=${dir}`]).flat();
  for (const [lang, dir] of [['en', en], ['fr', fr]]) {
    const instructions = instructionsOf(dir, many(dir));
    const line = instructions.slice(0, instructions.indexOf('\n\n'));
    assert.match(line, /^folders: .+ and \d+ more\.$/, `${lang}: ${line}`);
    assert.ok(instructions.endsWith(DATA(`kernel.server.${lang}.md`).trimEnd()), `${lang}: not the ${lang} server text`);
    assert.ok(instructions.length < HOST_KEEPS, `${lang}: ${instructions.length} characters at the worst line of folders`);
  }
  const mixed = instructionsOf(fr, ['--folders', `fr=${fr}`, '--folders', `en=${en}`]);
  assert.ok(mixed.startsWith('folders: fr, en.\n\n') && mixed.endsWith(DATA('kernel.server.en.md').trimEnd()), 'folders of two languages are not served the English text');
});

/** The rows of data/kernels.tsv by file, each as an object by the names of its header. */
const KERNEL_ROWS = (() => {
  const [head, ...lines] = DATA('kernels.tsv').split('\n').filter((l) => l !== '').map((l) => l.split('\t'));
  return new Map(lines.map((c) => [c[head.indexOf('file')], Object.fromEntries(head.map((h, i) => [h, c[i]]))]));
})();
/** The named line of a kernel file: the column `named line` of its row. @param {string} file */
const named = (file) => String(KERNEL_ROWS.get(file)?.['named line']);
/** The lines of a kernel file that are not blank. @param {string} file */
const kernelLines = (file) => DATA(file).split('\n').filter((l) => l !== '');
/** The indented lines of a text form of `change`: the text of each thing added and the lines of each thing changed. */
const thingLines = (/** @type {string} */ out) => out.split('\n').filter((l) => /^ {4}/.test(l));
/** `change --edit AGENTS.md` from one head line to another, its text form, then its keep run as printed. */
function editHead(/** @type {string} */ dir, /** @type {string} */ from, /** @type {string} */ to) {
  const args = ['-C', dir, 'change', '--edit', 'AGENTS.md', '--old', from, '--new', to];
  const shown = json(args);
  assert.equal(shown.exit, 0, `the change of the head line is refused: ${JSON.stringify(shown.refusal)}`);
  const text = base(args).stdout;
  const call = shown.next.find((/** @type {any} */ x) => x.id === 'change-print')?.call;
  assert.ok(Array.isArray(call), `the change gives no keep call: ${JSON.stringify(shown.next)}`);
  const kept = base(['-C', dir, ...call]);
  assert.equal(kept.status, 0, `the keep of the change, run as printed, fails: ${kept.stderr}`);
  return text;
}

await test('the print of start shows each line of the new file once, and the kernel as its named line with its digest and the call that prints it whole', () => {
  /** @type {[string[], string][]} */
  const cases = [[[], 'kernel.en.md'], [['--lang', 'fr'], 'kernel.fr.md']];
  for (const [lang, file] of cases) {
    const dir = empty();
    const out = base([...lang, '-C', dir, 'start', 'Atelier']).stdout.split('\n');
    const row = /** @type {Record<string, string>} */ (KERNEL_ROWS.get(file));
    const said = out.filter((l) => l.includes(named(file)));
    assert.equal(said.length, 1, `the print of start does not name ${file} by its line ${named(file)}, once: ${said.length}`);
    assert.ok(said[0].includes(row.digest) && said[0].includes(`base data ${file}`), `the named line gives no digest or no call that prints the kernel whole: ${said[0]}`);
    assert.ok(base(['data', file]).stdout === DATA(file), `base data ${file}, the call the named line gives, does not print the kernel whole`);
    for (const l of kernelLines(file)) assert.ok(!out.some((o) => o.includes(l)), `the print of start shows a paragraph of ${file} whole: ${l.slice(0, 60)}`);
    // Every other line of the file written stands once in the print, whether under its thing or in the patch.
    const call = JSON.parse(base(['--json', ...lang, '-C', dir, 'start', 'Atelier']).stdout).next.find((/** @type {any} */ x) => x.id === 'change-print').call;
    assert.equal(base(['-C', dir, ...call]).status, 0, 'the keep of start, run as printed, fails');
    const shownAs = (/** @type {string} */ l) => out.filter((o) => o.replace(/^(\+| {4})/, '') === l).length;
    for (const l of readFileSync(join(dir, 'AGENTS.md'), 'utf8').split('\n').filter((x) => x !== '' && !kernelLines(file).includes(x))) {
      assert.equal(shownAs(l), 1, `the line "${l}" of the file start writes stands ${shownAs(l)} times in its print`);
    }
  }
});

await test('a change that adds Views: to a root with the kernel proposes the pages variant of its language, and the print names both by their lines', () => {
  /** @type {[string[], string, string, string, string][]} */
  const cases = [[[], 'BASE: 2.0.', 'Views', 'kernel.en.md', 'kernel.pages.en.md'], [['--lang', 'fr'], 'BASE: 2.0.', 'Vues', 'kernel.fr.md', 'kernel.pages.fr.md']];
  for (const [lang, head, word, plain, pages] of cases) {
    const dir = started(lang);
    const out = editHead(dir, head, `${head} ${word}: pages-3.`);
    assert.ok(readFileSync(join(dir, 'AGENTS.md'), 'utf8').startsWith(`# Atelier\n${head} ${word}: pages-3.\n\n${DATA(pages)}`), `adding ${word}: to a root with ${plain} does not give it ${pages}`);
    const things = thingLines(out);
    const names = (/** @type {string} */ mark, /** @type {string} */ file) => things.some((l) => l.startsWith(`    ${mark} ${named(file)}  ${KERNEL_ROWS.get(file)?.digest}`));
    assert.ok(names('-', plain) && names('+', pages), `the print does not name ${plain} and ${pages} by their lines and digests: ${things.join(' | ').slice(0, 400)}`);
    assert.ok(things.every((l) => !kernelLines(plain).some((k) => l.endsWith(k)) && !kernelLines(pages).some((k) => l.endsWith(k))), 'the print shows a paragraph of a kernel whole');
  }
});

await test('a change that removes Views: from a root with the pages variant proposes the kernel of its language back', () => {
  /** @type {[string[], string, string, string][]} */
  const cases = [[[], 'BASE: 2.0.', 'Views', 'kernel.en.md'], [['--lang', 'fr'], 'BASE: 2.0.', 'Vues', 'kernel.fr.md']];
  for (const [lang, head, word, plain] of cases) {
    const dir = started(lang, ['pages-3']);
    editHead(dir, `${head} ${word}: pages-3.`, head);
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), `# Atelier\n${head}\n\n${DATA(plain)}`, `removing ${word}: does not give the root ${plain} back`);
  }
});

await test('a change of the disk where Views: was added by hand proposes the bytes written there, and its keep writes them', () => {
  const dir = started([]);
  const written = readFileSync(join(dir, 'AGENTS.md'), 'utf8').replace('BASE: 2.0.', 'BASE: 2.0. Views: pages-3.');
  writeFileSync(join(dir, 'AGENTS.md'), written);
  const shown = json(['-C', dir, 'change']);
  assert.equal(shown.exit, 0, `the change of the disk is refused: ${JSON.stringify(shown.refusal)}`);
  assert.deepEqual(shown.result.also_changed, [], 'the bytes written by hand are said to have changed beside the proposal');
  assert.equal(base(['-C', dir, 'keep', shown.result.witness]).status, 0, 'the keep of the change of the disk fails');
  assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), written, 'the bytes written by hand were not kept as they stand');
});

await test('a change that adds Views: to a root whose kernel was edited keeps the bytes given', () => {
  // A kernel with one word changed is no text of data/kernels.tsv: nothing names it, and the bytes given stand.
  const dir = started([]);
  const given = readFileSync(join(dir, 'AGENTS.md'), 'utf8').replace('This folder holds', 'This folder now holds').replace('BASE: 2.0.', 'BASE: 2.0. Views: pages-3.');
  const shown = JSON.parse(base(['--json', '-C', dir, 'change', '--put', 'AGENTS.md'], given).stdout);
  assert.equal(shown.exit, 0, `the change of an edited kernel is refused: ${JSON.stringify(shown.refusal)}`);
  const call = shown.next.find((/** @type {any} */ x) => x.id === 'change-print')?.call;
  assert.equal(base(['-C', dir, ...call]).status, 0, 'the keep of the change, run as printed, fails');
  assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), given, 'an edited kernel was swapped for another text');
});

await test('a harness file of the register is never uncited, whichever harness: the register is the one list', () => {
  // A folder whose files cite one another, where `uncited` is given: a copy of the hut, and one note no file cites.
  const dir = join(work, `hut-${n++}`);
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), dir, { recursive: true });
  writeFileSync(join(dir, 'notes.md'), '# Notes\n\nA note.\n');
  const [head, ...rows] = DATA('harness-files.tsv').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const files = rows.map((r) => r[head.indexOf('file')]).filter((f) => !f.includes('/'));
  for (const file of files) writeFileSync(join(dir, file), '@AGENTS.md\n');
  const remarks = json(['-C', dir, 'check']).result.remarks;
  const uncited = (/** @type {string} */ file) => remarks.some((/** @type {any} */ r) => r.kind === 'uncited' && r.address === file);
  assert.ok(uncited('notes.md'), `check gives no uncited remark for a note no file cites, so the case proves nothing: ${JSON.stringify(remarks).slice(0, 300)}`);
  for (const file of files) assert.ok(!uncited(file), `check calls the harness file ${file} uncited`);
});

await test('review fixes: .proposed holds swapped kernel, Adopts/space blank line before kernel, EN->FR collapses both, new file lines do not hide existing-file rule', () => {
  // 1. `.proposed/AGENTS.md.txt` holds the swapped pages kernel before keep runs.
  const d1 = started([]);
  const sh1 = JSON.parse(base(['--json', '-C', d1, 'change', '--edit', 'AGENTS.md', '--old', 'BASE: 2.0.', '--new', 'BASE: 2.0. Views: pages-3.']).stdout);
  assert.equal(sh1.exit, 0);
  const waiting = readFileSync(join(d1, '.proposed', 'AGENTS.md.txt'), 'utf8');
  assert.ok(waiting.includes(DATA('kernel.pages.en.md')), '.proposed/AGENTS.md.txt must hold the swapped pages kernel');

  // 2. Root face with `Adopts:` and a space-only blank line before the kernel: check finds the kernel and Views: swaps it.
  const d2 = started([]);
  mkdirSync(join(d2, 'sub'), { recursive: true });
  writeFileSync(join(d2, 'sub', 'AGENTS.md'), '# Sub\n\n## Rules\n\n### Keep notes\nKeep notes.\n');
  writeFileSync(join(d2, 'AGENTS.md'), `# Atelier\nBASE: 2.0.\nAdopts: sub\n   \n${DATA('kernel.en.md')}`);
  const agreeD2 = JSON.parse(base(['--json', '-C', d2, 'change']).stdout);
  assert.equal(base(['-C', d2, 'keep', agreeD2.result.witness]).status, 0);
  const chkD2 = json(['-C', d2, 'check']);
  assert.ok(!JSON.stringify(chkD2).includes('no-kernel'), `Adopts/space-blank root falsely flagged no-kernel: ${JSON.stringify(chkD2.result.remarks)}`);
  editHead(d2, 'BASE: 2.0.', 'BASE: 2.0. Views: pages-3.');
  assert.ok(readFileSync(join(d2, 'AGENTS.md'), 'utf8').includes(DATA('kernel.pages.en.md')), 'Views: swap failed behind Adopts and space-only blank line');

  // 3. Cross-language EN -> FR kernel swap collapses both the removed EN kernel and the added FR kernel.
  const d3 = started([]);
  const frRoot = `# Atelier\nBASE: 2.0.\n\n${DATA('kernel.fr.md')}`;
  const out3 = base(['-C', d3, 'change', '--put', 'AGENTS.md'], frRoot).stdout;
  const things3 = thingLines(out3);
  assert.ok(things3.some((l) => l.startsWith(`    - ${named('kernel.en.md')}  ${KERNEL_ROWS.get('kernel.en.md')?.digest}`)), `removed EN kernel not collapsed: ${things3.join(' | ').slice(0, 300)}`);
  assert.ok(things3.some((l) => l.startsWith(`    + ${named('kernel.fr.md')}  ${KERNEL_ROWS.get('kernel.fr.md')?.digest}`)), `added FR kernel not collapsed: ${things3.join(' | ').slice(0, 300)}`);
  assert.ok(things3.every((l) => !kernelLines('kernel.en.md').some((k) => l.endsWith(k))), 'removed EN kernel paragraph printed verbatim');

  // 4. Lines in a newly created file do not suppress the body of an added rule in an existing AGENTS.md.
  const d4 = started([]);
  const ruleLine = 'Always check the date before booking.';
  const edits4 = [
    JSON.stringify(['write', 'rule', '.#check-the-date', `### Check the date\n\n${ruleLine}\n`]),
    JSON.stringify(['write', 'file', 'notes.md', `# Notes\n\n### Check the date\n\n${ruleLine}\n`]),
  ].join('\n') + '\n';
  const out4 = base(['-C', d4, 'change', '--edits', '-'], edits4).stdout;
  assert.ok(thingLines(out4).some((l) => l.includes(ruleLine)), `rule body suppressed by colliding new file: ${thingLines(out4).join(' | ')}`);

  // 5. UTF-8 BOM-prefixed root face: check reads the kernel and Views: swaps it while preserving the leading BOM.
  const d5 = started([]);
  writeFileSync(join(d5, 'AGENTS.md'), `\uFEFF# Atelier\nBASE: 2.0.\n\n${DATA('kernel.en.md')}`);
  const agreeD5 = JSON.parse(base(['--json', '-C', d5, 'change']).stdout);
  assert.equal(base(['-C', d5, 'keep', agreeD5.result.witness]).status, 0);
  const chkD5 = json(['-C', d5, 'check']);
  assert.ok(!JSON.stringify(chkD5).includes('no-kernel'), `BOM root falsely flagged no-kernel: ${JSON.stringify(chkD5.result.remarks)}`);
  editHead(d5, 'BASE: 2.0.', 'BASE: 2.0. Views: pages-3.');
  const bomAfter = readFileSync(join(d5, 'AGENTS.md'), 'utf8');
  assert.ok(bomAfter.startsWith('\uFEFF# Atelier\n') && bomAfter.includes(DATA('kernel.pages.en.md')), 'BOM root failed to swap kernel or dropped leading BOM');
});

// The texts withdrawn in 2.0: the kernels `none` and `pages-3` that the start of the pre-release wrote, whose bytes
// the cp6 oracle holds.
const ORACLE = (/** @type {string} */ name) => readFileSync(join(REPO_ROOT, 'test', 'oracle', 'cp6', name), 'utf8');
/** The root the start of the pre-release wrote, and what follows its kernel. @param {boolean} pages @param {string} [rest] */
const preReleaseFace = (pages, rest = '') => `# Atelier\nBASE: 2.0.${pages ? ' Views: pages-3.' : ''}\n\n${ORACLE(pages ? 'kernel.pages-3.en.md' : 'kernel.none.en.md')}${rest}`;
/** A folder agreed as a person agrees it, its root face the bytes given. @param {string} face */
function agreed(face) {
  const dir = empty();
  writeFileSync(join(dir, 'AGENTS.md'), face);
  const shown = json(['-C', dir, 'change']);
  assert.equal(shown.exit, 0, `the root is refused: ${JSON.stringify(shown.refusal)}`);
  assert.equal(base(['-C', dir, 'keep', shown.result.witness]).status, 0, 'the keep of the root fails');
  return dir;
}
/** The remark of a kind in the JSON form of check. @param {any} j @param {string} kind */
const remarkOf = (j, kind) => (j.result?.remarks ?? []).find((/** @type {any} */ r) => r.kind === kind);
const nextIds = (/** @type {any} */ j) => (j.next ?? []).map((/** @type {any} */ x) => x.id);

await test('a root that starts with a withdrawn kernel gets the remark kernel withdrawn in 2.0 with the two files of its repair, and neither no kernel found nor no-kernel', () => {
  /** @type {[boolean, string, string][]} */
  const cases = [[false, 'kernel.pre-2.0.en.md', 'kernel.en.md'], [true, 'kernel.pages.pre-2.0.en.md', 'kernel.pages.en.md']];
  for (const [pages, old, file] of cases) {
    const dir = agreed(preReleaseFace(pages, 'Our own sentence.\n'));
    for (const lang of [[], ['--lang', 'fr']]) {
      const j = json([...lang, '-C', dir, 'check']);
      const row = remarkOf(j, 'kernel withdrawn in');
      assert.ok(row && row.address === 'AGENTS.md' && row.argument === '2.0', `${old}: no remark kernel withdrawn in 2.0 on AGENTS.md: ${JSON.stringify(j.result?.remarks)}`);
      assert.ok(row.message.includes(old) && row.message.includes(file), `${old}: the repair does not name the file found and ${file}: ${row.message}`);
      assert.ok((j.head ?? []).some((/** @type {any} */ h) => h.id === 'kernel-withdrawn-in'), `${old}: no head line kernel-withdrawn-in`);
      assert.equal(remarkOf(j, 'no kernel found'), undefined, `${old}: check also says no kernel found`);
      for (const args of [['find', 'atelier'], ['at', '.'], ['check']]) assert.ok(!nextIds(json([...lang, '-C', dir, ...args])).includes('no-kernel'), `${old}: base ${args.join(' ')} carries no-kernel`);
    }
  }
});

await test('the replace the remark names is printed as two named lines, and its keep leaves the kernel in force with what followed', () => {
  /** @type {[boolean, string, string][]} */
  const cases = [[false, 'kernel.pre-2.0.en.md', 'kernel.en.md'], [true, 'kernel.pages.pre-2.0.en.md', 'kernel.pages.en.md']];
  for (const [pages, old, file] of cases) {
    const dir = agreed(preReleaseFace(pages, 'Our own sentence.\n'));
    const edits = `${JSON.stringify(['replace', 'AGENTS.md', base(['data', old]).stdout, base(['data', file]).stdout])}\n`;
    const out = base(['-C', dir, 'change', '--edits', '-'], edits).stdout;
    const things = thingLines(out);
    const said = (/** @type {string} */ mark, /** @type {string} */ f) => things.filter((l) => l.startsWith(`    ${mark} ${named(f)}  ${KERNEL_ROWS.get(f)?.digest}`)).length;
    assert.ok(said('-', old) === 1 && said('+', file) === 1, `the print does not name ${old} and ${file} by one line each: ${things.join(' | ').slice(0, 400)}`);
    assert.ok(things.every((l) => !kernelLines(old).some((k) => l.endsWith(k)) && !kernelLines(file).some((k) => l.endsWith(k))), 'the print shows a paragraph of a kernel whole');
    const call = JSON.parse(base(['--json', '-C', dir, 'change', '--edits', '-'], edits).stdout).next.find((/** @type {any} */ x) => x.id === 'change-print')?.call;
    assert.deepEqual(call.slice(-2), ['--edits', '-'], `the keep call does not read the edits from the input: ${JSON.stringify(call)}`);
    const kept = base(['-C', dir, ...call], edits);
    assert.equal(kept.status, 0, `the keep of the replace, run as printed, fails: ${kept.stderr}`);
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), `# Atelier\nBASE: 2.0.${pages ? ' Views: pages-3.' : ''}\n\n${DATA(file)}Our own sentence.\n`);
    const j = json(['-C', dir, 'check']);
    assert.equal(remarkOf(j, 'kernel withdrawn in'), undefined, 'the remark stands after its repair');
    assert.equal(remarkOf(j, 'no kernel found'), undefined, 'the kernel in force is not found after the repair');
  }
});

await test('a withdrawn kernel rewrapped or edited is no kernel found', () => {
  // The text as written is the control: it is found, so the two that are not prove the match is exact.
  assert.ok(remarkOf(json(['-C', agreed(preReleaseFace(false)), 'check']), 'kernel withdrawn in'), 'the withdrawn text as written is not found');
  const text = ORACLE('kernel.none.en.md');
  const rewrapped = text.replace(/\. (?=[A-Z])/g, '.\n');
  const edited = text.replace('This folder', 'This one folder');
  assert.notEqual(rewrapped, text);
  assert.notEqual(edited, text);
  for (const kernel of [rewrapped, edited]) {
    const j = json(['-C', agreed(`# Atelier\nBASE: 2.0.\n\n${kernel}`), 'check']);
    assert.equal(remarkOf(j, 'kernel withdrawn in'), undefined, 'a withdrawn text changed is read as withdrawn');
    assert.ok(remarkOf(j, 'no kernel found'), `a withdrawn text changed is not no kernel found: ${JSON.stringify(j.result?.remarks)}`);
  }
});

await test('a root whose description is a server text is no kernel found and gives no language, whether the text stands as written or followed by sentences', () => {
  for (const rest of ['', 'Unser eigener Satz.\n']) {
    const dir = agreed(`# Atelier\nBASE: 2.0.\n\n${DATA('kernel.server.de.md')}${rest}`);
    assert.ok(remarkOf(json(['-C', dir, 'check']), 'no kernel found'), `a server text is read as the kernel of the folder (${JSON.stringify(rest)})`);
    const state = loadState('disk', /** @type {any} */ ({ standDir: dir, foundRoot: dir }));
    assert.deepEqual(opFind(state, { words: ['atelier'] }, createMessageCatalog('en'), /** @type {any} */ ({ finder: 'words-1' })).result.function_words, [], 'the server text gave the folder a language');
    assert.ok(instructionsOf(dir).endsWith(DATA('kernel.server.en.md').trimEnd()), 'a server of the folder sends the server text of another language than English');
  }
});

await test('start, connect, the server text and a change of Views: never give or swap a withdrawn text; version lists it', () => {
  const withdrawn = WITHDRAWN.map((f) => DATA(f).trimEnd());
  const holdsNone = (/** @type {string} */ what, /** @type {string} */ text) => assert.ok(withdrawn.every((w) => !text.includes(w)), `${what} holds a withdrawn text`);
  const pre = agreed(preReleaseFace(false));
  const startedIn = started([]);
  holdsNone('the root start writes', readFileSync(join(startedIn, 'AGENTS.md'), 'utf8'));
  const pasted = json(['-C', pre, 'connect', 'paste']).result.text;
  assert.equal(pasted, DATA('kernel.en.md').trimEnd(), 'connect paste on a pre-release root does not give the English kernel in force');
  assert.ok(instructionsOf(pre).endsWith(DATA('kernel.server.en.md').trimEnd()), 'the server does not send the English server text for a pre-release root');
  // Adding Views: to a root whose description is a withdrawn text swaps nothing: the bytes given stand.
  editHead(pre, 'BASE: 2.0.', 'BASE: 2.0. Views: pages-3.');
  assert.equal(readFileSync(join(pre, 'AGENTS.md'), 'utf8'), preReleaseFace(false).replace('BASE: 2.0.', 'BASE: 2.0. Views: pages-3.'), 'a change of Views: swapped a withdrawn text');
  const listed = json(['version']).result.kernels.filter((/** @type {any} */ k) => WITHDRAWN.includes(k.file));
  assert.deepEqual(listed.map((/** @type {any} */ k) => [k.file, k.digest, k.state]), WITHDRAWN.map((f) => [f, KERNEL_ROWS.get(f)?.digest, 'withdrawn in 2.0']));
});

finish();
