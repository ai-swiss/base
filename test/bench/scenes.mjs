// The three noise scenes of the measure of the finders that keep no neighbour row, and the check of need RT16 as
// rewritten on its need B1.R16 («the kernel text is never a search hit»): a finder is admissible when the scenes give
// no row and the check holds. The scenes are answers a person would read as noise: `frühstück` and `wifi password` on
// the mountain hut, whose texts are English and hold neither word, and `call effect folder` in a fresh folder, whose
// three words stand only in the kernel of its head text.
//
// Every scene is played in this process through `opFind`, with the finder named; the fresh folder is made by the
// program of this tree (`change` then `keep` of the edit `start`) in a temporary folder outside any repository.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createMessageCatalog } from '../../src/core/messages.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { opFind } from '../../src/ops/find.mjs';
import { thingsOf } from '../../src/ops/find/things.mjs';
import { usePrivateHome } from '../../scripts/lib/private-home.mjs';

usePrivateHome();

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = join(REPO, 'src', 'cli.mjs');
const HUT = join(REPO, 'examples', 'mountain-hut');
const CATALOG = createMessageCatalog('en');
const FRESH_WORDS = ['call', 'effect', 'folder'];

/** @typedef {{ id: string, folder: 'hut' | 'fresh', words: string[] }} Scene */

/** @type {Scene[]} */
export const SCENES = [
  { id: 'hut-fruhstuck', folder: 'hut', words: ['frühstück'] },
  { id: 'hut-wifi-password', folder: 'hut', words: ['wifi', 'password'] },
  { id: 'fresh-call-effect-folder', folder: 'fresh', words: FRESH_WORDS },
];

/** @param {string} dir */
const stateOf = (dir) => loadState('disk', /** @type {any} */ ({ standDir: dir, foundRoot: dir }));

/**
 * One call of the program of this tree in `dir`, its JSON answer; the edit lines, if any, on standard input.
 * @param {string} dir @param {string[]} args @param {string} [input]
 */
function cli(dir, args, input) {
  const r = spawnSync(process.execPath, [CLI, '--json', '-C', dir, ...args], { encoding: 'utf8', input, timeout: 120000 });
  try {
    return JSON.parse(r.stdout);
  } catch {
    throw new Error(`node ${CLI} --json -C ${dir} ${args.join(' ')} gave no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  }
}

/**
 * A fresh folder made as a person makes one: the edit `start` shown by `change`, then written by `keep` with the
 * witness shown. The folder is new, in the system's temporary folder, outside any repository.
 * @returns {string}
 */
export function freshFolder() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'base-scene-fresh-')));
  const edits = `${JSON.stringify(['start', 'Atelier'])}\n`;
  const shown = cli(dir, ['change', '--edits', '-'], edits);
  if (shown.exit !== 0 || typeof shown.result?.witness !== 'string') throw new Error(`change --edits of ["start","Atelier"] in ${dir} gave no witness: ${JSON.stringify(shown)}`);
  const kept = cli(dir, ['keep', shown.result.witness, '--edits', '-'], edits);
  if (kept.exit !== 0) throw new Error(`keep of ["start","Atelier"] in ${dir} was refused: ${JSON.stringify(kept)}`);
  return dir;
}

/** The words of a field of a thing, `address` being the words of its address. @param {any} thing @param {string} field @param {string | null} line @param {(s: string) => string[]} cutWords */
function fieldWords(thing, field, line, cutWords) {
  if (field === 'example') return thing.examples.find((/** @type {any} */ e) => e.line === line)?.words ?? [];
  if (field === 'address') return cutWords(thing.address);
  return thing.words[field] ?? [];
}

/**
 * The rows of an answer of `find` as objects, each `matched` entry named after Part 1
 * (I.5.2, the result): `{ word, how, text_word, field, line }` or legacy array form.
 * @param {any} result
 * @returns {{ address: string, matched: { word: string, how: string, textWord: string, field: string, line: string | null }[] }[]}
 */
export function rowsOf(result) {
  return result.rows.map((/** @type {any} */ r) => {
    const address = Array.isArray(r) ? r[0] : r.address;
    const rawMatched = Array.isArray(r) ? r[5] : r.matched;
    const matched = rawMatched.map((/** @type {any} */ m) => (Array.isArray(m)
      ? { word: m[0], how: m[1], textWord: m[2], field: m[3], line: m[4] }
      : { word: m.word, how: m.how, textWord: m.text_word ?? m.textWord, field: m.field, line: m.line }));
    return { address, matched };
  });
}

/**
 * The `~` entries of an answer whose text word does not stand in the field they name: none, for an honest finder.
 * @param {any} state @param {any} answer the answer of opFind @param {(s: string) => string[]} cutWords
 * @returns {string[]}
 */
export function dishonestEntries(state, answer, cutWords) {
  const byAddress = new Map(thingsOf(state).map((t) => [t.address, t]));
  /** @type {string[]} */
  const out = [];
  for (const { address, matched } of rowsOf(answer.result)) {
    const thing = byAddress.get(address);
    for (const e of matched) {
      if (e.how !== '~') continue;
      if (!thing || !fieldWords(thing, e.field, e.line, cutWords).includes(e.textWord)) out.push(`${address}: ${e.word} ~ ${e.textWord} (${e.field})`);
    }
  }
  return out;
}

/**
 * The answer of a finder on each scene, and what fails: the rows a scene gives, and for the fresh folder the check of
 * RT16 as rewritten (no row whose entry reaches a field other than one holding its word, so none through the fixed
 * head text; the three words under `met_nothing`).
 * @param {string} finder @param {(s: string) => string[]} cutWords @param {{ fresh?: string }} [made] a fresh folder
 *   already made, to play several finders on one
 * @returns {{ scene: string, rows: string[], rt16: string[] }[]}
 */
export function playScenes(finder, cutWords, made = {}) {
  const fresh = made.fresh ?? freshFolder();
  const states = { hut: stateOf(HUT), fresh: stateOf(fresh) };
  return SCENES.map((s) => {
    const state = states[/** @type {'hut' | 'fresh'} */ (s.folder)];
    const answer = opFind(state, { words: s.words, limit: 100000 }, CATALOG, { finder });
    const { result } = answer;
    /** @type {string[]} */
    const rt16 = [];
    if (s.folder === 'fresh') {
      // The head text is no field of any thing (Part 1, I.5.2): an entry true in the field it names never reached it.
      rt16.push(...dishonestEntries(state, answer, cutWords).map((e) => `an entry reaches no field that holds its word: ${e}`));
      if (JSON.stringify(result.met_nothing) !== JSON.stringify(FRESH_WORDS)) rt16.push(`met_nothing is ${JSON.stringify(result.met_nothing)}, not ${JSON.stringify(FRESH_WORDS)}`);
    }
    return { scene: s.id, rows: rowsOf(result).map((r) => r.address), rt16 };
  });
}
