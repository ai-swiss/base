#!/usr/bin/env node
// Plays `base serve` in real MCP hosts, the Claude Code CLI and the Cursor CLI, and judges each run from what the host
// asked the server (a relay logs every message) and from the host's own record of the run. Outside test:core and CI:
// it needs both CLIs, their login and their network.
//
//   node scripts/real-hosts.mjs --log <dir> [--home <dir>] [--tree <dir>] [--program <file>]
//        [--host claude-code|cursor]... [--probe instructions|resources|prompts|output-schemas] [--config <file>]
//
// --log      the folder the run writes (created; one that already holds files is refused). It must lie outside every
//            git repository, as must the scratch copy of examples/mountain-hut the server serves, written below it.
// --home     the private home of `base serve` (HOME, XDG_CONFIG_HOME, XDG_CACHE_HOME, APPDATA, LOCALAPPDATA); default
//            <log>/home. The hosts themselves run with the account's own home and login.
// --tree     the tree whose program is played; default the tree of this script. --program names the program file
//            instead of <tree>/src/cli.mjs (a built dist/base.mjs, say).
// --probe    instructions (the default): one `find`, and the last sentence of `instructions` quoted; it fails when a
//            host refuses `initialize`, does not show the end of the instructions, or calls a tool of another server.
//            resources, prompts, output-schemas: one switch of `serve_additions`, given in the file of --config.
//
// Rule of the hosts: the server under test is the only one approved or called. Claude Code loads it alone
// (--strict-mcp-config); the Cursor CLI also loads the account's global servers, so the run records every server it
// lists and is void when a tool of another server is called. No global host configuration is written.
//
// Exit codes: 0 every host passes, 1 a host fails or the run is void, 2 the run could not start (the message names the
// command to install or log in).

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveProgram } from '../src/core/programs.mjs';
import { homeVariables } from './lib/private-home.mjs';
import { claudeCodeReady, runClaudeCode } from './real-hosts/claude-code.mjs';
import { cursorReady, instructionsInStore, runCursor } from './real-hosts/cursor.mjs';
import { judgeRun } from './real-hosts/judge.mjs';
import { PROBES } from './real-hosts/probes.mjs';
import { relay } from './real-hosts/relay.mjs';

const SELF = fileURLToPath(import.meta.url);
const QUICK_LIMIT_MS = 2 * 60 * 1000;
const HOSTS = ['claude-code', 'cursor'];
const USAGE = 'usage: node scripts/real-hosts.mjs --log <dir> [--home <dir>] [--tree <dir>] [--program <file>] [--host claude-code|cursor]... [--probe instructions|resources|prompts|output-schemas] [--config <file>]';

/** A run that cannot start: the sentence says why and what to do. */
class Stop extends Error {}

/** @typedef {{ log: string | null, home: string | null, tree: string, program: string | null, hosts: string[], probe: string, config: string | null }} Options */

/** @type {Record<string, (v: string) => string | undefined>} each option and the value it takes, undefined for a word that is none */
const OPTIONS = {
  '--log': resolve,
  '--home': resolve,
  '--tree': resolve,
  '--program': resolve,
  '--config': resolve,
  '--host': (v) => (HOSTS.includes(v) ? v : undefined),
  '--probe': (v) => (Object.hasOwn(PROBES, v) ? v : undefined),
};

/** @param {string[]} argv @returns {Options} */
function readOptions(argv) {
  /** @type {Record<string, any>} */
  const o = { log: null, home: null, tree: resolve(dirname(SELF), '..'), program: null, hosts: [], probe: 'instructions', config: null };
  for (let i = 0; i < argv.length; i += 2) {
    const [k, v] = [argv[i], argv[i + 1]];
    if (v === undefined) throw new Stop(`${k} needs a value; ${USAGE}`);
    const value = Object.hasOwn(OPTIONS, k) ? OPTIONS[k](v) : undefined;
    if (value === undefined) throw new Stop(`${k} ${v} is not an option of this runner; ${USAGE}`);
    if (k === '--host') o.hosts.push(value);
    else o[k.slice(2)] = value;
  }
  if (o.log === null) throw new Stop(`--log is required; ${USAGE}`);
  if (o.hosts.length === 0) o.hosts = [...HOSTS];
  return /** @type {Options} */ (o);
}

/**
 * A program the runner needs besides the hosts, by its absolute path, or a stop that names it.
 * @param {string} name
 */
function needed(name) {
  const at = resolveProgram(name).path;
  if (at === null) throw new Stop(`${name} is not on PATH; the runner needs it`);
  return at;
}

/**
 * The folder must lie outside every git repository: `base` never runs inside one it was not made for.
 * @param {string} dir
 */
function outsideGit(dir) {
  const r = spawnSync(needed('git'), ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', timeout: QUICK_LIMIT_MS });
  if (r.status === 0) throw new Stop(`${dir} lies inside the git repository ${r.stdout.trim()}: give a --log outside every repository`);
}

/** @param {Options} o */
function prepare(o) {
  const log = /** @type {string} */ (o.log);
  if (existsSync(log) && readdirSync(log).length > 0) throw new Stop(`${log} already holds files: give an empty or new --log folder`);
  mkdirSync(log, { recursive: true });
  outsideGit(log);
  const program = o.program ?? join(o.tree, 'src', 'cli.mjs');
  if (!existsSync(program)) throw new Stop(`no program at ${program}: give --tree <a tree of BASE> or --program <its dist/base.mjs>`);
  if (o.config !== null && !existsSync(o.config)) throw new Stop(`no configuration file at ${o.config}`);
  const home = o.home ?? join(log, 'home');
  for (const d of ['.config', '.cache', 'AppData', 'LocalAppData']) mkdirSync(join(home, d), { recursive: true });
  return { log, program, home };
}

/**
 * The scratch folder the server serves, a copy of examples/mountain-hut agreed as a person agrees it; for the prompts
 * it also holds the guide as its part `guide/`. Each write is a `change` and the `keep` of its witness.
 * @param {string} tree @param {string} at @param {(args: string[]) => any} base @param {boolean} withGuide
 */
function scratchFolder(tree, at, base, withGuide) {
  cpSync(join(tree, 'examples', 'mountain-hut'), at, { recursive: true });
  const write = (/** @type {string} */ what, /** @type {string[]} */ args) => {
    const shown = base(['-C', at, '--json', 'change', ...args]);
    const witness = shown.result?.witness;
    if (typeof witness !== 'string') throw new Stop(`${what} could not be previewed in ${at}: ${JSON.stringify(shown.refusal)}`);
    const kept = base(['-C', at, '--json', 'keep', witness, ...args]);
    if (kept.refusal !== null) throw new Stop(`${what} could not be written in ${at}: ${JSON.stringify(kept.refusal)}`);
  };
  if (withGuide) write('the guide', ['--edits', join(tree, 'data', 'guide.edits')]);
  write('the agreement', []);
}

/** @param {string[]} argv */
async function main(argv) {
  if (argv[0] === '--relay') {
    relay(argv[1], argv.slice(argv.indexOf('--') + 1));
    return;
  }
  const o = readOptions(argv);
  const { log, program, home } = prepare(o);
  const env = homeVariables(home);
  const base = (/** @type {string[]} */ args) => {
    const r = spawnSync(process.execPath, [program, ...args], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: QUICK_LIMIT_MS, maxBuffer: 1 << 28 });
    try {
      return JSON.parse(r.stdout || r.stderr);
    } catch {
      const why = r.error ? r.error.message : `exit ${r.status}`;
      throw new Stop(`base ${args.join(' ')} gave no JSON (${why}): ${(r.stderr || r.stdout).slice(0, 400)}`);
    }
  };
  const probe = PROBES[o.probe];
  const ready = Object.fromEntries(o.hosts.map((h) => [h, h === 'claude-code' ? claudeCodeReady() : cursorReady()]));
  const notReady = Object.values(ready).filter((r) => !r.ready);
  if (notReady.length > 0) throw new Stop(notReady.map((r) => r.why).join('\n'));
  const results = [];
  for (const host of o.hosts) {
    const out = join(log, host);
    const work = join(out, 'work');
    const hut = join(out, 'hut');
    mkdirSync(work, { recursive: true });
    scratchFolder(o.tree, hut, base, o.probe === 'prompts');
    outsideGit(hut);
    const relayLog = join(out, 'relay.jsonl');
    const serveArgs = [program, '-C', hut, ...(o.config ? ['--config', o.config] : []), 'serve'];
    const server = { command: process.execPath, args: [SELF, '--relay', relayLog, '--', process.execPath, ...serveArgs], env };
    const prompt = probe.prompt[host] ?? probe.prompt.any;
    const start = Date.now();
    const run = host === 'claude-code'
      ? runClaudeCode({ dir: work, out, server, prompt, allowed: probe.allowed })
      : runCursor({ dir: work, out, server, prompt, allowed: probe.allowed });
    const judged = judgeRun({ host, run, relayLog, since: host === 'cursor' ? /** @type {any} */ (run).start : start, probe, instructionsInStore });
    results.push({ host, version: /** @type {any} */ (ready[host]).version, prompt, ...judged });
  }
  writeReport(log, o, program, results);
  process.exitCode = results.every((r) => r.pass) ? 0 : 1;
}

/**
 * The report: one block per host, each check with its detail, and the same as JSON.
 * @param {string} log @param {Options} o @param {string} program @param {any[]} results
 */
function writeReport(log, o, program, results) {
  const up = spawnSync(needed('uptime'), [], { encoding: 'utf8', timeout: QUICK_LIMIT_MS }).stdout?.trim() ?? 'uptime unreadable';
  const config = o.config ? `, configuration ${o.config}` : '';
  const lines = [`real hosts: probe ${o.probe}, program ${program}${config}`, `uptime: ${up}`];
  const mark = (/** @type {any} */ c) => {
    if (c.ok) return 'ok  ';
    return c.info ? 'info' : 'FAIL';
  };
  for (const r of results) {
    lines.push('', `${r.host} ${r.version}: ${r.verdict}${r.pass ? '' : '  FAIL'}`);
    for (const c of r.checks) lines.push(`  ${mark(c)} ${c.name}: ${c.detail}`);
  }
  lines.push('', `files: ${log}`);
  writeFileSync(join(log, 'report.txt'), `${lines.join('\n')}\n`);
  writeFileSync(join(log, 'summary.json'), `${JSON.stringify({ probe: o.probe, program, config: o.config, uptime: up, results }, null, 2)}\n`);
  process.stdout.write(`${lines.join('\n')}\n`);
}

main(process.argv.slice(2)).catch((err) => {
  process.stderr.write(`real-hosts: ${err instanceof Stop ? err.message : err.stack}\n`);
  process.exitCode = 2;
});
