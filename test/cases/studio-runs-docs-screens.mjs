#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["studio"],"mechanism":["base-studio-workshop","sandboxed-evaluation-run-store"]},"title":{"en":"Studio Runs and Docs tests (`test/cases/studio-runs-docs-screens.mjs`).","fr":"Tests des écrans Exécutions et Docs de Studio (`test/cases/studio-runs-docs-screens.mjs`)."}}
// What the screens Runs and Docs show, and the plumbing under them (rpc.js, envelope.js, render.js, markdown.js):
// each case drives the modules of ui/studio/src/ in the fake document of test/lib/fake-dom.mjs, against a server
// stubbed in `fetch` where a call is made, and checks what the page then holds or sends.
// Run: node test/cases/studio-runs-docs-screens.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { byDataEl, findAll, installFakeDom } from '../lib/fake-dom.mjs';
import { createSuite } from '../lib/harness.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STUDIO = path.join(ROOT, 'ui', 'studio');
const SRC = path.join(STUDIO, 'src');

function readTable(file) {
  const map = Object.create(null);
  for (const line of fs.readFileSync(path.join(STUDIO, file), 'utf8').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const tab = line.indexOf('\t');
    map[line.slice(0, tab)] = line.slice(tab + 1);
  }
  return map;
}

globalThis.COMPILED_MESSAGES = { en: readTable('messages-studio.en.tsv'), fr: readTable('messages-studio.fr.tsv') };
const doc = installFakeDom();
let narrow = false;
globalThis.window = {
  location: { hash: '' },
  history: { state: null, replaceState() {} },
  addEventListener() {},
  scrollTo() {},
  matchMedia: (q) => ({ matches: narrow && /max-width/.test(q), addEventListener() {} }),
};
const src = (rel) => import(pathToFileURL(path.join(SRC, rel)).href);

const messages = await src('messages.js');
const render = await src('render.js');
const { app, switchRoot } = await src('state.js');
const rpc = await src('rpc.js');
const envelope = await src('envelope.js');
const markdown = await src('markdown.js');
const recorded = await src('recorded.js');
await src('shell.js');
const docReader = await src('components/doc-reader.js');
const docsScreen = await src('screens/docs.js');
const runs = await src('screens/runs.js');
const runsFormat = await src('screens/runs-format.js');
const runsDetail = await src('screens/runs-detail.js');
const runsTrace = await src('screens/runs-trace.js');

const { test, finish } = createSuite({ summary: 'STUDIO RUNS DOCS SCREENS', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, caseTimeoutMs: 20000 });

// A function a case needs from a module of the page, or a failure that names it.
function need(mod, name, file) {
  assert.equal(typeof mod[name], 'function', `ui/studio/src/${file} does not export ${name}`);
  return mod[name];
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const textOf = (node) => (node ? node.textContent : '');
const tag = (node) => String(node.tagName || '').toLowerCase();
const append = (host, nodes) => { for (const n of nodes) if (n) host.appendChild(n); return host; };
const DIGEST = (c) => 'v2:' + c.repeat(64) + '.' + 'b'.repeat(64) + '.' + 'c'.repeat(64);
const envelopeOf = (result) => ({ exit: 0, refusal: null, digest: DIGEST('a'), result, columns: {} });

// A server in place of `fetch`: `answer(tool, args, url, init)` gives the structured content of a tool call, or
// `{ status, body }` for any other address. Returns the calls (with the headers sent) and `restore`.
function stubServer(answer) {
  const calls = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url === '/mcp') {
      const body = JSON.parse(init.body);
      const { name, arguments: args } = body.params || {};
      calls.push({ url, name, args, headers: init.headers });
      const content = await answer(name, args, url, init);
      return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: body.id, result: { structuredContent: content } }) };
    }
    calls.push({ url, headers: init.headers });
    const got = await answer(null, null, url, init);
    return { ok: got.status === 200, status: got.status, statusText: '', json: async () => got.body };
  };
  return { calls, restore: () => { globalThis.fetch = before; } };
}

function freshApp(lang = 'en') {
  app.params = {};
  app.roots = [];
  app.screen = 'runs';
  app.screenState = null;
  app.pendingEdits = [];
  app.screenCalls = [];
  app.overlays = [];
  app.callFault = null;
  app.activeDoc = null;
  app.docsList = null;
  app.docsQuery = '';
  app.docsUnread = null;
  app.lang = lang;
  app.config = { views: [], extensions: [], messages: {} };
  app.tools = new Set(['find', 'at', 'facts', 'check', 'runs']);
  app.latestCheck = null;
  switchRoot('');
  messages.setCurrentLang(lang);
  narrow = false;
}

// A node attached to the document, so that `getElementById` and the focus find it.
function attach(node) {
  doc.body.replaceChildren(node);
  return node;
}

const RUN = (id, extra) => Object.assign({ id, started_at: '2027-05-19T08:00:00.000Z', duration_ms: 1200, semantic_tree_hash: 'h' }, extra || {});

try {
  // -------------------------------------------------------------------------------------------------------------
  // Runs: what a row counts, and the list

  await test('a run says what its counts count: cases played, finding examples found, or tool examples passed (F033)', () => {
    const formatRunCounted = need(runsFormat, 'formatRunCounted', 'screens/runs-format.js');
    freshApp('en');
    assert.equal(formatRunCounted(RUN('a', { hold: 3, lack: 1, finding_examples: 4 })), '3 of 4 finding examples found');
    assert.equal(formatRunCounted(RUN('b', { hold: 2, lack: 2, pass_at_1_bps: 5000 })), '2 of 4 cases passed');
    assert.equal(formatRunCounted(RUN('c', { passed: 2, failed: 0, tool_examples: 2 })), '2 of 2 tool examples passed');
    assert.equal(formatRunCounted(RUN('d')), '-');
    messages.setCurrentLang('fr');
    assert.equal(formatRunCounted(RUN('a', { hold: 1, lack: 3 })), '1 exemple de recherche trouvé sur 4', 'French agrees with one');
    assert.equal(formatRunCounted(RUN('a', { hold: 3, lack: 1 })), '3 exemples de recherche trouvés sur 4');
  });

  await test('the counts of a run without a model agree in French with one (F033)', () => {
    freshApp('fr');
    const said = runsFormat.runExampleCounts({ summary: { tool_examples: 2, passed: 1, failed: 1, finding_examples: 4, hold: 3, lack: 1 } }).map((s) => s.text).join(' | ');
    assert.ok(/1 réussi(?!s)/.test(said), `one tool example passed, in French: ${said}`);
    assert.ok(/1 échoué(?!s)/.test(said), `one tool example failed, in French: ${said}`);
    assert.ok(!/1 manquent/.test(said), `one finding example not found, in French: ${said}`);
  });

  await test('the detail of a run with no case leads with what it counted, then says no model played (F033)', () => {
    freshApp('en');
    const state = { runs: [RUN('a')], selectedRun: RUN('a', { cases: [], summary: { finding_examples: 4, hold: 3, lack: 1 } }), detailTab: 'cases', traces: new Map(), runId: 'a' };
    app.params = { run: 'a' };
    const host = attach(doc.createElement('div'));
    append(host, runsDetail.renderRunDetail(state, app));
    const paras = findAll(host, (n) => tag(n) === 'p').map(textOf);
    const counted = paras.findIndex((p) => /Finding examples: 4/.test(p));
    const noModel = paras.findIndex((p) => /No case was played by a model/.test(p));
    assert.ok(counted >= 0 && noModel > counted, `the counts lead, the sentence follows: ${paras.join(' | ')}`);
  });

  await test('the filter key keeps a module id or a revision that holds ; or = (R1115)', () => {
    const encode = need(runs, 'encodeRunsFilterParam', 'screens/runs.js');
    const parse = need(runs, 'parseRunsFilterParam', 'screens/runs.js');
    assert.deepEqual(parse(encode('mod;x=1', 'abc;rev=2')), { mod: 'mod;x=1', rev: 'abc;rev=2' });
    assert.deepEqual(parse(encode('plain', '')), { mod: 'plain', rev: '' });
  });

  await test('the trend sorts its runs by bytes, as the rest of the screen (R1116)', () => {
    const trendRuns = need(runs, 'trendRuns', 'screens/runs.js');
    freshApp('en');
    const state = { runs: [{ id: 'a', pass_at_1_bps: 1 }, { id: 'B', pass_at_1_bps: 1 }] };
    assert.deepEqual(trendRuns(state, app).map((r) => r.id), ['B', 'a']);
  });

  await test('In all trials derives no count from a rate past the total where it is exact (R1107)', () => {
    freshApp('en');
    assert.equal(runsFormat.formatRunAllK({ trials: 3, hold: 2, lack: 1, pass_all_k_bps: 6667 }), '2 of 3');
    assert.equal(runsFormat.formatRunAllK({ trials: 3, hold: 9999, lack: 1, pass_all_k_bps: 5000 }), '-', 'a count derived from a rate over 10000 cases');
  });

  await test('runs of the same second are numbered, and the list says what Passed counts (R0079, F033)', () => {
    freshApp('en');
    const list = [RUN('r1', { hold: 1, lack: 0 }), RUN('r2', { hold: 1, lack: 0 })];
    const order = need(runsFormat, 'sameSecondOrder', 'screens/runs-format.js')(list);
    assert.deepEqual([order.get('r1'), order.get('r2')], [1, 2]);
    assert.equal(runsFormat.sameSecondOrder([RUN('x'), RUN('y', { started_at: '2027-05-19T08:00:01.000Z' })]).size, 0);
    const screen = attach(runs.renderRunsScreen({ runs: list, selectedRun: null, refusal: null, runRefusal: null }, app));
    const table = byDataEl(screen, 'runs-list')[0];
    const firsts = findAll(table, (n) => tag(n) === 'tr').slice(1).map((tr) => textOf(findAll(tr, (n) => tag(n) === 'td')[0]));
    assert.notEqual(firsts[0], firsts[1], `two rows read the same: ${firsts.join(' | ')}`);
    assert.ok(/Passed counts the cases a model played/.test(textOf(table)), 'the list says what Passed counts');
  });

  await test('a run row and a case row are each reached by one button, not by a focusable row (R1106)', () => {
    freshApp('en');
    const run = RUN('a', { hold: 1, lack: 0, pass_at_1_bps: 10000, cases: [{ id: 'c1', verdict: 'holds', opened: 'w', trace: null }] });
    const state = { runs: [run], selectedRun: run, detailTab: 'cases', traces: new Map(), runId: 'a', runRefusal: null, compareRun: null, compareRefusal: null, refusal: null };
    app.params = { run: 'a' };
    const screen = attach(runs.renderRunsScreen(state, app));
    const rows = findAll(screen, (n) => tag(n) === 'tr' && n.parentNode && tag(n.parentNode) === 'tbody');
    assert.ok(rows.length >= 2, 'a run row and a case row are drawn');
    for (const row of rows) {
      assert.equal(row.getAttribute('tabIndex') ?? row.getAttribute('tabindex'), null, 'a row takes the focus itself');
      assert.equal(findAll(row, (n) => tag(n) === 'button').length, 1, `a row has one button: ${textOf(row)}`);
    }
  });

  await test('the empty Runs copies no placeholder: a known folder gives the command quoted, else a prompt (F032, F233)', () => {
    const noRunsCommand = need(runs, 'noRunsCommand', 'screens/runs.js');
    assert.equal(noRunsCommand(''), null);
    assert.equal(noRunsCommand('my runs'), "node scripts/bench.mjs --out 'my runs'");
    freshApp('en');
    let copied = null;
    const nav = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (s) => { copied = s; } } }, configurable: true });
    try {
      const screen = attach(runs.renderRunsScreen({ runs: [], runsDir: '', refusal: null }, app));
      const button = byDataEl(screen, 'runs-empty-copy')[0];
      button.click();
      assert.ok(copied !== null, 'the button copies something');
      assert.ok(!/</.test(copied), `the copied text holds a placeholder: ${copied}`);
      assert.ok(/assistant/.test(textOf(byDataEl(screen, 'runs-empty')[0])), 'a sentence for the assistant');
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
    }
  });

  await test('the draw of a case never starts a read; choosing the case does (R1110)', async () => {
    freshApp('en');
    const sha = 'sha256:' + 'd'.repeat(64);
    const run = RUN('a', { cases: [{ id: 'c1', verdict: 'holds', opened: 'w', trace: sha }] });
    const state = { runs: [run], selectedRun: run, detailTab: 'cases', traces: new Map(), runId: 'a' };
    app.params = { run: 'a', case: 'c1' };
    const server = stubServer(() => envelopeOf({ text: '["replied","x","hello"]' }));
    try {
      append(attach(doc.createElement('div')), runsDetail.renderRunDetail(state, app));
      await tick();
      assert.equal(server.calls.length, 0, 'the draw of the trace sent a request');
      const readCaseTrace = need(runsTrace, 'readCaseTrace', 'screens/runs-trace.js');
      await readCaseTrace(state, app, 'c1');
      assert.equal(server.calls.length, 1);
      assert.equal(state.traces.get(sha).text, '["replied","x","hello"]');
    } finally {
      server.restore();
    }
  });

  // -------------------------------------------------------------------------------------------------------------
  // Docs

  const LIST = [
    { id: 'en/co-thinking', title: 'Human-AI Co-Thinking', lang: 'en', group: 'docs' },
    { id: 'en/discovery', title: 'Discovery (Zero Install)', lang: 'en', group: 'docs' },
    { id: 'en/quickstart', title: '15-Minute Quickstart', lang: 'en', group: 'docs' },
    { id: 'fr/decouverte', title: 'Découverte (sans installation)', lang: 'fr', group: 'docs' },
    { id: 'guide/writing.md', title: 'Writing and talking', lang: 'en', group: 'guide' },
  ];
  const DISCOVERY = '---\ntrack: start\n---\n# Discovery: Try BASE 2.0 in 10 Minutes (Zero Install)\n\nYou do not need `node`.\n\n## Step 1\n\nText.';

  await test('an open document shows one title, its own first heading, and its real path (F036, R0096)', () => {
    freshApp('en');
    app.docsList = LIST;
    app.activeDoc = { id: 'en/discovery', title: 'Discovery (Zero Install)', text: DISCOVERY };
    const screen = attach(docsScreen.renderDocsScreen({}, app));
    const article = findAll(screen, (n) => tag(n) === 'article')[0];
    const h1 = findAll(article, (n) => tag(n) === 'h1')[0];
    assert.equal(textOf(h1), 'Discovery: Try BASE 2.0 in 10 Minutes (Zero Install)');
    const heads = findAll(article, (n) => /^h[1-4]$/.test(tag(n))).map(textOf);
    assert.equal(heads.filter((h) => /^Discovery/.test(h)).length, 1, `titles of the document: ${heads.join(' | ')}`);
    assert.ok(textOf(article).includes('docs/discovery.md'), 'the path of the file');
    assert.ok(!textOf(article).includes('en/discovery'), 'the identifier of the list is shown as a path');
  });

  await test('a document being read is no article yet: its rail title and a status, no text (the J10 race)', () => {
    freshApp('en');
    app.docsList = LIST;
    app.activeDoc = { id: 'en/discovery', title: 'en/discovery', text: '...', loading: true };
    const screen = attach(docsScreen.renderDocsScreen({}, app));
    assert.equal(findAll(screen, (n) => n.classList && n.classList.contains('guide-doc-article')).length, 0, 'the text of a document still being read');
    const h1 = findAll(screen, (n) => tag(n) === 'h1')[0];
    assert.equal(textOf(h1), 'Discovery (Zero Install)', 'the title said while it is read');
  });

  await test('opening a document moves the focus to its title (F038)', async () => {
    freshApp('en');
    app.screen = 'docs';
    app.docsList = LIST;
    const server = stubServer(() => ({ status: 200, body: { id: 'en/discovery', title: 'Discovery (Zero Install)', text: DISCOVERY } }));
    try {
      const shell = attach(doc.createElement('div'));
      shell.appendChild(docsScreen.renderDocsScreen({}, app));
      const show = need(docsScreen, 'show', 'screens/docs.js');
      await show('en/discovery');
      await tick();
      assert.equal(doc.activeElement && doc.activeElement.getAttribute('id'), 'docs-article-title', 'the focus after the document opened');
    } finally {
      server.restore();
    }
  });

  await test('the rail starts with its filter, under its own label, then the starting pages (R0095, R1078)', () => {
    freshApp('en');
    app.docsList = LIST;
    const screen = attach(docsScreen.renderDocsScreen({}, app));
    const nav = findAll(screen, (n) => tag(n) === 'nav')[0];
    const controls = findAll(nav, (n) => tag(n) === 'input' || tag(n) === 'button');
    assert.equal(tag(controls[0]), 'input', 'the filter leads the rail');
    assert.equal(controls[0].getAttribute('aria-label'), 'Filter the documents');
    const ids = controls.filter((n) => tag(n) === 'button').map((n) => n.getAttribute('id'));
    assert.deepEqual(ids.slice(0, 4), ['docs-rail-guide', 'docs-rail-en/discovery', 'docs-rail-en/quickstart', 'docs-rail-en/co-thinking']);
  });

  await test('in French the English pages of the guide are folded (R0094)', () => {
    freshApp('fr');
    app.docsList = LIST;
    const screen = attach(docsScreen.renderDocsScreen({}, app));
    const folds = findAll(screen, (n) => tag(n) === 'details');
    assert.equal(folds.length, 1);
    assert.ok(!folds[0].open, 'the group of the guide is open');
    assert.ok(findAll(folds[0], (n) => n.getAttribute && n.getAttribute('id') === 'docs-rail-guide/writing.md').length === 1);
  });

  await test('where the rail stands above the article it is one control named after the document (F035)', () => {
    freshApp('en');
    narrow = true;
    app.docsList = LIST;
    app.activeDoc = { id: 'en/discovery', title: 'Discovery (Zero Install)', text: DISCOVERY };
    const screen = attach(docsScreen.renderDocsScreen({}, app));
    const nav = findAll(screen, (n) => tag(n) === 'nav')[0];
    const fold = findAll(nav, (n) => tag(n) === 'details')[0];
    assert.ok(fold && !fold.open, 'the rail is folded');
    assert.equal(textOf(findAll(fold, (n) => tag(n) === 'summary')[0]), 'Documents: Discovery (Zero Install)');
    narrow = false;
  });

  await test('the other names under a title are one message with its place, in the language of the page (R1017)', () => {
    freshApp('fr');
    const drawn = docReader.renderSimpleMarkdown('# T\nNames: a\nNames: b\n\nx', null, 'T');
    const names = findAll(drawn, (n) => n.classList && n.classList.contains('doc-names'))[0];
    assert.equal(textOf(names), 'Autres noms: a, b');
    // A translation that orders the line otherwise is followed: the order and the colon are the message's.
    messages.setConfigMessages({ fr: { 'S.member.names_line': '{names} (autres noms)' } });
    try {
      const again = docReader.renderSimpleMarkdown('# T\nNames: a\n\nx', null, 'T');
      assert.equal(textOf(findAll(again, (n) => n.classList && n.classList.contains('doc-names'))[0]), 'a (autres noms)');
    } finally {
      messages.setConfigMessages({});
    }
  });

  await test('a ~~~ fence keeps its # and | lines as code (R1050)', () => {
    const blocks = markdown.markdownBlocks('~~~\n# not a heading\n| a |\n~~~\ntext');
    assert.deepEqual(blocks, [{ type: 'pre', text: '# not a heading\n| a |' }, { type: 'p', text: 'text' }]);
    assert.deepEqual(markdown.markdownBlocks('````\n```\n````'), [{ type: 'pre', text: '```' }], 'a shorter fence inside a longer one');
  });

  // -------------------------------------------------------------------------------------------------------------
  // Plumbing

  await test('the find adapter writes nothing outside its answer; the call keeps what it saw (R1036)', async () => {
    freshApp('en');
    app.seenDescriptions.clear();
    // A row of find is [address, label, title, when, state, matched] (Part 1, I.5.2).
    const raw = { exit: 0, refusal: null, digest: DIGEST('a'), result: { rows: [{ address: 'a', label: 'rule', title: 'A rule', when: null, state: null, matched: [] }] } };
    envelope.adaptEnvelope('find', JSON.parse(JSON.stringify(raw)));
    assert.equal(app.seenDescriptions.size, 0, 'the adapter wrote into the state of the page');
    const server = stubServer(() => JSON.parse(JSON.stringify(raw)));
    try {
      await rpc.callTool('find', {}, { token: '', root: '' });
      assert.deepEqual(app.seenDescriptions.get('a'), { kind: 'rule', description: 'A rule' });
    } finally {
      server.restore();
    }
  });

  await test('every code of data/codes.tsv has its level by the rule of the page: E an error, N a notice (R1037)', () => {
    const findingLevel = need(envelope, 'findingLevel', 'envelope.js');
    const codes = fs.readFileSync(path.join(ROOT, 'data', 'codes.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#') && !l.startsWith('code\t')).map((l) => l.split('\t')[0]);
    assert.ok(codes.length > 80);
    for (const code of codes) {
      assert.ok(/^[EN]/.test(code), `data/codes.tsv: ${code} starts with neither E nor N, so envelope.js findingLevel cannot place it`);
      assert.equal(findingLevel(code), code.startsWith('E') ? 'error' : 'notice', code);
    }
    assert.equal(findingLevel('X999'), 'error', 'an unknown code is never quieted');
  });

  await test('a call an export never recorded answers in the documented shape, isError included (R1064)', async () => {
    freshApp('en');
    const block = doc.createElement('script');
    block.setAttribute('id', 'recorded');
    block.textContent = JSON.stringify([{ tool: 'check', args: {}, structuredContent: envelopeOf({ findings: [] }) }]);
    doc.body.replaceChildren(block);
    recorded.initRecordedData();
    try {
      assert.equal(recorded.isExportMode(), true);
      const res = await rpc.callTool('runs', { action: 'list' }, { token: '', root: '' });
      assert.equal(res.notInExport, true);
      assert.equal(res.isError, false);
    } finally {
      doc.body.replaceChildren();
      recorded.initRecordedData();
    }
  });

  await test('a read of the documentation says it comes from Studio, as every other request (R1065)', async () => {
    freshApp('en');
    const server = stubServer(() => ({ status: 200, body: { docs: [] } }));
    try {
      await rpc.fetchDocsList('tok');
      assert.equal(server.calls[0].headers['X-BASE-Studio'], '1');
      assert.equal(server.calls[0].headers.Authorization, 'Bearer tok');
    } finally {
      server.restore();
    }
  });

  await test('the page names the version of the package it was built from, not a literal (R1066)', () => {
    const source = fs.readFileSync(path.join(SRC, 'rpc.js'), 'utf8');
    assert.ok(!/version: "2\.0\.0"/.test(source), 'ui/studio/src/rpc.js writes its version as a literal');
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const page = fs.readFileSync(path.join(ROOT, 'data', 'studio.html'), 'utf8');
    assert.ok(page.includes('const STUDIO_VERSION = ' + JSON.stringify(pkg.version) + ';'), `data/studio.html does not define STUDIO_VERSION as ${pkg.version}: ui/studio/build.mjs writes it from package.json; then run npm run build`);
  });

  await test('the baseline digest and the titles have one writer, state.js (R1152)', () => {
    const offenders = [];
    const walk = (dir) => {
      for (const name of fs.readdirSync(dir)) {
        const abs = path.join(dir, name);
        if (fs.statSync(abs).isDirectory()) walk(abs);
        else if (name.endsWith('.js') && name !== 'state.js') {
          fs.readFileSync(abs, 'utf8').split('\n').forEach((line, i) => {
            if (/app\.baseline\.digest\s*=[^=]|app\.titles\s*=[^=]/.test(line)) offenders.push(`${path.relative(ROOT, abs)}:${i + 1}`);
          });
        }
      }
    };
    walk(SRC);
    assert.deepEqual(offenders, [], 'assign through setBaselineDigest, adoptBaselineDigest or app.setTitles of ui/studio/src/state.js');
  });

  await test('a focus that cannot be given back is dropped after a bounded number of flushes (R1059)', () => {
    const hasPendingFocus = need(render, 'hasPendingFocus', 'render.js');
    render.declareRegions('c2.test.focus', 'c2.test.other');
    const host = attach(doc.createElement('div'));
    const other = doc.createElement('div');
    doc.body.appendChild(other);
    let drawButton = true;
    render.defineRegion('c2.test.focus', host, () => (drawButton ? (() => { const b = doc.createElement('button'); b.setAttribute('data-el', 'c2-gone'); return b; })() : null));
    render.defineRegion('c2.test.other', other, () => null);
    render.redraw('c2.test.focus');
    host.firstChild.focus();
    drawButton = false;
    render.redraw('c2.test.focus');
    assert.equal(hasPendingFocus(), true, 'the focus waits for its control');
    for (let i = 0; i < 40; i++) render.redraw('c2.test.other');
    assert.equal(hasPendingFocus(), false, 'the focus still waits after 40 flushes');
    render.forgetPendingFocus();
  });
} finally {
  finish();
}
