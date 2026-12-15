#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["studio"],"mechanism":["base-studio-workshop","declarative-views-sandboxed-extensions"]},"title":{"en":"Studio Folder tests (`test/cases/studio-folder-screens.mjs`): the terms of the register, the French sentences, the look rules.","fr":"Tests de l'écran Dossier de Studio (`test/cases/studio-folder-screens.mjs`): les termes du registre, les phrases françaises, les règles d'aspect."}}
// What a person meets on Page 0, the Folder, the top bar and the shared components of BASE Studio: each case draws a
// module of ui/studio/src/ in the fake document of test/lib/fake-dom.mjs, or calls its pure part, and checks what a
// person or a screen reader would get. Run: node test/cases/studio-folder-screens.mjs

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
globalThis.window = { location: { hash: '' }, innerWidth: 1280, addEventListener() {}, scrollTo() {}, scrollBy() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), history: { replaceState() {}, state: null } };
const src = (rel) => import(pathToFileURL(path.join(SRC, rel)).href);
// A module that a checkpoint without the fix lacks is read as one that exports nothing: its cases then fail by name.
const maybe = (rel) => src(rel).catch(() => ({}));

const messages = await src('messages.js');
const { t } = messages;
const { app } = await src('state.js');
await src('shell.js');
const dom = await src('dom.js');
const feedback = await src('feedback.js');
const fragment = await src('fragment.js');
const helpTip = await src('components/help-tip.js');
const viewTable = await src('components/view-table.js');
const askDialog = await src('components/ask-dialog.js');
const confirmSheet = await src('components/confirm-sheet.js');
const palette = await src('components/palette.js');
const measure = await src('measure.js');
const banners = await src('banners.js');
const chrome = await src('chrome.js');
const overlays = await src('overlays.js');
const folderFilter = await src('screens/folder-filter.js');
const folderFilters = await src('screens/folder-filters.js');
const folderCards = await src('screens/folder-cards.js');
const folderWays = await src('screens/folder-ways.js');
const folderAttention = await src('screens/folder-attention.js');
const folderModel = await src('screens/folder-model.js');
const folderPackages = await src('screens/folder-packages.js');
const folder = await src('screens/folder.js');
const thingAnchor = await maybe('components/thing-anchor.js');
const aiBridge = await src('components/ai-bridge.js');
const extensions = await src('extensions.js');
const render = await src('render.js');

const { test, finish } = createSuite({ summary: 'STUDIO FOLDER SCREENS', source: new URL(import.meta.url), declares: /^ {2}await test\(/gm, caseTimeoutMs: 20000 });

const textOf = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
const tagged = (n, tag) => findAll(n, (x) => String(x.tagName).toLowerCase() === tag);
const withClass = (n, cls) => findAll(n, (x) => x.tagName !== '#text' && x.classList.contains(cls));
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const DIGEST = 'v2:' + 'a'.repeat(64) + '.' + 'b'.repeat(64) + '.' + 'c'.repeat(64);
const envOf = (result) => ({ ok: true, exit: 0, refusal: null, digest: DIGEST, result });

function freshApp(extra) {
  app.params = {};
  app.titles = {};
  app.lang = 'en';
  messages.setCurrentLang('en');
  app.tools = new Set(['find', 'check', 'facts', 'apply_write', 'run']);
  Object.assign(app, extra || {});
  return app;
}

try {
  // R1041: a pasted name with a backslash and a newline stays one YAML value on one line.
  await test('a reporter with a backslash and a newline gives one double-quoted YAML value on one line', () => {
    const file = feedback.feedbackFileText({ id: 'fb-1', slug: 'late', date: '2027-05-20', reporter: 'Lea\\B\nreported: 1999', happened: 'Late' });
    const lines = file.text.split('\n');
    const reporter = lines.filter((l) => l.startsWith('reporter:'));
    assert.equal(reporter.length, 1, 'one reporter line');
    assert.equal(reporter[0], 'reporter: "Lea\\\\B reported: 1999"');
    assert.equal(lines.filter((l) => l.startsWith('reported:')).length, 1, 'a pasted newline added a header line');
  });

  // R1043: the slug is filtered like the id, so the file stays in feedback/.
  await test('a slug ../x cannot lead the feedback file out of feedback/', () => {
    const file = feedback.feedbackFileText({ id: 'fb-1', slug: '../x', date: '2027-05-20', happened: 'Late' });
    assert.equal(file.path.includes('..'), false, file.path);
    assert.equal(file.path.includes('/', 'feedback/'.length), false, file.path);
    assert.ok(file.path.startsWith('feedback/fb-1-'), file.path);
  });

  // R1042: without a date, the day is the local day of the page, as the screen gives it.
  // At noon UTC in a zone fourteen hours ahead, the local day is the next one.
  await test('a feedback file without a date takes the local day', () => {
    const RealDate = globalThis.Date;
    const tz = process.env.TZ;
    process.env.TZ = 'Pacific/Kiritimati';
    globalThis.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : ['2027-05-20T12:00:00Z'])); }
    };
    try {
      const file = feedback.feedbackFileText({ id: 'fb-1', slug: 'x', happened: 'Late' });
      assert.ok(file.text.includes('\nreported: 2027-05-21\n'), file.text.slice(0, 80));
    } finally {
      globalThis.Date = RealDate;
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });

  // R1045: a value of `lang` is a language tag, and with the configuration read, one the page has a table for.
  await test('lang=xx" is refused by the fragment; lang=xx is refused once the configuration is read; lang=fr is kept', () => {
    const quoted = fragment.parseFragment('#folder&lang=xx%22', null);
    assert.equal(quoted.params.lang, undefined, 'lang=xx" was kept');
    assert.ok(quoted.warnings.length > 0, 'lang=xx" was not said');
    assert.equal(fragment.parseFragment('#folder&lang=xx', { views: [], extensions: [] }).params.lang, undefined, 'lang=xx kept with the configuration read');
    assert.equal(fragment.parseFragment('#folder&lang=fr', { views: [], extensions: [] }).params.lang, 'fr');
  });

  // R1023: values the program gives as text that write numbers sort by value.
  await test('a view sorts numbers given as text by their value', () => {
    const rows = [{ address: 'a', n: '10' }, { address: 'b', n: '9' }, { address: 'c', n: '-2.5' }];
    assert.deepEqual(viewTable.sortViewRows(rows, { key: 'n', desc: false }).map((r) => r.address), ['c', 'b', 'a']);
  });

  // F017: the head of a view says the labels Details gives, in the language of the page.
  await test('the known columns of a view are said with the labels of Details, translated', () => {
    assert.equal(typeof viewTable.viewColumnLabel, 'function', 'view-table.js does not export viewColumnLabel');
    messages.setCurrentLang('fr');
    assert.equal(viewTable.viewColumnLabel('address'), t('S.member.address'));
    assert.equal(viewTable.viewColumnLabel('delivered'), t('S.member.delivered'));
    assert.equal(viewTable.viewColumnLabel('meta.owner'), 'owner');
    messages.setCurrentLang('en');
  });

  // R1025, F017: a row with an address is opened by a real link in its first cell; a row without one takes no focus.
  await test('a view row with an address has a link, titled first; a row without one is not focusable', () => {
    freshApp();
    const view = { id: 'v', columns: ['address', 'kind'] };
    const rows = [{ address: 'reception#rule-a', title: 'Rule A', kind: 'rule' }, { kind: 'file' }];
    const root = viewTable.renderViewTable(view, () => rows, app);
    const trs = tagged(root, 'tr').slice(1);
    assert.equal(trs.length, 2);
    const link = tagged(trs[0], 'a')[0];
    assert.ok(link, 'the row with an address has no link');
    assert.equal(textOf(link), 'Rule A');
    assert.ok(link.getAttribute('href').includes('thing'), link.getAttribute('href'));
    assert.equal(trs[1].getAttribute('tabIndex'), null, 'a row without an address takes the focus');
    assert.equal(trs[0].getAttribute('tabIndex'), null, 'the row itself is a second tab stop beside its link');
  });

  // R1024: a group the person closed stays closed when the filter redraws the rows.
  await test('a closed group of a view stays closed at the next draw of its rows', () => {
    freshApp();
    const view = { id: 'grouped', columns: ['address'], group_by: 'kind' };
    const rows = [{ address: 'a', kind: 'rule' }, { address: 'b', kind: 'tool' }];
    const first = viewTable.renderViewTable(view, () => rows, app);
    const group = byDataEl(first, 'view-table-group')[0];
    group.open = false;
    for (const fn of group.listeners.toggle || []) fn({ currentTarget: group, target: group });
    const again = viewTable.renderViewTable(view, () => rows, app);
    const groups = byDataEl(again, 'view-table-group');
    assert.notEqual(groups[0].open, true, 'the closed group opened again');
    assert.equal(groups[1].open, true);
  });

  // R1088: the words of the filter are looked for in what the view shows, not in an inner structure of the row.
  await test('the filter of a view does not match the word object or map of an inner structure', () => {
    const things = [{ address: 'a', kind: 'rule', description: 'Deposit', part: '.' }];
    const metaRows = [{ address: 'a', key: 'owner', value: 'lea' }];
    assert.equal(folderFilter.filterThingsForView(things, { id: 'v' }, metaRows, {}, 'object').length, 0, 'object matched');
    assert.equal(folderFilter.filterThingsForView(things, { id: 'v' }, metaRows, {}, 'map').length, 0, 'map matched');
    assert.equal(folderFilter.filterThingsForView(things, { id: 'v' }, metaRows, {}, 'lea').length, 1, 'a meta value is searched');
  });

  // R1090: -findings is the same sort as findings, and says so.
  await test('the sort -findings reads as findings, most first', () => {
    assert.equal(folderFilter.sortModeOf({ params: { sort: '-findings' } }), 'findings');
    const things = [{ address: 'a', findings: 1 }, { address: 'b', findings: 3 }];
    assert.deepEqual(folderFilter.sortThings(things, 'findings').map((x) => x.address), ['b', 'a']);
  });

  // C1-1318, C1-1320: the note of a help key has one id at every draw, and the button names the term it explains.
  await test('a help button is named after its term and its note keeps one id across draws', () => {
    const one = helpTip.renderHelpTip('S.help.digest');
    const two = helpTip.renderHelpTip('S.help.digest');
    const note = (w) => withClass(w, 'help-tip-note')[0].getAttribute('id');
    assert.equal(note(one), note(two), 'the id of the note grows at each draw');
    const btn = tagged(one, 'button')[0];
    assert.notEqual(btn.getAttribute('aria-label'), t('S.help.trigger_label'), 'every help button has the same name');
    assert.ok(btn.getAttribute('aria-label').includes(t('S.help.digest_term')), btn.getAttribute('aria-label'));
  });

  // F012: the safe answer of a question is the filled one; the answer that loses is drawn quiet.
  await test('the question fills the answer that keeps, not the one that loses', () => {
    const root = askDialog.renderAskDialog({ text: 'Leave?', yes: 'Leave', no: 'Keep editing', focused: true });
    const keep = byDataEl(root, 'ask-dialog-keep')[0];
    const yes = byDataEl(root, 'ask-dialog-yes')[0];
    assert.equal(keep.classList.contains('btn-primary'), true, 'Keep editing is not filled');
    assert.equal(yes.classList.contains('btn-primary'), false, 'the answer that loses is filled');
  });

  // F011, R1016: the sheet prints which keys write beside Write, and its title is one message with its object.
  await test('You confirm says beside Write that Space or a click writes, and its title is one message', () => {
    const root = confirmSheet.renderConfirmSheet({ title: 'writing a.md', onConfirm() {} }, freshApp());
    const write = byDataEl(root, 'confirm-btn-write')[0];
    const hintId = write.getAttribute('aria-describedby');
    assert.ok(hintId, 'Write is described by no hint');
    const hint = findAll(root, (n) => n.tagName !== '#text' && n.getAttribute('id') === hintId)[0];
    assert.equal(textOf(hint), t('S.confirm.key_hint'));
    assert.equal(textOf(tagged(root, 'h2')[0]), t('S.confirm.title', { object: 'writing a.md' }));
    assert.equal((root.listeners.keydown || []).length, 0, 'the Enter guard is held twice (backdrop and page)');
  });

  // R1020: the palette goes to every screen of the bar, Docs included.
  await test('Go in the palette holds Docs', () => {
    freshApp({ config: { views: [], extensions: [] }, cachedThings: [] });
    const labels = palette.paletteOptions(app, '').map((o) => o.label);
    assert.ok(labels.includes(t('S.chrome.tab.docs')), labels.join(', '));
  });

  // R0029: every thing of the palette says its kind; an address breaks at its slashes only.
  await test('a thing of the palette says its kind, and its address is cut at / and #', () => {
    freshApp({ config: { views: [], extensions: [] }, cachedThings: [{ address: 'reception/pricing-tools/calc.mjs', kind: 'file' }] });
    const hit = palette.paletteOptions(app, 'calc').find((o) => o.id.startsWith('thing-'));
    assert.ok(hit && hit.kind, 'the hit of a file has no kind');
    const segs = dom.addressNodes('reception/pricing-tools#calc').map((n) => n.textContent);
    assert.deepEqual(segs, ['reception/', 'pricing-tools#', 'calc']);
  });

  // R1034: the fallback copy gives the focus back to the control that had it.
  await test('the fallback copy gives the focus back', async () => {
    const btn = doc.createElement('button');
    doc.body.appendChild(btn);
    btn.focus();
    doc.execCommand = () => true;
    // The fake document has no selection: select() takes the focus, as a browser's does.
    Object.getPrototypeOf(btn).select = function select() { this.focus(); };
    const clip = globalThis.navigator && globalThis.navigator.clipboard;
    try {
      assert.equal(await dom.copyText('x'), true);
      assert.equal(doc.activeElement, btn, 'the focus stayed on the textarea removed');
    } finally {
      delete doc.execCommand;
      doc.body.removeChild(btn);
      assert.equal(clip, globalThis.navigator && globalThis.navigator.clipboard);
    }
  });

  // R1051: a box that fits again keeps a name its screen gave it.
  await test('a scroll box that fits again keeps the aria-label its screen set', () => {
    const host = doc.createElement('div');
    const box = doc.createElement('div');
    box.className = 'table-scroll';
    box.setAttribute('aria-label', 'Runs');
    box.setAttribute('role', 'region');
    Object.assign(box, { scrollWidth: 100, clientWidth: 200 });
    host.appendChild(box);
    measure.markScrollRegions(host);
    assert.equal(box.getAttribute('aria-label'), 'Runs');
  });

  // R1007, F018: the banners carry their data-el; a failed call says the text is kept, a failed load offers Retry.
  await test('a failed call says the text is kept; a failed load offers Retry; every banner has its data-el', () => {
    freshApp({ fragmentWarnings: [], networkError: null, callFault: { kind: 'network' }, configUnread: 500, noticeOf: { code: 'R05', cause: 'digest' }, lastWrite: null, stillRunning: null, noticeRefusal: null });
    const nodes = banners.renderBanners(app).filter(Boolean);
    const fault = nodes.find((n) => n.getAttribute('data-el') === 'banner-network-error');
    assert.ok(textOf(fault).includes(t('S.chrome.fault_kept')), textOf(fault));
    assert.ok(nodes.some((n) => n.getAttribute('data-el') === 'banner-config-unread'), 'the config banner has no data-el');
    assert.ok(nodes.some((n) => n.getAttribute('data-el') === 'banner-notice'), 'the notice banner has no data-el');
    app.callFault = null;
    app.networkError = { kind: 'network' };
    const load = banners.renderBanners(app).filter(Boolean).find((n) => n.getAttribute('data-el') === 'banner-network-error');
    assert.ok(tagged(load, 'button').some((b) => textOf(b) === t('S.chrome.retry')), 'a failed load offers no Retry');
    app.networkError = null;
    app.configUnread = null;
    app.noticeOf = null;
  });

  // F003, F009, R0005, F004: each finding reads sentence then code, its actions sit in one row under it with the
  // assistant handoff on every finding, and the copy of its place stays on the line of the last segment.
  await test('To repair: code after the sentence, one row of actions with Copy for your assistant on every finding, the copy control bound to the path', () => {
    freshApp();
    const findings = [
      { level: 'error', code: 'E302', where: 'reception/AGENTS.md:12', message: 'm', argument: '../x.md' },
      { level: 'error', code: 'E341', where: 'reception/pricing-tools/SKILL.md:23', message: 'This script is not a file.' }
    ];
    const state = { checkEnv: envOf({ findings }), error: null, correctFinding: null };
    const zone = folderAttention.renderAttention(state, app).filter(Boolean);
    const root = doc.createElement('div');
    root.replaceChildren(...zone);
    const items = withClass(root, 'repair-item');
    assert.equal(items.length, 2);
    for (const item of items) {
      const copies = byDataEl(item, 'folder-btn-copy-assistant');
      assert.equal(copies.length, 1, 'a finding without Copy for your assistant: ' + textOf(item));
      const main = withClass(item, 'repair-main')[0];
      assert.equal(withClass(main, 'badge-code').length, 0, 'the code is still a box before the sentence');
      assert.ok(textOf(main).indexOf('(E') > textOf(withClass(main, 'repair-msg')[0]).length - 1, 'the code is not after the sentence');
    }
    assert.equal(byDataEl(items[0], 'folder-btn-correct')[0].parentNode, byDataEl(items[0], 'folder-btn-copy-assistant')[0].parentNode, 'Correct... and the handoff are not in one row');
    const copyPlace = byDataEl(items[1], 'folder-repair-copy-place')[0];
    assert.ok(copyPlace.parentNode.classList.contains('repair-place-end'), 'the copy control may wrap alone');
    assert.equal(textOf(copyPlace.parentNode), 'SKILL.md:23');
  });

  // R1084, R1085, R0054: open work names a late item in words and opens its thing by a real link; a thing with no
  // title of its own is named by its words with its path under them.
  await test('open work says how late in words and names a feedback file by what it says', () => {
    freshApp({ cachedThings: [{ address: 'feedback/fb-1.md', kind: 'file' }] });
    const state = { checkEnv: envOf({ findings: [] }), error: null, asOfDate: '2027-05-20', asOfOpen: false, findEnv: envOf({ hits: [] }), feedbackEnv: envOf({ hits: [{ address: 'feedback/fb-1.md', kind: 'file', description: 'Dinner served late' }] }), metaRows: [{ address: 'feedback/fb-1.md', key: 'reported', value: '2027-05-01' }, { address: 'feedback/fb-1.md', key: 'status', value: 'open' }] };
    const items = folderModel.buildOpenWorkItems(state);
    const root = doc.createElement('div');
    root.replaceChildren(...folderAttention.renderAttention(state, app).filter(Boolean));
    const list = byDataEl(root, 'folder-open-work-list')[0];
    if (items.length === 0) assert.fail('no open item was built from the fixture');
    const link = tagged(list, 'a')[0];
    assert.ok(link.getAttribute('href'), 'the row is no link');
    const age = withClass(list, 'open-work-age')[0];
    assert.equal(textOf(age), t('S.folder.age_days', { n: items[0].age }));
    assert.ok(/\d+ \p{L}{2,}/u.test(textOf(age)), 'the age is a bare number with a letter: ' + textOf(age));
    const thing = withClass(list, 'open-work-thing')[0];
    assert.ok(textOf(thing).startsWith('Dinner served late'), 'a feedback file is titled by its path: ' + textOf(thing));
  });

  // R0054: a package mounted at the root says so in words.
  await test('a package mounted at the root says it in words, not with a dot', () => {
    freshApp();
    const state = { packagesEnv: envOf({ packages: [{ package: 'p', tag: 'v1', mounted_in: '.', behind: 'no' }] }), packagesError: null };
    const zone = folderPackages.renderPackages(state, app);
    assert.ok(zone, 'no package zone');
    const all = textOf(zone);
    assert.ok(all.includes(t('S.folder.pkg_mounted_root')), all);
  });

  // R1086, R1087, F008: the table of the Folder: a real link per row, its own column keys, the address under the title.
  await test('a row of the Folder table opens its thing by a link, under heads of its own, with the address under the title', () => {
    freshApp();
    const table = folderCards.renderThingsTable([{ address: 'reception#confirm-dates-and-cancellation-terms', kind: 'rule', description: 'Confirm dates' }], app);
    const heads = tagged(table, 'th').map(textOf);
    assert.equal(heads.includes(t('S.start.title')), false, 'a head borrows the label of the Start form');
    assert.equal(heads.includes(t('S.folder.sort.address')), false, 'a head borrows a sort option');
    const row = tagged(table, 'tr')[1];
    assert.equal(row.getAttribute('tabIndex'), null, 'the row is a tab stop beside its link');
    const link = tagged(row, 'a')[0];
    assert.ok(link && textOf(link) === 'Confirm dates', 'no link titled first');
    assert.ok(withClass(row, 'addr-seg').length >= 2, 'the address is not cut at its hash');
  });

  // C1-1324, C1-1325, C1-1326, R1097: ways grouped by part once; a heading says its count in words; the cards take an
  // options object; the prompt button is a component.
  await test('a part heading says its count in a message, in its own element', () => {
    freshApp();
    const ways = [{ address: 'a/w1', kind: 'way of working', part: 'a' }, { address: 'b/w2', kind: 'way of working', part: 'b' }, { address: 'b/w3', kind: 'way of working', part: 'b' }];
    const state = { findEnv: envOf({ hits: ways }) };
    const zone = folderWays.renderWays(state, app);
    const heads = tagged(zone, 'h3').filter((h) => h.classList.contains('part-group-head'));
    assert.equal(heads.length, 2, 'parts are not headed by part-group-head');
    const count = withClass(heads[1], 'part-group-count')[0];
    assert.equal(textOf(count), t('S.folder.part_group_count', { n: 2 }));
  });

  // R1092: the layout switch is a group named by its own message.
  await test('the layout switch is named by its own message', () => {
    freshApp();
    const count = doc.createElement('span');
    const tb = folderFilters.renderToolbar(app, count);
    const group = findAll(tb.node, (n) => n.tagName !== '#text' && n.getAttribute('role') === 'group')[0];
    assert.equal(group.getAttribute('aria-label'), t('S.folder.layout_label'));
    assert.ok(findAll(tb.node, (n) => n.tagName === 'label' && n.getAttribute('for') === 'folder-sort-select').length === 1, 'the sort has no visible name');
  });

  // R1102: telling which regions a key draws does not change the state of the page.
  await test('viewRegions answers without clearing the flag that keeps the side panel open', () => {
    freshApp({ keepFolderFiltersOpen: true });
    folder.folderScreen.viewRegions(['part'], app);
    assert.equal(app.keepFolderFiltersOpen, true);
    app.keepFolderFiltersOpen = false;
  });

  // R1094: the name of Page 0 is taken from the root name as text.
  await test('the title of Page 0 is the last segment of the root name given as text', () => {
    assert.equal(folderModel.page0TitleName('/srv/huts/Hut'), 'Hut');
    assert.equal(folderModel.startTitleOf({ startTitle: null }, '/srv/huts/Hut'), 'Hut');
  });

  // R1093, R1085: one helper names an address, one component links to a thing.
  await test('one helper names an address and one component links to a thing', () => {
    assert.equal(typeof thingAnchor.thingName, 'function', 'components/thing-anchor.js does not export thingName');
    freshApp({ titles: { '.': 'Hut', 'a/x': 'Rule X' } });
    assert.equal(thingAnchor.thingName('.', app.titles), 'Hut');
    assert.equal(thingAnchor.thingName('a/x', app.titles), 'Rule X');
    assert.equal(thingAnchor.thingName('.', {}), t('S.reason.root'));
    const a = thingAnchor.thingAnchor('a/x', app, { class: 'k' }, 'Rule X');
    assert.equal(a.tagName, 'a');
    assert.ok(a.getAttribute('href').includes('at=a%2Fx') || a.getAttribute('href').includes('at=a/x'), a.getAttribute('href'));
  });

  // R1012, R1013, R1011, R0030, R0017, R0018: the bar's panels.
  await test('the health panel is a group with a sentence, has no copy without a digest, and the menu has no second help entry', () => {
    freshApp({ screen: 'folder', screenState: { page0: false }, roots: ['.'], rootTitles: {}, config: { views: [], extensions: [] }, latestCheck: envOf({ findings: [] }), healthPopoverOpen: true, menuOpen: false });
    app.tools = new Set(['find', 'check']);
    app.baseline = { digest: '' };
    const bar = chrome.renderChrome(app);
    const panel = byDataEl(bar, 'health-popover')[0];
    assert.equal(panel.getAttribute('role'), 'group', 'the health panel is a dialog that takes no focus');
    assert.equal(byDataEl(panel, 'health-copy-digest').length, 0, 'a copy of "-" is offered without a digest');
    assert.ok(textOf(panel).includes(t('S.chrome.health.ok_sentence')), textOf(panel));
    app.healthPopoverOpen = false;
    app.menuOpen = true;
    const withMenu = chrome.renderChrome(app);
    assert.equal(byDataEl(withMenu, 'theme-toggle')[0].getAttribute('aria-label'), t('S.chrome.theme_label'));
    assert.equal(byDataEl(withMenu, 'btn-guide').length, 0, 'Guide and Docs are two entries for help');
    assert.ok(textOf(byDataEl(withMenu, 'chrome-menu')[0]).includes(t('S.chrome.readonly_why')), 'the menu does not say why the page is read-only');
    app.menuOpen = false;
  });

  // R1056: the guide gives the focus back to the control that opened it.
  await test('closing the guide gives the focus back to its opener', () => {
    freshApp({ screen: 'folder', screenState: { page0: true }, overlays: [], guideOpen: false });
    const opener = doc.createElement('button');
    doc.body.appendChild(opener);
    opener.focus();
    overlays.openGuide();
    doc.activeElement = doc.body;
    overlays.closeGuide();
    assert.equal(doc.activeElement, opener);
    doc.body.removeChild(opener);
  });

  // F007: the person's words are quoted in the prompt; a preset with nothing after its colon is left out of it, and
  // Copy is then not the filled button.
  await test('the prompt quotes the goal, leaves out a preset still to finish, and Copy is outlined meanwhile', () => {
    freshApp({ titles: { '.': 'Hut' } });
    const typed = aiBridge.bridgePrompt({ goal: 'Add a new standing rule for: vegetarian menus' }, app);
    assert.ok(typed.includes(t('S.chrome.quoted', { v: 'Add a new standing rule for: vegetarian menus' })), typed);
    const stem = t('S.ai.preset_goal.rule');
    const unfinished = aiBridge.bridgePrompt({ goal: stem }, app);
    assert.equal(unfinished.includes(stem), false, 'the unfinished stem runs into the fixed instruction: ' + unfinished);
    const dialog = aiBridge.renderAiBridgeDialog({ goal: stem, address: '', title: '' }, app);
    const copy = byDataEl(dialog, 'ai-bridge-copy')[0];
    assert.equal(copy.classList.contains('btn-primary'), false, 'Copy is filled while the sentence is unfinished');
  });

  // F010: the dialog keeps to presets, field, prompt and Copy prompt; its button names no product.
  await test('Shape with your assistant holds no command and its button names no product', () => {
    freshApp({ titles: { '.': 'Hut' } });
    const dialog = aiBridge.renderAiBridgeDialog({ goal: '', address: '', title: '' }, app);
    assert.equal(tagged(dialog, 'code').length, 1, 'more than the prompt is printed as code');
    assert.equal(/Claude|Cursor|Codex/.test(textOf(byDataEl(dialog, 'ai-bridge-copy')[0])), false, 'the button names a product');
  });

  // R1150: the frames of extensions leave the document when the sheet opens, by the action; the draw of the sheet
  // only draws, so drawing it again unmounts nothing.
  await test('opening You confirm takes every extension frame out of the document, and the draw of the sheet has no side effect', () => {
    freshApp({ overlays: [], confirmSheet: null });
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const frame = extensions.renderExtensionFrame({ id: 'probe', label: 'Probe' }, {}, {});
    host.appendChild(frame);
    assert.equal(findAll(doc.documentElement, (n) => n.tagName === 'iframe').length, 1, 'the frame was not drawn');
    overlays.openConfirmSheet({ title: 'x', onConfirm() {} });
    assert.equal(findAll(doc.documentElement, (n) => n.tagName === 'iframe' && n.isConnected).length, 0, 'a frame is in the document while the sheet is open');
    const shellSrc = fs.readFileSync(path.join(SRC, 'shell.js'), 'utf8');
    assert.equal(/unmountAllExtensions/.test(shellSrc), false, 'the draw of the sheet unmounts frames (shell.js)');
    overlays.closeConfirmSheet({ settled: true });
    doc.body.removeChild(host);
  });

  // R1077: the docs screen learns from the change itself that the page drew the document; no module flag.
  await test('a document opened by the page asks for no load, by the intent of its change', async () => {
    const docsScreen = await src('screens/docs.js');
    assert.deepEqual(docsScreen.docsScreen.viewRegions(['doc'], app, { fromPage: true }), []);
    assert.equal(docsScreen.docsScreen.viewRegions(['doc'], app, null), null);
    const docsSrc = fs.readFileSync(path.join(SRC, 'screens', 'docs.js'), 'utf8');
    assert.equal(/shownByThePage/.test(docsSrc), false, 'a module flag still carries the intent');
  });

  await tick();
} finally {
  finish();
}
