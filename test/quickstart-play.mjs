#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["pages","cli"],"mechanism":["conversational-shaping-scaled-guide"],"language":["en","fr"]},"title":{"en":"Quickstart play (`test/quickstart-play.mjs`): the quickstart pages in English and French played as written, and the first screen of each README.","fr":"Démarrage rapide joué (`test/quickstart-play.mjs`): les pages de démarrage rapide en anglais et en français jouées telles qu'écrites, et le premier écran de chaque README."}}
// The quickstart pages played as written, and the first screen of each README (lot V7a).
//
// A page is played in a fresh empty folder, with `base` on the PATH running this tree (src/cli.mjs). Every fenced
// block whose info string is `console` is played, in the order of the page; all blocks of a page share the folder.
// A line that starts with `$ ` is a command run by `sh -c` in that folder; a command whose line ends with `<<'EOF'`
// goes on to the line `EOF`. A command line that ends with ` # exit <n>` must exit with <n>, every other with 0. The
// lines after a command, up to the next command or the end of the block, are what it prints: each must be a line of
// its standard output then its standard error, in order, trailing spaces ignored; a line `...` stands for any lines.
// `npm install -g @ai-swiss/base` is not run: the play has already put this tree's `base` on the PATH.
//
// The first screen of a README (everything before its first line `## `) holds the one command that installs, alone
// in a fenced block `sh`, the sentence a person pastes to their assistant, in a fenced block `text` that names
// START-HERE, and at most 120 words besides the HTML of the logo and the line of links.
//
// With --install, the install line of the READMEs is played against a registry of one package: the package `npm pack`
// makes of this tree (built first: npm run build), installed by that line, with the tarball in place of the name, into
// a fresh prefix, offline; the `base` it puts on that PATH must answer `base version`.
//
// usage: node test/quickstart-play.mjs [--only <page>] [--install] [--self-test]
//   Prints one line per finding, naming the page, the command and what differs; exits 1 on any finding.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isStartedScript } from '../scripts/lib/entry.mjs';
import { usePrivateHome } from '../scripts/lib/private-home.mjs';
import { shellWord } from '../scripts/lib/shell.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Each page is played with a HOME of its own; the other folders of the program (APPDATA, LOCALAPPDATA) and the npm
// runs of --install stay below a home of this run too, never the person's.
usePrivateHome();
const SELF = 'node test/quickstart-play.mjs';
const PAGES = ['docs/quickstart.md', 'docs/fr/demarrage-rapide.md'];
const READMES = ['README.md', 'README.fr.md'];
const INSTALL = 'npm install -g @ai-swiss/base';
const FIRST_SCREEN_WORDS = 120;
const COMMAND_TIME_LIMIT_MS = 60_000;

/** @typedef {{ command: string, exit: number, shown: string[], line: number }} Step */

/**
 * The steps of a page: its `console` blocks, read as commands and the lines they print.
 * @param {string} text @returns {{ steps: Step[], problems: string[] }}
 */
function stepsOf(text) {
  const lines = text.split('\n');
  /** @type {Step[]} */
  const steps = [];
  const problems = [];
  let i = 0;
  while (i < lines.length) {
    const open = /^```console\s*$/.exec(lines[i]);
    i++;
    if (!open) continue;
    /** @type {Step | null} */
    let step = null;
    while (i < lines.length && !/^```\s*$/.test(lines[i])) {
      const l = lines[i];
      if (l.startsWith('$ ')) {
        let command = l.slice(2);
        const at = i + 1;
        if (/<<'EOF'\s*$/.test(command)) {
          const body = [];
          i++;
          while (i < lines.length && lines[i] !== 'EOF' && !/^```\s*$/.test(lines[i])) body.push(lines[i++]);
          if (lines[i] !== 'EOF') problems.push(`line ${at}: the here-document of "${command}" has no line EOF`);
          command = [command, ...body, 'EOF'].join('\n');
        }
        const exit = /\s#\s*exit\s+(\d+)\s*$/.exec(command.split('\n')[0]);
        step = { command, exit: exit ? Number(exit[1]) : 0, shown: [], line: at };
        steps.push(step);
      } else if (step) {
        step.shown.push(l.trimEnd());
      } else if (l.trim() !== '') {
        problems.push(`line ${i + 1}: a block console opens with "${l}", not with a command "$ "`);
      }
      i++;
    }
    if (i >= lines.length) problems.push('a block console is never closed');
    i++;
  }
  return { steps, problems };
}

/**
 * Whether every shown line stands in the printed lines, in order; `...` stands for any lines. Returns the first shown
 * line that does not, or null.
 * @param {string[]} shown @param {string[]} printed
 */
function missingLine(shown, printed) {
  const got = printed.map((l) => l.trimEnd());
  let at = 0;
  for (const s of shown) {
    if (s === '...' || s === '') continue;
    const found = got.indexOf(s, at);
    if (found === -1) return s;
    at = found + 1;
  }
  return null;
}

/** A folder holding a `base` that runs this tree, to put first on the PATH. */
function baseOnPath() {
  const bin = mkdtempSync(join(tmpdir(), 'base-play-bin-'));
  const shim = join(bin, 'base');
  writeFileSync(shim, `#!/bin/sh\nexec ${shellWord(process.execPath)} ${shellWord(join(ROOT, 'src', 'cli.mjs'))} "$@"\n`);
  chmodSync(shim, 0o755);
  return bin;
}

/** Plays one page. @param {string} page @param {string} bin @returns {string[]} */
function playPage(page, bin) {
  const text = readFileSync(join(ROOT, page), 'utf8');
  const { steps, problems } = stepsOf(text);
  const out = problems.map((p) => `${page}: ${p}`);
  if (steps.length === 0) out.push(`${page}: no block console, so nothing of the page is played; write its commands in blocks console`);
  const home = mkdtempSync(join(tmpdir(), 'base-play-home-'));
  const cwd = join(home, 'work');
  mkdirSync(cwd);
  /** @type {Record<string, string | undefined>} */
  const env = { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, LANG: 'C.UTF-8', NO_COLOR: '1' };
  for (const k of Object.keys(env)) if (/^(BASE_|XDG_)/.test(k)) delete env[k];
  try {
    for (const s of steps) {
      if (s.command.trim() === INSTALL) continue;
      const r = spawnSync('sh', ['-c', s.command], { cwd, env, encoding: 'utf8', timeout: COMMAND_TIME_LIMIT_MS });
      const first = s.command.split('\n')[0];
      if (r.error) {
        out.push(`${page}:${s.line}: "${first}" could not run: ${r.error.message}`);
        break;
      }
      if (r.status !== s.exit) {
        out.push(`${page}:${s.line}: "${first}" exits ${r.status}, the page says ${s.exit}: ${(r.stderr || r.stdout).trim().split('\n').slice(-2).join(' / ')}`);
        break;
      }
      const missing = missingLine(s.shown, `${r.stdout}${r.stderr}`.split('\n'));
      if (missing !== null) out.push(`${page}:${s.line}: "${first}" does not print, in this order, the line "${missing}"`);
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
  return out;
}

/**
 * The first screen of a README, as the check reads it.
 * @param {string} page
 * @param {string} text
 * @returns {string[]}
 */
function firstScreenProblems(page, text) {
  const out = [];
  const cut = text.search(/^## /m);
  const screen = cut === -1 ? text : text.slice(0, cut);
  const fences = [...screen.matchAll(/^```([a-z]*)\n([\s\S]*?)^```$/gm)];
  const sh = fences.filter((f) => f[1] === 'sh');
  if (sh.length !== 1 || sh[0][2].trim() !== INSTALL) out.push(`${page}: the first screen holds ${sh.length} block(s) sh; one, holding only "${INSTALL}", expected`);
  const pasted = fences.filter((f) => f[1] === 'text');
  if (pasted.length !== 1 || !/START-HERE/.test(pasted[0][2])) out.push(`${page}: the first screen holds no single block text with the sentence to paste, naming START-HERE`);
  const prose = screen
    .replace(/^```[a-z]*\n[\s\S]*?^```$/gm, '')
    .replace(/<[^>]+>/g, ' ')
    .split('\n')
    .filter((/** @type {string} */ l) => !/\]\([^)]*\)\s*·|·\s*\[/.test(l) && !/^\s*<sub>|^\s*\|/.test(l))
    .join('\n');
  const words = prose.split(/\s+/).filter((/** @type {string} */ w) => /[\p{L}\p{N}]/u.test(w)).length;
  if (words > FIRST_SCREEN_WORDS) out.push(`${page}: the first screen holds ${words} words besides its blocks, the logo and the links; at most ${FIRST_SCREEN_WORDS}`);
  return out;
}

function selfTest() {
  const cases = [
    ['a command and its line', stepsOf('```console\n$ echo hi\nhi\n```\n').steps.length === 1],
    ['a here-document', stepsOf("```console\n$ cat > a.md <<'EOF'\n# A\nEOF\n```\n").steps[0]?.command.endsWith('EOF')],
    ['an exit comment', stepsOf('```console\n$ false # exit 1\n```\n').steps[0]?.exit === 1],
    ['a missing line found', missingLine(['a', 'c'], ['a', 'b']) === 'c'],
    ['the order kept', missingLine(['b', 'a'], ['a', 'b']) === 'a'],
    ['three dots', missingLine(['a', '...', 'c'], ['a', 'b', 'c']) === null],
    ['a first screen without install', firstScreenProblems('X', 'Two.\n\n```text\nRead START-HERE.md\n```\n## Next\n').length === 1],
  ];
  const failed = cases.filter(([, ok]) => !ok);
  for (const [what, ok] of cases) console.log(`${ok ? 'ok    ' : 'FAIL  '}${what}`);
  return failed.length ? 1 : 0;
}

/** The install line, played on the package of this tree. @returns {string[]} */
function playInstall() {
  const dir = mkdtempSync(join(tmpdir(), 'base-play-install-'));
  const run = (/** @type {string} */ cmd, /** @type {string[]} */ args, /** @type {string} */ cwd) =>
    spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 300_000, env: { ...process.env, npm_config_cache: join(dir, 'cache') } });
  try {
    const pack = run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', dir], ROOT);
    if (pack.status !== 0) return [`npm pack of this tree failed: ${pack.stderr.trim().split('\n').slice(-2).join(' / ')}`];
    const tarball = join(dir, JSON.parse(pack.stdout)[0].filename);
    const [npm, ...args] = INSTALL.split(' ');
    const prefix = join(dir, 'prefix');
    const named = args.map((a) => (a === '@ai-swiss/base' ? tarball : a));
    const inst = run(npm, [...named, '--prefix', prefix, '--offline', '--no-audit', '--no-fund'], dir);
    if (inst.status !== 0) return [`"${INSTALL}" with the package of this tree failed: ${inst.stderr.trim().split('\n').slice(-2).join(' / ')}`];
    const v = run(join(prefix, 'bin', 'base'), ['version'], dir);
    if (v.status !== 0 || !/^program: /m.test(v.stdout)) return [`after "${INSTALL}", base version does not answer: ${(v.stderr || v.stdout).trim().slice(0, 200)}`];
    return [];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** @param {string[]} argv */
function main(argv) {
  if (argv.includes('--self-test')) return selfTest();
  if (argv.includes('--install')) {
    const found = playInstall();
    for (const f of found) console.log(f);
    console.log(`${SELF} --install: ${found.length ? 'the install line does not install a base that answers' : `"${INSTALL}" installs a base that answers`}`);
    return found.length ? 1 : 0;
  }
  const only = argv.indexOf('--only');
  const pages = only === -1 ? PAGES : [argv[only + 1]];
  const bin = baseOnPath();
  const found = [];
  try {
    for (const p of pages) found.push(...playPage(p, bin));
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
  if (only === -1) for (const r of READMES) found.push(...firstScreenProblems(r, readFileSync(join(ROOT, r), 'utf8')));
  for (const f of found) console.log(f);
  console.log(`${SELF}: ${found.length ? `${found.length} finding(s); the lines above name the page and what differs` : `${pages.length} page(s) played as written, ${READMES.length} first screens hold`}`);
  return found.length ? 1 : 0;
}

if (isStartedScript(import.meta.url)) process.exit(main(process.argv.slice(2)));
