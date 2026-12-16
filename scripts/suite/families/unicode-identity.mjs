// Family `u`, identity: slugs and keys by the three functions (fold, key, slug), a section title known through its
// fold, and the `base` line: v(S), the greatest age among the characters of S that the table holds, and u(S), the
// number of characters that it does not hold.

import { rule, rulesFace, rootFace, vector } from './uewn-common.mjs';

/** @typedef {import('./uewn-common.mjs').Vector} Vector */

const FUNCTIONS = '3.3 The three functions';
const BASE_LINE = '3.3 The facts name the table they needed';

/**
 * Headings of rules, each row: id, whether a finding is expected, the titles of the rules. The first eight are the
 * rows of the table of 3.3, The three functions.
 * @type {Array<[string, boolean, string[]]>}
 */
const SLUG_ROWS = [
  ['slug-punctuation', false, ['When a "group" books (10+)!']],
  ['slug-sharp-s-and-umlaut', false, ['\u00dcber 16 Jahre: Stra\u00dfe']],
  ['slug-vulgar-fraction', false, ['When \u00bd price']],
  ['slug-superscript', false, ['When x\u00b2']],
  ['slug-ideographs', false, ['\u6771\u4eac \u306e rule']],
  ['slug-spaces-and-underscore', false, ['Ways  of_working']],
  ['slug-ligature-and-numero', false, ['\ufb01le \u21165']],
  ['slug-empty', true, ['???']],
  ['slug-joiner-ends-a-run', false, ['\u00e9\u200d\u00e9']],
  ['slug-final-sigma', false, ['\u039f\u0394\u039f\u03a3']],
  ['slug-turkish-dotted-capital', false, ['\u0130stanbul']],
  ['slug-turkish-dotless', false, ['\u0131 and I']],
  ['slug-titlecase-digraph', false, ['\u01c5emal']],
  ['slug-fullwidth', false, ['\uff26\uff55\uff4c\uff4c width']],
  ['slug-roman-numeral', false, ['Room \u216b']],
  ['slug-arabic-indic-digits', false, ['Room \u0661\u0662\u0663']],
  ['slug-symbols-cut-runs', false, ['Price\u20ac10\u00a7\u00b0C']],
  ['slug-private-use-cuts', false, ['a\ue000b']],
  ['slug-twice-by-sharp-s', true, ['Stra\u00dfe', 'STRASSE']],
  ['slug-twice-by-ligature', true, ['\ufb01le', 'file']],
  ['slug-twice-by-final-sigma', true, ['\u03bf\u03b4\u03bf\u03c2', '\u039f\u0394\u039f\u03a3']],
  ['slug-twice-by-fullwidth', true, ['\uff21', 'a']],
  ['slug-twice-by-capital-sharp-s', true, ['\u1e9e', 'ss']],
  ['slug-turkish-dotted-not-i', false, ['\u0130', 'i']],
];

/** @returns {Vector[]} */
function slugs() {
  /** @param {string} title */
  const asRule = (title) => rule(title);
  return [
    ...SLUG_ROWS.map(([id, finding, titles]) => vector(`u:${id}`, FUNCTIONS, finding ? 'delivery' : 'facts', { 'AGENTS.md': rulesFace(...titles.map(asRule)) })),
    vector('u:slug-link-by-fold', FUNCTIONS, 'facts', { 'AGENTS.md': rulesFace(rule('Stra\u00dfe'), rule('Greet', 'Read [the street rule](#strasse) first.')) }),
    vector('u:slug-link-as-written-refused', FUNCTIONS, 'delivery', { 'AGENTS.md': rulesFace(rule('Stra\u00dfe'), rule('Greet', 'Read [the street rule](#stra\u00dfe) first.')) }),
    vector('u:key-section-fullwidth', FUNCTIONS, 'delivery', { 'AGENTS.md': rootFace(`\n## \uff32\uff35\uff2c\uff25\uff33\n${rule('Greet')}`) }),
    vector('u:key-section-upper-case', FUNCTIONS, 'delivery', { 'AGENTS.md': rootFace(`\n## WAYS OF WORKING\n\n### Booking\n\nAsk for the dates first.\n`) }),
  ];
}

/** One character of each age of the table (class L where the age has one), put in the carried text of a note. */
const AGES = /** @type {Array<[string, number]>} */ ([
  ['1.1.0', 0x00e9], ['2.0.0', 0x0f00], ['2.1.0', 0x20ac], ['3.0.0', 0x01f6], ['3.1.0', 0x03f4], ['3.2.0', 0x0220],
  ['4.0.0', 0x0221], ['4.1.0', 0x0237], ['5.0.0', 0x0242], ['5.1.0', 0x0370], ['5.2.0', 0x0524], ['6.0.0', 0x0526],
  ['6.1.0', 0x1f600], ['6.2.0', 0x20ba], ['6.3.0', 0x061c], ['7.0.0', 0x037f], ['8.0.0', 0x08b3], ['9.0.0', 0x08b6],
  ['10.0.0', 0x0860], ['11.0.0', 0x0560], ['12.0.0', 0x0e86], ['12.1.0', 0x32ff], ['13.0.0', 0x08be],
  ['14.0.0', 0x0870], ['15.0.0', 0x1123f], ['15.1.0', 0x2ebf0], ['16.0.0', 0x1c89], ['17.0.0', 0x088f],
]);

/** @param {string} text @returns {Record<string, string>} */
const note = (text) => ({ 'notes.md': `# Notes\n\n${text}\n` });

/** @returns {Vector[]} */
function baseLines() {
  const ch = String.fromCodePoint;
  return [
    ...AGES.map(([age, cp]) => vector(`u:base-age-${age.replaceAll('.', '-')}`, BASE_LINE, 'facts', note(`Write ${ch(cp)} on the card.`))),
    vector('u:base-ascii-only', BASE_LINE, 'facts', {}),
    vector('u:base-greatest-of-one-file', BASE_LINE, 'facts', note(`Write ${ch(0x1c89)}, ${ch(0x1f600)} and \u00e9.`)),
    vector('u:base-greatest-of-several-files', BASE_LINE, 'facts', { ...note('Write \u00e9.'), 'menu.md': `# Menu\n\n${ch(0x1123f)} and ${ch(0x0870)}.\n` }),
    vector('u:base-age-from-a-name', BASE_LINE, 'facts', { [`${ch(0x1c89)}.md`]: '# Note\n' }),
    vector('u:base-age-from-a-face', BASE_LINE, 'facts', { 'AGENTS.md': rulesFace(rule(`Greet ${ch(0x1f600)}`)) }),
    vector('u:base-not-from-a-file-not-md', BASE_LINE, 'facts', { 'card.txt': `${ch(0x088f)} and \u0378\n` }),
    vector('u:base-view', BASE_LINE, 'facts', { 'AGENTS.md': rootFace().replace('2.0.', '2.0. Views: pages-3.'), 'INDEX.md': `<!-- BASE view pages-3 -->\n${ch(0x088f)} and \u0378\n` }),
    vector('u:base-unheld-one', BASE_LINE, 'facts', note('Write \u0378 on the card.')),
    vector('u:base-unheld-two-on-a-line', BASE_LINE, 'facts', note('Write \u0378 and \ufdd0 on the card.')),
    vector('u:base-unheld-one-twice', BASE_LINE, 'facts', note('Write \u0378 and \u0378 on the card.')),
    vector('u:base-unheld-in-three-places', BASE_LINE, 'delivery', {
      ...note('Write \u0378 on the card.'), 'a\u{1fffe}.md': '# Note\n', 'AGENTS.md': rulesFace(rule('Greet', 'Say \ufdd0 to the guest.')),
    }),
    vector('u:base-annex-and-unheld', BASE_LINE, 'facts', note(`Write ${ch(0x088f)} and \u0378 on the card.`)),
    vector('u:base-annex-in-a-folder-name', BASE_LINE, 'facts', { [`${ch(0x10940)}/note.md`]: '# Note\n' }),
  ];
}

/** The vectors of slugs, keys and the `base` line. @returns {Vector[]} */
export function identity() {
  return [...slugs(), ...baseLines()];
}
