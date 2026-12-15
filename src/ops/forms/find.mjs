// The result of `find` in the form of Part 1 of the program text (I.5.2, form 3 / AR2 B).

import { toObjects } from './rows.mjs';

// The members of the result, in the order of the table of I.5.2 (`results.tsv`).
const MEMBERS = [
  'exact', 'finder', 'function_words', 'searched', 'words', 'met_nothing', 'not_searched', 'common', 'rows', 'shown', 'total',
  'catalogue', 'catalogue_shown', 'catalogue_total',
];

const MATCHED_KEYS = ['word', 'how', 'text_word', 'field', 'line'];
const ROW_KEYS = ['address', 'label', 'title', 'when', 'state', 'matched'];
const CATALOGUE_KEYS = ['address', 'title', 'rules', 'ways_of_working', 'information', 'tables', 'tools', 'followed_only'];

/**
 * The result of `find` as the operation computed it, in form 3 (AR2 B): every structured list holds named objects,
 * nested `matched` entries included.
 * @param {any} r the result
 * @returns {{ result: any }}
 */
export function findForm(r) {
  for (const m of MEMBERS) if (!Object.hasOwn(r, m)) throw new Error(`the result of find lacks the member ${m} of Part 1 (I.5.2)`);
  const shaped = {
    ...r,
    words: toObjects(r.words, ['word', 'n']),
    not_searched: toObjects(r.not_searched, ['word', 'rule']),
    common: toObjects(r.common, ['word', 'n']),
    rows: (toObjects(r.rows, ROW_KEYS) ?? []).map((row) => ({ ...row, matched: toObjects(row.matched, MATCHED_KEYS) })),
    catalogue: toObjects(r.catalogue, CATALOGUE_KEYS),
  };
  /** @type {Record<string, any>} */
  const result = Object.fromEntries(MEMBERS.map((m) => [m, shaped[m]]));
  if (r.last_agreed !== undefined) result.last_agreed = r.last_agreed;
  if (Object.hasOwn(r, 'near_words')) result.near_words = r.near_words;
  return { result };
}
