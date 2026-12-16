#!/usr/bin/env node
// Builds the repository twice, each time in a fresh copy of its files in a folder of its own, and verifies that the
// two builds write the same bytes: data/studio.html, data/guide.edits, the bundles and dist/SHA256SUMS
// (npm run build) and the pages of npm run build:catalogs, each step of the two scripts read from package.json. Two
// copies, so that neither build reads what the other wrote; two folders, so that a path of the machine written into a
// built file shows as a difference. A difference between machines shows in CI, which runs this on several systems. The working tree is
// read, never written.
//
//   node scripts/verify-reproducible.mjs
//       Copies the files of the working tree that git tracks or would track (.gitignore applies), builds each
//       copy, and compares every file of the two copies. The build must leave every file of the copy as it was: the
//       generated files of the working tree are the build of its sources. A file the build writes and BUILT does not
//       list fails too.
//
//   node scripts/verify-reproducible.mjs --check-committed
//       The same with the files of HEAD (git archive), never those of the working tree or the index: the committed
//       generated files are the build of the committed sources, dist/SHA256SUMS included.
//
// The bundles are the files scripts/bundle.mjs reports ("Built dist/<name> ..."), and dist/SHA256SUMS must list
// exactly those, one line each, sorted by the bytes of the name: the list of bundles is written in bundle.mjs only.

import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { usePrivateHome } from './lib/private-home.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// The build steps start the program (scripts/build-catalogs.mjs), in copies that may predate its own private home:
// they inherit one of this run, never the person's folders.
usePrivateHome();
const args = process.argv.slice(2);
const checkCommitted = args.length === 1 && args[0] === '--check-committed';
if (args.length > (checkCommitted ? 1 : 0)) {
  console.error('usage: node scripts/verify-reproducible.mjs [--check-committed]');
  process.exit(2);
}

// The generated files other than the bundles and dist/SHA256SUMS, which scripts/bundle.mjs names.
const BUILT = [
  'data/studio.html',
  'data/guide.edits',
  'data/checks.json',
  'data/statements.tsv',
  'data/kernels.tsv',
  'data/platforms.tsv',
  'docs/mechanisms.html',
  'docs/simulations.html',
  'docs/mechanisms.md',
  'docs/simulations.md',
  'docs/cli-reference.md',
  'docs/fr/reference-cli.md',
  'docs/evidence.md',
  'docs/fr/preuves.md',
  'START-HERE.md',
  'START-HERE.de.md',
  'START-HERE.fr.md',
  'START-HERE.it.md',
];
// The scripts of package.json whose steps the build plays, in this order.
const BUILD_SCRIPTS = ['build', 'build:catalogs'];
const OUTPUT_LIMIT = 512 * 1024 * 1024;
const TIME_LIMIT_MS = 10 * 60 * 1000;
const CHILD = { maxBuffer: OUTPUT_LIMIT, killSignal: 'SIGKILL' };

// A failure is thrown, so that the copies are removed before the run ends.
class Failure extends Error {}
const fail = (message) => {
  throw new Failure(message);
};
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

/** The steps of npm run build, then of npm run build:catalogs, as package.json writes them: each `node <script>`. @param {string} dir @returns {string[]} */
function stepsOf(dir) {
  const scripts = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts ?? {};
  return BUILD_SCRIPTS.flatMap((name) => String(scripts[name] ?? '').split('&&').map((step) => {
    const m = /^node (\S+\.mjs)$/.exec(step.trim());
    if (m) return m[1];
    return fail(`the script ${name} of package.json has the step ${JSON.stringify(step.trim())}, which is not node <script>.mjs: scripts/verify-reproducible.mjs plays each step of it`);
  }));
}

function git(gitArgs, what) {
  const r = spawnSync('git', ['-C', ROOT, ...gitArgs], { ...CHILD, timeout: TIME_LIMIT_MS });
  if (r.status !== 0) {
    const why = r.error ? r.error.message : r.stderr.toString().trim() || `exit ${r.status}`;
    fail(`git could not ${what} (${why}); scripts/verify-reproducible.mjs runs in a git checkout of the repository`);
  }
  return r.stdout;
}

/** A fresh folder holding the sources: the working tree's files, or HEAD's. */
function copySources(label) {
  const dir = mkdtempSync(join(tmpdir(), `base-repro-${label}-`));
  if (checkCommitted) {
    const tar = git(['archive', '--format=tar', 'HEAD'], 'archive HEAD');
    // -m: the dates of the archive are the commit's and play no part in the comparison of bytes; GNU tar warns on
    // every file of a commit dated after the clock of the machine, and the warnings are not the program's to print.
    execFileSync('tar', ['-x', '-m', '-f', '-', '-C', dir], { ...CHILD, input: tar, timeout: TIME_LIMIT_MS });
    return dir;
  }
  const listed = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], 'list the files of the working tree')
    .toString().split('\0').filter(Boolean);
  for (const rel of listed) {
    try {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      copyFileSync(join(ROOT, rel), join(dir, rel));
    } catch (e) {
      // A tracked file deleted from the working tree is not a source of this build.
      if (e.code !== 'ENOENT') throw e;
    }
  }
  return dir;
}

/** Every file below `dir`, by its path relative to it, with its digest. */
function digests(dir, sub = '', out = new Map()) {
  for (const entry of readdirSync(join(dir, sub), { withFileTypes: true })) {
    const rel = sub ? `${sub}/${entry.name}` : entry.name;
    if (entry.isDirectory()) digests(dir, rel, out);
    else out.set(rel, sha(readFileSync(join(dir, rel))));
  }
  return out;
}

/** Builds one copy; returns the digests of its files after the build and the bundles bundle.mjs reports. */
function build(dir) {
  const before = digests(dir);
  let bundles = null;
  for (const step of stepsOf(dir)) {
    const r = spawnSync(process.execPath, [join(dir, step)], { ...CHILD, cwd: dir, encoding: 'utf8', timeout: TIME_LIMIT_MS });
    if (r.status !== 0) {
      const why = r.error ? r.error.message : `exit ${r.status ?? r.signal}`;
      fail(`${step} stopped in the copy ${dir} (${why}):\n${(r.stderr || r.stdout || '').trim()}`);
    }
    if (step === 'scripts/bundle.mjs') bundles = [...r.stdout.matchAll(/^Built dist\/(\S+) \(/gm)].map((m) => m[1]);
  }
  if (!bundles || bundles.length === 0) fail('scripts/bundle.mjs reported no "Built dist/<name> (" line, the form scripts/verify-reproducible.mjs reads the bundles from: change one of the two');
  return { before, after: digests(dir), bundles };
}

/** The two copies, file by file, and the bundles each build reported. */
function compareBuilds(a, b) {
  for (const rel of new Set([...a.after.keys(), ...b.after.keys()])) {
    if (a.after.get(rel) !== b.after.get(rel)) {
      fail(`non-reproducible file: ${rel}\n  build 1: ${a.after.get(rel) ?? 'absent'}\n  build 2: ${b.after.get(rel) ?? 'absent'}`);
    }
  }
  if (a.bundles.join(' ') !== b.bundles.join(' ')) fail(`scripts/bundle.mjs reported ${a.bundles.join(', ')} in one build and ${b.bundles.join(', ')} in the other`);
}

/** dist/SHA256SUMS lists the bundles reported, sorted by the bytes of the name, and dist/ holds nothing else. */
function checkSums(a, dir, generated) {
  const sorted = [...a.bundles].sort((x, y) => Buffer.compare(Buffer.from(x), Buffer.from(y)));
  const expected = sorted.map((name) => `${a.after.get(`dist/${name}`)}  ${name}\n`).join('');
  const written = readFileSync(join(dir, 'dist/SHA256SUMS'), 'utf8');
  if (written !== expected) fail(`dist/SHA256SUMS is not the list of the bundles scripts/bundle.mjs reports:\n  written:\n${written}  expected:\n${expected}`);
  const strays = [...a.after.keys()].filter((rel) => rel.startsWith('dist/') && !generated.has(rel));
  if (strays.length) fail(`dist/ holds ${strays.join(', ')}, which scripts/bundle.mjs does not build: remove it, or have bundle.mjs build it`);
}

/** What the build changed (written, added or removed): nothing, and never a file that is not a generated one. */
function checkChanged(a, generated) {
  const changed = [...new Set([...a.before.keys(), ...a.after.keys()])].filter((rel) => a.before.get(rel) !== a.after.get(rel)).sort();
  const unlisted = changed.filter((rel) => !generated.has(rel));
  if (unlisted.length) fail(`the build wrote ${unlisted.join(', ')}, which BUILT in scripts/verify-reproducible.mjs does not list: add it there and to the list of reproducible files in docs/evidence.md and docs/fr/preuves.md`);
  if (changed.length === 0) return;
  if (checkCommitted) fail(`the files committed at HEAD are not the build of HEAD's sources: ${changed.join(', ')}. Run npm run build and npm run build:catalogs, then commit what they write.`);
  fail(`the files of the working tree are not the build of its sources: ${changed.join(', ')}. Run npm run build and npm run build:catalogs, then run this again.`);
}

const trees = [];
try {
  trees.push(copySources('a'), copySources('b'));
  const [a, b] = trees.map(build);
  compareBuilds(a, b);
  const generated = new Set([...BUILT, ...a.bundles.map((name) => `dist/${name}`), 'dist/SHA256SUMS']);
  checkSums(a, trees[0], generated);
  checkChanged(a, generated);
  const shown = ['dist/base.mjs', 'dist/base-from-1.mjs', 'docs/mechanisms.html'].filter((rel) => a.after.has(rel)).map((rel) => `${rel} sha256:${a.after.get(rel)}`);
  console.log(`PASS  reproducible build verified, ${generated.size} generated files, each the one ${checkCommitted ? 'committed at HEAD' : 'of the working tree'} (${shown.join(', ')})`);
} catch (e) {
  console.error(e instanceof Failure ? `FAIL ${e.message}` : `FAIL scripts/verify-reproducible.mjs could not run: ${e.stack || e.message}`);
  process.exitCode = 1;
} finally {
  for (const dir of trees) rmSync(dir, { recursive: true, force: true });
}
