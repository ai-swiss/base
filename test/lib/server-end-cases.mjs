// End-of-server and lazy git-attribute cases of server-hardening.mjs: SIGTERM while a call holds the server (503 for
// waiting /mcp and /ext-call), SIGTERM stopping a running tool and an extension backend, a stalled client during
// shutdown, stopSubprocesses idempotency and release, and lazy batched check-attr on openAgreed.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { agreeFolder, allowTool, freePort, git, REPO_ROOT, track, waitForOutput } from './harness.mjs';

const mod = (/** @type {string} */ rel) => import(pathToFileURL(join(REPO_ROOT, rel)).href);
const { serveUntilEnd } = await mod('src/server/http.mjs');
const { createCallGate, written } = await mod('src/server/calls.mjs');
const { resolveProgram } = await mod('src/core/programs.mjs');
const { runSubprocess, stopSubprocesses } = await mod('src/core/subprocess.mjs');
const { openAgreed } = await mod('src/core/agreed.mjs');

/** @param {string} dir @param {string[]} extra @param {Record<string, string>} [env] */
async function serveProcess(dir, extra, env = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const port = await freePort();
    const srv = track(spawn(process.execPath, [join(REPO_ROOT, 'src', 'cli.mjs'), '-C', dir, 'serve', '--http', String(port), ...extra], {
      stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env },
    }));
    const exit = new Promise((done) => srv.once('exit', (/** @type {number | null} */ code, /** @type {string | null} */ signal) => done({ code, signal })));
    try {
      const { match } = await waitForOutput(srv, /#token=([A-Za-z0-9_-]+)/, { what: 'the line studio: of the server' });
      srv.stdout.resume();
      srv.stderr.resume();
      return { srv, port, token: match[1], exit };
    } catch (err) {
      if (attempt < 2 && /EADDRINUSE|cannot be taken/.test(String(err))) { await exit; continue; }
      throw err;
    }
  }
  throw new Error('serveProcess exhausted retries');
}

/** Kill `server.srv` if still running and await its exit (for `finally` cleanup). */
async function stopProcess(/** @type {any} */ server) {
  if (!server) return;
  if (server.srv.exitCode === null && server.srv.signalCode === null) { server.srv.kill('SIGKILL'); await server.exit; }
}

/** The exit of a server, or `alive` when it still runs `ms` after it was told to end; it is then killed. */
async function exitWithin(/** @type {any} */ server, ms = 10000) {
  const got = await Promise.race([server.exit, new Promise((done) => setTimeout(() => done('alive'), ms).unref())]);
  if (got === 'alive') { server.srv.kill('SIGKILL'); await server.exit; }
  return got;
}

/** Resolves once `file` stands, polled every 20 ms; fails, naming `what`, after 20 s. */
async function fileStands(/** @type {string} */ file, /** @type {string} */ what) {
  const deadline = Date.now() + 20000;
  while (!existsSync(file)) {
    assert.ok(Date.now() < deadline, `${what} within 20 s`);
    await new Promise((done) => setTimeout(done, 20));
  }
}

/** A POST on `path` of `server`, by `agent`; resolves with status, headers and body, or the socket error code. */
function postJson(/** @type {any} */ server, /** @type {http.Agent | false} */ agent, /** @type {string} */ path, /** @type {object} */ payload, /** @type {() => void} */ onSent = () => {}) {
  return new Promise((done) => {
    let notified = false;
    const note = () => { if (!notified) { notified = true; onSent(); } };
    const req = http.request({
      host: '127.0.0.1', port: server.port, method: 'POST', path, agent,
      headers: { Host: `127.0.0.1:${server.port}`, 'Content-Type': 'application/json', Authorization: `Bearer ${server.token}` },
    }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', (err) => done({ status: /** @type {any} */ (err).code ?? String(err), headers: {}, body: '' }));
    });
    req.on('error', (err) => { note(); done({ status: /** @type {any} */ (err).code ?? String(err), headers: {}, body: '' }); });
    req.on('finish', note);
    req.end(JSON.stringify(payload));
  });
}

const toolCall = (/** @type {any} */ server, /** @type {http.Agent | false} */ agent, /** @type {string} */ name, /** @type {object} */ args, /** @type {() => void} */ onSent = () => {}) =>
  postJson(server, agent, '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, onSent);

const killGroup = (/** @type {number} */ pid) => { if (Number.isInteger(pid) && pid > 0) try { process.kill(-pid, 'SIGKILL'); } catch { /* already gone */ } };

/** Script source that writes its PID atomically to `file` and sleeps until killed. @param {string} file */
function pidSleeperSource(file) {
  const tmp = JSON.stringify(`${file}.tmp`);
  const dst = JSON.stringify(file);
  return `import { renameSync, writeFileSync } from 'node:fs';\nwriteFileSync(${tmp}, String(process.pid));\nrenameSync(${tmp}, ${dst});\nsetTimeout(() => {}, 600000);\n`;
}

/** @param {string} work @param {(name: string) => string} pickFolder */
async function checkLazyCheckAttr(work, pickFolder) {
  const dir = pickFolder('lazy-attrs');
  git(dir, 'init', '-q');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  const log = join(work, 'check-attr.log');
  const shim = mkdtempSync(join(work, 'attr-shim-'));
  const realGit = /** @type {string} */ (resolveProgram('git').path);
  writeFileSync(join(shim, 'git'), '#!/bin/sh\ncase " $* " in *" check-attr "*) echo 1 >> "$ATTR_LOG" ;; esac\nexec "$ATTR_REAL_GIT" "$@"\n');
  chmodSync(join(shim, 'git'), 0o755);
  const oldPath = process.env.PATH;
  process.env.PATH = `${shim}${delimiter}${oldPath}`;
  process.env.ATTR_LOG = log;
  process.env.ATTR_REAL_GIT = realGit;
  try {
    const count = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).length : 0);
    const k1 = openAgreed(dir);
    assert.equal(count(), 0, 'openAgreed alone runs zero check-attr calls');
    for (const p of k1.files.keys()) k1.bytes(p);
    assert.equal(count(), 1, 'bytes() across every agreed file batches into one check-attr call');
    const k2 = openAgreed(dir);
    assert.equal(count(), 1, 'second openAgreed alone runs zero check-attr calls');
    k2.differing(['AGENTS.md', 'AGENTS.md', 'untracked.md']);
    assert.equal(count(), 2, 'differing batches tracked, untracked and duplicate paths into one check-attr call');
  } finally {
    process.env.PATH = oldPath;
    delete process.env.ATTR_LOG;
    delete process.env.ATTR_REAL_GIT;
  }
}

/** @param {{ skip: any, pickFolder: (name: string) => string, work: string, NO_SIGTERM: string }} ctx */
export async function endCase1({ skip, pickFolder, work, NO_SIGTERM }) {
  if (process.platform === 'win32') skip(NO_SIGTERM);
  const dir = pickFolder('end-held');
  git(dir, 'init', '-q');
  const shim = mkdtempSync(join(work, 'git-shim-'));
  const hold = join(shim, 'hold');
  const held = join(shim, 'held');
  const realGit = /** @type {string} */ (resolveProgram('git').path);
  writeFileSync(join(shim, 'git'), '#!/bin/sh\nif [ -e "$SHIM_HOLD" ]; then : > "$SHIM_HELD"; while [ -e "$SHIM_HOLD" ]; do sleep 0.02; done; fi\nexec "$SHIM_REAL_GIT" "$@"\n');
  chmodSync(join(shim, 'git'), 0o755);
  const server = await serveProcess(dir, [], { PATH: `${shim}${delimiter}${process.env.PATH}`, SHIM_HOLD: hold, SHIM_HELD: held, SHIM_REAL_GIT: realGit });
  const waiting = 4;
  const agent = new http.Agent({ keepAlive: true, maxSockets: waiting });
  try {
    const warm = await Promise.all(Array.from({ length: waiting }, () => toolCall(server, agent, 'facts', {})));
    assert.deepEqual(warm.map((r) => r.status), Array(waiting).fill(200), JSON.stringify(warm));
    writeFileSync(hold, '');
    const first = toolCall(server, false, 'find', { kind: 'part' });
    await fileStands(held, 'the call ran git');
    let sentCount = 0;
    /** @type {Array<Promise<any>>} */
    let reqs = [];
    const allSent = /** @type {Promise<void>} */ (new Promise((resolveSent) => {
      const bump = () => { if (++sentCount === waiting) resolveSent(); };
      reqs = [
        ...Array.from({ length: waiting - 1 }, () => toolCall(server, agent, 'find', { kind: 'part' }, bump)),
        postJson(server, agent, '/ext-call', { extension: 'none', payload: {} }, bump),
      ];
    }));
    assert.equal(await Promise.race([allSent.then(() => true), new Promise((done) => setTimeout(() => done(false), 10000).unref())]), true, 'all waiting requests flushed within 10 s');
    server.srv.kill('SIGTERM');
    rmSync(hold, { force: true });
    assert.equal((await first).status, 200, 'the call under way when the signal came answers');
    const answers = await Promise.all(reqs);
    assert.deepEqual(answers.map((r) => r.status), Array(waiting).fill(503), 'every waiting /mcp and /ext-call gets 503');
    for (const a of answers) {
      assert.equal(a.body, '', '503 has no body');
      assert.equal(a.headers['cache-control'], 'no-store');
      assert.equal(a.headers['x-content-type-options'], 'nosniff');
    }
    assert.deepEqual(await exitWithin(server), { code: 0, signal: null });
  } finally {
    rmSync(hold, { force: true });
    agent.destroy();
    await stopProcess(server);
  }
}

/** @param {{ skip: any, pickFolder: (name: string) => string, work: string, NO_SIGTERM: string }} ctx */
export async function endCase2({ skip, pickFolder, work, NO_SIGTERM }) {
  if (process.platform === 'win32') skip(NO_SIGTERM);
  const dir = pickFolder('end-run');
  const toolPidFile = join(work, 'end-run.pid');
  const extPidFile = join(work, 'end-ext.pid');
  writeFileSync(join(dir, 'w', 'SKILL.md'), readFileSync(join(dir, 'w', 'SKILL.md'), 'utf8').replace('Script: pick.mjs\n', 'Script: pick.mjs\nEffect: (none)\n'));
  writeFileSync(join(dir, 'w', 'pick.mjs'), pidSleeperSource(toolPidFile));
  agreeFolder(dir);
  const extHtml = join(work, 'end-ext.html');
  const extBackend = join(work, 'end-ext.mjs');
  const extCfg = join(work, 'end-ext.config.json');
  writeFileSync(extHtml, '<!doctype html><script>void 0;</script>');
  writeFileSync(extBackend, pidSleeperSource(extPidFile));
  writeFileSync(extCfg, JSON.stringify({ studio_extensions: [{ id: 'slow', slot: 'thing-drawer', label: 'Slow', file: extHtml, backend: { cmd: [process.execPath, extBackend], timeout_ms: 600000 } }] }));
  let toolPid = 0;
  let extPid = 0;
  let server = null;
  try {
    server = await serveProcess(dir, ['--run', '--allowances', allowTool(dir, 'w#tool-pick'), '--config', extCfg]);
    const call = toolCall(server, false, 'run', { address: 'w#tool-pick', values: ['small'] });
    const extCall = postJson(server, false, '/ext-call', { extension: 'slow', payload: {} });
    await Promise.all([fileStands(toolPidFile, 'the tool started'), fileStands(extPidFile, 'the backend started')]);
    toolPid = Number(readFileSync(toolPidFile, 'utf8'));
    extPid = Number(readFileSync(extPidFile, 'utf8'));
    assert.ok(Number.isInteger(toolPid) && toolPid > 0 && Number.isInteger(extPid) && extPid > 0, `valid pids: ${toolPid}, ${extPid}`);
    server.srv.kill('SIGTERM');
    assert.deepEqual(await exitWithin(server), { code: 0, signal: null }, 'the server ends without waiting for tool or backend');
    const answer = await call;
    assert.equal(answer.status, 200, `the tool call answers: ${JSON.stringify(answer)}`);
    const env = JSON.parse(answer.body).result?.structuredContent;
    assert.equal(env?.refusal, null, answer.body);
    assert.equal(env?.result?.code, null, answer.body);
    const extAnswer = await extCall;
    assert.equal(extAnswer.status, 502, `the stopped backend answers 502: ${JSON.stringify(extAnswer)}`);
    assert.deepEqual(JSON.parse(extAnswer.body), { code: 'R08', reason: 'code SIGKILL' });
    assert.throws(() => process.kill(toolPid, 0), { code: 'ESRCH' }, 'tool process gone');
    assert.throws(() => process.kill(extPid, 0), { code: 'ESRCH' }, 'backend process gone');
  } finally {
    killGroup(toolPid);
    killGroup(extPid);
    await stopProcess(server);
  }
}

/** Pump 1 MiB chunks into `res` across `'drain'` events until the kernel TCP send/recv buffer genuinely stalls. */
function stallResponse(/** @type {import('node:http').ServerResponse} */ res, /** @type {Buffer} */ chunk) {
  return new Promise((done) => {
    let sent = 0;
    /** @type {ReturnType<typeof setTimeout> | null} */
    let quiet = null;
    const clearQuiet = () => { if (quiet !== null) { clearTimeout(quiet); quiet = null; } };
    const settle = (/** @type {boolean} */ stalled) => {
      clearQuiet();
      res.off('drain', pump);
      res.off('close', onClose);
      done(stalled);
    };
    const onClose = () => settle(false);
    const pump = () => {
      clearQuiet();
      while (sent < 128) {
        sent++;
        if (!res.write(chunk)) {
          // Wait for kernel TCP send+recv buffers to stay full with no drain before declaring backpressure.
          quiet = setTimeout(() => settle(true), 150);
          quiet.unref();
          return;
        }
      }
      settle(res.writableNeedDrain);
    };
    res.on('drain', pump);
    res.once('close', onClose);
    pump();
  });
}

export async function endCase3() {
  await assert.rejects(() => serveUntilEnd(http.createServer()), TypeError);
  // Real TCP backpressure: pump 1 MiB chunks across `'drain'` until the kernel loopback buffer actually stalls
  // (buffers vary from ~2 MiB on macOS to 16+ MiB on Windows); only then end and stop, so `written` waits
  // `DRAIN_AFTER_STOP_MS` regardless of OS buffer size or host load.
  const calls = createCallGate();
  const payload = Buffer.alloc(1024 * 1024, 0x61);
  /** @type {Promise<void> | null} */
  let stalledDone = null;
  let sawBackpressure = false;
  const srv = http.createServer((_req, res) => {
    res.writeHead(200);
    stallResponse(res, payload).then((stalled) => {
      res.end();
      sawBackpressure = stalled && !res.writableFinished;
      stalledDone = written(res, calls);
    });
  });
  await /** @type {Promise<void>} */ (new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok())));
  const port = /** @type {import('node:net').AddressInfo} */ (srv.address()).port;
  const sock = net.connect(port, '127.0.0.1');
  sock.pause();
  try {
    await new Promise((ok, bad) => { sock.once('connect', ok); sock.once('error', bad); });
    await new Promise((ok, bad) => sock.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`, (e) => (e ? bad(e) : ok(undefined))));
    const deadline = Date.now() + 15000;
    while (!stalledDone && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
    assert.ok(stalledDone, 'server handler reached stalled TCP state');
    const done = /** @type {Promise<void>} */ (stalledDone);
    assert.equal(sawBackpressure, true, 'response actually hit kernel TCP backpressure');
    const stoppedAt = Date.now();
    calls.stop();
    const ended = await Promise.race([done.then(() => 'drained'), new Promise((r) => setTimeout(() => r('hung'), 5000).unref())]);
    assert.equal(ended, 'drained', 'stalled reader cannot hold written() open past its drain bound');
    assert.ok(Date.now() - stoppedAt >= 800, 'waited for the drain bound before releasing');
  } finally {
    sock.destroy();
    srv.closeAllConnections();
    await /** @type {Promise<void>} */ (new Promise((ok) => srv.close(() => ok())));
  }
}

/** @param {{ pickFolder: (name: string) => string, work: string }} ctx */
export async function endCase4({ pickFolder, work }) {
  if (process.platform !== 'win32') {
    const holdFile = join(work, 'drain-ready');
    // Detached `sleep 2` keeps stdout open past timeoutMs (900 ms) without booting a second Node runtime.
    const script = `const fs=require('fs'),cp=require('child_process');cp.spawn('sleep',['2'],{detached:true,stdio:['ignore',1,'ignore']}).unref();fs.writeFileSync(${JSON.stringify(holdFile)},'1');setTimeout(()=>{},60000);`;
    const running = runSubprocess([process.execPath, '-e', script], { timeoutMs: 900 });
    await fileStands(holdFile, 'drain test child started');
    const rel = stopSubprocesses();
    try {
      assert.equal((await runSubprocess([process.execPath, '-e', 'process.exit(0)'])).error?.code, 'EENDING');
      const res = await running;
      assert.equal(res.timedOut, false, 'stop(end) never flips timedOut when timeoutMs elapses during drain');
      assert.equal(res.overflowed, false);
    } finally { rel(); rel(); }
  } else {
    const rel = stopSubprocesses();
    try { assert.equal((await runSubprocess([process.execPath, '-e', 'process.exit(0)'])).error?.code, 'EENDING'); } finally { rel(); rel(); }
  }
  const after = await runSubprocess([process.execPath, '-e', 'process.stdout.write("ok")']);
  assert.equal(after.started, true);
  assert.equal(after.stdout.toString('utf8'), 'ok');
  if (process.platform !== 'win32') await checkLazyCheckAttr(work, pickFolder);
}
