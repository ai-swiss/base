#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["studio"],"mechanism":["base-studio-workshop"]},"title":{"en":"Studio race tests (`test/cases/studio-races.mjs`): a late answer never lands on another folder, refusals are shown, plurals follow the count.","fr":"Tests des courses de Studio (`test/cases/studio-races.mjs`): une réponse tardive ne tombe jamais sur un autre dossier, les refus s'affichent, les pluriels suivent le nombre."}}
// The page of BASE Studio when answers come late, out of order, refused or never: each case drives the modules of
// ui/studio/src/ in the fake document of test/lib/fake-dom.mjs against a server stubbed in `fetch`, and checks what
// the page then holds. Run: node test/cases/studio-races.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { byDataEl, installFakeDom } from '../lib/fake-dom.mjs';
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
globalThis.window = { location: { hash: '' }, addEventListener() {}, scrollTo() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
const src = (rel) => import(pathToFileURL(path.join(SRC, rel)).href);

const messages = await src('messages.js');
const render = await src('render.js');
const { app, switchRoot } = await src('state.js');
const rpc = await src('rpc.js');
await src('shell.js');
const overlays = await src('overlays.js');
const confirmSheet = await src('components/confirm-sheet.js');
const docs = await src('docs.js');
const docsScreen = await src('screens/docs.js');
const change = await src('screens/change.js');
const folder = await src('screens/folder.js');
const folderFilter = await src('screens/folder-filter.js');
// A module that a checkpoint without the fix lacks is read as one that exports nothing: its cases then fail by name.
const runs = await src('screens/runs-compare.js').catch(() => ({}));
const changeCompare = await src('screens/change-compare.js');
const thingDetails = await src('screens/thing-details.js').catch(() => ({}));
const runsTrace = await src('screens/runs-trace.js');
const trySave = await src('screens/try-save.js');
const tryModel = await src('screens/try-model.js');
const tryTool = await src('screens/try-tool.js');
await src('screens/try.js');
const extensions = await src('extensions.js');
const contrast = await import(pathToFileURL(path.join(ROOT, 'ui', 'tokens', 'contrast.mjs')).href);

const { test, finish } = createSuite({ summary: 'STUDIO RACES', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, caseTimeoutMs: 20000 });

// A function a case needs from a module of the page, or a failure that names it.
function need(mod, name, file) {
  assert.equal(typeof mod[name], 'function', `ui/studio/src/${file} does not export ${name}`);
  return mod[name];
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

const DIGEST = (c) => 'v2:' + c.repeat(64) + '.' + 'b'.repeat(64) + '.' + 'c'.repeat(64);
const envelopeOf = (result, extra) => Object.assign({ exit: 0, refusal: null, digest: DIGEST('a'), result, columns: {} }, extra || {});
// A refusal is the object `{code, cause, message, argument}` of the envelope (Part 1, I.4).
const refusedOf = (code, cause) => ({ exit: 2, refusal: { code, cause, message: '', argument: null }, digest: DIGEST('a'), result: null, columns: {} });

// A server in place of `fetch`: `answer(tool, args, url)` returns the structured content of the program, or a promise
// of it, for POST /mcp; for any other address it returns `{ status, body }`. Returns the calls, and `restore`.
function stubServer(answer) {
  const calls = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url === '/mcp') {
      const body = JSON.parse(init.body);
      const { name, arguments: args } = body.params;
      calls.push([name, args]);
      const content = await answer(name, args, url, init);
      return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: body.id, result: { structuredContent: content } }) };
    }
    calls.push([url, null]);
    const got = await answer(null, null, url, init);
    return { ok: got.status === 200, status: got.status, statusText: '', json: async () => got.body };
  };
  return { calls, restore: () => { globalThis.fetch = before; } };
}

function freshApp() {
  app.params = {};
  app.roots = [];
  app.screen = 'folder';
  app.screenState = null;
  app.pendingEdits = [];
  app.screenCalls = [];
  app.overlays = [];
  app.confirmSheet = null;
  app.callFault = null;
  app.activeDoc = null;
  app.config = { views: [], extensions: [], messages: {} };
  app.tools = new Set(['find', 'at', 'facts', 'check', 'change', 'runs']);
  app.latestCheck = null;
  switchRoot('');
  messages.setCurrentLang('en');
}

try {
  // -------------------------------------------------------------------------------------------------------------
  // The answer of a root that is no longer shown

  await test('an answer for root A that lands after a switch to root B leaves the baseline of B alone', async () => {
    freshApp();
    let changedTo = null;
    rpc.observeCalls({ onCall: () => {}, onBaselineChanged: (d) => { changedTo = d; } });
    const lateA = deferred();
    const server = stubServer((tool, args) => (args.root === 'A' ? lateA.promise : envelopeOf({ findings: [] }, { digest: DIGEST('e') })));
    try {
      const callA = rpc.callTool('check', {}, { token: '', root: 'A' });
      await tick();
      switchRoot('B');
      await rpc.callTool('check', {}, { token: '', root: 'B' });
      assert.deepEqual([app.baseline.root, app.baseline.digest], ['B', DIGEST('e')], 'the first answer of B is its baseline');
      lateA.resolve(envelopeOf({ findings: [] }, { digest: DIGEST('d') }));
      await callA;
      assert.equal(app.baseline.digest, DIGEST('e'), 'the answer of A moved the baseline of B');
      assert.equal(app.baseline.changed, false, 'the answer of A says that the folder B changed');
      assert.equal(changedTo, null, 'the answer of A fired onBaselineChanged');
    } finally {
      server.restore();
      rpc.observeCalls({});
    }
  });

  // -------------------------------------------------------------------------------------------------------------
  // You confirm while it writes

  await test('Escape and the close button leave You confirm open while it writes', async () => {
    freshApp();
    const writing = deferred();
    overlays.openConfirmSheet({ title: 'x', onConfirm: () => writing.promise });
    const pressed = app.confirmSheet.onConfirm();
    assert.equal(app.confirmSheet.busy, true);
    assert.equal(overlays.closeTopOverlay(), false, 'Escape says it closed a dialog during the write');
    assert.ok(app.confirmSheet, 'Escape closed the sheet during the write');
    const sheet = confirmSheet.renderConfirmSheet(app.confirmSheet, app);
    const close = byDataEl(sheet, 'confirm-sheet-close')[0];
    assert.equal(close.disabled, true, 'the close button of the header stays live during the write');
    overlays.closeConfirmSheet();
    assert.ok(app.confirmSheet, 'closeConfirmSheet closed the sheet during the write');
    writing.resolve();
    await pressed;
    assert.equal(overlays.closeTopOverlay(), true, 'Escape no longer closes the sheet once the write ended');
    assert.equal(app.confirmSheet, null);
  });

  // -------------------------------------------------------------------------------------------------------------
  // Documents read out of order

  await test('a slow earlier document read never replaces a later choice, and a close during a read stays closed', async () => {
    freshApp();
    const slow = deferred();
    const server = stubServer((tool, args, url) => (url === '/docs/a' ? slow.promise : { status: 200, body: { id: 'b', title: 'B', text: 'bee' } }));
    try {
      const first = docs.openDoc('a');
      await docs.openDoc('b');
      assert.equal(app.activeDoc.id, 'b');
      slow.resolve({ status: 200, body: { id: 'a', title: 'A', text: 'ay' } });
      await first;
      assert.equal(app.activeDoc.id, 'b', 'the earlier read of a replaced the document chosen later');

      const again = deferred();
      globalThis.fetch = async () => { const got = await again.promise; return { ok: true, status: 200, json: async () => got }; };
      const reading = docs.openDoc('c');
      docs.closeDoc();
      again.resolve({ id: 'c', title: 'C', text: 'see' });
      await reading;
      assert.equal(app.activeDoc, null, 'a read that ended after a close opened the document again');
    } finally {
      server.restore();
    }
  });

  await test('a document whose read failed is read again by Reload, and its failure offers Reload', async () => {
    freshApp();
    let fail = true;
    const server = stubServer((tool, args, url) => (url === '/docs' ? { status: 200, body: { docs: [] } } : fail ? { status: 500, body: null } : { status: 200, body: { id: 'd', title: 'D', text: 'dee' } }));
    try {
      app.screen = 'docs';
      app.params = { doc: 'd' };
      await docsScreen.docsScreen.load(app);
      assert.equal(app.activeDoc.failed, true);
      const drawn = docsScreen.renderDocsScreen({}, app);
      assert.ok(drawn.querySelectorAll('button').some((b) => b.textContent === messages.t('S.chrome.reload')), 'the failed document offers no Reload');
      fail = false;
      await docsScreen.docsScreen.load(app);
      assert.equal(app.activeDoc.failed, undefined, 'Reload did not read the failed document again');
      assert.equal(app.activeDoc.text, 'dee');
    } finally {
      server.restore();
    }
  });

  // -------------------------------------------------------------------------------------------------------------
  // Plural forms

  await test('t() chooses the plural form of the count: 1 thing, 0 cas a changé, and a key with no plural form as written', () => {
    messages.setCurrentLang('en');
    assert.equal(messages.t('S.folder.count_all', { n: 1 }), '1 thing');
    assert.equal(messages.t('S.folder.count_all', { n: 2 }), '2 things');
    assert.equal(messages.t('S.runs.diff.changed', { n: 0 }), '0 cases changed');
    assert.equal(messages.t('S.folder.card.examples', { n: 1 }), '1 example');
    messages.setCurrentLang('fr');
    try {
      assert.equal(messages.t('S.folder.count_all', { n: 1 }), '1 objet');
      assert.equal(messages.t('S.runs.diff.changed', { n: 0 }), '0 cas a changé', 'French says 0 in the singular');
      assert.equal(messages.t('S.runs.diff.changed', { n: 2 }), '2 cas ont changé');
      assert.equal(messages.t('S.folder.card.examples', { n: 0 }), '0 exemple');
      assert.equal(messages.t('S.folder.count_filtered', { shown: 1, n: 1 }), '1 sur 1', 'a key with no plural form changed');
    } finally {
      messages.setCurrentLang('en');
    }
  });

  // -------------------------------------------------------------------------------------------------------------
  // Regions that fail to draw

  await test('a region that throws is reported, the others are drawn, and it is drawn again on the next flush', () => {
    render.declareRegions('b8.bad', 'b8.good', 'b8.nest');
    const reported = [];
    need(render, 'onDrawFailure', 'render.js')((err) => reported.push(err.message));
    const hostBad = doc.body.appendChild(doc.createElement('div'));
    const hostGood = doc.body.appendChild(doc.createElement('div'));
    let breaks = true;
    let goodDraws = 0;
    render.defineRegion('b8.bad', hostBad, () => { if (breaks) throw new Error('bad draw'); return 'fine'; });
    render.defineRegion('b8.good', hostGood, () => { goodDraws++; return 'good'; });
    render.redraw('b8.bad', 'b8.good');
    assert.equal(goodDraws, 1, 'a region after the one that threw was not drawn');
    assert.deepEqual(reported, ['bad draw'], 'the failure of the draw was not reported');
    breaks = false;
    render.redraw('b8.good');
    assert.equal(hostBad.textContent, 'fine', 'the region that threw was not drawn again on the next flush');
    // A draw that asks for a flush of its own: the outer flush goes on.
    const hostNest = doc.body.appendChild(doc.createElement('div'));
    render.defineRegion('b8.nest', hostNest, () => { render.redraw('b8.good'); return 'nest'; });
    render.redraw('b8.nest', 'b8.good');
    assert.equal(hostNest.textContent, 'nest');
    assert.deepEqual(reported, ['bad draw'], 'a flush inside a draw failed');
  });

  // -------------------------------------------------------------------------------------------------------------
  // Calls that take long

  await test('a read of the server that never answers ends as a timeout; a long tools/call says it is still running and is not cut', async () => {
    freshApp();
    const limits = rpc.RPC_LIMITS;
    assert.ok(limits && typeof limits.readMs === 'number' && typeof limits.stillRunningMs === 'number', 'ui/studio/src/rpc.js does not export RPC_LIMITS');
    const saved = { ...limits };
    limits.readMs = 30;
    limits.stillRunningMs = 20;
    const hang = deferred();
    const before = globalThis.fetch;
    globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
      if (init && init.signal) init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      if (url === '/mcp') hang.promise.then(resolve);
    });
    try {
      const res = await rpc.fetchDocsList('');
      assert.equal(res.ok, false);
      assert.equal(res.timedOut, true, 'a /docs read that never answers did not end as a timeout');
      const call = rpc.callTool('test', {}, { token: '', root: '' });
      await tick(60);
      assert.deepEqual(app.stillRunning, { tool: 'test' }, 'a long tools/call does not say that it is still running');
      hang.resolve({ ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: 1, result: { structuredContent: envelopeOf({}) } }) });
      const answer = await call;
      assert.equal(answer.envelope.exit, 0, 'a long tools/call was cut');
      assert.equal(app.stillRunning, null, 'the note stays once the call answered');
    } finally {
      Object.assign(limits, saved);
      globalThis.fetch = before;
    }
  });

  await test('a /studio-config whose body is null is an unread configuration, not a TypeError', async () => {
    const server = stubServer(() => ({ status: 200, body: null }));
    try {
      const cfg = await rpc.fetchStudioConfig('');
      assert.equal(cfg.unread, 200);
      assert.deepEqual(cfg.views, []);
    } finally {
      server.restore();
    }
  });

  // -------------------------------------------------------------------------------------------------------------
  // Change: which edits made a hunk

  await test('the edits that made a hunk are found by identity, with silent replays, even when an edit is removed meanwhile', async () => {
    freshApp();
    const e1 = { op: 'set_field', address: 'a', token: 'Due', value: '1' };
    const e2 = { op: 'set_field', address: 'b', token: 'Due', value: '2' };
    const e3 = { op: 'set_field', address: 'c', token: 'Due', value: '3' };
    app.pendingEdits = [e1, e2, e3];
    const gate = deferred();
    const server = stubServer(async (tool, args) => {
      await gate.promise;
      // A print of `change` (Part 1, I.5.7): its files and its unified patch.
      const hasC = args.edits.includes('"c"');
      return envelopeOf(hasC ? { witness: 'v3:' + 'c'.repeat(32), files: [{ path: 'c.md', added: 1, removed: 0 }], patch: '--- a/c.md\n+++ b/c.md\n@@ -1,0 +2 @@\n+c3\n' } : { witness: 'v3:' + 'a'.repeat(32), files: [], patch: '' });
    });
    try {
      const signature = 'c.md\nadd:c3';
      const pending = need(change, 'ownersOf', 'screens/change.js')(signature, app);
      await tick();
      app.removePendingEdit(0);
      gate.resolve();
      const owners = await pending;
      assert.deepEqual(owners, [e3], 'the owners are not the edit objects that made the hunk');
      assert.equal(app.screenCalls.length, 0, 'the replays were listed in Commands');
    } finally {
      server.restore();
    }
  });

  // -------------------------------------------------------------------------------------------------------------
  // Refused reads are said

  await test('a view that needs meta says a refused meta read, and its meta condition then passes no row', async () => {
    freshApp();
    app.config = { views: [{ id: 'v', title: 'V', columns: ['address', 'meta.status'], where: { meta: { status: 'open' } } }], extensions: [], messages: {} };
    app.params = { view: 'v' };
    const server = stubServer((tool, args) => {
      if (tool === 'check' && args.packages) return envelopeOf({ packages: [] });
      if (tool === 'check') return envelopeOf({ findings: [], counts: { parts: 1 }, semantic_tree_hash: 'h' });
      if (tool === 'find') return envelopeOf({ found: [['a.md#x', 'rule', '.', 'X', 1, 0, [], 0, 0, null]] }, { columns: {} });
      if (tool === 'facts' && args.relations.includes('meta')) return refusedOf('R09', 'defect');
      return envelopeOf({ lines: [] });
    });
    try {
      const state = await folder.loadFolderScreen(app);
      assert.ok(state.activeView, 'the view did not load');
      assert.ok(state.error && state.error.code === 'R09', 'the refusal of the meta read was dropped');
    } finally {
      server.restore();
    }
    const things = [{ address: 'a.md#x', kind: 'rule', part: '.' }];
    const view = { where: { meta: { status: 'open' } } };
    assert.deepEqual(folderFilter.filterThingsForView(things, view, [], {}, ''), [], 'meta rows read and empty let every row through the meta condition');
    assert.equal(folderFilter.filterThingsForView(things, view, null, {}, '').length, 1, 'rows the server already filtered by meta were dropped');
  });

  await test('Compare with skips a way of working whose read was refused, and says so', async () => {
    freshApp();
    const run = (cases) => ({ semantic_tree_hash: 'h', cases });
    const selected = run([{ id: '1', item: { way_of_working: 'w', opened_files: ['x.md'] } }, { id: '2', item: { way_of_working: 'v', opened_files: ['y.md'] } }]);
    const other = run([]);
    app.latestCheck = { result: { semantic_tree_hash: 'h' } };
    const server = stubServer((tool, args) => (JSON.stringify(args.address).includes('"w"') || args.address === 'w' ? refusedOf('R02', 'names nothing') : envelopeOf({ texts: [{ address: 'y.md' }] })));
    try {
      const needs = await need(runs, 'loadCompareNeeds', 'screens/runs-compare.js')({ selectedRun: selected, compareRun: other }, app);
      assert.deepEqual(needs.openedNotNeeded, [], 'a refused read listed every opened file as not needed');
      assert.equal(needs.unread.length, 1, 'the refused read is not said');
      assert.equal(needs.unread[0].way, 'w');
      assert.equal(needs.unread[0].refusal.code, 'R02');
    } finally {
      server.restore();
    }
  });

  await test('a trace blob whose answer has no result is said as a refusal, never left pending', async () => {
    freshApp();
    const readBlob = need(runsTrace, 'readBlob', 'screens/runs-trace.js');
    const server = stubServer(() => envelopeOf(undefined));
    try {
      const got = await readBlob('r1', 'sha256:x', app);
      assert.ok(got.refusal, 'an answer with no result did not become a refusal');
    } finally {
      server.restore();
    }
  });

  // -------------------------------------------------------------------------------------------------------------
  // Save as example

  await test('Save as example puts the row under the examples table of the tool, never under a later table', async () => {
    freshApp();
    window.location.hash = '';
    const body = [
      '#### Tool: price',
      'Input: size',
      'Script: price.py',
      '',
      '| size | gives |',
      '| --- | --- |',
      '| 1 | 10 |',
      '',
      'Notes:',
      '',
      '| unit | factor |',
      '| --- | --- |',
      '| m | 1 |',
    ].join('\n');
    const server = stubServer((tool, args) => {
      if (tool === 'at') {
        return envelopeOf({ address: 'p.md#price', kind: 'tool', first: 10, last: 22, examples: [['p.md#price[1]', '1', '10']], fields: [['Input', 'size', 11]], texts: [{ address: 'p.md#price', first: 10, last: 22, text: body }] });
      }
      if (tool === 'facts') {
        return envelopeOf({ lines: [['row', 'p.md#price', 14, 'header', 'size', 'gives'], ['row', 'p.md#price', 16, 'row', '1', '10'], ['row', 'p.md#other', 20, 'header', 'unit', 'factor']] });
      }
      throw new Error('unexpected call ' + tool);
    });
    try {
      // The inputs of a run are [name, value] (Part 1, I.5.10).
      const state = { mode: 'tool', resultEnv: { ok: true, result: { executed: 'yes', output: '20', inputs: [['size', '2']] } }, resultArgs: { address: 'p.md#price', values: ['2'] }, saving: false };
      await trySave.openSave(state, app);
      const edit = app.pendingEdits[app.pendingEdits.length - 1];
      assert.ok(edit && edit.op === 'add_example', 'no example was staged');
      const lines = edit.text.split('\n');
      assert.equal(lines[7], '| 2 | 20 |', 'the row is not under the last row of the examples table:\n' + edit.text);
      assert.equal(lines.filter((l) => l === '| 2 | 20 |').length, 1);
      assert.equal(lines[lines.length - 1], '| m | 1 |', 'the row went under the later table:\n' + edit.text);
    } finally {
      server.restore();
    }
  });

  // -------------------------------------------------------------------------------------------------------------
  // Answers that a later choice has overtaken

  await test('the keys of a table read for an earlier address never replace those of the table now typed', async () => {
    freshApp();
    const slow = deferred();
    // `at` gives the table (Part 1, I.5.3) and `facts` its key field and rows, which the page reads with it.
    const entryOf = (addr) => ({ address: addr, label: 'table', title: 'T', when: null, file: addr.split('#')[0], texts: [] });
    const factsOf = (addr, key) => [
      ['object', addr, 'information', '.', addr.split('#')[0], 1, 4, ''],
      ['field', addr, 'Table', key, 1],
      ['row', addr, 2, 'header', key, 'v'],
      ['row', addr, 3, 'row', 'x', '1'],
    ];
    const server = stubServer((tool, args) => {
      if (tool === 'facts') return envelopeOf({ lines: [...factsOf('old.md#t', 'o'), ...factsOf('new.md#t', 'n')] });
      return JSON.stringify(args.address).includes('old.md') ? slow.promise : envelopeOf(entryOf('new.md#t'));
    });
    try {
      const state = { query: 'old.md#t', rowKeys: null };
      const first = tryModel.fetchRowKeys(state, app);
      state.query = 'new.md#t';
      await tryModel.fetchRowKeys(state, app);
      slow.resolve(envelopeOf(entryOf('old.md#t')));
      await first;
      assert.equal(state.rowKeys && state.rowKeys.table, 'new.md#t', 'the keys of the earlier table replaced those of the table now typed');
    } finally {
      server.restore();
    }
  });

  await test('the tool typed is not read once the screen that typed it has gone', async () => {
    freshApp();
    const server = stubServer(() => envelopeOf({ entries: [] }));
    try {
      const state = { toolAddress: '', toolDebounce: null, toolEntry: null, toolEntryAddress: '', toolLoading: false, effectConfirmed: false };
      app.screenState = state;
      const host = doc.createElement('div');
      host.replaceChildren(...tryTool.renderToolInputs(state, app).filter(Boolean));
      const input = host.querySelector('#try-input-tool');
      for (const fn of input.listeners.input) fn({ target: { value: 'p.md#price' } });
      app.screenState = { other: true };
      await tick(400);
      assert.equal(server.calls.length, 0, 'the tool was read after its screen had gone');
    } finally {
      server.restore();
    }
  });

  // -------------------------------------------------------------------------------------------------------------
  // Extensions

  await test('an extension read is sent with the root of the page, never a root of its own', async () => {
    freshApp();
    const server = stubServer(() => envelopeOf({}));
    try {
      await extensions.answerExtensionMessage({ id: 1, op: 'read', tool: 'find', arguments: { folder: 'elsewhere', root: 'elsewhere', all: true } }, { id: 'x' });
      assert.equal(server.calls[0][1].folder, undefined, 'the folder an extension gave was sent');
      assert.equal(server.calls[0][1].root, undefined, 'the root an extension gave was sent');
    } finally {
      server.restore();
    }
  });

  await test('two quick comparisons: the button waits, and an answer for a revision no longer asked is dropped', async () => {
    freshApp();
    const slow = deferred();
    const server = stubServer((tool, args) => (JSON.stringify(args.from).includes('old') ? slow.promise : envelopeOf({ files_changed: ['new.md'] })));
    try {
      const state = { compareFrom: 'old', compareEnv: null, compareRefusal: null, noGitYet: false };
      const compareNow = need(changeCompare, 'compareNow', 'screens/change-compare.js');
      const first = compareNow(state, app);
      assert.equal(state.comparing, true, 'the first comparison is not marked as running');
      state.compareFrom = 'new';
      await compareNow(state, app);
      assert.equal(server.calls.length, 1, 'a second comparison was sent while the first ran');
      slow.resolve(envelopeOf({ files_changed: ['old.md'] }));
      await first;
      assert.equal(state.compareEnv, null, 'the answer for a revision the field no longer names was shown');
      assert.equal(state.comparing, false);
    } finally {
      server.restore();
    }
  });

  await test('a frame that loads again gets a new port, and the port of the load before is closed', async () => {
    freshApp();
    const ports = [];
    const wrap = extensions.renderExtensionFrame({ id: 'x', slot: 'top-tab', label: 'X' }, {});
    const iframe = wrap.querySelector('iframe');
    iframe.contentWindow = { postMessage: (msg, origin, transfer) => ports.push(transfer[0]) };
    for (const fn of iframe.listeners.load) fn({});
    for (const fn of iframe.listeners.load) fn({});
    assert.equal(ports.length, 2, 'the second load got no port');
    const answers = [];
    ports[0].onmessage = (ev) => answers.push(['first', ev.data.id]);
    ports[1].onmessage = (ev) => answers.push(['second', ev.data.id]);
    ports[0].postMessage({ id: 7, op: 'nothing' });
    await tick(30);
    assert.deepEqual(answers, [], 'a request on the port of the first load was answered after the second load');
    for (const p of ports) p.close();
  });

  await test('Details lists the members of the answer by a pure function of the answer and the titles', () => {
    const shownMembers = need(thingDetails, 'shownMembers', 'screens/thing-details.js');
    const entry = { address: 'r', title: 'R', raw: { description: 'R', delivered_to: 2, candidate_for: 3, texts: [], links: [['cites', 'a'], ['cites', 'b']], rule_references: [['a', 'rule']], references: [[4, 1, 2, 'link', 'a']], empty: [] } };
    const { members, citedLines } = shownMembers(entry, {});
    // An empty list says nothing and has no row (C2, R0049).
    assert.deepEqual(members.map(([k]) => k), ['delivered_to', 'links', 'rule_references']);
    assert.deepEqual(members.find(([k]) => k === 'links')[1], [['cites', 'b']]);
    assert.deepEqual([...citedLines], [['a', [4]]]);
  });

  await test('the comparison of needs is a pure function of the run and of what each way of working needs', () => {
    const compareNeedsOf = need(runs, 'compareNeedsOf', 'screens/runs-compare.js');
    const run = { cases: [{ item: { way_of_working: 'w', opened_files: ['a.md', 'x.md'] } }, { item: { way_of_working: 'v', opened_files: ['z.md'] } }] };
    assert.deepEqual(compareNeedsOf(run, new Map([['w', new Set(['a.md', 'b.md'])]])), { neededNotOpened: ['b.md'], openedNotNeeded: ['x.md'] });
  });

  // -------------------------------------------------------------------------------------------------------------
  // Contrast

  await test('every pair of tokens a diff line draws is measured or declared decorative with its reason', () => {
    const pairs = contrast.PAIRS.map((p) => p.slice(0, 2).join(' on '));
    for (const pair of ['--add-mark on --add-bg', '--del-mark on --del-bg', '--muted on --add-bg', '--muted on --del-bg', '--muted on --danger-bg']) {
      assert.ok(pairs.includes(pair), `ui/tokens/contrast.mjs does not list ${pair}`);
    }
    for (const p of contrast.PAIRS.filter((x) => x[0].endsWith('-mark'))) {
      assert.ok(p[2] === 0 && typeof p[3] === 'string' && /decorative/.test(p[3]) && p[3].length > 40, `${p[0]} on ${p[1]} is not declared decorative with its reason`);
    }
  });
} finally {
  finish();
}
