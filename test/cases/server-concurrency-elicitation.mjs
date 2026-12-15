#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Server concurrency, stdio backpressure, hostile paths, and elicitation (`test/cases/server-concurrency-elicitation.mjs`): concurrent reads during slow writes on HTTP and stdio, path hardening, and MCP host elicitation.","fr":"Concurrence du serveur, contre-pression stdio, chemins hostiles et élicitation (`test/cases/server-concurrency-elicitation.mjs`): lectures concurrentes pendant une écriture lente sur HTTP et stdio, durcissement des chemins et élicitation MCP."}}
// C4 Batch 4: X231 (server concurrency, connection cap, put handle, hostile paths, prototype-free JSON, stdio backpressure)
// and X122 (MCP elicitation gate: off by default, accept/decline/timeout when enabled for a measured host).

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { agreeFolder, allowTool, createSuite, freePort, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';
import { captureStderr, closeServer } from '../lib/in-process.mjs';
import { copyAgreedHut } from '../lib/run-kit.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';
import { readServeAllowances } from '../../src/server/allowances.mjs';
import { openAudit, readAuditRecord } from '../../src/server/audit.mjs';
import { createMcpCore } from '../../src/server/core.mjs';
import { extCallOf } from '../../src/server/ext-call.mjs';
import { startHttpServer } from '../../src/server/http.mjs';
import { serveJsonRpcLines } from '../../src/server/stdio.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'SERVER CONCURRENCY ELICITATION', source: new URL(import.meta.url), declares: /^await test\(/gm });

const MKFIFO = resolveProgram('mkfifo').path;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-c4-batch4-')));
process.env.XDG_CONFIG_HOME = join(work, 'xdg');
const hutCopy = (/** @type {string} */ name) => copyAgreedHut(work, name);

/** @param {number} port @param {string} token @param {Record<string, unknown>} msg @returns {Promise<{ status: number | undefined, body: any }>} */
function mcpPost(port, token, msg) {
  return new Promise((done, fail) => {
    const req = http.request({
      host: '127.0.0.1', port, method: 'POST', path: '/mcp', agent: false,
      headers: { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
    });
    req.on('error', fail);
    req.end(JSON.stringify({ jsonrpc: '2.0', ...msg }));
  });
}

// --- X231: reads never wait behind a write; writes serialize cleanly ---

/** Create a folder with a slow local tool writing start/end traces and a started flag file. */
function makeSlowToolFolder(/** @type {string} */ name, /** @type {string} */ startedFlag, /** @type {string} */ orderLog) {
  const root = join(work, name);
  mkdirSync(join(root, 'kit'), { recursive: true });
  writeFileSync(join(root, 'AGENTS.md'), '# Kit\nBASE: 2.0.\n\n## Ways of working\n\n### Hello\nUse when: greeting.\n\nSay hello.\n');
  writeFileSync(join(root, 'kit', 'SKILL.md'), '---\nname: kit\ndescription: "Slow writer."\n---\n# kit\n\n## Tool: slow\nScript: slow.mjs\nEffect: notes.write (local): writes slowly\nInput: tag, text\n');
  writeFileSync(join(root, 'kit', 'slow.mjs'), `import { appendFileSync, writeFileSync } from "node:fs";\nconst tag = process.argv[2];\nappendFileSync(${JSON.stringify(orderLog)}, "start:" + tag + "\\n");\nwriteFileSync(${JSON.stringify(startedFlag)}, tag);\nsetTimeout(() => { appendFileSync(${JSON.stringify(orderLog)}, "end:" + tag + "\\n"); process.stdout.write("done:" + tag + "\\n"); }, 350);\n`);
  agreeFolder(root);
  const allowFile = join(work, `${name}-allow.jsonl`);
  writeFileSync(allowFile, '');
  allowTool(root, 'kit#tool-slow', allowFile);
  return { root, allowFile };
}

await test('X231: a read/search (find, at) completes immediately while a slow write (run) is in flight, and two writes serialize cleanly', async () => {
  const startedFlag = join(work, 'x231-slow-started');
  const orderLog = join(work, 'x231-write-order.txt');
  const { root, allowFile } = makeSlowToolFolder('x231-conc', startedFlag, orderLog);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: root });
  const port = await freePort();
  const { value: server, text: banner } = await captureStderr(() => startHttpServer(port, {
    rootDir: root, folders: null, config, catalog, allowWrite: true, allowRun: true,
    allowances: readServeAllowances(allowFile, work, [realpathSync.native(root)]), packageDir: REPO_ROOT,
  }));
  const token = /** @type {RegExpExecArray} */ (/#token=([A-Za-z0-9_-]+)/.exec(banner))[1];
  try {
    /** @type {string[]} */
    const events = [];
    const w1 = mcpPost(port, token, { id: 1, method: 'tools/call', params: { name: 'run', arguments: { address: 'kit#tool-slow', values: ['tag=first'] } } }).then((r) => { events.push('w1'); return r; });
    const w2 = mcpPost(port, token, { id: 2, method: 'tools/call', params: { name: 'run', arguments: { address: 'kit#tool-slow', values: ['tag=second'] } } }).then((r) => { events.push('w2'); return r; });
    for (let i = 0; i < 100 && !existsSync(startedFlag); i++) await new Promise((r) => setTimeout(r, 15));
    assert.ok(existsSync(startedFlag), 'slow tool did not start');
    const readRes = await mcpPost(port, token, { id: 3, method: 'tools/call', params: { name: 'find', arguments: { words: ['greeting'] } } });
    events.push('find');
    assert.equal(readRes.status, 200);
    assert.equal(readRes.body.result.structuredContent.refusal, null);
    const [r1, r2] = await Promise.all([w1, w2]);
    assert.equal(r1.body.result.structuredContent.result.executed, 'yes');
    assert.equal(r2.body.result.structuredContent.result.executed, 'yes');
    assert.equal(events[0], 'find', `read waited behind write: completion order was ${JSON.stringify(events)}`);
    assert.deepEqual(readFileSync(orderLog, 'utf8').trim().split('\n'), ['start:first', 'end:first', 'start:second', 'end:second']);
  } finally {
    await closeServer(server);
  }
});

// --- X231: hostile path names refused on put ---

await test('X231: put refuses trailing dots/spaces, colons/ADS, drive-relative paths, and Windows device names (CON, NUL)', async () => {
  const hut = hutCopy('hut-x231-paths');
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: hut });
  const core = createMcpCore({ rootDir: hut, folders: null, config, catalog, allowWrite: true });
  mkdirSync(join(hut, '.proposed'), { recursive: true });
  const src = join(hut, '.proposed', 'ok.txt');
  writeFileSync(src, '# OK\n\nBody.\n');

  const hostile = ['bad.md.', 'bad.md ', 'note.md:stream', 'C:relative.md', 'CON', 'con.md', 'NUL.md', 'dir/COM1.md', 'dir/LPT1'];
  for (const name of hostile) {
    const res = await core.handleJsonRpc(JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'change', arguments: { put: [`${name}=${src}`] } },
    }));
    const env = res.response.result.structuredContent;
    assert.ok(env.refusal !== null, `hostile path "${name}" must be refused, got: ${JSON.stringify(env)}`);
  }
});

// --- X231: stdio pauses input under backpressure ---

await test('X231: stdio server pauses input under backpressure and resumes cleanly without dropping messages', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const outLines = [];
  output.on('data', (c) => {
    for (const l of c.toString('utf8').split('\n')) if (l) outLines.push(JSON.parse(l));
  });
  let paused = false;
  const origPause = input.pause.bind(input);
  input.pause = () => { paused = true; return origPause(); };

  const handler = async (/** @type {string} */ line) => {
    const m = JSON.parse(line);
    await new Promise((r) => setTimeout(r, 5));
    return { isNotification: false, response: { jsonrpc: '2.0', id: m.id, result: {} } };
  };
  const done = serveJsonRpcLines(input, output, handler);
  const total = 50;
  let batch = '';
  for (let i = 1; i <= total; i++) batch += JSON.stringify({ jsonrpc: '2.0', id: i, method: 'ping' }) + '\n';
  input.end(batch);
  await done;
  assert.equal(outLines.length, total, `expected ${total} responses, got ${outLines.length}`);
  assert.ok(paused, 'stdio server must pause input when pending queue passes backpressure limit');
});

// --- X122: MCP elicitation stays off by default; when enabled for a host, accept/decline/timeout behave strictly ---

await test('X122: elicitation is off by default even when a client declares capabilities.elicitation', async () => {
  const hut = hutCopy('hut-x122-off');
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: hut });
  const core = createMcpCore({ rootDir: hut, folders: null, config, catalog, allowWrite: true });

  await core.handleJsonRpc(JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: { elicitation: {} }, clientInfo: { name: 'test-host', version: '1.0' } },
  }));
  const edits = `${JSON.stringify(['write', 'file', 'note.md', '# Note\n\nHi.\n'])}\n`;
  const ch = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'change', arguments: { edits } } }));
  const witness = ch.response.result.structuredContent.result.witness;

  let elicited = false;
  const kept = await core.handleJsonRpc(
    JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'keep', arguments: { witness, edits } } }),
    { elicit: async () => { elicited = true; return { action: 'accept', content: { confirm: true } }; } },
  );
  assert.equal(elicited, false, 'elicitation must stay off by default');
  assert.equal(kept.response.result.structuredContent.result.outcome, 'kept');
});

/** Create an elicitation-enabled MCP core of a transport with one client (stdio), initialized by a client declaring capabilities.elicitation. */
async function createElicitCore(/** @type {string} */ name, /** @type {string} */ auditName, /** @type {{ folders?: boolean, timeoutMs?: number }} */ opts = {}) {
  const hut = hutCopy(name);
  const auditFile = join(work, auditName);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: hut });
  const audit = openAudit({ file: auditFile, standDir: work, configDir: join(work, 'xdg', 'base'), lockTimeLimit: 5, words: false });
  const core = createMcpCore({
    rootDir: hut, folders: opts.folders ? new Map([['hut', hut]]) : null, config, catalog, allowWrite: true, audit,
    elicitation: { enabled: true, timeoutMs: opts.timeoutMs ?? 80 }, sessionful: true,
  });
  await core.started();
  await core.handleJsonRpc(JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: { elicitation: {} }, clientInfo: { name: 'measured-host', version: '1.0' } },
  }));
  return { hut, auditFile, core };
}

await test('X122: when elicitation is enabled for a client declaring it, accept writes with "asked: through the host; answered: accept", decline and timeout write nothing', async () => {
  const { hut, auditFile, core } = await createElicitCore('hut-x122-on', 'x122-audit.jsonl');
  const edits = `${JSON.stringify(['write', 'file', 'elicit.md', '# Elicit\n\nAgreed via host.\n'])}\n`;
  const ch = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'change', arguments: { edits } } }));
  const witness = ch.response.result.structuredContent.result.witness;

  /** @type {any} */
  let sawPrompt = null;
  let lockHeldDuringPrompt = null;
  const declined = await core.handleJsonRpc(
    JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'keep', arguments: { witness, edits } } }),
    { elicit: async (/** @type {any} */ req) => { sawPrompt = req; lockHeldDuringPrompt = existsSync(join(hut, '.base', 'kept.lock')); return { action: 'decline' }; } },
  );
  assert.ok(sawPrompt && typeof sawPrompt.message === 'string' && sawPrompt.message.includes(witness), 'dialog must carry full print and witness');
  assert.equal(sawPrompt.requestedSchema?.properties?.confirm?.default, false, 'default answer must be refusal (false)');
  assert.equal(lockHeldDuringPrompt, false, 'elicitation must happen BEFORE any lock is taken');
  assert.ok(declined.response.result.structuredContent.refusal !== null, 'decline must refuse');
  assert.equal(existsSync(join(hut, 'elicit.md')), false, 'decline must write nothing');

  const timedOut = await core.handleJsonRpc(
    JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'keep', arguments: { witness, edits } } }),
    { elicit: () => new Promise(() => {}) },
  );
  assert.ok(timedOut.response.result.structuredContent.refusal !== null, 'timeout must refuse');
  assert.equal(existsSync(join(hut, 'elicit.md')), false, 'timeout must write nothing');

  const accepted = await core.handleJsonRpc(
    JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'keep', arguments: { witness, edits } } }),
    { elicit: async () => ({ action: 'accept', content: { confirm: true } }) },
  );
  const env = accepted.response.result.structuredContent;
  assert.equal(env.refusal, null, JSON.stringify(env));
  assert.equal(env.result.outcome, 'kept');
  assert.equal(env.result.elicitation, 'asked: through the host; answered: accept');
  assert.equal(existsSync(join(hut, 'elicit.md')), true);

  const records = readAuditRecord(readFileSync(auditFile, 'utf8')).filter((e) => 'record' in e).map((e) => e.record);
  const keptRec = records.find((r) => r.event === 'call' && r.tool === 'keep' && r.exit === 0);
  assert.equal(keptRec?.elicitation, 'asked: through the host; answered: accept', JSON.stringify(keptRec));
});

await test('over HTTP the server keeps no session: one client initialize that declares elicitation decides nothing for a keep of another', async () => {
  const hut = hutCopy('hut-no-session');
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: hut });
  const core = createMcpCore({ rootDir: hut, folders: null, config, catalog, allowWrite: true, elicitation: { enabled: true, timeoutMs: 80 } });
  await core.handleJsonRpc(JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: { elicitation: {} }, clientInfo: { name: 'one-client', version: '1.0' } },
  }));
  const edits = `${JSON.stringify(['write', 'file', 'note.md', '# Note\n\nHi.\n'])}\n`;
  const ch = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'change', arguments: { edits } } }));
  const witness = ch.response.result.structuredContent.result.witness;
  let elicited = false;
  const kept = await core.handleJsonRpc(
    JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'keep', arguments: { witness, edits } } }),
    { headers: {}, subject: null, elicit: async () => { elicited = true; return { action: 'decline' }; } },
  );
  assert.equal(elicited, false, 'the initialize of one client decided for another');
  assert.equal(kept.response.result.structuredContent.result.outcome, 'kept');
});

await test('B4: stdio server answers reads concurrently while a slow write is in flight', async () => {
  const root = join(work, 'b4-stdio-conc');
  const startedFlag = join(work, 'b4-started');
  mkdirSync(join(root, 'kit'), { recursive: true });
  writeFileSync(join(root, 'AGENTS.md'), '# Kit\nBASE: 2.0.\n\n## Ways of working\n\n### Hello\nUse when: greeting.\n\nSay hello.\n');
  writeFileSync(join(root, 'kit', 'SKILL.md'), '---\nname: kit\ndescription: "Slow."\n---\n# kit\n\n## Tool: slow\nScript: slow.mjs\nEffect: notes.write (local): writes slowly\nInput: tag, text\n');
  writeFileSync(join(root, 'kit', 'slow.mjs'), `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(startedFlag)}, "1"); setTimeout(() => process.stdout.write("done\\n"), 350);\n`);
  agreeFolder(root);
  const allowFile = join(work, 'b4-allow.jsonl');
  writeFileSync(allowFile, '');
  allowTool(root, 'kit#tool-slow', allowFile);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: root });
  const core = createMcpCore({
    rootDir: root, folders: null, config, catalog, allowWrite: true, allowRun: true,
    allowances: readServeAllowances(allowFile, work, [realpathSync.native(root)]),
  });
  const input = new PassThrough();
  const output = new PassThrough();
  /** @type {number[]} */
  const order = [];
  output.on('data', (c) => {
    for (const l of c.toString('utf8').split('\n')) if (l) order.push(JSON.parse(l).id);
  });
  const done = serveJsonRpcLines(input, output, core.handleJsonRpc);
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'run', arguments: { address: 'kit#tool-slow', values: ['tag=a'] } } }) + '\n');
  for (let i = 0; i < 100 && !existsSync(startedFlag); i++) await new Promise((r) => setTimeout(r, 15));
  assert.ok(existsSync(startedFlag), 'slow tool did not start on stdio');
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 20, method: 'tools/call', params: { name: 'find', arguments: { words: ['greeting'] } } }) + '\n');
  input.end();
  await done;
  assert.deepEqual(order, [20, 10], `stdio read (id 20) waited behind slow write (id 10): order=${JSON.stringify(order)}`);
});

await test('B5: elicitation validates schema/witness before prompting, never writes .proposed/ on decline, uses localized hint, and audits with folder', async () => {
  const { hut, auditFile, core } = await createElicitCore('hut-b5', 'b5-audit.jsonl', { folders: true, timeoutMs: 60 });
  let called = 0;
  const elicit = async () => { called++; return { action: 'decline' }; };
  const badSchema = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'keep', arguments: { folder: 'hut', witness: 'v3:' + '0'.repeat(64), bogus: 1 } } }), { elicit });
  assert.equal(called, 0, 'invalid schema must not trigger elicitation');
  const badSchemaRef = badSchema.response.result.structuredContent.refusal;
  assert.deepEqual([badSchemaRef.code, badSchemaRef.cause], ['R01', 'unknown word']);

  const barePut = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'keep', arguments: { folder: 'hut', witness: 'v3:' + '0'.repeat(64), put: ['note.md'] } } }), { elicit });
  assert.equal(called, 0, 'bare put must not trigger elicitation');
  const barePutRef = barePut.response.result.structuredContent.refusal;
  assert.deepEqual([barePutRef.code, barePutRef.cause], ['R01', 'form']);

  const edits = `${JSON.stringify(['write', 'file', 'b5.md', '# B5\n\nBody.\n'])}\n`;
  const ch = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'change', arguments: { folder: 'hut', edits } } }));
  const realWitness = ch.response.result.structuredContent.result.witness;
  const wrongWitness = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'keep', arguments: { folder: 'hut', witness: 'v3:' + 'f'.repeat(64), edits } } }), { elicit });
  assert.equal(called, 0, 'wrong witness must not trigger elicitation');
  const wrongRef = wrongWitness.response.result.structuredContent.refusal;
  assert.deepEqual([wrongRef.code, wrongRef.cause], ['R05', 'changed since shown']);

  const beforeProposed = existsSync(join(hut, '.proposed')) ? readdirSync(join(hut, '.proposed')) : [];
  let promptMsg = '';
  const declined = await core.handleJsonRpc(
    JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'keep', arguments: { folder: 'hut', witness: realWitness, edits } } }),
    { elicit: async (/** @type {any} */ req) => { promptMsg = req.message; return { action: 'decline' }; } },
  );
  assert.deepEqual(existsSync(join(hut, '.proposed')) ? readdirSync(join(hut, '.proposed')) : [], beforeProposed, 'elicitation preview must not write to .proposed/');
  assert.ok(promptMsg.includes('b5.md') && promptMsg.includes(realWitness), `expected full print with file & witness, got: ${promptMsg}`);
  assert.match(declined.response.result.structuredContent.next?.[0]?.text ?? '', /not written.*declined/i);

  const timedOut = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'keep', arguments: { folder: 'hut', witness: realWitness, edits } } }), { elicit: () => new Promise(() => {}) });
  assert.match(timedOut.response.result.structuredContent.next?.[0]?.text ?? '', /not written.*time limit/i);

  const recs = readAuditRecord(readFileSync(auditFile, 'utf8')).filter((e) => 'record' in e).map((e) => e.record);
  const elicitRefusals = recs.filter((r) => r.event === 'call' && r.tool === 'keep' && r.refusal === 'R06 not attested');
  assert.equal(elicitRefusals.length, 2, `decline and timeout must both be audited: ${JSON.stringify(recs)}`);
  for (const r of elicitRefusals) assert.equal(r.folder, 'hut', `audited refusal must carry resolved folder: ${JSON.stringify(r)}`);
});

await test('M3: extCallOf strips prototypes, tools.mjs bounds arrays, --edits refuses hostile/8.3/control paths, and confinedRead refuses FIFO', async () => {
  // 1. extCallOf strips prototypes and uses Object.hasOwn.
  const ext = extCallOf('{"extension":"demo","payload":{"nested":1},"__proto__":{"polluted":true}}');
  assert.ok(ext !== null);
  assert.equal(Object.getPrototypeOf(ext), null, 'extCallOf must return null-prototype object');
  assert.equal(Object.getPrototypeOf(ext.payload), null, 'extCallOf must strip nested prototypes');
  assert.equal(/** @type {any} */ ({}).polluted, undefined);

  // 2. tools.mjs array length bound (>1024 items refused R01).
  const hut = hutCopy('hut-m3');
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: hut });
  const core = createMcpCore({ rootDir: hut, folders: null, config, catalog, allowWrite: true });
  const hugeArr = Array.from({ length: 1200 }, (_, i) => `w${i}`);
  const arrRes = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'find', arguments: { words: hugeArr } } }));
  const arrRef = arrRes.response.result.structuredContent.refusal;
  assert.deepEqual([arrRef?.code, arrRef?.cause], ['R01', 'form'], 'array > MAX_ARRAY_ITEMS must be refused R01 form');

  // 3. --edits refuses hostile paths including 8.3 short names and control chars.
  for (const badPath of ['CON.md', 'a.md:stream', 'bad.md ', 'PROGRA~1.md', 'dir/FILE~2', 'bad\x00name.md']) {
    const edits = `${JSON.stringify(['write', 'file', badPath, '# Bad\n\nBody.\n'])}\n`;
    const r = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'change', arguments: { edits } } }));
    assert.ok(r.response.result.structuredContent.refusal !== null, `--edits must refuse hostile path ${JSON.stringify(badPath)}`);
  }

  // 4. FIFO under .proposed/ refused immediately without hanging in confinedRead.
  if (process.platform !== 'win32') {
    mkdirSync(join(hut, '.proposed'), { recursive: true });
    const fifo = join(hut, '.proposed', 'pipe.txt');
    const mk = MKFIFO ? spawnSync(MKFIFO, [fifo], { encoding: 'utf8', timeout: 5000 }) : { status: 1 };
    if (mk.status === 0) {
      const r = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'change', arguments: { put: [`ok.md=${fifo}`] } } }));
      const fifoRef = r.response.result.structuredContent.refusal;
      assert.deepEqual([fifoRef?.code, fifoRef?.cause], ['R04', 'not read'], 'FIFO put must be refused R04 without hanging');
    }
  }
});

finish();
