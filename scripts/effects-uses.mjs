#!/usr/bin/env node
// The uses of each row of `suite/effects.tsv` (format 3.4, The level of a tool): the vectors of `suite/` whose facts
// hold an `Effect` field line that reads to the row, and the modules of `src/` that name its written form. A row that
// no vector and no module uses holds a written form nobody writes and no test holds: it fails the check, by name.
//
//   node scripts/effects-uses.mjs                          one line per row: its written form, vectors, modules
//   node scripts/effects-uses.mjs --check                  the same, and exit 1 when a row has no use
//   node scripts/effects-uses.mjs --table <effects.tsv>    another table, read against the same vectors and modules

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { UNKNOWN, effectOf, parseEffects, rowKey } from '../src/core/m/effect.mjs';
import { LEVEL_RANK } from '../src/ops/delta.mjs';
import { isStartedScript } from './lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'usage: node scripts/effects-uses.mjs [--check] [--table <effects.tsv>]';

/** Every `.mjs` file below a folder. @param {string} dir @returns {string[]} */
function modules(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return modules(path);
    return e.name.endsWith('.mjs') ? [path] : [];
  });
}

/**
 * The rows of the table that the `Effect` field lines of a facts text read to.
 * @param {string} facts @param {import('../src/core/m/effect.mjs').Effects} effects
 * @returns {string[]}
 */
function rowsRead(facts, effects) {
  return facts.split('\n').filter((l) => l.startsWith('["field"')).map((l) => JSON.parse(l)).filter((f) => f[2] === 'Effect').flatMap((f) => {
    const e = effectOf(String(f[3]).trim(), effects);
    return e ? [rowKey(e.written === '' ? '-' : /** @type {string} */ (e.written))] : [];
  });
}

/**
 * The uses of each row of a table: the ids of the vectors that read to it, and the modules that name its form.
 * @param {string} tableText
 * @param {string} vectorsText the lines of vectors.jsonl
 * @param {Array<{ path: string, text: string }>} sources
 * @returns {Map<string, { vectors: string[], modules: string[] }>}
 */
function usesOf(tableText, vectorsText, sources) {
  const effects = parseEffects(tableText);
  const uses = new Map([...effects.keys()].map((k) => [k, { vectors: /** @type {string[]} */ ([]), modules: /** @type {string[]} */ ([]) }]));
  for (const v of vectorsText.split('\n').filter(Boolean).map((line) => JSON.parse(line))) {
    for (const key of new Set(rowsRead(String(v.facts), effects))) uses.get(key)?.vectors.push(v.id);
  }
  for (const [form, row] of uses) row.modules.push(...sources.filter((s) => form !== '-' && s.text.includes(`'${form}'`)).map((s) => s.path));
  return uses;
}

/** Levels declared in `effects.tsv` (plus `unknown`) that lack a numeric entry in `rankTable`. @param {string} tableText @param {Record<string, number>} [rankTable] */
export function unrankedLevels(tableText, rankTable = LEVEL_RANK) {
  const levels = new Set([UNKNOWN.level]);
  for (const row of parseEffects(tableText).values()) levels.add(row.level);
  return [...levels].filter((lvl) => typeof rankTable[lvl] !== 'number').sort();
}

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const at = args.indexOf('--table');
  const rest = args.filter((a, i) => a !== '--check' && i !== at && i !== at + 1);
  if (rest.length > 0 || (at >= 0 && !args[at + 1])) { console.error(USAGE); process.exit(2); }
  const table = at >= 0 ? resolve(args[at + 1]) : join(ROOT, 'suite', 'effects.tsv');
  const tableText = readFileSync(table, 'utf8');
  const vectors = gunzipSync(readFileSync(join(ROOT, 'suite', 'vectors.jsonl.gz'))).toString('utf8');
  const sources = modules(join(ROOT, 'src')).map((p) => ({ path: relative(ROOT, p), text: readFileSync(p, 'utf8') }));
  const uses = usesOf(tableText, vectors, sources);
  const unused = [];
  for (const [form, row] of uses) {
    console.log(`${form}\t${row.vectors.length} vectors\t${row.modules.length > 0 ? row.modules.join(', ') : '-'}`);
    if (row.vectors.length === 0 && row.modules.length === 0) unused.push(form);
  }
  const missingRanks = unrankedLevels(tableText);
  if (check && missingRanks.length > 0) {
    console.error(`scripts/effects-uses.mjs: ${missingRanks.length} level(s) of ${relative(ROOT, table)} have no rank in LEVEL_RANK (src/ops/delta.mjs): ${missingRanks.join(', ')}`);
    process.exit(1);
  }
  if (check && unused.length > 0) {
    console.error(`scripts/effects-uses.mjs: ${unused.length} row(s) of ${relative(ROOT, table)} that no vector and no module uses: ${unused.join(', ')}; remove each, or add the vector that holds it`);
    process.exit(1);
  }
}

if (isStartedScript(import.meta.url)) main();
