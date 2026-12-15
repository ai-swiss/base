// The family a of the interface suite (lot V5h): the results of the lookups `at` and `why` (I.5.3, I.5.4). The part
// vectors of test/interface/a-parts.mjs (played by test/interface/part.mjs) come first, then the step vectors of this
// file, on two folders of the format's suite: `code:001`, a hut with pages, a followed-only way of working `tone`, a
// row, a passage and a tool, and `text:3`, the hut of Part 1, which adopts from a mounted package.
//
// A vector states Part 1, not the program. Where Part 1 leaves a member open, the vector does not test it, and says
// so: the place of a file of a code closure among `texts` ("named with its size under its tool") is taken off the
// lists compared, by `$without`; the text of a row and of a `proposed` entry are matched, not compared whole.

import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { partVectors } from '../a-parts.mjs';
import { suiteFiles } from '../play.mjs';

export const family = 'a';
export const gzip = false;

const C = 'suite:code:001';
const HUT = 'suite:text:3';
const CODE = 'reception/booking/quote.py';
const HOME_FACTS = '~/code-001.facts';

// The result of a refusal with no `next:` entry: `{"hint": <sentence>}` where the product has a hint, else null (I.4.4).
const HINT_OR_NULL = { '': { $anyOf: [null, { $all: [{ $keys: ['hint'] }, { $members: { '/hint': { $type: 'string' } } }] }] } };

// The members of a result of `at` and of `why`, in the order of their tables (I.5.3, I.5.4).
const AT_MEMBERS = ['address', 'label', 'title', 'when', 'file', 'file_label', 'gaps', 'linked', 'texts', 'delivered', 'replaced', 'uses', 'need', 'provisional', 'unread', 'followed_by', 'tools', 'pre_approve', 'free_text', 'proposed', 'omitted', 'walk', 'read_not_delivered', 'delivered_from_beside', 'page', 'rules', 'card'];
const WHY_MEMBERS = ['gaps', 'rule', 'way_of_working', 'answer', 'reason', 'replacer', 'scope', 'part_of_the_rule', 'chain', 'callers', 'reaches', 'provisional', 'history'];

// The texts of code:001 that the vectors name, as text entries (I.5.3).
const T = {
  booking: { address: 'reception/booking', nature: 'instruction', file: 'reception/booking/SKILL.md', first: 1, last: 17, lines: 17 },
  guest: { address: '.#when-a-guest-writes', nature: 'instruction', file: 'AGENTS.md', first: 13, last: 15, lines: 3, text: '### When a guest writes\n\nAnswer in two days.' },
  key: { address: 'reception#when-a-key-is-lent', nature: 'instruction', file: 'reception/AGENTS.md', first: 10, last: 13, lines: 4, text: '### When a key is lent\nApplies to: forms.md#key\n\nSign.' },
  tone: { address: 'tone', nature: 'instruction', file: 'AGENTS.md', first: 19, last: 22, lines: 4, text: '### Tone\nUse when: (followed only)\n\nBe brief.' },
  formsKey: { address: 'reception/forms.md#key', nature: 'information', file: 'reception/forms.md', first: 3, last: 5, lines: 3, text: '## Key\n\nRegister.' },
};
const ROW = 'prices.md#deposit[club,12]';
const GROUP = 'reception#when-a-price-is-quoted-to-a-group';
const QUOTED = '.#when-a-price-is-quoted';
// The texts of `at reception/booking` in the order of the texts table: the way of working, its delivered rules in the
// order of the `delivered` lines, the text it follows, then what these cite: the row, the passage.
const WAY_TEXTS = ['reception/booking', T.guest.address, T.key.address, GROUP, 'tone', ROW, T.formsKey.address];
const TIER_1 = WAY_TEXTS.slice(0, 4);
// The tokens of tier 1: floor((bytes + 3) / 4) of each text, summed (I.5.3, --pack).
const TIER_1_TOKENS = 127;

/** The addresses of `texts`, a file of a code closure taken off, against a list. @param {string[]} list */
const textsAre = (list) => ({ $map: ['/address', { $without: [[CODE], list] }] });
/** The member check of a refusal: exit, code and cause (or argument), no head line, no next entry. */
/** @param {number} exit @param {any[]} refusal */
const refused = (exit, refusal) => ({ exit, refusal, head: [], next: [] });

/**
 * A step vector: a folder, the agreement of the folder where asked, and calls.
 * @param {string} id @param {string | string[]} clause @param {any} folder @param {boolean} agree @param {any[]} steps
 */
const vec = (id, clause, folder, agree, steps) => ({ id: `a:${id}`, clause, folder, steps: [...(agree ? [{ agree: true }] : []), ...steps] });

/** One call and what its envelope holds. @param {string[]} call @param {Record<string, any>} expect */
const step = (call, expect) => ({ call, expect });

/** @type {Map<string, Record<string, any>>} */
const SUITE = new Map();

/** A vector of the format's suite by its id. @param {string} root @param {string} id */
function suiteVector(root, id) {
  if (SUITE.size === 0) {
    for (const line of gunzipSync(readFileSync(join(root, 'suite', 'vectors.jsonl.gz'))).toString('utf8').split('\n')) if (line) {
      const v = JSON.parse(line);
      SUITE.set(v.id, v);
    }
  }
  const v = SUITE.get(id);
  if (!v) throw new Error(`no vector ${id} in suite/vectors.jsonl.gz`);
  return v;
}

/** The facts text of a vector of the format's suite, to give as `--state facts:<file>`. @param {string} root @param {string} id */
const factsOf = (root, id) => suiteVector(root, id).facts;

/** The page of a part of a vector of the format's suite, its mark line taken off. @param {string} root @param {string} id @param {string} path */
function pageOf(root, id, path) {
  const page = Buffer.from(suiteVector(root, id).pages[path], 'base64').toString('utf8');
  return page.slice(page.indexOf('\n') + 1);
}

/** The text of a file of code:001, as written. @param {string} root @param {string} path */
const fileOf = (root, path) => Buffer.from(suiteFiles(root, 'code:001')[path], 'base64').toString('utf8');

/** The vectors of the call of `at` and of its refusals (I.5.3 Call, I.4.4). @param {string} root */
function callVectors(root) {
  const facts = { write: HOME_FACTS, text: factsOf(root, 'code:001') };
  const source = `facts:\${home}/code-001.facts`;
  return [
    vec('at-call-pack-form', ['I.5.3 Call', 'I.5.3 --pack <n>'], C, true, [step(['at', 'reception/booking', '--pack', '0'], refused(2, ['R01', 'form']))]),
    vec('at-call-pack-word', ['I.5.3 Call', 'I.5.3 --pack <n>'], C, true, [step(['at', 'reception/booking', '--pack', 'x'], refused(2, ['R01', 'form']))]),
    vec('at-call-pack-first', 'I.5.3 Call', C, true, [step(['at', 'nowhere', '--pack', '0'], refused(2, ['R01', 'form']))]),
    vec('at-call-names-nothing', 'I.5.3 Call', C, true, [step(['at', 'nowhere'], refused(2, ['R02', 'names nothing', 'nowhere']))]),
    vec('at-call-names-nothing-first', 'I.5.3 Call', C, true, [step(['at', 'nowhere', 'prices.md'], refused(2, ['R02', 'names nothing', 'nowhere']))]),
    vec('at-hint-names-nothing', ['I.5.3 Call', 'I.4.4 Results that are a hint alone'], C, true, [step(['at', 'nowhere'], { exit: 2, result: HINT_OR_NULL })]),
    vec('at-call-no-row', 'I.5.3 Call', C, true, [step(['at', 'prices.md#deposit[club]'], refused(2, ['R02', 'no row']))]),
    vec('at-call-several-kind', 'I.5.3 Call', C, true, [step(['at', 'reception/booking', 'prices.md'], { ...refused(2, ['R02', 'kind']), result: HINT_OR_NULL })]),
    vec('at-call-kind-argument', 'I.5.3 Call', C, true, [step(['at', 'reception/booking', 'prices.md'], { exit: 2, refusal: ['R02', 'kind', 'prices.md'] })]),
    vec('at-call-brief-kind', 'I.5.3 Call', C, true, [step(['at', 'prices.md', '--brief'], { ...refused(2, ['R02', 'kind']), result: HINT_OR_NULL })]),
    vec('at-call-body-kind', 'I.5.3 Call', C, true, [step(['at', 'reception/booking', '--body'], { ...refused(2, ['R02', 'kind']), result: HINT_OR_NULL })]),
    vec('at-call-source', ['I.5.3 Call', 'I.2 Lookup'], C, false, [facts, step(['at', 'reception/booking', '--state', source], refused(2, ['R01', 'source']))]),
    vec('at-call-source-body', 'I.5.3 Call', C, false, [facts, step(['at', 'reception', '--body', '--state', source], refused(2, ['R01', 'source']))]),
    vec('at-part-from-facts', ['I.5.3 at', 'I.8 Pages'], C, false, [facts, step(['at', 'reception', '--state', source], { exit: 0, refusal: null, envelope: { '/source': 'facts' }, result: { '/page': pageOf(root, 'code:001', 'reception/INDEX.md') } })]),
    vec('at-call-repeated', 'I.5.3 Call', C, true, [step(['at', 'reception/booking', 'reception/booking'], { exit: 0, refusal: null, result: { '/texts': textsAre(WAY_TEXTS) } })]),
  ];
}

/** The vectors of the texts of each kind of address (I.5.3 The texts) and of the id of `at` (I.4.3). */
function textVectors() {
  return [
    vec('at-texts-way', ['I.5.3 The texts', 'I.5.3 at'], C, true, [step(['at', 'reception/booking'], { exit: 0, refusal: null, head: [], next: ['at-way'], result: { '/texts/0/address': T.booking.address, '/texts/0/lines': 17, '/texts': { $each: { $keys: ['address', 'nature', 'file', 'first', 'last', 'lines', 'text'] } } } })]),
    vec('at-texts-way-order', 'I.5.3 The texts', C, true, [step(['at', 'reception/booking'], { exit: 0, result: { '/texts': textsAre(WAY_TEXTS) } })]),
    vec('at-texts-way-entries', 'I.5.3 The texts', C, true, [step(['at', 'reception/booking'], { exit: 0, result: { '/texts': { $all: [{ $includes: T.guest }, { $includes: T.key }, { $includes: T.tone }, { $includes: T.formsKey }] } } })]),
    vec('at-texts-brief', 'I.5.3 The texts', C, true, [step(['at', 'reception/booking', '--brief'], { exit: 0, refusal: null, next: ['at-way'], result: { '/texts': { $map: ['/address', TIER_1] } } })]),
    vec('at-texts-followed-only', ['I.5.3 The texts', 'I.5.3 at'], C, true, [step(['at', 'tone'], { exit: 0, refusal: null, head: [], next: ['at-way'], result: { '/texts': [T.tone] } })]),
    vec('at-texts-rule', ['I.5.3 The texts', 'I.5.3 at'], C, true, [step(['at', T.guest.address], { exit: 0, refusal: null, head: [], next: [], result: { '/texts': [T.guest] } })]),
    vec('at-texts-tool', ['I.5.3 The texts', 'I.5.3 at'], C, true, [step(['at', 'reception/booking#tool-quote'], { exit: 0, refusal: null, head: [], next: [], result: { '/texts': [{ address: 'reception/booking#tool-quote', nature: 'instruction', file: 'reception/booking/SKILL.md', first: 11, last: 17, lines: 7, text: '## Tool: quote\nScript: quote.py\nInput: nights, whole number\n\n| nights | gives |\n|---|---|\n| 2 | 64 |' }] } })]),
    vec('at-texts-passage', ['I.5.3 The texts', 'I.5.3 at'], C, true, [step(['at', T.formsKey.address], { exit: 0, refusal: null, head: [], next: ['at-information'], result: { '/texts': [T.formsKey] } })]),
    vec('at-texts-table', ['I.5.3 The texts', 'I.5.3 at'], C, true, [step(['at', 'prices.md#deposit'], { exit: 0, refusal: null, head: [], next: ['at-information'], result: { '/texts': [{ address: 'prices.md#deposit', nature: 'information', file: 'prices.md', first: 3, last: 12, lines: 10, text: '## Deposit\nTable: Party, People\nRanges: People\nDecides: Deposit\n\n| Party | People | Deposit |\n|---|---|---|\n| club | ..9 | none |\n| club | 10.. | half |\n| else | * | ask |' }] } })]),
    vec('at-texts-row', ['I.5.3 The texts', 'I.5.3 at'], C, true, [step(['at', ROW], { exit: 0, refusal: null, head: [], next: ['at-information'], result: { '/texts': { $len: 1 }, '/texts/0/address': ROW, '/texts/0/nature': 'information', '/texts/0/file': 'prices.md' } })]),
    vec('at-texts-information', ['I.5.3 The texts', 'I.5.3 at'], C, true, [step(['at', 'reception/forms.md'], { exit: 0, refusal: null, head: [], next: ['at-information'], result: { '/texts': [{ address: 'reception/forms.md', nature: 'information', file: 'reception/forms.md', first: 1, last: 5, lines: 5, text: '# Forms\n\n## Key\n\nRegister.' }] } })]),
    vec('at-texts-code-file', 'I.5.3 The texts', C, true, [step(['at', CODE], { exit: 0, refusal: null, result: { '/texts': { $len: 1 }, '/texts/0/address': CODE, '/texts/0/lines': 0, '/texts/0/text': null } })]),
    vec('at-texts-several', 'I.5.3 The texts', C, true, [step(['at', 'reception/booking', 'kitchen/order'], { exit: 0, refusal: null, result: { '/texts': textsAre([...WAY_TEXTS, 'kitchen/order', QUOTED]) } })]),
    vec('at-texts-several-asked-order', 'I.5.3 The texts', C, true, [step(['at', 'kitchen/order', 'reception/booking'], { exit: 0, refusal: null, result: { '/texts': textsAre(['kitchen/order', T.guest.address, QUOTED, 'reception/booking', T.key.address, GROUP, 'tone', ROW, T.formsKey.address]) } })]),
  ];
}

/** The vectors of `--pack` (I.5.3 --pack <n>). */
function packVectors() {
  return [
    vec('at-pack-budget-exceeded', 'I.5.3 --pack <n>', C, true, [step(['at', 'reception/booking', '--pack', String(TIER_1_TOKENS - 1)], { ...refused(2, ['R01', 'budget exceeded', `${TIER_1_TOKENS} tokens needed (budget ${TIER_1_TOKENS - 1})`]), result: HINT_OR_NULL })]),
    vec('at-pack-tier-1', 'I.5.3 --pack <n>', C, true, [step(['at', 'reception/booking', '--pack', String(TIER_1_TOKENS)], { exit: 0, refusal: null, result: { '/texts': textsAre(TIER_1) } })]),
    vec('at-pack-omitted', 'I.5.3 --pack <n>', C, true, [step(['at', 'reception/booking', '--pack', String(TIER_1_TOKENS)], { exit: 0, result: { '/omitted': { $all: [{ $map: ['/address', { $without: [[CODE], [ROW, 'tone', T.formsKey.address]] }] }, { $each: { $keys: ['address', 'file', 'first', 'last', 'tokens'] } }] }, '/omitted/1': { address: 'tone', file: 'AGENTS.md', first: 19, last: 22, tokens: 12 } } })]),
    vec('at-pack-tiers', 'I.5.3 --pack <n>', C, true, [step(['at', 'reception/booking', '--pack', '100000'], { exit: 0, refusal: null, result: { '/texts': textsAre([...TIER_1, ROW, 'tone', T.formsKey.address]) } })]),
    vec('at-pack-none-omitted', 'I.5.3 --pack <n>', C, true, [step(['at', 'reception/booking', '--pack', '100000'], { exit: 0, result: { '/omitted': [] } })]),
  ];
}

/** The vectors of `proposed`, `free_text`, the walk, and the members of the result (I.5.3). @param {string} root */
function resultVectors(root) {
  const agents = fileOf(root, 'AGENTS.md');
  const notes = '## Notes\n\nKeep the stove clean.';
  const long = Array.from({ length: 90 }, (_, i) => `Line ${i + 1} of the notes of the hut, written long enough to pass the cut.`);
  const big = ['## Notes', '', ...long.slice(0, 60), '', '### Older notes', '', ...long.slice(60)];
  const skill = fileOf(root, 'reception/booking/SKILL.md').replace('description: A group asks for beds.\n', 'description: A group asks for beds.\nallowed-tools: Bash\n');
  const walkFiles = ['INDEX.md', 'AGENTS.md', 'AGENTS.md', 'AGENTS.md', 'reception/INDEX.md', 'reception/AGENTS.md', 'reception/AGENTS.md', 'reception/AGENTS.md', 'reception/booking/SKILL.md', 'AGENTS.md', 'prices.md', 'reception/forms.md', 'reception/booking/SKILL.md'];
  return [
    vec('at-proposed-texts', ['I.5.3 Proposed, not in force', 'I.5.3 The texts'], C, true, [{ append: 'reception/AGENTS.md', text: 'And return it.\n' }, step(['at', 'reception/booking'], { exit: 0, refusal: null, head: ['not-yet-agreed'], next: ['not-agreed', 'at-way'], result: { '/texts': { $includes: T.key } } })]),
    vec('at-proposed', 'I.5.3 Proposed, not in force', C, true, [{ append: 'reception/AGENTS.md', text: 'And return it.\n' }, step(['at', 'reception/booking'], { exit: 0, result: { '/proposed': { $len: 1 }, '/proposed/0/path': 'reception/AGENTS.md', '/proposed/0/text': { $match: 'Sign\\.\\nAnd return it\\.' } } })]),
    vec('at-proposed-none', 'I.5.3 Proposed, not in force', C, true, [step(['at', 'reception/booking'], { exit: 0, result: { '/proposed': [] } })]),
    vec('at-free-text', 'I.5.3 The free text of a face', { suite: 'code:001', files: { 'AGENTS.md': `${agents}\n${notes}\n` } }, false, [step(['at', 'reception/booking'], { exit: 0, refusal: null, result: { '/free_text': [{ part: '.', text: notes, shown: 3, total: 3 }] } })]),
    vec('at-free-text-cut', 'I.5.3 The free text of a face', { suite: 'code:001', files: { 'AGENTS.md': `${agents}\n${big.join('\n')}\n` } }, false, [step(['at', 'reception/booking'], { exit: 0, refusal: null, result: { '/free_text': [{ part: '.', text: '## Notes\n### Older notes', shown: 2, total: big.length }] } })]),
    vec('at-free-text-none', 'I.5.3 The free text of a face', C, false, [step(['at', 'reception/booking'], { exit: 0, result: { '/free_text': [] } })]),
    vec('at-walk', 'I.5.3 The walk', C, true, [step(['at', 'reception/booking'], { exit: 0, refusal: null, result: { '/walk': { $all: [{ $each: { $keys: ['step', 'label', 'address', 'file', 'lines', 'bytes', 'note'] } }, { $map: ['/file', { $without: [[CODE], walkFiles] }] }] }, '/walk/0/note': 'on the way down', '/walk/1/note': 'on the way down', '/walk/2/address': QUOTED, '/walk/2/note': { $match: '^not delivered: ' }, '/walk/3/address': T.guest.address, '/walk/3/note': 'delivered: inside .' } })]),
    vec('at-walk-read-not-delivered', 'I.5.3 The walk', C, true, [step(['at', 'reception/booking'], { exit: 0, result: { '/read_not_delivered': { $map: ['/rule', [QUOTED]] }, '/delivered_from_beside': [] } })]),
    vec('at-walk-delivered-from-beside', 'I.5.3 The walk', HUT, true, [step(['at', 'reception/booking'], { exit: 0, result: { '/delivered_from_beside': [{ rule: 'shared/safety#when-someone-is-hurt', reason: 'adopted by .' }], '/read_not_delivered': { $map: ['/rule', [QUOTED]] } } })]),
    vec('at-walk-none-for-a-rule', 'I.5.3 The walk', C, true, [step(['at', T.guest.address], { exit: 0, result: { '/walk': [] } })]),
    vec('at-file-label-code', 'I.5.3 The result', C, true, [step(['at', CODE], { exit: 0, result: { '/file_label': { $match: '^code of the tool ' } } })]),
    vec('at-file-label-harness', 'I.5.3 The result', { suite: 'code:001', files: { 'CLAUDE.md': '# Notes for the harness\n\nRead AGENTS.md first.\n' } }, false, [step(['at', 'CLAUDE.md'], { exit: 0, result: { '/file_label': 'read by a harness, outside BASE' } })]),
    vec('at-file-label-none', 'I.5.3 The result', C, true, [step(['at', 'reception/forms.md'], { exit: 0, result: { '/file_label': null } })]),
    vec('at-pre-approve', 'I.5.3 The result', { suite: 'code:001', files: { 'reception/booking/SKILL.md': skill } }, false, [step(['at', 'reception/booking'], { exit: 0, result: { '/pre_approve': [{ key: 'allowed-tools', value: 'Bash' }] } })]),
    vec('at-members-way', ['I.5.3 The result', 'I.4.1 Members of a result'], C, true, [step(['at', 'reception/booking'], { exit: 0, members: AT_MEMBERS })]),
    vec('at-members-part', ['I.5.3 The result', 'I.4.1 Members of a result'], C, true, [step(['at', 'reception'], { exit: 0, members: AT_MEMBERS })]),
    vec('at-members-several', ['I.5.3 The result', 'I.4.1 Members of a result'], C, true, [step(['at', 'reception/booking', 'kitchen/order'], { exit: 0, members: AT_MEMBERS, result: { '/address': ['reception/booking', 'kitchen/order'] } })]),
    vec('at-way-values', 'I.5.3 The result', C, true, [step(['at', 'reception/booking'], { exit: 0, result: { '/address': 'reception/booking', '/label': 'way of working', '/title': 'Booking', '/when': 'A group asks for beds.', '/file': 'reception/booking/SKILL.md', '/need': 'sha256:544bcaf4066989eca4fff1841b3e30c101dd9ce84f6acbf063d2dcda84cb0424', '/gaps': [], '/linked': [], '/provisional': [], '/unread': [], '/followed_by': [], '/page': null, '/rules': null } })]),
    vec('at-way-delivered', 'I.5.3 The result', C, true, [step(['at', 'reception/booking'], { exit: 0, result: { '/delivered': [{ rule: T.guest.address, title: 'When a guest writes', reason: 'inside .' }, { rule: T.key.address, title: 'When a key is lent', reason: 'named reception/forms.md#key' }, { rule: GROUP, title: 'When a price is quoted to a group', reason: 'inside reception' }], '/replaced': [{ rule: QUOTED, title: 'When a price is quoted', replacer: GROUP }] } })]),
    vec('at-way-tools', 'I.5.3 The result', C, true, [step(['at', 'reception/booking'], { exit: 0, result: { '/tools': [{ address: 'reception/booking#tool-quote', inputs: [{ name: 'nights', type: 'whole number' }], effect: 'unknown', run: ['run', 'reception/booking#tool-quote', 'nights='] }] } })]),
    vec('at-followed-by', 'I.5.3 The result', C, true, [step(['at', 'tone'], { exit: 0, result: { '/followed_by': [{ address: 'reception/booking', tool: null }], '/delivered': [] } })]),
    vec('at-part-values', 'I.5.3 The result', C, true, [step(['at', 'reception'], { exit: 0, result: { '/address': 'reception', '/label': 'part', '/title': 'Reception', '/file': 'reception/AGENTS.md', '/texts': [], '/rules': null, '/page': pageOf(root, 'code:001', 'reception/INDEX.md') } })]),
  ];
}

/** The vectors of `why` (I.5.4). @param {string} root */
function whyVectors(root) {
  const chain = [{ part: '.' }, { part: 'reception' }];
  const withX = (/** @type {Record<string, any>} */ r) => ({ exit: 0, refusal: null, head: [], next: [], result: Object.fromEntries(Object.entries(r).map(([k, v]) => [`/${k}`, v])) });
  const scoped = fileOf(root, 'AGENTS.md').replace('Answer in two days.\n', 'Answer in two days.\n\n### When the tone is set\nApplies to: tone\n\nKeep it short.\n');
  return [
    vec('why-delivered', ['I.5.4 why', 'I.2 Lookup'], C, true, [step(['why', T.guest.address, 'reception/booking'], withX({ gaps: [], rule: T.guest.address, way_of_working: 'reception/booking', answer: 'delivered', reason: 'inside .', replacer: null, scope: null, part_of_the_rule: '.', chain, history: null }))]),
    vec('why-replaced', 'I.5.4 why', C, true, [step(['why', QUOTED, 'reception/booking'], withX({ answer: 'replaced', reason: 'inside .', replacer: GROUP, scope: null, part_of_the_rule: '.', chain }))]),
    vec('why-no-scope-line-holds', 'I.5.4 why', C, true, [step(['why', T.key.address, 'reception'], withX({ way_of_working: 'reception', answer: 'no scope line holds', reason: null, replacer: null, scope: [{ target: 'reception/forms.md#key', holds: 'does not hold' }], part_of_the_rule: 'reception', chain }))]),
    vec('why-not-on-the-way', 'I.5.4 why', C, true, [step(['why', T.key.address, 'kitchen/order'], withX({ answer: 'not on the way', reason: null, replacer: null, scope: null, part_of_the_rule: 'reception', chain: [{ part: '.' }, { part: 'kitchen' }] }))]),
    vec('why-part', 'I.5.4 why', C, true, [step(['why', T.guest.address, 'kitchen'], withX({ way_of_working: 'kitchen', answer: 'delivered', reason: 'inside .', chain: [{ part: '.' }, { part: 'kitchen' }] }))]),
    vec('why-followed-only', 'I.5.4 why', C, true, [step(['why', T.guest.address, 'tone'], withX({ way_of_working: 'tone', answer: 'followed only' }))]),
    vec('why-followed-only-callers', 'I.5.4 why', C, true, [step(['why', T.guest.address, 'tone'], { exit: 0, result: { '/callers': [] } })]),
    vec('why-followed-only-scoped', 'I.5.4 why', { suite: 'code:001', files: { 'AGENTS.md': scoped } }, false, [step(['why', '.#when-the-tone-is-set', 'tone'], { exit: 0, refusal: null, result: { '/answer': 'followed only', '/callers': [{ x: 'reception/booking', target: 'tone' }] } })]),
    vec('why-reaches', 'I.5.4 why', C, true, [step(['why', QUOTED], withX({ rule: QUOTED, way_of_working: null, answer: null, reason: null, replacer: null, part_of_the_rule: '.', reaches: [{ x: '.', answer: 'delivered', replacer: null }, { x: 'kitchen', answer: 'delivered', replacer: null }, { x: 'kitchen/order', answer: 'delivered', replacer: null }, { x: 'reception', answer: 'replaced', replacer: GROUP }, { x: 'reception/booking', answer: 'replaced', replacer: GROUP }], provisional: false, history: null }))]),
    vec('why-reaches-delivered', 'I.5.4 why', HUT, true, [step(['why', GROUP], withX({ reaches: [{ x: 'reception', answer: 'delivered', replacer: null }, { x: 'reception/booking', answer: 'delivered', replacer: null }] }))]),
    vec('why-reaches-with-x', 'I.5.4 why', C, true, [step(['why', QUOTED, 'reception/booking'], { exit: 0, result: { '/reaches': [], '/callers': [], '/provisional': false } })]),
    vec('why-history', 'I.5.4 why', C, false, [{ git: ['init', '-q'] }, step(['why', T.guest.address], { exit: 0, refusal: null, result: { '/history': { $any: ['git log -L 13,15:AGENTS.md', "git log -L '13,15:AGENTS.md'"] } } })]),
    vec('why-members-rule-alone', ['I.5.4 why', 'I.4.1 Members of a result'], C, true, [step(['why', QUOTED], { exit: 0, members: WHY_MEMBERS })]),
    vec('why-members-with-x', ['I.5.4 why', 'I.4.1 Members of a result'], C, true, [step(['why', QUOTED, 'reception/booking'], { exit: 0, members: WHY_MEMBERS })]),
    vec('why-call-names-nothing', 'I.5.4 Call', C, true, [step(['why', 'nowhere'], refused(2, ['R02', 'names nothing', 'nowhere']))]),
    vec('why-call-names-nothing-x', 'I.5.4 Call', C, true, [step(['why', T.guest.address, 'nowhere'], refused(2, ['R02', 'names nothing', 'nowhere']))]),
    vec('why-call-names-nothing-first', 'I.5.4 Call', C, true, [step(['why', 'nowhere', 'prices.md'], refused(2, ['R02', 'names nothing', 'nowhere']))]),
    vec('why-call-too-many', 'I.5.4 Call', C, true, [step(['why', T.guest.address, 'prices.md', 'more'], refused(2, ['R01', 'too many', 'more']))]),
    vec('why-hint-names-nothing', ['I.5.4 Call', 'I.4.4 Results that are a hint alone'], C, true, [step(['why', 'nowhere'], { exit: 2, result: HINT_OR_NULL })]),
    vec('why-call-kind-rule', 'I.5.4 Call', C, true, [step(['why', 'reception/booking'], { ...refused(2, ['R02', 'kind']), result: HINT_OR_NULL })]),
    vec('why-call-kind-x', 'I.5.4 Call', C, true, [step(['why', T.guest.address, 'prices.md'], { ...refused(2, ['R02', 'kind']), result: HINT_OR_NULL })]),
  ];
}

/** I.8: a lookup writes no page; the page of `at` is given where no page file stands. @param {string} root */
function pageVectors(root) {
  const folder = { suite: 'code:001', remove: ['INDEX.md', 'reception/INDEX.md', 'kitchen/INDEX.md'] };
  return [
    vec('at-writes-no-page', ['I.8 Pages', 'I.2 Lookup'], folder, false, [step(['at', '.'], { exit: 0, refusal: null, result: { '/page': pageOf(root, 'code:001', 'INDEX.md') } }), step(['at', 'reception'], { exit: 0 }), step(['why', T.guest.address, 'reception'], { exit: 0 }), { files: { 'INDEX.md': null, 'reception/INDEX.md': null, 'kitchen/INDEX.md': null } }]),
  ];
}

/** @param {string} root */
export function vectors(root) {
  return [...partVectors(root), ...callVectors(root), ...textVectors(), ...packVectors(), ...resultVectors(root), ...whyVectors(root), ...pageVectors(root)];
}
