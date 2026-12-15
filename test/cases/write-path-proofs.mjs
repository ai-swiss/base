#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["idempotent-witness-2pc-writes"]},"title":{"en":"Differential port and isolation proofs (`test/cases/write-path-proofs.mjs`): unified judge, mutation checks, isolation, and lock-death probe.","fr":"Preuves différentielles de port et d'isolation (`test/cases/write-path-proofs.mjs`): juge unifié, mutations, isolation et sonde d'arrêt sur verrou."}}
// C1 Phase 5 (X203, X204, X206, X207, X236, X242): differential port conformance, unified judge + real-disk crash
// replay, Linux dm-flakey script check, mechanical mutation testing, test isolation, and real-OS lock-death probe.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assertTmpdirOutsideGit, createSuite, REPO_ROOT, runNode, systemGitConfigInfo, useHermeticGit } from '../lib/harness.mjs';
import { runDifferentialPorts } from '../consent/diff-ports.mjs';
import { judgeGitDisk, judgePlainDisk, replayPowerCutsOnDisk } from '../consent/judge.mjs';
import { runMutationSample } from '../consent/mutation.mjs';
import { probeLockDeath } from '../consent/lock-death-probe.mjs';

const { test, finish } = createSuite({ summary: 'WRITE PATH PROOFS', source: new URL(import.meta.url), declares: /^await test\(/gm });

useHermeticGit();

await test('X203: seeded differential conformance matches DiskPort and MemFS across responses and trees', () => {
  const res = runDifferentialPorts({ seeds: [1, 7, 42, 99, 2026], stepsPerSeed: 40 });
  assert.equal(res.mismatches.length, 0, `differential port mismatches:\n${res.mismatches.join('\n')}`);
  assert.ok(res.totalOps >= 200);
});

await test('X204: unified judge + real-disk crash replay verifies plain and git bindings on real disk', () => {
  assert.equal(typeof judgePlainDisk, 'function');
  assert.equal(typeof judgeGitDisk, 'function');
  const res = replayPowerCutsOnDisk({ maxStates: 60 });
  assert.ok(res.plainStates > 0, 'must materialize plain crash states on real disk');
  assert.equal(res.plainViolations.length, 0, `plain disk replay violations:\n${res.plainViolations.join('\n')}`);
  assert.ok(res.gitChecked, 'must judge real git repository with fsck --strict and index check');
  assert.equal(res.gitViolations.length, 0, `git disk judge violations:\n${res.gitViolations.join('\n')}`);
});

await test('X206: privileged Linux dm-flakey power-cut script exists, checks kernel modules, and covers both bindings', () => {
  const scriptPath = join(REPO_ROOT, 'scripts', 'powercut-linux-dmflakey.sh');
  assert.equal(existsSync(scriptPath), true, 'scripts/powercut-linux-dmflakey.sh must exist');
  const txt = readFileSync(scriptPath, 'utf8');
  assert.ok(txt.includes('dm-flakey') || txt.includes('dm_flakey'));
  assert.ok(txt.includes('ext4'));
  assert.ok(txt.includes('uname -r'), 'must log kernel version');
});

await test('X207: mechanical mutation testing at fs-port call sites kills seeded mutants cleanly', () => {
  const res = runMutationSample();
  assert.ok(res.total >= 4, `expected at least 4 mechanical mutants, got ${res.total}`);
  assert.equal(res.survived, 0, `every sampled critical mutant must be killed: ${JSON.stringify(res.details)}`);
});

await test('X236: test harness fixes TZ/LANG/LC_ALL, rejects tmpdir-in-repo, logs git config, and passes under hostile TZ/locale', () => {
  assert.equal(process.env.TZ, 'UTC', 'harness must fix TZ=UTC');
  assert.ok(process.env.LC_ALL && /UTF-8|C/i.test(process.env.LC_ALL), `harness must fix LC_ALL: ${process.env.LC_ALL}`);
  const needsSrc = readFileSync(join(REPO_ROOT, 'test', 'needs.mjs'), 'utf8');
  assert.equal(/if \(process\.platform === 'win32'\) return;/.test(needsSrc), false, 'silent Windows returns in test/needs.mjs must be declared skips');
  // Every file under test/ (excluding this self-check) must declare explicit skips instead of silent win32 returns,
  // and no file under src/ may carry a test-only file-fetch environment bypass.
  const walkMjs = (/** @type {string} */ dir, /** @type {string[]} */ out = []) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name);
      if (ent.isDirectory()) walkMjs(full, out);
      else if (ent.isFile() && ent.name.endsWith('.mjs')) out.push(full);
    }
    return out;
  };
  const silentWin32 = walkMjs(join(REPO_ROOT, 'test'))
    .filter((f) => !f.endsWith('write-path-proofs.mjs'))
    .filter((f) => /if\s*\(\s*process\.platform\s*===\s*['"]win32['"]\s*\)\s*return\s*;/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(silentWin32, [], 'silent win32 returns in test/ must be declared skips or playable on Windows');
  const fileFetchEnv = walkMjs(join(REPO_ROOT, 'src'))
    .filter((f) => readFileSync(f, 'utf8').includes('BASE_ALLOW_FILE_FETCH'));
  assert.deepEqual(fileFetchEnv, [], 'src/ must never carry BASE_ALLOW_FILE_FETCH');

  // Guard rejects any tmpdir located inside a git repository.
  const fakeRepo = mkdtempSync(join(tmpdir(), 'base-x236-repo-'));
  try {
    mkdirSync(join(fakeRepo, '.git'));
    mkdirSync(join(fakeRepo, 'sub'));
    assert.throws(() => assertTmpdirOutsideGit(join(fakeRepo, 'sub')), /inside a git repository/i);
  } finally {
    rmSync(fakeRepo, { recursive: true, force: true });
  }

  // System git config provenance is inspectable for test logs.
  const gitCfg = systemGitConfigInfo();
  assert.equal(gitCfg.nosystem, true);
  assert.equal(gitCfg.global, '/dev/null');

  // Hostile TZ + locale pass produces identical canonical digests as UTC/C.UTF-8.
  const cli = join(REPO_ROOT, 'src', 'cli.mjs');
  const hut = join(REPO_ROOT, 'examples', 'mountain-hut');
  const utc = JSON.parse(runNode(cli, ['--json', '-C', hut, 'check'], { env: { BASE_CONFIG: '', TZ: 'UTC', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } }).stdout);
  const hostile = JSON.parse(runNode(cli, ['--json', '-C', hut, 'check'], { env: { BASE_CONFIG: '', TZ: 'Asia/Kathmandu', LANG: 'tr_TR.UTF-8', LC_ALL: 'tr_TR.UTF-8' } }).stdout);
  assert.equal(hostile.digest, utc.digest, 'hostile TZ/locale must produce identical state digest');
  assert.equal(hostile.result.tree_hash, utc.result.tree_hash);
});

await test('X242: real-OS lock-drop-on-process-death probe measures O_EXLOCK and socket liveness across abrupt SIGKILLs', async () => {
  const res = await probeLockDeath({ kills: 12, raceProcs: 4 });
  assert.equal(res.platform, process.platform);
  assert.equal(res.nodeVersion, process.version);
  assert.equal(res.oExlockConstantExposed, false, 'fs.constants exposes no O_EXLOCK name in Node');
  assert.equal(res.socketKills, 12);
  assert.equal(res.socketStuckAfterKill, 0, 'zero locks still held after abrupt SIGKILL');
  assert.equal(res.raceWinners, 1, 'N-process race must admit exactly 1 winner');
});

finish();
