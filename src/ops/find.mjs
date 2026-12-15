// Operation `find` (CONCEPTION 4.5), in two layers. Ring 2: the search fold, the words, the literal relation, the
// answer of `--exact`, the first line, the rows and the catalogue by part; every implementation computes them alike.
// Ring 3: the finder that the product ships (data/finders.tsv) decides the rows of an answer without `--exact` and
// their order, held to the four laws. The answer names the finder; its members `finder` and `function_words` are the
// product's. On a partial state the answer carries the head line `set-aside` (Part 1, I.5.1).

import { namesNothingHint } from './at/near.mjs';
import { RefusalError, refusalWithHint } from '../core/envelope.mjs';
import { THING_KINDS, WITHDRAWN_KIND } from '../core/find-shape.mjs';
import { cmpBytes } from '../core/order.mjs';
import { finderNamed, finderRegister, functionWords, usesFunctionWords } from './find/finders.mjs';
import { exactRows, literalMeets } from './find/literal.mjs';
import { requestWords } from './find/request.mjs';
import { thingsOf } from './find/things.mjs';
import { partialHead, partialRepair, refuseNone } from './partial.mjs';
import { rootKernel } from './root-kernel.mjs';

const DEFAULT_LIMIT = 40;

/**
 * The things of a state narrowed by `--part`, `--kind` and `--meta`, and the unfiltered list when no filter stands.
 * @param {any} stateObj
 * @param {{ part?: string | null, kind?: string | null, metaFilters?: { key: string, value: string }[] }} filters
 */
export function scopedThings(stateObj, { part = null, kind = null, metaFilters = [] }) {
  const facts = stateObj.facts;
  const allThings = thingsOf(stateObj);
  const unfiltered = (part === null || part === '.') && kind === null && metaFilters.length === 0;
  if (unfiltered) return { allThings, things: allThings };
  const inScope = (/** @type {any} */ t) => part === null || part === '.' || t.part === part || t.part.startsWith(part + '/');
  const things = allThings.filter((t) => inScope(t) && (kind === null || t.values.includes(kind)) && metaHolds(facts, t.address, metaFilters));
  return { allThings, things };
}

/**
 * `base find [<word-or-prefix*>...] [--exact] [--part <part>] [--kind <kind>] [--meta <key>=<value>]...
 * [--limit <n>] [--finder <name>]` (CONCEPTION 4.5.1).
 * @param {any} stateObj the state read
 * @param {{ words?: string[], exact?: boolean, part?: string | null, kind?: string | null, limit?: number | null,
 *   meta?: string[], finder?: string | null }} args
 * @param {any} catalog the messages: the repair the `next:` line of a partial state offers
 * @param {{ lang?: string | null, finder?: string | null }} [call] the language `--lang` names, for the function words;
 *   the finder, for the bench of the gate of finding (the shipped one when null)
 * @returns {{ exit: 0, result: any, head: any[] }} the result holds, beside the members of Part 1 (I.5.2),
 *   `partial_repair`, the repair the `next:` line `set-aside` offers on a partial state, or null
 * @throws {RefusalError} R01 `source` for a facts text, `form` for a kind, a limit, a meta pair or a request outside
 *   its form, `together` for `--exact` with `--finder`; R03 `no BASE folder`; R02 for a part that names another kind of thing or nothing
 */
export function opFind(stateObj, { words = [], exact = false, part = null, kind = null, limit = null, meta = [], finder = null }, catalog, call = {}) {
  // The tests of the call in the order of Part 1 (I.5.2 Call): the tests of its words, which need no state, first;
  // then the state, which a folder with no BASE root cannot give; then --part, which only the state can answer.
  if (exact && finder !== null) throw new RefusalError('R01', 'together', 'exact: not with finder');
  const metaFilters = findWordFilters({ kind, limit, meta });
  if (stateObj.sourceKind === 'facts') throw new RefusalError('R01', 'source', stateObj.ref.raw);
  const request = requestWords(words);
  const facts = stateObj.facts;
  if (request.length === 0 && kind === null && metaFilters.length === 0) {
    // The hint names the part asked only where the state holds it: a part that names nothing is no place to look.
    const named = part !== null && facts.parts?.has(part) ? part : '.';
    throw refusalWithHint('R01', 'form', 'words', 'hint find nothing', { part: named });
  }

  refuseNone(facts);
  if (part !== null) checkPart(facts, part, catalog);

  const { allThings, things } = scopedThings(stateObj, { part, kind, metaFilters });

  const chosenFinder = call.finder ?? finder;
  const finderName = exact || request.length === 0 ? null : chosenFinder ?? finderRegister().shipped.name;
  const functionRows = finderName !== null && usesFunctionWords(finderName) ? functionRowsOf(stateObj, call.lang ?? null) : [];
  const setAside = new Set(functionRows.flatMap((l) => [...(functionWords().get(l) ?? [])]));

  /** @type {{ thing: any, matched: any[] }[]} */
  let rows;
  /** @type {import('./find/finders.mjs').FirstLine} */
  let firstLine = { met_nothing: [], not_searched: [], common: [] };
  if (request.length === 0) rows = things.map((thing) => ({ thing, matched: [] }));
  else if (exact) rows = exactRows(request, things);
  else ({ rows, firstLine } = finderNamed(/** @type {string} */ (finderName), facts)({ request, things, functionWords: setAside, args: words }));

  const meets = literalMeets(request, things);
  // Under --exact, `met nothing:` names the words that meet no thing literally, as on every other answer (law 2), so a
  // person sees which word to drop; where each word meets a thing and no thing holds them all, the list is empty and
  // the counts of `words` say why no row stands (ADDENDUM-4DEC-CONSOLIDATION, item 2).
  if (exact) firstLine.met_nothing = request.filter((_, i) => meets[i].size === 0).map((rw) => rw.label);
  const n = limit ?? DEFAULT_LIMIT;
  const shownRows = rows.slice(0, n);
  const catalogue = catalogueOf(facts, allThings, part, shownRows.map((r) => r.thing.part));
  const shownCatalogue = catalogue.slice(0, n);

  const result = {
    exact,
    finder: finderName,
    function_words: functionRows,
    searched: things.length,
    words: request.map((rw, i) => [rw.label, meets[i].size]),
    met_nothing: firstLine.met_nothing,
    not_searched: firstLine.not_searched,
    common: firstLine.common,
    rows: shownRows.map(({ thing, matched }) => [thing.address, thing.label, thing.title, thing.when, thing.state, matched]),
    shown: shownRows.length,
    total: rows.length,
    catalogue: shownCatalogue,
    catalogue_shown: shownCatalogue.length,
    catalogue_total: catalogue.length,
    // A product member of the finders that propose words, the shipped one among them, after the members of I.5.2.
    ...('near_words' in firstLine ? { near_words: firstLine.near_words } : {}),
    partial_repair: partialRepair(facts, [], catalog),
  };
  return { exit: 0, result, head: partialHead(facts, [], catalog) };
}

/**
 * The tests of the words of `find` that need no state (I.5.2 Call), made before any state is read on every door; the
 * filters of `--meta`.
 * @param {{ kind?: string | null, limit?: number | null, meta?: string[] }} args
 */
export function findWordFilters({ kind = null, limit = null, meta = [] }) {
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) throw new RefusalError('R01', 'form', String(limit));
  if (kind === WITHDRAWN_KIND) throw refusalWithHint('R01', 'form', 'kind', 'hint find kind withdrawn', { values: THING_KINDS.join(', ') });
  if (kind !== null && !THING_KINDS.includes(kind)) throw refusalWithHint('R01', 'form', kind, 'hint find kind', { values: THING_KINDS.join(', ') });
  return parseMeta(meta ?? []);
}

/** The values of --meta, each `<key>=<value>` with a key of one character or more. @param {string[]} meta */
export function parseMeta(meta) {
  return meta.map((m) => {
    const eq = m.indexOf('=');
    if (eq <= 0) throw new RefusalError('R01', 'form', m);
    return { key: m.slice(0, eq), value: m.slice(eq + 1) };
  });
}

/** Whether a thing has, for each filter, a `meta` line with that key and that value. */
function metaHolds(/** @type {any} */ facts, /** @type {string} */ address, /** @type {{ key: string, value: string }[]} */ filters) {
  if (filters.length === 0) return true;
  const metas = facts.metasByAddr.get(address) || [];
  return filters.every((f) => metas.some((/** @type {any} */ m) => m.key === f.key && m.value === f.value));
}

/**
 * The value of --part names a part of the state; else the refusal says what it names, and for a value that names
 * nothing the parts near it stand in its hint (Part 1, I.4.4).
 */
function checkPart(/** @type {any} */ facts, /** @type {string} */ part, /** @type {any} */ catalog) {
  if (facts.parts.has(part)) return;
  const obj = facts.objects.get(part);
  if (obj) throw new RefusalError('R02', 'kind', part);
  if (facts.files.has(part)) throw new RefusalError('R02', 'kind', part);
  throw namesNothingHint(facts, part, catalog, { keep: (/** @type {string} */ p) => facts.parts.has(p) });
}

/**
 * The rows of function words that apply: the language of the folder, which the kernel found in the description of
 * its root face gives, and the language `--lang` names. With neither, no row applies.
 * @param {any} stateObj @param {string | null} lang @returns {string[]}
 */
function functionRowsOf(stateObj, lang) {
  const rows = [];
  const folder = folderLanguage(stateObj);
  if (folder !== null) rows.push(folder);
  if (lang !== null && !rows.includes(lang) && functionWords().has(lang)) rows.push(lang);
  return rows;
}

/**
 * The language of the kernel the root face holds (root-kernel.mjs): its description starts with a kernel the program
 * carries. Null when it holds none.
 * @param {any} stateObj @returns {string | null}
 */
function folderLanguage(stateObj) {
  return rootKernel(stateObj)?.language ?? null;
}

/**
 * The catalogue by part: one line per part at or below `part`, with its title and the counts of its things by label
 * (a way of working followed only counted apart). The parts of the rows shown and the parts above them come first,
 * then the others, each group in ascending order of address.
 * @param {any} facts @param {any[]} things every thing searched, unfiltered @param {string | null} part @param {string[]} rowParts
 */
export function catalogueOf(facts, things, part, rowParts) {
  const below = (/** @type {string} */ a) => part === null || part === '.' || a === part || a.startsWith(part + '/');
  /** @type {Map<string, Record<string, number>>} */
  const counts = new Map();
  for (const t of things) {
    if (t.kind === 'part') continue;
    const c = counts.get(t.part) ?? { rule: 0, way: 0, information: 0, table: 0, tool: 0, followed: 0 };
    counts.set(t.part, c);
    if (t.label === 'table') c.table++;
    else if (t.kind === 'way') c.way++;
    else c[t.kind]++;
  }
  for (const a of facts.notOffered) {
    const o = facts.objects.get(a);
    if (!o) continue;
    const c = counts.get(o.part) ?? { rule: 0, way: 0, information: 0, table: 0, tool: 0, followed: 0 };
    counts.set(o.part, c);
    c.followed++;
  }
  const first = new Set();
  for (const p of rowParts) {
    let cur = p;
    while (cur && !first.has(cur)) {
      first.add(cur);
      cur = facts.parts.get(cur)?.parent ?? null;
    }
  }
  const parts = [...facts.parts.values()].filter((p) => below(p.address)).map((p) => p.address).sort(cmpBytes);
  const ordered = [...parts.filter((a) => first.has(a)), ...parts.filter((a) => !first.has(a))];
  return ordered.map((a) => {
    const c = counts.get(a) ?? { rule: 0, way: 0, information: 0, table: 0, tool: 0, followed: 0 };
    return [a, facts.parts.get(a).title ?? '', c.rule, c.way, c.information, c.table, c.tool, c.followed];
  });
}
