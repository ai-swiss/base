// Family `u`, the matrix: characters of each class put in each place a state can hold them. What a character raises
// is decided by its class and its place (3.1 Names, 3.1 Text, 3.2 The unit of a code, by place, 3.3 Class U); the
// facts say which, so the matrix names only the samples and the places, never the expected codes.

import { cpTag, rootFace, rule, rulesFace, skillFile, vector, wayFace } from './uewn-common.mjs';

/**
 * The kind of a sample: `U` a code point the table does not hold; `ignorable` a reserved default-ignorable code point
 * (treated as class I); `I` a held invisible character; `annex` a character the 17.0.0 annex holds and the 16.0.0
 * table does not.
 * @typedef {'U' | 'ignorable' | 'I' | 'annex'} Kind
 * @typedef {{ cp: number, kind: Kind }} Sample
 * @typedef {{ name: string, clause: string, carried: boolean, build: (s: string, held: boolean) => Record<string, string> }} Place
 */

/** Samples put in every place: one or two of each kind. */
const FULL = /** @type {Sample[]} */ ([
  { cp: 0x0378, kind: 'U' }, // unassigned, in the Greek block
  { cp: 0x1fffe, kind: 'U' }, // a noncharacter above the BMP
  { cp: 0xe0000, kind: 'ignorable' },
  { cp: 0x0007, kind: 'I' }, // a control (Cc)
  { cp: 0x200b, kind: 'I' }, // zero-width space (Cf)
  { cp: 0x202e, kind: 'I' }, // right-to-left override (Cf), which reorders what a person sees
  { cp: 0xe0041, kind: 'I' }, // a tag character, which hides text from a person and not from a model
  { cp: 0x088f, kind: 'annex' },
]);

/** Samples put in three places only: the rest of each kind. */
const WIDE = /** @type {Sample[]} */ ([
  { cp: 0xfdd0, kind: 'U' }, { cp: 0xffff, kind: 'U' }, { cp: 0x10ffff, kind: 'U' }, { cp: 0x2fffd, kind: 'U' },
  { cp: 0x2065, kind: 'ignorable' }, { cp: 0xfff0, kind: 'ignorable' }, { cp: 0xe0fff, kind: 'ignorable' },
  { cp: 0x007f, kind: 'I' }, { cp: 0x0085, kind: 'I' }, { cp: 0x00ad, kind: 'I' }, { cp: 0x061c, kind: 'I' },
  { cp: 0x180e, kind: 'I' }, { cp: 0x200e, kind: 'I' }, { cp: 0x2028, kind: 'I' }, { cp: 0x2029, kind: 'I' },
  { cp: 0x2066, kind: 'I' }, { cp: 0xfeff, kind: 'I' }, { cp: 0xfff9, kind: 'I' }, { cp: 0x1d173, kind: 'I' },
  { cp: 0x1acf, kind: 'annex' }, { cp: 0x20c1, kind: 'annex' }, { cp: 0x10940, kind: 'annex' }, { cp: 0x11b60, kind: 'annex' },
]);

const NAMES = '3.1 Names';
const BY_PLACE = '3.2 The unit of a code, by place';
const CARRIED = '3.2 The rule of carried text';
const TABLE = '# Prices\n\n## Deposit\n\nTable: guests\n\n| guests | deposit |\n|---|---|\n';

/** Every place a character can stand in, each with the clause that decides it there. */
const PLACES = /** @type {Place[]} */ ([
  { name: 'name-file', clause: NAMES, carried: false, build: (s) => ({ [`docs/a${s}b.md`]: '# Note\n' }) },
  { name: 'name-folder', clause: NAMES, carried: false, build: (s) => ({ [`a${s}b/note.md`]: '# Note\n' }) },
  { name: 'part-title', clause: BY_PLACE, carried: false, build: (s) => ({ 'desk/AGENTS.md': `# Desk${s}\n` }) },
  { name: 'rule-heading', clause: BY_PLACE, carried: false, build: (s) => ({ 'AGENTS.md': rulesFace(rule(`Be${s}kind`)) }) },
  { name: 'rule-text', clause: BY_PLACE, carried: false, build: (s) => ({ 'AGENTS.md': rulesFace(rule('Be kind', `Answer${s} within a day.`)) }) },
  { name: 'way-field', clause: BY_PLACE, carried: false, build: (s) => ({ 'AGENTS.md': wayFace('Booking', `Use when: a guest${s} asks\n`) }) },
  // The target exists only where its name is sound, so that a character the table holds leaves a link that resolves.
  {
    name: 'link-destination', clause: BY_PLACE, carried: false,
    build: (s, held) => ({ 'AGENTS.md': rulesFace(rule('Be kind', `See [the list](a${s}b.md).`)), ...(held ? { [`a${s}b.md`]: '# List\n' } : {}) }),
  },
  { name: 'skill-body', clause: BY_PLACE, carried: false, build: (s) => ({ 'booking/SKILL.md': skillFile('booking', `\nTake${s} the booking.\n`) }) },
  { name: 'examples-line', clause: BY_PLACE, carried: false, build: (s) => ({ 'examples.md': `# Examples\n\n- We are${s} eleven => none\n` }) },
  { name: 'table-row', clause: BY_PLACE, carried: false, build: (s) => ({ 'prices.md': `${TABLE}| 10 | a${s}b |\n` }) },
  { name: 'face-description', clause: CARRIED, carried: true, build: (s) => ({ 'AGENTS.md': rootFace(`\nThe front${s} desk.\n`) }) },
  { name: 'information-text', clause: CARRIED, carried: true, build: (s) => ({ 'notes.md': `# Notes\n\nThe front${s} desk.\n` }) },
  { name: 'information-heading', clause: CARRIED, carried: true, build: (s) => ({ 'notes.md': `# Notes\n\n## Front${s} desk\n\nOpen at seven.\n` }) },
  { name: 'view', clause: BY_PLACE, carried: true, build: (s) => ({ 'AGENTS.md': rootFace().replace('2.0.', '2.0. Views: pages-3.'), 'INDEX.md': `<!-- BASE view pages-3 -->\nThe front${s} desk.\n` }) },
]);

/** The places the wide samples go to: a name, a line of an item, carried text. */
const WIDE_PLACES = new Set(['name-file', 'rule-text', 'information-text']);

/**
 * The vector of one sample in one place. An annex character is held by the full table: its point is the `base`
 * line (v(S) is 17.0.0) and the absence of a finding, so it is named by the clause of the annex.
 * @param {Sample} sample
 * @param {Place} place
 */
function placed(sample, place) {
  const annex = sample.kind === 'annex';
  const clause = annex ? '3.3 The table is cumulative and says which class it means' : place.clause;
  const notice = annex || place.carried && (sample.kind === 'U' || place.name !== 'face-description');
  const view = place.name === 'view';
  return vector(`u:${place.name}-${cpTag(sample.cp)}`, clause, notice || view ? 'facts' : 'delivery', place.build(String.fromCodePoint(sample.cp), annex));
}

/** The matrix: every full sample in every place, every wide sample in three. */
export function matrix() {
  return [
    ...PLACES.flatMap((place) => FULL.map((sample) => placed(sample, place))),
    ...PLACES.filter((place) => WIDE_PLACES.has(place.name)).flatMap((place) => WIDE.map((sample) => placed(sample, place))),
  ];
}
