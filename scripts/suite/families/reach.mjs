// The family `q`, reach (MIGRATION 6, "New vector families"): each error code in force placed at each position of
// the base folder where it can stand, so the facts show its unit `out`, the gaps it causes and what stays sound;
// T13, an error with empty reach; the near misses of a face beside their repair; the plays of `need:B2-V09` and
// `need:B2-V08` on mounted folders; the resolver's case (b) of `need:B2-V03`.

import { AT, BASE, WRONG_PIN, join, mount, vector, withBytes } from './qdtp-base.mjs';
import { STAGE1, STAGE2, STAGE2_TEXT } from './reach-data.mjs';
import { STAGE2_TABLES, STAGE34 } from './reach-table.mjs';

/**
 * @typedef {import('./qdtp-base.mjs').Vector} Vector
 * @typedef {import('./qdtp-base.mjs').Change} Change
 */

const POSITIONS = /** @type {const} */ (['head', 'rule', 'way', 'part', 'skill', 'info']);

/** The codes whose unit the clause "The unit of a code, by place" gives, E324 and E325 included (its clause 6). */
const BY_PLACE = new Set(['E109', 'E111', 'E115', 'E209', 'E222', 'E300', 'E301', 'E302', 'E305', 'E306', 'E310',
  'E320', 'E324', 'E325']);
/** The codes that put out more than one unit (3.2, Containment). */
const CONTAINMENT = new Set(['E104', 'E260', 'E313', 'E314']);

/** The clause that decides the unit of a code. @param {string} code */
function clauseOf(code) {
  if (BY_PLACE.has(code)) return '3.2 The unit of a code, by place';
  if (CONTAINMENT.has(code)) return '3.2 Containment';
  if (code === 'E321' || code === 'E322') return '3.2 Mounted folders stay closed';
  return '3.2 Units';
}

/** @returns {Vector[]} the product of the codes and the positions */
function product() {
  const rows = { ...STAGE1, ...STAGE2_TEXT, ...STAGE2, ...STAGE2_TABLES, ...STAGE34 };
  return Object.entries(rows).flatMap(([code, row]) => POSITIONS.flatMap((at) => {
    const change = row[at];
    return change ? [vector(`q:${code}-${at}`, clauseOf(code), 'delivery', change)] : [];
  }));
}

/** A name of a class U character in a name, beside the text positions of E115 in the product. */
const E115_NAME = vector('q:E115-name', '3.2 The unit of a code, by place', 'delivery',
  { drop: ['kitchen/AGENTS.md'], add: { 'kitchen͸/AGENTS.md': BASE['kitchen/AGENTS.md'] } });
/** E222 on the `BASE:` line of the root face: unit `root`, the state is `none` (clause 7). */
const E222_ROOT = vector('q:E222-root', '3.2 The unit of a code, by place', 'delivery', { edit: [['AGENTS.md', 'BASE: 2.0.', 'BASE: 2.0']] });
/** E272 by its second form, `Record:` beside `Table:`, beside the form of the product (`Ranges:` without `Table:`). */
const E272_RECORD = vector('q:E272-info-record', '3.2 Units', 'delivery', AT.tableField(`Record: greet ${WRONG_PIN}`));

/**
 * T13: a refused reference in the prose of a rule puts nothing out; the state is `partial` and no `out` or `gap` line
 * is written. One per code of the resolver that a link can raise.
 * @returns {Vector[]}
 */
function t13() {
  /** @type {Array<[string, string]>} */
  const links = [['E209', '[x](/prices.md)'], ['E300', '[x](../x.md)'], ['E302', '[x](nowhere.md)'], ['E305', '[x](prices.md#Deposit)'],
    ['E306', '[x](prices.md#deposit[club])']];
  const one = links.map(([code, text]) => vector(`q:t13-${code}`, '3.2 The property of reach', 'delivery', AT.ruleText(`See ${text}.`)));
  const two = vector('q:t13-two-rules', '3.2 The property of reach', 'delivery',
    join(AT.ruleText('See [x](nowhere.md).'), { edit: [['reception/AGENTS.md', 'Sign the register.', 'Sign the [register](register.md).']] }));
  return [...one, two];
}

/** @type {Array<[string, Change, Change | null]>} a near miss of the root face, and its repair when it is no base */
const NEAR = [
  ['title-no-space', { edit: [['AGENTS.md', '# Hut', '#Hut']] }, null],
  ['title-no-mark', { edit: [['AGENTS.md', '# Hut', 'Hut']] }, null],
  ['title-level-2', { edit: [['AGENTS.md', '# Hut', '## Hut']] }, null],
  ['fence-before-title', { edit: [['AGENTS.md', '# Hut', '```\nx\n```\n# Hut']] }, AT.description('```\nx\n```')],
  ['text-before-title', { edit: [['AGENTS.md', '# Hut', 'Hello.\n# Hut']] }, { edit: [['AGENTS.md', '# Hut', '<!-- Hello. -->\n# Hut']] }],
  ['base-no-stop', { edit: [['AGENTS.md', 'BASE: 2.0.', 'BASE: 2.0']] }, null],
  ['base-no-colon', { edit: [['AGENTS.md', 'BASE: 2.0.', 'BASE 2.0.']] }, null],
  ['base-no-space', { edit: [['AGENTS.md', 'BASE: 2.0.', 'BASE:2.0.']] }, { edit: [['AGENTS.md', 'BASE: 2.0.', 'BASE:\t2.0.']] }],
  ['base-misspelt', { edit: [['AGENTS.md', 'BASE: 2.0.', 'BASES: 2.0.']] }, null],
  ['base-lower-case', { edit: [['AGENTS.md', 'BASE: 2.0.', 'Base: 2.0.']] }, null],
  ['base-in-description', { edit: [['AGENTS.md', 'BASE: 2.0.\n\nThe hut by the lake.', 'The hut by the lake.\nBASE: 2.0.']] },
    { edit: [['AGENTS.md', 'BASE: 2.0.\n', '\nBASE: 2.0.\n']] }],
  ['base-in-fence', { edit: [['AGENTS.md', 'BASE: 2.0.\n', '```\nBASE: 2.0.\n```\n']] }, null],
  ['part-title-no-mark', { edit: [['kitchen/AGENTS.md', '# Kitchen', 'Kitchen']] }, null],
  ['part-title-no-space', { edit: [['kitchen/AGENTS.md', '# Kitchen', '#Kitchen']] }, null],
];

/** @returns {Vector[]} the near misses of a face, each beside its repair; one repair is the base folder itself */
function nearMisses() {
  const clause = '3.4 A face';
  return [
    vector('q:near-repair-base', clause, 'delivery', {}),
    vector('q:near-repair-bom', clause, 'delivery', { add: { 'AGENTS.md': Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(BASE['AGENTS.md'])]) } }),
    ...NEAR.flatMap(([slug, miss, repair]) => [
      vector(`q:near-${slug}`, clause, 'delivery', miss),
      ...(repair ? [vector(`q:near-${slug}-repair`, clause, 'delivery', repair)] : []),
    ]),
  ];
}

/** A rule of the root that would reach every way of working below it by position, a package's included. */
const HOLDER_RULE = AT.ruleText('\n### When food is ordered\n\nWrite it down.');

/**
 * `need:B2-V09`: a folder that a `Mounts:` line names stays a package for withholding whatever breaks its own face
 * (E230, not UTF-8, renamed); `need:B2-V08`: a holder whose face cannot be read for its `Mounts:` line leaves its
 * package out by E322 and withheld; `need:B2-V03`: a reference into a folder that gap rule G4 covers is dark.
 * @returns {Vector[]}
 */
function plays() {
  const closed = '3.2 Mounted folders stay closed';
  const kitchen = (/** @type {string | Buffer} */ text) => ({ add: { 'kitchen/AGENTS.md': text } });
  const declared = BASE['kitchen/AGENTS.md'].replace('# Kitchen\n', '# Kitchen\nBASE: 2.0.\n');
  const desk = '# Desk\nBASE: 2.0.\n\n## Ways of working\n\n### Keys\nUse when: a key is asked for.\n\nGive it.\n';
  const holder = mount({ add: { 'reception/desk/AGENTS.md': desk } }, { folder: 'reception/desk', holder: 'reception/AGENTS.md', anchor: '# Reception\n', declare: false });
  const g4 = '3.2 The resolver in stratum 3b has three outcomes';
  const renamed = { drop: ['kitchen/AGENTS.md'], add: { 'kitchen/Agents.md': BASE['kitchen/AGENTS.md'] } };
  return [
    vector('q:v09-sound', closed, 'delivery', mount(HOLDER_RULE)),
    vector('q:v09-e230', closed, 'delivery', mount(join(HOLDER_RULE, kitchen(declared.replace('# Kitchen\n', 'Kitchen\n'))), { declare: false })),
    vector('q:v09-not-utf8', closed, 'delivery', mount(join(HOLDER_RULE, kitchen(withBytes(declared, 'Order on', [...Buffer.from('Order on'), 0xff]))), { declare: false })),
    vector('q:v09-renamed', closed, 'delivery', join(HOLDER_RULE, AT.head(`Mounts: kitchen ${WRONG_PIN}`), { drop: ['kitchen/AGENTS.md'], add: { 'kitchen/Agents.md': declared } })),
    vector('q:v08-sound', closed, 'delivery', holder),
    vector('q:v08-holder-unread', closed, 'delivery', join(holder, { add: { 'reception/AGENTS.md': Buffer.from([0x23, 0x20, 0x52, 0xff, 0x0a]) } })),
    vector('q:v08-line-unread', closed, 'delivery', { add: { 'reception/desk/AGENTS.md': desk } }),
    vector('q:v03-adopts', g4, 'delivery', join(renamed, AT.head('Adopts: kitchen'))),
    vector('q:v03-link', g4, 'delivery', join(renamed, AT.wayText('See [Kitchen](kitchen/AGENTS.md).'))),
    vector('q:v03-follows', g4, 'delivery', join(renamed, AT.wayField('Follows: kitchen/order'))),
    vector('q:v03-scope', g4, 'delivery', join(renamed, AT.ruleField('Applies to: kitchen/order'))),
  ];
}

/** @returns {Vector[]} */
export function vectors() {
  return [...product(), E115_NAME, E222_ROOT, E272_RECORD, ...t13(), ...nearMisses(), ...plays()];
}
