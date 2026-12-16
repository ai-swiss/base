#!/usr/bin/env node
// The French help, data/help.fr.txt, is the twin of data/help.en.txt, as a table of messages is the twin of the
// English one (7.4):
//
//   - its first line is `# source <sha256 of help.en.txt> help.en.txt`: the English help it was written for, so that
//     an English line changed without its French one fails here, by name;
//   - after that line it has as many lines as the English help;
//   - every line of the usage and of the list of operations and commands (a line that starts with `Usage:` or with
//     spaces) is the English line, byte for byte: the calls are the same words in every language;
//   - every line below the list that starts with the name of an operation or a command and a space starts with the
//     same name in French, so that `base help <name>` finds its note in both.
//
//   node scripts/check-help-twin.mjs      exits 1 and names each problem, with its line
//
// scripts/extract-data.mjs --check runs the same function, so the standing gate holds it.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { helpBody } from '../src/core/data.mjs';
import { isStartedScript } from './lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EN = 'data/help.en.txt';
const SOURCE = /^# source (sha256:[0-9a-f]{64}) help\.en\.txt$/;

/** Check one translated help twin against `data/help.en.txt`. @param {string} root @param {string} rel @param {string[]} en @param {string} digest @param {number} listEnd @param {Set<string>} names */
function checkOneTwin(root, rel, en, digest, listEnd, names) {
  if (!existsSync(join(root, rel))) return [`${rel}: missing, twin of ${EN}: write it, its first line "# source <sha256 of ${EN}> help.en.txt"`];
  const text = readFileSync(join(root, rel), 'utf8');
  const first = SOURCE.exec(text.slice(0, text.indexOf('\n')));
  if (!first) return [`${rel}: its first line is not "# source <sha256 of ${EN}> help.en.txt"`];
  const problems = [];
  if (first[1] !== digest) problems.push(`${rel}: was written for another ${EN} (${first[1]}, the file is ${digest}): review the lines whose English changed, then make its first line "# source ${digest} help.en.txt"`);
  const lines = helpBody(text).split('\n');
  if (lines.length !== en.length) return [...problems, `${rel}: ${lines.length} lines after its source line, ${EN} has ${en.length}: one translated line per English line`];
  en.forEach((l, i) => {
    if ((l.startsWith('Usage:') || l.startsWith(' ')) && lines[i] !== l) problems.push(`${rel}: line ${i + 2} is not line ${i + 1} of ${EN}, which a call spells the same in every language`);
    const word = l.split(' ')[0];
    if (i > listEnd && names.has(word) && !lines[i].startsWith(`${word} `)) problems.push(`${rel}: line ${i + 2} does not start with ${word}, as line ${i + 1} of ${EN} does: base help ${word} reads its note there`);
  });
  return problems;
}

/**
 * The problems of every translated help twin (`data/help.<lang>.txt`, always including `fr`), each `<file>: <what>`.
 * @param {string} [root]
 * @returns {string[]}
 */
export function helpTwinProblems(root = ROOT) {
  const enText = readFileSync(join(root, EN));
  const digest = `sha256:${createHash('sha256').update(enText).digest('hex')}`;
  const en = enText.toString('utf8').split('\n');
  const listEnd = en.reduce((last, l, i) => (l.startsWith(' ') ? i : last), -1);
  const names = new Set(en.slice(0, listEnd + 1).filter((l) => /^ {2}\S/.test(l)).map((l) => l.trim().split(' ')[0]));
  const found = existsSync(join(root, 'data'))
    ? readdirSync(join(root, 'data')).filter((f) => /^help\.[a-z]{2,3}\.txt$/.test(f) && f !== 'help.en.txt').map((f) => `data/${f}`)
    : [];
  const twins = [...new Set(['data/help.fr.txt', ...found])].sort();
  return twins.flatMap((rel) => checkOneTwin(root, rel, en, digest, listEnd, names));
}

if (isStartedScript(import.meta.url)) {
  const problems = helpTwinProblems();
  for (const p of problems) console.error(p);
  if (problems.length > 0) {
    console.error(`check-help-twin: ${problems.length} problem(s).`);
    process.exit(1);
  }
  console.log(`check-help-twin: all translated help twins match ${EN}.`);
}
