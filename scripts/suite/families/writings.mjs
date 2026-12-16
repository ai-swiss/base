// Family `o`: the 36 ordinary writings of the fifth blind reader, each placed where the replay placed it (the prose of
// a rule, the text of a way of working in a face, the body or the header of a skill file, a heading line) in a copy of
// the example folder `cabinet-morel` (writings-base.mjs), and seven variants of the replay (four
// of them in a way of working, three in French). Each state is the base folder with one writing, so a vector shows one
// verdict: accepted, a notice, or an error whose message says the repair.

import { BASE } from './writings-base.mjs';

/** @typedef {import('./uewn-common.mjs').Vector} Vector */

const FACE = BASE['AGENTS.md'];
const SKILL = BASE['facturer-des-seances/SKILL.md'];
const RULE = 'Ne jamais donner de diagnostic. Proposer un rendez-vous.';
const WAY_END = "4. Proposer deux créneaux dans les [heures d'ouverture](horaires.md#ouverture-du-cabinet).";
const STEP_3 = "ne jamais dire qu'une facture est envoyée.";

/**
 * A text with one passage replaced; the passage must stand in it exactly once.
 * @param {string} text @param {string} from @param {string} to
 */
function replaceOnce(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`writings.mjs: "${from}" does not stand once in the base folder of scripts/suite/families/writings-base.mjs`);
  return text.replace(from, () => to);
}

/** The writing after the text of the rule «Quand une personne demande un diagnostic au téléphone». @param {string} w */
const inRule = (w) => ({ 'AGENTS.md': replaceOnce(FACE, RULE, `${RULE}\n\n${w}`) });
/** The writing after the last step of the way of working «Première visite». @param {string} w */
const inWay = (w) => ({ 'AGENTS.md': replaceOnce(FACE, WAY_END, `${WAY_END}\n\n${w}`) });
/** The face with one passage rewritten. @param {string} from @param {string} to */
const inFace = (from, to) => ({ 'AGENTS.md': replaceOnce(FACE, from, to) });
/** The writing after the third step of the skill file. @param {string} w */
const inSkill = (w) => ({ 'facturer-des-seances/SKILL.md': replaceOnce(SKILL, STEP_3, `${STEP_3}\n\n${w}`) });

/**
 * @typedef {object} Writing
 * @property {string} id the vector's id
 * @property {string} what the writing, as the replay names it
 * @property {string} clause the clause of the format that decides it
 * @property {Record<string, string | Buffer>} files the files the writing changes or adds
 */

/** @type {Array<[string, string, string, Record<string, string | Buffer>]>} */
const ROWS = [
  ['01-text-under-heading', 'a first sentence directly under the heading, no blank line', '3.4 A face', inFace("### La veille d'un rendez-vous\n\nRappeler", "### La veille d'un rendez-vous\nRappeler")],
  ['02-checklist', 'numbered steps and a checklist', '3.4 A face', inWay('- [ ] ordonnance reçue\n- [x] fiche ouverte')],
  ['03-level-4-heading-in-a-way', 'a sub-heading inside a way of working written in a face', '3.4 A face', inFace("1. Demander l'ordonnance.", "#### Step 1\n\n1. Demander l'ordonnance.")],
  ['04-headings-in-a-skill-file', 'sub-headings inside a skill file', '3.4 A skill file', { 'facturer-des-seances/SKILL.md': replaceOnce(replaceOnce(SKILL, '1. Chercher', '## Steps\n\n1. Chercher'), STEP_3, `${STEP_3}\n\n### Edge cases\n\nNo rate in the table: say so.`) }],
  ['05-block-quote', 'a note in a block quote', '3.4 A face', inRule('> Note: never promise a slot before the physiotherapist agrees.')],
  ['06-template-in-a-fence', 'a reply template in a fence', '3.4 Fence', inWay('Template:\n\n```\nDear patient,\nthank you for your message. # ref 12\n```')],
  ['07-command-in-a-fence', 'a shell command in a fence that names the script', '3.4 Fence', inSkill('Run:\n\n```sh\nnode serie.mjs --seances 9\n```')],
  ['08-script-in-code', 'inline code naming a script that exists', '3.4 Paths in code spans', inSkill('Run `serie.mjs` with the number of sessions.')],
  ['09-path-in-code', 'inline code naming a file of the folder by its path', '3.4 Paths in code spans', inRule('The rates are in `facturer-des-seances/SKILL.md` and in `tarifs.md`.')],
  ['10-web-links', 'a link to a web page, an e-mail address, an autolink', '3.4 Inline scan', inRule('See [the forecast](https://example.org/meteo), write to <warden@example.org> or open <https://example.org/a>.')],
  ['11-parentheses-in-a-web-address', 'a web address with parentheses', '3.4 Inline scan', inRule('See [huts](https://example.org/wiki/Hut_(building)).')],
  ['12-number-signs-in-text', 'issue numbers and a number sign in text', '3.4 Heading-like line', inRule('#214 changed this. Safety is the #1 priority.\n\n- #3 on the list')],
  ['13-level-1-heading-in-a-rule', 'a line that starts with a number sign and a space, meant as text', '3.4 A face', inRule('Beds:\n# of beds is 52')],
  ['14-rule-under-a-paragraph', 'a horizontal rule directly after a paragraph', '3.4 Underline', inWay('Send the confirmation.\n---\nThen send the offer.')],
  ['15-table-in-a-rule', 'a small table inside a rule', '3.4 A face', inRule('| Season | Opening |\n|---|---|\n| summer | 7:30 |\n| winter | 8:00 |')],
  ['16-comment', 'a hidden note to oneself in a comment', '3.4 Comment', inRule('<!-- TODO: check with the committee -->')],
  ['17-delivery-field-in-text', 'a sentence of text that starts with a field word', '3.4 Tokens out of place', inRule('Applies to: all staff, also in winter.')],
  ['18-field-words-in-sentences', 'sentences that start with Input:, Due:, Names:', '3.4 Tokens out of place', inWay('Input: the dates and the number of people.\nDue: Friday.\nNames: write them as the guest does.')],
  ['19-due-in-words', 'a due date in words under the heading', '3.4 The grammar of each value', inFace("### La veille d'un rendez-vous\n", "### La veille d'un rendez-vous\nDue: 1 March 2027 check with the committee\n")],
  ['20-use-when-on-two-lines', 'a Use when: value wrapped on two lines', '3.4 The field block', inFace('Quand: une personne vient pour la première fois.', 'Quand: une personne vient pour la première fois,\navec ou sans ordonnance.')],
  ['21-fragment-as-the-title', 'a link to a heading by its visible title', '3.5 The resolver', inRule('The closures are in [Fermetures](horaires.md#Fermetures).')],
  ['22-link-to-a-folder', 'a link to a folder', '3.5 The resolver', { ...inRule('The house rules are in [docs](docs/).'), 'docs/house-rules.txt': 'x\n' }],
  ['23-image', 'an image', '3.4 Inline scan', { ...inRule('The way up: ![map](map.png)'), 'map.png': Buffer.from([0x89, 0x50, 0x4e, 0x47]) }],
  ['24-footnote', 'a footnote', '3.4 Reference definition', inRule('The cabinet opens at 7:30.[^1]\n\n[^1]: Decided by the committee in 2026.')],
  ['25-link-by-reference', 'a link by reference', '3.4 Reference definition', inRule('See [the prices][p].\n\n[p]: tarifs.md')],
  ['26-path-from-the-top', 'a link that starts at the top of the folder', '3.5 The resolver', inRule('See [the prices](/tarifs.md).')],
  ['27-joined-emoji', 'an emoji made of several joined signs, and typographic punctuation', '3.1 Text', inRule('Families are welcome \u{1F468}\u200d\u{1F469}\u200d\u{1F467}. Say « bienvenue » : always.')],
  ['28-colon-in-a-description', 'a skill description with a colon in it', '3.4 The header scanner', { 'facturer-des-seances/SKILL.md': replaceOnce(SKILL, 'description: Une personne demande le montant de ses séances ou sa facture.', 'description: Use for invoices: amounts, series, receipts.') }],
  ['29-another-section', 'another section in the face (contacts)', '3.4 A face', { 'AGENTS.md': `${FACE}\n## Contacts\n\nWarden: 027 000 00 00.\n` }],
  ['30-introduction-of-a-section', 'an introduction between the section heading and the first rule', '3.4 A face', inFace('## Règles\n', '## Règles\n\nThese rules hold for everyone at the desk.\n')],
  ['31-fragment-in-code', 'a path with a fragment written as code', '3.4 Would-be links', inWay('The closures are in `horaires.md#fermetures`.')],
  ['32-way-without-use-when', 'a way of working in a face with no Use when: line', '3.4 A face', inFace('Quand: une personne vient pour la première fois.\n\n', '')],
  ['33-link-sample-in-code', 'a sample of link syntax for the reader', '3.4 Would-be links', inWay('Write links like `[Fermetures](horaires.md#fermetures)`.')],
  ['34-two-headings-alike', 'two headings with the same words in a skill file', '3.4 Heading', inSkill('## Example\n\nA club.\n\n## Example\n\nA school.')],
  ['35-wiki-link-and-brackets', 'a wiki link and bracketed words', '3.4 Would-be links', inRule('See [[Fermetures]] and the list [draft] (not final).')],
  ['36-question-as-a-heading', 'a rule heading that is a question with punctuation', '3.4 Heading', inFace("### La veille d'un rendez-vous", '### What if the patient is late (after 19:00)?')],
  ['09v-path-in-code-in-a-way', 'writing 9 in a way of working', '3.4 Paths in code spans', inWay('The rates are in `facturer-des-seances/SKILL.md` and in `tarifs.md`.')],
  ['21v-fragment-as-the-title-in-a-way', 'writing 21 in a way of working', '3.5 The resolver', inWay('The closures are in [Fermetures](horaires.md#Fermetures).')],
  ['22v-link-to-a-folder-in-a-way', 'writing 22 in a way of working', '3.5 The resolver', { ...inWay('The house rules are in [docs](docs/).'), 'docs/house-rules.txt': 'x\n' }],
  ['26v-path-from-the-top-in-a-way', 'writing 26 in a way of working', '3.5 The resolver', inWay('See [the prices](/tarifs.md).')],
  ['13fr-level-1-heading-in-a-rule', 'writing 13 in French', '3.4 A face', inRule('Salle de groupe:\n# 6 personnes au plus')],
  ['17fr-delivery-field-in-text', 'writing 17 in French', '3.4 Tokens out of place', inRule("S'applique à: tout le personnel, aussi en hiver.")],
  ['19fr-due-in-words', 'writing 19 in French', '3.4 The grammar of each value', inFace("### La veille d'un rendez-vous\n", "### La veille d'un rendez-vous\nÉchéance: 1er mars 2027 revoir avec le comité\n")],
];

/** Each writing with its id and the files of its state. @type {Writing[]} */
export const WRITINGS = ROWS.map(([tag, what, clause, files]) => ({ id: `o:${tag}`, what, clause, files: { ...BASE, ...files } }));

/** @returns {Vector[]} */
export function vectors() {
  return WRITINGS.map((w) => ({ id: w.id, clause: w.clause, class: 'delivery', files: w.files }));
}
