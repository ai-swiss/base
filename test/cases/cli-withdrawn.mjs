#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["preview-then-write-edits"]},"title":{"en":"Withdrawn command tests (`test/cases/cli-withdrawn.mjs`): the three commands and the option of `check` withdrawn before this release are no words of the command line, the help lists none of them, the registers mark their rows withdrawn, and the words of the earlier edition hint `change`.","fr":"Tests des commandes retirées (`test/cases/cli-withdrawn.mjs`): les trois commandes et l'option de `check` retirées avant cette version ne sont plus des mots de la ligne de commande, l'aide n'en cite aucun, les registres marquent leurs lignes comme retirées, et les mots de l'édition précédente renvoient à `change`."}}
// The command line of lot V10a: `apply`, `impact` and `check --report` are no words of the program. Part 1 states none
// of them, and a word that is no operation or option is R01 `unknown word` whatever the registers held before: `apply`
// is `change` then `keep <witness>`, `impact --from X` is `change --from X`, `check --report <path>` is `check --json`.
// The registers drop each row that no edition published, and rules/purged-names.tsv keeps its name so that it is
// never reused; the tables of data/ and of Annex C of specs/program.md say the same. Each case fails on the code before the lot.

import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { jsonOf } from '../lib/cli-json.mjs';
import { createSuite, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);

const { test, finish } = createSuite({
  summary: 'CLI WITHDRAWN', source: new URL(import.meta.url), declares: /^await test\(/gm,
});

useHermeticGit();
delete process.env.BASE_CONFIG;
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-v10a-cli-withdrawn-')));
const HUT = join(work, 'hut');
cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), HUT, { recursive: true });

/** @type {(args: string[], opts?: any) => any} */
const base = (args, opts = {}) => runNode(CLI, args, { timeoutMs: 120000, ...opts, env: { BASE_CONFIG: '', ...(opts.env || {}) } });
/** @type {(args: string[], opts?: any) => any} */
const json = jsonOf(base);
/** The exit, the code, the cause and the argument of a refusal. */
const refusalOf = (/** @type {any} */ r) => [r.exit, r.refusal?.code, r.refusal?.cause, r.refusal?.argument];

/** The rows of a register of suite-interface/ (or a table of data/), keyed by the cells `keyCells` name. */
/** @param {string} dir @param {string} file @returns {Record<string, string>[]} */
function register(dir, file) {
  const [header, ...rows] = readFileSync(join(REPO_ROOT, dir, file), 'utf8').trimEnd().split('\n').map((l) => l.split('\t'));
  return rows.map((cells) => Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])));
}

await test('V10A-CLI-01: `base apply` is no word of the command line: R01 `unknown word`, with or without a change', () => {
  for (const args of [['apply'], ['apply', '-'], ['apply', '-', '--expect', 'v3:x']]) {
    const r = json(['-C', HUT, ...args], { input: '["start","Hut"]\n' });
    assert.deepEqual(refusalOf(r), [2, 'R01', 'retired word', 'apply'], `base ${args.join(' ')}: ${JSON.stringify(r.refusal)}`);
    assert.deepEqual(r.arguments, {}, 'a call refused with R01 unknown word has arguments {} (Part 1, I.4)');
  }
});

await test('V10A-CLI-02: `base impact` is no word of the command line: R01 `unknown word`; `change --from` answers in its place', () => {
  const r = json(['-C', HUT, 'impact', '--from', 'disk']);
  assert.deepEqual(refusalOf(r), [2, 'R01', 'retired word', 'impact'], JSON.stringify(r.refusal));
  const c = json(['-C', HUT, 'change', '--from', 'disk']);
  assert.equal(c.operation, 'change', JSON.stringify(c));
  assert.notEqual(c.exit, 2, `change --from disk is refused: ${JSON.stringify(c.refusal)}`);
});

await test('V10A-CLI-03: `base check --report <path>` is R01 `unknown word` and writes nothing; `check --json` is the way', () => {
  const out = join(work, 'report.json');
  const r = json(['-C', HUT, 'check', '--report', out]);
  assert.deepEqual(refusalOf(r), [2, 'R01', 'unknown word', '--report'], JSON.stringify(r.refusal));
  assert.equal(existsSync(out), false, 'a refused call writes no report');
  const c = json(['-C', HUT, 'check']);
  assert.equal(c.operation, 'check');
  assert.ok(Array.isArray(c.result.findings), 'check --json carries the findings');
});

await test('V10A-CLI-04: the table of the operations and the calls hold no `apply` or `impact`, and no alias of `apply` is left', async () => {
  const { OPERATION_TABLE } = await mod('src/ops/table.mjs');
  const names = OPERATION_TABLE.map((/** @type {any} */ o) => o.name);
  for (const gone of ['apply', 'impact']) assert.equal(names.includes(gone), false, `src/ops/table.mjs: OPERATION_TABLE holds ${gone}`);
  const check = OPERATION_TABLE.find((/** @type {any} */ o) => o.name === 'check');
  assert.equal(check.options.some((/** @type {any} */ o) => o.name === 'report'), false, 'src/ops/table.mjs: check still takes --report');
  const index = readFileSync(join(REPO_ROOT, 'src', 'ops', 'index.mjs'), 'utf8');
  assert.doesNotMatch(index, /applyAlias|opApply|opImpact/, 'src/ops/index.mjs still holds the operation apply, impact or the alias of apply');
  for (const file of ['apply.mjs']) {
    assert.equal(existsSync(join(REPO_ROOT, 'src', 'ops', file)), false, `src/ops/${file} still stands as an operation`);
  }
  const impact = existsSync(join(REPO_ROOT, 'src', 'ops', 'impact.mjs')) ? readFileSync(join(REPO_ROOT, 'src', 'ops', 'impact.mjs'), 'utf8') : '';
  assert.doesNotMatch(impact, /export function opImpact/, 'src/ops/impact.mjs still exports the operation impact');
  const cli = readFileSync(join(REPO_ROOT, 'src', 'cli.mjs'), 'utf8');
  assert.doesNotMatch(cli, /callApply|'apply'/, 'src/cli.mjs still calls apply');
});

await test('V10A-CLI-05: the help lists no `apply`, `impact` or `--report`, and `base help apply` is refused', () => {
  const help = base(['help']);
  assert.equal(help.status, 0, help.stderr);
  for (const line of help.stdout.split('\n')) {
    assert.doesNotMatch(line, /^ {2}(apply|impact)\b/, `the help still lists: ${line}`);
    assert.doesNotMatch(line, /--report\b/, `the help still names --report: ${line}`);
    assert.doesNotMatch(line, /^apply /, `the help still explains apply: ${line}`);
  }
  for (const word of ['apply', 'impact']) {
    const r = json(['help', word]);
    assert.equal(r.exit, 2, `base help ${word} answers: ${JSON.stringify(r)}`);
  }
});

await test('V10A-CLI-06: `apply`, `impact`, `packages`, their options, `check --report` and the dead causes of 1.6 left the registers; rules/purged-names.tsv keeps their names', async () => {
  const { purgedNames } = await mod('scripts/register-rules.mjs');
  const purged = new Set(purgedNames(REPO_ROOT).map((/** @type {Record<string, string>} */ p) => `${p.register} ${p.name}`));
  const gone = [
    ...['apply', 'impact', 'packages'].map((n) => `operations.tsv ${n}`),
    ...['impact --from', 'apply --expect', 'check --report'].map((n) => `options.tsv ${n}`),
    ...['R05 digest', 'R05 leaves invalid', 'R03 invalid', 'R06 effect', 'R06 time limit'].map((n) => `refusals.tsv ${n}`),
  ];
  for (const name of gone) assert.ok(purged.has(name), `rules/purged-names.tsv does not list ${name}`);
  for (const dir of ['suite-interface', 'data']) {
    const ops = register(dir, 'operations.tsv');
    for (const name of ['apply', 'impact', 'packages']) assert.equal(ops.some((r) => r.name === name), false, `${dir}/operations.tsv still holds ${name}`);
    const check = /** @type {Record<string, string>} */ (ops.find((r) => r.name === 'check'));
    assert.doesNotMatch(check.options + check.permission, /--report|packages is/, `${dir}/operations.tsv: the row of check still names --report or the tool packages`);
    const options = register(dir, 'options.tsv');
    for (const [op, option] of [['impact', '--from'], ['apply', '--expect'], ['check', '--report']]) {
      assert.equal(options.some((r) => r.operation === op && r.option === option), false, `${dir}/options.tsv still holds ${op} ${option}`);
    }
    const refusals = register(dir, 'refusals.tsv');
    for (const cause of ['digest', 'leaves invalid']) assert.equal(refusals.some((r) => r.code === 'R05' && r.cause === cause), false, `${dir}/refusals.tsv still holds R05 ${cause}`);
  }
});

await test('V10A-CLI-07: a 1.x command that `apply` replaced hints `change`, an operation that exists', () => {
  for (const word of ['propose', 'changes', 'approve', 'commit', 'build', 'promote']) {
    const r = json(['-C', HUT, word]);
    assert.deepEqual(refusalOf(r), [2, 'R01', 'retired word', word], JSON.stringify(r.refusal));
    assert.equal(r.result.hint, `"${word}" is a BASE 1.x word; in BASE 2.0 use base change (convert a 1.x folder with base-from-1).`, `base ${word}: ${r.result.hint}`);
  }
});

await test('V10A-CLI-08: data/, suite-interface/ and Annex C of specs/program.md agree (node scripts/extract-data.mjs --check)', () => {
  const r = runNode(join(REPO_ROOT, 'scripts', 'extract-data.mjs'), ['--check'], { timeoutMs: 300000 });
  assert.equal(r.status, 0, `node scripts/extract-data.mjs --check fails:\n${r.stdout}${r.stderr}`);
});

finish();
