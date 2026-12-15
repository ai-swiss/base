#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"MCP additions tests (`test/cases/server-mcp-resources.mjs`): resources, prompts, and output schemas.","fr":"Tests des ajouts MCP (`test/cases/server-mcp-resources.mjs`): ressources, invites et schémas de sortie."}}
// The additions of the configuration key `serve_additions`, each its own switch, off by default: MCP resources that
// read `at` and `facts`, the five prompts of the guide, an output schema on every tool. Off, an addition announces
// nothing and its methods are unknown; on, it announces its capability and its answers fit the official schema of each
// revision the server announces (test/fixtures/mcp-schema/). The listing of tools grows by at most 20 % with output
// schemas (threshold of measure M61).

import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { agreeFolder, createSuite, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';
import { validate } from '../lib/json-schema.mjs';
import { schemaValidator } from '../lib/json-schema-subset.mjs';
import { loadConfig, SERVE_ADDITIONS } from '../../src/core/config.mjs';
import { getData, parseGuideEdits } from '../../src/core/data.mjs';
import { RefusalError } from '../../src/core/envelope.mjs';
import { ENVELOPE_OUTPUT_SCHEMA } from '../../src/server/additions.mjs';
import { openAudit, readAuditRecord } from '../../src/server/audit.mjs';
import { createMcpCore } from '../../src/server/core.mjs';
import { protocolRevisions } from '../../src/server/protocol.mjs';
import { FOLDER_TOOL_PREFIX } from '../../src/server/tools.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'SERVER MCP RESOURCES', source: new URL(import.meta.url), declares: /^await test\(/gm });

const REPLAY = 'replay: node test/cases/server-mcp-resources.mjs';
const revisions = protocolRevisions();
const schemas = new Map(revisions.map((r) => [r.revision, schemaValidator(JSON.parse(readFileSync(join(REPO_ROOT, 'test', 'fixtures', 'mcp-schema', r.revision, 'schema.json'), 'utf8')))]));
const legacy = revisions.filter((r) => r.era === 'legacy').map((r) => r.revision);
const modern = revisions.filter((r) => r.era === 'modern').map((r) => r.revision);
/** The guide's five ways of working, by the name of their prompt. */
const PROMPTS = { 'tidy-up': 'guide/shape/tidy-up', ledger: 'guide/work/run-a-work-ledger', 'propose-adoption': 'guide/start/propose-adoption', 'decision-sheet': 'guide/work/create-a-decision-sheet', delegate: 'guide/work/delegate-to-branches' };

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-ts-additions-')));

/** An agreed copy of the mountain hut, with the guide as its part `guide/` when asked. @param {string} name @param {boolean} [guide] */
function hut(name, guide = false) {
  const dir = join(work, name);
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), dir, { recursive: true });
  if (guide) {
    for (const [path, text] of parseGuideEdits(getData('guide.edits'))) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
  }
  agreeFolder(dir);
  return dir;
}
/** A configuration file outside every folder that names these additions. @param {unknown} additions */
function configFile(additions) {
  const file = join(mkdtempSync(join(work, 'config-')), 'config.json');
  writeFileSync(file, JSON.stringify({ serve_additions: additions }));
  return file;
}
/**
 * A core on one folder, or on several with `folders`, with these additions on.
 * @param {string} dir @param {string[] | null} additions @param {Record<string, any>} [extra]
 */
function core(dir, additions, extra = {}) {
  const roots = extra.folders ? [...extra.folders.values()] : [dir];
  const { config, catalog } = loadConfig({ configPath: additions === null ? null : configFile(additions), langFlag: null, standDir: dir, rootDir: dir, rootDirs: /** @type {any} */ (roots) });
  return createMcpCore({ rootDir: dir, folders: null, config, catalog, ...extra });
}
/** @param {any} c @param {string} method @param {any} [params] @param {string} [revision] */
async function send(c, method, params = {}, revision = undefined) {
  const meta = revision && modern.includes(revision) ? { _meta: { 'io.modelcontextprotocol/protocolVersion': revision, 'io.modelcontextprotocol/clientCapabilities': {} } } : {};
  return (await c.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 7, method, params: { ...params, ...meta } }))).response;
}
const initialize = (/** @type {any} */ c) => send(c, 'initialize', { protocolVersion: legacy.at(-1), capabilities: {}, clientInfo: { name: 'check', version: '1' } });
/** @param {string} revision @param {string} def @param {unknown} value @param {string} what */
function fits(revision, def, value, what) {
  const errs = /** @type {any} */ (schemas.get(revision)).validate(def, value);
  assert.deepEqual(errs, [], `${what} does not fit ${def} of the protocol ${revision}:\n  ${errs.join('\n  ')}\n  ${REPLAY}`);
}

await test('the key serve_additions takes a list of the names of the additions, none twice; any other value is R07 type naming the key', () => {
  const dir = hut('config');
  assert.deepEqual(loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir }).config.serve_additions, []);
  assert.deepEqual(loadConfig({ configPath: configFile([...SERVE_ADDITIONS]), langFlag: null, standDir: dir, rootDir: dir }).config.serve_additions, [...SERVE_ADDITIONS]);
  for (const [bad, key] of [['resources', 'serve_additions'], [['resources', 'tools'], 'serve_additions[1]'], [['prompts', 'prompts'], 'serve_additions[1]'], [[1], 'serve_additions[0]']]) {
    assert.throws(() => loadConfig({ configPath: configFile(bad), langFlag: null, standDir: dir, rootDir: dir }), (/** @type {any} */ err) => {
      assert.ok(err instanceof RefusalError, String(err));
      assert.equal(`${err.code} ${err.refusalCause}`, 'R07 type');
      assert.ok(err.argument.endsWith(` ${key}`), `${JSON.stringify(bad)}: argument ${err.argument}; ${REPLAY}`);
      return true;
    });
  }
});

await test('off by default: initialize announces only tools, no tool has an output schema, and every method of the additions is unknown in each era', async () => {
  const dir = hut('off');
  for (const c of [core(dir, null), core(dir, [])]) {
    assert.deepEqual(Object.keys((await initialize(c)).result.capabilities).sort(), ['experimental', 'tools']);
    for (const revision of [...legacy, ...modern]) {
      assert.ok((await send(c, 'tools/list', {}, revision)).result.tools.every((/** @type {any} */ t) => !('outputSchema' in t)));
      for (const method of ['resources/list', 'resources/templates/list', 'resources/read', 'prompts/list', 'prompts/get']) {
        assert.equal((await send(c, method, { uri: 'base://off/facts', name: 'tidy-up' }, revision)).error?.code, -32601, `${method} ${revision}; ${REPLAY}`);
      }
    }
  }
});

await test('each switch on alone changes only its own part: initialize and tools/list are those of a server with every switch off but for that addition', async () => {
  const dir = hut('alone');
  const off = core(dir, []);
  const init0 = (await initialize(off)).result;
  const list0 = (await send(off, 'tools/list')).result;
  for (const name of SERVE_ADDITIONS) {
    const c = core(dir, [name]);
    const init = (await initialize(c)).result;
    const caps = { ...init0.capabilities, ...(name === 'resources' ? { resources: {} } : {}), ...(name === 'prompts' ? { prompts: {} } : {}) };
    assert.deepEqual(init, { ...init0, capabilities: caps }, `${name}: initialize; ${REPLAY}`);
    const list = (await send(c, 'tools/list')).result;
    const tools = name === 'output_schemas' ? list0.tools.map((/** @type {any} */ t) => ({ ...t, outputSchema: ENVELOPE_OUTPUT_SCHEMA })) : list0.tools;
    assert.deepEqual(list, { tools }, `${name}: tools/list; ${REPLAY}`);
  }
});

await test('resources: the facts and every way of working of the folder are listed, at and facts are templates, and a read answers what the tool answers', async () => {
  const dir = hut('resources');
  const c = core(dir, ['resources']);
  const name = basename(dir);
  const listed = (await send(c, 'resources/list')).result.resources;
  assert.ok(listed.some((/** @type {any} */ r) => r.uri === `base://${name}/facts`), JSON.stringify(listed));
  assert.ok(listed.some((/** @type {any} */ r) => r.uri === `base://${name}/at/reception/group-booking` && r.name === 'reception/group-booking'), JSON.stringify(listed));
  const templates = (await send(c, 'resources/templates/list')).result.resourceTemplates.map((/** @type {any} */ t) => t.uriTemplate);
  assert.deepEqual(templates, [`base://${name}/at/{address}`, `base://${name}/facts/{relation}`]);
  for (const [uri, tool, args] of [[`base://${name}/at/reception/group-booking`, 'at', { address: ['reception/group-booking'] }], [`base://${name}/at/policy.md%23deposit`, 'at', { address: ['policy.md#deposit'] }], [`base://${name}/facts/object`, 'facts', { relations: ['object'] }], [`base://${name}/facts`, 'facts', {}]]) {
    const read = (await send(c, 'resources/read', { uri })).result;
    const called = (await send(c, 'tools/call', { name: tool, arguments: args })).result;
    assert.deepEqual(read, { contents: [{ uri, mimeType: 'text/plain', text: called.content[0].text }] }, `${uri}; ${REPLAY}`);
    assert.equal(called.isError, false, `${uri}: ${called.content[0].text}`);
  }
  assert.equal((await send(c, 'resources/read', { uri: 'base://elsewhere/facts' })).error?.code, -32002);
  assert.equal((await send(c, 'resources/read', { uri: `base://${name}/run/x` })).error?.code, -32002);
  assert.equal((await send(c, 'resources/read', {})).error?.code, -32602);
});

await test('resources with --folders: each folder has its own resources and templates, and a read reaches the folder it names', async () => {
  const sales = hut('sales');
  const legal = hut('legal');
  const c = core(sales, ['resources'], { folders: new Map([['sales', sales], ['legal', legal]]) });
  const uris = (await send(c, 'resources/list')).result.resources.map((/** @type {any} */ r) => r.uri);
  assert.ok(uris.includes('base://sales/facts') && uris.includes('base://legal/at/reception/group-booking'), JSON.stringify(uris));
  const read = (await send(c, 'resources/read', { uri: 'base://legal/at/reception/group-booking' })).result.contents[0].text;
  assert.match(read, /^folder: legal\n/);
});

await test('prompts: the five prompts are listed where a folder holds the guide, none where it does not, and each sends the session to at on its address with one message', async () => {
  assert.deepEqual((await send(core(hut('no-guide'), ['prompts']), 'prompts/list')).result.prompts, []);
  const c = core(hut('guide', true), ['prompts']);
  const prompts = (await send(c, 'prompts/list')).result.prompts;
  assert.deepEqual(prompts.map((/** @type {any} */ p) => p.name), Object.keys(PROMPTS));
  for (const [name, address] of Object.entries(PROMPTS)) {
    const got = (await send(c, 'prompts/get', { name })).result;
    assert.equal(got.messages.length, 1, `${name}: one message, no second text`);
    const [m] = got.messages;
    assert.deepEqual([m.role, m.content.type], ['user', 'text']);
    assert.ok(m.content.text.includes(address) && m.content.text.includes(' at '), `${name}: ${m.content.text}`);
    const page = parseGuideEdits(getData('guide.edits')).get(`${address}/SKILL.md`) ?? '';
    const firstStep = page.split('\n').find((l) => /^1\. /.test(l)) ?? '';
    assert.ok(firstStep !== '' && !m.content.text.includes(firstStep), `${name}: the prompt carries text of the guide`);
    assert.equal(got.description, prompts.find((/** @type {any} */ p) => p.name === name).description);
  }
  assert.equal((await send(c, 'prompts/get', { name: 'no-such' })).error?.code, -32602);
  assert.equal((await send(c, 'prompts/get', {})).error?.code, -32602);
});

await test('prompts with --folders: a prompt names the folder that holds the guide', async () => {
  const plain = hut('plain');
  const guided = hut('guided', true);
  const c = core(plain, ['prompts'], { folders: new Map([['plain', plain], ['guided', guided]]) });
  const text = (await send(c, 'prompts/get', { name: 'ledger' })).result.messages[0].content.text;
  assert.ok(text.includes('guided') && !text.includes('plain'), text);
});

await test('output schemas: every tool carries the envelope schema, every structured result of a call fits it, and the listing grows by at most 20 % (M61)', async () => {
  const dir = hut('schemas');
  for (const perms of [{}, { allowWrite: true, allowRun: true }]) {
    const off = JSON.stringify((await send(core(dir, [], perms), 'tools/list')).result).length;
    const on = JSON.stringify((await send(core(dir, ['output_schemas'], perms), 'tools/list')).result).length;
    assert.ok(on / off <= 1.2, `${JSON.stringify(perms)}: the listing grows from ${off} to ${on} characters, ${((on / off - 1) * 100).toFixed(1)} %; ${REPLAY}`);
  }
  const c = core(dir, ['output_schemas'], { allowWrite: true, allowRun: true, exposeTools: true });
  const tools = (await send(c, 'tools/list')).result.tools;
  assert.ok(tools.every((/** @type {any} */ t) => JSON.stringify(t.outputSchema) === JSON.stringify(ENVELOPE_OUTPUT_SCHEMA)));
  const calls = [['find', { words: ['booking'] }], ['at', { address: ['no/such#thing'] }], ['facts', { relations: ['object'] }], ['check', {}], ['keep', { witness: 'v3:0' }], ['run', { address: 'reception/pricing-tools#tool-calc-stay', values: ['2'] }], ['test', {}], ['why', { rule: 'no/such#rule', address: 'no/such#way' }], ['undo', { list: true }]];
  for (const t of tools.filter((/** @type {any} */ x) => x.name.startsWith('tool_'))) calls.push([t.name, {}]);
  for (const [name, args] of calls) {
    const r = (await send(c, 'tools/call', { name, arguments: args })).result;
    assert.deepEqual(validate(ENVELOPE_OUTPUT_SCHEMA, r.structuredContent), [], `${name}: its structured result does not fit the output schema; ${REPLAY}`);
  }
});

await test('under a subject, resources/read is recorded with that subject, as the call of its tool is; a listing is recorded as tools/list is, not at all', async () => {
  const dir = hut('subject', true);
  const file = join(work, 'subject-audit.jsonl');
  const audit = openAudit({ file, standDir: work, configDir: join(work, 'config', 'base'), lockTimeLimit: 5, words: false });
  const c = core(dir, ['resources', 'prompts'], { audit });
  const name = basename(dir);
  const calls = () => readAuditRecord(readFileSync(file, 'utf8')).map((l) => /** @type {any} */ (l).record);
  const ask = (/** @type {string} */ method, /** @type {any} */ params) => c.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), { subject: 'ana@example.org' });
  await ask('resources/read', { uri: `base://${name}/at/reception/group-booking` });
  assert.deepEqual(calls().map((r) => [r.tool, r.subject]), [['at', 'ana@example.org']], `the record of resources/read; ${REPLAY}`);
  /** @type {Array<[string, Record<string, unknown>]>} */
  const listCalls = [['resources/list', {}], ['resources/templates/list', {}], ['prompts/list', {}], ['tools/list', {}]];
  for (const [method, params] of listCalls) await ask(method, params);
  assert.equal(calls().length, 1, `a listing wrote a line; ${REPLAY}`);
});

await test('a description the folder gives a resource or a prompt carries the words that say the folder declared it, as a folder tool does', async () => {
  const dir = hut('declared', true);
  const c = core(dir, ['resources', 'prompts']);
  const described = (await send(c, 'resources/list')).result.resources.filter((/** @type {any} */ r) => 'description' in r);
  assert.ok(described.length > 0, 'no resource has a description');
  for (const r of described) assert.ok(r.description.startsWith(FOLDER_TOOL_PREFIX), `${r.uri}: ${r.description}; ${REPLAY}`);
  const prompts = (await send(c, 'prompts/list')).result.prompts;
  assert.ok(prompts.length > 0 && prompts.every((/** @type {any} */ p) => typeof p.description === 'string' && p.description.startsWith(FOLDER_TOOL_PREFIX)), `${JSON.stringify(prompts)}; ${REPLAY}`);
  for (const p of prompts) assert.equal((await send(c, 'prompts/get', { name: p.name })).result.description, p.description);
});

await test('every answer of the additions fits the official schema of each revision the server announces', async () => {
  const dir = hut('fit', true);
  const c = core(dir, [...SERVE_ADDITIONS], { allowRun: true });
  const name = basename(dir);
  for (const revision of [...legacy, ...modern]) {
    fits(revision, 'ServerCapabilities', (await initialize(c)).result.capabilities, 'the capabilities');
    fits(revision, 'ListToolsResult', (await send(c, 'tools/list', {}, revision)).result, 'tools/list');
    fits(revision, 'ListResourcesResult', (await send(c, 'resources/list', {}, revision)).result, 'resources/list');
    fits(revision, 'ListResourceTemplatesResult', (await send(c, 'resources/templates/list', {}, revision)).result, 'resources/templates/list');
    fits(revision, 'ReadResourceResult', (await send(c, 'resources/read', { uri: `base://${name}/at/reception/group-booking` }, revision)).result, 'resources/read');
    fits(revision, 'ListPromptsResult', (await send(c, 'prompts/list', {}, revision)).result, 'prompts/list');
    fits(revision, 'GetPromptResult', (await send(c, 'prompts/get', { name: 'tidy-up' }, revision)).result, 'prompts/get');
    const error = await send(c, 'resources/read', { uri: 'base://elsewhere/facts' }, revision);
    fits(revision, schemas.get(revision)?.names.includes('JSONRPCErrorResponse') ? 'JSONRPCErrorResponse' : 'JSONRPCError', error, 'the error of an unknown resource');
  }
});

finish();
