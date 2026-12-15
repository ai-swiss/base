#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"]},"title":{"en":"The reading models of the harness surfaces (`test/cases/harness-models.mjs`): the model of each surface whose harness is played, Claude Code and the Cursor CLI, is held case by case by readings of the real harness in `data/readings.tsv` on the version `data/harness-drafts.tsv` names, none older than ninety days before the newest row; the check refuses a model with no reading, a reading of another version or of another decision, a last reading that differs, an old one, rows with no version or two, and a version named where nothing is played.","fr":"Les modèles de lecture des surfaces de harnais (`test/cases/harness-models.mjs`): le modèle de chaque surface dont le harnais est joué, Claude Code et la CLI de Cursor, est tenu cas par cas par des relevés du harnais réel dans `data/readings.tsv` sur la version que nomme `data/harness-drafts.tsv`, aucun de plus de quatre-vingt-dix jours avant la ligne la plus récente; le contrôle refuse un modèle sans relevé, un relevé d'une autre version ou d'une autre décision, un dernier relevé qui diffère, un relevé ancien, des lignes sans version ou à deux versions, et une version nommée là où rien n'est joué."}}
// The reading models of src/core/settings/surfaces/ against the readings of the real harness (scripts/lib/model-
// readings.mjs): the gate reads the recorded readings and the drafts, never a harness, the network or the clock.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite } from '../lib/harness.mjs';
import { heldProblems } from '../../scripts/check-settings-fresh.mjs';
import { MAX_DAYS, caseCheck, caseDigest, modelProblems } from '../../scripts/lib/model-readings.mjs';
import { SURFACES } from '../../src/core/settings/surfaces/index.mjs';
import { draftRows } from '../../src/ops/settings-draft.mjs';

const { test, finish } = createSuite({ summary: 'HARNESS MODELS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const work = mkdtempSync(join(tmpdir(), 'base-models-'));

/** The day of the newest row of the drafts: the gate reads the readings against it, never against the clock. */
const NEWEST = draftRows().map((r) => r.verified).sort().at(-1) ?? '';

await test('the reading model of each surface whose harness is played is held by readings of that harness on the version the drafts name, each case passing and none older than ninety days before the newest row', () => {
  assert.deepEqual(heldProblems(NEWEST, REPO_ROOT), []);
  const played = SURFACES.filter((s) => s.probe !== null);
  assert.deepEqual(played.map((s) => s.id).sort(), ['claude-code', 'cursor-cli']);
  for (const s of played) assert.ok(s.cases.length > 0, s.id);
});

/** A surface of one case, played or not, its model deciding every edit as `decision`. @param {string | null} probe @param {'allow' | 'ask' | 'deny'} decision */
const fakeSurface = (probe, decision) => ({ id: 'fake', harness: 'fake', file: '.fake.json', probe, decide: () => decision, cases: [{ name: 'one', value: {}, act: /** @type {const} */ ({ tool: 'edit', path: 'x' }) }] });

await test('the check of the readings refuses a played model with no reading, a reading on another version, a last reading that differs, one older than ninety days, rows with no version or two, and a version named where nothing is played', () => {
  const s = fakeSurface('fake', 'ask');
  const c = s.cases[0];
  const row = (/** @type {string} */ version) => ({ harness: 'fake', file: '.fake.json', version });
  const reading = (/** @type {string} */ verdict, /** @type {string} */ date, version = '1.0', subject = caseDigest(s, c)) => ({ check: caseCheck(s, c), subject, environment: `harness=fake version=${version} os=darwin`, verdict, date, line: '9', note: 'n' });
  const problems = (/** @type {Record<string, string>[]} */ drafts, /** @type {Record<string, string>[]} */ readings, surface = s) => modelProblems({ drafts, readings, day: '2026-12-11', surfaces: [surface] });
  assert.deepEqual(problems([row('1.0')], [reading('pass', '2026-12-11')]), []);
  assert.match(problems([row('1.0')], []).join(), /no reading of model:fake\/one on fake 1\.0/);
  assert.match(problems([row('1.0')], [reading('pass', '2026-12-11', '2.0')]).join(), /no reading/, 'a reading of another version');
  assert.match(problems([row('1.0')], [reading('pass', '2026-12-11', '1.0', 'sha256:0')]).join(), /no reading/, 'a reading of another decision of the model');
  assert.match(problems([row('1.0')], [reading('pass', '2026-12-10'), reading('fail', '2026-12-11')]).join(), /otherwise than its model/);
  assert.deepEqual(problems([row('1.0')], [reading('fail', '2026-12-10'), reading('pass', '2026-12-11'), reading('void', '2026-12-11')]), [], 'the last decided reading holds');
  const old = new Date(Date.parse('2026-12-11T00:00:00Z') - (MAX_DAYS + 1) * 86400000).toISOString().slice(0, 10);
  assert.match(problems([row('1.0')], [reading('pass', old)]).join(), /more than 90 days/);
  assert.match(problems([row('-')], [reading('pass', '2026-12-11')]).join(), /name no version/);
  assert.match(problems([row('1.0'), row('2.0')], []).join(), /2 versions/);
  assert.match(problems([row('1.0')], [], fakeSurface(null, 'ask')).join(), /no case of its model is played/);
  assert.deepEqual(problems([row('-')], [], fakeSurface(null, 'ask')), []);
});

await test('check-settings-fresh refuses a tree whose readings hold no model: the drafts name a version, and data/readings.tsv has no reading of it', () => {
  const root = join(work, 'no-readings');
  mkdirSync(join(root, 'data'), { recursive: true });
  writeFileSync(join(root, 'data', 'harness-drafts.tsv'), readFileSync(join(REPO_ROOT, 'data', 'harness-drafts.tsv')));
  const header = readFileSync(join(REPO_ROOT, 'data', 'readings.tsv'), 'utf8').split('\n').slice(0, 2).join('\n');
  writeFileSync(join(root, 'data', 'readings.tsv'), `${header}\n`);
  const unheld = heldProblems(NEWEST, root);
  for (const s of SURFACES.filter((x) => x.probe !== null)) for (const c of s.cases) assert.ok(unheld.some((p) => p.includes(`no reading of ${caseCheck(s, c)} `)), caseCheck(s, c));
});

finish();
