// The structural lines of the facts (3.7 of the draft: `part`, `object`, `field`, `meta`, `name`, `section`, `row`,
// `example`, `ref`, `edge`, `free`): one function per relation, each written for the things that are not out. An out
// unit gives its `out` line and its file keeps its `file` line, and nothing else.

import { metaValue } from './fields.mjs';
import { trimBoth } from './trim.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Ref} Ref
 * @typedef {import('./model.mjs').Field} Field
 * @typedef {(...members: Array<string | number | null>) => void} Put
 */

/** One line of the facts: a JSON array of strings, numbers and nulls. @param {Array<string | number | null>} members */
export const fact = (members) => JSON.stringify(members);

/**
 * The `field`, `meta` and `name` lines of a field block. The tokens that are references (`Adopts`, `Mounts`,
 * `Applies to`, `Replaces`) give `ref` and `edge` lines in their place.
 * @param {Put} put @param {string} address @param {Field[]} fields
 */
export function fieldLines(put, address, fields) {
  for (const field of fields) {
    const line = field.index + 1;
    const { token, value } = field;
    if (field.repeated || field.refused) continue;
    if (token === 'Meta') {
      const meta = /** @type {{ key: string, value: string }} */ (metaValue(value));
      put('meta', address, meta.key, meta.value, line);
    } else if (token === 'Table' || token === 'Ranges' || token === 'Decides') {
      put('field', address, token, value.split(',').map((v) => trimBoth(v, ' \t')).join(', '), line);
    } else if (token === 'Record') {
      put('field', address, token, value.slice(value.indexOf(' ') + 1), line);
    } else if (token === 'Names') {
      put('field', address, token, value, line);
      put('name', address, value);
    } else if (!['Adopts', 'Mounts', 'Applies to', 'Replaces'].includes(token)) {
      put('field', address, token === 'May be replaced.' ? 'May be replaced' : token, value, line);
    }
  }
}

/**
 * The `row` lines of a table or of the examples table of a tool.
 * @param {Put} put @param {string} address @param {import('./table.mjs').Table} table
 */
export function rowLines(put, address, table) {
  put('row', address, table.header.line, 'header', ...table.header.cells);
  for (const row of table.rows) put('row', address, row.line, 'row', ...row.cells);
}

/**
 * The column of a position in a line, counted in characters from 1.
 * @param {string} line @param {number} units
 */
const columnOf = (line, units) => (/[\ud800-\udfff]/.test(line) ? Array.from(line.slice(0, units)).length : units);

/**
 * The `ref` line of a reference and its `edge` line; a dark one carries its cause, its code and its place.
 * @param {Put} put @param {Ref} ref @param {Set<string>} edges the edges already written
 */
export function refLines(put, ref, edges) {
  const line = /** @type {string[]} */ (ref.file.lines)[ref.index];
  const to = ref.target ? ref.target.address : ref.address;
  const cause = ref.cause ? [ref.cause.code, ref.cause.place] : [];
  put('ref', ref.file.path, ref.index + 1, columnOf(line, ref.from) + 1, columnOf(line, ref.to), ref.use, to, ...cause);
  const from = ref.source.address;
  const key = JSON.stringify([from, ref.label, to, ...cause]);
  if (edges.has(key)) return;
  edges.add(key);
  put('edge', from, ref.label, to, ...cause);
}

/**
 * The lines of a thing that is not out: its `object` line and its fields.
 * @param {Put} put @param {Thing} thing @param {string} kind the kind on the `object` line
 */
export function objectLines(put, thing, kind) {
  const part = /** @type {Part} */ (thing.part);
  put('object', thing.address, kind, part.address, thing.file.path, thing.first, thing.last, thing.description, thing.digest);
  fieldLines(put, thing.address, thing.fields);
  for (const meta of thing.metas) put('meta', thing.address, meta.key, meta.value, meta.line);
}
