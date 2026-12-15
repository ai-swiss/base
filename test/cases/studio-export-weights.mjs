#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["studio"],"mechanism":["base-studio-workshop"]},"title":{"en":"Export and weights of Studio (`test/cases/studio-export-weights.mjs`): the export reads the agreed state once; the page and the fonts of the guide stay under their ceilings; no answer of `at` holds the withdrawn kind.","fr":"Export et poids de Studio (`test/cases/studio-export-weights.mjs`): l'export lit l'état convenu une fois; la page et les polices du guide restent sous leurs plafonds; aucune réponse de `at` ne porte la sorte retirée."}}
// Studio's export and the weights it ships, as a person and the gate meet them: the export of a folder under git
// reads its agreed state once, however many calls it records; one script prints the size of the Studio page and of
// the fonts the guide embeds, each with its ceiling from rules/ceilings.json; no answer of `at` holds the withdrawn
// kind as a member, and no module of the page reads it. The cases run the modules of src/ in this process.

import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFolder, createSuite, git, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const { loadConfig } = await mod('src/core/config.mjs');
const { createMcpCore } = await mod('src/server/core.mjs');
const { exportStudioPage } = await mod('src/server/export.mjs');
const { WITHDRAWN_KIND } = await mod('src/core/find-shape.mjs');

const { test, finish } = createSuite({ summary: 'STUDIO EXPORT WEIGHTS', source: new URL(import.meta.url), declares: /^await test\(/gm });

delete process.env.BASE_CONFIG;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-v10e-studio-')));
process.env.XDG_CONFIG_HOME = join(work, 'config');
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/** @param {string} dir @param {any} [extra] */
function serverOpts(dir, extra = {}) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  return { rootDir: dir, folders: null, config, catalog, packageDir: REPO_ROOT, ...extra };
}

/** A copy of an example under the work folder. @param {string} example @param {string} name */
function copyOf(example, name) {
  const dir = join(work, name);
  cpSync(join(REPO_ROOT, 'examples', example), dir, { recursive: true });
  return dir;
}

// Each git this process starts, counted by the call that started it: the program finds git in PATH and starts it by
// its path, so a call is one whose program is named git.
const isGit = (/** @type {unknown} */ file) => /^git(?:\.exe)?$/i.test(basename(String(file)));
const counted = { calls: 0 };
const { spawnSync: realSpawnSync, spawn: realSpawn } = childProcess;
childProcess.spawnSync = /** @type {any} */ ((/** @type {any} */ file, /** @type {any[]} */ ...rest) => {
  if (isGit(file)) counted.calls++;
  return realSpawnSync(file, ...rest);
});
childProcess.spawn = /** @type {any} */ ((/** @type {any} */ file, /** @type {any[]} */ ...rest) => {
  if (isGit(file)) counted.calls++;
  return realSpawn(file, ...rest);
});
syncBuiltinESMExports();

/** The git calls `fn` makes. @param {() => Promise<unknown>} fn */
async function gitCallsOf(fn) {
  const before = counted.calls;
  const t0 = Date.now();
  await fn();
  return { calls: counted.calls - before, ms: Date.now() - t0 };
}

await test('A25: the export of a folder under git reads its agreed state once: no more git calls than one check and one at', async () => {
  const dir = copyOf('mountain-hut', 'hut-git');
  git(dir, 'init', '-q', '-b', 'main');
  agreeFolder(dir);
  const opts = serverOpts(dir);
  const twoCalls = await gitCallsOf(async () => {
    const core = createMcpCore(opts);
    for (const [tool, args] of [['check', {}], ['at', { address: 'reception/group-booking' }]]) {
      const { result } = await core.callTool(tool, args);
      assert.equal(result.isError, false, `${tool} answers on the hut under git: ${result.content[0].text}`);
    }
  });
  assert.ok(twoCalls.calls > 0, 'a call on a folder under git asks git for its agreed state');
  const exported = await gitCallsOf(() => exportStudioPage(join(work, 'out', 'hut.html'), opts));
  const page = readFileSync(join(work, 'out', 'hut.html'), 'utf8');
  const recorded = JSON.parse(/<script id="recorded" type="application\/json">([\s\S]*?)<\/script>/.exec(page)?.[1] ?? '[]');
  assert.ok(recorded.length > 2, `the export records the calls of the page: ${recorded.length}`);
  // The time is information only: a threshold of time is judged on a calm machine, the count of calls here.
  console.log(`      export of the hut under git: ${recorded.length} calls recorded, ${exported.calls} git calls, ${exported.ms} ms (one check and one at: ${twoCalls.calls} git calls)`);
  assert.ok(exported.calls <= twoCalls.calls, `the export of ${recorded.length} calls made ${exported.calls} git calls, where one check and one at make ${twoCalls.calls}: it reads the agreed state once per call instead of once (src/server/export.mjs). Run: node test/cases/studio-export-weights.mjs`);
});

const PAGE_SIZE = join(REPO_ROOT, 'scripts', 'page-size.mjs');

/** The reading of scripts/page-size.mjs, as JSON. */
function sizeReading() {
  assert.ok(existsSync(PAGE_SIZE), 'scripts/page-size.mjs prints the size of the Studio page and its ceiling; it does not exist');
  const r = runNode(PAGE_SIZE, ['--json']);
  assert.ok(r.status === 0 || r.status === 1, `node scripts/page-size.mjs --json exits ${r.status}: ${r.stderr}`);
  return /** @type {{ path: string, bytes: number, ceiling: number, limit: number, exception: { ceiling: number, reason: string } | null }[]} */ (JSON.parse(r.stdout));
}

/** The ceilings of the check page-size, and its exceptions by path. */
function pageSizeCeilings() {
  const c = JSON.parse(readFileSync(join(REPO_ROOT, 'rules', 'ceilings.json'), 'utf8'));
  return { map: c.checks['page-size'] ?? {}, exceptions: new Map(c.exceptions.filter((/** @type {any} */ e) => e.check === 'page-size').map((/** @type {any} */ e) => [e.path, e])) };
}

await test('A25: one script prints the size of data/studio.html, its ceiling and the limit its budget gives, as rules/ceilings.json holds them', () => {
  const reading = sizeReading();
  const page = reading.find((r) => r.path === 'data/studio.html');
  assert.ok(page, `the reading names data/studio.html: ${JSON.stringify(reading)}`);
  const { map, exceptions } = pageSizeCeilings();
  assert.equal(page.bytes, statSync(join(REPO_ROOT, 'data', 'studio.html')).size, 'the bytes of the page are those of the file');
  assert.equal(page.ceiling, map['data/studio.html'], 'the ceiling is that of rules/ceilings.json');
  assert.ok(page.limit >= page.ceiling, `the limit is the ceiling and its budget: ${page.limit} against ${page.ceiling}`);
  const ex = exceptions.get('data/studio.html');
  assert.deepEqual(page.exception, ex ? { ceiling: ex.ceiling, reason: ex.reason } : null, 'the exception and its reason are read from rules/ceilings.json');
});

// The fonts a file of the guide embeds, as `data:font/...;base64,` URLs: the bytes of their payloads.
const FONT_URL = /data:font\/[\w.+-]+;base64,([A-Za-z0-9+/=]+)/g;
/** @param {string} file */
const fontBytes = (file) => [...readFileSync(file, 'utf8').matchAll(FONT_URL)].reduce((n, m) => n + m[1].length, 0);
/** @param {string} dir @returns {string[]} */
const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]));

await test('H75: every file of the guide that embeds a font is read with the bytes of its fonts, under a ceiling of its own', () => {
  const guide = [...filesUnder(join(REPO_ROOT, 'assets', 'guide')), join(REPO_ROOT, 'data', 'guide.edits')]
    .map((f) => [f.slice(REPO_ROOT.length + 1).split('\\').join('/'), fontBytes(f)])
    .filter(([, n]) => Number(n) > 0);
  assert.ok(guide.length > 0, 'the guide embeds its fonts (decision of 1 December): no file of assets/guide/ or data/guide.edits holds one');
  const reading = new Map(sizeReading().map((r) => [r.path, r]));
  const { map } = pageSizeCeilings();
  for (const [file, bytes] of guide) {
    const r = reading.get(`${file}#fonts`);
    assert.ok(r, `node scripts/page-size.mjs reads no ${file}#fonts, whose fonts weigh ${bytes} bytes`);
    assert.equal(r.bytes, bytes, `the fonts of ${file}`);
    assert.ok(Number(map[`${file}#fonts`]) > 0, `rules/ceilings.json gives ${file}#fonts no ceiling of page-size: set it with W/outils/set-ceiling.py and its reason`);
  }
});

// The folders of examples/ that are a root of their own: those whose top holds AGENTS.md.
const EXAMPLE_ROOTS = readdirSync(join(REPO_ROOT, 'examples'), { withFileTypes: true })
  .filter((e) => e.isDirectory() && existsSync(join(REPO_ROOT, 'examples', e.name, 'AGENTS.md')))
  .map((e) => e.name);

await test('H37: no answer of at, on any address of any example, holds the withdrawn kind as a member, and no module of Studio reads it', async () => {
  assert.ok(EXAMPLE_ROOTS.length >= 3, `examples/ holds the roots of the examples: ${EXAMPLE_ROOTS.join(', ')}`);
  const holding = [];
  let asked = 0;
  for (const example of EXAMPLE_ROOTS) {
    const dir = copyOf(example, `at-${example}`);
    const core = createMcpCore(serverOpts(dir));
    const facts = (await core.callTool('facts', { relations: ['object', 'part'] })).result.structuredContent.result.lines;
    const addresses = [...new Set(facts.map((/** @type {any} */ l) => (typeof l === 'string' ? JSON.parse(l) : l)[1]))];
    assert.ok(addresses.length > 0, `the facts of ${example} name its things`);
    for (const address of addresses) {
      const answer = (await core.callTool('at', { address })).result.structuredContent;
      asked++;
      const members = Object.keys(answer.result ?? {});
      if (members.includes(WITHDRAWN_KIND)) holding.push(`${example} ${address}`);
    }
  }
  assert.deepEqual(holding, [], `the answers of at that hold a member ${WITHDRAWN_KIND} (of ${asked} asked)`);
  const readers = filesUnder(join(REPO_ROOT, 'ui', 'studio', 'src'))
    .filter((f) => /\.js$/.test(f) && [`"${WITHDRAWN_KIND}"`, `'${WITHDRAWN_KIND}'`].some((q) => readFileSync(f, 'utf8').includes(q)))
    .map((f) => f.slice(REPO_ROOT.length + 1));
  assert.deepEqual(readers, [], `the modules of Studio that read a member ${WITHDRAWN_KIND}, which no answer holds`);
});

finish();
