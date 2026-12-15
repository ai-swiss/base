#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["pages"],"mechanism":["generated-navigation-maps","conversational-shaping-scaled-guide"],"language":["en","fr"]},"title":{"en":"Entry cases (`test/cases/pages-entry.mjs`): no-program registry anchors and branching `START-HERE` / `docs/quickstart` checks.","fr":"Cas entrée (`test/cases/pages-entry.mjs`): ancres du registre sans programme et contrôles de `START-HERE` et `docs/fr/demarrage-rapide.md`."}}
// Group E (entrée): X119 (no-program page EN & FR with the two registry anchors, plain scope limits, M-PORTES
// tier-3 slot), X120 (branching START-HERE EN & FR, 6 script recipes with --json and exit codes, how to stop by
// removing `.base/`, no git requirement in docs/demo-60-seconds.md and docs/fr/demo-60-secondes.md).

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_ROOT, createSuite } from '../lib/harness.mjs';

const { test, finish } = createSuite({ summary: 'PAGES ENTRY', source: new URL(import.meta.url), declares: /^await test\(/gm });

await test('X119: no-program pages (EN & FR) carry the two registry anchors and the M-PORTES tier-3 slot', () => {
  for (const rel of ['docs/without-the-program.md', 'docs/fr/sans-le-programme.md']) {
    const abs = join(REPO_ROOT, rel);
    assert.equal(existsSync(abs), true, `missing ${rel}`);
    const text = readFileSync(abs, 'utf8');
    // Check registry anchors (never pinning prose sentences: QUALITE-CODE rule 10)
    assert.ok(text.includes('<!-- base:no-program-no-kept -->'), `${rel}: missing no-kept anchor`);
    assert.ok(text.includes('<!-- base:no-program-no-witness -->'), `${rel}: missing no-witness anchor`);
    assert.ok(text.includes('<!-- base:m-portes-tier-3 -->'), `${rel}: missing M-PORTES tier-3 slot`);
    if (rel.startsWith('docs/fr/')) {
      assert.equal(text.includes('—'), false, `${rel}: no em dash in French`);
      assert.equal(text.includes('–'), false, `${rel}: no en dash in French`);
    }
  }
  const index = JSON.parse(readFileSync(join(REPO_ROOT, 'data', 'checks.json'), 'utf8'));
  const check = index.checks.find((/** @type {{ id: string }} */ c) => c.id === 'case:needs/XP16');
  assert.ok(check && check.holds.length > 0, 'data/checks.json must register check case:needs/XP16 holding a need');
  const [header, ...rows] = readFileSync(join(REPO_ROOT, 'data', 'statements.tsv'), 'utf8')
    .split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  const carrierOf = new Map(rows.map((r) => [r[header.indexOf('id')], r[header.indexOf('carrier')]]));
  const uncarried = check.holds.filter((/** @type {string} */ id) => (carrierOf.get(id) ?? '-') === '-');
  assert.deepEqual(uncarried, [], 'data/statements.tsv must give a carrier to the need case:needs/XP16 holds');
});

await test('X120: START-HERE + quickstart (EN & FR) branch by reader, give 6 --json script recipes, state how to stop via .base/, and demo-60-seconds drops git requirement', () => {
  for (const [entry, qs] of [['START-HERE.md', 'docs/quickstart.md'], ['START-HERE.fr.md', 'docs/fr/demarrage-rapide.md']]) {
    const entryText = readFileSync(join(REPO_ROOT, entry), 'utf8');
    const qsText = readFileSync(join(REPO_ROOT, qs), 'utf8');
    assert.ok(entryText.includes('.base/'), `${entry}: must state how to stop by removing .base/`);
    assert.ok(/PATH/i.test(entryText), `${entry}: must warn against two base binaries on PATH (X108b)`);
    const jsonRecipes = (qsText.match(/--json/g) ?? []).length;
    assert.ok(jsonRecipes >= 6, `${qs}: scripts path must hold at least 6 --json recipes (found ${jsonRecipes})`);
    if (entry.endsWith('.fr.md')) {
      assert.equal(entryText.includes('—'), false, `${entry}: no em dash in French`);
      assert.equal(entryText.includes('–'), false, `${entry}: no en dash in French`);
      assert.equal(qsText.includes('—'), false, `${qs}: no em dash in French`);
      assert.equal(qsText.includes('–'), false, `${qs}: no en dash in French`);
    }
  }
  const demoEn = readFileSync(join(REPO_ROOT, 'docs', 'demo-60-seconds.md'), 'utf8');
  assert.equal(/need two standard developer tools,\s*`Git`/i.test(demoEn), false, 'docs/demo-60-seconds.md must not require Git');
  const demoFr = readFileSync(join(REPO_ROOT, 'docs', 'fr', 'demo-60-secondes.md'), 'utf8');
  assert.equal(/faut deux outils standards de développement,\s*`Git`/i.test(demoFr), false, 'docs/fr/demo-60-secondes.md must not require Git');
});

finish();
