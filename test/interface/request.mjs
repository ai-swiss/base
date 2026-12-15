// The player of the family r (lot V5h): a request of `find` on a folder, judged against Part 1, I.5.2.
//
// A vector of this player holds the folder (as test/interface/play.mjs writes it), whether it is agreed first, the
// words of the call after `find`, and what the answer must hold:
//   head, headArgs, next, nextCall  the ids of head and next, the arguments of a head line, the call of a next entry;
//                                   the id `no-kernel` is left out of next before the comparison, since its condition
//                                   is the product's (I.4.3)
//   result                          members of the result, each compared whole (the rows of --exact, the catalogue,
//                                   the counts)
//   members, columns                the members of the result, in order, and the member `columns` of the envelope
//   laws                            for an answer without --exact: the literal data the four laws need, so that no
//                                   internal of any program is needed to judge it: for each request word, the
//                                   things searched it meets literally and the text words it meets in each field;
//                                   the things searched with their part; the catalogue entries and the parent of
//                                   each part. The id find-rows or find-none of such an answer follows its rows.
// Every failure is a sentence that names the vector, the member and both values.

import { agreeAll, callJson, inFolder } from './play.mjs';

/** @typedef {import('./play.mjs').Vector} Vector */
/** @typedef {{ words: [string, string, Record<string, Record<string, string[]>>][], searched: [string, string][], catalogue: any[][], parents: Record<string, string | null>, limit: number }} Laws */

const show = (/** @type {any} */ v) => (v === undefined ? 'nothing' : JSON.stringify(v));
const same = (/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The first place where a value differs from the one expected, as a sentence; null when they are the same.
 * @param {any} got @param {any} want @param {string} path @returns {string | null}
 */
function diff(got, want, path) {
  if (same(got, want)) return null;
  if (Array.isArray(got) && Array.isArray(want)) {
    for (let i = 0; i < Math.max(got.length, want.length); i++) {
      const d = diff(got[i], want[i], `${path}/${i}`);
      if (d) return got.length === want.length ? d : `${d} (a list of ${got.length}, not ${want.length})`;
    }
  }
  return `${path}: ${show(got)}, not ${show(want)}`;
}

/** The members of the result a vector names, each against its value. @param {any} r @param {Record<string, any>} want */
function resultWrong(r, want) {
  const out = [];
  for (const [member, value] of Object.entries(want)) {
    const d = diff(r?.[member], value, `result/${member}`);
    if (!d) continue;
    out.push(d);
    if (member === 'rows' && Array.isArray(r?.rows)) {
      const addrOf = (/** @type {any} */ x) => (Array.isArray(x) ? x[0] : x?.address);
      out.push(`result/rows: the addresses ${show(r.rows.map(addrOf))}, not ${show(value.map(addrOf))}`);
    }
  }
  return out;
}

/**
 * What the envelope holds against the head, the next entries and the members a vector names.
 * @param {Vector} v @param {{ status: number, envelope: any }} got
 */
function envelopeWrong(v, got) {
  const e = got.envelope;
  const out = [];
  if (got.status !== 0 || e.exit !== 0) out.push(`the exit code: ${got.status} (member exit ${show(e.exit)}), not 0`);
  if (e.operation !== 'find') out.push(`the member operation: ${show(e.operation)}, not "find"`);
  if (e.refusal !== null) out.push(`the refusal: ${show(e.refusal)}, not null`);
  if (v.members) {
    const productResult = new Set(['last_agreed', 'near_words']);
    const gotKeys = e.result && typeof e.result === 'object' ? Object.keys(e.result).filter((k) => !productResult.has(k) || v.members.includes(k)) : e.result;
    pushDiff(out, gotKeys, v.members, 'the members of result');
  }
  return [...out, ...headWrong(v, e), ...nextWrong(v, e)];
}

/** The ids of head and the arguments of its lines. @param {Vector} v @param {any} e */
function headWrong(v, e) {
  /** @type {string[]} */
  const out = [];
  const heads = Array.isArray(e.head) ? e.head : [];
  if (v.head) pushDiff(out, heads.map((/** @type {any} */ h) => h.id), v.head, 'the ids of head');
  for (const [id, args] of Object.entries(v.headArgs ?? {})) pushDiff(out, heads.find((/** @type {any} */ h) => h.id === id)?.arguments, args, `the arguments of the head line ${id}`);
  return out;
}

/** The id find-rows or find-none of an answer without --exact follows its rows. @param {any} e */
function findIdOf(e) {
  const rows = Array.isArray(e.result?.rows) ? e.result.rows : [];
  return rows.length > 0 ? 'find-rows' : 'find-none';
}

/** The ids of next (no-kernel left out) and their calls. @param {Vector} v @param {any} e */
function nextWrong(v, e) {
  /** @type {string[]} */
  const out = [];
  const nexts = Array.isArray(e.next) ? e.next.filter((/** @type {any} */ n) => n.id !== 'no-kernel') : [];
  const findId = v.laws ? findIdOf(e) : null;
  if (v.next) pushDiff(out, nexts.map((/** @type {any} */ n) => n.id), findId ? [...v.next.slice(0, -1), findId] : v.next, 'the ids of next (no-kernel left out)');
  for (const [id, call] of Object.entries(v.nextCall ?? {})) {
    const entry = nexts.find((/** @type {any} */ n) => n.id === (findId && id.startsWith('find-') ? findId : id));
    if (entry) pushDiff(out, entry.call, call, `the call of the next entry ${entry.id}`);
  }
  return out;
}

/** @param {string[]} out @param {any} got @param {any} want @param {string} what */
function pushDiff(out, got, want, what) {
  if (!same(got, want)) out.push(`${what}: ${show(got)}, not ${show(want)}`);
}

/**
 * Law 3, honest rows: every row is a thing searched with at least one entry, and every entry names a request word;
 * an entry `=` or `*` is true for the literal relation in the field it names.
 * @param {any[]} rows @param {Laws} laws
 */
function honestRows(rows, laws) {
  const words = new Map(laws.words.map(([label, how, at]) => [label, { how, at }]));
  const searched = new Map(laws.searched);
  const out = [];
  for (const [i, row] of rows.entries()) {
    const address = Array.isArray(row) ? row[0] : row?.address;
    const matched = Array.isArray(row) ? row[5] : row?.matched;
    if (!searched.has(address)) out.push(`law 3: row ${i}, ${show(address)}, is no thing searched`);
    if (!Array.isArray(matched) || matched.length === 0) {
      out.push(`law 3: row ${i}, ${show(address)}, has no matched entry: ${show(matched)}`);
      continue;
    }
    for (const entry of matched) out.push(...entryWrong(entry, words, address, i));
  }
  return out;
}

/**
 * The faults of one matched entry of a row under law 3.
 * @param {any} entry @param {Map<string, { how: string, at: Record<string, Record<string, string[]>> }>} words
 * @param {string} address @param {number} i
 */
function entryWrong(entry, words, address, i) {
  const [w, how, tw, field, line] = Array.isArray(entry)
    ? entry
    : [entry?.word, entry?.how, entry?.text_word, entry?.field, entry?.line];
  const word = words.get(w);
  if (!word) return [`law 3: row ${i}, ${show(address)}: the entry ${show(entry)} names no request word`];
  if (how !== '=' && how !== '*') return [];
  if (how !== word.how) return [`law 3: row ${i}, ${show(address)}: the entry ${show(entry)} says ${how}, and ${w} meets by ${word.how}`];
  const key = field === 'example' ? `example ${line}` : field;
  const met = word.at[address]?.[key] ?? [];
  return met.includes(tw) ? [] : [`law 3: row ${i}, ${show(address)}: the entry ${show(entry)} is not true: in the field ${key}, ${w} meets ${show(met)}`];
}

/**
 * Laws 1 and 2, and that every request word stands in a matched entry of a row or in exactly one of the three lists.
 * @param {any} r @param {Laws} laws
 */
function boundsWrong(r, laws) {
  const out = [];
  const addrOf = (/** @type {any} */ x) => (Array.isArray(x) ? x[0] : x?.address);
  const wordOf = (/** @type {any} */ x) => {
    if (Array.isArray(x)) return x[0];
    return typeof x === 'object' && x !== null ? x.word : x;
  };
  const matchedOf = (/** @type {any} */ x) => (Array.isArray(x) ? x[5] : x?.matched);
  const rows = new Set(r.rows.map(addrOf));
  const aside = (/** @type {string} */ w) => [r.not_searched, r.common].some((list) => Array.isArray(list) && list.some((/** @type {any} */ x) => wordOf(x) === w));
  for (const [w, , at] of laws.words) {
    const missing = Object.keys(at).filter((a) => !rows.has(a));
    if (missing.length && !aside(w)) out.push(`law 1: ${w} meets ${show(missing)} literally, which are no rows, and neither not_searched nor common names ${w}`);
    const lists = [r.met_nothing, r.not_searched, r.common].filter((list) => Array.isArray(list) && list.some((/** @type {any} */ x) => wordOf(x) === w)).length;
    const inRow = r.rows.some((/** @type {any} */ x) => Array.isArray(matchedOf(x)) && matchedOf(x).some((/** @type {any} */ e) => wordOf(e) === w));
    if (lists > 1 || (!inRow && lists !== 1)) out.push(`the request word ${w} stands in ${inRow ? 'a matched entry and ' : 'no matched entry and '}${lists} of met_nothing, not_searched, common`);
  }
  for (const w of Array.isArray(r.met_nothing) ? r.met_nothing : []) {
    const word = laws.words.find((x) => x[0] === w);
    if (!word) out.push(`law 2: met_nothing names ${show(w)}, which is no request word`);
    else if (Object.keys(word[2]).length > 0) out.push(`law 2: met_nothing names ${w}, which meets ${show(Object.keys(word[2]))} literally`);
  }
  return out;
}

/** The catalogue that follows the shown rows: their parts and those above first. @param {any} r @param {Laws} laws */
function catalogueWrong(r, laws) {
  const partOf = new Map(laws.searched);
  const addrOf = (/** @type {any} */ x) => (Array.isArray(x) ? x[0] : x?.address);
  const first = new Set();
  for (const row of r.rows) for (let p = partOf.get(addrOf(row)) ?? null; p !== null && !first.has(p); p = laws.parents[p] ?? null) first.add(p);
  const ordered = [...laws.catalogue.filter((c) => first.has(addrOf(c))), ...laws.catalogue.filter((c) => !first.has(addrOf(c)))];
  const want = { catalogue: ordered.slice(0, laws.limit), catalogue_shown: Math.min(laws.limit, ordered.length), catalogue_total: ordered.length };
  return resultWrong(r, want);
}

/**
 * The four laws of an answer without --exact, on the answer and on the same request asked again.
 * @param {any} r @param {any} again @param {Laws} laws
 */
function lawsWrong(r, again, laws) {
  if (!r || !Array.isArray(r.rows)) return [`result/rows: ${show(r?.rows)}, not a list`];
  const out = [];
  if (typeof r.finder !== 'string' || r.finder === '') out.push(`law 4: result/finder: ${show(r.finder)}, not the name of a finder`);
  if (!Array.isArray(r.function_words)) out.push(`result/function_words: ${show(r.function_words)}, not a list`);
  if (r.shown !== r.rows.length || r.total !== r.rows.length) out.push(`result/shown and total: ${show(r.shown)} and ${show(r.total)}, not ${r.rows.length} each: the things searched fit the limit, so no row is cut`);
  out.push(...honestRows(r.rows, laws), ...boundsWrong(r, laws), ...catalogueWrong(r, laws));
  const order = (/** @type {any} */ x) => (Array.isArray(x?.rows) ? x.rows.map((/** @type {any} */ row) => (Array.isArray(row) ? row[0] : row?.address)) : x?.rows);
  if (!same(order(again), order(r))) out.push(`law 4: the same request asked again gives the rows ${show(order(again))}, not ${show(order(r))}`);
  if (again?.finder !== r.finder) out.push(`law 4: the same request asked again names the finder ${show(again?.finder)}, not ${show(r.finder)}`);
  return out;
}

/** @param {Vector} v @param {import('./play.mjs').Program} program */
export function playRequest(v, program) {
  inFolder(v.folder, program, (play) => {
    if (v.agree) agreeAll(play);
    const args = ['find', ...v.call];
    const got = callJson(play, args);
    const wrong = [...got.door, ...envelopeWrong(v, got)];
    if (v.result) wrong.push(...resultWrong(got.envelope.result, v.result));
    if (v.laws) {
      const again = callJson(play, args);
      wrong.push(...again.door, ...lawsWrong(got.envelope.result, again.envelope?.result, v.laws));
    }
    if (wrong.length) throw new Error(`${v.id}, base find ${v.call.join(' ')}:\n        ${wrong.join('\n        ')}\n        the envelope: ${JSON.stringify(got.envelope).slice(0, 1600)}`);
  });
}
