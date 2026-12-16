#!/usr/bin/env node
// The numbers of draft 1 on the two routing benches of line 1: the comparator of the gate of finding. The program of draft 1
// is the pair of bundles that the commit of draft 1 holds (dist/base.mjs, dist/base-from-1.mjs), read from git and run
// as they are. Each bench is converted by the converter of draft 1 (test/bench/benches.mjs says how the folder is written),
// and the find of draft 1 runs on every request of the bench and every kind of query, in three modes: `--rank --all` (the
// comparator), `--any --all` and `--all` (history). For each, baseline-draft-1.tsv records the number of rows and the place
// of the first right entry among them.
//
//   node test/bench/baseline-draft-1.mjs            the counts per cell (bench, kind of query, language) from the files
//   node test/bench/baseline-draft-1.mjs --write    runs the program of draft 1 and writes split.tsv and baseline-draft-1.tsv
//   node test/bench/baseline-draft-1.mjs --check    runs it again and fails when a written file would differ
//
// The same run gives the places of draft 1 on the new held-out set when it is played (draft1Places, read by replay-find.mjs).
//
// No model and no network. --write and --check need the commit of draft 1 in the git history of this repository.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isStartedScript } from '../../scripts/lib/entry.mjs';
import { git } from '../lib/harness.mjs';
import { BASELINE_COLUMNS, BENCHES, MODES, WRITE_COMMAND, benchDir, benchOf, inRoots, readTsv, recordedProblems, requestsOf, splitRule, splitText, writeFolder } from './benches.mjs';

const DRAFT_1 = '3a3af7b975db11141b5a485d4edb6f47cb11a46a';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TIMEOUT_MS = 120000;

/** @param {string} what @param {string} cmd @param {string[]} args @param {string} [cwd] */
function run(what, cmd, args, cwd = REPO) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, timeout: TIMEOUT_MS });
  if (r.status !== 0) throw new Error(`${what} failed (exit ${r.status ?? r.signal}): ${r.error?.message ?? ''}${r.stderr}${r.stdout.slice(0, 2000)}`);
  return r.stdout;
}

/** The two bundles of draft 1, written into `dir`, with their digests. @param {string} dir */
function programOfDraft1(dir) {
  const fileOf = (/** @type {string} */ name) => {
    let text;
    try {
      text = git(REPO, 'show', `${DRAFT_1}:dist/${name}`);
    } catch (err) {
      throw new Error(`The program of draft 1 is read from the git history, and this clone lacks it: fetch the commit ${DRAFT_1} (a shallow clone lacks it). ${err instanceof Error ? err.message : err}`, { cause: err });
    }
    writeFileSync(join(dir, name), text);
    return { path: join(dir, name), digest: `sha256:${createHash('sha256').update(text).digest('hex')}` };
  };
  return { base: fileOf('base.mjs'), from1: fileOf('base-from-1.mjs') };
}

/** @typedef {ReturnType<typeof programOfDraft1>} Program */

/** Runs the find of draft 1 on one query in one mode. @param {Program} program @param {string} folder @param {string[]} mode @param {string} query @param {string[]} right */
function place(program, folder, mode, query, right) {
  const out = JSON.parse(run(`find ${mode.join(' ')} on "${query}"`, process.execPath, [program.base.path, 'find', ...mode, '--json', '--', query], folder));
  if (out.refusal) throw new Error(`Draft 1 refused find ${mode.join(' ')} on "${query}": ${JSON.stringify(out.refusal)}`);
  const rows = out.result.found.map((/** @type {any[]} */ row) => row[0]);
  const at = rows.findIndex((/** @type {string} */ a) => right.includes(a));
  return [String(rows.length), at < 0 ? '-' : String(at + 1)];
}

/**
 * The folder of a bench converted by the converter of draft 1 and checked by draft 1, with the right entries of `requests` in it.
 * @param {string} name @param {Program} program @param {string} work @param {import('./benches.mjs').Request[]} requests
 */
function draft1Folder(name, program, work, requests) {
  const folder = join(work, 'folder');
  writeFolder(name, folder, work, (from, to) => run(`the converter of draft 1 on ${from}`, process.execPath, [program.from1.path, from, '--out', to]));
  const check = JSON.parse(run(`the check of draft 1 on the folder of ${name}`, process.execPath, [program.base.path, 'check', '--json'], folder));
  if (check.state?.[0] !== 'valid') throw new Error(`${name}: the converted folder is not valid for draft 1: ${JSON.stringify(check.result).slice(0, 500)}`);
  // A request is played in a bench when its expected entries lie in the bench's roots; an entry it also accepts in
  // another root cannot stand in this folder, and is simply never found here.
  const roots = benchOf(name).roots;
  const missing = requests.flatMap((r) => r.right).filter((a) => roots.includes(a.split('/')[0]) && !existsSync(join(folder, a, 'SKILL.md')));
  if (missing.length > 0) throw new Error(`${name}: right entries that are no way of working of the folder: ${missing.join(', ')}`);
  return { folder, digest: check.digest };
}

/** The text of baseline-draft-1.tsv for a bench, from a run of draft 1. @param {string} name @param {Program} program @param {string} work */
function baselineText(name, program, work) {
  const requests = requestsOf(name);
  const { folder, digest } = draft1Folder(name, program, work, requests);
  const split = splitRule();
  const rows = benchOf(name).kinds.flatMap((kind) => requests.map((r) => {
    const query = kind === 'query' ? r.query ?? '' : r.request;
    const places = MODES.flatMap(([, mode]) => place(program, folder, mode, query, r.right));
    return [r.id, split.get(r.id), r.language, kind, r.right.join(','), ...places].join('\t');
  }));
  return [
    '# The find of draft 1 on the requests of this bench: the comparator of the gate of finding, written once by the program of draft 1.',
    `# Program: draft 1, commit ${DRAFT_1}: dist/base.mjs ${program.base.digest}, dist/base-from-1.mjs ${program.from1.digest}.`,
    `# Folder: ${benchOf(name).roots.join(', ')} written as 1.x folders, converted by the converter of draft 1, one part per root (test/bench/benches.mjs), digest ${digest}.`,
    '# rank: the place of the first right entry among the rows of `base find --rank --all --json -- <query>`, from 1, or - when',
    '# no row is right; rows: the number of rows. rank-any, rank-boolean: the same with `--any --all` and with `--all` (history).',
    `# Written by: ${WRITE_COMMAND}. Checked by: node test/bench/baseline-draft-1.mjs --check.`,
    BASELINE_COLUMNS.join('\t'),
    ...rows,
    '',
  ].join('\n');
}

/** The files a run of draft 1 writes, by path. @returns {Map<string, string>} */
function filesFromDraft1() {
  const work = mkdtempSync(join(tmpdir(), 'base-baseline-draft-1-'));
  try {
    const program = programOfDraft1(work);
    /** @type {Map<string, string>} */
    const files = new Map();
    for (const name of BENCHES.keys()) {
      files.set(join(benchDir(name), 'split.tsv'), splitText(name));
      files.set(join(benchDir(name), 'baseline-draft-1.tsv'), baselineText(name, program, mkdtempSync(join(work, `${name}-`))));
    }
    return files;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * The place in draft 1 of the first right entry, `--rank --all`, for each request of a set in each bench whose roots hold its
 * expected entries and each kind of query it has: a map from `<bench>\t<kind>\t<id>` to the number of rows and the
 * place, or `-`.
 * @param {import('./benches.mjs').Request[]} requests
 * @returns {Map<string, { rows: string, place: string }>}
 */
export function draft1Places(requests) {
  const work = mkdtempSync(join(tmpdir(), 'base-draft-1-places-'));
  try {
    const program = programOfDraft1(work);
    /** @type {Map<string, { rows: string, place: string }>} */
    const places = new Map();
    for (const [name, bench] of BENCHES) {
      const mine = requests.filter((r) => inRoots(r, bench.roots));
      const { folder } = draft1Folder(name, program, mkdtempSync(join(work, `${name}-`)), mine);
      for (const kind of bench.kinds) {
        for (const r of mine) {
          const query = kind === 'query' ? r.query : r.request;
          if (query === null) continue;
          const [rows, at] = place(program, folder, MODES[0][1], query, r.right);
          places.set(`${name}\t${kind}\t${r.id}`, { rows, place: at });
        }
      }
    }
    return places;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** The counts per cell, from the recorded files: a request counts when its right entry is among the first ten rows. */
function printCounts() {
  console.log(['bench', 'kind', 'language', 'tuning', 'held-out', 'all', 'all --any', 'all Boolean'].join('\t'));
  for (const name of BENCHES.keys()) {
    const { rows } = readTsv(join(benchDir(name), 'baseline-draft-1.tsv'));
    const cells = [...new Set(rows.map((r) => `${r.kind}\t${r.language}`))];
    for (const cell of cells) {
      const of = rows.filter((r) => `${r.kind}\t${r.language}` === cell);
      const count = (/** @type {typeof rows} */ rs, /** @type {string} */ col) => `${rs.filter((r) => r[col] !== '-' && Number(r[col]) <= 10).length} of ${rs.length}`;
      const inSet = (/** @type {string} */ set) => of.filter((r) => r.set === set);
      console.log([name, cell, count(inSet('tuning'), 'rank'), count(inSet('held-out'), 'rank'), count(of, 'rank'), count(of, 'rank-any'), count(of, 'rank-boolean')].join('\t'));
    }
  }
}

function main() {
  const mode = process.argv[2] ?? '';
  if (!['', '--write', '--check'].includes(mode) || process.argv.length > 3) {
    console.error('usage: node test/bench/baseline-draft-1.mjs [--write | --check]');
    return 2;
  }
  if (mode === '') {
    const problems = [...BENCHES.keys()].flatMap(recordedProblems);
    for (const p of problems) console.error(p);
    if (problems.length === 0) printCounts();
    return problems.length === 0 ? 0 : 1;
  }
  const files = filesFromDraft1();
  const differ = [...files].filter(([path, text]) => !existsSync(path) || readFileSync(path, 'utf8') !== text).map(([path]) => path);
  if (mode === '--write') {
    for (const [path, text] of files) writeFileSync(path, text);
    console.log(`wrote ${[...files.keys()].join(', ')}`);
    return 0;
  }
  for (const path of differ) console.error(`${path} is not what the program of draft 1 writes today. Run: ${WRITE_COMMAND}, and read the difference.`);
  if (differ.length === 0) console.log(`the program of draft 1 writes the recorded files again, byte for byte (${files.size} files)`);
  return differ.length === 0 ? 0 : 1;
}

if (isStartedScript(import.meta.url)) process.exitCode = main();
