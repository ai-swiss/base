// The family `d`, place delivery (MIGRATION 6, "New vector families"): rules by place (a rule with no scope line is
// delivered to every delivery target of its part and below), parts as delivery targets, `Adopts:` of a part and of a
// rule, `Applies to:` scopes, `Replaces:`, and packages (a rule of a holder never reaches inside a package). Each
// vector is the folder below plus one or two lines, and its point is in the `candidate`, `delivered` and `replaced`
// lines.

import { BASE, WRONG_PIN, join, mount, vector } from './qdtp-base.mjs';

/**
 * @typedef {import('./qdtp-base.mjs').Vector} Vector
 * @typedef {import('./qdtp-base.mjs').Change} Change
 */

const DESK = 'reception/desk/AGENTS.md';

/** @type {Readonly<Record<string, string>>} the base folder with a `## Rules` section in every face, and a part `reception/desk` below `reception` */
const PLACE = Object.freeze({
  ...BASE,
  'kitchen/AGENTS.md': '# Kitchen\n\n## Rules\n\n## Ways of working\n\n### Order\nUse when: food is ordered.\n\nOrder on Monday.\n',
  [DESK]: '# Desk\n\n## Rules\n\n## Ways of working\n\n### Keys\nUse when: a key is asked for.\n\nGive it.\n',
});

/** The anchor after which the head lines of a face stand. @param {string} face */
const headAnchor = (face) => `${PLACE[face].split('\n')[0]}\n`;

/**
 * A rule at the top of the `## Rules` section of a face.
 * @param {string} face @param {string} title @param {string} [fields]
 * @returns {Change}
 */
export const rule = (face, title, fields = '') => {
  const block = fields ? `${fields}\n` : '';
  return { edit: [[face, '## Rules\n\n', `## Rules\n\n### ${title}\n${block}\nDo it.\n\n`]] };
};
/**
 * A way of working at the top of the `## Ways of working` section of a face.
 * @param {string} face @param {string} title @param {string} fields @param {string} [text]
 * @returns {Change}
 */
export const way = (face, title, fields, text = 'Work.') => ({ edit: [[face, '## Ways of working\n\n', `## Ways of working\n\n### ${title}\n${fields}\n\n${text}\n\n`]] });
/** A line in the head of a face. @param {string} face @param {string} line @returns {Change} */
const head = (face, line) => ({ edit: [[face, headAnchor(face), `${headAnchor(face)}${line}\n`]] });
/** A field under the heading of the rule of `reception` or of the root. @param {string} face @param {string} line @returns {Change} */
const field = (face, line) => {
  const heading = face === 'AGENTS.md' ? '### When a guest writes\n' : '### When a key is lent\n';
  return { edit: [[face, heading, `${heading}${line}\n`]] };
};
/** The root rule made replaceable. */
const MAY = field('AGENTS.md', 'May be replaced.');

/** @type {Array<[string, Change]>} rules by place and parts as delivery targets */
const BY_PLACE = [
  ['base', {}],
  ['kitchen-rule', rule('kitchen/AGENTS.md', 'When food runs out')],
  ['desk-rule', rule(DESK, 'When the desk opens')],
  ['two-rules-one-part', join(rule('kitchen/AGENTS.md', 'When food runs out'), rule('kitchen/AGENTS.md', 'When food is late'))],
  ['part-with-no-way', { add: { 'cellar/AGENTS.md': '# Cellar\n\nWine.\n' } }],
  ['part-with-rules-only', { add: { 'cellar/AGENTS.md': '# Cellar\n\n## Rules\n\n### When wine is taken\n\nNote it.\n' } }],
  ['part-below-plain-folder', { add: { 'wing/annex/AGENTS.md': '# Annex\n\n## Ways of working\n\n### Clean\nUse when: a room is free.\n\nClean.\n' } }],
  ['skill-below-plain-folder', { add: { 'reception/forms/lost/SKILL.md': '---\nname: lost\ndescription: Something is lost.\n---\n# Lost\n\nAsk.\n' } }],
  ['skill-in-root', { add: { 'help/SKILL.md': '---\nname: help\ndescription: A guest needs help.\n---\n# Help\n\nHelp.\n' } }],
  ['followed-only-way-of-part', way('kitchen/AGENTS.md', 'Knives', 'Use when: (followed only)')],
  ['way-followed-by-other-part', join(way('kitchen/AGENTS.md', 'Knives', 'Use when: (followed only)'), way(DESK, 'Cut', 'Use when: a cake comes.\nFollows: ../../kitchen/knives'))],
  ['empty-part-face', { add: { 'cellar/AGENTS.md': '# Cellar\n' } }],
  ['rule-may-be-replaced-alone', MAY],
  ['rule-in-part-and-root', join(rule('kitchen/AGENTS.md', 'When food runs out'), rule('AGENTS.md', 'When it rains'))],
];

/** @type {Array<[string, string, string]>} scope lines: the face of the rule, the line, the slug */
const SCOPES = [
  ['AGENTS.md', 'kitchen', 'root-to-part'], ['AGENTS.md', 'reception', 'root-to-part-with-children'],
  ['AGENTS.md', 'reception/desk', 'root-to-deep-part'], ['AGENTS.md', 'greet', 'root-to-way'],
  ['AGENTS.md', 'tone', 'root-to-followed-only'], ['AGENTS.md', 'kitchen/order', 'root-to-way-of-part'],
  ['AGENTS.md', 'reception/booking', 'root-to-skill'], ['AGENTS.md', 'reception/booking#tool-quote', 'root-to-tool'],
  ['AGENTS.md', 'prices.md', 'root-to-information'], ['AGENTS.md', 'prices.md#deposit', 'root-to-table'],
  ['AGENTS.md', 'prices.md#notes', 'root-to-unused-passage'], ['AGENTS.md', 'prices.md#prices', 'root-to-passage-holding-table'],
  ['AGENTS.md', 'reception/desk/keys', 'root-to-deep-way'], ['AGENTS.md', 'kitchen/AGENTS.md', 'root-to-part-by-its-face'],
  ['AGENTS.md', 'reception/booking/SKILL.md', 'root-to-skill-by-its-file'], ['AGENTS.md', 'kitchen#ways-of-working', 'root-to-part-by-a-section'],
  ['reception/AGENTS.md', 'booking', 'part-to-skill'], ['reception/AGENTS.md', 'desk', 'part-to-child'],
  ['reception/AGENTS.md', 'desk/keys', 'part-to-way-of-child'], ['reception/AGENTS.md', 'booking#tool-quote', 'part-to-tool'],
  ['reception/AGENTS.md', 'booking/quote.py', 'part-to-script'],
];

/** @returns {Vector[]} rules by place, then scope lines */
function placeAndScope() {
  const clause = '3.6 What is delivered';
  return [
    ...BY_PLACE.map(([slug, change]) => vector(`d:${slug}`, clause, 'delivery', change, PLACE)),
    ...SCOPES.map(([face, target, slug]) => vector(`d:scope-${slug}`, clause, 'delivery', field(face, `Applies to: ${target}`), PLACE)),
    vector('d:scope-two-lines', clause, 'delivery', join(field('AGENTS.md', 'Applies to: kitchen'), field('AGENTS.md', 'Applies to: greet')), PLACE),
    vector('d:scope-same-line-twice', clause, 'delivery', join(field('AGENTS.md', 'Applies to: greet'), field('AGENTS.md', 'Applies to: greet')), PLACE),
    vector('d:scope-way-and-its-follower', clause, 'delivery', join(field('AGENTS.md', 'Applies to: greet'),
      way('AGENTS.md', 'Welcome', 'Use when: a group arrives.\nFollows: greet')), PLACE),
    vector('d:scope-tool-cited-by-other-part', clause, 'delivery', join(field('AGENTS.md', 'Applies to: reception/booking#tool-quote'),
      { edit: [['kitchen/AGENTS.md', 'Order on Monday.', 'Order on Monday. See [quote](../reception/booking#tool-quote).']] }), PLACE),
    vector('d:scope-way-whose-tool-is-cited', clause, 'delivery', join(field('AGENTS.md', 'Applies to: reception/booking'),
      { edit: [['kitchen/AGENTS.md', 'Order on Monday.', 'Order on Monday. See [quote](../reception/booking#tool-quote).']] }), PLACE),
    vector('d:scope-information-used-whole', clause, 'delivery', join(field('AGENTS.md', 'Applies to: prices.md#deposit'),
      { edit: [['kitchen/AGENTS.md', 'Order on Monday.', 'Order on Monday. See [prices](../prices.md).']] }), PLACE),
    vector('d:scope-row-cited', clause, 'delivery', join(field('AGENTS.md', 'Applies to: prices.md#deposit'),
      { edit: [['kitchen/AGENTS.md', 'Order on Monday.', 'Order on Monday. See [club](../prices.md#deposit[club,12]).']] }), PLACE),
  ];
}

/** @type {Array<[string, Change]>} adoption */
const ADOPTS = [
  ['part-adopts-sibling', head('kitchen/AGENTS.md', 'Adopts: ../reception')],
  ['part-adopts-rule', head('kitchen/AGENTS.md', 'Adopts: ../reception#when-a-key-is-lent')],
  ['root-adopts-part-below', join(rule('kitchen/AGENTS.md', 'When food runs out'), head('AGENTS.md', 'Adopts: kitchen'))],
  ['deep-part-adopts', join(rule('kitchen/AGENTS.md', 'When food runs out'), head(DESK, 'Adopts: ../../kitchen'))],
  ['adopts-skips-scoped-rule', join(field('reception/AGENTS.md', 'Applies to: booking'), rule('reception/AGENTS.md', 'When a guest leaves'),
    head('kitchen/AGENTS.md', 'Adopts: ../reception'))],
  ['adoption-is-one-step', join(rule('kitchen/AGENTS.md', 'When food runs out'), head('kitchen/AGENTS.md', 'Adopts: ../reception'),
    head(DESK, 'Adopts: ../../kitchen'))],
  ['adopts-twice', join(head('kitchen/AGENTS.md', 'Adopts: ../reception'), head('kitchen/AGENTS.md', 'Adopts: ../reception#when-a-key-is-lent'))],
  ['adopts-same-line-twice', join(head('kitchen/AGENTS.md', 'Adopts: ../reception'), head('kitchen/AGENTS.md', 'Adopts: ../reception'))],
  ['adopted-by-nearest', join(rule('kitchen/AGENTS.md', 'When food runs out'), head('reception/AGENTS.md', 'Adopts: ../kitchen'),
    head(DESK, 'Adopts: ../../kitchen'))],
  ['two-parts-adopt-same', join(head('kitchen/AGENTS.md', 'Adopts: ../reception'),
    { add: { 'cellar/AGENTS.md': '# Cellar\nAdopts: ../reception\n\nWine.\n' } })],
  ['adopts-part-with-no-rule', head('reception/AGENTS.md', 'Adopts: ../kitchen')],
  ['adopted-and-by-place', join(head(DESK, 'Adopts: ../../kitchen'), rule('kitchen/AGENTS.md', 'When food runs out'),
    rule(DESK, 'When the desk opens'))],
  ['adopts-rule-that-replaces', join(MAY, rule('kitchen/AGENTS.md', 'When a guest writes to the kitchen', 'Replaces: ..#when-a-guest-writes'),
    head('reception/AGENTS.md', 'Adopts: ../kitchen#when-a-guest-writes-to-the-kitchen'))],
];

/** @type {Array<[string, Change]>} replacement */
const REPLACES = [
  ['part-replaces-root', join(MAY, rule('kitchen/AGENTS.md', 'When a guest writes to the kitchen', 'Replaces: ..#when-a-guest-writes'))],
  ['chain-keeps-last', join(MAY, rule('reception/AGENTS.md', 'When a guest writes at the desk', 'May be replaced.\nReplaces: ..#when-a-guest-writes'),
    rule(DESK, 'When a guest writes to the desk', 'Replaces: ..#when-a-guest-writes-at-the-desk'))],
  ['replacer-scoped', join(MAY, rule('kitchen/AGENTS.md', 'When a guest writes an order', 'Applies to: order\nReplaces: ..#when-a-guest-writes'))],
  ['replacer-scoped-elsewhere', join(MAY, rule('AGENTS.md', 'When a guest writes at the desk', 'Applies to: reception/desk\nReplaces: .#when-a-guest-writes'))],
  ['replaced-not-reinstated', join(MAY, rule('reception/AGENTS.md', 'When a guest writes at the desk', 'May be replaced.\nReplaces: ..#when-a-guest-writes'),
    rule(DESK, 'When a guest writes to the desk', 'Replaces: ..#when-a-guest-writes-at-the-desk\nReplaces: ../..#when-a-guest-writes'))],
  ['replaces-never-together', join(field('reception/AGENTS.md', 'May be replaced.'),
    rule('kitchen/AGENTS.md', 'When a key is lent in the kitchen', 'Replaces: ../reception#when-a-key-is-lent'))],
  ['replacer-adopted', join(MAY, rule('kitchen/AGENTS.md', 'When a guest writes to the kitchen', 'Replaces: ..#when-a-guest-writes'),
    head('reception/AGENTS.md', 'Adopts: ../kitchen'))],
  ['replaced-by-two-in-chain', join(MAY, rule('AGENTS.md', 'When a guest writes late', 'May be replaced.\nReplaces: .#when-a-guest-writes'),
    rule('AGENTS.md', 'When a guest writes twice', 'Replaces: .#when-a-guest-writes\nReplaces: .#when-a-guest-writes-late'))],
  ['same-replaces-twice', join(MAY, rule('kitchen/AGENTS.md', 'When a guest writes to the kitchen', 'Replaces: ..#when-a-guest-writes\nReplaces: ..#when-a-guest-writes'))],
  ['replaces-in-same-part', join(MAY, rule('AGENTS.md', 'When a guest writes again', 'Replaces: .#when-a-guest-writes'))],
];

/** @returns {Vector[]} adoption and replacement */
function adoptAndReplace() {
  const clause = '3.6 What is delivered';
  return [
    ...ADOPTS.map(([slug, change]) => vector(`d:adopt-${slug}`, clause, 'delivery', change, PLACE)),
    ...REPLACES.map(([slug, change]) => vector(`d:replace-${slug}`, clause, 'delivery', change, PLACE)),
  ];
}

/** A rule of the kitchen package, and `kitchen` mounted with its pin computed. @param {Change} change */
const pkg = (change) => mount(join(rule('kitchen/AGENTS.md', 'When food runs out'), change), { start: PLACE });

/** @type {Array<[string, Change]>} packages: closed to the rules of their holder */
const PACKAGES = [
  ['holder-rule-stops', pkg({})],
  ['holder-scope-into-package', pkg(field('AGENTS.md', 'Applies to: kitchen/order'))],
  ['holder-scope-to-package', pkg(field('AGENTS.md', 'Applies to: kitchen'))],
  ['holder-adopts-package-rule', pkg(head('AGENTS.md', 'Adopts: kitchen#when-food-runs-out'))],
  ['holder-adopts-package', pkg(head('AGENTS.md', 'Adopts: kitchen'))],
  ['package-adopts-inside', mount(join(rule('kitchen/AGENTS.md', 'When food runs out'),
    { add: { 'kitchen/pantry/AGENTS.md': '# Pantry\n\n## Rules\n\n### When a jar opens\n\nDate it.\n' } }, head('kitchen/AGENTS.md', 'Adopts: pantry')), { start: PLACE })],
  ['package-replaces-own', pkg(join(rule('kitchen/AGENTS.md', 'When food is late', 'May be replaced.'),
    way('kitchen/AGENTS.md', 'Serve', 'Use when: a plate is ready.'), rule('kitchen/AGENTS.md', 'When food is very late', 'Replaces: .#when-food-is-late')))],
  ['holder-part-target', pkg(rule('AGENTS.md', 'When it rains'))],
  ['nested', mount(join(rule('kitchen/AGENTS.md', 'When food runs out'),
    mount({ add: { 'kitchen/pantry/AGENTS.md': '# Pantry\nBASE: 2.0.\n\n## Ways of working\n\n### Jars\nUse when: a jar opens.\n\nDate it.\n' } },
      { folder: 'kitchen/pantry', holder: 'kitchen/AGENTS.md', anchor: '# Kitchen\n', declare: false, start: PLACE })), { start: PLACE })],
  ['package-wrong-pin-withheld', mount(rule('kitchen/AGENTS.md', 'When food runs out'), { start: PLACE, pin: WRONG_PIN })],
];

/** @returns {Vector[]} packages, a holder's way that follows a way of its package included */
function packages() {
  const clause = '3.5 A package means the same wherever it is mounted';
  /** @type {Change} */
  const follows = { edit: [['AGENTS.md', 'Follows: tone\n', 'Follows: tone\nFollows: kitchen/order\n']] };
  return [
    ...PACKAGES.map(([slug, change]) => vector(`d:package-${slug}`, clause, 'delivery', change, PLACE)),
    vector('d:package-followed-by-holder', clause, 'delivery', pkg(join(follows, field('AGENTS.md', 'Applies to: kitchen/order'))), PLACE),
    vector('d:package-followed-text-in-need', clause, 'delivery', pkg(follows), PLACE),
    ...SYSTEM_FILES.map(([slug, change]) => vector(`d:package-system-file-${slug}`, '3.1 Outside the format', 'delivery', join(pkg({}), change), PLACE)),
  ];
}

/**
 * A file the system writes by itself, added to the kitchen package after its pin was computed: N423, the package in
 * service and its pin unchanged; any other dot entry is still E325; at the root such a file raises nothing.
 * @type {Array<[string, Change]>}
 */
const SYSTEM_FILES = [
  ['ds-store', { dots: ['kitchen/.DS_Store'] }],
  ['apple-double', { dots: ['kitchen/._AGENTS.md'] }],
  ['thumbs-db', { add: { 'kitchen/Thumbs.db': Buffer.from([0xd0, 0xcf, 0x11, 0xe0]) } }],
  ['desktop-ini', { add: { 'kitchen/desktop.ini': '[.ShellClassInfo]\r\nIconResource=x\r\n' } }],
  ['deeper', { add: { 'kitchen/photos/Thumbs.db': 'x' }, dots: ['kitchen/photos/.DS_Store'] }],
  ['other-dot-entry-still-refused', { dots: ['kitchen/.git'] }],
  ['at-root', { add: { 'Thumbs.db': 'x', 'desktop.ini': 'x' }, dots: ['.DS_Store'] }],
  ['near-name-is-a-file', { add: { 'kitchen/thumbs.db': 'x' } }],
];

/** @returns {Vector[]} */
export function vectors() {
  return [...placeAndScope(), ...adoptAndReplace(), ...packages()];
}
