#!/usr/bin/env node
// X242: Real-OS lock-drop-on-process-death probe (Candidate 1a: numeric O_EXLOCK flag on macOS open(2); Candidate 1b:
// local Unix domain socket / named pipe liveness witness across abrupt SIGKILLs and N-process race).

import { spawn } from 'node:child_process';
import { constants as C, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { release, tmpdir } from 'node:os';
import { join } from 'node:path';
import { isStartedScript } from '../../scripts/lib/entry.mjs';

/** Probe whether a Unix socket refuses connections (holder dead). @param {string} sockPath */
function isRefused(sockPath) {
  return new Promise((resolve) => {
    const s = net.createConnection({ path: sockPath });
    s.once('connect', () => { s.destroy(); resolve(false); });
    s.once('error', () => { s.destroy(); resolve(true); });
  });
}

/** Run one holder child that listens on `sockPath`, prints READY, then gets SIGKILLed. */
async function oneSocketKill(/** @type {string} */ sockPath) {
  const code = `import net from 'node:net'; const s = net.createServer(); s.listen(${JSON.stringify(sockPath)}, () => { process.stdout.write('READY\\n'); }); setTimeout(() => {}, 10000);`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('holder start timeout')), 5000);
    child.stdout.on('data', (d) => { if (String(d).includes('READY')) { clearTimeout(timer); resolve(undefined); } });
    child.once('error', reject);
  });
  // Alive while process runs.
  const aliveBefore = !(await isRefused(sockPath));
  child.kill('SIGKILL');
  await new Promise((resolve) => child.once('exit', resolve));
  const deadAfter = await isRefused(sockPath);
  return { aliveBefore, deadAfter };
}

/**
 * N-process race to bind the same local socket path: exactly 1 must win. A winner holds the path until every
 * contender has either won or been refused, and only then is told to let go: a hold for a fixed time would let a
 * contender that starts late on a loaded machine bind the path after the first winner left it.
 */
async function socketRace(/** @type {string} */ sockPath, /** @type {number} */ n) {
  const code = `import net from 'node:net'; const s = net.createServer(); s.once('error', () => process.exit(1)); s.listen(${JSON.stringify(sockPath)}, () => { process.stdout.write('WON\\n'); process.stdin.once('end', () => { s.close(); process.exit(0); }); process.stdin.resume(); });`;
  const children = Array.from({ length: n }, () => spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['pipe', 'pipe', 'ignore'] }));
  const exited = children.map((c) => new Promise((resolve) => c.once('exit', resolve)));
  // Each contender decides: it says WON and holds the path, or it is refused and exits.
  const decided = children.map((c, i) => new Promise((resolve) => {
    let out = '';
    c.stdout.on('data', (d) => { out += d; if (out.includes('WON')) resolve(true); });
    exited[i].then(() => resolve(out.includes('WON')));
  }));
  const won = await Promise.all(decided);
  for (const c of children) c.stdin.end();
  await Promise.all(exited);
  return won.filter(Boolean).length;
}

/**
 * Probe OS lock-drop-on-process-death semantics (X242).
 * @param {{ kills?: number, raceProcs?: number }} [opts]
 */
export async function probeLockDeath({ kills = 25, raceProcs = 4 } = {}) {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'base-x242-')));
  const endpoint = (/** @type {string} */ tag) => (process.platform === 'win32' ? `\\\\.\\pipe\\base-x242-${process.pid}-${tag}` : join(work, `${tag}.sock`));
  try {
    let stuck = 0;
    for (let i = 0; i < kills; i++) {
      const sock = endpoint(`k-${i}`);
      const r = await oneSocketKill(sock);
      if (!r.aliveBefore || !r.deadAfter) stuck++;
    }
    const raceWinners = await socketRace(endpoint('race'), raceProcs);
    return {
      platform: process.platform,
      osRelease: release(),
      nodeVersion: process.version,
      oExlockConstantExposed: Object.hasOwn(C, 'O_EXLOCK'),
      socketKills: kills,
      socketStuckAfterKill: stuck,
      raceProcs,
      raceWinners,
      crossMachineNote: 'No local kernel lock or local socket excludes a second machine; synced folders use X222.',
    };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (isStartedScript(import.meta.url)) {
  const kills = Number(process.argv[2] || 1000);
  const res = await probeLockDeath({ kills, raceProcs: 8 });
  console.log(JSON.stringify(res, null, 2));
}
