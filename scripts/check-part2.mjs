#!/usr/bin/env node
// Part 2 of specs/program.md describes the reference program as it is:
//
//   - every key of the table of messages that Part 2 cites (`the message \`hint call\``, `the messages \`a\` and
//     \`b\``) is a key of data/messages-en.tsv, the register of the keys;
//   - Annex C.1 lists every data file the program carries (DATA_NAMES of src/core/data.mjs, what `base data`
//     lists) and no other;
//   - Part 2 calls no operation that the program withdrew (a row of suite-interface/operations.tsv with a release
//     under `withdrawn-in`, or a name purged before the first edition): `base apply -` teaches a call that is refused.
//     A sentence that says an operation is gone names it without `base` before it;
//   - Part 2 cites no refusal cause purged before the first edition (rules/purged-names.tsv), in a sentence
//     (R05 `leaves invalid`) or as a row of a table (`| R05 | 2 | \`leaves invalid\` |`): that cause was never
//     published, so a text that names it describes a refusal the program cannot give.
//
// The keys of Studio (`S.`) are held by the Studio units (test/test-studio-units.mjs), which read the same text.
//
//   node scripts/check-part2.mjs      exits 1 and names each problem, with its line
//
// scripts/extract-data.mjs --check runs the same function, so the standing gate holds it.

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DATA_NAMES } from '../src/core/data.mjs';
import { isStartedScript } from './lib/entry.mjs';
import { PART2_MARKER } from './program-parts.mjs';
import { purgedNames } from './register-rules.mjs';
import { withdrawnOperationCalls, withdrawnOperations } from './withdrawn-options.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROGRAM = 'specs/program.md';

// A key of the table of messages of the program: a code of the format or of a refusal, or a word of a family
// (`hint`, `next`, `state`) and the words after it.
const CODE_KEY = /^[EN]\d{3}$/;
const REFUSAL_KEY = /^R\d\d(?: [a-z][a-z ]*)?$/;
const FAMILY_KEY = /^(?:hint|next|state)(?: [a-z0-9-]+)+$/;
/** @param {string} key */
const isCliKey = (key) => CODE_KEY.test(key) || REFUSAL_KEY.test(key) || FAMILY_KEY.test(key);
// A citation of messages: `message` or `messages`, then one or more keys in code font joined by commas and `and`.
const CITATION = /\bmessages? ((?:`[^`]+`(?:, | and | or )?)+)/g;
// A cause cited with its code: in a sentence, `R05 \`new fault\``; in a row of a table of refusals, its first and
// third cells, `| R05 | 2 | \`new fault\` |`.
const CAUSE_CITED = /\b(R\d\d) `([^`]+)`|^\| (R\d\d) \| [^|]* \| `([^`]+)` \|/g;

/**
 * Each citation of a purged cause in Part 2, as `{ line, cause }` (line counted from the start of `lines`).
 * @param {string[]} lines @param {Set<string>} purged the purged causes, as `<code> <name>`
 */
function purgedCauseCitations(lines, purged) {
  return lines.flatMap((line, i) => [...line.matchAll(CAUSE_CITED)]
    .map((m) => `${m[1] ?? m[3]} ${m[2] ?? m[4]}`)
    .filter((cause) => purged.has(cause))
    .map((cause) => ({ line: i, cause })));
}

/**
 * The problems of Part 2, each `<file>: <what>`.
 * @param {string} programText the whole program text
 * @param {string} [root]
 * @returns {string[]}
 */
export function part2Problems(programText, root = ROOT) {
  const at = programText.indexOf(PART2_MARKER);
  if (at === -1) return [`${PROGRAM}: no Part 2 marker, so ${'node scripts/check-part2.mjs'} cannot read Part 2`];
  const first = programText.slice(0, at).split('\n').length;
  const lines = programText.slice(at).split('\n');
  const keys = new Set(readFileSync(join(root, 'data', 'messages-en.tsv'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.slice(0, l.indexOf('\t'))));
  const problems = [];
  lines.forEach((line, i) => {
    for (const m of line.matchAll(CITATION)) {
      for (const [, key] of m[1].matchAll(/`([^`]+)`/g)) {
        if (isCliKey(key) && !keys.has(key)) problems.push(`${PROGRAM}: line ${first + i} cites the message ${key}, which data/messages-en.tsv does not hold: add the row, or cite the message the program prints`);
      }
    }
  });
  const c1 = lines.slice(lines.indexOf('### C.1 The list'));
  const listed = c1.slice(0, c1.findIndex((l, i) => i > 0 && l.startsWith('### '))).flatMap((l) => /^\| `([^`]+)` \|/.exec(l)?.slice(1, 2) ?? []);
  if (!lines.includes('### C.1 The list')) problems.push(`${PROGRAM}: no section ### C.1 The list in Part 2`);
  for (const name of DATA_NAMES.filter((n) => !listed.includes(n))) problems.push(`${PROGRAM}: Annex C.1 has no row for ${name}, a data file the program carries (src/core/data.mjs, DATA_NAMES): add its row, in the order of the bytes of the names`);
  for (const name of listed.filter((n) => !DATA_NAMES.includes(n))) problems.push(`${PROGRAM}: Annex C.1 lists ${name}, which the program does not carry (src/core/data.mjs, DATA_NAMES)`);
  for (const c of withdrawnOperationCalls(lines.join('\n'), withdrawnOperations(root))) {
    problems.push(`${PROGRAM}: line ${first + c.line - 1} calls base ${c.operation}, an operation the program withdrew: describe the calls of today (change, keep, change --from), or name it without base where the text says it is gone`);
  }
  const purged = new Set(purgedNames(root).filter((r) => r.register === 'refusals.tsv').map((r) => r.name));
  for (const c of purgedCauseCitations(lines, purged)) {
    problems.push(`${PROGRAM}: line ${first + c.line} cites ${c.cause}, a cause purged before the first edition (rules/purged-names.tsv): cite the cause the program gives today, or remove the sentence`);
  }
  return problems;
}

if (isStartedScript(import.meta.url)) {
  const problems = part2Problems(readFileSync(join(ROOT, PROGRAM), 'utf8'));
  for (const p of problems) console.error(p);
  if (problems.length > 0) {
    console.error(`check-part2: ${problems.length} problem(s) in Part 2 of ${PROGRAM}.`);
    process.exit(1);
  }
  console.log('check-part2: every message Part 2 cites is a key of data/messages-en.tsv, Part 2 calls no withdrawn operation, and it cites no purged cause.');
}
