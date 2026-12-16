// The finder `score-1`: the order of `find --rank --all` in draft 1 (its program, section 2.8) ported over the things
// searched of this format, behind the literal set. Its rows are the things that a request word meets literally. Its
// order is the score of draft 1, computed as draft 1 computed it: with its words (the pieces of the slug, no mark taken
// off), over its fields of a thing (its address, its description, its names, the title of its part, its `Meta:` values,
// the titles of the passages that enclose it, its text), rounded to three decimals; then the number of its words held,
// then the address. A row that the words of draft 1 do not reach scores 0 and comes after. It is the last finder of the
// chain of the gate of finding, so that no answer is ordered below that of draft 1 on the benches.
//
// `score-1-int` is the same score written in whole numbers (BigInt, fixed point of 10^18): the natural logarithm by
// an integer series, every weight in thousandths, the rounding to three decimals half up. Floating point in JavaScript
// gives `Math.log` no exact value, so only the integer form gives the same order on every system and every Node.

import { slug } from '../../core/m/program.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { joinDigitGroups } from './fold.mjs';
import { literalEntry } from './literal.mjs';

/**
 * @typedef {import('./things.mjs').Thing} Thing
 * @typedef {import('./literal.mjs').Entry} Entry
 * @typedef {{ thing: Thing, matched: Entry[] }} Row
 * @typedef {{ stem: string, prefix: boolean }} Term
 */

// The weights of draft 1: of a field that holds a word, and of the kind of a thing.
export const SCORE_1_CONSTANTS = 'names 1.5; leaf 1.0; address 0.25; description 0.6; meta 0.6; enclosing 0.4; way 1.15; table 1.1; rule 1.1; passage 1.05; information 0.95; length 0.5';
export const SCORE_1_INT_CONSTANTS = `${SCORE_1_CONSTANTS}; whole numbers: fixed point 10^18; ln(n) = k ln 2 + 2 atanh((n - 2^k)/(n + 2^k)), each series summed until its term is 0; idf ln(2N+2) - ln(2d+1); round half up to thousandths; ties: thousandths, then words held, then bytes of the address`;

const ONE = 10n ** 18n;
/** 2 atanh(num/den) in fixed point, 0 <= num/den < 1, summed until a term is 0. @param {bigint} num @param {bigint} den */
function twoAtanh(num, den) {
  const y = (num * ONE) / den;
  const y2 = (y * y) / ONE;
  let term = y;
  let sum = 0n;
  let k = 1n;
  while (term !== 0n) {
    sum += term / k;
    term = (term * y2) / ONE;
    k += 2n;
  }
  return 2n * sum;
}
const LN2 = twoAtanh(1n, 3n);
// Bounded by its keys, 2N + 2 and 2d + 1, whole numbers below twice the largest list of things the process meets; it
// holds no state of a folder.
/** @type {Map<bigint, bigint>} */
const lnMemo = new Map();
/** ln(n) in fixed point for a whole number n >= 1. @param {bigint} n */
function lnFixed(n) {
  let v = lnMemo.get(n);
  if (v === undefined) {
    const k = BigInt(n.toString(2).length - 1);
    const p = 1n << k;
    v = k * LN2 + twoAtanh(n - p, n + p);
    lnMemo.set(n, v);
  }
  return v;
}

// The weights of a field and of a kind, in thousandths.
const BOOST = { names: 1500n, leaf: 1000n, address: 250n, description: 600n, meta: 600n, enclosing: 400n };
/** @param {Thing} t */
function kindThousandths(t) {
  if (t.kind === 'way') return 1150n;
  if (t.values.includes('table') || t.kind === 'rule') return 1100n;
  if (t.values.includes('passage')) return 1050n;
  return t.kind === 'information' ? 950n : 1000n;
}

/** The words of draft 1 of a text: the pieces of its slug, and those of its copy with digit groups joined. @param {string | null} text */
function draft1Words(text) {
  if (!text) return [];
  const cut = (/** @type {string} */ t) => slug(t).split('-').filter(Boolean);
  const words = cut(text);
  const joined = joinDigitGroups(text);
  return joined === text ? words : [...words, ...cut(joined)];
}

/** The terms of draft 1 of a request: each argument cut at spaces after its digit groups are joined. @param {string[]} args */
function draft1Terms(args) {
  /** @type {Term[]} */
  const terms = [];
  const seen = new Set();
  const add = (/** @type {Term} */ t) => {
    const label = t.prefix ? `${t.stem}*` : t.stem;
    if (!seen.has(label)) {
      seen.add(label);
      terms.push(t);
    }
  };
  for (const piece of joinDigitGroups(args.join(' ')).split(' ').filter(Boolean)) {
    if (piece.endsWith('*')) {
      const stem = slug(piece.slice(0, -1));
      if (stem) add({ stem, prefix: true });
    } else for (const w of draft1Words(piece)) add({ stem: w, prefix: false });
  }
  return terms;
}

/** @param {Set<string>} set @param {Term} t */
function holds(set, t) {
  if (!t.prefix) return set.has(t.stem);
  for (const w of set) if (w.startsWith(t.stem)) return true;
  return false;
}

/**
 * @param {any} facts the facts of the state, for the names, the `Meta:` values, the parts and the passages
 * @param {{ integer: boolean }} [form] `integer` for the score in whole numbers
 */
export function createScore1(facts, { integer } = { integer: false }) {
  const enclosing = enclosingTitles(facts);
  /** @type {WeakMap<Thing, Record<string, Set<string>>>} */
  const fieldsCache = new WeakMap();
  const set = (/** @type {(string | null)[]} */ texts) => new Set(texts.flatMap((s) => draft1Words(s)));
  /** The fields of draft 1 of a thing, and the union of them that a term is held by. @param {Thing} t */
  const fieldsOf = (t) => {
    let f = fieldsCache.get(t);
    if (f) return f;
    const leaf = t.address.includes('#') ? t.address.slice(t.address.lastIndexOf('#') + 1) : t.address.split('/').pop() ?? '';
    const isFile = t.kind === 'information' && !t.address.includes('#');
    const description = t.kind === 'way' ? t.when : isFile ? null : t.title;
    const names = facts.namesByAddr.get(t.address) ?? [];
    const partTitle = t.kind === 'part' ? null : facts.parts.get(t.part)?.title ?? null;
    const metas = (facts.metasByAddr.get(t.address) ?? []).map((/** @type {any} */ m) => m.value);
    const encl = enclosing(t);
    f = {
      names: set(names),
      leaf: set([leaf]),
      address: set([t.address]),
      description: set([description]),
      meta: set(metas),
      enclosing: set(encl),
      all: set([t.address, description, ...names, partTitle, ...metas, ...encl, t.lineTexts.join('\n')]),
    };
    fieldsCache.set(t, f);
    return f;
  };

  /**
   * @param {{ request: import('./request.mjs').RequestWord[], things: Thing[], args: string[] }} q
   * @returns {{ rows: Row[], firstLine: { met_nothing: string[], not_searched: [string, string][], common: [string, number][] } }}
   */
  return function answer({ request, things, args }) {
    /** @type {Row[]} */
    const rows = [];
    for (const thing of things) {
      /** @type {Entry[]} */
      const matched = [];
      for (const rw of request) {
        const e = literalEntry(rw, thing);
        if (e) matched.push(e);
      }
      if (matched.length > 0) rows.push({ thing, matched });
    }

    const terms = draft1Terms(args);
    const N = Math.max(1, things.length);
    const df = terms.map((t) => things.filter((x) => holds(fieldsOf(x).all, t)).length);
    const linesOf = (/** @type {Thing} */ t) => Math.max(1, t.lines);
    const avgLines = things.reduce((sum, t) => sum + linesOf(t), 0) / N;
    /** @type {Map<Row, [number, number]>} */
    const keys = new Map();
    const totalLines = BigInt(things.reduce((sum, t) => sum + linesOf(t), 0));
    for (const row of rows) {
      const f = fieldsOf(row.thing);
      keys.set(row, integer ? integerKey(row.thing, f, terms, df, BigInt(N), totalLines) : floatKey(row.thing, f, terms, df, N, avgLines));
    }
    rows.sort((a, b) => {
      const [sa, ha] = /** @type {[number, number]} */ (keys.get(a));
      const [sb, hb] = /** @type {[number, number]} */ (keys.get(b));
      return sb - sa || hb - ha || cmpBytes(a.thing.address, b.thing.address);
    });
    const met = new Set(rows.flatMap((r) => r.matched.map((e) => e[0])));
    return { rows, firstLine: { met_nothing: request.filter((rw) => !met.has(rw.label)).map((rw) => rw.label), not_searched: [], common: [] } };
  };
}

/**
 * The key of a row as draft 1 computed it: its score in floating point rounded to three decimals, and the number of
 * terms it holds. @param {Thing} t @param {Record<string, Set<string>>} f @param {Term[]} terms @param {number[]} df
 * @param {number} N @param {number} avgLines @returns {[number, number]}
 */
function floatKey(t, f, terms, df, N, avgLines) {
  const excess = Math.max(0, (Math.max(1, t.lines) - Math.max(1, avgLines)) / Math.max(1, avgLines));
  const lenFactor = 1 / (1 + 0.5 * excess);
  const fieldLenFactor = 0.5 + 0.5 * lenFactor;
  let sc = 0;
  let held = 0;
  terms.forEach((term, i) => {
    if (!holds(f.all, term)) return;
    held++;
    const d = df[i] || 1;
    let idf = Math.log(1 + (N - d + 0.5) / (d + 0.5));
    if (N >= 10 && d > N * 0.5) idf *= (N - d + 0.5) / (N * 0.5 + 0.5);
    // Draft 1 summed its weights in floating point in this order; the sum is kept as draft 1 made it, to the last bit.
    let boost = 0;
    if (holds(f.names, term)) boost += 1.5;
    if (holds(f.leaf, term)) boost += 1.0;
    else if (holds(f.address, term)) boost += 0.25;
    if (holds(f.description, term)) boost += 0.6;
    if (holds(f.meta, term)) boost += 0.6;
    if (holds(f.enclosing, term)) boost += 0.4;
    sc += idf * idf * idf * (boost > 0 ? (1.0 + boost) * fieldLenFactor : lenFactor);
  });
  if (t.kind === 'way') sc *= 1.15;
  else if (t.values.includes('table') || t.kind === 'rule') sc *= 1.1;
  else if (t.values.includes('passage')) sc *= 1.05;
  else if (t.kind === 'information') sc *= 0.95;
  return [Math.round(sc * 1000) / 1000, held];
}

/** The weight of the fields of a thing that hold a term, in thousandths. @param {Record<string, Set<string>>} f @param {Term} term */
function boostOf(f, term) {
  let boost = 0n;
  if (holds(f.names, term)) boost += BOOST.names;
  if (holds(f.leaf, term)) boost += BOOST.leaf;
  else if (holds(f.address, term)) boost += BOOST.address;
  if (holds(f.description, term)) boost += BOOST.description;
  if (holds(f.meta, term)) boost += BOOST.meta;
  if (holds(f.enclosing, term)) boost += BOOST.enclosing;
  return boost;
}

/**
 * The key of a row in whole numbers: the score of draft 1 in thousandths, rounded half up, and the number of terms it
 * holds.
 * @param {Thing} t @param {Record<string, Set<string>>} f @param {Term[]} terms @param {number[]} df @param {bigint} N
 * @param {bigint} total the sum over the things of their lines, each at least 1
 * @returns {[number, number]}
 */
function integerKey(t, f, terms, df, N, total) {
  const lines = BigInt(Math.max(1, t.lines));
  // lenFactor = 1 / (1 + excess/2), excess = (lines - A) / A, A = max(1, total / N): 2A / (A + lines) when lines > A.
  // Every thing counts one line at least, so the mean is at least 1 and A is total / N.
  const lenFactor = lines * N > total ? (2n * total * ONE) / (total + lines * N) : ONE;
  const fieldLenFactor = (ONE + lenFactor) / 2n;
  let sc = 0n;
  let held = 0;
  terms.forEach((term, i) => {
    if (!holds(f.all, term)) return;
    held++;
    const d = BigInt(df[i] || 1);
    let idf = lnFixed(2n * N + 2n) - lnFixed(2n * d + 1n);
    if (N >= 10n && 2n * d > N) idf = (idf * (2n * N - 2n * d + 1n)) / (N + 1n);
    const boost = boostOf(f, term);
    const cube = (((idf * idf) / ONE) * idf) / ONE;
    sc += boost > 0n ? (((cube * (1000n + boost)) / 1000n) * fieldLenFactor) / ONE : (cube * lenFactor) / ONE;
  });
  sc = (sc * kindThousandths(t)) / 1000n;
  const thousandths = (sc * 2000n + ONE) / (2n * ONE);
  // A score in thousandths stays far below 2^53, where a number holds every whole number exactly.
  if (thousandths > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`score-1-int: a score of ${thousandths} thousandths is past what a number holds exactly`);
  return [Number(thousandths), held];
}

/**
 * The titles of the passages that strictly enclose a thing of a file. A rule takes none, nor does a part: a part
 * title over a rule would lift rules above the ways of working of the same part.
 * @param {any} facts
 */
function enclosingTitles(facts) {
  /** @type {Map<string, any[]>} */
  const byFile = new Map();
  for (const o of facts.objects.values()) {
    if ((o.factsKind ?? o.kind) !== 'information' || !o.address.includes('#') || !o.description || o.first <= 0 || o.last < o.first) continue;
    if (!byFile.has(o.file)) byFile.set(o.file, []);
    /** @type {any[]} */ (byFile.get(o.file)).push(o);
  }
  return (/** @type {Thing} */ t) => {
    const o = facts.objects.get(t.address);
    if (!o || !t.address.includes('#') || t.kind === 'rule' || o.first <= 0) return [];
    const span = o.last - o.first;
    return (byFile.get(o.file) ?? []).filter((p) => p.address !== t.address && p.first <= o.first && p.last >= o.last && p.last - p.first > span).map((p) => p.description);
  };
}
