#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["sheet","pages"],"mechanism":["conversational-shaping-scaled-guide"]},"title":{"en":"35 guide asset tests (`test/test-guide-assets.mjs`: refusals and selftest count of the ledger runner, decision sheet renderer, digest of the sheets, the page files of the guide and their build, the ledger templates against the runner).","fr":"35 tests des actifs du guide (`test/test-guide-assets.mjs`: refus et compte de l'autotest du registre de travail, rendu de la fiche de décision, empreinte des fiches, fichiers des pages du guide et leur construction, modèles du registre comparés à ce que le programme écrit)."}}
// The three release assets of the guide, run as a person's assistant runs them: the work ledger runner refuses a
// damaged file with one line instead of a stack trace, queues no card that nobody checked, keeps every returned
// sheet, refuses an answer that names no option, a release by another lane and a sheet older than the answer it
// would replace, records a test output of any size, and says how many of its twelve selftest cases held; the
// decision sheet renderer refuses a destination it cannot write, writes the whole page to a pipe, and reads its own
// export back; the two sheets compute the same digest as Node, build their elements with the same function, and
// publish nothing to the page they run in. The guide folder: `check` reads it alone as valid, data/guide.edits is its
// build and gives the pages back unchanged (the root face without its `BASE:` line, which it installs as a part), a page
// no line can carry is refused naming its file, and the templates of the ledger agree with what the runner writes.
//
//   node test/test-guide-assets.mjs

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

import {
  GUIDE_PAGE_PATHS,
  GUIDE_PAGES,
  GUIDE_PAGES_DIR,
  GUIDE_HEAD_LINE,
  GUIDE_ROOT_PAGE,
  decodeGuideChange,
  guideLine,
  installedRootText,
  pageFile,
  pageFileContent,
  readGuidePage,
  readGuidePages,
} from '../scripts/guide-change.mjs';
import { SUITE_COPIES } from '../scripts/extract-data.mjs';
import { REPO_ROOT, createSuite, git, requireCommands, runNode, useHermeticGit } from './lib/harness.mjs';
import { programPlanter } from './lib/plant.mjs';
import { resolveProgram } from '../src/core/programs.mjs';
import { shellWord } from '../scripts/lib/shell.mjs';

const PROG = join(REPO_ROOT, 'assets', 'guide', 'pages', 'work', 'run-a-work-ledger', 'prog.mjs');
const RENDERER = join(REPO_ROOT, 'assets', 'guide', 'pages', 'work', 'create-a-decision-sheet', 'render-decision-sheet.mjs');
const PROPOSITION = join(REPO_ROOT, 'assets', 'guide', 'pages', 'start', 'propose-adoption', 'proposition.html');

requireCommands([{ cmd: 'git', why: 'the ledger runner asks it which proofs are ignored' }]);
useHermeticGit();
// A case is declared by `await test(` at the indentation of the body of the try below, and only there. The planted git
// of a case is a shell script, which Windows does not start as a program: that case is skipped there, with this reason.
const PLANTED_GIT_POSIX = 'the planted git is a shell script, and Windows starts only a .exe or .com file as git';
const { test, finish, skip } = createSuite({ summary: 'GUIDE ASSETS SUMMARY', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, allowedSkips: [PLANTED_GIT_POSIX] });
const work = mkdtempSync(join(tmpdir(), 'base-guide-assets-'));

// One line on stderr, exit 2, and nothing that looks like a stack trace.
function assertRefusedInOneLine(r, sentence) {
  assert.equal(r.status, 2, `exit ${r.status}: ${r.stderr}`);
  if (sentence instanceof RegExp) assert.match(r.stderr.trim(), sentence);
  else assert.equal(r.stderr.trim(), sentence);
  assert.equal(r.stderr.trim().split('\n').length, 1, `more than one line: ${r.stderr}`);
  assertNoStack(r);
}

function assertNoStack(r) {
  assert.ok(!/\n\s+at /.test(r.stderr) && !r.stderr.includes('node:internal'), `a stack trace: ${r.stderr}`);
}

/** @param {string} name @param {{ withGit?: boolean, testCommand?: string | null }} [options] */
function freshLedger(name, { withGit = false, testCommand = null } = {}) {
  const workDir = join(work, name);
  mkdirSync(workDir, { recursive: true });
  if (withGit) git(workDir, 'init', '-q');
  const args = ['init', name, '--vcs', withGit ? 'git' : 'none'];
  if (testCommand) args.push('--test-command', testCommand);
  const init = runNode(PROG, args, { cwd: workDir });
  assert.equal(init.status, 0, init.stderr);
  const ledgerDir = join(workDir, '.ledger', name);
  const run = (...a) => runNode(PROG, [...a, '--dir', ledgerDir], { cwd: workDir });
  const readJson = (rel) => JSON.parse(readFileSync(join(ledgerDir, rel), 'utf8'));
  const writeJson = (rel, value) => writeFileSync(join(ledgerDir, rel), JSON.stringify(value, null, 2) + '\n');
  return { workDir, ledgerDir, run, readJson, writeJson };
}

const CARD = { id: 'C1', kind: 'confirm', title: 'Confirm the choice', context: 'Context.', options: [{ id: 'a', label: 'Option A', recommended: true }] };
const CHOICE = {
  id: 'D1', kind: 'real-choice', title: 'Which deposit', context: 'Context.',
  current: 'Today.', proposed: 'Proposed.', why: 'Why.', what_breaks: 'Nothing.',
  options: [{ id: 'x', label: 'Keep it', recommended: true }, { id: 'y', label: 'Lower it' }],
  holds: ['T1'],
};

// A ledger whose item T1 waits for the card D1, and the first sheet that asks it.
function ledgerWithSheet(name) {
  const l = freshLedger(name);
  assert.equal(l.run('add', 'T1', 'Task one').status, 0);
  writeFileSync(join(l.workDir, 'd1.json'), JSON.stringify(CHOICE));
  const q = l.run('decide-queue', '--add', join(l.workDir, 'd1.json'));
  assert.equal(q.status, 0, q.stderr);
  const s = l.run('decide-sheet');
  assert.equal(s.status, 0, s.stderr);
  return l;
}

// A returned decisions file for sheet `number`, as the decision sheet writes it.
function exportFile(l, number, date, answers, name = `export-${number}-${date}.md`) {
  const sha = createHash('sha256').update(readFileSync(join(l.ledgerDir, 'data', 'sheets', `${number}.spec.json`))).digest('hex');
  const file = join(l.workDir, name);
  writeFileSync(file, `# Decisions\n\n<!-- base-decisions ${JSON.stringify({ form: 1, spec_sha256: sha, date, answers })} -->\n`);
  return file;
}

const exampleSpec = () => readGuidePage(REPO_ROOT, 'guide/work/create-a-decision-sheet/decision-spec.example.json').text;

function readIfExists(file) {
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

// The code of the proposition sheet, run as a browser would run it (`document` is there) or as a reader of the
// release asset runs it (no `document`).
function runPropositionScript({ withDocument }) {
  const html = readFileSync(PROPOSITION, 'utf8');
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
  const sandbox = { window: {}, TextEncoder, console };
  if (withDocument) sandbox.document = { readyState: 'loading', addEventListener() {} };
  vm.runInNewContext(code, sandbox);
  return sandbox.window;
}

/** A folder holding the page files of the guide as they are in the repository; returns its path. */
function pagesCopy() {
  const copy = mkdtempSync(join(tmpdir(), 'base-pages-'));
  cpSync(join(REPO_ROOT, GUIDE_PAGES_DIR), join(copy, GUIDE_PAGES_DIR), { recursive: true });
  return copy;
}

/** A copy of what scripts/bundle.mjs reads, with a fresh dist/; returns its path. */
function bundleCopy() {
  const copy = mkdtempSync(join(tmpdir(), 'base-bundle-'));
  for (const d of ['src', 'data', 'scripts', 'assets', 'LICENSES']) cpSync(join(REPO_ROOT, d), join(copy, d), { recursive: true });
  for (const f of ['REUSE.toml', 'package.json']) copyFileSync(join(REPO_ROOT, f), join(copy, f));
  return copy;
}

/**
 * Runs scripts/bundle.mjs in `copy` with the file `rel` replaced by `content`, or removed when it is null, then puts the
 * file back. The build must stop with exit 1; returns what it wrote on stderr.
 * @param {string} copy
 * @param {string} rel
 * @param {string | Buffer | null} content
 * @returns {string}
 */
function bundleRefusal(copy, rel, content) {
  const file = join(copy, rel);
  const before = existsSync(file) ? readFileSync(file) : null;
  if (content === null) rmSync(file);
  else writeFileSync(file, content);
  try {
    const r = runNode(join(copy, 'scripts/bundle.mjs'));
    assert.equal(r.status, 1, `bundle with ${rel} changed: exit ${r.status}`);
    return r.stderr;
  } finally {
    if (before === null) rmSync(file, { force: true });
    else writeFileSync(file, before);
  }
}

/** A copy of what scripts/extract-data.mjs reads: the specification, the scripts, data/, the page files of the guide, the files it copies from suite/ and suite-interface/, the table of the operations and the causes of the converter. */
function extractDataCopy() {
  const copy = mkdtempSync(join(tmpdir(), 'base-extract-'));
  for (const d of ['specs', 'data', 'scripts', 'suite-interface', GUIDE_PAGES_DIR]) cpSync(join(REPO_ROOT, d), join(copy, d), { recursive: true });
  mkdirSync(join(copy, 'suite'));
  for (const f of SUITE_COPIES) copyFileSync(join(REPO_ROOT, 'suite', f), join(copy, 'suite', f));
  mkdirSync(join(copy, 'src', 'ops'), { recursive: true });
  mkdirSync(join(copy, 'src', 'from-1'), { recursive: true });
  mkdirSync(join(copy, 'rules'), { recursive: true });
  copyFileSync(join(REPO_ROOT, 'src', 'ops', 'table.mjs'), join(copy, 'src', 'ops', 'table.mjs'));
  for (const f of ['causes.mjs', 'sentences.mjs']) copyFileSync(join(REPO_ROOT, 'src', 'from-1', f), join(copy, 'src', 'from-1', f));
  cpSync(join(REPO_ROOT, 'src', 'core'), join(copy, 'src', 'core'), { recursive: true });
  copyFileSync(join(REPO_ROOT, 'rules', 'purged-names.tsv'), join(copy, 'rules', 'purged-names.tsv'));
  return copy;
}

/** @typedef {Record<string, unknown>} Values */

/**
 * A text with each `{{name}}` that `values` holds written as its value; the others are left as they stand.
 * @param {string} text
 * @param {Values} values
 */
function fill(text, values) {
  return text.split('{{').map((part, k) => {
    const end = part.indexOf('}}');
    const name = part.slice(0, end);
    if (k === 0) return part;
    return end >= 0 && Object.hasOwn(values, name) ? String(values[name]) + part.slice(end + 2) : `{{${part}`;
  }).join('');
}

/**
 * The lines a ledger template prints (program 8.12): each `{{#list}}` block once per entry of `lists`, the rest once.
 * @param {string} template
 * @param {Values} scalars
 * @param {Record<string, Values[]>} lists
 * @returns {string[]}
 */
function templateLines(template, scalars, lists) {
  const lines = template.split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const list = line.startsWith('{{#') && line.endsWith('}}') ? line.slice(3, -2) : null;
    if (list === null) {
      out.push(fill(line, scalars));
      i += 1;
    } else {
      const close = lines.indexOf(`{{/${list}}}`, i);
      for (const entry of lists[list] ?? []) out.push(...lines.slice(i + 1, close).map((l) => fill(l, { ...scalars, ...entry })));
      i = close + 1;
    }
  }
  return out;
}

/**
 * The first line of `want` that `text` does not hold in that order, or null. Lines left with a `{{name}}` are skipped.
 * @param {string[]} want
 * @param {string} text
 */
function missingInOrder(want, text) {
  const got = text.split('\n');
  let at = 0;
  for (const line of want.filter((l) => l !== '' && !l.includes('{{'))) {
    const found = got.indexOf(line, at);
    if (found < 0) return line;
    at = found + 1;
  }
  return null;
}

try {
  await test('prog.mjs: a data/state.json that is no JSON is refused in one line, exit 2', () => {
    const { workDir, ledgerDir } = freshLedger('bad-state');
    writeFileSync(join(ledgerDir, 'data', 'state.json'), '{ "form": 1, ');
    for (const command of [['next', '--lite'], ['render'], ['add', 'I1', 'A task']]) {
      assertRefusedInOneLine(runNode(PROG, [...command, '--dir', ledgerDir], { cwd: workDir }), 'data/state.json: not JSON');
    }
  });

  await test('prog.mjs: a line of data/pending-decisions.jsonl that is no JSON is refused in one line, exit 2', () => {
    const { workDir, ledgerDir } = freshLedger('bad-pending');
    writeFileSync(join(ledgerDir, 'data', 'pending-decisions.jsonl'), `${JSON.stringify(CARD)}\n{ "id": \n`);
    for (const command of [['render'], ['decide-sheet']]) {
      assertRefusedInOneLine(runNode(PROG, [...command, '--dir', ledgerDir], { cwd: workDir }), 'data/pending-decisions.jsonl:2: not JSON');
    }
  });

  await test('prog.mjs: a state of the wrong shape is a FAIL form line of check and a one-line refusal of every command', () => {
    const l = freshLedger('bad-shape');
    const sound = l.readJson('data/state.json');
    const cases = [
      [{ ...sound, items: 'oops' }, 'FAIL form data/state.json: items: not a list'],
      [{ ...sound, items: [{ id: 'I1', title: 'A', status: 'todo', needs: 'I2', blocked_by: [], decisions: [], writes: [], weight: 'mechanical', lane: null, lease: null, artifacts: [], left: null, source: null, test: null }] }, 'FAIL form data/state.json: items[0].needs: not a list of strings'],
      [(({ lanes, ...rest }) => rest)(sound), 'FAIL form data/state.json: lanes: missing'],
      [{ ...sound, state_words: ['('] }, 'FAIL form data/state.json: state_words[0]: invalid pattern'],
      [{ ...sound, names: { 'data/snapshots': '[' } }, 'FAIL form data/state.json: names.data/snapshots: invalid pattern'],
    ];
    for (const [state, line] of cases) {
      l.writeJson('data/state.json', state);
      const chk = l.run('check');
      assertNoStack(chk);
      assert.equal(chk.status, 1, chk.stdout + chk.stderr);
      assert.ok(chk.stdout.split('\n').includes(line), `${line}\n${chk.stdout}`);
      const fault = line.slice('FAIL form '.length);
      for (const command of [['lane', 'L2', '--scope', 'x/**'], ['next', '--lite'], ['add', 'I9', 'Another']]) {
        assertRefusedInOneLine(l.run(...command), `${fault}; run check`);
      }
    }
    l.writeJson('data/state.json', sound);
    const decisions = l.readJson('data/decisions.json');
    delete decisions.sheets;
    l.writeJson('data/decisions.json', decisions);
    const chk = l.run('check');
    assertNoStack(chk);
    assert.ok(chk.stdout.split('\n').includes('FAIL form data/decisions.json: sheets: missing'), chk.stdout);
    writeFileSync(join(l.workDir, 'any.md'), '<!-- base-decisions {"form":1,"spec_sha256":"0","answers":{}} -->\n');
    assertRefusedInOneLine(l.run('decide-ingest', join(l.workDir, 'any.md')), 'data/decisions.json: sheets: missing; run check');
  });

  await test('prog.mjs: decide-queue queues no card when the renderer that checks it is absent', () => {
    // The runner alone in a folder: nothing beside it can check a card.
    const alone = join(work, 'alone');
    mkdirSync(alone, { recursive: true });
    const prog = join(alone, 'prog.mjs');
    copyFileSync(PROG, prog);
    assert.equal(runNode(prog, ['init', 'solo', '--vcs', 'none'], { cwd: alone }).status, 0);
    const ledgerDir = join(alone, '.ledger', 'solo');
    const fragment = join(alone, 'card.json');
    writeFileSync(fragment, JSON.stringify(CARD));
    const r = runNode(prog, ['decide-queue', '--add', fragment, '--dir', ledgerDir], { cwd: alone });
    assertRefusedInOneLine(r, 'decide-queue refused: render-decision-sheet.mjs is not beside the runner, so the card cannot be checked');
    assert.equal(readIfExists(join(ledgerDir, 'data', 'pending-decisions.jsonl')), '', 'the card was queued all the same');
    // With the renderer beside it, the same card is queued and a card the renderer refuses is not.
    const { workDir, ledgerDir: checked } = freshLedger('checked');
    writeFileSync(join(workDir, 'card.json'), JSON.stringify(CARD));
    assert.equal(runNode(PROG, ['decide-queue', '--add', join(workDir, 'card.json'), '--dir', checked], { cwd: workDir }).status, 0);
    writeFileSync(join(workDir, 'bad.json'), JSON.stringify({ ...CARD, id: 'C2', options: [] }));
    const bad = runNode(PROG, ['decide-queue', '--add', join(workDir, 'bad.json'), '--dir', checked], { cwd: workDir });
    assert.equal(bad.status, 2, bad.stderr);
    assert.ok(bad.stderr.startsWith('invalid decision card fragment: '), bad.stderr);
  });

  await test('prog.mjs: an evidence folder outside the root is a form fault, and STALE-5 still fires', () => {
    const { workDir, ledgerDir } = freshLedger('evidence', { withGit: true });
    mkdirSync(join(work, 'outside'), { recursive: true });
    writeFileSync(join(work, 'outside', 'run.proof'), 'ok\n');
    const stateFile = join(ledgerDir, 'data', 'state.json');
    const state = JSON.parse(readFileSync(stateFile, 'utf8'));
    state.evidence = [...(state.evidence || []), '../outside'];
    writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n');
    assert.equal(runNode(PROG, ['render', '--dir', ledgerDir], { cwd: workDir }).status, 0);
    writeFileSync(join(workDir, '.gitignore'), '*.proof\n');
    writeFileSync(join(ledgerDir, 'lanes', 'main', 'check.proof'), 'ok\n');
    const r = runNode(PROG, ['check', '--dir', ledgerDir], { cwd: workDir });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const lines = r.stdout.trim().split('\n');
    assert.ok(lines.includes('FAIL form evidence ../outside: outside the root'), r.stdout);
    assert.ok(lines.some((l) => l.startsWith('STALE-5 ignored') && l.includes('check.proof')), `STALE-5 was silenced: ${r.stdout}`);
    assert.equal(r.stderr, '');
  });

  await test('prog.mjs: a git planted in the folder is never started, whether PATH reaches it by an empty, a relative or a fixed entry', () => {
    if (process.platform === 'win32') skip(PLANTED_GIT_POSIX);
    const { workDir, ledgerDir } = freshLedger('planted-git', { withGit: true });
    // A proof file makes `check` ask git which proofs it ignores.
    writeFileSync(join(ledgerDir, 'lanes', 'main', 'check.proof'), 'ok\n');
    const marker = join(work, 'planted-git-started');
    const plant = (/** @type {string} */ dir) => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'git'), `#!/bin/sh\necho "$0" >> ${shellWord(marker)}\nexit 0\n`);
      chmodSync(join(dir, 'git'), 0o755);
    };
    const check = (/** @type {string} */ pathValue) => runNode(PROG, ['check', '--dir', ledgerDir], { cwd: workDir, env: { PATH: pathValue } });
    // In the current directory, reached by an empty and a relative entry: both are skipped, and the git of PATH answers.
    plant(workDir);
    const r = check(['', '.', process.env.PATH].join(delimiter));
    assert.equal(readIfExists(marker), '', 'a git of the current directory was started');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(r.stderr, '');
    // At or below the root, in a fixed entry: refused in one line, never started.
    plant(join(workDir, 'bin'));
    assertRefusedInOneLine(check([join(workDir, 'bin'), process.env.PATH].join(delimiter)), /^git lies inside the folder .*, so it is not started: .*bin.git; put a git outside the folder first in PATH$/);
    assert.equal(readIfExists(marker), '', 'a git inside the root was started');
  });

  await test('prog.mjs: release refuses a lease of another lane that still runs, and takes --lane', () => {
    const l = freshLedger('release-lanes');
    for (const args of [['lane', 'L1', '--scope', 'a/**'], ['lane', 'L2', '--scope', 'b/**'], ['add', 'T1', 'Task one'], ['add', 'T2', 'Task two'], ['claim', 'T1', '--lane', 'L1', '--ttl', '120']]) {
      assert.equal(l.run(...args).status, 0, args.join(' '));
    }
    assertRefusedInOneLine(l.run('release', 'T1'), /^release refused: T1 is held by lane L1 until \S+; pass --lane L1, or wait until the lease runs out$/);
    assertRefusedInOneLine(l.run('release', 'T1', '--lane', 'L2'), /^release refused: T1 is held by lane L1 until \S+; pass --lane L1, or wait until the lease runs out$/);
    assert.equal(l.readJson('data/state.json').items[0].lane, 'L1', 'a refused release changed the item');
    const own = l.run('release', 'T1', '--lane', 'L1');
    assert.equal(own.status, 0, own.stderr);
    assert.deepEqual([l.readJson('data/state.json').items[0].status, l.readJson('data/state.json').items[0].lane], ['ready', null]);
    // A lease that ran out is released by anyone.
    assert.equal(l.run('claim', 'T2', '--lane', 'L2', '--ttl', '0').status, 0);
    const anyone = l.run('release', 'T2');
    assert.equal(anyone.status, 0, anyone.stderr);
  });

  await test('prog.mjs: abandon refuses an item that is done or already abandoned', () => {
    const l = freshLedger('abandon-twice');
    for (const args of [['add', 'T1', 'Task one'], ['claim', 'T1', '--lane', 'main']]) assert.equal(l.run(...args).status, 0);
    writeFileSync(join(l.workDir, 'out.txt'), 'x\n');
    assert.equal(l.run('done', 'T1', '--artifact', 'out.txt', '--left', 'none').status, 0);
    assertRefusedInOneLine(l.run('abandon', 'T1', '--reason', 'late'), 'abandon refused: T1 is done; reopen it first');
    assert.equal(l.run('add', 'T2', 'Task two').status, 0);
    assert.equal(l.run('abandon', 'T2', '--reason', 'dead end').status, 0);
    assertRefusedInOneLine(l.run('abandon', 'T2', '--reason', 'again'), 'abandon refused: T2 is abandoned already');
  });

  await test('prog.mjs: decide-ingest refuses an option that is no option of the card, and an answer that is no object', () => {
    const l = ledgerWithSheet('unknown-option');
    const before = readFileSync(join(l.ledgerDir, 'data', 'state.json'), 'utf8');
    assertRefusedInOneLine(l.run('decide-ingest', exportFile(l, 1, '2026-11-22', { D1: { option: 'zzz-typo', custom: false, comment: '' } })),
      'decide-ingest refused: the answer to D1 names zzz-typo, which is no option of the card (x, y or none)');
    assertRefusedInOneLine(l.run('decide-ingest', exportFile(l, 1, '2026-11-23', { D1: 'x' })), 'decide-ingest refused: the answer to D1 is not an object');
    assertRefusedInOneLine(l.run('decide-ingest', exportFile(l, 1, '2026-11-24', { D9: { option: 'x', custom: false, comment: '' } })), 'decide-ingest refused: D9 is no card of sheet 1');
    assert.equal(readFileSync(join(l.ledgerDir, 'data', 'state.json'), 'utf8'), before, 'a refused ingest changed the state');
    const item = l.readJson('data/state.json').items[0];
    assert.deepEqual([item.status, item.blocked_by], ['blocked', ['D1']]);
  });

  await test('prog.mjs: decide-ingest keeps every returned file, refuses one ingested already, and an answer from an older sheet', () => {
    const l = ledgerWithSheet('two-exports');
    const first = exportFile(l, 1, '2026-11-22', { D1: { option: 'x', custom: false, comment: 'first words' } });
    const second = exportFile(l, 1, '2026-11-23', { D1: { option: 'y', custom: false, comment: 'second words' } });
    assert.equal(l.run('decide-ingest', first).status, 0);
    const r2 = l.run('decide-ingest', second);
    assert.equal(r2.status, 0, r2.stderr);
    const d1 = l.readJson('data/decisions.json').decisions.find((d) => d.id === 'D1');
    assert.notEqual(d1.sheet, d1.earlier[0].sheet, 'the two answers name one archive');
    assert.equal(readFileSync(join(l.ledgerDir, d1.earlier[0].sheet), 'utf8'), readFileSync(first, 'utf8'), 'the first returned file was overwritten');
    assert.equal(readFileSync(join(l.ledgerDir, d1.sheet), 'utf8'), readFileSync(second, 'utf8'));
    assertRefusedInOneLine(l.run('decide-ingest', second), `decide-ingest refused: this file was ingested already, as ${d1.sheet}`);
    const chk = l.run('check');
    assert.equal(chk.stdout.trim().split('\n').pop(), 'check: sound and true', chk.stdout);

    // Sheet order: D1 answered none on sheet 1 comes back on sheet 2; an answer from sheet 1 then no longer replaces
    // the one of sheet 2 unless --older-sheet says so.
    const o = ledgerWithSheet('sheet-order');
    assert.equal(o.run('decide-ingest', exportFile(o, 1, '2026-11-22', { D1: { option: 'none', custom: false, comment: 'neither' } })).status, 0);
    assert.equal(o.run('decide-sheet').status, 0);
    assert.equal(o.run('decide-ingest', exportFile(o, 2, '2026-11-23', { D1: { option: 'x', custom: false, comment: '' } })).status, 0);
    const older = exportFile(o, 1, '2026-11-24', { D1: { option: 'y', custom: false, comment: 'late' } });
    assertRefusedInOneLine(o.run('decide-ingest', older), 'decide-ingest refused: D1 was answered on sheet 2, later than sheet 1 of this file; pass --older-sheet to replace that answer');
    assert.equal(o.readJson('data/decisions.json').decisions[0].option, 'x');
    assert.equal(o.run('decide-ingest', older, '--older-sheet').status, 0);
    assert.equal(o.readJson('data/decisions.json').decisions[0].option, 'y');
  });

  await test('prog.mjs: check names a returned file of a sheet this ledger did not write, and a wait for no pending card', () => {
    const l = freshLedger('foreign-sheet');
    writeFileSync(join(l.ledgerDir, 'stray.decisions.md'), `<!-- base-decisions ${JSON.stringify({ form: 1, spec_sha256: 'f'.repeat(64), answers: {} })} -->\n`);
    assert.equal(l.run('add', 'T1', 'Task one').status, 0);
    const state = l.readJson('data/state.json');
    state.items[0].blocked_by = ['DX'];
    l.writeJson('data/state.json', state);
    assert.equal(l.run('render').status, 0);
    const lines = l.run('check').stdout.split('\n');
    assert.ok(lines.includes('FAIL sheet stray.decisions.md: names a sheet this ledger did not write; take it out of the ledger'), lines.join('\n'));
    assert.ok(lines.includes('FAIL reference data/state.json: item T1 waits for DX, which is no pending card'), lines.join('\n'));
  });

  await test('prog.mjs: test_command runs in the shell of the system found in PATH, and a program it names is never found in the folder', () => {
    const caseDir = join(work, 'planted-test-command');
    mkdirSync(caseDir);
    const planter = programPlanter(caseDir);
    const l = freshLedger('planted-probe', { testCommand: 'probe-tool' });
    for (const args of [['add', 'T1', 'Task one'], ['claim', 'T1', '--lane', 'main']]) assert.equal(l.run(...args).status, 0);
    writeFileSync(join(l.workDir, 'out.txt'), 'x\n');
    const done = (/** @type {string[]} */ entries) => {
      const r = spawnSync(process.execPath, [PROG, 'done', 'T1', '--artifact', 'out.txt', '--left', 'none', '--dir', l.ledgerDir], {
        cwd: l.workDir, env: planter.env([...entries, process.env.PATH ?? ''].join(delimiter)), encoding: 'utf8', timeout: 60000,
      });
      return { status: r.status, stdout: r.stdout, stderr: r.stderr };
    };
    // In the root, the current directory of the command, reached by an empty and a relative entry, or by the look of
    // cmd.exe in its current directory: never started, and the hand-back is refused.
    const startedRoot = planter.plant(l.workDir, 'probe-tool');
    const here = done(['', '.']);
    assert.equal(existsSync(startedRoot), false, `a probe-tool of the root was started: ${here.stdout}${here.stderr}`);
    assertRefusedInOneLine(here, /^done refused: test_command exited \d+$/);
    // At or below the root, in a fixed entry: not found either.
    const startedInside = planter.plant(join(l.workDir, 'bin'), 'probe-tool');
    const inside = done([join(l.workDir, 'bin')]);
    assert.equal(existsSync(startedInside), false, `a probe-tool inside the root was started: ${inside.stdout}${inside.stderr}`);
    assertRefusedInOneLine(inside, /^done refused: test_command exited \d+$/);
    // A shell at or below the root is refused, never started.
    const shellName = process.platform === 'win32' ? 'cmd' : 'sh';
    const startedShell = planter.plant(join(l.workDir, 'shells'), shellName);
    const shellInside = done([join(l.workDir, 'shells')]);
    assert.equal(existsSync(startedShell), false, `a ${shellName} inside the root was started`);
    assertRefusedInOneLine(shellInside, new RegExp(`^${shellName} lies inside the folder .*, so test_command is not run: .*shells.${shellName}(\\.exe)?; put a ${shellName} outside the folder first in PATH$`));
    // On Windows, a shell of %LOCALAPPDATA%\Microsoft\WindowsApps, the folder of the App Execution Aliases: refused.
    if (process.platform === 'win32') {
      const local = join(caseDir, 'local');
      const apps = join(local, 'Microsoft', 'WindowsApps');
      const startedAlias = planter.plant(apps, 'cmd');
      const r = spawnSync(process.execPath, [PROG, 'done', 'T1', '--artifact', 'out.txt', '--left', 'none', '--dir', l.ledgerDir], {
        cwd: l.workDir, env: planter.env([apps, process.env.PATH ?? ''].join(delimiter), { LOCALAPPDATA: local }), encoding: 'utf8', timeout: 60000,
      });
      assert.equal(existsSync(startedAlias), false, 'the cmd of WindowsApps was started');
      assertRefusedInOneLine({ status: r.status, stdout: r.stdout, stderr: r.stderr }, /^cmd is an App Execution Alias of Windows, not a program: .*WindowsApps.cmd\.exe; put the program itself first in PATH$/);
    }
    // In a fixed entry outside the root: the line runs it, and the hand-back is recorded.
    const startedOutside = planter.plant(join(caseDir, 'tools'), 'probe-tool');
    const outside = done([join(caseDir, 'tools')]);
    assert.equal(existsSync(startedOutside), true, `the probe-tool of PATH was not started: ${outside.stdout}${outside.stderr}`);
    assert.equal(outside.status, 0, outside.stdout + outside.stderr);
    assert.equal(l.readJson('data/state.json').items[0].status, 'done');
  });

  await test('prog.mjs: done records a test output of 2 MiB, and says when the test command is new', () => {
    const command = `${JSON.stringify(process.execPath)} -e "process.stdout.write('x'.repeat(2 * 1024 * 1024))"`;
    const l = freshLedger('big-output', { testCommand: command });
    for (const args of [['add', 'T1', 'Task one'], ['add', 'T2', 'Task two'], ['claim', 'T1', '--lane', 'main'], ['claim', 'T2', '--lane', 'main']]) assert.equal(l.run(...args).status, 0);
    writeFileSync(join(l.workDir, 'out.txt'), 'x\n');
    const d1 = l.run('done', 'T1', '--artifact', 'out.txt', '--left', 'none');
    assert.equal(d1.status, 0, d1.stderr);
    assert.equal(readFileSync(join(l.ledgerDir, 'lanes', 'main', 'test-T1.log')).length, 2 * 1024 * 1024, 'the log of the test was cut');
    assert.ok(d1.stdout.includes(`done: runs test_command, new since the last hand-back: ${command}`), d1.stdout);
    const d2 = l.run('done', 'T2', '--artifact', 'out.txt', '--left', 'none');
    assert.equal(d2.status, 0, d2.stderr);
    assert.ok(!d2.stdout.includes('runs test_command'), `the same command was announced again: ${d2.stdout}`);
    const chk = l.run('check');
    assert.equal(chk.stdout.trim().split('\n').pop(), 'check: sound and true', chk.stdout);
  });

  await test('prog.mjs: LEDGER.md keeps one row per item whatever a title holds, and next --lite stays under 2,048 bytes', () => {
    const l = freshLedger('long-lane');
    assert.equal(l.run('add', 'T0', 'a | b\nc').status, 0);
    assert.ok(readFileSync(join(l.ledgerDir, 'LEDGER.md'), 'utf8').includes('| T0 | a \\| b c | ready |'), 'a title broke its row of LEDGER.md');
    assert.equal(l.run('lane', 'L1', '--scope', '**').status, 0);
    // Fifteen ids of 120 characters held by one lane: listed whole, they alone would fill the print.
    for (let i = 1; i <= 15; i++) {
      const id = `T${i}-${'x'.repeat(120)}`;
      assert.equal(l.run('add', id, `Task ${i}`).status, 0);
      assert.equal(l.run('claim', id, '--lane', 'L1').status, 0);
    }
    const nx = l.run('next', '--lite', '--lane', 'L1');
    assert.equal(nx.status, 0, nx.stderr);
    assert.ok(Buffer.byteLength(nx.stdout) < 2048, `next --lite printed ${Buffer.byteLength(nx.stdout)} bytes`);
  });

  await test('prog.mjs: created is the calendar date of the place the runner runs in', () => {
    for (const [tz, offsetHours] of [['Etc/GMT-14', 14], ['Etc/GMT+12', -12]]) {
      const dir = join(work, `tz-${offsetHours}`);
      mkdirSync(dir, { recursive: true });
      const before = new Date(Date.now() + offsetHours * 3600000).toISOString().slice(0, 10);
      const r = runNode(PROG, ['init', 'tz', '--vcs', 'none'], { cwd: dir, env: { ...process.env, TZ: tz } });
      const after = new Date(Date.now() + offsetHours * 3600000).toISOString().slice(0, 10);
      assert.equal(r.status, 0, r.stderr);
      const created = JSON.parse(readFileSync(join(dir, '.ledger', 'tz', 'data', 'state.json'), 'utf8')).created;
      assert.ok(created === before || created === after, `${tz}: created ${created}, the local date is ${before}`);
    }
  });

  await test('prog.mjs: the stale lock taken over is the one judged stale, never a fresh lock put there since', async () => {
    const { takeOverStaleLock } = await import(pathToFileURL(PROG).href);
    assert.equal(typeof takeOverStaleLock, 'function', 'prog.mjs exports no takeOverStaleLock');
    const dir = join(work, 'lock-race');
    mkdirSync(dir, { recursive: true });
    const lock = join(dir, '.lock');
    const stale = JSON.stringify({ pid: 999999, nonce: 'aaaa', ts: 1000 }) + '\n';
    const fresh = JSON.stringify({ pid: process.pid, nonce: 'bbbb', ts: Date.now() }) + '\n';
    writeFileSync(lock, fresh);
    assert.equal(takeOverStaleLock(lock, stale), false, 'a fresh lock was taken over');
    assert.equal(readFileSync(lock, 'utf8'), fresh, 'the fresh lock was not put back');
    writeFileSync(lock, stale);
    assert.equal(takeOverStaleLock(lock, stale), true);
    assert.equal(existsSync(lock), false);
  });

  await test('prog.mjs: one order of bytes and one test of containment, against fixed vectors', async () => {
    const { cmpBytes, isInside } = await import(pathToFileURL(PROG).href);
    assert.equal(typeof cmpBytes, 'function', 'prog.mjs exports no cmpBytes');
    // U+FF21 is EF BC A1 in UTF-8 and U+1F600 is F0 9F 98 80: by bytes the first comes first, by UTF-16 units last.
    for (const [a, b, want] of [['Ａ', '\u{1F600}', -1], ['\u{1F600}', 'Ａ', 1], ['a', 'b', -1], ['é', 'é', 0], ['Z', 'a', -1], ['', 'a', -1]]) {
      assert.equal(cmpBytes(a, b), want, `cmpBytes(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
    }
    for (const [root, target, want] of [
      ['/r', '/r', true], ['/r', '/r/a', true], ['/r', '/r/a/b.md', true], ['/r', '/r/..b', true],
      ['/r', '/rb', false], ['/r', '/r-b/a', false], ['/r', '/', false], ['/r', '/x/r', false], ['/r/a', '/r', false],
    ]) {
      assert.equal(isInside(root, target), want, `isInside(${root}, ${target})`);
    }
  });

  await test('prog.mjs: selftest says 12 of 12 with Git, and 11 of 12 with exit 1 where Git is absent', () => {
    // The selftest starts some seventy runners: its limit is the one of a slow machine, not of one call.
    const full = runNode(PROG, ['selftest'], { cwd: work, timeoutMs: 300000 });
    assert.equal(full.status, 0, full.stdout + full.stderr);
    assert.equal(full.stdout.trim().split('\n').pop(), 'selftest: 12 of 12 held');
    // A PATH that holds the shell of the system and no Git, as on a machine without Git: the shell runs test_command,
    // Git cannot be found, and the runner starts Node by its own path. On Windows the folder of cmd.exe holds no git;
    // elsewhere a folder holds a link to sh alone.
    const shell = resolveProgram(process.platform === 'win32' ? 'cmd' : 'sh').path;
    assert.ok(shell, 'no shell of the system in PATH (sh, or cmd.exe on Windows): the runner of the ledger needs one for test_command');
    let noGitPath = dirname(shell);
    if (process.platform !== 'win32') {
      noGitPath = join(work, 'path-without-git');
      mkdirSync(noGitPath, { recursive: true });
      symlinkSync(shell, join(noGitPath, 'sh'));
    }
    assert.ok(!existsSync(join(noGitPath, process.platform === 'win32' ? 'git.exe' : 'git')), `${noGitPath} holds a git`);
    const bare = runNode(PROG, ['selftest'], { cwd: work, env: { ...process.env, PATH: noGitPath }, timeoutMs: 300000 });
    const out = bare.stdout.trim().split('\n');
    assert.ok(out.includes('ignored: not played, no git'), bare.stdout + bare.stderr);
    assert.equal(out.pop(), 'selftest: 11 of 12 held');
    assert.equal(bare.status, 1, 'a selftest with a case not played does not exit 0');
  });

  await test('render-decision-sheet.mjs: a destination it cannot write is refused in one line, exit 2', () => {
    const spec = join(work, 'spec.json');
    writeFileSync(spec, exampleSpec());
    const dest = join(work, 'no-such-folder', 'decision.html');
    const r = runNode(RENDERER, [spec, '--out', dest]);
    assert.equal(r.status, 2, r.stderr);
    assert.ok(r.stderr.startsWith(`out: cannot write ${dest}: `) && r.stderr.trim().split('\n').length === 1, r.stderr);
    assertNoStack(r);
  });

  await test('render-decision-sheet.mjs: --out - writes the whole page to a pipe that reads slowly', async () => {
    const spec = join(work, 'pipe.json');
    writeFileSync(spec, exampleSpec());
    const whole = runNode(RENDERER, [spec, '--out', join(work, 'pipe.html')]);
    assert.equal(whole.status, 0, whole.stderr);
    const size = readFileSync(join(work, 'pipe.html')).length;
    assert.ok(size > 65536, `the page is ${size} bytes, too small to fill a pipe`);
    // The pipe of the shell line `renderer --out - | (sleep 1; wc -c)`, with Node at both ends: the reader waits a second
    // before it reads, so the pipe fills and the renderer must wait for it, never end before its page is written.
    const renderer = spawn(process.execPath, [RENDERER, spec, '--out', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const slowReader = "setTimeout(() => { let n = 0; process.stdin.on('data', (c) => { n += c.length; }); process.stdin.on('end', () => process.stdout.write(String(n))); }, 1000);";
    const reader = spawn(process.execPath, ['-e', slowReader], { stdio: [renderer.stdout, 'pipe', 'pipe'] });
    // The reader holds the end of the pipe now; this process lets go of its own, as a shell does.
    renderer.stdout.destroy();
    let counted = '';
    reader.stdout.on('data', (chunk) => { counted += chunk; });
    const ends = Promise.all([renderer, reader].map((p) => new Promise((done) => p.on('close', (code) => done(code)))));
    const codes = await Promise.race([ends, new Promise((done) => setTimeout(() => done('alive'), 60000).unref())]);
    if (codes === 'alive') for (const p of [renderer, reader]) p.kill('SIGKILL');
    assert.deepEqual(codes, [0, 0], 'the renderer and the reader end with 0');
    assert.equal(Number(counted), size, `the pipe received ${counted} of ${size} bytes`);
  });

  await test('render-decision-sheet.mjs: the page holds no address to load, and the renderer reads its own export back', async () => {
    const spec = join(work, 'round.json');
    writeFileSync(spec, exampleSpec());
    const out = join(work, 'round.html');
    assert.equal(runNode(RENDERER, [spec, '--out', out]).status, 0);
    const html = readFileSync(out, 'utf8');
    assert.ok(!/https?:\/\//.test(html.replace(/<script type="application\/json"[\s\S]*?<\/script>/, '')), 'the page names an address');
    assert.equal([...html.matchAll(/<(?:link|img|script|iframe)\b[^>]*\s(?:src|href)=/g)].length, 0, 'the page loads a file');
    // The model the page runs is the one this module exports: an export built here is one the renderer takes.
    const { decisionModel } = await import(pathToFileURL(RENDERER).href);
    const model = decisionModel();
    const parsed = JSON.parse(exampleSpec());
    const sha = createHash('sha256').update(readFileSync(spec)).digest('hex');
    const state = model.createState(parsed, null);
    model.selectOption(state.answers.D1, 'b');
    model.updateComment(parsed.sections[0].cards[1], state.answers.D2, 'agreed --> see the note');
    const exported = model.buildExportMarkdown(parsed, sha, state, '2027-05-20');
    assert.ok(exported.includes('- D1: b (Lower to eight), override') && exported.includes('- D3: no answer'), exported);
    assert.equal(model.firstCardMissingComment(parsed, state), -1);
    model.selectNotThis(state.answers.D3);
    assert.equal(model.firstCardMissingComment(parsed, state), 2, 'an answer Not this waits for its comment');
    const stateFile = join(work, 'decisions.md');
    writeFileSync(stateFile, exported);
    const restored = join(work, 'restored.html');
    const back = runNode(RENDERER, [spec, '--state', stateFile, '--out', restored]);
    assert.equal(back.status, 0, back.stderr);
    const payload = JSON.parse(/<script type="application\/json" id="decision-data">([\s\S]*?)<\/script>/.exec(readFileSync(restored, 'utf8'))[1]);
    assert.deepEqual(payload.initial_state.answers.D1, { option: 'b', custom: false, comment: '' });
    assert.equal(payload.initial_state.answers.D2.comment, 'agreed --> see the note');
    // An export of another spec is refused.
    const other = join(work, 'other.json');
    writeFileSync(other, exampleSpec().replace('three open points', 'three points'));
    const refused = runNode(RENDERER, [other, '--state', stateFile, '--out', restored]);
    assert.equal(refused.status, 2, refused.stderr);
    assert.equal(refused.stderr.trim().split('\n').length, 1, refused.stderr);
    // An export whose answer names no option of its card is refused, not shown as an answer.
    writeFileSync(stateFile, exported.replace('"option":"b"', '"option":"zzz"'));
    assertRefusedInOneLine(runNode(RENDERER, [spec, '--state', stateFile, '--out', restored]), 'state: the answer to D1 names zzz, which is no option of the card');
  });

  await test('render-decision-sheet.mjs: a comment on several lines stays on one line of the export, and the data block holds no <', async () => {
    const { decisionModel, renderDecisionHtml } = await import(pathToFileURL(RENDERER).href);
    const model = decisionModel();
    const parsed = JSON.parse(exampleSpec());
    const state = model.createState(parsed, null);
    model.selectOption(state.answers.D1, 'b');
    model.updateComment(parsed.sections[0].cards[0], state.answers.D1, 'first line\n# not a heading\n- not an item');
    const exported = model.buildExportMarkdown(parsed, 'a'.repeat(64), state, '2027-05-20');
    assert.ok(!/^# not a heading/m.test(exported) && !/^- not an item/m.test(exported), exported);
    assert.ok(exported.includes('first line # not a heading - not an item'), exported);
    assert.ok(exported.includes('"comment":"first line\\n# not a heading\\n- not an item"'), 'the state block lost the exact words');
    parsed.sections[0].cards[2].mockup_html = '<!--<script>x</script>';
    const html = renderDecisionHtml(parsed, 'a'.repeat(64));
    const data = /<script type="application\/json" id="decision-data">([\s\S]*?)<\/script>/.exec(html)[1];
    assert.ok(!data.includes('<'), 'the data block holds a <');
    assert.equal(JSON.parse(data).spec.sections[0].cards[2].mockup_html, '<!--<script>x</script>');
  });

  await test('render-decision-sheet.mjs: --lang fr writes the words of the sheet in French, and an unknown language is refused', async () => {
    const spec = join(work, 'lang.json');
    writeFileSync(spec, exampleSpec());
    const out = join(work, 'lang-fr.html');
    const fr = runNode(RENDERER, [spec, '--lang', 'fr', '--out', out]);
    assert.equal(fr.status, 0, fr.stderr);
    const html = readFileSync(out, 'utf8');
    assert.ok(html.includes('<html lang="fr">'), 'the page does not say it is French');
    assert.equal(JSON.parse(/<script type="application\/json" id="decision-data">([\s\S]*?)<\/script>/.exec(html)[1]).lang, 'fr');
    assertRefusedInOneLine(runNode(RENDERER, [spec, '--lang', 'xx', '--out', out]), 'cli: --lang takes en or fr, not xx');
    // Every block of words has the keys of the English one: a key missing in French would print undefined.
    const { SHEET_WORDS } = await import(pathToFileURL(RENDERER).href);
    const shape = (o) => Object.keys(o).sort().map((k) => (o[k] && typeof o[k] === 'object' ? `${k}{${shape(o[k])}}` : `${k}:${typeof o[k]}`)).join(',');
    assert.equal(shape(SHEET_WORDS.fr), shape(SHEET_WORDS.en), 'the French words of the sheet lack keys of the English ones');
  });

  await test('the two sheets: the digest of the proposition sheet is SHA-256, and both build elements with one function', () => {
    const { sha256Hex } = runPropositionScript({ withDocument: false }).__BASE_PROPOSITION__;
    // The empty text, one block, the two lengths around the padding boundary, several blocks, and text outside ASCII.
    for (const text of ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000), 'Réservations: 12 €, œil, 日本語, 🙂']) {
      assert.equal(sha256Hex(text), createHash('sha256').update(text, 'utf8').digest('hex'), `sha256Hex of ${JSON.stringify(text.slice(0, 20))} (${text.length} characters)`);
    }
    const html = readFileSync(PROPOSITION, 'utf8');
    const sharedOf = (text, file) => {
      const m = /\/\/ shared:begin\n[\s\S]*?\/\/ shared:end\n/.exec(text);
      assert.ok(m, `${file}: no block between // shared:begin and // shared:end`);
      return m[0].replace(/^ +/gm, '');
    };
    assert.equal(sharedOf(readFileSync(RENDERER, 'utf8'), 'render-decision-sheet.mjs'), sharedOf(html, 'proposition.html'), 'the shared helpers of the two sheets differ: copy one block over the other');
    const elOf = (text, file) => {
      const m = /^ {2}function el\(tag, attrs, \.\.\.children\) \{\n[\s\S]*?\n {2}\}\n/m.exec(text);
      assert.ok(m, `${file}: no function el(tag, attrs, ...children)`);
      return m[0];
    };
    assert.equal(elOf(readFileSync(RENDERER, 'utf8'), 'render-decision-sheet.mjs'), elOf(html, 'proposition.html'), 'the two sheets build their elements differently: copy one `el` over the other');
  });

  await test('proposition.html: the page publishes nothing on window, recommends by name, and keeps the export on its lines', () => {
    assert.equal(runPropositionScript({ withDocument: true }).__BASE_PROPOSITION__, undefined, 'the page publishes window.__BASE_PROPOSITION__');
    const api = runPropositionScript({ withDocument: false }).__BASE_PROPOSITION__;
    assert.equal(api.I18N.fr.acceptAll, 'Accepter les recommandations');
    assert.equal(api.I18N.en.acceptAll, 'Accept the recommendations');
    const html = readFileSync(PROPOSITION, 'utf8');
    const raw = /<script type="application\/json" id="proposition">([\s\S]*?)<\/script>/.exec(html)[1];
    const proposal = api.validateProposal(raw).proposal;
    const state = api.createInitialState(proposal);
    state.answeredByText = 'Noa';
    state.answers[proposal.points[0].id].nuance = 'one\n# two\n- three';
    const exported = api.buildExportMarkdown(proposal, state, 'a'.repeat(64), '2026-11-21');
    assert.ok(!/^# two/m.test(exported) && !/^- three/m.test(exported), exported);
    assert.ok(exported.includes('one # two - three'), exported);
  });
  await test('guide pages: pages to data/guide.edits to pages is the identity, the head line of the root face put back, and data/guide.edits is the build of the page files', () => {
    const pages = readGuidePages(REPO_ROOT);
    assert.deepEqual(pages.map((p) => p.path), [...GUIDE_PAGE_PATHS]);
    const change = pages.map((p) => p.line).join('\n') + '\n';
    const copy = mkdtempSync(join(tmpdir(), 'base-pages-back-'));
    try {
      cpSync(join(REPO_ROOT, GUIDE_PAGES_DIR), join(copy, GUIDE_PAGES_DIR), { recursive: true });
      for (const { path, text } of decodeGuideChange(change, 'the build')) {
        // The installed root face has no `BASE:` line: it is a part, not a package (E322 otherwise).
        if (path === GUIDE_ROOT_PAGE) assert.ok(!text.split('\n').includes(GUIDE_HEAD_LINE), 'data/guide.edits installs the root face with its BASE: line');
        const back = path === GUIDE_ROOT_PAGE ? text.replace('\n', `\n${GUIDE_HEAD_LINE}\n`) : text;
        writeFileSync(join(copy, pageFile(path)), pageFileContent(back));
      }
      for (const path of GUIDE_PAGE_PATHS) {
        assert.ok(readFileSync(join(copy, pageFile(path))).equals(readFileSync(join(REPO_ROOT, pageFile(path)))), `${pageFile(path)} comes back with other bytes`);
      }
      assert.deepEqual(readGuidePages(copy), pages);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
    const built = readFileSync(join(REPO_ROOT, 'data/guide.edits'), 'utf8').split('\n').slice(0, GUIDE_PAGES).join('\n') + '\n';
    assert.equal(built, change, 'the first lines of data/guide.edits are not the build of the page files: run npm run build');
  });

  await test('the guide folder: check reads it alone as valid, its root face declares BASE 2.0, and a root face without that line is refused by the build', () => {
    const r = runNode(join(REPO_ROOT, 'src/cli.mjs'), ['-C', join(REPO_ROOT, GUIDE_PAGES_DIR), 'check', '--json']);
    assert.equal(r.status, 0, `check on ${GUIDE_PAGES_DIR} exits ${r.status}: ${r.stdout.slice(0, 600)}`);
    const result = JSON.parse(r.stdout).result;
    assert.deepEqual([result.errors, result.notices], [0, 0], `check on ${GUIDE_PAGES_DIR} finds ${JSON.stringify(result.findings)}`);
    assert.equal(installedRootText(`# Guide\n${GUIDE_HEAD_LINE}\n\nText.`, 'f'), '# Guide\n\nText.');
    assert.throws(() => installedRootText('# Guide\n\nText.', 'assets/guide/pages/AGENTS.md'), /^Error: assets\/guide\/pages\/AGENTS\.md does not hold the line BASE: 2\.0\. directly under its title/);
  });

  await test('speaking-and-consent: the page CONCEPTION names "speaking and consent" holds at most 1 KB', () => {
    const file = join(REPO_ROOT, pageFile('guide/speaking-and-consent/SKILL.md'));
    const bytes = readFileSync(file).length;
    assert.ok(bytes <= 1024, `${pageFile('guide/speaking-and-consent/SKILL.md')} holds ${bytes} bytes, more than 1024: shorten it (CONCEPTION 5, item 2)`);
  });

  await test('guide pages: a page holding a lone surrogate, a carriage return or an ending other than one line feed is refused, naming its file', () => {
    const copy = pagesCopy();
    const path = 'guide/verify/lock-down-for-end-users/SKILL.md';
    const file = join(copy, pageFile(path));
    const original = readFileSync(file);
    /** @param {string | Buffer} bytes @param {RegExp} re */
    const refused = (bytes, re) => {
      writeFileSync(file, bytes);
      assert.throws(() => readGuidePages(copy), re);
      assert.throws(() => readGuidePage(copy, path), re);
    };
    try {
      // U+D800 written as UTF-8 would write it: ED A0 80, which no UTF-8 decoder accepts.
      refused(Buffer.concat([Buffer.from('# Page\n\nA'), Buffer.from([0xed, 0xa0, 0x80]), Buffer.from('\n')]), /assets\/guide\/pages\/verify\/lock-down-for-end-users\/SKILL\.md is not valid UTF-8 \(a lone surrogate or a broken sequence\)/);
      refused('# Page\r\n\nText\r\n', /SKILL\.md: a carriage return at offset 6; a page ends its lines with a line feed alone: write the page again, then run npm run build/);
      refused('# Page\n\nText', /SKILL\.md does not end with a line feed/);
      refused('# Page\n\nText\n\n', /SKILL\.md ends with an empty line, which no line of data\/guide\.edits can carry/);
      refused('\n', /SKILL\.md ends with an empty line/);
      refused('# Page\u0007\n', /SKILL\.md holds the control character U\+0007 at offset 6, which program Annex C\.6 does not write: write the page again, then run npm run build/);
      writeFileSync(file, original);
      assert.equal(readGuidePages(copy).length, GUIDE_PAGES);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  await test('guide pages: a file that GUIDE_PAGE_PATHS does not name, or a listed page with no file, is refused', () => {
    const copy = pagesCopy();
    try {
      writeFileSync(join(copy, GUIDE_PAGES_DIR, 'verify', 'extra.md'), '# Extra\n');
      assert.throws(() => readGuidePages(copy), /^Error: assets\/guide\/pages\/verify\/extra\.md: no page of GUIDE_PAGE_PATHS and no release asset in scripts\/guide-change\.mjs; add its path to the list where Annex B prints it, or remove the file$/);
      rmSync(join(copy, GUIDE_PAGES_DIR, 'verify', 'extra.md'));
      rmSync(join(copy, pageFile('guide/work/AGENTS.md')));
      assert.throws(() => readGuidePages(copy), /^Error: assets\/guide\/pages\/work\/AGENTS\.md, the page guide\/work\/AGENTS\.md of GUIDE_PAGE_PATHS in scripts\/guide-change\.mjs, is missing/);
      assert.throws(() => pageFile('notguide/x.md'), /a page of the guide starts with guide\//);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  await test('guide-change: the reader of data/guide.edits refuses an empty line, a line not written as C.6 writes it, and a missing last line feed', () => {
    const a = guideLine('guide/a.md', 'A');
    const b = guideLine('guide/b.md', 'B');
    assert.deepEqual(decodeGuideChange(`${a}\n${b}\n`, 'f').map((l) => l.path), ['guide/a.md', 'guide/b.md']);
    assert.deepEqual(decodeGuideChange('', 'f'), []);
    assert.throws(() => decodeGuideChange(`${a}\n\n${b}\n`, 'data/guide.edits'), /^Error: data\/guide\.edits line 2 is empty; C\.6 writes no empty line: run npm run build$/);
    assert.throws(() => decodeGuideChange(`${a}\n\n`, 'data/guide.edits'), /line 2 is empty/);
    assert.throws(() => decodeGuideChange(`${a}`, 'data/guide.edits'), /does not end with a line feed/);
    assert.throws(() => decodeGuideChange('["write", "file", "guide/a.md", "A"]\n', 'f'), /^Error: f line 1 is not written as C\.6 says \(spaces or escapes\)$/);
    assert.throws(() => decodeGuideChange('["write","file","guide/a.md","\\u0041"]\n', 'f'), /not written as C\.6 says/);
    assert.throws(() => decodeGuideChange('["write","file","guide/a.md"]\n', 'f'), /is no \["write","file",<path>,<text>\]/);
    assert.throws(() => decodeGuideChange('{\n', 'f'), /^Error: f line 1 is not JSON$/);
  });

  await test('bundle: data/guide.edits is written whole from the page files; each refusal names its file and exits 1', () => {
    const copy = bundleCopy();
    const go = () => runNode(join(copy, 'scripts/bundle.mjs'));
    const change = join(copy, 'data/guide.edits');
    const expected = readFileSync(join(REPO_ROOT, 'data/guide.edits'));
    try {
      // A line a hand left in data/guide.edits, an empty line among its lines, or a missing file: the build writes it again.
      writeFileSync(change, Buffer.concat([expected, Buffer.from('\n["write","file","guide/hand.md","by hand"]\n')]));
      const r = go();
      assert.equal(r.status, 0, r.stderr);
      assert.ok(readFileSync(change).equals(expected), 'data/guide.edits is not the build of the page files');
      rmSync(change);
      assert.equal(go().status, 0);
      assert.ok(readFileSync(change).equals(expected), 'data/guide.edits is not written again');
      const lone = Buffer.concat([Buffer.from('# Page\n'), Buffer.from([0xed, 0xb0, 0x80]), Buffer.from('\n')]);
      const page = pageFile('guide/work/AGENTS.md');
      assert.equal(bundleRefusal(copy, page, lone), 'bundle: assets/guide/pages/work/AGENTS.md is not valid UTF-8 (a lone surrogate or a broken sequence): write it again as UTF-8\n');
      assert.match(bundleRefusal(copy, page, '# Work\r\n'), /^bundle: assets\/guide\/pages\/work\/AGENTS\.md: a carriage return at offset 6/);
      assert.equal(bundleRefusal(copy, 'assets/guide/pages/work/run-a-work-ledger/prog.mjs', null), 'bundle: Missing guide release asset: assets/guide/pages/work/run-a-work-ledger/prog.mjs\n');
      assert.equal(bundleRefusal(copy, 'assets/guide/pages/work/run-a-work-ledger/prog.mjs', '// a\u0001b\n'), 'bundle: assets/guide/pages/work/run-a-work-ledger/prog.mjs: the control character U+0001 at offset 4, which program Annex C.6 does not write\n');
      const dataModule = readFileSync(join(copy, 'src/core/data.mjs'), 'utf8');
      const twice = `${dataModule}\nconst again = /*__BASE_EMBEDDED_DATA__*/ null;\n`;
      assert.equal(bundleRefusal(copy, 'src/core/data.mjs', twice), 'bundle: src/core/data.mjs must hold the sentinel /*__BASE_EMBEDDED_DATA__*/ null exactly once\n');
      assert.equal(go().status, 0);
      assert.ok(readFileSync(change).equals(expected));
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  await test('extract-data: a page file that differs from Annex B is named, and a data/guide.edits that is not its build is refused before --from-data writes', () => {
    const copy = extractDataCopy();
    try {
      const go = (/** @type {string[]} */ ...args) => runNode(join(copy, 'scripts/extract-data.mjs'), args);
      const path = 'guide/work/say-that-nothing-fits/SKILL.md';
      const file = join(copy, pageFile(path));
      writeFileSync(file, readFileSync(file, 'utf8').replace(/\n$/, '\n\nOne more line.\n'));
      const check = go('--check');
      assert.equal(check.status, 1);
      assert.match(check.stderr, /DIFFERS assets\/guide\/pages\/work\/say-that-nothing-fits\/SKILL\.md: is not the page guide\/work\/say-that-nothing-fits\/SKILL\.md of Annex B, from line \d+ of the page/);
      assert.match(check.stderr, new RegExp(`DIFFERS data/guide\\.edits: line\\(s\\) ${GUIDE_PAGE_PATHS.indexOf(path) + 1} are not the build of the page files under assets/guide/pages/: run npm run build`));
      const program = readFileSync(join(copy, 'specs/program.md'));
      const refused = go('--from-data');
      assert.equal(refused.status, 1);
      assert.match(refused.stderr, /--from-data: refused/);
      assert.ok(readFileSync(join(copy, 'specs/program.md')).equals(program), 'specs/program.md was written');
      // The build of the page, then --from-data: Annex B and C.6 follow the file.
      const lines = readFileSync(join(copy, 'data/guide.edits'), 'utf8').split('\n');
      lines[GUIDE_PAGE_PATHS.indexOf(path)] = readGuidePage(copy, path).line;
      writeFileSync(join(copy, 'data/guide.edits'), lines.join('\n'));
      const w = go('--from-data');
      assert.equal(w.status, 0, w.stderr);
      assert.ok(readFileSync(join(copy, 'specs/program.md'), 'utf8').includes('\nOne more line.\n```\n'));
      assert.equal(go('--check').status, 0);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
  // The lane rules stand twice: as the template page, which the runner installed beside it copies, and in prog.mjs,
  // which a runner used alone copies. Both copies are the same text.
  await test('prog.mjs: init writes the lane rules of the template page, with the template beside the runner or without it', () => {
    const template = readFileSync(join(REPO_ROOT, pageFile('guide/work/run-a-work-ledger/templates/lane-rules.md')), 'utf8');
    for (const beside of [false, true]) {
      const dir = join(work, `lane-rules-${beside}`);
      mkdirSync(join(dir, 'templates'), { recursive: true });
      copyFileSync(PROG, join(dir, 'prog.mjs'));
      if (beside) writeFileSync(join(dir, 'templates', 'lane-rules.md'), template);
      const r = runNode(join(dir, 'prog.mjs'), ['--dir', join(dir, 'ledger'), 'init', 'P', '--vcs', 'none'], { cwd: dir });
      assert.equal(r.status, 0, r.stderr);
      const written = readFileSync(join(dir, 'ledger', 'lane-rules.md'), 'utf8');
      assert.equal(written, template, beside ? 'init did not copy the template beside it' : `DEFAULT_LANE_RULES of assets/guide/pages/work/run-a-work-ledger/prog.mjs is not ${pageFile('guide/work/run-a-work-ledger/templates/lane-rules.md')}: make the two the same text`);
    }
  });

  // The templates are reference copies of what the runner writes (the page of the ledger, step 4): a fixture ledger is
  // written by the runner and printed through each template, and the two must agree.
  await test('the ledger templates: init writes state.json and decisions.json as their templates show, and each page the runner renders holds the lines of its template', () => {
    const dir = join(work, 'templates-both');
    mkdirSync(dir, { recursive: true });
    const ledger = join(dir, 'ledger');
    const run = (/** @type {string[]} */ ...a) => assert.equal(runNode(PROG, [...a, '--dir', ledger], { cwd: dir }).status, 0, a.join(' '));
    const template = (/** @type {string} */ name) => readFileSync(join(REPO_ROOT, pageFile(`guide/work/run-a-work-ledger/templates/${name}`)), 'utf8');
    const read = (/** @type {string} */ rel) => readFileSync(join(ledger, rel), 'utf8');
    run('init', 'P');
    const created = JSON.parse(read('data/state.json')).created;
    assert.deepEqual(JSON.parse(read('data/state.json')), JSON.parse(fill(template('state.json'), { programme: 'P', date: created })), 'templates/state.json');
    assert.deepEqual(JSON.parse(read('data/decisions.json')), JSON.parse(fill(template('decisions.json'), { programme: 'P' })), 'templates/decisions.json');
    run('add', 'A1', 'Ready thing');
    run('add', 'A2', 'Held thing');
    run('claim', 'A2', '--lane', 'main');
    run('add', 'A3', 'Dropped');
    run('abandon', 'A3', '--reason', 'not needed');
    run('add', 'A4', 'Later thing', '--needs', 'A1');
    run('render');
    /** @type {{ seq: number, items: Record<string, any>[] }} */
    const state = JSON.parse(read('data/state.json'));
    const of = (/** @type {string} */ status) => state.items.filter((i) => i.status === status);
    const count = (/** @type {string} */ status) => of(status).length;
    const scalars = { programme: 'P', seq: state.seq, total: state.items.length, done: count('done'), ready: count('ready'), claimed: count('claimed'), blocked: count('blocked'), abandoned: count('abandoned') };
    const cell = (/** @type {unknown} */ v) => (Array.isArray(v) ? v.join(', ') : v ?? '');
    const lists = {
      ready_items: of('ready'),
      claimed_items: of('claimed').map((i) => ({ ...i, until: i.lease.until })),
      abandoned_items: of('abandoned').map((i) => ({ ...i, reason: i.abandon_reason })),
      items: state.items.map((i) => Object.fromEntries(['id', 'title', 'status', 'lane', 'needs', 'blocked_by', 'decisions', 'left'].map((k) => [k, cell(i[k])]))),
    };
    assert.ok(lists.ready_items.length && lists.claimed_items.length && lists.abandoned_items.length, 'the fixture has an item of each list');
    for (const page of ['brief.md', 'LEDGER.md', 'STATE.md', 'DECISIONS.md']) {
      const missing = missingInOrder(templateLines(template(page), scalars, lists), read(page));
      assert.equal(missing, null, `${page}, written by the runner, lacks the line "${missing}" of templates/${page}: make the template and the runner agree`);
    }
    /** @param {string} text */
    const keys = (text) => text.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('"') && l.includes('":')).map((l) => l.slice(1, l.indexOf('":')));
    const rows = JSON.parse(read('data/rows.json'));
    assert.deepEqual([...Object.keys(rows), ...Object.keys(rows.rows[0])], keys(template('rows.json')), 'data/rows.json and templates/rows.json name other members');
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}

finish();
