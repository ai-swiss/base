// Family `w`, the places: for each canonical word of `suite/words.tsv`, a state that holds one of its forms where the
// word stands, so that the facts show the canonical word (a `section`, `object`, `field`, `edge`, `meta`, `name` or
// `not-offered` line) whatever language the form is in.

import { createHash } from 'node:crypto';
import { partDigest, rootFace, rule, rulesFace, skillFile, toolSkill, wayFace } from './uewn-common.mjs';

/** @typedef {(form: string) => Record<string, string>} Place */

/** @param {Buffer} bytes */
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** A face with a head field line after `BASE: 2.0.` @param {string} line */
const headLine = (line) => rootFace().replace('2.0.\n', `2.0.\n${line}\n`);

/**
 * A skill folder `booking` with one tool and its script `<name>.sh`; each place names its tool apart, so that no two
 * states of the family are the same.
 * @param {string} title the tool heading's title
 * @param {string} name the name of the script, without `.sh`
 * @param {string} fields the field lines of the tool
 */
const tool = (title, name, fields) => ({ 'booking/SKILL.md': toolSkill('booking', `${title}\n\n${fields}\nGives the price of a stay.\n`), [`booking/${name}.sh`]: 'echo 120\n' });

/**
 * A passage of an information file with a table, given its field lines and its rows.
 * @param {string} fields
 * @param {string} [rows] the rows below the delimiter row; by default two ranges that close the column
 */
const passage = (fields, rows = '| ..9 | 0 |\n| 10.. | 50 |\n') => ({ 'prices.md': `# Prices\n\n## Deposit\n\n${fields}\n| guests | deposit |\n|---|---|\n${rows}` });

const PACKAGE = '# Pantry\nBASE: 2.0.\n\n## Rules\n\n### Label the jars\n\nWrite the date on each jar.\n';
const BOOKING = { 'booking/SKILL.md': skillFile('booking', '\nTake the booking.\n') };

/** The place of each canonical word: the state built around one of its forms, written with its colon if it has one. */
export const PLACES = new Map(/** @type {Array<[string, Place]>} */ ([
  ['Rules', (f) => ({ 'AGENTS.md': rootFace(`\n## ${f}\n${rule('Greet')}`) })],
  ['Ways of working', (f) => ({ 'AGENTS.md': rootFace(`\n## ${f}\n\n### Booking\n\nAsk for the dates first.\n`) })],
  ['Tool', (f) => tool(`${f}: estimate`, 'estimate', 'Script: estimate.sh\nEffect: (none)\n')],
  ['Views', (f) => ({ 'AGENTS.md': rootFace().replace('2.0.', `2.0. ${f}: pages-3.`) })],
  ['Adopts', (f) => ({ 'AGENTS.md': headLine(`${f}: desk`), 'desk/AGENTS.md': `# Desk\n\n## Rules\n${rule('Greet')}` })],
  ['Mounts', (f) => ({ 'AGENTS.md': headLine(`${f}: pantry sha256:${partDigest(sha256, { 'AGENTS.md': PACKAGE })}`), 'pantry/AGENTS.md': PACKAGE })],
  ['Ignore', (f) => ({ 'AGENTS.md': headLine(`${f}: build`), 'build/out.md': '# Out\n' })],
  ['Meta', (f) => ({ 'AGENTS.md': headLine(`${f}: owner: the front desk`) })],
  ['Applies to', (f) => ({ ...BOOKING, 'AGENTS.md': rulesFace(rule('Greet', 'Answer within a day.', `${f}: booking\n\n`)) })],
  ['Replaces', (f) => ({ 'AGENTS.md': rulesFace(rule('Old', 'Answer within a week.', 'May be replaced.\n\n'), rule('New', 'Answer within a day.', `${f}: AGENTS.md#old\n\n`)) })],
  ['May be replaced.', (f) => ({ 'AGENTS.md': rulesFace(rule('Greet', 'Answer within a day.', `${f}\n\n`)) })],
  ['Due', (f) => ({ 'AGENTS.md': rulesFace(rule('Greet', 'Answer within a day.', `${f}: 2027-01-31 review the delay\n\n`)) })],
  ['Use when', (f) => ({ 'AGENTS.md': wayFace('Booking', `${f}: a guest asks for a room\n\n`) })],
  ['(followed only)', (f) => ({ 'AGENTS.md': wayFace('Booking', `Use when: ${f}\n\n`) })],
  ['Follows', (f) => ({ ...BOOKING, 'AGENTS.md': wayFace('Group booking', `${f}: booking\n\n`) })],
  ['Names', (f) => ({ 'AGENTS.md': wayFace('Booking', `${f}: room request\n\n`) })],
  ['Table', (f) => passage(`${f}: guests\n`)],
  ['Ranges', (f) => passage(`Table: guests\n${f}: guests\nDecides: deposit\n`)],
  ['Decides', (f) => passage(`Table: guests\n${f}: deposit\n`, '| 10 | 50 |\n| else | 0 |\n')],
  ['Record', (f) => ({ ...BOOKING, 'records.md': `# Records\n\n## First stay\n\n${f}: booking sha256:${'0'.repeat(64)}\n\nThe first stay was booked.\n` })],
  ['Script', (f) => tool('Tool: price', 'price', `${f}: price.sh\nEffect: (none)\n`)],
  ['Connector', (f) => ({ 'booking/SKILL.md': toolSkill('booking', `Tool: mail\n\n${f}: mail\nEffect: (none)\n\nSends the quote.\n`) })],
  ['Input', (f) => tool('Tool: count', 'count', `Script: count.sh\n${f}: guests, whole number\nEffect: (none)\n`)],
  ['Effect', (f) => tool('Tool: rates', 'rates', `Script: rates.sh\n${f}: (none)\n`)],
]));
