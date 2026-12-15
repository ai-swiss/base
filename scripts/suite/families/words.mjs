// Family `w`: the reserved words in four languages (format 3.3 Reserved words exist in four languages). Each row of
// `suite/words.tsv` is put at its place in each of its forms; a form that is the English one again gives no second
// state. Then the matching rules: spaces and no-break spaces before the colon, the fold, and near misses; and each
// field line that is not read, by the class of its field (words-fields.mjs).

import { readFileSync } from 'node:fs';
import { rootFace, rule, rulesFace, vector, wayFace } from './uewn-common.mjs';
import { fieldVectors } from './words-fields.mjs';
import { PLACES } from './words-places.mjs';

/** @typedef {import('./uewn-common.mjs').Vector} Vector */

const CLAUSE = '3.3 Reserved words exist in four languages';
const LANGUAGES = ['en', 'fr', 'de', 'it'];
const WORDS = new URL('../../../suite/words.tsv', import.meta.url);

/** The words whose point shows in a delivery line (`candidate`, `replaced`, `uses`); the others show in facts lines. */
const DELIVERY = new Set(['Adopts', 'Applies to', 'Replaces', 'Follows']);

/** The canonical word in an id: its letters, lower case, joined by hyphens. @param {string} word */
const wordTag = (word) => word.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');

/**
 * The rows of `words.tsv`: the canonical word and its forms, in the order of LANGUAGES.
 * @returns {Array<{ canonical: string, forms: string[] }>}
 */
function rows() {
  const lines = readFileSync(WORDS, 'utf8').split('\n').filter((line) => line !== '' && !line.startsWith('#'));
  const header = lines[0].split('\t');
  const at = LANGUAGES.map((lang) => header.indexOf(lang));
  if (at.includes(-1) || header[0] !== 'canonical') throw new Error(`${WORDS.pathname}: the header lacks a column canonical, en, fr, de or it`);
  return lines.slice(1).map((line) => {
    const cells = line.split('\t');
    return { canonical: cells[0], forms: at.map((i) => cells[i]) };
  });
}

/** Every row in each of its distinct forms, at its place. @returns {Vector[]} */
function forms() {
  return rows().flatMap(({ canonical, forms: written }) => {
    const place = PLACES.get(canonical);
    if (!place) throw new Error(`words.mjs: the row "${canonical}" of words.tsv has no place; add one to words-places.mjs`);
    return written
      .map((form, i) => ({ form, lang: LANGUAGES[i] }))
      .filter(({ form, lang }) => lang === 'en' || form !== written[0])
      .map(({ form, lang }) => vector(`w:${wordTag(canonical)}-${lang}`, CLAUSE, DELIVERY.has(canonical) ? 'delivery' : 'facts', place(form)));
  });
}

/**
 * One `Use when:` line written in other ways, each row: id, the class of the vector, the line. A line that is not
 * read as the field is out by E220 where its words are a form, and a notice or nothing where they are not.
 * @type {Array<[string, import('./uewn-common.mjs').VectorClass, string]>}
 */
const SPELLINGS = [
  ['space-before-colon', 'facts', 'Quand : a guest asks for a room'],
  ['no-break-space-before-colon', 'facts', 'Quand\u00a0: a guest asks for a room'],
  ['narrow-no-break-space-before-colon', 'facts', 'Quand\u202f: a guest asks for a room'],
  ['two-spaces-before-colon', 'facts', 'Quand  : a guest asks for a room'],
  ['english-space-before-colon', 'facts', 'Use when : a guest asks for a room'],
  ['tab-before-colon', 'delivery', 'Quand\t: a guest asks for a room'],
  ['ideographic-space-before-colon', 'delivery', 'Quand\u3000: a guest asks for a room'],
  ['full-width-colon', 'facts', 'Quand\uff1a a guest asks for a room'],
  ['upper-case', 'facts', 'QUAND: a guest asks for a room'],
  ['lower-case', 'facts', 'use when: a guest asks for a room'],
  ['mixed-case-german', 'facts', 'wANN: a guest asks for a room'],
  ['fold-of-the-mark', 'facts', 'Use when: (SUIVIE SEULEMENT)'],
  ['mark-of-another-language', 'facts', 'Quando: (nur befolgt)'],
  ['near-miss-word', 'facts', 'Quand donc: a guest asks for a room'],
];

/** @returns {Vector[]} */
function spellings() {
  return [
    ...SPELLINGS.map(([id, cls, line]) => vector(`w:spelling-${id}`, CLAUSE, cls, { 'AGENTS.md': wayFace('Booking', `${line}\n`) })),
    vector('w:spelling-accent-left-out', CLAUSE, 'facts', { 'AGENTS.md': rulesFace(rule('Greet', 'Answer within a day.', 'Echeance: 2027-01-31\n')) }),
    vector('w:spelling-accent-upper-case', CLAUSE, 'facts', { 'AGENTS.md': rulesFace(rule('Greet', 'Answer within a day.', '\u00c9CH\u00c9ANCE: 2027-01-31\n\n')) }),
    vector('w:spelling-section-upper-case', CLAUSE, 'delivery', { 'AGENTS.md': rootFace(`\n## R\u00c8GLES\n${rule('Greet')}`) }),
    vector('w:spelling-flag-upper-case', CLAUSE, 'facts', { 'AGENTS.md': rulesFace(rule('Greet', 'Answer within a day.', 'PEUT \u00caTRE REMPLAC\u00c9E.\n\n')) }),
    vector('w:mixed-languages-in-one-face', CLAUSE, 'delivery', { 'AGENTS.md': rootFace(`\n## R\u00e8gles\n${rule('Greet')}\n## Arbeitsweisen\n\n### Booking\nQuando: a guest asks\n\nAsk for the dates first.\n`) }),
    vector('w:token-in-a-heading', '3.4 Tokens in a heading', 'delivery', { 'AGENTS.md': rulesFace(rule('Remplace: the old rule')) }),
    vector('w:token-out-of-place', '3.4 Tokens out of place', 'delivery', { 'AGENTS.md': rulesFace(rule('Greet', 'Answer within a day.\nGilt f\u00fcr: booking')) }),
  ];
}

/** @returns {Vector[]} */
export function vectors() {
  return [...forms(), ...spellings(), ...fieldVectors()];
}
