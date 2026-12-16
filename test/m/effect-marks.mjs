// The marks of an `Effect:` line (3.4, The grammar of each value; The level of a tool): `idempotent` and `reversible`
// read alike in either order after the level word, and a mark before `local` stays outside the grammar (E222). Each
// case asserts the level and the marks read, or the code.

import assert from 'node:assert/strict';
import { effectOf } from '../../src/core/m/effect.mjs';
import { programSuite, readState } from '../../src/core/m/program.mjs';

/** @param {string} value */
const read = (value) => {
  const e = effectOf(value, programSuite().effects);
  return e && { level: e.level, marks: e.marks, written: e.written };
};

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['(reversible, idempotent) reads as (idempotent, reversible), and keeps what was written', () => {
    assert.deepEqual(read('erp.booking.hold (reversible, idempotent): holds a room'), { level: 'external', marks: ['idempotent', 'reversible'], written: '(reversible, idempotent)' });
    assert.deepEqual(read('desk.drafts (local, reversible, idempotent): writes'), { level: 'local', marks: ['idempotent', 'reversible'], written: '(local, reversible, idempotent)' });
  }],
  ['a mark before local, a mark twice, a mark between: E222', () => {
    for (const v of ['f.w (idempotent, local): w', 'f.w (reversible, reversible): w', 'f.w (reversible, local, idempotent): w']) assert.equal(read(v), null, v);
  }],
  ['a tool whose marks are reversed raises no finding', () => {
    const skill = '---\nname: booking\ndescription: Books a room.\n---\n# Booking\n\n## Tool: hold\n\nScript: hold.sh\nEffect: erp.booking.hold (reversible, idempotent): holds a room\n\nHolds a room.\n';
    const { facts } = readState(new Map([['AGENTS.md', Buffer.from('# Hut\nBASE: 2.0.\n')], ['booking/SKILL.md', Buffer.from(skill)], ['booking/hold.sh', Buffer.from('echo held\n')]]));
    assert.deepEqual(facts.split('\n').filter((l) => l.startsWith('["finding"')).map((l) => JSON.parse(l)[1]), []);
  }],
];
