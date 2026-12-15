#!/usr/bin/env node
// One play of the git binding on the git this process finds, run inside a container of the matrix (matrix.mjs)
// as a user who is not root: a lookup, a `change` and a `keep` under the git binding and an `undo`, in a repository
// where every program git could run (hooks, a planted `core.hooksPath`, hooks the configuration names, a filter, a text
// converter, a signing program) is planted and writes to a marker if it runs. A wrapper named git, first on PATH,
// logs each call of the program and what git wrote on its standard error. The table of calls is read from Part 1 of
// specs/program.md (I.3.5), so the play holds no copy of it.
//
//   node scripts/git-matrix/play.mjs <program> <repository copy>
//
// <program> is the built `dist/base.mjs`; <repository copy> holds `specs/program.md` and `examples/mountain-hut`. The
// play prints one JSON object: the version of git, each step with its verdict, the calls, and the probe of the
// options of a write. It exits 1 when a step fails, 2 when it cannot run.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { usePrivateHome } from '../lib/private-home.mjs';
import { shellWord } from '../lib/shell.mjs';

const [program, copy] = process.argv.slice(2);
if (!program || !copy) {
  process.stderr.write('usage: node scripts/git-matrix/play.mjs <dist/base.mjs> <repository copy> (scripts/git-matrix/play.mjs)\n');
  process.exit(2);
}

const RULE = '.#standard-evening-dinner-timing';
// No call of this script reads the home, configuration or cache folders of whoever runs it.
usePrivateHome();
const work = mkdtempSync(join(tmpdir(), 'base-git-play-'));
const home = join(work, 'home');
mkdirSync(home);
const realGit = which('git');
/** @type {Record<string, string | undefined>} */
const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C' };
for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];

/** The absolute path of a program on PATH. @param {string} name */
function which(name) {
  for (const d of (process.env.PATH ?? '').split(delimiter)) if (d && existsSync(join(d, name))) return join(d, name);
  throw new Error(`no ${name} on PATH (scripts/git-matrix/play.mjs)`);
}

/** The suite's own call of git, never through the wrapper. @param {string} cwd @param {string[]} args */
function git(cwd, ...args) {
  const r = spawnSync(realGit, args, { cwd, env, encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} exited ${r.status}: ${r.stderr.trim()}`);
  return r.stdout;
}

/** The first word of each call in the column «Git calls» of the table of I.3.5. */
function tableOfCalls() {
  const spec = readFileSync(join(copy, 'specs', 'program.md'), 'utf8');
  const at = spec.indexOf('| Operation | Git calls |');
  if (at < 0) throw new Error('specs/program.md has no table «| Operation | Git calls |» (I.3.5) (scripts/git-matrix/play.mjs)');
  const after = spec.slice(at).split('\n').slice(2);
  const end = after.findIndex((l) => !l.startsWith('|'));
  const subs = new Set();
  for (const row of after.slice(0, end < 0 ? after.length : end)) {
    const cell = row.split('|')[2] ?? '';
    for (const part of cell.split('`').filter((_, i) => i % 2 === 1)) {
      const m = /^([a-z][a-z-]*)/.exec(part);
      if (m) subs.add(m[1]);
    }
  }
  return subs;
}

/** A script that writes `tag`, and on Linux the call of git that started it, to `marker` when it runs, then passes its input on. @param {string} path @param {string} tag @param {string} marker */
function plant(path, tag, marker) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\necho ${shellWord(tag)} "$(tr '\\0' ' ' < /proc/$PPID/cmdline 2>/dev/null)" >> ${shellWord(marker)}\ncat\n`);
  chmodSync(path, 0o755);
}

const top = join(work, 'top');
const root = join(top, 'hut');
const marker = join(work, 'RAN');
const wrapDir = join(work, 'bin');
const callLog = join(work, 'calls.log');
const errLog = join(work, 'stderr.log');
mkdirSync(wrapDir);
// The wrapper keeps what git writes on its standard error, so a key git does not know shows if git says so.
const errTemplate = join(work, 'err.XXXXXX');
writeFileSync(join(wrapDir, 'git'), [
  '#!/bin/sh',
  `{ printf 'ARGS'; for a in "$@"; do printf '\\037%s' "$a"; done; printf '\\n'; } >> ${shellWord(callLog)}`,
  `e=$(mktemp ${shellWord(errTemplate)})`,
  `${shellWord(realGit)} "$@" 2>"$e"; s=$?`,
  'cat "$e" >&2',
  `if [ -s "$e" ]; then { printf 'CALL'; for a in "$@"; do printf ' %s' "$a"; done; printf '\\n'; cat "$e"; } >> ${shellWord(errLog)}; fi`,
  'rm -f "$e"',
  'exit $s',
  '',
].join('\n'));
chmodSync(join(wrapDir, 'git'), 0o755);
const programEnv = { ...env, PATH: `${wrapDir}${delimiter}${env.PATH}` };

/** A call of the program as a person makes it; its envelope. @param {string[]} args @param {string} [input] */
function base(args, input) {
  const r = spawnSync(process.execPath, [program, '--json', '-C', root, ...args], { env: programEnv, encoding: 'utf8', input, timeout: 300000 });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`base ${args.join(' ')} gave no envelope (exit ${r.status}): ${(r.stdout + r.stderr).slice(0, 600)}`);
  }
}

/** @type {Array<{ name: string, pass: boolean, seen?: unknown, failure?: string }>} */
const steps = [];
const ranSoFar = () => (existsSync(marker) ? readFileSync(marker, 'utf8') : '');
/**
 * One step: its verdict and, where it fails, the first line of the failure. A step during which a planted program
 * wrote to the marker fails with the programs named.
 * @param {string} name @param {() => unknown} fn
 */
function step(name, fn) {
  const before = ranSoFar().length;
  try {
    const seen = fn();
    const ran = ranSoFar().slice(before).trim();
    assert.equal(ran, '', `a planted program ran: ${ran.split('\n').join(', ')}`);
    steps.push({ name, pass: true, ...(seen === undefined ? {} : { seen }) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    steps.push({ name, pass: false, failure: msg.split('\n')[0] });
  }
}
const headIds = (/** @type {any} */ a) => (a.head ?? []).map((/** @type {any} */ h) => h.id);
const unreadable = (/** @type {any} */ a) => (a.head ?? []).find((/** @type {any} */ h) => h.id === 'agreed-state-unreadable')?.arguments ?? null;

const version = spawnSync(realGit, ['version'], { encoding: 'utf8', timeout: 15000 }).stdout.trim();

// The hut in a repository, one commit made by the suite before anything is planted.
git(work, 'config', '--global', 'user.name', 'BASE Matrix');
git(work, 'config', '--global', 'user.email', 'matrix@base.invalid');
git(work, 'init', '-q', '-b', 'main', top);
cpSync(join(copy, 'examples', 'mountain-hut'), root, { recursive: true });
git(top, 'add', '-A');
git(top, 'commit', '-q', '-m', 'the hut');
const HOOKS = ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit', 'reference-transaction', 'post-index-change'];
for (const h of HOOKS) plant(join(top, '.git', 'hooks', h), `RAN-BY-HOOK-${h}`, marker);
for (const h of HOOKS) plant(join(work, 'plants', 'hooks', h), `RAN-BY-HOOKSPATH-${h}`, marker);
plant(join(work, 'plants', 'filter'), 'RAN-BY-FILTER', marker);
plant(join(work, 'plants', 'gpg'), 'RAN-BY-GPG', marker);
writeFileSync(join(top, '.gitattributes'), 'hut/policy.md filter=planted diff=planted\n');
git(top, 'config', 'core.hooksPath', join(work, 'plants', 'hooks'));
git(top, 'config', 'filter.planted.clean', join(work, 'plants', 'filter'));
git(top, 'config', 'filter.planted.smudge', join(work, 'plants', 'filter'));
git(top, 'config', 'diff.planted.textconv', join(work, 'plants', 'filter'));
git(top, 'config', 'gpg.program', join(work, 'plants', 'gpg'));
git(top, 'config', 'hook.planted-ref.command', `echo RAN-BY-CONFIGURED-HOOK >> '${marker}'`);
git(top, 'config', 'hook.planted-ref.event', 'reference-transaction');
git(top, 'config', 'hook.planted-index.command', `echo RAN-BY-CONFIGURED-HOOK >> '${marker}'`);
git(top, 'config', 'hook.planted-index.event', 'post-index-change');

const reception = join(root, 'reception', 'AGENTS.md');
const agreedText = readFileSync(reception, 'utf8');

step('first meeting: change then keep', () => {
  const shown = base(['change']);
  assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
  assert.equal(unreadable(shown), null, `agreed state unreadable: ${unreadable(shown)}`);
  const kept = base(['keep', shown.result.witness]);
  assert.equal(kept.exit, 0, `keep: ${JSON.stringify(kept.refusal)}`);
  assert.equal(kept.result.outcome, 'kept');
  return { head: headIds(kept) };
});
step('lookup: find', () => {
  const a = base(['find', 'deposit']);
  assert.equal(a.exit, 0, JSON.stringify(a.refusal));
  assert.equal(unreadable(a), null, `agreed state unreadable: ${unreadable(a)}`);
  return { head: headIds(a) };
});
step('lookup: check', () => {
  const a = base(['check']);
  assert.equal(a.exit, 0, JSON.stringify(a.refusal));
  assert.equal(unreadable(a), null, `agreed state unreadable: ${unreadable(a)}`);
  return { head: headIds(a) };
});
step('lookup: why gives the history', () => {
  const a = base(['why', RULE]);
  assert.equal(a.exit, 0, JSON.stringify(a.refusal));
  assert.match(String(a.result.history), /^git log -L \d+,\d+:/);
  return { head: headIds(a) };
});
step('change then keep: one commit with its trailer, the hooks listed', () => {
  const before = git(top, 'rev-parse', 'HEAD').trim();
  writeFileSync(reception, `${agreedText}\nA line the matrix adds.\n`);
  const shown = base(['change']);
  assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
  assert.ok(shown.result.hooks.includes('pre-commit'), `hooks not listed: ${JSON.stringify(shown.result.hooks)}`);
  const kept = base(['keep', shown.result.witness]);
  assert.equal(kept.exit, 0, `keep: ${JSON.stringify(kept.refusal)}`);
  assert.equal(kept.result.outcome, 'kept');
  assert.equal(git(top, 'rev-parse', 'HEAD^').trim(), before, 'the keep made no commit on HEAD');
  assert.match(git(top, 'log', '-1', '--format=%B'), new RegExp(`\\nBase-Kept: ${shown.result.witness}\\n`));
  return { hooks: shown.result.hooks, head: headIds(kept) };
});
step('undo returns the agreed text', () => {
  const agreed = readFileSync(reception, 'utf8');
  writeFileSync(reception, `${agreed}\nA line the matrix undoes.\n`);
  const shown = base(['change', '--only', 'reception/AGENTS.md']);
  assert.equal(shown.exit, 0, JSON.stringify(shown.refusal));
  const back = base(['undo', shown.result.witness, '--only', 'reception/AGENTS.md']);
  assert.equal(back.exit, 0, `undo: ${JSON.stringify(back.refusal)}`);
  assert.equal(back.result.outcome, 'returned');
  assert.equal(readFileSync(reception, 'utf8'), agreed);
  return { head: headIds(back) };
});

const TABLE = tableOfCalls();
const calls = existsSync(callLog) ? readFileSync(callLog, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\u001f').slice(1)) : [];
/** The subcommand of a logged call after its `-C` and `-c` options, and the values of those `-c`. @param {string[]} args */
function shape(args) {
  let i = 0;
  const fixed = [];
  while (i < args.length && (args[i] === '-C' || args[i] === '-c')) {
    if (args[i] === '-c') fixed.push(args[i + 1]);
    i += 2;
  }
  return { sub: args[i], fixed };
}
const writeOptions = new Map();
step('the closed table: every call is a row of I.3.5 and carries the fixed options', () => {
  assert.ok(calls.length > 10, `only ${calls.length} calls were logged: the wrapper was not used`);
  for (const c of calls) {
    const { sub, fixed } = shape(c);
    if (sub === 'config' && c.includes('core.hooksPath') && !fixed.length) continue; // the one read without -c
    assert.ok(TABLE.has(sub), `a call outside the table: git ${c.join(' ')}`);
    assert.ok(fixed.some((f) => f.startsWith('core.hooksPath=')) && fixed.includes('core.fsmonitor=false'), `a call without the fixed options: git ${c.join(' ')}`);
    const own = fixed.filter((f) => /^core\.fsync/i.test(f));
    if (own.length) writeOptions.set(sub, own.join(' '));
  }
  return { calls: calls.length, subcommands: [...new Set(calls.map((c) => shape(c).sub))].sort() };
});

// What git does with the options of a write, outside the program: warns, errors, or says nothing.
const probeRepo = join(work, 'probe');
git(work, 'init', '-q', probeRepo);
const probe = (/** @type {string[]} */ opts) => {
  const r = spawnSync(realGit, ['-C', probeRepo, ...opts, 'hash-object', '-w', '--stdin'], { env, input: 'probe\n', encoding: 'utf8', timeout: 30000 });
  return { options: opts.filter((o) => o !== '-c'), status: r.status, stderr: r.stderr.trim() };
};

const out = {
  git: version,
  uid: process.getuid?.() ?? null,
  pass: steps.every((s) => s.pass),
  steps,
  writeOptions: Object.fromEntries(writeOptions),
  gitStderr: existsSync(errLog) ? readFileSync(errLog, 'utf8').split('\n').filter(Boolean).slice(0, 40) : [],
  probes: [
    probe(['-c', 'core.fsync=objects,reference', '-c', 'core.fsyncMethod=fsync']),
    probe(['-c', 'core.fsyncObjectFiles=true']),
  ],
};
process.stdout.write(`${JSON.stringify(out)}\n`);
process.exit(out.pass ? 0 : 1);
