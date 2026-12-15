#!/usr/bin/env node
// check: {"kind":"case","requires":"network","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Matrix of git versions (`test/git-matrix.mjs`): `scripts/git-matrix/matrix.mjs` on the built program, one container per version of the row `git tested` of `data/platforms.tsv`, the play of the git binding and its suite in each.","fr":"Matrice des versions de git (`test/git-matrix.mjs`): `scripts/git-matrix/matrix.mjs` sur le programme construit, un conteneur par version de la ligne `git tested` de `data/platforms.tsv`, le jeu de la liaison git et sa suite dans chacun."}}
// The matrix of git versions as a check of the index, for the weekly watch: scripts/git-matrix/matrix.mjs run on this
// tree as its repository copy (mounted read-only), in a work folder of its own. It needs Linux or macOS, docker with a
// reachable engine, curl, the network (images, and the tarballs of kernel.org for the versions no image ships) and a
// built dist/base.mjs. test/checks.mjs --readings appends its reading to data/readings.tsv (test/lib/watch.mjs), under
// the row it measures, git:tested.
//
//   node test/git-matrix.mjs
//
// Under the runner of the index, which gives a check BASE_CHECK_LIMIT_MS, the matrix gets that time less a margin as
// its budget, so that it ends, its last call stopped, before the runner would stop it. The matrix runs in a process
// group of its own: a stop of this check (SIGTERM, SIGINT, SIGHUP) stops it and the docker calls it started; killed
// with no word (SIGKILL), this check leaves the matrix to stop itself, which it does when its parent is gone, and its
// work folder in the temporary folder. The work folder is removed on every other way out but a failure, whose log of
// each version is kept and named.
//
// Exit 0: every version passes. Exit 1: one fails. Exit 2: the matrix could not decide here (no docker engine, a tool
// or the program missing, a version refused because the machine was loaded or left unfinished by the budget, the
// matrix stopped by a signal); the sentence says which.

import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { usePrivateHome } from '../scripts/lib/private-home.mjs';

// The matrix runs under a private home like every entry point. docker keeps its own configuration in the person's
// home (its context names the engine): the one the runner of the checks gives this check alone, or the home this
// process started with, taken before the private home hides it.
process.env.DOCKER_CONFIG ??= join(homedir(), '.docker');
usePrivateHome();

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HERE = 'test/git-matrix.mjs';
// The exits of matrix.mjs: 1 a version failed, 2 it cannot run, 3 a version was refused for load or left unfinished.
const FAILED = 1;
const CANNOT_RUN = 2;
const UNDECIDED = 3;
// The time this check keeps under the runner's limit to stop the matrix and remove its folder.
const MARGIN_MS = 60000;
// How long a stopped matrix may take to end before its group is killed.
const STOP_MS = 20000;

/** The budget of the matrix in seconds, from the limit the runner gives this check; null when it gives none. */
function budgetOf() {
  const limit = Number(process.env.BASE_CHECK_LIMIT_MS);
  return Number.isFinite(limit) && limit > MARGIN_MS ? Math.floor((limit - MARGIN_MS) / 1000) : null;
}

/** @param {string} sentence @returns {never} */
function cannotRun(sentence) {
  console.error(`${HERE}: ${sentence}`);
  process.exit(CANNOT_RUN);
}

if (process.platform === 'win32') cannotRun('the matrix runs its containers from Linux or macOS; run it there.');

const work = mkdtempSync(join(tmpdir(), 'base-git-matrix-'));
let keep = false;
process.on('exit', () => {
  if (!keep) rmSync(work, { recursive: true, force: true });
});

const budget = budgetOf();
const args = [join(ROOT, 'scripts', 'git-matrix', 'matrix.mjs'), '--copy', ROOT, '--work', work, ...(budget === null ? [] : ['--budget', String(budget)])];
const matrix = spawn(process.execPath, args, { stdio: 'inherit', detached: true });
/** @type {string | null} */
let stoppedBy = null;
/** @param {NodeJS.Signals} signal */
const toGroup = (signal) => {
  try {
    process.kill(-(/** @type {number} */ (matrix.pid)), signal);
  } catch {
    // The group has ended already.
  }
};
for (const signal of /** @type {NodeJS.Signals[]} */ (['SIGTERM', 'SIGINT', 'SIGHUP'])) {
  process.on(signal, () => {
    stoppedBy = signal;
    toGroup('SIGTERM');
    setTimeout(() => toGroup('SIGKILL'), STOP_MS).unref();
  });
}
matrix.on('error', (err) => cannotRun(`scripts/git-matrix/matrix.mjs could not be started: ${err.message}`));
matrix.on('exit', (status, signal) => {
  if (stoppedBy) cannotRun(`stopped by ${stoppedBy}; the matrix and its docker calls were stopped with it.`);
  if (status === 0) process.exit(0);
  if (status === FAILED) {
    keep = readdirSync(work).length > 0;
    if (keep) console.error(`${HERE}: the log of each version is kept in ${work}.`);
    process.exit(FAILED);
  }
  if (status === UNDECIDED) cannotRun('a version was refused because the machine was loaded, or left unfinished by the budget; the matrix could not decide here.');
  if (signal) cannotRun(`scripts/git-matrix/matrix.mjs was stopped by ${signal}.`);
  cannotRun(`scripts/git-matrix/matrix.mjs ended with exit ${status}.`);
});
