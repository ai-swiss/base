#!/usr/bin/env node
// The measure of the finders that keep no neighbour row (the variants of bm25f-3gram-1), by the rule written before
// any run in its log. On the tuning half of the two benches only, and on two sets that no finder was tuned on: the
// 400 answers to nonsense words (200 words, seeded, on the 1,260-way folder and on the hut) and, once it is in the
// tree, the set of requests with a typo, an inflection or a compound word, written by someone who saw no finder.
//
//   node test/bench/measure-variants.mjs --tune [--work <dir>]           cells, laws, scenes, nonsense, thresholds
//   node test/bench/measure-variants.mjs --typos <dir | file.jsonl> [--digest <sha256>] [--work <dir>]
//                                                                     the set of typos, played once per finder
//
// --tune prints, for every finder of the family and for score-1: the count per cell of the tuning half beside draft 1;
// the failures of the four laws, of the definition of met_nothing and of the honesty of `~` entries on every answer;
// the noise scenes and the check of need RT16 as rewritten; and for a finder that proposes near words, the highest
// likeness its first proposal reaches on the nonsense answers, from which its threshold is set. --typos gives each
// finder its rate of right first rows, a finder that proposes words counted after one more call with the word it
// proposes. --work keeps the converted bench folders for a later run. No held-out request is read. No model, no network.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isStartedScript } from '../../scripts/lib/entry.mjs';
import { usePrivateHome } from '../../scripts/lib/private-home.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opFind } from '../../src/ops/find.mjs';
import { BM25F_3GRAM_FINDERS, createBm25f3gram, gramLikeness, gramsWith } from '../../src/ops/find/bm25f-3gram-1.mjs';
import { finderRegister } from '../../src/ops/find/finders.mjs';
import { searchFold } from '../../src/ops/find/fold.mjs';
import { literalMeets } from '../../src/ops/find/literal.mjs';
import { requestWords } from '../../src/ops/find/request.mjs';
import { thingsOf } from '../../src/ops/find/things.mjs';
import { BENCHES, benchDir, readTsv, readTypoSet, requestsOf, splitRule } from './benches.mjs';
import { folderOf } from './replay-find.mjs';
import { dishonestEntries, freshFolder, playScenes, rowsOf } from './scenes.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HUT = join(REPO, 'examples', 'mountain-hut');
const CATALOG = createMessageCatalog('en');
const TOP = 10;
const ALL = 1000000;
const NONSENSE_SEED = 20261204;
const NONSENSE_WORDS = 200;

/** The finders measured: every finder of the bm25f-3gram family in the register, and score-1. */
const measured = () => finderRegister().finders.filter((f) => f.name.startsWith('bm25f-3gram-1') || f.name === 'score-1').map((f) => f.name);
const proposes = (/** @type {string} */ name) => finderRegister().finders.find((f) => f.name === name)?.rules.includes('near-words') ?? false;

/** @param {string} dir */
const stateOf = (dir) => loadState('disk', /** @type {any} */ ({ standDir: dir, foundRoot: dir }));
/** @param {any} state @param {string[]} words @param {string} finder */
const ask = (state, words, finder) => opFind(state, { words, limit: ALL }, CATALOG, { finder });

/** The bench folders, converted once into `work` and reused when they stand there already. @param {string} work */
function benchStates(work) {
  /** @type {Map<string, any>} */
  const states = new Map();
  for (const name of BENCHES.keys()) {
    const ready = join(work, `${name}-folder`);
    states.set(name, stateOf(existsSync(join(ready, 'AGENTS.md')) ? ready : folderOf(name, work)));
  }
  return states;
}

/** The plays of the tuning half: each request of a bench as the raw request and as its query. */
function tuningPlays() {
  const split = splitRule();
  /** @type {{ bench: string, kind: string, language: string, id: string, query: string, right: string[] }[]} */
  const plays = [];
  for (const [name, bench] of BENCHES) {
    for (const kind of bench.kinds) {
      for (const r of requestsOf(name)) {
        if (split.get(r.id) !== 'tuning') continue;
        plays.push({ bench: name, kind, language: r.language, id: r.id, query: /** @type {string} */ (kind === 'query' ? r.query : r.request), right: r.right });
      }
    }
  }
  return plays;
}

/**
 * The nonsense words of the measure: lower-case ASCII words of 5 to 11 letters drawn from a seeded generator, each
 * meeting no thing literally in either folder, in the order drawn.
 * @param {any[]} folders the things of each folder
 */
function nonsenseWords(folders) {
  let s = NONSENSE_SEED;
  const rnd = () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** @type {string[]} */
  const words = [];
  while (words.length < NONSENSE_WORDS) {
    const n = 5 + Math.floor(rnd() * 7);
    let w = '';
    for (let i = 0; i < n; i++) w += String.fromCharCode(97 + Math.floor(rnd() * 26));
    const rq = requestWords([w]);
    if (words.includes(w) || folders.some((things) => literalMeets(rq, things)[0].size > 0)) continue;
    words.push(w);
  }
  return words;
}

/**
 * The failures of one answer against the four laws, the definition of met_nothing (the words of count 0) and the
 * honesty of `~` entries. @param {any} state @param {any} state2 a second read of the same folder
 * @param {string} query @param {string} finder @param {(s: string) => string[]} cutWords @returns {string[]}
 */
function lawFailures(state, state2, query, finder, cutWords) {
  const a = ask(state, [query], finder);
  const same = JSON.stringify(a) === JSON.stringify(ask(state, [query], finder)) && JSON.stringify(a.result) === JSON.stringify(ask(state2, [query], finder).result);
  const things = thingsOf(state);
  const request = requestWords([query]);
  const meets = literalMeets(request, things);
  const rows = rowsOf(a.result);
  const zero = request.filter((_, i) => meets[i].size === 0).map((rw) => rw.label);
  return [
    ...(same ? [] : ['law 4: two calls, two answers']),
    ...lowerBound(request, meets, things, rows),
    ...(JSON.stringify(zero) === JSON.stringify(a.result.met_nothing) ? [] : [`met_nothing ${JSON.stringify(a.result.met_nothing)}, the words of count 0 are ${JSON.stringify(zero)}`]),
    ...honestRows(request, things, rows),
    ...dishonestEntries(state, a, cutWords).map((d) => `~ entry untrue: ${d}`),
  ];
}

/** Law 1: each thing a word meets literally is a row. @param {any[]} request @param {Set<number>[]} meets @param {any[]} things @param {{ address: string }[]} rows */
function lowerBound(request, meets, things, rows) {
  const shown = new Set(rows.map((r) => r.address));
  return request.flatMap((rw, i) => {
    const lost = [...meets[i]].find((d) => !shown.has(things[d].address));
    return lost === undefined ? [] : [`law 1: ${rw.label} meets ${things[lost].address}, no row`];
  });
}

/** Law 3: each row is a thing with an entry, and each `=` or `*` entry is true in its field. @param {any[]} request @param {any[]} things @param {ReturnType<typeof rowsOf>} rows */
function honestRows(request, things, rows) {
  const byAddress = new Map(things.map((t) => [t.address, t]));
  return rows.flatMap((r) => {
    const t = byAddress.get(r.address);
    const head = !t || r.matched.length === 0 ? [`law 3: ${r.address} is no thing searched or has no entry`] : [];
    return [...head, ...r.matched.filter((e) => e.how !== '~' && !literalHolds(request, t, e)).map((e) => `law 3: ${r.address} ${e.word} ${e.how} ${e.textWord} (${e.field})`)];
  });
}

/** Whether an entry `=` or `*` is true for the literal relation in the field it names. @param {any[]} request @param {any} t @param {any} e */
function literalHolds(request, t, e) {
  const rw = request.find((x) => x.label === e.word);
  const words = e.field === 'example' ? t?.examples.find((/** @type {any} */ x) => x.line === e.line)?.words ?? [] : t?.words[e.field] ?? [];
  if (!rw || !words.includes(e.textWord)) return false;
  return e.how === '=' ? !rw.prefix && e.textWord === rw.word : e.how === '*' && rw.prefix && e.textWord.startsWith(rw.word);
}

/** The place of the first right entry among the rows of an answer, or null. @param {any} answer @param {string[]} right */
function placeIn(answer, right) {
  const at = rowsOf(answer.result).findIndex((r) => right.includes(r.address));
  return at < 0 ? null : at + 1;
}

/** The folders of the measure, each read twice for law 4. @param {string} work */
function foldersOf(work) {
  const states = benchStates(work);
  const again = new Map([...BENCHES.keys()].map((n) => [n, stateOf(join(work, `${n}-folder`))]));
  return { states, again, hut: stateOf(HUT), hut2: stateOf(HUT) };
}

/**
 * The cells of the tuning half for one finder beside those of draft 1, and the failures of the laws on its answers.
 * @param {ReturnType<typeof foldersOf>} f @param {string} finder @param {(s: string) => string[]} cutWords
 */
function tuningOf(f, finder, cutWords) {
  const baseline = new Map([...BENCHES.keys()].flatMap((n) => readTsv(join(benchDir(n), 'baseline-draft-1.tsv')).rows.map((r) => [`${n}\t${r.kind}\t${r.id}`, r.rank])));
  /** @type {Record<string, { n: number, found: number, draft1: number }>} */
  const cells = {};
  /** @type {string[]} */
  const laws = [];
  for (const p of tuningPlays()) {
    const cell = (cells[`${p.bench}/${p.kind}/${p.language}`] ??= { n: 0, found: 0, draft1: 0 });
    cell.n++;
    const place = placeIn(ask(f.states.get(p.bench), [p.query], finder), p.right);
    if (place !== null && place <= TOP) cell.found++;
    const was = baseline.get(`${p.bench}\t${p.kind}\t${p.id}`);
    if (was !== '-' && Number(was) <= TOP) cell.draft1++;
    laws.push(...lawFailures(f.states.get(p.bench), f.again.get(p.bench), p.query, finder, cutWords).map((x) => `${p.id}: ${x}`));
  }
  return { cells, laws };
}

/**
 * The 400 nonsense answers of one finder: the failures of the laws, how many give rows and a proposal, and for a finder
 * that proposes words the highest likeness of a first proposal with no threshold.
 * @param {ReturnType<typeof foldersOf>} f @param {string[]} nonsense @param {string} finder @param {(s: string) => string[]} cutWords
 */
function nonsenseOf(f, nonsense, finder, cutWords) {
  const out = { laws: /** @type {string[]} */ ([]), withRows: 0, proposed: 0, topLikeness: -1 };
  const probe = firstProposal(finder);
  const pairs = [[f.states.get('routage-echelle'), f.again.get('routage-echelle')], [f.hut, f.hut2]];
  for (const w of nonsense) {
    for (const [state, state2] of pairs) {
      out.laws.push(...lawFailures(state, state2, w, finder, cutWords).map((x) => `nonsense ${w}: ${x}`));
      const answer = ask(state, [w], finder);
      out.withRows += answer.result.total > 0 ? 1 : 0;
      out.proposed += (answer.result.near_words ?? []).length > 0 ? 1 : 0;
      if (probe) out.topLikeness = Math.max(out.topLikeness, probe(state, w));
    }
  }
  return out;
}

/** @param {string} work */
function tune(work) {
  const { words: cutWords } = searchFold();
  const f = foldersOf(work);
  const nonsense = nonsenseWords([thingsOf(f.states.get('routage-echelle')), thingsOf(f.hut)]);
  const fresh = freshFolder();
  /** @type {Record<string, any>} */
  const out = { tuning_requests: tuningPlays().length, nonsense_words: nonsense.length, nonsense_sample: nonsense.slice(0, 10), finders: {} };
  for (const finder of measured()) {
    const { cells, laws } = tuningOf(f, finder, cutWords);
    const n = nonsenseOf(f, nonsense, finder, cutWords);
    out.finders[finder] = {
      cells,
      found: Object.values(cells).reduce((sum, c) => sum + c.found, 0),
      law_failures: laws.length + n.laws.length,
      law_examples: [...laws, ...n.laws].slice(0, 8),
      nonsense_answers_with_rows: n.withRows,
      nonsense_answers_with_a_proposal: n.proposed,
      ...(proposes(finder) ? { nonsense_highest_likeness_of_a_first_proposal: n.topLikeness } : {}),
      scenes: playScenes(finder, cutWords, { fresh }),
    };
  }
  return out;
}

/**
 * For a finder that proposes words, the likeness of the first word it would propose for a word with no threshold: the
 * same finder made with a threshold of 0, so that the threshold can be set above every nonsense word. Null for a
 * finder that proposes none.
 * @param {string} finder @returns {((state: any, word: string) => number) | null}
 */
function firstProposal(finder) {
  const family = BM25F_3GRAM_FINDERS[/** @type {keyof typeof BM25F_3GRAM_FINDERS} */ (finder)];
  if (!family?.options.nearWords) return null;
  const fold = searchFold();
  const open = createBm25f3gram(fold.words, fold.isNospace, { ...family.options, nearWords: { min: 0, most: 1 } }, () => {});
  return (state, word) => {
    const near = open({ request: requestWords([word]), things: thingsOf(state) }).firstLine.near_words ?? [];
    return near.length === 0 ? -1 : likenessOf(word, near[0].folder_word);
  };
}

/** The likeness of two words, as the finders that propose words compute it. @param {string} a @param {string} b */
function likenessOf(a, b) {
  const gramsOf = gramsWith(searchFold().isNospace);
  return gramLikeness(new Set(gramsOf(a)), new Set(gramsOf(b)));
}

/**
 * Each finder's right first rows on the set of typos, per half. A finder that proposes words is counted right when its
 * first row is right, or when the request asked again with each word it proposes for (its first proposal in place of
 * the word) gives a right first row.
 * @param {string} dir @param {string} work
 */
function typos(dir, work) {
  const set = readTypoSet(dir);
  const states = benchStates(work);
  states.set('mountain-hut', stateOf(HUT));
  /** @type {Record<string, any>} */
  const out = { requests: set.length, tuning: set.filter((c) => c.half === 'tuning').length, finders: {} };
  for (const finder of measured()) {
    /** @type {Record<string, { n: number, first: number, after_asking_again: number }>} */
    const halves = {};
    const lines = set.map((c) => {
      const h = (halves[`${c.half}/${c.language}`] ??= { n: 0, first: 0, after_asking_again: 0 });
      const { first, again } = rightFirst(states.get(c.folder), c, finder);
      h.n++;
      if (first) h.first++;
      if (again !== null && again.right) h.after_asking_again++;
      return [c.id, c.half, c.language, first || again?.right ? 'right' : 'not right', again?.words ?? '-'].join('\t');
    });
    out.finders[finder] = { halves, lines };
  }
  return out;
}

/**
 * Whether the first row of a request is right, and, when it is not and the answer proposes words, the request asked
 * again with the first word proposed for each word, and whether its first row is right.
 * @param {any} state @param {{ request: string, right: string[] }} c @param {string} finder
 */
function rightFirst(state, c, finder) {
  const answer = ask(state, [c.request], finder);
  if (placeIn(answer, c.right) === 1) return { first: true, again: null };
  const near = answer.result.near_words ?? [];
  if (near.length === 0) return { first: false, again: null };
  /** @type {Map<string, string>} */
  const proposal = new Map();
  for (const n of near) if (!proposal.has(n.word)) proposal.set(n.word, n.folder_word);
  const words = requestWords([c.request]).map((rw) => proposal.get(rw.label) ?? rw.label).join(' ');
  return { first: false, again: { words, right: placeIn(ask(state, [words], finder), c.right) === 1 } };
}

function main() {
  usePrivateHome();
  const argv = process.argv.slice(2);
  const at = (/** @type {string} */ flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] ?? null : null);
  const work = at('--work') ?? mkdtempSync(join(tmpdir(), 'base-measure-variants-'));
  mkdirSync(work, { recursive: true });
  const typoDir = at('--typos');
  const digest = at('--digest');
  if (typoDir !== null && digest !== null) {
    const file = typoDir.endsWith('.jsonl') ? typoDir : join(typoDir, 'cas.jsonl');
    const found = createHash('sha256').update(readFileSync(file)).digest('hex');
    if (found !== digest) throw new Error(`${file} has the SHA-256 ${found}, not the ${digest} recorded for it: it is not played`);
  }
  if (!argv.includes('--tune') && typoDir === null) throw new Error('usage: node test/bench/measure-variants.mjs --tune | --typos <dir> [--work <dir>]');
  const result = typoDir === null ? tune(work) : typos(typoDir, work);
  console.log(JSON.stringify(result, null, 1));
  return 0;
}

if (isStartedScript(import.meta.url)) process.exitCode = main();
