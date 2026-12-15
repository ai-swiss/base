#!/usr/bin/env node
// The lexical finder of Annex D of specs/program.md: the ways of working of a folder that fit a request, ranked
// from its facts alone. It reads no file and opens no connection.
//
// Integer arithmetic only (BigInt where products exceed 53 bits). Folding uses the runtime's NFKD: two runtimes give
// the same bytes when their Unicode normalization is the version Annex D names (16.0.0); test-contrib checks a
// second build, in Python, on the ten vectors of D.6.
//
// As the module `finding` (configuration key `modules.finding`): one JSON request on standard input,
//   {"module":"finding","form":1,"request":<string>,"facts":<facts text>}, answered by {"found":[...]}.
// By hand, with the facts text on standard input:
//   base facts | node contrib/find-bm25f.mjs [--all-kinds] --request "<sentence>"

import { readFileSync } from "node:fs";

import { fail, readWords, runMain } from "./lib/cli.mjs";
import { FactsError, parseFactsText, readRow } from "./lib/facts.mjs";
import { compareBytes } from "./lib/program.mjs";

const MODULE_NAME = "find-bm25f";

const FIELD_WEIGHTS = [40000n, 30000n, 22000n, 10000n];
const FIELD_B = [30n, 50n, 50n, 75n];
const HUB_TABLE = [1024n, 861n, 724n, 609n];

// A string as the facts write it: JSON escapes for the quote, the backslash and the control characters only.
function encodeFactsString(s) {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    if (ch === 0x22) out += '\\"';
    else if (ch === 0x5c) out += "\\\\";
    else if (ch === 0x08) out += "\\b";
    else if (ch === 0x09) out += "\\t";
    else if (ch === 0x0a) out += "\\n";
    else if (ch === 0x0c) out += "\\f";
    else if (ch === 0x0d) out += "\\r";
    else if (ch < 0x20) out += "\\u00" + ch.toString(16).padStart(2, "0");
    else out += s[i];
  }
  return out + '"';
}

export function formatFoundLine(addresses) {
  return `{"found":[${addresses.map(encodeFactsString).join(",")}]}\n`;
}

// D.2, primitive 1: NFKD (Unicode 16.0.0), strip U+0300..U+036F, ASCII A-Z -> a-z.
function fold(s) {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

// D.2, primitive 2: longest runs of a-z and 0-9 in fold(s).
function tokenize(s) {
  const m = fold(s).match(/[a-z0-9]+/g);
  return m ? m : [];
}

// D.2, primitive 3: integer log2 * 1024 with linear interpolation between powers of two.
function ilog2(x) {
  const n = Number(x);
  if (n <= 1) return 0n;
  const k = 31 - Math.clz32(n >>> 0);
  const p = 1n << BigInt(k);
  const bn = BigInt(n);
  return BigInt(k) * 1024n + ((bn - p) * 1024n) / p;
}

// D.2, primitive 4: IDF for a term appearing in df of N documents.
function computeIdf(df, N) {
  const num = N - df + 1;
  const den = df + 1;
  if (num <= den) return 0n;
  return ilog2(num) - ilog2(den);
}

// D.2, primitive 5: prefix stem match.
function stem(q, t) {
  if (q === t || q.length < 4 || t.length < 4) return false;
  const m = q.length < t.length ? q.length : t.length;
  let lcp = 0;
  while (lcp < m && q.charCodeAt(lcp) === t.charCodeAt(lcp)) {
    lcp++;
  }
  return lcp >= 4 && (lcp === m || lcp * 4 >= m * 3);
}

// D.2, primitive 6: set of 3-character grams of " " + t + " ".
function grams(t) {
  const padded = " " + t + " ";
  const set = new Set();
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

// D.2, primitive 7: bit count of 32-bit unsigned integer.
function popcnt(x) {
  let v = x >>> 0;
  let c = 0;
  while (v !== 0) {
    v &= v - 1;
    c++;
  }
  return c;
}

// D.1, the hub factor: how much of a score a rule passes on, in parts of 1024, for fanout F >= 1.
export function hub(F) {
  if (F >= 4096) return 0n;
  if (F <= 0) return 0n;
  const f = BigInt(F);
  const f4 = f * f * f * f;
  const l = f4.toString(2).length - 1;
  const q = l > 4 ? l - 4 : 0;
  const shift = BigInt(Math.floor(q / 4));
  return HUB_TABLE[q % 4] >> shift;
}

function parseFacts(facts) {
  const parts = new Map(); // address -> title
  const rawDocs = []; // { address, kind, part, description, offered }
  const fieldsByAddr = new Map(); // address -> Array<[token, value]>
  const metasByAddr = new Map(); // address -> Array<[key, value]>
  const tableAddrs = new Set(); // the addresses that hold a `Table` field line: the tables
  const usesLines = []; // Array<[way, thing]>
  const deliveredLines = []; // Array<[rule, way]>

  // The facts as text (one fact per line) or as rows already read, which find-llm passes so that it reads once.
  const rows = Array.isArray(facts) ? facts : parseFactsText(facts);
  for (let i = 0; i < rows.length; i++) {
    // The columns read, by relation (program 2.1), are named in lib/facts.mjs; a row whose text columns are not
    // text is refused at its line.
    const row = readRow(rows[i], i + 1);
    if (row === null) continue;
    if (row.relation === "part") {
      parts.set(row.address, row.title ?? "");
      rawDocs.push({ address: row.address, kind: "part", part: row.address, description: null, offered: false });
    } else if (row.relation === "object") {
      rawDocs.push({ address: row.address, kind: row.kind, part: row.part, description: row.description ?? "", offered: false });
    } else if (row.relation === "field") {
      if (row.token === "Table") tableAddrs.add(row.address);
      if (row.token === "title" || row.token === "Names") {
        let arr = fieldsByAddr.get(row.address);
        if (!arr) {
          arr = [];
          fieldsByAddr.set(row.address, arr);
        }
        arr.push([row.token, row.value ?? ""]);
      }
    } else if (row.relation === "meta") {
      let arr = metasByAddr.get(row.address);
      if (!arr) {
        arr = [];
        metasByAddr.set(row.address, arr);
      }
      arr.push([row.key, row.value ?? ""]);
    } else if (row.relation === "uses") {
      usesLines.push([row.way, row.thing]);
    } else if (row.relation === "delivered") {
      deliveredLines.push([row.rule, row.way]);
    }
  }

  rawDocs.sort((a, b) => compareBytes(a.address, b.address));
  // A way of working marked `(followed only)` is scored as any other and never offered: the `not-offered` lines name it.
  const notOffered = new Set();
  for (const r of rows) if (r[0] === "not-offered") notOffered.add(r[1]);
  for (const doc of rawDocs) doc.offered = doc.kind === "way" && !notOffered.has(doc.address);
  const N = rawDocs.length;
  const addrToDoc = new Map();
  // The document of each table and tool by its address followed by `[`, the prefix of the address of its rows. A table
  // is an `information` object with a `Table` field line: the facts have four kinds.
  const tableOrToolByPrefix = new Map();
  for (let d = 0; d < N; d++) {
    const doc = rawDocs[d];
    addrToDoc.set(doc.address, d);
    const isTable = doc.kind === "information" && tableAddrs.has(doc.address);
    if ((isTable || doc.kind === "tool") && !tableOrToolByPrefix.has(doc.address + "[")) {
      tableOrToolByPrefix.set(doc.address + "[", d);
    }
  }

  // The four fields of each document (D.1) and the frequency of each token in each field.
  const dl = [
    new Array(N).fill(0n),
    new Array(N).fill(0n),
    new Array(N).fill(0n),
    new Array(N).fill(0n),
  ];
  const termMap = new Map(); // term -> { postings: Map<d, [tf0, tf1, tf2, tf3]> }

  function addTokens(d, f, text) {
    if (!text) return;
    const toks = tokenize(text);
    dl[f][d] += BigInt(toks.length);
    for (let i = 0; i < toks.length; i++) {
      const tok = toks[i];
      let entry = termMap.get(tok);
      if (!entry) {
        entry = new Map();
        termMap.set(tok, entry);
      }
      let tfs = entry.get(d);
      if (!tfs) {
        tfs = [0n, 0n, 0n, 0n];
        entry.set(d, tfs);
      }
      tfs[f] += 1n;
    }
  }

  for (let d = 0; d < N; d++) {
    const doc = rawDocs[d];
    const a = doc.address;
    // Field 0: address
    addTokens(d, 0, a);

    // Field 1: identity (field title, field Names, meta key & value)
    const flds = fieldsByAddr.get(a);
    let titleValue = null;
    if (flds) {
      for (let i = 0; i < flds.length; i++) {
        const [tok, val] = flds[i];
        addTokens(d, 1, val);
        if (tok === "title" && titleValue === null) {
          titleValue = val;
        }
      }
    }
    const metas = metasByAddr.get(a);
    if (metas) {
      for (let i = 0; i < metas.length; i++) {
        addTokens(d, 1, metas[i][0]);
        addTokens(d, 1, metas[i][1]);
      }
    }

    // Field 2: description (object[7], none for part), then title if present and != description
    if (doc.description !== null) {
      addTokens(d, 2, doc.description);
    }
    if (titleValue !== null && titleValue !== doc.description) {
      addTokens(d, 2, titleValue);
    }

    // Field 3: partTitle
    const partTitle = parts.get(doc.part);
    if (partTitle !== undefined) {
      addTokens(d, 3, partTitle);
    }
  }

  // Vocabulary sorted by bytes (tokens are ASCII a-z0-9)
  const vocabTerms = Array.from(termMap.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const vocabIndex = new Map();
  const vocab = new Array(vocabTerms.length);
  const gramIndex = new Map(); // 3-gram -> Array<v>

  for (let v = 0; v < vocabTerms.length; v++) {
    const term = vocabTerms[v];
    const postings = termMap.get(term);
    const df = postings.size;
    const idf = computeIdf(df, N);
    const g = grams(term);
    vocabIndex.set(term, v);
    vocab[v] = { term, df, idf, postings, grams: g, nv: g.size };
    for (const gr of g) {
      let list = gramIndex.get(gr);
      if (!list) {
        list = [];
        gramIndex.set(gr, list);
      }
      list.push(v);
    }
  }

  // The two kinds of link (D.1): usedBy from `uses` lines, ways and rules from `delivered` lines.
  const usedBy = Array.from({ length: N }, () => new Set());
  for (let i = 0; i < usesLines.length; i++) {
    const [wayAddr, thingAddr] = usesLines[i];
    const w = addrToDoc.get(wayAddr);
    if (w === undefined) continue;
    let s = addrToDoc.get(thingAddr);
    // The longest prefix that ends with a `[` of the thing's address and names a table or a tool: each `[` of the
    // address is looked up, from the last, so the cost is that of the address and not of the number of tables.
    for (let at = thingAddr.lastIndexOf("["); s === undefined && at !== -1; at = thingAddr.lastIndexOf("[", at - 1)) {
      s = tableOrToolByPrefix.get(thingAddr.slice(0, at + 1));
      if (at === 0) break;
    }
    if (s !== undefined) {
      usedBy[s].add(w);
    }
  }

  const ways = Array.from({ length: N }, () => new Set());
  const rules = Array.from({ length: N }, () => new Set());
  for (let i = 0; i < deliveredLines.length; i++) {
    const [ruleAddr, wayAddr] = deliveredLines[i];
    const r = addrToDoc.get(ruleAddr);
    const w = addrToDoc.get(wayAddr);
    // A rule is delivered to parts too (their pages); the links and the fanout count the ways of working alone.
    if (r !== undefined && w !== undefined && rawDocs[w].kind === "way") {
      ways[r].add(w);
      rules[w].add(r);
    }
  }

  // avgdl100 (D.3)
  const avgdl100 = [0n, 0n, 0n, 0n];
  if (N > 0) {
    const bN = BigInt(N);
    for (let f = 0; f < 4; f++) {
      let sum = 0n;
      for (let d = 0; d < N; d++) sum += dl[f][d];
      const avg = (sum * 100n) / bN;
      avgdl100[f] = avg > 10n ? avg : 10n;
    }
  }

  return { docs: rawDocs, N, dl, avgdl100, vocab, vocabIndex, gramIndex, usedBy, ways, rules };
}

export function scoreFacts(factsText, request) {
  const corpus = parseFacts(factsText);
  const { docs, N, dl, avgdl100, vocab, vocabIndex, gramIndex, usedBy, ways, rules } = corpus;

  if (N === 0) {
    return { docs, avgdl100, bm25: [], tri: [], fused: new Map(), ranked: [] };
  }

  // D.3: Channel A (words)
  const bm25 = new Array(N).fill(0n);
  const mask = new Uint32Array(N);

  const rExact = fold(request).replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, "");
  let exact = -1;
  for (let d = 0; d < N; d++) {
    if (fold(docs[d].address) === rExact) {
      exact = d;
      bm25[exact] = 200000n;
      break;
    }
  }

  const rawTokens = tokenize(request);
  const queryTerms = [];
  const seenQuery = new Set();
  for (let i = 0; i < rawTokens.length && queryTerms.length < 30; i++) {
    const t = rawTokens[i];
    if (!seenQuery.has(t)) {
      seenQuery.add(t);
      queryTerms.push(t);
    }
  }
  const Q = queryTerms.length;

  function scoreTerm(entry, mult, bitIndex) {
    const idf = entry.idf;
    const bit = (1 << bitIndex) >>> 0;
    for (const [d, tfs] of entry.postings) {
      let pseudo = 0n;
      for (let f = 0; f < 4; f++) {
        const tf = tfs[f];
        if (tf > 0n) {
          const denom = 100n - FIELD_B[f] + (FIELD_B[f] * dl[f][d] * 100n) / avgdl100[f];
          pseudo += (tf * FIELD_WEIGHTS[f]) / denom;
        }
      }
      const sat = (pseudo * 1024n) / (pseudo + 150n);
      bm25[d] += (idf * sat * mult) / 4096n;
      mask[d] = (mask[d] | bit) >>> 0;
    }
  }

  let informative = 0;
  for (let i = 0; i < Q; i++) {
    const qi = queryTerms[i];
    const vIdx = vocabIndex.get(qi);
    if (vIdx !== undefined) {
      const entry = vocab[vIdx];
      if (entry.idf > 0n) {
        scoreTerm(entry, 4n, i);
        informative++;
      }
    } else {
      informative++;
    }
    for (let v = 0; v < vocab.length; v++) {
      const entry = vocab[v];
      if (entry.idf > 0n && stem(qi, entry.term)) {
        scoreTerm(entry, 3n, i);
      }
    }
  }
  if (informative === 0) {
    informative = Q > 1 ? Q : 1;
  }

  // D.4: Channel B (3-grams)
  const tri = new Array(N).fill(0n);
  const triMask = new Uint32Array(N);

  for (let i = 0; i < Q; i++) {
    const qi = queryTerms[i];
    if (qi.length < 3) continue;
    const qGrams = grams(qi);
    const nq = qGrams.size;
    const interCounts = new Map();
    for (const gr of qGrams) {
      const vList = gramIndex.get(gr);
      if (!vList) continue;
      for (let k = 0; k < vList.length; k++) {
        const v = vList[k];
        interCounts.set(v, (interCounts.get(v) || 0) + 1);
      }
    }
    const candidates = [];
    for (const [v, inter] of interCounts) {
      const nv = vocab[v].nv;
      const dice = Math.floor((inter * 2000) / (nq + nv));
      const contain = nv >= 6 && nq > nv ? Math.floor((inter * 1000) / nv) : 0;
      const sim = dice > contain ? dice : contain;
      if (sim >= 480) {
        candidates.push({ v, sim });
      }
    }
    candidates.sort((a, b) => (b.sim !== a.sim ? b.sim - a.sim : a.v - b.v));
    const topCount = candidates.length < 4 ? candidates.length : 4;
    const bit = (1 << i) >>> 0;
    for (let k = 0; k < topCount; k++) {
      const { v, sim } = candidates[k];
      const entry = vocab[v];
      if (entry.idf <= 0n) continue;
      const w = (entry.idf * BigInt(sim)) / 1000n;
      for (const [d, tfs] of entry.postings) {
        const boost = tfs[0] > 0n ? 4n : tfs[1] > 0n ? 3n : tfs[2] > 0n ? 2n : 1n;
        tri[d] += w * boost;
        triMask[d] = (triMask[d] | bit) >>> 0;
      }
    }
  }

  // D.5, step 1: two lists, cut after 100
  const r1 = [];
  const r2 = [];
  for (let d = 0; d < N; d++) {
    if (bm25[d] > 0n) r1.push(d);
    if (tri[d] > 0n) r2.push(d);
  }
  r1.sort((a, b) => (bm25[b] !== bm25[a] ? (bm25[b] > bm25[a] ? 1 : -1) : a - b));
  r2.sort((a, b) => (tri[b] !== tri[a] ? (tri[b] > tri[a] ? 1 : -1) : a - b));
  if (r1.length > 100) r1.length = 100;
  if (r2.length > 100) r2.length = 100;

  // D.5, step 2: one fused score
  const fused = new Map();
  const bInfo = BigInt(informative);
  for (let i = 0; i < r1.length; i++) {
    const d = r1[i];
    const cov = d === exact ? bInfo : BigInt(popcnt(mask[d]));
    let scale = (cov * 100n) / bInfo;
    if (scale > 100n) scale = 100n;
    const add = ((60000000n / BigInt(61 + i)) * scale) / 100n;
    fused.set(d, (fused.get(d) || 0n) + add);
  }
  for (let i = 0; i < r2.length; i++) {
    const d = r2[i];
    const cov = BigInt(popcnt(triMask[d]));
    let scale = (cov * 100n) / bInfo;
    if (scale > 100n) scale = 100n;
    const add = ((51000000n / BigInt(61 + i)) * scale) / 100n;
    fused.set(d, (fused.get(d) || 0n) + add);
  }

  // D.5, step 3: the links, only when no address matches exactly
  if (exact === -1 && fused.size > 0) {
    const preRanked = Array.from(fused.keys()).sort((a, b) => {
      const fa = fused.get(a);
      const fb = fused.get(b);
      if (fb !== fa) return fb > fa ? 1 : -1;
      return a - b;
    });
    const seedCount = preRanked.length < 2 ? preRanked.length : 2;
    const gain = new Map();

    const recordGain = (t, add, floor) => {
      if (add < floor) return;
      const prev = gain.get(t);
      if (prev === undefined || add > prev) {
        gain.set(t, add);
      }
    };

    for (let j = 0; j < seedCount; j++) {
      const s = preRanked[j];
      const fs = fused.get(s);
      const base = (fs / 100n) * (j === 0 ? 25n : 18n);
      const floor = fs / 25n;

      // Link 1: Used by
      for (const t of usedBy[s]) {
        recordGain(t, base, floor);
      }

      // Link 2: Rule to its ways of working (one hop)
      const fanS = ways[s].size;
      if (fanS > 0) {
        const add = (base * hub(fanS)) / 1024n;
        for (const t of ways[s]) {
          recordGain(t, add, floor);
        }
      }

      // Link 3: Way of working to its rules, and through each rule to siblings (two hops)
      for (const r of rules[s]) {
        const fanR = ways[r].size;
        if (fanR === 0) continue;
        const pass = (base * hub(fanR)) / 1024n;
        recordGain(r, pass, floor);
        const sibAdd = pass / 2n;
        for (const t of ways[r]) {
          if (t !== s) {
            recordGain(t, sibAdd, floor);
          }
        }
      }
    }

    for (const [t, g] of gain) {
      const cur = fused.get(t) || 0n;
      const next = cur > g ? cur + g / 4n : g + cur / 4n;
      fused.set(t, next);
    }
  }

  // D.5, step 4: the final ranking
  const ranked = Array.from(fused.keys()).sort((a, b) => {
    const fa = fused.get(a);
    const fb = fused.get(b);
    if (fb !== fa) return fb > fa ? 1 : -1;
    return a - b;
  });

  return { docs, avgdl100, bm25, tri, fused, ranked };
}

export function findFacts(factsText, request, { allKinds = false, limit = 5 } = {}) {
  const { docs, ranked } = scoreFacts(factsText, request);
  const out = [];
  for (let i = 0; i < ranked.length && out.length < limit; i++) {
    const doc = docs[ranked[i]];
    if (allKinds || doc.offered) {
      out.push(doc.address);
    }
  }
  return out;
}

/**
 * The request of the wire form (7.3) read from standard input: `{ request, facts }`. Anything else ends the module
 * with code 2, cause `input`. find-llm reads its request with this function too.
 */
export function readFindingRequest(stdinText) {
  let payload;
  try {
    payload = JSON.parse(stdinText);
  } catch {
    fail(2, "input", "standard input is not valid JSON");
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload) ||
    payload.module !== "finding" ||
    payload.form !== 1 ||
    typeof payload.request !== "string" ||
    typeof payload.facts !== "string"
  ) {
    fail(2, "input", 'request must be {"module":"finding","form":1,"request":string,"facts":string}');
  }
  return { request: payload.request, facts: payload.facts };
}

function main() {
  const words = readWords(process.argv.slice(2), { "--all-kinds": "switch", "--request": "text" });
  const stdinText = readFileSync(0, "utf8");
  const { request, facts } =
    words["--request"] !== undefined ? { request: words["--request"], facts: stdinText } : readFindingRequest(stdinText);

  let found;
  try {
    found = findFacts(facts, request, { allKinds: words["--all-kinds"] === true, limit: 5 });
  } catch (err) {
    // Facts that are not the program's are the caller's input; any other error is a defect of this module.
    if (err instanceof FactsError) fail(2, "input", err.message);
    throw err;
  }
  process.stdout.write(formatFoundLine(found));
}

runMain(import.meta.url, MODULE_NAME, main);
