// The register of finders (CONCEPTION 4.5.2): data/finders.tsv names each finder, the digest of its constants, its
// rules and its `how` words, and the one the product ships. The register and the code agree, or the program stops
// with the file and the repair: a finder of the file that the code does not know, a digest that is not the digest of
// the constants, or a number of shipped finders other than one, is a defect of the build.

import { getData } from '../../core/data.mjs';
import { sha256Prefixed } from '../../core/hash.mjs';
import { readTsv } from '../../core/m/tsv.mjs';
import { BM25F_3GRAM_FINDERS, constantsText, createBm25f3gram } from './bm25f-3gram-1.mjs';
import { searchFold } from './fold.mjs';
import { RANK_CP5_CONSTANTS, RANK_CP5_INT_CONSTANTS, createRankCp5 } from './rank-cp5.mjs';
import { createWords1 } from './words-1.mjs';

const FINDERS_FILE = 'finders.tsv';
const CONSTANTS_FILE = 'find-constants.tsv';
const FUNCTION_WORDS_FILE = 'function-words.tsv';
const COLUMNS = ['name', 'since', 'withdrawn-in', 'constants', 'rules', 'how', 'ships', 'code'];

// The code an order rests on: the module of the finder, and the modules that cut the things, their words and the
// request, and that give the literal entries. A change in any of them can move an order, so its digest is registered.
const SHARED_CODE = ['src/ops/find/things.mjs', 'src/ops/find/fold.mjs', 'src/ops/find/request.mjs', 'src/ops/find/literal.mjs'];

/** The files whose bytes the column `code` of a finder digests, in this order. @param {string} name @returns {string[]} */
export function finderCodeFiles(name) {
  let own = 'src/ops/find/words-1.mjs';
  if (name === 'rank-cp5' || name === 'rank-cp5-int') own = 'src/ops/find/rank-cp5.mjs';
  else if (name in BM25F_3GRAM_FINDERS) own = 'src/ops/find/bm25f-3gram-1.mjs';
  return [own, ...SHARED_CODE];
}
const CONSTANT_NAMES = ['near-min', 'near-more', 'near-both', 'near-slack', 'near-diff', 'count-min', 'common-min', 'common-share'];

/** The finders the code knows: the rules each holds. The line of `words-1` holds every rule; the others fewer. */
const FINDER_RULES = {
  'words-1': ['function-words', 'near', 'example', 'count', 'common', 'title'],
  'words-1-no-near': ['function-words', 'example', 'count', 'common', 'title'],
  'words-1-no-near-common': ['function-words', 'example', 'count', 'title'],
  'words-1-literal': ['function-words', 'example', 'title'],
  'rank-cp5': ['literal', 'rank-cp5'],
  'rank-cp5-int': ['literal', 'rank-cp5', 'integer'],
  ...Object.fromEntries(Object.entries(BM25F_3GRAM_FINDERS).map(([name, f]) => [name, f.rules])),
};

/** The constants of data/find-constants.tsv. @param {string} text @returns {Record<string, number>} */
export function parseConstants(text) {
  const { columns, rows } = readTsv(text, CONSTANTS_FILE);
  if (columns.join('\t') !== 'name\tvalue') throw new Error(`${CONSTANTS_FILE}: the columns are ${columns.join(', ')}, not name, value; correct the file`);
  const names = rows.map(([name]) => name);
  if (names.join(' ') !== CONSTANT_NAMES.join(' ')) throw new Error(`${CONSTANTS_FILE}: the constants are ${names.join(', ')}, not ${CONSTANT_NAMES.join(', ')} in that order; correct the file`);
  /** @type {Record<string, number>} */
  const k = {};
  for (const [name, value] of rows) {
    if (!/^\d+$/.test(value)) throw new Error(`${CONSTANTS_FILE}: ${name} is ${value}, not a whole number; correct the file`);
    k[name] = Number(value);
  }
  return k;
}

/** The rows of data/function-words.tsv, by language. @param {string} text @returns {Map<string, Set<string>>} */
function parseFunctionWords(text) {
  const { columns, rows } = readTsv(text, FUNCTION_WORDS_FILE);
  if (columns.join('\t') !== 'language\twords') throw new Error(`${FUNCTION_WORDS_FILE}: the columns are ${columns.join(', ')}, not language, words; correct the file`);
  const { sfold } = searchFold();
  /** @type {Map<string, Set<string>>} */
  const byLanguage = new Map();
  for (const [language, words] of rows) {
    const list = words.split(' ');
    const unfolded = list.filter((w) => w === '' || sfold(w) !== w);
    if (byLanguage.has(language) || unfolded.length > 0) throw new Error(`${FUNCTION_WORDS_FILE}: the row ${language} is written twice, or holds a word that is not written after the search fold (${unfolded.join(', ')}); correct the file`);
    byLanguage.set(language, new Set(list));
  }
  return byLanguage;
}

/** The digest of the constants of a finder. @param {string} name @param {Record<string, number>} k */
export function constantsDigest(name, k) {
  return sha256Prefixed(Buffer.from(constantsOf(name, k), 'utf8'));
}

/** The text of the constants of a finder. @param {string} name @param {Record<string, number>} k */
function constantsOf(name, k) {
  if (name === 'rank-cp5') return RANK_CP5_CONSTANTS;
  if (name === 'rank-cp5-int') return RANK_CP5_INT_CONSTANTS;
  const family = BM25F_3GRAM_FINDERS[/** @type {keyof BM25F_3GRAM_FINDERS} */ (name)];
  return family ? constantsText(family.options) : CONSTANT_NAMES.map((c) => `${c} ${k[c]}`).join('\n');
}

/** @typedef {{ name: string, since: string, withdrawnIn: string, constants: string, rules: string[], how: string[], ships: boolean, code: string }} FinderRow */

/**
 * The rows of data/finders.tsv, checked against the code and the constants.
 * @param {string} text @param {Record<string, number>} k @returns {FinderRow[]}
 */
export function parseFinders(text, k) {
  const { columns, rows } = readTsv(text, FINDERS_FILE);
  if (columns.join('\t') !== COLUMNS.join('\t')) throw new Error(`${FINDERS_FILE}: the columns are ${columns.join(', ')}, not ${COLUMNS.join(', ')}; correct the file`);
  const finders = rows.map(([name, since, withdrawnIn, constants, rules, how, ships, code]) => {
    const known = FINDER_RULES[/** @type {keyof FINDER_RULES} */ (name)];
    if (!known) throw new Error(`${FINDERS_FILE}: the finder ${name} is not one the program knows (${Object.keys(FINDER_RULES).join(', ')}); correct the file`);
    if (rules !== known.join(' ')) throw new Error(`${FINDERS_FILE}: the rules of ${name} are "${rules}", the program's are "${known.join(' ')}"; correct the file`);
    const digest = constantsDigest(name, k);
    if (constants !== digest) throw new Error(`${FINDERS_FILE}: the constants of ${name} have the digest ${digest}, the file says ${constants}; a changed constant gives the finder another name`);
    if (ships !== 'yes' && ships !== 'no') throw new Error(`${FINDERS_FILE}: the cell ships of ${name} is ${ships}, not yes or no; correct the file`);
    if (!/^sha256:[0-9a-f]{64}$/.test(code ?? '')) throw new Error(`${FINDERS_FILE}: the cell code of ${name} is ${code}, not a sha256: digest of its code; correct the file`);
    return { name, since, withdrawnIn, constants, rules: rules.split(' '), how: how.split(' '), ships: ships === 'yes', code };
  });
  const shipped = finders.filter((f) => f.ships);
  if (shipped.length !== 1) throw new Error(`${FINDERS_FILE}: ${shipped.length} finders are marked as shipped; mark one`);
  return finders;
}

/** @typedef {{ constants: Record<string, number>, finders: FinderRow[], shipped: FinderRow }} Register */

/** @type {Register | null} */
let carried = null;

/** The register over the program's data, read once. @returns {Register} */
export function finderRegister() {
  if (carried === null) {
    const constants = parseConstants(getData(CONSTANTS_FILE));
    const finders = parseFinders(getData(FINDERS_FILE), constants);
    carried = { constants, finders, shipped: /** @type {FinderRow} */ (finders.find((f) => f.ships)) };
  }
  return carried;
}

/** @type {Map<string, Set<string>> | null} */
let functionWordsRead = null;

/**
 * The function words by language, read on the first call of a finder whose rules set them aside: a finder that does
 * not leaves data/function-words.tsv unread. @returns {Map<string, Set<string>>}
 */
export function functionWords() {
  functionWordsRead ??= parseFunctionWords(getData(FUNCTION_WORDS_FILE));
  return functionWordsRead;
}

/** Whether a finder of the register sets function words aside. @param {string} name */
export const usesFunctionWords = (name) => FINDER_RULES[/** @type {keyof FINDER_RULES} */ (name)]?.includes('function-words') ?? false;

// A state read is never changed: the finder of a state is made once per name, with whatever index it builds, for
// every call on that state (a server answers many). Keyed by the facts, which a server reads again only when a byte
// of the folder changed.
/**
 * The first line of every finder's answer: the words met by no thing, set aside or left out as common, and the near
 * words, a member only of the finders that propose words.
 * @typedef {{ met_nothing: string[], not_searched: [string, string][], common: [string, number][], near_words?: { word: string, folder_word: string }[] }} FirstLine
 * @typedef {(q: { request: import('./request.mjs').RequestWord[], things: import('./things.mjs').Thing[], functionWords: Set<string>, args: string[] }) =>
 *   { rows: { thing: import('./things.mjs').Thing, matched: import('./literal.mjs').Entry[] }[], firstLine: FirstLine }} Answer
 */
/** @type {WeakMap<object, Map<string, Answer>>} */
const madeFor = new WeakMap();
let builds = 0;

/** The number of indexes the finders built in this process: a second call on a state builds none. */
export const indexBuilds = () => builds;

/**
 * The answer function of a finder of the register, made once per state.
 * @param {string} name @param {any} facts the facts of the state, which `rank-cp5` reads beside the things
 */
export function finderNamed(name, facts) {
  let made = madeFor.get(facts);
  if (!made) {
    made = new Map();
    madeFor.set(facts, made);
  }
  let answer = made.get(name);
  if (!answer) {
    answer = makeFinder(name, facts);
    made.set(name, answer);
  }
  return answer;
}

/** @param {string} name @param {any} facts @returns {Answer} */
function makeFinder(name, facts) {
  const fold = searchFold();
  if (name === 'rank-cp5' || name === 'rank-cp5-int') {
    builds++;
    return createRankCp5(facts, { integer: name === 'rank-cp5-int' });
  }
  const family = BM25F_3GRAM_FINDERS[/** @type {keyof BM25F_3GRAM_FINDERS} */ (name)];
  if (family) return createBm25f3gram(fold.words, fold.isNospace, family.options, () => builds++);
  const rules = FINDER_RULES[/** @type {keyof FINDER_RULES} */ (name)];
  if (!rules) throw new Error(`no finder ${name}: the finders are ${Object.keys(FINDER_RULES).join(', ')}`);
  return createWords1(finderRegister().constants, { near: rules.includes('near'), common: rules.includes('common'), length: rules.includes('count') }, fold.isNospace);
}
