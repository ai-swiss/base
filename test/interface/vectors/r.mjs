// The family r of the interface suite (lot V5h): requests of `find`, each a vector, that hold Part 1, I.5.2 of
// specs/program.md: the sets and the order of `--exact`, and the four laws for any other answer.
//
// How the expectations are computed. The facts of each folder are those of the format's suite (suite/vectors.jsonl.gz,
// member `facts`); for the one folder written here (the lodge) they are computed by the reader of the reference
// program, src/core/m (ring 1, held by the format's suite), and every folder taken from the suite is checked to give
// the suite's facts with that reader. Everything above the facts is computed from Part 1 alone, in test/interface/find-model.mjs: the
// search fold and the words (I.5.2 The fold, Words, Request words) over the identity tables of the suite and the ranges
// of suite-interface/sfold.tsv; the four fields of each thing (What is searched) from the facts and the lines of the
// files; the literal relation, the filters, the rows of `--exact`, the catalogue and the cut. No function of the
// program's operation `find` (src/ops/find/) is used.
//
// Readings. Where a reader of the design could take a clause otherwise than Part 1 does (the points of the head of
// find-model.mjs), or where Part 1 leaves a choice open (the cells of a table) or the maintainer has one to make (the title of an
// information file), the
// answer is also computed under that other reading. The sweep of each folder keeps only the requests whose answer is the same under every reading; each
// difference is held instead by vectors of its own, written by hand below (DIFFERENCES), so that one difference fails
// a few named vectors and not the whole sweep.

import { OTHER_READINGS, PART1, answerOf, byBytes, callOf, catalogueOf, cutters, entryOf, factsOf, folderOf, harnessFiles, suiteVector, kindRows, literalData, modelOf, requestWords } from '../find-model.mjs';

export const family = 'r';
export const gzip = true;

/** @typedef {Record<string, any>} Vector */
/** @typedef {import('../find-model.mjs').Model} Model */
/** @typedef {import('../find-model.mjs').Request} Request */
// ---------------------------------------------------------------------------------------------------------------
// The folders

const NBSP = '\u00A0';
const NNBSP = '\u202F';
const THIN = '\u2009';
const RSQUO = '\u2019';

/** The lodge: a folder written for this family, with parts below parts, accents, digit groups and scripts without spaces. */
const LODGE = {
  'AGENTS.md': '# Lodge\nBASE: 2.0.\nMeta: owner: Brigitte\n\nThe lodge above the lake.\n\n## Rules\n\n### When a guest pays\nMeta: season: winter\n\nThe deposit is 5 000 francs, paid before arrival.\n\n## Ways of working\n\n### Check-in\nUse when: a guest arrives at the Réception.\nNames: Arrivée\nNames: Ankunft\n\nGive the key and say Grüezi.\n\n### Café\nUse when: (followed only)\n\nServe the café crème.\n',
  'alps/AGENTS.md': '# Alps\n\nThe high pastures of the Älpler, along the Straße.\n',
  'alps/hut/AGENTS.md': '# Mountain hut\n\n## Rules\n\n### When the weather turns\n\nClose the shutters and call the warden\'s radio.\n',
  'alps/hut/kitchen/AGENTS.md': `# Kitchen\n\nCooking for twelve guests.\n\n## Ways of working\n\n### Fondue\nUse when: guests order fondue.\nMeta: course: main\n\nMelt 5${RSQUO}000 g of cheese for the whole hut.\n`,
  'alps/hut/kitchen/order/SKILL.md': '---\nname: order\ndescription: Order food from the valley.\n---\n# Order\n\nCall the valley shop on Monday.\n\n## Tool: count\nScript: count.py\nInput: guests, whole number\n\n| guests | gives |\n|---|---|\n| 3 | 9 |\n',
  'alps/hut/kitchen/order/count.py': 'print(9)\n',
  'alps/hut/kitchen/examples.md': '- cheese for twelve guests => fondue\n- bread from the valley => order\n- a storm is coming => none\n',
  'notes.md': "# Notes\n\n## Prices\n\nA night costs 5'000 yen in Kyoto and 7 800 yen near the lake.\nA bed costs 1 250 000 cents, room 12 3456.\n\n## Greetings\n\nGrüezi, GRÜEZI, grüezi. Ça va? Œuvre, ÉCOLE, Straße.\nΚαλημέρα. Йога. สวัสดีครับ.\n\n## Rates\nTable: Room\nDecides: Price\n\n| Room | Price |\n|---|---|\n| dorm | 40 |\n| double | 120 |\n| else | ask |\n",
  'digits.md': `# Digits\n\n## Space\n\n5 000 nights.\n\n## Apostrophe\n\n5'000 beds.\n\n## Right quote\n\n5${RSQUO}000 chairs.\n\n## No-break space\n\n5${NBSP}000 cups.\n\n## Narrow space\n\n5${NNBSP}000 forks.\n\n## Thin space\n\n5${THIN}000 spoons.\n\n## Apart\n\n5 and 000 lie apart.\n\n## Long\n\n1 250 000 grains, 12 3456 seeds, 5 0000 stones, 5 000x knives.\n`,
  'wide.md': '# Wide\n\n\uFF15 \uFF16\uFF17\uFF18 plates.\n',
  'tokyo.md': '# 東京の宿\n\n東京タワーの近く。予約は電話で。\n',
  'docs/readme.txt': 'plain words\n',
};

/**
 * The folders of the family: a folder of play.mjs (`suite:<id>` or `{files}`), whether the vectors agree it first, and
 * the state its facts must hold.
 * @type {Record<string, { folder: string | Record<string, any>, agree: boolean, state: string }>}
 */
const FOLDERS = {
  hut: { folder: 'suite:text:3', agree: true, state: 'valid' },
  fresh: { folder: 'suite:text:3', agree: false, state: 'valid' },
  mok: { folder: 'suite:b5:m-ok', agree: true, state: 'valid' },
  meta: { folder: 'suite:rc1:meta-01-all-six-blocks', agree: true, state: 'valid' },
  twelve: { folder: 'suite:z1:004', agree: true, state: 'valid' },
  contacts: { folder: 'suite:w5:29', agree: true, state: 'valid' },
  letters: { folder: 'suite:s12:place-after-letters-outside-ascii', agree: true, state: 'valid' },
  ideographs: { folder: 'suite:u:slug-ideographs', agree: true, state: 'valid' },
  partial: { folder: 'suite:b7h:P-from:1', agree: true, state: 'partial' },
  lodge: { folder: { files: LODGE }, agree: true, state: 'valid' },
};

// ---------------------------------------------------------------------------------------------------------------
// The vectors

/** @typedef {{ models: Record<string, Model[]>, root: string }} Ctx */

/** A request with its defaults. @param {Partial<Request>} q @returns {Request} */
const req = (q) => ({ words: [], exact: false, part: null, kind: null, meta: [], limit: null, ...q });

/** The head ids and the next ids of an answer of `find` on a folder, in the order of their registers. */
/** @param {string} key @param {number} total */
function headNext(key, total) {
  const id = total > 0 ? 'find-rows' : 'find-none';
  if (!FOLDERS[key].agree) return { head: ['no-agreed-state'], next: ['not-agreed', id] };
  if (FOLDERS[key].state === 'partial') return { head: ['set-aside'], next: ['set-aside', id] };
  return { head: [], next: [id] };
}


/**
 * A vector of a request, played by the player `request`: under `--exact` or with no word, the members of its result;
 * without `--exact`, the four laws and the members that do not depend on the finder.
 * @param {Ctx} ctx @param {string} id @param {string | string[]} clause @param {string} key @param {Partial<Request>} partial
 * @param {{ head?: boolean, next?: boolean, nextCall?: boolean, cutCall?: boolean, bare?: boolean }} [checks] `bare`: the head and the
 *   next entries alone, no member of the result
 */
function requestVector(ctx, id, clause, key, partial, checks = {}) {
  const q = req(partial);
  const [m] = ctx.models[key];
  const a = answerOf(m, q);
  const { head, next } = headNext(key, a.result.total);
  /** @type {Vector} */
  const v = { id: `r:${id}`, clause, play: 'request', folder: FOLDERS[key].folder, agree: FOLDERS[key].agree, call: callOf(q) };
  if (checks.head !== false) v.head = head;
  if (checks.next !== false) v.next = next;
  const cut = a.result.catalogue_shown < a.result.catalogue_total;
  // The call of a cut catalogue is held by the vectors next:cut-call* alone (checks.cutCall), so that the others pass
  // where their rows are right.
  if (checks.nextCall !== false && (!cut || checks.cutCall)) v.nextCall = { [next[next.length - 1]]: cut ? ['find', ...callOf({ ...q, limit: a.result.catalogue_total })] : null };
  if (checks.bare) return v;
  if (q.exact) {
    v.result = { ...a.result, finder: null, function_words: [], not_searched: [], common: [] };
    return v;
  }
  if (a.request.length === 0) {
    v.result = { ...a.result, not_searched: [], common: [] };
    return v;
  }
  const limit = q.limit ?? 40;
  if (a.result.searched > limit) throw new Error(`family r: ${id}: a request without --exact must search no more things than its limit, so that no row is cut`);
  v.result = { exact: false, searched: a.result.searched, words: a.result.words };
  const catalogue = catalogueOf(m, q.part, []).sort((x, y) => byBytes(x.address, y.address));
  v.laws = { words: literalData(a.request, a.searchedThings), searched: a.searchedThings.map((t) => [t.address, t.part]), catalogue, parents: Object.fromEntries(m.f.rel('part').map((p) => [p[1], p[2]])), limit };
  return v;
}

/** Whether the answer to a request is the same under every reading of the head of this file. @param {Ctx} ctx @param {string} key @param {Request} q */
function readingsAgree(ctx, key, q) {
  const [first, ...others] = ctx.models[key].map((m) => {
    const a = answerOf(m, q);
    const firsts = a.request.map((rw, i) => a.meets[i].map((t) => [t.address, entryOf(rw, t)]));
    return JSON.stringify(q.exact || a.request.length === 0 ? a.result : [a.result.searched, a.result.words, firsts]);
  });
  return others.every((o) => o === first);
}

/**
 * Throws where a vector written by hand depends on a reading: those of DIFFERENCES must, the others must not.
 * @param {Ctx} ctx @param {string} key @param {Partial<Request>} q @param {boolean} differs @param {string} id
 */
function assertReading(ctx, key, q, differs, id) {
  if (readingsAgree(ctx, key, req(q)) === differs) wrongReadings.push(`${id} ${differs ? 'does not depend' : 'depends'} on a reading`);
}
/** @type {string[]} */
const wrongReadings = [];

const C = {
  find: 'I.5.2 find',
  call: 'I.5.2 Call',
  fold: 'I.5.2 The fold',
  words: 'I.5.2 Words',
  request: 'I.5.2 Request words',
  searched: 'I.5.2 What is searched',
  literal: 'I.5.2 The literal relation',
  filters: 'I.5.2 Filters',
  exact: 'I.5.2 The answer of --exact',
  laws: 'I.5.2 An answer without --exact',
  noWord: 'I.5.2 No word',
  catalogue: 'I.5.2 The catalogue',
  cut: 'I.5.2 The cut',
  result: 'I.5.2 The result',
  finder: 'I.2 Finder',
  partial: 'I.5.1 A partial state',
};

/**
 * The requests written by hand: `[id, clauses, folder, request]`. Each must not depend on a reading of the head of
 * this file (checked when the vectors are written).
 * @type {[string, string[], string, Partial<Request>][]}
 */
const HAND = [
  // One word, several words, two fields, repeats.
  ['hut:deposit', [C.find, C.exact, C.literal, C.searched], 'hut', { words: ['deposit'], exact: true }],
  ['hut:deposit-case', [C.fold, C.request, C.exact], 'hut', { words: ['DEPOSIT'], exact: true }],
  ['hut:deposit-twice', [C.request, C.exact], 'hut', { words: ['deposit', 'Deposit', 'DEPOSIT'], exact: true }],
  ['hut:deposit-club', [C.exact, C.literal], 'hut', { words: ['deposit', 'club'], exact: true }],
  ['hut:club-deposit', [C.exact, C.request], 'hut', { words: ['club', 'deposit'], exact: true }],
  ['hut:one-argument-two-words', [C.request, C.exact], 'hut', { words: ['club deposit'], exact: true }],
  ['hut:gruppenbuchung', [C.searched, C.exact], 'hut', { words: ['Gruppenbuchung'], exact: true }],
  ['hut:beds-when', [C.searched, C.exact], 'hut', { words: ['beds'], exact: true }],
  ['hut:names-and-when', [C.exact, C.literal], 'hut', { words: ['gruppenbuchung', 'beds'], exact: true }],
  ['hut:nothing', [C.exact, C.literal], 'hut', { words: ['avalanche'], exact: true }],
  ['hut:hut-title', [C.searched, C.exact], 'hut', { words: ['hut'], exact: true }],
  ['hut:rescue', [C.searched, C.exact], 'hut', { words: ['rescue'], exact: true }],
  ['hut:prefix', [C.request, C.literal, C.exact], 'hut', { words: ['depo*'], exact: true }],
  ['hut:prefix-whole', [C.request, C.literal, C.exact], 'hut', { words: ['deposit*'], exact: true }],
  ['hut:prefix-and-word', [C.request, C.literal, C.exact], 'hut', { words: ['deposit', 'deposit*'], exact: true }],
  ['hut:prefix-last-word', [C.request, C.exact], 'hut', { words: ['walking club*'], exact: true }],
  ['hut:prefix-nothing', [C.request, C.literal, C.exact], 'hut', { words: ['zzz*'], exact: true }],
  ['lodge:apostrophe', [C.words, C.request, C.exact], 'lodge', { words: ["warden's"], exact: true }],
  ['hut:hyphen', [C.words, C.request, C.exact], 'hut', { words: ['club-deposit'], exact: true }],
  // The filters.
  ['hut:part-reception', [C.filters, C.catalogue, C.exact], 'hut', { words: ['quoted'], exact: true, part: 'reception' }],
  ['hut:part-root', [C.filters, C.exact], 'hut', { words: ['quoted'], exact: true, part: '.' }],
  ['hut:part-safety', [C.filters, C.catalogue, C.exact], 'hut', { words: ['hurt'], exact: true, part: 'shared/safety' }],
  ['hut:part-safety-none', [C.filters, C.catalogue, C.exact], 'hut', { words: ['deposit'], exact: true, part: 'shared/safety' }],
  ['hut:kind-table', [C.filters, C.exact], 'hut', { words: ['deposit'], exact: true, kind: 'table' }],
  ['hut:kind-passage', [C.filters, C.exact], 'hut', { words: ['deposit'], exact: true, kind: 'passage' }],
  ['hut:kind-record', [C.filters, C.exact], 'hut', { words: ['deposit'], exact: true, kind: 'record' }],
  ['hut:kind-way', [C.filters, C.exact], 'hut', { words: ['deposit'], exact: true, kind: 'way of working' }],
  ['hut:kind-rule-none', [C.filters, C.exact], 'hut', { words: ['deposit'], exact: true, kind: 'rule' }],
  // No word.
  ['hut:no-word-rule', [C.noWord, C.filters], 'hut', { kind: 'rule' }],
  ['hut:no-word-part', [C.noWord, C.filters], 'hut', { kind: 'part' }],
  ['hut:no-word-tool', [C.noWord, C.filters], 'hut', { kind: 'tool' }],
  ['hut:no-word-way', [C.noWord, C.filters], 'hut', { kind: 'way of working' }],
  ['hut:no-word-passage', [C.noWord, C.filters], 'hut', { kind: 'passage' }],
  ['hut:no-word-record', [C.noWord, C.filters], 'hut', { kind: 'record' }],
  ['hut:no-word-exact', [C.noWord, C.filters, C.exact], 'hut', { kind: 'rule', exact: true }],
  ['hut:no-word-part-filter', [C.noWord, C.filters, C.catalogue], 'hut', { kind: 'rule', part: 'reception' }],
  ['mok:no-word-passage', [C.noWord, C.filters], 'mok', { kind: 'passage' }],
  ['mok:no-word-table', [C.noWord, C.filters], 'mok', { kind: 'table' }],
  ['mok:no-word-way', [C.noWord, C.filters, C.searched], 'mok', { kind: 'way of working' }],
  // Meta.
  ['meta:no-word-owner', [C.noWord, C.filters], 'meta', { meta: ['owner=warden'] }],
  ['meta:no-word-severity', [C.noWord, C.filters], 'meta', { meta: ['severity=high'] }],
  ['meta:no-word-currency', [C.noWord, C.filters], 'meta', { meta: ['currency=CHF'] }],
  ['meta:no-word-currency-case', [C.noWord, C.filters], 'meta', { meta: ['currency=chf'] }],
  ['meta:no-word-followed-only', [C.noWord, C.filters, C.searched], 'meta', { meta: ['style=warm'] }],
  ['meta:no-word-tool', [C.noWord, C.filters], 'meta', { meta: ['timeout=30s'] }],
  ['meta:no-word-skill', [C.noWord, C.filters], 'meta', { meta: ['team=house'] }],
  ['meta:no-word-two', [C.noWord, C.filters], 'meta', { meta: ['area=south', 'owner=warden'] }],
  ['meta:no-word-empty-value', [C.noWord, C.filters], 'meta', { meta: ['owner='] }],
  ['meta:no-word-meta-and-kind', [C.noWord, C.filters], 'meta', { meta: ['currency=CHF'], kind: 'table' }],
  ['meta:no-word-meta-and-part', [C.noWord, C.filters, C.catalogue], 'meta', { meta: ['area=south'], part: 'sub' }],
  ['meta:word-and-meta', [C.filters, C.exact], 'meta', { words: ['bed'], exact: true, meta: ['currency=CHF'] }],
  // The cut.
  ['hut:limit-2', [C.cut, C.catalogue, C.exact], 'hut', { words: ['deposit'], exact: true, limit: 2 }],
  ['hut:limit-1', [C.cut, C.catalogue, C.exact], 'hut', { words: ['club'], exact: true, limit: 1 }],
  ['hut:limit-7', [C.cut, C.exact], 'hut', { words: ['deposit'], exact: true, limit: 7 }],
  ['twelve:no-word-parts', [C.noWord, C.catalogue], 'twelve', { kind: 'part' }],
  ['twelve:limit-5', [C.cut, C.catalogue, C.exact], 'twelve', { words: ['do'], exact: true, kind: 'way of working', limit: 5 }],
  ['twelve:limit-3-no-word', [C.cut, C.catalogue, C.noWord], 'twelve', { kind: 'part', limit: 3 }],
  ['twelve:catalogue-order', [C.catalogue, C.exact], 'twelve', { words: ['when'], exact: true, part: 'e-setext' }],
  // A way of working followed only, passages below passages, tables, tools.
  ['mok:short-followed-only', [C.searched, C.exact], 'mok', { words: ['brief'], exact: true }],
  ['mok:tone', [C.searched, C.exact], 'mok', { words: ['tone'], exact: true }],
  ['mok:deep', [C.searched, C.exact], 'mok', { words: ['deep'], exact: true }],
  ['mok:half', [C.searched, C.exact], 'mok', { words: ['half'], exact: true }],
  ['mok:key-when', [C.searched, C.exact], 'mok', { words: ['books'], exact: true }],
  // The fold and the words, in the lodge.
  ['lodge:ecole', [C.fold, C.exact], 'lodge', { words: ['ecole'], exact: true }],
  ['lodge:ECOLE', [C.fold, C.request, C.exact], 'lodge', { words: ['ÉCOLE'], exact: true }],
  ['lodge:gruezi', [C.fold, C.exact], 'lodge', { words: ['gruezi'], exact: true }],
  ['lodge:GRUEZI', [C.fold, C.request, C.exact], 'lodge', { words: ['GRÜEZI'], exact: true }],
  ['lodge:strasse', [C.fold, C.exact], 'lodge', { words: ['strasse'], exact: true }],
  ['lodge:strasse-sharp', [C.fold, C.request, C.exact], 'lodge', { words: ['STRAẞE'], exact: true }],
  ['lodge:oeuvre', [C.fold, C.exact], 'lodge', { words: ['œuvre'], exact: true }],
  ['lodge:ca', [C.fold, C.words, C.exact], 'lodge', { words: ['ca'], exact: true }],
  ['lodge:greek', [C.fold, C.exact], 'lodge', { words: ['καλημερα'], exact: true }],
  ['lodge:greek-accent', [C.fold, C.request, C.exact], 'lodge', { words: ['ΚΑΛΗΜΈΡΑ'], exact: true }],
  ['lodge:cyrillic', [C.fold, C.exact], 'lodge', { words: ['иога'], exact: true }],
  ['lodge:alpler', [C.fold, C.exact], 'lodge', { words: ['alpler'], exact: true }],
  ['lodge:reception-when', [C.fold, C.searched, C.exact], 'lodge', { words: ['reception'], exact: true }],
  ['lodge:arrivee-names', [C.fold, C.searched, C.exact], 'lodge', { words: ['arrivee'], exact: true }],
  ['lodge:check-hyphen', [C.words, C.exact], 'lodge', { words: ['check'], exact: true }],
  ['lodge:check-in-request', [C.words, C.request, C.exact], 'lodge', { words: ['check-in'], exact: true }],
  ['lodge:cafe-followed-only', [C.searched, C.exact], 'lodge', { words: ['creme'], exact: true }],
  ['lodge:pastures', [C.searched, C.exact], 'lodge', { words: ['pastures'], exact: true }],
  ['lodge:tokyo', [C.words, C.exact], 'lodge', { words: ['東京'], exact: true }],
  ['lodge:tokyo-no', [C.words, C.request, C.exact], 'lodge', { words: ['東京の'], exact: true }],
  ['lodge:tokyo-inn', [C.words, C.request, C.exact], 'lodge', { words: ['の宿'], exact: true }],
  ['lodge:katakana', [C.words, C.exact], 'lodge', { words: ['タワー'], exact: true }],
  ['lodge:one-ideograph', [C.words, C.request, C.exact], 'lodge', { words: ['東'], exact: true }],
  ['lodge:ideograph-prefix', [C.words, C.request, C.literal, C.exact], 'lodge', { words: ['東*'], exact: true }],
  ['lodge:thai', [C.words, C.exact], 'lodge', { words: ['สวัสดีครับ'], exact: true }],
  ['lodge:thai-pair', [C.words, C.request, C.exact], 'lodge', { words: ['สว'], exact: true }],
  ['lodge:kyoto', [C.words, C.exact], 'lodge', { words: ['kyoto'], exact: true }],
  ['lodge:group-space', [C.words, C.exact], 'lodge', { words: ['5000'], exact: true }],
  ['lodge:group-request-space', [C.words, C.request, C.exact], 'lodge', { words: ['5 000'], exact: true }],
  ['lodge:group-request-two-arguments', [C.words, C.request, C.exact], 'lodge', { words: ['5', '000'], exact: true }],
  ['lodge:group-request-apostrophe', [C.words, C.request, C.exact], 'lodge', { words: ["5'000"], exact: true }],
  ['lodge:group-request-quote', [C.words, C.request, C.exact], 'lodge', { words: [`5${RSQUO}000`], exact: true }],
  ['lodge:group-request-nbsp', [C.words, C.request, C.exact], 'lodge', { words: [`5${NBSP}000`], exact: true }],
  ['lodge:group-7800', [C.words, C.exact], 'lodge', { words: ['7800'], exact: true }],
  ['lodge:group-long', [C.words, C.exact], 'lodge', { words: ['1250000'], exact: true }],
  ['lodge:group-not-three', [C.words, C.exact], 'lodge', { words: ['123456'], exact: true }],
  ['lodge:group-four-digits', [C.words, C.exact], 'lodge', { words: ['50000'], exact: true }],
  ['lodge:group-letter-after', [C.words, C.exact], 'lodge', { words: ['5000x'], exact: true }],
  ['lodge:group-3456', [C.words, C.exact], 'lodge', { words: ['3456'], exact: true }],
  ['lodge:group-prefix', [C.words, C.request, C.literal, C.exact], 'lodge', { words: ['500*'], exact: true }],
  ['lodge:fondue-two-fields', [C.exact, C.literal], 'lodge', { words: ['fondue', 'cheese'], exact: true }],
  ['lodge:part-alps', [C.filters, C.catalogue, C.exact], 'lodge', { words: ['the'], exact: true, part: 'alps' }],
  ['lodge:part-kitchen', [C.filters, C.catalogue, C.exact], 'lodge', { words: ['cheese'], exact: true, part: 'alps/hut/kitchen' }],
  ['lodge:part-hut-no-word', [C.filters, C.noWord, C.catalogue], 'lodge', { kind: 'rule', part: 'alps/hut' }],
  ['lodge:no-word-ways', [C.noWord, C.filters, C.searched], 'lodge', { kind: 'way of working' }],
  ['lodge:meta-season', [C.noWord, C.filters], 'lodge', { meta: ['season=winter'] }],
  ['lodge:meta-owner-case', [C.noWord, C.filters], 'lodge', { meta: ['owner=brigitte'] }],
  ['lodge:limit-catalogue', [C.cut, C.catalogue, C.exact], 'lodge', { words: ['the'], exact: true, limit: 2 }],
  ['letters:ee', [C.fold, C.words, C.exact], 'letters', { words: ['ee'], exact: true }],
  ['letters:tokyo', [C.words, C.exact], 'letters', { words: ['東京'], exact: true }],
  ['ideographs:rule', [C.words, C.exact], 'ideographs', { words: ['東京', 'rule'], exact: true }],
  ['ideographs:no', [C.words, C.exact], 'ideographs', { words: ['の'], exact: true }],
  ['contacts:free-text', [C.searched, C.exact], 'contacts', { words: ['warden'], exact: true }],
  ['contacts:lending', [C.searched, C.exact], 'contacts', { words: ['lending'], exact: true }],
  // An answer without --exact: the four laws.
  ['hut:laws-deposit', [C.laws, C.finder, C.result], 'hut', { words: ['deposit'] }],
  ['hut:laws-two', [C.laws, C.finder], 'hut', { words: ['deposit', 'club'] }],
  ['hut:laws-nothing', [C.laws, C.finder], 'hut', { words: ['avalanche'] }],
  ['hut:laws-half-nothing', [C.laws, C.finder], 'hut', { words: ['deposit', 'avalanche'] }],
  ['hut:laws-prefix', [C.laws, C.literal], 'hut', { words: ['depo*', 'club'] }],
  ['hut:laws-part', [C.laws, C.filters], 'hut', { words: ['quoted'], part: 'reception' }],
  ['hut:laws-kind', [C.laws, C.filters], 'hut', { words: ['deposit'], kind: 'passage' }],
  ['hut:laws-case', [C.laws, C.fold], 'hut', { words: ['DEPOSIT', 'Club'] }],
  ['fresh:laws-deposit', [C.laws, C.finder], 'fresh', { words: ['deposit'] }],
  ['mok:laws-key', [C.laws], 'mok', { words: ['key'] }],
  ['mok:laws-the-a', [C.laws], 'mok', { words: ['the', 'a', 'of'] }],
  ['lodge:laws-gruezi', [C.laws, C.fold], 'lodge', { words: ['GRÜEZI'] }],
  ['lodge:laws-tokyo', [C.laws, C.words], 'lodge', { words: ['東京の'] }],
  ['lodge:laws-group', [C.laws, C.words], 'lodge', { words: ['5 000'] }],
  ['lodge:laws-guests', [C.laws], 'lodge', { words: ['fondue', 'valley'] }],
  ['meta:laws-brief', [C.laws, C.searched], 'meta', { words: ['brief'] }],
  ['twelve:laws-do', [C.laws, C.catalogue, C.cut], 'twelve', { words: ['do', 'y'], limit: 50 }],
  // On a partial state: the rows of what is not out.
  ['partial:x', [C.partial, C.searched, C.exact], 'partial', { words: ['x'], exact: true }],
  ['partial:see', [C.partial, C.searched, C.exact, C.filters], 'partial', { words: ['see'], exact: true, kind: 'passage' }],
  ['partial:parts', [C.partial, C.noWord], 'partial', { kind: 'part' }],
  ['partial:ways', [C.partial, C.noWord], 'partial', { kind: 'way of working' }],
  ['partial:laws', [C.partial, C.laws], 'partial', { words: ['sec'] }],
  // A folder with no agreed state.
  ['fresh:deposit', [C.find, C.exact], 'fresh', { words: ['deposit'], exact: true }],
  ['fresh:nothing', [C.find, C.exact], 'fresh', { words: ['avalanche'], exact: true }],
];

/**
 * The differences: requests whose answer depends on a reading of the head of this file; each states Part 1 and is
 * expected to fail on a program that reads the clause otherwise. `[id, clauses, folder, request, what]`.
 * @type {[string, string[], string, Partial<Request>, string][]}
 */
const DIFFERENCES = [
  ['hut:rule-field-line', [C.searched, C.exact], 'hut', { words: ['replaced'], exact: true }, 'the text of a rule keeps its field lines (May be replaced.)'],
  ['hut:rule-replaces-line', [C.searched, C.exact], 'hut', { words: ['replaces'], exact: true }, 'the text of a rule keeps its field lines (Replaces:)'],
  ['hut:way-tool-section', [C.searched, C.exact], 'hut', { words: ['nights'], exact: true }, 'the text of a way of working leaves the sections of its tools out'],
  ['hut:way-script-line', [C.searched, C.exact], 'hut', { words: ['script'], exact: true }, 'the text of a way of working leaves the sections of its tools out'],
  ['hut:part-base-line', [C.searched, C.exact], 'hut', { words: ['base'], exact: true }, 'the text of a part is its head without its title line, its head field block included'],
  ['hut:example-line', [C.searched, C.exact], 'hut', { words: ['twelve'], exact: true }, 'an example line belongs to the thing it tests, its target resolved'],
  ['hut:example-line-two-words', [C.searched, C.exact, C.literal], 'hut', { words: ['july', 'booking'], exact: true }, 'an example line belongs to the thing it tests, its target resolved'],
  ['hut:code-file-title', [C.searched, C.exact, C.result], 'hut', { words: ['quote'], exact: true }, 'the title of an information file is its name, and a file of a code closure has the label code of the tool <name>'],
  ['hut:code-file-path', [C.searched, C.exact], 'hut', { words: ['py'], exact: true }, 'the title of an information file is its name'],
  ['hut:no-word-information', [C.noWord, C.result], 'hut', { kind: 'information' }, 'a file of a code closure has the label code of the tool <name>, and an information file its name as title'],
  ['lodge:rule-meta-line', [C.searched, C.exact], 'lodge', { words: ['season'], exact: true }, 'the text of a rule keeps its field lines (Meta:)'],
  ['lodge:example-target', [C.searched, C.exact], 'lodge', { words: ['bread'], exact: true }, 'an example line belongs to the thing it tests, its target resolved'],
  ['lodge:group-one-digit', [C.words, C.exact], 'lodge', { words: ['5'], exact: true }, 'a digit group keeps its words as written beside the joined one: 5 000 holds 5, 000 and 5000'],
  ['lodge:group-wide', [C.words, C.fold, C.exact], 'lodge', { words: ['5678'], exact: true }, 'the separators are removed before the fold, between ASCII digits: full-width digits form no group'],
  ['hut:met-nothing-exact', [C.exact, C.result, C.literal], 'hut', { words: ['deposit', 'avalanche'], exact: true }, 'under --exact with no row, met_nothing names the request words that meet no thing literally'],
  ['hut:met-nothing-apart', [C.exact, C.result, C.literal], 'hut', { words: ['deposit', 'hut'], exact: true }, 'under --exact, where every word meets a thing and no thing holds them all, met_nothing is empty'],
  ['hut:laws-replaced', [C.laws, C.searched], 'hut', { words: ['replaced'] }, 'an entry = names a word of the field it names (the text of a rule keeps its field lines)'],
];

/** The steps of a refusal of `find`: exit 2, the refusal given, no head line and no next entry. */
/** @param {string[]} call @param {any[]} refusal @param {Record<string, any>} [more] */
const refusalStep = (call, refusal, more = {}) => ({ call: ['find', ...call], expect: { exit: 2, refusal, head: [], next: [], ...more } });

/** The result a refusal of `find` with no next entry may hold: a hint alone, or null (I.4.4). */
const HINT_OR_NULL = { $anyOf: [null, { $all: [{ $keys: ['hint'] }, { $members: { '/hint': { $type: 'string' } } }] }] };

/** The facts text of the hut, written in the home of the user so that the folder stays the hut. @param {string} root */
const factsStep = (root) => ({ write: '~/hut.facts', text: suiteVector(root, 'text:3').facts });

/**
 * The refusals of Call, in their order: each test alone, then pairs that the order decides.
 * @param {string} root @returns {Vector[]}
 */
function refusalVectors(root) {
  const facts = 'facts:${home}/hut.facts';
  const hut = 'suite:text:3';
  /** @type {[string, string[], any[], Record<string, any>?, any[]?][]} */
  const cases = [
    ['limit-zero', ['deposit', '--limit', '0'], ['R01', 'form']],
    ['limit-negative', ['deposit', '--limit', '-1'], ['R01', 'form']],
    ['limit-fraction', ['deposit', '--limit', '1.5'], ['R01', 'form']],
    ['limit-word', ['deposit', '--limit', 'ten'], ['R01', 'form']],
    ['kind-skill', ['deposit', '--kind', 'skill'], ['R01', 'form']],
    ['kind-file', ['deposit', '--kind', 'file'], ['R01', 'form']],
    ['kind-know-how', ['deposit', '--kind', 'know-how'], ['R01', 'form']],
    ['kind-no-row', ['deposit', '--kind', 'thing'], ['R01', 'form']],
    ['meta-no-equals', ['deposit', '--meta', 'owner'], ['R01', 'form']],
    ['meta-empty-key', ['deposit', '--meta', '=warden'], ['R01', 'form']],
    ['meta-second-wrong', ['deposit', '--meta', 'a=b', '--meta', 'c'], ['R01', 'form']],
    ['no-word', [], ['R01', 'form', 'words'], { result: { '': HINT_OR_NULL } }],
    ['no-word-exact', ['--exact'], ['R01', 'form']],
    ['no-word-part', ['--part', 'reception'], ['R01', 'form']],
    ['no-word-limit', ['--limit', '3'], ['R01', 'form']],
    ['no-request-word', ["'"], ['R01', 'form']],
    ['no-request-word-two', ['...', '?'], ['R01', 'form']],
    ['no-request-word-symbol', ['🏔'], ['R01', 'form']],
    ['bare-star', ['*'], ['R01', 'form']],
    ['bare-star-with-word', ['deposit', '*'], ['R01', 'form']],
    ['part-names-nothing', ['deposit', '--part', 'kitchen'], ['R02', 'names nothing', 'kitchen']],
    ['part-names-nothing-exact', ['deposit', '--exact', '--part', 'reception/kitchen'], ['R02', 'names nothing', 'reception/kitchen']],
    ['part-a-way', ['deposit', '--part', 'reception/booking'], ['R02', 'kind']],
    ['part-a-file', ['deposit', '--part', 'prices.md'], ['R02', 'kind']],
    ['part-a-rule', ['deposit', '--part', 'reception#when-a-price-is-quoted-to-a-group'], ['R02', 'kind']],
    ['order-request-before-part', ["'", '--part', 'kitchen'], ['R01', 'form']],
    ['order-no-word-before-part', ['--part', 'kitchen'], ['R01', 'form']],
    ['order-no-word-before-kind-of-part', ['--part', 'prices.md'], ['R01', 'form']],
  ];
  /** @type {Vector[]} */
  const out = cases.map(([id, call, refusal, more]) => ({ id: `r:call:${id}`, clause: C.call, folder: hut, steps: [{ agree: true }, refusalStep(call, refusal, more ?? {})] }));
  const withFacts = (/** @type {string} */ id, /** @type {string[]} */ call, /** @type {any[]} */ refusal) => ({ id: `r:call:${id}`, clause: [C.call, C.find], folder: hut, steps: [{ agree: true }, factsStep(root), refusalStep(call, refusal)] });
  out.push(
    withFacts('facts-source', ['deposit', '--state', facts], ['R01', 'source', facts]),
    withFacts('facts-source-exact', ['deposit', '--exact', '--state', facts], ['R01', 'source', facts]),
    withFacts('order-source-before-no-word', ['--state', facts], ['R01', 'source', facts]),
    withFacts('order-source-before-part', ['deposit', '--part', 'kitchen', '--state', facts], ['R01', 'source', facts]),
    withFacts('order-limit-before-source', ['deposit', '--limit', '0', '--state', facts], ['R01', 'form']),
    withFacts('order-kind-before-source', ['deposit', '--kind', 'skill', '--state', facts], ['R01', 'form']),
    withFacts('order-meta-before-source', ['deposit', '--meta', 'owner', '--state', facts], ['R01', 'form']),
  );
  return out;
}

/**
 * Vectors of the refusals that hold what the defects of the list of lot V5g name, each apart so that the vectors
 * above pass where the code and the cause are right.
 * @returns {Vector[]}
 */
function refusalDetailVectors() {
  const hut = 'suite:text:3';
  /** @type {[string, string[], any[], Record<string, any>?][]} */
  const cases = [
    ['argument-limit', ['deposit', '--limit', '0'], ['R01', 'form', '0']],
    ['argument-kind', ['deposit', '--kind', 'skill'], ['R01', 'form', 'skill']],
    ['argument-meta', ['deposit', '--meta', 'owner'], ['R01', 'form', 'owner']],
    ['argument-bare-star', ['*'], ['R01', 'form', '*']],
    ['order-limit-before-kind', ['deposit', '--kind', 'skill', '--limit', '0'], ['R01', 'form', '0']],
    ['order-kind-before-meta', ['deposit', '--meta', 'owner', '--kind', 'skill'], ['R01', 'form', 'skill']],
    ['order-meta-before-request', ['*', '--meta', 'owner'], ['R01', 'form', 'owner']],
    ['argument-part-kind', ['deposit', '--part', 'reception/booking'], ['R02', 'kind', 'reception/booking']],
    ['names-nothing-result', ['deposit', '--part', 'kitchen'], ['R02', 'names nothing', 'kitchen'], { result: { '': HINT_OR_NULL } }],
  ];
  return cases.map(([id, call, refusal, more]) => ({ id: `r:call:${id}`, clause: C.call, folder: hut, steps: [{ agree: true }, refusalStep(call, refusal, more ?? {})] }));
}

/** The arguments of the envelope of `find`, as given (I.4.1), on an answer and on a refusal. @returns {Vector[]} */
function argumentVectors() {
  const args = (/** @type {Record<string, any>} */ a) => ({ words: [], exact: false, part: null, kind: null, meta: [], limit: null, finder: null, ...a });
  return [
    { id: 'r:call:arguments-answer', clause: [C.call, C.find], folder: 'suite:text:3', steps: [{ agree: true }, { call: ['find', 'Deposit', 'club*', '--exact', '--part', '.', '--kind', 'table', '--meta', 'a=b', '--meta', 'c=d', '--limit', '5'], expect: { exit: 0, envelope: { '/operation': 'find', '/arguments': args({ words: ['Deposit', 'club*'], exact: true, part: '.', kind: 'table', meta: ['a=b', 'c=d'], limit: 5, finder: null }) } } }] },
    { id: 'r:call:arguments-refusal', clause: [C.call, C.find], folder: 'suite:text:3', steps: [{ agree: true }, { call: ['find', 'deposit', '--limit', 'ten'], expect: { exit: 2, envelope: { '/arguments': args({ words: ['deposit'], limit: 'ten' }) } } }] },
  ];
}

/** The members of the result and the columns, which Part 1 lists (defect 14 of lot V5g: the program adds three). */
/** @param {Ctx} ctx @returns {Vector[]} */
function memberVectors(ctx) {
  const members = ['exact', 'finder', 'function_words', 'searched', 'words', 'met_nothing', 'not_searched', 'common', 'rows', 'shown', 'total', 'catalogue', 'catalogue_shown', 'catalogue_total'];
  const make = (/** @type {string} */ id, /** @type {string} */ key, /** @type {Partial<Request>} */ q) => ({ ...requestVector(ctx, id, [C.result, C.find], key, q, { head: false, next: false, nextCall: false, bare: true }), members });
  return [make('members-exact', 'hut', { words: ['deposit'], exact: true }), make('members-no-word', 'hut', { kind: 'rule' }), make('members-partial', 'partial', { words: ['x'], exact: true }), make('members-laws', 'hut', { words: ['deposit'] })];
}

/** The next entries where the catalogue is cut, and the head and the ids on a partial state (defects 29 and 44). */
/** @param {Ctx} ctx @returns {Vector[]} */
function nextVectors(ctx) {
  const bare = { bare: true, cutCall: true };
  return [
    requestVector(ctx, 'next:cut-call', [C.cut, C.result, C.find], 'hut', { words: ['deposit'], exact: true, limit: 2 }, bare),
    requestVector(ctx, 'next:cut-call-no-word', [C.cut, C.result], 'twelve', { kind: 'part', limit: 3 }, bare),
    requestVector(ctx, 'next:cut-call-part', [C.cut, C.result, C.filters], 'lodge', { words: ['the'], exact: true, part: 'alps', limit: 1 }, bare),
    requestVector(ctx, 'next:partial-rows', [C.partial, C.find], 'partial', { words: ['x'], exact: true }, bare),
    { ...requestVector(ctx, 'next:partial-none', [C.partial, C.find], 'partial', { words: ['avalanche'], exact: true }, bare), headArgs: { 'set-aside': ['1', 'k/AGENTS.md:8'] } },
  ];
}

/**
 * The requests the sweep tries at the word i of a vocabulary: the word under --exact; every third, without it (with a
 * limit that cuts no row); every fourth, its first two characters as a prefix word; every fifth, with the next word.
 * @param {string[]} vocabulary @param {number} i @param {number} step @param {number} things @returns {Partial<Request>[]}
 */
function candidatesAt(vocabulary, i, step, things) {
  const w = vocabulary[i];
  /** @type {Partial<Request>[]} */
  const out = [{ words: [w], exact: true }];
  if (i % (step * 3) === 0) out.push({ words: [w], ...(things > 40 ? { limit: things } : {}) });
  if (i % (step * 4) === 0 && [...w].length > 2) out.push({ words: [`${[...w].slice(0, 2).join('')}*`], exact: true });
  if (i % (step * 5) === 0 && i + step < vocabulary.length) out.push({ words: [w, vocabulary[i + step]], exact: true });
  return out;
}

/** The sweep of a folder: one word of every few of its words, a prefix, a pair, under --exact and without it. */
/** @param {Ctx} ctx @param {string} key @param {number} count */
function sweep(ctx, key, count) {
  const [m] = ctx.models[key];
  const vocabulary = [...new Set(m.things.flatMap((t) => [...t.fields.title, ...t.fields.when, ...t.fields.text, ...t.fields.examples.flatMap((e) => e.words)]))].sort(byBytes);
  const step = Math.max(1, Math.floor(vocabulary.length / (count * 2)));
  const candidates = [];
  for (let i = 0; i < vocabulary.length; i += step) candidates.push(...candidatesAt(vocabulary, i, step, m.things.length));
  /** @type {Vector[]} */
  const out = [];
  for (const q of candidates) {
    if (out.length >= count) break;
    if (!readingsAgree(ctx, key, req(q))) continue;
    const name = `${key}:sweep-${out.length + 1}`;
    const clauses = q.exact ? [C.exact, C.literal, C.words] : [C.laws, C.literal, C.words];
    out.push(requestVector(ctx, name, clauses, key, q, FOLDERS[key].state === 'partial' ? { head: false, next: false } : {}));
  }
  return out;
}

/** The models of every folder: Part 1 first, then the other readings. @param {string} root @returns {Ctx} */
function context(root) {
  const { joinedOnly, raw } = cutters(root);
  const kinds = kindRows(root);
  const harness = harnessFiles(root);
  /** @type {Record<string, Model[]>} */
  const models = {};
  for (const key of Object.keys(FOLDERS)) {
    const { files, facts } = folderOf(root, FOLDERS[key].folder, FOLDERS[key].state);
    const f = factsOf(facts, files);
    models[key] = [PART1, ...OTHER_READINGS].map((r) => modelOf(f, r.rawDigits ? raw : joinedOnly, r, kinds, harness));
  }
  return { models, root };
}

/** @param {string} root @returns {Vector[]} */
export function vectors(root) {
  const ctx = context(root);
  /** @type {Vector[]} */
  const out = [...refusalVectors(root), ...refusalDetailVectors(), ...argumentVectors()];
  for (const [id, clauses, key, q] of HAND) {
    if ((q.words ?? []).length > 0 && requestWords(q.words ?? [], ctx.models[key][0].cutter).length === 0) throw new Error(`family r: ${id} gives no request word: it is a refusal of Call`);
    assertReading(ctx, key, q, false, id);
    out.push(requestVector(ctx, id, clauses, key, q, FOLDERS[key].state === 'partial' ? { head: false, next: false } : {}));
  }
  for (const [id, clauses, key, q, what] of DIFFERENCES) {
    assertReading(ctx, key, q, true, id);
    out.push({ ...requestVector(ctx, `diff:${id}`, clauses, key, q), what });
  }
  if (wrongReadings.length) throw new Error(`family r: ${wrongReadings.join('; ')} (see the head of r.mjs)`);
  out.push(...memberVectors(ctx), ...nextVectors(ctx));
  for (const [key, n] of /** @type {[string, number][]} */ ([['hut', 10], ['mok', 12], ['meta', 10], ['twelve', 6], ['contacts', 8], ['letters', 6], ['lodge', 14], ['partial', 6]])) out.push(...sweep(ctx, key, n));
  return out;
}
