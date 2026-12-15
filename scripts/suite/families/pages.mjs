// The family `p`, pages (MIGRATION 6, "New vector families"): states that declare `Views: pages-3`, in its four
// forms, whose pages show N415 (no declared view; an unknown view name read as no declaration, and N415 for the page
// files left behind), N416 (a hand file at a page path), the incomplete block on a partial state, the language of a
// page by its one source, the pages of packages, and the blocks of a page. The pages are written by the page
// function; each state is made so that they show its point.

import { AT, SKILL, WRONG_PIN, join, mount, vector } from './qdtp-base.mjs';
import { way } from './place.mjs';

/**
 * @typedef {import('./qdtp-base.mjs').Vector} Vector
 * @typedef {import('./qdtp-base.mjs').Change} Change
 */

/** The `BASE:` line of the root face with a declaration of views. @param {string} views @returns {Change} */
const declare = (views) => ({ edit: [['AGENTS.md', 'BASE: 2.0.', `BASE: 2.0. ${views}`]] });
const DECLARED = declare('Views: pages-3.');
/** A view: the mark with a digest that is not the digest of its text, then the text. @param {string} text */
const view = (text = 'An old page.\n') => `<!-- BASE view pages-3 ${WRONG_PIN} -->\n${text}`;
/** Files added. @param {Record<string, string>} files @returns {Change} */
const add = (files) => ({ add: files });
/** An edit of the face of `kitchen`. @param {string} find @param {string} replace @returns {Change} */
const kitchen = (find, replace) => ({ edit: [['kitchen/AGENTS.md', find, replace]] });
/** A second way of working in `kitchen`, which links the information file. */
const SERVE = way('kitchen/AGENTS.md', 'Serve', 'Use when: a plate is ready.', 'Serve hot.');

/** @type {Array<[string, Change]>} the declaration: its forms, its language, and what is no declaration */
const DECLARATION = [
  ['declared-en', DECLARED],
  ['declared-fr', declare('Vues: pages-3.')],
  ['declared-de', declare('Ansichten: pages-3.')],
  ['declared-it', declare('Viste: pages-3.')],
  ['token-lower-case', declare('views: pages-3.')],
  ['token-space-before-colon', declare('Views : pages-3.')],
  ['not-declared', {}],
  ['unknown-view', declare('Views: pages-4.')],
  ['unknown-view-pages-left', join(declare('Views: pages-4.'), add({ 'INDEX.md': view(), 'kitchen/INDEX.md': view() }))],
  ['two-views', declare('Views: pages-3, pages-4.')],
  ['view-name-out-of-grammar', declare('Views: Pages-3.')],
  ['view-without-full-stop', declare('Views: pages-3')],
];

/** @type {Array<[string, Change]>} the view notices, and what raises none */
const NOTICES = [
  ['n415-view-under-other-name', join(DECLARED, add({ 'notes.md': view() }))],
  ['n415-index-in-plain-folder', join(DECLARED, add({ 'docs/INDEX.md': view() }))],
  ['n415-index-in-skill-folder', join(DECLARED, add({ 'reception/booking/INDEX.md': view() }))],
  ['n415-index-not-declared', add({ 'kitchen/INDEX.md': view() })],
  ['n416-hand-file-at-root', join(DECLARED, add({ 'INDEX.md': '# Index\n\nWritten by hand.\n' }))],
  ['n416-hand-file-in-part', join(DECLARED, add({ 'kitchen/INDEX.md': '# Kitchen index\n' }))],
  ['n416-near-mark', join(DECLARED, add({ 'kitchen/INDEX.md': '<!-- BASE vue pages-3 -->\n# Kitchen\n' }))],
  ['hand-file-not-declared', add({ 'kitchen/INDEX.md': '# Kitchen index\n' })],
  ['stale-pages', join(DECLARED, add({ 'INDEX.md': view(), 'kitchen/INDEX.md': view(), 'reception/INDEX.md': view() }))],
  ['page-bytes-not-read', join(DECLARED, { add: { 'kitchen/INDEX.md': Buffer.concat([Buffer.from(view('')), Buffer.from([0xff, 0x0a])]) } })],
  ['page-name-near', join(DECLARED, add({ 'kitchen/Index.md': view() }))],
];

/** @type {Array<[string, Change]>} the incomplete block on a partial state */
const PARTIAL = [
  ['incomplete-rule-out', join(DECLARED, AT.ruleText('Text <!-- x --> more.'))],
  ['incomplete-way-out-in-part', join(DECLARED, AT.partText('Text <!-- x --> more.'))],
  ['incomplete-skill-file-out', join(DECLARED, { edit: [[SKILL, '---\nname', 'name']] })],
  ['incomplete-gap-only', join(DECLARED, { edit: [['prices.md', '| else | * | ask |\n', '']] })],
  ['incomplete-head-line-out', join(DECLARED, AT.head('Adopts: .'))],
  ['incomplete-provisional-not-listed', join(DECLARED, AT.wayText('Text <!-- x --> more.'))],
  ['incomplete-every-over-sound', join(DECLARED, SERVE, kitchen('Serve hot.', 'Serve hot. See [x](../prices.md#deposit).'),
    { edit: [['prices.md', '| else | * | ask |\n', '']] })],
  ['incomplete-withheld-package', join(mount({}, { pin: WRONG_PIN }), DECLARED)],
  ['incomplete-fr', join(declare('Vues: pages-3.'), AT.partText('Text <!-- x --> more.'))],
  ['incomplete-de', join(declare('Ansichten: pages-3.'), AT.partText('Text <!-- x --> more.'))],
  ['incomplete-child-part-no-title', join(DECLARED, kitchen('# Kitchen\n', 'Not a title\n'))],
  ['incomplete-child-part-face-out', join(DECLARED, kitchen('# Kitchen\n', '# Kitchen\n\n<!-- never closed\n'))],
];

/** @type {Array<[string, Change]>} the blocks of a page */
const BLOCKS = [
  ['ways-also', join(DECLARED, AT.wayField('Names: hello\nNames: welcome'))],
  ['rules-only-to', join(DECLARED, SERVE, AT.ruleField('Applies to: kitchen/serve'))],
  ['rules-every-of-two', join(DECLARED, SERVE)],
  ['part-title-null', join(DECLARED, kitchen('# Kitchen\n', 'Kitchen\n'))],
  ['destination-escaped', join(DECLARED, { drop: ['kitchen/AGENTS.md'], add: { 'my part (old)/AGENTS.md': '# Old part\n' } })],
  ['link-text-escaped', join(DECLARED, kitchen('# Kitchen', '# Kitchen [old] \\ new'))],
  ['nested-parts', join(DECLARED, add({ 'kitchen/pantry/AGENTS.md': '# Pantry\n' }))],
  ['part-with-nothing', join(DECLARED, add({ 'cellar/AGENTS.md': '# Cellar\n' }))],
  ['followed-only-no-description', join(DECLARED, { edit: [['AGENTS.md', 'Use when: (followed only) how to write.', 'Use when: (followed only)']] })],
  ['skill-followed-only', join(DECLARED, { edit: [[SKILL, '# Booking\n', '# Booking\nUse when: (followed only) the beds.\n']] })],
  ['way-in-skill-under-plain-folder', join(DECLARED, add({ 'reception/forms/lost/SKILL.md': '---\nname: lost\ndescription: Something is lost.\n---\n# Lost\n\nAsk.\n' }))],
];

/** The kitchen package declared with a view in a language. @param {string} views @returns {Change} */
const kitchenViews = (views) => kitchen('# Kitchen\n', `# Kitchen\nBASE: 2.0. ${views}\n`);

/** @type {Array<[string, Change]>} packages and their own pages */
const PACKAGES = [
  ['package-own-language', join(mount(kitchenViews('Ansichten: pages-3.'), { declare: false }), DECLARED)],
  ['package-not-declaring', join(mount({}), DECLARED)],
  ['package-published-page', join(mount(join(kitchenViews('Views: pages-3.'), add({ 'kitchen/INDEX.md': view() })), { declare: false }), DECLARED)],
  ['package-stray-view', join(mount(join(kitchenViews('Views: pages-3.'), add({ 'kitchen/notes.md': view() })), { declare: false }), DECLARED)],
  ['package-declares-holder-not', mount(kitchenViews('Viste: pages-3.'), { declare: false })],
  ['package-unmounted-governs-own', join(kitchenViews('Views: pages-3.'), add({ 'kitchen/INDEX.md': view() }))],
  ['package-unmounted-holder-declared', join(DECLARED, kitchenViews('Vues: pages-3.'))],
];

/** The clause of each group. */
const GROUPS = /** @type {const} */ ([
  [DECLARATION, '3.9 The declaration'], [NOTICES, '3.9 The view notices'], [PARTIAL, '3.9 On a partial state'],
  [BLOCKS, '3.9 What a page contains'], [PACKAGES, '3.9 Pages of a package'],
]);

/** @returns {Vector[]} */
export function vectors() {
  return GROUPS.flatMap(([rows, clause]) => rows.map(([slug, change]) => vector(`p:${slug}`, clause, 'delivery', change)));
}
