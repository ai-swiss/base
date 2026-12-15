#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Write modes, config hardening, and current protocol revision (`test/cases/server-config-modes.mjs`): `--write-mode`, duplicate-key and symlink/FIFO refusal for config and allowances, and protocol revision discovery.","fr":"Modes d'écriture, durcissement de configuration et révision actuelle du protocole (`test/cases/server-config-modes.mjs`): `--write-mode`, refus des clés en double, liens symboliques et FIFO, et découverte de révision."}}
// C4 Batch 2: X102b (`serve --write-mode <value>`), X233 (config & allowances security), X306 (MCP current revision).

import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSuite, freePort, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';
import { copyAgreedHut } from '../lib/run-kit.mjs';
import { readAllowances } from '../../src/core/allowances.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';
import { readServeAllowances } from '../../src/server/allowances.mjs';
import { createMcpCore } from '../../src/server/core.mjs';
import { captureStderr, closeServer } from '../lib/in-process.mjs';
import { startHttpServer } from '../../src/server/http.mjs';

useHermeticGit();
const POSIX_PERMS_SKIP = 'POSIX symlink, FIFO, and chmod ownership checks are POSIX-only';
const { test, finish, skip } = createSuite({ summary: 'SERVER CONFIG MODES', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [POSIX_PERMS_SKIP] });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const MKFIFO = resolveProgram('mkfifo').path;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-c4-batch2-')));
process.env.XDG_CONFIG_HOME = join(work, 'xdg');
const hutCopy = (/** @type {string} */ name) => copyAgreedHut(work, name);

// --- X102b: serve --write-mode <value> ---

await test('X102b: serve --write-mode read offers no writing tools; --write-mode write offers keep and undo', async () => {
  const hut = hutCopy('hut-x102b');
  const sendList = (/** @type {string[]} */ args) => {
    const r = runNode(CLI, ['-C', hut, 'serve', ...args], {
      cwd: work,
      input: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) + '\n',
    });
    assert.equal(r.status, 0, r.stderr);
    const msg = JSON.parse(r.stdout.trim().split('\n')[0]);
    return msg.result.tools.map((/** @type {any} */ t) => t.name);
  };
  const readTools = sendList(['--write-mode', 'read']);
  assert.ok(!readTools.includes('keep') && !readTools.includes('undo'), `read mode must not offer keep/undo: ${readTools}`);
  const writeTools = sendList(['--write-mode', 'write']);
  assert.ok(writeTools.includes('keep') && writeTools.includes('undo'), `write mode must offer keep/undo: ${writeTools}`);
});

await test('X102b: serve --write-mode refuses invalid value (R01 form) and refuses --write with --write-mode (R01 together)', () => {
  const hut = hutCopy('hut-x102b-refuse');
  const bad = runNode(CLI, ['-C', hut, '--json', 'serve', '--write-mode', 'maybe'], { cwd: work });
  assert.equal(bad.status, 2);
  const badEnv = JSON.parse(bad.stdout);
  assert.deepEqual([badEnv.refusal.code, badEnv.refusal.cause], ['R01', 'form'], bad.stdout);

  const both = runNode(CLI, ['-C', hut, '--json', 'serve', '--write', '--write-mode', 'write'], { cwd: work });
  assert.equal(both.status, 2);
  const bothEnv = JSON.parse(both.stdout);
  assert.deepEqual([bothEnv.refusal.code, bothEnv.refusal.cause], ['R01', 'together'], both.stdout);
});

// --- X233: configuration & allowances security ---

await test('X233: config refuses duplicate JSON keys at top level and nested objects (R07 not JSON)', () => {
  const dir = join(work, 'x233-dup');
  mkdirSync(dir, { recursive: true });
  const topDup = join(dir, 'dup-top.json');
  writeFileSync(topDup, '{"time_limit": 30, "time_limit": 60}\n');
  assert.throws(
    () => loadConfig({ configPath: topDup, langFlag: null, standDir: work, rootDir: join(work, 'none') }),
    (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'not JSON',
  );

  const nestedDup = join(dir, 'dup-nested.json');
  writeFileSync(nestedDup, '{"interpreters": {".py": ["python3"], ".py": ["python"]}}\n');
  assert.throws(
    () => loadConfig({ configPath: nestedDup, langFlag: null, standDir: work, rootDir: join(work, 'none') }),
    (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'not JSON',
  );
});

await test('X233: config parses without prototype and rejects __proto__ cleanly', () => {
  const dir = join(work, 'x233-proto');
  mkdirSync(dir, { recursive: true });
  const protoCfg = join(dir, 'proto.json');
  writeFileSync(protoCfg, '{"__proto__": {"polluted": true}}\n');
  assert.throws(
    () => loadConfig({ configPath: protoCfg, langFlag: null, standDir: work, rootDir: join(work, 'none') }),
    (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'unknown key',
  );
  assert.equal(/** @type {any} */ ({}).polluted, undefined, 'Object.prototype must never be polluted');
});

/** Assert `fn` throws R07 `not read`. @param {() => unknown} fn @param {string} msg */
function assertNotRead(fn, msg) {
  assert.throws(fn, (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'file not read', msg);
}

await test('X233: config and allowances refuse symlinks, group-writable files, and group-writable parent dirs', () => {
  if (process.platform === 'win32') return skip(POSIX_PERMS_SKIP);
  const dir = join(work, 'x233-fs');
  mkdirSync(dir, { recursive: true });
  const realCfg = join(dir, 'real.json');
  writeFileSync(realCfg, '{"time_limit": 30}\n', { mode: 0o600 });
  const linkCfg = join(dir, 'link.json');
  symlinkSync(realCfg, linkCfg);
  assertNotRead(() => loadConfig({ configPath: linkCfg, langFlag: null, standDir: work, rootDir: join(work, 'none') }), 'symlink config must be refused');

  const gwDir = join(work, 'x233-gw-parent');
  mkdirSync(gwDir, { recursive: true });
  const inGw = join(gwDir, 'cfg.json');
  writeFileSync(inGw, '{"time_limit": 30}\n', { mode: 0o600 });
  chmodSync(gwDir, 0o775);
  try {
    assertNotRead(() => loadConfig({ configPath: inGw, langFlag: null, standDir: work, rootDir: join(work, 'none') }), 'group-writable parent of config must be refused');
  } finally {
    chmodSync(gwDir, 0o700);
  }

  const realAllow = join(dir, 'allow.jsonl');
  writeFileSync(realAllow, '', { mode: 0o600 });
  const linkAllow = join(dir, 'allow-link.jsonl');
  symlinkSync(realAllow, linkAllow);
  assertNotRead(() => readServeAllowances(linkAllow, work, [join(work, 'none')]), 'symlink allowances must be refused');

  const gwAllowDir = join(work, 'x233-gw-allow');
  mkdirSync(gwAllowDir, { recursive: true });
  const gwAllow = join(gwAllowDir, 'allow.jsonl');
  writeFileSync(gwAllow, '', { mode: 0o600 });
  chmodSync(gwAllowDir, 0o775);
  try {
    assertNotRead(() => readServeAllowances(gwAllow, work, [join(work, 'none')]), 'group-writable parent of allowances must be refused');
  } finally {
    chmodSync(gwAllowDir, 0o700);
  }
});

await test('X233 (B3): intermediate symlink into writable ancestor and FIFO are refused without hanging', () => {
  if (process.platform === 'win32') return skip(POSIX_PERMS_SKIP);
  const badParent = join(work, 'x233-bad-parent');
  const safeSub = join(badParent, 'sub');
  const safeHolder = join(work, 'x233-safe-holder');
  mkdirSync(safeSub, { recursive: true, mode: 0o700 });
  mkdirSync(safeHolder, { recursive: true, mode: 0o700 });
  const cfg = join(safeSub, 'cfg.json');
  writeFileSync(cfg, '{"time_limit": 30}\n', { mode: 0o600 });
  const linkDir = join(safeHolder, 'link-dir');
  symlinkSync(safeSub, linkDir);
  chmodSync(badParent, 0o775);
  try {
    assert.throws(
      () => loadConfig({ configPath: join(linkDir, 'cfg.json'), langFlag: null, standDir: work, rootDir: join(work, 'none') }),
      (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'file not read',
      'intermediate symlink pointing under group-writable ancestor must be refused',
    );
  } finally {
    chmodSync(badParent, 0o700);
  }

  const fifoDir = join(work, 'x233-fifo');
  mkdirSync(fifoDir, { recursive: true, mode: 0o700 });
  const fifo = join(fifoDir, 'pipe.json');
  const mk = MKFIFO ? spawnSync(MKFIFO, [fifo], { encoding: 'utf8', timeout: 5000 }) : { status: 1 };
  if (mk.status === 0) {
    assert.throws(
      () => loadConfig({ configPath: fifo, langFlag: null, standDir: work, rootDir: join(work, 'none') }),
      (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'file not read',
      'FIFO config must be refused immediately without hanging',
    );
  }
});

await test('X233 (B3): CLI readAllowances enforces no-follow, ancestor checks, and no-dup JSON', () => {
  if (process.platform === 'win32') return skip(POSIX_PERMS_SKIP);
  const dir = join(work, 'x233-cli-allow');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const realAllow = join(dir, 'real.jsonl');
  writeFileSync(realAllow, '', { mode: 0o600 });
  const linkAllow = join(dir, 'link.jsonl');
  symlinkSync(realAllow, linkAllow);
  const root = join(work, 'none');

  assert.throws(
    () => readAllowances(linkAllow, root),
    (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'file not read',
    'CLI readAllowances must refuse symlink',
  );

  const gwFile = join(dir, 'gw.jsonl');
  writeFileSync(gwFile, '', { mode: 0o660 });
  chmodSync(gwFile, 0o660);
  assert.throws(
    () => readAllowances(gwFile, root),
    (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'file not read',
    'CLI readAllowances must refuse group-writable file',
  );

  const gwParent = join(work, 'x233-cli-gw-parent');
  mkdirSync(gwParent, { recursive: true, mode: 0o700 });
  chmodSync(gwParent, 0o775);
  try {
    assert.throws(
      () => readAllowances(join(gwParent, 'not-yet-created.jsonl'), root),
      (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'file not read',
      'CLI readAllowances must refuse unsafe existing ancestor even before creation',
    );
  } finally {
    chmodSync(gwParent, 0o700);
  }

  const dupAllow = join(dir, 'dup.jsonl');
  writeFileSync(dupAllow, '{"a":1,"a":2}\n', { mode: 0o600 });
  assert.throws(
    () => readAllowances(dupAllow, root),
    (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'not JSON',
    'CLI readAllowances must refuse duplicate JSON keys',
  );
});

await test('X233: server startup line names the configuration file it reads', async () => {
  const hut = hutCopy('hut-x233-banner');
  const cfgPath = join(work, 'named-cfg.json');
  writeFileSync(cfgPath, '{"time_limit": 45}\n', { mode: 0o600 });
  const { config, catalog } = loadConfig({ configPath: cfgPath, langFlag: null, standDir: work, rootDir: hut });
  const port = await freePort();
  const { value: server, text } = await captureStderr(() => startHttpServer(port, { rootDir: hut, folders: null, config, catalog, packageDir: REPO_ROOT }));
  try {
    assert.ok(text.includes(cfgPath), `expected HTTP startup line to name config ${cfgPath}, got:\n${text}`);
  } finally {
    await closeServer(server);
  }
});

// --- X306: current MCP revision (2026-07-28) & unknown revision error ---

await test('X306: modern unknown revision names the revision gap; docs/limits.md and docs/fr/limites.md document 2026-07-28 support', async () => {
  const hut = hutCopy('hut-x306');
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: hut });
  const core = createMcpCore({ rootDir: hut, folders: null, config, catalog });

  const modernOk = await core.handleJsonRpc(JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'server/discover',
    params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} } },
  }));
  assert.ok(modernOk.response.result?.supportedVersions?.includes('2026-07-28'), JSON.stringify(modernOk.response));

  const modernUnknown = await core.handleJsonRpc(JSON.stringify({
    jsonrpc: '2.0', id: 2, method: 'server/discover',
    params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2027-01-01', 'io.modelcontextprotocol/clientCapabilities': {} } },
  }));
  assert.equal(modernUnknown.response.error?.code, -32022);
  assert.equal(modernUnknown.response.error?.data?.requested, '2027-01-01');
  assert.ok(modernUnknown.response.error?.data?.supported?.includes('2026-07-28'));

  const limitsEn = readFileSync(join(REPO_ROOT, 'docs', 'limits.md'), 'utf8');
  const limitsFr = readFileSync(join(REPO_ROOT, 'docs', 'fr', 'limites.md'), 'utf8');
  assert.ok(!limitsEn.includes('does not speak it'), 'docs/limits.md must no longer claim 2026-07-28 is unsupported');
  assert.ok(!limitsFr.includes('ne la parle pas'), 'docs/fr/limites.md must no longer claim 2026-07-28 is unsupported');
  assert.ok(limitsEn.includes('data/protocols.tsv') && limitsEn.includes('server/discover') && limitsFr.includes('data/protocols.tsv') && limitsFr.includes('server/discover'));
});

await test('C4 finitions: studio_extensions file uses readOwnedFileNoFollow and refuses symlinks', () => {
  if (process.platform === 'win32') return skip(POSIX_PERMS_SKIP);
  const extDir = join(work, 'c4-m4-ext');
  mkdirSync(extDir, { recursive: true, mode: 0o700 });
  const realPanel = join(extDir, 'panel.html');
  writeFileSync(realPanel, '<html><body>panel</body></html>\n', { mode: 0o600 });
  const linkPanel = join(extDir, 'panel-link.html');
  symlinkSync(realPanel, linkPanel);
  const cfgPath = join(extDir, 'cfg.json');
  writeFileSync(cfgPath, JSON.stringify({
    studio_extensions: [{ id: 'demo', label: 'Demo', slot: 'top-tab', file: linkPanel }],
  }), { mode: 0o600 });
  assert.throws(
    () => loadConfig({ configPath: cfgPath, langFlag: null, standDir: work, rootDir: join(work, 'none') }),
    (/** @type {any} */ e) => e?.code === 'R07' && e?.refusalCause === 'file not read',
    'symlink studio_extensions file must be refused by readOwnedFileNoFollow',
  );
});

finish();
