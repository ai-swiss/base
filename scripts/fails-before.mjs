#!/usr/bin/env node
// Proves that each named test file (and every newly added case in it) passes on the current tree and fails against
// `src/`, `ui/`, `contrib/` (and `dist/` when tracked) of a reference git commit.
//
//   node scripts/fails-before.mjs --against <ref> [--root <dir>] <test-file>...
//
// Exit codes: 0 every named test passed on current and failed before; 1 proof failed; 2 usage or environment error.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveProgram } from '../src/core/programs.mjs';
import { isStartedScript } from './lib/entry.mjs';
import { usePrivateHome } from './lib/private-home.mjs';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GIT_TIMEOUT_MS = 60_000;
const TEST_TIMEOUT_MS = 180_000;
const REF_TREES = ['src', 'ui', 'contrib', 'dist'];
const CASE_START_RE = /^\s*(?:await\s+)?test\(\s*(['"`])/;

/** @returns {string} */
function gitBin() {
  const resolved = resolveProgram('git').path;
  if (!resolved) throw new Error('git is not installed on PATH');
  return resolved;
}

/** @param {string} root @param {string[]} args @param {{ ok?: number[] }} [opts] */
function gitRun(root, args, opts = {}) {
  const r = spawnSync(gitBin(), ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: GIT_TIMEOUT_MS,
  });
  const ok = opts.ok ?? [0];
  if (r.error) throw new Error(`git ${args[0]}: ${r.error.message}`, { cause: r.error });
  if (r.status === null || !ok.includes(r.status)) {
    throw new Error(`git ${args.join(' ')} exited ${r.status ?? r.signal}: ${(r.stderr || r.stdout).trim()}`);
  }
  return r;
}

/**
 * The title of each case of a test file, as its PASS line prints it; null for a case whose title the line does not
 * give whole (a template with a value in it, or a title that goes on past its line), which no output can be matched to.
 * @param {string} text @returns {Array<string | null>}
 */
function caseTitles(text) {
  /** @type {Array<string | null>} */
  const out = [];
  for (const line of text.split('\n')) {
    const m = CASE_START_RE.exec(line);
    if (!m) continue;
    const quote = m[1];
    const start = m[0].length;
    let end = start;
    while (end < line.length && line[end] !== quote) end += line[end] === '\\' ? 2 : 1;
    const raw = line.slice(start, end);
    out.push(end >= line.length || (quote === '`' && raw.includes('${')) ? null : raw.replace(/\\(.)/g, '$1'));
  }
  return out;
}

/** @param {string} root @param {string} ref @param {string} relPath @returns {Array<string | null>} */
function newCaseTitles(root, ref, relPath) {
  const now = caseTitles(readFileSync(join(root, relPath), 'utf8'));
  const prev = gitRun(root, ['show', `${ref}:${relPath}`], { ok: [0, 128] });
  if (prev.status !== 0) return now;
  const oldSet = new Set(caseTitles(prev.stdout));
  return now.filter((t) => !oldSet.has(t));
}

/** @param {string} root @param {string} scratch */
function copyWorkingTree(root, scratch) {
  const listed = gitRun(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).stdout.split('\0').filter(Boolean);
  for (const rel of listed) {
    const src = join(root, rel);
    if (!existsSync(src)) continue;
    const dst = join(scratch, rel);
    mkdirSync(dirname(dst), { recursive: true });
    cpSync(src, dst, { force: true });
  }
  const nm = join(root, 'node_modules');
  if (existsSync(nm)) symlinkSync(nm, join(scratch, 'node_modules'), 'dir');
}

/** @param {string} root @param {string} ref @param {string} scratch */
function overlayRefCode(root, ref, scratch) {
  const present = REF_TREES.filter((dir) => gitRun(root, ['ls-tree', '--name-only', ref, dir]).stdout.trim() !== '');
  for (const dir of REF_TREES) {
    const target = join(scratch, dir);
    if (existsSync(target)) rmSync(target, { recursive: true, force: true });
  }
  if (present.length === 0) return;
  const paths = gitRun(root, ['ls-tree', '-r', '--name-only', '-z', ref, '--', ...present]).stdout.split('\0').filter(Boolean);
  if (paths.length === 0) return;
  const spec = paths.map((p) => `${ref}:${p}\n`).join('');
  const batch = spawnSync(gitBin(), ['-c', 'core.hooksPath=/dev/null', 'cat-file', '--batch'], {
    cwd: root,
    input: spec,
    maxBuffer: 256 * 1024 * 1024,
    timeout: GIT_TIMEOUT_MS,
  });
  if (batch.error || batch.status !== 0) {
    throw new Error(`git cat-file --batch ${ref}: ${batch.error ? batch.error.message : batch.stderr.toString('utf8').trim()}`);
  }
  writeBatchBlobs(batch.stdout, paths, scratch);
}

/** @param {Buffer} buf @param {string[]} paths @param {string} scratch */
function writeBatchBlobs(buf, paths, scratch) {
  let off = 0;
  for (const rel of paths) {
    const nl = buf.indexOf(0x0a, off);
    if (nl < 0) throw new Error(`truncated git cat-file header for ${rel}`);
    const header = buf.subarray(off, nl).toString('utf8').split(' ');
    const size = Number(header[2]);
    off = nl + 1;
    const body = buf.subarray(off, off + size);
    off += size + 1;
    const dst = join(scratch, rel);
    mkdirSync(dirname(dst), { recursive: true });
    writeFileSync(dst, body);
  }
}

/** @param {string} cwd @param {string} relPath */
function runTestFile(cwd, relPath) {
  const r = spawnSync(process.execPath, [join(cwd, relPath)], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: TEST_TIMEOUT_MS,
  });
  return {
    status: r.status,
    signal: r.signal,
    output: `${r.stdout ?? ''}\n${r.stderr ?? ''}`,
  };
}

/** @param {string} output @param {string} title */
function passedInOutput(output, title) {
  for (const line of output.split('\n')) {
    if (/^\s*PASS\s+\[/.test(line) && line.includes(title)) return true;
  }
  return false;
}

/**
 * Check one test file on the current tree and against `<ref>`'s code.
 * @param {string} root @param {string} scratch @param {string} ref @param {string} relPath
 */
function checkOneFile(root, scratch, ref, relPath) {
  const after = runTestFile(root, relPath);
  if (after.status !== 0) {
    return { ok: false, file: relPath, reason: `fails on current tree (exit ${after.status ?? after.signal})` };
  }
  const before = runTestFile(scratch, relPath);
  if (before.status === 0) {
    return { ok: false, file: relPath, reason: `passes against ${ref} (exit 0): test does not fail before the fix` };
  }
  const added = newCaseTitles(root, ref, relPath);
  // A new case is proved only by its own PASS line now and its absence before: one whose title cannot be read, or
  // whose PASS line the current run does not print, would be counted as failing before without any proof.
  if (added.includes(null)) return { ok: false, file: relPath, reason: 'a new case has a title that is not one literal on its line, so its PASS line cannot be found' };
  const titles = /** @type {string[]} */ (added);
  const unseen = titles.filter((title) => !passedInOutput(after.output, title));
  if (unseen.length > 0) return { ok: false, file: relPath, reason: `new case(s) with no PASS line on the current tree: ${unseen.join('; ')}` };
  const stillPassing = titles.filter((title) => passedInOutput(before.output, title));
  if (stillPassing.length > 0) {
    return { ok: false, file: relPath, reason: `new case(s) passed against ${ref}: ${stillPassing.join('; ')}` };
  }
  return { ok: true, file: relPath, newCases: added.length, beforeExit: before.status };
}

/**
 * Run the fails-before proof for a list of test files against a git reference.
 * @param {{ root?: string, ref: string, files: string[] }} opts
 */
export function runFailsBefore({ root = DEFAULT_ROOT, ref, files }) {
  if (!ref) throw new Error('missing --against <ref>');
  if (files.length === 0) throw new Error('at least one test file is required');
  const type = gitRun(root, ['cat-file', '-t', ref]).stdout.trim();
  if (type !== 'commit') throw new Error(`${ref} is not a commit`);
  const relFiles = files.map((f) => {
    const abs = isAbsolute(f) ? f : resolve(root, f);
    if (!existsSync(abs)) throw new Error(`test file not found: ${f}`);
    return relative(root, abs).split('\\').join('/');
  });
  const scratch = mkdtempSync(join(tmpdir(), 'base-fails-before-'));
  try {
    copyWorkingTree(root, scratch);
    overlayRefCode(root, ref, scratch);
    const results = relFiles.map((f) => checkOneFile(root, scratch, ref, f));
    return { ok: results.every((r) => r.ok), ref, results };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** One line per test file of a report, as the script and the gate print it. @param {ReturnType<typeof runFailsBefore>} report */
export function reportLines(report) {
  return report.results.map((r) => (r.ok
    ? `PASS  fails-before: ${r.file} (${r.newCases} new case(s), exit ${r.beforeExit} against ${report.ref})`
    : `FAIL  fails-before: ${r.file}: ${r.reason}`));
}

/** @param {string[]} argv */
function parseArgs(argv) {
  let ref = '';
  let root = DEFAULT_ROOT;
  /** @type {string[]} */
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--against' && i + 1 < argv.length) ref = argv[++i];
    else if (argv[i] === '--root' && i + 1 < argv.length) root = resolve(argv[++i]);
    else if (argv[i].startsWith('-')) throw new Error(`unknown option: ${argv[i]}`);
    else files.push(argv[i]);
  }
  return { ref, root, files };
}

if (isStartedScript(import.meta.url)) {
  usePrivateHome();
  try {
    const args = parseArgs(process.argv.slice(2));
    const report = runFailsBefore(args);
    for (const line of reportLines(report)) console.log(line);
    process.exit(report.ok ? 0 : 1);
  } catch (err) {
    console.error(`fails-before: ${err instanceof Error ? err.message : err}`);
    process.exit(2);
  }
}
