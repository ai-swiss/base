#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Seeded protocol and HTTP fuzzer (`test/cases/server-protocol-fuzz.mjs`): reader mutations, MCP responses validated against pinned schemas, and HTTP saturation bursts.","fr":"Testeur aléatoire déterministe du protocole et de HTTP (`test/cases/server-protocol-fuzz.mjs`): mutations du lecteur, réponses MCP validées contre les schémas épinglés et rafales HTTP."}}
// X209: deterministic seeded protocol fuzzer of reader and server with the official pinned MCP JSON schemas as judge.
// Zero crashes, zero 5xx on client faults, every JSON-RPC response schema-valid (both 2025-11-25 and 2026-07-28),
// memory bounded, slow/flooding clients (>64 concurrent burst) covered.

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { agreeFolder, BASE_BIN, createSuite, endProcess, freePort, REPO_ROOT, runNode, startHttpServer as startServerProcess, useHermeticGit } from '../lib/harness.mjs';
import { captureStderr, closeServer } from '../lib/in-process.mjs';
import { schemaValidator } from '../lib/json-schema-subset.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { factsOfTree } from '../../src/core/inforce.mjs';
import { createMcpCore } from '../../src/server/core.mjs';
import { startHttpServer } from '../../src/server/http.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'SERVER PROTOCOL FUZZ', source: new URL(import.meta.url), declares: /^await test\(/gm });

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-c4-fuzz-')));
process.env.XDG_CONFIG_HOME = join(work, 'xdg');

const METHODS = ['initialize', 'ping', 'tools/list', 'tools/call', 'server/discover', 'notifications/initialized', 'unknown/method', '__proto__', 'constructor'];
const TOOL_NAMES = ['find', 'at', 'facts', 'why', 'check', 'change', 'keep', 'undo', 'run', 'test', 'nonexistent', '__proto__'];
const IDS = [1, 'id-1', 0, null, 1.5, true, [], {}, undefined];

/** Deterministic Mulberry32 PRNG for reproducible fuzz corpora. @param {number} seed */
function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @template T @param {() => number} rng @param {readonly T[]} arr @returns {T} */
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

/** @param {() => number} rng @param {number} [maxLen] */
function randomString(rng, maxLen = 80) {
  const alphabet = 'abcXYZ0123 \t\r\n#-:|[](){}"\'\\`__proto__constructor\u0000\u0085\u2028\u202eéü';
  const len = Math.floor(rng() * maxLen);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[Math.floor(rng() * alphabet.length)];
  return out;
}

/** Build one seeded JSON-RPC input message for iteration `i`. @param {() => number} rng @param {number} i */
function buildFuzzMessage(rng, i) {
  const mode = i % 6;
  if (mode === 0) return randomString(rng, 100);
  if (mode === 1) return JSON.stringify(pick(rng, [null, 42, 'str', [], [1, 2], { a: 1 }, { jsonrpc: '1.0', id: 1, method: 'ping' }]));
  if (mode === 2) {
    return `{"jsonrpc":"2.0","id":${i},"method":"tools/call","params":{"name":"${pick(rng, TOOL_NAMES)}","arguments":{"__proto__":{"polluted":true},"constructor":"bad","toString":123}}}`;
  }
  if (mode === 3) {
    const m = pick(rng, METHODS);
    const id = pick(rng, IDS);
    /** @type {Record<string, unknown>} */
    const msg = { jsonrpc: '2.0', method: m, ...(id !== undefined ? { id } : {}) };
    if (m === 'tools/call') msg.params = { name: pick(rng, TOOL_NAMES), arguments: pick(rng, [{}, null, [], { words: [randomString(rng, 40)] }, { address: randomString(rng, 30) }]) };
    if (m === 'initialize') msg.params = { protocolVersion: pick(rng, ['2025-06-18', '2025-11-25', '2026-07-28', '2099-01-01', 123, null]) };
    if (m === 'server/discover') msg.params = { _meta: { 'io.modelcontextprotocol/protocolVersion': pick(rng, ['2026-07-28', '2025-11-25', '2099-01-01', null]), 'io.modelcontextprotocol/clientCapabilities': pick(rng, [{}, null, []]) } };
    return JSON.stringify(msg);
  }
  if (mode === 4) {
    const depth = 70;
    return `{"jsonrpc":"2.0","id":1,"method":"ping","params":${'{"a":'.repeat(depth)}1${'}'.repeat(depth)}}`;
  }
  const modernMethod = i % 12 === 5 ? 'tools/list' : 'tools/call';
  const modernMeta = { 'io.modelcontextprotocol/protocolVersion': pick(rng, ['2026-07-28', '2027-01-01']), 'io.modelcontextprotocol/clientCapabilities': {} };
  const params = modernMethod === 'tools/list'
    ? { _meta: modernMeta }
    : { name: pick(rng, TOOL_NAMES), arguments: { words: [randomString(rng, 25)] }, _meta: modernMeta };
  return JSON.stringify({ jsonrpc: '2.0', id: `m-${i}`, method: modernMethod, params });
}

/** Validate a JSON-RPC response against the pinned 2025-11-25 or 2026-07-28 MCP schema. */
function assertSchemaResponse(/** @type {any} */ resp, /** @type {number} */ i, /** @type {any} */ v2025, /** @type {any} */ v2026, /** @type {{ v2026List: number, v2026Call: number }} */ counts) {
  assert.ok(resp && resp.jsonrpc === '2.0', `invalid JSON-RPC envelope on iter ${i}: ${JSON.stringify(resp)}`);
  if (resp.error) {
    const e1 = v2025.validate('JSONRPCErrorResponse', resp);
    const e2 = v2026.validate('JSONRPCErrorResponse', resp);
    assert.ok(e1.length === 0 || e2.length === 0, `schema invalid error on iter ${i}: ${JSON.stringify(resp)} -> ${JSON.stringify(e1)}`);
    return;
  }
  if (!resp.result) return;
  const isModern = Boolean(resp.result._meta?.['io.modelcontextprotocol/serverInfo']);
  const judge = isModern ? v2026 : v2025;
  if (resp.result.protocolVersion) assert.deepEqual(v2025.validate('InitializeResult', resp.result), []);
  else if (resp.result.supportedVersions) assert.deepEqual(v2026.validate('DiscoverResult', resp.result), []);
  else if (Array.isArray(resp.result.tools)) {
    assert.deepEqual(judge.validate('ListToolsResult', resp.result), []);
    if (isModern) counts.v2026List++;
  } else if (Array.isArray(resp.result.content)) {
    assert.deepEqual(judge.validate('CallToolResult', resp.result), []);
    if (isModern) counts.v2026Call++;
  }
}

/** Send one HTTP request to `127.0.0.1:port`, capturing status/body or a connection error under saturation. */
function sendHttp(/** @type {number} */ port, /** @type {string} */ path, /** @type {{ method?: string, headers?: Record<string, string>, body?: string }} */ { method = 'POST', headers = {}, body = '' } = {}) {
  return /** @type {Promise<{ status: number, body: string, closed?: boolean }>} */ (new Promise((done) => {
    const r = http.request({ host: '127.0.0.1', port, method, path, agent: false, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
    });
    r.on('error', () => done({ status: 0, body: '', closed: true }));
    if (body) r.write(body);
    r.end();
  }));
}

/** Send a slow trickling POST /mcp request in delayed chunks. */
function sendTricklingPing(/** @type {number} */ port, /** @type {string} */ token) {
  return /** @type {Promise<string>} */ (new Promise((done, fail) => {
    const s = net.connect({ host: '127.0.0.1', port }, () => {
      const body = JSON.stringify({ jsonrpc: '2.0', id: 'slow', method: 'ping' });
      s.write(`POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nAuthorization: Bearer ${token}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n`);
      setTimeout(() => s.write(body.slice(0, 10)), 20);
      setTimeout(() => s.write(body.slice(10)), 50);
    });
    let out = '';
    s.on('data', (d) => { out += d.toString('utf8'); });
    s.on('end', () => done(out));
    s.on('error', fail);
  }));
}

await test('X209: seeded reader fuzzer produces zero crashes across 200 adversarial folders with bounded heap growth', () => {
  const rng = prng(0x20261206);
  const heapBefore = process.memoryUsage().heapUsed;
  const templates = [
    '# Title\nBASE: 2.0.\n\n## Rules\n\n### Rule\n\nBody.\n',
    '---\nname: s\ndescription: "d"\n---\n# s\n\n## Tool: t\nScript: x.mjs\nInput: a, number\n',
    '# Info\n\n## Prices\nTable: k\nRanges: n\nDecides: p\n\n| k | n | p |\n| --- | --- | --- |\n| a | 1..5 | 10 |\n| else | * | 0 |\n',
  ];
  for (let i = 0; i < 200; i++) {
    const files = new Map();
    const nFiles = 1 + Math.floor(rng() * 4);
    for (let f = 0; f < nFiles; f++) {
      const name = f === 0 ? 'AGENTS.md' : pick(rng, ['info.md', 'a/SKILL.md', 'a/AGENTS.md', 'examples.md', 'weird .md']);
      const base = pick(rng, templates);
      const cut = Math.floor(rng() * base.length);
      files.set(name, Buffer.from(base.slice(0, cut) + randomString(rng, 120) + base.slice(cut), 'utf8'));
    }
    const facts = factsOfTree({ files, other: [], dots: [] });
    assert.ok(facts && Array.isArray(facts.findings), `seed iteration ${i} failed to return facts`);
  }
  const heapGrowthMb = (process.memoryUsage().heapUsed - heapBefore) / (1024 * 1024);
  assert.ok(heapGrowthMb < 128, `reader fuzzer heap growth exceeded 128 MiB: ${heapGrowthMb.toFixed(1)} MiB`);
});

await test('X209 (M6): seeded MCP server fuzzer validates every response against pinned 2025-11-25 and 2026-07-28 schemas across 300 mutations', async () => {
  const hut = join(work, 'hut-fuzz');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: hut });
  const core = createMcpCore({ rootDir: hut, folders: null, config, catalog, allowWrite: false, allowRun: false });

  const v2025 = schemaValidator(JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'fixtures', 'mcp-schema', '2025-11-25', 'schema.json'), 'utf8')));
  const v2026 = schemaValidator(JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'fixtures', 'mcp-schema', '2026-07-28', 'schema.json'), 'utf8')));
  const rng = prng(0x5eed209);
  const counts = { v2026List: 0, v2026Call: 0 };

  for (let i = 0; i < 300; i++) {
    const ans = await core.handleJsonRpc(buildFuzzMessage(rng, i));
    assert.equal(/** @type {any} */ ({}).polluted, undefined, 'Object.prototype polluted');
    if (ans.isNotification) {
      assert.equal(ans.response, null);
      continue;
    }
    assertSchemaResponse(ans.response, i, v2025, v2026, counts);
  }
  assert.ok(counts.v2026List > 0, 'expected modern 2026-07-28 ListToolsResult responses validated against v2026');
  assert.ok(counts.v2026Call > 0, 'expected modern 2026-07-28 CallToolResult responses validated against v2026');
});

await test('X209 (M6): HTTP door fuzzer (seeded mutations, slow client, >64 concurrent burst) produces zero 500s and keeps server healthy', async () => {
  const hut = join(work, 'hut-http-fuzz');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: hut });
  const port = await freePort();
  const { value: server, text: banner } = await captureStderr(() => startHttpServer(port, { rootDir: hut, folders: null, config, catalog, packageDir: REPO_ROOT }));
  const token = /** @type {RegExpExecArray} */ (/#token=([A-Za-z0-9_-]+)/.exec(banner))[1];
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const rng = prng(0x4779f00d);

  try {
    // 1. Seeded adversarial HTTP requests: ZERO 5xx allowed.
    const paths = ['/mcp', '/ext-call', '/docs/../../etc/passwd', '/nonexistent', '/studio-config'];
    const methods = ['POST', 'GET', 'PUT', 'DELETE'];
    for (let i = 0; i < 30; i++) {
      const p = pick(rng, paths);
      const method = pick(rng, methods);
      const body = method === 'POST' || method === 'PUT' ? pick(rng, ['{bad json', '', '{}', '{"extension":"__proto__","payload":{}}', randomString(rng, 40)]) : '';
      /** @type {Record<string, string>} */
      let hdrs = auth;
      if (i % 3 === 0) hdrs = { 'Content-Type': 'text/plain' };
      else if (i % 5 === 0) hdrs = { ...auth, Origin: 'http://evil.example' };
      const r = await sendHttp(port, p, { method, headers: hdrs, body });
      assert.ok(r.status > 0 && r.status < 500, `5xx on seeded HTTP fault ${method} ${p}: ${r.status} ${r.body}`);
    }

    // 2. Slow trickling client + concurrent burst of 80 requests (>64 cap): clean 200/503/cap, ZERO 500s!
    const slow = sendTricklingPing(port, token);
    const burst = Promise.all(Array.from({ length: 80 }, (_, i) =>
      sendHttp(port, '/mcp', { headers: auth, body: JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: 'ping' }) })
    ));
    const [slowOut, burstRes] = await Promise.all([slow, burst]);
    assert.match(slowOut, /^HTTP\/1\.1 (?:200|503)\b/, slowOut);
    const okCount = burstRes.filter((r) => r.status === 200).length;
    const capCount = burstRes.filter((r) => r.status === 503 || r.closed).length;
    assert.ok(okCount > 0, `expected some 200 responses in burst, got ${JSON.stringify(burstRes.map((r) => r.status))}`);
    assert.equal(okCount + capCount, burstRes.length, `unexpected statuses in >64 burst: ${JSON.stringify(burstRes.map((r) => r.status))}`);
    for (const r of burstRes) assert.notEqual(r.status, 500, 'HTTP 500 during >64 burst');

    // 3. Server stays alive and healthy after burst.
    const healthy = await sendHttp(port, '/mcp', { headers: auth, body: JSON.stringify({ jsonrpc: '2.0', id: 999, method: 'ping' }) });
    assert.equal(healthy.status, 200);
  } finally {
    await closeServer(server);
  }
});

// Messages that two readers of JSON read differently, which Part 1 (I.4.1, JSON read) holds no JSON: an object that
// names a key twice (one reader keeps the first value, JSON.parse the last), a value nested deeper than 64 levels, and
// a lone surrogate. Each door of the server answers each -32700 with no id, and answers the next message.
const NOT_READ = [
  '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"facts","arguments":{"relations":["state"]},"arguments":{}}}',
  `{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"facts","arguments":{"relations":${'['.repeat(70)}${']'.repeat(70)}}}}`,
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"find","arguments":{"words":["\\ud800"]}}}',
];
const PARSE_ERROR = { jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' } };

await test('S5: a message with a key twice, a value nested deeper than 64 levels or a lone surrogate is -32700 Parse error on standard input', () => {
  const hut = join(work, 'hut-strict-stdio');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  const r = runNode(BASE_BIN, ['-C', hut, 'serve'], { input: `${[...NOT_READ, '{"jsonrpc":"2.0","id":9,"method":"ping"}'].join('\n')}\n` });
  const answers = r.stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.deepEqual(answers.filter((a) => a.id === undefined), NOT_READ.map(() => PARSE_ERROR), r.stdout + r.stderr);
  assert.deepEqual(answers.filter((a) => a.id !== undefined), [{ jsonrpc: '2.0', id: 9, result: {} }], r.stdout);
});

await test('S5: a body with a key twice, a value nested deeper than 64 levels or a lone surrogate is -32700 Parse error over HTTP', async () => {
  const hut = join(work, 'hut-strict-http');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  const server = await startServerProcess((/** @type {number} */ port) => ['-C', hut, 'serve', '--http', String(port)]);
  const headers = { Authorization: `Bearer ${server.token}`, 'Content-Type': 'application/json' };
  try {
    for (const body of NOT_READ) {
      const r = await sendHttp(server.port, '/mcp', { headers, body });
      assert.deepEqual([r.status, JSON.parse(r.body)], [200, PARSE_ERROR], body);
    }
    const ping = await sendHttp(server.port, '/mcp', { headers, body: '{"jsonrpc":"2.0","id":9,"method":"ping"}' });
    assert.deepEqual([ping.status, JSON.parse(ping.body)], [200, { jsonrpc: '2.0', id: 9, result: {} }]);
  } finally {
    await endProcess(server.proc);
  }
});

finish();
