#!/usr/bin/env node
// The parity of the finders of the bm25f-3gram-1 family with their second build in Python (test/bench/bm25f_3gram_1.py):
// the same words in every field, and for each request the same request words, rows in the same whole order with the
// same entries, the same met_nothing and the same near words. The Python side gets raw text only and cuts it itself.
//
//   node test/bench/parity-find.mjs                     the folder written without spaces (test/fixtures/nospace-cafe)
//   node test/bench/parity-find.mjs --benches <work>    and the tuning half of both benches, converted into <work>
//
// The folder without spaces shows parity, not the quality of a ranking: no bench of such a script exists.
// Exit 0 when every answer agrees, 1 with each difference, 2 when Python 3 cannot be started.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isStartedScript } from '../../scripts/lib/entry.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { BM25F_3GRAM_FINDERS } from '../../src/ops/find/bm25f-3gram-1.mjs';
import { finderNamed } from '../../src/ops/find/finders.mjs';
import { requestWords } from '../../src/ops/find/request.mjs';
import { thingsOf } from '../../src/ops/find/things.mjs';
import { pythonCommand } from '../lib/harness.mjs';
import { BENCHES, requestsOf, splitRule } from './benches.mjs';
import { folderOf } from './replay-find.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TWIN = join(REPO, 'test', 'bench', 'bm25f_3gram_1.py');
const NOSPACE = join(REPO, 'test', 'fixtures', 'nospace-cafe');
const RERUN = 'node test/bench/parity-find.mjs';

/** @typedef {{ name: string, dir: string, queries: string[] }} Folder */

/** The folder written without spaces and its 35 requests. @returns {Folder} */
export function nospaceFolder() {
  const queries = readFileSync(join(NOSPACE, 'requests.txt'), 'utf8').split('\n').filter(Boolean);
  return { name: 'nospace-cafe', dir: join(NOSPACE, 'folder'), queries };
}

/** The tuning half of each bench, its folder converted into `work`. @param {string} work @returns {Folder[]} */
function benchFolders(work) {
  const split = splitRule();
  return [...BENCHES].map(([name, bench]) => {
    const ready = join(work, `${name}-folder`);
    const dir = existsSync(join(ready, 'AGENTS.md')) ? ready : folderOf(name, work);
    const tuning = requestsOf(name).filter((r) => split.get(r.id) === 'tuning');
    const queries = bench.kinds.flatMap((kind) => tuning.map((r) => /** @type {string} */ (kind === 'query' ? r.query : r.request)));
    return { name, dir, queries };
  });
}

/**
 * Every difference between the two builds on the folders, for every finder of the family; an empty list when they
 * agree. Throws when Python 3 cannot be started or the twin fails, with the command to run.
 * @param {Folder[]} folders @returns {{ answers: number, differences: string[] }}
 */
export function parity(folders) {
  const python = pythonCommand();
  if (python === null) throw Object.assign(new Error(`no Python 3 to run ${TWIN}: install Python 3.9 or later, then run ${RERUN}`), { code: 'NO_PYTHON' });
  const finders = Object.entries(BM25F_3GRAM_FINDERS).map(([name, f]) => ({ name, options: f.options }));
  const payload = { finders, folders: /** @type {any[]} */ ([]) };
  const js = folders.map((f) => {
    const state = loadState('disk', /** @type {any} */ ({ standDir: f.dir, foundRoot: f.dir }));
    const things = thingsOf(state);
    payload.folders.push({
      name: f.name,
      queries: f.queries,
      things: things.map((t) => ({ address: t.address, titleTexts: t.texts.title, when: t.when, textLines: t.texts.text, examples: t.examples.map((e) => ({ line: e.line, text: e.text })) })),
    });
    const answers = finders.map(({ name }) => f.queries.map((q) => {
      const request = requestWords([q]);
      const r = finderNamed(name, state.facts)({ request, things, functionWords: new Set(), args: [q] });
      return { request: request.map((w) => w.label), rows: r.rows.map((x) => [x.thing.address, x.matched]), met_nothing: r.firstLine.met_nothing, ...('near_words' in r.firstLine ? { near_words: r.firstLine.near_words } : {}) };
    }));
    return { things, answers };
  });
  const py = spawnSync(python[0], [...python.slice(1), '-I', TWIN, join(REPO, 'data')], { input: JSON.stringify(payload), encoding: 'utf8', maxBuffer: 1 << 30 });
  if (py.status !== 0) throw new Error(`${python.join(' ')} -I ${TWIN} failed (exit ${py.status}): ${py.error?.message ?? ''}${py.stderr.slice(0, 2000)}. Run ${RERUN}`);
  const out = JSON.parse(py.stdout);
  /** @type {string[]} */
  const differences = [];
  let answers = 0;
  folders.forEach((f, i) => {
    js[i].things.forEach((t, k) => {
      const p = out[i].words[k];
      const mine = { address: t.address, title: t.words.title, when: t.words.when, text: t.words.text, examples: t.examples.map((e) => e.words) };
      if (JSON.stringify(mine) !== JSON.stringify(p)) differences.push(`${f.name}: the words of ${t.address} differ: ${JSON.stringify(mine).slice(0, 300)} / ${JSON.stringify(p).slice(0, 300)}`);
    });
    finders.forEach(({ name }, n) => {
      f.queries.forEach((q, k) => {
        answers++;
        const a = JSON.stringify(js[i].answers[n][k]);
        const b = JSON.stringify(out[i].finders[n].answers[k]);
        if (a !== b) differences.push(`${f.name}, ${name}, "${q}": JavaScript ${a.slice(0, 400)} / Python ${b.slice(0, 400)}`);
      });
    });
  });
  return { answers, differences };
}

function main() {
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--benches');
  if ((at < 0 && argv.length > 0) || (at >= 0 && !argv[at + 1])) {
    console.error(`usage: ${RERUN} [--benches <work dir>]`);
    return 2;
  }
  const folders = [nospaceFolder(), ...(at >= 0 ? benchFolders(argv[at + 1]) : [])];
  try {
    const { answers, differences } = parity(folders);
    for (const d of differences) console.error(d);
    const sizes = folders.map((f) => f.name + ': ' + f.queries.length + ' requests').join(', ');
    console.log(`${answers - differences.length} of ${answers} answers agree between the two builds (${sizes}; ${Object.keys(BM25F_3GRAM_FINDERS).length} finders)`);
    return differences.length === 0 ? 0 : 1;
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return /** @type {any} */ (err).code === 'NO_PYTHON' ? 2 : 1;
  }
}

if (isStartedScript(import.meta.url)) process.exitCode = main();
