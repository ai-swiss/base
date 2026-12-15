// Family `w`, the field lines that are not read: each field of `suite/words.tsv`, in each of its forms, written where
// its line is out of place (after a blank line in the text of an item that tests it), and each field whose value has
// a grammar written with a value outside it. The column `class` of the table decides the verdict (3.4, Tokens out of
// place, and The grammar of each value): a field of class `delivery` keeps its error and its item goes out; a field
// of class `annotating` gives N429 and its item stays in force.

import { readFileSync } from 'node:fs';
import { rootFace, rule, rulesFace, skillFile, toolSkill, vector } from './uewn-common.mjs';

/** @typedef {import('./uewn-common.mjs').Vector} Vector */

const LANGUAGES = ['en', 'fr', 'de', 'it'];
const WORDS = new URL('../../../suite/words.tsv', import.meta.url);
const CLASSES = new Set(['delivery', 'annotating']);
/** The rows of `words.tsv` that name a section or a heading, not a field line. */
const NOT_FIELDS = new Set(['Rules', 'Ways of working', 'Tool', 'Views', '(followed only)']);

/**
 * @typedef {object} FieldCase
 * @property {string} id
 * @property {string} canonical the canonical word of the field
 * @property {string} lang the language of the form, the first of those that write it so
 * @property {string} form
 * @property {'misplaced' | 'unreadable'} how
 * @property {'delivery' | 'annotating'} cls
 * @property {Record<string, string>} files
 * @property {string} path the file of the line under test
 * @property {string} line the line under test, as written
 * @property {string} item the address of the item whose lines hold it
 */

/**
 * The rows of `words.tsv` that are fields: the canonical word, its forms in the order of LANGUAGES, its class.
 * @returns {Array<{ canonical: string, forms: string[], cls: 'delivery' | 'annotating' }>}
 */
export function fieldRows() {
  const lines = readFileSync(WORDS, 'utf8').split('\n').filter((line) => line !== '' && !line.startsWith('#'));
  const header = lines[0].split('\t');
  const at = (/** @type {string} */ name) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`${WORDS.pathname}: the header has no column ${name}; the family words-fields reads canonical, en, fr, de, it and class`);
    return i;
  };
  const canonical = at('canonical');
  const forms = LANGUAGES.map(at);
  const cls = at('class');
  return lines.slice(1).map((line) => line.split('\t')).filter((cells) => !NOT_FIELDS.has(cells[canonical])).map((cells) => {
    if (!CLASSES.has(cells[cls])) throw new Error(`${WORDS.pathname}: the row ${cells[canonical]} has the class "${cells[cls]}", which is neither delivery nor annotating`);
    return { canonical: cells[canonical], forms: forms.map((i) => cells[i]), cls: /** @type {'delivery' | 'annotating'} */ (cells[cls]) };
  });
}

/** The canonical word in an id: its letters, lower case, joined by hyphens. @param {string} word */
const wordTag = (word) => word.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');

const RULE_TEXT = 'Answer within a day.';
const BOOKING = { 'booking/SKILL.md': skillFile('booking', '\nTake the booking.\n') };

/** A line in the text of the rule `Greet`, after a blank line. @param {string} line */
const inRuleText = (line) => ({ files: { 'AGENTS.md': rulesFace(rule('Greet', `${RULE_TEXT}\n\n${line}`)) }, path: 'AGENTS.md', item: '.#greet' });
/** A line in the text of a table passage, after its table and a blank line. @param {string} line */
const inTableText = (line) => ({ files: { 'prices.md': `# Prices\n\n## Deposit\n\nTable: guests\n\n| guests | deposit |\n|---|---|\n| 1 | 0 |\n\n${line}\n` }, path: 'prices.md', item: 'prices.md#deposit' });
/** A line in the text of a tool section, after a blank line. @param {string} line */
const inToolText = (line) => ({
  files: { 'booking/SKILL.md': toolSkill('booking', `Tool: price\n\nScript: price.sh\nEffect: (none)\n\nGives the price.\n\n${line}\n`), 'booking/price.sh': 'echo 120\n' },
  path: 'booking/SKILL.md', item: 'booking#tool-price',
});
/** A line directly under the heading of the rule `Greet`, in its field block. @param {string} line */
const inRuleBlock = (line) => ({ files: { 'AGENTS.md': rulesFace(rule('Greet', RULE_TEXT, `${line}\n\n`)) }, path: 'AGENTS.md', item: '.#greet' });
/** A line in the head of the root face. @param {string} line */
const inHead = (line) => ({ files: { 'AGENTS.md': rootFace().replace('2.0.\n', `2.0.\n${line}\n`) }, path: 'AGENTS.md', item: `AGENTS.md:${line}` });
/** A line in the field block of a tool. @param {string} line */
const inToolBlock = (line) => ({
  files: { 'booking/SKILL.md': toolSkill('booking', `Tool: price\n\nScript: price.sh\n${line}\n\nGives the price.\n`), 'booking/price.sh': 'echo 120\n' },
  path: 'booking/SKILL.md', item: 'booking#tool-price',
});
/** A line in the field block of a record. @param {string} line */
const inRecord = (line) => ({ files: { ...BOOKING, 'records.md': `# Records\n\n## First stay\n\n${line}\n\nThe first stay was booked.\n` }, path: 'records.md', item: 'records.md#first-stay' });

/**
 * Where each field's line is out of place: the text of an item whose kind tests it (3.4, Tokens out of place). A
 * field that no place tests (`Names`, and `Due` in an instruction file) is written in the text of a rule: it is read
 * as text and raises nothing.
 * @type {Record<string, (form: string) => { files: Record<string, string>, path: string, item: string, line: string }>}
 */
const MISPLACED = Object.fromEntries([
  ...['Adopts', 'Mounts', 'Ignore', 'Applies to', 'Replaces', 'Use when', 'Meta', 'Follows', 'Names'].map((w) => [w, (/** @type {string} */ f) => ({ ...inRuleText(`${f}: the front desk`), line: `${f}: the front desk` })]),
  ['May be replaced.', (/** @type {string} */ f) => ({ ...inRuleText(f), line: f })],
  ...['Table', 'Ranges', 'Decides', 'Record', 'Due'].map((w) => [w, (/** @type {string} */ f) => ({ ...inTableText(`${f}: guests`), line: `${f}: guests` })]),
  ...['Script', 'Connector', 'Input', 'Effect'].map((w) => [w, (/** @type {string} */ f) => ({ ...inToolText(`${f}: price.sh`), line: `${f}: price.sh` })]),
]);

/**
 * Each field whose value has a grammar, with a value outside it, in a field block where the field is read.
 * @type {Record<string, (form: string) => { files: Record<string, string>, path: string, item: string, line: string }>}
 */
const UNREADABLE = {
  Due: (f) => ({ ...inRuleBlock(`${f}: 1 March 2027 check with the committee`), line: `${f}: 1 March 2027 check with the committee` }),
  Meta: (f) => ({ ...inRuleBlock(`${f}: owner`), line: `${f}: owner` }),
  Mounts: (f) => ({ ...inHead(`${f}: pantry`), line: `${f}: pantry` }),
  Ignore: (f) => ({ ...inHead(`${f}: build/out`), line: `${f}: build/out` }),
  Record: (f) => ({ ...inRecord(`${f}: booking`), line: `${f}: booking` }),
  Effect: (f) => ({ ...inToolBlock(`${f}: (sometimes)`), line: `${f}: (sometimes)` }),
  Input: (f) => ({ ...inToolBlock(`Effect: (none)\n${f}: gives, text`), line: `${f}: gives, text` }),
};

/** Every case: each field in each of its distinct forms, out of place, and with a value outside its grammar. @returns {FieldCase[]} */
export function fieldCases() {
  return fieldRows().flatMap(({ canonical, forms, cls }) => {
    if (!MISPLACED[canonical]) throw new Error(`words-fields.mjs: the field "${canonical}" of suite/words.tsv has no place out of place; add one to MISPLACED`);
    const distinct = forms.map((form, i) => ({ form, lang: LANGUAGES[i] })).filter(({ form }, i) => forms.indexOf(form) === i);
    return /** @type {Array<['misplaced' | 'unreadable', typeof MISPLACED[string] | undefined]>} */ ([['misplaced', MISPLACED[canonical]], ['unreadable', UNREADABLE[canonical]]])
      .filter(([, place]) => place !== undefined)
      .flatMap(([how, place]) => distinct.map(({ form, lang }) => {
        const at = /** @type {NonNullable<typeof place>} */ (place)(form);
        return { id: `w:${how}-${wordTag(canonical)}-${lang}`, canonical, lang, form, how, cls, ...at };
      }));
  });
}

/** @returns {Vector[]} */
export function fieldVectors() {
  return fieldCases().map((c) => vector(c.id, c.how === 'misplaced' ? '3.4 Tokens out of place' : '3.4 The grammar of each value', 'delivery', c.files));
}
