#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"HTTP door tests (`test/cases/server-http-door.mjs`): authentication, headers, origin checks, and extension backends.","fr":"Tests de la porte HTTP (`test/cases/server-http-door.mjs`): authentification, en-têtes, origine et programmes d'extension."}}
// The HTTP door of the server (program 4.5): a request with no token is unauthenticated (401), a `Host` of
// `localhost` is told the address the server printed, a call without the subject header the server was started with
// is refused before its body is read and before anything is recorded, and a backend of an extension runs only on a
// server started with `--run`, each call with its line in the audit record, a line that takes no member of the
// backend's answer. An address, a witness or a word past its bound is R01 `form` and stays out of the record. The
// cases bind a loopback port: run them outside a sandbox that forbids it.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { agreeFolder, createSuite, freePort, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';
import { captureStderr, closeServer } from '../lib/in-process.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { RefusalError } from '../../src/core/envelope.mjs';
import { openAudit, readAuditRecord } from '../../src/server/audit.mjs';
import { startHttpServer } from '../../src/server/http.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'SERVER HTTP DOOR', source: new URL(import.meta.url), declares: /^await test\(/gm });

delete process.env.BASE_CONFIG;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-ts-http-')));
process.env.XDG_CONFIG_HOME = join(work, 'config');
const hut = join(work, 'hut');
cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
agreeFolder(hut);

/** The options of a server on the hut, with `extra` laid over them. @param {any} [extra] @param {string | null} [configPath] */
function opts(extra = {}, configPath = null) {
  const { config, catalog } = loadConfig({ configPath, langFlag: null, standDir: work, rootDir: hut });
  return { rootDir: hut, folders: null, config, catalog, packageDir: REPO_ROOT, ...extra };
}

/**
 * One request to the server on a port: its status, headers and body as text.
 * @param {number} port @param {{ method?: string, path?: string, host?: string, headers?: Record<string, string>, body?: string }} r
 * @returns {Promise<{ status: number, headers: import('node:http').IncomingHttpHeaders, body: string }>}
 */
function request(port, { method = 'POST', path = '/mcp', host = `127.0.0.1:${port}`, headers = {}, body = '' }) {
  return new Promise((done, fail) => {
    let settled = false;
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { Host: host, ...headers } }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        settled = true;
        done({ status: /** @type {number} */ (res.statusCode), headers: res.headers, body: Buffer.concat(chunks).toString('utf8') });
      });
    });
    // A server that refuses before reading a large body closes the socket after answering; late EPIPE/ECONNRESET on
    // the client's remaining write buffer (on `req` or its detached socket) is expected once the response arrived.
    req.on('socket', (s) => s.on('error', () => {}));
    req.on('error', (err) => { if (!settled) fail(err); });
    req.end(body);
  });
}

/**
 * A server started on a free port; the token it printed. A port that another process takes between `freePort` and
 * the start is refused with the hint of a port in use (EADDRINUSE): another port is tried, three in all.
 * @param {any} options @param {() => Promise<number>} [nextPort]
 */
async function started(options, nextPort = freePort) {
  for (let attempt = 1; ; attempt++) {
    const port = await nextPort();
    try {
      const { value: server, text } = await captureStderr(() => startHttpServer(port, options));
      const token = /** @type {RegExpExecArray} */ (/#token=([A-Za-z0-9_-]+)/.exec(text))[1];
      return { server, port, token };
    } catch (err) {
      const inUse = err instanceof RefusalError && err.code === 'R04' && err.argument === `127.0.0.1:${port}` && err.result?.hint != null;
      if (!inUse || attempt === 3) throw err;
    }
  }
}
const LIST = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
const json = (/** @type {string} */ token) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });

await test('a request with no token, or another, is 401 with WWW-Authenticate: Bearer; a Host of localhost is 403 and told the printed address', { holds: ['C10'] }, async () => {
  const { server, port, token } = await started(opts());
  try {
    /** @type {Array<Record<string, string>>} */
    const badAuths = [{ 'Content-Type': 'application/json' }, { 'Content-Type': 'application/json', Authorization: 'Bearer nope' }];
    for (const headers of badAuths) {
      const r = await request(port, { headers, body: LIST });
      assert.equal(r.status, 401, JSON.stringify(headers));
      assert.match(String(r.headers['www-authenticate']), /^Bearer\b/);
    }
    const local = await request(port, { host: `localhost:${port}`, headers: json(token), body: LIST });
    assert.equal(local.status, 403);
    assert.ok(local.body.includes(`http://127.0.0.1:${port}/`), `the answer to localhost does not name the printed address: ${local.body}`);
    const other = await request(port, { host: `example.org:${port}`, headers: json(token), body: LIST });
    assert.equal(other.status, 403);
    assert.ok(!other.body.includes(`127.0.0.1:${port}`), 'the answer to another host names the address');
    assert.equal((await request(port, { headers: json(token), body: LIST })).status, 200);
  } finally {
    await closeServer(server);
  }
});

await test('under --subject-header, a call without the header is refused with its cause and leaves no record of a subject null', async () => {
  const file = join(work, 'audit-subject.jsonl');
  const audit = openAudit({ file, standDir: work, configDir: join(work, 'config', 'base'), lockTimeLimit: 5, words: false });
  const { server, port, token } = await started(opts({ audit, subjectHeader: 'X-Auth-Subject' }));
  try {
    const call = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'find', arguments: { words: ['booking'] } } });
    const bare = await request(port, { headers: json(token), body: call });
    assert.equal(bare.status, 403);
    assert.ok(bare.body.includes('X-Auth-Subject'), `the refusal does not name the header: ${bare.body}`);
    const empty = await request(port, { headers: { ...json(token), 'X-Auth-Subject': '' }, body: call });
    assert.equal(empty.status, 403, 'an empty subject is a subject');
    const named = await request(port, { headers: { ...json(token), 'X-Auth-Subject': 'ana@example.org' }, body: call });
    assert.equal(named.status, 200);
    const records = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.event === 'call');
    assert.deepEqual(records.map((r) => r.subject), ['ana@example.org']);
  } finally {
    await closeServer(server);
  }
});

await test('a backend of an extension runs only on a server started with --run, and each call has its line in the audit record', async () => {
  const marker = join(work, 'backend-ran');
  const backend = join(work, 'backend.mjs');
  writeFileSync(backend, `import { appendFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(marker)}, "x");\nprocess.stdout.write(JSON.stringify({ ok: true }) + "\\n");\n`);
  const page = join(work, 'ext.html');
  writeFileSync(page, '<p>ext</p>');
  const config = join(work, 'ext-config.json');
  writeFileSync(config, JSON.stringify({ studio_extensions: [{ id: 'ext', label: 'Ext', slot: 'top-tab', file: page, backend: { cmd: [process.execPath, backend] } }] }));
  const body = JSON.stringify({ extension: 'ext', payload: { a: 1 } });
  const readOnly = await started(opts({}, config));
  try {
    const r = await request(readOnly.port, { path: '/ext-call', headers: json(readOnly.token), body });
    assert.equal(r.status, 403, r.body);
    assert.deepEqual(JSON.parse(r.body), { code: 'R06', reason: 'no permission' });
    assert.ok(!existsSync(marker), 'a server without --run ran the backend');
  } finally {
    await closeServer(readOnly.server);
  }
  const file = join(work, 'audit-ext.jsonl');
  const audit = openAudit({ file, standDir: work, configDir: join(work, 'config', 'base'), lockTimeLimit: 5, words: false });
  const running = await started(opts({ allowRun: true, audit }, config));
  try {
    const r = await request(running.port, { path: '/ext-call', headers: json(running.token), body });
    assert.equal(r.status, 200, r.body);
    assert.ok(existsSync(marker), 'a server with --run did not run the backend');
    const records = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.event === 'ext-call');
    assert.equal(records.length, 1, 'the call of the backend has no line in the audit record');
    assert.equal(records[0].extension, 'ext');
  } finally {
    await closeServer(running.server);
  }
});

await test('a port another process takes before the server binds it is left for another: the start is tried again', async () => {
  const held = net.createServer();
  await new Promise((done) => held.listen(0, '127.0.0.1', () => done(null)));
  const heldPort = /** @type {import('node:net').AddressInfo} */ (held.address()).port;
  let asked = 0;
  try {
    const s = await started(opts(), () => (asked++ === 0 ? Promise.resolve(heldPort) : freePort()));
    try {
      assert.notEqual(s.port, heldPort);
      assert.equal((await request(s.port, { headers: json(s.token), body: LIST })).status, 200);
    } finally {
      await closeServer(s.server);
    }
  } finally {
    await new Promise((done) => held.close(() => done(null)));
  }
});

/**
 * A server with --run and an audit record, whose extensions each print one fixed answer: `{ <id>: <stdout> }`.
 * @param {string} name @param {Record<string, string>} outputs
 */
async function backends(name, outputs) {
  const page = join(work, `${name}.html`);
  writeFileSync(page, '<p>ext</p>');
  const exts = Object.entries(outputs).map(([id, out]) => {
    const script = join(work, `${name}-${id}.mjs`);
    writeFileSync(script, `process.stdout.write(${JSON.stringify(out)} + "\\n");\n`);
    return { id, label: id, slot: 'top-tab', file: page, backend: { cmd: [process.execPath, script] } };
  });
  const config = join(work, `${name}-config.json`);
  writeFileSync(config, JSON.stringify({ studio_extensions: exts }));
  const file = join(work, `${name}-audit.jsonl`);
  const audit = openAudit({ file, standDir: work, configDir: join(work, 'config', 'base'), lockTimeLimit: 5, words: false });
  const s = await started(opts({ allowRun: true, audit }, config));
  const records = () => readAuditRecord(readFileSync(file, 'utf8')).map((l) => /** @type {any} */ (l).record).filter((r) => r.event === 'ext-call');
  const ext = (/** @type {string} */ id) => request(s.port, { path: '/ext-call', headers: json(s.token), body: JSON.stringify({ extension: id, payload: 1 }) });
  return { s, records, ext };
}

await test('/ext-call: a backend that answers null is answered 200 with null and has its line; the line takes no member of the answer', async () => {
  const { s, records, ext } = await backends('ext-answers', { nul: 'null', forged: JSON.stringify({ reason: { forged: ['by', 'the backend'] } }) });
  try {
    const nul = await ext('nul');
    assert.deepEqual([nul.status, nul.body], [200, 'null']);
    assert.deepEqual(records().map((r) => [r.extension, r.status, r.reason]), [['nul', 200, null]], 'the call of a backend that answers null has no line');
    const forged = await ext('forged');
    assert.equal(forged.status, 200, forged.body);
    assert.deepEqual(records().map((r) => [r.extension, r.status, r.reason]), [['nul', 200, null], ['forged', 200, null]], 'the line takes the member reason of the answer');
  } finally {
    await closeServer(s.server);
  }
});

await test('under --subject-header, a call without the header is refused before its body is read: a body past the bound is 403, not 413', async () => {
  const { server, port, token } = await started(opts({ subjectHeader: 'X-Auth-Subject' }));
  try {
    const big = 'x'.repeat(16 * 1024 * 1024 + 1);
    const r = await request(port, { headers: json(token), body: big });
    assert.equal(r.status, 403, `a call without its subject was read first: ${r.status}`);
    assert.ok(r.body.includes('X-Auth-Subject'), r.body);
  } finally {
    await closeServer(server);
  }
});

await test('an address, a witness or a word past its bound is refused R01 form, and the audit line holds no value outside its form', async () => {
  const file = join(work, 'audit-bound.jsonl');
  const audit = openAudit({ file, standDir: work, configDir: join(work, 'config', 'base'), lockTimeLimit: 5, words: true });
  const { server, port, token } = await started(opts({ allowWrite: true, allowRun: true, audit }));
  const long = 'x'.repeat(2_000_000);
  try {
    for (const [name, args] of [['at', { address: [long] }], ['at', { address: long }], ['keep', { witness: long }], ['run', { address: long }], ['run', { address: 'a#tool-b', expect: long }], ['find', { words: [long] }], ['why', { rule: long, way_of_working: 'a' }], ['at', { address: { nested: [long] } }]]) {
      const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
      const r = JSON.parse((await request(port, { headers: json(token), body })).body).result.structuredContent;
      assert.deepEqual([r.refusal?.code, r.refusal?.cause], ['R01', 'form'], `${name} ${Object.keys(args).join(' ')}: ${JSON.stringify(r.refusal)}`);
      const line = readFileSync(file, 'utf8').trimEnd().split('\n').at(-1) ?? '';
      assert.ok(line.length < 4096, `${name} ${Object.keys(args).join(' ')}: an audit line of ${line.length} characters`);
    }
  } finally {
    await closeServer(server);
  }
});

await test('the subject test comes before the media type: a call with the token, no subject and text/plain is 403 with the subject sentence, not 415', async () => {
  const { server, port, token } = await started(opts({ subjectHeader: 'X-Auth-Subject' }));
  try {
    for (const path of ['/mcp', '/ext-call', '/draft']) {
      const r = await request(port, { path, headers: { 'Content-Type': 'text/plain', Authorization: `Bearer ${token}` }, body: LIST });
      assert.equal(r.status, 403, `${path}: ${r.status}`);
      assert.ok(r.body.includes('X-Auth-Subject'), `${path}: ${r.body}`);
    }
    const named = await request(port, { headers: { 'Content-Type': 'text/plain', Authorization: `Bearer ${token}`, 'X-Auth-Subject': 'ana' }, body: LIST });
    assert.equal(named.status, 415);
  } finally {
    await closeServer(server);
  }
});

/** A digest of the form the drafts take. @param {string} text */
const digestOf = (text) => `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;

/**
 * A save or a discard that acts has its `started` line before it, whose call_id its draft line repeats; a request
 * refused before it acts has none.
 * @param {any[]} records the audit record, line by line @param {any[]} lines its `draft` lines
 */
function assertStartedBeforeActing(records, lines) {
  const startedDrafts = records.filter((r) => r.event === 'started' && r.tool === 'draft');
  assert.deepEqual(startedDrafts.map((r) => [r.subject, r.operation, r.address]), [['ana', 'save', 'policy.md'], ['ana', 'discard', 'policy.md']]);
  assert.deepEqual(lines.filter((r) => r.call_id !== null).map((r) => r.call_id), startedDrafts.map((r) => r.call_id));
  assert.equal(lines[0].call_id, null);
  for (const r of startedDrafts) assert.ok(records.indexOf(r) < records.findIndex((l) => l.event === 'draft' && l.call_id === r.call_id));
}

await test('/draft: the token, the subject, the media type and the permission to write are tested as for /mcp, and each request has its line in the audit record', async () => {
  const file = join(work, 'audit-draft.jsonl');
  const audit = openAudit({ file, standDir: work, configDir: join(work, 'config', 'base'), lockTimeLimit: 5, words: false });
  const draftHut = join(work, 'hut-draft');
  cpSync(hut, draftHut, { recursive: true });
  const subject = { 'X-Auth-Subject': 'ana' };
  const save = JSON.stringify({ action: 'save', file: 'policy.md', address: 'policy.md', text: '# Policy\n\nTyped.\n', base: digestOf('# Policy\n') });
  const readOnly = await started(opts({ rootDir: draftHut, audit, subjectHeader: 'X-Auth-Subject' }));
  try {
    assert.equal((await request(readOnly.port, { path: '/draft', method: 'GET', headers: subject })).status, 401);
    assert.equal((await request(readOnly.port, { path: '/draft', method: 'GET', headers: { Authorization: `Bearer ${readOnly.token}` } })).status, 403, 'GET /draft answered a call of nobody');
    const refused = await request(readOnly.port, { path: '/draft', headers: { ...json(readOnly.token), ...subject }, body: save });
    assert.deepEqual([refused.status, JSON.parse(refused.body)], [403, { code: 'R06', reason: 'no permission' }]);
    assert.ok(!existsSync(join(draftHut, '.proposed')), 'a server without --write wrote a draft');
  } finally {
    await closeServer(readOnly.server);
  }
  const writing = await started(opts({ rootDir: draftHut, audit, allowWrite: true, subjectHeader: 'X-Auth-Subject' }));
  try {
    const saved = await request(writing.port, { path: '/draft', headers: { ...json(writing.token), ...subject }, body: save });
    assert.equal(saved.status, 200, saved.body);
    const listed = JSON.parse((await request(writing.port, { path: '/draft', method: 'GET', headers: { Authorization: `Bearer ${writing.token}`, ...subject } })).body);
    assert.deepEqual(listed, { drafts: [{ address: 'policy.md', file: 'policy.md', base: digestOf('# Policy\n'), text: '# Policy\n\nTyped.\n' }] });
    for (const bad of [{ action: 'save', file: 'n.md', address: 'n.md', text: { a: 1 }, base: digestOf('') }, { action: 'save', file: 'n.md', address: 'n.md', text: 'x' }, { action: 'save', file: '../n.md', address: 'n.md', text: 'x', base: digestOf('') }, { action: 'drop', file: 'n.md', address: 'n.md' }]) {
      const r = await request(writing.port, { path: '/draft', headers: { ...json(writing.token), ...subject }, body: JSON.stringify(bad) });
      assert.deepEqual([r.status, JSON.parse(r.body)], [400, { code: 'R01', reason: 'form' }], JSON.stringify(bad));
    }
    assert.ok(!readdirSync(join(draftHut, '.proposed')).some((n) => n.startsWith('n.md')), 'a draft of no text was written');
    const big = await request(writing.port, { path: '/draft', headers: { ...json(writing.token), ...subject }, body: JSON.stringify({ action: 'save', file: 'b.md', address: 'b.md', text: 'x'.repeat(2 * 1024 * 1024), base: digestOf('') }) });
    assert.equal(big.status, 413);
    const discarded = await request(writing.port, { path: '/draft', headers: { ...json(writing.token), ...subject }, body: JSON.stringify({ action: 'discard', file: 'policy.md', address: 'policy.md' }) });
    assert.equal(discarded.status, 200, discarded.body);
    assert.deepEqual(JSON.parse((await request(writing.port, { path: '/draft', method: 'GET', headers: { Authorization: `Bearer ${writing.token}`, ...subject } })).body), { drafts: [] });
  } finally {
    await closeServer(writing.server);
  }
  const records = readAuditRecord(readFileSync(file, 'utf8')).map((l) => /** @type {any} */ (l).record);
  const lines = records.filter((r) => r.event === 'draft');
  assert.deepEqual(lines.map((r) => [r.subject, r.action, r.file, r.status]), [
    ['ana', 'save', 'policy.md', 403], ['ana', 'save', 'policy.md', 200], ['ana', 'list', null, 200],
    ['ana', null, null, 400], ['ana', null, null, 400], ['ana', null, null, 400], ['ana', null, null, 400],
    ['ana', 'discard', 'policy.md', 200], ['ana', 'list', null, 200],
  ]);
  assert.deepEqual(Object.keys(lines[0]), ['time', 'event', 'call_id', 'folder', 'subject', 'action', 'file', 'status', 'version', 'previous']);
  assertStartedBeforeActing(records, lines);
  assert.deepEqual(audit.inspect().unknownOutcomes, [], 'a draft line does not close its started line');
});

await test('/draft: where the audit record cannot be appended, a save writes no draft and a discard removes none, each answered 502 R04 not read', async () => {
  const file = join(work, 'audit-draft-full.jsonl');
  const audit = openAudit({ file, standDir: work, configDir: join(work, 'config', 'base'), lockTimeLimit: 5, words: false });
  const draftHut = join(work, 'hut-draft-full');
  cpSync(hut, draftHut, { recursive: true });
  const save = (/** @type {string} */ name) => JSON.stringify({ action: 'save', file: name, address: name, text: 'scratch\n', base: digestOf('') });
  const { server, port, token } = await started(opts({ rootDir: draftHut, audit, allowWrite: true }));
  try {
    const kept = await request(port, { path: '/draft', headers: json(token), body: save('policy.md') });
    assert.equal(kept.status, 200, kept.body);
    const keptPath = join(draftHut, JSON.parse(kept.body).path);
    // A folder where the record stands takes no append, for every user and on every system.
    const before = readFileSync(file);
    renameSync(file, `${file}.aside`);
    mkdirSync(file);
    try {
      const saved = await request(port, { path: '/draft', headers: json(token), body: save('notes.md') });
      assert.deepEqual([saved.status, JSON.parse(saved.body)], [502, { code: 'R04', reason: 'not read' }]);
      assert.ok(!readdirSync(join(draftHut, '.proposed')).some((n) => n.startsWith('notes.md')), 'a draft was written that the record does not hold');
      const discarded = await request(port, { path: '/draft', headers: json(token), body: JSON.stringify({ action: 'discard', file: 'policy.md', address: 'policy.md' }) });
      assert.deepEqual([discarded.status, JSON.parse(discarded.body)], [502, { code: 'R04', reason: 'not read' }]);
      assert.ok(existsSync(keptPath), 'a draft was removed that the record does not hold');
      assert.deepEqual(readdirSync(file), []);
    } finally {
      rmdirSync(file);
      renameSync(`${file}.aside`, file);
    }
    assert.deepEqual(readFileSync(file), before, 'the record changed while it could not be appended');
  } finally {
    await closeServer(server);
  }
});

await test('/draft lists only the drafts it wrote: a planted file, a file whose name its own file and address do not give, or a link is not served, and the status is never read from the file', async () => {
  const draftHut = join(work, 'hut-planted');
  cpSync(hut, draftHut, { recursive: true });
  const proposed = join(draftHut, '.proposed');
  mkdirSync(proposed, { recursive: true });
  writeFileSync(join(proposed, 'AGENTS.md.0000000000000000.draft.json'), JSON.stringify({ address: 'AGENTS.md', file: 'AGENTS.md', base: digestOf(''), text: 'PLANTED', status: 'kept by Alice' }));
  const outside = join(work, 'outside-draft.json');
  const goodName = `policy.md.${createHash('sha256').update('policy.md', 'utf8').digest('hex').slice(0, 16)}.draft.json`;
  writeFileSync(outside, JSON.stringify({ address: 'policy.md', file: 'policy.md', base: digestOf(''), text: 'OUTSIDE' }));
  symlinkSync(outside, join(proposed, goodName));
  const { server, port, token } = await started(opts({ rootDir: draftHut, allowWrite: true }));
  try {
    const listed = JSON.parse((await request(port, { path: '/draft', method: 'GET', headers: { Authorization: `Bearer ${token}` } })).body);
    assert.deepEqual(listed, { drafts: [] });
  } finally {
    await closeServer(server);
  }
});

await test('/draft on a server of several folders names its folder: without it 400 R01 missing, with a name it does not serve 400 R01 form, never the first folder', async () => {
  const a = join(work, 'hut-fa');
  const b = join(work, 'hut-fb');
  cpSync(hut, a, { recursive: true });
  cpSync(hut, b, { recursive: true });
  const { server, port, token } = await started(opts({ rootDir: a, folders: new Map([['a', a], ['b', b]]), allowWrite: true }));
  try {
    const body = (/** @type {any} */ extra) => JSON.stringify({ action: 'save', file: 'policy.md', address: 'policy.md', text: 'x', base: digestOf(''), ...extra });
    const missing = await request(port, { path: '/draft', headers: json(token), body: body({}) });
    assert.deepEqual([missing.status, JSON.parse(missing.body)], [400, { code: 'R01', reason: 'missing' }]);
    const other = await request(port, { path: '/draft', headers: json(token), body: body({ folder: 'c' }) });
    assert.deepEqual([other.status, JSON.parse(other.body)], [400, { code: 'R01', reason: 'form' }]);
    assert.equal((await request(port, { path: '/draft', method: 'GET', headers: { Authorization: `Bearer ${token}` } })).status, 400);
    assert.ok(!existsSync(join(a, '.proposed')) && !existsSync(join(b, '.proposed')), 'a draft was written in a folder the request did not name');
    assert.equal((await request(port, { path: '/draft', headers: json(token), body: body({ folder: 'b' }) })).status, 200);
    assert.ok(existsSync(join(b, '.proposed')) && !existsSync(join(a, '.proposed')));
  } finally {
    await closeServer(server);
  }
});

await test('a second SIGINT while a keep is under way meets the handler of the end: the keep answers and the server exits 0', async () => {
  const keptHut = join(work, 'hut-signal');
  cpSync(hut, keptHut, { recursive: true });
  const port = await freePort();
  const { spawn } = await import('node:child_process');
  const onWin = process.platform === 'win32';
  const child = spawn(process.execPath, [join(REPO_ROOT, 'src', 'cli.mjs'), '-C', keptHut, 'serve', '--http', String(port), '--write'], { env: { ...process.env, BASE_CONFIG: '' }, stdio: onWin ? ['ignore', 'ignore', 'pipe', 'ipc'] : ['ignore', 'ignore', 'pipe'] });
  let err = '';
  child.stderr?.on('data', (d) => { err += d; });
  const exited = new Promise((done) => child.once('exit', (code, signal) => done({ code, signal })));
  const deadline = Date.now() + 30000;
  while (!/#token=/.test(err) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  const token = /** @type {RegExpExecArray} */ (/#token=([A-Za-z0-9_-]+)/.exec(err))[1];
  const tool = (/** @type {string} */ name, /** @type {any} */ args) => request(port, { headers: json(token), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const edits = `${JSON.stringify(['write', 'file', 'season.md', '# Season\n\nOpen.\n'])}\n`;
  const witness = JSON.parse((await tool('change', { edits })).body).result.structuredContent.result.witness;
  writeFileSync(join(keptHut, '.base', 'kept.lock'), 'held by a test\n');
  const keep = tool('keep', { witness, edits });
  await new Promise((r) => setTimeout(r, 500));
  if (onWin) child.disconnect();
  else { child.kill('SIGINT'); await new Promise((r) => setTimeout(r, 300)); child.kill('SIGINT'); }
  const answered = await keep;
  assert.equal(answered.status, 200, 'the keep under way was cut');
  assert.equal(JSON.parse(answered.body).result.structuredContent.refusal?.code, 'R05');
  assert.deepEqual(await exited, { code: 0, signal: null });
});

await test('a socket file that no program listens on, left by a server killed without its end, is removed at the next start, which listens there; a socket that answers stays', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'base-sock-'));
  const socketPath = join(dir, 'base.sock');
  if (process.platform === 'win32') {
    // Windows has no Unix socket bind: the path is refused before anything is listened on.
    await assert.rejects(startHttpServer(socketPath, opts()), (/** @type {any} */ e) => e instanceof RefusalError && e.code === 'R01' && e.refusalCause === 'form');
    return;
  }
  const { spawnSync } = await import('node:child_process');
  // A listener killed with SIGKILL leaves its socket file, as a server killed without its end does.
  const killed = spawnSync(process.execPath, ['-e', `const s=require('node:net').createServer();s.listen(${JSON.stringify(socketPath)},()=>process.kill(process.pid,'SIGKILL'))`]);
  assert.equal(killed.signal, 'SIGKILL');
  assert.ok(existsSync(socketPath), 'the killed listener left no socket file');
  const { value: server, text } = await captureStderr(() => startHttpServer(socketPath, opts()));
  try {
    assert.ok(text.includes(`studio: unix:${socketPath}#token=`), text);
  } finally {
    await closeServer(server);
  }
  const live = net.createServer();
  await new Promise((done) => live.listen(socketPath, () => done(null)));
  try {
    await assert.rejects(startHttpServer(socketPath, opts()), (/** @type {any} */ e) => e instanceof RefusalError && e.code === 'R04' && e.argument === socketPath);
    assert.ok(existsSync(socketPath));
  } finally {
    await new Promise((done) => live.close(() => done(null)));
  }
});

finish();
