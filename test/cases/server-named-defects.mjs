#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["mcp-stdio","mcp-http"],"mechanism":["local-mcp-multi-root-server"]},"title":{"en":"Named server and tool defect regressions (`test/cases/server-named-defects.mjs`).","fr":"Régression des défauts nommés du serveur et des outils (`test/cases/server-named-defects.mjs`)."}}
// The defects that are named and not fixed: each case states the property the program should hold and is marked as
// the known failure of its defect (the first case, H2, is fixed and holds), so that the gate prints it `KNOWN` until the day it holds, when the suite fails and
// the mark comes off. Every verdict rests on the order of events, counts and the contents of files, never on a time.
// The cases bind loopback ports: run them outside a sandbox that forbids it.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs, { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { spawn } from 'node:child_process';

import { agreeFolder, allowTool, createSuite, endProcess, freePort, REPO_ROOT, runNode, track, useHermeticGit, waitForOutput } from '../lib/harness.mjs';
import { captureStderr, closeServer } from '../lib/in-process.mjs';
import { loadConfig } from '../../src/core/config.mjs';
import { readServeAllowances } from '../../src/server/allowances.mjs';
import { openAudit } from '../../src/server/audit.mjs';
import { createMcpCore } from '../../src/server/core.mjs';
import { startHttpServer } from '../../src/server/http.mjs';
import { shellWord } from '../../scripts/lib/shell.mjs';

useHermeticGit();
const { test, finish, skip } = createSuite({ summary: 'SERVER NAMED DEFECTS', source: new URL(import.meta.url), declares: /^await test\(/gm });
// A case whose scenario did not play proves nothing of its defect: it fails as a skip that no reason of this suite
// allows, never as its known failure.
const unplayed = (/** @type {string} */ why) => skip(`the case did not play its scenario: ${why}`);

delete process.env.BASE_CONFIG;
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-ts-named-')));
process.env.XDG_CONFIG_HOME = join(work, 'config');
const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const SEASON = '# Season\n\nThe hut opens on 20 June.\n';
const SEASON_EDITS = `${JSON.stringify(['write', 'file', 'season.md', SEASON])}\n`;

/** An agreed copy of the mountain hut under the work folder. @param {string} name */
function hutCopy(name) {
  const dir = join(work, name);
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), dir, { recursive: true });
  agreeFolder(dir);
  return dir;
}

/** The options of a server core on a folder, with `extra` laid over them. @param {string} dir @param {any} [extra] */
function coreOpts(dir, extra = {}) {
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: dir });
  return { rootDir: dir, folders: null, config, catalog, packageDir: REPO_ROOT, ...extra };
}

/** The structured content of one `tools/call` on a core. @param {any} core @param {string} name @param {any} args */
async function callTool(core, name, args) {
  const { response } = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), undefined);
  return response.result.structuredContent;
}

/**
 * The refusal of an envelope by name, or null: the one place this suite reads the positions of its row.
 * @param {any} envelope @returns {{ code: string, cause: string, argument: unknown } | null}
 */
function refusalOf(envelope) {
  const row = envelope?.refusal;
  if (!row) return null;
  return Array.isArray(row) ? { code: row[0], cause: row[1], argument: row[3] } : { code: row.code, cause: row.cause, argument: row.argument };
}

/**
 * One request to `/mcp` of a server on a port, its body one JSON-RPC message: the status and the parsed body.
 * @param {number} port @param {string} token @param {any} message
 * @returns {Promise<{ status: number, body: any }>}
 */
function mcpRequest(port, token, message) {
  return new Promise((done, fail) => {
    const req = http.request({
      host: '127.0.0.1', port, method: 'POST', path: '/mcp', agent: false,
      headers: { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (/** @type {Buffer} */ c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        try {
          done({ status: /** @type {number} */ (res.statusCode), body: JSON.parse(text) });
        } catch {
          fail(new Error(`the server answered ${res.statusCode} with no JSON: ${text}`));
        }
      });
    });
    req.on('error', fail);
    req.end(JSON.stringify({ jsonrpc: '2.0', ...message }));
  });
}

const STUDIO_LINE = /studio: http:\/\/127\.0\.0\.1:(\d+)\/#token=([A-Za-z0-9_-]+)/;

/**
 * `base serve --http` from src/ in a process of its own, so that a wait which blocks its thread does not block this
 * one; a port taken between freePort and the listen is tried again, three in all.
 * @param {string[]} args the words before `serve` @param {string[]} serveArgs the words after `serve --http <port>`
 */
async function serverProcess(args, serveArgs) {
  let last = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const port = await freePort();
    const proc = track(spawn(process.execPath, [CLI, ...args, 'serve', '--http', String(port), ...serveArgs], { cwd: work, stdio: ['ignore', 'pipe', 'pipe'] }));
    let output = '';
    proc.stdout.on('data', (/** @type {Buffer} */ d) => { output += d.toString('utf8'); });
    proc.stderr.on('data', (/** @type {Buffer} */ d) => { output += d.toString('utf8'); });
    try {
      const { match } = await waitForOutput(proc, STUDIO_LINE, { what: 'the line "studio: http://127.0.0.1:<port>/#token=<token>"' });
      return { proc, port: Number(match[1]), token: match[2], output: () => output };
    } catch (err) {
      await endProcess(proc).catch(() => {});
      if (!(/R04/.test(output) && output.includes(`127.0.0.1:${port}`))) throw err;
      last = err;
    }
  }
  throw new Error(`no free port after 3 attempts: ${/** @type {any} */ (last).message}`);
}

// A keep over HTTP waits for `kept.lock` (held by a tool's run, an undo, or here a planted file) before its steps, which
// are synchronous (src/core/agreed.mjs, src/core/plain.mjs): while it waits, the same server answers a ping, and the
// keep has written nothing (the object of its new text is absent). Once the lock is gone, the keep keeps. This was H2;
// the order of the wait against the steps is proved without HTTP in test/cases/run-return-signals.mjs.
await test('while a keep over HTTP waits for kept.lock, the same server answers a ping, and the keep has written nothing yet', async () => {
  const hut = hutCopy('hut-h2');
  const config = join(work, 'h2-config.json');
  writeFileSync(config, JSON.stringify({ lock_time_limit: 30 }));
  const server = await serverProcess(['-C', hut, '--config', config], ['--write']);
  try {
    const shown = await mcpRequest(server.port, server.token, { id: 1, method: 'tools/call', params: { name: 'change', arguments: { edits: SEASON_EDITS } } });
    const witness = shown.body.result?.structuredContent?.result?.witness;
    if (typeof witness !== 'string') unplayed(`change gave no witness: ${JSON.stringify(shown.body)}`);
    const lock = join(hut, '.base', 'kept.lock');
    writeFileSync(lock, `${JSON.stringify({ host: 'a case', process: 0, start: 'planted', token: 'planted' })}\n`, { flag: 'wx' });
    const object = join(hut, '.base', 'objects', createHash('sha256').update(SEASON, 'utf8').digest('hex'));
    if (existsSync(object)) unplayed('the object of the new text is in the side store before the keep');
    /** @type {string[]} */
    const order = [];
    const keep = mcpRequest(server.port, server.token, { id: 2, method: 'tools/call', params: { name: 'keep', arguments: { witness, edits: SEASON_EDITS } } })
      .then((r) => { order.push('keep'); return r; });
    const ping = await mcpRequest(server.port, server.token, { id: 3, method: 'ping' });
    order.push('ping');
    assert.equal(ping.status, 200, JSON.stringify(ping.body));
    assert.ok(!existsSync(object), 'the keep ran its steps while kept.lock stood');
    unlinkSync(lock);
    const kept = await keep;
    assert.deepEqual(order, ['ping', 'keep']);
    assert.equal(kept.body.result?.structuredContent?.result?.outcome, 'kept', JSON.stringify(kept.body.result?.structuredContent));
  } finally {
    await endProcess(server.proc);
  }
});

// Connection cap (X231, formerly H7): past 64 open connections, the HTTP door refuses the next one.
const CONNECTION_CAP = 64;
await test(`past ${CONNECTION_CAP} open connections, the HTTP door refuses the next one`, async () => {
  const hut = hutCopy('hut-h7');
  const port = await freePort();
  const { value: server, text } = await captureStderr(() => startHttpServer(port, coreOpts(hut)));
  const token = /** @type {RegExpExecArray} */ (/#token=([A-Za-z0-9_-]+)/.exec(text))[1];
  /** @type {net.Socket[]} */
  const idle = [];
  try {
    // Opened one after the other: the system hands them to the server in this order, the last one last.
    for (let i = 0; i < CONNECTION_CAP; i++) {
      idle.push(await new Promise((done, fail) => {
        const s = net.connect({ host: '127.0.0.1', port }, () => done(s));
        s.once('error', fail);
      }));
    }
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
    const request = `POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/json\r\nAuthorization: Bearer ${token}\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`;
    // The answer to a request on the connection past the cap: its status line, or how the connection ended without one.
    const answer = await new Promise((done) => {
      let got = '';
      const s = net.connect({ host: '127.0.0.1', port }, () => s.write(request));
      s.on('data', (d) => { got += d.toString('latin1'); });
      s.on('error', (err) => done(`error ${/** @type {any} */ (err).code}`));
      s.on('close', () => done(got === '' ? 'closed with no answer' : got.split('\r\n')[0]));
    });
    assert.ok(!/^HTTP\/1\.1 200\b/.test(answer), `connection ${CONNECTION_CAP + 1} was served: ${answer}`);
  } finally {
    for (const s of idle) s.destroy();
    await closeServer(server);
  }
});

// Open-by-handle confinement for `put` on the server (X231, formerly H8): `confinedRead` opens the file once with
// O_NOFOLLOW and reads from that descriptor, so a symlink swapped in after parent check is never followed or read.
await test('the bytes a put reads on the server are those of the file its path test passed: a link to a file outside swapped in after the test is not read', async () => {
  const hut = hutCopy('hut-h8');
  const secret = join(work, 'h8-secret.md');
  writeFileSync(secret, '# Secret\n\nOUTSIDE SECRET\n');
  mkdirSync(join(hut, '.proposed'), { recursive: true });
  const target = join(hut, '.proposed', 'notes.md.txt');
  writeFileSync(target, '# Notes\n\nWritten under .proposed/.\n');
  const core = createMcpCore(coreOpts(hut, { allowWrite: true }));
  /** @type {any} */
  const nodeFs = fs;
  const origOpen = fs.openSync;
  let swapped = false;
  nodeFs.openSync = (/** @type {any[]} */ ...args) => {
    if (args[0] === target && !swapped) {
      swapped = true;
      unlinkSync(target);
      symlinkSync(secret, target);
    }
    return /** @type {any} */ (origOpen)(...args);
  };
  syncBuiltinESMExports();
  let shown;
  try {
    shown = await callTool(core, 'change', { put: [`notes.md=${target}`] });
  } finally {
    nodeFs.openSync = origOpen;
    syncBuiltinESMExports();
  }
  if (!swapped) unplayed('the file of the put never went through openSync, the call this case rides on');
  assert.doesNotMatch(JSON.stringify(shown), /OUTSIDE SECRET/, 'change read the file outside the folder that the link swapped in');
  assert.equal(refusalOf(shown)?.code, 'R04', JSON.stringify(shown));
});

// Trace-before-act (X232, formerly R-34): before a running or writing tool acts through tools/call, the server
// appends and flushes a `started` line to the audit record. The tool reads the record while it runs and prints the
// events it found, proving the line stands on disk before the act.
await test('while a tool runs through tools/call, the audit record already holds the started line of that call', async () => {
  const root = join(work, 'r34');
  mkdirSync(join(root, 'kit'), { recursive: true });
  const file = join(work, 'r34-audit.jsonl');
  writeFileSync(join(root, 'AGENTS.md'), '# Kit\nBASE: 2.0.\n');
  writeFileSync(join(root, 'kit', 'SKILL.md'), ['---', 'name: kit', 'description: "A tool that reads the audit record."', '---', '# kit', '', '## Tool: look', 'Script: look.mjs', 'Effect: kit.look (read): reads the audit record of the server', ''].join('\n'));
  writeFileSync(join(root, 'kit', 'look.mjs'), [
    'import { readFileSync } from "node:fs";',
    `const lines = readFileSync(${JSON.stringify(file)}, "utf8").split("\\n").filter(Boolean);`,
    'process.stdout.write(JSON.stringify(lines.map((l) => { const r = JSON.parse(l); return [r.event, r.tool ?? null]; })) + "\\n");',
  ].join('\n'));
  agreeFolder(root);
  const allowances = join(mkdtempSync(join(work, 'r34-allow-')), 'allowances.jsonl');
  writeFileSync(allowances, '');
  allowTool(root, 'kit#tool-look', allowances);
  const audit = openAudit({ file, standDir: work, configDir: join(work, 'config', 'base'), lockTimeLimit: 5, words: false });
  const core = createMcpCore(coreOpts(root, { allowRun: true, audit, allowances: readServeAllowances(allowances, work, [realpathSync.native(root)]) }));
  await core.started();
  const ran = await callTool(core, 'run', { address: 'kit#tool-look', values: [] });
  if (refusalOf(ran) !== null || typeof ran.result?.output !== 'string') unplayed(`the tool did not run: ${JSON.stringify(refusalOf(ran) ?? ran.result)}`);
  /** @type {Array<[string, string | null]>} */
  const seen = JSON.parse(ran.result.output);
  assert.ok(seen.some(([event, tool]) => event === 'started' && tool === 'run'), `the record held, while the tool ran, the lines ${JSON.stringify(seen)}`);
});

// The examples of finding of `test` start the module `finding` with the folder of the call in place of the root
// (`runFindingExamples` of src/ops/test/examples.mjs gives invokeModule no `root`, which then takes its `cwd`), so a call
// from a folder below the root finds and starts a program planted at the root and first in PATH (H35). `--request`
// passes the root: the same call with it refuses R08 `not started`.
await test('base test from a folder below the root, on examples of finding, does not start a base planted at the root, even first in PATH', () => {
  const hut = hutCopy('hut-h35');
  const marker = join(work, 'h35-planted-ran');
  writeFileSync(join(hut, 'base'), `#!/bin/sh\ntouch ${shellWord(marker)}\necho '{"found":[]}'\n`);
  chmodSync(join(hut, 'base'), 0o755);
  const config = join(work, 'h35-config.json');
  writeFileSync(config, JSON.stringify({ modules: { finding: ['base'] } }));
  const r = runNode(CLI, ['-C', join(hut, 'reception'), '--json', '--config', config, 'test'], { cwd: work, env: { PATH: `${hut}${delimiter}${process.env.PATH}`, BASE_CONFIG: '' } });
  /** @type {any} */
  let answer = null;
  try {
    answer = JSON.parse(r.stdout);
  } catch {
    unplayed(`test gave no JSON: exit ${r.status}: ${r.stdout}${r.stderr}`);
  }
  const played = answer.result?.finding_examples > 0;
  const refusal = refusalOf(answer);
  const moduleRefused = refusal?.code === 'R08' && refusal.argument === 'finding';
  if (!played && !moduleRefused) unplayed(`test neither played the examples of finding nor refused the module: ${r.stdout}`);
  assert.ok(!existsSync(marker), 'the base planted in the folder was started as the module finding');
});

finish();
