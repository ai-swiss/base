#!/usr/bin/env node
// The times of the git binding against the plain binding (the threshold is written before any run, in the log of the
// lot): `find`, `change` and `keep`, each cold (one process per call), on a folder of 1,260 and one of 2,162 files,
// once outside any repository and once as a repository of its own that this runner makes. Every folder is made under
// the work folder given, which must lie in no repository: no call runs in a repository the runner did not make.
//
//   node test/bench/git-binding-times.mjs <work folder> [--max-load <n>]
//
// It starts no timed call while the one-minute load is at or above the limit (7 by default): it says so and ends with
// exit 3. Each line of its output is one JSON object: the load before the series, then one line per call.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { git, useHermeticGit } from '../lib/harness.mjs';

const whichBin = (/** @type {string} */ name) => {
  for (const d of (process.env.PATH ?? '').split(delimiter)) if (d && existsSync(join(d, name))) return join(d, name);
  return name;
};
const countFiles = (/** @type {string} */ dir) => {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) n += countFiles(join(dir, e.name));
    else if (e.isFile()) n++;
  }
  return n;
};

const REPO = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const CLI = join(REPO, 'src', 'cli.mjs');
const HUT = join(REPO, 'examples', 'mountain-hut');
const SIZES = [1260, 2162];

const args = process.argv.slice(2);
const work = args[0] ? resolve(args[0]) : null;
const at = args.indexOf('--max-load');
const maxLoad = at === -1 ? 7 : Number(args[at + 1]);
if (!work || !Number.isFinite(maxLoad)) {
  console.error('Usage: node test/bench/git-binding-times.mjs <work folder> [--max-load <n>]');
  process.exit(2);
}
mkdirSync(work, { recursive: true });
if (spawnSync(whichBin('git'), ['-C', work, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).status === 0) {
  console.error(`test/bench/git-binding-times.mjs: ${work} lies in a git repository; give a work folder outside every repository`);
  process.exit(2);
}
useHermeticGit();

const load = loadavg()[0];
console.log(JSON.stringify({ load, maxLoad, uptime: spawnSync(whichBin('uptime'), { encoding: 'utf8' }).stdout.trim() }));
if (load >= maxLoad) {
  console.error(`test/bench/git-binding-times.mjs: the one-minute load is ${load.toFixed(2)}, at or above ${maxLoad}: no timed call is started (H120)`);
  process.exit(3);
}

/** A folder of `n` files: the hut, then parts of one face and one fact file each until the count is reached. @param {string} dir @param {number} n */
function build(dir, n) {
  cpSync(HUT, dir, { recursive: true });
  let files = countFiles(dir);
  let i = 0;
  while (files < n) {
    const part = join(dir, 'notes', `n${String(i).padStart(4, '0')}`);
    mkdirSync(part, { recursive: true });
    writeFileSync(join(part, 'AGENTS.md'), `# Note ${i}\n\nThe note ${i} of the folder.\n`);
    files++;
    if (files < n) {
      writeFileSync(join(part, 'facts.md'), `# Facts ${i}\n\nA fact of note ${i}.\n`);
      files++;
    }
    i++;
  }
}

/** One call of the program, cold, timed. @param {string} dir @param {string[]} words */
function timed(dir, words, input = undefined) {
  const t0 = process.hrtime.bigint();
  const r = spawnSync(process.execPath, [CLI, '--json', '-C', dir, ...words], { encoding: 'utf8', input, timeout: 600000 });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  let envelope = null;
  try {
    envelope = JSON.parse(r.stdout);
  } catch { /* the line below says the call gave no envelope */ }
  return { ms: Math.round(ms), exit: envelope?.exit ?? null, envelope };
}

for (const n of SIZES) {
  for (const binding of ['plain', 'git']) {
    const dir = join(work, `${binding}-${n}`);
    if (existsSync(dir)) {
      console.error(`test/bench/git-binding-times.mjs: ${dir} stands already; give an empty work folder`);
      process.exit(2);
    }
    mkdirSync(dir);
    build(dir, n);
    if (binding === 'git') git(dir, 'init', '-q', '-b', 'main');
    const first = timed(dir, ['change']);
    const agreed = timed(dir, ['keep', first.envelope?.result?.witness ?? 'none']);
    const find = timed(dir, ['find', 'dinner']);
    writeFileSync(join(dir, 'notes', 'n0000', 'AGENTS.md'), '# Note 0\n\nThe note 0, changed.\n');
    const change = timed(dir, ['change', '--only', 'notes/n0000/AGENTS.md']);
    const keep = timed(dir, ['keep', change.envelope?.result?.witness ?? 'none', '--only', 'notes/n0000/AGENTS.md']);
    for (const [call, t] of Object.entries({ 'first agreement': agreed, find, change, keep })) {
      console.log(JSON.stringify({ files: n, binding, call, ms: t.ms, exit: t.exit, load: loadavg()[0] }));
    }
  }
}
