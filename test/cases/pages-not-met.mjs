#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["pages","cli"],"mechanism":["generated-navigation-maps","preview-then-write-edits"]},"title":{"en":"Pages of a folder met for the first time (`test/cases/pages-not-met.mjs`): `change --pages` is refused while an agreed face is not met here, and the next call is `change`.","fr":"Pages d'un dossier rencontré pour la première fois (`test/cases/pages-not-met.mjs`): `change --pages` est refusé tant qu'une face convenue n'est pas rencontrée ici, et l'appel suivant est `change`."}}
// `change --pages` in a folder met for the first time (Part 1, I.3.4 case 4, and I.8): an agreed path whose bytes on
// the disk are not K's is out of E, so E holds no face there and pages computed from E would remove every page K
// holds. The print of `change --pages` alone is refused, with a cause that names that path and a `next:` call of
// `base change`; `change` with no argument, and a `change` of another file, answer as before.
//
//   node test/cases/pages-not-met.mjs

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO_ROOT, createSuite, git, requireCommands, runBase, useHermeticGit } from '../lib/harness.mjs';

useHermeticGit();
requireCommands([{ cmd: 'git', why: 'the folder is met for the first time under the git binding' }]);
const { test, finish } = createSuite({ summary: 'PAGES NOT MET', source: new URL(import.meta.url), declares: /^await test\(/gm });

/** The mountain hut under git, committed by hand, then its root face edited by hand: a first meeting for this user. */
function hutMetFirst() {
  const dir = join(mkdtempSync(join(tmpdir(), 'base-pages-not-met-')), 'hut');
  cpSync(join(REPO_ROOT, 'examples', 'mountain-hut'), dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'hut');
  const face = join(dir, 'AGENTS.md');
  const text = readFileSync(face, 'utf8');
  assert.ok(text.includes('Log it on the evening sheet'), 'examples/mountain-hut/AGENTS.md no longer holds the sentence this case edits');
  writeFileSync(face, text.replace('Log it on the evening sheet', 'Log it on the evening sheet and on the kitchen board'));
  return dir;
}

const json = (/** @type {string} */ dir, /** @type {string[]} */ args) => JSON.parse(runBase(['-C', dir, '--json', ...args]).stdout);

await test('change with no argument refreshes the three index pages of a folder met for the first time', () => {
  const none = json(hutMetFirst(), ['change']);
  assert.deepEqual(none.result.pages.refresh, ['INDEX.md', 'kitchen/INDEX.md', 'reception/INDEX.md']);
});

await test('change --pages is refused while an agreed face is not met here: the cause names it, the next call is change', () => {
  const pages = json(hutMetFirst(), ['change', '--pages']);
  assert.deepEqual([pages.refusal?.code, pages.refusal?.cause], ['R05', 'not met here'], `the print of --pages would remove the pages: ${JSON.stringify(pages.result?.pages)}`);
  assert.equal(pages.refusal.argument, 'AGENTS.md');
  assert.deepEqual(pages.next.map((/** @type {any} */ n) => [n.id, n.call]), [['change-stopped', ['change']]]);
});

await test('a change of another file in that folder is printed as before', () => {
  const dir = hutMetFirst();
  writeFileSync(join(dir, 'replacement.md'), 'A note.\n');
  const other = json(dir, ['change', '--put', 'notes.md=replacement.md']);
  assert.equal(other.refusal, null, JSON.stringify(other.refusal));
  assert.ok(other.result.witness, 'a print of another file carries its witness');
});

finish();
