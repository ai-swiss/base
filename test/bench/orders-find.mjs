#!/usr/bin/env node
// The orders of the answers of `find` without --exact, which Part 1 leaves to the finder: written once as expected
// orders and compared on every system and Node version, so that an order that moves with the platform is seen; and
// the orders of two finders compared request by request.
//
//   node test/bench/orders-find.mjs --check               every finder of the register on the hut, against the file
//   node test/bench/orders-find.mjs --write               writes test/bench/expected-orders.tsv (after a change of order)
//   node test/bench/orders-find.mjs --compare <a> <b> --work <dir>
//                                                         the requests whose order differs between two finders, on the
//                                                         hut and the tuning half of both benches
//
// An order is the list of the addresses of the rows, whole, written as its SHA-256. No model and no network.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isStartedScript } from '../../scripts/lib/entry.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opFind } from '../../src/ops/find.mjs';
import { finderRegister } from '../../src/ops/find/finders.mjs';
import { BENCHES, requestsOf, splitRule } from './benches.mjs';
import { folderOf } from './replay-find.mjs';
import { rowsOf } from './scenes.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HUT = join(REPO, 'examples', 'mountain-hut');
const EXPECTED = join(REPO, 'test', 'bench', 'expected-orders.tsv');
const CATALOG = createMessageCatalog('en');

// Requests on the hut that give answers of many rows, among them ties, prefixes, word forms and words in no field.
const HUT_REQUESTS = [
  'allergy', 'allergies', 'booking group', 'deposit', 'kitchen*', 'room', 'guest', 'price', 'half board', 'school club',
  'the', 'a of the', 'check', 'tray', 'evening service', 'invoice', 'summer', 'nut', 'group deposit booking', 'wifi password',
];

/** @param {string} dir */
const stateOf = (dir) => loadState('disk', /** @type {any} */ ({ standDir: dir, foundRoot: dir }));

/** The order of an answer: the SHA-256 of its addresses, one per line. @param {any} state @param {string} query @param {string} finder */
function orderOf(state, query, finder) {
  const answer = opFind(state, { words: [query], limit: 1000000 }, CATALOG, { finder });
  const addresses = rowsOf(answer.result).map((r) => r.address);
  return { addresses, digest: createHash('sha256').update(addresses.join('\n')).digest('hex') };
}

/** The lines of the file of expected orders for the register as it stands: finder, request, digest. */
function expectedLines() {
  const state = stateOf(HUT);
  return finderRegister().finders.flatMap(({ name }) => HUT_REQUESTS.map((q) => [name, q, orderOf(state, q, name).digest].join('\t')));
}

const HEADER = '# The orders of find without --exact on examples/mountain-hut, for every finder of data/finders.tsv: the SHA-256 of the addresses of the rows, one per line. Written by: node test/bench/orders-find.mjs --write. Checked on every system by: node test/bench/orders-find.mjs --check.\nfinder\trequest\torder';

/** Each request whose order is not the expected one, as a sentence. @returns {string[]} */
export function orderDifferences() {
  if (!existsSync(EXPECTED)) return [`${EXPECTED} is missing. Run: node test/bench/orders-find.mjs --write`];
  const want = readFileSync(EXPECTED, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).slice(1);
  const have = expectedLines();
  const wanted = new Map(want.map((l) => [l.split('\t').slice(0, 2).join('\t'), l]));
  /** @type {string[]} */
  const out = [];
  for (const line of have) {
    const key = line.split('\t').slice(0, 2).join('\t');
    if (wanted.get(key) !== line) out.push(`${key.replace('\t', ' on "')}": the order is ${line.split('\t')[2]}, ${EXPECTED} says ${wanted.get(key)?.split('\t')[2] ?? 'nothing'}`);
  }
  if (want.length !== have.length) out.push(`${EXPECTED} holds ${want.length} orders, the register gives ${have.length}. Run: node test/bench/orders-find.mjs --write`);
  return out;
}

/**
 * The requests whose whole order, and whose first ten rows, differ between two finders, on the hut and on the tuning
 * half of both benches. @param {string} a @param {string} b @param {string} work
 */
function compare(a, b, work) {
  const split = splitRule();
  /** @type {[string, any, string[]][]} */
  const sets = [['mountain-hut', stateOf(HUT), HUT_REQUESTS]];
  for (const [name, bench] of BENCHES) {
    const ready = join(work, `${name}-folder`);
    const state = stateOf(existsSync(join(ready, 'AGENTS.md')) ? ready : folderOf(name, work));
    const tuning = requestsOf(name).filter((r) => split.get(r.id) === 'tuning');
    sets.push([name, state, bench.kinds.flatMap((k) => tuning.map((r) => /** @type {string} */ (k === 'query' ? r.query : r.request)))]);
  }
  return sets.map(([name, state, queries]) => ({ folder: name, requests: queries.length, ...differing(state, queries, a, b) }));
}

/**
 * How many requests give two finders another whole order, and another first ten rows, with a few of the first.
 * @param {any} state @param {string[]} queries @param {string} a @param {string} b
 */
function differing(state, queries, a, b) {
  const pairs = queries.map((q) => ({ q, x: orderOf(state, q, a), y: orderOf(state, q, b) }));
  const whole = pairs.filter((p) => p.x.digest !== p.y.digest);
  const top = pairs.filter((p) => p.x.addresses.slice(0, 10).join('\n') !== p.y.addresses.slice(0, 10).join('\n'));
  return { whole_order_differs: whole.length, first_ten_differ: top.length, examples: whole.slice(0, 3).map((p) => p.q.slice(0, 80)) };
}

function main() {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === '--write') {
    writeFileSync(EXPECTED, `${HEADER}\n${expectedLines().join('\n')}\n`);
    console.log(`wrote ${EXPECTED}`);
    return 0;
  }
  if (mode === '--check') {
    const diffs = orderDifferences();
    for (const d of diffs) console.error(d);
    console.log(diffs.length === 0 ? `every order is the expected one (${expectedLines().length} orders, Node ${process.version}, ${process.platform} ${process.arch})` : `${diffs.length} orders differ`);
    return diffs.length === 0 ? 0 : 1;
  }
  if (mode === '--compare' && rest.length === 4 && rest[2] === '--work') {
    console.log(JSON.stringify({ a: rest[0], b: rest[1], node: process.version, platform: `${process.platform} ${process.arch}`, folders: compare(rest[0], rest[1], rest[3]) }, null, 1));
    return 0;
  }
  console.error('usage: node test/bench/orders-find.mjs --check | --write | --compare <finder> <finder> --work <dir>');
  return 2;
}

if (isStartedScript(import.meta.url)) process.exitCode = main();
