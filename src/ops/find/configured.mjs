// Finder selection and guarded external module execution (AR5 C): resolves `--finder <name>` against the built-in
// register (data/finders.tsv) and the configuration (`finders.<name>`, `modules.finding`), keeps external module
// answers strictly within the searched set and the four laws of Part 1 (I.5.2), and falls back to the shipped finder
// on any module failure.

import { RefusalError, refusalWithHint } from '../../core/envelope.mjs';
import { headEntry } from '../../core/next.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { invokeModule } from '../../core/subprocess.mjs';
import { catalogueOf, opFind, parseMeta, scopedThings } from '../find.mjs';
import { finderRegister } from './finders.mjs';
import { searchFold } from './fold.mjs';
import { literalEntry } from './literal.mjs';
import { requestWords } from './request.mjs';

const DEFAULT_LIMIT = 40;
// `test` judges whether a way of working ranks in the top 10 candidates rather than scanning all 40 interactive hits.
const TEST_WAY_LIMIT = 10;

/** @typedef {{ kind: 'builtin', name: string } | { kind: 'module', name: string, command: string[] }} ResolvedFinder */

/**
 * Every finder name accepted by `--finder`: built-ins from data/finders.tsv, `finding` when `modules.finding` is
 * configured, and every named entry of `finders` in the configuration.
 * @param {any} config @returns {string[]}
 */
function availableFinderNames(config) {
  const names = finderRegister().finders.map((f) => f.name);
  if (Array.isArray(config?.modules?.finding)) names.push('finding');
  const configured = config?.finders ? Object.keys(config.finders).sort(cmpBytes) : [];
  return [...names, ...configured];
}

/**
 * Resolve `--finder <name>` to a built-in finder or a configured module command; refuse any unknown name or raw
 * command string with R01 `form`.
 * @param {string} name @param {any} config @returns {ResolvedFinder}
 */
export function resolveFinder(name, config) {
  const builtin = finderRegister().finders.find((f) => f.name === name);
  if (builtin) return { kind: 'builtin', name: builtin.name };
  if (config?.finders && Object.hasOwn(config.finders, name)) {
    return { kind: 'module', name, command: config.finders[name] };
  }
  if (name === 'finding' && Array.isArray(config?.modules?.finding)) {
    return { kind: 'module', name: 'finding', command: config.modules.finding };
  }
  throw refusalWithHint('R01', 'form', name, 'hint find finder', { values: availableFinderNames(config).join(', ') });
}

/**
 * Run `find` with optional `--finder <name>`: built-in finders run synchronously via `opFind`; configured modules run
 * behind the guard with fallback to the shipped finder on any failure.
 * @param {any} stateObj @param {any} args @param {any} catalog
 * @param {{ lang?: string | null, config?: any, standDir?: string }} ctx
 */
export async function runConfiguredFind(stateObj, args, catalog, ctx) {
  const finderArg = args.finder ?? null;
  if (finderArg === null) return opFind(stateObj, args, catalog, { lang: ctx.lang ?? null });
  if (args.exact) throw new RefusalError('R01', 'together', 'exact: not with finder');
  const resolved = resolveFinder(finderArg, ctx.config);
  if (resolved.kind === 'builtin') {
    return opFind(stateObj, { ...args, finder: null }, catalog, { lang: ctx.lang ?? null, finder: resolved.name });
  }
  const baseline = opFind(stateObj, { ...args, finder: null }, catalog, { lang: ctx.lang ?? null });
  if (baseline.result.words.length === 0) return baseline;
  const outcome = await invokeFinderModule(resolved.command, stateObj, args.words ?? [], ctx);
  if (outcome.fallback !== null) {
    return {
      ...baseline,
      head: [...(baseline.head ?? []), headEntry('finder-fallback', [resolved.name, outcome.fallback])],
    };
  }
  const fullBaseline = baseline.result.shown < baseline.result.total
    ? opFind(stateObj, { ...args, finder: null, limit: baseline.result.total }, catalog, { lang: ctx.lang ?? null })
    : baseline;
  return guardModuleAnswer(outcome.found, stateObj, args, baseline, fullBaseline.result.rows, resolved.name);
}

/**
 * Invoke an external finder module, returning `{ found, fallback: null }` on success or `{ found: null, fallback }`
 * with a non-empty cause string so the caller falls back visibly via a `finder-fallback` head remark.
 * @param {string[]} command @param {any} stateObj @param {string[]} words @param {any} ctx
 * @returns {Promise<{ found: string[], fallback: null } | { found: null, fallback: string }>}
 */
async function invokeFinderModule(command, stateObj, words, ctx) {
  const timeoutMs = (ctx.config?.module_time_limit ?? 600) * 1000;
  try {
    const raw = await invokeModule(
      'finding',
      command,
      { module: 'finding', form: 1, request: words.join(' '), facts: stateObj.facts.text },
      { cwd: ctx.standDir ?? process.cwd(), root: stateObj.rootDir, timeoutMs }
    );
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { found: null, fallback: 'invalid shape' };
    for (const k of Object.keys(raw)) {
      if (k !== 'found' && k !== 'module_id') return { found: null, fallback: `unknown key ${k}` };
    }
    if (raw.module_id !== undefined && typeof raw.module_id !== 'string') return { found: null, fallback: 'invalid module_id' };
    if (!Array.isArray(raw.found) || !raw.found.every((/** @type {unknown} */ x) => typeof x === 'string')) return { found: null, fallback: 'invalid found list' };
    return { found: raw.found, fallback: null };
  } catch (err) {
    if (err instanceof RefusalError && err.code === 'R08') return { found: null, fallback: err.refusalCause || 'module failed' };
    throw err;
  }
}

/**
 * First honest `~` entry for an approximate row returned by a configured finder: names a word that actually stands in
 * the field it cites, or null if the thing holds no searchable word.
 * @param {import('./request.mjs').RequestWord} rw @param {import('./things.mjs').Thing} thing @param {(s: string) => string[]} cutWords
 * @returns {import('./literal.mjs').Entry | null}
 */
function approxEntry(rw, thing, cutWords) {
  for (const field of /** @type {const} */ (['title', 'when', 'text'])) {
    if (thing.words[field].length > 0) return [rw.label, '~', thing.words[field][0], field, null];
  }
  for (const ex of thing.examples) {
    if (ex.words.length > 0) return [rw.label, '~', ex.words[0], 'example', ex.line];
  }
  const addrWords = cutWords(thing.address);
  if (addrWords.length > 0) return [rw.label, '~', addrWords[0], 'address', null];
  return null;
}

/**
 * Build guarded rows from a module's raw address list: keep each unique address present in `byAddress` with honest
 * literal or approximate `matched` entries.
 * @param {string[]} found @param {Map<string, import('./things.mjs').Thing>} byAddress
 * @param {import('./request.mjs').RequestWord[]} request @param {(s: string) => string[]} cutWords
 */
function admittedModuleRows(found, byAddress, request, cutWords) {
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {any[]} */
  const rows = [];
  for (const addr of found) {
    if (seen.has(addr)) continue;
    const thing = byAddress.get(addr);
    // Module contract (program §7.2): finding modules return ways of working only.
    if (!thing || thing.label !== 'way of working') continue;
    const literal = request.map((rw) => literalEntry(rw, thing)).filter((e) => e !== null);
    let matched = literal;
    if (matched.length === 0 && request.length > 0) {
      const approx = approxEntry(request[0], thing, cutWords);
      matched = approx ? [approx] : [];
    }
    if (matched.length === 0) continue;
    seen.add(addr);
    rows.push([thing.address, thing.label, thing.title, thing.when, thing.state, matched]);
  }
  return { seen, rows };
}

/**
 * Guard a configured module's address list: admit only things in the searched set (no out units, no followed-only
 * ways, no filtered-out items), keep honest `matched` entries, append any omitted literal hits (Law 1), and compute
 * the catalogue and counts.
 * @param {string[]} found @param {any} stateObj @param {any} args @param {any} baseline @param {any[]} allBaselineRows @param {string} finderName
 */
export function guardModuleAnswer(found, stateObj, args, baseline, allBaselineRows, finderName) {
  const { allThings, things } = scopedThings(stateObj, {
    part: args.part ?? null,
    kind: args.kind ?? null,
    metaFilters: parseMeta(args.meta ?? []),
  });
  const byAddress = new Map(things.map((t) => [t.address, t]));
  const { seen, rows } = admittedModuleRows(found, byAddress, requestWords(args.words ?? []), searchFold().words);
  // Law 1 (lower bound): append every literal hit the module omitted, in the shipped finder's deterministic order.
  for (const row of allBaselineRows) {
    const hasLiteral = Array.isArray(row[5]) && row[5].some((/** @type {any[]} */ e) => e[1] === '=' || e[1] === '*');
    if (hasLiteral && !seen.has(row[0])) {
      seen.add(row[0]);
      rows.push(row);
    }
  }
  const n = args.limit ?? DEFAULT_LIMIT;
  const shownRows = rows.slice(0, n);
  const shownParts = shownRows.map((r) => byAddress.get(r[0])?.part).filter((p) => typeof p === 'string');
  const catalogue = catalogueOf(stateObj.facts, allThings, args.part ?? null, shownParts);
  const shownCatalogue = catalogue.slice(0, n);
  const baseResult = { ...baseline.result };
  delete baseResult.near_words;
  const metNothing = Array.isArray(baseResult.words)
    ? baseResult.words.filter((/** @type {any[]} */ w) => w[1] === 0).map((/** @type {any[]} */ w) => w[0])
    : [];
  return {
    ...baseline,
    result: {
      ...baseResult,
      finder: finderName,
      function_words: [],
      not_searched: [],
      common: [],
      met_nothing: metNothing,
      rows: shownRows,
      shown: shownRows.length,
      total: rows.length,
      catalogue: shownCatalogue,
      catalogue_shown: shownCatalogue.length,
      catalogue_total: catalogue.length,
    },
  };
}

/**
 * Ways of working found for one request sentence by a built-in finder, used by `test` (AR5 C).
 * @param {any} stateObj @param {string} requestText @param {string} finderName @param {any} catalog
 * @returns {string[]}
 */
export function builtinWayAddresses(stateObj, requestText, finderName, catalog) {
  let req;
  try {
    req = requestWords([requestText]);
  } catch (err) {
    if (err instanceof RefusalError && err.code === 'R01' && err.refusalCause === 'form') return [];
    throw err;
  }
  if (req.length === 0) return [];
  const answer = opFind(stateObj, { words: [requestText], kind: 'way of working', limit: TEST_WAY_LIMIT }, catalog, { finder: finderName });
  return answer.result.rows.map((/** @type {any[]} */ r) => r[0]);
}
