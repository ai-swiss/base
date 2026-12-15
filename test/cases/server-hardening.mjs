#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Server sweep tests (`test/cases/server-hardening.mjs`): notifications with an id, extension pages, a body past the size limit, errors on stderr.","fr":"Tests du balayage du serveur (`test/cases/server-hardening.mjs`): notifications avec un identifiant, pages d'extension, corps au-delà de la taille permise, erreurs sur la sortie d'erreur."}}
// The server's own minors: a request named `notifications/...` that has an id, the folder read once for a call of a
// folder tool and its tools listed once per digest, the trace of a defect kept for the operator, the pages whose
// policy cannot name every script or style, a missing extension page, a body past its bound answered 413, an error
// of the server after its start, the headers of an extension page, the escaping of an export, the bound of the
// cache of states, and the end of a server with calls waiting or a tool under way. Every case runs the modules of
// src/ in this process or as a process of its own, so it needs no build.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs, { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFolder, allowTool, createSuite, freePort, REPO_ROOT, track, useHermeticGit, waitForOutput } from '../lib/harness.mjs';
import { captureStderr, closeServer } from '../lib/in-process.mjs';
import { endCase1, endCase2, endCase3, endCase4 } from '../lib/server-end-cases.mjs';

// A private HOME: the first agreement of a folder writes the user record, never the machine's.
useHermeticGit();

const mod = (rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const { loadConfig } = await mod('src/core/config.mjs');
const { readServeAllowances } = await mod('src/server/allowances.mjs');
const { RefusalError } = await mod('src/core/envelope.mjs');
const { createStateCache } = await mod('src/core/sources.mjs');
const { createMcpCore } = await mod('src/server/core.mjs');
const { exportStudioPage } = await mod('src/server/export.mjs');
const { startHttpServer } = await mod('src/server/http.mjs');
const { folderLine } = await mod('src/server/instructions.mjs');
const { serveJsonRpcLines } = await mod('src/server/stdio.mjs');

// The end of the server by SIGTERM: on Windows no other process sends a signal a handler sees (V6e-5 ends it there).
const NO_SIGTERM = 'Windows: no signal reaches the handler of the server';
const { test, finish, skip } = createSuite({
  summary: 'SERVER HARDENING', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [NO_SIGTERM],
});

delete process.env.BASE_CONFIG;
// The real path as the program reads it (the system's, in the case of the disk on Windows).
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-sw-server-')));

/** A folder with one tool, `w#tool-pick`, whose script prints the size it is given. */
function pickFolder(name) {
  const dir = join(work, name);
  mkdirSync(join(dir, 'w'), { recursive: true });
  writeFileSync(join(dir, 'AGENTS.md'), '# Pick\nBASE: 2.0.\n\nA folder.\n');
  writeFileSync(
    join(dir, 'w', 'SKILL.md'),
    '---\nname: w\ndescription: Pick a size.\n---\n# W\n\n## Tool: pick\nScript: pick.mjs\nInput: size, one of small, large\n\n| size | gives |\n| --- | --- |\n| small | small |\n| large | large |\n'
  );
  writeFileSync(join(dir, 'w', 'pick.mjs'), "process.stdout.write(process.argv[2] + '\\n');\n");
  return dir;
}

/** The options a server is started with in `dir`, as src/cli.mjs builds them, with `extra` laid over them. */
function serverOpts(dir, extra = {}) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  return { rootDir: dir, rootsMap: null, config, catalog, packageDir: REPO_ROOT, ...extra };
}

/** Start the HTTP server in this process; its token is read from the line it writes on the standard error. */
async function startServer(opts) {
  const port = await freePort();
  const { value: server, text } = await captureStderr(() => startHttpServer(port, opts));
  const token = /#token=([A-Za-z0-9_-]+)/.exec(text)[1];
  return { server, port, token };
}

/** One request to the server; the answer, or the error of the socket when no answer came. */
function request(port, { method = 'GET', path = '/', headers = {}, body = null }) {
  return new Promise((done) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', (err) => done({ error: err }));
    });
    req.on('error', (err) => done({ error: err }));
    if (body !== null) req.end(body);
    else req.end();
  });
}

function rpc(core, msg) {
  return core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', ...msg }));
}

await test('R0756: a request named notifications/... that has an id is answered -32601; one without an id is a notification', async () => {
  const dir = pickFolder('notif');
  const core = createMcpCore(serverOpts(dir));
  const withId = await rpc(core, { id: 7, method: 'notifications/initialized' });
  assert.equal(withId.isNotification, false, 'a message with an id is a request');
  assert.deepEqual(withId.response, { jsonrpc: '2.0', id: 7, error: { code: -32601, message: 'Method not found' } });
  const withoutId = await rpc(core, { method: 'notifications/initialized' });
  assert.deepEqual(withoutId, { isNotification: true, response: null, status: null });
});

await test('a message with an id whose handling fails is answered -32603 with its id, whatever its method; one without an id is answered nothing', async () => {
  const { PassThrough } = await import('node:stream');
  const input = new PassThrough();
  const output = new PassThrough();
  const answers = [];
  output.on('data', (c) => answers.push(...c.toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))));
  const failing = async () => { throw new Error('a defect of the handler'); };
  const done = serveJsonRpcLines(input, output, failing, { log: () => {} });
  input.end(`${JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'notifications/initialized' })}\n${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  await done;
  assert.deepEqual(answers, [{ jsonrpc: '2.0', id: 7, error: { code: -32603, message: 'Internal error' } }]);
});

await test('the line of folders leaves out a name that holds a character that breaks or reorders a line, and counts it', () => {
  for (const ch of ['\u0085', '\u2028', '\u2029', '\u061c', '\u200e', '\u200f', '\u202a', '\u202e', '\u2066', '\u2069', '\u0007', '\u007f']) {
    const line = folderLine(['sales', `le${ch}gal`]);
    assert.ok(!line.includes(ch), `U+${ch.codePointAt(0).toString(16).padStart(4, '0')} stands in the line: ${JSON.stringify(line)}`);
    assert.equal(line, folderLine(['sales', 'x'.repeat(300)]), `U+${ch.codePointAt(0).toString(16).padStart(4, '0')}: the name is not counted as one left out`);
  }
});

await test('R0754: a call of a folder tool reads the folder once, and the folder tools are built once for a digest', async () => {
  const dir = pickFolder('expose');
  // The tool runs under the run clause: level none, agreed code, an allowance line read at the start.
  writeFileSync(join(dir, 'w', 'SKILL.md'), readFileSync(join(dir, 'w', 'SKILL.md'), 'utf8').replace('Script: pick.mjs\n', 'Script: pick.mjs\nEffect: (none)\n'));
  agreeFolder(dir);
  const core = createMcpCore(serverOpts(dir, { allowRun: true, exposeTools: true, allowances: readServeAllowances(allowTool(dir, 'w#tool-pick'), dir, [realpathSync.native(dir)]) }));
  const first = await rpc(core, { id: 1, method: 'tools/list' });
  const second = await rpc(core, { id: 2, method: 'tools/list' });
  const pickOf = (r) => r.response.result.tools.find((t) => t.name === 'tool_w_tool-pick');
  assert.ok(pickOf(first), JSON.stringify(first.response.result.tools.map((t) => t.name)));
  assert.equal(pickOf(second), pickOf(first), 'the second listing of an unchanged folder serves the tools built for its digest');

  // The reads of one file of the folder count the readings of the folder: a listing reads it once, and so does a call.
  const skill = join(dir, 'w', 'SKILL.md');
  const readsOf = async (fn) => {
    const original = fs.readFileSync;
    const origOpen = fs.openSync;
    let reads = 0;
    fs.readFileSync = function counted(path, ...rest) {
      if (path === skill) reads++;
      return original.call(this, path, ...rest);
    };
    fs.openSync = function countedOpen(path, ...rest) {
      if (path === skill && new Error().stack?.includes('sources.mjs')) reads++;
      return origOpen.call(this, path, ...rest);
    };
    syncBuiltinESMExports();
    try {
      return { value: await fn(), reads };
    } finally {
      fs.readFileSync = original;
      fs.openSync = origOpen;
      syncBuiltinESMExports();
    }
  };
  const listing = await readsOf(() => rpc(core, { id: 3, method: 'tools/list' }));
  assert.ok(listing.reads > 0, `a listing reads ${skill}`);
  const call = await readsOf(() => rpc(core, { id: 4, method: 'tools/call', params: { name: 'tool_w_tool-pick', arguments: { size: 'small' } } }));
  assert.equal(call.value.response.result.isError, false, JSON.stringify(call.value.response));
  assert.equal(call.reads, listing.reads, `one call of a folder tool reads the folder once: ${skill} read ${call.reads} times, a listing reads it ${listing.reads}`);

  // A changed folder gives another digest, and its tools are built again.
  writeFileSync(join(dir, 'w', 'SKILL.md'), readFileSync(join(dir, 'w', 'SKILL.md'), 'utf8').replace('## Tool: pick', '## Tool: choose'));
  const third = await rpc(core, { id: 5, method: 'tools/list' });
  const names = third.response.result.tools.map((t) => t.name);
  assert.ok(names.includes('tool_w_tool-choose') && !names.includes('tool_w_tool-pick'), names.join(', '));
});

await test('R0755: a defect of a tool is answered R09, and its whole trace is written on the standard error for the operator', async () => {
  const dir = pickFolder('defect');
  const opts = serverOpts(dir, { allowRun: true });
  const secret = join(dir, 'nowhere', 'secret.txt');
  const config = { ...opts.config };
  Object.defineProperty(config, 'module_time_limit', { get() { throw new Error(`ENOENT: no such file or directory, open '${secret}'`); } });
  const core = createMcpCore({ ...opts, config });
  const { value: out, text } = await captureStderr(() => rpc(core, { id: 1, method: 'tools/call', params: { name: 'test', arguments: {} } }));
  const ref = out.response.result.structuredContent.refusal;
  assert.deepEqual([ref?.code, ref?.cause], ['R09', 'defect'], JSON.stringify(out.response.result.structuredContent));
  assert.match(text, /^serve: R09 defect in the tool test: Error: ENOENT/m, `the standard error holds the defect: ${text}`);
  assert.ok(text.includes('    at '), `the standard error holds the trace of the defect: ${text}`);
});

await test('R0762: an extension page with two scripts or two styles refuses the start of the server (R07), naming the extension', async () => {
  const dir = pickFolder('two-scripts');
  for (const [kind, page] of [
    ['script', '<!doctype html><style>p{}</style><script>a()</script><p>x</p><script>b()</script>'],
    ['style', '<!doctype html><style>p{}</style><style>q{}</style><script>a()</script>'],
  ]) {
    const file = join(work, `two-${kind}s.html`);
    writeFileSync(file, page);
    const opts = serverOpts(dir);
    const config = { ...opts.config, path: join(work, 'base.config.json'), studio_extensions: [{ id: 'panel', label: 'Panel', slot: 'top-tab', file, backend: null }] };
    let server = null;
    try {
      server = (await startServer({ ...opts, config })).server;
    } catch (err) {
      assert.ok(err instanceof RefusalError, `a refusal, not ${err && err.stack}`);
      assert.deepEqual([err.code, err.refusalCause], ['R07', 'type']);
      assert.equal(err.argument, `${join(work, 'base.config.json')} studio_extensions[panel].file: more than one ${kind}`);
      continue;
    } finally {
      if (server) await closeServer(server);
    }
    assert.fail(`a page with two ${kind}s was served, with one of them blocked by its own policy`);
  }
  // A page with one script, one style and a data element starts as before.
  const file = join(work, 'one.html');
  writeFileSync(file, '<!doctype html><style>p{}</style><script id="d" type="application/json">{}</script><script>a()</script>');
  const opts = serverOpts(dir);
  const { server } = await startServer({ ...opts, config: { ...opts.config, path: join(work, 'base.config.json'), studio_extensions: [{ id: 'panel', label: 'Panel', slot: 'top-tab', file, backend: null }] } });
  await closeServer(server);
});

await test('R0763: a missing extension page refuses the start of the server with R07 file not read and its path', async () => {
  const dir = pickFolder('missing-page');
  const file = join(work, 'gone.html');
  const opts = serverOpts(dir);
  const config = { ...opts.config, studio_extensions: [{ id: 'gone', label: 'Gone', slot: 'top-tab', file, backend: null }] };
  await assert.rejects(startServer({ ...opts, config }), (err) => {
    assert.ok(err instanceof RefusalError, `a refusal, not ${err && err.stack}`);
    assert.deepEqual([err.code, err.refusalCause, err.argument], ['R07', 'file not read', file]);
    return true;
  });
});

await test('R0765: a body longer than 16 MiB is answered 413 with no body, and the connection serves the next request', async () => {
  const dir = pickFolder('too-long');
  const { server, port, token } = await startServer(serverOpts(dir));
  // One connection kept open for both requests; the long body arrives over time, as from a client on a slow link, so
  // that the server passes its bound while the rest is still on its way.
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  /** @type {string[]} */
  const socketErrors = [];
  const sockets = new Set();
  const watched = new WeakSet();
  const post = (/** @type {(req: any) => void} */ writeBody) => new Promise((done) => {
    const req = http.request({
      host: '127.0.0.1', port, method: 'POST', path: '/mcp', agent,
      headers: { Host: `127.0.0.1:${port}`, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    }, (res) => {
      sockets.add(res.socket);
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('socket', (sock) => {
      if (watched.has(sock)) return;
      watched.add(sock);
      sock.on('error', (/** @type {NodeJS.ErrnoException} */ err) => socketErrors.push(err.code || err.message));
    });
    req.on('error', (/** @type {NodeJS.ErrnoException} */ err) => done({ error: err.code || err.message }));
    writeBody(req);
  });
  try {
    const chunk = Buffer.alloc(1024 * 1024, 0x20);
    const long = await post((req) => {
      let sent = 0;
      const pump = () => {
        if (sent === 20) return req.end();
        sent++;
        req.write(chunk);
        setTimeout(pump, 5);
      };
      pump();
    });
    assert.deepEqual(long, { status: 413, body: '' }, `the answer to a body of 20 MiB: ${JSON.stringify(long)}`);
    const next = await post((req) => req.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })));
    assert.deepEqual(next, { status: 200, body: '{"jsonrpc":"2.0","id":1,"result":{}}' }, `the next request on the same connection: ${JSON.stringify(next)}`);
    assert.equal(sockets.size, 1, 'both answers came on one connection');
    assert.deepEqual(socketErrors, [], 'the server never broke the connection while the client was sending');
  } finally {
    agent.destroy();
    await closeServer(server);
  }
});

await test('C2-1384: an error of the server after its start is written on the standard error, never swallowed', async () => {
  const dir = pickFolder('later-error');
  const { server } = await startServer(serverOpts(dir));
  try {
    const { text } = await captureStderr(() => server.emit('error', Object.assign(new Error('later'), { code: 'ELATER' })));
    assert.match(text, /^studio: error of the server: Error: later/m, `the error reaches the standard error: ${JSON.stringify(text)}`);
  } finally {
    await closeServer(server);
  }
});

await test('C2-1385: an extension page carries the headers of every answer, with its own policy', async () => {
  const dir = pickFolder('ext-headers');
  const file = join(work, 'panel.html');
  writeFileSync(file, '<!doctype html><style>p{}</style><script>a()</script>');
  const opts = serverOpts(dir);
  const { server, port } = await startServer({ ...opts, config: { ...opts.config, path: join(work, 'base.config.json'), studio_extensions: [{ id: 'panel', label: 'Panel', slot: 'top-tab', file, backend: null }] } });
  try {
    const r = await request(port, { path: '/ext/panel/' });
    assert.equal(r.status, 200);
    assert.equal(r.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.equal(r.headers['referrer-policy'], 'no-referrer');
    assert.equal(r.headers['cache-control'], 'no-store');
    assert.match(r.headers['content-security-policy'], /^sandbox allow-scripts; default-src 'none'; script-src 'sha256-[A-Za-z0-9+/=]+'; style-src 'sha256-[A-Za-z0-9+/=]+'; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'$/);
    const page = await request(port, { path: '/' });
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'$/, 'the page of the Studio keeps its own policy');
  } finally {
    await closeServer(server);
  }
});

await test('R0542: the recorded answers of an export hold no character < at all, so no text of the folder ends their element', async () => {
  const dir = pickFolder('export');
  writeFileSync(join(dir, 'AGENTS.md'), '# Pick </script><script>alert(1)</script>\nBASE: 2.0.\n\nA folder & more > less.\n');
  const out = join(work, 'export.html');
  await exportStudioPage(out, serverOpts(dir));
  const html = readFileSync(out, 'utf8');
  const m = /<script id="recorded" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'the export holds its recorded answers');
  assert.ok(!m[1].includes('<'), 'every < of the recorded JSON is written \\u003c');
  assert.ok(JSON.stringify(JSON.parse(m[1])).includes('</script><script>alert(1)</script>'), 'the text is kept whole');
});

await test('R0553: the cache of states of a server is bounded and drops the state used longest ago', async () => {
  const cache = createStateCache(2);
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1, 'a read keeps a state');
  cache.set('c', 3);
  assert.deepEqual([cache.get('a'), cache.get('b'), cache.get('c')], [1, null, 3]);
});

await test('V6e-5: the HTTP server ends, exit 0, when the Node that started it closes its IPC channel (its end on Windows, where no signal reaches a handler)', async () => {
  const dir = pickFolder('ipc-end');
  const port = await freePort();
  const srv = track(spawn(process.execPath, [join(REPO_ROOT, 'src', 'cli.mjs'), '-C', dir, 'serve', '--http', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  }));
  await waitForOutput(srv, /studio: http:\/\/127\.0\.0\.1:\d+\//, { what: 'the line studio: of the server' });
  const ended = new Promise((done) => srv.once('exit', (/** @type {number | null} */ code, /** @type {string | null} */ signal) => done({ code, signal })));
  srv.disconnect();
  const got = await Promise.race([ended, new Promise((done) => setTimeout(() => done('alive'), 10000).unref())]);
  if (got === 'alive') {
    srv.kill('SIGKILL');
    await ended;
  }
  assert.deepEqual(got, { code: 0, signal: null }, 'the server ends by itself and exits 0 once its channel is closed');
});

const endCtx = { skip, pickFolder, work, NO_SIGTERM };
await test('X-arret-1: SIGTERM while a call holds the server: that call answers, waiting /mcp and /ext-call calls get 503 with no body, and the server exits 0', () => endCase1(endCtx));
await test('X-arret-2: SIGTERM stops a running tool and an extension backend, both answer, and the server exits 0 long before their time limits', () => endCase2(endCtx));
await test('X-arret-3: SIGTERM with a stalled client reading a large response still exits 0 within the drain bound; serveUntilEnd refuses an unregistered server', () => endCase3());
await test('X-arret-4: stopSubprocesses is idempotent, never flips timedOut during drain, and releases cleanly; openAgreed batches check-attr lazily', () => endCase4(endCtx));

finish();
