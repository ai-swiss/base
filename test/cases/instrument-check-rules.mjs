#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Repository rules and their ceilings (`test/cases/instrument-check-rules.mjs`): on a scratch copy, a violation names its file, rule and command; a count below its ceiling fails until `--lower` writes it; a ceiling that rose fails `--against`; an unpinned tool stops the run.","fr":"Règles du dépôt et leurs plafonds (`test/cases/instrument-check-rules.mjs`): sur une copie de travail, une violation nomme son fichier, sa règle et sa commande; un compte sous son plafond échoue tant que `--lower` ne l'a pas écrit; un plafond qui monte échoue avec `--against`; un outil non épinglé arrête l'exécution."}}
// scripts/check-rules.mjs on a scratch copy of src/: a violation that the ceilings do not allow fails with the file,
// the rule and the command that shows it; a count below its ceiling fails as stale until --lower writes it; a ceiling
// that rose since the base branch fails --against unless an exception gives the reason, and a file renamed since keeps
// the ceiling of its old name; a tool that package.json does not pin fails the run with exit 2. Needs the
// devDependencies (npm ci).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { pinnedCounts } from '../../scripts/lib/pinned-count.mjs';
import { countUnquotedShellTemplates } from '../../scripts/lib/shell.mjs';
import { REPO_ROOT, createSuite, git, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'INSTRUMENT CHECK RULES', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

const ONLY = ['--only', 'function-length,layering,byte-order'];
const work = mkdtempSync(join(tmpdir(), 'base-check-rules-'));

/** @param {string[]} args */
function checkRules(args) {
  const r = spawnSync(process.execPath, [join(work, 'scripts', 'check-rules.mjs'), ...args], { cwd: work, encoding: 'utf8', timeout: 300000 });
  if (r.error) throw r.error;
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

/** @param {string} file @param {string} text */
function put(file, text) {
  writeFileSync(join(work, file), text);
}

function ceilings() {
  return JSON.parse(readFileSync(join(work, 'rules', 'ceilings.json'), 'utf8'));
}

// A git repository holding src/ with the data/ it reads, scripts/ (the checker and the modules it imports), the
// configurations, and the installed tools of this tree.
function makeScratch() {
  for (const p of ['src', 'data', 'scripts', 'rules', 'eslint.config.mjs', '.dependency-cruiser.cjs', 'package.json']) {
    cpSync(join(REPO_ROOT, p), join(work, p), { recursive: true });
  }
  symlinkSync(realpathSync(join(REPO_ROOT, 'node_modules')), join(work, 'node_modules'));
  put('rules/ceilings.json', JSON.stringify({ checks: {}, exceptions: [] }));
  git(work, 'init', '-q');
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'scratch');
}

try {
  await test('the scratch copy measures its own ceilings and then passes', () => {
    makeScratch();
    assert.equal(checkRules([...ONLY, '--measure']).status, 0);
    const r = checkRules(ONLY);
    assert.equal(r.status, 0, r.out);
  });

  await test('a long function, an import of src/ops in src/core and a bare sort each name their file and command', () => {
    const body = Array.from({ length: 60 }, (_, i) => `  total += ${i};`).join('\n');
    put('src/core/a1-long.mjs', `export function long() {\n  let total = 0;\n${body}\n  return total;\n}\n`);
    put('src/core/a1-layer.mjs', "export { checkOp } from '../ops/check.mjs';\n");
    put('src/ops/a1-sort.mjs', 'export const names = (list) => list.slice().sort();\n');
    const r = checkRules(ONLY);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /function-length: src\/core\/a1-long\.mjs has 1, ceiling 0 \(a file that rules\/ceilings\.json does not list has ceiling 0\).*See them: npx eslint src\/core\/a1-long\.mjs/);
    assert.match(r.out, /layering: src\/core\/a1-layer\.mjs has 1, ceiling 0 .*See them: npx depcruise --config \.dependency-cruiser\.cjs src\/core\/a1-layer\.mjs/);
    assert.match(r.out, /byte-order: src\/ops\/a1-sort\.mjs has 1, ceiling 0 .*See them: npx eslint src\/ops\/a1-sort\.mjs/);
  });

  await test('a count below its ceiling is stale until --lower writes it, and --lower never raises one', () => {
    for (const f of ['src/core/a1-long.mjs', 'src/core/a1-layer.mjs', 'src/ops/a1-sort.mjs']) rmSync(join(work, f));
    put('rules/ceilings.json', JSON.stringify({ checks: { ...ceilings().checks, 'byte-order': { ...ceilings().checks['byte-order'], 'src/core/gone.mjs': 2 } }, exceptions: [] }));
    const stale = checkRules(ONLY);
    assert.equal(stale.status, 1, stale.out);
    assert.match(stale.out, /byte-order: src\/core\/gone\.mjs has 0, below its ceiling 2: stale ceiling\. Run: node scripts\/check-rules\.mjs --lower/);
    put('src/ops/a1-sort.mjs', 'export const names = (list) => list.slice().sort();\n');
    const lowered = checkRules([...ONLY, '--lower']);
    assert.equal(lowered.status, 1, lowered.out);
    assert.equal(ceilings().checks['byte-order']['src/core/gone.mjs'], undefined);
    assert.equal(ceilings().checks['byte-order']['src/ops/a1-sort.mjs'], undefined);
    rmSync(join(work, 'src/ops/a1-sort.mjs'));
    assert.equal(checkRules(ONLY).status, 0);
  });

  await test('--against fails on a ceiling that rose since the ref, unless an exception gives the reason', () => {
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '-m', 'ceilings');
    const c = ceilings();
    c.checks['byte-order']['src/core/order.mjs'] = 3;
    put('rules/ceilings.json', JSON.stringify(c));
    const rose = checkRules(['--against', 'HEAD']);
    assert.equal(rose.status, 1, rose.out);
    assert.match(rose.out, /byte-order: the ceiling of src\/core\/order\.mjs rose from 0 to 3 since HEAD/);
    c.exceptions = [{ check: 'byte-order', path: 'src/core/order.mjs', ceiling: 3, reason: 'scratch' }];
    put('rules/ceilings.json', JSON.stringify(c));
    assert.equal(checkRules(['--against', 'HEAD']).status, 0);
  });

  await test('--against follows a file renamed since the ref: it keeps its ceiling under its new name, and a rise of it fails naming both', () => {
    put('src/core/a1-before.mjs', 'export const names = (list) => list.slice().sort();\n');
    const c = ceilings();
    c.checks['byte-order']['src/core/a1-before.mjs'] = 1;
    put('rules/ceilings.json', JSON.stringify(c));
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '-m', 'a file with a ceiling');
    git(work, 'mv', 'src/core/a1-before.mjs', 'src/core/a1-after.mjs');
    delete c.checks['byte-order']['src/core/a1-before.mjs'];
    c.checks['byte-order']['src/core/a1-after.mjs'] = 1;
    put('rules/ceilings.json', JSON.stringify(c));
    const kept = checkRules(['--against', 'HEAD']);
    assert.equal(kept.status, 0, kept.out);
    c.checks['byte-order']['src/core/a1-after.mjs'] = 2;
    put('rules/ceilings.json', JSON.stringify(c));
    const rose = checkRules(['--against', 'HEAD']);
    assert.equal(rose.status, 1, rose.out);
    assert.match(rose.out, /byte-order: the ceiling of src\/core\/a1-after\.mjs \(src\/core\/a1-before\.mjs at HEAD\) rose from 1 to 2 since HEAD/);
    c.checks['byte-order']['src/core/a1-after.mjs'] = 1;
    put('rules/ceilings.json', JSON.stringify(c));
  });

  await test('--against gives a path that two old paths land on the lower of their two ceilings', () => {
    put('src/core/a2-low.mjs', 'export const names = (list) => list.slice().sort();\n');
    const c = ceilings();
    c.checks['byte-order']['src/core/a2-low.mjs'] = 1;
    // A ceiling at the ref under the name the file takes, later in the object than the file's own.
    c.checks['byte-order']['src/core/a2-high.mjs'] = 10;
    put('rules/ceilings.json', JSON.stringify(c));
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '-m', 'two ceilings');
    git(work, 'mv', 'src/core/a2-low.mjs', 'src/core/a2-high.mjs');
    delete c.checks['byte-order']['src/core/a2-low.mjs'];
    c.checks['byte-order']['src/core/a2-high.mjs'] = 4;
    put('rules/ceilings.json', JSON.stringify(c));
    const rose = checkRules(['--against', 'HEAD']);
    assert.equal(rose.status, 1, rose.out);
    assert.match(rose.out, /byte-order: the ceiling of src\/core\/a2-high\.mjs \(src\/core\/a2-low\.mjs at HEAD\) rose from 1 to 4 since HEAD/);
    git(work, 'mv', 'src/core/a2-high.mjs', 'src/core/a2-low.mjs');
    c.checks['byte-order'] = { ...c.checks['byte-order'], 'src/core/a2-low.mjs': 1 };
    delete c.checks['byte-order']['src/core/a2-high.mjs'];
    put('rules/ceilings.json', JSON.stringify(c));
  });

  await test('a tool that package.json does not pin stops the run with exit 2 and the fix', () => {
    const pkg = JSON.parse(readFileSync(join(work, 'package.json'), 'utf8'));
    delete pkg.devDependencies['dependency-cruiser'];
    put('package.json', JSON.stringify(pkg));
    const r = checkRules(['--only', 'layering']);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /dependency-cruiser is not pinned in devDependencies of package\.json/);
  });

  await test('pinned-count counts a size held to a written number of 10 or more in either order, over lines and in assert.ok; shell-text counts each value a sh script takes unquoted', () => {
    const pinned = [
      'ASSERT.equal(rows.length, 17);',
      'ASSERT.strictEqual(15_047, Object.keys(v).length, "msg");',
      'ASSERT.equal(\n  table.size,\n  11,\n);',
      'ASSERT.ok(list.length === 300);',
    ];
    const free = ['ASSERT.equal(rows.length, 9);', 'ASSERT.equal(rows.length, other.length);', 'ASSERT.equal(f(rows.length, 12), true);', 'ASSERT.ok(list.length > 300);'];
    // The samples spell their calls and their scripts with stand-ins, so that the rules do not count this file.
    const asserts = (/** @type {string[]} */ lines) => lines.join('\n').replaceAll('ASSERT.', 'assert.');
    assert.deepEqual([pinnedCounts(asserts(pinned)), pinnedCounts(asserts(free))], [pinned.length, 0]);
    const unquoted = [
      'w(`SHEBANG\nexec ${p} "$@"\n`);',
      'w(`SHEBANG\nexec ${shellWord(p) + q}\n`);',
      "w(['SHEBANG', 'if [ -s x ]; then :; fi', `cat >> ${log}`].join('\\n'));",
      "w('SHEBANG\\n' + `exec ${p}`);",
      'w(["SHEBANG", `exec ${p}`].join("\\n"));',
    ];
    const quoted = ['w(`SHEBANG\nexec ${shellWord(p)} ${shellEnvPrefix({ A: a })}\n`);', "w(['SHEBANG', `exec ${shellWord(`${dir}/x`)}`].join('\\n'));", 'const n = `${count}`;'];
    const sh = (/** @type {string} */ text) => countUnquotedShellTemplates(text.replaceAll('SHEBANG', '#!/bin/sh'));
    assert.deepEqual(unquoted.map(sh), unquoted.map(() => 1));
    assert.deepEqual(quoted.map(sh), quoted.map(() => 0));
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
