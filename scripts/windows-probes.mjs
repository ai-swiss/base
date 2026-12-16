#!/usr/bin/env node
// Standalone verification probe of the Windows platform (shell quoting, named pipes, placing, flush and path limits),
// run on the platform itself.
//
//   node scripts/windows-probes.mjs                 run all live Windows probes on NTFS (Windows only)
//   node scripts/windows-probes.mjs --smb <dir>     also run the 4-scenario placing probes on an SMB share
//   node scripts/windows-probes.mjs --linux-strace  capture Linux strace durability trace for plain and git keep
//   node scripts/windows-probes.mjs --self-check    verify probe definitions and PowerShell quoting vectors on any OS

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { keepAgreed, openAgreed } from '../src/core/agreed.mjs';
import { attestAtTerminal } from '../src/core/attest.mjs';
import { loadConfig } from '../src/core/config.mjs';
import { DiskPort } from '../src/core/fsport.mjs';
import { workingForm } from '../src/core/gitbind.mjs';
import { callText, cmdExeArguments, quoteWord } from '../src/core/next.mjs';
import { programFault, resolveProgram, runProgramSync } from '../src/core/programs.mjs';
import { parseIcaclsUnsafe } from '../src/core/tool-script.mjs';
import { historyCommand } from '../src/ops/why.mjs';
import { startHttpServer } from '../src/server/http.mjs';
import { usePrivateHome } from './lib/private-home.mjs';

usePrivateHome();

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'src', 'cli.mjs');
const HUT = join(ROOT, 'examples', 'mountain-hut');
const PS_VECTORS = ['a,b.md', 'rates,2026@ch.md', '@splat', 'to=ana@example.ch', "o'reilly,co@ch", 'a;b|c&d', '$HOME', 'a`nb', '(x)[y]{z}#1'];

/** Run one probe step and capture structured pass/fail result. */
async function probe(/** @type {string} */ name, /** @type {() => any} */ fn) {
  try {
    const detail = await fn();
    return { name, pass: true, detail: detail ?? null };
  } catch (err) {
    return { name, pass: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Run an OS binary resolved through `programs.mjs` with a bounded timeout. */
function runOs(/** @type {string} */ cmd, /** @type {string[]} */ args, /** @type {Record<string, any>} */ opts = {}) {
  return runProgramSync(cmd, args, { encoding: 'utf8', timeout: 30000, ...opts }, []);
}

/** Run a PowerShell executable (`powershell` 5.1 or `pwsh` 7) with one command string. */
function runPowerShell(/** @type {string} */ exe, /** @type {string} */ cmd) {
  return runOs(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', cmd]);
}

/** Verify PowerShell 5.1 / 7 verbatim argument round-trip for every vector containing `,`, `@`, or metacharacters. */
function probePowerShellQuoting(/** @type {string} */ work) {
  const echo = join(work, 'echo-argv.mjs');
  writeFileSync(echo, 'process.stdout.write(JSON.stringify(process.argv.slice(2)));\n');
  const tested = [];
  /** @type {string[]} */
  const notRun = [];
  for (const exe of ['powershell', 'pwsh']) {
    // A shell the program would not start (absent, or an App Execution Alias) is named, never started.
    const found = resolveProgram(exe);
    if (found.path === null) {
      notRun.push(programFault(exe, found));
      continue;
    }
    const avail = runOs(exe, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'], { timeout: 15000 });
    if (avail.error || avail.status !== 0) continue;
    for (const v of PS_VECTORS) {
      const cmd = `& ${quoteWord(process.execPath, 'powershell')} ${quoteWord(echo, 'powershell')} ${quoteWord(v, 'powershell')}`;
      const r = runPowerShell(exe, cmd);
      assert.equal(r.status, 0, `${exe} failed on ${v}: ${r.stderr}`);
      assert.deepEqual(JSON.parse(r.stdout), [v], `${exe} altered ${v}: got ${r.stdout}`);
    }
    tested.push(`${exe} ${avail.stdout.trim()}`);
  }
  assert.ok(tested.length > 0, `neither powershell.exe nor pwsh.exe is available: ${notRun.join('; ')}`);
  return { shells: tested, notRun, vectors: PS_VECTORS.length };
}

/** Verify live `cmd.exe /d /v:off /s /c` verbatim round-trip for `cmdExeArguments` across spaces, quotes, `^`, `!` and `%VAR%`. */
function probeCmdExeRoundTrip(/** @type {string} */ work) {
  const echo = join(work, 'echo cmd, a&b.mjs');
  writeFileSync(echo, 'process.stdout.write(JSON.stringify(process.argv.slice(2)));\n');
  const vectors = ['a,b.md', 'front desk/AGENTS.md', 'a%PATH%b', 'a&b|c', '13,15:AGENTS.md', 'a^b', '^%PATH%^', 'x=y,z', '!PATH!^!'];
  for (const v of vectors) {
    const r = runOs('cmd.exe', cmdExeArguments([process.execPath, echo, v]), { windowsVerbatimArguments: true });
    assert.equal(r.status, 0, `cmd.exe failed on ${v}: ${r.stderr}`);
    assert.deepEqual(JSON.parse(r.stdout), [v], `cmd.exe altered ${v}: got ${r.stdout}`);
  }
  return { vectors: vectors.length };
}

/** Compare `workingForm` against real `git checkout` on Windows across `core.autocrlf` / `core.eol` settings. */
function probeWorkingFormVsGit(/** @type {string} */ work) {
  const dir = join(work, 'wf-git');
  mkdirSync(dir, { recursive: true });
  assert.equal(runOs('git', ['init', '-q', '-b', 'main', dir]).status, 0);
  writeFileSync(join(dir, '.gitattributes'), '*.txt text\n*.lf text eol=lf\n');
  writeFileSync(join(dir, 'a.txt'), 'line1\nline2\n');
  writeFileSync(join(dir, 'b.lf'), 'line1\nline2\n');
  assert.equal(runOs('git', ['-C', dir, 'add', '.gitattributes', 'a.txt', 'b.lf']).status, 0);
  assert.equal(runOs('git', ['-C', dir, '-c', 'user.name=p', '-c', 'user.email=p@e', 'commit', '-q', '-m', 'init']).status, 0);
  for (const [file, attrs] of /** @type {Array<[string, { text: string, eol: string }]>} */ ([['a.txt', { text: 'set', eol: 'unspecified' }], ['b.lf', { text: 'set', eol: 'lf' }]])) {
    rmSync(join(dir, file));
    assert.equal(runOs('git', ['-C', dir, '-c', 'core.autocrlf=false', 'checkout', '--', file]).status, 0);
    const actual = readFileSync(join(dir, file));
    const expected = workingForm(Buffer.from('line1\nline2\n'), attrs, { autocrlf: 'false', coreEol: null, windows: true });
    assert.ok(actual.equals(expected), `workingForm diverged from git checkout on ${file}`);
  }
  return { checked: ['a.txt', 'b.lf'] };
}

/** Verify the named pipe `\\.\pipe\...` listens, enforces Bearer token, and answers `tools/list`. */
async function probeNamedPipe(/** @type {string} */ work) {
  const dir = join(work, 'pipe-hut');
  cpSync(HUT, dir, { recursive: true });
  const pipePath = `\\\\.\\pipe\\base-c7-probe-${process.pid}`;
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: dir, rootDir: dir });
  let captured = '';
  const origWrite = process.stderr.write.bind(process.stderr);
  /** @type {any} */ (process.stderr).write = (/** @type {any} */ chunk) => { captured += String(chunk); return true; };
  let server;
  try {
    server = await startHttpServer(pipePath, { rootDir: dir, config, catalog, packageDir: ROOT });
  } finally {
    process.stderr.write = origWrite;
  }
  try {
    const m = /#token=([A-Za-z0-9_-]+)/.exec(captured);
    assert.ok(m, `expected token on stderr: ${captured}`);
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const res = await new Promise((resolveReq, rejectReq) => {
      const req = http.request({ socketPath: pipePath, method: 'POST', path: '/mcp', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${m[1]}` } }, (r) => {
        const chunks = /** @type {Buffer[]} */ ([]);
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => resolveReq({ status: r.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
      });
      req.on('error', rejectReq);
      req.end(body);
    });
    assert.equal(/** @type {any} */ (res).status, 200);
    assert.ok(/** @type {any} */ (res).body.result.tools.length > 0);
    return { pipePath, tools: /** @type {any} */ (res).body.result.tools.length };
  } finally {
    await new Promise((done) => server.close(done));
  }
}

/** Verify `why` paste in PowerShell, `icacls` unsafe ancestor detection, and `attest` detached behavior. */
async function probeWhyIcaclsAttest(/** @type {string} */ work) {
  const dir = join(work, 'a56-why');
  cpSync(HUT, dir, { recursive: true });
  runOs('git', ['init', '-q', '-b', 'main'], { cwd: dir, timeout: 15000 });
  runOs('git', ['config', 'user.name', 'C7 Probe'], { cwd: dir, timeout: 15000 });
  runOs('git', ['config', 'user.email', 'c7@base.invalid'], { cwd: dir, timeout: 15000 });
  runOs('git', ['add', '-A'], { cwd: dir, timeout: 15000 });
  runOs('git', ['commit', '-q', '-m', 'init'], { cwd: dir, timeout: 15000 });
  const hist = historyCommand(1, 5, 'AGENTS.md', 'powershell');
  const psWhy = runPowerShell('powershell', `Set-Location ${quoteWord(dir, 'powershell')}; ${hist}`);
  assert.equal(psWhy.status, 0, `PowerShell why command failed: ${psWhy.stderr}`);

  const aclDir = join(work, 'a56-world');
  mkdirSync(aclDir, { recursive: true });
  runOs('icacls', [aclDir, '/grant', '*S-1-1-0:(OI)(CI)M'], { timeout: 15000 });
  const ic = runOs('icacls', [aclDir], { timeout: 15000 });
  assert.equal(parseIcaclsUnsafe(ic.stdout, aclDir, process.env.USERNAME || null), true, `icacls must flag Everyone:(M): ${ic.stdout}`);

  const noTerm = await attestAtTerminal({ tool: 'w#tool-sign', effect: null, script: null, code: '1 file', digest: 'sha256:0' }, 'r3:0', 1);
  assert.ok(['no terminal', 'no'].includes(noTerm));
  return { history: hist, icaclsFlagged: true, attestResult: noTerm };
}

/** Verify four isolated placing scenarios (open handle, read-only, transient retry, undo) on `targetBase`. */
async function probePlacing(/** @type {string} */ targetBase, /** @type {string} */ label) {
  const baseDir = join(targetBase, `h82-${label}-${process.pid}-${Date.now()}`);
  mkdirSync(baseDir, { recursive: true });
  const freshHut = (/** @type {string} */ name) => {
    const dir = join(baseDir, name);
    cpSync(HUT, dir, { recursive: true });
    const first = JSON.parse(spawnSync(process.execPath, [CLI, '--json', '-C', dir, 'change'], { encoding: 'utf8', timeout: 60000 }).stdout);
    spawnSync(process.execPath, [CLI, '--json', '-C', dir, 'keep', first.result.witness], { encoding: 'utf8', timeout: 60000 });
    return { dir, pol: join(dir, 'policy.md'), oldText: readFileSync(join(dir, 'policy.md'), 'utf8') };
  };
  try {
    // 1. Open handle held by child process (rename limit 0 -> refused/not placed, never blank).
    const s1 = freshHut('s1-open');
    const h1 = spawn(process.execPath, ['-e', `const fs=require('fs');const fd=fs.openSync(${JSON.stringify(s1.pol)},'r+');console.log('HELD');setTimeout(()=>{fs.closeSync(fd);},1200);`], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000 });
    await new Promise((done) => h1.stdout.once('data', done));
    const out1 = keepAgreed(s1.dir, { named: new Map([['policy.md', Buffer.from('# Open\n')]]), witness: `v3:${'a'.repeat(64)}`, base: openAgreed(s1.dir).id, timeLimits: { lock: 1, rename: 0 } });
    await new Promise((done) => h1.once('exit', done));
    const after1 = readFileSync(s1.pol, 'utf8');
    assert.ok(after1 === s1.oldText || after1 === '# Open\n', 's1 open handle must leave old or new text');

    // 2. Read-only attribute on target file.
    const s2 = freshHut('s2-readonly');
    chmodSync(s2.pol, 0o444);
    let out2;
    try {
      out2 = keepAgreed(s2.dir, { named: new Map([['policy.md', Buffer.from('# ReadOnly\n')]]), witness: `v3:${'b'.repeat(64)}`, base: openAgreed(s2.dir).id, timeLimits: { lock: 1, rename: 1 } });
      const after2 = readFileSync(s2.pol, 'utf8');
      assert.ok(after2 === s2.oldText || after2 === '# ReadOnly\n', 's2 read-only must leave old or new text');
    } finally {
      chmodSync(s2.pol, 0o666);
    }

    // 3. Transient lock released after 300 ms -> bounded retry succeeds within 5 s.
    const s3 = freshHut('s3-retry');
    const h3 = spawn(process.execPath, ['-e', `const fs=require('fs');const fd=fs.openSync(${JSON.stringify(s3.pol)},'r+');console.log('HELD');setTimeout(()=>{fs.closeSync(fd);},300);`], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000 });
    await new Promise((done) => h3.stdout.once('data', done));
    const out3 = keepAgreed(s3.dir, { named: new Map([['policy.md', Buffer.from('# Retried\n')]]), witness: `v3:${'c'.repeat(64)}`, base: openAgreed(s3.dir).id, timeLimits: { lock: 2, rename: 5 } });
    await new Promise((done) => h3.once('exit', done));
    assert.equal(readFileSync(s3.pol, 'utf8'), '# Retried\n', 's3 transient retry must place new text');

    // 4. Undo / return after replacing policy.md restores the exact original bytes.
    const s4 = freshHut('s4-undo');
    writeFileSync(s4.pol, '# Draft\n');
    const ch4 = JSON.parse(spawnSync(process.execPath, [CLI, '--json', '-C', s4.dir, 'change'], { encoding: 'utf8', timeout: 60000 }).stdout);
    const u4 = JSON.parse(spawnSync(process.execPath, [CLI, '--json', '-C', s4.dir, 'undo', ch4.result.witness], { encoding: 'utf8', timeout: 60000 }).stdout);
    assert.equal(u4.exit, 0, JSON.stringify(u4));
    assert.equal(readFileSync(s4.pol, 'utf8'), s4.oldText, 's4 undo must restore exact agreed bytes');
    return { label, s1: out1.kind, s2: out2.kind, s3: out3.kind, s4: u4.result.outcome };
  } finally {
    rmSync(baseDir, { recursive: true, force: true });
  }
}

/** Verify Windows FlushFileBuffers O_RDWR, 260-char MAX_PATH refusal, and NTFS junction refusal. */
function probeFlushJunctionMaxPath(/** @type {string} */ work) {
  const dir = join(work, 'x238-win');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'flush.txt'), 'bytes\n');
  const port = new DiskPort(dir);
  assert.equal(port.fsync('flush.txt'), 'ok', 'FlushFileBuffers on O_RDWR handle must succeed');

  const outside = join(work, 'x238-outside');
  mkdirSync(outside, { recursive: true });
  const junc = join(dir, 'junc');
  const mk = runOs('cmd', ['/c', 'mklink', '/J', junc, outside], { timeout: 15000 });
  assert.equal(mk.status, 0, `mklink /J failed: ${mk.stderr}`);
  assert.equal(port.unsafePath('junc/a.md'), 'junc', 'NTFS junction must be refused by unsafePath');

  const tooLong = port.pathTooLong('.base', `v3-${'0'.repeat(64)}`, 'p-1234', [`${'x'.repeat(200)}.md`]);
  assert.ok(tooLong !== null, '260-char MAX_PATH violation must be caught pre-write');
  return { fsync: 'ok', junctionRefused: true, maxPathRefused: true };
}

/** Capture Linux `strace` of plain and git `keep` showing fsync and rename ordering. */
function probeLinuxStrace(/** @type {string} */ work, /** @type {string | null} */ outDir) {
  const traceBase = outDir ? (mkdirSync(outDir, { recursive: true }), outDir) : work;
  const runTrace = (/** @type {string} */ name, /** @type {boolean} */ withGit) => {
    const dir = join(work, `strace-${name}`);
    cpSync(HUT, dir, { recursive: true });
    if (withGit) {
      runOs('git', ['init', '-q', dir]);
      runOs('git', ['-C', dir, 'config', 'user.email', 'probe@example.com']);
      runOs('git', ['-C', dir, 'config', 'user.name', 'Probe']);
    }
    const show = JSON.parse(spawnSync(process.execPath, [CLI, '--json', '-C', dir, 'change'], { encoding: 'utf8', timeout: 60000 }).stdout);
    const traceFile = join(traceBase, `keep-${name}.strace`);
    const r = runOs('strace', ['-f', '-e', 'trace=fsync,fdatasync,rename,renameat,renameat2,link,linkat', '-o', traceFile, process.execPath, CLI, '--json', '-C', dir, 'keep', show.result.witness], { timeout: 60000 });
    assert.equal(r.status, 0, `strace ${name} keep failed: ${r.stderr}`);
    const trace = readFileSync(traceFile, 'utf8');
    assert.match(trace, /fsync\(/, `${name} trace must show fsync calls`);
    assert.match(trace, /renameat2?\(|rename\(/, `${name} trace must show rename calls`);
    if (!withGit) assert.match(trace, /linkat\(|link\(/, 'plain trace must show hard-link calls');
    return { traceFile, lines: trace.split('\n').filter(Boolean).length };
  };
  return { plain: runTrace('plain', false), git: runTrace('git', true) };
}

/** Self-check runnable on any OS (verifies probe helpers without requiring Windows/strace). */
function runSelfCheck() {
  for (const v of PS_VECTORS) {
    const q = quoteWord(v, 'powershell');
    assert.ok(q.startsWith("'") && q.endsWith("'"), `vector ${v} must be quoted`);
  }
  assert.equal(quoteWord('--%', 'powershell'), "'--%'");
  assert.equal(quoteWord('a"&whoami&"b', 'cmd'), '"a""&whoami&""b"');
  assert.equal(quoteWord('a%PATH%b', 'cmd'), '"a"^%"PATH"^%"b"');
  assert.equal(callText(['change', '--put', 'a,b@c.md'], 'powershell'), "base change --put 'a,b@c.md'");
  assert.equal(historyCommand(1, 5, 'AGENTS.md', 'powershell'), "git log -L '1,5:AGENTS.md'");
  return { selfCheck: 'ok', vectors: PS_VECTORS.length };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-check')) {
    console.log(JSON.stringify(runSelfCheck()));
    return;
  }
  const outIdx = args.indexOf('--out');
  const outDir = outIdx !== -1 && args[outIdx + 1] ? args[outIdx + 1] : null;
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-c7-probes-')));
  const results = [];
  try {
    if (args.includes('--linux-strace')) {
      results.push(await probe('linux-strace', () => probeLinuxStrace(work, outDir)));
    } else if (process.platform !== 'win32') {
      throw new Error('live Windows probes must run on win32 (use --self-check on macOS/Linux or --linux-strace on Linux)');
    } else {
      results.push(await probe('powershell-quoting', () => probePowerShellQuoting(work)));
      results.push(await probe('cmd-quoting', () => probeCmdExeRoundTrip(work)));
      results.push(await probe('working-form-vs-git', () => probeWorkingFormVsGit(work)));
      results.push(await probe('windows-why-icacls-attest', () => probeWhyIcaclsAttest(work)));
      results.push(await probe('named-pipe', () => probeNamedPipe(work)));
      results.push(await probe('ntfs-placing', () => probePlacing(work, 'ntfs')));
      results.push(await probe('windows-flush-junction-maxpath', () => probeFlushJunctionMaxPath(work)));
      const smbIdx = args.indexOf('--smb');
      if (smbIdx !== -1 && args[smbIdx + 1]) {
        const smbDir = args[smbIdx + 1];
        assert.ok(existsSync(smbDir), `SMB path does not exist: ${smbDir}`);
        results.push(await probe('smb-placing', () => probePlacing(smbDir, 'smb')));
      }
    }
    const ok = results.every((r) => r.pass);
    console.log(JSON.stringify({ platform: process.platform, arch: process.arch, node: process.version, ok, results }, null, 2));
    if (!ok) process.exit(1);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

await main();
