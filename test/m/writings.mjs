// The 36 ordinary writings of the fifth blind reader and seven variants of their replay, each read in the state of
// family `o`, with the verdict the rule of ordinary writings gives it: a refusal of a writing that a Markdown or YAML
// processor accepts and that changes no meaning is a notice, and the item stays in force; a refusal whose writing
// another processor reads otherwise stays an error, with a message in each language that says the repair. Each case
// asserts the findings (code and place), what goes out, and the one argument the verdict rests on.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WRITINGS } from '../../scripts/suite/families/writings.mjs';
import { factLines, stateOf, withRelation } from './states.mjs';

const DIAGNOSTIC = '.#quand-une-personne-demande-un-diagnostic-au-téléphone';
const EVE = ".#la-veille-d-un-rendez-vous";
const FIRST_VISIT = 'première-visite';
const SKILL = 'facturer-des-seances/SKILL.md';

/** The keys of a table of messages: the first cell of each row. @param {string} name */
const messageKeys = (name) => new Set(readFileSync(new URL(`../../data/${name}`, import.meta.url), 'utf8').split('\n').map((l) => l.split('\t')[0]));
const MESSAGES = { en: messageKeys('messages-en.tsv'), fr: messageKeys('messages-fr.tsv') };

/**
 * @typedef {object} Verdict
 * @property {string[]} findings each `code place`, sorted
 * @property {string[]} [out] the address of each unit out, sorted
 * @property {Array<[string, string]>} [argument] a code and the argument its finding carries
 * @property {(facts: import('./states.mjs').Line[]) => void} [also] one more point of the verdict
 */

/** @type {Verdict} */
const ACCEPTED = { findings: [] };

/** Each writing's verdict, by the tag of its id. @type {Record<string, Verdict>} */
const VERDICTS = {
  '01-text-under-heading': ACCEPTED,
  '02-checklist': ACCEPTED,
  '03-level-4-heading-in-a-way': ACCEPTED,
  '04-headings-in-a-skill-file': ACCEPTED,
  '05-block-quote': ACCEPTED,
  '06-template-in-a-fence': ACCEPTED,
  '07-command-in-a-fence': ACCEPTED,
  '08-script-in-code': ACCEPTED,
  '09-path-in-code': { findings: ['N425 AGENTS.md:16'] },
  '10-web-links': ACCEPTED,
  '11-parentheses-in-a-web-address': { findings: [], also: (facts) => assert.ok(!withRelation(facts, 'ref').some((l) => l[1] === 'AGENTS.md' && l[2] === 16), 'a web address gives no ref line') },
  '12-number-signs-in-text': ACCEPTED,
  '13-level-1-heading-in-a-rule': { findings: ['E213 AGENTS.md:17'], out: [DIAGNOSTIC], also: ruleKept(EVE) },
  '14-rule-under-a-paragraph': { findings: ['E205 AGENTS.md:32'], out: [FIRST_VISIT] },
  '15-table-in-a-rule': ACCEPTED,
  '16-comment': { findings: ['N410 AGENTS.md:16'] },
  '17-delivery-field-in-text': { findings: ['E220 AGENTS.md:16'], out: [DIAGNOSTIC], argument: [['E220', 'en']] },
  '18-field-words-in-sentences': ACCEPTED,
  '19-due-in-words': { findings: ['N429 AGENTS.md:17'], argument: [['N429', 'Due']], also: noDue(EVE) },
  '20-use-when-on-two-lines': ACCEPTED,
  '21-fragment-as-the-title': { findings: ['E305 AGENTS.md:16'] },
  '22-link-to-a-folder': { findings: ['N427 AGENTS.md:16'], argument: [['N427', 'docs/']] },
  '23-image': ACCEPTED,
  '24-footnote': { findings: ['E207 AGENTS.md:18'], out: [DIAGNOSTIC] },
  '25-link-by-reference': { findings: ['N428 AGENTS.md:18'] },
  '26-path-from-the-top': { findings: ['E209 AGENTS.md:16'] },
  '27-joined-emoji': ACCEPTED,
  '28-colon-in-a-description': { findings: [`E250 ${SKILL}`], out: [SKILL], also: darkExample },
  '29-another-section': { findings: ['N411 AGENTS.md:31'] },
  '30-introduction-of-a-section': { findings: ['N411 AGENTS.md:8'] },
  '31-fragment-in-code': { findings: ['N426 AGENTS.md:31'] },
  '32-way-without-use-when': ACCEPTED,
  '33-link-sample-in-code': { findings: ['N426 AGENTS.md:31'] },
  '34-two-headings-alike': { findings: [`N414 ${SKILL}:11`, `N414 ${SKILL}:15`], argument: [['N414', 'doubled heading']] },
  '35-wiki-link-and-brackets': ACCEPTED,
  '36-question-as-a-heading': ACCEPTED,
  '09v-path-in-code-in-a-way': { findings: ['N425 AGENTS.md:31'] },
  '21v-fragment-as-the-title-in-a-way': { findings: ['E305 AGENTS.md:31'], out: [FIRST_VISIT] },
  '22v-link-to-a-folder-in-a-way': { findings: ['N427 AGENTS.md:31'] },
  '26v-path-from-the-top-in-a-way': { findings: ['E209 AGENTS.md:31'], out: [FIRST_VISIT] },
  '13fr-level-1-heading-in-a-rule': { findings: ['E213 AGENTS.md:17'], out: [DIAGNOSTIC], also: ruleKept(EVE) },
  '17fr-delivery-field-in-text': { findings: ['E220 AGENTS.md:16'], out: [DIAGNOSTIC], argument: [['E220', 'fr']] },
  '19fr-due-in-words': { findings: ['N429 AGENTS.md:17'], argument: [['N429', 'Due']], also: noDue(EVE) },
};

/** The rule at an address is still a rule, and is delivered (as a provisional line on a partial state). @param {string} address */
function ruleKept(address) {
  return (/** @type {import('./states.mjs').Line[]} */ facts) => {
    assert.ok(withRelation(facts, 'object').some((l) => l[1] === address && l[2] === 'rule'), `${address} is still a rule`);
    const delivered = [...withRelation(facts, 'delivered'), ...withRelation(facts, 'provisional').filter((l) => l[1] === 'delivered').map((l) => l.slice(1))];
    assert.ok(delivered.some((l) => l[2] === address), `${address} is delivered`);
  };
}

/** The rule at an address is in force and has no `Due` field line. @param {string} address */
function noDue(address) {
  return (/** @type {import('./states.mjs').Line[]} */ facts) => {
    assert.ok(withRelation(facts, 'delivered').some((l) => l[1] === address), `${address} is delivered`);
    assert.ok(!withRelation(facts, 'field').some((l) => l[1] === address && l[2] === 'Due'), 'the due date is not read');
  };
}

/** The example that names the skill folder whose skill file is out is dark by E250: no E302, and its edge carries the cause. @param {import('./states.mjs').Line[]} facts */
function darkExample(facts) {
  assert.ok(withRelation(facts, 'edge').some((l) => l[3] === 'facturer-des-seances' && l[4] === 'E250'), 'the edge of the example carries E250');
}

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['every writing of family o has its verdict here, and every verdict its writing', () => {
    const tags = WRITINGS.map((w) => w.id.slice(2));
    assert.deepEqual(tags.filter((t) => !(t in VERDICTS)), []);
    assert.deepEqual(Object.keys(VERDICTS).filter((t) => !tags.includes(t)), []);
  }],
  ...WRITINGS.map((w) => /** @type {[string, () => void]} */ ([`${w.id}: ${w.what}`, () => {
    const verdict = VERDICTS[w.id.slice(2)];
    const facts = factLines(stateOf(/** @type {Record<string, string>} */ (/** @type {unknown} */ (w.files))));
    const findings = withRelation(facts, 'finding');
    assert.deepEqual(findings.map((l) => `${l[1]} ${l[2]}`).sort(), verdict.findings);
    assert.deepEqual(withRelation(facts, 'out').map((l) => String(l[2])).sort(), verdict.out ?? []);
    for (const [code, argument] of verdict.argument ?? []) assert.ok(findings.some((l) => l[1] === code && l[3] === argument), `${code} carries the argument ${argument}`);
    for (const l of findings) {
      if (String(l[1]).startsWith('E')) for (const lang of /** @type {const} */ (['en', 'fr'])) assert.ok(MESSAGES[lang].has(String(l[1])), `data/messages-${lang}.tsv has the message ${l[1]}`);
    }
    verdict.also?.(facts);
  }])),
];
