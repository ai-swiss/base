#!/usr/bin/env node
// The gate (DEVELOPING.md, One command before pushing; RELEASING.md, step 3): the steps that a push to main runs in
// .github/workflows/ci.yml, read from that file (scripts/lib/gate-steps.mjs) and played here in its order, under a
// private home, as GitHub's runner plays them (bash, CI=true). A run of every step on a clean working tree writes a
// receipt named by its tree (`git write-tree`) into the git directory; no commit is a candidate without the receipt of
// its tree. A dirty tree gets none, nor does a tree that a step changed.
//
//   node scripts/gate.mjs                      every step on a clean tree, then the receipt of the tree
//   node scripts/gate.mjs --fast               the steps without a time limit of their own (the long suites carry
//                                              one), on any tree; no receipt
//   node scripts/gate.mjs --list               the steps, played or left, with why
//   node scripts/gate.mjs --receipt [<commit>] the receipt of the tree of the commit (HEAD by default): its line and
//                                              exit 0 where it holds, else exit 1 and why
//   node scripts/gate.mjs --fails-before <ref> <test>...
//                                              every step, then scripts/fails-before.mjs: each test named passes here
//                                              and fails against the code of <ref>; the receipt holds the proof
//
// Exit codes: 0 done; 1 a step failed, the tree is dirty or changed, or no receipt holds; 2 the gate could not run.

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

import { resolveProgram } from '../src/core/programs.mjs';
import { reportLines, runFailsBefore } from './fails-before.mjs';
import { gateSteps } from './lib/gate-steps.mjs';
import { browsersPath, usePrivateHome } from './lib/private-home.mjs';

const CI_FILE = '.github/workflows/ci.yml';
const RECEIPT_FORM = 'base.gate.v1';
// A developer's machine runs the suites beside other work, up to three times slower than a runner (test:core: 26
// minutes on a runner, up to 100 on a loaded laptop); the limit still names a hang by its step.
const SLOWER_THAN_RUNNER = 3;
const GIT_LIMIT_MS = 60000;

class GateError extends Error {}

/** A program found by its absolute path in PATH, or a GateError. @param {string} name */
function programPath(name) {
  const found = resolveProgram(name);
  if (found.path === null) throw new GateError(`${name}: ${found.fault}; the gate needs it on the PATH`);
  return found.path;
}

/** git in the folder of the call: its standard output, or a GateError. @param {string[]} args @param {string} [cwd] */
function git(args, cwd = process.cwd()) {
  const r = spawnSync(programPath('git'), args, { cwd, encoding: 'utf8', timeout: GIT_LIMIT_MS, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new GateError(`git ${args[0]} could not run: ${r.error.message}`);
  if (r.status !== 0) throw new GateError(`git ${args.join(' ')} exited ${r.status}: ${r.stderr.trim()}`);
  return r.stdout;
}

/** The top of the repository of the call. */
const topOf = () => git(['rev-parse', '--show-toplevel']).trim();

/** The folder of the receipts: in the common git directory, so every work tree of the clone sees them. @param {string} top */
function receiptsDir(top) {
  const common = git(['rev-parse', '--git-common-dir'], top).trim();
  return join(isAbsolute(common) ? common : resolve(top, common), 'base-gate');
}

/** The entries of `git status` that make a tree dirty, untracked files included. @param {string} top */
const dirtOf = (top) => git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], top).split('\0').filter(Boolean);

/** The steps of the workflow of a text, played or left. @param {string} text */
function stepsOf(text) {
  try {
    return gateSteps(text);
  } catch (err) {
    throw new GateError(/** @type {Error} */ (err).message);
  }
}

/**
 * One step, as the runner plays it: bash on the text of `run`, in the top, with the env of the step and CI=true;
 * the whole process group is killed past its limit. Resolves to the exit code (null for a kill).
 * @param {import('./lib/gate-steps.mjs').PlayedStep} step @param {string} top @returns {Promise<number | null>}
 */
function play(step, top) {
  // GitHub runs `bash -e {0}` for a step with no shell, `bash --noprofile --norc -eo pipefail {0}` under shell: bash.
  const flags = step.shell === 'bash' ? ['--noprofile', '--norc', '-eo', 'pipefail'] : ['-e'];
  const signal = AbortSignal.timeout(step.timeoutMinutes * SLOWER_THAN_RUNNER * 60000);
  // The browser suite finds the browsers there; every suite takes the variable off when it imports its harness.
  const env = { ...process.env, CI: 'true', PLAYWRIGHT_BROWSERS_PATH: browsersPath(), ...step.env };
  const child = spawn(programPath('bash'), [...flags, '-c', step.run], { cwd: top, env, stdio: 'inherit', detached: true, signal, killSignal: 'SIGKILL' });
  const killGroup = () => { try { process.kill(-(/** @type {number} */ (child.pid)), 'SIGKILL'); } catch { /* the group is gone */ } };
  signal.addEventListener('abort', killGroup);
  process.once('SIGINT', killGroup);
  return new Promise((done) => {
    child.on('error', (err) => { if (err.name !== 'AbortError') console.error(`gate: ${step.name}: ${err.message}`); });
    child.on('close', (code) => {
      process.removeListener('SIGINT', killGroup);
      if (signal.aborted) console.error(`gate: ${step.name} ran past its limit of ${step.timeoutMinutes * SLOWER_THAN_RUNNER} minutes and was stopped`);
      done(code);
    });
  });
}

/**
 * Every played step in order, stopping at the first that fails. Returns the record of each step played.
 * @param {import('./lib/gate-steps.mjs').PlayedStep[]} steps @param {string} top
 */
async function playAll(steps, top) {
  const played = [];
  for (const [i, step] of steps.entries()) {
    console.log(`\ngate: step ${i + 1} of ${steps.length}, ${step.job}: ${step.name}\n  ${step.run.trim().split('\n').join('\n  ')}`);
    const start = Date.now();
    const exit = await play(step, top);
    played.push({ job: step.job, name: step.name, run: step.run, exit, seconds: Math.round((Date.now() - start) / 1000) });
    if (exit !== 0) {
      console.error(`gate: FAILED at step ${i + 1}, ${step.name} (exit ${exit}). No receipt.`);
      return { played, failed: true };
    }
  }
  return { played, failed: false };
}

/** The steps the receipt of a tree must name: those its ci.yml plays, in order. @param {string} tree @param {string} top */
const dueSteps = (tree, top) => stepsOf(git(['show', `${tree}:${CI_FILE}`], top)).filter((s) => s.play).map((s) => [s.job, s.name, s.run]);

/**
 * Why the receipt of `commit` does not hold, or null with the receipt. A receipt holds when it is the one of the tree
 * of the commit, names every step its ci.yml plays, in order, each passed, and no step was left out by --fast.
 * @param {string} commit @param {string} top
 */
function receiptOf(commit, top) {
  const tree = git(['rev-parse', '--verify', '--end-of-options', `${commit}^{tree}`], top).trim();
  const file = join(receiptsDir(top), `${tree}.json`);
  let receipt;
  try {
    receipt = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { tree, why: `no receipt for the tree ${tree} of ${commit}: run node scripts/gate.mjs on a clean checkout of it` };
  }
  if (receipt?.form !== RECEIPT_FORM || receipt.tree !== tree) return { tree, why: `${file} is the receipt of another tree (${receipt?.tree}), not of ${tree}` };
  const due = JSON.stringify(dueSteps(tree, top));
  const passed = Array.isArray(receipt.steps) ? receipt.steps.filter((/** @type {any} */ s) => s.exit === 0).map((/** @type {any} */ s) => [s.job, s.name, s.run]) : [];
  if (JSON.stringify(passed) !== due) return { tree, why: `${file} does not name every step of ${CI_FILE} of this tree, each passed` };
  return { tree, why: null, receipt, file };
}

/** The receipt of a run: written beside the others under its tree, by a rename. @param {string} top @param {any} receipt */
function writeReceipt(top, receipt) {
  const dir = receiptsDir(top);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${receipt.tree}.json`);
  writeFileSync(`${file}.${process.pid}`, `${JSON.stringify(receipt, null, 1)}\n`);
  renameSync(`${file}.${process.pid}`, file);
  return file;
}

/**
 * The proof of a fix lot (scripts/fails-before.mjs): each test named passes on this tree and fails against the code of
 * `ref`. Null where it holds no test that distinguishes the fix, after printing why.
 * @param {string} top @param {{ ref: string, files: string[] }} proof
 */
function failsBefore(top, proof) {
  const commit = git(['rev-parse', '--verify', '--end-of-options', `${proof.ref}^{commit}`], top).trim();
  console.log(`\ngate: fails-before against ${proof.ref} (${commit}): ${proof.files.join(', ')}`);
  let report;
  try {
    report = runFailsBefore({ root: top, ref: commit, files: proof.files });
  } catch (err) {
    throw new GateError(`fails-before: ${/** @type {Error} */ (err).message}`);
  }
  for (const line of reportLines(report)) console.log(line);
  if (!report.ok) {
    console.error('gate: a test named does not fail before its fix. No receipt.');
    return null;
  }
  return { ref: proof.ref, commit, results: report.results };
}

/** `node scripts/gate.mjs`, `--fast` and `--fails-before`. @param {boolean} fast @param {{ ref: string, files: string[] } | null} [proof] */
async function runGate(fast, proof = null) {
  const top = topOf();
  const all = stepsOf(readFileSync(join(top, CI_FILE), 'utf8'));
  const dirt = dirtOf(top);
  if (!fast && dirt.length > 0) {
    const more = dirt.length > 5 ? ` and ${dirt.length - 5} more` : '';
    console.error(`gate: the working tree is not clean, so no receipt can name it: ${dirt.slice(0, 5).join(', ')}${more}. Commit or set the changes aside, then run the gate; --fast plays the short steps on any tree.`);
    return 1;
  }
  const tree = fast ? null : git(['write-tree'], top).trim();
  const steps = all.filter((s) => s.play && !(fast && s.long));
  const { played, failed } = await playAll(/** @type {any} */ (steps), top);
  if (failed) return 1;
  if (fast) {
    console.log(`\ngate: the ${steps.length} steps of --fast passed; --fast writes no receipt.`);
    return 0;
  }
  const proved = proof === null ? null : failsBefore(top, proof);
  if (proof !== null && proved === null) return 1;
  const after = dirtOf(top);
  if (after.length > 0 || git(['write-tree'], top).trim() !== tree) {
    console.error(`gate: the steps passed and changed the working tree (${after.slice(0, 5).join(', ')}): no receipt. A step that writes a tracked or unignored file is a defect of that step.`);
    return 1;
  }
  const receipt = {
    form: RECEIPT_FORM, tree, commit: git(['rev-parse', 'HEAD'], top).trim(), node: process.version, platform: `${process.platform}-${process.arch}`,
    git: git(['version'], top).trim(), finished: new Date().toISOString(), steps: played,
    left: all.filter((s) => !s.play).map((s) => ({ job: s.job, name: s.name, why: /** @type {any} */ (s).why })),
    ...(proved === null ? {} : { fails_before: proved }),
  };
  const file = writeReceipt(top, receipt);
  console.log(`\ngate: every step passed. Receipt of the tree ${tree} (commit ${receipt.commit}): ${file}`);
  return 0;
}

/** `--list`. */
function list() {
  const top = topOf();
  for (const s of stepsOf(readFileSync(join(top, CI_FILE), 'utf8'))) {
    if (!s.play) {
      console.log(`left  ${s.job}: ${s.name}: ${s.why}`);
      continue;
    }
    const long = s.long ? ' (long: not under --fast)' : '';
    console.log(`play  ${s.job}: ${s.name}${long}\n        ${s.run.trim().split('\n').join('\n        ')}`);
  }
  return 0;
}

/** `--receipt [<commit>]`. @param {string} commit */
function showReceipt(commit) {
  const top = topOf();
  const held = receiptOf(commit, top);
  if (held.why !== null) {
    console.error(`gate: ${commit} is no candidate: ${held.why}`);
    return 1;
  }
  const { receipt, file } = held;
  const proof = receipt.fails_before ? `, fails-before against ${receipt.fails_before.commit} for ${receipt.fails_before.results.length} test file(s)` : '';
  console.log(`gate receipt: tree ${held.tree}, commit ${receipt.commit}, ${receipt.steps.length} steps passed${proof}, ${receipt.platform}, node ${receipt.node}, ${receipt.finished}: ${file}`);
  return 0;
}

/** @param {string[]} argv */
async function main(argv) {
  const [first, second, ...rest] = argv;
  if (first === '--receipt' && rest.length === 0) return showReceipt(second ?? 'HEAD');
  if (first === '--fails-before') {
    if (second === undefined || second.startsWith('-') || rest.length === 0) throw new GateError('--fails-before takes a git reference and at least one test file');
    usePrivateHome();
    return runGate(false, { ref: second, files: rest });
  }
  if (second !== undefined) throw new GateError(`unknown arguments: ${argv.join(' ')}`);
  if (first === '--list') return list();
  if (first === undefined || first === '--fast') {
    usePrivateHome();
    return runGate(first === '--fast');
  }
  throw new GateError(`unknown argument: ${first}`);
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (err) {
  if (!(err instanceof GateError)) throw err;
  console.error(`gate: ${err.message}`);
  process.exitCode = 2;
}
