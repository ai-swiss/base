#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Configuration loading tests (`test/cases/server-config.mjs`): duration keys and config validation.","fr":"Tests de chargement de la configuration (`test/cases/server-config.mjs`): clés de durée et validation de configuration."}}
// The durations of the configuration (program 7.1): six keys, each a whole number of seconds, `attest_time_limit` and
// `fetch_time_limit` among them; one name per notion, `time_limit`, for the backend of an extension and for a verifier,
// the old keys still read, each with a line that names the new key.

import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';
import { loadConfig } from '../../src/core/config.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'SERVER CONFIG', source: new URL(import.meta.url), declares: /^await test\(/gm });

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-ts-config-')));
const root = join(work, 'root');
/** A configuration file outside the root, with these keys. @param {string} name @param {any} keys */
function configFile(name, keys) {
  const file = join(work, `${name}.json`);
  writeFileSync(file, JSON.stringify(keys));
  return file;
}
/** @param {string} file */
const load = (file) => loadConfig({ configPath: file, langFlag: null, standDir: work, rootDir: root }).config;

await test('the six durations are keys of the configuration, attest_time_limit and fetch_time_limit 120 seconds by default', () => {
  const plain = load(configFile('none', {}));
  assert.equal(plain.attest_time_limit, 120);
  assert.equal(plain.fetch_time_limit, 120);
  const given = load(configFile('six', { time_limit: 5, module_time_limit: 6, lock_time_limit: 7, rename_time_limit: 8, attest_time_limit: 9, fetch_time_limit: 10 }));
  assert.deepEqual([given.time_limit, given.module_time_limit, given.lock_time_limit, given.rename_time_limit, given.attest_time_limit, given.fetch_time_limit], [5, 6, 7, 8, 9, 10]);
  assert.throws(() => load(configFile('zero', { fetch_time_limit: 0 })), (/** @type {any} */ err) => err.code === 'R07' && err.refusalCause === 'type');
});

await test('time_limit is the one name of a duration: a backend and a verifier take it in seconds; the old keys are read and named', () => {
  const page = join(work, 'ext.html');
  writeFileSync(page, '<p>x</p>');
  const extension = (/** @type {any} */ backend) => ({ studio_extensions: [{ id: 'ext', label: 'Ext', slot: 'top-tab', file: page, backend: { cmd: ['node', '-e', '0'], ...backend } }] });
  const now = /** @type {any} */ (load(configFile('new', { ...extension({ time_limit: 30 }), verifiers: [{ id: 'v', command: ['node', '-e', '0'], time_limit: 40 }] })));
  assert.equal(now.studio_extensions[0].backend.time_limit, 30);
  assert.equal(now.verifiers[0].time_limit, 40);
  assert.deepEqual(now.renamed, []);
  const old = /** @type {any} */ (load(configFile('old', { ...extension({ timeout_ms: 2500 }), verifiers: [{ id: 'v', command: ['node', '-e', '0'], timeout: 40 }] })));
  assert.equal(old.studio_extensions[0].backend.time_limit, 3, 'timeout_ms is not read as whole seconds, rounded up');
  assert.equal(old.verifiers[0].time_limit, 40);
  assert.deepEqual(old.renamed, [['studio_extensions[ext].backend.timeout_ms', 'studio_extensions[ext].backend.time_limit'], ['verifiers[v].timeout', 'verifiers[v].time_limit']]);
  const said = runNode(join(REPO_ROOT, 'src', 'cli.mjs'), ['--config', configFile('old-cli', extension({ timeout_ms: 2500 })), 'version'], { env: { BASE_CONFIG: '' } });
  assert.match(said.stderr, /backend\.timeout_ms.*backend\.time_limit/, `the old key is read with no line that names the new one: ${said.stderr}`);
  const both = configFile('both', extension({ timeout_ms: 2500, time_limit: 3 }));
  assert.throws(() => load(both), (/** @type {any} */ err) => err.code === 'R07' && err.refusalCause === 'type', 'a backend that gives both names is read');
});

finish();
