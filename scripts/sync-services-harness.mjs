#!/usr/bin/env node
// X223: Runnable protocol for real cloud sync services (Dropbox, iCloud Drive, OneDrive, Google Drive, SharePoint
// synced via OneDrive) and N-process hard-link exclusivity race probe.
//
// Usage:
//   node scripts/sync-services-harness.mjs --race <dir> [procs=8]
//   node scripts/sync-services-harness.mjs --protocol

import { spawn } from 'node:child_process';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isStartedScript } from './lib/entry.mjs';

/**
 * Spawn `procs` concurrent child processes all calling `fs.linkSync(src, target)` onto the same destination name
 * and count how many succeed. A compliant volume MUST admit at most 1 winner (X223).
 * @param {string} dir @param {number} [procs]
 */
export async function hardlinkRace(dir, procs = 6) {
  mkdirSync(dir, { recursive: true });
  const src = join(dir, `race-src-${process.pid}-${Date.now()}`);
  const dst = join(dir, `race-dst-${process.pid}-${Date.now()}`);
  writeFileSync(src, 'race-payload\n');
  const code = `import { linkSync } from 'node:fs'; try { linkSync(${JSON.stringify(src)}, ${JSON.stringify(dst)}); process.stdout.write('WIN\\n'); } catch (e) { process.stdout.write('LOSE:' + e.code + '\\n'); }`;
  const runOne = () => new Promise((resolve) => {
    const c = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    c.once('exit', () => resolve(out.trim()));
  });
  try {
    const outcomes = await Promise.all(Array.from({ length: procs }, runOne));
    const winners = outcomes.filter((o) => o === 'WIN').length;
    return { dir, procs, winners, outcomes };
  } finally {
    try { unlinkSync(src); } catch { /* ignore */ }
    try { unlinkSync(dst); } catch { /* ignore */ }
  }
}

const SYNC_SERVICES_PROTOCOL = {
  services: ['Dropbox', 'iCloud Drive', 'OneDrive', 'Google Drive', 'SharePoint (via OneDrive, 2 accounts)'],
  scenes: [
    'offline-keep-both-sides-then-reconnect',
    'keep-during-active-sync',
    'case-only-rename-across-synced-copies',
    'nfd-nfc-decomposed-filename',
    'icloud-evicted-stub-read-and-hydration',
    'n-process-hardlink-exclusivity-race',
  ],
};

if (isStartedScript(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--race' && args[1]) {
    const res = await hardlinkRace(args[1], Number(args[2] || 8));
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.winners === 1 ? 0 : 1);
  } else {
    console.log(JSON.stringify(SYNC_SERVICES_PROTOCOL, null, 2));
  }
}
