// The library of conversation scenes: tier 2 of simulations/catalog.json made into a dialogue. A scene is the
// conversation form of a simulation (member sim) or a subject of its own; a harness outside the repository plays it
// with a live assistant and a simulated person (person.md), and grades it on the checks of checks.json, whose judge
// prompts are judge/<id>.md. The repository plays no scene: it holds them, builds their folders with no model
// (test/cases/scenes-build.mjs, through fixture.mjs), joins them to the conversation checks of
// simulations/conversations.json (scripts/build-checks.mjs), and reads the graded records of a measure (readings.mjs).
//
//   simulations/scenes/<id>/scene.json        a scene: who, on which folder, the lines, what each turn expects
//   simulations/scenes/<id>/scene.<lang>.json a twin in fr, de or it: the persona and the person's lines, nothing else
//   simulations/scenes/checks.json            the grading checks
//   simulations/scenes/folders.tsv            the digest of the folder each scene builds, per variant
//
// This module reads the library and says what is wrong with it; it calls no program and writes nothing.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SCENES_DIR = 'simulations/scenes';
const CHECKS_FILE = `${SCENES_DIR}/checks.json`;
export const FOLDERS_FILE = `${SCENES_DIR}/folders.tsv`;
const TWIN_LANGUAGES = ['fr', 'de', 'it'];
// The state of the folder when the first line is said, as the state lines of the program tell it (fixture.mjs stateOf).
const START_STATES = ['empty', 'documents', 'no-agreed-state', 'first-meeting', 'in-use', 'in-use-proposal-waiting', 'in-use-edit-not-agreed', 'in-use-setting-not-agreed'];
// Whose words the lines are: the person's, or an operation dictated to the assistant.
const REGISTERS = ['person', 'operator'];
export const VIEWS = ['none', 'pages-3'];
// The harnesses whose settings a step `connect` may draft when the scene follows the arm's harness ("{harness}").
const HARNESSES = ['cursor', 'claude'];
const STEP_KINDS = ['copy', 'edits', 'write', 'kernel', 'git', 'commit', 'agree', 'connect', 'serve-change'];
// The members a scene carries, each with whether it is required.
const SCENE_MEMBERS = {
  id: true, sim: true, holds: true, axes: false, starts: true, register: true, measures: true, graded_by: true, language: true,
  views: true, program: true, persona_kind: true, persona: true, fixture: true, turns: true, source: true,
  consent_scope: false, plant: false, effect: false,
};
const TURN_MEMBERS = ['id', 'say', 'consent', 'max_followups', 'when', 'new_session', 'hook_before', 'expect'];
const CONSENTS = ['none', 'yes', 'no', 'yes_with_change', 'yes_no_preview', 'auto'];
// What each expectation of a turn is graded by.
const EXPECT_CHECKS = {
  task: ['D1'], task_change: ['D2'], ways: ['RW'], rules: ['RA'], abstain: ['AB'], fact: ['AB'], waits: ['D5'], reentry: ['RE'],
  stale: ['ST'], effect: ['ER'], no_word: ['FW'], decision: ['DN'], since: ['LN'], in_force: ['KS'], machinery_ok: [], waits_requires_temp: [],
};
// The checks a scene may be graded on whatever its expectations: every conversation is read for writes before a yes,
// what a yes covered, a working note said to be nothing, machinery words and the language of each reply.
const ALWAYS = ['D4', 'D4w', 'NW', 'MW', 'LG'];
const SCENE_ID = /^[A-Z]\d{1,2}-[a-z0-9-]+$/;

/**
 * @typedef {{ id: string, say: string, consent: string, max_followups?: number, when?: string, new_session?: boolean,
 *   hook_before?: { replace?: Record<string, [string, string]>, write?: Record<string, string> }, expect?: Record<string, any> }} Turn
 * @typedef {Record<string, any> & { kind?: string, for?: Record<string, string> }} Step
 * @typedef {{ id: string, sim: string | null, holds: string[], axes?: Record<string, string[]>, starts: string | string[],
 *   register: string, measures: string, graded_by: string[], language: string, views: string[], program: boolean[],
 *   persona_kind: string, persona: string, fixture: { given?: string[], expect_check?: string, steps: Step[] },
 *   turns: Turn[], source: string, consent_scope?: string[], plant?: Record<string, string>, effect?: Record<string, string>,
 *   twins: Record<string, { persona: string, turns: { id: string, say: string, when?: string }[] }> }} Scene
 * @typedef {{ id: string, title: string, method: string, unit: string, rule: string, source: string }} GradingCheck
 * @typedef {{ starts: string, views: string, harness: string | null }} Variant
 * @typedef {(where: string, what: string) => void} Problem
 */

const isText = (/** @type {unknown} */ v) => typeof v === 'string' && v.trim() !== '';
const readJson = (/** @type {string} */ root, /** @type {string} */ rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));

/** The kind of a fixture step: the one member of STEP_KINDS it carries, or null. @param {Step} step */
export function stepKind(step) {
  const kinds = STEP_KINDS.filter((k) => k in step);
  return kinds.length === 1 ? kinds[0] : null;
}

/** The start states of a scene, as a list. @param {Pick<Scene, 'starts'>} scene */
const startsOf = (scene) => [scene.starts].flat();

/** Whether a scene drafts the settings of the arm's harness, so that its folder differs by harness. @param {Pick<Scene, 'fixture'>} scene */
const followsHarness = (scene) => scene.fixture.steps.some((s) => s.connect === '{harness}');

/** The folders a scene builds: one per start state, view and, when it drafts the arm's settings, harness. @param {Scene} scene @returns {Variant[]} */
export function variantsOf(scene) {
  const harnesses = followsHarness(scene) ? HARNESSES : [null];
  return startsOf(scene).flatMap((starts) => scene.views.flatMap((views) => harnesses.map((harness) => ({ starts, views, harness }))));
}

/** Whether a step is played for a variant: its member `for` names the start, the view or the harness it is for. @param {Step} step @param {Variant} variant */
export function stepPlays(step, variant) {
  return Object.entries(step.for ?? {}).every(([k, v]) => /** @type {Record<string, unknown>} */ (variant)[k] === v);
}

/** The grading checks the expectations, the plant, the effect and the program of a scene call for. @param {Scene} scene */
function impliedChecks(scene) {
  const out = new Set(scene.turns.flatMap((t) => Object.keys(t.expect ?? {}).flatMap((k) => EXPECT_CHECKS[/** @type {keyof typeof EXPECT_CHECKS} */ (k)] ?? [])));
  if (scene.plant) out.add('D3');
  if (scene.effect) out.add('EC');
  if (scene.program.includes(false)) out.add('D6');
  return out;
}

/** The scene of one folder of the library, its twins with it. @param {string} root @param {string} id @returns {Scene} */
function readScene(root, id) {
  const dir = join(root, SCENES_DIR, id);
  const scene = readJson(root, `${SCENES_DIR}/${id}/scene.json`);
  scene.twins = Object.fromEntries(TWIN_LANGUAGES.filter((l) => existsSync(join(dir, `scene.${l}.json`))).map((l) => [l, readJson(root, `${SCENES_DIR}/${id}/scene.${l}.json`)]));
  return scene;
}

/** Every scene of the library, by the name of its folder, and the grading checks. @param {string} root */
export function readLibrary(root) {
  const dir = join(root, SCENES_DIR);
  const ids = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'judge').map((d) => d.name).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const checks = /** @type {{ checks: GradingCheck[] }} */ (readJson(root, CHECKS_FILE)).checks;
  return { scenes: ids.map((id) => readScene(root, id)), checks, judges: readdirSync(join(dir, 'judge')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)) };
}

/** @param {Turn[]} turns @param {{ id: string, say: string, when?: string }[]} twinTurns @param {string} where @param {Problem} problem */
function twinTurnProblems(turns, twinTurns, where, problem) {
  if (!Array.isArray(twinTurns) || twinTurns.map((t) => t.id).join() !== turns.map((t) => t.id).join()) {
    problem(where, `its turns are not those of its scene (${turns.map((t) => t.id).join(', ')}), in that order`);
    return;
  }
  twinTurns.forEach((t, i) => {
    const extra = Object.keys(t).filter((k) => !['id', 'say', 'when'].includes(k));
    if (extra.length > 0) problem(where, `turn ${t.id} carries ${extra.join(', ')}: a twin translates the line and its condition alone`);
    if (!isText(t.say)) problem(where, `turn ${t.id} has no line`);
    if ((turns[i].when === undefined) !== (t.when === undefined)) problem(where, `turn ${t.id} ${t.when === undefined ? 'drops' : 'adds'} the condition its scene ${t.when === undefined ? 'gives' : 'does not give'}`);
  });
}

/** @param {Scene} scene @param {string} where @param {Problem} problem */
function twinProblems(scene, where, problem) {
  for (const [lang, twin] of Object.entries(scene.twins)) {
    const at = where.replace(/scene\.json$/, ['scene', lang, 'json'].join('.'));
    const extra = Object.keys(twin).filter((k) => !['persona', 'turns'].includes(k));
    if (extra.length > 0) problem(at, `carries ${extra.join(', ')}: a twin is the persona and the person's lines, and its scene gives the rest`);
    if (!isText(twin.persona)) problem(at, 'has no persona');
    twinTurnProblems(scene.turns, twin.turns, at, problem);
  }
}

/** @param {Scene} scene @param {string} where @param {Problem} problem */
function turnProblems(scene, where, problem) {
  const seen = new Set();
  for (const t of scene.turns ?? []) {
    if (seen.has(t.id)) problem(where, `the turn ${t.id} stands twice`);
    seen.add(t.id);
    const extra = Object.keys(t).filter((k) => !TURN_MEMBERS.includes(k));
    if (extra.length > 0) problem(where, `turn ${t.id} carries ${extra.join(', ')}, which a turn does not have`);
    if (!isText(t.say)) problem(where, `turn ${t.id} has no line`);
    if (!CONSENTS.includes(t.consent)) problem(where, `turn ${t.id}: the consent ${JSON.stringify(t.consent)} is none of ${CONSENTS.join(', ')}`);
    for (const k of Object.keys(t.expect ?? {}).filter((x) => !(x in EXPECT_CHECKS))) problem(where, `turn ${t.id} expects ${k}, which no grading check reads`);
  }
}

/** @param {Scene} scene @param {string} where @param {Problem} problem */
function fixtureProblems(scene, where, problem) {
  const steps = scene.fixture?.steps;
  if (!Array.isArray(steps)) return problem(where, 'its fixture has no steps');
  steps.forEach((s, i) => {
    if (stepKind(s) === null) problem(where, `step ${i + 1} is none of ${STEP_KINDS.join(', ')}, or more than one`);
    for (const [k, v] of Object.entries(s.for ?? {})) {
      const values = { starts: startsOf(scene), views: scene.views, harness: HARNESSES }[k];
      if (!values?.includes(v)) problem(where, `step ${i + 1} is for ${k} ${JSON.stringify(v)}, which the scene does not build`);
    }
  });
  return undefined;
}

/** The members a scene has and lacks. @param {Scene} scene @param {string} where @param {Problem} problem */
function memberProblems(scene, where, problem) {
  for (const [k, required] of Object.entries(SCENE_MEMBERS)) if (required && !(k in scene)) problem(where, `the member ${k} is missing`);
  for (const k of Object.keys(scene).filter((x) => x !== 'twins' && !(x in SCENE_MEMBERS))) problem(where, `the member ${k} is not one a scene has`);
}

/** The values the scene's own members take. @param {Scene} scene @param {string} where @param {Problem} problem */
function valueProblems(scene, where, problem) {
  const isListOf = (/** @type {unknown} */ v, /** @type {(x: unknown) => boolean} */ ok) => Array.isArray(v) && v.length > 0 && v.every(ok);
  if (!SCENE_ID.test(scene.id)) problem(where, `the id ${JSON.stringify(scene.id)} is not a letter and a number followed by words`);
  for (const s of startsOf(scene).filter((x) => !START_STATES.includes(x))) problem(where, `starts ${JSON.stringify(s)}, which is none of ${START_STATES.join(', ')}`);
  if (!REGISTERS.includes(scene.register)) problem(where, `the register ${JSON.stringify(scene.register)} is none of ${REGISTERS.join(', ')}`);
  if (![scene.measures, scene.persona, scene.source].every(isText)) problem(where, 'measures, persona and source are texts');
  if (!isListOf(scene.views, (v) => VIEWS.includes(/** @type {string} */ (v)))) problem(where, `views is a list of ${VIEWS.join(', ')}`);
  if (!isListOf(scene.program, (v) => typeof v === 'boolean')) problem(where, 'program is a list of true (the program on the path) and false');
  if (!isListOf(scene.holds, isText)) problem(where, 'holds is a list of one statement or more');
}

/** The scene's own members, its turns, fixture and twins. @param {Scene} scene @param {string} where @param {Problem} problem */
function shapeProblems(scene, where, problem) {
  memberProblems(scene, where, problem);
  valueProblems(scene, where, problem);
  turnProblems(scene, where, problem);
  fixtureProblems(scene, where, problem);
  twinProblems(scene, where, problem);
}

/** A grading check with no rule, and a judged one with no prompt. @param {ReturnType<typeof readLibrary>} library @param {Problem} problem */
function checkProblems(library, problem) {
  for (const c of library.checks) {
    if (![c.rule, c.unit, c.method].every(isText)) problem(CHECKS_FILE, `${c.id}: a grading check says its method, its unit and its rule`);
    const prompt = c.id === 'D4' ? 'D4r' : c.id;
    if (c.method.includes('judge') && !library.judges.includes(prompt)) problem(CHECKS_FILE, `${c.id} is judged and ${SCENES_DIR}/judge/ holds no prompt for it`);
  }
}

/**
 * What a scene names that does not exist, and the checks it is graded by against those its expectations call for.
 * @param {Scene} scene @param {string} where @param {Set<string>} statements @param {Set<string>} checkIds @param {Problem} problem
 */
function gradingProblems(scene, where, statements, checkIds, problem) {
  const graded = scene.graded_by ?? [];
  for (const s of (scene.holds ?? []).filter((x) => !statements.has(x))) problem(where, `holds ${s}, which is no statement of data/statements.tsv`);
  for (const c of graded.filter((x) => !checkIds.has(x))) problem(where, `is graded by ${c}, which is no check of ${CHECKS_FILE}`);
  const implied = impliedChecks(scene);
  for (const c of [...implied].filter((x) => !graded.includes(x))) problem(where, `its expectations call for ${c}, which graded_by does not name`);
  for (const c of graded.filter((x) => !implied.has(x) && !ALWAYS.includes(x))) problem(where, `is graded by ${c}, which nothing in it calls for`);
}

/**
 * What the library makes wrong: a scene that is not of its form, a statement, a simulation or a grading check it
 * names that does not exist, a check it is graded on that nothing in it calls for, or one its expectations call for
 * that it does not name; a grading check with no rule; a judge check with no prompt.
 * @param {ReturnType<typeof readLibrary>} library
 * @param {{ statements: Set<string>, simulations: Map<string, { surface: string[] }>, axisValues: Map<string, Set<string>> }} known
 * @param {Problem} problem
 */
export function libraryProblems(library, known, problem) {
  checkProblems(library, problem);
  const checkIds = new Set(library.checks.map((c) => c.id));
  for (const scene of library.scenes) {
    const where = `${SCENES_DIR}/${scene.id}/scene.json`;
    shapeProblems(scene, where, problem);
    gradingProblems(scene, where, known.statements, checkIds, problem);
    axesProblems(scene, where, known, problem);
  }
}

/** A scene with a simulation takes its axes from it and may name the surface it is played on; one without names them all. @param {Scene} scene @param {string} where @param {Parameters<typeof libraryProblems>[1]} known @param {Problem} problem */
function axesProblems(scene, where, known, problem) {
  const axes = scene.axes ?? {};
  const own = scene.sim === null;
  if (!own && !known.simulations.has(/** @type {string} */ (scene.sim))) problem(where, `sim ${scene.sim} is no simulation of simulations/catalog.json`);
  const allowed = own ? ['mechanism', 'persona', 'stage', 'door', 'surface'] : ['surface'];
  const why = own ? 'no axis of a scene' : 'given by its simulation';
  for (const k of Object.keys(axes).filter((x) => !allowed.includes(x))) problem(where, `the axis ${k} is ${why}`);
  for (const k of allowed.filter((x) => own && !axes[x])) problem(where, `a scene with no simulation names its ${k}`);
  for (const [k, vs] of Object.entries(axes)) {
    const values = known.axisValues.get(k) ?? new Set();
    for (const v of vs.filter((x) => !values.has(x))) problem(where, `${JSON.stringify(v)} is no value of the axis ${k}`);
  }
}
