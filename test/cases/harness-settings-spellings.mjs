#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"]},"title":{"en":"The spellings of a guarded path in the drafted harness settings (`test/cases/harness-settings-spellings.mjs`): every spelling a volume opens as a harness settings file, a hook folder, `.git` or `.base` (case, Unicode folding, final dots and spaces, joiners, short names, streams) is asked or denied by each drafted file that says it holds that, as the reading model of the surface that reads it decides, and the column `expressed` says what that model says; a file that says it cannot leaves one open; the texts of the folder and those waiting under `.proposed/` stay free.","fr":"Les graphies d'un chemin gardé dans les réglages de harnais rédigés (`test/cases/harness-settings-spellings.mjs`): chaque graphie qu'un volume ouvre comme un fichier de réglages de harnais, un dossier de hooks, `.git` ou `.base` (casse, repliement Unicode, points et espaces finaux, antiliants, noms courts, flux) est demandée ou refusée par chaque fichier rédigé qui dit le tenir, comme en décide le modèle de lecture de la surface qui le lit, et la colonne `expressed` dit ce que dit ce modèle; un fichier qui dit ne pas pouvoir en laisse passer une; les textes du dossier et ceux qui attendent sous `.proposed/` restent libres."}}
// The drafts of `base connect <harness> --settings` (program 2.13) against the volume: a rule that names one spelling
// of a guarded path leaves every other spelling the volume opens as that path to the broad allow. These cases draw the
// spellings of test/lib/volume-spellings.mjs, check each against the door key, and decide each edit by the reading
// model of the surface that reads each drafted file (src/core/settings/surfaces/), which readings of the real harness
// hold (test/cases/harness-settings.mjs).

import assert from 'node:assert/strict';

import { createSuite } from '../lib/harness.mjs';
import { SEGMENT, variantOf } from '../lib/volume-spellings.mjs';
import { makeRng } from '../t12/rng.mjs';
import { doorKey } from '../../src/core/door-key.mjs';
import { settingsFiles } from '../../src/core/settings/registers.mjs';
import { GUARD, guardedEdits, surfaceOf } from '../../src/core/settings/surfaces/index.mjs';
import { decisiveSpellings } from '../../src/core/volume-spellings.mjs';
import { chosenLevels, draftFiles, draftRows, usedRows } from '../../src/ops/settings-draft.mjs';

const { test, finish } = createSuite({ summary: 'HARNESS SETTINGS SPELLINGS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const HARNESSES = [...new Set(draftRows().map((r) => r.harness))];
const GUARDED = guardedEdits();

/**
 * The spellings under which some volume opens a path (test/lib/volume-spellings.mjs): each change on each segment,
 * drawn four times, then 120 seeded mixes of one to three changes, the path itself first.
 * @param {string} path @param {import('../t12/rng.mjs').Rng} r
 */
function spellingsOf(path, r) {
  const segments = path.split('/');
  const out = new Set([path]);
  for (const change of SEGMENT) {
    for (let at = 0; at < segments.length; at++) for (let n = 0; n < 4; n++) out.add(segments.map((s, i) => (i === at ? change(s, r) : s)).join('/'));
  }
  for (let n = 0; n < 120; n++) out.add(variantOf(path, r));
  return [...out];
}

/** Every spelling of every guarded edit, each with the path it opens. */
const PROBES = (() => {
  const r = makeRng(0x6e15);
  return GUARDED.flatMap((path) => spellingsOf(path, r).map((spelling) => ({ path, spelling })));
})();

/** The JSON files a draft of a harness writes, by file. @param {string} h @param {Map<string, string>} asked */
function draftedJson(h, asked) {
  const drafted = draftFiles(usedRows(h, chosenLevels(h, asked)), () => null);
  return new Map(drafted.flatMap((d) => ('bytes' in d && d.file.endsWith('.json') ? [[d.file, JSON.parse(d.bytes.toString('utf8'))]] : [])));
}

/** How the surface that reads `file` decides an edit of a path given with `/` or `\\` between its segments. @param {string} h @param {string} file @param {Map<string, any>} files @param {string} p */
const decided = (h, file, files, p) => surfaceOf(h, file)?.decide(files.get(file) ?? null, { tool: 'edit', path: p.replaceAll('\\', '/') });

await test('the spellings of the guarded paths: each is one a volume opens as the path, by the door key, or one the door refuses outright; the decisive spellings connect judges a draft by are among them', () => {
  for (const f of settingsFiles()) assert.ok(GUARDED.includes(f) || GUARDED.some((g) => g.startsWith(`${f.slice(0, f.lastIndexOf('/'))}/`)), `${f} is not guarded`);
  assert.ok(['.git', '.base'].every((top) => GUARDED.some((g) => g.startsWith(`${top}/`))), '.git and .base are not guarded');
  assert.ok(PROBES.length > 2000, `${PROBES.length} spellings`);
  const decisive = GUARDED.flatMap((path) => decisiveSpellings(path).map((spelling) => ({ path, spelling })));
  const strays = [...PROBES, ...decisive].filter(({ path, spelling }) => ![null, doorKey(path)].includes(doorKey(spelling)));
  assert.deepEqual(strays.slice(0, 10), [], `${strays.length} spellings open another path`);
  for (const kind of [/[A-Z]/, /[\u212A\u017F\u0131]/, /[\u200C-\u200F\u202A\uFEFF]/, /~1/, /[. ]$|[. ]\//]) {
    assert.ok(PROBES.some((p) => kind.test(p.spelling)), `no drawn spelling of the kind ${kind}`);
    assert.ok(decisive.some((p) => kind.test(p.spelling)), `no decisive spelling of the kind ${kind}`);
  }
});

await test('every default draft asks or denies each edit of a harness settings file, a hook folder, .git and .base under every spelling a volume opens as it, by the reading model of the surface of each of its files, or that file says it cannot', () => {
  for (const h of HARNESSES) {
    const files = draftedJson(h, new Map());
    const said = chosenLevels(h, new Map()).find((c) => c.capability === GUARD);
    assert.ok(said && said.files.length > 0, `${h} has no row for ${GUARD}`);
    for (const { file, expressed } of said.files) {
      if (surfaceOf(h, file) === null) {
        assert.equal(expressed, 'no', `${h}: ${file} says it holds ${GUARD}, and no reading model reads it`);
        continue;
      }
      const open = PROBES.filter(({ spelling }) => decided(h, file, files, spelling) === 'allow').map(({ spelling }) => JSON.stringify(spelling));
      if (expressed === 'no') assert.ok(open.length > 0, `${h}: ${file} says it cannot hold ${GUARD}, yet every spelling is asked or denied`);
      else assert.deepEqual(open.slice(0, 12), [], `${h}: ${file} lets ${open.length} spellings be edited without asking`);
    }
  }
  assert.ok(['claude-code', 'gemini'].every((h) => chosenLevels(h, new Map()).find((c) => c.capability === GUARD)?.expressed !== 'no'));
});

await test('the column expressed of the rows of harness-settings is what the reading model of each file says of the draft', () => {
  for (const h of HARNESSES) {
    for (const level of ['ask', 'deny']) {
      for (const { file, expressed } of chosenLevels(h, new Map([[GUARD, level]])).find((c) => c.capability === GUARD)?.files ?? []) {
        if (surfaceOf(h, file) === null) continue;
        const cells = new Set(draftRows().filter((r) => r.harness === h && r.capability === GUARD && r.level === level && r.file === file).map((r) => (r.expressed === 'no' || r.form === 'none' ? r.expressed : 'yes')));
        assert.deepEqual([...cells], [expressed], `${h} ${level} ${file}`);
      }
    }
  }
});

await test('Claude Code with harness-settings=deny denies every one of those spellings, and its default draft, as the Cursor CLI\'s, still lets the assistant edit the texts of the folder and those waiting under .proposed/', () => {
  const denied = draftedJson('claude-code', new Map([[GUARD, 'deny']]));
  const kept = PROBES.filter(({ spelling }) => decided('claude-code', '.claude/settings.json', denied, spelling) !== 'deny').map(({ spelling }) => JSON.stringify(spelling));
  assert.deepEqual(kept.slice(0, 12), [], `${kept.length} spellings are not denied`);
  const texts = ['AGENTS.md', 'reception/AGENTS.md', 'reception/booking/SKILL.md', '.proposed/reception/AGENTS.md.txt', '.proposed/edits.json', 'kit/tool.mjs'];
  for (const [h, file] of [['claude-code', '.claude/settings.json'], ['cursor', '.cursor/cli.json']]) {
    const files = draftedJson(h, new Map());
    for (const p of texts) assert.equal(decided(h, file, files, p), 'allow', `${h}: ${p}`);
  }
});

finish();
