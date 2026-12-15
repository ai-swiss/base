// The reserved words (3.4, clause 8) and the field lines they open. A form is matched after the fold, with any
// spaces or no-break spaces between its last word and its colon removed, and the facts carry the canonical English
// word, so that facts, addresses and digests of fields do not depend on the language a person wrote in. The class of a
// field says what its line costs when it is not read (3.4, Tokens out of place): `delivery`, an error of its item;
// `annotating`, a notice.

import { columnOf, readTsv } from './tsv.mjs';
import { trimEnd, trimStart } from './trim.mjs';

/** @typedef {import('./identity.mjs').Identity} Identity */

const LANGUAGES = ['en', 'fr', 'de', 'it'];
const CLASSES = new Set(['delivery', 'annotating']);
const SPACES_BEFORE_COLON = ' \u00a0\u202f';
const LONGEST_TOKEN = 40;

const FLAG = 'May be replaced.';
const MARK = '(followed only)';
const HEADINGS = new Set(['Rules', 'Ways of working', 'Tool']);
const NOT_FIELDS = new Set([...HEADINGS, 'Views', FLAG, MARK]);

/** Where each token may stand (3.4, the table of tokens). */
export const PLACES = {
  head: new Set(['BASE', 'Adopts', 'Mounts', 'Meta']),
  rootHead: new Set(['BASE', 'Adopts', 'Mounts', 'Meta', 'Ignore']),
  rule: new Set(['Meta', 'Applies to', 'Replaces', FLAG, 'Due']),
  way: new Set(['Meta', 'Due', 'Use when', 'Follows', 'Names']),
  passage: new Set(['Meta', 'Due', 'Table', 'Ranges', 'Decides', 'Record']),
  tool: new Set(['Meta', 'Script', 'Connector', 'Input', 'Effect']),
};

/** The tokens that allow one line in a block (E221). */
export const ONE_LINE = new Set(['BASE', FLAG, 'Use when', 'Table', 'Ranges', 'Decides', 'Record', 'Script', 'Connector', 'Effect']);

/** The tokens tested out of place (E220), by place. */
const INSTRUCTION_KEYS = ['BASE', 'Adopts', 'Mounts', 'Ignore', 'Applies to', 'Replaces', 'Use when', FLAG, 'Meta', 'Follows'];
const INFORMATION_KEYS = ['Table', 'Ranges', 'Decides', 'Record', 'Due', 'Meta'];
export const OUT_OF_PLACE = {
  instruction: INSTRUCTION_KEYS,
  tool: [...INSTRUCTION_KEYS, 'Script', 'Connector', 'Input', 'Effect'],
  information: INFORMATION_KEYS,
  informationRun: [...INFORMATION_KEYS, 'Script', 'Connector'],
};

/**
 * @typedef {object} Words
 * @property {(line: string) => ParsedField | null} field the field line a line is, or null
 * @property {(title: string) => string | null} section `Rules` or `Ways of working` for a known section title
 * @property {(title: string) => string | null} toolName the name in a tool heading's title, or null
 * @property {(value: string) => { description: string } | null} mark the rest of a `Use when:` value that carries the mark
 * @property {(value: string) => boolean} nearMark a value that looks like the mark and is not it (N412)
 * @property {(token: string) => string | null} views the language of a form of `Views`, or null
 * @property {(keys: string[]) => Set<string>} keysOf the keys of every form of these tokens (E220)
 * @property {(key: string) => boolean} isWordKey whether a folded key is a form of some row
 * @property {(key: string) => Word | null} wordOfKey the word a folded key is a form of, with the languages of the
 *   forms that have that key, in the order of the table
 * @property {(token: string) => boolean} annotates whether a field only annotates its thing (class `annotating`)
 */

/**
 * @typedef {object} Word
 * @property {string} canonical
 * @property {string[]} languages
 */

/**
 * The rows of `words.tsv`: each canonical word's forms by language, and its class.
 * @typedef {{ forms: Map<string, Map<string, string>>, classes: Map<string, string> }} WordRows
 */

/**
 * @typedef {object} ParsedField
 * @property {string} token the canonical token
 * @property {string} value
 * @property {number} at where the value starts in the line
 */

/**
 * The rows of `words.tsv`: canonical word to its forms in each language, and to its class.
 * @param {string} text
 * @returns {WordRows}
 */
export function parseWords(text) {
  const name = 'words.tsv';
  const tsv = readTsv(text, name);
  const canonical = columnOf(tsv, 'canonical', name);
  const byLanguage = LANGUAGES.map((lang) => columnOf(tsv, lang, name));
  const cls = columnOf(tsv, 'class', name);
  /** @type {WordRows} */
  const rows = { forms: new Map(), classes: new Map() };
  canonical.forEach((word, r) => {
    if (!CLASSES.has(cls[r])) throw new Error(`${name}: the row ${word} has the class "${cls[r]}"; a class is delivery or annotating; correct the file`);
    rows.forms.set(word, new Map(LANGUAGES.map((lang, l) => [lang, byLanguage[l][r]])));
    rows.classes.set(word, cls[r]);
  });
  return rows;
}

/**
 * A lookup from folded forms to canonical words, refusing a folded form that stands in two rows.
 * @param {Map<string, Map<string, string>>} rows
 * @param {Identity} identity
 * @returns {Map<string, { canonical: string, lang: string }>}
 */
function formsOf(rows, identity) {
  /** @type {Map<string, { canonical: string, lang: string }>} */
  const forms = new Map();
  for (const [canonical, byLanguage] of rows) {
    for (const [lang, form] of byLanguage) {
      const folded = identity.fold(form);
      const other = forms.get(folded);
      if (other && other.canonical !== canonical) {
        throw new Error(`words.tsv: the form "${form}" stands in the rows ${other.canonical} and ${canonical}; correct the table`);
      }
      if (!other) forms.set(folded, { canonical, lang });
    }
  }
  return forms;
}

/**
 * Each folded key of a form, with its word and the languages of the forms that have it; `BASE`, which is no row,
 * stands in every language.
 * @param {Map<string, Map<string, string>>} rows
 * @param {Identity} identity
 * @returns {Map<string, Word>}
 */
function wordsByKey(rows, identity) {
  /** @type {Map<string, Word>} */
  const byKey = new Map([['base', { canonical: 'BASE', languages: [...LANGUAGES] }]]);
  for (const [canonical, byLanguage] of rows) {
    for (const lang of LANGUAGES) {
      const key = identity.key(/** @type {string} */ (byLanguage.get(lang)));
      const word = byKey.get(key) ?? { canonical, languages: [] };
      if (word.canonical === canonical && !word.languages.includes(lang)) word.languages.push(lang);
      byKey.set(key, word);
    }
  }
  return byKey;
}

/**
 * The reserved words of a suite, read with the identity of the reader.
 * @param {WordRows} table
 * @param {Identity} identity
 * @returns {Words}
 */
export function createWords(table, identity) {
  const rows = table.forms;
  for (const word of [...NOT_FIELDS, ...PLACES.rootHead, ...PLACES.rule, ...PLACES.way, ...PLACES.passage, ...PLACES.tool]) {
    if (word !== 'BASE' && !rows.has(word)) throw new Error(`words.tsv: no row for "${word}"; regenerate the table`);
  }
  const forms = formsOf(rows, identity);
  const canonicalOf = (/** @type {string} */ text) => forms.get(identity.fold(trimEnd(text, SPACES_BEFORE_COLON)));
  const keys = new Set([...forms.keys()].map((form) => identity.key(form)));
  const byKey = wordsByKey(rows, identity);
  return {
    field: (line) => parseField(line, canonicalOf),
    section: (title) => {
      const word = canonicalOf(title)?.canonical;
      return word === 'Rules' || word === 'Ways of working' ? word : null;
    },
    toolName: (title) => toolName(title, canonicalOf),
    mark: (value) => markOf(value, canonicalOf),
    nearMark: (value) => nearMark(value, rows, identity),
    views: (token) => {
      const form = canonicalOf(token);
      return form?.canonical === 'Views' ? form.lang : null;
    },
    keysOf: (list) => new Set(list.flatMap((word) => [...(rows.get(word)?.values() ?? ['BASE'])].map((form) => identity.key(form)))),
    isWordKey: (key) => keys.has(key) || key === 'base',
    wordOfKey: (key) => byKey.get(key) ?? null,
    annotates: (token) => table.classes.get(token) === 'annotating',
  };
}

/**
 * @param {string} line
 * @param {(text: string) => { canonical: string, lang: string } | undefined} canonicalOf
 * @returns {ParsedField | null}
 */
function parseField(line, canonicalOf) {
  const trimmed = trimEnd(line, ' \t');
  if (trimmed.endsWith('.') && trimmed.length <= LONGEST_TOKEN && canonicalOf(trimmed)?.canonical === FLAG) {
    return { token: FLAG, value: '', at: 0 };
  }
  const colon = line.indexOf(':');
  if (colon <= 0 || colon > LONGEST_TOKEN || line[0] === ' ' || line[0] === '\t') return null;
  const before = line.slice(0, colon);
  const token = before === 'BASE' ? 'BASE' : canonicalOf(before)?.canonical;
  if (!token || NOT_FIELDS.has(token)) return null;
  const after = line.slice(colon + 1);
  const value = trimStart(after, ' \t');
  const lead = after.length - value.length;
  const stripped = trimEnd(value, ' \t');
  if (lead === 0 || stripped === '') return null;
  return { token, value: stripped, at: colon + 1 + lead };
}

/**
 * The name of a tool heading's title (`Tool: quote`, `Outil: devis`), or null.
 * @param {string} title
 * @param {(text: string) => { canonical: string, lang: string } | undefined} canonicalOf
 * @returns {string | null}
 */
function toolName(title, canonicalOf) {
  const colon = title.indexOf(':');
  if (colon <= 0) return null;
  if (canonicalOf(title.slice(0, colon))?.canonical !== 'Tool') return null;
  const rest = /^ ([^ \t].*)$/s.exec(title.slice(colon + 1));
  return rest ? rest[1] : null;
}

/**
 * @param {string} value
 * @param {(text: string) => { canonical: string, lang: string } | undefined} canonicalOf
 * @returns {{ description: string } | null}
 */
function markOf(value, canonicalOf) {
  if (!value.startsWith('(')) return null;
  const close = value.indexOf(')');
  if (close < 0 || canonicalOf(value.slice(0, close + 1))?.canonical !== MARK) return null;
  const rest = value.slice(close + 1);
  if (rest === '') return { description: '' };
  return rest[0] === ' ' ? { description: rest.slice(1) } : null;
}

/**
 * A `Use when:` value that starts with `(` and whose first word, folded, is the first word of a form of the mark.
 * @param {string} value
 * @param {Map<string, Map<string, string>>} rows
 * @param {Identity} identity
 * @returns {boolean}
 */
function nearMark(value, rows, identity) {
  if (!value.startsWith('(')) return false;
  const first = /^\(([^ )]*)/.exec(value)?.[1] ?? '';
  if (first === '') return false;
  const folded = identity.fold(first);
  return [...(rows.get(MARK)?.values() ?? [])].some((form) => identity.fold(form.slice(1).split(/[ )]/)[0]) === folded);
}
