#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"]},"title":{"en":"Interface suite (`test/run-interface.mjs`): every clause of the interface part of the program text is named by a vector of `suite-interface/`, in six families (requests and rows, pairs with print and witness, result forms, the results of `at <part>`, the eight laws, tools), each failing on a seeded defect of the reference program; a vector the program does not pass yet is marked known with its defect entry.","fr":"Suite de l'interface (`test/run-interface.mjs`): chaque clause de la partie interface du texte du programme est nommée par un vecteur de `suite-interface/`, en six familles (requêtes et lignes, paires avec impression et témoin, formes des résultats, résultats de `at <partie>`, les huit lois, outils), chacune échouant sur un défaut semé dans le programme de référence; un vecteur que le programme ne passe pas encore est marqué connu avec son entrée de défaut."}}
// Runs the interface suite (suite-interface/) against a program: the results that Part 1 of specs/program.md states,
// in the JSON form, played call by call on folders written for each vector.
//
//   suite-interface/MANIFEST   every register and every file of vectors, with its SHA-256 and its size
//   <family>.jsonl[.gz]        the vectors of a family, one JSON object per line: `id`, `family`, `clause` (a clause
//                              of Part 1, or a list of them, as `node scripts/program-parts.mjs --clauses` prints
//                              them), and either `folder` and `steps` (test/interface/play.mjs), or the members of a
//                              player of its family (`play`: `request` for the family r, `part` for the family a)
//
// Every vector is one case. A vector that the reference program fails today for a defect that another part of the
// work owns is marked in test/interface/known.tsv with the entry of the list of defects: it is printed KNOWN with that
// entry, never skipped; once it passes, the run fails until the mark is taken off. Each family is also played once on
// a copy of the program with one seeded defect (test/interface/seeds.mjs): the vectors the seed names must fail
// there, so that a family that could pass on a wrong program fails the run.
//
// With `--door server` each call of a vector is one `tools/call` of a server of the program, started for that call
// as a host starts it (test/interface/door-server.mjs), and judged by the same player: Part 1 gives the two doors the
// same result (I.4.4, The two doors). A vector with a call that the server has no door for is listed by name with its
// reason, as SKIP and again at the end, never played; the run prints how many were played, passed and failed, and how
// many have no counterpart. The seeds are played on this door too, with those of the server (SERVER_SEEDS).
//
//   node test/run-interface.mjs                      every vector, against dist/base.mjs
//   node test/run-interface.mjs --only <id>,<id>     those vectors (and no check of the MANIFEST or of the seeds)
//   node test/run-interface.mjs --family <f>         the vectors of one family
//   node test/run-interface.mjs --program <file>     another program, started as `node <file>`
//   node test/run-interface.mjs --list               the vectors and their clauses, as JSON, played none
//   node test/run-interface.mjs --door server        every vector through the server; with --only, --family, --program
//   node test/run-interface.mjs --door server --differences <file>
//                                                    each vector played on both doors, and every member where their
//                                                    envelopes differ written to <file>, one line per vector, step and
//                                                    member; nothing judged

import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { clausesOf, duplicateClauses, splitProgram } from '../scripts/program-parts.mjs';
import { isStartedScript } from '../scripts/lib/entry.mjs';
import { BASE_BIN, chmodPermissionBitsBind, createSuite, DIR_CHMOD_NOT_ENFORCED, RUNTIME_INJECTS_ENV, RUNTIME_INJECTS_IO_URING, runtimeExtraEnv, runtimeInjectsIoUring, useHermeticGit } from './lib/harness.mjs';
import { differencesOf } from './interface/differences.mjs';
import { vectorWithoutServer } from './interface/door-server.mjs';
import { playSteps } from './interface/play.mjs';
import { playPart } from './interface/part.mjs';
import { playRequest } from './interface/request.mjs';
import { harnessAgainstPart1, linesAgainstPart1, nextAgainstPart1, resultsAgainstPart1, trustAgainstPart1 } from './interface/registers.mjs';
import { SEEDS, SERVER_SEEDS } from './interface/seeds.mjs';
import { parseShard, playInShards, runShardWorker } from './interface/shards.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'suite-interface');
const KNOWN = 'test/interface/known.tsv';
const SELF = 'node test/run-interface.mjs';

/** @typedef {import('./interface/play.mjs').Program} Program */
/** @typedef {import('./interface/play.mjs').Vector} Vector */

// The players, by the member `play` of a vector; a vector without it is played step by step.
/** @type {Record<string, (v: Vector, program: Program) => void | Promise<void>>} */
const PLAYERS = { steps: playSteps, request: playRequest, part: playPart };

/** The files of vectors of suite-interface/, sorted. */
function vectorFiles(dir = DIR) {
  return readdirSync(dir).filter((n) => /^[a-z]+\.jsonl(\.gz)?$/.test(n)).sort();
}

/**
 * One line of a file of vectors, read: not JSON, or with no id, no family that is its file's, or no clause, it fails
 * with its file and line.
 * @param {string} line @param {string} where @param {string} family
 */
function vectorOf(line, where, family) {
  let v;
  try {
    v = JSON.parse(line);
  } catch {
    throw new Error(`${where}: the line is not JSON`);
  }
  const clauses = [v.clause].flat();
  if (typeof v.id !== 'string' || v.family !== family || clauses.length === 0 || !clauses.every((c) => typeof c === 'string')) {
    throw new Error(`${where}: a vector has an id, the family ${family} of its file, and a clause or a list of clauses`);
  }
  return { ...v, clauses, at: where };
}

/**
 * Every vector of the suite, each with the file and line it stands on. A line that is not JSON, or a vector with no
 * id, no family that is its file's, or no clause, fails the reading with its file and line.
 * @param {string} [dir]
 * @returns {Vector[]}
 */
function readVectors(dir = DIR) {
  /** @type {Vector[]} */
  const out = [];
  for (const name of vectorFiles(dir)) {
    const raw = readFileSync(join(dir, name));
    const text = name.endsWith('.gz') ? gunzipSync(raw).toString('utf8') : raw.toString('utf8');
    const family = name.slice(0, name.indexOf('.'));
    text.split('\n').forEach((line, i) => {
      if (line) out.push(vectorOf(line, `suite-interface/${name}:${i + 1}`, family));
    });
  }
  return out;
}

/**
 * The marks of test/interface/known.tsv: vector id -> `{entry, owner, why}`. A line of another form fails the reading.
 * @returns {Map<string, { entry: string, owner: string, why: string }>}
 */
function readKnown() {
  const marks = new Map();
  const lines = readFileSync(join(ROOT, KNOWN), 'utf8').split('\n');
  if (lines[0] !== 'vector\tentry\towner\twhy') throw new Error(`${KNOWN} line 1 is not the header vector<TAB>entry<TAB>owner<TAB>why`);
  for (const [i, line] of lines.slice(1).entries()) {
    if (line === '' || line.startsWith('#')) continue;
    const [id, entry, owner, why, ...more] = line.split('\t');
    if (!id || !/^\d+(?:,\d+)*$/.test(entry ?? '') || !owner || !why || more.length > 0) throw new Error(`${KNOWN} line ${i + 2} is not <vector> TAB <defect entries, as 32 or 32,39> TAB <owner> TAB <why>: ${JSON.stringify(line)}`);
    if (marks.has(id)) throw new Error(`${KNOWN} line ${i + 2}: ${id} is marked twice`);
    marks.set(id, { entry, owner, why });
  }
  return marks;
}

/** suite-interface/MANIFEST against the files it lists, and every file of vectors listed. */
function checkManifest() {
  const lines = readFileSync(join(DIR, 'MANIFEST'), 'utf8').split('\n').filter(Boolean);
  const listed = new Map();
  for (const line of lines) {
    const m = /^([0-9a-f]{64}) {2}(\d+) {2}(\S+)$/.exec(line);
    if (!m) throw new Error(`suite-interface/MANIFEST: the line ${JSON.stringify(line)} is not <sha256>  <bytes>  <name>`);
    listed.set(m[3], { hash: m[1], size: Number(m[2]) });
  }
  const wrong = [];
  for (const [name, { hash, size }] of listed) {
    const p = join(DIR, name);
    if (!existsSync(p)) wrong.push(`${name} is listed and does not exist`);
    else {
      const buf = readFileSync(p);
      const got = createHash('sha256').update(buf).digest('hex');
      if (got !== hash || buf.length !== size) wrong.push(`${name}: the MANIFEST says ${hash} (${size} B), the file is ${got} (${buf.length} B)`);
    }
  }
  for (const name of vectorFiles()) if (!listed.has(name)) wrong.push(`${name} is a file of vectors the MANIFEST does not list`);
  if (wrong.length) throw new Error(`${wrong.join('\n')}\nsuite-interface/MANIFEST does not hold: run node test/interface/generate.mjs, then node scripts/extract-data.mjs`);
}

/** Every clause a vector names is a clause of Part 1, and every id stands once. @param {Vector[]} vectors */
function checkClauses(vectors) {
  const { part1 } = splitProgram(readFileSync(join(ROOT, 'specs', 'program.md'), 'utf8'));
  const list = clausesOf(part1);
  const clauses = new Set(list);
  const ids = new Set();
  const wrong = duplicateClauses(list).map((c) => `specs/program.md: Part 1 names two clauses "${c}", so a vector that names it holds neither for sure: give each a name of its own`);
  for (const v of vectors) {
    if (ids.has(v.id)) wrong.push(`${v.at}: the id ${v.id} stands twice`);
    ids.add(v.id);
    for (const c of v.clauses) if (!clauses.has(c)) wrong.push(`${v.at}: ${v.id} names "${c}", which is no clause of Part 1 (node scripts/program-parts.mjs --clauses)`);
  }
  const unnamed = [...clauses].filter((c) => !vectors.some((v) => v.clauses.includes(c)));
  if (wrong.length) throw new Error(wrong.slice(0, 20).join('\n'));
  if (unnamed.length) throw new Error(`${unnamed.length} clauses of Part 1 are named by no vector: ${unnamed.join('; ')}`);
  console.log(`      ${vectors.length} vectors name every one of the ${clauses.size} clauses of Part 1`);
}

// The options that Part 1 states as the product's (I.1, Registers; I.5.9): a program may lack them, so a vector that
// calls one names a clause whose name ends with the mark below, and a program without them knows which vectors it may
// fail and why (R01 `unknown word`).
const PRODUCT_OPTIONS = new Map([['undo', ['--list', '--drop', '--expect']]]);
const PRODUCT_MARK = "(the product's)";

/**
 * The calls anywhere in a value (the steps of a vector, an expected `next:` call) that use an option of the product.
 * @param {unknown} value
 * @returns {string[][]}
 */
function productCalls(value) {
  if (Array.isArray(value)) {
    const options = typeof value[0] === 'string' ? PRODUCT_OPTIONS.get(value[0]) : undefined;
    if (options && value.some((word) => options.includes(word))) return [value];
    return value.flatMap(productCalls);
  }
  return value !== null && typeof value === 'object' ? Object.values(value).flatMap(productCalls) : [];
}

/**
 * The vectors that call an option of the product and name no clause marked as the product's, each as a sentence.
 * @param {Vector[]} vectors
 * @returns {string[]}
 */
export function productProblems(vectors) {
  return vectors.flatMap((v) => {
    const [first] = productCalls(v);
    if (!first || v.clauses.some((/** @type {string} */ c) => c.endsWith(PRODUCT_MARK))) return [];
    return [`${v.at}: ${v.id} calls \`${first.join(' ')}\`, an option of the product, and names no clause marked ${PRODUCT_MARK}: name one in its source under test/interface/, then run node test/interface/generate.mjs`];
  });
}

/** The marks of known.tsv each name a vector of the suite. @param {Vector[]} vectors @param {Map<string, any>} known */
function checkKnown(vectors, known) {
  const ids = new Set(vectors.map((v) => v.id));
  const stray = [...known.keys()].filter((id) => !ids.has(id));
  if (stray.length) throw new Error(`${KNOWN} marks ${stray.join(', ')}, which ${stray.length === 1 ? 'is' : 'are'} no vector of suite-interface/: take the line off`);
}

/** The registers that Part 1 reads, each against the text that stands for what its rows mean. */
function checkRegisters() {
  const { part1 } = splitProgram(readFileSync(join(ROOT, 'specs', 'program.md'), 'utf8'));
  const wrong = [resultsAgainstPart1, trustAgainstPart1, harnessAgainstPart1, linesAgainstPart1, nextAgainstPart1].flatMap((f) => f(ROOT, part1));
  if (wrong.length) throw new Error(wrong.join('\n'));
}

// The sentence of a vector that has no counterpart on the server, as the suite skips it.
const NO_COUNTERPART = 'no counterpart on the server: ';

/** A copy of the program from its source with one seeded defect, in a temporary directory. @param {typeof SEEDS[number]} seed */
function seededProgram(seed) {
  const dir = mkdtempSync(join(tmpdir(), 'base-interface-seed-'));
  cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true });
  cpSync(join(ROOT, 'data'), join(dir, 'data'), { recursive: true });
  const file = join(dir, seed.file);
  const text = readFileSync(file, 'utf8');
  if (text.split(seed.from).length !== 2) throw new Error(`the seed of the family ${seed.family}: ${seed.file} does not hold its text once (${JSON.stringify(seed.from)}); write the seed again in test/interface/seeds.mjs`);
  writeFileSync(file, text.replace(seed.from, seed.to));
  return dir;
}

/**
 * Plays the vectors a seed names on the program with that defect, through the door given: each must fail. On the
 * server door a seed that names a vector with no counterpart there fails: a seed is never void.
 * @param {typeof SEEDS[number]} seed @param {Map<string, Vector>} byId @param {'cli' | 'server'} door
 */
async function playSeed(seed, byId, door) {
  const dir = seededProgram(seed);
  try {
    const program = { command: [process.execPath, join(dir, 'src', 'cli.mjs')], root: ROOT, door };
    const passed = [];
    for (const id of seed.vectors) {
      const v = byId.get(id);
      if (!v) throw new Error(`the seed of the family ${seed.family} names ${id}, which is no vector`);
      const none = door === 'server' ? vectorWithoutServer(v) : null;
      if (none) throw new Error(`the seed of the family ${seed.family} names ${id}, which has ${NO_COUNTERPART}${none}: name a vector the server plays in test/interface/seeds.mjs`);
      try {
        await PLAYERS[v.play ?? 'steps'](v, program);
        passed.push(id);
      } catch {
        // The vector caught the defect, as it must.
      }
    }
    if (passed.length) throw new Error(`the family ${seed.family} does not catch its seeded defect (${seed.what}): ${passed.join(', ')} passed on the program that holds it`);
    console.log(`      ${seed.vectors.length} vectors of the family ${seed.family} fail on the program with the seed: ${seed.what}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Plays a vector on both doors and returns the lines where their envelopes differ (test/interface/differences.mjs).
 * @param {Vector} v @param {Program} program
 */
async function bothDoors(v, program) {
  const player = PLAYERS[v.play ?? 'steps'];
  const play = async (/** @type {'cli' | 'server'} */ door) => {
    /** @type {import('./interface/play.mjs').Call[]} */
    const calls = [];
    /** @type {{ at: string, message: string }[]} */
    const faults = [];
    try {
      await player(v, { ...program, door, record: calls, faults });
      return { calls, faults, error: null };
    } catch (err) {
      return { calls, faults, error: /** @type {Error} */ (err) };
    }
  };
  return differencesOf(v.id, await play('cli'), await play('server'));
}

/** @typedef {{ only: Set<string> | null, family: string | null, program: string | null, list: boolean, door: 'cli' | 'server', differences: string | null, shard: { index: number, total: number } | null }} Args */

// The arguments that take a value, each with what it sets; a value outside its form sets nothing (false).
/** @type {Record<string, (out: Args, value: string) => boolean>} */
const VALUED = {
  '--only': (out, v) => {
    out.only = new Set(v.split(','));
    return true;
  },
  '--family': (out, v) => {
    out.family = v;
    return true;
  },
  '--program': (out, v) => {
    out.program = resolve(v);
    return true;
  },
  '--door': (out, v) => {
    if (v !== 'cli' && v !== 'server') return false;
    out.door = v;
    return true;
  },
  '--differences': (out, v) => {
    out.differences = resolve(v);
    return true;
  },
  '--shard': (out, v) => {
    const parsed = parseShard(v);
    if (!parsed) return false;
    out.shard = parsed;
    return true;
  },
};

/** @param {string[]} argv @returns {Args} */
function argsOf(argv) {
  /** @type {Args} */
  const out = { only: null, family: null, program: null, list: false, door: 'cli', differences: null, shard: null };
  const usage = `Usage: ${SELF} [--door cli|server] [--differences <file>] [--only <id>,<id>] [--family <f>] [--program <file>] [--list]`;
  for (let i = 0; i < argv.length; i += Object.hasOwn(VALUED, argv[i]) ? 2 : 1) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (flag === '--list') out.list = true;
    else if (!Object.hasOwn(VALUED, flag) || !value || !VALUED[flag](out, value)) {
      console.error(`${SELF}: the argument ${flag} is not read here, or lacks its value, or the value is outside its form. ${usage}`);
      process.exit(2);
    }
  }
  if (out.differences !== null && out.door !== 'server') {
    console.error(`${SELF}: --differences sets the server door against the command line: give it with --door server`);
    process.exit(2);
  }
  return out;
}

/**
 * Writes the differences of the two doors for the vectors chosen, those with no counterpart on the server listed
 * apart, and prints how many of each.
 * @param {Vector[]} chosen @param {Program} program @param {string} file
 */
async function writeDifferences(chosen, program, file) {
  const lines = ['vector\tstep\tcall\tmember\tcommand line\tserver'];
  const none = [];
  let differing = 0;
  for (const v of chosen) {
    const why = vectorWithoutServer(v);
    if (why) {
      none.push(['#', NO_COUNTERPART, v.id, '\t', why].join(''));
      continue;
    }
    const found = await bothDoors(v, program);
    if (found.length) differing++;
    lines.push(...found);
  }
  writeFileSync(file, [...lines, ...none, ''].join('\n'));
  console.log(`${file}: ${chosen.length - none.length} vectors played on both doors, ${differing} with a difference, ${lines.length - 1} lines; ${none.length} with no counterpart on the server`);
}

/** The vectors the arguments choose; an id of --only that names no vector ends the run. @param {Vector[]} all @param {Args} args */
function chosenOf(all, args) {
  const strays = [...(args.only ?? [])].filter((id) => !all.some((v) => v.id === id));
  if (strays.length) {
    console.error(`${SELF}: ${strays.join(', ')} is no vector of suite-interface/`);
    process.exit(2);
  }
  return all.filter((v) => (!args.only || args.only.has(v.id)) && (!args.family || v.family === args.family));
}

const IO_URING_VECTORS = new Set(['x:env-scrubbed', 'x:env-passed', 'x:env-read-no-root']);

/** Machine-cause skip reason for a vector, or null when this machine can execute the vector faithfully. @param {Vector} v */
function vectorSkipReason(v) {
  if (v.steps?.some((/** @type {any} */ s) => typeof s.mode === 'string') && !chmodPermissionBitsBind()) return DIR_CHMOD_NOT_ENFORCED;
  if (!IO_URING_VECTORS.has(v.id)) return null;
  if (runtimeInjectsIoUring()) return RUNTIME_INJECTS_IO_URING;
  return runtimeExtraEnv().length > 0 ? RUNTIME_INJECTS_ENV : null;
}

/** Execute a single vector directly or replay its precomputed shard outcome. */
async function runOneVector(
  /** @type {Vector} */ v,
  /** @type {Program} */ program,
  /** @type {(v: Vector, program: Program) => void | Promise<void>} */ player,
  /** @type {string} */ replay,
  /** @type {Map<string, import('./interface/shards.mjs').ShardOutcome> | null} */ precomputed,
  /** @type {(reason: string) => void} */ skip,
) {
  const skipReason = vectorSkipReason(v);
  if (skipReason) skip(skipReason);
  if (precomputed) {
    const res = precomputed.get(v.id);
    if (!res) throw new Error(`missing shard outcome for ${v.id}`);
    if (res.skip) skip(res.skip);
    if (res.error) throw new Error(res.error);
    return;
  }
  try {
    await player(v, program);
  } catch (err) {
    throw new Error(`${err instanceof Error ? err.message : String(err)}\n        replay it alone: ${replay} ${v.id}`, { cause: err });
  }
}

/**
 * Plays each vector chosen as one case, through the door of the program; on the server door a vector with no
 * counterpart is skipped with its reason. Returns how many passed and failed, and the vectors with no counterpart.
 * @param {Vector[]} chosen @param {Map<string, any>} known @param {Program} program
 * @param {{ test: Function, skip: (reason: string) => void }} suite
 * @param {Map<string, import('./interface/shards.mjs').ShardOutcome> | null} precomputed
 */
async function playChosen(chosen, known, program, suite, precomputed = null) {
  const server = program.door === 'server';
  const replay = [SELF, ...(server ? ['--door', 'server'] : []), '--only'].join(' ');
  const counts = { passed: 0, failed: 0, none: /** @type {string[]} */ ([]) };
  for (const v of chosen) {
    const mark = known.get(v.id);
    const player = PLAYERS[v.play ?? 'steps'];
    if (!player) throw new Error(`${v.at}: the player ${v.play} is none of ${Object.keys(PLAYERS).join(', ')}`);
    const none = server ? vectorWithoutServer(v) : null;
    if (none) counts.none.push(`${v.id}\t${none}`);
    const label = `${v.id} (${v.clauses.join('; ')})`;
    const knownFailure = mark ? `defect ${mark.entry} (${mark.owner}: ${mark.why})` : null;
    const ok = await suite.test(label, { knownFailure, timeoutMs: 120000 }, async () => {
      if (none) suite.skip(NO_COUNTERPART + none);
      await runOneVector(v, program, player, replay, precomputed, suite.skip);
    });
    if (ok === true) counts.passed++;
    if (ok === false) counts.failed++;
  }
  return counts;
}

/** Run the five structural checks over the whole `suite-interface/` register set. */
async function runStructuralChecks(/** @type {Function} */ test, /** @type {Vector[]} */ all, /** @type {Map<string, any>} */ known) {
  await test('suite-interface/MANIFEST: every register and every file of vectors, with its size and SHA-256', () => checkManifest());
  await test('every vector names clauses of Part 1, and every id stands once', () => checkClauses(all));
  await test(`every vector that calls an option of the product names a clause marked ${PRODUCT_MARK}`, () => {
    const wrong = productProblems(all);
    if (wrong.length) throw new Error(wrong.join('\n'));
  });
  await test(`${KNOWN}: every mark names a vector`, () => checkKnown(all, known));
  await test('the registers of suite-interface/ against Part 1: results, trust classes, harness files, head lines, next: calls', () => checkRegisters());
}

/** Print the server-door coverage summary when running `--door server` outside `--list`. */
function reportServerSummary(/** @type {{ passed: number, failed: number, none: string[] }} */ counts) {
  console.log(`\nSERVER DOOR: ${counts.passed + counts.failed} played, ${counts.passed} passed, ${counts.failed} failed, ${counts.none.length} with no counterpart`);
  for (const n of counts.none) console.log(`NO COUNTERPART\t${n}`);
}

/** Build the `createSuite` handle and seed list for the chosen arguments. */
function planSuite(/** @type {Args} */ args, /** @type {Vector[]} */ chosen, /** @type {boolean} */ whole) {
  const server = args.door === 'server';
  const doorSeeds = server ? [...SEEDS, ...SERVER_SEEDS] : SEEDS;
  const seeds = whole ? doorSeeds : [];
  const suite = createSuite({
    summary: server ? 'INTERFACE SERVER SUMMARY' : 'INTERFACE SUMMARY',
    source: new URL(import.meta.url),
    declares: null,
    generated: chosen.length + seeds.length + (whole ? 5 : 0),
    list: args.list,
    allowedSkips: [...(server ? [new RegExp(`^${NO_COUNTERPART}`)] : []), RUNTIME_INJECTS_IO_URING, RUNTIME_INJECTS_ENV, DIR_CHMOD_NOT_ENFORCED],
  });
  return { server, seeds, suite };
}

async function main() {
  const args = argsOf(process.argv.slice(2));
  useHermeticGit();
  const all = readVectors();
  const known = readKnown();
  const chosen = chosenOf(all, args);
  const program = { command: [process.execPath, args.program ?? BASE_BIN], root: ROOT, door: args.door };
  if (args.shard !== null) return runShardWorker(chosen, program, args.shard, PLAYERS, vectorWithoutServer, SELF, NO_COUNTERPART);
  if (args.differences !== null) return writeDifferences(chosen, program, args.differences);
  const whole = !args.only && !args.family;
  const { server, seeds, suite } = planSuite(args, chosen, whole);
  if (whole) await runStructuralChecks(suite.test, all, known);
  const byId = new Map(all.map((v) => [v.id, v]));
  const through = server ? ' through the server' : '';
  for (const seed of seeds) await suite.test(`the family ${seed.family} fails on its seeded defect${through}`, () => playSeed(seed, byId, args.door));
  const precomputed = !args.list && chosen.length >= 24 ? await playInShards(fileURLToPath(import.meta.url), args, chosen.map((v) => v.id)) : null;
  const counts = await playChosen(chosen, known, program, suite, precomputed);
  if (server && !args.list) reportServerSummary(counts);
  return suite.finish();
}

if (isStartedScript(import.meta.url)) await main();
