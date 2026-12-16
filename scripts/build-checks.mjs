#!/usr/bin/env node
// Builds the index of every check of BASE, data/checks.json (schema base.checks.v2), and the column level of the
// registry of statements, data/statements.tsv. A check is one record whatever its kind, with the axes of
// test/checks/axes.json, the statements it holds, what it requires to run, where it is declared and the command that
// plays it alone:
//
//   vector        one per row of test/checks/clauses.tsv: the vectors of suite/ that name that clause
//   case          one per case of test/needs.mjs, test/promises.mjs, test/probes.mjs (by --list, which plays
//                 nothing), one per simulation of simulations/catalog.json and per workflow of test/simulations.mjs
//                 that no simulation stands for; and one per file of test/ that is a check as a whole: every file of
//                 test/cases/, every suite test/test-all.mjs plays, every file that declares itself by its line
//                 `// check:` or whose cases hold statements (scripts/lib/check-lines.mjs reads both, statically)
//   model         a file of test/ whose line `// check:` gives the kind model, and says in exhaustive whether its
//                 exploration covers every state of its model
//   journey       one per journey of test/e2e/journeys/index.mjs
//   state         one per state of the sweep, test/e2e/states.mjs
//   conversation  one per conversation of simulations/conversations.json, with the grading checks that decide it and
//                 the scenes of simulations/scenes/ that give it units; the repository plays none, and its verdict is
//                 its last reading in data/readings.tsv made on a kernel of data/kernels.tsv: measured, trial, or
//                 pending with none
//
// Each check states its own axes and what it holds where it is declared; nothing is copied. The level of each
// statement is computed: proved if an exhaustive check of kind model that runs holds it, tested if a bounded model or
// another deterministic check that runs and is no known failure does, measured if only a conversation with a reading
// does, not measured otherwise; a statement declared limit or argued has none, and a limit held by a check is a
// problem. So is an unknown axis or value, a check that lacks an axis its kind requires, a model that does not say
// whether it is exhaustive, a clause of the suite with no row, a statement held that the registry does not list, a
// need or a promise that no check holds, a fault of a line `check:` or of an option holds, a scene of the library
// that is not of its form or that no conversation check names, a conversation check with no scene that does not say
// why, and a reading of a conversation check that does not exist. It also measures the numbers that only go down: the mechanisms that lack a check of a kind they require
// (axes.json, coverage), the checks known to fail, the checks pending.
//
//   node scripts/build-checks.mjs            writes data/checks.json and the column level of data/statements.tsv
//   node scripts/build-checks.mjs --check    writes nothing; exits 1 if either is not the build of its sources

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { isStartedScript } from './lib/entry.mjs';
import { checkLineOf, holdsOfCalls } from './lib/check-lines.mjs';
import { LEVELS, STATEMENTS_FILE, holdProblems, levelsOf, readStatements, withLevels } from './lib/statements.mjs';
import { READINGS_FILE, lastReading, readReadings } from './build-readings.mjs';
import { VIEWS, libraryProblems, readLibrary } from '../simulations/scenes/library.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 'data/checks.json';
const COMMAND = 'node scripts/build-checks.mjs';
const KINDS_ORDER = ['vector', 'case', 'model', 'journey', 'state', 'conversation'];
const AXES_ORDER = ['mechanism', 'persona', 'stage', 'door', 'surface', 'language'];
// The suites whose cases are checks of their own, each by its id: they are read by --list, never as a whole.
const ID_SUITES = ['test/needs.mjs', 'test/promises.mjs', 'test/probes.mjs', 'test/simulations.mjs'];
// The files that declare checks as members of objects, holds among them, and are read by import, not by line.
const MEMBER_FILES = ['test/e2e/journeys/index.mjs', 'test/e2e/states.mjs'];

/**
 * @typedef {(where: string, what: string) => void} Problem
 * @typedef {Record<string, string[]>} Axes
 * @typedef {{ id: string, kind: string, title: string, where: string, axes: Axes, holds: string[], requires: string,
 *   run: string[] | null, exhaustive?: boolean, known_failure?: string, verdict?: string, waits_for?: string,
 *   clause?: string, workflow?: string, state?: string, graded_by?: string[], scenes?: string[], reading?: Record<string, string> | null }} Declared
 * @typedef {{ id: string, requires?: string[], runner?: string, forms?: { name: string, prefix: string, requires: string[] }[] }} Kind
 * @typedef {{ values: Map<string, Set<string>>, surfaceDoors: Map<string, string[]>, kinds: Map<string, Kind>, requires: Set<string> }} Table
 * @typedef {Awaited<ReturnType<typeof loadInputs>>} Inputs
 * @typedef {{ id: string, name: string, line: number, axes: Axes | null, knownFailure: string | null }} Listed
 */

const readText = (/** @type {string} */ root, /** @type {string} */ rel) => readFileSync(join(root, rel), 'utf8');
const readJson = (/** @type {string} */ root, /** @type {string} */ rel) => JSON.parse(readText(root, rel));
const lineOf = (/** @type {string} */ text, /** @type {string} */ needle) => {
  const at = text.indexOf(needle);
  return at === -1 ? null : text.slice(0, at).split('\n').length;
};

/**
 * The cases a suite of createSuite declares, with their axes and lines: the suite run with --list, which plays nothing.
 * @param {string} root @param {string} rel @returns {Listed[]}
 */
function listCases(root, rel) {
  const r = spawnSync(process.execPath, [join(root, rel), '--list'], { encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`\`node ${rel} --list\` failed (${r.error ? r.error.message : `exit ${r.status}`}): ${(r.stderr || r.stdout || '').trim().slice(0, 600)}`);
  return JSON.parse(r.stdout).cases;
}

/** The clauses of the vectors, with how many vectors name each, from the one compressed file of the suite. @param {string} root @returns {Map<string, number>} */
function vectorClauses(root) {
  const counts = new Map();
  for (const line of gunzipSync(readFileSync(join(root, 'suite/vectors.jsonl.gz'))).toString('utf8').split('\n')) {
    if (!line) continue;
    const { clause } = JSON.parse(line);
    counts.set(clause, (counts.get(clause) ?? 0) + 1);
  }
  return counts;
}

/** Every .mjs and .py file of test/ but its fixtures, by its path. @param {string} root @returns {string[]} */
function testFiles(root, rel = 'test') {
  return readdirSync(join(root, rel), { withFileTypes: true }).flatMap((d) => /** @type {string[]} */ {
    const r = `${rel}/${d.name}`;
    if (d.isDirectory()) return r === 'test/fixtures' || d.name === 'node_modules' ? [] : testFiles(root, r);
    return /\.(mjs|py)$/.test(d.name) ? [r] : [];
  }).sort();
}

/** Everything the index is built from, read from the files of `root`. */
export async function loadInputs(root = ROOT) {
  const imp = (/** @type {string} */ rel) => import(pathToFileURL(join(root, rel)).href);
  const [{ JOURNEYS, SURFACES }, { STATES }, { WORKFLOW }] = await Promise.all([
    imp('test/e2e/journeys/index.mjs'), imp('test/e2e/states.mjs'), imp('simulations/walks.mjs'),
  ]);
  /** @type {Record<string, string>} */
  const files = Object.fromEntries(testFiles(root).map((rel) => [rel, readText(root, rel)]));
  return {
    axes: readJson(root, 'test/checks/axes.json'),
    sources: { 'docs/mechanisms.json': readJson(root, 'docs/mechanisms.json'), 'simulations/catalog.json': readJson(root, 'simulations/catalog.json') },
    catalogText: readText(root, 'simulations/catalog.json'),
    clausesText: readText(root, 'test/checks/clauses.tsv'),
    vectorClauses: vectorClauses(root),
    suiteFiles: ['tools.jsonl', 'nostate.jsonl', 'names.tsv'].filter((f) => existsSync(join(root, 'suite', f))),
    listed: /** @type {Record<string, Listed[]>} */ (Object.fromEntries(ID_SUITES.map((rel) => [rel, listCases(root, rel)]))),
    workflowOf: /** @type {Record<string, string>} */ (WORKFLOW),
    files,
    journeys: [...JOURNEYS, ...SURFACES],
    journeysText: readText(root, 'test/e2e/journeys/index.mjs'),
    states: STATES,
    statesText: readText(root, 'test/e2e/states.mjs'),
    conversations: readJson(root, 'simulations/conversations.json'),
    conversationsText: readText(root, 'simulations/conversations.json'),
    library: readLibrary(root),
    readingsText: readText(root, READINGS_FILE),
    kernelsText: readText(root, 'data/kernels.tsv'),
    statementsText: readText(root, STATEMENTS_FILE),
  };
}

const slugOf = (/** @type {string} */ clause) => clause.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '');
const node = (/** @type {string[]} */ ...args) => ['node', ...args];
const caseTitle = (/** @type {string} */ name) => name.slice(name.indexOf(':') + 2);

// The values each axis takes, where axes.json says, the doors of each surface, the kinds with their forms, and what a
// check may require.
/** @param {Inputs} inputs @param {Problem} problem @returns {Table} */
export function axisValues(inputs, problem) {
  const values = new Map();
  const surfaceDoors = new Map();
  const kinds = new Map();
  for (const axis of inputs.axes.axes) {
    let list = axis.values;
    if (axis.from) {
      list = /** @type {Record<string, any>} */ (inputs.sources)[axis.from.file]?.[axis.from.list];
      if (!Array.isArray(list)) problem('test/checks/axes.json', `the axis ${axis.id} takes its values from ${axis.from.file} (${axis.from.list}), which holds no such list`);
    }
    values.set(axis.id, new Set((list ?? []).map((/** @type {{ id: string }} */ v) => v.id)));
    for (const v of axis.id === 'surface' ? axis.values : []) surfaceDoors.set(v.id, v.doors ?? []);
    for (const v of axis.id === 'kind' ? axis.values : []) kinds.set(v.id, v);
  }
  return { values, surfaceDoors, kinds, requires: new Set(inputs.axes.requires.values.map((/** @type {{ id: string }} */ v) => v.id)) };
}

/** What a check must name: its kind's axes, or those of the form of its kind its id starts with. @param {Map<string, Kind>} kinds @param {{ id: string, kind: string }} c */
const formOf = (kinds, c) => (kinds.get(c.kind)?.forms ?? []).find((f) => c.id.startsWith(f.prefix)) ?? kinds.get(c.kind);

// The axes of one check judged against their values: `{ axes, derived }`, the door taken from the surfaces when the
// check names none.
/** @param {Declared} c @param {Table} table @param {Problem} problem */
function judgeAxes(c, table, problem) {
  const own = c.axes ?? {};
  /** @type {Axes} */
  const resolved = {};
  for (const name of Object.keys(own).filter((n) => !AXES_ORDER.includes(n))) problem(c.where, `${c.id}: ${name} is no axis (the axes are ${AXES_ORDER.join(', ')}, and kind is given by where a check is declared)`);
  for (const name of AXES_ORDER.filter((n) => own[n] !== undefined)) {
    const given = own[name];
    if (!Array.isArray(given) || given.length === 0) {
      problem(c.where, `${c.id}: the axis ${name} is ${JSON.stringify(given)}, not a list of one value or more`);
      continue;
    }
    const allowed = table.values.get(name) ?? new Set();
    for (const v of given.filter((x) => !allowed.has(x))) problem(c.where, `${c.id}: ${JSON.stringify(v)} is no value of the axis ${name}; it takes ${[...allowed].join(', ')}`);
    resolved[name] = [...given];
  }
  const derived = [];
  if (!resolved.door && resolved.surface) {
    resolved.door = [...new Set(resolved.surface.flatMap((s) => table.surfaceDoors.get(s) ?? []))].sort();
    derived.push('door');
  }
  judgeKind(c, resolved, table, problem);
  return { axes: resolved, derived };
}

// The kind of a check, the axes its kind or form requires, and what it requires to run.
/** @param {Declared} c @param {Axes} resolved @param {Table} table @param {Problem} problem */
function judgeKind(c, resolved, table, problem) {
  if (!table.kinds.has(c.kind)) problem(c.where, `${c.id}: the kind ${c.kind} is none of axes.json`);
  const required = formOf(table.kinds, c)?.requires ?? [];
  for (const name of required.filter((n) => !resolved[n])) problem(c.where, `${c.id}: a check of kind ${c.kind} names its ${name}, and this one does not`);
  if (!table.requires.has(c.requires)) problem(c.where, `${c.id}: requires ${JSON.stringify(c.requires)}, which is none of ${[...table.requires].join(', ')}`);
}

// Vectors: one check per row of clauses.tsv, and every clause of the vectors has its row.
/** @param {Inputs} inputs @param {Problem} problem @returns {Declared[]} */
function vectorChecks(inputs, problem) {
  const rel = 'test/checks/clauses.tsv';
  const [header, ...lines] = inputs.clausesText.split('\n');
  if (header !== 'clause\tfile\tmechanisms\tholds') problem(`${rel}:1`, 'the header is not clause<TAB>file<TAB>mechanisms<TAB>holds');
  const rows = lines.map((l, i) => ({ line: i + 2, cols: l.split('\t') })).filter((r) => r.cols.join('') !== '');
  const seen = new Set();
  const out = rows.map(({ line, cols }) => {
    const where = `${rel}:${line}`;
    const [clause, file, mech = '', holds = ''] = cols;
    if (cols.length !== 4) problem(where, `${cols.length} columns, four are expected`);
    if (seen.has(clause)) problem(where, `the clause ${clause} has a row already`);
    seen.add(clause);
    const inVectors = file === 'vectors.jsonl';
    if (inVectors && !inputs.vectorClauses.has(clause)) problem(where, `no vector of suite/vectors.jsonl names the clause ${clause}`);
    if (!inVectors && !inputs.suiteFiles.includes(file)) problem(where, `${file} is no file of suite/ that test/run-conformance.mjs plays by clause (${['vectors.jsonl', ...inputs.suiteFiles].join(', ')})`);
    return {
      id: `vector:${slugOf(clause)}`, kind: 'vector', where, clause, requires: 'none', holds: holds.split(' ').filter(Boolean),
      title: `${clause}${inVectors ? ` (${inputs.vectorClauses.get(clause) ?? 0} vectors)` : ` (suite/${file})`}`,
      axes: { mechanism: mech.split(' ').filter(Boolean), surface: ['files'] }, run: node('test/run-conformance.mjs', '--clause', clause),
    };
  });
  for (const [clause, n] of inputs.vectorClauses) if (!seen.has(clause)) problem(`${rel}:${rows.length + 2}`, `the clause ${clause}, named by ${n} vectors of suite/vectors.jsonl, has no row`);
  return out;
}

// The cases of a suite with ids: one check each, holding what the option holds on the line of its call says.
/** @param {Inputs} inputs @param {string} rel @param {string} prefix @param {Problem} problem @returns {Declared[]} */
function idCases(inputs, rel, prefix, problem) {
  const holds = holdsOfCalls(rel, inputs.files[rel], problem);
  return inputs.listed[rel].map((c) => ({
    id: `case:${prefix}/${c.id}`, kind: 'case', title: caseTitle(c.name), where: `${rel}:${c.line}`, axes: c.axes ?? {}, requires: 'none',
    holds: holds.get(c.line) ?? [], run: node(rel, '--only', c.id), ...(c.knownFailure ? { known_failure: c.knownFailure } : {}),
  }));
}

// Simulations: one per simulation of the catalog, and one per workflow that no simulation stands for.
/** @param {Inputs} inputs @param {Problem} problem @returns {Declared[]} */
function simulationChecks(inputs, problem) {
  // A simulation with no assertion at tier 0 is no check of the index: its scenes give units to conversation checks.
  const out = inputs.sources['simulations/catalog.json'].simulations.filter((/** @type {any} */ s) => !s.no_tier0).map((/** @type {any} */ s) => ({
    id: `case:sim/${s.id}`, kind: 'case', title: s.title, where: `simulations/catalog.json:${lineOf(inputs.catalogText, `"id": "${s.id}"`)}`, requires: 'none', holds: s.holds ?? [],
    axes: { mechanism: s.mechanisms, persona: [s.persona], stage: [s.stage], door: [s.door], surface: s.surface },
    run: node('simulations/run.mjs', '--tier', '0', '--workflows', '--id', s.id), ...(inputs.workflowOf[s.id] ? { workflow: inputs.workflowOf[s.id] } : {}),
  }));
  const bound = new Set(Object.values(inputs.workflowOf));
  for (const w of idCases(inputs, 'test/simulations.mjs', 'simulations', problem)) {
    const id = w.id.slice('case:simulations/'.length);
    if (bound.has(id)) {
      if (Object.keys(w.axes).length > 0 || w.holds.length > 0) problem(w.where, `${id} carries axes or holds, and a simulation of simulations/catalog.json stands for it, whose fields say them: remove one`);
      continue;
    }
    if (Object.keys(w.axes).length === 0) problem(w.where, `${id}: no simulation stands for this workflow and it carries no axes`);
    out.push(w);
  }
  for (const [sim, w] of Object.entries(inputs.workflowOf).filter(([, x]) => !inputs.listed['test/simulations.mjs'].some((c) => c.id === x))) {
    problem('simulations/walks.mjs', `WORKFLOW binds ${sim} to ${w}, which test/simulations.mjs does not declare`);
  }
  return out;
}

/** @param {Inputs} inputs @returns {Declared[]} */
function browserChecks(inputs) {
  const journeys = inputs.journeys.map((j) => ({
    id: `journey:${j.id}`, kind: 'journey', title: j.title, axes: j.axes, holds: j.holds ?? [], requires: 'browser', run: node('test/e2e/run.mjs', '--only', j.id),
    where: `test/e2e/journeys/index.mjs:${lineOf(inputs.journeysText, `  ${j.id}: {`) ?? lineOf(inputs.journeysText, `  '${j.id}': {`)}`,
  }));
  const states = inputs.states.map((/** @type {any} */ s) => ({
    id: `state:${s.id}`, kind: 'state', title: `Sweep: ${s.title}`, axes: s.axes, holds: s.holds ?? [], requires: 'browser', run: node('test/e2e/run.mjs', '--only', s.id), state: s.id,
    where: `test/e2e/states.mjs:${lineOf(inputs.statesText, `id: '${s.id}'`)}`,
  }));
  return [...journeys, ...states];
}

/**
 * The verdict of a conversation check from its last decided reading: measured or trial where the reading was made on
 * a kernel the tree ships (its subject is the digest of a row of data/kernels.tsv), pending with none or on a kernel
 * changed since.
 * @param {Record<string, string> | null} r @param {Set<string>} kernels
 */
function conversationVerdict(r, kernels) {
  if (!r || !kernels.has(r.subject)) return 'pending';
  return r.verdict === 'trial' ? 'trial' : `measured: ${r.verdict}`;
}

/**
 * What is wrong with the scenes and grading checks a conversation check names: one that does not exist, a scene graded
 * on none of its checks.
 * @param {any} c @param {string} where @param {Inputs['library']} library @param {Problem} problem
 */
function joinedProblems(c, where, library, problem) {
  const grading = new Set(library.checks.map((g) => g.id));
  const scenes = new Map(library.scenes.map((s) => [s.id, s]));
  for (const g of c.graded_by.filter((/** @type {string} */ x) => !grading.has(x))) problem(where, `${c.id} is graded by ${g}, which is no check of simulations/scenes/checks.json`);
  for (const id of c.scenes) {
    const scene = scenes.get(id);
    if (!scene) problem(where, `${c.id} names the scene ${id}, which simulations/scenes/ does not hold`);
    else if (!scene.graded_by.some((g) => c.graded_by.includes(g))) problem(where, `${c.id} names the scene ${id}, which none of its grading checks (${c.graded_by.join(', ')}) grades`);
  }
}

/**
 * What is wrong with the join of one conversation check to the library: the scenes and checks it names, no scene and
 * no reason, an arm that is not one.
 * @param {any} c @param {string} where @param {Inputs['library']} library @param {Problem} problem
 */
function joinProblems(c, where, library, problem) {
  if (!Array.isArray(c.scenes) || !Array.isArray(c.graded_by)) return problem(where, `${c.id} says in graded_by the checks that decide it and in scenes the scenes that give it units`);
  joinedProblems(c, where, library, problem);
  const reason = typeof c.no_scene === 'string' && c.no_scene.trim() !== '';
  if (c.scenes.length === 0 && !reason) problem(where, `${c.id} names no scene and does not say in no_scene why no scene can give it units`);
  if (c.scenes.length > 0 && c.no_scene !== undefined) problem(where, `${c.id} names scenes and says in no_scene that none can give it units`);
  if (c.scenes.length > 0 && c.graded_by.length === 0) problem(where, `${c.id} names scenes and no check that grades them`);
  const played = (/** @type {string} */ k, /** @type {unknown} */ v) => (k === 'program' && typeof v === 'boolean') || (k === 'views' && VIEWS.includes(/** @type {string} */ (v)));
  for (const [k, v] of Object.entries(c.arm ?? {}).filter(([x, y]) => !played(x, y))) problem(where, `${c.id}: arm.${k} ${JSON.stringify(v)} is not what a conversation is played with (program: true or false, views: ${VIEWS.join(' or ')})`);
  return undefined;
}

/** @param {Inputs} inputs @param {Problem} problem @returns {Declared[]} */
function conversationChecks(inputs, problem) {
  const rel = 'simulations/conversations.json';
  if (inputs.conversations.schema !== 'base.conversations.v2') problem(`${rel}:2`, `the schema is ${JSON.stringify(inputs.conversations.schema)}, not base.conversations.v2`);
  const readings = readReadings(inputs.readingsText, problem);
  const kernels = new Set([...inputs.kernelsText.matchAll(/sha256:[0-9a-f]{64}/g)].map((m) => m[0]));
  const out = inputs.conversations.conversations.map((/** @type {any} */ c) => {
    const where = `${rel}:${lineOf(inputs.conversationsText, `"id": "${c.id}"`)}`;
    if (typeof c.waits_for !== 'string' || c.waits_for.trim() === '') problem(where, `${c.id} does not say in waits_for what it waits for`);
    joinProblems(c, where, inputs.library, problem);
    const last = lastReading(readings, `conversation:${c.id}`);
    const reading = last ? Object.fromEntries(['verdict', 'subject', 'environment', 'date', 'note'].map((k) => [k, last[k]])) : null;
    return {
      id: `conversation:${c.id}`, kind: 'conversation', title: c.title, where, axes: c.axes, holds: c.holds ?? [], requires: c.requires ?? 'model', run: null,
      verdict: conversationVerdict(last, kernels), waits_for: c.waits_for, graded_by: c.graded_by ?? [], scenes: c.scenes ?? [], reading,
    };
  });
  const named = new Set(out.flatMap((/** @type {{ scenes: string[] }} */ c) => c.scenes));
  for (const s of inputs.library.scenes.filter((x) => !named.has(x.id))) problem(`simulations/scenes/${s.id}/scene.json`, `no conversation check of ${rel} names the scene ${s.id}: its units would decide nothing`);
  const ids = new Set(out.map((/** @type {{ id: string }} */ c) => c.id));
  for (const r of readings.filter((x) => x.check.startsWith('conversation:') && !ids.has(x.check))) problem(`${READINGS_FILE}:${r.line}`, `${r.check} names no conversation check of ${rel}`);
  return out;
}

// The files of test/ that are checks as a whole: every file of test/cases/, every suite test-all.mjs plays as a child,
// and every file that declares itself or whose cases hold statements; never a suite with ids.
/** @param {Inputs} inputs @param {Problem} problem @returns {Declared[]} */
function fileChecks(inputs, problem) {
  const played = new Set([...inputs.files['test/test-all.mjs'].matchAll(/childSuite\('([^']+)'/g)].map((m) => `test/${m[1]}`));
  return Object.entries(inputs.files).filter(([rel]) => !ID_SUITES.includes(rel) && !MEMBER_FILES.includes(rel)).flatMap(([rel, text]) => {
    const line = checkLineOf(rel, text, problem);
    const holds = [...new Set([...holdsOfCalls(rel, text, problem).values()].flat())];
    const whole = line !== null || holds.length > 0 || rel.startsWith('test/cases/') || played.has(rel);
    return whole ? [fileCheck(rel, line, holds, problem)] : [];
  });
}

/** What the line check: of a file says, each member that it leaves out given its default. @param {string} rel @param {ReturnType<typeof checkLineOf>} line */
function membersOf(rel, line) {
  const { kind = 'case', title = { en: rel }, axes = {}, requires = 'none', exhaustive, holds: own = [], run = rel.endsWith('.mjs') ? node(rel) : null } = line?.value ?? {};
  return { kind, title, axes, requires, exhaustive, own, run };
}

/** One file of test/ as a check: what its line check: says, the statements its cases hold, the command that plays it. @param {string} rel @param {ReturnType<typeof checkLineOf>} line @param {string[]} holds @param {Problem} problem @returns {Declared} */
function fileCheck(rel, line, holds, problem) {
  const where = `${rel}:${line?.line ?? 1}`;
  if (!line) problem(where, `${rel} is a check of the index and carries no line check: (scripts/lib/check-lines.mjs gives its form)`);
  const { kind, title, axes, requires, exhaustive, own, run } = membersOf(rel, line);
  if (!run) problem(where, `${rel} is no suite node plays: its line check: names the command that plays it in run`);
  // A model proves what it holds only when it explores every state of its model, so each says whether it does.
  if (kind === 'model' && exhaustive === undefined) problem(where, `${rel} is a check of kind model and does not say in exhaustive whether its exploration covers every state of its model`);
  if (kind !== 'model' && exhaustive !== undefined) problem(where, `${rel}: exhaustive is said of a check of kind model only`);
  return {
    id: `${kind}:${rel.replace(/^test\//, '').replace(/\.(mjs|py)$/, '')}`, kind, title: title.en ?? rel, where, axes, requires,
    holds: [...new Set([...holds, ...own])].sort(), run, ...(kind === 'model' ? { exhaustive: exhaustive === true } : {}),
  };
}

/** Whether a check counts as a name of coverage: its kind, or the name of the form of its kind. @param {Map<string, Kind>} kinds @param {{ id: string, kind: string }} c @param {string} name */
const countsAs = (kinds, c, name) => c.kind === name || /** @type {{ name?: string } | undefined} */ (formOf(kinds, c))?.name === name;

// The kinds each mechanism must have (axes.json, coverage) and those it lacks; an entry that is a list is met by any.
/** @param {Inputs} inputs @param {{ id: string, kind: string, axes: Axes }[]} checks @param {Map<string, Kind>} kinds */
function coverageOf(inputs, checks, kinds) {
  const { coverage } = inputs.axes;
  const mechanisms = inputs.sources['docs/mechanisms.json'].mechanisms;
  const missing = [];
  for (const m of mechanisms) {
    const need = [...coverage.every, ...(coverage.guarantee_level[m.guarantee_level] ?? []), ...m.doors.flatMap((/** @type {string} */ d) => coverage.door[d] ?? [])];
    const mine = checks.filter((c) => c.axes.mechanism?.includes(m.id));
    const lacks = [...new Set(need.map((n) => [n].flat()).filter((names) => !names.some((n) => mine.some((c) => countsAs(kinds, c, n)))).map((names) => names.join(' or ')))];
    if (lacks.length > 0) missing.push({ mechanism: m.id, lacks });
  }
  return { mechanisms: mechanisms.length, lacking: missing.length, missing };
}

/** @typedef {Omit<Declared, 'where'> & { derived: string[], source: string }} Check */
// The members of a check that only some kinds carry, in the order the index writes them.
const OPTIONAL = /** @type {const} */ (['exhaustive', 'known_failure', 'verdict', 'waits_for', 'graded_by', 'scenes', 'reading', 'clause', 'workflow', 'state']);
const byKindThenId = (/** @type {Check} */ a, /** @type {Check} */ b) => KINDS_ORDER.indexOf(a.kind) - KINDS_ORDER.indexOf(b.kind) || a.id.localeCompare(b.id, 'en', { numeric: true });

/** Every check of `inputs`, as declared where it stands. @param {Inputs} inputs @param {Problem} problem @returns {Declared[]} */
const declaredChecks = (inputs, problem) => [
  ...vectorChecks(inputs, problem), ...idCases(inputs, 'test/needs.mjs', 'needs', problem), ...idCases(inputs, 'test/promises.mjs', 'promises', problem),
  ...idCases(inputs, 'test/probes.mjs', 'probes', problem), ...simulationChecks(inputs, problem), ...fileChecks(inputs, problem), ...browserChecks(inputs),
  ...conversationChecks(inputs, problem),
];

/**
 * The index of `inputs`: `{ checks, problems, coverage, statements, values, registry }`, `values` holding the values
 * each axis takes and `registry` the text of data/statements.tsv with its levels computed. A problem is
 * `{ where, what }`; the index is valid when there is none.
 * @param {Inputs} inputs
 */
export function indexChecks(inputs) {
  /** @type {{ where: string, what: string }[]} */
  const problems = [];
  /** @type {Problem} */
  const problem = (where, what) => {
    problems.push({ where, what });
  };
  const table = axisValues(inputs, problem);
  const declared = declaredChecks(inputs, problem);
  /** @type {Check[]} */
  const checks = declared.map((d) => {
    const judged = judgeAxes(d, table, problem);
    const extra = Object.fromEntries(OPTIONAL.filter((k) => d[k] !== undefined).map((k) => [k, d[k]]));
    return { id: d.id, kind: d.kind, title: d.title, holds: d.holds, axes: judged.axes, derived: judged.derived, requires: d.requires, source: d.where, run: d.run, ...extra };
  });
  const ids = new Set();
  for (const c of checks) {
    if (ids.has(c.id)) problem(c.source, `the id ${c.id} names two checks`);
    ids.add(c.id);
  }
  checks.sort(byKindThenId);
  const rows = readStatements(inputs.statementsText, problem);
  holdProblems(rows, checks, problem);
  const simulations = new Map(inputs.sources['simulations/catalog.json'].simulations.map((/** @type {any} */ s) => [s.id, s]));
  libraryProblems(inputs.library, { statements: new Set(rows.map((r) => r.id)), simulations, axisValues: table.values }, problem);
  const levels = levelsOf(rows, checks);
  const shown = rows.map((r) => r.declared ?? levels.get(r.id));
  return {
    checks, problems, registry: withLevels(inputs.statementsText, levels),
    values: { ...Object.fromEntries([...table.values].map(([axis, set]) => [axis, [...set].sort()])), requires: [...table.requires] },
    coverage: coverageOf(inputs, checks, table.kinds),
    statements: {
      total: rows.length,
      by_level: Object.fromEntries([...LEVELS].reverse().concat(['limit', 'argued']).map((l) => [l, shown.filter((x) => x === l).length])),
      known: checks.filter((c) => c.known_failure).map((c) => ({ id: c.id, finding: c.known_failure })),
      pending: checks.filter((c) => c.kind === 'conversation' && !c.verdict?.startsWith('measured')).map((c) => ({ id: c.id, waits_for: c.waits_for })),
    },
  };
}
/** @typedef {ReturnType<typeof indexChecks>} Index */

/** The text of data/checks.json for an index: stable, with no date, so that the build is reproducible. @param {Pick<Index, 'checks' | 'coverage' | 'statements'>} index */
export function renderIndex({ checks, coverage, statements }) {
  const byKind = Object.fromEntries(KINDS_ORDER.map((k) => [k, checks.filter((c) => c.kind === k).length]));
  return `${JSON.stringify({
    schema: 'base.checks.v2',
    about: `Generated by ${COMMAND} from test/checks/axes.json, ${STATEMENTS_FILE} and the checks where each is declared; never edit by hand. test/checks.mjs selects from it by axis, by kind, by what a check requires and by the statements it holds.`,
    counts: { checks: checks.length, ...byKind },
    coverage,
    statements,
    checks,
  }, null, 1)}\n`;
}

/** @param {{ where: string, what: string }[]} problems */
export function describeProblems(problems) {
  return problems.map((p) => `${p.where}: ${p.what}`).join('\n');
}

/** The files the build writes, each with the text it must hold. @param {Index} index @returns {[string, string][]} */
const outputs = (index) => [[OUT, renderIndex(index)], [STATEMENTS_FILE, index.registry]];

/** @param {Index} index */
function report(index) {
  const { coverage, statements } = index;
  console.log(`${OUT}: ${index.checks.length} checks (${KINDS_ORDER.map((k) => `${index.checks.filter((c) => c.kind === k).length} ${k}`).join(', ')}).`);
  console.log(`${STATEMENTS_FILE}: ${statements.total} statements (${Object.entries(statements.by_level).map(([l, n]) => `${n} ${l}`).join(', ')}).`);
  console.log(`mechanisms that lack a check of a kind they require: ${coverage.lacking} of ${coverage.mechanisms}`);
  for (const m of coverage.missing) console.log(`  ${m.mechanism}: no ${m.lacks.join(', no ')}`);
  console.log(`checks known to fail: ${statements.known.length}; checks that cannot run yet (pending): ${statements.pending.length}`);
  for (const k of statements.known) console.log(`  ${k.id}: ${k.finding}`);
}

/** --check: exit 1 naming each output that is not the build of its sources. @param {Index} index */
function check(index) {
  const stale = outputs(index).filter(([rel, text]) => !existsSync(join(ROOT, rel)) || readFileSync(join(ROOT, rel), 'utf8') !== text).map(([rel]) => rel);
  if (stale.length > 0) {
    console.error(`${stale.join(' and ')} ${stale.length === 1 ? 'is' : 'are'} not the build of ${stale.length === 1 ? 'its' : 'their'} sources: run ${COMMAND} (or npm run build).`);
    process.exit(1);
  }
  console.log(`${OUT} and the levels of ${STATEMENTS_FILE} are the build of their sources (${index.checks.length} checks).`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
    console.error(`scripts/build-checks.mjs: the argument ${args.join(' ')} is not read here. Usage: ${COMMAND} [--check]`);
    process.exit(2);
  }
  const index = indexChecks(await loadInputs(ROOT));
  const n = index.problems.length;
  if (n > 0) {
    console.error(`${describeProblems(index.problems)}\n\n${n} ${n === 1 ? 'problem' : 'problems'} in the checks or the statements: correct ${n === 1 ? 'it' : 'them'} where named, then run ${COMMAND} again.`);
    process.exit(1);
  }
  if (args[0] === '--check') return check(index);
  for (const [rel, text] of outputs(index)) writeFileSync(join(ROOT, rel), text);
  report(index);
}

if (isStartedScript(import.meta.url)) {
  main().catch((err) => {
    console.error(`scripts/build-checks.mjs stopped: ${err.message}. Run ${COMMAND} again once that is corrected.`);
    process.exit(1);
  });
}

