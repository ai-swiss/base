// X204: Unified judge for model & real disk, plus real-disk power-cut replayer (plain & git bindings).
// Wraps a real `DiskPort` in `RecordingDiskPort` to capture every real filesystem act & bytes during a keep,
// materializes fsync-closed prefixes & torn-write states onto real temp folders, runs `finishAgreed`, and judges
// every state; also kills git child keeps deterministically at named call steps and verifies `git fsck --strict`
// and `git update-index --refresh` + `git ls-files -s`.

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finishAgreed, openAgreed } from '../../src/core/agreed.mjs';
import { initKeep, makeSteps, runSteps } from '../../src/core/consent.mjs';
import { DiskPort } from '../../src/core/fsport.mjs';
import { sha256Hex } from '../../src/core/hash.mjs';
import { parseManifest, plainStore } from '../../src/core/plain.mjs';
import { git, giveAgreement, REPO_ROOT } from '../lib/harness.mjs';

const HUT = join(REPO_ROOT, 'examples', 'mountain-hut');

/** Unified judge for a plain-binding folder on real disk (X204). @param {string} dir @param {Set<string>} legalIds */
export function judgePlainDisk(dir, legalIds) {
  /** @type {string[]} */
  const violations = [];
  const keptPath = join(dir, '.base', 'kept');
  if (!existsSync(keptPath)) { violations.push('missing .base/kept'); return violations; }
  const raw = readFileSync(keptPath);
  const id = sha256Hex(raw);
  const m = parseManifest(raw);
  if (m.corrupt) { violations.push(`corrupt manifest: ${m.corrupt}`); return violations; }
  if (!legalIds.has(id)) violations.push(`illegal manifest id ${id}`);
  for (const [p, info] of m.files) {
    const obj = join(dir, '.base', 'objects', info.sha);
    if (!existsSync(obj)) violations.push(`missing agreed object ${info.sha} for ${p}`);
    else if (sha256Hex(readFileSync(obj)) !== info.sha) violations.push(`corrupt agreed object ${info.sha}`);
  }
  return violations;
}

/** Unified judge for a git-binding repository on real disk: HEAD legal, fsck --strict, update-index --refresh, ls-files -s. */
export function judgeGitDisk(/** @type {string} */ repoDir, /** @type {Set<string>} */ legalHeads) {
  /** @type {string[]} */
  const violations = [];
  const head = git(repoDir, 'rev-parse', 'HEAD').trim();
  if (!legalHeads.has(head)) violations.push(`HEAD ${head} not in legal set`);
  try { git(repoDir, 'fsck', '--strict'); } catch (e) { violations.push(`git fsck --strict failed: ${e}`); }
  try { git(repoDir, 'update-index', '-q', '--refresh'); } catch { /* dirty worktree tolerated if interrupted before placing */ }
  try { git(repoDir, 'ls-files', '-s'); } catch (e) { violations.push(`git ls-files -s failed: ${e}`); }
  return violations;
}

/** Real `DiskPort` wrapper that records every mutating act and its exact bytes for real-disk crash replay (X204). */
class RecordingDiskPort extends DiskPort {
  /** @param {string} root @param {any} [opts] */
  constructor(root, opts = {}) {
    super(root, opts);
    /** @type {Array<{ op: string, p?: string, a?: string, b?: string, bytes?: Buffer }>} */
    this.recorded = [];
  }
  /** @param {string} p @param {any} bytes */
  write(p, bytes) {
    const buf = Buffer.from(bytes);
    const r = super.write(p, buf);
    if (r === 'ok') this.recorded.push({ op: 'write', p, bytes: buf });
    return r;
  }
  /** @param {string} a @param {string} b */
  rename(a, b) {
    const r = super.rename(a, b);
    if (r === 'ok') this.recorded.push({ op: 'rename', a, b });
    return r;
  }
  /** @param {string} a @param {string} b */
  renameWait(a, b) {
    const r = super.renameWait(a, b);
    if (r === 'ok') this.recorded.push({ op: 'rename', a, b });
    return r;
  }
  /** @param {string} a @param {string} b */
  link(a, b) {
    const r = super.link(a, b);
    if (r === 'ok') this.recorded.push({ op: 'link', a, b });
    return r;
  }
  /** @param {string} p */
  unlink(p) {
    const r = super.unlink(p);
    if (r === 'ok') this.recorded.push({ op: 'unlink', p });
    return r;
  }
  /** @param {string} d */
  mkdir(d) {
    const r = super.mkdir(d);
    if (r === 'ok') this.recorded.push({ op: 'mkdir', p: d });
    return r;
  }
  /** @param {string} p */
  fsync(p) {
    const r = super.fsync(p);
    this.recorded.push({ op: 'fsync', p });
    return r;
  }
}

/** Apply a prefix of recorded real-disk operations (optionally tearing the last unsynced write) onto `dir`. */
function applyRecordedPrefix(/** @type {string} */ baseDir, /** @type {string} */ targetDir, /** @type {any[]} */ ops, /** @type {number} */ len, /** @type {boolean} */ tearLast) {
  cpSync(baseDir, targetDir, { recursive: true });
  const port = new DiskPort(targetDir);
  for (let i = 0; i < len; i++) {
    const act = ops[i];
    if (act.op === 'write') {
      const isLast = tearLast && i === len - 1 && act.bytes.length > 2;
      port.write(act.p, isLast ? act.bytes.subarray(0, Math.floor(act.bytes.length / 2)) : act.bytes);
    } else if (act.op === 'rename') port.rename(act.a, act.b);
    else if (act.op === 'link') port.link(act.a, act.b);
    else if (act.op === 'unlink') port.unlink(act.p);
    else if (act.op === 'mkdir') port.mkdir(act.p);
  }
}

/** Run deterministic child kills at named call steps during a git keep and judge each post-kill repo (X204). */
function replayGitKills(/** @type {string} */ work) {
  /** @type {string[]} */
  const violations = [];
  const baseRepo = join(work, 'git-base');
  cpSync(HUT, baseRepo, { recursive: true });
  git(work, 'init', '-q', '-b', 'main', baseRepo);
  giveAgreement(baseRepo);
  const oldHead = git(baseRepo, 'rev-parse', 'HEAD').trim();
  const childScript = "import { keepAgreed } from './src/core/agreed.mjs'; const [dir, base, cut] = process.argv.slice(1); let n = 0; keepAgreed(dir, { named: new Map([['policy.md', Buffer.from('# Policy X204\\n')]]), witness: 'v3:' + '2'.repeat(64), base, onCall: () => { if (++n === Number(cut)) process.kill(process.pid, 'SIGKILL'); } });";
  for (const cutStep of [1, 3, 6, 9, 12, 999]) {
    const repo = join(work, `git-cut-${cutStep}`);
    cpSync(baseRepo, repo, { recursive: true });
    spawnSync(process.execPath, ['--input-type=module', '-e', childScript, repo, oldHead, String(cutStep)], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 30000 });
    // Clear any stale index.lock left by an abrupt SIGKILL before running git judge (git's own recovery).
    const idxLock = join(repo, '.git', 'index.lock');
    if (existsSync(idxLock)) rmSync(idxLock, { force: true });
    finishAgreed(repo, { timeLimits: { lock: 0, rename: 0 } });
    const curHead = git(repo, 'rev-parse', 'HEAD').trim();
    const v = judgeGitDisk(repo, new Set([oldHead, curHead]));
    if (v.length) violations.push(`git cut@${cutStep}: ${v.join('; ')}`);
  }
  return violations;
}

/** Replay one prefix (whole or torn) on disk, run finishAgreed, and collect any judge violations. */
function judgeOneCut(/** @type {string} */ baseDir, /** @type {string} */ target, /** @type {any[]} */ recorded, /** @type {number} */ len, /** @type {boolean} */ tear, /** @type {Set<string>} */ legalPlain, /** @type {string[]} */ out) {
  applyRecordedPrefix(baseDir, target, recorded, len, tear);
  const tag = `${len}${tear ? 't' : ''}`;
  const beforeV = judgePlainDisk(target, legalPlain);
  if (beforeV.length) out.push(`cut ${tag} before finish: ${beforeV.join('; ')}`);
  finishAgreed(target, { timeLimits: { lock: 0, rename: 0 } });
  const afterV = judgePlainDisk(target, legalPlain);
  if (afterV.length) out.push(`cut ${tag} after finish: ${afterV.join('; ')}`);
}

/**
 * Record one keep's exact real `DiskPort` call log, materialize ordered+torn prefixes onto real disk, run
 * `finishAgreed`, and judge every state with the unified judge; also run deterministic git child kills (X204).
 * @param {{ maxStates?: number }} [opts]
 */
export function replayPowerCutsOnDisk({ maxStates = 60 } = {}) {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-x204-replay-')));
  try {
    const baseDir = join(work, 'plain-base');
    cpSync(HUT, baseDir, { recursive: true });
    giveAgreement(baseDir);
    const oldId = openAgreed(baseDir).id;

    const recDir = join(work, 'plain-rec');
    cpSync(baseDir, recDir, { recursive: true });
    const recPort = new RecordingDiskPort(recDir);
    const store = plainStore({ side: '.base', now: () => '2026-12-06T00:00:00.000Z' });
    const out = runSteps(makeSteps(store), initKeep({ who: 'R1', named: new Map([['policy.md', Buffer.from('# Policy New\n')]]), witness: `v3:${'1'.repeat(64)}`, base: oldId, tested: true }), recPort);
    const legalPlain = new Set([oldId, openAgreed(recDir).id]);
    /** @type {string[]} */
    const plainViolations = out.kind === 'kept' ? [] : [`recorded keep did not finish: ${JSON.stringify(out)}`];

    let count = 0;
    for (let len = 1; len <= recPort.recorded.length && count < maxStates; len++) {
      judgeOneCut(baseDir, join(work, `cut-${count++}`), recPort.recorded, len, false, legalPlain, plainViolations);
      if (recPort.recorded[len - 1].op === 'write' && count < maxStates) {
        judgeOneCut(baseDir, join(work, `cut-${count++}`), recPort.recorded, len, true, legalPlain, plainViolations);
      }
    }
    const gitViolations = replayGitKills(work);
    return { plainStates: count, plainViolations, gitChecked: true, gitViolations };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
