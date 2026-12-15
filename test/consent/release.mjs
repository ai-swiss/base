#!/usr/bin/env node
// The model checker of the layer under consent as a test of the release gate (addendum of 3 December, item 2): every
// scenario in full, with process kills, with kills in the single-writer scenarios, with two finishers after a keep
// killed at each of its steps, and with power cuts under the ordered and the weak models. It fails on any violation,
// on any stuck state the design does not accept, and on any enumeration of power-cut states that was capped (a capped
// run checks a sample only, and says so). A run takes about an hour on a developer's machine.
//
//   node test/consent/release.mjs [--log <file>]

import { writeFileSync } from 'node:fs';
import { checkScenario, problemsOf, summaryOf } from './check.mjs';

const args = process.argv.slice(2);
const logFile = args.includes('--log') ? args[args.indexOf('--log') + 1] : null;
const runs = [];
for (const s of ['conflict', 'disjoint', 'hand', 'newfile', 'removal', 'single', 'nested', 'undohand', 'livefix', 'livefixhand', 'handfd', 'nolinks', 'removalnew', 'nleft', 'toolret', 'toolrethand']) runs.push([s, {}]);
for (const s of ['single', 'nested', 'hand', 'newfile', 'removal', 'undohand', 'removalnew', 'nleft', 'toolret', 'toolrethand']) runs.push([s, { killAll: true }]);
for (const m of ['ordered', 'weak']) for (const s of ['single', 'hand', 'newfile', 'removal', 'removalnew', 'toolret', 'toolrethand']) runs.push([s, { power: m }]);
// A path a fault holds (CP10 decision 3 C, and step 6 of the placing routine): a rename another program blocks, a
// link onto the path that fails once, or until its cause is gone, with a save meanwhile and with a finisher that runs
// while the links still fail.
const held = ['blocked', 'blockedhand', 'linkfail', 'linkfail2', 'linkfailhand', 'linkfailnew'];
for (const s of [...held, 'linkfail2fix', 'linkfailhandfix']) runs.push([s, {}]);
for (const s of held) runs.push([s, { killAll: true }]);
for (const m of ['ordered', 'weak']) for (const s of held) runs.push([s, { power: m }]);
// A later keep while a path stays held; the reason a refused link or rename names; a rename of the store refused (an
// object, the copy of the manifest, the intent, an entry of the undone store); a case-only rename on a volume where both
// spellings open one entry; `undo --drop` beside a keep that moves the same bytes, that appends to the day it rewrites,
// and beside a finish.
const more = ['blockedthen', 'linkfailthen', 'linkfailspace', 'linkbusy', 'objfail', 'manifestfail', 'pendfail', 'uwfail', 'respell', 'purge', 'purgetoday', 'purgefix'];
for (const s of more) runs.push([s, {}]);
for (const s of ['linkfailspace', 'objfail', 'manifestfail', 'pendfail', 'uwfail', 'respell']) runs.push([s, { killAll: true }]);
for (const m of ['ordered', 'weak']) for (const s of ['linkfailspace', 'respell', 'purge', 'purgetoday']) runs.push([s, { power: m }]);
// An undo writes no intent file, and under the weak model a save the person renamed over the path may persist before
// the undo's own move: undo is checked under the ordered model, where the renames of one folder persist in order.
runs.push(['undohand', { power: 'ordered' }]);

const lines = [];
const problems = [];
const t0 = Date.now();
const record = (res) => {
  const line = summaryOf(res);
  lines.push(line);
  console.log(line);
  problems.push(...problemsOf(res));
};
for (const [s, opt] of runs) record(checkScenario(s, opt));
// Two finishers after a keep killed at each of its steps (the verification's three added scenarios include this one).
for (const s of ['twofix1', 'twofix1rm', 'twofixhand']) {
  for (let k = 1; ; k++) {
    const res = checkScenario(s, { prefix: k });
    if (res.done) break;
    record(res);
  }
}
const summary = `CONSENT MODEL (release): ${lines.length} runs, ${problems.length} problems, ${((Date.now() - t0) / 1000).toFixed(0)} s`;
if (logFile) writeFileSync(logFile, `${lines.join('\n')}\n${problems.join('\n')}\n${summary}\n`);
for (const p of problems) console.error(`FAIL  ${p}`);
console.log(summary);
process.exit(problems.length ? 1 : 0);
