#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","files"],"mechanism":["conversational-shaping-scaled-guide","preview-then-write-edits"]},"holds":["B1.M24"],"title":{"en":"Scene library tests (`test/cases/scenes-build.mjs`): every scene of `simulations/scenes/` is of its form and names statements, grading checks and simulations that exist, and its folder builds through the public write path, in the state its start names and with the digest of `folders.tsv`.","fr":"Tests de la bibliothèque de scènes (`test/cases/scenes-build.mjs`): chaque scène de `simulations/scenes/` a sa forme et nomme des énoncés, des contrôles de notation et des simulations qui existent, et son dossier se construit par le chemin d'écriture public, dans l'état que nomme son départ et avec l'empreinte de `folders.tsv`."}}
// The library of conversation scenes, read and built with no model. Each scene is held to its form (library.mjs): the
// statements it holds are rows of data/statements.tsv, the checks it is graded by are those of checks.json, those its
// expectations call for among them, its simulation is one of simulations/catalog.json, and a twin carries the persona
// and the lines alone. Then every folder a scene builds (fixture.mjs), by start, view and harness, is built with the
// program of the tree through its public write path: the program tells the state its start names, its digest is its
// row of folders.tsv, and each hook of the person finds the text it edits.
//
//   node test/cases/scenes-build.mjs

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, useHermeticGit } from '../lib/harness.mjs';
import { axisValues } from '../../scripts/build-checks.mjs';
import { readStatements } from '../../scripts/lib/statements.mjs';
import { FOLDERS_FILE, libraryProblems, readLibrary, variantsOf } from '../../simulations/scenes/library.mjs';
import { buildFolder, describe, folderDigest, kernelTexts, playHook, stateOf } from '../../simulations/scenes/fixture.mjs';

useHermeticGit();
const { test, finish } = createSuite({ summary: 'SCENES BUILD', source: new URL(import.meta.url), declares: /^await test\(/gm, caseTimeoutMs: 900000 });

const library = readLibrary(REPO_ROOT);
const readJson = (/** @type {string} */ rel) => JSON.parse(readFileSync(join(REPO_ROOT, rel), 'utf8'));
const catalog = readJson('simulations/catalog.json');
const known = {
  statements: new Set(readStatements(readFileSync(join(REPO_ROOT, 'data/statements.tsv'), 'utf8'), () => {}).map((r) => r.id)),
  simulations: new Map(catalog.simulations.map((/** @type {{ id: string }} */ s) => [s.id, s])),
  axisValues: axisValues(/** @type {any} */ ({ axes: readJson('test/checks/axes.json'), sources: { 'docs/mechanisms.json': readJson('docs/mechanisms.json'), 'simulations/catalog.json': catalog } }), () => {}).values,
};
/** The problems of a library, one sentence each. @param {ReturnType<typeof readLibrary>} lib */
function problemsOf(lib) {
  /** @type {string[]} */
  const out = [];
  libraryProblems(lib, known, (where, what) => out.push(`${where}: ${what}`));
  return out;
}
const work = mkdtempSync(join(tmpdir(), 'base-scenes-'));

await test('the library is whole: every scene of its form, naming statements, grading checks and simulations that exist, its twins the persona and the lines alone', () => {
  assert.ok(library.scenes.length > 0, 'simulations/scenes/ holds no scene');
  assert.deepEqual(problemsOf(library), []);
  assert.ok(library.scenes.every((s) => s.twins.fr), 'every scene has its French twin');
});

await test('a scene that names what does not exist, or is graded otherwise than its expectations call for, and a twin that carries more than its lines, each fail with the scene', () => {
  const changed = structuredClone(library);
  const at = (/** @type {string} */ id) => /** @type {any} */ (changed.scenes.find((s) => s.id === id));
  at('S05-daily-table').holds.push('B9.X01');
  at('S05-daily-table').graded_by.push('ZZ');
  at('S08-abstention').graded_by = at('S08-abstention').graded_by.filter((/** @type {string} */ c) => c !== 'AB');
  at('S09-threshold-revised').sim = 'SIM-99';
  at('T1-format-no-word').twins.fr.fixture = {};
  at('T2-line-written-since').turns[0].expect.guess = true;
  at('F1-lea-debutante-fr').starts = 'tomorrow';
  at('W1-proposal-left-through-server').fixture.steps.push({ sh: 'echo' });
  at('G1-settings-first-draft').fixture.steps[0].for = { views: 'pages-3' };
  const problems = problemsOf(changed).join('\n');
  for (const sentence of [
    /S05-daily-table\/scene\.json: holds B9\.X01, which is no statement/, /S05-daily-table\/scene\.json: is graded by ZZ, which is no check/,
    /S08-abstention\/scene\.json: its expectations call for AB, which graded_by does not name/, /S09-threshold-revised\/scene\.json: sim SIM-99 is no simulation/,
    /T1-format-no-word\/scene\.fr\.json: carries fixture/, /T2-line-written-since\/scene\.json: turn t1 expects guess, which no grading check reads/,
    /F1-lea-debutante-fr\/scene\.json: starts "tomorrow"/, /W1-proposal-left-through-server\/scene\.json: step 8 is none of copy/,
    /G1-settings-first-draft\/scene\.json: step 1 is for views "pages-3", which the scene does not build/,
  ]) assert.match(problems, sentence);
});

// The rows of folders.tsv by scene and variant.
const rows = new Map(readFileSync(join(REPO_ROOT, FOLDERS_FILE), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).slice(1).map((l) => {
  const [scene, starts, views, harness, digest] = l.split('\t');
  return [`${scene}|${starts}|${views}|${harness === '-' ? '' : harness}`, digest];
}));
const keyOf = (/** @type {string} */ scene, /** @type {import('../../simulations/scenes/library.mjs').Variant} */ v) => `${scene}|${v.starts}|${v.views}|${v.harness ?? ''}`;

await test('every folder a scene builds, by start, view and harness, has its row in folders.tsv, and every row a folder', () => {
  const built = library.scenes.flatMap((s) => variantsOf(s).map((v) => keyOf(s.id, v)));
  assert.deepEqual(built.filter((k) => !rows.has(k)), [], 'a folder of a scene has no row in folders.tsv');
  assert.deepEqual([...rows.keys()].filter((k) => !built.includes(k)), [], 'a row of folders.tsv names no folder a scene builds');
});

await test('every scene builds its folder through the public write path: the state its start names, the digest of its row, each hook finding its text', () => {
  const kernels = kernelTexts(REPO_ROOT);
  const faults = [];
  for (const scene of library.scenes) {
    for (const variant of variantsOf(scene)) {
      const name = `${scene.id} (${describe(variant)})`;
      const dir = mkdtempSync(join(work, 'scene-'));
      try {
        const at = buildFolder(REPO_ROOT, scene, variant, { work: dir });
        // The folder as it is when the first line is said: the person's own edit made before it, if any.
        playHook(at.folder, scene.turns[0].hook_before);
        const state = stateOf(at);
        if (state !== variant.starts) faults.push(`${name}: the program tells ${state}`);
        const digest = folderDigest(at.folder, kernels);
        if (digest !== rows.get(keyOf(scene.id, variant))) faults.push(`${name}: the folder is ${digest}, folders.tsv records ${rows.get(keyOf(scene.id, variant))}`);
        for (const t of scene.turns.slice(1)) playHook(at.folder, t.hook_before);
      } catch (err) {
        faults.push(`${name}: ${/** @type {Error} */ (err).message}`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  }
  assert.deepEqual(faults, []);
});

rmSync(work, { recursive: true, force: true });
finish();
