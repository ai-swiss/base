#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["pinned-external-packages","preview-then-write-edits","local-mcp-multi-root-server"]},"title":{"en":"Decision tests of the release (`test/cases/cross-cutting-rulings.mjs`): the line of `serve --export` counts the texts it holds, the audit lock left standing has its own hint, `fetch` reads the tag in a repository of its own and writes nothing in the holder, `dead-ignore` names the line that can go and the value that covers it, a label in several languages, extension pages framed by the Studio only, a wrong media type refused, an unexpected error as R09 with no argument, lanes that overlap by path segments, calls that name a withdrawn option, the harness table of START-HERE.","fr":"Tests des décisions de la version (`test/cases/cross-cutting-rulings.mjs`): la ligne de `serve --export` compte les textes qu'elle contient, le verrou du journal d'audit resté en place a son propre conseil, `fetch` lit l'étiquette dans un dépôt à lui et n'écrit rien chez le détenteur, `dead-ignore` nomme la ligne à retirer et la valeur qui la couvre, un libellé en plusieurs langues, les pages d'extension encadrées par le Studio seul, un mauvais type de média refusé, une erreur inattendue en R09 sans argument, des voies qui se recouvrent par segments de chemin, les appels qui nomment une option retirée, la table des fichiers de harnais de START-HERE."}}
// The maintainer's decisions of CP10 (4 December 2026) as the program now does them, each case failing on the code
// before it: the export says that it holds the texts (2 C); the audit lock has a hint of its own (5 B); fetch reads a
// reference of its own (7 B, R0604); dead-ignore names the line and the value that covers it (R0702); a label per
// language (F006); the page of an extension can be framed by the Studio only (C2-1382); a wrong media type is 415
// (C1-1291); R09 carries no word of the engine (R0755); lanes overlap by path segments (R0215); a shipped text that
// teaches a withdrawn option is counted by a rule of the gate (9 D).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { BASE_BIN, createSuite, freePort, git, REPO_ROOT, runBase, useHermeticGit } from '../lib/harness.mjs';
import { captureStderr, closeServer } from '../lib/in-process.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'CROSS CUTTING RULINGS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-v5x-cp10-')));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/** A copy of the hut of examples/, under a name of its own. @param {string} name */
function hut(name) {
  const dir = join(work, name);
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), dir, { recursive: true });
  return dir;
}


await test('2 C: the export prints written: <file> (holds the texts of <n> things), in English and in French, and its result counts them', () => {
  const dir = hut('export');
  const page = join(work, 'out', 'view.html');
  const j = JSON.parse(runBase(['-C', dir, '--json', 'serve', '--export', page]).stdout);
  assert.equal(j.exit, 0, JSON.stringify(j.refusal));
  assert.equal(j.result.written, page);
  assert.equal(typeof j.result.texts, 'number', `the result counts the things whose texts the file holds: ${JSON.stringify(j.result)}`);
  // The count is that of the recorded answers of at that give texts.
  const recorded = JSON.parse(/<script id="recorded" type="application\/json">([\s\S]*?)<\/script>/.exec(readFileSync(page, 'utf8'))[1].replace(/\\u003c/g, '<'));
  const withTexts = recorded.filter(([tool, , res]) => tool === 'at' && (res?.structuredContent?.result?.texts ?? []).length > 0).length;
  assert.ok(withTexts > 0, 'the hut has things with texts');
  assert.equal(j.result.texts, withTexts);
  const en = runBase(['-C', dir, 'serve', '--export', join(work, 'out', 'en.html')]);
  assert.equal(en.stdout, `written: ${join(work, 'out', 'en.html')} (holds the texts of ${withTexts} things)\n`);
  const fr = runBase(['--lang', 'fr', '-C', dir, 'serve', '--export', join(work, 'out', 'fr.html')]);
  assert.equal(fr.stdout, `written: ${join(work, 'out', 'fr.html')} (contient les textes de ${withTexts} choses)\n`);
});

await test('5 B: the audit lock left standing is refused with the hint of the audit record, which names no folder', async () => {
  const { auditLockRefusal } = await mod('src/core/lock.mjs');
  const { createMessageCatalog } = await mod('src/core/messages.mjs');
  const lock = join(work, 'audit-0.lock');
  writeFileSync(lock, '{"host":"elsewhere"}\n');
  const err = auditLockRefusal(lock);
  assert.deepEqual([err.code, err.refusalCause], ['R04', 'not read']);
  for (const lang of ['en', 'fr']) {
    const catalog = createMessageCatalog(lang);
    const hint = err.hintFor(catalog);
    assert.ok(hint.includes(lock), hint);
    // The sentence itself, before the path fills it: a temporary path may hold the word folders.
    const sentence = catalog.get('hint busy audit');
    assert.equal(hint, sentence.replace('{file}', lock));
    assert.ok(!/folder|dossier/.test(sentence), `the audit record is in the configuration directory, not in the folder: ${sentence}`);
  }
});

await test('7 B R0604 and the review (fetch): fetch reads one commit of the tag in a repository of its own, never FETCH_HEAD, and writes nothing in the holder', async () => {
  const { fetchTagTree } = await mod('src/core/git.mjs');
  const pub = join(work, 'publisher');
  mkdirSync(join(pub, 'pack'), { recursive: true });
  git(work, 'init', '-q', pub);
  writeFileSync(join(pub, 'pack', 'AGENTS.md'), '# Pack\n');
  git(pub, 'add', '.');
  git(pub, '-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '-m', 'one');
  git(pub, 'tag', 'v1');
  // A later commit: the holder must not take the publisher's history, only the tree of the tag.
  writeFileSync(join(pub, 'pack', 'AGENTS.md'), '# Pack, two\n');
  git(pub, '-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '-am', 'two');
  git(pub, 'tag', 'v2');
  const holder = join(work, 'holder');
  git(work, 'init', '-q', holder);
  // A FETCH_HEAD that the person's own fetch left: the call must neither read nor write it.
  const theirs = '0123456789abcdef0123456789abcdef01234567\t\tbranch of the person\n';
  writeFileSync(join(holder, '.git', 'FETCH_HEAD'), theirs);
  const objectsBefore = git(holder, 'count-objects', '-v');
  const { startGitHttpsServer } = await import('../lib/git-https.mjs');
  const gitHttps = await startGitHttpsServer({ pub });
  let got;
  try {
    got = await fetchTagTree(holder, { repo: gitHttps.url('pub'), tag: 'v2', folder: 'pack', timeoutMs: 60000 }, () => { throw new Error('the fetch failed'); });
  } finally {
    await gitHttps.close();
  }
  assert.deepEqual([...got.files.keys()], ['AGENTS.md']);
  assert.equal(got.files.get('AGENTS.md').toString('utf8'), '# Pack, two\n');
  assert.equal(git(holder, 'count-objects', '-v'), objectsBefore, 'the store of the holder took no object');
  assert.ok(!existsSync(join(holder, '.git', 'shallow')), 'the holder is not made shallow');
  assert.equal(readFileSync(join(holder, '.git', 'FETCH_HEAD'), 'utf8'), theirs, 'FETCH_HEAD is the person\'s, untouched');
  assert.equal(git(holder, 'for-each-ref', 'refs/base/'), '', 'the reference of the call is removed');
});

await test('7 B R0702: dead-ignore names the line that can go and the value that covers it', () => {
  const dir = hut('ignore');
  const face = join(dir, 'AGENTS.md');
  writeFileSync(face, readFileSync(face, 'utf8').replace(/^(BASE: .*)$/m, '$1\nIgnore: drafts\nIgnore: /drafts/old.md'));
  const j = JSON.parse(runBase(['-C', dir, '--json', 'check']).stdout);
  const dead = j.result.remarks.filter((r) => r.kind === 'dead-ignore');
  assert.deepEqual(dead.map((r) => [r.kind, r.address, r.argument]), [['dead-ignore', '.', '/drafts/old.md (covered by drafts)']]);
});

await test('7 B F006: the label of a view or an extension is one string or one per language with en, and Studio shows it in the language of the page', async () => {
  const { loadConfig } = await mod('src/core/config.mjs');
  const dir = hut('labels');
  const panel = join(work, 'panel.html');
  writeFileSync(panel, '<!doctype html><p>panel</p>');
  const view = { id: 'review', where: { kind: 'rule' }, columns: ['address'] };
  const ext = { id: 'panel', slot: 'top-tab', file: panel };
  const load = (/** @type {any} */ label) => {
    const cfg = join(work, `config-${Math.random().toString(16).slice(2)}.json`);
    writeFileSync(cfg, JSON.stringify({ studio_views: [{ ...view, label }], studio_extensions: [{ ...ext, label }] }));
    return loadConfig({ configPath: cfg, langFlag: null, standDir: dir, rootDir: dir });
  };
  const both = { en: 'In review', fr: 'En relecture' };
  const { config } = load(both);
  assert.deepEqual(config.studio_views[0].label, both);
  assert.deepEqual(config.studio_extensions[0].label, both);
  assert.equal(load('In review').config.studio_views[0].label, 'In review');
  for (const bad of [{ fr: 'En relecture' }, { en: '' }, { en: 'x', fr: 3 }, {}, '']) {
    assert.throws(() => load(bad), (/** @type {any} */ e) => e.code === 'R07' && e.refusalCause === 'type', JSON.stringify(bad));
  }
  const messages = await mod('ui/studio/src/messages.js');
  messages.setCurrentLang('fr');
  assert.equal(messages.labelOf({ id: 'review', label: both }), 'En relecture');
  messages.setCurrentLang('de');
  assert.equal(messages.labelOf({ id: 'review', label: both }), 'In review', 'en where the page language has no string');
  assert.equal(messages.labelOf({ id: 'review', label: 'Plain' }), 'Plain');
  assert.equal(messages.labelOf({ id: 'review' }), 'review');
  messages.setCurrentLang('en');
});

/** One request to a server of this process. */
function request(/** @type {number} */ port, { method = 'GET', path = '/', headers = {}, body = null }) {
  return new Promise((done) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', (err) => done({ error: err }));
    req.end(body ?? undefined);
  });
}

await test('7 B C2-1382 and C1-1291: an extension page may be framed by the Studio only, and a wrong media type is 415', async () => {
  const { loadConfig } = await mod('src/core/config.mjs');
  const { startHttpServer } = await mod('src/server/http.mjs');
  const dir = hut('http');
  const panel = join(work, 'panel-http.html');
  writeFileSync(panel, '<!doctype html><p>panel</p>');
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  const opts = { rootDir: dir, rootsMap: null, config: { ...config, path: join(work, 'base.config.json'), studio_extensions: [{ id: 'panel', label: 'Panel', slot: 'top-tab', file: panel, backend: null }] }, catalog, packageDir: REPO_ROOT };
  const port = await freePort();
  const { value: server, text } = await captureStderr(() => startHttpServer(port, opts));
  const token = /#token=([A-Za-z0-9_-]+)/.exec(text)[1];
  try {
    const page = /** @type {any} */ (await request(port, { path: '/ext/panel/' }));
    assert.equal(page.status, 200);
    assert.match(page.headers['content-security-policy'], /; frame-ancestors 'self'$/);
    const wrong = /** @type {any} */ (await request(port, { method: 'POST', path: '/mcp', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' }, body: '{}' }));
    assert.equal(wrong.status, 415);
    assert.equal(wrong.body, '');
  } finally {
    await closeServer(server);
  }
});

await test('7 B R0755: an error the program did not expect is R09 defect with no argument; its trace is on the standard error', () => {
  const cli = pathToFileURL(join(REPO_ROOT, 'src', 'cli.mjs')).href;
  const secret = '/home/someone/secret/path.md';
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { runMain } from ${JSON.stringify(cli)}; process.exitCode = await runMain(['--json'], async () => { throw new Error(${JSON.stringify(secret)}); });`], { encoding: 'utf8' });
  assert.equal(r.status, 3, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.refusal, { code: 'R09', cause: 'defect', message: 'The program failed. This is a defect of the program.', argument: null });
  assert.ok(!r.stdout.includes(secret), 'the answer holds no word of the engine');
  assert.ok(r.stderr.includes(secret), `the trace is on the standard error: ${r.stderr}`);
});

await test('7 B R0215: two writes of the work ledger overlap by path segments, not by characters', async () => {
  const { patternsOverlap } = await mod('assets/guide/pages/work/run-a-work-ledger/prog.mjs');
  const table = [
    ['doc', 'docs', false], ['doc/a.md', 'docs/a.md', false], ['doc', 'doc/a.md', true], ['doc*', 'docs', true],
    ['docs/*', 'docs/a.md', true], ['docs/*', 'docs', true], ['src/a*', 'src/b/c', false], ['src/a*', 'src/ab/c', true],
    ['a/b*', 'a/bc*', true], ['a', 'a', true], ['*', 'anything/at/all', true],
  ];
  for (const [a, b, want] of table) {
    assert.equal(patternsOverlap(a, b), want, `${a} and ${b}`);
    assert.equal(patternsOverlap(b, a), want, `${b} and ${a}`);
  }
});

await test('9 D: the rule withdrawn-options counts a call that names a withdrawn option, and no other program\'s option', async () => {
  const { measureWithdrawnOptions, withdrawnCalls, withdrawnOptions } = await mod('scripts/withdrawn-options.mjs');
  const withdrawn = withdrawnOptions(REPO_ROOT);
  assert.ok(withdrawn.some(([op, opt]) => op === 'find' && opt === '--rank'));
  const text = [
    'Search with `base find --rank --all <words>`.',
    'Then `base -C hut find deposit` and `base check --behind`.',
    'Convert: `base-from-1 old --out new`; bench: `node scripts/bench --play`.',
    'Run `base run x --allow-effect`.',
  ].join('\n');
  assert.deepEqual(withdrawnCalls(text, withdrawn).map((c) => `${c.line} ${c.operation} ${c.option}`), ['1 find --all', '1 find --rank', '4 run --allow-effect']);
  // A kernel that kernels.tsv marks withdrawn is the text an earlier program wrote into folders, kept byte for byte: it
  // names withdrawn options and teaches nothing, since no call sends it.
  const kept = 'data/kernel.pre-2.0.en.md';
  assert.ok(withdrawnCalls(readFileSync(join(REPO_ROOT, kept), 'utf8'), withdrawn).length > 0, `${kept} names no withdrawn option, so the case proves nothing`);
  assert.deepEqual([...measureWithdrawnOptions(REPO_ROOT, [kept, 'data/kernel.en.md']).keys()], []);
  // The gate runs the rule on the shipped texts: each file that still names one is known with the lot that rewrites it.
  const r = spawnSync(process.execPath, [join(REPO_ROOT, 'scripts', 'check-rules.mjs'), '--only', 'withdrawn-options'], { encoding: 'utf8', cwd: REPO_ROOT });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ceilings = JSON.parse(readFileSync(join(REPO_ROOT, 'rules', 'ceilings.json'), 'utf8'));
  for (const [path, n] of Object.entries(ceilings.checks['withdrawn-options'])) {
    if (n === 0) continue;
    const ex = ceilings.exceptions.find((e) => e.check === 'withdrawn-options' && e.path === path);
    assert.ok(ex && /lot V(7a|11a)/.test(ex.reason), `${path}: a count of withdrawn-options is known with its lot`);
  }
});

await test('Review X-ecosystem-kernel-and-carriers-6: the table of harness files of each START-HERE page is the one generated from the register and the table of the product, byte for byte', async () => {
  const { harnessTable, withHarnessTable } = await mod('scripts/harness-table.mjs');
  for (const [page, lang] of [['START-HERE.md', 'en'], ['START-HERE.fr.md', 'fr']]) {
    const text = readFileSync(join(REPO_ROOT, page), 'utf8');
    assert.equal(withHarnessTable(text, lang), text, `${page}: its table of harness files is not the generated one: run node scripts/harness-table.mjs`);
    // A table that lost its last row, or that holds one more, is written back whole.
    const table = harnessTable(lang);
    const rows = table.split('\n');
    for (const broken of [rows.slice(0, -1), [...rows, '| `codex` | `AGENTS.md` | none |']].map((r) => text.replace(table, r.join('\n')))) {
      assert.notEqual(broken, text);
      assert.equal(withHarnessTable(broken, lang), text, `${page}: a table that differs is not written back to the generated one`);
    }
  }
  assert.throws(() => withHarnessTable('# Start here\n\nNo table.\n', 'en'), /no table of harness files/, 'a page with no table is not refused by name');
  for (const args of [['--check'], ['--only', 'harness-table']]) {
    const script = args[0] === '--check' ? 'harness-table.mjs' : 'check-rules.mjs';
    const r = spawnSync(process.execPath, [join(REPO_ROOT, 'scripts', script), ...args], { encoding: 'utf8', cwd: REPO_ROOT });
    assert.equal(r.status, 0, `node scripts/${script} ${args.join(' ')}: ${r.stdout}${r.stderr}`);
  }
});

await test('the table of harness files of START-HERE lists the instruction files alone: no merged server entry of an MCP host file, which base connect proposes', async () => {
  const { harnessTable } = await mod('scripts/harness-table.mjs');
  const { harnessRows } = await mod('src/core/harnesses.mjs');
  const instructions = harnessRows().filter((/** @type {{ text: string }} */ r) => !r.text.startsWith('merge:'));
  assert.ok(instructions.length > 0 && instructions.length < harnessRows().length, 'the table of the product holds both instruction files and merged server entries');
  for (const lang of ['en', 'fr', 'de', 'it']) {
    const rows = harnessTable(lang).split('\n').slice(2);
    assert.deepEqual(rows.map((/** @type {string} */ l) => l.split('`')[1]), instructions.map((/** @type {{ harness: string }} */ r) => r.harness), `${lang}: the table does not list the instruction files alone`);
    assert.ok(!rows.some((/** @type {string} */ l) => l.includes('merge:')), `${lang}: the table holds a merged server entry`);
  }
});

await test('Review X-ecosystem-suites-and-gates-4: a clause name that stands twice in Part 1 fails the coverage of the clauses', async () => {
  const { clauseCoverage, clausesOf, duplicateClauses, splitProgram } = await mod('scripts/program-parts.mjs');
  assert.deepEqual(duplicateClauses(['I.1 A', 'I.2 B', 'I.1 A']), ['I.1 A']);
  const { part1 } = splitProgram(readFileSync(join(REPO_ROOT, 'specs', 'program.md'), 'utf8'));
  assert.deepEqual(duplicateClauses(clausesOf(part1)), [], 'Part 1 names each clause once');
  // The ratchet named twice under I.5.8, as a bold step and a bold paragraph once were.
  const doubled = part1.replace('\n**The ratchet.**', '\n6. **The ratchet**, then the causes of the binding.\n\n**The ratchet.**');
  assert.notEqual(doubled, part1, 'Part 1 holds the paragraph of the ratchet');
  const got = clauseCoverage(doubled, { interfaceDir: join(REPO_ROOT, 'suite-interface') });
  assert.equal(got.stance, 'fail');
  assert.match(got.sentence, /twice/);
});

await test('Addendum of 4 Dec, item 2 (FIND 94): under --exact, met nothing names the absent words only, and an empty answer says why', () => {
  const dir = hut('find94');
  const absent = JSON.parse(runBase(['-C', dir, '--json', 'find', '--exact', 'deposit', 'zzzq']).stdout).result;
  assert.deepEqual(absent.met_nothing, ['zzzq'], 'a word the folder holds is never under met nothing');
  assert.ok(absent.words[0].n > 0 && absent.words[1].n === 0, JSON.stringify(absent.words));
  const apart = JSON.parse(runBase(['-C', dir, '--json', 'find', '--exact', 'deposit', 'allergen']).stdout).result;
  assert.deepEqual([apart.total, apart.met_nothing], [0, []], JSON.stringify(apart));
  const text = runBase(['-C', dir, 'find', '--exact', 'deposit', 'allergen']).stdout;
  const counts = apart.words.map((/** @type {{ word: string, n: number }} */ { word, n }) => `${word} (${n})`).join(', ');
  assert.ok(text.split('\n').includes(`no thing holds every word: ${counts}`), text);
  assert.ok(!runBase(['-C', dir, 'find', '--exact', 'deposit', 'zzzq']).stdout.includes('no thing holds every word'), 'the line stands only where every word meets a thing');
});

assert.ok(existsSync(BASE_BIN), `${BASE_BIN}: run npm run build`);
finish();
