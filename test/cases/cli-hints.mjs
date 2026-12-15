#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["preview-then-write-edits"]},"title":{"en":"Hints that say why (`test/cases/cli-hints.mjs`): the hints of `R01 form`, the variants of the `next:` lines, and the help in the language of the call.","fr":"Indications qui disent pourquoi (`test/cases/cli-hints.mjs`): les indications de `R01 form`, les variantes des lignes `next:` et l'aide dans la langue de l'appel."}}
// The sentences that say why, where a refusal or an id alone would leave the caller to guess: the hints of R01 `form`
// whose argument is the value as given (program 2.4), the variants of the `next:` lines whose condition the program
// reads (Part 1, I.4.3), and the help in the language of the call (3.5). Each case reads the sentence through its key
// in data/messages-en.tsv, or the help through its data file, never its words.

import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { createSuite, git, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';

const { test, finish, skip } = createSuite({
  summary: 'CLI HINTS', source: new URL(import.meta.url), declares: /^await test\(/gm,
  allowedSkips: ['a socket is no form of --http on Windows (program 4.5)'],
});

useHermeticGit();
delete process.env.BASE_CONFIG;
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-v10e-hints-')));
const HUT = join(work, 'hut');
cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), HUT, { recursive: true });
const { createMessageCatalog, fillMessage } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'core', 'messages.mjs')).href);
const { headEntry } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'core', 'next.mjs')).href);
const { withNextLines } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'ops', 'next-lines.mjs')).href);
const catalog = createMessageCatalog('en');

/** The JSON form of a call of the program, with no configuration. @param {string[]} args @param {{ input?: string }} [opts] */
function json(args, opts = {}) {
  const r = runNode(CLI, ['--json', ...args], { timeoutMs: 60000, ...opts, env: { BASE_CONFIG: '' } });
  if (!r.stdout.startsWith('{')) throw new Error(`base --json ${args.join(' ')} printed no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  return JSON.parse(r.stdout);
}
/** The exit, the code, the cause and the argument of a refusal. */
const refusalOf = (/** @type {any} */ r) => [r.exit, r.refusal?.code, r.refusal?.cause, r.refusal?.argument];

await test('V10E-HINT-01: a file the server writes inside the state it serves is R01 `form` with the hint that names the cause', () => {
  /** @type {[string, string[]][]} */
  const calls = [['--export', []], ['--runs', ['--http', '8765']], ['--audit', ['--http', '8765']]];
  for (const [option, extra] of calls) {
    const inside = join(HUT, 'reception', 'out');
    const r = json(['-C', HUT, 'serve', ...extra, option, inside]);
    assert.deepEqual(refusalOf(r), [2, 'R01', 'form', inside], `serve ${option} inside the state: ${JSON.stringify(r.refusal)}`);
    assert.equal(r.result?.hint, catalog.get('hint serve inside state'), `serve ${option} inside the state gives no hint of its cause: ${JSON.stringify(r.result)}`);
  }
});

await test('V10E-HINT-02: a socket in a folder that other users can enter is R01 `form` with the hint that names the cause', () => {
  if (process.platform === 'win32') skip('a socket is no form of --http on Windows (program 4.5)');
  const open = join(work, 'open');
  mkdirSync(open);
  chmodSync(open, 0o755);
  const socket = join(open, 'base.sock');
  const r = json(['-C', HUT, 'serve', '--http', socket]);
  assert.deepEqual(refusalOf(r), [2, 'R01', 'form', socket], `serve --http <socket> in an open folder: ${JSON.stringify(r.refusal)}`);
  assert.equal(r.result?.hint, catalog.get('hint serve socket folder'), `the socket of an open folder gives no hint of its cause: ${JSON.stringify(r.result)}`);
});

/** The entry of an id among the `next:` lines of an answer. @param {any} r @param {string} id */
const entryOf = (r, id) => (r.next ?? []).find((/** @type {any} */ n) => n.id === id);
/** A copy of the hut in a repository with one commit, which this user has not met. */
function hutInGit() {
  const dir = join(mkdtempSync(join(work, 'git-')), 'hut');
  cpSync(HUT, dir, { recursive: true });
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-q', '-m', 'the hut']]) git(dir, ...args);
  return dir;
}

await test('V10E-NEXT-01: a first meeting where texts differ from what was agreed elsewhere says how many, in the line first-meeting', () => {
  const dir = hutInGit();
  appendFileSync(join(dir, 'reception', 'AGENTS.md'), '- Watch the zebra.\n');
  const r = json(['-C', dir, 'find', 'deposit']);
  const line = entryOf(r, 'first-meeting');
  assert.ok(line, `no next: line first-meeting: ${JSON.stringify(r.next)}`);
  assert.ok(line.text.includes(fillMessage(catalog.get('next first-meeting differ'), { n: '1' })), `the line first-meeting does not say that one text differs: ${line.text}`);
  const met = json(['-C', hutInGit(), 'find', 'deposit']);
  assert.equal(entryOf(met, 'first-meeting')?.text, fillMessage(catalog.get('next first-meeting'), { call: 'base change' }), 'a first meeting where nothing differs counts texts that differ');
});

await test('V10E-NEXT-02: under git, an agreed state that cannot be read gives the line not-agreed of its repair, which calls nothing', () => {
  const dir = hutInGit();
  // The branch names a commit the repository does not hold: HEAD cannot be read.
  writeFileSync(join(dir, '.git', 'refs', 'heads', 'main'), `${'0123456789abcdef'.repeat(3).slice(0, 40)}\n`);
  const r = json(['-C', dir, 'check']);
  const line = entryOf(r, 'not-agreed');
  assert.deepEqual([line?.text, line?.call], [catalog.get('next not-agreed git'), null], JSON.stringify(r.next));
});

await test('V10E-NEXT-03: a print whose text was given as a file outside .proposed/ says how a text waits across a break; one given on standard input does not', () => {
  const outside = join(work, 'reception.md');
  const text = `${readFileSync(join(HUT, 'reception', 'AGENTS.md'), 'utf8')}\n- Watch the zebra.\n`;
  writeFileSync(outside, text);
  const stdin = catalog.get('next change-print stdin');
  const fromFile = json(['-C', HUT, 'change', '--put', `reception/AGENTS.md=${outside}`]);
  assert.ok(entryOf(fromFile, 'change-print')?.text.includes(stdin), `the print of a text from a file says nothing of standard input: ${JSON.stringify(fromFile.next)}`);
  const fromStdin = json(['-C', HUT, 'change', '--put', 'reception/AGENTS.md'], { input: text });
  assert.ok(!entryOf(fromStdin, 'change-print')?.text.includes(stdin), `the print of a text that waits under .proposed/ says to give it on standard input: ${JSON.stringify(fromStdin.next)}`);
});

await test('V10E-NEXT-04: a text not yet agreed whose newest file another user wrote gives the line not-agreed with that owner, and still the call change', () => {
  const out = { result: {}, head: [headEntry('not-yet-agreed', ['1', 'notes.md', '2026-12-01T09:00:00Z', '1234'])], stateRead: { head: [], remarks: [], f: null, proposed: null } };
  const r = withNextLines('facts', { rootDir: HUT }, {}, out, catalog);
  const line = entryOf(r, 'not-agreed');
  assert.deepEqual([line?.text, line?.call], [fillMessage(catalog.get('next not-agreed owner'), { date: '2026-12-01', owner: '1234' }), ['change']], JSON.stringify(r.next));
});

await test('V10E-NEXT-05: a print of edit lines offers no undo of the disk, which only a print with no argument or --only names', () => {
  const dir = join(mkdtempSync(join(work, 'edits-')), 'hut');
  cpSync(HUT, dir, { recursive: true });
  const first = json(['-C', dir, 'change']);
  assert.equal(json(['-C', dir, 'keep', first.result.witness]).exit, 0);
  const r = json(['-C', dir, 'change', '--edits', '-'], { input: '["set","policy.md#deposit","title","Deposits"]\n' });
  const line = entryOf(r, 'change-print');
  assert.ok(line, `no next: line change-print: ${JSON.stringify(r.refusal ?? r.next)}`);
  const undo = fillMessage(catalog.get('next change-print undo'), { call: `base undo ${r.result.witness}` });
  assert.ok(!line.text.includes(undo), `the print of edit lines offers the undo of the disk: ${line.text}`);
});

await test('V10E-HELP-FR: base help prints the help of the language of the call, and help <name> its note there', () => {
  const run = (/** @type {string[]} */ args) => runNode(CLI, args, { timeoutMs: 60000, env: { BASE_CONFIG: '' } });
  const body = (/** @type {string} */ lang) => {
    const text = readFileSync(join(REPO_ROOT, 'data', `help.${lang}.txt`), 'utf8');
    return /^# source /.test(text) ? text.slice(text.indexOf('\n') + 1) : text;
  };
  for (const lang of ['en', 'fr']) {
    const r = run(['help', '--lang', lang]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, body(lang), `base help --lang ${lang} does not print data/help.${lang}.txt`);
  }
  const note = body('fr').split('\n').filter((l) => l.startsWith('change ')).join(' ');
  const r = JSON.parse(run(['--json', 'help', 'change', '--lang', 'fr']).stdout);
  assert.equal(r.result.note, note, 'base help change --lang fr does not give the note of the French help');
});

finish();
