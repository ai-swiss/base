#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Gateway unit tests (`test/cases/contrib-gateway.mjs`): client certificates and the subject header, the audit record against its schema, read-only words, the container file, latency, the OAuth recipe.","fr":"Tests de l'unité passerelle (`test/cases/contrib-gateway.mjs`): certificats clients et en-tête du sujet, journal d'audit contre son schéma, mots en lecture seule, fichier de conteneur, latence, recette OAuth."}}
// The gateway unit, contrib/gateway/: a TLS gateway that starts `base serve` itself on a private socket
// (a loopback port on Windows), reads its token, authenticates each client by a certificate of the operator's
// authority and names the subject from it; the schema of the audit record that the server writes behind it; the
// container file that serves one pinned image read-only; and the measure of the latency the gateway adds.
// The cases run dist/base.mjs behind contrib/gateway/gateway.mjs, with throwaway certificates made in this process.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import tls from 'node:tls';
import { pathToFileURL } from 'node:url';

import { createSuite, endProcess, REPO_ROOT, runBase, runNode, track, useHermeticGit, waitForOutput } from '../lib/harness.mjs';
import { assertKnownKeywords, validate } from '../lib/json-schema.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'CONTRIB GATEWAY', source: new URL(import.meta.url), declares: /^await test\(/gm });

const UNIT = join(REPO_ROOT, 'contrib', 'gateway');
const GATEWAY = join(UNIT, 'gateway.mjs');
const LATENCY = join(UNIT, 'latency.mjs');
const SCHEMA_FILE = join(UNIT, 'audit-record.schema.json');
const ON_WINDOWS = process.platform === 'win32';
const { throwawaySet } = await import(pathToFileURL(join(UNIT, 'certs.mjs')).href);

delete process.env.BASE_CONFIG;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-contrib-gateway-')));
// The audit lock is made in the configuration directory of this run, never in the person's own.
const ENV = { XDG_CONFIG_HOME: join(work, 'config'), APPDATA: join(work, 'config') };
const hut = join(work, 'hut');
cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });

const set = throwawaySet(['ana@example.org', null]);
const [ana, nameless] = set.clients;
const stranger = throwawaySet(['mallory@example.org']).clients[0];
/** @type {Record<string, string>} */
const files = {};
for (const [name, text] of [['ca.pem', set.authority.cert], ['server.pem', set.server.cert], ['server-key.pem', set.server.key]]) {
  files[name] = join(work, name);
  writeFileSync(files[name], text, { mode: 0o600 });
}
const TLS_WORDS = ['--tls-cert', files['server.pem'], '--tls-key', files['server-key.pem'], '--client-ca', files['ca.pem']];
const CALL = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'find', arguments: { words: ['booking'] } } };

/**
 * The gateway started with `words` before `--` and `serverWords` after it, once it listens.
 * @param {string[]} words @param {string[]} serverWords
 * @returns {Promise<{ child: import('node:child_process').ChildProcess, port: number }>}
 */
async function startGateway(words, serverWords) {
  const child = track(spawn(process.execPath, [GATEWAY, '--listen', '127.0.0.1:0', ...TLS_WORDS, ...words, '--', ...serverWords], {
    env: { ...process.env, ...ENV }, stdio: ['ignore', 'pipe', 'pipe'],
  }));
  const { match } = await waitForOutput(child, /gateway: listening on https:\/\/127\.0\.0\.1:(\d+)/, { timeoutMs: 30000, what: 'the line "gateway: listening on https://127.0.0.1:<port>"' });
  // What it writes later (a refused handshake) is read and dropped, so that a full pipe never stalls it.
  child.stdout?.resume();
  child.stderr?.resume();
  return { child, port: Number(match[1]) };
}

/**
 * One request to the gateway as `client` (a certificate and its key, or null for none): its status, headers and
 * body, or the error of a connection that got no answer.
 * @param {number} port @param {{ cert: string, key: string } | null} client
 * @param {{ method?: string, path?: string, headers?: Record<string, string>, body?: string }} [options]
 * @returns {Promise<{ status: number | null, headers?: import('node:http').IncomingHttpHeaders, body: string, error?: Error }>}
 */
function request(port, client, { method = 'POST', path = '/mcp', headers = {}, body = JSON.stringify(CALL) } = {}) {
  return new Promise((done) => {
    const req = https.request({
      host: '127.0.0.1', port, method, path, ca: set.authority.cert, ...(client ? { cert: client.cert, key: client.key } : {}),
      headers: { 'Content-Type': 'application/json', ...headers }, timeout: 20000, agent: false,
    }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode ?? null, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error('no answer within 20 s')));
    req.on('error', (error) => done({ status: null, body: '', error }));
    req.end(method === 'GET' ? undefined : body);
  });
}

const auditFile = join(work, 'audit', 'audit.jsonl');
const auditLines = () => readFileSync(auditFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const callLines = () => auditLines().filter((l) => l.event === 'call').length;

// One gateway, pinned and audited as the container file starts it, shared by the cases that call through it.
/** @type {Promise<{ child: import('node:child_process').ChildProcess, port: number }> | null} */
let shared = null;
function sharedGateway() {
  if (shared === null) {
    const pin = JSON.parse(runBase(['-C', hut, '--json', 'check'], { env: ENV }).stdout).digest;
    shared = startGateway([], ['-C', hut, '--pin', pin, '--audit', auditFile]);
  }
  return shared;
}

const schema = () => JSON.parse(readFileSync(SCHEMA_FILE, 'utf8'));
/** The member list of one kind of line as program 4.7 prints it: `{"time","event":"call",...}`. */
/** @param {string} event */
function programMembers(event) {
  const text = readFileSync(join(REPO_ROOT, 'specs', 'program.md'), 'utf8');
  const line = text.split('\n').find((l) => l.startsWith(`{"time","event":"${event}"`));
  assert.ok(line, `specs/program.md 4.7 prints no member list of the ${event} line`);
  return [...line.matchAll(/"([a-z_]+)"(?=[,:}])/g)].map((m) => m[1]).filter((m) => !['time', 'event', event].includes(m));
}
const branchOf = (/** @type {string} */ event) => schema().oneOf.find((/** @type {any} */ b) => b.properties.event.const === event);

await test('a call through the gateway with a client certificate is answered, and its audit line names the common name, also when the client sends X-Base-Subject itself', async () => {
  const { port } = await sharedGateway();
  const plain = await request(port, ana);
  assert.equal(plain.status, 200, plain.error?.message ?? plain.body);
  assert.equal(JSON.parse(plain.body).result.structuredContent.refusal, null);
  const spoofed = await request(port, ana, { headers: { 'X-Base-Subject': 'someone-else', Authorization: 'Bearer forged', Origin: 'https://elsewhere.example' } });
  assert.equal(spoofed.status, 200, spoofed.error?.message ?? spoofed.body);
  const calls = auditLines().filter((l) => l.event === 'call');
  assert.deepEqual(calls.slice(-2).map((l) => l.subject), ['ana@example.org', 'ana@example.org'], 'a client chose its own subject');
});

await test('the audit lines written behind the gateway (one start, at least two calls) are valid against audit-record.schema.json, whose members are those of program 4.7; a member removed or of the wrong type makes a line invalid', async () => {
  const { port } = await sharedGateway();
  for (let i = 0; i < 2; i++) assert.equal((await request(port, ana)).status, 200);
  const lines = auditLines();
  assert.equal(lines.filter((l) => l.event === 'start').length, 1);
  assert.ok(lines.filter((l) => l.event === 'call').length >= 2);
  for (const [i, line] of lines.entries()) assert.deepEqual(validate(schema(), line), [], `line ${i + 1} of ${auditFile}`);
  for (const event of ['start', 'call']) assert.deepEqual(Object.keys(branchOf(event).properties), ['time', 'event', ...programMembers(event)], `the ${event} line of the schema and of program 4.7`);
  const call = lines.find((l) => l.event === 'call');
  const noSubject = { ...call };
  delete noSubject.subject;
  assert.notDeepEqual(validate(schema(), noSubject), [], 'a call line with no subject passes');
  assert.notDeepEqual(validate(schema(), { ...call, exit: '0' }), [], 'an exit that is a string passes');
  assert.notDeepEqual(validate(schema(), { ...call, previous: 'sha256:abc' }), [], 'a previous that is no digest passes');
  assert.notDeepEqual(validate(schema(), { ...call, time: '2026-12-04 12:00:00' }), [], 'a time not in the form of 4.7 passes');
  assert.notDeepEqual(validate(schema(), { ...call, extra: 1 }), [], 'a member that 4.7 does not name passes');
  assert.notDeepEqual(validate(schema(), { ...lines[0], write: 'no' }), [], 'a start line whose write is a string passes');
});

await test('the members of each audit line stand in the order of the schema\'s properties (program 4.7)', async () => {
  await sharedGateway();
  for (const [i, line] of auditLines().entries()) {
    const members = Object.keys(line);
    assert.deepEqual(members, Object.keys(branchOf(line.event).properties), `line ${i + 1} of ${auditFile} holds ${members.join(', ')}`);
  }
});

await test('the validator refuses a schema keyword it does not know, wherever it stands, and reads the schema of the unit whole', () => {
  assert.throws(() => validate({ type: 'object', properties: { a: { format: 'date-time' } } }, { a: 'x' }), /#\/properties\/a: the keyword format is not read/);
  assert.throws(() => validate({ oneOf: [{ type: 'string' }, { $ref: '#/x' }] }, 'x'), /#\/oneOf\/1: the keyword \$ref is not read/);
  assert.deepEqual(validate({ type: ['string', 'null'], pattern: '^a' }, null), []);
  assert.notDeepEqual(validate({ type: 'integer', minimum: 0 }, -1), []);
  assertKnownKeywords(schema());
});

await test('no client certificate, or one of another authority, is refused at the handshake; a certificate with no common name gets 403; none of them adds a call line', async () => {
  const { port } = await sharedGateway();
  const before = callLines();
  for (const [who, client] of [['no certificate', null], ['a certificate of another authority', stranger]]) {
    const r = await request(port, client);
    assert.equal(r.status, null, `${who} was answered ${r.status}: ${r.body}`);
    assert.ok(r.error, who);
  }
  const noName = await request(port, nameless);
  assert.equal(noName.status, 403, noName.error?.message ?? noName.body);
  assert.match(noName.body, /common name/);
  assert.equal(callLines(), before, 'a refused request reached the server');
});

await test('only POST /mcp is forwarded: another path, another method or a query gets 404 with no body', async () => {
  const { port } = await sharedGateway();
  const before = callLines();
  for (const [method, path] of [['GET', '/mcp'], ['POST', '/ext-call'], ['GET', '/'], ['GET', '/studio-config'], ['POST', '/mcp?x=1'], ['GET', '/docs']]) {
    const r = await request(port, ana, { method, path });
    assert.equal(r.status, 404, `${method} ${path}: ${r.error?.message ?? r.status}`);
    assert.equal(r.body, '', `${method} ${path} has a body`);
  }
  assert.equal(callLines(), before);
});

await test('the gateway refuses --write, --run, --http and --subject-header among the server words, exit 2, naming the word', () => {
  for (const word of ['--write', '--run', '--http', '--subject-header', '--write=yes']) {
    const words = word.startsWith('--write') || word === '--run' ? [word] : [word, 'x'];
    const r = runNode(GATEWAY, ['--listen', '127.0.0.1:0', ...TLS_WORDS, '--', '-C', hut, ...words], { env: ENV, timeoutMs: 20000 });
    assert.equal(r.status, 2, `${word}: ${r.stderr}`);
    assert.match(r.stderr, new RegExp(`^gateway: usage: .*${word.split('=')[0]}`, 'm'), word);
  }
});

await test('the server words are an allow list: --write-mode, --expose-tools, --allowances, --runs, --export and a word no release has are refused, exit 2, naming the word; the words it passes reach the reading of the TLS files', () => {
  for (const words of [['--write-mode', 'write'], ['--expose-tools'], ['--allowances', 'x'], ['--runs', 'x'], ['--export', 'x'], ['--grant-everything'], ['stray']]) {
    const r = runNode(GATEWAY, ['--listen', '127.0.0.1:0', ...TLS_WORDS, '--', '-C', hut, ...words], { env: ENV, timeoutMs: 20000 });
    assert.equal(r.status, 2, `${words[0]}: ${r.stderr}`);
    assert.match(r.stderr, new RegExp(`^gateway: usage: ${words[0]} `, 'm'), words[0]);
  }
  const missing = runNode(GATEWAY, ['--listen', '127.0.0.1:0', ...TLS_WORDS, '--', '-C', hut, '--pin'], { env: ENV, timeoutMs: 20000 });
  assert.equal(missing.status, 2, missing.stderr);
  assert.match(missing.stderr, /^gateway: usage: --pin /m);
  // Every passed word, with a value that starts with a dash (`--audit -`), gets past the words to the TLS files.
  const passed = ['-C', hut, '--pin', `sha256:${'0'.repeat(64)}`, '--audit', '-', '--audit-words', '--folders', `a=${hut}`, '--config', 'c.json', '--lang', 'fr'];
  const r = runNode(GATEWAY, ['--listen', '127.0.0.1:0', '--tls-cert', join(work, 'absent.pem'), '--tls-key', 'k', '--client-ca', 'c', '--', ...passed], { env: ENV, timeoutMs: 20000 });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /^gateway: usage: --tls-cert /m);
});

await test('a program that never prints its studio: line ends the gateway within --start-limit, naming the limit and what the program wrote', () => {
  const never = join(work, 'never.mjs');
  // The stub ends by itself after a minute, so that a gateway that forgot it leaves nothing running for long.
  writeFileSync(never, "process.stderr.write('warming up\\n');\nsetTimeout(() => {}, 60000);\n");
  const t0 = Date.now();
  const r = runNode(GATEWAY, ['--listen', '127.0.0.1:0', ...TLS_WORDS, '--base', never, '--start-limit', '2', '--', '-C', hut], { env: ENV, timeoutMs: 30000 });
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /^gateway: server: no "studio:" line from .*never\.mjs within 2 s/m);
  assert.match(r.stderr, /warming up/);
  assert.ok(Date.now() - t0 < 20000, 'the limit did not end the wait');
});

await test('the server ending ends the gateway with exit 3, named', async () => {
  const brief = join(work, 'brief.mjs');
  writeFileSync(brief, [
    "const bind = process.argv[process.argv.indexOf('--http') + 1];",
    "const shown = bind.includes(':') && !bind.startsWith('/') ? `http://${bind}/` : `unix:${bind}`;",
    "process.stderr.write(`studio: ${shown}#token=${'a'.repeat(43)}\\n`);",
    'setTimeout(() => process.exit(0), 500);',
  ].join('\n'));
  const child = track(spawn(process.execPath, [GATEWAY, '--listen', '127.0.0.1:0', ...TLS_WORDS, '--base', brief, '--', '-C', hut], { env: { ...process.env, ...ENV }, stdio: ['ignore', 'pipe', 'pipe'] }));
  let err = '';
  child.stderr?.on('data', (/** @type {Buffer} */ d) => { err += d; });
  const code = await new Promise((done) => child.once('exit', (/** @type {number | null} */ c) => done(c)));
  assert.equal(code, 3, err);
  assert.match(err, /^gateway: server: the server ended \(code 0\)/m);
  assert.ok(!err.includes('#token='), 'the token was relayed');
});

await test('the server on a loopback port, the form of Windows, answers through the gateway as on a socket; a socket is refused on Windows', async () => {
  if (ON_WINDOWS) {
    const r = runNode(GATEWAY, ['--listen', '127.0.0.1:0', ...TLS_WORDS, '--upstream', 'socket', '--', '-C', hut], { env: ENV, timeoutMs: 20000 });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /gateway: usage: .*socket/);
  }
  const portAudit = join(work, 'audit', 'port.jsonl');
  const gw = await startGateway(['--upstream', 'port', '--subject-header', 'X-Auth-Subject'], ['-C', hut, '--audit', portAudit]);
  try {
    const r = await request(gw.port, ana, { headers: { 'X-Auth-Subject': 'someone-else' } });
    assert.equal(r.status, 200, r.error?.message ?? r.body);
    const call = readFileSync(portAudit, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.event === 'call');
    assert.equal(call.subject, 'ana@example.org');
  } finally {
    await endProcess(gw.child);
  }
});

await test('the Containerfile serves read-only: no --write, no --run, --pin and --audit, a USER that is not root, and its CMD runs gateway.mjs', () => {
  const lines = readFileSync(join(UNIT, 'Containerfile'), 'utf8').split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('#'));
  const body = lines.join('\n');
  assert.ok(!/--write|--run\b/.test(body), 'the container file gives --write or --run');
  const user = lines.filter((l) => /^USER\s/.test(l)).map((l) => l.split(/\s+/)[1]);
  assert.equal(user.length, 1, 'one USER line');
  assert.ok(!['root', '0', '0:0'].includes(user[0]), `USER ${user[0]}`);
  const cmdLine = lines.find((l) => l.startsWith('CMD '));
  assert.ok(cmdLine, 'no CMD line');
  const cmd = JSON.parse(cmdLine.slice(4));
  assert.ok(cmd.some((/** @type {string} */ w) => w.endsWith('contrib/gateway/gateway.mjs')), cmd.join(' '));
  for (const word of ['--pin', '--audit', '--client-ca']) assert.ok(cmd.includes(word), `CMD has no ${word}`);
  assert.ok(cmd.indexOf('--pin') > cmd.indexOf('--'), '--pin is a word of the server, after --');
  assert.match(body, /^FROM node:24[^\s]*@sha256:/m, 'the base image is Node 24, pinned by a digest');
});

await test('the README gives the OAuth 2.1 recipe of a replacement gateway (RFC 9728 metadata, the 401 that points to it, issuer pinning, rejecting alg: none, the audience, the subject from a claim) and says the reference gateway does not speak OAuth', () => {
  const readme = readFileSync(join(UNIT, 'README.md'), 'utf8');
  const at = readme.indexOf('\n## Behind OAuth 2.1\n');
  assert.ok(at >= 0, 'contrib/gateway/README.md has no section "## Behind OAuth 2.1"');
  const next = readme.indexOf('\n## ', at + 1);
  const section = readme.slice(at, next < 0 ? readme.length : next);
  for (const needed of ['RFC 9728', '/.well-known/oauth-protected-resource', 'WWW-Authenticate', 'resource_metadata', 'issuer', 'alg: none', 'audience', 'X-Base-Subject', '--subject-header', 'gateway.mjs']) {
    assert.ok(section.includes(needed), `contrib/gateway/README.md, section "Behind OAuth 2.1": it does not name ${needed}`);
  }
  assert.match(section, /gateway\.mjs` (?:speaks|implements) no OAuth/, 'the section does not say that the reference gateway speaks no OAuth');
});

/** @param {string} src @param {string} name */
function readNumericConst(src, name) {
  const m = new RegExp(`^const ${name} = ([\\d_ *]+);`, 'm').exec(src);
  assert.ok(m, `missing constant ${name}`);
  return m[1].split('*').reduce((acc, part) => acc * Number(part.replace(/_/g, '').trim()), 1);
}

/** Open a verified TLS client socket to the gateway. @param {number} port @returns {Promise<import('node:tls').TLSSocket>} */
function openTlsClient(port) {
  return new Promise((done, failed) => {
    const sock = tls.connect({ host: '127.0.0.1', port, ca: set.authority.cert, cert: ana.cert, key: ana.key, rejectUnauthorized: true });
    sock.once('secureConnect', () => done(sock));
    sock.once('error', failed);
    sock.once('close', () => failed(new Error('closed before handshake')));
  });
}

await test('the gateway bounds open TLS connections to the HTTP server cap (64 held, 65th refused)', async () => {
  const gwSrc = readFileSync(GATEWAY, 'utf8');
  const httpSrc = readFileSync(join(REPO_ROOT, 'src', 'server', 'http.mjs'), 'utf8');
  const maxConn = readNumericConst(httpSrc, 'MAX_HTTP_CONNECTIONS');
  assert.equal(readNumericConst(gwSrc, 'MAX_CONNECTIONS'), maxConn);
  assert.equal(readNumericConst(gwSrc, 'HEADERS_TIMEOUT_MS'), readNumericConst(httpSrc, 'HEADERS_TIMEOUT_MS'));
  assert.equal(readNumericConst(gwSrc, 'REQUEST_TIMEOUT_MS'), readNumericConst(httpSrc, 'REQUEST_TIMEOUT_MS'));
  assert.equal(readNumericConst(gwSrc, 'KEEP_ALIVE_TIMEOUT_MS'), readNumericConst(httpSrc, 'KEEP_ALIVE_TIMEOUT_MS'));
  assert.equal(readNumericConst(gwSrc, 'MAX_BODY_BYTES'), readNumericConst(httpSrc, 'MAX_HTTP_BODY_BYTES'));

  const { port } = await sharedGateway();
  /** @type {import('node:tls').TLSSocket[]} */
  const held = [];
  try {
    for (let i = 0; i < maxConn; i++) held.push(await openTlsClient(port));
    const extra = await request(port, ana);
    assert.equal(extra.status, null, `65th connection was answered ${extra.status}`);
    assert.ok(extra.error, '65th connection should fail when 64 sockets are held');
  } finally {
    for (const s of held) s.destroy();
  }
  // The server counts a closed socket once it reads its end: the first request after the 64 are let go may still find
  // them counted, so the cap is judged released when a request is answered within two seconds.
  let afterCap = await request(port, ana);
  for (const until = Date.now() + 2000; afterCap.status !== 200 && Date.now() < until;) afterCap = await request(port, ana);
  assert.equal(afterCap.status, 200, afterCap.error?.message ?? afterCap.body);
});

await test('the gateway closes a stalled request body within requestTimeout (30 s)', async () => {
  const reqTimeoutMs = readNumericConst(readFileSync(GATEWAY, 'utf8'), 'REQUEST_TIMEOUT_MS');
  const { port } = await sharedGateway();
  const slow = await openTlsClient(port);
  const t0 = Date.now();
  let ended = false;
  await new Promise((done) => {
    const guard = setTimeout(() => { slow.destroy(); done(undefined); }, reqTimeoutMs + 5000);
    const finishSlow = () => { ended = true; clearTimeout(guard); done(undefined); };
    slow.once('close', finishSlow);
    slow.once('end', finishSlow);
    slow.once('error', finishSlow);
    slow.write('POST /mcp HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: 1000000\r\n\r\n');
  });
  const elapsed = Date.now() - t0;
  assert.ok(ended && elapsed < reqTimeoutMs + 5000, `stalled body stayed open for ${elapsed} ms (limit ${reqTimeoutMs} ms)`);
});

await test('latency.mjs --calls 5 prints the direct and the gateway rows, each with p50, p95 and max in ms', () => {
  const r = runNode(LATENCY, ['--calls', '5', '--folder', hut], { env: ENV, timeoutMs: 120000 });
  assert.equal(r.status, 0, r.stderr);
  for (const row of ['direct', 'gateway']) assert.match(r.stdout, new RegExp(`^${row}\\s+p50 \\d+\\.\\d+ ms\\s+p95 \\d+\\.\\d+ ms\\s+max \\d+\\.\\d+ ms$`, 'm'), r.stdout);
  assert.match(r.stdout, /node v\d+/);
  assert.match(r.stdout, /5 calls/);
});

// The case that started the shared gateway set `shared`, which the type checker cannot follow into the functions.
const started = /** @type {Promise<{ child: import('node:child_process').ChildProcess, port: number }> | null} */ (shared);
if (started !== null) {
  const gw = await started.catch(() => null);
  if (gw !== null) await endProcess(gw.child);
}
finish();
