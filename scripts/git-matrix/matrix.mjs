#!/usr/bin/env node
// The matrix of git versions: the play of play.mjs (a lookup, change and keep under the git binding, an undo, with
// every program git could run planted, and the closed table of calls) in one container per version of git, the
// program being a built `dist/base.mjs`. The versions are those of the row `git tested` of data/platforms.tsv, or those
// named by --only. A version that a distribution image ships takes that image; any other is built from the source
// tarball of kernel.org, checked against its published SHA-256. Each container then runs the suites named by --suite
// (by default the suite of the git binding, test/cases/git-binding.mjs) from the sources of the copy.
//
//   node scripts/git-matrix/matrix.mjs --copy <repository copy> --work <folder> [--only <version>]... [--suite <file>]...
//     [--budget <seconds>]
//
// <repository copy> holds the built `dist/base.mjs`, `specs/program.md`, `examples/mountain-hut` and this folder; it is
// mounted read-only. <work> receives the build contexts, the tarballs and one log per version. Each container starts
// only under a one-minute load below 7 (the load rule of the plan); above it the version is refused and named. Each
// call of docker has its own time limit, and a call that reaches it fails its version; with --budget, no call runs past
// that many seconds from the start, and a version the budget stopped is unfinished, which decides nothing. A tarball
// that cannot be fetched, or whose SHA-256 is not the one listed, fails its version alone, and is deleted. The matrix
// stops itself, and the calls it started, when the process that started it ends, killed or not. The script
// exits 0 when every version passes, 1 when one fails, 2 when it cannot run, 3 when a version was refused for load or
// left unfinished and none failed.

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';

import { isStartedScript } from '../lib/entry.mjs';
import { usePrivateHome } from '../lib/private-home.mjs';

const HERE = 'scripts/git-matrix/matrix.mjs';
const USAGE = `node ${HERE} --copy <repository copy> --work <folder> [--only <version>]... [--suite <file>]... [--budget <seconds>]`;
const LOAD_LIMIT = 7;
const NODE_IMAGE = 'node:24-bookworm';
// The time limit of each call: a build from source, a run of the play or of a suite, a question to the engine.
const BUILD_MS = 600000;
const RUN_MS = 1800000;
const ASK_MS = 60000;
// The time limit of each fetch from kernel.org: the list of SHA-256, a tarball.
const SUMS_MS = 60000;
const TARBALL_MS = 300000;
// How often the matrix looks whether the process that started it is still there, and how long a stop may take.
const WATCH_MS = 500;
const STOP_MS = 20000;
const VERSION = /^\d+\.\d+\.\d+$/;
// The images whose distribution ships a version of git, with Node 24 in them.
/** @type {Record<string, { from: string, note: string, apt?: boolean }>} */
const SHIPPED = {
  '2.30.2': { from: 'node:24-bullseye', note: 'Debian 11, git of the distribution' },
  '2.34.1': { from: 'ubuntu:22.04', note: 'Ubuntu 22.04, git of the distribution (apt), Node copied from node:24-bookworm', apt: true },
  '2.39.5': { from: 'node:24-bookworm', note: 'Debian 12, git of the distribution' },
};
const TARBALLS = 'https://mirrors.edge.kernel.org/pub/software/scm/git';

/**
 * @typedef {{ status: number | null, stdout: string, stderr: string, stopped: 'limit' | 'budget' | null }} Call
 * @typedef {(args: string[], limitMs: number) => Call} Docker
 * @typedef {(url: string, to: string, limitMs: number) => Call} Curl
 * @typedef {{ docker: Docker, curl: Curl, load: () => number }} Under
 * @typedef {{ failure: string } | { unfinished: string }} Missed what kept a version from its image: a failure of it,
 *   or the budget, which leaves it unfinished
 * @typedef {{ pass: boolean, failure?: string, git?: string, steps?: Array<{ name: string, pass: boolean, failure?: string }> }} Result
 * @typedef {{ version: string, load: number | null, source: string | null, bases: Record<string, string>, image: string | null,
 *   result: Result | null, suites: Array<{ suite: string, exit: number | null, summary: string | null, failed: string[] }>,
 *   refused: string | null, unfinished: string | null }} VersionLog
 */

/** @param {string} msg @returns {never} */
function fail(msg) {
  process.stderr.write(`${msg} (${HERE})\n`);
  process.exit(2);
}

/** @param {string[]} argv */
function options(argv) {
  /** @type {{ copy: string | null, work: string | null, only: string[], suites: string[], budget: number | null }} */
  const o = { copy: null, work: null, only: [], suites: [], budget: null };
  for (let i = 0; i < argv.length; i++) {
    const [k, v] = [argv[i], argv[i + 1]];
    if (v === undefined) fail(`${k} needs a value; usage: ${USAGE}`);
    if (k === '--copy') o.copy = resolve(v);
    else if (k === '--work') o.work = resolve(v);
    else if (k === '--only') o.only.push(v);
    else if (k === '--suite') o.suites.push(v);
    else if (k === '--budget' && /^[1-9]\d*$/.test(v)) o.budget = Number(v);
    else fail(`the argument ${k} ${v} is not read here; usage: ${USAGE}`);
    i++;
  }
  if (!o.copy || !o.work) fail(`usage: ${USAGE}`);
  if (o.suites.length === 0) o.suites.push('test/cases/git-binding.mjs');
  return { copy: o.copy, work: o.work, only: o.only, suites: o.suites, budget: o.budget };
}

/** The versions to play: those named by --only, else those of the row `git tested` of data/platforms.tsv. @param {string} copy @param {string[]} only */
function versionsOf(copy, only) {
  let versions = only;
  if (versions.length === 0) {
    const [head, ...rows] = readFileSync(join(copy, 'data', 'platforms.tsv'), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
    const row = rows.find((r) => r[head.indexOf('kind')] === 'git' && r[head.indexOf('name')] === 'tested');
    if (!row) fail('data/platforms.tsv has no row git tested');
    versions = (row[head.indexOf('value')] ?? '').split(' ').filter(Boolean);
  }
  // A matrix of no version would pass having played nothing.
  if (versions.length === 0) fail('no version to play: the row git tested of data/platforms.tsv names none, and no --only names one');
  const odd = versions.filter((v) => !VERSION.test(v));
  if (odd.length > 0) fail(`${odd.join(', ')} is not a version of git of the form 2.39.5`);
  return versions;
}

/** Resolve a binary by absolute path from PATH. @param {string} name */
function binPath(name) {
  for (const dir of (process.env.PATH ?? '').split(':')) {
    if (dir && existsSync(join(dir, name))) return join(dir, name);
  }
  fail(`${name} is not on PATH`);
}

/**
 * The calls of docker and the fetches of curl under a budget: each call runs within its own limit, cut to what is left
 * of the budget. A call that reaches its own limit says `limit`, which fails the version it served; one the budget cut
 * says `budget`, which leaves the version unfinished. A tool that cannot be started stops the matrix: no version is to
 * blame.
 * @param {number | null} deadline the time, in ms since the epoch, after which no call runs; null for none
 * @returns {{ docker: Docker, curl: Curl }}
 */
function callsUnder(deadline) {
  /** @param {string} tool @param {string[]} args @param {number} limitMs @returns {Call} */
  const call = (tool, args, limitMs) => {
    const left = deadline === null ? limitMs : deadline - Date.now();
    const [ms, cut] = left < limitMs ? [Math.max(0, left), true] : [limitMs, false];
    if (ms === 0) return { status: null, stdout: '', stderr: '', stopped: 'budget' };
    const r = spawnSync(binPath(tool), args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: ms });
    if (r.error && /** @type {NodeJS.ErrnoException} */ (r.error).code === 'ETIMEDOUT') return { status: null, stdout: r.stdout ?? '', stderr: r.stderr ?? '', stopped: cut ? 'budget' : 'limit' };
    if (r.error) fail(`${tool} could not be started: ${r.error.message}`);
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, stopped: null };
  };
  return {
    docker: (args, limitMs) => call('docker', args, limitMs),
    curl: (url, to, limitMs) => call('curl', ['-fsSL', '-o', to, url], limitMs),
  };
}

/** The digest of an image as its registry names it, else its local id. @param {Docker} docker @param {string} image */
function digestOf(docker, image) {
  const r = docker(['image', 'inspect', '--format', '{{json .RepoDigests}} {{.Id}}', image], ASK_MS);
  if (r.status === 0) return r.stdout.trim();
  const why = r.stopped ? `no answer within ${ASK_MS / 1000} s` : r.stderr.trim();
  return `not found: ${why}`;
}

/**
 * A file of kernel.org fetched into `to`, unless a run on the same <work> left it there; null once it is there. curl
 * writes `<to>.part`, which is renamed `to` once the fetch ended well: a fetch that did not end well, or that was
 * killed with the matrix, leaves nothing under `to`, so that the next run on the same <work> fetches it again (and
 * writes over the part left).
 * @param {Curl} curl @param {string} url @param {string} to @param {number} limitMs @param {string} what
 * @returns {Missed | null}
 */
function fetched(curl, url, to, limitMs, what) {
  if (existsSync(to)) return null;
  const part = `${to}.part`;
  const r = curl(url, part, limitMs);
  if (r.status === 0 && r.stopped === null) {
    renameSync(part, to);
    return null;
  }
  rmSync(part, { force: true });
  if (r.stopped === 'budget') return { unfinished: `the budget of the matrix ran out during the fetch of ${what}` };
  return { failure: r.stopped === 'limit' ? `${what} was not fetched within ${limitMs / 1000} s` : `${what} could not be fetched: ${r.stderr.trim()}` };
}

/**
 * The tarball of a version, fetched once into <work> and checked against sha256sums.asc of kernel.org. A list that
 * names no SHA-256 for it, or a tarball whose SHA-256 is not the one listed (cut short, say), is deleted: it fails the
 * version, and the next run on the same <work> fetches it again.
 * @param {string} work @param {string} version @param {Curl} curl
 * @returns {{ name: string, file: string, sha256: string } | Missed}
 */
function tarball(work, version, curl) {
  const name = `git-${version}.tar.xz`;
  const file = join(work, 'tarballs', name);
  mkdirSync(join(work, 'tarballs'), { recursive: true });
  const sums = join(work, 'tarballs', 'sha256sums.asc');
  const noSums = fetched(curl, `${TARBALLS}/sha256sums.asc`, sums, SUMS_MS, 'the list of SHA-256 of kernel.org');
  if (noSums) return noSums;
  const line = readFileSync(sums, 'utf8').split('\n').find((l) => l.endsWith(`  ${name}`));
  if (!line) {
    rmSync(sums, { force: true });
    return { failure: `kernel.org lists no SHA-256 for ${name}` };
  }
  const noFile = fetched(curl, `${TARBALLS}/${name}`, file, TARBALL_MS, name);
  if (noFile) return noFile;
  const [want, got] = [line.split(' ')[0], createHash('sha256').update(readFileSync(file)).digest('hex')];
  if (got !== want) {
    rmSync(file, { force: true });
    return { failure: `${name} has SHA-256 ${got}, kernel.org lists ${want}; it was deleted` };
  }
  return { name, file, sha256: got };
}

/**
 * The build context and Dockerfile of a version and what the log says of its git, or what kept it from its tarball.
 * @param {string} work @param {string} version @param {Curl} curl
 * @returns {{ dir: string, source: string, bases: string[] } | Missed}
 */
function context(work, version, curl) {
  const dir = join(work, 'contexts', version);
  mkdirSync(dir, { recursive: true });
  const shipped = SHIPPED[version];
  let dockerfile;
  let source;
  if (shipped && shipped.apt) {
    dockerfile = [
      `FROM ${NODE_IMAGE} AS node`,
      `FROM ${shipped.from}`,
      'RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*',
      'COPY --from=node /usr/local/bin/node /usr/local/bin/node',
    ];
    source = shipped.note;
  } else if (shipped) {
    dockerfile = [`FROM ${shipped.from}`];
    source = shipped.note;
  } else {
    const t = tarball(work, version, curl);
    if (!('file' in t)) return t;
    writeFileSync(join(dir, t.name), readFileSync(t.file));
    dockerfile = [
      `FROM ${NODE_IMAGE}`,
      `COPY ${t.name} /tmp/`,
      `RUN cd /tmp && tar xf ${t.name} && cd git-${version} && make -j4 prefix=/opt/git NO_TCLTK=1 NO_GETTEXT=1 NO_PERL=1 NO_PYTHON=1 NO_CURL=1 NO_EXPAT=1 install >/dev/null && rm -rf /tmp/git-${version}*`,
      'ENV PATH=/opt/git/bin:$PATH',
    ];
    source = `built from ${t.name} of kernel.org (SHA-256 ${t.sha256}) in ${NODE_IMAGE}`;
  }
  dockerfile.push('RUN node --version && git --version', '');
  writeFileSync(join(dir, 'Dockerfile'), dockerfile.join('\n'));
  return { dir, source, bases: shipped ? [shipped.from, ...(shipped.apt ? [NODE_IMAGE] : [])] : [NODE_IMAGE] };
}

/**
 * The verdict of a play from what it printed and how it ended: it passes only when its last line is an object that
 * says pass, the git it ran is the version asked, exactly, and it ended with exit 0.
 * @param {{ status: number | null, stdout: string, stderr: string }} run @param {string} version @returns {Result}
 */
export function judgePlay(run, version) {
  let said;
  try {
    said = JSON.parse(run.stdout.trim().split('\n').pop() ?? '');
  } catch {
    said = null;
  }
  if (said === null || typeof said !== 'object' || Array.isArray(said)) return { pass: false, failure: `the play gave no answer (exit ${run.status}): ${(run.stdout + run.stderr).slice(0, 600)}` };
  const ran = typeof said.git === 'string' ? /^git version (\S+)/.exec(said.git)?.[1] : undefined;
  if (ran !== version) return { ...said, pass: false, failure: `the container runs ${typeof said.git === 'string' ? said.git : 'a git the play does not name'}, not git ${version}` };
  if (run.status !== 0 && said.pass === true) return { ...said, pass: false, failure: `the play said pass and ended with exit ${run.status}` };
  return { ...said, pass: said.pass === true && run.status === 0 };
}

/** The record of a version kept from its image: failed, or unfinished. @param {VersionLog} record @param {Missed} missed */
function missedIn(record, missed) {
  if ('unfinished' in missed) record.unfinished = missed.unfinished;
  else record.result = { pass: false, failure: missed.failure };
  return record;
}

/**
 * One version: its image built, the play run in it, then each suite; the record of the log.
 * @param {{ copy: string, work: string, suites: string[] }} o @param {string} version
 * @param {Under} under
 * @returns {VersionLog}
 */
export function play(o, version, under) {
  const tag = `base-git-matrix:${version}`;
  /** @type {VersionLog} */
  const record = { version, load: null, source: null, bases: {}, image: null, result: null, suites: [], refused: null, unfinished: null };
  const loaded = () => {
    record.load = under.load();
    if (record.load >= LOAD_LIMIT) record.refused = `one-minute load ${record.load.toFixed(2)} is not below ${LOAD_LIMIT}`;
    return record.refused !== null;
  };
  const stoppedBy = (/** @type {Call} */ r, /** @type {string} */ what) => {
    if (r.stopped === 'budget') record.unfinished = `the budget of the matrix ran out during ${what}`;
    return r.stopped === 'budget';
  };
  const ctx = context(o.work, version, under.curl);
  if (!('dir' in ctx)) return missedIn(record, ctx);
  record.source = ctx.source;
  for (const b of ctx.bases) record.bases[b] = digestOf(under.docker, b);
  if (loaded()) return record;
  const built = under.docker(['build', '-q', '-t', tag, ctx.dir], BUILD_MS);
  if (stoppedBy(built, 'the build of the image')) return record;
  if (built.status !== 0) {
    const why = built.stopped === 'limit' ? `it did not end within ${BUILD_MS / 60000} min` : built.stderr.trim().split('\n').slice(-3).join(' | ');
    record.result = { pass: false, failure: `the image did not build: ${why}` };
    return record;
  }
  record.image = digestOf(under.docker, tag);
  if (loaded()) return record;
  // --init: a stop of the call reaches node in the container, which as process 1 would ignore it.
  const inside = (/** @type {string[]} */ words) => under.docker(['run', '--rm', '--init', '--network', 'none', '--user', '1000:1000', '-e', 'HOME=/tmp', '-v', `${o.copy}:/work:ro`, tag, ...words], RUN_MS);
  const run = inside(['node', '/work/scripts/git-matrix/play.mjs', '/work/dist/base.mjs', '/work']);
  if (stoppedBy(run, 'the play')) return record;
  record.result = run.stopped === 'limit' ? { pass: false, failure: `the play did not end within ${RUN_MS / 60000} min` } : judgePlay(run, version);
  for (const suite of o.suites) {
    const r = inside(['node', `/work/${suite}`]);
    if (stoppedBy(r, suite)) return record;
    const lines = `${r.stdout}\n${r.stderr}`.split('\n');
    const summary = r.stopped === 'limit' ? `did not end within ${RUN_MS / 60000} min` : lines.filter((l) => / passed, \d+ failed/.test(l)).pop() ?? null;
    record.suites.push({ suite, exit: r.status, summary, failed: lines.filter((l) => l.startsWith('FAIL')).slice(0, 20) });
  }
  return record;
}

/** Whether a version was played to its end and failed. @param {VersionLog} r */
const failed = (r) => (r.result !== null && !r.result.pass) || r.suites.some((s) => s.exit !== 0);

/** The exit of the matrix: 1 when a version failed, else 3 when one was refused or unfinished, else 0. @param {VersionLog[]} records */
export function exitOf(records) {
  if (records.some(failed)) return 1;
  return records.some((r) => r.refused || r.unfinished) ? 3 : 0;
}

/** The line of the log of a version. @param {VersionLog} r */
function verdictLine(r) {
  if (r.refused) return `refused: ${r.refused}`;
  if (r.unfinished) return `unfinished: ${r.unfinished}`;
  if (r.result && !r.result.pass) {
    const failedSteps = (r.result.steps ?? []).filter((s) => !s.pass).map((s) => `${s.name}: ${s.failure}`).join('; ');
    return `FAIL: ${r.result.failure ?? failedSteps}`;
  }
  return 'pass';
}

/**
 * Stop this process and the calls it started when the process that started it ends, even killed with no word (its
 * children then go to another parent): a worker watches, since the main thread waits on one call at a time. Started
 * in a process group of its own (test/git-matrix.mjs), the whole group is stopped, the calls of docker with it.
 */
function stopWithParent() {
  const watch = `
    const { workerData: { parent, pid, everyMs, stopMs } } = require('node:worker_threads');
    const stop = (signal) => {
      try {
        process.kill(-pid, signal);
      } catch {
        process.kill(pid, signal);
      }
    };
    const timer = setInterval(() => {
      if (process.ppid === parent) return;
      clearInterval(timer);
      stop('SIGTERM');
      setTimeout(() => stop('SIGKILL'), stopMs);
    }, everyMs);
  `;
  new Worker(watch, { eval: true, workerData: { parent: process.ppid, pid: process.pid, everyMs: WATCH_MS, stopMs: STOP_MS } }).unref();
}

function main() {
  const started = Date.now();
  stopWithParent();
  // docker keeps its own configuration in the person's home (its context names the engine): the one given, as
  // test/checks.mjs gives it to this check alone, or the home this process started with, before the private home.
  process.env.DOCKER_CONFIG ??= join(homedir(), '.docker');
  usePrivateHome();
  const o = options(process.argv.slice(2));
  for (const f of ['dist/base.mjs', 'specs/program.md', 'examples/mountain-hut', 'scripts/git-matrix/play.mjs', 'scripts/lib/private-home.mjs']) {
    if (!existsSync(join(o.copy, f))) fail(`the repository copy ${o.copy} lacks ${f}`);
  }
  const versions = versionsOf(o.copy, o.only);
  if (process.platform === 'win32') fail('the matrix runs its containers from Linux or macOS');
  // A version built from its tarball needs curl: missing, the matrix cannot run, before any version is decided.
  if (versions.some((v) => !SHIPPED[v])) binPath('curl');
  /** @type {Under} */
  const under = { ...callsUnder(o.budget === null ? null : started + o.budget * 1000), load: () => loadavg()[0] };
  // An engine that does not answer would fail every build: the matrix cannot run here, which no version is to blame for.
  const engine = under.docker(['info', '--format', '{{.ServerVersion}}'], ASK_MS);
  if (engine.status !== 0) {
    const why = engine.stopped ? `no answer within ${ASK_MS / 1000} s` : (engine.stderr || engine.stdout).trim().split('\n').pop();
    fail(`no docker engine answers: ${why}`);
  }
  mkdirSync(o.work, { recursive: true });
  /** @type {VersionLog[]} */
  const records = [];
  for (const v of versions) {
    const r = play(o, v, under);
    records.push(r);
    writeFileSync(join(o.work, `${v}.json`), `${JSON.stringify(r, null, 1)}\n`);
    process.stdout.write(`git ${v}: play ${verdictLine(r)}\n`);
    for (const s of r.suites) {
      const failLines = s.failed.map((f) => `  ${f}\n`).join('');
      process.stdout.write(`git ${v}: ${s.suite} exit ${s.exit}: ${s.summary ?? 'no summary line'}\n${failLines}`);
    }
  }
  const by = (/** @type {(r: VersionLog) => boolean} */ keep) => records.filter(keep).map((r) => r.version).join(' ') || 'none';
  const passed = by((r) => !failed(r) && !r.refused && !r.unfinished);
  const undecided = by((r) => !failed(r) && Boolean(r.refused || r.unfinished));
  process.stdout.write(`git matrix: ${records.length} versions played; pass ${passed}; fail ${by(failed)}; undecided ${undecided}\n`);
  process.exit(exitOf(records));
}

if (isStartedScript(import.meta.url)) {
  try {
    main();
  } catch (err) {
    // A fault of the matrix itself decides nothing of a version.
    fail(`stopped on an error of its own: ${/** @type {Error} */ (err)?.stack ?? err}`);
  }
}
