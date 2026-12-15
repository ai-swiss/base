#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["preview-then-write-edits"]},"title":{"en":"Header writes and closed-subset checks (`test/cases/header-writes-and-remarks.mjs`): `setHeaderKey` removes full blocks and the closed YAML subset refuses malformed opaque scalars with `E250`.","fr":"Écritures d'en-tête et sous-ensemble fermé (`test/cases/header-writes-and-remarks.mjs`): `setHeaderKey` retire des blocs entiers et le sous-ensemble YAML fermé refuse les scalaires opaques mal formés avec `E250`."}}
// The reference program on the header of a skill file: a key it writes or removes takes every line of the old value
// with it, so the header scanner reads the new value and nothing of the old one; and `check` prints the remark the
// scanner gives on an opaque key it could not verify, as a remark row and a head entry whose id is a row of
// `lines.tsv`. Each case asserts values, codes and ids, never a sentence.

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, runNode } from '../lib/harness.mjs';
import { setHeaderKey } from '../../src/core/header.mjs';
import { scanHeader } from '../../src/core/m/header.mjs';

const { test, finish } = createSuite({ summary: 'HEADER WRITES AND REMARKS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-header-remarks-')));

/** The header a skill file's lines give: its two values, its meta keys and its codes. @param {string[]} lines */
function readBack(lines) {
  const h = scanHeader(lines, 'sk', ['allowed-tools']);
  return { name: h.name?.value, description: h.description?.value, metas: h.metas.map((m) => [m.key, m.value]), codes: h.findings.map((f) => f.code) };
}

const FOLDED = ['---', 'name: sk', 'description: >-', '  Line one', '  Line two', 'owner: desk', '---', '# Sk'];

await test('setHeaderKey replaces a folded description with all its lines', () => {
  const lines = setHeaderKey(FOLDED, 'description', 'New desc');
  assert.deepEqual(readBack(lines), { name: 'sk', description: 'New desc', metas: [['owner', 'desk']], codes: [] });
});

await test('setHeaderKey removes a key with its continuation lines and its sequence entries', () => {
  const plain = setHeaderKey(['---', 'name: sk', 'description: d', 'note: a', '  b', '', '  c', 'owner: desk', '---'], 'note', null);
  assert.deepEqual(readBack(plain).metas, [['owner', 'desk']]);
  const listed = setHeaderKey(['---', 'name: sk', 'description: d', 'tags:', '- a', '- b', 'owner: desk', '---'], 'tags', 'x');
  assert.deepEqual(readBack(listed).metas, [['tags', 'x'], ['owner', 'desk']]);
});

await test('setHeaderKey under metadata: replaces and removes a sub-key with its block lines', () => {
  const header = ['---', 'name: sk', 'description: d', 'metadata:', '  note: |', '    one', '    two', '  owner: desk', '---'];
  assert.deepEqual(readBack(setHeaderKey(header, 'note', 'short', { underMetadata: true })).metas, [['metadata.note', 'short'], ['metadata.owner', 'desk']]);
  assert.deepEqual(readBack(setHeaderKey(header, 'note', null, { underMetadata: true })).metas, [['metadata.owner', 'desk']]);
  assert.deepEqual(readBack(setHeaderKey(header, 'team', 'front', { underMetadata: true })).metas.map(([k]) => k), ['metadata.note', 'metadata.owner', 'metadata.team']);
});

await test('check refuses a broken quoted scalar in an opaque key with E250 under the closed subset (M57)', () => {
  const dir = join(work, 'opaque');
  mkdirSync(join(dir, 'sk'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Hut\nBASE: 2.0.\n\nThe desk.\n');
  writeFileSync(join(dir, 'sk', 'SKILL.md'), "---\nname: sk\ndescription: Plan the week\nk: 'it's'\n---\n# Sk\n\nPlan.\n");
  const r = runNode(CLI, ['--json', '-C', dir, 'check'], { env: { BASE_CONFIG: '' } });
  const answer = JSON.parse(r.stdout);
  assert.equal(answer.exit, 1, JSON.stringify(answer));
  const codes = (answer.result.findings ?? []).map((/** @type {any} */ f) => (Array.isArray(f) ? f[1] : f.code));
  assert.ok(codes.includes('E250'), JSON.stringify(answer.result.findings));
  assert.equal((answer.head ?? []).filter((/** @type {any} */ h) => h.id === 'opaque-block-not-verified').length, 0);
});

finish();
