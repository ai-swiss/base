// The one harness of the suites of test/: cases counted and timed, child processes tracked until they end, a free
// port chosen by the system, a server started with a bounded wait, the program run with a bounded wait, and a git
// that reads no configuration of the machine.
//
// Every wait has a limit and fails with a sentence that names what was awaited. A suite that runs fewer cases than
// its source declares fails, and so does one that ends before its summary (an error outside every case, a promise
// that never settles). A case is skipped only by `skip(reason)`, which is counted and printed, and only for a reason
// its suite lists.

import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { constants as osConstants, tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultInterpreters } from '../../src/core/config.mjs';
import { harnessRows } from '../../src/core/harnesses.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';
import { homeGuard, usePrivateHome } from '../../scripts/lib/private-home.mjs';
import { shellWord } from '../../scripts/lib/shell.mjs';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BASE_BIN = join(REPO_ROOT, 'dist', 'base.mjs');

// The program reads the environment marks of each harness (data/harnesses.tsv) to tell the harness of a session,
// which changes the print of `start` and the remarks of `check`. They are taken off this process, and so off every
// child, so that a suite answers the same in any harness and in none; a case that plays a harness sets its mark on its
// own call.
for (const row of harnessRows()) for (const mark of row.marks) delete process.env[mark];

// X236: Fix locale and timezone deterministically for every test suite; a hostile-locale check overrides explicitly.
process.env.TZ = 'UTC';
process.env.LANG = 'C.UTF-8';
process.env.LC_ALL = 'C.UTF-8';

/** Native canonical path (preserves OS casing on Windows, matching src/core/paths.mjs `resolveRealpath`). @param {string} p */
export const realPath = (p) => realpathSync.native(p);

/** Refuse startup when `dir` (default: OS tmpdir) lies inside a git repository so suites never escape into a repo (X236). */
export function assertTmpdirOutsideGit(dir = tmpdir()) {
  let cur;
  try { cur = realPath(dir); } catch { cur = resolve(dir); }
  for (;;) {
    if (existsSync(join(cur, '.git'))) {
      throw new Error(`X236: temporary directory ${dir} lies inside a git repository at ${cur}; point TMPDIR outside any git repository`);
    }
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
}
assertTmpdirOutsideGit();

/** Describe system git configuration isolation for test logs (X236). */
export function systemGitConfigInfo() {
  const sysPath = process.platform === 'win32' ? null : '/etc/gitconfig';
  return {
    nosystem: process.env.GIT_CONFIG_NOSYSTEM === '1',
    global: process.env.GIT_CONFIG_GLOBAL ?? null,
    systemConfigPresent: sysPath ? existsSync(sysPath) : false,
  };
}

// Every process that imports this harness, and every child that inherits its environment, runs the program under a
// home of its own (usePrivateHome of scripts/lib/private-home.mjs): the user record, the allowance file and the cache
// of the program are folders of this run, removed when it ends, never those of the person who runs the suite. A suite
// started by another shares the home of its parent, unless runChildSuite starts it under its guard.
usePrivateHome();

// ---------------------------------------------------------------------------------------------------------------
// Child processes. Every process a suite starts stays in this set until it has exited. None outlives the suite, even
// one stopped by a signal, and one still running when the suite ends fails it.

const tracked = new Set();
let reaperInstalled = false;

function installReaper() {
  if (reaperInstalled) return;
  reaperInstalled = true;
  const killLeft = () => { for (const child of tracked) child.kill('SIGKILL'); };
  process.once('exit', killLeft);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(signal, () => {
      killLeft();
      process.exit(128 + osConstants.signals[signal]);
    });
  }
}

export function track(child) {
  installReaper();
  tracked.add(child);
  child.once('exit', () => tracked.delete(child));
  return child;
}

export function trackedLeft() {
  return [...tracked].map((child) => child.spawnargs.slice(1).join(' '));
}

const hasEnded = (child) => child.exitCode !== null || child.signalCode !== null;

// SIGTERM ends the server (program §4.5, The end). It is awaited, and killed if it lives on `graceMs` after the
// signal, which is then a failure.
export async function endProcess(child, { graceMs = 10000 } = {}) {
  if (hasEnded(child)) return;
  const ended = new Promise((done) => child.once('exit', () => done(true)));
  const within = (ms) => Promise.race([ended, new Promise((done) => setTimeout(() => done(false), ms).unref())]);
  child.kill('SIGTERM');
  if (await within(graceMs)) return;
  child.kill('SIGKILL');
  await within(5000);
  throw new Error(`the process was still running ${graceMs / 1000} s after SIGTERM: ${child.spawnargs.slice(1).join(' ')}`);
}

// Resolves with the first match of `re` in what the child writes on stdout and stderr together. Rejects when the
// child ends first or when `timeoutMs` passes; both name `what` and quote the output.
export function waitForOutput(child, re, { timeoutMs = 20000, what = 'its line' } = {}) {
  return new Promise((done, fail) => {
    let out = '';
    const finish = (fn, value) => {
      clearTimeout(timer);
      child.stdout?.off('data', onData);
      child.stderr?.off('data', onData);
      child.off('exit', onExit);
      fn(value);
    };
    const onData = (d) => {
      out += d.toString('utf8');
      const m = re.exec(out);
      if (m) finish(done, { match: m, output: out });
    };
    const onExit = (code, signal) => {
      const err = new Error(`the process ended (${signal || code}) before printing ${what}: ${out.trim() || '(no output)'}`);
      err.output = out;
      finish(fail, err);
    };
    const timer = setTimeout(() => {
      finish(fail, new Error(`no ${what} within ${timeoutMs / 1000} s: ${out.trim() || '(no output)'}`));
    }, timeoutMs);
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.once('exit', onExit);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Ports and servers.

// A port the system has just handed out. The program refuses `--http 0` (program 4.5: 1024 to 65535), so the port is
// asked of the system and closed again; another process can take it in between, which `startHttpServer` survives.
export function freePort() {
  return new Promise((done, fail) => {
    const s = net.createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => done(port));
    });
  });
}

const STUDIO_LINE = /studio: (http:\/\/127\.0\.0\.1:(\d+)\/#token=([A-Za-z0-9_-]+))/;

// Starts `base <args(port)>` as an HTTP server and resolves once it has printed its address. A port taken between
// `freePort` and the listen ends the server with R04 on `127.0.0.1:<port>`: another port is tried, three in all.
export async function startHttpServer(argsForPort, { env, cwd, timeoutMs = 20000, attempts = 3 } = {}) {
  let last = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const port = await freePort();
    const proc = track(spawn(process.execPath, [BASE_BIN, ...argsForPort(port)], {
      cwd,
      env: env ? { ...process.env, ...env } : process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    }));
    let output = '';
    const keep = (d) => { output += d.toString('utf8'); };
    proc.stdout.on('data', keep);
    proc.stderr.on('data', keep);
    try {
      const { match } = await waitForOutput(proc, STUDIO_LINE, { timeoutMs, what: 'the line "studio: http://127.0.0.1:<port>/#token=<token>"' });
      return {
        proc,
        port: Number(match[2]),
        url: match[1],
        token: match[3],
        origin: `http://127.0.0.1:${match[2]}`,
        output: () => output,
      };
    } catch (err) {
      await endProcess(proc).catch(() => {});
      const portTaken = /R04/.test(output) && output.includes(`127.0.0.1:${port}`);
      if (!portTaken) throw err;
      last = err;
    }
  }
  throw new Error(`no free port after ${attempts} attempts: ${last.message}`);
}

// ---------------------------------------------------------------------------------------------------------------
// The program and other commands, run to their end with a time limit.

// `noTerminal` starts the command detached, with no controlling terminal (POSIX) and no console (Windows), so that a
// case about a call with no terminal holds whatever the terminal of the suite, and never asks a person at it (Node
// reads `detached` in spawnSync as in spawn, though its types name it for spawn alone).
function runBounded(file, args, { cwd, input, env, timeoutMs = 60000, noTerminal = false } = {}) {
  const r = spawnSync(file, args, /** @type {import('node:child_process').SpawnSyncOptionsWithStringEncoding} */ ({
    cwd,
    input,
    detached: noTerminal,
    env: env ? { ...process.env, ...env } : process.env,
    encoding: 'utf8',
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    maxBuffer: 64 * 1024 * 1024,
  }));
  const shown = [file === process.execPath ? 'node' : file, ...args].join(' ');
  if (r.error && r.error.code === 'ETIMEDOUT') throw new Error(`\`${shown}\` did not end within ${timeoutMs / 1000} s`);
  if (r.error) throw new Error(`\`${shown}\` could not be started: ${r.error.message}`);
  return { status: r.status ?? 128 + (osConstants.signals[r.signal] || 0), stdout: r.stdout, stderr: r.stderr };
}

export function runBase(args, opts = {}) {
  return runBounded(process.execPath, [BASE_BIN, ...args], opts);
}

/**
 * Give a folder its first agreement, as a person does: `change` with no argument, then `keep` with its witness
 * (CONCEPTION 4.1.2, case 1). The configuration directory of the call is the private one of useHermeticGit, so the
 * user record of the run is written there. Where the folder has an agreed state already, the same two calls agree
 * what differs. Fails, naming the folder and the answer, when either call does not answer.
 * @param {string} dir
 */
export function giveAgreement(dir) {
  const shown = runBase(['--json', '-C', dir, 'change']);
  let w;
  try {
    w = JSON.parse(shown.stdout).result?.witness ?? null;
  } catch {
    throw new Error(`base change on ${dir} gave no JSON: exit ${shown.status}: ${shown.stdout}${shown.stderr}`);
  }
  if (w === null) return null;
  const kept = runBase(['--json', '-C', dir, 'keep', w]);
  const out = JSON.parse(kept.stdout);
  if (out.exit !== 0) throw new Error(`base keep ${w} on ${dir} did not keep the first agreement: ${JSON.stringify(out.refusal ?? out.result)}`);
  return w;
}

/**
 * The text form of an answer without its `next:` lines, which stand after the head lines and again at its end
 * (CONCEPTION 4.6): what a case reads when it holds the body of an answer, whatever comes next.
 * @param {string} text
 */
export const withoutNext = (text) => text.split('\n').filter((l) => !l.startsWith('next: ')).join('\n');

// The state lines of the agreed state that a call on a folder with no agreement, or one agreed elsewhere, prints
// first (CONCEPTION 4.6, item 1, line 3).
const AGREEMENT_LINE = /^(no agreed state yet|first meeting: |agreed state (unreadable|replaced elsewhere): )/;

/**
 * The text form of an answer without the state line of the agreed state that stands first, its plain sentence, and
 * its `next:` lines: the answer a case compares with a page, or whose first line it reads, on a copy with no
 * agreement.
 * @param {string} text
 */
export function answerOf(text) {
  const lines = withoutNext(text).split('\n');
  if (lines.length > 0 && AGREEMENT_LINE.test(lines[0])) {
    lines.shift();
    while (lines.length > 0 && lines[0].startsWith('  ')) lines.shift();
  }
  return lines.join('\n');
}

/**
 * A copy of a fixture folder with its first agreement (MIGRATION 4.3, lot V5b): no case reads an example in place,
 * where it would be read in the git binding of the repository, under a first meeting.
 * @param {string} folder the fixture @param {string} into an empty folder that receives the copy
 */
export function agreedCopy(folder, into) {
  cpSync(folder, into, { recursive: true });
  giveAgreement(into);
  return into;
}

export function runNode(script, args = [], opts = {}) {
  return runBounded(process.execPath, [script, ...args], opts);
}

// ---------------------------------------------------------------------------------------------------------------
// Git, hermetic. The configuration of the machine (signing, hooks, templates, a default branch) never reaches the
// suites, every commit has the same author and date, and a refused command fails where it was called.

export const GIT_ENV = Object.freeze({
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'BASE Test',
  GIT_AUTHOR_EMAIL: 'test@base.invalid',
  GIT_COMMITTER_NAME: 'BASE Test',
  GIT_COMMITTER_EMAIL: 'test@base.invalid',
  GIT_AUTHOR_DATE: '2027-05-20T09:00:00+02:00',
  GIT_COMMITTER_DATE: '2027-05-20T09:00:00+02:00',
  GIT_TERMINAL_PROMPT: '0',
});

// Sets GIT_ENV on this process, so that every child (the suites started from here, and the test's own `git`)
// inherits it. The program removes every GIT_* variable before it calls git: it reads the `.gitconfig` of the private
// home this harness gives every process that imports it (below), which holds the test identity and no signing. No key
// of the machine's own configuration reaches the program's git.
export function useHermeticGit() {
  Object.assign(process.env, GIT_ENV);
  usePrivateHome();
}

// Git as the program finds it, by its absolute path from PATH: a bare name would be looked up in the folder of the
// call first on Windows.
export const GIT_PROGRAM = resolveProgram('git').path ?? 'git';

export function git(cwd, ...args) {
  const r = runBounded(GIT_PROGRAM, args, { cwd, env: GIT_ENV, timeoutMs: 30000 });
  if (r.status !== 0) throw new Error(`\`git ${args.join(' ')}\` in ${cwd} exited ${r.status}: ${(r.stderr || r.stdout).trim()}`);
  // A repository a suite makes carries the test identity in its own configuration, so that a commit the program
  // makes there needs no key of any other scope. It runs no garbage collection of its own: git starts one in the
  // background after a commit by an estimate of its loose objects, and that run would race the suite's next calls.
  if (args[0] === 'init') {
    const takesValue = new Set(['-b', '--initial-branch', '--template', '--separate-git-dir', '--object-format', '--ref-format']);
    const at = args.slice(1).find((a, i, rest) => !a.startsWith('-') && !takesValue.has(rest[i - 1])) ?? '.';
    const repo = isAbsolute(at) ? at : join(cwd, at);
    for (const [k, v] of [['user.name', 'BASE Test'], ['user.email', 'test@base.invalid'], ['gc.auto', '0'], ['maintenance.auto', 'false']]) runBounded(GIT_PROGRAM, ['-C', repo, 'config', k, v], { cwd, env: GIT_ENV, timeoutMs: 30000 });
  }
  return r.stdout;
}

/**
 * A stand-in git in a folder of its own under `dir`, outside every root, to put first on PATH: each call that holds
 * `ls-remote` is written to its log and answered with the tag `v9`; every other call is the real git's. The log is
 * the proof of a connection asked for. A POSIX shell script: a case that uses it is skipped on Windows.
 * @param {string} dir @param {string} name
 * @returns {{ env: { PATH: string }, asked: () => string[] }}
 */
export function standInGit(dir, name) {
  const bin = join(dir, `${name}-bin`);
  mkdirSync(bin, { recursive: true });
  const log = join(dir, `${name}-git.log`);
  writeFileSync(log, '');
  writeFileSync(join(bin, 'git'), `#!/bin/sh\ncase " $* " in *" ls-remote "*) echo "$*" >> ${shellWord(log)}; printf '0000000000000000000000000000000000000000\\trefs/tags/v9\\n'; exit 0 ;; esac\nexec ${shellWord(GIT_PROGRAM)} "$@"\n`);
  chmodSync(join(bin, 'git'), 0o755);
  return { env: { PATH: `${bin}${delimiter}${process.env.PATH}` }, asked: () => readFileSync(log, 'utf8').split('\n').filter(Boolean) };
}

// Whether the permission bits of a file bind this process. They do not for root, who reads and writes anything, nor
// on Windows, where chmod sets the read-only flag at most: a case that makes a file unreadable then proves nothing and
// is skipped with this sentence.
export const PERMISSION_BITS_IGNORED = 'the permission bits of a file do not bind this process (root, or Windows)';
export function permissionBitsBind() {
  return process.platform !== 'win32' && !(typeof process.getuid === 'function' && process.getuid() === 0);
}

/** Probe whether a `chmod 0o500` directory actually blocks file creation for the current account (false for root/SYSTEM). */
export const DIR_CHMOD_NOT_ENFORCED = 'OS account bypasses chmod 0o500 directory permissions';
export function dirModeBlocksWrites(/** @type {string} */ dir) {
  const probe = join(dir, `.probe-${process.pid}`);
  try {
    writeFileSync(probe, '');
    try { unlinkSync(probe); } catch { /* ignore */ }
    return false;
  } catch {
    return true;
  }
}

/** Probe whether this OS delivers a POSIX signal (`SIGINT`/`SIGTERM`) to a child's JS handler instead of terminating it immediately. */
export const POSIX_SIGNAL_NOT_DELIVERED = 'OS terminates child on POSIX signal without running JS signal handler';
/** @param {'SIGINT' | 'SIGTERM'} sig @returns {Promise<boolean>} */
export async function childHandlesPosixSignal(sig) {
  const child = spawn(process.execPath, ['-e', `process.on(${JSON.stringify(sig)}, () => { process.stdout.write('OK'); process.exit(0); }); process.stdout.write('R'); setTimeout(() => {}, 5000);`], { stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '';
  return new Promise((done) => {
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } done(false); }, 4000);
    child.stdout.on('data', (d) => {
      out += String(d);
      if (out === 'R') child.kill(sig);
    });
    child.once('exit', () => { clearTimeout(timer); done(out.includes('OK')); });
  });
}

/** Probe once whether `chmod 0o500` on a scratch directory actually blocks writes for the current process account. */
/** @type {boolean | undefined} */
let chmodBindsCached;
export function chmodPermissionBitsBind() {
  if (chmodBindsCached === undefined) {
    const d = mkdtempSync(join(tmpdir(), 'base-chmod-probe-'));
    try {
      chmodSync(d, 0o500);
      chmodBindsCached = dirModeBlocksWrites(d);
    } finally {
      try { chmodSync(d, 0o700); } catch { /* ignore */ }
      rmSync(d, { recursive: true, force: true });
    }
  }
  return chmodBindsCached;
}

/** Probe whether the runtime/emulator (e.g. OrbStack Rosetta) injects `UV_USE_IO_URING` even into a scrubbed `{ env: {} }` child. */
export const RUNTIME_INJECTS_IO_URING = 'runtime injects UV_USE_IO_URING into scrubbed child processes';
export const RUNTIME_INJECTS_ENV = 'runtime injects OS environment variables into scrubbed child processes';
/** @type {string[] | undefined} */
let extraEnvCached;
export function runtimeExtraEnv() {
  if (extraEnvCached === undefined) {
    const r = spawnSync(process.execPath, ['-e', 'process.stdout.write(Object.keys(process.env).filter((k) => k !== "__CF_USER_TEXT_ENCODING").sort().join(" "))'], { env: {}, encoding: 'utf8', timeout: 10000 });
    extraEnvCached = r.status === 0 && r.stdout.trim() ? r.stdout.trim().split(' ') : [];
  }
  return extraEnvCached;
}
export function runtimeInjectsIoUring() {
  return runtimeExtraEnv().includes('UV_USE_IO_URING');
}

// The steps of the workflows run on the Ubuntu runner under bash, which Windows does not have: a case that plays one
// is skipped there with this sentence.
export const STEPS_ON_UBUNTU = 'the steps of the workflows run under bash on the Ubuntu runner, not on Windows';

// Python 3 as the program starts it for a `.py` tool (src/core/config.mjs): `python3`, and on Windows `py -3`, else
// `python`. `pythonCommand()` gives its words, the first an absolute path, or null where none answers as Python 3; a case
// that needs it is then skipped with PYTHON_ABSENT.
export const PYTHON_ABSENT = 'no Python 3 on this machine (python3; on Windows py -3, or python)';
/** @type {string[] | null | undefined} */
let pythonFound;
/** @returns {string[] | null} */
export function pythonCommand() {
  if (pythonFound === undefined) pythonFound = findPython();
  return pythonFound;
}

/** @returns {string[] | null} */
function findPython() {
  const [name, ...args] = defaultInterpreters()['.py'];
  const program = resolveProgram(name).path;
  if (program === null) return null;
  const r = spawnSync(program, [...args, '--version'], { encoding: 'utf8', timeout: 10000 });
  return r.status === 0 && /^Python 3\./.test(`${r.stdout}${r.stderr}`.trim()) ? [program, ...args] : null;
}

// A suite that needs commands of the machine says which ones are missing, all in one sentence, before any case runs.
export function requireCommands(commands) {
  const missing = commands.filter(({ cmd, args = ['--version'] }) => {
    const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 10000 });
    return r.error || r.status !== 0;
  });
  if (missing.length === 0) return;
  console.error(`FAIL  ${missing.map((m) => m.cmd).join(' and ')} ${missing.length === 1 ? 'is' : 'are'} needed by the suites and could not be run: install ${missing.map((m) => `${m.cmd} (${m.why})`).join(', ')}, then run the command again.`);
  process.exit(2);
}

// ---------------------------------------------------------------------------------------------------------------
// Cases.

const ms = (n) => `${String(n).padStart(6)} ms`;
// An error as a failure prints it: its whole message (up to 200 lines, so that the output of a child suite that failed
// is shown), then the first `frames` lines of where it was thrown.
const stackOf = (err, frames) => {
  const stack = String(err?.stack || err?.message || err);
  const at = stack.indexOf('\n    at ');
  const head = (at === -1 ? stack : stack.slice(0, at)).split('\n').slice(0, 200);
  const where = at === -1 ? [] : stack.slice(at + 1).split('\n').slice(0, frames);
  return '      ' + [...head, ...where].join('\n      ');
};

// The suite that runs in this process. An error or a rejection that no case catches is routed to it: one listener of
// each kind for the whole process, installed by the first createSuite.
let active = null;
let strayInstalled = false;

function installStrayHandlers() {
  if (strayInstalled) return;
  strayInstalled = true;
  const stray = (kind) => (err) => {
    process.exitCode = 1;
    if (active) active.stray(kind, err);
    else console.error(`FAIL  ${kind} outside every suite\n${stackOf(err, 8)}`);
  };
  process.on('uncaughtException', stray('an error no case caught'));
  process.on('unhandledRejection', stray('a promise rejected that no case awaited'));
  // A suite whose module ended before finish() (an error outside every case, a top-level await that never settles)
  // still prints its counts, and never exits 0.
  process.on('exit', (code) => {
    if (!active || active.finished) return;
    active.unfinished(code);
    if (!code) process.exitCode = 1;
  });
}

class Skip extends Error {}

// The two arguments every suite of named cases takes: `--only <id>,<id>` plays those cases and no other, and `--list`
// plays none and prints what the suite declares, as JSON (see createSuite). An id that names no case is refused by
// createSuite; any other argument ends the suite here with exit 2, so that a word meant as a filter is never ignored.
export function caseArgs(argv, file) {
  const out = { only: null, list: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--list' && !out.list) out.list = true;
    else if (argv[i] === '--only' && !out.only && argv[i + 1] && !argv[i + 1].startsWith('--')) out.only = new Set(argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    else {
      console.error(`${file}: ${argv[i] === '--only' ? '--only needs the ids of cases, separated by commas' : `the argument ${argv[i]} is not read here, or is given twice`}. Usage: node ${file} [--only <id>,<id>] [--list]`);
      process.exit(2);
    }
  }
  return out;
}

// A suite of cases. `declared` counts the cases its source file declares (a regular expression over the source), so
// that a case that never runs (an early exit, a condition, a typo in a filter) fails the suite; `declares: null` says
// that every case is generated. `select` holds the
// identifiers a filter keeps; the declared count is then the number of those identifiers, and an identifier that no
// case declares ends the suite with exit 2. `allowedSkips` lists the reasons for which a case may call
// `skip(reason)` (a string, equal to the reason, or a regular expression); a skip for any other reason fails the case.
// `generated` counts the cases a loop declares, which the expression over the source cannot see. Count them from their
// inputs (the files of a folder, say) before the loader that reads those inputs runs, so that a loader that throws
// leaves the run short of cases and fails it.
//
// A case is `test(name, fn, options)` or `test(name, options, fn)`, the second form putting the options beside the
// name. The options: `timeoutMs`; `axes`, the axes of the case in the index of checks (test/checks/axes.json says
// which axes there are and what each takes; scripts/build-checks.mjs judges them); `knownFailure`, the id of a finding
// that the case is known to fail by. A known failure that fails is counted apart and printed `KNOWN` with the finding,
// never as a pass; one that passes fails the suite, so that the mark is taken off the day the program keeps its word.
//
// With `list`, no case is played: `finish` prints one JSON object, `{ suite, cases: [{ id, name, line, axes,
// knownFailure }] }`, and exits 0 once every declared case was listed.
//
// A case that passes its time limit fails, and every process it started that is still running is killed. Its own
// code cannot be stopped and may still run: each failure after it says so. Synchronous work (a spawnSync, a loop)
// holds the timer back and is bounded only by its own limit, as runBase and runNode set one.
export function createSuite({ summary, source, declares, idOf = null, select = null, caseTimeoutMs = 300000, allowedSkips = /** @type {Array<string | RegExp>} */ ([]), generated = 0, list = false }) {
  installReaper();
  installStrayHandlers();
  const sourcePath = source instanceof URL ? fileURLToPath(source) : resolve(source);
  const text = readFileSync(sourcePath, 'utf8');
  const matches = declares ? [...text.matchAll(declares)] : [];
  const declaredIds = matches.map((m) => m[1] ?? m[0]);
  const lineOf = new Map(matches.map((m) => [m[1] ?? m[0], text.slice(0, m.index).split('\n').length]));
  if (select) {
    const unknown = [...select].filter((id) => !declaredIds.includes(id));
    if (unknown.length > 0) {
      console.error(`${relative(REPO_ROOT, sourcePath)}: ${unknown.join(', ')} ${unknown.length === 1 ? 'names' : 'name'} no case of this suite, which declares ${declaredIds.join(', ')}.`);
      process.exit(2);
    }
  }
  const declared = (select ? declaredIds.filter((id) => select.has(id)).length : declaredIds.length) + generated;
  const t0 = Date.now();
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let known = 0;
  let ran = 0;
  const listed = [];
  let current = null;
  let lastName = null;
  let timedOut = null;
  const allowed = (reason) => allowedSkips.some((a) => (a instanceof RegExp ? a.test(reason) : a === reason));
  const after = () => (timedOut ? `\n      (after the case "${timedOut}" timed out: its code may still run, and this failure may follow from it)` : '');

  const state = {
    finished: false,
    stray(kind, err) {
      failed++;
      console.error(`FAIL  ${current ?? `after ${lastName ?? 'no case'}`}: ${kind} (${err?.code ?? 'no code'})${after()}\n${stackOf(err, 8)}`);
    },
    unfinished(code) {
      failed++;
      console.error(`FAIL  ${sourcePath} ended (exit ${code}) after ${lastName ? `the case "${lastName}"` : 'no case'}, before its summary: an error outside every case, or a promise that never settled`);
      printSummary();
    },
  };
  active = state;

  function skip(reason) {
    if (current === null) throw new Error(`skip(${JSON.stringify(reason)}) is called outside every case of ${sourcePath}: a skip ends a case, so it is called inside one`);
    throw new Skip(String(reason));
  }

  async function test(name, second, third) {
    const [fn, options] = typeof second === 'function' ? [second, third] : [third, second];
    const { timeoutMs = caseTimeoutMs, axes = null, holds = null, knownFailure = null } = options ?? {};
    if (typeof fn !== 'function') throw new Error(`the case "${name}" of ${sourcePath} has no function to play`);
    const id = idOf ? idOf(name) : name;
    if (select && idOf && !select.has(id)) return null;
    ran++;
    if (list) {
      listed.push({ id, name, line: lineOf.get(id) ?? null, axes, holds, knownFailure });
      return null;
    }
    current = name;
    const start = Date.now();
    const before = new Set(tracked);
    let timer;
    try {
      await Promise.race([
        fn(),
        new Promise((_, fail) => {
          timer = setTimeout(() => {
            for (const child of tracked) if (!before.has(child)) child.kill('SIGKILL');
            timedOut = name;
            fail(new Error(`the case did not end within ${timeoutMs / 1000} s; the processes it started were killed`));
          }, timeoutMs);
          timer.unref();
        }),
      ]);
      if (knownFailure) {
        failed++;
        console.error(`FAIL  [${ms(Date.now() - start)}] ${name}\n      it holds now, while it is marked as the known failure ${knownFailure}: take the mark off this case (and close ${knownFailure})`);
        return false;
      }
      passed++;
      console.log(`PASS  [${ms(Date.now() - start)}] ${name}`);
      return true;
    } catch (err) {
      if (knownFailure && !(err instanceof Skip) && timedOut !== name) {
        known++;
        const first = String(err?.message ?? err).split('\n')[0];
        console.log(`KNOWN [${ms(Date.now() - start)}] ${name}: fails, as finding ${knownFailure} records: ${first}`);
        return null;
      }
      if (err instanceof Skip && allowed(err.message)) {
        skipped++;
        console.log(`SKIP  [${ms(Date.now() - start)}] ${name}: ${err.message}`);
        return null;
      }
      failed++;
      console.error(`FAIL  [${ms(Date.now() - start)}] ${name}${timedOut && timedOut !== name ? after() : ''}`);
      if (err instanceof Skip) console.error(`      skipped for a reason that allowedSkips of ${sourcePath} does not list: ${err.message}`);
      else console.error(stackOf(err, 12));
      return false;
    } finally {
      clearTimeout(timer);
      lastName = name;
      current = null;
    }
  }

  function printSummary() {
    console.log(`\n${summary}: ${passed} passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ''}${known ? `, ${known} known failures` : ''} (${ran} of ${declared} declared, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  }

  /** Wait for buffered stdout/stderr pipes to flush before exiting so large suites never drop their summary line on Linux pipes. @param {number} code */
  function exitFlushed(code) {
    process.exitCode = code;
    process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
  }

  // Prints the summary and exits: 0 when every declared case ran and passed, was skipped for a listed reason or failed
  // as its known failure, and no process was left running. With `list`, prints the cases instead.
  function finish() {
    if (list) {
      state.finished = true;
      if (ran !== declared) {
        console.error(`FAIL  ${declared} cases declared in ${sourcePath}, ${ran} listed`);
        return exitFlushed(1);
      }
      process.stdout.write(JSON.stringify({ suite: relative(REPO_ROOT, sourcePath).split(sep).join('/'), cases: listed }) + '\n');
      return exitFlushed(0);
    }
    const left = trackedLeft();
    if (left.length > 0) {
      failed++;
      console.error(`FAIL  every process a case started has ended\n      still running: ${left.join('\n      still running: ')}`);
    }
    if (ran !== declared) {
      failed++;
      console.error(`FAIL  ${declared} cases declared in ${sourcePath}, ${ran} ran`);
    }
    state.finished = true;
    printSummary();
    return exitFlushed(failed === 0 ? 0 : 1);
  }

  return { test, finish, skip, declared, declaredIds };
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Runs one suite as a child, with `args` after its path, to its end, under a time limit: `file` is a path below test/,
// or an absolute path. It passes when the child exits 0 and its summary line, `<summary>: <p> passed, 0 failed[, <s>
// skipped][, <k> known failures] (<r> of <d> declared`, says that every declared case ran and passed, was skipped or
// failed as known. The skipped cases and the known failures are printed again here. Returns the number of cases that
// passed, which `count`, when given, must equal. The child runs under homeGuard of scripts/lib/private-home.mjs: its
// home and its configuration and cache folders are a sentinel, as if they were the person's, and a suite that writes
// there fails with the paths, whatever its own verdict.
/**
 * @param {string} file
 * @param {{ summary: string, count?: number, timeoutMs?: number, env?: Record<string, string | undefined>, args?: string[] }} options
 * @returns {number}
 */
export function runChildSuite(file, { summary, count, timeoutMs = 600000, env, args = [] }) {
  const path = isAbsolute(file) ? file : join(REPO_ROOT, 'test', file);
  const shown = [isAbsolute(file) ? file : `test/${file}`, ...args].join(' ');
  const guard = homeGuard();
  const r = spawnSync(process.execPath, [path, ...args], {
    encoding: 'utf8',
    env: env ? { ...guard.env, ...env } : guard.env,
    maxBuffer: 64 * 1024 * 1024,
    timeout: timeoutMs,
    killSignal: 'SIGTERM',
  });
  guard.check(shown);
  const out = (r.stdout || '') + (r.stderr || '');
  if (r.error && r.error.code === 'ETIMEDOUT') throw new Error(`${shown} did not end within ${timeoutMs / 1000} s:\n${out.slice(-4000)}`);
  if (r.error) throw new Error(`${shown} could not be started: ${r.error.message}`);
  // Its failures first (a suite writes them on standard error), then the end of what it printed.
  if (r.status !== 0) throw new Error(`${shown} exited ${r.status ?? r.signal}:\n${(r.stderr || '').slice(-6000)}\n... the end of its standard output:\n${(r.stdout || '').slice(-1500)}`);
  const m = new RegExp(`^${escapeRegExp(summary)}: (\\d+) passed, (\\d+) failed(?:, (\\d+) skipped)?(?:, (\\d+) known failures)? \\((\\d+) of (\\d+) declared`, 'm').exec(r.stdout);
  if (!m) throw new Error(`${shown} does not print "${summary}: <n> passed, 0 failed (<n> of <n> declared, ...)", as createSuite of test/lib/harness.mjs prints it:\n${out.slice(-4000)}`);
  const [ok, ko, skipped, known, ran, declared] = [1, 2, 3, 4, 5, 6].map((i) => Number(m[i] ?? 0));
  if (ko !== 0 || ran !== declared || ok + skipped + known !== declared) throw new Error(`${shown}: ${ok} passed, ${ko} failed, ${skipped} skipped, ${known} known failures, ${ran} of ${declared} declared cases ran`);
  if (count !== undefined && ok !== count) throw new Error(`${shown}: ${ok} passed, ${count} expected`);
  for (const line of r.stdout.split('\n')) if (line.startsWith('SKIP ') || line.startsWith('KNOWN ')) console.log(`      ${shown}: ${line}`);
  return ok;
}

// ---------------------------------------------------------------------------------------------------------------
// The run clause in the suites (CONCEPTION 4.4). No tool runs without an agreed state and an allowance keyed by the
// real path of the root. A case that runs a tool gives its folder both the way a person would: an agreement of every
// file, then `base allow <tool>` printed and written with the digest it showed, in a file outside every root.


/**
 * Give a folder its agreement as a person gives it, `change` then `keep` with its witness (giveAgreement): the first
 * agreement of a folder never agreed, or the agreement of what differs from the state in force.
 * @param {string} dir
 */
export async function agreeFirst(dir) {
  agreeFolder(dir);
}

/** The same agreement, for a fixture builder that is no async function. @param {string} dir */
export function agreeFolder(dir) {
  giveAgreement(dir);
}

/**
 * Write the allowance line of one tool by `base allow`, printed then written with the digest it showed, in `file`
 * (default: a fresh file outside every root). Returns the file, for `--allowances`.
 * @param {string} dir @param {string} address @param {string | null} [file]
 */
export function allowTool(dir, address, file = null) {
  const target = file ?? join(mkdtempSync(join(tmpdir(), 'base-allow-')), 'allowances.jsonl');
  const shown = runBase(['-C', dir, '--json', 'allow', address, '--allowances', target]);
  if (shown.status !== 0) throw new Error(`allowTool: base allow ${address} exits ${shown.status}: ${shown.stdout}${shown.stderr}`);
  const digest = JSON.parse(shown.stdout).result.digest;
  const written = runBase(['-C', dir, 'allow', address, '--expect', digest, '--allowances', target]);
  if (written.status !== 0) throw new Error(`allowTool: base allow ${address} --expect exits ${written.status}: ${written.stdout}${written.stderr}`);
  return target;
}
