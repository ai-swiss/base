#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["deterministic-delivery-walk","multi-way-composition","factual-lookup-honest-abstention"]},"title":{"en":"Operations sweep tests (`test/cases/operations.mjs`): `at`, the remarks of `check`, the words of `find`, `check --packages --behind`, the counts of played examples of finding and the history of `why`.","fr":"Tests du balayage des opérations (`test/cases/operations.mjs`): `at`, les remarques de `check`, les mots de `find`, `check --packages --behind`, les comptes des exemples de recherche joués et l'historique de `why`."}}
// Cases of the operations sweep: `at` (the probe, the walk of a use, several ways), the delivery remarks of `check`,
// the words of `find`, `check --packages --behind` with several repositories, the counts of `test --play` without a module
// `finding`, and the history command of `why`. Each case fails on the code before its fix, except those marked as
// pins, which hold a behaviour that a rewrite for speed or for one source of truth must keep.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { REPO_ROOT, createSuite, git, runNode, useHermeticGit } from '../lib/harness.mjs';
import { parseFacts } from '../../src/core/facts.mjs';
import { walkOfWay } from '../../src/ops/at/walk.mjs';
import { computeRemarks } from '../../src/ops/check/remarks.mjs';
import { searchFold } from '../../src/ops/find/fold.mjs';
import { requestWords } from '../../src/ops/find/request.mjs';
import { opCheckPackages } from '../../src/ops/check/packages.mjs';
import { LineEditor } from '../../src/ops/apply/editor.mjs';
import { writeWaiting } from '../../src/core/waiting.mjs';
import { shellWord } from '../../scripts/lib/shell.mjs';

const NO_POSIX_SHELL = 'the case runs a POSIX shell (a stand-in git, or the command as pasted), which Windows lacks';
const { test, finish, skip } = createSuite({
  summary: 'OPERATIONS',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
  allowedSkips: [NO_POSIX_SHELL],
});

useHermeticGit();
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');
const work = mkdtempSync(join(tmpdir(), 'base-sw-ops-'));
// No configuration of the machine reaches the program: each case that needs one writes its own.
const base = (/** @type {string[]} */ args, /** @type {{ env?: Record<string, string>, input?: string }} */ opts = {}) => runNode(CLI, args, { timeoutMs: 120000, ...opts, env: { BASE_CONFIG: '', ...(opts.env || {}) } });
const json = (args, opts) => {
  const r = base(['--json', ...args], opts);
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`\`base --json ${args.join(' ')}\` printed no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  }
};
const hutCopy = (name) => {
  const dir = join(work, name);
  cpSync(HUT, dir, { recursive: true });
  return dir;
};
const factsOf = (dir) => {
  const r = base(['-C', dir, 'facts']);
  assert.equal(r.status, 0, `\`base facts\` in ${dir} exited ${r.status}: ${r.stderr}`);
  return r.stdout;
};

await test('R0697: a `uses` line whose target is no object is reported by its line, never read as an object', () => {
  const text = factsOf(HUT);
  const line = '["uses","reception/group-booking","policy.md#deposit"]';
  assert.ok(text.includes(`${line}\n`), `the facts of examples/mountain-hut hold ${line}`);
  const file = join(work, 'use-of-nothing.facts');
  // The new target sorts where the old one stood, so the text keeps the byte order of a facts text and is read.
  writeFileSync(file, text.replace(line, '["uses","reception/group-booking","policy.md#nowhere"]'));
  // `at` on a way of working prints its texts, which a facts text does not hold: it is refused before any `uses`
  // line is read (R01 source).
  const r = base(['-C', HUT, 'at', 'reception/group-booking', '--state', `facts:${file}`]);
  assert.equal(r.status, 2, `R01 source: ${r.stdout}${r.stderr}`);
  assert.match(r.stderr, /^refused: R01 source: /m);
  // The walk, which reads the `uses` lines, names the line and never reads it as an object.
  const facts = parseFacts(readFileSync(file, 'utf8'));
  const way = facts.objects.get('reception/group-booking');
  assert.throws(() => walkOfWay(facts, way, () => null),
    /\["uses","reception\/group-booking","policy\.md#nowhere"\], which is no object of the facts/);
});

await test('R0692 (pin): a probe name that an `Ignore:` line hides is passed over, and the row still answers', () => {
  const dir = hutCopy('probe-ignored');
  const face = join(dir, 'AGENTS.md');
  const text = readFileSync(face, 'utf8');
  assert.ok(text.includes('BASE: 2.0. Views: pages-3.\n'), 'the root face of the hut has its BASE line');
  writeFileSync(face, text.replace('BASE: 2.0. Views: pages-3.\n', 'BASE: 2.0. Views: pages-3.\nIgnore: probe.md\n'));
  writeFileSync(join(dir, 'probe.md'), '# Notes\n\nA file that stage 0 takes out.\n');
  assert.equal(json(['-C', dir, 'check']).exit, 0, 'the hut with the Ignore line stays valid');
  const at = json(['-C', dir, 'at', 'policy.md#deposit[12]']);
  assert.equal(at.exit, 0, JSON.stringify(at));
  // The text of a row is the line that answers it (Part 1, I.5.3): line 15, whose cell `Deposit percent` is 30.
  const [row] = at.result.texts;
  assert.deepEqual([row.first, row.last, row.lines], [15, 15, 1], JSON.stringify(at.result.texts));
  assert.match(row.text, /^\|[^|]*\| 30 \|$/, JSON.stringify(row));
});

await test('R0694 (pin): `at` with several ways of working gives each delivered rule the reasons of its candidate lines', () => {
  const facts = parseFacts(factsOf(HUT));
  const ways = [...facts.objects.values()].filter((o) => o.kind === 'way').map((o) => o.address);
  assert.ok(ways.length >= 2, 'the hut has two ways of working or more');
  const at = json(['-C', HUT, 'at', ...ways]);
  assert.equal(at.exit, 0, JSON.stringify(at));
  // The reasons as the plain reading of the facts gives them: for each delivered pair, the first candidate line.
  const expected = new Map();
  for (const d of facts.delivered) {
    if (!ways.includes(d.way)) continue;
    if (!expected.has(d.rule)) expected.set(d.rule, new Set());
    const c = facts.candidates.find((x) => x.rule === d.rule && x.way === d.way);
    if (c) expected.get(d.rule).add(c.reason);
  }
  assert.ok(expected.size > 0, 'some rule is delivered to the ways of the hut');
  assert.deepEqual(
    at.result.delivered.map(({ rule, reason }) => [rule, reason]),
    [...expected.keys()].sort().map((rule) => [rule, [...expected.get(rule)].sort().join('; ')]),
  );
});

await test('R0703 (pin): the delivery remarks of `check` are those of every rule against every way of working', () => {
  const catalog = { get: (code) => code };
  let compared = 0;
  for (const dir of [HUT, join(REPO_ROOT, 'examples', 'dupont-quotes')]) {
    const facts = parseFacts(factsOf(dir));
    const ways = [...facts.objects.values()].filter((o) => o.kind === 'way');
    const rules = [...facts.objects.values()].filter((o) => o.kind === 'rule');
    const atOrBelow = (child, ancestor) => ancestor === '.' || child === ancestor || child.startsWith(`${ancestor}/`);
    const expected = [];
    for (const r of rules) {
      const to = new Set(facts.delivered.filter((d) => d.rule === r.address).map((d) => d.way));
      const readNotDelivered = ways.filter((w) => !to.has(w.address) && atOrBelow(w.part, r.part)).length;
      const fromBeside = ways.filter((w) => to.has(w.address) && !facts.chainOf(w.part).includes(r.part)).length;
      if (readNotDelivered > 0) expected.push(['read-not-delivered', r.address, readNotDelivered]);
      if (fromBeside > 0) expected.push(['delivered-from-beside', r.address, fromBeside]);
    }
    const got = computeRemarks(facts, catalog).filter(([kind]) => kind === 'read-not-delivered' || kind === 'delivered-from-beside');
    const key = (row) => JSON.stringify(row.slice(0, 3));
    assert.deepEqual(got.map(key).sort(), expected.map(key).sort(), dir);
    compared += expected.length;
  }
  assert.ok(compared > 0, 'the examples hold delivery remarks to compare');
});

await test('R0716, R0717: the digit group separators are written as escapes, and a number in groups is one word', () => {
  const source = readFileSync(join(REPO_ROOT, 'src', 'ops', 'find', 'fold.mjs'), 'utf8');
  for (const c of ['\u00A0', '\u202F', '\u2009']) {
    assert.ok(!source.includes(c), `src/ops/find/fold.mjs holds no literal U+${c.codePointAt(0).toString(16).toUpperCase()}`);
  }
  for (const sep of [' ', '\u00A0', '\u202F', '\u2009', "'", '\u2019']) {
    assert.deepEqual(requestWords([`1${sep}250`]).map((t) => t.label), ['1250'], `U+${sep.codePointAt(0).toString(16)} joins a digit group`);
  }
  assert.ok(searchFold().words('a fee of 1\u202F250 francs').includes('1250'));
});

await test('R0724: `check --packages --behind` asks its repositories together, so that one slow answer does not hold the others', async () => {
  if (process.platform === 'win32') skip(NO_POSIX_SHELL);
  const dir = join(work, 'behind');
  // The stand-in lies outside the root: a git found at or below the root is refused, never started (programs.mjs).
  const bin = join(dir, 'bin');
  const root = join(dir, 'root');
  mkdirSync(bin, { recursive: true });
  mkdirSync(root);
  const log = join(dir, 'git.log');
  writeFileSync(log, '');
  // A stand-in git: for `ls-remote` it notes when it starts and ends, takes two seconds, and answers one tag; the other
  // calls of a session (the listing of the configured hooks) find nothing. The repository is the last argument.
  const fake = join(bin, 'git');
  writeFileSync(fake, `#!/bin/sh\ncase " $* " in *" ls-remote "*) ;; *) exit 1 ;; esac\nfor a in "$@"; do repo="$a"; done\necho "start $repo" >> ${shellWord(log)}\nsleep 2\necho "end $repo" >> ${shellWord(log)}\nprintf '0000000000000000000000000000000000000000\\trefs/tags/v2\\n'\n`);
  chmodSync(fake, 0o755);
  const repos = ['https://forge.invalid/a.git', 'https://forge.invalid/b.git', 'https://forge.invalid/c.git'];
  const pkgs = ['pa', 'pb', 'pc'];
  // The facts that `check --packages` reads: three `mounts` edges, their pins, and the origin table of the root.
  const facts = {
    valid: true,
    edges: pkgs.map((p) => ({ from: '.', to: p, label: 'mounts' })),
    fieldsByAddr: new Map(pkgs.map((p) => [p, [{ token: 'Pin', value: `sha256:${p}` }]])),
    rowsByTable: new Map([['packages.md#origin', [
      { kind: 'header', cells: ['Path', 'Repository', 'Tag', 'Folder'] },
      ...pkgs.map((p, i) => ({ kind: 'row', cells: [p, repos[i], 'v1', '.'] })),
    ]]]),
  };
  const savedPath = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${savedPath}`;
  let answer;
  try {
    answer = await opCheckPackages({ facts, sourceKind: 'disk', rootDir: root }, { behind: true }, { time_limit: 30, behind_hosts: ['forge.invalid'] });
  } finally {
    process.env.PATH = savedPath;
  }
  assert.deepEqual(answer.result.packages.map((row) => [row[0], row[6], row[7]]), pkgs.map((p) => [p, 'v2', 'yes']));
  const events = readFileSync(log, 'utf8').trim().split('\n');
  assert.equal(events.length, 6, events.join('; '));
  const lastStart = events.findLastIndex((e) => e.startsWith('start '));
  const firstEnd = events.findIndex((e) => e.startsWith('end '));
  assert.ok(lastStart < firstEnd, `the three repositories are asked before any answers: ${events.join('; ')}`);
});

await test('R0731: without a module `finding`, a played example of finding counts once, so the four counts add up', () => {
  const dir = hutCopy('play-counts');
  const conv = join(work, 'conversation.mjs');
  // A module `conversation` that reads the request and opens nothing: every example lacks, except the one of `none`.
  writeFileSync(conv, "process.stdin.resume();\nprocess.stdin.on('end', () => process.stdout.write(JSON.stringify({ events: [] }) + '\\n'));\n");
  const cfg = join(work, 'play-config.json');
  writeFileSync(cfg, JSON.stringify({ modules: { conversation: [process.execPath, conv] } }));
  // Plays are the bench's, outside the program (program §2.15, The bench).
  const played = runNode(join(REPO_ROOT, 'scripts', 'bench.mjs'), ['--json', '-C', dir, '--config', cfg, '--play'], { timeoutMs: 120000, env: { BASE_CONFIG: '' } });
  const r = JSON.parse(played.stdout);
  assert.equal(r.exit, 0, JSON.stringify(r));
  const { finding_examples: n, hold, lack, finding_not_executed: left } = r.result;
  assert.ok(n > 0, 'the hut declares examples of finding');
  assert.equal(hold + lack, n, 'every example of finding was played');
  assert.equal(left, 0, 'none is left unexecuted: each was played');
  assert.equal(hold + lack + left, n);
});

await test('R0750: the history command of `why` keeps a path with a space as one word, and runs at the root', () => {
  if (process.platform === 'win32') skip(NO_POSIX_SHELL);
  const dir = join(work, 'why-space');
  mkdirSync(join(dir, 'front desk'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Test folder\nBASE: 2.0.\n\nA folder to test.\n\n## Ways of working\n\n### Take a booking\nUse when: a guest asks for a bed.\n\nAsk the dates.\n');
  writeFileSync(join(dir, 'front desk', 'AGENTS.md'), '# Front desk\n\nThe desk.\n\n## Rules\n\n### Greet every guest\n\nSay hello first.\n\n## Ways of working\n\n### Check in a guest\nUse when: a guest arrives.\n\nTake the name.\n');
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'start');
  const why = json(['-C', dir, 'why', 'front desk#greet-every-guest', 'front desk/check-in-a-guest']);
  assert.equal(why.exit, 0, JSON.stringify(why));
  const history = why.result.history;
  assert.equal(history, "git log -L 7,9:'front desk/AGENTS.md'");
  // The command as a person pastes it: one line given to a POSIX shell at the root.
  const shown = spawnSync('/bin/sh', ['-c', history], { cwd: dir, encoding: 'utf8', timeout: 30000 });
  assert.equal(shown.status, 0, `the command runs at the root: ${shown.stderr}`);
  assert.match(shown.stdout, /Greet every guest/);
});

await test('A38: a line the editor does not touch keeps its bytes and its ending, and a file with no final ending keeps none', () => {
  const files = new Map([['a.md', Buffer.from('# A\r\n\nOne.\r\nTwo.\nThree.')]]);
  const ed = new LineEditor(files);
  const now = () => files.get('a.md').toString('utf8');
  ed.setLineNow('a.md', 3, 'Deux.');
  assert.equal(now(), '# A\r\n\nOne.\r\nDeux.\nThree.');
  ed.spliceLines('a.md', 2, 0, ['Zero.']);
  assert.equal(now(), '# A\r\n\nZero.\r\nOne.\r\nDeux.\nThree.', 'a line written takes the ending of the line where it is written');
  ed.spliceLines('a.md', 6, 0, ['Four.']);
  assert.equal(now(), '# A\r\n\nZero.\r\nOne.\r\nDeux.\nThree.\nFour.', 'a line added after a last line with no ending gives it one and ends with none');
  ed.putLinesNow('a.md', ['# A', '', 'Zero.', 'Uno.', 'Deux.', 'Three.', 'Four.']);
  assert.equal(now(), '# A\r\n\nZero.\r\nUno.\r\nDeux.\nThree.\nFour.');
});

await test('A41: a link put where the temporary file of a waiting text would be is never written through', () => {
  const root = mkdtempSync(join(tmpdir(), 'base-waiting-'));
  const outside = join(mkdtempSync(join(tmpdir(), 'base-outside-')), 'victim.txt');
  writeFileSync(outside, 'untouched\n');
  mkdirSync(join(root, '.proposed'));
  symlinkSync(outside, join(root, '.proposed', `notes.md.txt.${process.pid}.tmp`));
  writeWaiting(root, 'notes.md.txt', Buffer.from('the text\n'));
  assert.equal(readFileSync(outside, 'utf8'), 'untouched\n', 'the waiting text was written through a link');
  assert.equal(readFileSync(join(root, '.proposed', 'notes.md.txt'), 'utf8'), 'the text\n');
});

await test('A41: a folder of .proposed that others may write holds no waiting text, and no temporary file is left', () => {
  if (process.platform === 'win32') return skip(NO_POSIX_SHELL);
  const root = mkdtempSync(join(tmpdir(), 'base-waiting-'));
  chmodSync(root, 0o755);
  mkdirSync(join(root, '.proposed'));
  chmodSync(join(root, '.proposed'), 0o777);
  writeWaiting(root, 'notes.md.txt', Buffer.from('the text\n'));
  assert.equal(existsSync(join(root, '.proposed', 'notes.md.txt')), false, 'a text waits in a folder anyone may write');
  assert.deepEqual(readdirSync(join(root, '.proposed')), []);
});

finish();
