#!/usr/bin/env node
// One keep of the crash tests, as a process of its own: it agrees `a.md` (new bytes), removes `b.md` and creates
// `c/d.md` in the folder given, and, with `outside`, gives new bytes to `e.md`, which the disk holds and K does not (a
// file that binds nothing: the print compared with the disk's bytes there). With a call number k, it kills itself with
// SIGKILL just before the k-th call of the port (a call of the file system, or of git). Prints the outcome and the number of calls made. Before the kill it
// writes `killed before call <k>` on its standard error, the one sign of the kill on Windows, where a process that
// kills itself ends with exit code 1 and no signal (TerminateProcess runs no handler there either).
//
//   node test/consent/crashrun.mjs <folder> [k] [outside]

import { writeSync } from 'node:fs';

import { keepAgreed, openAgreed } from '../../src/core/agreed.mjs';
import { WITNESS_DIGITS } from '../../src/core/witness.mjs';

const [, , dir, kArg, variant] = process.argv;
const k = Number(kArg || 0);
const outside = variant === 'outside';
/** @type {Map<string, Buffer | null>} */
const PROPOSAL = new Map([['a.md', Buffer.from('A1\n')], ['b.md', null], ['c/d.md', Buffer.from('C1\n')]]);
if (outside) PROPOSAL.set('e.md', Buffer.from('E1\n'));
const exempt = outside ? new Map([['e.md', { bytes: Buffer.from('E0\n'), hand: false }]]) : null;
const base = openAgreed(dir).id ?? 'none';
let calls = 0;
const out = keepAgreed(dir, {
  named: PROPOSAL,
  witness: `v3:${'2'.repeat(WITNESS_DIGITS)}`,
  base,
  exempt,
  timeLimits: { lock: 1, rename: 1 },
  onCall: (n) => {
    calls = n;
    if (n !== k) return;
    writeSync(2, `killed before call ${k}\n`);
    process.kill(process.pid, 'SIGKILL');
  },
});
console.log(JSON.stringify({ out, calls }));
