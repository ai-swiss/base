#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["studio"],"mechanism":["base-studio-workshop"]},"title":{"en":"Studio and interface (`test/cases/studio-interface.mjs`): folded palette, agreements and a persistent receipt, a diff a screen reader can read, drafts under `.proposed/`, offline hut pages, and a dated audit of the state.","fr":"Studio et interface (`test/cases/studio-interface.mjs`): palette pliée, accords et reçu qui reste, diff lisible par un lecteur d'écran, brouillons sous `.proposed/`, pages hors ligne de la cabane, et audit daté de l'état."}}
// Chantier C5-studio-interface acceptance tests for the 6 remaining lines:
// X112 (folded palette + debounced find + single polite status),
// X117 (Agreements zone + persistent named write receipt with Return & Close),
// X124 (Studio screen-reader accessibility: diff added/removed text, confirm focus on diff, Enter on focused button, forced-colors, 320px reflow),
// X135 (a draft of the editor written under .proposed/ once its text differs, surviving reload/kill),
// X109 (Offline exported mountain-hut pages with pre-folded search index across shipped languages),
// X308 (Dated audit section "what is guaranteed on this state" in export + check --pin verification).

import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFolder, createSuite, endProcess, git, REPO_ROOT, runBase, runNode, startHttpServer, useHermeticGit } from '../lib/harness.mjs';
import { byDataEl, installFakeDom } from '../lib/fake-dom.mjs';

useHermeticGit();

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const studioMod = (/** @type {string} */ rel) => mod(`ui/studio/src/${rel}`);

/** Mode bits that close a folder to its owner hold neither on Windows nor for root. */
const NO_MODE_BITS = 'mode bits close no folder here (Windows, or root)';
const { test, finish, skip } = createSuite({ summary: 'STUDIO INTERFACE', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [NO_MODE_BITS] });

delete process.env.BASE_CONFIG;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-c5-studio-')));
process.env.XDG_CONFIG_HOME = join(work, 'config');
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/** @param {string} content */
function parseTsv(content) {
  /** @type {Record<string, string>} */
  const map = Object.create(null);
  for (const line of content.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const tab = line.indexOf('\t');
    if (tab > 0) map[line.slice(0, tab)] = line.slice(tab + 1);
  }
  return map;
}

const enRaw = readFileSync(join(REPO_ROOT, 'ui', 'studio', 'messages-studio.en.tsv'), 'utf8');
const frRaw = readFileSync(join(REPO_ROOT, 'ui', 'studio', 'messages-studio.fr.tsv'), 'utf8');
/** @type {any} */ (globalThis).COMPILED_MESSAGES = { en: parseTsv(enRaw), fr: parseTsv(frRaw) };
/** @type {any} */
const doc = installFakeDom();

/** Copy examples/mountain-hut into a fresh folder under work. @param {string} name */
function copyHut(name) {
  const dir = join(work, name);
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), dir, { recursive: true });
  return dir;
}

/** Extract the JSON payload of <script id="recorded"> from exported HTML. @param {string} html */
function recordedFromHtml(html) {
  const m = /<script\s+id=["']recorded["']\s+type=["']application\/json["']>([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'exported HTML holds <script id="recorded">');
  return JSON.parse(m[1]);
}

// ---------------------------------------------------------------------------------------------------------------
// X112: Palette filters in place with program fold, debounced find cancels on next keystroke, single polite status

await test('C5-X112: palette filters in place with accent/case fold, debounces find, and announces one polite status after pause', async () => {
  const foldMod = await studioMod('fold.js');
  assert.equal(typeof foldMod.foldText, 'function', 'ui/studio/src/fold.js exports foldText');
  assert.equal(foldMod.foldText('Réception'), 'reception');
  assert.equal(foldMod.foldText('CAFÉ'), 'cafe');
  assert.equal(foldMod.foldText('Hütte'), 'hutte');
  assert.equal(foldMod.foldText('Straße'), 'strasse');

  const palette = await studioMod('components/palette.js');
  const { app } = await studioMod('state.js');
  const savedThings = app.cachedThings;
  const savedTitles = app.titles;
  try {
    app.cachedThings = [
      { address: 'reception/cafe-menu', kind: 'information', part: 'reception', title: 'Café et petit-déjeuner' },
      { address: 'reception/hutte-rules', kind: 'rule', part: 'reception', title: 'Règles de la Hütte' },
    ];
    app.titles = {
      'reception/cafe-menu': 'Café et petit-déjeuner',
      'reception/hutte-rules': 'Règles de la Hütte',
    };
    const byPlain = palette.paletteOptions(app, 'cafe');
    assert.ok(byPlain.some((/** @type {any} */ o) => o.id === 'thing-reception/cafe-menu'), 'unaccented query finds accented title');
    const byAccented = palette.paletteOptions(app, 'Hütte');
    assert.ok(byAccented.some((/** @type {any} */ o) => o.id === 'thing-reception/hutte-rules'), 'accented query finds accented title');
    const byFolded = palette.paletteOptions(app, 'hutte');
    assert.ok(byFolded.some((/** @type {any} */ o) => o.id === 'thing-reception/hutte-rules'), 'folded query finds Hütte');

    const root = palette.renderCommandPalette({ open: true, query: 'cafe', selectedIndex: 0, status: '1 result', findHits: [] }, app);
    const statusNodes = byDataEl(root, 'palette-status');
    assert.equal(statusNodes.length, 1, 'palette renders a polite live status region (data-el="palette-status")');
    assert.equal(statusNodes[0].getAttribute('role'), 'status');
    assert.equal(statusNodes[0].getAttribute('aria-live'), 'polite');
  } finally {
    app.cachedThings = savedThings;
    app.titles = savedTitles;
  }
});

// ---------------------------------------------------------------------------------------------------------------
// X117: Studio Agreements zone + persistent named write receipt with Close & Return

await test('C5-X117: Agreements zone lists agreements with View/Return (with clean fallback), and write receipt stays in a named region until closed', async () => {
  const banners = await studioMod('banners.js');
  const write = await studioMod('write.js');
  const agreements = await studioMod('screens/change-agreements.js');
  const { app } = await studioMod('state.js');

  assert.equal(typeof agreements.agreementsRegion, 'function', 'change-agreements.js exports agreementsRegion');
  assert.equal(typeof agreements.loadAgreements, 'function', 'change-agreements.js exports loadAgreements');

  // Persistent named receipt for kept write: role=region, aria-label, Close button, Return button when writable + witness
  const savedTools = app.tools;
  try {
    app.tools = new Set(['check', 'change', 'keep']);
    const ack = write.writeAckFrom({ outcome: 'kept', witness: 'v3:' + 'a'.repeat(32) }, ['policy.md']);
    assert.equal(ack.witness, 'v3:' + 'a'.repeat(32), 'writeAckFrom preserves witness for Return action');
    const node = banners.renderWriteAck(ack);
    assert.ok(node, 'renderWriteAck draws a receipt for kept outcome (does not vanish in a timed toast)');
    assert.equal(node.getAttribute('role'), 'region', 'receipt is a named landmark region');
    assert.ok(node.getAttribute('aria-label'), 'receipt region carries aria-label');
    assert.equal(byDataEl(node, 'write-ack-close').length, 1, 'receipt has an explicit Close control');
    assert.equal(byDataEl(node, 'write-ack-return').length, 1, 'receipt has a Return control when writable with witness');

    // Read-only server receipt: states writing is closed and names host setting (--write), no Return write button
    app.tools = new Set(['check', 'change']);
    const roAck = write.writeAckFrom({ outcome: 'readonly' }, ['policy.md']);
    const roNode = banners.renderWriteAck(roAck);
    assert.ok(roNode, 'read-only receipt renders in named region');
    assert.equal(roNode.getAttribute('role'), 'region');
    assert.equal(byDataEl(roNode, 'write-ack-return').length, 0, 'no write Return button on read-only server');
    assert.ok(roNode.textContent.includes('--write'), 'read-only receipt names the host setting (--write)');

    // Agreements zone renders items with View and Return actions, and handles empty fallback cleanly
    const stateWithItems = {
      agreements: [
        { witness: 'v3:' + 'b'.repeat(32), date: '2026-12-07T08:00:00Z', files: 1 },
      ],
      agreementsUnavailable: false,
      viewedAgreement: null,
    };
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const section = agreements.agreementsRegion(stateWithItems, app);
    host.appendChild(section);
    const { redraw } = await studioMod('render.js');
    redraw('change.agreements');
    assert.equal(byDataEl(section, 'change-agreements-section').length, 1);
    assert.equal(byDataEl(section, 'agreement-btn-view').length, 1, 'View button drawn for each agreement');
    assert.equal(byDataEl(section, 'agreement-btn-return').length, 1, 'Return button drawn for each agreement');
    doc.body.removeChild(host);
  } finally {
    app.tools = savedTools;
  }
});

// ---------------------------------------------------------------------------------------------------------------
// X124: Studio speaks (screen-reader accessibility)

await test('C5-X124: diff announces added/removed in translated text, ConfirmSheet focuses diff first, Enter activates focused button, forced-colors and 320px rules exist', async () => {
  const { setCurrentLang, t } = await studioMod('messages.js');
  const documentDiff = await studioMod('components/document-diff.js');
  const confirmSheet = await studioMod('components/confirm-sheet.js');
  const { buildHunks } = await studioMod('diff.js');
  const { app } = await studioMod('state.js');

  const hunks = buildHunks('Old line\nKeep line', 'New line\nKeep line', 1).hunks;

  // EN added/removed announcements in text
  setCurrentLang('en');
  const diffEn = documentDiff.renderDocumentDiff({ files: [{ path: 'a.md', hunks }], interactive: false });
  const textEn = diffEn.textContent;
  assert.ok(textEn.includes(t('S.diff.line_added')), 'EN diff announces added line in text');
  assert.ok(textEn.includes(t('S.diff.line_removed')), 'EN diff announces removed line in text');

  // FR ajoutée/retirée announcements in text
  setCurrentLang('fr');
  const diffFr = documentDiff.renderDocumentDiff({ files: [{ path: 'a.md', hunks }], interactive: false });
  const textFr = diffFr.textContent;
  assert.ok(textFr.includes(t('S.diff.line_added')), 'FR diff announces ajoutée in text');
  assert.ok(textFr.includes(t('S.diff.line_removed')), 'FR diff announces retirée in text');
  setCurrentLang('en');

  // ConfirmSheet: diff comes before writes list in body, diff-root is focusable (-1), Enter activates focused Write button
  const sheet = {
    title: 'a.md',
    witness: 'v3:' + 'c'.repeat(32),
    previewWrites: [['a.md', 'changed']],
    diffFiles: [{ path: 'a.md', hunks }],
    readonlyCmd: null,
    onConfirm: () => {},
  };
  const root = confirmSheet.renderConfirmSheet(sheet, app);
  const diffRoot = byDataEl(root, 'diff-root')[0];
  assert.ok(diffRoot, 'ConfirmSheet renders diff-root');
  assert.equal(diffRoot.getAttribute('tabindex'), '-1', 'diff-root can receive initial focus on sheet open');
  const body = root.querySelector('.modal-body');
  assert.ok(body && body.firstChild, 'modal-body has content');
  assert.equal(body.firstChild.getAttribute('data-el'), 'diff-root', 'first accessible text in modal-body is the diff');

  const mkNode = (/** @type {string} */ tag, /** @type {string} */ de) => {
    const n = doc.createElement(tag.toUpperCase());
    if (de) n.setAttribute('data-el', de);
    return n;
  };
  assert.equal(confirmSheet.blocksEnter(mkNode('button', 'confirm-btn-write')), false, 'Enter activates focused Write button');
  assert.equal(confirmSheet.blocksEnter(mkNode('button', 'confirm-btn-batch')), false, 'Enter activates focused secondary button');
  assert.equal(confirmSheet.blocksEnter(mkNode('div', 'diff-root')), true, 'Enter does not write when focus is on the diff');

  // CSS: forced-colors and 320px (20em) reflow rules present in actual rules (comments stripped)
  const stripCss = (/** @type {string} */ s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
  const stateCss = stripCss(readFileSync(join(REPO_ROOT, 'ui', 'studio', 'src', 'styles', 'state.css'), 'utf8'));
  const shellCss = stripCss(readFileSync(join(REPO_ROOT, 'ui', 'studio', 'src', 'styles', 'shell.css'), 'utf8'));
  const ctrlCss = stripCss(readFileSync(join(REPO_ROOT, 'ui', 'studio', 'src', 'styles', 'controls.css'), 'utf8'));
  assert.ok(/forced-colors:\s*active/.test(stateCss), 'state.css carries @media (forced-colors: active)');
  assert.ok(/@media\s*\(width\s*<=\s*20em\)/.test(shellCss), 'shell.css carries @media (width <= 20em)');
  assert.ok(/@media\s*\(width\s*<=\s*20em\)/.test(ctrlCss), 'controls.css carries @media (width <= 20em)');
});

// ---------------------------------------------------------------------------------------------------------------
// X135: Draft written under .proposed/ as soon as edit sheet opens, surviving reload/tab kill

await test('C5-X135: HTTP /draft writes a draft under .proposed/ with the digest of the text it was typed on, serves it again after a reload, and discards it cleanly', async () => {
  const dir = copyHut('hut-drafts');
  const srv = await startHttpServer((/** @type {number} */ port) => ['-C', dir, 'serve', '--http', String(port), '--write']);
  try {
    const { token, origin } = srv;
    const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    // Unauthenticated /draft is refused 403
    const noAuth = await fetch(`${origin}/draft`);
    assert.equal(noAuth.status, 401, 'GET /draft without token returns 401');

    // A text typed in the editor is saved under .proposed/, with the digest of the text the editor opened on.
    const saveRes = await fetch(`${origin}/draft`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ address: 'policy', file: 'policy.md', text: '# Draft policy\n\nTyped before crash.\n', base: 'sha256:' + '0'.repeat(64), action: 'save' }),
    });
    assert.equal(saveRes.status, 200, 'POST /draft save returns 200');
    const saveJson = await saveRes.json();
    assert.equal(saveJson.ok, true);
    assert.ok(saveJson.path.startsWith('.proposed/'), `draft path is under .proposed/: ${saveJson.path}`);
    assert.ok(existsSync(join(dir, saveJson.path)), 'draft file exists on disk under .proposed/');
    assert.ok(existsSync(join(dir, '.proposed', '.gitignore')), '.proposed/.gitignore written');

    // base check ignores .proposed/ (still valid, 0 errors)
    const chk = runBase(['-C', dir, '--json', 'check']);
    assert.equal(chk.status, 0, chk.stderr || chk.stdout);
    assert.deepEqual(JSON.parse(chk.stdout).state, ['valid']);

    // Simulated reopen after tab kill: GET /draft returns the saved draft with its base; the status is the page's word.
    const listRes = await fetch(`${origin}/draft`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.drafts.length, 1);
    assert.equal(listJson.drafts[0].address, 'policy');
    assert.deepEqual(Object.keys(listJson.drafts[0]), ['address', 'file', 'base', 'text']);
    assert.equal(listJson.drafts[0].base, 'sha256:' + '0'.repeat(64));
    assert.ok(listJson.drafts[0].text.includes('Typed before crash.'));

    // Path traversal is refused
    const badPath = await fetch(`${origin}/draft`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ address: 'bad', file: '../escape.md', text: 'x', base: 'sha256:' + '0'.repeat(64), action: 'save' }),
    });
    assert.equal(badPath.status, 400, 'path traversal in /draft is refused');

    // Discard removes the draft file cleanly
    const discRes = await fetch(`${origin}/draft`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ address: 'policy', file: 'policy.md', action: 'discard' }),
    });
    assert.equal(discRes.status, 200);
    assert.equal(existsSync(join(dir, saveJson.path)), false, 'discarded draft removed from .proposed/');
  } finally {
    await endProcess(srv.proc);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// X109: Offline exported mountain-hut page per shipped language with pre-folded search index

await test('C5-X109: export-hut builds EN & FR offline pages with pre-folded search index finding accented words without server', async () => {
  const exportScript = join(REPO_ROOT, 'scripts', 'export-hut.mjs');
  assert.ok(existsSync(exportScript), 'scripts/export-hut.mjs exists');
  const outDir = join(work, 'hut-offline');
  const r = runNode(exportScript, ['--out', outDir]);
  assert.equal(r.status, 0, `export-hut exited ${r.status}:\n${r.stdout}\n${r.stderr}`);

  const { shippedLanguages } = await mod('src/core/messages.mjs');
  const langs = shippedLanguages();
  assert.ok(langs.includes('en') && langs.includes('fr'), `shippedLanguages includes en and fr: ${langs.join(', ')}`);

  for (const lang of langs) {
    const file = join(outDir, `mountain-hut-${lang}.html`);
    assert.ok(existsSync(file), `offline hut page exists for ${lang}: ${file}`);
    const html = readFileSync(file, 'utf8');
    assert.ok(html.includes(`<html lang="${lang}"`), `${file} sets <html lang="${lang}"`);
    const recorded = recordedFromHtml(html);
    const metaEntry = recorded.find((/** @type {any} */ e) => Array.isArray(e) && e[0] === '__export_meta');
    assert.ok(metaEntry, `${file} embeds __export_meta with pre-folded search index`);
    const meta = metaEntry[2];
    assert.equal(meta.lang, lang);
    assert.ok(meta.searchIndex && Object.keys(meta.searchIndex).length >= 5, 'searchIndex holds pre-folded entries for hut things');
    // Accented/folded terms are indexed offline: "reception" (from "Réception" / "reception") and "deposit"
    const allFolded = Object.values(meta.searchIndex).join(' ');
    assert.ok(allFolded.includes('reception') && allFolded.includes('deposit'), 'pre-folded index contains folded search terms');
  }

  // Verify A25 page-size ceiling still holds for data/studio.html
  const ps = runNode(join(REPO_ROOT, 'scripts', 'page-size.mjs'), ['--json']);
  assert.equal(ps.status, 0, `page-size check failed: ${ps.stdout}\n${ps.stderr}`);
});

// ---------------------------------------------------------------------------------------------------------------
// X308: Dated audit section "What is guaranteed on this state" in export + check --pin

/** Verify tables, tools, deliveries, agreements, and claims inside an exported audit object.
 * @param {any} audit @param {Set<string>} tableAddrs @param {Set<string>} toolAddrs
 */
function assertAuditCoverage(audit, tableAddrs, toolAddrs) {
  assert.deepEqual(audit.tables.map((/** @type {any} */ t) => t.address).sort(), [...tableAddrs].sort(), 'every checked table appears once in audit');
  for (const tbl of audit.tables) {
    assert.equal(tbl.complete, true, `${tbl.address} is proved complete`);
    assert.equal(tbl.nonOverlapping, true, `${tbl.address} is proved non-overlapping`);
  }
  assert.deepEqual(audit.tools.map((/** @type {any} */ t) => t.address).sort(), [...toolAddrs].sort(), 'every tool appears once in audit');
  for (const tl of audit.tools) {
    assert.ok(typeof tl.effect === 'string' && tl.effect.length > 0, `${tl.address} has declared effect`);
    assert.ok(typeof tl.level === 'string' && tl.level.length > 0, `${tl.address} has effect level`);
  }
  assert.ok(Array.isArray(audit.deliveries) && audit.deliveries.length >= 1, 'audit lists rules delivered per way of working');
  assert.ok(Array.isArray(audit.agreements) && audit.agreements.length >= 1, 'audit includes kept agreements');
  if (audit.claims_present) assert.ok(Array.isArray(audit.claims));
  else assert.equal(audit.claims_missing, 'data/statements.tsv', 'missing statements registry is named cleanly');
}

await test('C5-X308: export carries dated audit section matching check --json digest and facts tables/tools, and check --pin reproduces/refutes it', async () => {
  const dir = copyHut('hut-audit');
  git(dir, 'init', '-q', '-b', 'main');
  agreeFolder(dir);

  const chk = JSON.parse(runBase(['-C', dir, '--json', 'check']).stdout);
  assert.equal(chk.exit, 0);
  const expectedDigest = chk.digest;
  assert.match(expectedDigest, /^sha256:[0-9a-f]{64}$/);

  const factsEnv = JSON.parse(runBase(['-C', dir, '--json', 'facts', 'object', 'field']).stdout);
  const factLines = factsEnv.result.lines.map((/** @type {any} */ l) => (typeof l === 'string' ? JSON.parse(l) : l));
  const tableAddrs = new Set(factLines.filter((/** @type {any[]} */ a) => a[0] === 'field' && a[2] === 'Table').map((/** @type {any[]} */ a) => a[1]));
  const toolAddrs = new Set(factLines.filter((/** @type {any[]} */ a) => a[0] === 'object' && a[2] === 'tool').map((/** @type {any[]} */ a) => a[1]));
  assert.ok(tableAddrs.size >= 1 && toolAddrs.size >= 1, 'mountain-hut has at least one table and one tool');

  const outFile = join(work, 'hut-audit.html');
  const ex = runBase(['-C', dir, 'serve', '--export', outFile]);
  assert.equal(ex.status, 0, ex.stderr);

  const recorded = recordedFromHtml(readFileSync(outFile, 'utf8'));
  const metaEntry = recorded.find((/** @type {any} */ e) => Array.isArray(e) && e[0] === '__export_meta');
  assert.ok(metaEntry && metaEntry[2] && metaEntry[2].audit, 'export holds __export_meta.audit');
  const audit = metaEntry[2].audit;

  assert.match(audit.date, /^\d{4}-\d{2}-\d{2}$/, 'audit section is dated');
  assert.equal(audit.digest, expectedDigest, 'audit digest equals check --json digest');
  assert.equal(audit.program, '2.0.0', 'audit carries program version');
  assertAuditCoverage(audit, tableAddrs, toolAddrs);

  const pinOk = runBase(['-C', dir, '--json', 'check', '--pin', expectedDigest]);
  assert.equal(pinOk.status, 0, pinOk.stderr || pinOk.stdout);
  assert.equal(JSON.parse(pinOk.stdout).digest, expectedDigest);

  const polPath = join(dir, 'policy.md');
  writeFileSync(polPath, readFileSync(polPath, 'utf8') + '\n');
  const pinFail = runBase(['-C', dir, '--json', 'check', '--pin', expectedDigest]);
  assert.equal(pinFail.status, 1, 'check --pin refuses modified state');
  const pf = JSON.parse(pinFail.stdout).refusal;
  assert.deepEqual([pf.code, pf.cause], ['R03', 'served state differs from the pinned one']);
});

await test('C5-REVUE: B1 read-only /draft 403, B2 reserved name, B3 focusDialog keeps inner focus, M4 restored draft opens text tab', async () => {
  const dir = copyHut('hut-ro-draft');
  const roSrv = await startHttpServer((/** @type {number} */ port) => ['-C', dir, 'serve', '--http', String(port)]);
  try {
    const auth = { Authorization: `Bearer ${roSrv.token}`, 'Content-Type': 'application/json' };
    const roRes = await fetch(`${roSrv.origin}/draft`, { method: 'POST', headers: auth, body: JSON.stringify({ address: 'policy.md', file: 'policy.md', text: 'no', base: 'sha256:' + '0'.repeat(64), action: 'save' }) });
    assert.equal(roRes.status, 403, 'read-only server refuses POST /draft with 403');
    assert.equal(existsSync(join(dir, '.proposed')), false, 'read-only server writes nothing under .proposed/');
  } finally {
    await endProcess(roSrv.proc);
  }
  const wrSrv = await startHttpServer((/** @type {number} */ port) => ['-C', dir, 'serve', '--http', String(port), '--write']);
  try {
    const auth = { Authorization: `Bearer ${wrSrv.token}`, 'Content-Type': 'application/json' };
    const winRes = await fetch(`${wrSrv.origin}/draft`, { method: 'POST', headers: auth, body: JSON.stringify({ address: 'CON.md', file: 'CON.md', text: 'x', base: 'sha256:' + '0'.repeat(64), action: 'save' }) });
    assert.equal(winRes.status, 400, 'Windows reserved device name refused in /draft');
  } finally {
    await endProcess(wrSrv.proc);
  }
  const { shownTab } = await studioMod('screens/thing-tabs.js');
  assert.equal(shownTab({ kind: 'rule' }, { params: {} }, { draftRestored: null }), 'delivery');
  assert.equal(shownTab({ kind: 'rule' }, { params: {} }, { draftRestored: 'current' }), 'text');
  assert.equal(shownTab({ kind: 'rule' }, { params: {} }, { draftRestored: 'stale' }), 'text');
  const { focusDialog } = await studioMod('components/dialog.js');
  let focused = '';
  const dlg = { isConnected: true, contains: () => true, focus: () => { focused = 'dlg'; } };
  const tgt = { focus: () => { focused = 'tgt'; } };
  focusDialog(dlg, tgt);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(focused, '', 'focusDialog does not steal focus from control already inside dialog');
});

await test('C5-REVUE-2: B2 per-address draft isolation, B3 unchecked table & plain id, M4 multi-word fold, M6 --langs validation', async () => {
  const dir = copyHut('hut-iso-draft');
  const srv = await startHttpServer((/** @type {number} */ port) => ['-C', dir, 'serve', '--http', String(port), '--write']);
  try {
    const auth = { Authorization: `Bearer ${srv.token}`, 'Content-Type': 'application/json' };
    const r1 = await fetch(`${srv.origin}/draft`, { method: 'POST', headers: auth, body: JSON.stringify({ address: 'AGENTS.md#rule-a', file: 'AGENTS.md', text: 'Alpha', base: 'sha256:' + '0'.repeat(64), action: 'save' }) });
    const r2 = await fetch(`${srv.origin}/draft`, { method: 'POST', headers: auth, body: JSON.stringify({ address: 'AGENTS.md#rule-b', file: 'AGENTS.md', text: 'Beta', base: 'sha256:' + '0'.repeat(64), action: 'save' }) });
    const rBad = await fetch(`${srv.origin}/draft`, { method: 'POST', headers: auth, body: JSON.stringify({ address: 'AGENTS.md#rule-a', file: 'AGENTS.md', text: 'x', base: 'sha256:' + '0'.repeat(64), action: 'bogus' }) });
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(rBad.status, 400, 'unknown draft action refused with 400');
    const list = await (await fetch(`${srv.origin}/draft`, { headers: { Authorization: `Bearer ${srv.token}` } })).json();
    assert.equal(list.drafts.length, 2, 'two objects in same file keep separate drafts');
    assert.equal(list.drafts.find((/** @type {any} */ d) => d.address === 'AGENTS.md#rule-a').text, 'Alpha');
    assert.equal(list.drafts.find((/** @type {any} */ d) => d.address === 'AGENTS.md#rule-b').text, 'Beta');
  } finally {
    await endProcess(srv.proc);
  }
  const { buildExportAudit } = await mod('src/server/export-audit.mjs');
  const fakeFacts = {
    digest: 'sha256:' + 'a'.repeat(64),
    valid: true,
    objects: new Map([['t.md#nod', { kind: 'table', address: 't.md#nod', file: 't.md', first: 1, last: 5 }]]),
    fieldsByAddr: new Map([['t.md#nod', [{ token: 'Table', value: 'x' }]]]),
    findings: [],
    delivered: [],
  };
  const audit = buildExportAudit({ facts: fakeFacts, heldInForce: null });
  assert.equal(audit.tables[0].decides, false);
  assert.equal(audit.tables[0].complete, false, 'table without Decides is never claimed complete');
  assert.equal(audit.tables[0].nonOverlapping, false, 'table without Decides is never claimed non-overlapping');
  const badExport = runNode(join(REPO_ROOT, 'scripts', 'export-hut.mjs'), ['--out', join(work, 'bad-hut'), '--langs', 'zz']);
  assert.equal(badExport.status, 2, 'export-hut rejects unshipped language with exit 2');

  // Verify standalone dist/base.mjs embeds data/statements.tsv cleanly when exporting outside the checkout.
  const outsideDir = join(work, 'standalone-export');
  mkdirSync(outsideDir, { recursive: true });
  const copiedBase = join(outsideDir, 'base.mjs');
  cpSync(join(REPO_ROOT, 'dist', 'base.mjs'), copiedBase);
  const hutCopy = join(outsideDir, 'hut');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hutCopy, { recursive: true });
  const exportedHtml = join(outsideDir, 'hut.html');
  const expRun = runNode(copiedBase, ['-C', hutCopy, 'serve', '--export', exportedHtml], { cwd: outsideDir });
  assert.equal(expRun.status, 0, expRun.stderr + expRun.stdout);
  const expText = readFileSync(exportedHtml, 'utf8');
  assert.ok(expText.includes('"claims_present":true'), 'standalone dist/base.mjs export must carry the claims of statements.tsv');

  // Verify Studio foldText matches engine joinDigitGroups across NBSP, narrow NBSP, thin space, apostrophe, and word boundaries.
  const { foldText } = await mod('ui/studio/src/fold.js');
  const { joinDigitGroups } = await mod('src/ops/find/fold.mjs');
  for (const sample of ['1\u202F250', '1\u2009250', "1'250", '1 250', '1 250abc']) {
    assert.equal(foldText(sample), joinDigitGroups(sample).toLowerCase(), `foldText parity on ${JSON.stringify(sample)}`);
  }

  // Verify forced-colors covers .btn-primary (controls), .diff-mark (components), and selected states (state).
  const controlsCss = readFileSync(join(REPO_ROOT, 'ui', 'studio', 'src', 'styles', 'controls.css'), 'utf8');
  const componentsCss = readFileSync(join(REPO_ROOT, 'ui', 'studio', 'src', 'styles', 'components.css'), 'utf8');
  const stateCss = readFileSync(join(REPO_ROOT, 'ui', 'studio', 'src', 'styles', 'state.css'), 'utf8');
  assert.ok(/forced-colors:\s*active[\s\S]*\.btn-primary/.test(controlsCss), 'controls.css forced-colors must cover .btn-primary');
  assert.ok(/forced-colors:\s*active[\s\S]*\.diff-mark/.test(componentsCss), 'components.css forced-colors must cover .diff-mark');
  assert.ok(/forced-colors:\s*active[\s\S]*aria-current="page"/.test(stateCss), 'state.css forced-colors must cover selected states');

  // Verify agreementsUnavailable renders a distinct unavailable state.
  const { agreementsRegion } = await mod('ui/studio/src/screens/change-agreements.js');
  installFakeDom();
  const unavailHost = agreementsRegion({ agreements: [], agreementsUnavailable: true, viewedAgreement: null }, { rpcCtx: () => ({}) });
  assert.ok(unavailHost.querySelector('[data-state="unavailable"]'), 'agreementsUnavailable must render distinct unavailable element');

  // Verify discarding a nested draft removes empty parent directories under .proposed/.
  const { answerDraftCall } = await mod('src/server/drafts.mjs');
  const nestedRoot = join(work, 'c5-m7-nested');
  mkdirSync(nestedRoot, { recursive: true });
  const draftOpts = { allowWrite: true, rootDir: nestedRoot, folders: null, audit: null };
  const post = async (/** @type {any} */ body) => (await answerDraftCall({ method: 'POST', bodyStr: JSON.stringify(body), folderHeader: undefined, opts: draftOpts, subject: null })).status;
  assert.equal(await post({ action: 'save', file: 'deep/sub/policy.md', address: 'deep/sub/policy', text: 'draft', base: `sha256:${'0'.repeat(64)}` }), 200);
  assert.equal(await post({ action: 'save', file: 'deep/other.md', address: 'deep/other', text: 'draft', base: `sha256:${'0'.repeat(64)}` }), 200);
  assert.equal(existsSync(join(nestedRoot, '.proposed', 'deep', 'sub')), true);
  assert.equal(await post({ action: 'discard', file: 'deep/sub/policy.md', address: 'deep/sub/policy' }), 200);
  assert.equal(existsSync(join(nestedRoot, '.proposed', 'deep', 'sub')), false, 'discardDraft must clean empty parent dirs under .proposed/');
  assert.equal(existsSync(join(nestedRoot, '.proposed', 'deep')), true, 'a folder that still holds a draft was removed');
  assert.equal(await post({ action: 'discard', file: 'deep/other.md', address: 'deep/other' }), 200);
  assert.equal(existsSync(join(nestedRoot, '.proposed', 'deep')), false, 'discardDraft must clean empty parent dirs under .proposed/');
  assert.equal(existsSync(join(nestedRoot, '.proposed')), true, '.proposed/ itself is no folder of a draft');
});

await test('the draft follows the editor: none before the text differs, saved with the base it was typed on, removed when the text is the file again or the edit is taken kept or batched; a draft not kept and drafts not read are said', async () => {
  const { app } = await studioMod('state.js');
  // The page declares its regions when its shell loads; the edit redraws the chrome among them.
  await studioMod('shell.js');
  const { afterEditTaken, draftBase, renderTextEditor, toggleTextEditor } = await import('../../ui/studio/src/screens/thing-edit.js');
  const { restoreDraft } = await import('../../ui/studio/src/screens/thing.js');
  const { sha256HexSync } = await studioMod('sha256.js');
  /** @type {Array<{ path: string, method: string, body: any }>} */
  const sent = [];
  /** @type {(path: string, method: string) => { status: number, body: any }} */
  let answer = (path, method) => ({ status: 200, body: { ok: Boolean(path || method || true) } });
  const realFetch = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path, /** @type {any} */ init) => {
    const method = init && init.method ? init.method : 'GET';
    sent.push({ path, method, body: init && init.body ? JSON.parse(init.body) : null });
    const a = answer(path, method);
    return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'Content-Type': 'application/json' } });
  });
  const settle = () => new Promise((r) => setTimeout(r, 300));
  app.tools = new Set(['keep']);
  const text = '# Policy\n';
  const entry = { address: 'policy.md', file: 'policy.md', kind: 'information', raw: { texts: [{ address: 'policy.md', text }] } };
  /** @type {any} */
  const state = { entry, activeAction: null, refusal: null, draftRestored: null, draftHeld: false, draftUnsaved: false };
  const type = (/** @type {string} */ value) => {
    const field = renderTextEditor(state).children.find((/** @type {any} */ c) => String(c.tagName).toLowerCase() === 'textarea');
    field.value = value;
    for (const fn of field.listeners.input) fn({ target: field });
  };
  try {
    assert.equal(draftBase(entry), `sha256:${sha256HexSync(text)}`);
    toggleTextEditor(state, { params: { tab: 'text' } });
    await settle();
    assert.equal(sent.length, 0, 'Edit wrote a draft before a key was typed');
    type('# Policy\n\nTyped.\n');
    await settle();
    assert.deepEqual(sent.map((r) => [r.path, r.method, r.body.action, r.body.base, r.body.text]), [['/draft', 'POST', 'save', draftBase(entry), '# Policy\n\nTyped.\n']]);
    type(text);
    await settle();
    assert.deepEqual(sent.slice(1).map((r) => r.body.action), ['discard'], 'the text is the file\'s again and its draft stayed');
    for (const way of ['kept', 'batched']) {
      sent.length = 0;
      type(`# Policy\n\n${way}\n`);
      await settle();
      afterEditTaken(state);
      await settle();
      assert.deepEqual(sent.map((r) => r.body.action), ['save', 'discard'], `${way}: the draft outlived the edit taken`);
      state.activeAction = 'edit_text';
    }
    sent.length = 0;
    answer = () => ({ status: 413, body: null });
    type('# Policy\n\nToo long.\n');
    await settle();
    assert.equal(state.draftUnsaved, true, 'a draft the server refused is taken for kept');
    answer = () => ({ status: 200, body: { ok: true } });
    type('# Policy\n\nKept now.\n');
    await settle();
    assert.equal(state.draftUnsaved, false);
    // A 502 after the act (the outcome line could not be added to the audit record): the drafts are read again, and
    // a draft that stands as asked is not said lost; one that does not stand is.
    const held = (/** @type {string} */ t) => ({ drafts: [{ address: 'policy.md', file: 'policy.md', base: draftBase(entry), text: t }] });
    answer = (_p, method) => (method === 'POST' ? { status: 502, body: { code: 'R04', reason: 'not read' } } : { status: 200, body: held('# Policy\n\nRecorded or not.\n') });
    type('# Policy\n\nRecorded or not.\n');
    await settle();
    assert.equal(state.draftUnsaved, false, 'a draft the server kept was said lost after a 502 of its audit line');
    answer = (_p, method) => (method === 'POST' ? { status: 502, body: { code: 'R04', reason: 'not read' } } : { status: 200, body: held('# Policy\n\nOlder.\n') });
    type('# Policy\n\nNot there.\n');
    await settle();
    assert.equal(state.draftUnsaved, true, 'a draft the server does not hold was taken for kept after a 502');
    // Restore: current where the base is the text now, stale where the file changed since; drafts not read are said.
    const page = { rpcCtx: () => ({ token: 't' }) };
    for (const [base, said] of [[draftBase(entry), 'current'], [`sha256:${'1'.repeat(64)}`, 'stale']]) {
      answer = () => ({ status: 200, body: { drafts: [{ address: 'policy.md', file: 'policy.md', base, text: '# Policy\n\nTyped.\n' }] } });
      /** @type {any} */
      const fresh = { entry, activeAction: null, refusal: null, draftRestored: null };
      await restoreDraft(fresh, page);
      assert.deepEqual([fresh.activeAction, fresh.draftRestored, fresh.actionValue], ['edit_text', said, '# Policy\n\nTyped.\n']);
    }
    answer = () => ({ status: 500, body: null });
    /** @type {any} */
    const unread = { entry, activeAction: null, refusal: null, draftRestored: null };
    await restoreDraft(unread, page);
    assert.deepEqual([unread.activeAction, unread.refusal], [null, { uiKey: 'S.thing.draft.unread' }]);
  } finally {
    globalThis.fetch = realFetch;
    app.tools = new Set();
  }
});

await test('GET /draft where a folder of drafts cannot be read answers 500 R04 not read, never a request with no answer', async () => {
  if (process.platform === 'win32' || process.getuid?.() === 0) skip(NO_MODE_BITS);
  const { answerDraftCall } = await mod('src/server/drafts.mjs');
  const root = join(work, 'drafts-unread');
  const shut = join(root, '.proposed', 'notes');
  mkdirSync(shut, { recursive: true });
  writeFileSync(join(shut, 'a.md.draft.json'), '{}');
  chmodSync(shut, 0o000);
  try {
    /** @type {any[]} */
    const lines = [];
    const audit = { append: async (/** @type {any} */ line) => { lines.push(line); } };
    const got = await answerDraftCall({ method: 'GET', bodyStr: '', folderHeader: undefined, opts: { allowWrite: true, rootDir: root, folders: null, audit }, subject: null });
    assert.deepEqual(got, { status: 500, body: { code: 'R04', reason: 'not read' } });
    assert.deepEqual(lines.map((l) => [l.action, l.file, l.status]), [['list', null, 500]]);
  } finally {
    chmodSync(shut, 0o700);
  }
});

finish();
