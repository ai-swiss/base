// The table of the family `q` (reach): for each error code in force, the change that puts one fault with that code
// at each of six positions of the base folder where the code can stand. A position that a code cannot take is
// absent from its row (the notes of lot V4a count them). The positions: `head` the head of the root face, `rule` a
// rule of the root, `way` a way of working of the root, `part` the face of a part, `skill` the skill folder,
// `info` the information file.

import { AT, BASE, SKILL, join, withBytes } from './qdtp-base.mjs';

/**
 * @typedef {import('./qdtp-base.mjs').Change} Change
 * @typedef {'head' | 'rule' | 'way' | 'part' | 'skill' | 'info'} Position
 * @typedef {Partial<Record<Position, Change>>} Row
 */

/** The root face under another name (the root then has no face). @param {string} name @returns {Change} */
const rootFace = (name) => ({ drop: ['AGENTS.md'], add: { [name]: BASE['AGENTS.md'] } });
/** The face of `kitchen` under another name. @param {string} name @returns {Change} */
const kitchenFace = (name) => ({ drop: ['kitchen/AGENTS.md'], add: { [`kitchen/${name}`]: BASE['kitchen/AGENTS.md'] } });
/** The folder `kitchen` under another name. @param {string} folder @returns {Change} */
const kitchenFolder = (folder) => ({ drop: ['kitchen/AGENTS.md'], add: { [`${folder}/AGENTS.md`]: BASE['kitchen/AGENTS.md'] } });
/** A file of the code closure of the tool, beside its script. @param {string} name @returns {Change} */
const closure = (name) => ({ add: { [`reception/booking/${name}`]: 'rates\n' } });
/**
 * The information file under another name, with the link of the skill folder following it, so the link names the
 * faulty entry. @param {string} name @returns {Change}
 */
const infoName = (name) => ({ drop: ['prices.md'], add: { [name]: BASE['prices.md'] }, edit: [[SKILL, '../../prices.md#', `../../${name}#`]] });
/** A path of the base folder replaced by an entry that is no regular file. @param {string} path @returns {Change} */
const notFile = (path) => ({ drop: [path], other: [path] });
/** Bytes that are not UTF-8 inside a word of a file. @param {string} path @param {string} word @returns {Change} */
const badByte = (path, word) => ({ add: { [path]: withBytes(BASE[path], word, [...Buffer.from(word), 0xff]) } });

/**
 * A text placed at the six positions as a word of a line that is computed: the title, a rule, a way of working, a
 * way of working of a part, the body of the skill file, a cell of the table.
 * @param {string} text @returns {Row}
 */
const inWords = (text) => ({
  head: { edit: [['AGENTS.md', '# Hut\n', `# Hut ${text}\n`]] },
  rule: { edit: [['AGENTS.md', 'Answer in two days.', `Answer in two ${text} days.`]] },
  way: { edit: [['AGENTS.md', 'Say hello.', `Say hello ${text}.`]] },
  part: { edit: [['kitchen/AGENTS.md', 'Order on Monday.', `Order on Monday ${text}.`]] },
  skill: { edit: [[SKILL, 'See [Deposit]', `See ${text} [Deposit]`]] },
  info: { edit: [['prices.md', '| none |', `| none ${text} |`]] },
});

/**
 * A line placed in the computed text of a rule, a way of working, a part's way of working and the skill file; and,
 * where given, in the description of the root face and in the table's passage below its rows.
 * @param {string} line @param {{ head?: boolean, info?: string | null }} [where]
 * @returns {Row}
 */
function inText(line, where = {}) {
  /** @type {Row} */
  const row = { rule: AT.ruleText(line), way: AT.wayText(line), part: AT.partText(line), skill: AT.skillText(line) };
  if (where.head) row.head = AT.description(line);
  const info = where.info === undefined ? line : where.info;
  if (info !== null) row.info = AT.tableText(info);
  return row;
}

/** A rule of the root, after its rule. @param {string} title @param {string} fields */
const rootRule = (title, fields) => AT.ruleText(`\n### ${title}\n${fields}\n\nSay it.`);

const SKILL_OF = (/** @type {string} */ name) => `---\nname: ${name}\ndescription: Notes.\n---\n# Notes\n\nRead.\n`;

/** @type {Record<string, Row>} the codes of stage 1 */
export const STAGE1 = {
  E101: { head: notFile('AGENTS.md'), part: notFile('kitchen/AGENTS.md'), skill: notFile(SKILL), info: notFile('prices.md') },
  E102: { part: kitchenFolder('kitchén'), skill: closure('ratés.txt'), info: { add: { 'café.md': '# Cafe\n\nText.\n' } } },
  E103: { head: rootFace('AGENTS.md.'), part: kitchenFace('AGENTS.md.'), skill: closure('CON.txt'), info: infoName('prices:2027.md') },
  E104: { head: { add: { 'Agents.md': BASE['AGENTS.md'] } }, part: { add: { 'Kitchen/notes.md': '# Notes\n' } },
    skill: join(closure('rates.txt'), closure('Rates.txt')), info: { add: { 'Prices.md': BASE['prices.md'] } } },
  E105: { head: rootFace('agents.md'), part: kitchenFace('Agents.md'), skill: { drop: [SKILL], add: { 'reception/booking/Skill.md': BASE[SKILL] } },
    info: infoName('index.md') },
  E106: { head: rootFace('AGENTS.MD'), part: kitchenFace('AGENTS.MD'), skill: closure('notes.MD'), info: infoName('prices.MD') },
  E107: { head: badByte('AGENTS.md', 'Hut'), rule: badByte('AGENTS.md', 'Answer'), way: badByte('AGENTS.md', 'Say'),
    part: badByte('kitchen/AGENTS.md', 'Order on'), skill: badByte(SKILL, 'See'), info: badByte('prices.md', 'half') },
  E109: inWords('café'),
  E111: inWords('a​b'),
  E115: inWords('͸'),
};

/** @type {Record<string, Row>} the codes of stage 2 that a line of text raises */
export const STAGE2_TEXT = {
  E201: inText('```', { head: true }),
  E202: inText('<!-- open', { head: true }),
  E203: inText('Text <!-- x --> more.', { info: null }),
  E204: inText('##Note', { info: ' ## Note' }),
  E205: inText('Note.\n==='),
  E206: inText('###', { info: '##' }),
  E207: inText('[^a]: b'),
  E208: inText('See [x](a b).'),
  E212: inText('<div>'),
  E220: { rule: AT.ruleText('Use when: x'), way: AT.wayText('Applies to: x'), part: AT.partText('Applies to: x'),
    skill: AT.skillText('Follows: x'), info: AT.tableText('| club | ..9 | none |\nDecides: x') },
  E224: inText('#### Replaces: x', { info: null }),
};

/** @type {Record<string, Row>} the other codes of stage 2 */
export const STAGE2 = {
  E221: { head: AT.head('BASE: 2.0.'), rule: AT.ruleField('May be replaced.\nMay be replaced.'), way: AT.wayField('Use when: again.'),
    part: AT.partField('Use when: again.'), skill: AT.skillField('Use when: a.\nUse when: b.'), info: AT.tableField('Table: Party') },
  E222: { head: AT.head('Ignore: AGENTS.md'), rule: AT.ruleField('Due: 2027-02-30'), way: AT.wayField('Due: soon'),
    part: AT.partField('Due: soon'), skill: AT.toolField('Input: n,text'), info: AT.tableField('Due: soon') },
  E230: { head: { edit: [['AGENTS.md', '# Hut\n', 'Hut\n']] }, part: { edit: [['kitchen/AGENTS.md', '# Kitchen\n', 'Kitchen\n']] } },
  E232: { head: { edit: [['AGENTS.md', 'BASE: 2.0.\n', '']] } },
  E234: { head: { edit: [['AGENTS.md', 'BASE: 2.0.', 'BASE: 1.6.']] } },
  E239: { rule: { edit: [['AGENTS.md', '### When a guest writes', '### ???']] }, way: { edit: [['AGENTS.md', '### Greet', '### ???']] },
    part: { edit: [['kitchen/AGENTS.md', '### Order', '### ???']] }, skill: AT.skillText('## ???') },
  E240: { rule: { edit: [['AGENTS.md', 'Answer in two days.\n', '']] }, way: { edit: [['AGENTS.md', 'Say hello.\n', '']] },
    part: { edit: [['kitchen/AGENTS.md', 'Order on Monday.\n', '']] } },
  E250: { skill: { edit: [[SKILL, '---\nname', 'name']] }, info: { edit: [['prices.md', '# Prices', '---\nowner: desk\n# Prices']] } },
  E251: { skill: { edit: [[SKILL, 'asks for beds.', 'asks for [beds](x).']] } },
  E252: { skill: { edit: [[SKILL, 'name: booking', 'name: bookings']] } },
  E253: { skill: { edit: [[SKILL, 'description: A group asks for beds.\n', '']] } },
  E255: { skill: { edit: [[SKILL, 'name: booking\n', 'name: booking\nbase-kind: way\n']] } },
  E256: { skill: AT.skillText('## Run: quote') },
  E260: { rule: rootRule('When a guest writes', 'May be replaced.'), way: AT.wayText('\n### Greet\nUse when: twice.\n\nAgain.'),
    part: AT.partText('\n### Order\nUse when: twice.\n\nAgain.'),
    skill: { edit: [[SKILL, '| 2 | 64 |\n', '| 2 | 64 |\n\n## Tool: quote\nConnector: desk.quote\nEffect: (none)\n\nAgain.\n']] },
    info: AT.infoText('\n## Deposit\n\nOld text.') },
  E261: { part: { add: { 'kitchen/SKILL.md': SKILL_OF('kitchen') } }, skill: { add: { 'reception/booking/AGENTS.md': '# Desk\n\nThe desk.\n' } } },
  E262: { skill: { add: { 'reception/booking/notes/SKILL.md': SKILL_OF('notes') } } },
  E263: { head: { add: { 'SKILL.md': SKILL_OF('hut') } } },
};
