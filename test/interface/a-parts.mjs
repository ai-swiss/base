// The part vectors of the family a (lot V5h): `at <part>` on folders of the format's suite whose vector gives pages,
// "the content of the retired page vectors". The source states the rule that chooses them, so that the choice is the
// same wherever it is run; test/interface/vectors/a.mjs adds them to the family.
//
// The pool: the page vectors of suite/vectors.jsonl.gz (those with a member `pages`), in the order of the file, but
// those whose state cannot be written as a folder on every disk (onDisk, below), and those whose facts hold a notice
// N405, N408, N419 or N421: on such a state `at` may carry the id `tidy`, and whether
// a notice is "raised in the thing opened" when the thing is a part is a reading Part 1 leaves open (I.4.3); the id is
// tested by step vectors on a way of working instead. A pair is a vector of the pool and one of its parts (its `part`
// lines, in their order). The rules below take pairs in the order of the pool, each pair once, in this order:
//
//   1. clauses:   for each clause of the format, the first vector of the pool that names it: its first 2 parts;
//   2. languages: every vector whose `Views` field gives a language other than English: each of its parts;
//   3. packages:  every vector of the clauses "3.5 Packages" and "3.9 Pages of a package": its first part that lies
//                 in a declared part below the root;
//   4. no page:   the first 30 pairs whose part has no page in the vector;
//   5. partial:   for each kind of answer of I.5.1 (address in an out unit, withheld gap, shown gap, sound part of a
//                 partial state) and each code that decides it, the first pair;
//   6. several:   the first 5 vectors with 5 parts or more: each of their parts;
//   7. the rest:  every 150th pair of the pool (the first, the 151st, ...) not yet taken.
//
// A pair is played agreed (change, then keep, as a person agrees) when its state is valid and its rank in the chosen
// list is even; else on the disk with no agreed state (I.3.4, case 1). The first 12 chosen pairs of a valid state
// whose part has delivered rules and whose rule files hold no carriage return are played again with `--body`.
// For each kind of answer of rule 5, the first 2 chosen pairs give a vector of their head and next ids alone.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { page, viewGoverns } from '../../src/core/m/page.mjs';
import { programSuite } from '../../src/core/m/program.mjs';

const TIDY_NOTICES = new Set(['N405', 'N408', 'N419', 'N421']);
// The entries whose fault withholds (format 3.2, Withheld): an entry out by one of these is withheld.
const WITHHELD_ENTRY_CODES = new Set(['E101', 'E102', 'E103', 'E115', 'E116']);

/** @typedef {{ v: Record<string, any>, facts: any[][], q: string, kind: string, code: string | null, rule?: number }} Pair */

/** The page path of a part. @param {string} q */
const pagePath = (q) => (q === '.' ? 'INDEX.md' : `${q}/INDEX.md`);
/** Whether a path or address a lies at or below b. @param {string} a @param {string} b */
const under = (a, b) => a === b || a.startsWith(`${b}/`);

/**
 * The page file the vector writes for a part (its member `pages`), the mark line taken off, or null where it writes
 * none for that part.
 * @param {Record<string, any>} v @param {string} q
 */
function pageOf(v, q) {
  const b64 = v.pages[pagePath(q)];
  if (b64 === undefined) return null;
  const text = Buffer.from(b64, 'base64').toString('utf8');
  return text.slice(text.indexOf('\n') + 1);
}

/**
 * The page `at q` gives (I.5.3: `page` holds page(q, M(S)), 3.9 One function): where the vector writes a page file
 * for q, its text; where a declaration governs q and no page file is written for it, because a hand file stands at
 * its page path (3.9: pages(S) never writes over one), the page of the one function, which the reader of the format
 * computes from the facts of the vector, since design 3.8 clause 8 says that `at <part>` still prints the computed
 * page; else null: a part that no declaration governs has no page (3.9, The declaration). A part whose face stopped
 * before its title has none.
 * @param {Pair} p
 */
function pageAt(p) {
  const written = pageOf(p.v, p.q);
  if (written !== null) return written;
  const part = p.facts.find((l) => l[0] === 'part' && l[1] === p.q);
  if (!part || part[3] === null || !viewGoverns(p.q, p.facts)) return null;
  return page(p.q, p.facts, programSuite().pageText);
}

/**
 * The answer of I.5.1 for `at q`: the out unit that holds q (a package, or an entry, at or above its folder), else
 * the gaps of q, else whether the state is partial. A part whose face is out is no address inside an out unit: it is
 * not out itself, and has the gap of its face (format 3.2, Gaps and Provisional lines).
 * @param {any[][]} facts @param {string} q
 * @returns {{ kind: string, code: string | null }}
 */
function answerOf(facts, q) {
  for (const [, unit, address, code] of facts.filter((l) => l[0] === 'out')) {
    if (unit === 'package' && under(q, address)) return { kind: 'withheld unit', code };
    if (unit === 'entry' && q !== '.' && under(q, address)) return { kind: WITHHELD_ENTRY_CODES.has(code) ? 'withheld unit' : 'set aside', code };
  }
  const gaps = facts.filter((l) => l[0] === 'gap' && l[1] === q);
  const withheld = gaps.find((l) => l[5] === 'withheld');
  if (withheld) return { kind: 'withheld gap', code: withheld[3] };
  if (gaps.length) return { kind: 'shown gap', code: gaps[0][3] };
  const out = facts.find((l) => l[0] === 'out');
  return out ? { kind: 'partial sound', code: out[3] } : { kind: 'sound', code: null };
}

/**
 * Whether the state of a vector can be written as a folder on every disk the suite runs on: no entry that is no
 * regular file and no dot entry (the members `other` and `dots` are empty), and paths that a disk which folds case
 * and normalises names keeps distinct and unchanged (each in form C, no two equal lower-cased).
 * @param {Record<string, any>} v
 */
function onDisk(v) {
  if (v.other.length > 0 || v.dots.length > 0) return false;
  const seen = new Map();
  for (const path of Object.keys(v.files)) {
    if (path !== path.normalize('NFC')) return false;
    const segments = path.split('/');
    for (let i = 1; i <= segments.length; i++) {
      const name = segments.slice(0, i).join('/');
      if ((seen.get(name.toLowerCase()) ?? name) !== name) return false;
      seen.set(name.toLowerCase(), name);
    }
  }
  return true;
}

/** The pool of pairs, in the order of the file. @param {string} root @returns {Pair[]} */
function pool(root) {
  const text = gunzipSync(readFileSync(join(root, 'suite', 'vectors.jsonl.gz'))).toString('utf8');
  /** @type {Pair[]} */
  const pairs = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    const v = JSON.parse(line);
    if (!v.pages || !onDisk(v)) continue;
    /** @type {any[][]} */
    const facts = v.facts.split('\n').filter(Boolean).map((/** @type {string} */ l) => JSON.parse(l));
    if (facts.some((l) => l[0] === 'finding' && TIDY_NOTICES.has(l[1]))) continue;
    for (const p of facts.filter((l) => l[0] === 'part')) pairs.push({ v, facts, q: p[1], ...answerOf(facts, p[1]) });
  }
  return pairs;
}

/** Whether the state of a pair is valid. @param {Pair} p */
const valid = (p) => p.facts.some((l) => l[0] === 'state' && l[1] === 'valid');
/** Whether the views of a vector are in a language other than English. @param {Pair} p */
const otherLanguage = (p) => p.facts.some((l) => l[0] === 'field' && l[2] === 'Views' && !/ en$/.test(l[3]));
/** Whether the part of a pair lies in a declared part below the root. @param {Pair} p */
const inPackage = (p) => p.facts.some((l) => l[0] === 'part' && l[1] !== '.' && l[4] !== '' && under(p.q, l[1]));

/**
 * The pairs the rules of this file choose, in their order.
 * @param {Pair[]} all
 * @returns {Pair[]}
 */
function choose(all) {
  /** @type {Pair[]} */
  const out = [];
  const taken = new Set();
  let rule = 0;
  const take = (/** @type {Pair} */ p) => {
    const key = `${p.v.id}\u0000${p.q}`;
    if (taken.has(key)) return false;
    taken.add(key);
    out.push({ ...p, rule });
    return true;
  };
  const byVector = (/** @type {(p: Pair) => boolean} */ f) => [...new Set(all.filter(f).map((p) => p.v))];
  const partsOf = (/** @type {any} */ v) => all.filter((p) => p.v === v);
  rule = 1;
  const clauses = new Set();
  for (const p of all) {
    if (clauses.has(p.v.clause)) continue;
    clauses.add(p.v.clause);
    partsOf(p.v).slice(0, 2).forEach(take);
  }
  rule = 2;
  for (const v of byVector(otherLanguage)) partsOf(v).forEach(take);
  rule = 3;
  for (const v of byVector((p) => p.v.clause === '3.5 Packages' || p.v.clause === '3.9 Pages of a package')) partsOf(v).filter(inPackage).slice(0, 1).forEach(take);
  rule = 4;
  all.filter((p) => pageOf(p.v, p.q) === null).slice(0, 30).forEach(take);
  rule = 5;
  const seen = new Set();
  for (const p of all.filter((x) => x.kind !== 'sound')) {
    const key = `${p.kind} ${p.code}`;
    if (!seen.has(key) && take(p)) seen.add(key);
  }
  rule = 6;
  for (const v of byVector((p) => partsOf(p.v).length >= 5).slice(0, 5)) partsOf(v).forEach(take);
  rule = 7;
  all.filter((_p, i) => i % 150 === 0).forEach(take);
  return out;
}

/** The texts of the rules delivered to the part q, as `--body` gives them (I.5.3), or null where a file holds a CR. */
/** @param {Pair} p */
function bodyRules(p) {
  const objects = new Map(p.facts.filter((l) => l[0] === 'object').map((l) => [l[1], l]));
  const found = p.facts.filter((l) => l[0] === 'delivered' && l[2] === p.q).map((l) => objects.get(l[1]));
  if (found.length === 0 || found.some((o) => !o)) return null;
  const rules = /** @type {any[][]} */ (found);
  const entries = [];
  for (const [, address, , , file, first, last] of rules) {
    const bytes = Buffer.from(p.v.files[file] ?? '', 'base64');
    if (bytes.includes(13) || bytes.length === 0) return null;
    const lines = bytes.toString('utf8').split('\n').slice(first - 1, last);
    entries.push({ address, nature: 'instruction', file, first, last, lines: last - first + 1, text: lines.join('\n') });
  }
  return entries;
}

/** The clauses a part vector names. @param {Pair} p @param {boolean} agree */
function clausesOf(p, agree) {
  return ['I.5.3 at', 'I.8 Pages', ...(p.kind === 'sound' ? [] : ['I.5.1 A partial state']), ...(agree ? [] : ['I.3.4 No agreed state yet'])];
}

/**
 * What `at q` gives for a pair, by I.5.1: the exit, the refusal and, where Part 1 fixes it, the page.
 * @param {Pair} p
 */
function expectOf(p) {
  if (p.kind === 'withheld unit') return { exit: 3, refusal: ['R03', 'withheld'] };
  if (p.kind === 'set aside') return { exit: 3, refusal: ['R03', 'set aside'] };
  if (p.kind === 'withheld gap') return { exit: 3, refusal: ['R03', 'withheld'], page: pageAt(p) };
  return { exit: 0, refusal: null, page: pageAt(p) };
}

/**
 * The ids of head and next that Part 1 gives for `at q` on a pair read with no agreed state (I.4.2, I.4.3, I.5.1):
 * a non-answer carries its state lines and the id of its row alone.
 * @param {Pair} p
 */
function linesOf(p) {
  const gaps = (/** @type {string} */ shown) => new Set(p.facts.filter((l) => l[0] === 'gap' && l[1] === p.q && l[5] === shown).map((l) => `${l[3]} ${l[4]}`)).size;
  if (p.kind === 'withheld unit' || p.kind === 'withheld gap') return { head: ['no-agreed-state', 'withheld'], next: ['set-aside'] };
  if (p.kind === 'set aside') return { head: ['no-agreed-state', 'set-aside'], next: ['set-aside'] };
  if (p.kind === 'shown gap') return { head: ['no-agreed-state', ...Array(gaps('shown')).fill('incomplete')], next: ['not-agreed', 'set-aside'] };
  return { head: ['no-agreed-state', 'set-aside'], next: ['not-agreed', 'set-aside'] };
}

/**
 * The ids of head and next for `at` on a part of a valid state (I.4.2, I.4.3): none once agreed; with no agreed state,
 * the state line `no-agreed-state` and the id `not-agreed` (I.3.4, case 1).
 * @param {boolean} agree
 */
const soundLines = (agree) => (agree ? { head: [], next: [] } : { head: ['no-agreed-state'], next: ['not-agreed'] });

/** A name for a pair in an id. @param {Pair} p */
const nameOf = (p) => `${p.v.id}@${p.q}`;

/**
 * The part vectors of the family a, in the order of the rules.
 * @param {string} root
 * @returns {Record<string, any>[]}
 */
export function partVectors(root) {
  const chosen = choose(pool(root));
  const out = [];
  for (const [i, p] of chosen.entries()) {
    const agree = valid(p) && i % 2 === 0;
    const expect = { ...expectOf(p), ...(p.kind === 'sound' ? soundLines(agree) : {}) };
    out.push({ id: `a:part:${nameOf(p)}`, clause: clausesOf(p, agree), play: 'part', folder: `suite:${p.v.id}`, address: p.q, agree, body: false, kind: p.kind, rule: p.rule, expect });
  }
  const withBody = chosen.filter((p, i) => valid(p) && i % 2 === 0 && bodyRules(p) !== null).slice(0, 12);
  for (const p of withBody) {
    out.push({ id: `a:part-body:${nameOf(p)}`, clause: ['I.5.3 at', 'I.5.3 The texts'], play: 'part', folder: `suite:${p.v.id}`, address: p.q, agree: true, body: true, kind: p.kind, expect: { exit: 0, refusal: null, page: pageAt(p), head: [], next: [], rules: bodyRules(p) } });
  }
  const perKind = new Map();
  for (const p of chosen.filter((x) => x.kind !== 'sound')) {
    if ((perKind.get(p.kind) ?? 0) >= 2) continue;
    perKind.set(p.kind, (perKind.get(p.kind) ?? 0) + 1);
    out.push({ id: `a:part-lines:${nameOf(p)}`, clause: ['I.5.1 A partial state', 'I.4.2 Head lines, state lines, remarks', 'I.4.3 Which ids'], play: 'part', folder: `suite:${p.v.id}`, address: p.q, agree: false, body: false, kind: p.kind, expect: { ...expectOf(p), ...linesOf(p) } });
  }
  return out;
}
