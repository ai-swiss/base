// The family `t20`, the include bit (MIGRATION 6, "New vector families"): the `Follows:` line and its closure, a
// cycle, a self-link, the mark alone and with a value, near misses of the mark, N405, N419 and N421, `not-offered`,
// the tool route to a followed-only target, a followed text governed by its caller, and the four languages of the
// token and of the mark. Each vector is the base folder (where `greet` follows the followed-only `tone`) plus a line.

import { AT, SKILL, join, vector } from './qdtp-base.mjs';
import { rule, way } from './place.mjs';

/**
 * @typedef {import('./qdtp-base.mjs').Vector} Vector
 * @typedef {import('./qdtp-base.mjs').Change} Change
 */

/** An edit of the root face. @param {string} find @param {string} replace @returns {Change} */
const root = (find, replace) => ({ edit: [['AGENTS.md', find, replace]] });
/** The `Use when:` value of `tone` replaced. @param {string} value */
const toneWhen = (value) => root('Use when: (followed only) how to write.', `Use when: ${value}`);
/** A field line under the `Use when:` line of `tone`. @param {string} line */
const toneField = (line) => root('(followed only) how to write.\n', `(followed only) how to write.\n${line}\n`);
/** A line in the text of `tone`. @param {string} line */
const toneText = (line) => root('Be brief.\n', `Be brief.\n${line}\n`);
/** The `Follows:` line of `greet` replaced. @param {string} line */
const greetFollows = (line) => root('Follows: tone\n', line ? `${line}\n` : '');
const STYLE = way('AGENTS.md', 'Style', 'Use when: (followed only) how to spell.', 'Spell names right.');
const STYLE_FOLLOWS_TONE = way('AGENTS.md', 'Style', 'Use when: (followed only) how to spell.\nFollows: tone', 'Spell names right.');
const KNIVES = way('kitchen/AGENTS.md', 'Knives', 'Use when: (followed only)', 'Cut away from you.');
/** A scope line on the rule of `reception`. @param {string} target @returns {Change} */
const receptionScope = (target) => ({ edit: [['reception/AGENTS.md', '### When a key is lent\n', `### When a key is lent\nApplies to: ${target}\n`]] });
const LOST = '---\nname: lost\ndescription: Something is lost.\n---\n# Lost\nUse when: (followed only)\n\nAsk.\n\n'
  + '## Tool: log\nScript: log.py\nEffect: (none)\n';
/** @type {Change} a followed-only skill folder `reception/lost` with a tool `log` */
const LOST_SKILL = { add: { 'reception/lost/SKILL.md': LOST, 'reception/lost/log.py': 'print(1)\n' } };
/** @type {Change} */
const CITES_LOG = { edit: [[SKILL, 'See [Deposit]', 'Log it with [log](../lost#tool-log). See [Deposit]']] };

/** @type {Array<[string, string, Change]>} the `Follows:` line: slug, clause, change */
const FOLLOWS = [
  ['base', 'f', {}],
  ['closure-two-steps', 'f', join(STYLE, toneField('Follows: style'))],
  ['closure-holds-cited-table', 'f', toneText('See [Deposit](prices.md#deposit).')],
  ['closure-holds-tool-of-skill', 'f', greetFollows('Follows: reception/booking')],
  ['cycle-of-two', 'f', toneField('Follows: greet')],
  ['cycle-of-proposed', 'f', join(way('AGENTS.md', 'Welcome', 'Use when: a group arrives.\nFollows: greet'), greetFollows('Follows: tone\nFollows: welcome'))],
  ['self-link', 'f', greetFollows('Follows: tone\nFollows: greet')],
  ['same-target-twice', 'f', greetFollows('Follows: tone\nFollows: tone')],
  ['line-and-plain-link', 'f', AT.wayText('Write as [Tone](#tone) says.')],
  ['plain-link-to-proposed', 'f', AT.wayText('Then see [Order](kitchen/order).')],
  ['plain-link-in-place-of-line', 'n', join(greetFollows(''), AT.wayText('Write as [Tone](#tone) says.'))],
  ['dark-target', 'f', toneText('Text <!-- x --> more.')],
  ['in-a-rule', 'f', AT.ruleField('Follows: tone')],
  ['in-the-head', 'f', AT.head('Follows: tone')],
  ['in-a-tool', 'f', AT.toolField('Follows: ../../tone')],
  ['below-the-text', 'f', join(greetFollows(''), AT.wayText('Follows: tone'))],
  ['caller-governs-by-place', 'g', join({ edit: [['kitchen/AGENTS.md', '# Kitchen\n\n', '# Kitchen\n\n## Rules\n\n']] },
    rule('kitchen/AGENTS.md', 'When knives are used'), greetFollows('Follows: kitchen/knives'), KNIVES)],
  ['caller-governs-by-scope', 'g', join(AT.ruleField('Applies to: kitchen/knives'), greetFollows('Follows: kitchen/knives'), KNIVES)],
  ['scope-on-followed-reaches-caller', 'g', AT.ruleField('Applies to: tone')],
];

/** @type {Array<[string, string, Change]>} the mark, its near misses, and the notices of what is only followed */
const MARK = [
  ['mark-alone', 'm', toneWhen('(followed only)')],
  ['mark-case', 'm', toneWhen('(Followed Only) how to write.')],
  ['mark-no-space-after', 'm', toneWhen('(followed only)how to write.')],
  ['mark-near-word', 'm', toneWhen('(followed) how to write.')],
  ['mark-near-hyphen', 'm', toneWhen('(followed-only) how to write.')],
  ['mark-other-parenthesis', 'm', toneWhen('(see below) how to write.')],
  ['mark-not-first', 'm', toneWhen('how to write (followed only)')],
  ['mark-in-header-description', 'm', { add: { 'reception/lost/SKILL.md': '---\nname: lost\ndescription: (followed only) lost things.\n---\n# Lost\n\nAsk.\n' } }],
  ['mark-two-followed-only', 'p', STYLE],
  ['n405-unused', 'n', greetFollows('')],
  ['n405-self-link', 'n', join(greetFollows(''), toneText('Again: [Tone](#tone).'))],
  ['n405-cycle-of-followed-only', 'n', join(greetFollows(''), STYLE_FOLLOWS_TONE, toneField('Follows: style'))],
  ['n419-plain-link', 'n', way('AGENTS.md', 'Welcome', 'Use when: a group arrives.', 'Write as [Tone](#tone) says.')],
  ['n421-followed-with-no-when', 'n', join(way('AGENTS.md', 'Welcome', 'Names: hello'), greetFollows('Follows: tone\nFollows: welcome'))],
  ['tool-route-unused', 'n', LOST_SKILL],
  ['tool-route-silences-n405', 'n', join(LOST_SKILL, CITES_LOG)],
  ['tool-route-scope', 'g', join(LOST_SKILL, CITES_LOG, receptionScope('lost'))],
  ['tool-route-tool-scope', 'g', join(LOST_SKILL, CITES_LOG, receptionScope('lost#tool-log'))],
];

/** @type {Array<[string, string, string]>} the forms of the token, of `Use when:` and of the mark in four languages */
const LANGUAGES = [['fr', 'Suit', 'Quand: (suivie seulement)'], ['de', 'Folgt', 'Wann: (nur befolgt)'], ['it', 'Segue', 'Quando: (solo seguito)']];

/** @returns {Vector[]} the forms in French, German and Italian, with a space before the colon */
function languages() {
  const clause = '3.5 The `Follows:` line';
  return LANGUAGES.flatMap(([lang, token, mark]) => [
    vector(`t20:token-${lang}`, clause, 'delivery', greetFollows(`${token}: tone`)),
    vector(`t20:mark-${lang}`, '3.6 The mark', 'delivery', root('Use when: (followed only)', mark)),
    vector(`t20:both-${lang}`, clause, 'delivery', join(greetFollows(`${token} : tone`), root('Use when: (followed only)', mark))),
  ]);
}

/** The clause of each kind of point. */
const CLAUSES = {
  f: '3.5 The `Follows:` line', g: '3.6 A followed text is governed by its caller', m: '3.6 The mark', n: '3.6 Notices',
  p: '3.6 Proposed for a task',
};

/** @returns {Vector[]} */
export function vectors() {
  return [
    ...[...FOLLOWS, ...MARK].map(([slug, kind, change]) => vector(`t20:${slug}`, CLAUSES[/** @type {keyof CLAUSES} */ (kind)], 'delivery', change)),
    ...languages(),
  ];
}
