#!/usr/bin/env node
// The replay of the gate of finding: converts the two routing benches of line 1 with the converter of
// this tree, runs a finder of data/finders.tsv on every request of one set, and prints per cell (bench, kind of query,
// language of the request) how many requests have a right entry among the first ten rows, beside the comparator. A
// finder passes when no cell is below the comparator. Without --finder it plays the chain in
// the order of data/finders.tsv and names the first finder that passes; the chain ends with score-1.
//
//   node test/bench/replay-find.mjs --set tuning|held-out [--finder <name>] [--log] [--places <file>]
//   node test/bench/replay-find.mjs --set held-out-2|held-out-3 --log --finder <name> [--finder <name>]... [--places <file>]
//
// On tuning and held-out the comparator is draft 1, read from baseline-draft-1.tsv. A new held-out set (benches.mjs,
// FRESH_SETS, read from the folder that holds it) is played once: every finder named and score-1 in one run, logged,
// with the places of draft 1 computed by the program of draft 1 in that run; its comparator is the higher of draft 1
// and score-1. A second run of it is refused, naming the first.
//
// --places writes, as JSON, each play of each finder (and of draft 1 on a new set): its place among the first ten rows or
// null, and its number of rows, from which test/bench/secondary-find.mjs computes the measures that do not decide.
//
// --log adds one reading per finder played to data/readings.tsv (check case:bench/replay-find): the digest of its
// constants as the subject, the set, the finder and the digest of its code as the environment, pass or fail, the date,
// the number of earlier runs of that finder on held-out sets, and its cells below the comparator as the note, so that
// a value fitted to a held-out set by repeated runs is visible. No model and no network.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isStartedScript } from '../../scripts/lib/entry.mjs';
import { createMessageCatalog } from '../../src/core/messages.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opFind } from '../../src/ops/find.mjs';
import { finderRegister } from '../../src/ops/find/finders.mjs';
import { draft1Places } from './baseline-draft-1.mjs';
import { BENCHES, FRESH_SETS, REPLAY_CHECK, benchDir, earlierRunOf, freshSetDir, heldOutRuns, inRoots, readHeldOut2, readTsv, requestsOf, splitRule, writeFolder } from './benches.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CONVERTER = join(REPO, 'src', 'base-from-1.mjs');
const LOG = join(REPO, 'data', 'readings.tsv');
const TOP = 10;
const SETS = ['tuning', 'held-out', ...FRESH_SETS.keys()];
/** Whether a set is a new held-out set, played once. @param {string} set */
const isFresh = (set) => FRESH_SETS.has(set);

/** @param {string[]} argv */
function readArgs(argv) {
  /** @type {{ set: string | null, finders: string[], log: boolean, places: string | null }} */
  const a = { set: null, finders: [], log: false, places: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--set') a.set = argv[++i] ?? null;
    else if (argv[i] === '--finder') a.finders.push(argv[++i] ?? '');
    else if (argv[i] === '--log') a.log = true;
    else if (argv[i] === '--places') a.places = argv[++i] ?? null;
    else throw new Error(`unknown word ${argv[i]}`);
  }
  const wrong = argsProblem(a);
  if (wrong !== null) throw new Error(wrong);
  return a;
}

/** What is wrong with the words of a call, or null. @param {{ set: string | null, finders: string[], log: boolean, places: string | null }} a */
function argsProblem(a) {
  if (a.set === null || !SETS.includes(a.set)) return `--set takes ${SETS.join(', ')}`;
  if (a.log && a.set === 'tuning') return '--log logs a run on a held-out set only';
  if (isFresh(a.set) && (!a.log || a.finders.length === 0)) return `a new held-out set is played once, logged, by the finders named: --set ${a.set} --log --finder <name>...`;
  if (!isFresh(a.set) && a.finders.length > 1) return '--finder is given once, except on a new held-out set';
  if (a.places === '') return '--places takes a file';
  return null;
}

/**
 * Converts the 1.x folder `from` into the new folder `to` with this tree's converter, as a person does: the first
 * call shows the new folder and its witness and writes nothing, the second carries that witness and writes it.
 * @param {string} from @param {string} to
 */
export function convertForBench(from, to) {
  const call = (/** @type {string[]} */ more) => {
    const args = [CONVERTER, from, '--out', to, ...more];
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.status !== 0 || r.error) {
      const why = r.error ? `, ${r.error.message}` : '';
      throw new Error(`the converter of this tree failed on ${from} (node ${args.join(' ')}: exit ${r.status}${why}): ${r.stdout}${r.stderr}`);
    }
    return r.stdout;
  };
  const shown = call(['--json']);
  /** @type {any} */
  let envelope;
  try {
    envelope = JSON.parse(shown);
  } catch {
    throw new Error(`the converter of this tree printed no JSON on ${from} (node ${CONVERTER} ${from} --out ${to} --json): ${shown.slice(0, 2000)}`);
  }
  const witness = envelope?.result?.witness;
  if (typeof witness !== 'string') throw new Error(`the converter of this tree gave no witness on ${from} (node ${CONVERTER} ${from} --out ${to} --json): ${shown.slice(0, 2000)}`);
  call(['--expect', witness]);
  if (!existsSync(join(to, 'AGENTS.md'))) throw new Error(`the converter of this tree wrote no ${join(to, 'AGENTS.md')} with --expect ${witness} (node ${CONVERTER} ${from} --out ${to} --expect ${witness})`);
}

/** The folder searched for a bench, converted by this tree's converter. @param {string} name @param {string} work */
export function folderOf(name, work) {
  const dest = join(work, `${name}-folder`);
  writeFolder(name, dest, mkdtempSync(join(work, `${name}-`)), convertForBench);
  return dest;
}

const CATALOG = createMessageCatalog('en');

/**
 * The place of the first right entry among the first rows of a finder, or null, and the number of rows of the answer.
 * The rows are read by the names of their columns.
 * @param {any} state @param {string} finder @param {string} query @param {string[]} right
 * @returns {{ place: number | null, rows: number }}
 */
function placeOf(state, finder, query, right) {
  const { result } = opFind(state, { words: [query], limit: TOP }, CATALOG, { finder });
  const at = result.rows.findIndex((/** @type {any} */ r) => right.includes(Array.isArray(r) ? r[0] : r.address));
  return { place: at < 0 ? null : at + 1, rows: result.total };
}

/** @typedef {import('./benches.mjs').Request} Request */
/** @typedef {{ bench: string, kind: string, language: string, request: Request, query: string }} Play */

/**
 * The plays of a set: each request in each bench that holds it, as the raw request and as its query.
 * @param {string} set @returns {Play[]}
 */
function playsOf(set) {
  const split = splitRule();
  const fresh = isFresh(set) ? readHeldOut2(freshSetDir(set)).requests : null;
  return [...BENCHES].flatMap(([name, bench]) => {
    const requests = fresh ? fresh.filter((r) => inRoots(r, bench.roots)) : requestsOf(name).filter((r) => split.get(r.id) === set);
    return bench.kinds.flatMap((kind) => requests.flatMap((r) => {
      const query = kind === 'query' ? r.query : r.request;
      return query === null ? [] : [{ bench: name, kind, language: r.language, request: r, query }];
    }));
  });
}

/**
 * The new held-out set is at least as large, per language and in queries, as the held-out half of the benches it
 * replaces; else its run would decide on fewer requests than the run it stands for.
 * @param {Play[]} plays
 */
function refuseSmallSet(plays) {
  const half = playsOf('held-out');
  const count = (/** @type {Play[]} */ ps, /** @type {(p: Play) => boolean} */ keep) => new Set(ps.filter(keep).map((p) => p.request.id)).size;
  /** @type {[string, (p: Play) => boolean][]} */
  const groups = [...new Set(half.map((p) => p.language))].map((language) => [`${language} requests`, (p) => p.bench === 'routage-echelle' && p.language === language]);
  groups.push(['queries', (p) => p.kind === 'query']);
  const short = groups.filter(([, keep]) => count(plays, keep) < count(half, keep)).map(([what, keep]) => `${what}: ${count(plays, keep)}, the held-out half has ${count(half, keep)}`);
  if (short.length > 0) throw new Error(`the new held-out set is smaller than the held-out half it replaces (${short.join('; ')}); it is not played`);
}

/** @typedef {{ bench: string, kind: string, language: string, id: string, place: number | null, rows: number }} Placed */

/**
 * The counts per cell of one finder on the plays, and each play's place.
 * @param {Map<string, any>} states @param {string} finder @param {Play[]} plays
 */
function cellsOf(states, finder, plays) {
  /** @type {Map<string, { bench: string, kind: string, language: string, n: number, found: number, ids: Set<string> }>} */
  const cells = new Map();
  /** @type {Placed[]} */
  const placed = [];
  for (const p of plays) {
    const key = `${p.bench}/${p.kind}/${p.language}`;
    const cell = cells.get(key) ?? { bench: p.bench, kind: p.kind, language: p.language, n: 0, found: 0, ids: new Set() };
    cells.set(key, cell);
    cell.n++;
    const { place, rows } = placeOf(states.get(p.bench), finder, p.query, p.request.right);
    placed.push({ bench: p.bench, kind: p.kind, language: p.language, id: p.request.id, place, rows });
    if (place !== null && place <= TOP) {
      cell.found++;
      cell.ids.add(p.request.id);
    }
  }
  return { cells, placed };
}

/**
 * The number of rows and place of draft 1 for each play, by `<bench>\t<kind>\t<id>`: from baseline-draft-1.tsv on the
 * benches' own sets, from a run of the program of draft 1 on a new set.
 * @param {string} set @param {Play[]} plays @returns {Map<string, { rows: string, place: string }>}
 */
function draft1PlaceMap(set, plays) {
  if (isFresh(set)) return draft1Places([...new Set(plays.map((p) => p.request))]);
  /** @type {Map<string, { rows: string, place: string }>} */
  const places = new Map();
  for (const name of BENCHES.keys()) {
    for (const r of readTsv(join(benchDir(name), 'baseline-draft-1.tsv')).rows) places.set(`${name}\t${r.kind}\t${r.id}`, { rows: r.rows, place: r.rank });
  }
  return places;
}

/**
 * The count per cell of draft 1, and each play's place among the first ten rows (or null) with its number of rows.
 * @param {string} set @param {Play[]} plays @returns {{ counts: Map<string, number>, placed: Placed[] }}
 */
function draft1Counts(set, plays) {
  const places = draft1PlaceMap(set, plays);
  /** @type {Map<string, number>} */
  const counts = new Map();
  /** @type {Placed[]} */
  const placed = [];
  for (const p of plays) {
    const key = `${p.bench}/${p.kind}/${p.language}`;
    const was = places.get(`${p.bench}\t${p.kind}\t${p.request.id}`);
    if (was === undefined) throw new Error(`draft 1 has no place for ${p.request.id} (${p.bench}, ${p.kind}); run node test/bench/baseline-draft-1.mjs`);
    const inTop = was.place !== '-' && Number(was.place) <= TOP;
    counts.set(key, (counts.get(key) ?? 0) + (inTop ? 1 : 0));
    placed.push({ bench: p.bench, kind: p.kind, language: p.language, id: p.request.id, place: inTop ? Number(was.place) : null, rows: Number(was.rows) });
  }
  return { counts, placed };
}

/**
 * The finders a run plays, checked against the register: those named, or the chain; on the new set score-1 too,
 * last, for the comparator. @param {string} set @param {string[]} named
 */
function chainOf(set, named) {
  const register = finderRegister();
  const asked = named.length > 0 ? named : register.finders.map((f) => f.name);
  const chain = isFresh(set) ? [...asked.filter((f) => f !== 'score-1'), 'score-1'] : asked;
  for (const f of chain) if (!register.finders.some((r) => r.name === f)) throw new Error(`no finder ${f} in data/finders.tsv`);
  return chain;
}

/** The lines of the log, refusing a missing log for a logged run and a second run of a new set. @param {string} set @param {boolean} log */
function logOf(set, log) {
  const lines = existsSync(LOG) ? readFileSync(LOG, 'utf8').split('\n') : [];
  if (log && lines.length === 0) throw new Error(`${LOG} is missing: it holds every earlier held-out run, and a run is logged after them`);
  const earlier = isFresh(set) ? earlierRunOf(lines, set) : null;
  if (earlier !== null) throw new Error(`the new held-out set ${set} was played already, and is played once: ${earlier}`);
  return lines.length === 0 ? [] : heldOutRuns(lines).map((r) => r.env.finder);
}

/** @param {number} found @param {number} than */
const standing = (found, than) => {
  if (found < than) return 'below';
  return found > than ? 'above' : 'equal';
};

/**
 * Prints the cells of one finder beside the comparator, and logs its run when asked; whether it passes.
 * @param {{ finder: string, set: string, cells: [string, any][], comparator: (key: string) => number, name: string, log: boolean, runs: string[] }} p
 * `runs` names the finder of each run logged before.
 */
function report({ finder, set, cells, comparator, name, log, runs }) {
  const below = cells.filter(([key, c]) => c.found < comparator(key));
  console.log(`finder ${finder} on the ${set} set (right entry among the first ${TOP} rows; comparator: ${name})`);
  console.log(['bench', 'kind', 'language', 'finder', 'comparator', ''].join('\t'));
  for (const [key, c] of cells) console.log([c.bench, c.kind, c.language, `${c.found} of ${c.n}`, `${comparator(key)} of ${c.n}`, standing(c.found, comparator(key))].join('\t'));
  console.log(below.length === 0 ? `${finder} passes: no cell below the comparator\n` : `${finder} fails: ${below.length} cell(s) below the comparator\n`);
  if (log) {
    const row = finderRegister().finders.find((f) => f.name === finder);
    const before = runs.filter((f) => f === finder).length;
    const reading = [REPLAY_CHECK, row?.constants ?? '-', `set=${set} finder=${finder} code=${row?.code || '-'}`, below.length === 0 ? 'pass' : 'fail', 'no cell below the comparator', `node test/bench/replay-find.mjs --set ${set} --log`, new Date().toISOString().slice(0, 10), String(before), below.map(([key]) => key).join(' ') || '-'];
    appendFileSync(LOG, `${reading.join('\t')}\n`);
  }
  return below.length === 0;
}

/**
 * Writes each play of each finder, and of draft 1, as JSON: the input of test/bench/secondary-find.mjs.
 * @param {string} file @param {string} set @param {Map<string, { placed: Placed[] }>} played @param {Placed[]} draft1
 */
function writePlaces(file, set, played, draft1) {
  const finders = Object.fromEntries([...played].map(([f, { placed }]) => [f, placed]));
  writeFileSync(file, `${JSON.stringify({ set, top: TOP, finders: { ...finders, 'draft-1': draft1 } })}\n`);
}

function main() {
  const args = readArgs(process.argv.slice(2));
  const set = /** @type {string} */ (args.set);
  const chain = chainOf(set, args.finders);
  const runs = logOf(set, args.log);
  const plays = playsOf(set);
  if (isFresh(set)) refuseSmallSet(plays);
  const work = mkdtempSync(join(tmpdir(), 'base-replay-find-'));
  try {
    /** @type {Map<string, any>} */
    const states = new Map();
    for (const name of BENCHES.keys()) {
      const folder = folderOf(name, work);
      states.set(name, loadState('disk', /** @type {any} */ ({ standDir: folder, foundRoot: folder })));
    }
    const draft1 = draft1Counts(set, plays);
    const played = new Map(chain.map((f) => [f, cellsOf(states, f, plays)]));
    // On a new set the comparator of a cell is the higher of draft 1 and score-1, played in the same run.
    const score1 = isFresh(set) ? played.get('score-1')?.cells : null;
    const comparator = (/** @type {string} */ key) => Math.max(draft1.counts.get(key) ?? 0, score1?.get(key)?.found ?? 0);
    const name = isFresh(set) ? 'the higher of draft 1 and score-1' : 'draft 1';
    if (args.places !== null) writePlaces(args.places, set, played, draft1.placed);
    const passing = chain.filter((finder) => report({ finder, set, cells: [.../** @type {{ cells: Map<string, any> }} */ (played.get(finder)).cells.entries()], comparator, name, log: args.log, runs }));
    if (args.finders.length === 0) console.log(passing.length === 0 ? 'no finder of the chain passes' : `the first finder of the chain that passes: ${passing[0]}`);
    return passing.length === 0 ? 1 : 0;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (isStartedScript(import.meta.url)) process.exitCode = main();
