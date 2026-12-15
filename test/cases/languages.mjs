#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["pages","cli","studio"],"language":["de","it"]},"title":{"en":"German and Italian languages (`test/cases/languages.mjs`): four shipped languages across CLI, help, kernels, Studio, converter, offline hut export, and German search.","fr":"Langues allemande et italienne (`test/cases/languages.mjs`): quatre langues livrées sur CLI, aide, noyaux, Studio, convertisseur, export hors ligne et recherche en allemand."}}
// Chantier C6 (AR7 B, X9, H12, X125): German (Swiss de-CH) & Italian (it) across CLI, help, kernels,
// server instructions, Studio messages & language switcher, converter (base-from-1), offline hut export,
// and German mountain-hut search bench.

import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSuite, endProcess, REPO_ROOT, runBase, runNode, startHttpServer } from '../lib/harness.mjs';

const { test, finish } = createSuite({
  summary: 'LANGUAGES',
  source: new URL(import.meta.url),
  declares: /^await test\(/gm,
});
const work = mkdtempSync(join(tmpdir(), 'base-c6-langues-'));

const studioMod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, 'ui', 'studio', 'src', rel)).href);

// 1. X9 & X125: four shipped languages, zero [en] fallback, Swiss German without ß, native help twins.
await test('C6-X9: en, fr, de, it shipped across messages, help, kernels, server instructions (<=4096 UTF-16), and zero [en] fallback', async () => {
  const { shippedLanguages, shippedOverlay, createMessageCatalog } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'core', 'messages.mjs')).href);
  const { instructionsText, INSTRUCTIONS_MAX } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'server', 'instructions.mjs')).href);
  const { helpTwinProblems } = await import(pathToFileURL(join(REPO_ROOT, 'scripts', 'check-help-twin.mjs')).href);

  const langs = shippedLanguages();
  for (const l of ['en', 'fr', 'de', 'it']) assert.ok(langs.includes(l), `missing shipped language ${l}`);
  assert.deepEqual(helpTwinProblems(REPO_ROOT), [], 'all help twins match help.en.txt');

  for (const l of ['de', 'it']) {
    const ov = shippedOverlay(l);
    const cat = createMessageCatalog(l, ov.map);
    assert.ok(ov.map.size >= 340, `${l} catalog holds all messages`);
    for (const [k, v] of ov.map) {
      assert.ok(!v.startsWith('[en]'), `${l} key ${k} fell back to [en]: ${v}`);
      if (l === 'de') assert.ok(!v.includes('ß'), `Swiss German key ${k} must not contain ß`);
    }
    assert.ok(!cat.get('attest prompt').startsWith('[en]'), `${l} attest prompt localized`);
    const helpRes = runBase(['--lang', l, 'help']);
    assert.equal(helpRes.status, 0, helpRes.stderr);
    assert.ok(helpRes.stdout.includes('Usage: base '), `${l} help keeps canonical usage line`);
    const instr = instructionsText(['folder-a', 'folder-b'], l);
    assert.ok(instr.length <= INSTRUCTIONS_MAX, `${l} server instructions ${instr.length} <= ${INSTRUCTIONS_MAX}`);
  }
});

// 2. H12: translated unmeasured kernels emit `kernel: <lang> translation, not measured` on start.
await test('C6-H12: start --lang de and --lang it write native kernels and emit kernel translation not measured notice', () => {
  const kernelVerdicts = new Map(
    readFileSync(join(REPO_ROOT, 'data', 'kernels.tsv'), 'utf8').split('\n').filter(Boolean).slice(1).map((l) => {
      const c = l.split('\t');
      return [c[0], c[12]];
    }),
  );
  for (const [lang, marker] of [['de', 'Dieser Ordner enthält'], ['it', 'Questa cartella contiene']]) {
    const dir = join(work, `start-${lang}`);
    mkdirSync(dir, { recursive: true });
    const res = runBase(['-C', dir, '--lang', lang, '--json', 'start', 'Demo']);
    assert.equal(res.status, 0, res.stderr);
    const env = JSON.parse(res.stdout);
    assert.equal(env.result.kernel_language, lang);
    assert.ok(env.result.patch.includes(marker), `${lang} start patch carries ${lang} kernel`);
    const expectedNotice = kernelVerdicts.get(`kernel.${lang}.md`) === 'not measured' ? `kernel: ${lang} translation, not measured` : undefined;
    assert.equal(env.result.kernel_notice, expectedNotice);
    // The pages variants in DE and IT remain unmeasured and still emit the H12 notice.
    const dirPages = join(work, `start-${lang}-pages`);
    mkdirSync(dirPages, { recursive: true });
    const resPages = runBase(['-C', dirPages, '--lang', lang, '--json', 'start', 'Demo', 'pages-3']);
    assert.equal(resPages.status, 0, resPages.stderr);
    const envPages = JSON.parse(resPages.stdout);
    assert.equal(envPages.result.kernel_language, lang);
    assert.equal(envPages.result.kernel_notice, `kernel: ${lang} translation, not measured`);
    const txtPages = runBase(['-C', dirPages, '--lang', lang, 'start', 'Demo', 'pages-3']);
    assert.equal(txtPages.status, 0, txtPages.stderr);
    assert.ok(txtPages.stdout.includes(`kernel: ${lang} translation, not measured`), `${lang} pages text print shows H12 notice`);
  }
});

// 3. X125: base-from-1 accepts --lang de and --lang it with zero English fallback in sentences.
await test('C6-X125-from1: base-from-1 converts 1.x folders with --lang de and --lang it using native sentences and kernels', () => {
  const src = join(work, 'legacy-1x');
  mkdirSync(join(src, '.ai', 'agents', 'accueil', 'skills', 'check-in'), { recursive: true });
  writeFileSync(join(src, '.ai', 'agents', 'accueil', 'AGENT.md'), '# Accueil\n\nGreet guests.\n');
  writeFileSync(join(src, '.ai', 'agents', 'accueil', 'skills', 'check-in', 'SKILL.md'), '---\nname: check-in\ndescription: Guest arrival.\n---\n# Check-in\n\n1. Welcome.\n');
  const bin = join(REPO_ROOT, 'src', 'base-from-1.mjs');
  for (const [lang, expected] of [['de', 'noch nichts geschrieben'], ['it', 'nulla è ancora scritto']]) {
    const out = join(work, `out-${lang}`);
    const r = runNode(bin, [src, '--out', out, '--lang', lang, '--json']);
    assert.equal(r.status, 0, r.stderr);
    const env = JSON.parse(r.stdout);
    assert.equal(env.refusal, null);
    assert.ok(env.result.in_force.includes(expected), `${lang} converter report localized: ${env.result.in_force}`);
  }
});

// 4. X125: Studio language toggle offers complete languages with native names, hides incomplete ones, marks English guide lang="en".
await test('C6-X125-studio: Studio ships complete de/it via /studio-config, hides incomplete languages, and marks English guide lang="en"', async () => {
  const msgs = await studioMod('messages.js');
  const docsScreen = await studioMod('screens/docs.js');
  const enRaw = readFileSync(join(REPO_ROOT, 'ui', 'studio', 'messages-studio.en.tsv'), 'utf8');
  const enMap = Object.fromEntries(enRaw.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t', 2)));
  const deRaw = readFileSync(join(REPO_ROOT, 'ui', 'studio', 'messages-studio.de.tsv'), 'utf8');
  const deMap = Object.fromEntries(deRaw.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t', 2)));
  const itRaw = readFileSync(join(REPO_ROOT, 'ui', 'studio', 'messages-studio.it.tsv'), 'utf8');
  const itMap = Object.fromEntries(itRaw.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t', 2)));

  /** @type {Record<string, unknown>} */ (globalThis).COMPILED_MESSAGES = { en: enMap, fr: enMap };
  msgs.setConfigMessages({ de: deMap, it: itMap, rm: { 'S.chrome.tab.folder': 'Ordinatur' } });
  const avail = msgs.getAvailableLangs();
  assert.ok(avail.includes('de') && avail.includes('it'), `complete de & it offered: ${avail.join(', ')}`);
  assert.ok(!avail.includes('rm'), `incomplete rm language must NOT be offered: ${avail.join(', ')}`);
  assert.equal(deMap['S.chrome.lang.de'], 'Deutsch');
  assert.equal(itMap['S.chrome.lang.it'], 'Italiano');

  // Verify live HTTP /studio-config serves complete de & it tables
  const hut = join(work, 'hut-srv');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  const srv = await startHttpServer((/** @type {number} */ port) => ['-C', hut, 'serve', '--http', String(port)]);
  try {
    const cfgRes = await fetch(`${srv.origin}/studio-config`, { headers: { Authorization: `Bearer ${srv.token}` } });
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.equal(Object.keys(cfg.messages.de || {}).length, Object.keys(enMap).length, 'server ships full de Studio table');
    assert.equal(Object.keys(cfg.messages.it || {}).length, Object.keys(enMap).length, 'server ships full it Studio table');
  } finally {
    await endProcess(srv.proc);
  }

  // Verify English guide page rendered in German and Italian Studio carries lang="en" in the actual DOM tree.
  const { installFakeDom } = await import('../lib/fake-dom.mjs');
  const prevDoc = globalThis.document;
  installFakeDom();
  try {
    const messagesMod = await studioMod('messages.js');
    const stateMod = await studioMod('state.js');
    for (const uiLang of ['de', 'it']) {
      messagesMod.setCurrentLang(uiLang);
      stateMod.app.lang = uiLang;
      stateMod.app.docsList = [{ id: 'en/discovery', title: 'Discovery', lang: 'en', group: 'guide' }];
      stateMod.app.activeDoc = { id: 'en/discovery', lang: 'en', text: '# Discovery\n\nEnglish guide body text.\n' };
      const rootEl = docsScreen.renderDocsScreen({}, stateMod.app);
      /** @param {any} node @returns {any} */
      const findLangNode = (node) => {
        if (!node || typeof node !== 'object') return null;
        if (typeof node.getAttribute === 'function' && node.getAttribute('lang') === 'en' && String(node.textContent || '').includes('English guide body text.')) return node;
        for (const ch of node.children || []) {
          const hit = findLangNode(ch);
          if (hit) return hit;
        }
        return null;
      };
      assert.ok(findLangNode(rootEl), `English document rendered in ${uiLang} Studio must carry lang="en" on the DOM container`);
    }
  } finally {
    if (prevDoc === undefined) delete /** @type {Record<string, unknown>} */ (globalThis).document;
    else globalThis.document = prevDoc;
  }
});

// 5. X109 + X125: export-hut produces all 4 standalone offline HTML pages (en, fr, de, it) with embedded Studio messages.
await test('C6-export-4langs: export-hut builds en, fr, de, it standalone pages with embedded language messages', () => {
  const outDir = join(work, 'hut-4langs');
  const res = runNode(join(REPO_ROOT, 'scripts', 'export-hut.mjs'), ['--out', outDir]);
  assert.equal(res.status, 0, res.stderr);
  for (const lang of ['en', 'fr', 'de', 'it']) {
    const htmlPath = join(outDir, `mountain-hut-${lang}.html`);
    assert.ok(existsSync(htmlPath), `missing exported ${htmlPath}`);
    const html = readFileSync(htmlPath, 'utf8');
    assert.ok(html.includes(`<html lang="${lang}"`), `${lang} html sets lang attribute`);
    if (lang === 'de' || lang === 'it') {
      assert.ok(html.includes(`"${lang}":`), `${lang} offline export embeds its Studio messages`);
    }
  }
});

// 6. X125: German mountain-hut search bench (umlauts/case/ss fold, compound words, Swiss German terms).
await test('C6-de-bench: German mountain-hut folder passes check and finds German queries across umlauts and ss/ß', () => {
  const dir = join(work, 'berg-huette');
  mkdirSync(join(dir, 'empfang'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Berghütte\nBASE: 2.0.\n\n## Rules\n\n### Bei Allergien immer Küche informieren\n\nJede Allergie vor dem Nachtessen melden.\n');
  writeFileSync(join(dir, 'empfang', 'AGENTS.md'), '# Empfang\n\n## Ways of working\n\n### Gruppenbuchung prüfen\nUse when: eine Gruppe für Übernachtungen anfragt\n\n1. Anzahl Gäste und Nächte in [Preise](preise.md) nachschlagen.\n');
  writeFileSync(join(dir, 'empfang', 'preise.md'), '# Preise\n\n## Übernachtungstarife\n\nHalbpension kostet 78 CHF pro Gast; grosse Gruppen ab 12 Personen zahlen 30 % Anzahlung.\n');
  const chk = runBase(['-C', dir, '--lang', 'de', '--json', 'check']);
  assert.equal(chk.status, 0, chk.stdout);
  for (const query of [['uber*', 'gruppen'], ['grosse'], ['allergie'], ['anzahlung']]) {
    const f = runBase(['-C', dir, '--lang', 'de', '--json', 'find', ...query]);
    assert.equal(f.status, 0, f.stderr);
    const rows = JSON.parse(f.stdout).result.rows;
    assert.ok(rows.length >= 1, `German query ${query.join(' ')} returned 0 rows`);
  }
});

await test('C6-O1-L: Studio undo/cancel button labels are distinct in every shipped language and DE/IT wording regressions are fixed', async () => {
  const { createMessageCatalog } = await import('../../src/core/messages.mjs');
  const parseStudio = (/** @type {string} */ lang) => {
    const raw = readFileSync(join(REPO_ROOT, 'ui', 'studio', `messages-studio.${lang}.tsv`), 'utf8');
    return Object.fromEntries(raw.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
      const t = l.indexOf('\t');
      return [l.slice(0, t), l.slice(t + 1)];
    }));
  };
  for (const lang of ['en', 'fr', 'de', 'it']) {
    const m = parseStudio(lang);
    assert.notEqual(m['S.change.disk.undo'], m['S.confirm.cancel'], `${lang}: disk undo and cancel must not share one label`);
  }
  const deStudio = parseStudio('de');
  assert.notEqual(deStudio['S.chrome.tab.try'], 'Prüfen', 'DE Try tab must stay distinct from check');
  assert.ok(!deStudio['S.folder.waiting.not_in_export'].includes('Änderungen, das '), 'DE the screen Änderungen takes the pronoun die');
  const deMsg = createMessageCatalog('de');
  assert.ok(!deMsg.get('next change-print').includes('noch nichts geschrieben'), 'DE next change-print must not say nothing was written');
  assert.ok(!deMsg.get('R05 not through the server').includes('Werkzeugdatei'), 'DE R05 not through the server must name Host-Datei, not Werkzeugdatei');
  for (const helpFile of ['help.en.txt', 'help.fr.txt', 'help.de.txt', 'help.it.txt']) {
    assert.ok(!readFileSync(join(REPO_ROOT, 'data', helpFile), 'utf8').includes('"columns"'), `${helpFile} must not reference removed "columns" member`);
  }
});

// Every key of the program tables the program ships, read as it reads them, and of the Studio tables keeps the exact
// code spans (`...`) of English, byte for byte and in the same count.
await test('every key of the program and Studio message tables keeps the exact code spans of English, in each language', async () => {
  const { placeProblems } = await import(pathToFileURL(join(REPO_ROOT, 'ui', 'studio', 'build.mjs')).href);
  const { getEnglishMessages, shippedLanguages, shippedOverlay } = await import(pathToFileURL(join(REPO_ROOT, 'src', 'core', 'messages.mjs')).href);
  const parseTable = (/** @type {string} */ rel) => Object.fromEntries(
    readFileSync(join(REPO_ROOT, rel), 'utf8')
      .split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
        const t = l.indexOf('\t');
        return [l.slice(0, t), l.slice(t + 1)];
      }),
  );
  const en = getEnglishMessages();
  const enProg = parseTable('data/messages-en.tsv');
  const enStudio = parseTable('ui/studio/messages-studio.en.tsv');
  const langs = shippedLanguages().filter((/** @type {string} */ l) => l !== 'en');
  assert.ok(langs.length > 0, 'the program ships no translated table');
  for (const lang of langs) {
    const shipped = /** @type {Map<string, string>} */ (shippedOverlay(lang).map);
    const enShipped = Object.fromEntries([...shipped.keys()].map((k) => [k, en.get(k)]));
    assert.deepEqual(placeProblems(enShipped, Object.fromEntries(shipped)), [], `data/messages-${lang}.tsv: places or code spans differ from English`);
    assert.deepEqual(placeProblems(enStudio, parseTable(`ui/studio/messages-studio.${lang}.tsv`), enProg), [], `ui/studio/messages-studio.${lang}.tsv: places or code spans differ from English`);
  }
});

rmSync(work, { recursive: true, force: true });
finish();
