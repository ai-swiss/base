// What a writing that the reader does not read costs, by what the writing does: a field line that is not read keeps
// its error where the field decides delivery and is a notice where it annotates (the column `class` of
// `suite/words.tsv`), and E220 names the languages of the word it met; a link to a folder that brings no text is a
// notice; a level 1 heading inside a known section is an error of its item and closes nothing; a footnote is E207 and
// a link by reference a notice; a reference to a skill folder whose skill file is out is dark and raises nothing; a
// code span that names a path and a would-be link are notices; two headings of a skill file with one slug are N414
// while no reference names them. Every new code has its message in each language and its sentence in Studio.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fieldCases, fieldRows } from '../../scripts/suite/families/words-fields.mjs';
import { factsOf, holds, suite, withRelation } from './states.mjs';

const ROOT = '# Hut\nBASE: 2.0.\n';
const RULES = (/** @type {string} */ body) => `${ROOT}\n## Rules\n${body}`;
const WAYS = (/** @type {string} */ body) => `${ROOT}\n## Ways of working\n${body}`;
const LANGUAGES = ['en', 'fr', 'de', 'it'];
const NEW_CODES = ['E213', 'N425', 'N426', 'N427', 'N428', 'N429'];

/** @typedef {import('./states.mjs').Line} Line */

/** The findings of a state as `code place argument`, sorted. @param {Line[]} facts */
const findings = (facts) => withRelation(facts, 'finding').map((l) => `${l[1]} ${l[2]} ${l[3]}`.trimEnd()).sort();
/** The addresses of the units out, sorted. @param {Line[]} facts */
const outs = (facts) => withRelation(facts, 'out').map((l) => String(l[2])).sort();
/** The number of the last line of a text that is this line, counted from 1. @param {string} text @param {string} line */
const lineNumber = (text, line) => text.split('\n').lastIndexOf(line) + 1;

/** The keys of a table, the first cell of each row. @param {string} rel */
const keysOf = (rel) => new Set(readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8').split('\n').map((l) => l.split('\t')[0]));

/** The languages whose form of a field has the key of a form, in the order of the table, joined by a comma and a space. @param {string[]} forms @param {string} form */
const languagesOf = (forms, form) => forms.map((f, i) => [f, LANGUAGES[i]]).filter(([f]) => suite.identity.key(f) === suite.identity.key(form)).map(([, lang]) => lang).join(', ');

/** @type {Array<[string, () => void]>} */
export const cases = [
  ['the classes of the fields: Due, Meta and Names annotate, every other field decides delivery', () => {
    const annotating = fieldRows().filter((r) => r.cls === 'annotating').map((r) => r.canonical).sort();
    assert.deepEqual(annotating, ['Due', 'Meta', 'Names']);
  }],
  ...fieldCases().map((c) => /** @type {[string, () => void]} */ ([`${c.id}: \`${c.line}\` (${c.cls})`, () => {
    const facts = factsOf({ 'AGENTS.md': ROOT, ...c.files });
    const place = `${c.path}:${lineNumber(c.files[c.path], c.line)}`;
    const forms = /** @type {{ forms: string[] }} */ (fieldRows().find((r) => r.canonical === c.canonical)).forms;
    if (c.cls === 'annotating') {
      // `Names:` out of place is tested by no place (3.4, Tokens out of place): it is text and raises nothing.
      const untested = c.how === 'misplaced' && c.canonical === 'Names';
      assert.deepEqual(findings(facts), untested ? [] : [`N429 ${place} ${c.canonical}`], 'an annotating field that is not read is a notice');
      assert.deepEqual(outs(facts), [], 'its item stays in force');
      return;
    }
    const code = c.how === 'misplaced' ? `E220 ${place} ${languagesOf(forms, c.form)}` : `E222 ${place}`;
    assert.deepEqual(findings(facts), [code], 'a delivery field that is not read keeps its error');
    assert.deepEqual(outs(facts), [c.item], 'its item goes out');
  }])),
  ['E220 names the language of a word of another language met in English prose: Suit: is French, Segue: Italian', () => {
    const suit = factsOf({ 'AGENTS.md': RULES('\n### Greet\n\nAnswer within a day.\n\nSuit: the guest gets a towel.\n') });
    assert.deepEqual(findings(suit), ['E220 AGENTS.md:10 fr']);
    const segue = factsOf({ 'AGENTS.md': RULES('\n### Greet\n\nAnswer within a day.\n\nSegue: a towel.\n') });
    assert.deepEqual(findings(segue), ['E220 AGENTS.md:10 it']);
  }],
  ['a link to a folder that exists and holds no face and no skill file is N427 in a rule, a way of working and carried text, and the item stays in force', () => {
    const more = { 'docs/house.txt': 'x\n' };
    const rule = factsOf({ 'AGENTS.md': RULES('\n### Greet\n\nSee [the docs](docs/).\n'), ...more });
    assert.deepEqual(findings(rule), ['N427 AGENTS.md:8 docs/']);
    assert.ok(holds(rule, ['state', 'valid']), 'the state is valid');
    const way = factsOf({ 'AGENTS.md': WAYS('\n### Book\nUse when: booking.\n\nSee [the docs](docs).\n'), ...more });
    assert.deepEqual(findings(way), ['N427 AGENTS.md:9 docs']);
    assert.ok(withRelation(way, 'need').some((l) => l[1] === 'book'), 'the way of working is delivered');
    assert.ok(!withRelation(way, 'ref').some((l) => l[1] === 'AGENTS.md' && l[2] === 9), 'the link brings no text: no ref line');
    const carried = factsOf({ 'AGENTS.md': `${ROOT}\nSee [the docs](docs/).\n`, ...more });
    assert.deepEqual(findings(carried), ['N427 AGENTS.md:4 docs/']);
  }],
  ['a link to an absent folder, to a folder with a fragment, and a field that names a plain folder stay E302', () => {
    const absent = factsOf({ 'AGENTS.md': WAYS('\n### Book\nUse when: booking.\n\nSee [the docs](docs/).\n') });
    assert.deepEqual(findings(absent), ['E302 AGENTS.md:9 docs/']);
    const fragment = factsOf({ 'AGENTS.md': WAYS('\n### Book\nUse when: booking.\n\nSee [the docs](docs/#house).\n'), 'docs/house.txt': 'x\n' });
    assert.deepEqual(findings(fragment), ['E302 AGENTS.md:9 docs/#house']);
    const field = factsOf({ 'AGENTS.md': RULES('\n### Greet\nApplies to: docs\n\nAnswer.\n'), 'docs/house.txt': 'x\n' });
    assert.deepEqual(findings(field), ['E302 AGENTS.md:7 docs']);
  }],
  ['a level 1 heading inside a rule is E213 on that rule, and the rules after it stay rules', () => {
    const facts = factsOf({ 'AGENTS.md': RULES('\n### Group room\n\nBook the room.\nGroup room:\n# 6 people at most\n\n### Eve\n\nCall the day before.\n') });
    assert.deepEqual(findings(facts), ['E213 AGENTS.md:10']);
    assert.deepEqual(outs(facts), ['.#group-room']);
    assert.ok(withRelation(facts, 'object').some((l) => l[1] === '.#eve' && l[2] === 'rule'), 'the next rule is a rule');
    assert.deepEqual(withRelation(facts, 'free'), [], 'nothing of the section is carried');
  }],
  ['a level 1 heading inside a way of working is E213 on it; in the description it stays text, in a free section N411', () => {
    const way = factsOf({ 'AGENTS.md': WAYS('\n### Book\nUse when: booking.\n\n# Note\n\n### Greet\nUse when: a guest comes.\n\nSay hello.\n') });
    assert.deepEqual(findings(way), ['E213 AGENTS.md:9']);
    assert.ok(withRelation(way, 'object').some((l) => l[1] === 'greet' && l[2] === 'way'), 'the next way of working stays one');
    const description = factsOf({ 'AGENTS.md': `${ROOT}\n# Note\n\n## Rules\n\n### Greet\n\nSay hello.\n` });
    assert.deepEqual(findings(description), []);
    const free = factsOf({ 'AGENTS.md': `${ROOT}\n## Contacts\n\n# Warden\n\nCall.\n` });
    assert.deepEqual(findings(free), ['N411 AGENTS.md:4']);
  }],
  ['a level 1 heading of a known section before its first item is carried text, and the items after it stay items', () => {
    const facts = factsOf({ 'AGENTS.md': RULES('\n# Note\n\n### Greet\n\nSay hello.\n') });
    assert.deepEqual(findings(facts), ['N411 AGENTS.md:6']);
    assert.ok(withRelation(facts, 'object').some((l) => l[1] === '.#greet' && l[2] === 'rule'), 'Greet is a rule');
  }],
  ['a footnote definition is E207, a link by reference is N428: in an item and in carried text', () => {
    const footnote = factsOf({ 'AGENTS.md': RULES('\n### Greet\n\nOpen at 7.[^1]\n\n[^1]: Decided in 2026.\n') });
    assert.deepEqual(findings(footnote), ['E207 AGENTS.md:10']);
    assert.deepEqual(outs(footnote), ['.#greet']);
    const reference = factsOf({ 'AGENTS.md': RULES('\n### Greet\n\nSee [the prices][p].\n\n[p]: prices.md\n'), 'prices.md': '# Prices\n' });
    assert.deepEqual(findings(reference), ['N428 AGENTS.md:10']);
    assert.deepEqual(outs(reference), []);
    const carriedFootnote = factsOf({ 'AGENTS.md': `${ROOT}\nOpen at 7.[^1]\n\n[^1]: Decided in 2026.\n` });
    assert.deepEqual(findings(carriedFootnote), ['N414 AGENTS.md:6 refused markdown']);
    const carriedReference = factsOf({ 'AGENTS.md': `${ROOT}\nSee [the prices][p].\n\n[p]: prices.md\n`, 'prices.md': '# Prices\n' });
    assert.deepEqual(findings(carriedReference), ['N428 AGENTS.md:6']);
  }],
  ['a link and an example target that name a skill folder whose skill file is out are dark by its finding: no E302', () => {
    const skill = '---\nname: bill\ndescription: Use for invoices: amounts.\n---\n# Bill\n\nCount.\n';
    const facts = factsOf({ 'AGENTS.md': WAYS('\n### Book\nUse when: booking.\n\nThen [bill](bill).\n'), 'bill/SKILL.md': skill, 'examples.md': '# Examples\n\n- How much? => bill\n' });
    assert.deepEqual(findings(facts), ['E250 bill/SKILL.md']);
    assert.ok(withRelation(facts, 'edge').some((l) => l[1] === 'book' && l[3] === 'bill' && l[4] === 'E250'), 'the link is dark by E250');
  }],
  ['two headings inside a way of working of a face with one slug, and one with the slug of a later item, raise nothing: they have no address', () => {
    const twice = factsOf({ 'AGENTS.md': WAYS('\n### Book\nUse when: booking.\n\n#### Example\n\nA club.\n\n#### Example\n\nA school.\n') });
    assert.deepEqual(findings(twice), []);
    const item = factsOf({ 'AGENTS.md': WAYS('\n### Book\nUse when: booking.\n\n#### Greet\n\nA club.\n\n### Greet\nUse when: hello.\n\nSay hi.\n') });
    assert.deepEqual(findings(item), []);
    assert.ok(withRelation(item, 'object').some((l) => l[1] === 'greet' && l[2] === 'way'), 'the later item keeps its address');
  }],
  ['every new code has its row in the register, its message in English and French, and its sentence in Studio', () => {
    const codes = keysOf('suite/codes.tsv');
    for (const code of NEW_CODES) {
      assert.ok(codes.has(code), `suite/codes.tsv has the row ${code}`);
      for (const rel of ['data/messages-en.tsv', 'data/messages-fr.tsv']) assert.ok(keysOf(rel).has(code), `${rel} has the message ${code}`);
      for (const rel of ['ui/studio/messages-studio.en.tsv', 'ui/studio/messages-studio.fr.tsv']) assert.ok(keysOf(rel).has(`S.finding.${code}`), `${rel} has S.finding.${code}`);
    }
  }],
  ['the codes a notice replaced are withdrawn in 2.0 and raised nowhere: E210 and E211', () => {
    const rows = readFileSync(new URL('../../suite/codes.tsv', import.meta.url), 'utf8').split('\n').filter((l) => !l.startsWith('#') && l !== '');
    const header = rows[0].split('\t');
    for (const code of ['E210', 'E211']) {
      const row = rows.find((r) => r.startsWith(`${code}\t`))?.split('\t');
      assert.equal(row?.[header.indexOf('withdrawn-in')], '2.0', `${code} is withdrawn in 2.0`);
    }
  }],
];
