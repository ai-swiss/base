#!/usr/bin/env node
// The register of findings stated twice, held to one statement: the table of 3.8 of the format text and
// `suite/codes.tsv`, row by row (the code, its stage, its unit, the form of its place, whether it has an argument, its
// causes), with the count of codes in force and the list of withdrawn codes that 3.8 writes in words; a withdrawn
// code has its row in `codes.tsv` and none in the table. The place of
// the table is prose; its form is read by the four rules of `placeForm`, and a cell that none of them reads fails by
// its code, so a new wording is never compared by a guess.
//
//   node scripts/check-register.mjs [<format.md> <codes.tsv>]     defaults: specs/format.md, suite/codes.tsv
//
// Exit 0 with one line, exit 1 with one line per difference, exit 2 when a file cannot be read or has no register.

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStartedScript } from './lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HEADER = '| Code | Stage | Unit | Place | Argument | Causes | Cause |';
const COLUMNS = ['code', 'stage', 'unit', 'place', 'argument', 'causes', 'since', 'withdrawn-in'];

/**
 * The form of a place as the column `place` of `codes.tsv` writes it, from the prose of the table of 3.8: a cell that
 * names both a path and a line is either, by place; an address is `address`; a path or a file name is `path`; a line
 * is `path:line`. Null for a cell that none of these reads.
 * @param {string} cell
 * @returns {string | null}
 */
export function placeForm(cell) {
  if (/\bpath\b/.test(cell) && /\bline\b/.test(cell)) return 'path, path:line';
  if (/\baddress\b/.test(cell)) return 'address';
  if (/^path\b/.test(cell) || /^`[^`]+\.md`$/.test(cell)) return 'path';
  if (/\bline\b/.test(cell)) return 'path:line';
  return null;
}

/**
 * The rows of the table of 3.8, by code, each as the cells of `codes.tsv` would write it (place as the prose).
 * @param {string} text the format text
 * @param {string} file for the messages
 */
function tableRows(text, file) {
  const at = text.indexOf(HEADER, text.indexOf('\n### 3.8 '));
  if (at < 0) throw new Error(`${file}: no table "${HEADER}" in 3.8`);
  const lines = text.slice(at).split('\n').slice(2);
  const rows = [];
  for (const line of lines) {
    if (!line.startsWith('| ')) break;
    const cells = line.split(' | ').map((c) => c.replace(/^\| ?| ?\|$/g, '').trim());
    if (cells.length !== 7) throw new Error(`${file}: the row "${line.slice(0, 40)}" of the register of 3.8 has ${cells.length} cells for 7`);
    const [code, stage, unit, place, argument, causes] = cells;
    rows.push({ code, stage, unit: unit.replace(/`/g, ''), place, argument, causes: causes.replace(/`/g, '') });
  }
  return rows;
}

/**
 * Every difference between the table of 3.8 and `codes.tsv`, one sentence each.
 * @param {string} text the format text
 * @param {string} tsv the register
 * @param {{ text: string, tsv: string }} files their names, for the messages
 * @returns {string[]}
 */
export function differences(text, tsv, files) {
  const lines = tsv.split('\n').filter((l) => l !== '');
  if (!lines[0]?.startsWith('#') || lines[1] !== COLUMNS.join('\t')) throw new Error(`${files.tsv}: the columns are not ${COLUMNS.join(', ')}`);
  const register = new Map(lines.slice(2).map((l) => {
    const c = l.split('\t');
    return [c[0], Object.fromEntries(COLUMNS.map((name, i) => [name, c[i] ?? '']))];
  }));
  const table = tableRows(text, files.text);
  const out = [];
  const inTable = new Set(table.map((r) => r.code));
  for (const [code, r] of register) if (r['withdrawn-in'] === '' && !inTable.has(code)) out.push(`${code}: a row in force of ${files.tsv} that the table of 3.8 lacks`);
  for (const row of table) {
    const r = register.get(row.code);
    if (r) out.push(...rowDifferences(row, r, files.tsv));
    else out.push(`${row.code}: a row of the table of 3.8 that ${files.tsv} lacks`);
  }
  out.push(...sentenceDifferences(text, register, files.tsv));
  return out;
}

/**
 * The differences of one row of the table of 3.8 from its row of the register.
 * @param {{ code: string, stage: string, unit: string, place: string, argument: string, causes: string }} row
 * @param {Record<string, string>} r @param {string} tsv
 * @returns {string[]}
 */
function rowDifferences(row, r, tsv) {
  const out = [];
  const form = placeForm(row.place);
  if (r.stage !== row.stage) out.push(`${row.code}: stage ${row.stage} in 3.8, ${r.stage} in ${tsv}`);
  if (r.unit !== row.unit) out.push(`${row.code}: unit ${row.unit} in 3.8, ${r.unit} in ${tsv}`);
  if (form === null) out.push(`${row.code}: the place "${row.place}" of 3.8 names no path, line or address; write it with one of those words`);
  else if (r['withdrawn-in'] === '' && form !== r.place) out.push(`${row.code}: place "${row.place}" in 3.8 (${form}), ${r.place} in ${tsv}`);
  if ((row.argument === '') !== (r.argument === 'none')) out.push(`${row.code}: argument "${row.argument}" in 3.8, ${r.argument} in ${tsv}`);
  if (row.causes !== r.causes) out.push(`${row.code}: causes "${row.causes}" in 3.8, "${r.causes}" in ${tsv}`);
  return out;
}

/**
 * The count of codes in force and the list of withdrawn codes that 3.8 writes in words, against the register.
 * @param {string} text @param {Map<string, Record<string, string>>} register @param {string} tsv
 * @returns {string[]}
 */
function sentenceDifferences(text, register, tsv) {
  const out = [];
  const live = [...register.values()].filter((r) => r['withdrawn-in'] === '');
  const errors = live.filter((r) => r.code.startsWith('E')).length;
  const count = `There are ${live.length} codes: ${errors} errors and ${live.length - errors} notices.`;
  if (!text.includes(count)) out.push(`3.8 does not say "${count}", which ${tsv} counts`);
  const withdrawn = [...register.values()].filter((r) => r['withdrawn-in'] !== '').map((r) => r.code);
  const said = /\*\*Withdrawn codes\.\*\* ([^:]*?) are withdrawn/.exec(text)?.[1].match(/[EN]\d{3}/g) ?? [];
  if (said.join(' ') !== withdrawn.join(' ')) out.push(`3.8 names the withdrawn codes ${said.join(', ')}; ${tsv} withdraws ${withdrawn.join(', ')}`);
  return out;
}

function main() {
  const [textPath = join(ROOT, 'specs', 'format.md'), tsvPath = join(ROOT, 'suite', 'codes.tsv')] = process.argv.slice(2);
  let found;
  try {
    found = differences(readFileSync(textPath, 'utf8'), readFileSync(tsvPath, 'utf8'), { text: textPath, tsv: tsvPath });
  } catch (error) {
    console.error(`scripts/check-register.mjs: ${/** @type {Error} */ (error).message}`);
    process.exit(2);
  }
  for (const line of found) console.error(line);
  if (found.length > 0) {
    console.error(`scripts/check-register.mjs: ${found.length} difference(s) between 3.8 of ${textPath} and ${tsvPath}; correct the one that is wrong`);
    process.exit(1);
  }
  console.log(`register: the table of 3.8 and ${tsvPath} agree, row by row`);
}

if (isStartedScript(import.meta.url)) main();
