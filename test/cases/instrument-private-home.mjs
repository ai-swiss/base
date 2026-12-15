#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Private home tests (`test/cases/instrument-private-home.mjs`): the guard names a file written in the person's home, configuration or cache folder; `runChildSuite` and the runner of the checks fail a suite that writes there; every entry point that starts the program runs under a home of its own.","fr":"Tests du domicile privé (`test/cases/instrument-private-home.mjs`): la garde nomme un fichier écrit dans le dossier personnel, de configuration ou de cache de la personne; `runChildSuite` et le lanceur des contrôles font échouer une suite qui y écrit; chaque point d'entrée qui lance le programme tourne sous un domicile qui lui est propre."}}
// Cases of the private home (scripts/lib/private-home.mjs): no suite, simulation, probe, bench or build script of the
// repository reads or writes the configuration or cache folders of the person who runs it. The guard puts HOME,
// XDG_CONFIG_HOME, XDG_CACHE_HOME, APPDATA and LOCALAPPDATA on a sentinel and names what a command wrote there; it is
// shown to see a write, then it holds the entry points that start the program, and every entry point that can start
// the program is read to make sure it runs under a private home.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT, createSuite, runChildSuite, runNode } from '../lib/harness.mjs';
import { homeGuard } from '../../scripts/lib/private-home.mjs';
import { parseIcaclsUnsafe, unsafeAncestor } from '../../src/core/tool-script.mjs';
import { harnessEnv, prepare } from '../../scripts/real-harness-settings.mjs';

// The real-harness check gives the harness a POSIX shell script as `base`.
const NOT_POSIX = 'the real-harness check puts a POSIX shell script on the PATH of the harness';
const { test, finish, skip } = createSuite({ summary: 'INSTRUMENT PRIVATE HOME', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [NOT_POSIX] });

const work = mkdtempSync(join(tmpdir(), 'base-vtiso-home-'));
process.once('exit', () => rmSync(work, { recursive: true, force: true }));
const url = (/** @type {string} */ rel) => JSON.stringify(pathToFileURL(join(REPO_ROOT, rel)).href);

// A script that records one root in the user record as the program does after an agreement, in the folders its
// environment names; `privately` makes it call usePrivateHome first. It prints the home it ran under.
function recorder(/** @type {string} */ name, /** @type {boolean} */ privately) {
  const file = join(work, name);
  writeFileSync(file, [
    `import { recordMet, metFile } from ${url('src/core/met.mjs')};`,
    `import { usePrivateHome } from ${url('scripts/lib/private-home.mjs')};`,
    privately ? 'usePrivateHome();' : '',
    `recordMet(${JSON.stringify(work)}, { manifest: 'sha256:${'a'.repeat(64)}' });`,
    "console.log(JSON.stringify({ home: process.env.HOME, met: metFile(), written: (await import('node:fs')).existsSync(metFile()) }));",
    '',
  ].join('\n'));
  return file;
}

/** Runs `node <file> <args>` under a fresh guard; returns its result and the sentence of the guard, or null. */
function guarded(/** @type {string} */ file, /** @type {string[]} */ args = [], timeoutMs = 300000) {
  const guard = homeGuard();
  const r = runNode(file, args, { cwd: REPO_ROOT, env: guard.env, timeoutMs });
  try {
    guard.check(`node ${relative(REPO_ROOT, file).split(sep).join('/')} ${args.join(' ')}`.trim());
    return { r, sentence: null };
  } catch (err) {
    return { r, sentence: /** @type {Error} */ (err).message };
  }
}

await test('the private home is one under which the program runs a tool: no folder at or above it can be written by another account', () => {
  const home = process.env.BASE_TEST_HOME;
  assert.ok(home, 'test/lib/harness.mjs gave this suite no private home');
  assert.equal(unsafeAncestor(home), null);
});

await test('on Windows the profile of SYSTEM and of a service account passes for that account, and a folder that inherits the access list of C:\\Windows\\Temp does not, as icacls of Windows 11 gives them', () => {
  const acl = (/** @type {string} */ dir, /** @type {string[]} */ aces) => `${dir} ${aces.join('\n ')}\n`;
  const own = ['NT AUTHORITY\\SYSTEM:(I)(OI)(CI)(F)', 'BUILTIN\\Administrators:(I)(OI)(CI)(F)'];
  const service = 'C:\\Windows\\ServiceProfiles\\LocalService\\AppData\\Local';
  const cases = /** @type {Array<[string, string[], string, boolean]>} */ ([
    ['C:\\WINDOWS\\system32\\config\\systemprofile\\AppData\\Local', own, 'nt authority\\system', false],
    [service, [...own, 'NT AUTHORITY\\LOCAL SERVICE:(I)(OI)(CI)(F)'], 'nt authority\\local service', false],
    [service, [...own, 'NT AUTHORITY\\LOCAL SERVICE:(I)(OI)(CI)(F)'], 'nt authority\\network service', true],
    ['C:\\home\\.cache\\base\\cache', ['BUILTIN\\Users:(I)(CI)(S,WD,AD,X)', 'NT AUTHORITY\\SYSTEM:(I)(F)', 'CREATOR OWNER:(I)(OI)(CI)(IO)(F)'], 'nt authority\\system', true],
  ]);
  for (const [dir, aces, me, unsafe] of cases) assert.equal(parseIcaclsUnsafe(acl(dir, aces), dir, me), unsafe, `${me} on ${dir}`);
});

await test('the guard names the user record a command writes into the folders it was given, and the command', () => {
  const { r, sentence } = guarded(recorder('leaky.mjs', false));
  assert.equal(r.status, 0, r.stderr);
  assert.ok(sentence, `the guard saw nothing, though the script wrote ${r.stdout}`);
  assert.match(sentence, /leaky\.mjs wrote into the folders of the person who runs it/);
  assert.match(sentence, /(?:xdg-config|appdata)\/base\/met\.jsonl/);
});

await test('a script under usePrivateHome writes its record in a home of its own, which is gone when it ends', () => {
  const { r, sentence } = guarded(recorder('private.mjs', true));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(sentence, null);
  const seen = JSON.parse(r.stdout);
  assert.ok(seen.written, `the script wrote no record: ${r.stdout}`);
  assert.ok(seen.met.startsWith(seen.home), `the record ${seen.met} is not below the private home ${seen.home}`);
  assert.ok(!existsSync(seen.home), `the private home ${seen.home} is left after the run`);
});

/**
 * The variables of a command under usePrivateHome and the guard that name the person's home, the outermost process
 * started as the person starts it: with their home (`person`), `extra`, and nothing this suite inherited.
 * @param {string} person @param {Record<string, string>} extra @returns {string[]}
 */
function seenByGuardedChild(person, extra) {
  mkdirSync(person, { recursive: true });
  const file = join(work, 'sees.mjs');
  writeFileSync(file, [
    "import { spawnSync } from 'node:child_process';",
    `import { homeGuard, usePrivateHome } from ${url('scripts/lib/private-home.mjs')};`,
    'usePrivateHome();',
    'const guard = homeGuard();',
    "const r = spawnSync(process.execPath, ['-e', 'console.log(JSON.stringify(process.env))'], { env: guard.env, encoding: 'utf8' });",
    "guard.check('the child');",
    'console.log(r.stdout.trim());',
    '',
  ].join('\n'));
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: person, ...extra };
  const r = spawnSync(process.execPath, [file], { env, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return Object.entries(JSON.parse(r.stdout)).filter(([, v]) => String(v).includes(person)).map(([k]) => k);
}

await test('a command under usePrivateHome and the guard sees no path into the person\'s home', () => {
  // The browsers of Playwright named outside that home, as a person may name them.
  const person = join(work, 'person');
  assert.deepEqual(seenByGuardedChild(person, { PLAYWRIGHT_BROWSERS_PATH: join(work, 'browsers') }), [], `the variables of the guarded child that name the person's home ${person}`);
});

await test('the browsers of Playwright at their place under the person\'s home: a guarded child sees no path to them', () => {
  // Nothing names the browsers, which are then found under that home; only a browser suite is given them
  // (test/checks.mjs, test/e2e/lib/browser.mjs).
  const person = join(work, 'person-browsers');
  assert.deepEqual(seenByGuardedChild(person, {}), [], `the variables of the guarded child that name the person's home ${person}`);
});

await test('runChildSuite fails a suite that writes into the folders it was given, with the suite and the path', () => {
  const file = join(work, 'leaky-suite.mjs');
  writeFileSync(file, `${readFileSync(recorder('leaky-suite-body.mjs', false), 'utf8')}console.log('S: 1 passed, 0 failed (1 of 1 declared, 0.0 s)');\n`);
  assert.throws(() => runChildSuite(file, { summary: 'S', timeoutMs: 60000 }), (/** @type {Error} */ err) => err.message.includes('leaky-suite.mjs wrote into the folders') && err.message.includes('met.jsonl'));
});

await test('the entry points that start the program write nothing into the folders they were given: the simulation bench, the checks runner, the catalog build', () => {
  // SIM-13 is a protocol walk that agrees its folder in the process of the bench, then calls the program.
  /** @type {Array<{ file: string, args: string[] }>} */
  const runs = [
    { file: 'simulations/run.mjs', args: ['--tier', '0', '--id', 'SIM-13'] },
    { file: 'test/checks.mjs', args: ['--id', 'case:sim/SIM-13'] },
    { file: 'scripts/build-catalogs.mjs', args: ['--check'] },
  ];
  for (const { file, args } of runs) {
    const { r, sentence } = guarded(join(REPO_ROOT, file), args);
    assert.equal(sentence, null, sentence ?? '');
    assert.equal(r.status, 0, `node ${file} ${args.join(' ')} exits ${r.status}: ${(r.stderr || r.stdout).slice(-1500)}`);
  }
});

await test('the real-harness check runs BASE under a private home and gives the harness alone the home variables of the account, which the base on its PATH sets back, whatever quote the paths of the run and of the program hold', () => {
  if (process.platform === 'win32') skip(NOT_POSIX);
  // The guard's sentinel plays the account: the harness is given its five variables, and nothing may be written there.
  const guard = homeGuard();
  const account = Object.fromEntries(['HOME', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'APPDATA', 'LOCALAPPDATA'].map((k) => [k, String(guard.env[k])]));
  // The wrapper names the private home and the program in a shell: a quote in either is one more character there.
  const quoted = join(work, "it's \"here\"");
  mkdirSync(quoted);
  symlinkSync(join(REPO_ROOT, 'src', 'cli.mjs'), join(quoted, 'cli.mjs'));
  const p = prepare(mkdtempSync(join(work, "run-'q-")), 'claude-code', 'plain', join(quoted, 'cli.mjs'));
  const env = harnessEnv(p.env, account);
  assert.equal(env.HOME, account.HOME, 'the harness is not given the home of the account');
  const r = spawnSync('/bin/sh', ['-c', 'base --json -C . check'], { cwd: p.dir, env, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, `base in the shell of the harness did not run: ${r.stderr}`);
  guard.check('base in the shell of the harness');
});

// The entry points of test/, simulations/ and scripts/, as knip.json lists the entry points of the repository. The
// modules of contrib/ start the program for the person, with the person's folders, and are left out.
const ENTRY_TOP = /^(?:test|simulations|scripts)\//;
/** The files of one entry pattern of knip.json: a path, or a folder and a name with `*`. @param {string} pattern */
function filesOf(pattern) {
  if (!pattern.includes('*')) return [pattern];
  const folder = dirname(pattern);
  assert.ok(!folder.includes('*'), `knip.json: the entry ${pattern} has a form this case does not read (a * in a folder); extend filesOf of test/cases/instrument-private-home.mjs`);
  const name = new RegExp(`^${pattern.slice(folder.length + 1).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
  return readdirSync(join(REPO_ROOT, folder)).filter((n) => name.test(n)).map((n) => `${folder}/${n}`);
}
// A module starts the program when it names it and calls a child process; strings of a page that name dist/base.mjs
// are not a start.
const NAMES_PROGRAM = /\bBASE_BIN\b|\bBASE_PROGRAM\b|dist\/base\.mjs|['"]dist['"], *['"]base\.mjs|src\/cli\.mjs|['"]src['"], *['"]cli\.mjs/;
const STARTS_CHILD = /\b(?:spawn|spawnSync|execFile|execFileSync)\(/;
// A relative specifier after `from` (an import or a re-export) or in `import(`.
const IMPORT = /(?:\bfrom|\bimport\() *['"](\.\.?\/[^'"]+)['"]/g;
const PRIVATE_HOME = join(REPO_ROOT, 'scripts', 'lib', 'private-home.mjs');

/** The modules an entry imports, itself included, by relative specifiers, transitively. @param {string} entry */
function closureOf(entry) {
  const seen = new Set();
  const stack = [entry];
  while (stack.length > 0) {
    const file = /** @type {string} */ (stack.pop());
    if (seen.has(file) || !existsSync(file)) continue;
    seen.add(file);
    for (const m of readFileSync(file, 'utf8').matchAll(IMPORT)) stack.push(resolve(dirname(file), m[1]));
  }
  return seen;
}

await test('every entry point that can start the program runs under a private home: it imports test/lib/harness.mjs or calls usePrivateHome', () => {
  const missing = [];
  let starting = 0;
  const entries = JSON.parse(readFileSync(join(REPO_ROOT, 'knip.json'), 'utf8')).entry.filter((/** @type {string} */ p) => ENTRY_TOP.test(p)).flatMap(filesOf);
  for (const rel of [...new Set(entries)].sort()) {
    const closure = closureOf(join(REPO_ROOT, rel));
    const starters = [...closure].filter((f) => { const t = readFileSync(f, 'utf8'); return NAMES_PROGRAM.test(t) && STARTS_CHILD.test(t); });
    if (starters.length === 0) continue;
    starting++;
    if (!closure.has(PRIVATE_HOME)) missing.push(`${rel} (starts the program in ${starters.map((f) => relative(REPO_ROOT, f).split(sep).join('/')).join(', ')})`);
  }
  assert.ok(starting >= 40, `only ${starting} entry points start the program: the patterns of this case no longer find them`);
  assert.deepEqual(missing, [], `entry points that start the program with the person's home, configuration and cache folders: ${missing.join('; ')}. Import test/lib/harness.mjs, or call usePrivateHome of scripts/lib/private-home.mjs before the first start.`);
});

finish();
