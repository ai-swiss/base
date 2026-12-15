#!/usr/bin/env node
// Runs one script of the repository with its home, configuration and cache folders on a sentinel (homeGuard of
// scripts/lib/private-home.mjs), as if they were the person's, and fails when the script wrote there:
//
//   node test/home-guard.mjs <script> [<argument>...]      e.g. node test/home-guard.mjs test/verify-docs.mjs
//
// The script's output passes through. Exit: the script's own code when it wrote nothing into the sentinel; 1 with the
// paths it wrote, on standard error, when it did; 2 when no script is given or it could not be started.

import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

import { homeGuard } from '../scripts/lib/private-home.mjs';

// The longest script it runs here, the documentation check or the need checks, ends well within an hour.
const TIME_LIMIT_MS = 3600000;

const [script, ...args] = process.argv.slice(2);
if (!script) {
  console.error('Usage: node test/home-guard.mjs <script> [<argument>...]');
  process.exit(2);
}
const shown = `node ${[script, ...args].join(' ')}`;
const guard = homeGuard();
const r = spawnSync(process.execPath, [resolve(script), ...args], { env: guard.env, stdio: 'inherit', timeout: TIME_LIMIT_MS, killSignal: 'SIGTERM' });
try {
  guard.check(shown);
} catch (err) {
  console.error(`test/home-guard.mjs: ${/** @type {Error} */ (err).message}`);
  process.exit(1);
}
if (r.error) {
  console.error(`test/home-guard.mjs: ${shown} ${r.error.message}`);
  process.exit(2);
}
console.log(`test/home-guard.mjs: ${shown} wrote nothing into the home, configuration or cache folders (exit ${r.status ?? r.signal})`);
process.exit(r.status ?? 1);
