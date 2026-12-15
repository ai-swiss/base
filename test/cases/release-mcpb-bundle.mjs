#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["repository"]},"title":{"en":"Reproducible MCPB bundle (`test/cases/release-mcpb-bundle.mjs`): deterministic ZIP output, read-only default, and schema-valid bundled server.","fr":"Paquet MCPB reproductible (`test/cases/release-mcpb-bundle.mjs`): archive ZIP déterministe, lecture seule par défaut et serveur embarqué conforme au schéma."}}
// X102: single-file `.mcpb` Claude Desktop bundle built cleanly with zero hardcoded machine paths, validated against
// the MCPB manifest contract, and whose bundled server passes the pinned MCP schemas (H109) in read & write modes.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { agreeFolder, createSuite, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';
import { schemaValidator } from '../lib/json-schema-subset.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'RELEASE MCPB BUNDLE', source: new URL(import.meta.url), declares: /^await test\(/gm });

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-c4-mcpb-')));
process.env.XDG_CONFIG_HOME = join(work, 'xdg');

/** Minimal ZIP reader (Central Directory + local headers) to verify the .mcpb archive without external tools. @param {Buffer} buf */
function readZipEntries(buf) {
  const entries = new Map();
  let off = 0;
  while (off + 30 <= buf.length && buf.readUInt32LE(off) === 0x04034b50) {
    const method = buf.readUInt16LE(off + 8);
    const compSize = buf.readUInt32LE(off + 18);
    const nameLen = buf.readUInt16LE(off + 26);
    const extraLen = buf.readUInt16LE(off + 28);
    const name = buf.subarray(off + 30, off + 30 + nameLen).toString('utf8');
    const dataStart = off + 30 + nameLen + extraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = inflateRawSync(raw);
    else throw new Error(`unsupported zip method ${method}`);
    entries.set(name, data);
    off = dataStart + compSize;
  }
  return entries;
}

await test('X102: build-mcpb produces a reproducible .mcpb archive with valid manifest, read-only default, and zero hardcoded machine paths', async () => {
  const { buildMcpb, validateMcpbManifest } = await import('../../scripts/build-mcpb.mjs');
  const out1 = join(work, 'base-1.mcpb');
  const out2 = join(work, 'base-2.mcpb');
  buildMcpb({ outPath: out1 });
  buildMcpb({ outPath: out2 });
  assert.ok(existsSync(out1), 'first .mcpb archive written');
  const bytes1 = readFileSync(out1);
  const bytes2 = readFileSync(out2);
  assert.ok(bytes1.equals(bytes2), '.mcpb build must be byte-for-byte reproducible');

  const entries = readZipEntries(bytes1);
  assert.ok(entries.has('manifest.json'), 'archive must contain manifest.json');
  assert.ok(entries.has('server/base.mjs'), 'archive must contain server/base.mjs');
  for (const rel of ['LICENSE', 'NOTICE', 'LICENSES/Apache-2.0.txt', 'LICENSES/CC-BY-4.0.txt', 'LICENSES/OFL-1.1.txt', 'LICENSES/Unicode-3.0.txt']) {
    assert.ok(entries.has(rel), `archive must carry required legal text ${rel}`);
    assert.ok(entries.get(rel).equals(readFileSync(join(REPO_ROOT, rel))), `${rel} in archive must match repository bytes`);
  }

  const manifestText = entries.get('manifest.json').toString('utf8');
  assert.ok(!manifestText.includes('/Users/') && !manifestText.includes('/home/') && !/[A-Za-z]:\\/.test(manifestText), `manifest must contain zero hardcoded machine paths:\n${manifestText}`);
  const manifest = JSON.parse(manifestText);
  const errs = validateMcpbManifest(manifest);
  assert.deepEqual(errs, [], `manifest failed validation: ${JSON.stringify(errs)}`);

  // Write permission defaults to read-only and passes via --write-mode (X102 + X102b).
  assert.equal(manifest.user_config.write_mode.default, 'read');
  assert.ok(manifest.server.mcp_config.args.includes('--write-mode'));
  assert.ok(manifest.server.mcp_config.args.includes('${user_config.write_mode}'));
  assert.ok(manifest.server.mcp_config.args.includes('${user_config.folder}'));
});

await test('X102: extracted server/base.mjs runs with substituted --write-mode and passes H109 pinned MCP schema', async () => {
  const { buildMcpb } = await import('../../scripts/build-mcpb.mjs');
  const bundlePath = join(work, 'base-run.mcpb');
  buildMcpb({ outPath: bundlePath });
  const entries = readZipEntries(readFileSync(bundlePath));
  const unpackDir = join(work, 'unpacked');
  mkdirSync(join(unpackDir, 'server'), { recursive: true });
  const serverFile = join(unpackDir, 'server', 'base.mjs');
  writeFileSync(serverFile, entries.get('server/base.mjs'));

  const hut = join(work, 'hut');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);

  const schemaDoc = JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'fixtures', 'mcp-schema', '2025-11-25', 'schema.json'), 'utf8'));
  const validator = schemaValidator(schemaDoc);

  const input = [
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'claude-desktop', version: '1.0' } } }),
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
  ].join('\n') + '\n';

  const rRead = spawnSync(process.execPath, [serverFile, '-C', hut, 'serve', '--write-mode', 'read'], { input, encoding: 'utf8', timeout: 30000 });
  assert.equal(rRead.status, 0, rRead.stderr);
  const [initMsg, listMsg] = rRead.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(validator.validate('InitializeResult', initMsg.result), [], JSON.stringify(initMsg.result));
  assert.deepEqual(validator.validate('ListToolsResult', listMsg.result), [], JSON.stringify(listMsg.result));
  const readNames = listMsg.result.tools.map((/** @type {any} */ t) => t.name);
  assert.ok(!readNames.includes('keep') && !readNames.includes('undo'));

  const rWrite = spawnSync(process.execPath, [serverFile, '-C', hut, 'serve', '--write-mode', 'write'], { input, encoding: 'utf8', timeout: 30000 });
  assert.equal(rWrite.status, 0, rWrite.stderr);
  const [, listWrite] = rWrite.stdout.trim().split('\n').map((l) => JSON.parse(l));
  const writeNames = listWrite.result.tools.map((/** @type {any} */ t) => t.name);
  assert.ok(writeNames.includes('keep') && writeNames.includes('undo'));
});

finish();
