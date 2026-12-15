#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Build-script tests (`test/test-build-scripts.mjs`): one module inliner, the `--check` modes.","fr":"Tests des scripts de construction (`test/test-build-scripts.mjs`): un seul assembleur de modules, les modes `--check`."}}
// The build scripts of the repository: the one module inliner (scripts/inline-modules.mjs), the line format of
// data/guide.edits and the page files of the guide it is built from (scripts/guide-change.mjs, scripts/bundle.mjs) with
// no passage copied between its guide pages, the --check mode of
// scripts/build-catalogs.mjs, which names a generated page edited by hand, the pure functions of scripts/catalogs/
// that check the catalogs before a page is built from them, the Markdown readers of scripts/extract-data.mjs
// (scripts/program-markdown.mjs) and what that script does with a file it cannot read, and
// scripts/verify-reproducible.mjs against HEAD. The Studio build has its own tests in test/test-studio-units.mjs; the
// modes of extract-data, in test/test-surfaces.mjs.

import assert from 'node:assert/strict';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inlineModules } from '../scripts/inline-modules.mjs';
import { GUIDE_PAGES_DIR, encodeChangeString, guideLine, readGuidePages } from '../scripts/guide-change.mjs';
import { mechanismsProblems, parityProblems, simulationsProblems } from '../scripts/catalogs/validate.mjs';
import { mechanismsMd, parseDocFrontmatter, simulationsMd } from '../scripts/catalogs/markdown.mjs';
import { commandProblems, scriptGuardProblems, stringsProblems } from '../scripts/catalogs/portal-page.mjs';
import { extractTableTsv, tableCells, tableRow } from '../scripts/program-markdown.mjs';
import { SUITE_COPIES } from '../scripts/extract-data.mjs';
import { manifestTextDiffers } from '../scripts/suite/manifest.mjs';
import { buildReadings, readTexts } from '../scripts/build-readings.mjs';
import { readLibrary } from '../simulations/scenes/library.mjs';
import { NAMED_PARAGRAPHS, PART1_MARKER, PART2_MARKER, clauseCoverage, clausesOf, partsProblems, splitProgram, unmarkedRefusals } from '../scripts/program-parts.mjs';
import { examplesOf, unreadExampleLines, wordsOfCall } from './lib/program-examples.mjs';
import { GIT_ENV, REPO_ROOT as ROOT, createSuite, git, requireCommands, runNode } from './lib/harness.mjs';

requireCommands([
  { cmd: 'git', why: 'scripts/verify-reproducible.mjs lists and archives the files it builds with it' },
  { cmd: 'tar', why: 'scripts/verify-reproducible.mjs --check-committed unpacks the archive of HEAD with it' },
]);

// The cases this file declares, one `await test(` at the start of a line each: the summary says how many ran of them,
// and test/test-all.mjs fails a run that ran fewer.
const { test, finish } = createSuite({ summary: 'Summary', source: new URL(import.meta.url), declares: /^await test\(/gm });

/** A folder of modules, from { 'name.mjs': 'source' }; returns its path. */
function modules(files) {
  const dir = mkdtempSync(join(tmpdir(), 'base-inline-'));
  for (const [name, src] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), src);
  }
  return dir;
}

/** Runs the inlined entry as a script and returns what it exports. */
function run(dir, entry, options = {}) {
  const { blocks, entryId } = inlineModules(join(dir, entry), { root: dir, ...options });
  return new Function(`${blocks.join('\n')}return ${entryId};`)();
}

await test('inline-modules: each module keeps its private names, in evaluation order after its imports', () => {
  const dir = modules({
    'a.mjs': "const label = 'a';\nexport function a() { return label; }\n",
    'b.mjs': "const label = 'b';\nexport const b = () => label;\n",
    'main.mjs': "import { a } from './a.mjs';\nimport { b as bee } from './b.mjs';\nconst label = 'main';\nexport function all() { return [a(), bee(), label].join(','); }\nexport { label };\n",
  });
  try {
    const { blocks, files, entryExports } = inlineModules(join(dir, 'main.mjs'), { root: dir });
    assert.deepEqual(files.map((f) => f.slice(dir.length + 1)), ['a.mjs', 'b.mjs', 'main.mjs']);
    assert.match(blocks[0], /^\/\/ === a\.mjs ===\nconst __m0 = \(\(\) => \{\n/);
    assert.deepEqual(entryExports, ['all', 'label']);
    assert.equal(run(dir, 'main.mjs').all(), 'a,b,main');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test('inline-modules: a module imported twice is inlined once; node: modules become namespace imports for a program only', () => {
  const dir = modules({
    'shared.mjs': 'export const n = 1;\n',
    'x.mjs': "import { n } from './shared.mjs';\nexport const x = n;\n",
    'main.mjs': "import { readFileSync } from 'node:fs';\nimport { x } from './x.mjs';\nimport { n } from './shared.mjs';\nexport const sum = x + n;\nexport const read = typeof readFileSync;\n",
  });
  try {
    const program = inlineModules(join(dir, 'main.mjs'), { root: dir, nodeImports: true });
    assert.equal(program.blocks.length, 3);
    assert.deepEqual(program.nodeImports, ["import * as __node_fs from 'node:fs';"]);
    assert.match(program.blocks[2], /const \{ readFileSync \} = __node_fs;/);
    assert.throws(() => inlineModules(join(dir, 'main.mjs'), { root: dir }), /^Error: main\.mjs: imports node:fs, and this build makes a page/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test('inline-modules: every import or export form it does not rewrite stops it, naming the file', () => {
  const forms = [
    ["import dflt from './dep.mjs';", /an import or export form that scripts\/inline-modules\.mjs does not rewrite, near "import dflt/],
    ["import * as all from './dep.mjs';", /does not rewrite, near "import \* as all/],
    ["import './dep.mjs';", /does not rewrite, near "import '\.\/dep\.mjs'/],
    ['export default 1;', /does not rewrite, near "export default 1;"/],
    ["export * from './dep.mjs';", /does not rewrite, near "export \* from/],
    ['export let n = 1;', /`export let n`: an exported let is copied once/],
    ['export var n = 1;', /`export var n`: an exported var is copied once/],
    ['const a = 1;\nexport { a as b };', /`export \{ a as b \}`: an export list names bindings as they are/],
  ];
  for (const [src, expected] of forms) {
    const dir = modules({ 'dep.mjs': 'export const d = 1;\n', 'main.mjs': `${src}\n` });
    try {
      assert.throws(() => inlineModules(join(dir, 'main.mjs'), { root: dir }), (e) => e.message.startsWith('main.mjs: ') && expected.test(e.message), src);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // A dynamic import, import.meta and a property named import or export are expressions, and stay.
  const dir = modules({ 'main.mjs': "export const o = {\n  import: 1,\n  export: 2,\n};\nexport const lazy = () => import('./x.mjs');\n" });
  try {
    assert.deepEqual(Object.keys(run(dir, 'main.mjs')), ['o', 'lazy']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test('inline-modules: a name the imported module does not export stops it, naming both files', () => {
  const dir = modules({
    'dep.mjs': 'export const d = 1;\nconst hidden = 2;\n',
    'main.mjs': "import { d, hidden } from './dep.mjs';\nexport const x = d + hidden;\n",
  });
  try {
    assert.throws(() => inlineModules(join(dir, 'main.mjs'), { root: dir }), /^Error: main\.mjs: imports hidden from \.\/dep\.mjs, which dep\.mjs does not export$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test('inline-modules: an import cycle stops it, naming the cycle', () => {
  const dir = modules({
    'a.mjs': "import { b } from './b.mjs';\nexport const a = 1;\n",
    'b.mjs': "import { a } from './a.mjs';\nexport const b = 2;\n",
  });
  try {
    assert.throws(() => inlineModules(join(dir, 'a.mjs'), { root: dir }), /import cycle a\.mjs -> b\.mjs -> a\.mjs/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test('inline-modules: a line that looks like an import or an export inside a template literal or a comment stops it, naming the line', () => {
  const cases = [
    ["export const page = `\nimport { a } from './x.mjs';\n`;", /^main\.mjs: line 2, "import \{ a \} from '\.\/x\.mjs';" starts a line inside a template literal/],
    ["/*\nexport { a };\n*/\nexport const b = 1;", /^main\.mjs: line 2, "export \{ a \};" starts a line inside a comment/],
    ['export const page = `${1 + `\nexport function f() {}\n`}`;', /line 2, "export function f\(\) \{\}" starts a line inside a template literal/],
  ];
  for (const [src, expected] of cases) {
    const dir = modules({ 'main.mjs': `${src}\n` });
    try {
      assert.throws(() => inlineModules(join(dir, 'main.mjs'), { root: dir }), (e) => expected.test(e.message), src);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // Regular expressions, divisions and strings that hold quotes, backticks or slashes do not hide the export after them.
  const dir = modules({
    'main.mjs': "const re = /[`'/]\\//g;\nconst half = (4 / 2) / 1;\nconst s = 'it\\'s `x`' + \"/*\";\nconst t = `a${'`'}b`;\nexport const all = [re.source, half, s, t].join('|');\n",
  });
  try {
    assert.equal(run(dir, 'main.mjs').all, "[`'/]\\/|2|it's `x`/*|a`b");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test('inline-modules: `export const` with a declaration list stops it; a const holding commas inside brackets does not', () => {
  for (const src of ['export const a = 1, b = 2;', 'export const a = f(1),\n  b = [2, 3];']) {
    const dir = modules({ 'main.mjs': `const f = (x) => x;\n${src}\n` });
    try {
      assert.throws(() => inlineModules(join(dir, 'main.mjs'), { root: dir }), /^Error: main\.mjs: line 2, `export const a` declares a list, and the closure that inlines the module would return its first name only/, src);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const dir = modules({ 'main.mjs': "export const o = { a: [1, 2], b: (x, y) => x + y }\nexport const s = `${1}, ${2}`;\nexport const r = /,/.source;\nconst x = 1, y = 2;\nexport { x, y };\n" });
  try {
    assert.deepEqual(Object.keys(run(dir, 'main.mjs')), ['o', 's', 'r', 'x', 'y']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test('program-markdown: a table cell keeps an escaped \\| as one |; a row with another number of cells than the header stops the read, naming it', () => {
  assert.deepEqual(tableCells('| `a \\| b` | c\\d |'), ['`a | b`', 'c\\d']);
  assert.equal(extractTableTsv('| A | B |\n|---|---|\n| `x \\| y` | z |\n\nafter\n', 'C.9'), '`x | y`\tz\n');
  assert.equal(tableRow(['a|b', 'c']), '| a\\|b | c |');
  assert.deepEqual(tableCells(tableRow(['a|b', 'c'])), ['a|b', 'c']);
  assert.throws(() => extractTableTsv('| A | B |\n|---|---|\n| `x | y` | z |\n', 'C.9'), /^Error: C\.9: the row "\| `x \| y` \| z \|" has 3 cells, the header has 2; a \| inside a cell is written \\\|$/);
  assert.throws(() => extractTableTsv('| A |\n|---|\n', 'C.9'), /^Error: C\.9: the table holds no row$/);
});

/** A copy of what scripts/extract-data.mjs reads: the specification, the scripts, data/, the page files of the guide, the files it copies from suite/ and suite-interface/, the table of the operations, the causes and sentences of the converter, and the core they read. */
function extractDataCopy() {
  const copy = mkdtempSync(join(tmpdir(), 'base-extract-'));
  for (const d of ['specs', 'data', 'scripts', 'suite-interface', GUIDE_PAGES_DIR]) cpSync(join(ROOT, d), join(copy, d), { recursive: true });
  mkdirSync(join(copy, 'suite'));
  for (const f of SUITE_COPIES) copyFileSync(join(ROOT, 'suite', f), join(copy, 'suite', f));
  mkdirSync(join(copy, 'src', 'ops'), { recursive: true });
  mkdirSync(join(copy, 'src', 'from-1'), { recursive: true });
  copyFileSync(join(ROOT, 'src', 'ops', 'table.mjs'), join(copy, 'src', 'ops', 'table.mjs'));
  for (const f of ['causes.mjs', 'sentences.mjs']) copyFileSync(join(ROOT, 'src', 'from-1', f), join(copy, 'src', 'from-1', f));
  cpSync(join(ROOT, 'src', 'core'), join(copy, 'src', 'core'), { recursive: true });
  mkdirSync(join(copy, 'rules'));
  copyFileSync(join(ROOT, 'rules', 'purged-names.tsv'), join(copy, 'rules', 'purged-names.tsv'));
  return copy;
}

await test('extract-data: a file it cannot read stops it, naming the file and the error, and is never reported as a difference', () => {
  const copy = extractDataCopy();
  try {
    const go = (...args) => runNode(join(copy, 'scripts/extract-data.mjs'), args);
    assert.equal(go('--check').status, 0, go('--check').stderr);
    for (const name of ['operations.tsv', 'codes.tsv', 'kernel.en.md']) {
      const file = join(copy, 'data', name);
      const before = readFileSync(file);
      rmSync(file);
      mkdirSync(file);
      for (const mode of [['--check'], ['--from-data']]) {
        const r = go(...mode);
        assert.equal(r.status, 1, `${name} ${mode}`);
        assert.match(r.stderr, new RegExp(`extract-data: data/${name.replace(/\./g, '\\.')} cannot be read \\(EISDIR\\); make it a readable file`), `${name} ${mode}: ${r.stderr}`);
        assert.doesNotMatch(r.stderr, new RegExp(`DIFFERS data/${name.replace(/\./g, '\\.')}`), `${name} ${mode}`);
      }
      rmSync(file, { recursive: true });
      writeFileSync(file, before);
    }
    assert.equal(go('--check').status, 0);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('extract-data: --check --release asks a pass measured on the kernel file the build holds, and no verdict of a withdrawn row', () => {
  const copy = extractDataCopy();
  try {
    const go = (/** @type {string[]} */ ...args) => runNode(join(copy, 'scripts/extract-data.mjs'), args);
    const tsv = join(copy, 'data', 'kernels.tsv');
    const [head, ...rows] = readFileSync(tsv, 'utf8').split('\n').filter((l) => l !== '').map((l) => l.split('\t'));
    const [verdict, withdrawn, date, on, digest] = ['verdict', 'withdrawn-in', 'date', 'measured-on', 'digest'].map((c) => head.indexOf(c));
    assert.ok(verdict > 0 && withdrawn > 0 && date > 0 && on > 0, `kernels.tsv has no column verdict, withdrawn-in, date or measured-on: ${head.join(', ')}`);
    const held = rows.filter((r) => r[withdrawn] !== '');
    assert.ok(held.length > 0 && held.every((r) => r[verdict] === 'not measured'), 'the withdrawn rows do not read not measured, so the case proves nothing');
    const readings = `${readFileSync(join(copy, 'data', 'readings.tsv'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('kernel:')).join('\n')}\n`;
    /**
     * A reading of every kernel in force, of the verdict given (pass, fail or trial), on the day given and on the
     * digest `onOf` gives for its row; kernels.tsv written from the readings, and its spec table from it.
     * @param {string} pass @param {(r: string[]) => string} onOf
     */
    const measured = (pass, onOf = (r) => r[digest]) => {
      const read = (/** @type {string[]} */ r) => [`kernel:${r[0]}`, onOf(r), 'model=m', pass, 'the light measure', '-', '2026-12-09', '0', '-'].join('\t');
      writeFileSync(join(copy, 'data', 'readings.tsv'), `${readings}${rows.filter((r) => r[withdrawn] === '').map(read).join('\n')}\n`);
      assert.equal(runNode(join(copy, 'scripts/build-readings.mjs'), []).status, 0, 'build-readings did not write kernels.tsv');
      const written = go('--from-data');
      assert.equal(written.status, 0, written.stderr);
      return go('--check', '--release');
    };
    const pass = measured('pass');
    assert.equal(pass.status, 0, pass.stderr);
    const one = rows.find((r) => r[withdrawn] === '')?.[0];
    const fail = measured('trial');
    assert.equal(fail.status, 1);
    assert.ok(fail.stderr.includes(`the line of ${one} reads "trial"`), fail.stderr);
    assert.ok(held.every((r) => !fail.stderr.includes(`the line of ${r[0]} reads`)), fail.stderr);
    // A pass measured on another text than the file the build holds is no pass of this build.
    const other = `sha256:${'0'.repeat(64)}`;
    const stale = measured('pass', () => other);
    assert.equal(stale.status, 1, stale.stdout);
    assert.ok(stale.stderr.includes(`the line of ${one} reads "not measured on this build (last measured 2026-12-09 on ${other})"`), stale.stderr);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('extract-data: the registers keep their rules, every message has its French row, and the counts are printed', () => {
  const copy = extractDataCopy();
  try {
    const go = (...args) => runNode(join(copy, 'scripts/extract-data.mjs'), args);
    const ok = go('--check');
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /^registers: \d+ refusal causes in force over 9 codes \(4 non-answers, \d+ withdrawn rows\), \d+ option names, \d+ next: ids, \d+ envelope lines, \d+ messages;/m);
    const fr = join(copy, 'data', 'messages-fr.tsv');
    const en = join(copy, 'data', 'messages-en.tsv');
    const frBefore = readFileSync(fr, 'utf8');
    const enBefore = readFileSync(en, 'utf8');
    const named = (/** @type {RegExp} */ re, /** @type {string} */ what) => {
      const r = go('--check');
      assert.equal(r.status, 1, what);
      assert.match(r.stderr, re, what);
    };
    // A key of the English table with no French row, and a French row whose places differ.
    writeFileSync(fr, frBefore.replace(/^R02 kind\t[^\n]*\n/m, ''));
    named(/DIFFERS data\/messages-fr\.tsv: 1 key\(s\) of messages-en\.tsv have no row: R02 kind/, 'a missing French row');
    writeFileSync(fr, frBefore.replace(/^(hint busy\t[^\n]*)\{file\}/m, '$1{fichier}'));
    named(/data\/messages-fr\.tsv: hint busy: the places \{fichier\} are not those of the English row, \{file\}/, 'a place renamed');
    writeFileSync(fr, frBefore);
    // An English sentence changed: the French table was written for another one, and says so.
    writeFileSync(en, enBefore.replace(/^(R02 kind\t[^\n]*)$/m, '$1 Changed.'));
    named(/data\/messages-fr\.tsv: was not written for the messages-en\.tsv in use/, 'a stale translation');
    // No sentence says that nothing is written, in any language.
    writeFileSync(en, enBefore.replace(/^(R02 kind\t[^\n]*)$/m, '$1 Nothing was written.'));
    named(/data\/messages-en\.tsv: R02 kind says that nothing is written/, 'nothing is written');
    // A cause of the registry with no sentence, and a sentence of a cause the registry lacks.
    writeFileSync(en, enBefore.replace(/^R02 kind\t[^\n]*\n/m, '').replace(/^R02 no row\t/m, 'R02 no rows\t'));
    named(/the cause R02 kind of data\/refusals\.tsv has no sentence/, 'a cause with no sentence');
    named(/R02 no rows is no cause in force of data\/refusals\.tsv/, 'a sentence with no cause');
    writeFileSync(en, enBefore.replace(/^next tidy\t/m, 'next tidier\t'));
    named(/next tidier names no next: id in force of data\/next\.tsv/, 'a next: sentence with no id');
    named(/check-labels/, 'check-labels names it too');
    writeFileSync(en, enBefore);
    // An option of the command line with no row in force in the register of options.
    for (const dir of ['suite-interface', 'data']) {
      const file = join(copy, dir, 'options.tsv');
      writeFileSync(file, readFileSync(file, 'utf8').replace(/^find\t--exact\t2\t2\.0\t\n/m, ''));
    }
    named(/data\/options\.tsv: find --exact is an option of src\/ops\/table\.mjs with no row in force/, 'an option with no row');
    assert.match(go().stderr, /not written: suite-interface\/options\.tsv is not the file suite-interface\/MANIFEST lists|options\.tsv/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('extract-data: the rules of the registers that read several files each fail by name (scripts/register-rules.mjs)', () => {
  const copy = extractDataCopy();
  try {
    const go = () => runNode(join(copy, 'scripts/extract-data.mjs'), ['--check']);
    /** Each register of suite-interface/ and data/ as `edit` makes it, then --check names `re`; the copy is put back. */
    const named = (/** @type {string} */ file, /** @type {(t: string) => string} */ edit, /** @type {RegExp} */ re, /** @type {string} */ what) => {
      const paths = file.startsWith('data/') || file.startsWith('specs/') || file.startsWith('rules/') ? [join(copy, file)] : ['suite-interface', 'data'].map((d) => join(copy, d, file));
      const before = paths.map((f) => readFileSync(f, 'utf8'));
      paths.forEach((f, i) => writeFileSync(f, edit(before[i])));
      const r = go();
      paths.forEach((f, i) => writeFileSync(f, before[i]));
      assert.equal(r.status, 1, what);
      assert.match(r.stderr, re, what);
    };
    named('rules/purged-names.tsv', (t) => `${t}options.tsv\tfind --exact\t2.0\t2.0\n`, /find --exact is a name purged before 2\.0/, 'a purged name reused');
    named('refusals.tsv', (t) => t.replace(/^(R09\tdefect\t[^\n]*\t)$/m, '$12.0'), /R09 defect was withdrawn in 2\.0, before any edition published it/, 'a row withdrawn before the first edition');
    named('options.tsv', (t) => t.replace(/^find\t--exact\t2\t/m, 'find\t--exact\t4\t'), /find --exact: the ring is "4", none of 2, 3/, 'a ring of no set');
    named('options.tsv', (t) => t.replace(/^serve\t--write\t3\t/m, 'serve\t--write\t2\t'), /serve --write: ring 2 on serve, an operation of ring 3/, 'ring 2 on a command of the product');
    named('operations.tsv', (t) => t.replace(/^(start\t[^\n]*\t)3(\t2\.0\t)$/m, '$12$2'), /start: the ring is "2", and is 3/, 'an operation Part 1 does not state, ring 2');
    named('refusals.tsv', (t) => t.replace(/^R07\tfile not read\t/m, 'R07\tnot read\t'), /the cause name "not read" stands under R04 and R07/, 'one cause name under two codes');
    named('data/messages-en.tsv', (t) => t.replace(/^(R05 slug\t)[^\n]*$/m, (_, k) => k + (/^R05 not text\t([^\n]*)$/m.exec(t)?.[1] ?? '')), /R05 not text, R05 slug share one sentence/, 'two causes, one sentence');
    named('specs/program.md', (t) => t.replace('**eleven tools at most**', '**ten tools at most**'), /4\.2: says \*\*ten tools at most\*\*, and SERVER_TOOLS of src\/ops\/table\.mjs holds 11 tools/, 'the count of the tools');
    named('refusals.tsv', (t) => t.replace(/^R09\tdefect\t/m, 'R09\tdefect again\t'), /CAUSES_WITHOUT_VECTOR of scripts\/extract-data\.mjs lists R09 defect, which is no cause in force/, 'a listed cause with no row');
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('extract-data: importing the script runs no mode and writes nothing; main() returns the exit code', () => {
  const copy = extractDataCopy();
  try {
    const url = pathToFileURL(join(copy, 'scripts/extract-data.mjs')).href;
    const r = runNode('--input-type=module', ['-e', `const m = await import(${JSON.stringify(url)}); console.log(typeof m.main);`]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'function\n');
    assert.equal(r.stderr, '');
    const usage = runNode('--input-type=module', ['-e', `const m = await import(${JSON.stringify(url)}); process.exitCode = m.main(['--bogus']) === 2 ? 0 : 1;`]);
    assert.equal(usage.status, 0, usage.stderr);
    assert.match(usage.stderr, /^usage: node scripts\/extract-data\.mjs/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('dist/base.mjs and dist/base-from-1.mjs import modules of Node alone, statically, and call no import() and no require() at run time', { holds: ['C11'] }, () => {
  for (const file of ['base.mjs', 'base-from-1.mjs']) {
    const src = readFileSync(join(ROOT, 'dist', file), 'utf8');
    // The bundle inlines every module of the program as a closure: its only module-level statements that import are
    // the lines that open with `import`, and each names a module of Node.
    const lines = src.split('\n').filter((l) => /^import\b/.test(l));
    assert.ok(lines.length > 0, `dist/${file} imports nothing: it is no bundle of the program`);
    const other = lines.filter((l) => !/^import (?:\* as [\w$]+|\{[^}]*\}|[\w$]+) from 'node:[a-z_/]+';$/.test(l));
    assert.deepEqual(other, [], `dist/${file} imports a module that is not of Node`);
    // A type of JSDoc (`{import('./x.mjs').T}`) is a comment, not a call: comment lines and JSDoc within a line are left out.
    const dynamic = src.split('\n').filter((l) => !/^\s*(\/\*\*|\*|\/\/)/.test(l)).map((l) => l.replace(/\/\*\*.*?\*\//g, '')).filter((l) => /\brequire\(|\bimport\(/.test(l));
    assert.deepEqual(dynamic, [], `dist/${file} calls import() or require()`);
  }
});

/**
 * The build of verify-reproducible plays every step of npm run build:catalogs, and names a step it cannot play.
 * @param {string} copy a committed copy of the repository @param {(...args: string[]) => any} go verify-reproducible on it
 */
function buildPlaysEveryStep(copy, go) {
  // A title of a suite changed in its line check: is a change of the list of docs/evidence.md, which
  // build-evidence-groups writes.
  const suite = join(copy, 'test/test-checks.mjs');
  const source = readFileSync(suite, 'utf8');
  writeFileSync(suite, source.replace('"title":{"en":"Index of checks tests', '"title":{"en":"Tests of the index of checks'));
  const retitled = go();
  assert.equal(retitled.status, 1, retitled.stdout);
  assert.match(retitled.stderr, /^FAIL the files of the working tree are not the build of its sources: [^\n]*docs\/evidence\.md/);
  writeFileSync(suite, source);

  // A step of package.json that is not node <script>.mjs is named, not passed over.
  const pkg = join(copy, 'package.json');
  writeFileSync(pkg, readFileSync(pkg, 'utf8').replace('"build:catalogs": "', '"build:catalogs": "echo catalogs && '));
  const odd = go();
  assert.equal(odd.status, 1, odd.stdout);
  assert.match(odd.stderr, /^FAIL the script build:catalogs of package\.json has the step "echo catalogs"/);
}

await test('verify-reproducible: --check-committed holds HEAD to the build, never the working tree nor the index; a file that differs between two builds is named', { holds: ['C11'] }, () => {
  const copy = mkdtempSync(join(tmpdir(), 'base-repro-test-'));
  try {
    const listed = git(ROOT, 'ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);
    for (const rel of listed) {
      if (!existsSync(join(ROOT, rel))) continue;
      mkdirSync(dirname(join(copy, rel)), { recursive: true });
      copyFileSync(join(ROOT, rel), join(copy, rel));
    }
    git(copy, 'init', '-q', '-b', 'main');
    git(copy, 'add', '-A');
    git(copy, 'commit', '-q', '-m', 'sources and their build');
    const go = (...args) => runNode(join(copy, 'scripts/verify-reproducible.mjs'), args, { env: GIT_ENV, timeoutMs: 300000 });
    const sums = join(copy, 'dist/SHA256SUMS');
    const good = readFileSync(sums, 'utf8');

    const clean = go('--check-committed');
    assert.equal(clean.status, 0, clean.stderr);
    assert.match(clean.stdout, /^PASS /);

    // The working tree's SUMS differs from HEAD's, which is the build: HEAD is what is checked, and it passes;
    // without the flag, the working tree is checked, and it fails, naming the file.
    writeFileSync(sums, good.replace(/^[0-9a-f]{8}/, '00000000'));
    const edited = go('--check-committed');
    assert.equal(edited.status, 0, edited.stderr);
    const editedTree = go();
    assert.equal(editedTree.status, 1, editedTree.stdout);
    assert.match(editedTree.stderr, /^FAIL the files of the working tree are not the build of its sources: dist\/SHA256SUMS\. Run npm run build/);

    // HEAD holds a SUMS that is not the build, and the working tree and the index hold the right one: it fails,
    // naming the file.
    git(copy, 'commit', '-q', '-am', 'a stale SHA256SUMS');
    writeFileSync(sums, good);
    git(copy, 'add', 'dist/SHA256SUMS');
    const stale = go('--check-committed');
    assert.equal(stale.status, 1, stale.stdout);
    assert.match(stale.stderr, /^FAIL the files committed at HEAD are not the build of HEAD's sources: dist\/SHA256SUMS\. Run npm run build/);

    // Without the flag the working tree is built, twice, and nothing is compared with HEAD.
    const tree = go();
    assert.equal(tree.status, 0, tree.stderr);
    assert.match(tree.stdout, /^PASS {2}reproducible build verified, \d+ generated files, each the one of the working tree/);
    assert.equal(git(copy, 'status', '--porcelain'), 'M  dist/SHA256SUMS\n', 'the working tree is never written');

    // A build that writes something of its own run is named, file by file: each copy is built in a folder of its own.
    const bundle = join(copy, 'scripts/bundle.mjs');
    writeFileSync(bundle, `${readFileSync(bundle, 'utf8')}\nwriteFileSync(join(DIST_DIR, 'stamp.txt'), String(process.hrtime.bigint()));\n`);
    const stamp = go();
    assert.equal(stamp.status, 1, stamp.stdout);
    assert.match(stamp.stderr, /^FAIL non-reproducible file: dist\/stamp\.txt\n/);
    writeFileSync(bundle, readFileSync(join(ROOT, 'scripts/bundle.mjs'), 'utf8'));

    buildPlaysEveryStep(copy, go);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('guide-change: a line escapes exactly ", \\, a line feed and a tab, and refuses any other control character', () => {
  assert.equal(guideLine('p/a.md', 'é "q" \\ \n\t→'), '["write","file","p/a.md","é \\"q\\" \\\\ \\n\\t→"]');
  assert.deepEqual(JSON.parse(guideLine('p', 'x\ny')), ['write', 'file', 'p', 'x\ny']);
  assert.throws(() => encodeChangeString('a\rb'), /control character U\+000D at offset 1, which program Annex C\.6 does not write/);
  assert.throws(() => encodeChangeString('\u0000'), /U\+0000/);
});

await test('guide-change: a lone surrogate is refused, at the offset where it stands; a pair is written as itself', () => {
  assert.equal(encodeChangeString('a\u{1F600}b'), '"a\u{1F600}b"');
  assert.throws(() => encodeChangeString('ab\uD800'), /^Error: the lone surrogate U\+D800 at offset 2, which UTF-8 cannot write$/);
  assert.throws(() => encodeChangeString('\uDC00x'), /lone surrogate U\+DC00 at offset 0/);
  assert.throws(() => encodeChangeString('\uD800\uD800\uDC00'), /lone surrogate U\+D800 at offset 0/);
  assert.throws(() => guideLine('guide/x.md', 'page \uDFFF'), /lone surrogate U\+DFFF at offset 5/);
});

// A passage copied onto two guide pages drifts apart the day one copy is corrected: each passage of the guide lives on
// one page, and the others link to it. A run of this many words shared by two pages counts as such a copy.
const GUIDE_SHARED_WORDS_MAX = 30;

await test(`guide pages: no run of ${GUIDE_SHARED_WORDS_MAX} words stands on two pages of the guide`, () => {
  const firstPage = new Map();
  const copies = new Map();
  readGuidePages(ROOT).forEach(({ file: path, text }) => {
    const words = text.split(/\s+/).filter(Boolean);
    for (let w = 0; w + GUIDE_SHARED_WORDS_MAX <= words.length; w++) {
      const run = words.slice(w, w + GUIDE_SHARED_WORDS_MAX).join(' ');
      const first = firstPage.get(run);
      if (first === undefined) firstPage.set(run, path);
      else if (first !== path && !copies.has(`${first} & ${path}`)) copies.set(`${first} & ${path}`, run);
    }
  });
  const report = [...copies].map(([pages, run]) => `${pages}: "${run}"`);
  assert.deepEqual(report, [], `${GUIDE_PAGES_DIR}: ${report.length} passage(s) of ${GUIDE_SHARED_WORDS_MAX} words or more stand on two guide pages; keep each on one page and link to it from the other, then run npm run build and node scripts/extract-data.mjs --from-data`);
});

await test('build-catalogs --check: the six generated files of the repository are the build of their sources', () => {
  const r = runNode(join(ROOT, 'scripts/build-catalogs.mjs'), ['--check']);
  assert.equal(r.status, 0, (r.stderr || r.stdout).trim());
  assert.match(r.stdout, /the 6 generated files are the build of their sources/);
});

await test('build-catalogs --check: a generated file edited by hand is named, exit 1, nothing written; a bad argument is a usage error', () => {
  const copy = mkdtempSync(join(tmpdir(), 'base-catalogs-'));
  try {
    for (const p of ['docs', 'simulations', 'scripts', 'ui/studio/src', 'ui/tokens', 'dist', 'examples/dupont-quotes', 'examples/mountain-hut']) cpSync(join(ROOT, p), join(copy, p), { recursive: true });
    for (const f of ['README.md', 'README.fr.md', 'START-HERE.md', 'START-HERE.fr.md', 'MANIFESTO.md', 'MANIFESTO.fr.md']) cpSync(join(ROOT, f), join(copy, f));
    const go = (...args) => runNode(join(copy, 'scripts/build-catalogs.mjs'), args);
    // The copy holds the folders and files listed above. A source that build-catalogs.mjs reads and the list lacks
    // makes this first --check fail with the script's own message, which names it.
    const first = go('--check');
    assert.equal(first.status, 0, `build-catalogs --check fails in the copy of the repository that test/test-build-scripts.mjs makes; if it names a missing file, add it to the copy lists of this case:\n${first.stdout}${first.stderr}`);
    for (const name of ['docs/mechanisms.html', 'docs/simulations.html', 'docs/mechanisms.md', 'docs/simulations.md', 'docs/cli-reference.md', 'docs/fr/reference-cli.md']) {
      const before = readFileSync(join(copy, name));
      writeFileSync(join(copy, name), Buffer.concat([before, Buffer.from('edited by hand\n')]));
      const r = go('--check');
      assert.equal(r.status, 1, name);
      assert.match(r.stderr, new RegExp(`DIFFERS ${name.replace(/[./]/g, '\\$&')} is not the build of its sources`), name);
      assert.match(r.stderr, /1 of 6 files differ\. Run npm run build:catalogs/, name);
      assert.ok(!readFileSync(join(copy, name)).equals(before), `--check wrote nothing: ${name}`);
      writeFileSync(join(copy, name), before);
    }
    const usage = go('--chek');
    assert.equal(usage.status, 2);
    assert.match(usage.stderr, /^usage: node scripts\/build-catalogs\.mjs \[--check\]/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

// The catalogs of the repository, read once; each case changes a copy.
const catalog = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const MECH = catalog('docs/mechanisms.json');
const MECH_FR = catalog('docs/mechanisms.fr.json');
const SIM = catalog('simulations/catalog.json');
const SIM_FR = catalog('simulations/catalog.fr.json');
const SCHEMA = catalog('docs/mechanisms.schema.json');
const copyOf = (value) => JSON.parse(JSON.stringify(value));
const exists = (rel) => existsSync(join(ROOT, rel));

await test('catalogs: the catalogs of the repository hold, and their French drops nothing that bounds a guarantee', () => {
  assert.deepEqual(mechanismsProblems(MECH, SCHEMA, exists), []);
  assert.deepEqual(simulationsProblems(SIM, MECH), []);
  assert.deepEqual(parityProblems(MECH, MECH_FR, SIM, SIM_FR), []);
});

await test('catalogs: a French limit that drops a sentence, a variable, a code or the word sandbox is named', () => {
  const fr = copyOf(MECH_FR);
  const simFr = copyOf(SIM_FR);
  // The drops of the French catalogs at CP5 (F102, F110), written again on today's text.
  fr.doors['Door B'].summary = 'Programme base sans état et serveur MCP base serve ajoutant vérification mécanique et tests --play.';
  fr.mechanisms['idempotent-witness-2pc-writes'].limit = fr.mechanisms['idempotent-witness-2pc-writes'].limit.split('. ')[0] + '.';
  fr.mechanisms['generated-navigation-maps'].base_does = fr.mechanisms['generated-navigation-maps'].base_does.replace(' (E303)', '');
  simFr.tiers['2'].summary = 'Exige une clé API et un modèle.';
  const problems = parityProblems(MECH, fr, SIM, simFr).join('\n');
  assert.match(problems, /doors\.Door B\.summary: the English states a limit about the sandbox; the French does not/);
  assert.match(problems, /mechanisms\.idempotent-witness-2pc-writes\.limit: (?:the French drops .*\$TMPDIR|\d+ sentences in English, 1 in French)/);
  assert.match(problems, /mechanisms\.generated-navigation-maps\.base_does: the French drops the code E303/);
  assert.match(problems, /tiers\.2\.summary: the French drops .*"SIM_USER_API_KEY"/);
  assert.match(problems, /tiers\.2\.summary: the English states a limit about the sandbox/);
});

await test('catalogs: a primitive whose name has no number, an unknown key, a door or a persona that does not exist are named', () => {
  const mech = copyOf(MECH);
  mech.primitives[2].name = 'Closed task bundle';
  mech.extra = true;
  let problems = mechanismsProblems(mech, SCHEMA, exists).join('\n');
  assert.match(problems, /docs\/mechanisms\.json\.primitives\[2\] \(closed-need\)\.name: "Closed task bundle" does not match/);
  assert.match(problems, /docs\/mechanisms\.json: "extra" is not a key the schema names/);
  const linked = copyOf(MECH);
  linked.mechanisms[0].doors = ['Door Z'];
  assert.match(mechanismsProblems(linked, SCHEMA, exists).join('\n'), /mechanisms\[0\] \(recursive-parts\): door "Door Z" is not among doors/);
  const sim = copyOf(SIM);
  delete sim.simulations[0].title;
  sim.simulations[1].persona = 'nobody';
  sim.simulations[2].red_lines = [];
  delete sim.simulations[3].assertions;
  problems = simulationsProblems(sim, MECH).join('\n');
  assert.match(problems, /simulations\[0\] \(SIM-01\): "title" is missing or empty/);
  assert.match(problems, /simulations\[1\] \(SIM-02\): persona "nobody" is not among personas/);
  assert.match(problems, /simulations\[3\] \(SIM-04\): "assertions" must be a non-empty list of texts/);
  // A simulation decided in conversation alone says why it has no assertion, and holds nothing: one place says it.
  const spoken = copyOf(SIM);
  const last = spoken.simulations.length - 1;
  delete spoken.simulations[last].no_tier0;
  spoken.simulations[4].holds = [];
  spoken.simulations[8].no_holds = 'none of its statements is in the registry';
  problems = simulationsProblems(spoken, MECH).join('\n');
  assert.match(problems, new RegExp(`simulations\\[${last}\\] \\(SIM-30\\): "assertions" must be a non-empty list of texts, or an empty list with "no_tier0" saying why`));
  assert.match(problems, /simulations\[4\] \(SIM-05\): a simulation holds statements \("holds"\), says in "no_holds" why it holds none, or has no tier 0/);
  assert.match(problems, /simulations\[8\] \(SIM-09\): a simulation holds statements \("holds"\), says in "no_holds" why it holds none, or has no tier 0/);
});

await test('catalogs: the Markdown twins count from the data, and a title is found past a fence of any length or character', () => {
  const mech = copyOf(MECH);
  mech.pillars = mech.pillars.slice(0, 2);
  mech.mechanisms = mech.mechanisms.filter((m) => mech.pillars.some((p) => p.id === m.pillar));
  assert.match(mechanismsMd(mech), /grouped by topic into 2 pillars\./);
  const sim = copyOf(SIM);
  sim.personas = sim.personas.slice(0, 3);
  const library = readLibrary(ROOT);
  assert.match(simulationsMd(sim, library), /^## 3 User Archetypes$/m);
  // The scenes of the library: one section each after the simulations, and each simulation names its own.
  const md = simulationsMd(SIM, library);
  assert.match(md, /^## Conversation Scenes$/m);
  assert.equal([...md.matchAll(/^### [A-Z]\d{1,2}-[a-z0-9-]+$/gm)].length, library.scenes.length);
  assert.match(md, /^\*\*Conversation scenes:\*\* `G1-settings-first-draft`, `G2-setting-widened-told`, `G3-keep-refused-says-so`$/m);
  assert.match(md, /^\*\*No tier 0 assertion\.\*\* /m);
  assert.match(md, /^\| KS \| /m);
  const raw = '````md\n```\n# Not the title\n````\n~~~\n# Not this one\n~~~\n# The title `x`\n';
  assert.equal(parseDocFrontmatter(raw).title, 'The title x');
});

await test('portal page: code that would end the script element, a count without its two forms, a command naming nothing', () => {
  assert.deepEqual(scriptGuardProblems([['a.js', 'const s = "<!-- -->";']]), []);
  assert.match(scriptGuardProblems([['a.js', 'x = "</script>";']]).join(''), /^a\.js: holds "<\/script"/);
  assert.match(scriptGuardProblems([['b.js', '"<!--" + "<script>"']]).join(''), /^b\.js: holds "<!--" and "<script"/);
  const strings = { en: { kept: 'Kept', 'paletteCount.other': '{n} entries', unread: 'x' }, fr: { kept: 'Gardé', 'paletteCount.other': '{n} entrées', unread: 'x' } };
  const problems = stringsProblems(strings, "t('kept'); count('paletteCount', 3);", new Set(), { guaranteeLevels: [], tracks: [] }, () => []).join('\n');
  assert.match(problems, /"paletteCount\.one" is missing/);
  assert.match(problems, /nothing reads "unread"; remove it/);
  assert.equal(stringsProblems(strings, "t('kept');", new Set(['unread', 'paletteCount.other']), { guaranteeLevels: [], tracks: [] }, () => []).length, 0, 'a key the page as built reads is read');
  const commands = { en: { simsCommandLines: 'npm run sim -- --persona nobody\nnode dist/base.mjs -C examples/nowhere serve' }, fr: { simsCommandLines: '' } };
  assert.deepEqual(commandProblems(commands, new Set(['beginner-chat']), exists), [
    'scripts/portal-strings.json en."simsCommandLines": persona "nobody" is not in simulations/catalog.json',
    'scripts/portal-strings.json en."simsCommandLines": folder "examples/nowhere" does not exist in the repository',
  ]);
});

await test('build-catalogs: without dist/base.mjs it says to run npm run build, with no stack trace', () => {
  const copy = mkdtempSync(join(tmpdir(), 'base-catalogs-'));
  try {
    for (const p of ['docs', 'simulations', 'scripts', 'ui/studio/src', 'ui/tokens']) cpSync(join(ROOT, p), join(copy, p), { recursive: true });
    const r = runNode(join(copy, 'scripts/build-catalogs.mjs'), ['--check']);
    assert.equal(r.status, 1);
    assert.equal(r.stderr, 'build-catalogs: dist/base.mjs is missing; run npm run build first\n');
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('program-parts: Part 1 is the lines between the two marker lines; a marker missing, standing twice or out of order stops the read, naming the file', () => {
  const text = ['# Title', PART1_MARKER, '# Part 1. The interface', 'one', PART2_MARKER, '# Part 2. The reference program', 'two'].join('\n');
  const { head, part1, part2 } = splitProgram(text);
  assert.equal(head, '# Title');
  assert.equal(part1, '# Part 1. The interface\none');
  assert.equal(part2, '# Part 2. The reference program\ntwo');
  assert.throws(() => splitProgram(text.replace(PART1_MARKER + '\n', '')), /specs\/program\.md: the Part 1 marker line stands 0 times/);
  assert.throws(() => splitProgram(text + '\n' + PART2_MARKER), /the Part 2 marker line stands 2 times/);
  assert.throws(() => splitProgram([PART2_MARKER, PART1_MARKER].join('\n')), /the Part 2 marker line stands before the Part 1 marker line/);
  const spec = readFileSync(join(ROOT, 'specs', 'program.md'), 'utf8');
  assert.ok(splitProgram(spec).part1.startsWith('# Part 1. The interface\n'), 'specs/program.md: Part 1 opens with its title right after the marker');
});

await test('program-parts: a sentence that says a call is refused names its code and cause in code font; Annex B, block quotes and fenced blocks are not read', () => {
  const unmarked = (/** @type {string} */ t) => unmarkedRefusals(t).map((u) => u.sentence);
  assert.deepEqual(unmarked('The call is refused. It is refused with R05 `busy`. It is refused (R03).\n'), ['The call is refused.', 'It is refused (R03).']);
  assert.deepEqual(unmarked('Every row `R05 changed since shown` refuses it. A refusal is a row of the registry.\n'), []);
  assert.deepEqual(unmarked('> The kernel says it is refused.\n\n```\nrefused: R05 busy\n```\n\n## Annex B. The guide\n\nThe guide says keep refuses it.\n'), []);
  const spec = readFileSync(join(ROOT, 'specs', 'program.md'), 'utf8');
  assert.deepEqual(unmarkedRefusals(spec), [], 'specs/program.md: every refusal sentence names its code and cause');
});

await test('npm run build writes every file of data/ the bundle embeds before the bundle, and npm run build:catalogs every page the portal embeds before the portal', () => {
  const scripts = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts;
  const steps = scripts.build.split('&&').map((/** @type {string} */ s) => s.trim().replace(/^node /, ''));
  // build-checks writes the levels of data/statements.tsv and build-readings the states of data/platforms.tsv and
  // data/kernels.tsv, which the bundle embeds: a step after it would leave the bundle one build behind.
  assert.ok(steps.includes('scripts/build-checks.mjs') && steps.includes('scripts/build-readings.mjs'), steps.join(' && '));
  assert.equal(steps.at(-1), 'scripts/bundle.mjs', `a step of npm run build runs after the bundle: ${steps.join(' && ')}`);
  // build-catalogs embeds docs/evidence.md and the START-HERE pages, which build-evidence-groups and harness-table write.
  const catalogs = scripts['build:catalogs'].split('&&').map((/** @type {string} */ s) => s.trim().replace(/^node /, ''));
  assert.ok(catalogs.includes('scripts/build-evidence-groups.mjs') && catalogs.includes('scripts/harness-table.mjs'), catalogs.join(' && '));
  assert.equal(catalogs.at(-1), 'scripts/build-catalogs.mjs', `a step of npm run build:catalogs runs after the portal: ${catalogs.join(' && ')}`);
});

await test('build-readings: a kernel and a platform take their state from their last reading, a reading at a commit measures no build, and a line no reading decides never says measured', () => {
  const texts = readTexts(ROOT);
  /** @type {string[]} */
  const problems = [];
  const built = buildReadings(texts, (where, what) => problems.push(`${where}: ${what}`));
  assert.equal(problems.join('\n'), '');
  assert.deepEqual([built.kernels, built.platforms], [texts.kernels, texts.platforms], 'data/kernels.tsv and data/platforms.tsv are not the build of data/readings.tsv');
  const digest = `sha256:${'a'.repeat(64)}`;
  const reading = (/** @type {string[]} */ cells) => cells.join('\t');
  const later = [
    reading(['kernel:kernel.fr.md', digest, 'model=m', 'pass', 'the light measure', '-', '2027-01-02', '0', 'twelve conversations']),
    reading(['platform:linux-x64', digest, 'os=linux arch=x64', 'pass', 'test:core and test:conformance pass in full', '-', '2027-01-02', '0', 'test:core 51 of 51']),
    reading(['platform:macos-arm64', 'commit:0123abcd', 'os=macos arch=arm64', 'pass', '-', '-', '2027-01-03', '1', 'a run at a commit']),
  ];
  const more = buildReadings({ ...texts, readings: `${texts.readings}${later.join('\n')}\n` }, (where, what) => problems.push(`${where}: ${what}`));
  assert.equal(problems.join('\n'), '');
  const row = (/** @type {string} */ table, /** @type {string} */ start) => table.split('\n').find((l) => l.startsWith(start))?.split('\t') ?? [];
  assert.deepEqual([row(more.kernels, 'kernel.fr.md\t')[7], ...row(more.kernels, 'kernel.fr.md\t').slice(-3, -1)], ['2027-01-02', digest, 'measured: pass']);
  assert.deepEqual(row(more.platforms, 'platform\tlinux-x64\t').slice(3), ['measured', 'test:core 51 of 51', '2027-01-02', digest]);
  assert.deepEqual(row(more.platforms, 'platform\tmacos-arm64\t').slice(3), ['not measured', 'a run at a commit', '', '']);
  const byHand = texts.platforms.replace(/^(git\tread-minimum\t[^\t]*\t)argued\t([^\t]*)\t\t$/m, '$1measured\t$2\t2027-01-02\t' + digest);
  buildReadings({ ...texts, platforms: byHand }, (where, what) => problems.push(`${where}: ${what}`));
  assert.match(problems.join('\n'), /data\/platforms\.tsv: git read-minimum says measured and no reading of data\/readings\.tsv decides it/);
  const stray = buildReadings({ ...texts, readings: `${texts.readings}${reading(['platform:amiga', digest, '-', 'maybe', '-', '-', '27-01-02', 'x', '-'])}\n` }, (where, what) => problems.push(`${where}: ${what}`));
  assert.equal(stray.platforms, texts.platforms);
  for (const sentence of [/the verdict "maybe" is none of pass, fail, trial/, /the date "27-01-02" is not YYYY-MM-DD/, /earlier is "x", not a count/, /platform:amiga names no row of data\/kernels\.tsv or data\/platforms\.tsv/]) assert.match(problems.join('\n'), sentence);
  // A kernel reading at a commit names no text it read: the kernel stays not measured, as a platform does.
  const atCommit = buildReadings({ ...texts, readings: `${texts.readings}${reading(['kernel:kernel.en.md', 'commit:b4b5be5d', 'model=m', 'pass', 'the light measure', '-', '2027-01-04', '0', 'a run at a commit'])}\n` }, (where, what) => problems.push(`${where}: ${what}`));
  assert.deepEqual(row(atCommit.kernels, 'kernel.en.md\t').slice(-3, -1), ['', 'not measured']);
  // A git row other than tested is argued, never read: a reading named after it decides no row.
  problems.length = 0;
  buildReadings({ ...texts, readings: `${texts.readings}${reading(['platform:read-minimum', digest, '-', 'pass', '-', '-', '2027-01-02', '0', 'played'])}\n` }, (where, what) => problems.push(`${where}: ${what}`));
  assert.match(problems.join('\n'), /platform:read-minimum names no row of data\/kernels\.tsv or data\/platforms\.tsv/);
});

await test('program-parts: every clause of Part 1 is named by a vector of suite-interface/, and a clause named by none is a failure', () => {
  const part1 = '# Part 1. The interface\n\n## I.1 Scope\n\n**When `keep` is interrupted.** Text.\n\n```\n**Not a clause.**\n```\n';
  assert.deepEqual(clausesOf(part1), ['I.1 Scope', 'I.1 When keep is interrupted']);
  const dir = mkdtempSync(join(tmpdir(), 'base-clauses-'));
  try {
    const open = clauseCoverage(part1, { interfaceDir: dir });
    assert.equal(open.stance, 'fail', open.sentence);
    assert.match(open.sentence, /2 of the 2 clauses of Part 1 are named by no vector of suite-interface\/ \(first: I\.1 Scope\)/);
    writeFileSync(join(dir, 'c.jsonl'), '{"id":"c:1","clause":"I.1 Scope"}\n');
    assert.deepEqual(clauseCoverage(part1, { interfaceDir: dir }).unnamed, ['I.1 When keep is interrupted']);
    writeFileSync(join(dir, 'c.jsonl'), '{"id":"c:1","clause":"I.1 Scope"}\n{"id":"c:2","clause":"I.1 When keep is interrupted"}\n');
    const all = clauseCoverage(part1, { interfaceDir: dir });
    assert.equal(all.stance, 'pass', all.sentence);
    writeFileSync(join(dir, 'c.jsonl'), 'not json\n');
    assert.throws(() => clauseCoverage(part1, { interfaceDir: dir }), /suite-interface\/c\.jsonl:1: the line is not JSON/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

await test('program-parts: each of the four paragraphs the release reads by its bold label opens one paragraph of Part 1, and extract-data --check says which one is missing', () => {
  const spec = readFileSync(join(ROOT, 'specs', 'program.md'), 'utf8');
  const r = partsProblems(spec, ROOT);
  assert.deepEqual(r.problems.filter(([, what]) => !/pending/.test(what)), [], 'the two parts of specs/program.md');
  assert.ok(r.words !== null && r.words > 0);
  const copy = extractDataCopy();
  try {
    const file = join(copy, 'specs', 'program.md');
    writeFileSync(file, spec.replace(NAMED_PARAGRAPHS[2], '**What is written elsewhere.**'));
    const r2 = runNode(join(copy, 'scripts/extract-data.mjs'), ['--check']);
    assert.equal(r2.status, 1);
    assert.match(r2.stderr, /DIFFERS specs\/program\.md Part 1: the paragraph that opens with \*\*What is written outside the folder\.\*\* stands 0 times/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('program examples: an example of Part 1 is read with its folder, its call split as a shell splits it, its exit code and its block; an example line of another form is reported, never skipped', () => {
  assert.deepEqual(wordsOfCall(`find "a group" --kind 'way of working' --limit 3`), ['find', 'a group', '--kind', 'way of working', '--limit', '3']);
  const text = '*Example I-1.* In the hut, `base find booking` exits 0:\n\n```text\nrow\n```\n\n*Example I-2.* In the agreed hut, `base at .` exits 0:\n\n````\n```\n````\n\n*Example I-3.* In a hut, `base x` prints:\n';
  const ex = examplesOf(text);
  assert.deepEqual(ex.map((e) => [e.id, e.folder, e.args.join(' '), e.exit, e.expected, e.line]), [
    ['I-1', 'the hut', 'find booking', 0, 'row\n', 1],
    ['I-2', 'the agreed hut', 'at .', 0, '```\n', 7],
  ]);
  assert.deepEqual(unreadExampleLines(text), [13]);
});

await test('edition consistency: specs/format.md status agrees with suite/MANIFEST edition and src/core/version.mjs CONFORMANCE_CLAIM', () => {
  const fmt = readFileSync(join(ROOT, 'specs', 'format.md'), 'utf8');
  const manifest = readFileSync(join(ROOT, 'suite', 'MANIFEST'), 'utf8');
  const versionSrc = readFileSync(join(ROOT, 'src', 'core', 'version.mjs'), 'utf8');
  const headStatus = /Edition `2\.0`, status `(draft|release)`\./.exec(fmt)?.[1];
  const [, bodyEdition, bodyStatus] = /This is the edition `([^`]+)`, with the status `(draft|release)`/.exec(fmt) ?? [];
  const manifestEdition = /^BASE conformance suite, edition (\S+)$/m.exec(manifest.split('\n')[0])?.[1];
  const claimEdition = /edition (\S+), from memory/.exec(versionSrc)?.[1];
  assert.ok(headStatus && bodyStatus, 'specs/format.md must declare status in head and section 3.10');
  assert.equal(headStatus, bodyStatus, `specs/format.md head status (${headStatus}) disagrees with 3.10 (${bodyStatus})`);
  assert.equal(bodyEdition, manifestEdition, `specs/format.md 3.10 names the edition ${bodyEdition}, suite/MANIFEST ${manifestEdition}`);
  assert.equal(manifestEdition, claimEdition, `suite/MANIFEST edition (${manifestEdition}) disagrees with CONFORMANCE_CLAIM (${claimEdition})`);
  const isDraft = /-draft\./.test(manifestEdition || '');
  assert.equal(headStatus === 'draft', isDraft, `specs/format.md status (${headStatus}) disagrees with suite/MANIFEST edition (${manifestEdition})`);
});

await test('suite MANIFEST: --check-text holds the digest of specs/format.md, and one byte changed in the text is a difference', () => {
  const bytes = readFileSync(join(ROOT, 'specs', 'format.md'));
  const dir = join(ROOT, 'suite');
  assert.deepEqual(manifestTextDiffers({ dir, text: { path: 'specs/format.md', bytes } }), []);
  const edited = Buffer.from(bytes);
  edited[edited.length - 2] ^= 1;
  assert.equal(manifestTextDiffers({ dir, text: { path: 'specs/format.md', bytes: edited } }).length, 1, 'a changed byte is caught');
  assert.equal(runNode(join(ROOT, 'scripts/suite/generate.mjs'), ['--check-text']).status, 0, 'check:build runs it');
});

await test('effects-uses: LEVEL_RANK covers every level of suite/effects.tsv and unrankedLevels names a missing rank', async () => {
  const { unrankedLevels } = await import('../scripts/effects-uses.mjs');
  const tableText = readFileSync(join(ROOT, 'suite', 'effects.tsv'), 'utf8');
  assert.deepEqual(unrankedLevels(tableText), []);
  assert.deepEqual(unrankedLevels(tableText, { none: 0, read: 1, local: 2, external: 3, unknown: 4 }), ['attest']);
});

finish();
