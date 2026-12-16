// Family `u`, the forms: normalisation form C and the compatibility fold in names and in text, case folding with no
// locale, the joiners and the byte order mark. Each row is one state; the reader's facts say what it raises.

import { rootFace, rule, rulesFace, skillFile, vector } from './uewn-common.mjs';

/** @typedef {import('./uewn-common.mjs').Vector} Vector */

const NAMES = '3.1 Names';
const TEXT = '3.1 Text';
const NORMALISER = "3.3 A reader normalises with the suite's tables, never with its runtime's";

/**
 * Names, each row: id, whether a finding is expected (the class of the vector), the paths of the state.
 * @type {Array<[string, boolean, string[]]>}
 */
const NAME_ROWS = [
  ['name-nfc-composed', false, ['caf\u00e9.md']],
  ['name-nfc-decomposed', true, ['cafe\u0301.md']],
  ['name-nfc-decomposed-folder', true, ['cafe\u0301/note.md', 'cafe\u0301/list.md']],
  ['name-singleton-angstrom', true, ['\u212b.md']],
  ['name-singleton-ohm', true, ['\u2126.md']],
  ['name-singleton-kelvin', true, ['\u212a.md']],
  ['name-composition-exclusion', true, ['\u0958.md']],
  ['name-hangul-syllable', false, ['\uac00.md']],
  ['name-hangul-jamo', true, ['\u1100\u1161.md']],
  ['name-marks-canonical-order', false, ['\u1ea1\u0307.md']],
  ['name-marks-wrong-order', true, ['a\u0307\u0323.md']],
  ['name-compatibility-alone', false, ['\ufb01le.md']],
  ['name-private-use', false, ['\ue000.md']],
  ['name-replacement-character', true, ['a\ufffdb.md']],
  ['name-joiner-between-letters', true, ['\u0645\u200d\u06cc.md']],
  ['name-fold-ligature', true, ['\ufb01le.md', 'file.md']],
  ['name-fold-fullwidth', true, ['\uff21.md', 'a.md']],
  ['name-fold-superscript', true, ['x\u00b2.md', 'x2.md']],
  ['name-fold-circled-digit', true, ['\u2460.md', '1.md']],
  ['name-fold-fraction', true, ['\u00bd.md', '1\u20442.md']],
  ['name-fold-roman-numeral', true, ['\u216b.md', 'xii.md']],
  ['name-fold-ascii-case', true, ['Notes.md', 'notes.md']],
  ['name-fold-sharp-s', true, ['Stra\u00dfe.md', 'STRASSE.md']],
  ['name-fold-capital-sharp-s', true, ['\u1e9e.md', 'ss.md']],
  ['name-fold-final-sigma', true, ['\u039f\u0394\u039f\u03a3.md', '\u03bf\u03b4\u03bf\u03c2.md']],
  ['name-fold-ff-ligature', true, ['\ufb00.md', 'FF.md']],
  ['name-fold-cherokee', true, ['\u13a0.md', '\uab70.md']],
  ['name-fold-titlecase-digraph', true, ['\u01c5.md', 'd\u017e.md']],
  ['name-fold-turkish-dotted-capital', true, ['\u0130.md', 'i\u0307.md']],
  ['name-fold-turkish-dotted-not-i', false, ['\u0130.md', 'i.md']],
  ['name-fold-turkish-dotless-not-i', false, ['\u0131.md', 'I.md']],
  ['name-near-fullwidth-agents', true, ['docs/\uff21\uff27\uff25\uff2e\uff34\uff33.md']],
  ['name-near-fullwidth-skill', true, ['\uff33\uff2b\uff29\uff2c\uff2c.md']],
  ['name-fullwidth-extension', true, ['notes.\uff4d\uff44']],
  ['name-fullwidth-full-stop', true, ['docs/AGENTS\uff0emd']],
];

/**
 * Texts of a rule of the root face, each row: id, the clause, whether a finding is expected, the rule's line.
 * @type {Array<[string, string, boolean, string]>}
 */
const RULE_TEXT_ROWS = [
  ['text-joiner-emoji-family', TEXT, false, 'Welcome \u{1f469}\u200d\u{1f469}\u200d\u{1f467} at the door.'],
  ['text-non-joiner-persian', TEXT, false, 'Say \u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645 to the guest.'],
  ['text-joiner-between-ascii', TEXT, true, 'Say a\u200db to the guest.'],
  ['text-non-joiner-line-start', TEXT, true, '\u200c\u0645\u06cc to the guest.'],
  ['text-joiner-line-end', TEXT, true, 'Say \u0645\u06cc\u200d'],
  ['text-joiner-doubled', TEXT, true, 'Say \u0645\u200d\u200d\u06cc to the guest.'],
  ['text-joiner-beside-ascii-space', TEXT, true, 'Say \u0645\u200d to the guest.'],
  ['text-joiner-beside-class-u', TEXT, true, 'Say \u0645\u200d\u0378 to the guest.'],
  ['text-joiner-beside-control', TEXT, true, 'Say \u0645\u200d\u0085 to the guest.'],
  ['text-nfc-composed', NORMALISER, false, 'Serve the caf\u00e9 at seven.'],
  ['text-nfc-decomposed', NORMALISER, true, 'Serve the cafe\u0301 at seven.'],
  ['text-nfc-singleton-kelvin', NORMALISER, true, 'Keep the wine at 285 \u212a.'],
  ['text-nfc-composition-exclusion', NORMALISER, true, 'Write \u0958 on the card.'],
  ['text-nfc-hangul-jamo', NORMALISER, true, 'Write \u1100\u1161 on the card.'],
  ['text-nfc-hangul-syllable', NORMALISER, false, 'Write \uac00 on the card.'],
  ['text-nfc-marks-wrong-order', NORMALISER, true, 'Write a\u0307\u0323 on the card.'],
  ['text-nfc-marks-canonical-order', NORMALISER, false, 'Write \u1ea1\u0307 on the card.'],
  ['text-nfc-compatibility-kept', NORMALISER, false, 'Write \ufb01le \u2116 5 and x\u00b2 on the card.'],
  ['text-nfc-annex-mark', NORMALISER, false, 'Write a\u1acf on the card.'],
  ['text-nfc-run-cut-by-class-u', NORMALISER, true, 'Write e\u0378\u0301 on the card.'],
];

/** Decomposed text in each other place, where the unit of E109 differs or a notice stands in its place. */
const DECOMPOSED = 'The cafe\u0301 opens at seven.';

/** @returns {Vector[]} */
function decomposedByPlace() {
  const table = '# Prices\n\n## Deposit\n\nTable: guests\n\n| guests | deposit |\n|---|---|\n';
  const declared = rootFace().replace('2.0.', '2.0. Views: pages-3.');
  return [
    vector('u:nfc-decomposed-face-description', NORMALISER, 'delivery', { 'AGENTS.md': rootFace(`\n${DECOMPOSED}\n`) }),
    vector('u:nfc-decomposed-skill-body', NORMALISER, 'delivery', { 'booking/SKILL.md': skillFile('booking', `\n${DECOMPOSED}\n`) }),
    vector('u:nfc-decomposed-information-text', NORMALISER, 'facts', { 'notes.md': `# Notes\n\n${DECOMPOSED}\n` }),
    vector('u:nfc-decomposed-table-row', NORMALISER, 'delivery', { 'prices.md': `${table}| 10 | cafe\u0301 |\n` }),
    vector('u:nfc-decomposed-view', NORMALISER, 'facts', { 'AGENTS.md': declared, 'INDEX.md': `<!-- BASE view pages-3 -->\n${DECOMPOSED}\n` }),
    vector('u:nfc-run-cut-by-class-u-information', NORMALISER, 'facts', { 'notes.md': '# Notes\n\nWrite e\u0378\u0301 on the card.\n' }),
  ];
}

/** @returns {Vector[]} */
function byteOrderMarks() {
  return [
    vector('u:text-bom-offset-zero-face', TEXT, 'facts', { 'AGENTS.md': `\ufeff${rootFace()}` }),
    vector('u:text-bom-offset-zero-skill', TEXT, 'facts', { 'booking/SKILL.md': `\ufeff${skillFile('booking', '\nTake the booking.\n')}` }),
    vector('u:text-bom-offset-zero-information', TEXT, 'facts', { 'notes.md': '\ufeff# Notes\n\nOpen at seven.\n' }),
    vector('u:text-bom-second-line', TEXT, 'delivery', { 'AGENTS.md': rootFace('\ufeffThe front desk.\n') }),
    vector('u:text-bom-twice-at-start', TEXT, 'delivery', { 'AGENTS.md': `\ufeff\ufeff${rootFace()}` }),
  ];
}

/** The vectors of names, of characters in text and of normalisation form C. @returns {Vector[]} */
export function forms() {
  return [
    ...NAME_ROWS.map(([id, finding, paths]) => vector(`u:${id}`, NAMES, finding ? 'delivery' : 'facts', Object.fromEntries(paths.map((p) => [p, '# Note\n'])))),
    ...RULE_TEXT_ROWS.map(([id, clause, finding, text]) => vector(`u:${id}`, clause, finding ? 'delivery' : 'facts', { 'AGENTS.md': rulesFace(rule('Greet', text)) })),
    ...decomposedByPlace(),
    ...byteOrderMarks(),
  ];
}
