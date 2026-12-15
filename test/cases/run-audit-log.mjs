#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["structured-capability-effects","executable-script-tools"]},"title":{"en":"Trace-before-act audit, local execution log, and monotonic waits (`test/cases/run-audit-log.mjs`): `started` flushed before act, hash-chained `run-log.jsonl`, monotonic lock waits, and progress notifications.","fr":"Trace avant l'acte, journal local d'exécution et attentes monotones (`test/cases/run-audit-log.mjs`): ligne `started` vidée avant l'acte, `run-log.jsonl` chaîné, verrous monotones et notifications de progression."}}
// C4 Batch 3: X232 (trace-before-act), X330 (local execution log of run calls), X123 (waiting state, progress & monotonic clock).

import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';

import { agreeFolder, allowTool, childHandlesPosixSignal, createSuite, DIR_CHMOD_NOT_ENFORCED, dirModeBlocksWrites, POSIX_SIGNAL_NOT_DELIVERED, REPO_ROOT, runNode, useHermeticGit } from '../lib/harness.mjs';
import { captureStderr } from '../lib/in-process.mjs';
import { loadConfig, userConfigDir } from '../../src/core/config.mjs';
import { DiskPort } from '../../src/core/fsport.mjs';
import { auditLockRefusal, busyRefusal, releaseLock, takeLock, waitWhileStands } from '../../src/core/lock.mjs';
import { appendRunOutcome, appendRunStarted, eraseRunLog, inspectRunLog } from '../../src/core/run-log.mjs';
import { readServeAllowances } from '../../src/server/allowances.mjs';
import { openAudit, readAuditRecord } from '../../src/server/audit.mjs';
import { createMcpCore } from '../../src/server/core.mjs';

useHermeticGit();
const { test, skip, finish } = createSuite({ summary: 'RUN AUDIT LOG', source: new URL(import.meta.url), declares: /^await test\(/gm, allowedSkips: [DIR_CHMOD_NOT_ENFORCED, POSIX_SIGNAL_NOT_DELIVERED] });

const CLI = join(REPO_ROOT, 'src', 'cli.mjs');
const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'base-c4-batch3-')));
process.env.XDG_CONFIG_HOME = join(work, 'xdg');
process.env.APPDATA = join(work, 'xdg');

function makeToolFolder(/** @type {string} */ name, /** @type {{ level?: string, scriptBody: string }} */ { level = 'local', scriptBody }) {
  const root = join(work, name);
  mkdirSync(join(root, 'kit'), { recursive: true });
  writeFileSync(join(root, 'AGENTS.md'), '# Kit\nBASE: 2.0.\n');
  let eff = 'notes.write (local): writes a note';
  // An external effect carries no words in brackets (format 3.4, Effect:).
  if (level === 'external') eff = 'notes.send: sends a note';
  else if (level === 'read') eff = 'notes.read (read): reads a note';
  writeFileSync(join(root, 'kit', 'SKILL.md'), `---\nname: kit\ndescription: "Tool."\n---\n# kit\n\n## Tool: act\nScript: act.mjs\nEffect: ${eff}\nInput: val, text\n`);
  writeFileSync(join(root, 'kit', 'act.mjs'), scriptBody);
  agreeFolder(root);
  return root;
}

// --- X232: trace-before-act ---

await test('X232: a started audit line is flushed BEFORE a writing/running tool acts, and an outcome line follows', async () => {
  const auditFile = join(work, 'x232-audit.jsonl');
  const root = makeToolFolder('x232-run', {
    level: 'local',
    scriptBody: `import { readFileSync } from "node:fs";
const lines = readFileSync(${JSON.stringify(auditFile)}, "utf8").split("\\n").filter(Boolean).map((l) => JSON.parse(l));
process.stdout.write(JSON.stringify(lines.map((r) => [r.event, r.tool ?? null])) + "\\n");
`,
  });
  const allowFile = join(work, 'x232-allow.jsonl');
  writeFileSync(allowFile, '');
  allowTool(root, 'kit#tool-act', allowFile);

  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: root });
  const audit = openAudit({ file: auditFile, standDir: work, configDir: userConfigDir(), lockTimeLimit: 5, words: false });
  const core = createMcpCore({
    rootDir: root, folders: null, config, catalog, allowWrite: true, allowRun: true, audit,
    allowances: readServeAllowances(allowFile, work, [realpathSync.native(root)]),
  });
  await core.started();

  const res = await core.handleJsonRpc(JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run', arguments: { address: 'kit#tool-act', values: ['val=hi'] } },
  }));
  const env = res.response.result.structuredContent;
  assert.equal(env.refusal, null, JSON.stringify(env));
  const seenWhileRunning = JSON.parse(env.result.output);
  assert.ok(seenWhileRunning.some((/** @type {[string, string]} */ [ev, tool]) => ev === 'started' && tool === 'run'), `started line missing during tool run: ${JSON.stringify(seenWhileRunning)}`);

  const all = readAuditRecord(readFileSync(auditFile, 'utf8'));
  const events = all.filter((e) => 'record' in e).map((e) => e.record.event);
  assert.ok(events.includes('started') && events.includes('call'), `expected both started and call lines: ${JSON.stringify(events)}`);
});

await test('X232: if appending the started audit line fails, the writing/running tool is refused and NEVER runs', async () => {
  const marker = join(work, 'x232-fail-marker.txt');
  const root = makeToolFolder('x232-fail', {
    level: 'local',
    scriptBody: `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(marker)}, "RAN"); process.stdout.write("ran\\n");\n`,
  });
  const allowFile = join(work, 'x232-fail-allow.jsonl');
  writeFileSync(allowFile, '');
  allowTool(root, 'kit#tool-act', allowFile);

  const roDir = join(work, 'x232-ro');
  mkdirSync(roDir, { recursive: true });
  const badAuditFile = join(roDir, 'audit.jsonl');
  chmodSync(roDir, 0o500);
  if (!dirModeBlocksWrites(roDir)) {
    chmodSync(roDir, 0o700);
    skip(DIR_CHMOD_NOT_ENFORCED);
  }
  try {
    const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: root });
    const audit = openAudit({ file: badAuditFile, standDir: work, configDir: userConfigDir(), lockTimeLimit: 1, words: false });
    const core = createMcpCore({
      rootDir: root, folders: null, config, catalog, allowWrite: true, allowRun: true, audit,
      allowances: readServeAllowances(allowFile, work, [realpathSync.native(root)]),
    });
    const res = await core.handleJsonRpc(JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run', arguments: { address: 'kit#tool-act', values: ['val=hi'] } },
    }));
    const env = res.response.result.structuredContent;
    assert.ok(env.refusal !== null && (env.refusal.code ?? env.refusal[0]) === 'R04', `expected R04 refusal when started audit fails: ${JSON.stringify(env)}`);
    assert.equal(existsSync(marker), false, 'tool must NEVER run when started audit line cannot be flushed');
  } finally {
    chmodSync(roDir, 0o700);
  }
});

await test('X232: a started audit line without outcome is detected as unknown outcome at server start', async () => {
  const auditFile = join(work, 'x232-orphan.jsonl');
  writeFileSync(auditFile, JSON.stringify({ time: '2026-12-06T00:00:00.000Z', event: 'started', call_id: 'orphan-1', tool: 'keep', operation: 'keep', version: '2.0.0', previous: null }) + '\n');
  const root = join(work, 'x232-orphan-hut');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), root, { recursive: true });
  agreeFolder(root);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: root });
  const audit = openAudit({ file: auditFile, standDir: work, configDir: userConfigDir(), lockTimeLimit: 5, words: false });
  const core = createMcpCore({ rootDir: root, folders: null, config, catalog, audit });
  const { text } = await captureStderr(() => core.started());
  assert.match(text, /unknown outcome/i, `expected server start to report unknown outcome on stderr, got: ${text}`);
});

// --- X330: local execution log of run calls ---

/** Verify unknown-outcome reporting, erasure, and docs for X330. */
async function verifyRunLogErasureAndDocs(/** @type {string} */ xdg, /** @type {string} */ root, /** @type {string} */ allowFile, /** @type {string} */ logPath, /** @type {Record<string, string | undefined>} */ env) {
  const configDir = join(xdg, 'base');
  await appendRunStarted(configDir, { call_id: 'crashed-call', door: 'cli', root, tool: 'kit#tool-act', digest: 'sha256:' + '0'.repeat(64), level: 'local', witness: null, allowance: null, values: [] });
  assert.equal(inspectRunLog(configDir).unknownOutcomes.length, 1);

  const r2 = runNode(CLI, ['-C', root, 'run', 'kit#tool-act', 'val=next', '--allowances', allowFile], { cwd: work, env });
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stderr, /unknown outcome/i, `next run must report earlier unknown outcome on stderr: ${r2.stderr}`);

  const erased = await eraseRunLog(configDir);
  assert.ok(erased.removed >= 5, `expected >= 5 removed lines, got ${erased.removed}`);
  const afterErase = readFileSync(logPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(afterErase.length, 1);
  assert.equal(afterErase[0].event, 'erased');
  assert.equal(afterErase[0].removed, erased.removed);
  assert.ok(typeof afterErase[0].time === 'string');

  const trustEn = readFileSync(join(REPO_ROOT, 'docs', 'trust.md'), 'utf8');
  const trustFr = readFileSync(join(REPO_ROOT, 'docs', 'fr', 'confiance-et-donnees.md'), 'utf8');
  assert.ok(trustEn.includes('no log of searches') && trustEn.includes('run-log.jsonl'));
  assert.ok(trustFr.includes('aucun journal des recherches') && trustFr.includes('run-log.jsonl'));
}

await test('X330: CLI run of a local tool logs started+outcome with hashed values; find/at never write to it; check reports log and size; erasure leaves dated count line', { holds: ['C07', 'C08'] }, async () => {
  const xdg = join(work, 'xdg-x330');
  const env = { ...process.env, XDG_CONFIG_HOME: xdg, APPDATA: xdg };
  const root = makeToolFolder('x330-folder', { level: 'local', scriptBody: 'process.stdout.write("ok:" + process.argv[2] + "\\n");\n' });
  const allowFile = join(work, 'x330-allow.jsonl');
  writeFileSync(allowFile, '');
  allowTool(root, 'kit#tool-act', allowFile);
  const logPath = join(xdg, 'base', 'run-log.jsonl');

  assert.equal(runNode(CLI, ['-C', root, '--json', 'find', 'kit'], { cwd: work, env }).status, 0);
  assert.equal(runNode(CLI, ['-C', root, '--json', 'at', '.'], { cwd: work, env }).status, 0);
  assert.equal(existsSync(logPath), false, 'find and at must never write to run-log.jsonl');

  const r = runNode(CLI, ['-C', root, '--json', 'run', 'kit#tool-act', 'val=secret-client-42', '--allowances', allowFile], { cwd: work, env });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(logPath), 'run of local tool must create run-log.jsonl');
  const rawLog = readFileSync(logPath, 'utf8');
  assert.ok(!rawLog.includes('secret-client-42'), 'run-log must hash values by default');
  const entries = rawLog.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(entries.length, 2, `expected started + outcome, got: ${rawLog}`);
  assert.equal(entries[0].event, 'started');
  assert.equal(entries[1].event, 'outcome');
  assert.equal(entries[0].call_id, entries[1].call_id);
  assert.equal(entries[0].tool, 'kit#tool-act');
  assert.ok(/^sha256:[0-9a-f]{64}$/.test(entries[1].previous), 'lines must be hash-chained');

  const chk = runNode(CLI, ['-C', root, '--json', 'check'], { cwd: work, env });
  assert.equal(chk.status, 0, chk.stderr);
  const chkJson = JSON.parse(chk.stdout);
  const logRemark = chkJson.result.remarks.find((/** @type {any} */ row) => (row.kind ?? row[0]) === 'run-log');
  assert.ok(logRemark, `check must name the run log in remarks: ${JSON.stringify(chkJson.result.remarks)}`);
  assert.equal(logRemark.address ?? logRemark[1], logPath);
  assert.match(String(logRemark.argument ?? logRemark[2]), /^\d+ bytes$/);
  await verifyRunLogErasureAndDocs(xdg, root, allowFile, logPath, env);
});

// --- X123: waiting state, progress notifications, monotonic clock ---

await test('X123: held lock immediately reports cause, holder origin, lock_time_limit, and do-not-retry; no output when uncontended; monotonic clock ignores backward wall-clock jump', async () => {
  const dir = join(work, 'x123-lock');
  mkdirSync(dir, { recursive: true });
  const lockFile = join(dir, 'kept.lock');

  // 1. Uncontended lock: zero wait lines emitted.
  const waitLinesClean = [];
  const held0 = await takeLock(lockFile, { timeLimit: 1, onWait: (/** @type {string} */ line) => waitLinesClean.push(line) });
  assert.equal(waitLinesClean.length, 0, 'no wait line when lock is uncontended');
  releaseLock(held0);

  // 2. Lock held on THIS machine: wait line names this machine, pid, start time, limit, and not to start a second call.
  const localHeld = await takeLock(lockFile, { timeLimit: 1, onWait: () => {} });
  /** @type {string[]} */
  const localLines = [];
  /** @type {any[]} */
  const progressEvents = [];
  const origDateNow = Date.now;
  // Step wall clock backward by 1 hour during the wait: monotonic clock must still expire on time!
  let calls = 0;
  Date.now = () => {
    calls++;
    return calls === 1 ? origDateNow() : origDateNow() - 3600_000;
  };
  try {
    await assert.rejects(
      () => waitWhileStands(lockFile, {
        timeLimit: 0,
        shownAs: '.base/kept.lock',
        onWait: (line) => localLines.push(line),
        onProgress: (p) => progressEvents.push(p),
      }),
      (/** @type {any} */ e) => e?.code === 'R05' && e?.refusalCause === 'busy',
    );
  } finally {
    Date.now = origDateNow;
    releaseLock(localHeld);
  }
  assert.equal(localLines.length, 1, `expected 1 immediate wait line, got ${localLines.length}`);
  assert.match(localLines[0], new RegExp(`this machine.*${process.pid}`, 'i'), localLines[0]);
  assert.match(localLines[0], /second call/i, localLines[0]);
  assert.ok(progressEvents.length >= 1, 'progress callback must fire when waiting');

  // 3. Lock held on ANOTHER machine: says "elsewhere" and NEVER prints the remote hostname.
  writeFileSync(lockFile, JSON.stringify({ host: 'secret-remote-host.corp', process: 999, start: '2026-12-06T10:00:00Z', token: 'xyz' }) + '\n');
  /** @type {string[]} */
  const remoteLines = [];
  try {
    await assert.rejects(
      () => waitWhileStands(lockFile, { timeLimit: 0, shownAs: '.base/kept.lock', onWait: (line) => remoteLines.push(line) }),
      (/** @type {any} */ e) => e?.code === 'R05' && e?.refusalCause === 'busy',
    );
  } finally {
    unlinkSync(lockFile);
  }
  assert.equal(remoteLines.length, 1);
  assert.match(remoteLines[0], /elsewhere/i, remoteLines[0]);
  assert.ok(!remoteLines[0].includes('secret-remote-host.corp'), 'remote hostname must not be leaked');
});

await test('X123: server emits MCP notifications/progress when caller supplies progressToken and a keep waits on a lock', async () => {
  const hut = join(work, 'x123-hut');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), hut, { recursive: true });
  agreeFolder(hut);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: hut });
  const core = createMcpCore({ rootDir: hut, folders: null, config: { ...config, lock_time_limit: 1 }, catalog, allowWrite: true });

  const edits = `${JSON.stringify(['write', 'file', 'note.md', '# Note\n\nHello.\n'])}\n`;
  const ch = await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'change', arguments: { edits } } }));
  const witness = ch.response.result.structuredContent.result.witness;
  const lockFile = join(hut, '.base', 'kept.lock');
  writeFileSync(lockFile, JSON.stringify({ host: hostname(), process: process.pid, start: '2026-12-06T10:00:00Z', token: 't' }) + '\n');

  /** @type {any[]} */
  const notifications = [];
  setTimeout(() => { if (existsSync(lockFile)) unlinkSync(lockFile); }, 120);
  const kept = await core.handleJsonRpc(
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'keep', arguments: { witness, edits }, _meta: { progressToken: 'tok-42' } } }),
    { notify: (/** @type {any} */ n) => notifications.push(n) },
  );
  assert.equal(kept.response.result.structuredContent.result.outcome, 'kept', JSON.stringify(kept.response.result.structuredContent));
  assert.ok(notifications.some((n) => n.method === 'notifications/progress' && n.params?.progressToken === 'tok-42'), `expected progress notification, got: ${JSON.stringify(notifications)}`);
});

/** Start a CLI `run` child and send SIGINT as soon as the tool writes `readyMarker`. */
async function runAndSignalWhenReady(/** @type {string} */ root, /** @type {string} */ allowFile, /** @type {string} */ xdgSig, /** @type {string} */ readyMarker) {
  const child = spawn(process.execPath, [CLI, '-C', root, 'run', 'kit#tool-act', 'val=wait', '--allowances', allowFile], {
    cwd: work, env: { ...process.env, XDG_CONFIG_HOME: xdgSig, APPDATA: xdgSig }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolveDone) => {
    const poll = setInterval(() => {
      if (existsSync(readyMarker)) { clearInterval(poll); child.kill('SIGINT'); }
    }, 20);
    child.on('exit', () => { clearInterval(poll); resolveDone(undefined); });
  });
}

await test('M1: run-log verifies SHA-256 chain, rejects forged mid-log erased, returns typed R04 on unreadable file, and logs outcome before SIGINT', async () => {
  const cfgDir = join(work, 'xdg-m1', 'base');
  mkdirSync(cfgDir, { recursive: true });
  const logFile = join(cfgDir, 'run-log.jsonl');
  await appendRunStarted(cfgDir, { call_id: 'c1', door: 'cli', root: work, tool: 'kit#tool-act', digest: 'sha256:' + '0'.repeat(64), level: 'local', witness: null, allowance: null, values: [] });
  await appendRunOutcome(cfgDir, { call_id: 'c1', executed: 'yes', exit: 0, code: 0, wrote_count: 0, refusal: null });
  assert.equal(inspectRunLog(cfgDir).chainBroken, false, 'valid chained run-log must have chainBroken=false');

  const lines = readFileSync(logFile, 'utf8').trim().split('\n');
  const rec2 = JSON.parse(lines[1]);
  rec2.previous = 'sha256:' + 'f'.repeat(64);
  writeFileSync(logFile, `${lines[0]}\n${JSON.stringify(rec2)}\n`);
  assert.equal(inspectRunLog(cfgDir).chainBroken, true, 'tampered previous digest must set chainBroken=true');

  const openRec = JSON.stringify({ time: '2026-12-06T00:00:00Z', event: 'started', call_id: 'open-1', version: '2.0.0', previous: null });
  const forgedErase = JSON.stringify({ time: '2026-12-06T00:00:01Z', event: 'erased', removed: 1, version: '2.0.0', previous: null });
  writeFileSync(logFile, `${openRec}\n${forgedErase}\n`);
  const forged = inspectRunLog(cfgDir);
  assert.equal(forged.chainBroken, true, 'forged mid-log erased must set chainBroken=true');
  assert.equal(forged.unknownOutcomes.length, 1, 'forged mid-log erased must not clear unknownOutcomes');

  if (process.platform !== 'win32') {
    chmodSync(logFile, 0o000);
    try { assert.throws(() => inspectRunLog(cfgDir), (/** @type {any} */ e) => e?.code === 'R04' && e?.refusalCause === 'not read'); } finally { chmodSync(logFile, 0o600); }
  }

  const xdgSig = join(work, 'xdg-m1-sig');
  const readyMarker = join(work, 'm1-sig-ready');
  const sigRoot = makeToolFolder('m1-sigint', { level: 'local', scriptBody: `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(readyMarker)}, "1"); setTimeout(() => {}, 30000);\n` });
  const sigAllow = join(work, 'm1-sig-allow.jsonl');
  writeFileSync(sigAllow, '');
  allowTool(sigRoot, 'kit#tool-act', sigAllow);
  if (!(await childHandlesPosixSignal('SIGINT'))) skip(POSIX_SIGNAL_NOT_DELIVERED);
  await runAndSignalWhenReady(sigRoot, sigAllow, xdgSig, readyMarker);
  const sigState = inspectRunLog(join(xdgSig, 'base'));
  assert.equal(sigState.exists, true, 'SIGINT run must have created run-log.jsonl');
  assert.equal(sigState.unknownOutcomes.length, 0, `SIGINT run must record outcome before signal raise; open=${JSON.stringify(sigState.unknownOutcomes)}`);
  assert.equal(sigState.chainBroken, false);
});

await test('M4: locks never write or leak hostname, fsport.wait uses monotonic clock, and undo/run emit progress notifications', async () => {
  const dir = join(work, 'm4-lock');
  mkdirSync(dir, { recursive: true });
  const lockFile = join(dir, 'kept.lock');
  const held = await takeLock(lockFile, { timeLimit: 1 });
  const written = readFileSync(lockFile, 'utf8');
  releaseLock(held);
  assert.ok(!written.includes(hostname()), `lock file must not contain hostname: ${written}`);
  assert.ok(!JSON.parse(written).host, `lock file must not carry a host key: ${written}`);

  // busyRefusal & auditLockRefusal must strip any remote host key from refusal argument.
  writeFileSync(lockFile, JSON.stringify({ host: 'secret-remote.internal', process: 7, start: '2026-12-06T10:00:00Z' }) + '\n');
  try {
    assert.ok(!busyRefusal(lockFile).argument.includes('secret-remote.internal'));
    assert.ok(!auditLockRefusal(lockFile).argument.includes('secret-remote.internal'));
  } finally {
    unlinkSync(lockFile);
  }

  // fsport.wait uses monotonic clock: a backward wall-clock jump must not extend the wait.
  const port = new DiskPort(dir, { lockTimeLimit: 0 });
  const origNow = Date.now;
  let n = 0;
  Date.now = () => (++n === 1 ? origNow() : origNow() - 3600_000);
  try {
    const L = {};
    assert.equal(port.wait(L), false, 'DiskPort.wait with lockTimeLimit=0 must expire despite backward Date.now()');
  } finally {
    Date.now = origNow;
  }

  // MCP run waiting on kept.lock emits notifications/progress.
  const runRoot = makeToolFolder('m4-run-progress', { level: 'local', scriptBody: 'process.stdout.write("ok\\n");\n' });
  const allowFile = join(work, 'm4-run-allow.jsonl');
  writeFileSync(allowFile, '');
  allowTool(runRoot, 'kit#tool-act', allowFile);
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: runRoot });
  const core = createMcpCore({
    rootDir: runRoot, folders: null, config: { ...config, lock_time_limit: 1 }, catalog, allowWrite: true, allowRun: true,
    allowances: readServeAllowances(allowFile, work, [realpathSync.native(runRoot)]),
  });
  const runLock = join(runRoot, '.base', 'kept.lock');
  writeFileSync(runLock, JSON.stringify({ process: process.pid, start: '2026-12-06T10:00:00Z', token: 'm4' }) + '\n');
  /** @type {any[]} */
  const notes = [];
  setTimeout(() => { if (existsSync(runLock)) unlinkSync(runLock); }, 120);
  const res = await core.handleJsonRpc(
    JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'run', arguments: { address: 'kit#tool-act', values: ['val=ok'] }, _meta: { progressToken: 'run-tok' } } }),
    { notify: (/** @type {any} */ msg) => notes.push(msg) },
  );
  assert.equal(res.response.result.structuredContent.refusal, null, JSON.stringify(res.response.result.structuredContent));
  assert.ok(notes.some((m) => m.method === 'notifications/progress' && m.params?.progressToken === 'run-tok'), `expected run progress notification, got: ${JSON.stringify(notes)}`);
});

await test('M2: started validates before logging (no huge address, resolved folder, exposed address, covers test), CLI BASE_AUDIT writes started+call and check inspects it', async () => {
  const root = makeToolFolder('m2-audit-root', { level: 'local', scriptBody: 'process.stdout.write("ok\\n");\n' });
  const allowFile = join(work, 'm2-allow.jsonl');
  writeFileSync(allowFile, '');
  allowTool(root, 'kit#tool-act', allowFile);
  const auditFile = join(work, 'm2-server-audit.jsonl');
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: work, rootDir: root });
  const audit = openAudit({ file: auditFile, standDir: work, configDir: userConfigDir(), lockTimeLimit: 5, words: false });
  const folders = new Map([['mykit', root]]);
  const core = createMcpCore({
    rootDir: root, folders, config, catalog, allowWrite: false, allowRun: true, exposeTools: true, audit,
    allowances: readServeAllowances(allowFile, work, [realpathSync.native(root)]),
  });
  await core.started();

  // 1. Unoffered keep (allowWrite=false) MUST NOT write a started line.
  await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'keep', arguments: { folder: 'mykit', witness: 'p3:' + '0'.repeat(32) } } }));
  // 2. Oversized address (>4096) on run MUST NOT write a started line.
  await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'run', arguments: { folder: 'mykit', address: 'x'.repeat(5000) } } }));
  // 3. Valid run under --folders writes started with resolved folder='mykit'.
  await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'run', arguments: { folder: 'mykit', address: 'kit#tool-act', values: ['val=ok'] } } }));
  // 4. test writes a started line before acting.
  await core.handleJsonRpc(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'test', arguments: { folder: 'mykit' } } }));

  const recs = readAuditRecord(readFileSync(auditFile, 'utf8')).filter((e) => 'record' in e).map((e) => e.record);
  const startedRecs = recs.filter((r) => r.event === 'started');
  assert.ok(!startedRecs.some((r) => r.tool === 'keep'), `unoffered keep must not log started: ${JSON.stringify(startedRecs)}`);
  assert.ok(!startedRecs.some((r) => typeof r.address === 'string' && r.address.length > 4096), 'oversized address must not enter started log');
  const runStarted = startedRecs.find((r) => r.tool === 'run');
  assert.equal(runStarted?.folder, 'mykit', `started must carry resolved folder: ${JSON.stringify(runStarted)}`);
  assert.ok(startedRecs.some((r) => r.tool === 'test'), `test must emit started line: ${JSON.stringify(startedRecs)}`);

  // 5. CLI BASE_AUDIT writes started + call with matching call_id, and check reports orphan started in BASE_AUDIT.
  const cliAuditFile = join(work, 'm2-cli-audit.jsonl');
  const cliRun = runNode(CLI, ['-C', root, '--json', 'run', 'kit#tool-act', 'val=cli', '--allowances', allowFile], {
    cwd: work,
    env: { ...process.env, BASE_AUDIT: cliAuditFile },
  });
  assert.equal(cliRun.status, 0, cliRun.stderr);
  const cliRecs = readAuditRecord(readFileSync(cliAuditFile, 'utf8')).filter((e) => 'record' in e).map((e) => e.record);
  const cliStart = cliRecs.find((r) => r.event === 'started');
  const cliCall = cliRecs.find((r) => r.event === 'call');
  assert.ok(cliStart && cliCall && cliStart.call_id && cliStart.call_id === cliCall.call_id, `CLI BASE_AUDIT must pair started+call by call_id: ${JSON.stringify(cliRecs)}`);

  // Orphan started line in BASE_AUDIT is surfaced by `base check`.
  const orphanAudit = join(work, 'm2-orphan-cli-audit.jsonl');
  writeFileSync(orphanAudit, JSON.stringify({ time: '2026-12-06T00:00:00Z', event: 'started', call_id: 'cli-orphan', tool: 'keep', operation: 'keep', version: '2.0.0', previous: null }) + '\n');
  const chk = runNode(CLI, ['-C', root, '--json', 'check'], { cwd: work, env: { ...process.env, BASE_AUDIT: orphanAudit } });
  assert.equal(chk.status, 0, chk.stderr);
  const chkJson = JSON.parse(chk.stdout);
  const auditRemark = chkJson.result.remarks.find((/** @type {any} */ row) => (row.kind ?? row[0]) === 'audit');
  assert.ok(auditRemark, `check must inspect BASE_AUDIT and report orphan started: ${JSON.stringify(chkJson.result.remarks)}`);

  // Unreadable BASE_AUDIT (directory or symlink) must surface an explicit `unreadable` remark, never silence.
  const dirAudit = join(work, 'm2-audit-dir');
  mkdirSync(dirAudit, { recursive: true });
  const chkDir = JSON.parse(runNode(CLI, ['-C', root, '--json', 'check'], { cwd: work, env: { ...process.env, BASE_AUDIT: dirAudit } }).stdout);
  const dirRemark = chkDir.result.remarks.find((/** @type {any} */ row) => (row.kind ?? row[0]) === 'audit');
  assert.ok(dirRemark && /unreadable/.test(JSON.stringify(dirRemark)), `directory BASE_AUDIT must report unreadable: ${JSON.stringify(chkDir.result.remarks)}`);
  if (process.platform !== 'win32') {
    const linkAudit = join(work, 'm2-audit-link.jsonl');
    symlinkSync(cliAuditFile, linkAudit);
    const chkLink = JSON.parse(runNode(CLI, ['-C', root, '--json', 'check'], { cwd: work, env: { ...process.env, BASE_AUDIT: linkAudit } }).stdout);
    const linkRemark = chkLink.result.remarks.find((/** @type {any} */ row) => (row.kind ?? row[0]) === 'audit');
    assert.ok(linkRemark && /unreadable/.test(JSON.stringify(linkRemark)), `symlink BASE_AUDIT must report unreadable: ${JSON.stringify(chkLink.result.remarks)}`);
  }
});

await test('BASE_AUDIT: a writing allow appends started and call; a print appends none', () => {
  const root = makeToolFolder('audit-allow', { level: 'local', scriptBody: 'process.stdout.write("ok\\n");\n' });
  const allowFile = join(work, 'audit-allow.jsonl');
  const auditFile = join(work, 'audit-allow-record.jsonl');
  const call = (/** @type {string[]} */ args) => JSON.parse(runNode(CLI, ['-C', root, '--json', 'allow', ...args, '--allowances', allowFile], { cwd: work, env: { ...process.env, BASE_AUDIT: auditFile } }).stdout);
  const linesOf = () => (existsSync(auditFile) ? readAuditRecord(readFileSync(auditFile, 'utf8')).filter((e) => 'record' in e).map((e) => e.record) : []);
  const digest = call(['kit#tool-act']).result.digest;
  assert.deepEqual(linesOf(), [], 'the print of allow appended to the record');
  assert.equal(call(['kit#tool-act', '--expect', digest]).exit, 0);
  const written = linesOf();
  assert.deepEqual(written.map((r) => [r.event, r.tool, r.operation, r.address]), [['started', 'allow', 'allow', 'kit#tool-act'], ['call', 'allow', 'allow', 'kit#tool-act']]);
  assert.equal(written[0].call_id, written[1].call_id);
  assert.equal(written[1].allowance, `kit#tool-act ${digest}`);
  assert.equal(call(['--list']).exit, 0);
  assert.equal(linesOf().length, 2, 'allow --list appended to the record');
  assert.equal(call(['--drop', 'kit#tool-act']).exit, 0);
  const dropped = linesOf().slice(2);
  assert.deepEqual(dropped.map((r) => [r.event, r.address, r.allowance ?? null]), [['started', 'kit#tool-act', null], ['call', 'kit#tool-act', null]]);
});

finish();
