#!/usr/bin/env node
// check: {"kind":"model","exhaustive":false,"requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Model checker of the layer under consent (`test/cases/consent-model.mjs`): every interleaving and crash point of the writers within its bounds, the three scenarios of the verification included; no enumeration capped.","fr":"Vérificateur de modèle de la couche sous le consentement (`test/cases/consent-model.mjs`): tous les entrelacements et points de panne des écritures dans ses bornes, avec les trois scénarios de la vérification; aucune énumération plafonnée."}}
// The model checker of the layer under consent, the small bounded run of every commit (a few seconds): the steps of
// src/core/consent.mjs with the store of the plain binding, explored on the model file system of test/consent/memfs.mjs
// in every scenario that runs fast, and the two writers and the live finish bounded in states, the bound printed on
// each line. The full run is test/consent/release.mjs, a test of the release gate.

import assert from 'node:assert/strict';
import { checkScenario, problemsOf, summaryOf } from '../consent/check.mjs';
import { createSuite } from '../lib/harness.mjs';

const { test, finish } = createSuite({ summary: 'CONSENT MODEL', source: new URL(import.meta.url), declares: /^await test\(/gm });

function judge(res) {
  console.log(`      ${summaryOf(res)}`);
  const problems = problemsOf(res);
  assert.deepEqual(problems, [], problems.join('\n'));
  return res;
}

await test('one writer, saves by rename, removals, nested paths and undo: every crash and every kill, no violation', () => {
  for (const s of ['single', 'nested', 'hand', 'newfile', 'removal', 'undohand']) judge(checkScenario(s, { killAll: true }));
});

await test('power cuts, ordered and weak models, enumerated in full (a capped enumeration fails)', () => {
  for (const m of ['ordered', 'weak']) for (const s of ['single', 'hand']) judge(checkScenario(s, { power: m }));
});

// A bounded run proves nothing beyond its bound, so it holds no statement here: C03 is tested by the crash cases, and
// the full enumeration of these two scenarios runs at the release gate (test/consent/release.mjs).
await test('two writers, and a finish while a keep runs: one wins, nothing silent (bounded at 20,000 states each)', () => {
  for (const s of ['conflict', 'livefix']) {
    const res = judge(checkScenario(s, { maxStates: 20000 }));
    assert.ok(res.states >= 20000 || !res.truncated);
  }
});

await test('two finishers after a keep killed at each of its steps (a removal): no violation at any kill point', () => {
  let points = 0;
  for (let k = 1; ; k++) {
    const res = checkScenario('twofix1rm', { prefix: k });
    if (res.done) break;
    judge(res);
    points++;
  }
  assert.ok(points > 20, `only ${points} kill points: the keep is shorter than its steps`);
});

// Windows locks cannot be played on the volumes of this machine: the model's file system keeps the path open
// (test/consent/memfs.mjs, `blocked`), so the move aside of the placing answers `blocked`, as the port does once
// `rename_time_limit` has passed.
await test('a path another program holds open: placing-incomplete while it is blocked, then the next writing call places the agreed bytes with no new yes, or leaves that program\'s save, announced (a decision of 2.0)', () => {
  for (const s of ['blocked', 'blockedhand']) judge(checkScenario(s, { killAll: true }));
});

// A link onto the path that fails (step 6 of the placing routine): the old bytes go back under their name before
// anything set aside is removed, or stay in aside/, announced, where the link back fails too (I6 of the checker).
await test('a link that fails while placing: every named path holds its old bytes or its new ones, never nothing, and the next writing call places it once the cause is gone', () => {
  for (const s of ['linkfail', 'linkfail2', 'linkfailhand', 'linkfailnew']) judge(checkScenario(s, { killAll: true }));
  judge(checkScenario('linkfail2fix'));
});

await test('a later keep of another path while a path stays held carries it, and the next writing call places it once the cause is gone (bounded at 20,000 states each)', () => {
  for (const s of ['blockedthen', 'linkfailthen']) judge(checkScenario(s, { maxStates: 20000 }));
});

await test('a reason names what the system answered: a link refused for permission or space is not written, a sharing lock is blocked by another program', () => {
  for (const s of ['linkfailspace', 'linkbusy']) judge(checkScenario(s, { killAll: true }));
});

await test('a rename of the store that is refused agrees nothing on bytes the store cannot give back, and loses no byte', () => {
  for (const s of ['objfail', 'manifestfail', 'pendfail', 'uwfail']) judge(checkScenario(s, { killAll: true }));
});

await test('a case-only rename on a volume where both spellings open one entry gives the entry the new spelling before its intent goes, after a crash too', () => {
  judge(checkScenario('respell', { killAll: true }));
});

await test('undo --drop beside a keep that moves the same bytes to the undone store, or appends to the day it rewrites, and beside a finish: no entry written meanwhile is lost', () => {
  for (const s of ['purge', 'purgetoday', 'purgefix']) judge(checkScenario(s));
});

await test('a volume without hard links is refused before any write; a program that writes into an open file is the one stated limit', () => {
  const nl = judge(checkScenario('nolinks'));
  assert.deepEqual(Object.keys(nl.stuck), ['fresh keep after the finish: refused no hard links'], 'a keep on a volume without links was not refused');
  const fd = judge(checkScenario('handfd'));
  assert.ok(Object.keys(fd.violations).every((k) => /^I2 a save was lost /.test(k)), 'handfd shows another violation than the stated limit');
});

finish();
