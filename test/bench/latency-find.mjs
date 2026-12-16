#!/usr/bin/env node
// The latency of a whole `find` call, cold, from the command line, on the 1,260-way folder of the routing bench and on
// the tree of 1,998 ways, under the plain binding (the folder outside any repository) and under the git binding (the
// folder made its own repository, one commit). The figures are information for a calm machine: no pass rule. The run
// refuses to start, and stops between calls, when the load of the last minute is 7 or more, since a loaded machine
// measures its load.
//
//   node test/bench/latency-find.mjs <work dir> [--calls <n>] [--finder <name>]...
//
// With --finder, each call names that finder of data/finders.tsv (`find --finder <name>`), each finder in turn on the
// same query, folder and binding, so that a drift of the load falls on every finder alike; without it, the shipped one.
// It prints one JSON line per call (folder and binding, finder, query, milliseconds, load) and the median per folder,
// binding and finder.
// The work dir is created by the caller outside any repository and keeps the folders for a later run.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isStartedScript } from '../../scripts/lib/entry.mjs';
import { usePrivateHome } from '../../scripts/lib/private-home.mjs';
import { runProgramSync } from '../../src/core/programs.mjs';
import { writeN7Tree } from './n7-tree.mjs';
import { folderOf } from './replay-find.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = join(REPO, 'src', 'cli.mjs');
const LOAD_LIMIT = 7;
// The queries: two words of the titles of the folders, fixed, so that two runs time the same calls.
const QUERIES = ['group booking', 'invoice supplier', 'allergy kitchen', 'salaire entrée', 'Passwort Helpdesk', 'reservation dortoir'];
const GIT_ID = ['-c', 'user.name=BASE Bench', '-c', 'user.email=bench@base.invalid', '-c', 'commit.gpgsign=false'];

/** Stops when the machine is loaded. @param {string} when */
function holdLoad(when) {
  const load = loadavg()[0];
  if (load >= LOAD_LIMIT) {
    console.error(`the load of the last minute is ${load.toFixed(2)}, at or above ${LOAD_LIMIT}, ${when}: no time is measured; run node test/bench/latency-find.mjs again when the machine is calm`);
    process.exit(3);
  }
  return load;
}

/** A copy of `from` made its own git repository with one commit. @param {string} from @param {string} to */
function gitCopy(from, to) {
  cpSync(from, to, { recursive: true });
  for (const args of [['init', '-q'], ['add', '-A'], [...GIT_ID, 'commit', '-q', '-m', 'Folder as measured']]) {
    const g = runProgramSync('git', ['-C', to, ...args], { encoding: 'utf8', timeout: 600000 });
    if (g.status !== 0) throw new Error(`git -C ${to} ${args.join(' ')} failed: ${g.error?.message ?? ''}${g.stderr}`);
  }
}

/**
 * One cold `find` call, timed from the start of its process to its end, and the finder its answer names.
 * @param {string} dir @param {string | null} finder @param {string} query @param {string} where
 */
function timeCall(dir, finder, query, where) {
  const load = holdLoad(`before find "${query}" on ${where}`);
  const args = [CLI, '--json', '-C', dir, 'find', ...(finder === null ? [] : ['--finder', finder]), ...query.split(' ')];
  const t0 = process.hrtime.bigint();
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  if (r.status !== 0) throw new Error(`node ${args.join(' ')} failed (exit ${r.status}): ${r.stderr.slice(0, 500)}`);
  const said = JSON.parse(r.stdout).result?.finder ?? null;
  if (finder !== null && said !== finder) throw new Error(`node ${args.join(' ')} answered with the finder ${said}, not ${finder}`);
  console.log(JSON.stringify({ where, finder: said, query, ms: Math.round(ms), load: Number(load.toFixed(2)) }));
  return { said, ms };
}

function main() {
  const [work, ...rest] = process.argv.slice(2);
  if (!work) {
    console.error('usage: node test/bench/latency-find.mjs <work dir> [--calls <n>] [--finder <name>]...');
    return 2;
  }
  const calls = rest.includes('--calls') ? Number(rest[rest.indexOf('--calls') + 1]) : QUERIES.length;
  const named = rest.flatMap((w, i) => (w === '--finder' ? [rest[i + 1] ?? ''] : []));
  /** @type {(string | null)[]} */
  const finders = named.length > 0 ? named : [null];
  holdLoad('before the start');
  usePrivateHome();
  mkdirSync(work, { recursive: true });
  const plain = { 'routage-echelle': join(work, 'routage-echelle-folder'), n7: join(work, 'n7-tree') };
  if (!existsSync(join(plain['routage-echelle'], 'AGENTS.md'))) folderOf('routage-echelle', work);
  if (!existsSync(join(plain.n7, 'AGENTS.md'))) writeN7Tree(plain.n7);
  /** @type {[string, string, string][]} */
  const folders = [];
  for (const [name, dir] of Object.entries(plain)) {
    folders.push([name, 'plain', dir]);
    const repo = join(work, `${name}-git`);
    if (!existsSync(join(repo, '.git'))) gitCopy(dir, repo);
    folders.push([name, 'git', repo]);
  }
  /** @type {Map<string, number[]>} */
  const times = new Map();
  for (const query of QUERIES.slice(0, calls)) {
    for (const [name, binding, dir] of folders) {
      for (const finder of finders) {
        const { said, ms } = timeCall(dir, finder, query, `${name} (${binding})`);
        const key = `${name}\t${binding}\t${said}`;
        times.set(key, [...(times.get(key) ?? []), ms]);
      }
    }
  }
  for (const [key, list] of times) {
    const sorted = [...list].sort((a, b) => a - b);
    console.log(`median\t${key}\t${Math.round(sorted[Math.floor(sorted.length / 2)])} ms\t${list.length} calls`);
  }
  writeFileSync(join(work, 'last-run.txt'), `${new Date().toISOString()}\n`);
  return 0;
}

if (isStartedScript(import.meta.url)) process.exitCode = main();
