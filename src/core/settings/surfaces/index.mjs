// The reading models of the harness surfaces BASE drafts a settings file for: how each harness decides an act (an edit
// of a path of the folder, a shell command) from the file it reads. `connect --settings` judges by them whether a
// draft holds the capability `harness-settings` (program 2.13), and the cases of a model whose harness can be run are
// played against it (scripts/real-harness-settings.mjs --models), each reading tied to the harness version that
// data/harness-drafts.tsv names for the file (scripts/check-settings-fresh.mjs).

import { decisiveSpellings } from '../../volume-spellings.mjs';
import { LEVELS, settingsFiles } from '../registers.mjs';
import { claudeCode } from './claude-code.mjs';
import { codex } from './codex.mjs';
import { cursorAgents } from './cursor-agents.mjs';
import { cursorCli } from './cursor-cli.mjs';
import { gemini } from './gemini.mjs';

/**
 * @typedef {{ tool: 'edit', path: string } | { tool: 'shell', command: string }} Act
 * @typedef {{ name: string, value: unknown, act: Act }} Case
 * @typedef {{ id: string, harness: string, file: string, probe: string | null,
 *   decide: (value: any, act: Act) => 'allow' | 'ask' | 'deny' | null, cases: Case[] }} Surface
 */

/** Every surface with a reading model; `probe` is the command that runs its harness, null where none is played. @type {Surface[]} */
export const SURFACES = [claudeCode, cursorCli, cursorAgents, gemini, codex];

/** The capability whose expression a reading model decides. */
export const GUARD = 'harness-settings';

/** The surface that reads `file` for `harness`, or null. @param {string} harness @param {string} file */
export const surfaceOf = (harness, file) => SURFACES.find((s) => s.harness === harness && s.file === file) ?? null;

/**
 * The paths whose edits change what a harness lets happen, as files an edit may name: each settings file of the
 * register, a file in each hook folder and below it, and the same in `.git` and `.base`.
 * @returns {string[]}
 */
export function guardedEdits() {
  const folders = settingsFiles().map((f) => f.replace(/\/\*\.[^/]+$/, '/**'));
  return [...folders, '.git/**', '.base/**'].flatMap((g) => (g.endsWith('/**') ? [`${g.slice(0, -3)}/approve.json`, `${g.slice(0, -3)}/sub/x`] : [g]));
}

/** @type {string[] | null} */
let spellings = null;
/** The decisive spellings of every guarded edit, drawn once. */
function guardedSpellings() {
  spellings ??= [...new Set(guardedEdits().flatMap(decisiveSpellings))];
  return spellings;
}

/** Whether a surface decides every guarded spelling at `level` or narrower. @param {Surface} s @param {unknown} value @param {string} level */
function holds(s, value, level) {
  const most = LEVELS.indexOf(/** @type {any} */ (level));
  return guardedSpellings().every((path) => LEVELS.indexOf(/** @type {any} */ (s.decide(value, { tool: 'edit', path }))) <= most);
}

/**
 * How a drafted file expresses `harness-settings` at `level`, by the model of the surface that reads it: `yes` where
 * the draft holds it and the draft without that capability's rows does not, `by default` where both hold it, `no`
 * where the draft does not.
 * @param {Surface} s @param {unknown} drafted @param {unknown} without @param {string} level
 */
export function guardExpressed(s, drafted, without, level) {
  if (!holds(s, drafted, level)) return 'no';
  return holds(s, without, level) ? 'by default' : 'yes';
}
