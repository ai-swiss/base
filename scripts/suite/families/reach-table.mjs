// The table of the family `q` (reach), continued: the codes of the information file and of the tool (stage 2), and
// the codes of stages 3 and 4. Same positions as reach-data.mjs.

import { AT, SKILL, WRONG_PIN, join, mount } from './qdtp-base.mjs';

/**
 * @typedef {import('./qdtp-base.mjs').Change} Change
 * @typedef {import('./reach-data.mjs').Row} Row
 */

/** An edit of the information file. @param {string} find @param {string} replace @returns {Change} */
const prices = (find, replace) => ({ edit: [['prices.md', find, replace]] });
/** An edit of the skill file. @param {string} find @param {string} replace @returns {Change} */
const skill = (find, replace) => ({ edit: [[SKILL, find, replace]] });
/** An edit of the face of `reception`. @param {string} find @param {string} replace @returns {Change} */
const reception = (find, replace) => ({ edit: [['reception/AGENTS.md', find, replace]] });
/** A record in the information file, whose `Record:` value names the target given. @param {string} target */
const record = (target) => AT.infoText(`\n## Stay\nRecord: ${target} ${WRONG_PIN}\n\nNotes.`);
/** Fields under the heading of the rule of `reception`. @param {string} fields */
const receptionField = (fields) => reception('### When a key is lent\n', `### When a key is lent\n${fields}\n`);
/** A rule of `reception`, before its rule. @param {string} title @param {string} fields */
const receptionRule = (title, fields) => AT.receptionRules(`### ${title}\n${fields}\n\nSay it.\n\n`);
/** A rule of the root, after its rule. @param {string} title @param {string} fields */
const rootRule = (title, fields) => AT.ruleText(`\n### ${title}\n${fields}\n\nSay it.`);

/** A decision table of eleven key columns of three test points each: 177,147 combinations (E277). */
const WIDE = (() => {
  const keys = 'ABCDEFGHIJK'.split('');
  const row = (/** @type {string} */ v) => `| ${keys.map(() => v).join(' | ')} | ${v} |`;
  return `## Deposit\nTable: ${keys.join(', ')}\nDecides: Z\n\n| ${keys.join(' | ')} | Z |\n|${keys.map(() => '---|').join('')}---|\n${row('a')}\n${row('b')}\n`;
})();

/** @type {Record<string, Row>} the codes of the table, the tool and the examples file */
export const STAGE2_TABLES = {
  E270: { info: prices('|---|---|---|\n', '') },
  E271: { info: prices('Decides: Deposit', 'Decides: Price') },
  E272: { info: prices('Table: Party, People\n', '') },
  E273: { info: prices('| club | ..9 |', '|  | ..9 |') },
  E274: { info: prices('..9', '..nine') },
  E275: { info: prices('| else | * | ask |\n', '') },
  E276: { info: prices('| else | * | ask |\n', '| else | * | ask |\n| club | 5 | some |\n') },
  E277: { info: prices('## Deposit\nTable: Party, People\nRanges: People\nDecides: Deposit\n\n| Party | People | Deposit |\n|---|---|---|\n'
    + '| club | ..9 | none |\n| club | 10.. | half |\n| else | * | ask |\n', WIDE) },
  E278: { skill: skill('| nights | gives |', '| n | gives |') },
  E279: { skill: AT.toolField('Connector: desk.quote') },
  E280: { skill: { add: { 'reception/booking/examples.md': '- twelve people => booking\n' } } },
  E281: { part: { add: { 'kitchen/examples.md': 'just text\n' } } },
  E282: { skill: skill('| 2 | 64 |\n', '| 2 | 64 |\n| 2 | 65 |\n') },
};

/**
 * A reference placed where each position reads one: a head line `Adopts:`, a scope line of a rule, a link in the
 * text of a way of working, of a part's way of working and of the skill file, a `Record:` value.
 * @param {string} ref the reference as read from the root
 * @param {{ part: string, skill: string, record?: string }} from the same reference from `kitchen` and from the skill
 * @returns {Row}
 */
const reference = (ref, from) => ({
  head: AT.head(`Adopts: ${ref}`), rule: AT.ruleField(`Applies to: ${ref}`), way: AT.wayText(`See [x](${ref}).`),
  part: AT.partText(`See [x](${from.part}).`), skill: AT.skillText(`See [x](${from.skill}).`),
  info: record(from.record ?? ref),
});

/** @type {Record<string, Row>} the codes of stage 3 and 4 */
export const STAGE34 = {
  E209: reference('/prices.md', { part: '/prices.md', skill: '/prices.md', record: '/greet' }),
  E300: reference('../x.md', { part: '../../x.md', skill: '../../../x.md' }),
  E301: { way: { add: { greet: 'a file\n' } }, part: { add: { 'kitchen/order': 'a file\n' } },
    skill: reception('## Rules', '## Ways of working\n\n### Booking\nUse when: a group comes.\n\nCall.\n\n## Rules'),
    info: { add: { tone: 'a file\n' } } },
  E302: reference('nowhere.md', { part: 'nowhere.md', skill: 'nowhere.md', record: 'nowhere' }),
  E305: reference('prices.md#Deposit', { part: '../prices.md#Deposit', skill: '../../prices.md#Deposit', record: 'greet#Bad' }),
  E306: reference('prices.md#deposit[club]', { part: '../prices.md#deposit[club]', skill: '../../prices.md#deposit[club]' }),
  E310: { head: AT.head('Adopts: prices.md'), rule: AT.ruleField('Replaces: greet'), way: AT.wayField('Follows: prices.md'),
    part: AT.partField('Follows: ../reception'), skill: AT.skillField('Follows: ../../prices.md'), info: record('tone') },
  E311: { part: receptionField('Applies to: ../kitchen') },
  E312: { rule: AT.ruleField('Replaces: reception#when-a-key-is-lent'), part: receptionField('Replaces: ..#when-a-guest-writes') },
  E313: { rule: join(AT.ruleField('May be replaced.\nReplaces: .#when-a-guest-leaves'),
    rootRule('When a guest leaves', 'May be replaced.\nReplaces: .#when-a-guest-writes')),
  part: join(receptionField('May be replaced.\nReplaces: .#when-a-key-is-back'),
    receptionRule('When a key is back', 'May be replaced.\nReplaces: .#when-a-key-is-lent')) },
  E314: { rule: join(AT.ruleField('May be replaced.'), rootRule('When a guest writes late', 'Replaces: .#when-a-guest-writes'),
    rootRule('When a guest writes twice', 'Replaces: .#when-a-guest-writes')),
  part: join(receptionField('May be replaced.'), receptionRule('When a key is lost', 'Replaces: .#when-a-key-is-lent'),
    receptionRule('When a key is late', 'Replaces: .#when-a-key-is-lent')) },
  E316: { head: AT.head('Adopts: .'), part: AT.partHead('Adopts: ..') },
  E317: { head: join(AT.head('Adopts: reception#when-a-key-is-lent'), receptionField('Applies to: booking')),
    part: join(AT.partHead('Adopts: ../reception#when-a-key-is-lent'), receptionField('Applies to: booking')) },
  E318: { rule: AT.ruleField('Applies to: .'), part: receptionField('Applies to: .') },
  E320: { head: AT.head(`Mounts: kitchen ${WRONG_PIN}`), part: AT.partHead(`Mounts: nowhere ${WRONG_PIN}`) },
  E321: { head: mount({}, { pin: WRONG_PIN }), part: mount({ add: { 'kitchen/pantry/AGENTS.md': '# Pantry\nBASE: 2.0.\n\n## Ways of working\n\n### Jars\nUse when: a jar opens.\n\nDate it.\n' } },
    { folder: 'kitchen/pantry', holder: 'kitchen/AGENTS.md', anchor: '# Kitchen\n', declare: false, pin: WRONG_PIN }) },
  E322: { part: { edit: [['kitchen/AGENTS.md', '# Kitchen\n', '# Kitchen\nBASE: 2.0.\n']] } },
  E324: { part: mount(AT.partText('See [x](../prices.md).')), skill: mount({}, { folder: 'reception' }) },
  E325: { part: mount({ dots: ['kitchen/.git'] }) },
  E341: { skill: skill('Script: quote.py', 'Script: nowhere.py') },
};
