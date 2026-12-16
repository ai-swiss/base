#!/usr/bin/env node
// The model checker of the layer under consent on its widest scenarios: three concurrent writers (`three`), and two
// finishers live beside a keep (`livetwo`), every interleaving, kills and machine crashes, states stored as digests.
// A full run passes the release budget of test/consent/release.mjs on a loaded machine, so it is an entry of its own.
// Threshold: zero faulty state; a run stopped by a bound is reported as BOUNDED with its state count, and fails.
// Run it with a memory cap, so it stops rather than swap: node --max-old-space-size=6144 test/consent/wide.mjs
//
//   node test/consent/wide.mjs [--max-states <n>] [--log <file>]

import { appendFileSync } from 'node:fs';
import { checkScenario, problemsOf, summaryOf } from './check.mjs';

const args = process.argv.slice(2);
const opt = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const maxStates = Number(opt('--max-states') || Infinity);
const logFile = opt('--log');
const problems = [];
for (const s of ['livetwo', 'three']) {
  const res = checkScenario(s, { maxStates });
  const line = summaryOf(res);
  console.log(line);
  if (logFile) appendFileSync(logFile, `${line}\n`);
  problems.push(...problemsOf(res));
  if (res.truncated) problems.push(`${s}: BOUNDED at ${res.states} states, so it checked a part of the space only (node test/consent/wide.mjs)`);
}
for (const p of problems) console.error(`FAIL  ${p}`);
console.log(`CONSENT MODEL (wide): ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
