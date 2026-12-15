#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Legal and third-party licence checks (`test/cases/check-legal.mjs`): `scripts/check-legal.mjs` passes on the repository and fails if a third-party fixture takes the BASE copyright holder.","fr":"Contrôles juridiques et titulaires tiers (`test/cases/check-legal.mjs`): `scripts/check-legal.mjs` passe sur le dépôt et échoue si un fichier tiers prend le titulaire de BASE."}}
// Regression checks for scripts/check-legal.mjs: passes on the repository and fails whenever any third-party file
// (MCP schemas, Unicode tables, Inter font, or Contributor Covenant) loses its third-party holder.

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, REPO_ROOT, runNode } from '../lib/harness.mjs';

const CHECK_LEGAL = join(REPO_ROOT, 'scripts', 'check-legal.mjs');
const { test, finish } = createSuite({ summary: 'CHECK LEGAL SUMMARY', source: new URL(import.meta.url), declares: /^await test\(/gm });

const MINIMAL_COPY = [
  'REUSE.toml', 'LICENSE', 'NOTICE', 'package.json',
  'LICENSING.md', 'LICENSING.fr.md', 'TRADEMARKS.md', 'TRADEMARKS.fr.md',
  'GOVERNANCE.md', 'GOVERNANCE.fr.md', 'CONTRIBUTING.md', 'CONTRIBUTING.fr.md',
  'CODE_OF_CONDUCT.md', 'CODE_OF_CONDUCT.fr.md',
  'LICENSES', 'scripts/licences.mjs', 'specs', 'suite', 'suite-interface', 'data',
  'ui/tokens/fonts', 'test/fixtures/mcp-schema', 'test/oracle/cp5/data',
  'assets/guide/pages/start/propose-adoption/proposition.html',
  'assets/guide/pages/work/create-a-decision-sheet/render-decision-sheet.mjs',
  'contrib/studio-cothinker/panel.html', 'docs/mechanisms.html',
  'dist/base.mjs', 'dist/base-from-1.mjs',
  '.github/workflows/release-assets.yml',
];

function makeLegalCopy() {
  const copy = mkdtempSync(join(tmpdir(), 'base-check-legal-'));
  for (const rel of MINIMAL_COPY) cpSync(join(REPO_ROOT, rel), join(copy, rel), { recursive: true });
  return copy;
}

await test('check-legal passes on the repository with all third-party attributions intact', () => {
  const r = runNode(CHECK_LEGAL, ['--root', REPO_ROOT], { timeoutMs: 30000 });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /check-legal: every check passed\./);
});

await test('check-legal fails when test/fixtures/mcp-schema/ takes the BASE copyright holder', () => {
  const copy = makeLegalCopy();
  try {
    const origReuse = readFileSync(join(copy, 'REUSE.toml'), 'utf8');
    const broken = origReuse
      .replace('"test/fixtures/*.json", "test/fixtures/contrib-stubs/**", "test/fixtures/routage-echelle/**", "test/fixtures/trouver-reperes/**", "test/fixtures/jeu-neuf-n2/**", "test/fixtures/jeu-neuf-n3/**", "test/fixtures/mcp-schema/SOURCES.tsv", "test/fixtures/n7-tree.json.gz", "test/fixtures/nospace-cafe/**"', '"test/fixtures/**"')
      .replace(/\[\[annotations\]\]\npath = \["test\/fixtures\/mcp-schema\/\*\/schema\.json"[\s\S]*$/, '');
    writeFileSync(join(copy, 'REUSE.toml'), broken);
    rmSync(join(copy, 'LICENSES', 'MIT.txt'), { force: true });
    const r = runNode(CHECK_LEGAL, ['--root', copy], { timeoutMs: 30000 });
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /Third-party files keep their own copyright holder/);
    assert.match(r.stdout, /test\/fixtures\/mcp-schema\//);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('check-legal fails when a Unicode table (data/chars.txt) takes the BASE copyright holder alone', () => {
  const copy = makeLegalCopy();
  try {
    const orig = readFileSync(join(copy, 'REUSE.toml'), 'utf8');
    const broken = orig.replace('"data/chars.txt", ', '') +
      '\n[[annotations]]\npath = ["data/chars.txt"]\nSPDX-FileCopyrightText = "2026 Charles-Edouard Bardyn and contributors"\nSPDX-License-Identifier = "Unicode-3.0"\n';
    writeFileSync(join(copy, 'REUSE.toml'), broken);
    const r = runNode(CHECK_LEGAL, ['--root', copy], { timeoutMs: 30000 });
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /data\/chars\.txt/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

await test('check-legal fails when Inter font or Contributor Covenant loses its third-party holder', () => {
  const copy1 = makeLegalCopy();
  const copy2 = makeLegalCopy();
  try {
    const orig = readFileSync(join(copy1, 'REUSE.toml'), 'utf8');
    writeFileSync(
      join(copy1, 'REUSE.toml'),
      orig.replace('SPDX-FileCopyrightText = "2016 The Inter Project Authors (https://github.com/rsms/inter)"', 'SPDX-FileCopyrightText = "2026 Charles-Edouard Bardyn and contributors"'),
    );
    const r1 = runNode(CHECK_LEGAL, ['--root', copy1], { timeoutMs: 30000 });
    assert.equal(r1.status, 1, r1.stdout);
    assert.match(r1.stdout, /ui\/tokens\/fonts\//);

    writeFileSync(
      join(copy2, 'REUSE.toml'),
      orig.replace('SPDX-FileCopyrightText = ["Contributor Covenant contributors (https://www.contributor-covenant.org)", "2026 Charles-Edouard Bardyn and contributors"]', 'SPDX-FileCopyrightText = "2026 Charles-Edouard Bardyn and contributors"'),
    );
    const r2 = runNode(CHECK_LEGAL, ['--root', copy2], { timeoutMs: 30000 });
    assert.equal(r2.status, 1, r2.stdout);
    assert.match(r2.stdout, /CODE_OF_CONDUCT\.md/);
  } finally {
    rmSync(copy1, { recursive: true, force: true });
    rmSync(copy2, { recursive: true, force: true });
  }
});

await test('check-legal fails when release-assets.yml publishes base.mjs without NOTICE or embedded licence texts (O1-H10)', () => {
  const copy = makeLegalCopy();
  try {
    const wfFile = join(copy, '.github', 'workflows', 'release-assets.yml');
    const orig = readFileSync(wfFile, 'utf8');
    writeFileSync(wfFile, orig.replaceAll('LICENSES/OFL-1.1.txt', '').replaceAll('OFL-1.1.txt', ''));
    const r = runNode(CHECK_LEGAL, ['--root', copy], { timeoutMs: 30000 });
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /OFL-1\.1\.txt/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

finish();
