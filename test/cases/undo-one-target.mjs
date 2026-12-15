#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Undo of a rename by case (`test/cases/undo-one-target.mjs`): `undo` returns a folder renamed by case alone under the spelling of the agreed state, its text kept.","fr":"Annulation d'un renommage par la casse (`test/cases/undo-one-target.mjs`): `undo` rend un dossier renommé par la seule casse sous l'écriture de l'état convenu, son texte gardé."}}
// `undo` on a rename by case alone (Part 1, I.5.8, One target for two spellings): on a volume that folds case, the
// path K holds and the file `undo` would remove are one entry. It is compared once, returned with K's bytes under K's
// spelling, and never removed. On a volume that tells the two names apart they are two targets, which the case
// declares as a skip.
//
//   node test/cases/undo-one-target.mjs

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, runBase, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();
const CASE_KEPT = 'the temporary folder lies on a volume that tells names apart by case: two spellings are two targets there';
const { test, finish, skip } = createSuite({ summary: 'UNDO ONE TARGET', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [CASE_KEPT] });

/** Whether the volume of `dir` opens one entry under two spellings that differ by case. @param {string} dir */
function foldsCase(dir) {
  writeFileSync(join(dir, 'Probe'), '');
  return existsSync(join(dir, 'probe'));
}

const FACE = '# Desk\nBASE: 2.0.\n\nA desk.\n\n## Rules\n\n### Greet\n\nGreet every guest.\n';
const KITCHEN = '# Kitchen\n\n## Rules\n\n### Wash\n\nWash your hands.\n';
const json = (/** @type {string} */ dir, /** @type {string[]} */ args) => JSON.parse(runBase(['-C', dir, '--json', ...args]).stdout);

await test('undo of a folder renamed by case alone returns it under the spelling of K, its text kept', () => {
  const work = mkdtempSync(join(tmpdir(), 'base-undo-one-target-'));
  if (!foldsCase(work)) return skip(CASE_KEPT);
  const dir = join(work, 'desk');
  mkdirSync(join(dir, 'Kitchen'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), FACE);
  writeFileSync(join(dir, 'Kitchen', 'AGENTS.md'), KITCHEN);
  const first = json(dir, ['change']);
  assert.equal(json(dir, ['keep', first.result.witness]).result.outcome, 'kept');
  renameSync(join(dir, 'Kitchen'), join(dir, 'moving'));
  renameSync(join(dir, 'moving'), join(dir, 'kitchen'));
  const shown = json(dir, ['change']);
  const undone = json(dir, ['undo', shown.result.witness]);
  assert.equal(undone.refusal, null, `undo refused the one target: ${JSON.stringify(undone.refusal)}`);
  assert.equal(undone.result.outcome, 'returned');
  assert.deepEqual([undone.result.returned, undone.result.removed], [['Kitchen/AGENTS.md'], []], 'the one target is returned, and nothing is said removed');
  assert.deepEqual(readdirSync(dir).filter((n) => !n.startsWith('.')).sort(), ['AGENTS.md', 'Kitchen']);
  assert.equal(readFileSync(join(dir, 'Kitchen', 'AGENTS.md'), 'utf8'), KITCHEN);
});

finish();
