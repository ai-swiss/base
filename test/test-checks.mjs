#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Index of checks tests (`test/test-checks.mjs`): the axes judged, the statements held, the levels computed.","fr":"Tests de l'index des contrôles (`test/test-checks.mjs`): les axes jugés, les énoncés tenus, les niveaux calculés."}}
// The index of checks fails when it should. scripts/build-checks.mjs refuses an unknown axis value, a missing
// required axis, a clause of the suite with no row, a workflow tagged twice or not at all, a fault of the line check:
// of a file or of an option holds, a statement held that data/statements.tsv does not list or that is a limit, a need
// or a promise that no check holds, and a registry that is not of its form, each with its file and line; it computes
// the level of each statement, and data/checks.json and the levels of data/statements.tsv are its build. The runner of
// the checks has its cases in test/test-checks-runner.mjs, the watch and the git matrix in test/test-checks-readings.mjs.
//
//   node test/test-checks.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { indexChecks, loadInputs, renderIndex } from '../scripts/build-checks.mjs';
import { HEAD, levelsOf, readStatements, withLevels } from '../scripts/lib/statements.mjs';
import { REPO_ROOT, createSuite, runNode } from './lib/harness.mjs';

const { test, finish } = createSuite({ summary: 'CHECKS INDEX SUMMARY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm });

const inputs = await loadInputs(REPO_ROOT);
const clone = () => /** @type {any} */ (structuredClone({ ...inputs, journeys: inputs.journeys.map((/** @type {any} */ { id, title, axes, holds }) => ({ id, title, axes, holds })), states: inputs.states.map((/** @type {any} */ { id, title, axes, holds }) => ({ id, title, axes, holds })) }));
const HEAD_LINE = HEAD.join('\t');
const problemsOf = (/** @type {any} */ changed) => indexChecks(changed).problems.map((p) => `${p.where}: ${p.what}`);
const node = (/** @type {string} */ rel, /** @type {string[]} */ args, /** @type {any} */ opts = {}) => runNode(join(REPO_ROOT, rel), args, { cwd: REPO_ROOT, ...opts });

  await test('the index of today is whole: no problem, data/checks.json and the levels of data/statements.tsv are its build, with vectors, cases, journeys, states and conversations', () => {
    const index = indexChecks(inputs);
    assert.deepEqual(index.problems, []);
    const r = node('scripts/build-checks.mjs', ['--check']);
    assert.equal(r.status, 0, r.stderr || r.stdout);
    for (const kind of ['vector', 'case', 'journey', 'state', 'conversation']) assert.ok(index.checks.some((c) => c.kind === kind), `no check of kind ${kind}`);
    assert.equal(index.checks.filter((c) => c.kind === 'vector').length, inputs.clausesText.split('\n').filter((l, i) => i > 0 && l !== '').length);
    assert.equal(renderIndex(index), renderIndex(indexChecks(inputs)), 'two builds of the same sources differ');
  });

  await test('a probe tagged with an unknown mechanism fails the build with its file and line', () => {
    const changed = clone();
    const probes = changed.listed['test/probes.mjs'];
    probes[11].axes.mechanism = ['no-such-mechanism'];
    const problems = problemsOf(changed);
    assert.equal(problems.length, 1, problems.join('\n'));
    assert.match(problems[0], new RegExp(`^test/probes\\.mjs:${probes[11].line}: case:probes/P12: "no-such-mechanism" is no value of the axis mechanism`));
  });

  await test('a check that lacks an axis its kind requires, or names an axis that does not exist, fails the build', () => {
    const changed = clone();
    delete changed.listed['test/probes.mjs'][0].axes.surface;
    changed.states[0].axes.colour = ['blue'];
    const problems = problemsOf(changed).join('\n');
    assert.match(problems, /test\/probes\.mjs:\d+: case:probes\/P01: a check of kind case names its surface, and this one does not/);
    assert.match(problems, /test\/e2e\/states\.mjs:\d+: state:page0: colour is no axis/);
  });

  await test('a check that holds a statement the registry does not list or a limit, and a promise that no check holds, fail the build', () => {
    const changed = clone();
    changed.clausesText = changed.clausesText.replace(/^(3\.4 A table\t[^\n]*\t)([^\t\n]*)$/m, '$1$2 C99 C04');
    changed.statementsText += 'P.Z9\tA promise no check holds\tvision 1\t-\t-\tnot measured\tpromise\t-\t-\t-\t-\t-\t-\n';
    const problems = problemsOf(changed).join('\n');
    assert.match(problems, /test\/checks\/clauses\.tsv:\d+: vector:3\.4-a-table holds C99, which is no statement of data\/statements\.tsv/);
    assert.match(problems, /test\/checks\/clauses\.tsv:\d+: vector:3\.4-a-table holds C04, which is a limit: a limit is never covered/);
    assert.match(problems, /data\/statements\.tsv:\d+: the promise P\.Z9 is held by no check/);
  });

  await test('a clause of the vectors with no row, and a row that names no clause, fail the build', () => {
    const changed = clone();
    changed.clausesText = changed.clausesText.replace(/^3\.4 A table\t[^\n]*\n/m, '').concat('3.4 A tabel\tvectors.jsonl\texhaustive-decision-tables\t\n');
    const problems = problemsOf(changed).join('\n');
    assert.match(problems, /test\/checks\/clauses\.tsv:\d+: the clause 3\.4 A table, named by 64 vectors of suite\/vectors\.jsonl, has no row/);
    assert.match(problems, /test\/checks\/clauses\.tsv:\d+: no vector of suite\/vectors\.jsonl names the clause 3\.4 A tabel/);
  });

  await test('a workflow that a simulation stands for carries no axes of its own, and one that none stands for carries them', () => {
    const changed = clone();
    const workflows = changed.listed['test/simulations.mjs'];
    workflows.find((/** @type {any} */ w) => w.id === 'W1').axes = { mechanism: ['recursive-parts'], surface: ['cli'] };
    workflows.find((/** @type {any} */ w) => w.id === 'W4').axes = null;
    const problems = problemsOf(changed).join('\n');
    assert.match(problems, /test\/simulations\.mjs:\d+: W1 carries axes or holds, and a simulation of simulations\/catalog\.json stands for it/);
    assert.match(problems, /test\/simulations\.mjs:\d+: W4: no simulation stands for this workflow and it carries no axes/);
  });

  await test('the door of a check that names none is the doors of its surfaces, and the index says it derived it', () => {
    const index = indexChecks(inputs);
    const p14 = /** @type {any} */ (index.checks.find((c) => c.id === 'case:probes/P14'));
    assert.deepEqual(p14.axes.door, ['Door B', 'Door C']);
    assert.deepEqual(p14.derived, ['door']);
    const sim = /** @type {any} */ (index.checks.find((c) => c.id === 'case:sim/SIM-20'));
    assert.deepEqual(sim.axes.door, ['Door C']);
    assert.deepEqual(sim.derived, []);
  });

  await test('a line check: that is no JSON, a second line, an unknown member, a list of statements off the line of a call, and holds that are no list of ids, each fails the build with its file and line', () => {
    const changed = clone();
    const rel = 'test/cases/check-legal.mjs';
    const line = (/** @type {string} */ json) => ['//', 'check:', json].join(' ');
    const option = ['hol', 'ds: '].join('');
    changed.files[rel] = [line('{"kind": "case",}'), line('{"kind": "case", "colour": "blue"}'), `const data = { ${option}['C05'] };`, `await test('x', { ${option}[C05] }, () => {});`, changed.files[rel]].join('\n');
    const problems = problemsOf(changed).join('\n');
    for (const sentence of [
      /test\/cases\/check-legal\.mjs:1: the line check: is not JSON/,
      /test\/cases\/check-legal\.mjs:2: a second line check: \(the first stands at line 1\)/,
      /test\/cases\/check-legal\.mjs:3: holds: names statements on a line that calls no case/,
      /test\/cases\/check-legal\.mjs:4: holds: is not a list of one quoted id or more, on the line of the call/,
    ]) assert.match(problems, sentence);
    const member = clone();
    member.files[rel] = `${line('{"kind": "case", "colour": "blue", "requires": "now"}')}\n${member.files[rel]}`;
    assert.match(problemsOf(member).join('\n'), /test\/cases\/check-legal\.mjs:1: colour is no member of a line check:[\s\S]*case:cases\/check-legal: requires "now", which is none of none, browser/);
    const control = clone();
    control.files[rel] = `${line('{"kind": "case", "requires": "network", "axes": {"surface": ["repository"]}, "run": ["node", "test/cases/check-legal.mjs\\t2026-12-09\\nkernel:kernel.en.md"]}')}\n${control.files[rel]}`;
    assert.match(problemsOf(control).join('\n'), /test\/cases\/check-legal\.mjs:1: the member run holds a control character/);
  });

  await test('a model that does not say whether its exploration is exhaustive, and a case that says it, each fail the build with its file and line', () => {
    const changed = clone();
    const model = 'test/cases/check-legal.mjs';
    const own = 'test/test-checks.mjs';
    changed.files[model] = changed.files[model].replace(/^\/\/ check: \{"kind":"case",/m, '// check: {"kind":"model",');
    changed.files[own] = changed.files[own].replace(/^\/\/ check: \{"kind":"case",/m, '// check: {"kind":"case","exhaustive":true,');
    const problems = problemsOf(changed).join('\n');
    assert.match(problems, /test\/cases\/check-legal\.mjs:\d+: test\/cases\/check-legal\.mjs is a check of kind model and does not say in exhaustive/);
    assert.match(problems, /test\/test-checks\.mjs:2: test\/test-checks\.mjs: exhaustive is said of a check of kind model only/);
  });

  await test('a file of test/ indexed as a whole with no line check:, or whose line names no surface, fails the build with its file', () => {
    const changed = clone();
    const bare = 'test/cases/check-legal.mjs';
    const blank = 'test/cases/conflict-copies.mjs';
    const declares = (/** @type {string} */ l) => l.startsWith(['//', 'check:'].join(' '));
    const linesOf = (/** @type {string} */ rel) => /** @type {string} */ (changed.files[rel]).split('\n');
    changed.files[bare] = linesOf(bare).filter((l) => !declares(l)).join('\n');
    changed.files[blank] = linesOf(blank).map((l) => (declares(l) ? l.replace(/"axes":\{[^}]*\}/, '"axes":{}') : l)).join('\n');
    const problems = problemsOf(changed).join('\n');
    assert.match(problems, /test\/cases\/check-legal\.mjs:1: test\/cases\/check-legal\.mjs is a check of the index and carries no line check:/);
    assert.match(problems, /test\/cases\/conflict-copies\.mjs:2: case:cases\/conflict-copies: a check of kind case names its surface, and this one does not/);
  });

  await test('a statement twice, a class, a declared value or an id the registry does not know, and a need that no check holds, each fail the build', () => {
    const changed = clone();
    const rows = changed.statementsText.split('\n');
    const at = (/** @type {string} */ id) => rows.findIndex((/** @type {string} */ l) => l.startsWith(`${id}\t`));
    rows.splice(at('C02'), 0, rows[at('C01')]);
    rows[at('C05')] = rows[at('C05')].replace('\trobustness\t', '\tsafety\t');
    rows[at('C06')] = rows[at('C06')].replace(/^(C06\t[^\t]*\t[^\t]*\t)-\t/, '$1proven\t');
    rows[at('B1.M16')] = rows[at('B1.M16')].replace(/^B1\.M16\t/, 'B1.M99\t');
    changed.statementsText = rows.join('\n');
    const problems = problemsOf(changed).join('\n');
    for (const sentence of [
      /data\/statements\.tsv:\d+: the statement C01 stands twice/,
      /data\/statements\.tsv:\d+: C05: the class "safety" is none of robustness, scope/,
      /data\/statements\.tsv:\d+: C06: declared is "proven"; only limit and argued are written/,
      /holds B1\.M16, which is no statement of data\/statements\.tsv/,
      /data\/statements\.tsv:\d+: the need B1\.M99 is held by no check/,
    ]) assert.match(problems, sentence);
  });

  await test('the level of a statement is computed: proved by an exhaustive model that runs, tested by a bounded model or a case, not by a known failure or a conversation, and none for a limit or an argument', () => {
    const problem = () => {};
    const held = (/** @type {string[]} */ ...ids) => ids;
    const text = ['# registry', HEAD_LINE, 'C01\ta\tp\t-\t-\t-\trobustness\t-\t-\t-\t-\t-\t-', 'C02\tb\tp\t-\t-\t-\tscope\t-\t-\t-\t-\t-\t-', 'C03\tc\tp\tlimit\tl\t-\tscope\t-\t-\t-\t-\t-\t-', 'C04\td\tp\targued\t-\t-\tscope\t-\t-\t-\t-\t-\t-', 'C05\te\tp\t-\t-\t-\trobustness\t-\t-\t-\t-\t-\t-', 'C06\tf\tp\t-\t-\t-\trobustness\t-\t-\t-\t-\t-\t-'].join('\n');
    const rows = readStatements(text, problem);
    const levels = levelsOf(rows, [
      { id: 'model:m', kind: 'model', exhaustive: true, holds: held('C01'), run: ['node', 'm.mjs'] },
      { id: 'model:b', kind: 'model', exhaustive: false, holds: held('C06'), run: ['node', 'b.mjs'] },
      { id: 'case:c', kind: 'case', holds: held('C01', 'C02'), run: ['node', 'c.mjs'] },
      { id: 'case:k', kind: 'case', holds: held('C05'), run: ['node', 'k.mjs'], known_failure: 'V9-01' },
      { id: 'conversation:v', kind: 'conversation', holds: held('C05'), run: null, verdict: 'pending' },
    ]);
    assert.deepEqual([...levels], [['C01', 'proved'], ['C02', 'tested'], ['C03', '-'], ['C04', '-'], ['C05', 'not measured'], ['C06', 'tested']]);
    assert.equal(withLevels(text, levels).split('\n')[2], 'C01\ta\tp\t-\t-\tproved\trobustness\t-\t-\t-\t-\t-\t-');
    assert.equal(withLevels(text, levels).split('\n')[0], '# registry', 'a comment line of the registry changed');
  });

  await test('build-checks writes the levels of data/statements.tsv and no other byte of it, and --check names the files that are not the build of their sources', () => {
    const index = indexChecks(inputs);
    const registry = readFileSync(join(REPO_ROOT, 'data', 'statements.tsv'), 'utf8');
    assert.equal(index.registry, registry, 'data/statements.tsv is not the build of its sources');
    const cells = (/** @type {string} */ text) => text.split('\n').map((l) => l.split('\t').filter((_, i) => i !== 5).join('\t'));
    assert.deepEqual(cells(index.registry), cells(registry), 'the build changed a cell of the registry other than its level');
    const levels = new Set(readStatements(registry, () => {}).map((r) => r.level));
    assert.ok([...levels].every((l) => ['proved', 'tested', 'measured', 'not measured', '-'].includes(l)), [...levels].join(', '));
    const declared = readStatements(registry, () => {}).filter((r) => r.declared);
    assert.ok(declared.length > 0 && declared.every((r) => r.level === '-'), 'a declared statement has a level');
    assert.ok(index.statements.by_level.limit + index.statements.by_level.argued === declared.length);
    assert.equal(index.statements.total, readStatements(registry, () => {}).length);
    assert.deepEqual(index.statements.pending.map((p) => p.id), index.checks.filter((c) => c.kind === 'conversation').map((c) => c.id));
    assert.ok(index.statements.pending.every((p) => typeof p.waits_for === 'string' && p.waits_for !== ''));
    assert.deepEqual(index.statements.known, index.checks.filter((c) => c.known_failure).map((c) => ({ id: c.id, finding: c.known_failure })));
    const byHand = withLevels(registry, new Map([['C01', 'proved']]));
    assert.notEqual(byHand, registry, 'the level written by hand is the one of the build');
    assert.equal(withLevels(byHand, levelsOf(readStatements(byHand, () => {}), index.checks)), registry, 'the build does not give back the level of C01');
    assert.deepEqual(Object.keys(index.statements.by_level), ['proved', 'tested', 'measured', 'not measured', 'limit', 'argued']);
    const ids = new Set(readStatements(registry, () => {}).map((r) => r.id));
    assert.ok(index.checks.every((c) => c.holds.every((s) => ids.has(s))), 'a check holds a statement the registry does not list');
    const limits = new Set(declared.filter((r) => r.declared === 'limit').map((r) => r.id));
    assert.ok(!index.checks.some((c) => c.holds.some((s) => limits.has(s))), 'a check holds a limit');
    assert.equal(new Set(index.checks.map((c) => c.id)).size, index.checks.length, 'two checks of the index share an id');
    const stale = node('scripts/build-checks.mjs', ['--check']);
    assert.equal(stale.status, 0, `the repository is not its build: ${stale.stderr}`);
    assert.match(stale.stdout, /data\/checks\.json and the levels of data\/statements\.tsv are the build of their sources \(\d+ checks\)/);
  });

finish();
