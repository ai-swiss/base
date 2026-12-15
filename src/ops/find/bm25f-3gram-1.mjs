// The finder `bm25f-3gram-1` (ring 3, CONCEPTION 4.5.2) and its variants: a BM25F over four fields (title and address,
// when, example lines, text) with exact words and a prefix stem, fused by reciprocal rank with a BM25 over character
// 3-grams. Every value is a whole number (BigInt); lengths and grams count code points; a word of a script written
// without spaces (a pair of the search fold) is one gram of its own. Ties fall to the bytes of the address. Held to the
// four laws of Part 1 behind the literal set: every literal hit is a row; a row no word meets literally names, in a `~`
// entry, a word that stands in the field the entry names; `met_nothing` names every request word that meets no thing
// literally.
//
// The variants change what a row reached by no literal word may be, never the scores: `neighbourRows` gives the rows
// reached by 3-grams alone (else the grams only order the rows the BM25F half reaches); `address` makes the address a
// field of the finder, in the 3-gram index and in entries (else a row reached through its address alone is not given);
// `nearWords` names, for each word of `met_nothing`, the words of the folder whose grams are most alike.

import { cmpBytes } from '../../core/order.mjs';
import { literalEntry } from './literal.mjs';

/**
 * @typedef {import('./things.mjs').Thing} Thing
 * @typedef {import('./request.mjs').RequestWord} RequestWord
 * @typedef {import('./literal.mjs').Entry} Entry
 * @typedef {{ thing: Thing, matched: Entry[] }} Row
 * @typedef {import('./finders.mjs').FirstLine} FirstLine
 * @typedef {{ neighbourRows: boolean, address: boolean, nearWords: { min: number, most: number } | null }} Options
 */

/** The ranking constants, shared by every variant. */
const RANKING = [
  'fields title+address when example text',
  'weights 300 200 200 100',
  'b 30 50 50 75 (per 100)',
  'avg_len floor(100*sum/N) min 10',
  'sat_k 12000; sat_scale 1024',
  'idf ilog2(2N+2)-ilog2(2df+1) min 1; ilog2 scale 1024, linear between powers of two',
  'prefix_min 4; prefix_ratio 3/4; exact_mult 4; prefix_mult 3; mult_div 4096',
  'tri_fields title+address when example; tri_min 3 code points; tri_pad space; tri_k1 120 (per 100); tri_b 75 (per 100); tri_scale 220*10000',
  'nospace: a word holding a code point of a nospace range of sfold.tsv is one gram',
  'rrf_k 60; rrf_weights 60000000 40000000; top_cut 100',
  'ties: bytes of the address; the place of the thing breaks ties only in the two cuts at top_cut',
];

/**
 * The text whose digest names the constants of a finder of this family: the ranking constants, then a line for each
 * rule of its rows in which it departs from `bm25f-3gram-1`.
 * @param {Options} o @returns {string}
 */
export function constantsText(o) {
  return [
    ...RANKING.map((l) => (o.address ? l : l.replace('tri_fields title+address when example', 'tri_fields title when example'))),
    ...(o.neighbourRows ? [] : ['rows: a row no request word meets literally is given only when the bm25f half reaches it']),
    ...(o.address ? [] : ['address: in the bm25f title field for the order only; a row reached through it alone is not given']),
    ...(o.nearWords ? [`near_words: per word of met_nothing that is no prefix word, the words of the fields${o.address ? ' and the address' : ''} of likeness floor(2000*shared/(grams a + grams b)) at least ${o.nearWords.min} per mille, at most ${o.nearWords.most}, by likeness then bytes`] : []),
  ].join('\n');
}

/** The variants, by name: the rules the register gives each and the options of its rows. */
export const BM25F_3GRAM_FINDERS = /** @type {const} */ ({
  'bm25f-3gram-1': { rules: ['literal', 'bm25f', 'prefix-stem', 'trigram', 'rrf'], options: { neighbourRows: true, address: true, nearWords: null } },
  'bm25f-3gram-1-stem': { rules: ['literal', 'bm25f', 'prefix-stem', 'trigram-order', 'rrf'], options: { neighbourRows: false, address: true, nearWords: null } },
  'bm25f-3gram-1-stem-no-address': { rules: ['literal', 'bm25f', 'prefix-stem', 'trigram-order-no-address', 'rrf'], options: { neighbourRows: false, address: false, nearWords: null } },
  'bm25f-3gram-1-near-words': { rules: ['literal', 'bm25f', 'prefix-stem', 'trigram-order', 'rrf', 'near-words'], options: { neighbourRows: false, address: true, nearWords: { min: 601, most: 3 } } },
  'bm25f-3gram-1-near-words-no-address': { rules: ['literal', 'bm25f', 'prefix-stem', 'trigram-order-no-address', 'rrf', 'near-words'], options: { neighbourRows: false, address: false, nearWords: { min: 601, most: 3 } } },
});

const FIELD_W = [300n, 200n, 200n, 100n];
const FIELD_B = [30n, 50n, 50n, 75n];
const SAT_K = 12000n;
const RRF_K = 60n;
const BM25_RRF_W = 60000000n;
const TRI_RRF_W = 40000000n;
const TOP_CUT = 100;
const ENTRY_FIELDS = /** @type {const} */ (['title', 'when', 'text']);

/** floor(log2(x) * 1024), linear between powers of two, in whole numbers. @param {bigint} x */
export function ilog2Big(x) {
  if (x <= 1n) return 0n;
  let k = 0n;
  let tmp = x;
  while (tmp > 1n) {
    tmp >>= 1n;
    k += 1n;
  }
  const p = 1n << k;
  return k * 1024n + ((x - p) * 1024n) / p;
}

/** IDF scaled by 1024: ilog2(2N + 2) - ilog2(2df + 1), at least 1. @param {number} df @param {number} N */
export function integerIdf(df, N) {
  if (df <= 0 || N <= 0) return 0n;
  const num = 2n * BigInt(N) + 2n;
  const den = 2n * BigInt(df) + 1n;
  if (num <= den) return 1n;
  const v = ilog2Big(num) - ilog2Big(den);
  return v > 1n ? v : 1n;
}

/** The 3-grams of " " + w + " ", in code points. @param {string} w */
export function trigramsOf(w) {
  const s = [' ', ...w, ' '];
  const out = [];
  for (let i = 0; i + 3 <= s.length; i++) out.push(s[i] + s[i + 1] + s[i + 2]);
  return out;
}

/** Prefix stem: both of 4 code points or more, a common prefix of 4 or more covering the shorter or 3/4 of it. @param {string} q @param {string} t */
export function prefixStem(q, t) {
  if (q === t) return false;
  const a = [...q];
  const b = [...t];
  if (a.length < 4 || b.length < 4) return false;
  const m = a.length < b.length ? a.length : b.length;
  let lcp = 0;
  while (lcp < m && a[lcp] === b[lcp]) lcp++;
  return lcp >= 4 && (lcp === m || lcp * 4 >= m * 3);
}

/**
 * The likeness of two sets of grams, per mille: floor(2000 * shared / (|a| + |b|)), in whole numbers; 0 when both are
 * empty. @param {Set<string>} a @param {Set<string>} b
 */
export function gramLikeness(a, b) {
  const total = a.size + b.size;
  if (total === 0) return 0;
  let shared = 0;
  for (const g of a) if (b.has(g)) shared++;
  const scaled = 2000 * shared;
  return (scaled - (scaled % total)) / total;
}

/** The grams of a word: itself for a word of a script without spaces, else its 3-grams, none under 3 code points. @param {(cp: number) => boolean} isNospace */
export function gramsWith(isNospace) {
  const hasNospace = (/** @type {string} */ w) => [...w].some((ch) => isNospace(/** @type {number} */ (ch.codePointAt(0))));
  return (/** @type {string} */ w) => {
    if (hasNospace(w)) return [w];
    return [...w].length >= 3 ? trigramsOf(w) : [];
  };
}

/** @typedef {Map<string, Map<number, [bigint, bigint, bigint, bigint]>>} Postings */

/**
 * The BM25F index of the four fields (title and address, when, example lines, text), with the words of each address.
 * @param {Thing[]} things @param {(s: string) => string[]} cutWords
 */
function fieldIndex(things, cutWords) {
  const N = things.length;
  const dl = [new Array(N).fill(0n), new Array(N).fill(0n), new Array(N).fill(0n), new Array(N).fill(0n)];
  /** @type {Postings} */
  const post = new Map();
  const addrWordsOf = things.map((t) => cutWords(t.address));
  things.forEach((t, d) => {
    const fields = [[...t.words.title, ...addrWordsOf[d]], t.words.when, t.examples.flatMap((e) => e.words), t.words.text];
    fields.forEach((ws, f) => {
      dl[f][d] += BigInt(ws.length);
      for (const w of ws) {
        const p = post.get(w) ?? new Map();
        post.set(w, p);
        const tfs = p.get(d) ?? [0n, 0n, 0n, 0n];
        p.set(d, tfs);
        tfs[f] += 1n;
      }
    });
  });
  const avg100 = dl.map((lengths) => atLeastTen(N > 0 ? (lengths.reduce((a, b) => a + b, 0n) * 100n) / BigInt(N) : 100n));
  const vocab = [...post.keys()].sort(cmpBytes);
  const idf = new Map(vocab.map((w) => [w, integerIdf(/** @type {Map<any, any>} */ (post.get(w)).size, N)]));
  return { N, dl, avg100, post, vocab, idf, addrWordsOf };
}

/** @param {bigint} v */
const atLeastTen = (v) => (v > 10n ? v : 10n);

/**
 * The BM25 index of the 3-grams of the title, the address where it is a field, the when value and the example lines.
 * @param {Thing[]} things @param {string[][]} addrWordsOf @param {(w: string) => string[]} gramsOf @param {boolean} address
 */
function gramIndex(things, addrWordsOf, gramsOf, address) {
  const N = things.length;
  const gDl = new Array(N).fill(0n);
  /** @type {Map<string, Map<number, bigint>>} */
  const gPost = new Map();
  let gTot = 0n;
  things.forEach((t, d) => {
    const gs = [...t.words.title, ...(address ? addrWordsOf[d] : []), ...t.words.when, ...t.examples.flatMap((e) => e.words)].flatMap(gramsOf);
    gDl[d] = BigInt(gs.length);
    gTot += gDl[d];
    /** @type {Map<string, bigint>} */
    const counts = new Map();
    for (const g of gs) counts.set(g, (counts.get(g) ?? 0n) + 1n);
    for (const [g, tf] of counts) {
      const p = gPost.get(g) ?? new Map();
      gPost.set(g, p);
      p.set(d, tf);
    }
  });
  const gAvg100 = atLeastTen(N > 0 ? (gTot * 100n) / BigInt(N) : 100n);
  const gIdf = new Map([...gPost.entries()].map(([g, p]) => [g, integerIdf(p.size, N)]));
  return { gDl, gAvg100, gPost, gIdf };
}

/**
 * The words a near word may be drawn from, by gram, each list in the order of the bytes of its words: the words of
 * every field, and of the address where it is a field.
 * @param {Thing[]} things @param {string[][]} addrWordsOf @param {(w: string) => string[]} gramsOf @param {boolean} address
 */
function nearIndex(things, addrWordsOf, gramsOf, address) {
  /** @type {Set<string>} */
  const pool = new Set();
  things.forEach((t, d) => {
    for (const w of [...t.words.title, ...t.words.when, ...t.words.text, ...t.examples.flatMap((e) => e.words), ...(address ? addrWordsOf[d] : [])]) pool.add(w);
  });
  /** @type {Map<string, string[]>} */
  const nearByGram = new Map();
  for (const w of [...pool].sort(cmpBytes)) {
    for (const g of new Set(gramsOf(w))) {
      const list = nearByGram.get(g);
      if (list) list.push(w);
      else nearByGram.set(g, [w]);
    }
  }
  return nearByGram;
}

/**
 * Every index of a list of things. @param {Thing[]} things @param {(s: string) => string[]} cutWords
 * @param {(w: string) => string[]} gramsOf @param {boolean} address
 */
function buildIndex(things, cutWords, gramsOf, address) {
  const fields = fieldIndex(things, cutWords);
  return { ...fields, ...gramIndex(things, fields.addrWordsOf, gramsOf, address), nearByGram: nearIndex(things, fields.addrWordsOf, gramsOf, address) };
}

/** @typedef {ReturnType<typeof buildIndex>} Index */

/**
 * The first field of a thing, in the order of a literal entry, whose words hold `word`, with its line; then its
 * address where the address is a field; null if none.
 * @param {Thing} thing @param {string} word @param {string[] | null} addrWords
 * @returns {[string, string | null] | null}
 */
function fieldHolding(thing, word, addrWords) {
  for (const f of ENTRY_FIELDS) if (thing.words[f].includes(word)) return [f, null];
  for (const ex of thing.examples) if (ex.words.includes(word)) return ['example', ex.line];
  if (addrWords?.includes(word)) return ['address', null];
  return null;
}

/**
 * The `~` entry of a row reached by 3-grams alone: the request word and the word of the thing that share the most
 * distinct grams; ties to the request order, then the field order title, when, text, example, then reading order. The
 * words of the address, where it is a field, are looked at only when no word of another field shares a gram. Null when
 * no word shares one.
 * @param {RequestWord[]} request @param {Thing} thing @param {string[] | null} addrWords @param {(w: string) => string[]} gramsOf
 * @returns {Entry | null}
 */
function gramEntry(request, thing, addrWords, gramsOf) {
  const reqGrams = request.map((rw) => new Set(gramsOf(rw.word)));
  /** @param {[string, string, string | null][]} cands @returns {Entry | null} */
  const best = (cands) => {
    let top = 0;
    /** @type {Entry | null} */
    let entry = null;
    request.forEach((rw, i) => {
      for (const [w, field, line] of cands) {
        let shared = 0;
        for (const g of new Set(gramsOf(w))) if (reqGrams[i].has(g)) shared++;
        if (shared > top) {
          top = shared;
          entry = [rw.label, '~', w, field, line];
        }
      }
    });
    return entry;
  };
  /** @type {[string, string, string | null][]} */
  const inFields = [];
  for (const f of ENTRY_FIELDS) for (const w of thing.words[f]) inFields.push([w, f, null]);
  for (const ex of thing.examples) for (const w of ex.words) inFields.push([w, 'example', ex.line]);
  return best(inFields) ?? best((addrWords ?? []).map((w) => [w, 'address', null]));
}

/**
 * The terms of the BM25F half a request word reaches: itself, its prefix-stem terms, or for a prefix word every term
 * that starts with it, each with its multiplier of 4096 and whether it is a stem.
 * @param {Index} ix @param {RequestWord} rw @returns {[string, bigint, boolean][]}
 */
function termsOf(ix, rw) {
  const q = rw.word;
  if (rw.prefix) return ix.vocab.filter((v) => v.startsWith(q)).map((v) => [v, 4n, false]);
  /** @type {[string, bigint, boolean][]} */
  const out = ix.post.has(q) ? [[q, 4n, false]] : [];
  for (const v of ix.vocab) if (v !== q && prefixStem(q, v)) out.push([v, 3n, true]);
  return out;
}

/** The BM25F weight of one term in one thing, before its IDF. @param {Index} ix @param {number} d @param {bigint[]} tfs */
function saturated(ix, d, tfs) {
  let pseudo = 0n;
  for (let f = 0; f < 4; f++) {
    if (tfs[f] === 0n) continue;
    const denom = 100n - FIELD_B[f] + (FIELD_B[f] * ix.dl[f][d] * 100n) / ix.avg100[f];
    pseudo += (tfs[f] * FIELD_W[f] * 100n) / denom;
  }
  return (pseudo * 1024n) / (pseudo + SAT_K);
}

/**
 * The scores of the BM25F half, and per thing the first request word and term that reached it, a stem first.
 * @param {Index} ix @param {RequestWord[]} request
 */
function bm25fScores(ix, request) {
  /** @type {Map<number, bigint>} */
  const scores = new Map();
  /** @type {Map<number, [string, string]>} */
  const stemHit = new Map();
  /** @type {Map<number, [string, string]>} */
  const termHit = new Map();
  for (const rw of request) {
    for (const [term, mult, isStem] of termsOf(ix, rw)) {
      const wi = /** @type {bigint} */ (ix.idf.get(term));
      for (const [d, tfs] of /** @type {Map<number, bigint[]>} */ (ix.post.get(term))) {
        scores.set(d, (scores.get(d) ?? 0n) + (wi * saturated(ix, d, tfs) * mult) / 4096n);
        if (isStem && !stemHit.has(d)) stemHit.set(d, [rw.label, term]);
        if (!termHit.has(d)) termHit.set(d, [rw.label, term]);
      }
    }
  }
  return { scores, stemHit, termHit };
}

/** The scores of the 3-gram half. @param {Index} ix @param {RequestWord[]} request @param {(w: string) => string[]} gramsOf */
function gramScores(ix, request, gramsOf) {
  /** @type {Map<number, bigint>} */
  const scores = new Map();
  for (const g of new Set(request.flatMap((rw) => gramsOf(rw.word)))) {
    const wi = ix.gIdf.get(g);
    for (const [d, tf] of ix.gPost.get(g) ?? []) {
      const norm = 25n + (75n * ix.gDl[d] * 100n) / ix.gAvg100;
      scores.set(d, (scores.get(d) ?? 0n) + (/** @type {bigint} */ (wi) * tf * 220n * 10000n) / (tf * 10000n + 120n * norm));
    }
  }
  return scores;
}

/** The sign of a difference of whole numbers, with no float on the way. @param {bigint} a @param {bigint} b */
function signOf(a, b) {
  if (a === b) return 0;
  return a > b ? 1 : -1;
}

/**
 * The two halves fused by reciprocal rank, each cut at its first TOP_CUT; ties in a cut to the place of the thing.
 * @param {Map<number, bigint>} s1 @param {Map<number, bigint>} s2
 */
function fuse(s1, s2) {
  const byScore = (/** @type {[number, bigint]} */ a, /** @type {[number, bigint]} */ b) => signOf(b[1], a[1]) || a[0] - b[0];
  /** @type {Map<number, bigint>} */
  const fused = new Map();
  for (const [scores, weight] of /** @type {[Map<number, bigint>, bigint][]} */ ([[s1, BM25_RRF_W], [s2, TRI_RRF_W]])) {
    [...scores.entries()].sort(byScore).slice(0, TOP_CUT).forEach(([d], i) => fused.set(d, (fused.get(d) ?? 0n) + weight / (RRF_K + 1n + BigInt(i))));
  }
  return fused;
}

/**
 * The words of the folder nearest a word, most alike first, of likeness `min` per mille or more, `most` of them.
 * @param {Index} ix @param {string} word @param {{ min: number, most: number }} near @param {(w: string) => string[]} gramsOf
 */
function nearWordsOf(ix, word, near, gramsOf) {
  const mine = new Set(gramsOf(word));
  /** @type {Set<string>} */
  const seen = new Set([word]);
  /** @type {[string, number][]} */
  const scored = [];
  for (const g of mine) {
    for (const w of ix.nearByGram.get(g) ?? []) {
      if (seen.has(w)) continue;
      seen.add(w);
      const like = gramLikeness(mine, new Set(gramsOf(w)));
      if (like >= near.min) scored.push([w, like]);
    }
  }
  scored.sort((a, b) => b[1] - a[1] || cmpBytes(a[0], b[0]));
  return scored.slice(0, near.most).map(([w]) => w);
}

/**
 * A finder of this family, over the words of the search fold.
 * @param {(s: string) => string[]} cutWords @param {(cp: number) => boolean} isNospace @param {Options} options
 * @param {() => void} onIndex called once for each index built
 */
export function createBm25f3gram(cutWords, isNospace, options, onIndex) {
  const gramsOf = gramsWith(isNospace);
  /** @type {WeakMap<Thing[], Index>} */
  const indexes = new WeakMap();
  /** @param {Thing[]} things */
  const indexOf = (things) => {
    let ix = indexes.get(things);
    if (!ix) {
      ix = buildIndex(things, cutWords, gramsOf, options.address);
      indexes.set(things, ix);
      onIndex();
    }
    return ix;
  };

  /**
   * The entry of a row no request word meets literally, or null when the variant does not give such a row: the term
   * of the BM25F half that reached it (a prefix stem first) in the first field that holds it; else, for a variant
   * that gives rows reached by 3-grams alone, the pair of words sharing the most grams.
   * @param {RequestWord[]} request @param {Thing} thing @param {string[]} addrWords
   * @param {([string, string] | undefined)[]} hits @returns {Entry | null}
   */
  const reachEntry = (request, thing, addrWords, hits) => {
    const fieldAddress = options.address ? addrWords : null;
    for (const hit of hits) {
      const at = hit ? fieldHolding(thing, hit[1], fieldAddress) : null;
      if (hit && at) return [hit[0], '~', hit[1], at[0], at[1]];
    }
    return options.neighbourRows ? gramEntry(request, thing, fieldAddress, gramsOf) : null;
  };

  /**
   * @param {{ request: RequestWord[], things: Thing[] }} q
   * @returns {{ rows: Row[], firstLine: FirstLine }}
   */
  return function answer({ request, things }) {
    const ix = indexOf(things);
    const { scores: s1, stemHit, termHit } = bm25fScores(ix, request);
    const fused = fuse(s1, gramScores(ix, request, gramsOf));
    /** @type {{ row: Row, score: bigint }[]} */
    const scored = [];
    /** @type {Set<string>} */
    const metLiterally = new Set();
    things.forEach((thing, d) => {
      const matched = /** @type {Entry[]} */ (request.map((rw) => literalEntry(rw, thing)).filter((e) => e !== null));
      for (const e of matched) metLiterally.add(e[0]);
      const sc = fused.get(d);
      if (matched.length === 0 && sc === undefined) return;
      const reached = matched.length > 0 ? null : reachEntry(request, thing, ix.addrWordsOf[d], [stemHit.get(d), termHit.get(d)]);
      if (matched.length === 0 && reached === null) return;
      scored.push({ row: { thing, matched: reached ? [reached] : matched }, score: sc ?? 0n });
    });
    scored.sort((a, b) => signOf(b.score, a.score) || cmpBytes(a.row.thing.address, b.row.thing.address));
    const unmet = request.filter((rw) => !metLiterally.has(rw.label));
    /** @type {FirstLine} */
    const firstLine = { met_nothing: unmet.map((rw) => rw.label), not_searched: [], common: [] };
    const near = options.nearWords;
    if (near) firstLine.near_words = unmet.filter((rw) => !rw.prefix).flatMap((rw) => nearWordsOf(ix, rw.word, near, gramsOf).map((w) => ({ word: rw.label, folder_word: w })));
    return { rows: scored.map((s) => s.row), firstLine };
  };
}
