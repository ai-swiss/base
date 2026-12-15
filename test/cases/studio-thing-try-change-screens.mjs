#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["studio"],"mechanism":["base-studio-workshop","preview-then-write-edits"]},"title":{"en":"Studio Thing, Try and Change tests (`test/cases/studio-thing-try-change-screens.mjs`).","fr":"Tests des écrans Chose, Essayer et Modifications de Studio (`test/cases/studio-thing-try-change-screens.mjs`)."}}
// What a person sees on the screens Thing, Try and Changes of BASE Studio: each case draws a part of the page in the
// fake document of test/lib/fake-dom.mjs, against a server stubbed in `fetch` where it calls one, and checks the
// words, the controls and their order. Run: node test/cases/studio-thing-try-change-screens.mjs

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
installFakeDom();
globalThis.window = { location: { hash: '' }, addEventListener() {}, removeEventListener() {}, scrollTo() {}, innerWidth: 1280, innerHeight: 900, matchMedia: () => ({ matches: false, addEventListener() {} }) };
const src = (rel) => import(pathToFileURL(path.join(SRC, rel)).href);
// A module or a name that a checkpoint without the fix lacks is read as one that exports nothing: its cases then fail
// by name instead of stopping the suite.
const srcOrNone = (rel) => src(rel).catch(() => ({}));

const messages = await src('messages.js');
const { t } = messages;
const { app, switchRoot } = await src('state.js');
await src('shell.js');
const documentDiff = await src('components/document-diff.js');
const change = await src('screens/change.js');
const changeCompare = await src('screens/change-compare.js');
const changeImpact = await src('screens/change-impact.js');
const diff = await src('diff.js');
const tryModel = await src('screens/try-model.js');
const tryRail = await src('screens/try-rail.js');
const tryRequest = await src('screens/try-request.js');
const tryTool = await src('screens/try-tool.js');
const tryAnswer = await src('screens/try-answer.js');
const tryTests = await src('screens/try-tests.js');
const tryScreen = await src('screens/try.js');
const thingLinks = await src('screens/thing-links.js');
const thingText = await src('screens/thing-text.js');
const thingDetails = await src('screens/thing-details.js');
const thingMiddle = await src('screens/thing-middle.js');
const thing = await src('screens/thing.js');

const { test, finish } = createSuite({ summary: 'STUDIO THING TRY CHANGE SCREENS', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, caseTimeoutMs: 20000 });

function need(mod, name, file) {
  assert.equal(typeof mod[name], 'function', `ui/studio/src/${file} does not export ${name}`);
  return mod[name];
}

const textOf = (node) => (node ? node.textContent : '');
const all = (root, pred) => findAll(root, (n) => n.tagName !== '#text' && pred(n));
const tagged = (root, tag) => all(root, (n) => String(n.tagName).toLowerCase() === tag);
const withClass = (root, cls) => all(root, (n) => n.classList.contains(cls));
const DIGEST = 'v2:' + 'a'.repeat(64) + '.' + 'b'.repeat(64) + '.' + 'c'.repeat(64);

function freshApp() {
  app.params = {};
  app.roots = [];
  app.screen = 'change';
  app.screenState = null;
  app.pendingEdits = [];
  app.screenCalls = [];
  app.overlays = [];
  app.confirmSheet = null;
  app.callFault = null;
  app.config = { views: [], extensions: [], messages: {} };
  app.tools = new Set(['find', 'at', 'facts', 'check', 'change', 'runs', 'run', 'test']);
  app.latestCheck = null;
  switchRoot('');
  messages.setCurrentLang('en');
}

const hunkOf = (text) => ({ index: 0, added: 1, removed: 0, lines: [{ type: 'add', oldLine: null, newLine: 1, text }] });

function changeState(writes) {
  return {
    previewEnv: { ok: true, digest: DIGEST, result: { writes, expect: DIGEST } },
    refusal: null,
    notice: null,
    selectedHunk: null,
    compareFrom: '',
    compareEnv: null,
    compareRefusal: null,
    noGitYet: false
  };
}

try {
  // -------------------------------------------------------------------------------------------------------------
  // Changes

  await test('the difference names every file the change writes, a file with no line to show with its reason (F028)', () => {
    freshApp();
    const files = [
      { path: 'policy.md', status: 'changed', hunks: [hunkOf('## Group deposit')] },
      { path: 'reception/INDEX.md', status: 'changed', hunks: [] },
      { path: 'old.md', status: 'removed', hunks: [] },
      { path: 'notes.md', status: 'changed', hunks: [] }
    ];
    const root = documentDiff.renderDocumentDiff({ files, interactive: true });
    const named = withClass(root, 'diff-file-header').map(textOf);
    assert.deepEqual(named, ['policy.md', 'reception/INDEX.md', 'old.md', 'notes.md'], 'a file the preview writes is not named in the difference');
    const reasons = byDataEl(root, 'diff-file-reason').map(textOf);
    assert.deepEqual(reasons, [t('S.diff.file_page'), t('S.diff.file_removed'), t('S.diff.file_no_lines')]);
  });

  await test('with one edit Changes offers one way to throw it away: its own bordered Discard, no Discard all, no Discard per hunk (F029, F030)', () => {
    freshApp();
    app.pendingEdits = [{ op: 'set_field', address: 'policy.md#deposit', token: 'title', values: ['Group deposit'] }];
    const state = changeState([{ path: 'policy.md', status: 'changed', hunks: [hunkOf('## Group deposit'), Object.assign(hunkOf('[Group deposit](#group-deposit)'), { index: 1 })] }]);
    const screen = change.renderChangeScreen(state, app);
    assert.equal(byDataEl(screen, 'diff-discard-all').length, 0, 'Discard all with one edit');
    assert.equal(byDataEl(screen, 'diff-hunk-discard').length, 0, 'a Discard per hunk of one edit: the hunks of a new title only make sense together');
    const own = byDataEl(screen, 'change-edit-discard');
    assert.equal(own.length, 1, 'the edit has not its own Discard');
    assert.equal(textOf(own[0]), t('S.diff.discard'), 'the edit and the hunks do not use one verb');
    assert.ok(own[0].classList.contains('btn') && !own[0].classList.contains('btn-ghost'), 'the Discard of the edit is bare text, not the quiet bordered tier');
  });

  await test('from two edits on, Discard all stands on the row of Preview and Write, bordered, and each hunk has its Discard (F029, F030)', () => {
    freshApp();
    app.pendingEdits = [
      { op: 'set_field', address: 'a.md#x', token: 'Due', values: ['2027-05-01'] },
      { op: 'set_field', address: 'b.md#y', token: 'Due', values: ['2027-06-01'] }
    ];
    const state = changeState([
      { path: 'a.md', status: 'changed', hunks: [hunkOf('Due: 2027-05-01')] },
      { path: 'b.md', status: 'changed', hunks: [hunkOf('Due: 2027-06-01')] }
    ]);
    const screen = change.renderChangeScreen(state, app);
    const all = byDataEl(screen, 'diff-discard-all');
    assert.equal(all.length, 1, 'Discard all is not offered once');
    assert.ok(!all[0].classList.contains('btn-ghost'), 'Discard all is bare text');
    const row = all[0].parentNode;
    assert.ok(byDataEl(row, 'change-btn-preview').length === 1, 'Discard all is not on the row of Preview and Write');
    assert.equal(byDataEl(screen, 'diff-hunk-discard').length, 2);
  });

  await test('a comparison opens with what was compared and how many files differ (F034)', () => {
    freshApp();
    const render = need(changeCompare, 'renderCompareResult', 'screens/change-compare.js');
    // The files of a print of `change` with `from` (Part 1, I.5.7), as envelope.js reads them with the patch.
    const one = render({ writes: [{ path: 'season.md', status: 'new', hunks: [] }] }, 'HEAD~1');
    assert.equal(textOf(tagged(one, 'p')[0]), 'Since HEAD~1: 1 file differs.');
    const two = render({ writes: [{ path: 'a.md', status: 'changed', hunks: [] }, { path: 'b.md', status: 'changed', hunks: [] }] }, '');
    assert.equal(textOf(tagged(two, 'p')[0]), 'Since the last revision: 2 files differ.');
  });

  await test('a folder with no revision says so alone, with no field and no Compare to press (R0082)', async () => {
    freshApp();
    const before = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      // R04 `not read`, argument the reference (Part 1, I.3.3), as the object of the envelope (I.4).
      const content = { exit: 2, refusal: { code: 'R04', cause: 'not read', message: '', argument: 'rev:HEAD' }, digest: DIGEST, result: null, columns: {} };
      return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: body.id, result: { structuredContent: content } }) };
    };
    try {
      const state = changeState([]);
      await changeCompare.loadComparison(state, app);
      const form = changeCompare.compareRegion(state, app);
      assert.equal(tagged(form, 'input').length, 0, 'the field of a revision is offered on a folder with none');
      assert.equal(tagged(form, 'button').length, 0, 'Compare is offered on a folder with no revision');
      assert.ok(textOf(form).includes(t('S.change.no_git')));
      // A revision typed that does not exist keeps the field, so that it can be typed again.
      state.compareFrom = 'nope';
      state.noRevision = false;
      await changeCompare.compareNow(state, app);
      const again = changeCompare.compareRegion(state, app);
      assert.equal(tagged(again, 'input').length, 1, 'the field went after a revision that does not exist');
    } finally {
      globalThis.fetch = before;
    }
  });

  await test('a new title that moves its deliveries is one line, not a gain and a loss that cancel out (R0083)', () => {
    freshApp();
    const items = need(changeImpact, 'impactItems', 'screens/change-impact.js');
    const edits = [{ op: 'set_field', address: 'policy.md#deposit', token: 'title', values: ['Group deposit'] }];
    // The reach block of the print (Part 1, I.5.7): `reach` per delivery target, `things` added and removed.
    const reach = [{ x: 'reception', gained: ['a', 'b', 'c'], lost: ['d', 'e', 'f'] }];
    const moved = items({ files: [{ path: 'policy.md', added: 1, removed: 1 }], reach, things: { added: ['x'], removed: ['y'] } }, edits);
    assert.deepEqual(moved, [t('S.change.impact.files', { n: 1 }), t('S.change.impact.title_moves', { n: 3 })]);
    const real = items({ reach: [{ x: 'reception', gained: ['a', 'b'], lost: ['c'] }] }, []);
    assert.deepEqual(real, [t('S.change.impact.gained', { n: 2 }), t('S.change.impact.lost', { n: 1 })]);
  });
  // -------------------------------------------------------------------------------------------------------------
  // Try

  await test('the Commands list holds the command of a call of Try as the command line reads it, and none for a read of the runs (F223, R1032)', async () => {
    freshApp();
    const rpc = await src('rpc.js');
    const before = globalThis.fetch;
    /** @type {string[]} */
    const sent = [];
    /** @param {string} _url @param {{ body: string }} init */
    const answer = async (_url, init) => {
      const body = JSON.parse(init.body);
      sent.push(body.params.name);
      return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: body.id, result: { structuredContent: { exit: 0, refusal: null, digest: DIGEST, result: {}, columns: {} } } }) };
    };
    globalThis.fetch = /** @type {any} */ (answer);
    try {
      await rpc.callTool('runs', { action: 'list' }, { token: '' });
      await rpc.callTool('run', { address: 'pricing/SKILL.md#tool-calc', values: ['2', '-1'], expect: 'v2:a' }, { token: '' });
      assert.deepEqual(sent, ['runs', 'run'], 'both calls reached the server');
      assert.deepEqual(app.screenCalls.map((/** @type {{ command: string }} */ c) => c.command), ['base run --expect v2:a -- pricing/SKILL.md#tool-calc 2 -1']);
    } finally {
      globalThis.fetch = before;
    }
  });

  await test('the modes of Try fold behind one button that names the mode shown, and open from it (F021)', () => {
    freshApp();
    const state = tryModel.initialState(null, '');
    const nodes = [tryRail.renderRail(state, app)].flat(3).filter(Boolean);
    const toggle = nodes.find((n) => n.getAttribute && n.getAttribute('data-el') === 'try-rail-toggle');
    assert.ok(toggle, 'no button folds the modes of Try');
    assert.equal(nodes.indexOf(toggle), 0, 'the button that folds the modes does not come first, before the modes it folds');
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(textOf(toggle), t('S.try.mode_toggle', { mode: t('S.try.nav.walk') }));
    toggle.click();
    assert.equal(state.railOpen, true, 'the button does not open the modes');
  });

  await test('every mode of Try has its help beside its heading (R0064)', () => {
    freshApp();
    const help = need(tryScreen, 'modeHelp', 'screens/try.js');
    for (const mode of Object.keys(tryModel.MODES)) assert.ok(help(mode), `the mode ${mode} has no help`);
  });

  await test('the field of an address shows an address of this folder as its example, before the chips (F023, R0070)', () => {
    freshApp();
    app.cachedThings = [{ address: 'reception/group-booking', kind: 'way of working', title: 'Group booking' }];
    const state = tryModel.initialState(null, '');
    const parts = [tryRequest.renderRequestInputs(state, app, 'walk')].flat(3).filter(Boolean);
    const field = parts.flatMap((p) => tagged(p, 'input'))[0];
    assert.equal(field.getAttribute('placeholder'), t('S.try.address_example', { address: 'reception/group-booking' }));
    const firstField = parts.findIndex((p) => tagged(p, 'input').length > 0);
    const firstChips = parts.findIndex((p) => withClass(p, 'filter-chip').length > 0);
    assert.ok(firstField < firstChips, 'the chips stand before the field they fill');
    app.cachedThings = [];
  });

  await test('the chip of an example sentence shows the whole sentence (F025)', () => {
    freshApp();
    const state = tryModel.initialState(null, '');
    const sentence = 'A school class wants to reserve beds for the first weekend of October';
    state.sampleRequests = [sentence];
    const parts = [tryRequest.renderRequestInputs(state, app, 'words')].flat(3).filter(Boolean);
    const chips = parts.flatMap((p) => withClass(p, 'filter-chip'));
    assert.deepEqual(chips.map(textOf), [sentence]);
  });

  await test('Check row waits for a value of each key column and refuses a comma or a bracket, and says why (F024, R1141)', () => {
    freshApp();
    const state = tryModel.initialState({ mode: 'row', query: 'prices.md#rates' }, '');
    state.rowKeys = { table: 'prices.md#rates', columns: [{ name: 'Category', options: [] }, { name: 'Season', options: [] }] };
    state.values = 'youth\n';
    assert.equal(tryModel.canRun(state), false, 'Check row runs with a key column empty: the program would answer the whole table');
    assert.deepEqual(tryModel.rowProblem(state), { key: 'S.try.row_value_needed', vars: { column: 'Season' } });
    state.values = 'youth\nsummer';
    assert.equal(tryModel.canRun(state), true);
    state.values = 'youth,adult\nsummer';
    assert.equal(tryModel.canRun(state), false, 'a value with a comma is sent and changes the address of the row');
    assert.equal(tryModel.rowProblem(state).key, 'S.try.row_value_refused');
  });

  await test('the run of a tool puts its output first and says no more than that the script ran when it declares no effect (F026)', () => {
    freshApp();
    const render = need(tryAnswer, 'renderRunResult', 'screens/try-answer.js');
    const res = { executed: 'yes', script: 'calc.mjs', inputs: [['nights', 'n', '8']], code: 0, output: 'total=1376 CHF\n' };
    const node = render(res);
    const first = node.childNodes.filter((n) => n.tagName !== '#text');
    assert.equal(textOf(first[0]), t('S.try.run.executed_plain'));
    assert.equal(first[1].getAttribute('data-el'), 'try-run-output', 'the output is not right under the sentence');
    assert.ok(textOf(first[1]).includes('total=1376 CHF'));
    const details = tagged(node, 'details')[0];
    assert.ok(details && textOf(details).includes('calc.mjs'), 'the script is not in the folded detail');
  });

  await test('the walk opens with one sentence of what an assistant reads, and the raw answer closes it (F022, R0067)', async () => {
    freshApp();
    const entry = { address: 'w', kind: 'way of working', raw: { walk: [[1, 'face', '.', 'AGENTS.md', 10, 100, ''], [2, 'way of working', 'w', 'w.md', 5, 50, '']], delivered: [['r', 'Rule', 'delivered']] } };
    const lead = need(tryAnswer, 'walkLead', 'screens/try-answer.js')(entry);
    assert.equal(textOf(lead), t('S.try.walk_lead', { n: 2 }));
    const parts = (await src('screens/thing-tabs.js')).renderWayTab(entry, app);
    const last = parts[parts.length - 1];
    assert.ok(withClass(last, 'call-details').length > 0 || last.classList.contains('call-details'), 'the raw answer does not close the walk');
  });

  await test('the witness of a call is offered for a tool with an effect only, after its tick (R0066)', () => {
    freshApp();
    const state = tryModel.initialState({ mode: 'tool', address: 't' }, '');
    state.toolEntry = { raw: { fields: [] } };
    const plain = [tryTool.renderToolInputs(state, app)].flat(3).filter(Boolean);
    assert.equal(plain.flatMap((p) => withClass(p, 'witness-details')).length, 0, 'a tool with no effect offers a witness');
    state.toolEntry = { raw: { fields: [['Effect', 'writes the bookings file']] } };
    const host = [tryTool.renderToolInputs(state, app)].flat(3).filter(Boolean);
    const tool = host.find((n) => n.getAttribute && n.getAttribute('data-region') === 'try.tool');
    const kids = tool.childNodes.filter((n) => n.tagName !== '#text');
    const at = (cls) => kids.findIndex((k) => k.classList.contains(cls) || withClass(k, cls).length > 0);
    assert.ok(at('witness-details') > at('effect-banner') && at('effect-banner') >= 0, 'the witness does not follow the tick of the effect');
  });

  await test('a verdict carries its mark, the rows that did not run come last, and a name with no word says it is English in words (R0069, R1146)', () => {
    freshApp();
    messages.setCurrentLang('fr');
    const node = tryTests.renderTestResult({ results: [['a', 'not executed'], ['b', 'passed'], ['c', 'failed']] }, { results: ['example', 'verdict'] }, app, {});
    const rows = tagged(node, 'tbody')[0].childNodes.filter((n) => n.tagName !== '#text');
    assert.deepEqual(rows.map((r) => withClass(r, 'verdict')[0].className), ['verdict verdict-ok', 'verdict verdict-bad', 'verdict verdict-none']);
    const word = tryTests.testWord('S.try.test.col.', 'zz_unknown');
    assert.ok(!word.includes('[en]') && word.endsWith(t('S.chrome.in_english')), `a name the table lacks reads ${word}`);
    messages.setCurrentLang('en');
  });

  await test('a rate is written as a percent by the platform, in the language of the page (R1147)', () => {
    const percentOf = need(tryTests, 'percentOf', 'screens/try-tests.js');
    assert.equal(percentOf(1250, 'en'), '12.5%');
    assert.equal(percentOf(1250, 'fr'), '12,5 %');
  });

  await test('the word for no way of working is one constant of Try (R1136)', () => {
    assert.equal(tryModel.NO_WAY, 'none');
  });

  // -------------------------------------------------------------------------------------------------------------
  // Thing

  await test('a link to a thing in a panel is an anchor with the address of its screen (R1130)', () => {
    freshApp();
    const link = thingLinks.thingLink('policy.md#deposit', { 'policy.md#deposit': 'Deposit' });
    assert.equal(String(link.tagName).toLowerCase(), 'a');
    assert.ok(String(link.getAttribute('href')).startsWith('#thing') && String(link.getAttribute('href')).includes('at=policy.md'));
  });

  await test('a link of a text the program did not resolve is drawn as its words, not as code (F019)', () => {
    freshApp();
    const entry = { address: 'r', kind: 'rule', raw: { texts: [{ address: 'r', text: 'Confirm in writing, see [House Policy](../policy.md#cancellation).', first: 1, lines: 1 }], references: [] } };
    const panel = thingText.renderTextTab(entry, { textMode: 'readable', shownTitle: 'R' }, app);
    assert.equal(tagged(panel, 'code').length, 0, 'the unresolved link is drawn as code');
    assert.ok(textOf(panel).includes('House Policy'));
  });

  await test('the readable text of a way of working leaves out its Use when line, which the header says (R0050)', () => {
    freshApp();
    const entry = { address: 'w', kind: 'way of working', raw: { texts: [{ address: 'w', text: '## Group booking\nUse when: a club books beds.\n\nCall the club back.', first: 1, lines: 4 }] } };
    const panel = thingText.renderTextTab(entry, { textMode: 'readable', shownTitle: 'Group booking' }, app);
    assert.ok(!textOf(panel).includes('Use when:'), 'the Use when line is said twice');
    assert.ok(textOf(panel).includes('Call the club back.'));
  });

  await test('Details says the when-sentence of a way once, and the values of an example with commas (F015, R0044)', () => {
    freshApp();
    const entry = { address: 'w', kind: 'way of working', raw: { fields: [['Use when', 'a club books beds.']], description: 'a club books beds.' } };
    const { members } = thingDetails.shownMembers(entry, {});
    assert.ok(!members.some(([k]) => k === 'description'), 'Description repeats the Use when field');
    const tool = { address: 't', kind: 'tool', raw: { examples: [['t[1,8,86]', '1\n8\n86', 'total=688 CHF']] } };
    const panel = thingDetails.renderDetailsTab(tool, { fieldDrafts: {} }, app);
    assert.ok(!textOf(panel).includes('1\n8'), 'the values of an example keep their line breaks');
    assert.ok(textOf(panel).includes('1, 8, 86'));
  });

  await test('Details leaves out an empty list and folds the fingerprints under a group of their own (R0049)', () => {
    freshApp();
    const entry = { address: 'w', kind: 'way of working', raw: { tools: [], need: 'sha256:' + 'a'.repeat(64), name: 'w' } };
    const panel = thingDetails.renderDetailsTab(entry, { fieldDrafts: {} }, app);
    const main = withClass(panel, 'facts-dl')[0];
    assert.ok(!textOf(main).includes('sha256:'), 'a fingerprint stands among the fields of the thing');
    assert.equal(byDataEl(panel, 'thing-details-technical').length, 1);
    assert.equal(thingDetails.shownMembers(entry, {}).members.some(([k]) => k === 'tools'), false, 'an empty list has a row');
  });

  await test('each way of working a rule is delivered to has its own Why, with no name to type (R0046)', () => {
    freshApp();
    const entry = { address: 'r', kind: 'rule', raw: { delivered_to: 2 } };
    const state = { facts: { ok: true, delivered: [{ rule: 'r', way: 'a' }, { rule: 'r', way: 'b' }], titles: {} }, whyTarget: '', whyResult: null };
    const parts = thingMiddle.renderRuleTab(entry, state, app).filter(Boolean);
    assert.equal(parts.flatMap((p) => byDataEl(p, 'thing-why-way')).length, 2);
  });

  await test('a draw of the rule tab writes no state of the folder when its count disagrees with the facts (R1127)', () => {
    freshApp();
    app.baseline.changed = false;
    const entry = { address: 'r', kind: 'rule', raw: { delivered_to: 3 } };
    const state = { facts: { ok: true, delivered: [{ rule: 'r', way: 'a' }], titles: {} }, whyTarget: '', whyResult: null };
    thingMiddle.renderRuleTab(entry, state, app);
    assert.equal(app.baseline.changed, false, 'the draw marked the folder changed');
  });

  await test('the hint of the editable cells stands above the table (F014)', () => {
    freshApp();
    const entry = { address: 't', kind: 'table', header: ['Category', 'Price'], rows: [{ line: 3, cells: ['youth', '54'] }], raw: {} };
    const parts = thingMiddle.renderTableTab(entry, { cellEdit: null }).filter(Boolean);
    const hint = parts.findIndex((p) => p.getAttribute && p.getAttribute('data-el') === 'thing-cell-hint');
    const grid = parts.findIndex((p) => p.getAttribute && p.getAttribute('data-el') === 'thing-table-grid');
    assert.ok(hint >= 0 && hint < grid, 'the hint is not above the table');
  });

  // -------------------------------------------------------------------------------------------------------------
  // The difference of two texts

  await test('a text that is null or undefined is an empty text, never the line "null" (R1026)', () => {
    assert.deepEqual(diff.computeLineDiff(null, 'a').map((o) => o.type + ':' + o.text), ['add:a']);
    assert.deepEqual(diff.computeLineDiff('a', undefined).map((o) => o.type + ':' + o.text), ['del:a']);
  });

  await test('a revision is passed as typed, with its prefix when it has none (R1069)', () => {
    const revisionOf = need(changeCompare, 'revisionOf', 'screens/change-compare.js');
    assert.deepEqual(['', 'HEAD~1', 'dir:/x'].map(revisionOf), ['rev:HEAD', 'rev:HEAD~1', 'dir:/x']);
  });
} finally {
  finish();
}
