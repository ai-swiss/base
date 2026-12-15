#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"MCP schema validation tests (`test/cases/server-mcp-schemas.mjs`): every server response verified against pinned schemas.","fr":"Tests de validation des schémas MCP (`test/cases/server-mcp-schemas.mjs`): chaque réponse du serveur vérifiée contre les schémas épinglés."}}
// Every message the server sends fits the official JSON schema of each revision of the tool protocol it announces
// (data/protocols.tsv): `initialize` and `server/discover`, `tools/list`, the results of `tools/call`, `ping` and the
// errors. The schemas are copied in test/fixtures/mcp-schema/ with their address and digest (SOURCES.tsv); a digest
// that differs fails, and a falsified message of each sort fails, so the check cannot pass on a wrong schema or a lax
// validator. The validator (test/lib/json-schema-subset.mjs) has its own cases here.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { agreeFolder, createSuite, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';
import { schemaValidator } from '../lib/json-schema-subset.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { createMcpCore } from '../../src/server/core.mjs';
import { protocolRevisions } from '../../src/server/protocol.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'SERVER MCP SCHEMAS', source: new URL(import.meta.url), declares: /^await test\(/gm });

const DIR = join(REPO_ROOT, 'test', 'fixtures', 'mcp-schema');
const REFETCH = 'fetch it again from the url of test/fixtures/mcp-schema/SOURCES.tsv and write its digest there';

/** The rows of SOURCES.tsv, by revision. */
const SOURCES = (() => {
  const [, head, ...rows] = readFileSync(join(DIR, 'SOURCES.tsv'), 'utf8').split('\n').filter(Boolean);
  const cols = head.split('\t');
  return new Map(rows.map((r) => {
    const o = Object.fromEntries(r.split('\t').map((v, i) => [cols[i], v]));
    return [o.revision, o];
  }));
})();

/** @type {Map<string, ReturnType<typeof schemaValidator>>} */
const schemas = new Map();
for (const r of protocolRevisions()) {
  const file = join(DIR, r.revision, 'schema.json');
  const row = SOURCES.get(r.revision);
  if (!row) throw new Error(`test/fixtures/mcp-schema/SOURCES.tsv has no row for the revision ${r.revision} that data/protocols.tsv announces; copy its schema and ${REFETCH}`);
  schemas.set(r.revision, schemaValidator(JSON.parse(readFileSync(file, 'utf8'))));
}
const legacy = protocolRevisions().filter((r) => r.era === 'legacy').map((r) => r.revision);
const modern = protocolRevisions().filter((r) => r.era === 'modern').map((r) => r.revision);

/**
 * Assert that a value fits a definition of a revision's schema, naming the message, the revision and every error.
 * @param {string} revision @param {string} def @param {unknown} value @param {string} what
 */
function fits(revision, def, value, what) {
  const errs = /** @type {any} */ (schemas.get(revision)).validate(def, value);
  assert.deepEqual(errs, [], `${what} does not fit ${def} of the protocol ${revision} (test/fixtures/mcp-schema/${revision}/schema.json):\n  ${errs.join('\n  ')}\n  replay: node test/cases/server-mcp-schemas.mjs`);
}
/** The name of the error response in a revision's schema. @param {string} revision */
const errorDef = (revision) => (schemas.get(revision)?.names.includes('JSONRPCErrorResponse') ? 'JSONRPCErrorResponse' : 'JSONRPCError');
/** The name of the result response in a revision's schema. @param {string} revision */
const resultDef = (revision) => (schemas.get(revision)?.names.includes('JSONRPCResultResponse') ? 'JSONRPCResultResponse' : 'JSONRPCResponse');

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-ts-mcp-')));
process.env.XDG_CONFIG_HOME = join(work, 'config');
/** An agreed copy of the mountain hut. @param {string} name */
function hut(name) {
  const dir = join(work, name);
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), dir, { recursive: true });
  agreeFolder(dir);
  return dir;
}
/** A core on a folder, with the permissions given. @param {string} dir @param {any} [extra] */
function core(dir, extra = {}) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  return createMcpCore({ rootDir: dir, folders: null, config, catalog, ...extra });
}
/** @param {any} c @param {any} msg @param {any} [transport] */
const send = async (c, msg, transport) => (await c.handleJsonRpc(typeof msg === 'string' ? msg : JSON.stringify({ jsonrpc: '2.0', ...msg }), transport)).response;
/** The `_meta` of a modern request. @param {string} revision */
const meta = (revision) => ({ 'io.modelcontextprotocol/protocolVersion': revision, 'io.modelcontextprotocol/clientCapabilities': {} });

/** The calls of tools that every check plays: an answer, a refusal, a print, a run refused, a run that ran. */
const CALLS = [
  ['find', { words: ['booking'] }],
  ['at', { address: ['no/such#thing'] }],
  ['facts', { relations: ['object'] }],
  ['check', {}],
  ['change', { edits: `${JSON.stringify(['write', 'file', 'season.md', '# Season\n\nOpen in June.\n'])}\n` }],
  ['keep', { witness: 'v3:0' }],
  ['run', { address: 'reception/booking#tool-quote', values: ['2'] }],
  ['test', {}],
  ['why', { rule: 'no/such#rule', address: 'no/such#way' }],
];

await test('the schemas are the copies SOURCES.tsv names: each digest holds, and every revision data/protocols.tsv announces has one', () => {
  for (const r of protocolRevisions()) {
    const file = join(DIR, r.revision, 'schema.json');
    const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
    assert.equal(digest, SOURCES.get(r.revision)?.sha256, `${file}: its SHA-256 is not the one of SOURCES.tsv; ${REFETCH}`);
    assert.match(SOURCES.get(r.revision)?.url ?? '', new RegExp(`/schema/${r.revision}/schema\\.json$`), `SOURCES.tsv: the url of ${r.revision} names another revision`);
  }
});

await test('the validator: each keyword of the subset accepts what fits and refuses what does not; a keyword outside the subset is refused when the schema is read', () => {
  const v = schemaValidator({
    $defs: {
      T: {
        type: 'object',
        required: ['a'],
        properties: {
          a: { type: 'integer', minimum: 1, maximum: 3 },
          b: { enum: ['x', 'y'] },
          c: { const: 'k' },
          d: { type: 'array', items: { type: 'string' }, maxItems: 2 },
          e: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          f: { allOf: [{ type: 'object' }, { required: ['g'] }] },
          h: { $ref: '#/$defs/U' },
        },
        additionalProperties: false,
      },
      U: { type: ['string', 'boolean'] },
    },
  });
  assert.deepEqual(v.validate('T', { a: 2, b: 'x', c: 'k', d: ['p'], e: null, f: { g: 1 }, h: true }), []);
  const bad = {
    a: [{}, { a: 1.5 }, { a: 0 }, { a: 4 }],
    b: [{ a: 1, b: 'z' }],
    c: [{ a: 1, c: 'q' }],
    d: [{ a: 1, d: [1] }, { a: 1, d: ['p', 'q', 'r'] }],
    e: [{ a: 1, e: 3 }],
    f: [{ a: 1, f: {} }],
    h: [{ a: 1, h: 3 }],
    extra: [{ a: 1, z: 1 }],
  };
  for (const [what, values] of Object.entries(bad)) {
    for (const value of values) assert.notDeepEqual(v.validate('T', value), [], `${what}: ${JSON.stringify(value)} passes`);
  }
  assert.throws(() => schemaValidator({ $defs: { T: { type: 'string', pattern: '^a' } } }), /keyword "pattern" is outside the subset/);
});

await test('initialize answers fit InitializeResult of each legacy revision, with and without --folders', async () => {
  const dir = hut('init');
  const other = hut('init-other');
  const folders = new Map([['sales', dir], ['legal', other]]);
  for (const c of [core(dir), core(dir, { folders })]) {
    for (const revision of legacy) {
      const res = await send(c, { id: 1, method: 'initialize', params: { protocolVersion: revision, capabilities: {}, clientInfo: { name: 'check', version: '1' } } });
      fits(revision, resultDef(revision), res, 'the answer to initialize');
      fits(revision, 'InitializeResult', res.result, 'the result of initialize');
    }
  }
});

await test('server/discover answers fit DiscoverResult of each modern revision', async () => {
  const c = core(hut('discover'));
  for (const revision of modern) {
    const res = await send(c, { id: 1, method: 'server/discover', params: { _meta: meta(revision) } });
    fits(revision, resultDef(revision), res, 'the answer to server/discover');
    fits(revision, 'DiscoverResult', res.result, 'the result of server/discover');
  }
});

await test('tools/list, ping and every result of tools/call fit their definitions in each revision, with every permission and with --expose-tools', async () => {
  const dir = hut('calls');
  const c = core(dir, { allowWrite: true, allowRun: true, exposeTools: true });
  for (const revision of [...legacy, ...modern]) {
    const extra = modern.includes(revision) ? { _meta: meta(revision) } : {};
    const listed = await send(c, { id: 1, method: 'tools/list', params: { ...extra } });
    fits(revision, 'ListToolsResult', listed.result, 'the result of tools/list');
    const ping = await send(c, { id: 2, method: 'ping', params: { ...extra } });
    fits(revision, resultDef(revision), ping, 'the answer to ping');
    for (const [name, args] of CALLS) {
      const res = await send(c, { id: 3, method: 'tools/call', params: { name, arguments: args, ...extra } });
      assert.ok(res.result, `${name}: no result: ${JSON.stringify(res)}`);
      fits(revision, 'CallToolResult', res.result, `the result of the tool ${name}`);
    }
  }
});

await test('the errors of the server fit the error response of each revision: method not found, invalid params, an unknown tool, an unsupported revision', async () => {
  const c = core(hut('errors'));
  /** @type {Array<[string[], any]>} */
  const cases = [
    [legacy, { id: 1, method: 'no/such' }],
    [legacy, { id: 2, method: 'tools/call', params: { name: 'no_such_tool', arguments: {} } }],
    [legacy, { id: 3, method: 'tools/call', params: { arguments: {} } }],
    [modern, { id: 4, method: 'no/such', params: { _meta: meta(modern[0]) } }],
    [modern, { id: 5, method: 'tools/call', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2099-01-01', 'io.modelcontextprotocol/clientCapabilities': {} } } }],
  ];
  for (const [revisions, msg] of cases) {
    const res = await send(c, msg);
    assert.ok(res.error, `${JSON.stringify(msg)}: no error: ${JSON.stringify(res)}`);
    for (const revision of revisions) fits(revision, errorDef(revision), res, `the error answer to ${JSON.stringify(msg)}`);
  }
});

await test('an error whose id cannot be read carries no member id, which the revisions from 2025-11-25 on allow: a message that is not JSON, one that is no request', async () => {
  const c = core(hut('no-id'));
  // The schema of 2025-06-18 has no form for an error without an id (its `id` is required and never null), so these
  // two answers are held to the later revisions only.
  const later = [...legacy, ...modern].filter((r) => r !== '2025-06-18');
  for (const raw of ['{"jsonrpc":"2.0","id":1,', '[1,2]', '{"jsonrpc":"1.0","id":null,"method":"ping"}']) {
    const res = await send(c, raw);
    assert.ok(res.error && !('id' in res), `${raw}: ${JSON.stringify(res)}`);
    for (const revision of later) fits(revision, errorDef(revision), res, `the error answer to ${raw}`);
  }
});

await test('a request whose id is no string and no integer is refused -32600 with no member id', async () => {
  const c = core(hut('bad-id'));
  const later = [...legacy, ...modern].filter((r) => r !== '2025-06-18');
  for (const id of ['null', '1.5', '{"a":1}', '[1]', 'true']) {
    const raw = `{"jsonrpc":"2.0","id":${id},"method":"ping"}`;
    const res = await send(c, raw);
    assert.equal(res.error?.code, -32600, `${raw}: ${JSON.stringify(res)}`);
    assert.ok(!('id' in res), `${raw}: the answer carries the id: ${JSON.stringify(res)}`);
    for (const revision of later) fits(revision, errorDef(revision), res, `the error answer to ${raw}`);
  }
});

await test('initialize settles a revision of the table only: one asked that is no row is answered with the highest legacy revision', async () => {
  const c = core(hut('settle'));
  const settled = async (/** @type {string} */ asked) => (await send(c, { id: 1, method: 'initialize', params: { protocolVersion: asked, capabilities: {}, clientInfo: { name: 'check', version: '1' } } })).result.protocolVersion;
  for (const revision of legacy) assert.equal(await settled(revision), revision);
  // The day after the lowest legacy revision: a date between two rows of the table, where it has two, and no row.
  const between = new Date(Date.parse(`${legacy[0]}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  for (const asked of [between, ...modern, '1999-01-01', 'latest']) {
    assert.ok(!legacy.includes(asked));
    assert.equal(await settled(asked), legacy.at(-1), `initialize asked ${asked}`);
  }
});

await test('a falsified message of each sort fails the check: an experimental member that is no object, a tool without its input schema, a content block of no known type, an error whose code is a string', async () => {
  const c = core(hut('falsified'), { allowRun: true });
  for (const revision of legacy) {
    const init = (await send(c, { id: 1, method: 'initialize', params: { protocolVersion: revision, capabilities: {}, clientInfo: { name: 'check', version: '1' } } })).result;
    const bad = { ...init, capabilities: { ...init.capabilities, experimental: { base: 'a string' } } };
    assert.notDeepEqual(schemas.get(revision)?.validate('InitializeResult', bad), [], `${revision}: a string member of experimental passes`);
    const tools = (await send(c, { id: 2, method: 'tools/list' })).result;
    const noSchema = { ...tools.tools[0] };
    delete noSchema.inputSchema;
    assert.notDeepEqual(schemas.get(revision)?.validate('ListToolsResult', { tools: [noSchema] }), [], `${revision}: a tool without inputSchema passes`);
    const called = (await send(c, { id: 3, method: 'tools/call', params: { name: 'find', arguments: { words: ['booking'] } } })).result;
    assert.notDeepEqual(schemas.get(revision)?.validate('CallToolResult', { ...called, content: [{ type: 'bogus', text: 'x' }] }), [], `${revision}: a content block of type bogus passes`);
    const err = await send(c, { id: 4, method: 'no/such' });
    assert.notDeepEqual(schemas.get(revision)?.validate(errorDef(revision), { ...err, error: { ...err.error, code: '-32601' } }), [], `${revision}: an error code that is a string passes`);
  }
});

finish();
