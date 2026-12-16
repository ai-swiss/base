#!/usr/bin/env node
// Every `next:` id of suite-interface/next.tsv and every line of suite-interface/lines.tsv that the JSON form carries
// (regions `head`, `state` and `remark`) is held by a vector of suite-interface/: a vector names it in the `next` or
// `nextCalls` of an expectation, or in its `head` or `headArgs`. An id or a line in force that no vector holds is a
// promise of Part 1 that nothing plays, so the check fails and names it; a row leaves its register with `withdrawn-in`
// rather than stay unplayed.
//
// Two kinds of row are held by no vector, each by a rule of Part 1 and never by a list of today's rows:
//   - the rows whose condition Part 1 gives to the product (I.4.2, I.4.3): the id `no-kernel`, and the remarks of
//     `check` beyond the four that ring 2 fixes. A program may give them or not, so no vector of ring 2 asks for them;
//   - the rows of region `label`, the fixed labels of the text form (I.4.2), which the suite does not play: it plays
//     the JSON form alone.
// A row whose condition no call of the command line can bring about stands in NO_VECTOR with the reason; the check
// prints each such row on every run, and fails once a vector holds it, so that the entry is taken off.
//
//   node scripts/check-held.mjs      exits 1 and names each row no vector holds
//
// scripts/extract-data.mjs --check runs the same function, so the standing gate holds it.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { isStartedScript } from './lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'node scripts/check-held.mjs';

// The remarks that ring 2 fixes (Part 1, I.4.2, the table of remarks); every other row of region `remark` is an
// observation of the product on `check`.
const RING2_REMARKS = new Set(['page-behind', 'kept-state-not-verified', 'the-git-index-was-not-updated', 'finished-an-interrupted-keep', 'finished-an-interrupted-run', 'commit-set-aside', 'harness-setting']);
// The ids whose condition reads data of the product (Part 1, I.4.3).
export const PRODUCT_NEXT = new Set(['no-kernel']);

// The rows whose condition no call of the command line brings about, each with the reason.
const NO_VECTOR = new Map([
  ['the-git-index-was-not-updated', 'git refuses the person\'s index only when another process holds it between the commit and the update of the index (I.3.5, commit step 6)'],
]);

/** The rows in force of a register of suite-interface/ with a header line, by the names of its columns. @param {string} root @param {string} name */
function inForce(root, name) {
  const [head, ...rows] = readFileSync(join(root, 'suite-interface', name), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  for (const column of ['id', 'withdrawn-in']) if (!head.includes(column)) throw new Error(`suite-interface/${name} has no column ${column}: ${SELF} cannot read it`);
  return rows.map((r) => Object.fromEntries(head.map((c, i) => [c, r[i] ?? '']))).filter((r) => r['withdrawn-in'] === '');
}

/**
 * The ids of the remarks of `check` that Part 1 leaves to the product: the rows of region `remark` of lines.tsv beyond
 * those of ring 2 that the vectors hold. A vector of ring 2 does not ask for them, and the player leaves them out of what it compares.
 * @param {string} [root]
 */
export function productHead(root = ROOT) {
  return new Set(inForce(root, 'lines.tsv').filter((r) => r.region === 'remark' && !RING2_REMARKS.has(r.id)).map((r) => r.id));
}

/** Every string a value holds, at any depth. @param {any} v @param {Set<string>} into */
function strings(v, into) {
  if (typeof v === 'string') into.add(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, into);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) strings(x, into);
}

/**
 * The ids that the expectations of the vectors of suite-interface/ name: `next` (its matchers included) and the keys of
 * `nextCalls` for the `next:` ids; `head` and the keys of `headArgs` for the lines.
 * @param {string} root
 */
function heldByVectors(root) {
  const next = new Set();
  const head = new Set();
  const visit = (/** @type {any} */ v) => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (k === 'next') strings(x, next);
      else if (k === 'nextCalls') Object.keys(x).forEach((id) => next.add(id));
      else if (k === 'head') strings(x, head);
      else if (k === 'headArgs') Object.keys(x).forEach((id) => head.add(id));
      visit(x);
    }
  };
  const dir = join(root, 'suite-interface');
  for (const name of readdirSync(dir).filter((n) => /\.jsonl(\.gz)?$/.test(n)).sort()) {
    const raw = readFileSync(join(dir, name));
    (name.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8').split('\n').forEach((line, i) => {
      if (line === '') return;
      try {
        visit(JSON.parse(line));
      } catch (err) {
        throw new Error(`suite-interface/${name}, line ${i + 1}, is no JSON (${/** @type {Error} */ (err).message}): ${SELF} cannot read its vectors`, { cause: err });
      }
    });
  }
  return { next, head };
}

/**
 * What the check says: the problems, each `<file>: <what>`, and one line of what it left to the product, to the text
 * form and to NO_VECTOR.
 * @param {string} [root]
 * @returns {{ problems: string[], said: string }}
 */
export function heldProblems(root = ROOT) {
  const held = heldByVectors(root);
  const product = productHead(root);
  const problems = [];
  const fix = `write a vector of it in test/interface/vectors/, then node test/interface/generate.mjs and node scripts/extract-data.mjs; or withdraw the row (column withdrawn-in)`;
  for (const r of inForce(root, 'next.tsv')) {
    if (PRODUCT_NEXT.has(r.id) || held.next.has(r.id)) continue;
    problems.push(`suite-interface/next.tsv: the id ${r.id} is held by no vector of suite-interface/: ${fix}`);
  }
  const lines = inForce(root, 'lines.tsv');
  for (const r of lines.filter((l) => l.region !== 'label' && !product.has(l.id))) {
    const held_ = held.head.has(r.id);
    if (NO_VECTOR.has(r.id)) {
      if (held_) problems.push(`scripts/check-held.mjs: NO_VECTOR lists ${r.id}, which a vector of suite-interface/ now holds: take the entry off`);
      continue;
    }
    if (!held_) problems.push(`suite-interface/lines.tsv: the line ${r.id} is held by no vector of suite-interface/: ${fix}`);
  }
  for (const id of NO_VECTOR.keys()) if (!lines.some((l) => l.id === id)) problems.push(`scripts/check-held.mjs: NO_VECTOR lists ${id}, which is no line in force of suite-interface/lines.tsv: take the entry off`);
  const labels = lines.filter((l) => l.region === 'label').length;
  const reasons = [...NO_VECTOR].map(([id, why]) => `${id} (${why})`).join('; ') || 'none';
  const said = `${labels} labels of the text form, which the suite does not play; ${product.size + PRODUCT_NEXT.size} rows left to the product by Part 1; held by no vector, each with its reason: ${reasons}`;
  return { problems, said };
}

if (isStartedScript(import.meta.url)) {
  const { problems, said } = heldProblems();
  console.log(`check-held: ${said}`);
  for (const p of problems) console.error(p);
  if (problems.length > 0) {
    console.error(`check-held: ${problems.length} row(s) of next.tsv and lines.tsv that no vector holds.`);
    process.exit(1);
  }
  console.log('check-held: every id of next.tsv and every line of lines.tsv in the JSON form is held by a vector of suite-interface/.');
}
