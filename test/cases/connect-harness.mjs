#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["pages","cli"],"mechanism":["conversational-shaping-scaled-guide"]},"title":{"en":"Connect tests (`test/cases/connect-harness.mjs`): `base connect <harness>`, the print of `start` that names it under the marks of the register of harness files, the three remarks of `check` on the root, the `next:` id `no-kernel`.","fr":"Tests de connect (`test/cases/connect-harness.mjs`): `base connect <harness>`, l'affichage de `start` qui le nomme sous les marques du registre des fichiers de harnais, les trois remarques de `check` sur la racine, l'identifiant `next:` `no-kernel`."}}
// Cases of `base connect <harness>` (CONCEPTION 5, item 5; 4.6, items 1 and 5; 6.1), a short spelling of
// `change --put <harness file>`: the file is the row of the harness in suite-interface/harness-files.tsv, the list of
// files of the interface, and the text is its row in data/harnesses.tsv, the table of the product; the print of
// `start` that names that call when the environment marks of that table name a harness; the three remarks of `check`
// that read those tables and the table of kernels; and the `next:` id `no-kernel`, whose sentence ends with the first
// sentence of paragraph 4 of the kernel of the language of the call, read from that file.
//
// The program is src/cli.mjs, so that the cases hold on the sources before a build. Every call is made with the marks
// of the table set empty, unless the case sets one: a mark set to an empty value names no harness, and the cases hold
// whatever harness runs the suite.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runNode, useHermeticGit } from '../lib/harness.mjs';
import { SERVER_TOOLS } from '../../src/ops/table.mjs';
import { witnessForm } from '../../src/core/witness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'CONNECT HARNESS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'base-v7a-connect-'));

/** The rows of a table with a header line, as objects by the names of its columns. @param {string} path */
function table(path) {
  const [head, ...rows] = readFileSync(join(REPO_ROOT, path), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  return { head, rows: rows.map((cells) => Object.fromEntries(head.map((c, i) => [c, cells[i] ?? '']))) };
}
/** The rows in force of a register of suite-interface/. @param {string} name */
const register = (name) => table(`suite-interface/${name}`).rows.filter((r) => r['withdrawn-in'] === '');
// The harness files in force that `connect` writes without --settings, each with its text and marks from the table
// of the product; the settings files of harness-settings.tsv are drafted by `connect --settings` (harness-settings.mjs).
const PRODUCT = new Map(table('data/harnesses.tsv').rows.map((r) => [r.harness, r]));
const SETTINGS = new Set(register('harness-settings.tsv').map((r) => r.file));
const HARNESSES = register('harness-files.tsv').filter((r) => !SETTINGS.has(r.file)).map((r) => ({ ...r, ...PRODUCT.get(r.harness) }));
const marksOf = (/** @type {Record<string, string>} */ row) => (row.marks === '-' ? [] : row.marks.split(/[ ,]+/).filter(Boolean));
// Every mark of the table set empty: no harness is named, whatever harness runs this suite.
const NO_MARKS = Object.fromEntries(HARNESSES.flatMap(marksOf).map((m) => [m, '']));
const CLAUDE = /** @type {Record<string, string>} */ (HARNESSES.find((r) => r.harness === 'claude'));
const IN_CLAUDE = { ...NO_MARKS, [marksOf(CLAUDE)[0]]: '1' };
// The ids of lines.tsv in their order: the remarks of `check` stand in that order (CONCEPTION 4.6, item 1).
const LINE_ORDER = register('lines.tsv').map((r) => r.id);
const REMARKS = new Set(register('lines.tsv').filter((r) => r.region === 'remark').map((r) => r.id));

/** One call of the program from the sources. @param {string} dir @param {string[]} args @param {{ env?: Record<string, string>, input?: string }} [o] */
const base = (dir, args, { env = {}, input } = {}) => runNode(CLI, ['-C', dir, ...args], { timeoutMs: 120000, env: { BASE_CONFIG: '', ...NO_MARKS, ...env }, input });
/** The JSON form of one call; a call that gives no JSON fails with what it printed. @param {string} dir @param {string[]} args @param {{ env?: Record<string, string>, input?: string }} [opts] */
function json(dir, args, opts) {
  const r = base(dir, ['--json', ...args], opts);
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base --json ${args.join(' ')} gave no JSON: exit ${r.status}: ${(r.stdout + r.stderr).slice(0, 600)}`);
  }
}
const ids = (/** @type {any[] | undefined} */ list) => (list ?? []).map((x) => x.id);
const nextOf = (/** @type {any} */ j, /** @type {string} */ id) => (j.next ?? []).find((/** @type {any} */ n) => n.id === id);

/** Every entry of a folder, dot entries included and `.git` left out, path -> digest of its bytes or `dir`. */
function snapshot(/** @type {string} */ dir, rel = '', out = new Map()) {
  for (const name of readdirSync(join(dir, rel)).sort()) {
    if (name === '.git') continue;
    const r = rel === '' ? name : `${rel}/${name}`;
    if (lstatSync(join(dir, r)).isDirectory()) {
      out.set(`${r}/`, 'dir');
      snapshot(dir, r, out);
    } else out.set(r, createHash('sha256').update(readFileSync(join(dir, r))).digest('hex'));
  }
  return out;
}
const changed = (/** @type {Map<string, string>} */ a, /** @type {Map<string, string>} */ b) => [...new Set([...a.keys(), ...b.keys()])].filter((p) => a.get(p) !== b.get(p)).sort();
const visible = (/** @type {string} */ dir) => readdirSync(dir).filter((n) => !n.startsWith('.')).sort();

let n = 0;
const fresh = () => {
  const dir = join(work, `f${++n}`);
  mkdirSync(dir);
  return dir;
};

/**
 * A folder started as a person starts one: `start`, then the keep its print names, run as printed.
 * @param {{ lang?: string, pages?: boolean, env?: Record<string, string> }} [o]
 */
function started({ lang, pages = false, env = {} } = {}) {
  const dir = fresh();
  const words = [...(lang ? ['--lang', lang] : []), 'start', 'Atelier', ...(pages ? ['pages-3'] : [])];
  const shown = json(dir, words, { env });
  assert.equal(shown.exit, 0, `start is refused: ${JSON.stringify(shown.refusal)}`);
  const call = nextOf(shown, 'change-print')?.call;
  assert.ok(Array.isArray(call), `start names no keep to run: ${JSON.stringify(shown.next)}`);
  const kept = json(dir, call, { env });
  assert.equal(kept.result?.outcome, 'kept', `the keep that start printed does not keep: ${JSON.stringify(kept.refusal ?? kept.result)}`);
  return dir;
}

/** A folder agreed as a person agrees it, whose root face starts with no kernel the program carries. */
function noKernel() {
  const dir = fresh();
  writeFileSync(join(dir, 'AGENTS.md'), '# Office\nBASE: 2.0.\n\nThe office.\n');
  const shown = json(dir, ['change']);
  const kept = json(dir, ['keep', shown.result.witness]);
  assert.equal(kept.result?.outcome, 'kept', `the folder with no kernel is not agreed: ${JSON.stringify(kept.refusal ?? kept.result)}`);
  return dir;
}

/**
 * The first sentence of paragraph 4 of the kernel of a language, from its first clause on (CONCEPTION 4.6, item 5:
 * "from show the exact text"), without its stop: read from the file, as the program reads it.
 * @param {string} lang
 */
function kernelClause(lang) {
  const paragraphs = readFileSync(join(REPO_ROOT, 'data', `kernel.${lang}.md`), 'utf8').replace(/\r\n/g, '\n').split(/\n{2,}/);
  const fourth = paragraphs[3] ?? '';
  const first = fourth.slice(0, fourth.search(/\.(?:\s|$)/));
  return first.slice(first.indexOf(', ') + 2);
}

// ---------------------------------------------------------------------------------------------------------------
// `base connect <harness>`

await test('the register of harness files keeps the list of files alone; the text and the marks are the table of the product, one row per harness in force', () => {
  assert.deepEqual(table('suite-interface/harness-files.tsv').head, ['harness', 'file', 'since', 'withdrawn-in'], 'the register of the interface carries more than its list of files');
  assert.deepEqual(table('data/harness-files.tsv'), table('suite-interface/harness-files.tsv'), 'data/harness-files.tsv is not the copy of the register: run node scripts/extract-data.mjs');
  assert.deepEqual(table('data/harnesses.tsv').head, ['harness', 'text', 'marks'], 'data/harnesses.tsv has other columns than harness, text, marks');
  assert.deepEqual([...PRODUCT.keys()].sort(), HARNESSES.map((r) => r.harness).sort(), 'data/harnesses.tsv does not hold one row per harness in force of the register');
  for (const r of HARNESSES) assert.ok(r.text !== '' && r.marks !== '', `data/harnesses.tsv: the row ${r.harness} has an empty cell`);
});

await test('connect refuses a harness that is no row in force of the register: R01 form, a hint that lists every row, nothing written', () => {
  const dir = started();
  const before = snapshot(dir);
  const j = json(dir, ['connect', 'bogus-harness'], { env: IN_CLAUDE });
  assert.equal(j.exit, 2, `connect bogus-harness is not refused: ${JSON.stringify(j)}`);
  assert.deepEqual([j.refusal?.code, j.refusal?.cause], ['R01', 'form'], `connect bogus-harness is not R01 form: ${JSON.stringify(j.refusal)}`);
  assert.match(String(j.refusal?.argument), /bogus-harness/, 'the argument of the refusal does not name the harness given');
  const hint = String(j.result?.hint ?? '');
  for (const r of HARNESSES) assert.ok(hint.includes(r.harness) && hint.includes(r.file), `the hint does not list the row ${r.harness} (${r.file}): ${hint}`);
  const t = base(dir, ['connect', 'bogus-harness']);
  assert.equal(t.status, 2);
  assert.match(t.stdout + t.stderr, /^hint: .*claude/m, `the text form prints no hint that lists the rows: ${t.stdout}${t.stderr}`);
  const none = json(dir, ['connect']);
  assert.deepEqual([none.refusal?.code, none.refusal?.cause], ['R01', 'missing'], `connect with no harness is not R01 missing: ${JSON.stringify(none.refusal)}`);
  assert.deepEqual(changed(before, snapshot(dir)), [], 'a refused connect wrote in the folder');
});

/** The print of `connect claude` on a started folder, with the folder before and after it. */
function connectClaude() {
  const dir = started();
  const before = snapshot(dir);
  const shown = json(dir, ['connect', 'claude']);
  return { dir, before, shown, after: snapshot(dir) };
}

await test('connect claude prints as change --put CLAUDE.md does with the text of its row: the print, a witness, the change-print line whose call is the keep of the waiting text; it writes .proposed/CLAUDE.md.txt and nothing else', () => {
  const { dir, before, shown, after } = connectClaude();
  assert.equal(shown.exit, 0, `connect claude is refused: ${JSON.stringify(shown.refusal)}`);
  const w = shown.result.witness;
  assert.match(String(w), witnessForm('v3'), `connect gives no witness: ${JSON.stringify(shown.result)}`);
  assert.deepEqual(shown.result.waits, ['.proposed/CLAUDE.md.txt'], 'the text of the row does not wait under .proposed/');
  assert.match(String(shown.result.patch), /^\+\+\+ b\/CLAUDE\.md$/m, 'the print does not show the file CLAUDE.md');
  assert.match(String(shown.result.patch), new RegExp(`^\\+${CLAUDE.text}$`, 'm'), 'the print does not show the text of the row');
  const line = nextOf(shown, 'change-print');
  assert.ok(line, `connect has no change-print line: ${JSON.stringify(shown.next)}`);
  assert.deepEqual(line.call, ['keep', w, '--put', 'CLAUDE.md=.proposed/CLAUDE.md.txt'], 'the call of change-print is not the keep of the waiting text');
  assert.equal(readFileSync(join(dir, '.proposed', 'CLAUDE.md.txt'), 'utf8'), `${CLAUDE.text}\n`, 'the waiting file is not the text of the row and one line feed');
  assert.ok(!existsSync(join(dir, 'CLAUDE.md')), 'connect wrote CLAUDE.md before any keep');
  const others = changed(before, after).filter((p) => !['.proposed/', '.proposed/.gitignore', '.proposed/CLAUDE.md.txt'].includes(p));
  assert.deepEqual(others, [], 'connect wrote another file than its waiting text');
  const text = base(dir, ['connect', 'claude']).stdout;
  assert.ok(text.includes(`base keep ${w} --put CLAUDE.md=.proposed/CLAUDE.md.txt`), `the text form does not print the keep: ${text.slice(-600)}`);
  // The same proposal as the change it spells: the same text on standard input gives the same witness.
  const same = json(dir, ['change', '--put', 'CLAUDE.md'], { input: `${CLAUDE.text}\n` });
  assert.equal(same.result.witness, w, 'change --put CLAUDE.md with the text of the row gives another witness');
});

await test('the keep that connect prints, run as printed, writes CLAUDE.md with the pointer CP6 wrote (@AGENTS.md and a line feed) and takes its waiting file away', () => {
  const { dir, shown } = connectClaude();
  const kept = json(dir, nextOf(shown, 'change-print').call);
  assert.equal(kept.result?.outcome, 'kept', `the keep of connect does not keep: ${JSON.stringify(kept.refusal ?? kept.result)}`);
  assert.equal(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n', 'CLAUDE.md is not the pointer of CP6');
  assert.deepEqual(visible(dir), ['AGENTS.md', 'CLAUDE.md'], 'the keep of connect wrote another file');
  assert.ok(!existsSync(join(dir, '.proposed', 'CLAUDE.md.txt')), 'the waiting text stays once kept');
});

await test('connect proposes the file and the text of the row of every harness in force, a file under a dot name included (a harness file is excepted from dot name, program 2.13), as change --put of that file does', () => {
  const underDot = (/** @type {string} */ f) => f.split('/').some((s) => s.startsWith('.'));
  for (const r of HARNESSES.filter((h) => !underDot(h.file))) {
    const dir = started();
    const shown = json(dir, ['connect', r.harness]);
    assert.equal(shown.exit, 0, `connect ${r.harness} is refused: ${JSON.stringify(shown.refusal)}`);
    assert.deepEqual(nextOf(shown, 'change-print')?.call?.slice(2), ['--put', `${r.file}=.proposed/${r.file}.txt`], `connect ${r.harness} does not propose ${r.file}`);
    assert.equal(readFileSync(join(dir, '.proposed', `${r.file}.txt`), 'utf8'), `${r.text}\n`, `connect ${r.harness} does not propose the text of its row`);
  }
  // A harness file is excepted from `dot name` (program 2.13, What a source declines): `connect` proposes it, with the
  // answer and the witness of the change it spells.
  for (const r of HARNESSES.filter((h) => underDot(h.file))) {
    const dir = started();
    let text = `${r.text}\n`;
    if (r.text === 'merge:servers') {
      text = `${JSON.stringify({ servers: { base: { type: 'stdio', command: 'base', args: ['serve'] } } }, null, 2)}\n`;
    } else if (r.text === 'merge:mcpServers') {
      text = `${JSON.stringify({ mcpServers: { base: { command: 'base', args: ['serve'] } } }, null, 2)}\n`;
    }
    const spelled = json(dir, ['change', '--put', r.file], { input: text });
    const shown = json(dir, ['connect', r.harness]);
    assert.equal(shown.exit, spelled.exit, `connect ${r.harness} does not answer as change --put ${r.file}: ${JSON.stringify(shown.refusal)}`);
    assert.deepEqual(shown.refusal ? [shown.refusal.code, shown.refusal.cause] : null, spelled.refusal ? [spelled.refusal.code, spelled.refusal.cause] : null, `connect ${r.harness} is not refused as change --put ${r.file} is`);
    assert.equal(shown.result?.witness ?? null, spelled.result?.witness ?? null, `connect ${r.harness} gives another witness than change --put ${r.file}`);
    assert.equal(shown.exit, 0, `connect ${r.harness} is refused, although ${r.file} is a harness file: ${JSON.stringify(shown.refusal)}`);
    assert.match(String(shown.result?.witness), /^v3:[0-9a-f]{64}$/, `connect ${r.harness} gives no witness for ${r.file}`);
  }
});

await test('connect is a product command of the usage and of the register of operations, and no tool of the server', () => {
  assert.ok(!SERVER_TOOLS.some((t) => t.name === 'connect' || t.operation === 'connect'), 'connect is offered as a tool of the server');
  const row = register('operations.tsv').find((r) => r.name === 'connect');
  assert.ok(row, 'suite-interface/operations.tsv has no row connect in force');
  assert.equal(row.arguments, '<harness>');
  const usage = base(fresh(), []).stdout;
  assert.match(usage, /^ {2}connect <harness> \[--settings\] \[--set <capability>=<level>\.\.\.\]$/m, `the usage does not list connect: ${usage}`);
});

// ---------------------------------------------------------------------------------------------------------------
// The print of `start`

await test('start names base connect <harness> for after its keep when the marks of the table of the product name a harness, in the language of the call; its call stays the keep of start', () => {
  for (const r of HARNESSES.filter((h) => marksOf(h).length > 0)) {
    for (const mark of marksOf(r)) {
      const j = json(fresh(), ['start', 'Atelier'], { env: { [mark]: '1' } });
      const line = nextOf(j, 'change-print');
      assert.ok(line?.text.includes(`base connect ${r.harness}`), `with ${mark} set, the print of start does not name base connect ${r.harness}: ${line?.text}`);
      assert.deepEqual(line.call.slice(2), ['--edits', '.proposed/start.edits'], 'the call of the print of start is no longer its keep');
    }
  }
  const fr = nextOf(json(fresh(), ['--lang', 'fr', 'start', 'Atelier'], { env: IN_CLAUDE }), 'change-print');
  assert.ok(fr?.text.includes('base connect claude'), `in French, the print of start does not name base connect claude: ${fr?.text}`);
  assert.ok(fr.text.startsWith('montre'), `the line of start is not in French: ${fr.text}`);
  const none = nextOf(json(fresh(), ['start', 'Atelier']), 'change-print');
  assert.ok(none && !none.text.includes('connect'), `with no mark set, the print of start names connect: ${none?.text}`);
});

// ---------------------------------------------------------------------------------------------------------------
// The remarks of `check`

/** The remark ids of the head of a check, and the rows of its member `remarks` by kind. @param {any} j */
const remarksOf = (j) => ({ head: ids(j.head).filter((id) => REMARKS.has(id)), rows: new Map((j.result?.remarks ?? []).map((/** @type {any} */ r) => [r.kind, [r.kind, r.address, r.argument, r.message]])) });

await test('check: no harness file for <harness> stands, with its repair base connect <harness>, when the marks name a harness whose file the folder lacks; tidy stands; absent without the mark and once the file is kept', () => {
  const dir = started();
  const j = json(dir, ['check'], { env: IN_CLAUDE });
  const h = (j.head ?? []).find((/** @type {any} */ x) => x.id === 'no-harness-file-for');
  assert.ok(h, `check names no missing harness file: ${JSON.stringify(j.head)}`);
  assert.deepEqual(h.arguments, ['claude']);
  const row = remarksOf(j).rows.get('no harness file for');
  assert.ok(row, `the member remarks has no row for the harness file: ${JSON.stringify(j.result?.remarks)}`);
  assert.deepEqual(row.slice(0, 3), ['no harness file for', 'CLAUDE.md', 'claude']);
  assert.ok(String(row[3]).includes('base connect claude'), `the remark gives no repair: ${row[3]}`);
  assert.ok(ids(j.next).includes('tidy'), `a remark with a repair brings no tidy: ${JSON.stringify(ids(j.next))}`);
  const without = json(dir, ['check']);
  assert.ok(!ids(without.head).includes('no-harness-file-for'), 'with no mark set, check names a missing harness file');
  assert.ok(!ids(without.next).includes('tidy'), 'with nothing to repair, check carries tidy');
  const shown = json(dir, ['connect', 'claude']);
  json(dir, nextOf(shown, 'change-print').call);
  assert.ok(!ids(json(dir, ['check'], { env: IN_CLAUDE }).head).includes('no-harness-file-for'), 'check names a missing harness file once it is kept');
  // Each mark of the table of the product names its harness and the file of its row of the register.
  for (const r of HARNESSES) {
    for (const mark of marksOf(r)) {
      const markRow = remarksOf(json(started(), ['check'], { env: { [mark]: '1' } })).rows.get('no harness file for');
      assert.deepEqual(markRow?.slice(1, 3), [r.file, r.harness], `with ${mark} set, check does not name the harness file of ${r.harness}`);
    }
  }
});

// A tool whose harness file is a server entry merged into a host file (`merge:`) reads `AGENTS.md` by itself: its
// session already has the kernel, and that file holds no instructions, so no mark of the product names it.
await test('a harness whose file is a merged server entry carries no mark: in a Cursor session (CURSOR_AGENT) start names no connect and check names no missing harness file', () => {
  const merged = HARNESSES.filter((r) => r.text.startsWith('merge:'));
  assert.ok(merged.length > 0, 'the table of the product has no harness whose file is a merged server entry');
  for (const r of merged) assert.deepEqual(marksOf(r), [], `data/harnesses.tsv: ${r.harness} is a merged server entry and carries the marks ${r.marks}`);
  const env = { CURSOR_AGENT: '1' };
  const line = nextOf(json(fresh(), ['start', 'Atelier'], { env }), 'change-print');
  assert.ok(line && !line.text.includes('connect'), `in a Cursor session, the print of start names connect: ${line?.text}`);
  const j = json(started(), ['check'], { env });
  assert.ok(!ids(j.head).includes('no-harness-file-for'), `in a Cursor session, check names a missing harness file: ${JSON.stringify(j.head)}`);
});

await test('check: no kernel found stands when the description of the root face starts with no kernel of data/kernels.tsv, and not on a folder started in English or in French, with or without pages', () => {
  const j = json(noKernel(), ['check']);
  assert.ok(ids(j.head).includes('no-kernel-found'), `check does not say that no kernel is found: ${JSON.stringify(j.head)}`);
  const row = remarksOf(j).rows.get('no kernel found');
  assert.ok(row && row[1] === 'AGENTS.md' && String(row[3]).length > 0, `the member remarks has no row for the kernel, with its repair: ${JSON.stringify(j.result?.remarks)}`);
  for (const o of [{}, { lang: 'fr' }, { pages: true }, { lang: 'fr', pages: true }]) {
    const k = json(started(o), ['check']);
    assert.ok(!ids(k.head).includes('no-kernel-found'), `a folder started with ${JSON.stringify(o)} has no kernel found: ${JSON.stringify(k.head)}`);
  }
});

await test("check: page language differs from the kernel's stands when Views: is written in one language and the kernel is of another, in the order of lines.tsv among the remarks", () => {
  for (const [lang, word, other] of [['fr', 'Vues:', 'Views:'], ['en', 'Views:', 'Vues:']]) {
    const dir = started({ lang, pages: true });
    assert.ok(!ids(json(dir, ['check']).head).includes('page-language-differs-from-the-kernel-s'), `a folder started in ${lang} with pages has two languages`);
    const face = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    assert.ok(face.split('\n')[1].includes(word), `the head line of a folder started in ${lang} does not hold ${word}`);
    writeFileSync(join(dir, 'AGENTS.md'), face.replace(word, other));
    const j = json(dir, ['check']);
    const { head, rows } = remarksOf(j);
    assert.ok(head.includes('page-language-differs-from-the-kernel-s'), `with ${other} and the kernel in ${lang}, check says nothing: ${JSON.stringify(j.head)}`);
    assert.ok(String(rows.get("page language differs from the kernel's")?.[3] ?? '').length > 0, 'the remark gives no repair');
    assert.deepEqual(head, [...head].sort((a, b) => LINE_ORDER.indexOf(a) - LINE_ORDER.indexOf(b)), `the remarks are not in the order of lines.tsv: ${head.join(', ')}`);
  }
  assert.ok(!ids(json(started(), ['check']).head).includes('page-language-differs-from-the-kernel-s'), 'a folder that declares no views has two languages');
});

// ---------------------------------------------------------------------------------------------------------------
// The `next:` id `no-kernel`

await test('no-kernel: find, at, check and change carry it on a root face with no kernel, its sentence ending with the first sentence of paragraph 4 of the kernel of the language of the call; with a kernel none does', () => {
  const en = kernelClause('en');
  const fr = kernelClause('fr');
  assert.ok(en.startsWith('show the exact text'), `paragraph 4 of data/kernel.en.md no longer starts its first sentence as the design reads it: ${en}`);
  assert.ok(fr.startsWith('montre le texte exact'), `paragraph 4 of data/kernel.fr.md no longer starts its first sentence as the design reads it: ${fr}`);
  const dir = noKernel();
  const four = [['find', 'office'], ['at', '.'], ['check'], ['change']];
  for (const args of four) {
    const line = nextOf(json(dir, args), 'no-kernel');
    assert.ok(line, `base ${args.join(' ')} carries no no-kernel line`);
    assert.ok(line.text.endsWith(en), `the no-kernel line of base ${args.join(' ')} does not end with the clause of the English kernel: ${line.text}`);
    assert.equal(line.call, null);
    const said = nextOf(json(dir, ['--lang', 'fr', ...args]), 'no-kernel');
    assert.ok(said?.text.endsWith(fr), `in French, the no-kernel line of base ${args.join(' ')} does not end with the clause of the French kernel: ${said?.text}`);
  }
  assert.ok(!ids(json(dir, ['facts']).next).includes('no-kernel'), 'facts carries no-kernel');
  const kept = started();
  for (const args of four) assert.ok(!ids(json(kept, args).next).includes('no-kernel'), `base ${args.join(' ')} carries no-kernel on a folder started with a kernel`);
});

finish();
