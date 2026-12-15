#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["structured-capability-effects","executable-script-tools"],"language":["en","fr","de","it"]},"title":{"en":"Attestation prompt localization and relay preview (`test/cases/run-attest-languages.mjs`): French terminal prompt localization and cryptographic relay run preview bound to tool bytes.","fr":"Localisation de l'invite d'attestation et aperçu du relais (`test/cases/run-attest-languages.mjs`): invite française sur terminal et aperçu lié aux octets de l'outil derrière le relais cryptographique."}}
// H139: the prompt of the terminal exchange `attest` lives in the message register (`attest prompt`), so `--lang fr`
// prints the French prompt while the fixed labels (`attest:`, `Effect:`, `script:`, `witness:`) stay fixed (AR1 A).

import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { signWitnessCrypto, startAttestRelayServer } from '../../contrib/attest-relay.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { resolveProgram } from '../../src/core/programs.mjs';
import { readServeAllowances } from '../../src/server/allowances.mjs';
import { startHttpServer } from '../../src/server/http.mjs';
import { agreeFolder, allowTool, createSuite, freePort, REPO_ROOT, useHermeticGit } from '../lib/harness.mjs';
import { captureStderr, closeServer } from '../lib/in-process.mjs';

useHermeticGit();
const { test, finish, skip } = createSuite({ summary: 'RUN ATTEST LANGUAGES', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: ['no pty available'] });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-c4-attest-')));
process.env.XDG_CONFIG_HOME = join(work, 'config');

const PYTHON3 = resolveProgram('python3').path;

function ptyPython() {
  if (process.platform === 'win32' || !PYTHON3) return false;
  const r = spawnSync(PYTHON3, ['-c', 'import pty, os, select; pty.openpty()'], { encoding: 'utf8', timeout: 10000 });
  return r.status === 0;
}

await test('H139: attest prompt is a key in the EN and FR message catalogs with {code} and no em/en dash in FR', () => {
  const en = loadConfig({ configPath: null, langFlag: 'en', standDir: work, rootDir: work }).catalog;
  const fr = loadConfig({ configPath: null, langFlag: 'fr', standDir: work, rootDir: work }).catalog;
  const enMsg = en.get('attest prompt');
  const frMsg = fr.get('attest prompt');
  assert.ok(typeof enMsg === 'string' && enMsg.includes('{code}'), `EN missing attest prompt: ${enMsg}`);
  assert.ok(typeof frMsg === 'string' && frMsg.includes('{code}'), `FR missing attest prompt: ${frMsg}`);
  assert.notEqual(frMsg, enMsg, 'FR attest prompt must be localized');
  assert.ok(!/[\u2013\u2014]/.test(frMsg), 'FR attest prompt must have no em/en dash');
});

await test('H139: run --lang fr prints the French attest prompt on the controlling terminal while keeping fixed labels', () => {
  if (!ptyPython()) skip('no pty available');
  const root = join(work, 'folder-fr');
  mkdirSync(join(root, 'ops'), { recursive: true });
  writeFileSync(join(root, 'AGENTS.md'), '# Test\nBASE: 2.0.\n');
  writeFileSync(join(root, 'ops', 'SKILL.md'), '---\nname: ops\ndescription: "Attest tool."\n---\n# ops\n\n## Tool: sign\nScript: sign.mjs\nEffect: notes.sign (attest): signs the note\nInput: word, text\n');
  writeFileSync(join(root, 'ops', 'sign.mjs'), 'process.stdout.write("signed\\n");\n');
  agreeFolder(root);

  const fr = loadConfig({ configPath: null, langFlag: 'fr', standDir: work, rootDir: root }).catalog;
  const frTemplate = fr.get('attest prompt');
  assert.ok(typeof frTemplate === 'string' && frTemplate.includes('{code}'), `FR catalog missing attest prompt: ${frTemplate}`);

  const ttyLog = join(work, 'tty-fr.txt');
  const driver = [
    'import os, pty, re, select, sys, time',
    'argv, log = sys.argv[1:-1], sys.argv[-1]',
    'pid, fd = pty.fork()',
    'if pid == 0:',
    '    os.execvp(argv[0], argv)',
    'seen, sent, end = b"", False, time.time() + 30',
    'while True:',
    '    if time.time() > end:',
    '        os.kill(pid, 9)',
    '        break',
    '    r, _, _ = select.select([fd], [], [], 0.2)',
    '    if r:',
    '        try: seen += os.read(fd, 4096)',
    '        except OSError: pass',
    '    if b"witness:" in seen and not sent:',
    '        after = seen.split(b"witness:", 1)[1]',
    '        if after.count(b"\\n") >= 2:',
    '            os.write(fd, b"NOPE\\r")',
    '            sent = True',
    '    if os.waitpid(pid, os.WNOHANG)[0]: break',
    'with open(log, "wb") as f: f.write(seen)',
  ].join('\n');
  const r = spawnSync(/** @type {string} */ (PYTHON3), ['-c', driver, process.execPath, CLI, '-C', root, '--lang', 'fr', '--json', 'run', 'ops#tool-sign', 'hello', ttyLog], { encoding: 'utf8', timeout: 45000, env: process.env });
  assert.equal(r.status, 0, r.stderr);
  const terminalText = readFileSync(ttyLog, 'utf8');
  assert.ok(terminalText.includes('attest: ops#tool-sign'), terminalText);
  assert.ok(terminalText.includes('Effect: notes.sign (attest): signs the note'), terminalText);
  assert.ok(terminalText.includes('script: '), terminalText);
  assert.ok(terminalText.includes('witness: r3:'), terminalText);
  const [prefix, suffix] = frTemplate.split('{code}');
  assert.ok(terminalText.includes(prefix) && terminalText.includes(suffix), `expected French prompt (${frTemplate}) in:\n${terminalText}`);
});

/** Start an HTTP BASE server + attest-relay pair over a local-tool folder for H23 tests. */
async function startH23RelayFixture() {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-c4-h23-')));
  const root = join(dir, 'folder');
  const marker = join(dir, 'ran.txt');
  mkdirSync(join(root, 'kit'), { recursive: true });
  writeFileSync(join(root, 'AGENTS.md'), '# Kit\nBASE: 2.0.\n');
  writeFileSync(join(root, 'kit', 'SKILL.md'), '---\nname: kit\ndescription: "Local tool."\n---\n# kit\n\n## Tool: note\nScript: note.mjs\nEffect: notes.write (local): writes a note\nInput: msg, text\n');
  const scriptPath = join(root, 'kit', 'note.mjs');
  writeFileSync(scriptPath, `import { appendFileSync } from "node:fs"; appendFileSync(${JSON.stringify(marker)}, process.argv[2] + "\\n"); process.stdout.write("noted:" + process.argv[2] + "\\n");\n`);
  agreeFolder(root);
  const allowFile = join(dir, 'allowances.jsonl');
  writeFileSync(allowFile, '');
  allowTool(root, 'kit#tool-note', allowFile);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: root });
  const port = await freePort();
  const { value: httpServer, text: banner } = await captureStderr(() => startHttpServer(port, {
    rootDir: root, folders: null, config, catalog, allowWrite: false, allowRun: true,
    allowances: readServeAllowances(allowFile, dir, [realpathSync.native(root)]), packageDir: REPO_ROOT,
  }));
  const upstreamToken = /** @type {RegExpExecArray} */ (/#token=([A-Za-z0-9_-]+)/.exec(banner))[1];
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicPem = /** @type {string} */ (publicKey.export({ type: 'spki', format: 'pem' }));
  const privatePem = /** @type {string} */ (privateKey.export({ type: 'pkcs8', format: 'pem' }));
  const relay = await startAttestRelayServer({ upstreamUrl: `http://127.0.0.1:${port}`, upstreamToken, auditLogPath: join(dir, 'relay-audit.jsonl'), publicKeyPem: publicPem });
  const callRelay = async (/** @type {object} */ params) => {
    const res = await fetch(`${relay.url}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${relay.token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }) });
    return { status: res.status, body: /** @type {any} */ (await res.json()) };
  };
  return { marker, scriptPath, privatePem, relay, httpServer, callRelay };
}

await test('H23: behind attest-relay, a local tool is previewed with its r3: witness, runs with signed approval, and is refused if its bytes change', { holds: ['C06'] }, async () => {
  const { marker, scriptPath, privatePem, relay, httpServer, callRelay } = await startH23RelayFixture();
  try {
    const previewRes = await callRelay({ name: 'run', arguments: { address: 'kit#tool-note', values: ['msg=first'] }, _meta: { preview: true } });
    assert.equal(previewRes.status, 403);
    const preview = previewRes.body.error?.data?.preview;
    assert.ok(preview && /^r3:[0-9a-f]{64}$/.test(preview.witness), `expected preview with r3: witness: ${JSON.stringify(previewRes.body)}`);
    assert.equal(existsSync(marker), false, 'local tool must not execute during preview');

    const tok1 = signWitnessCrypto({ op: 'run', expect: preview.witness, privateKeyPem: privatePem, signer: 'ops' });
    const run1 = await callRelay({ name: 'run', arguments: { address: 'kit#tool-note', values: ['msg=first'], expect: preview.witness }, _meta: { attestation: tok1 } });
    assert.equal(run1.status, 200, JSON.stringify(run1.body));
    assert.equal(run1.body.result?.structuredContent?.refusal, null);
    assert.equal(run1.body.result?.structuredContent?.result?.executed, 'yes');
    assert.equal(readFileSync(marker, 'utf8'), 'first\n');

    const preview2Res = await callRelay({ name: 'run', arguments: { address: 'kit#tool-note', values: ['msg=second'] }, _meta: { preview: true } });
    const oldWitness = preview2Res.body.error?.data?.preview?.witness;
    assert.ok(/^r3:[0-9a-f]{64}$/.test(oldWitness));
    writeFileSync(scriptPath, `import { appendFileSync } from "node:fs"; appendFileSync(${JSON.stringify(marker)}, "TAMPERED\\n"); process.stdout.write("tampered\\n");\n`);
    const tok2 = signWitnessCrypto({ op: 'run', expect: oldWitness, privateKeyPem: privatePem, signer: 'ops' });
    const run2 = await callRelay({ name: 'run', arguments: { address: 'kit#tool-note', values: ['msg=second'], expect: oldWitness }, _meta: { attestation: tok2 } });
    assert.ok(run2.body.result?.structuredContent?.refusal !== null, `expected refusal when tool bytes changed: ${JSON.stringify(run2.body)}`);
    assert.equal(readFileSync(marker, 'utf8'), 'first\n', 'tampered tool must not run');

    // Relay rejects prototype-polluting JSON-RPC body with 400 and never pollutes Object.prototype. The request carries
    // the relay's own token: without it the relay answers 401 before it reads any body (program, Annex variable table,
    // BASE_UPSTREAM_TOKEN: "answers 401 to every request without Authorization: Bearer <that token>").
    const protoRes = await fetch(`${relay.url}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${relay.token}` },
      body: '{"jsonrpc":"2.0","id":9,"method":"ping","__proto__":{"polluted":true}}',
    });
    assert.equal(protoRes.status, 400, 'prototype-polluting JSON-RPC body must be refused with 400');
    assert.equal(/** @type {any} */ ({}).polluted, undefined, 'Object.prototype must stay clean');

    // Relay refuses mixed key=value + positional tool values during preview (no preview witness issued).
    const mixedRes = await callRelay({ name: 'run', arguments: { address: 'kit#tool-note', values: ['msg=a', 'extra'] }, _meta: { preview: true } });
    assert.equal(mixedRes.status, 403);
    assert.equal(mixedRes.body.error?.data?.preview, undefined, 'mixed named and positional tool values must not produce a preview witness');
  } finally {
    await relay.close();
    await closeServer(httpServer);
  }
});

finish();
