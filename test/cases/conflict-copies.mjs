#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["files"],"mechanism":["sound-incremental-verification"]},"title":{"en":"Conflict copies product cases (`test/cases/conflict-copies.mjs`): provider suffix patterns live in `data/conflict-names.tsv` (product ring), never in `suite/`.","fr":"Cas produit des copies en conflit (`test/cases/conflict-copies.mjs`): les motifs des services vivent dans `data/conflict-names.tsv` (anneau produit), jamais dans `suite/`."}}
// The reference program's list of conflicted copies (format 3.1, A conflicted copy; `data/conflict-names.tsv`, a file
// of the product): a copy that a synchronising service makes beside a reserved file raises N420 with the reserved name,
// each pattern matches at the end of the stem only, a withdrawn row is no pattern, and the suite holds no list, so a
// reader of `suite/` alone raises no N420. Each case asserts codes, places and arguments, never a sentence.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_ROOT, createSuite } from '../lib/harness.mjs';
import { loadSuite, loadSuiteFrom, read } from '../../src/core/m/index.mjs';
import { parseConflictNames } from '../../src/core/m/names.mjs';
import { readState } from '../../src/core/m/program.mjs';

const { test, finish } = createSuite({ summary: 'CONFLICT COPIES', source: new URL(import.meta.url), declares: /^await test\(/gm });

const DESK = '# Desk\n\n## Rules\n\n### Greet\n\nGreet each guest.\n';
const NOTE = '# Note\n';
const BOOKING = '---\nname: booking\ndescription: Books a room.\n---\n# Booking\n\nTake the booking.\n';

/** The state of a folder `desk` (and `booking` for a skill) beside one more file at `path`. @param {string} path */
function state(path) {
  /** @type {Record<string, string>} */
  const files = { 'AGENTS.md': '# Hut\nBASE: 2.0.\n', 'desk/AGENTS.md': DESK, [path]: NOTE };
  if (path.startsWith('booking/')) files['booking/SKILL.md'] = BOOKING;
  return new Map(Object.entries(files).map(([p, t]) => [p, Buffer.from(t, 'utf8')]));
}

/** The N420 lines of the facts, as `[place, argument]`. @param {string} facts */
const n420 = (facts) => facts.split('\n').filter((l) => l.startsWith('["finding","N420"')).map((l) => JSON.parse(l).slice(2, 4));

/** @param {string} path */
const byProgram = (path) => n420(readState(state(path)).facts);

/** A copy of each service the list names, beside the reserved file it copies: path, reserved name. */
const COPIES = [
  ['desk/AGENTS (Anna\'s conflicted copy 2026-12-03).md', 'AGENTS.md'],
  ['booking/SKILL (conflicted copy).md', 'SKILL.md'],
  ['booking/SKILL.sync-conflict-20261203-101010-ABCDEF1.md', 'SKILL.md'],
  ['desk/AGENTS.sync-conflict-20261203-101010-Z9Y8X7W.md', 'AGENTS.md'],
  ['desk/examples_conflict-20261203-101010.md', 'examples.md'],
  ['desk/AGENTS_conflict-20261203-101010.md', 'AGENTS.md'],
  ['desk/INDEX (1).md', 'INDEX.md'],
  ['desk/AGENTS (12).md', 'AGENTS.md'],
  ['desk/AGENTS 2.md', 'AGENTS.md'],
  ['desk/examples 3.md', 'examples.md'],
  ['desk/AGENTS 12.md', 'AGENTS.md'],
  ['desk/AGENTS-MacBookPro.md', 'AGENTS.md'],
  ['desk/AGENTS-DESKTOP-7K2QF.md', 'AGENTS.md'],
];

/** Names that look like a conflicted copy and copy no reserved name. */
const NOT_COPIES = [
  'desk/notes (1).md',
  'desk/AGENTS (1).txt',
  'desk/agents (1).md',
  'desk/AGENTS.sync-conflict-2026.md',
  'desk/AGENTS(1).md',
  'desk/AGENTS 2026.md',
  'desk/AGENTS 1.md',
  'desk/AG (1)ENTS.md',
  'desk/AGENTS (1) draft.md',
];

await test('N420: a copy of each listed service names the reserved file it copies', () => {
  for (const [path, reserved] of COPIES) assert.deepEqual(byProgram(path), [[path, reserved]], path);
});

await test('no N420: a suffix that does not end the stem, a year, another extension or another case', () => {
  for (const path of NOT_COPIES) assert.deepEqual(byProgram(path), [], path);
});

await test('a withdrawn row of the list is no pattern, and a row without its edition is refused by name', () => {
  const text = readFileSync(join(REPO_ROOT, 'data', 'conflict-names.tsv'), 'utf8');
  const rows = text.split('\n');
  const icloud = rows.findIndex((r) => r.endsWith('\tiCloud Drive\t2.0\t'));
  assert.ok(icloud > 1, 'data/conflict-names.tsv has its iCloud Drive row in force');
  const withdrawn = rows.map((r, i) => (i === icloud ? `${r}2.0` : r)).join('\n');
  assert.equal(parseConflictNames(withdrawn).length, parseConflictNames(text).length - 1);
  const undated = rows.map((r, i) => (i === icloud ? r.replace('\t2.0\t', '\tunknown\t') : r)).join('\n');
  assert.throws(() => parseConflictNames(undated), /conflict-names\.tsv: line \d+ has since "unknown"/);
});

await test('the suite holds no list: a reader of suite/ alone raises no N420, and the suite has no file of patterns', () => {
  const suite = join(REPO_ROOT, 'suite');
  const facts = read({ files: state('desk/AGENTS (conflicted copy).md'), other: [], dots: [] }, loadSuite(suite)).facts;
  assert.deepEqual(n420(facts), []);
  assert.throws(() => readFileSync(join(suite, 'conflict-names.tsv')), /ENOENT/);
  const withList = loadSuiteFrom((name) => readFileSync(join(suite, name), 'utf8'), null, undefined, { conflicts: parseConflictNames(readFileSync(join(REPO_ROOT, 'data', 'conflict-names.tsv'), 'utf8')) });
  assert.deepEqual(n420(read({ files: state('desk/AGENTS (conflicted copy).md'), other: [], dots: [] }, withList).facts), [['desk/AGENTS (conflicted copy).md', 'AGENTS.md']]);
});

finish();
