// Declared effects (3.5 of the design): the value of an `Effect:` line read into a capability, a level and marks by
// the table `effects.tsv`; the order of the six levels; the keys a harness reads as a permission (`harness-keys.tsv`);
// and the digest of a tool, d(t). The two tables are data of the suite: a table that breaks its shape is refused
// with its name, so a damaged table never reads as an empty one.

import { createHash } from 'node:crypto';
import { cmpBytes } from '../order.mjs';
import { columnOf, inForce, readTsv } from './tsv.mjs';

/** @typedef {'none' | 'read' | 'local' | 'external' | 'attest' | 'unknown'} Level */
/** @typedef {{ level: Level, marks: string[] }} Written */
/** @typedef {Map<string, Written>} Effects the written parenthetical (`-` for none) to what it gives */
/**
 * @typedef {object} Effect
 * @property {string} capability the dotted name before the parenthetical; empty when none is written
 * @property {Level} level
 * @property {string[]} marks `idempotent` and `reversible`, in written order
 * @property {string | null} written the parenthetical as written, empty when there is none, null when there is no
 *   `Effect:` line
 */
/** @typedef {{ key: string, harness: string, since: string, withdrawnIn: string, inForce: boolean }} HarnessKey */

const EFFECTS = 'effects.tsv';
const HARNESS_KEYS = 'harness-keys.tsv';
const WRITTEN_LEVELS = new Set(['none', 'read', 'local', 'external', 'attest']);
const MARKS = new Set(['idempotent', 'reversible']);
const CHAIN = ['none', 'read', 'local', 'external'];
const HEX = /^[0-9a-f]{64}$/;
const CAPABILITY = '[a-z][a-z0-9-]*(?:\\.[a-z][a-z0-9-]*)+';
const WITH_CAPABILITY = new RegExp(`^(${CAPABILITY})(?: (\\([^()]*\\)))?:[ \\t]+[^ \\t]`);
const NONE_ALONE = /^\(none\)(?::[ \t]+[^ \t][\s\S]*)?$/;

/** The effect of a tool with no `Effect:` line: it makes no claim. */
export const UNKNOWN = Object.freeze({ capability: '', level: /** @type {Level} */ ('unknown'), marks: [], written: null });

/**
 * The table of written forms: column `written` (the parenthetical, or `-` for a line with none), `level` and `marks`
 * (`-`, or marks joined by a comma and a space).
 * @param {string} tsvText the bytes of `effects.tsv`, decoded
 * @returns {Effects}
 */
export function parseEffects(tsvText) {
  const tsv = readTsv(tsvText, EFFECTS);
  const written = columnOf(tsv, 'written', EFFECTS);
  const levels = columnOf(tsv, 'level', EFFECTS);
  const marks = columnOf(tsv, 'marks', EFFECTS);
  /** @type {Effects} */
  const effects = new Map();
  written.forEach((form, i) => {
    const where = `${EFFECTS}: line ${i + 3}`;
    if (form !== '-' && !/^\([^()]+\)$/.test(form)) throw new Error(`${where}: "${form}" is neither a parenthetical nor -; correct the file`);
    if (effects.has(form)) throw new Error(`${where}: "${form}" stands twice; correct the file`);
    if (!WRITTEN_LEVELS.has(levels[i])) throw new Error(`${where}: "${levels[i]}" is no level a line can write; correct the file`);
    const list = marks[i] === '-' ? [] : marks[i].split(', ');
    if (!list.every((mark) => MARKS.has(mark))) throw new Error(`${where}: "${marks[i]}" holds a word that is no mark; correct the file`);
    effects.set(form, { level: /** @type {Level} */ (levels[i]), marks: list });
  });
  if (!effects.has('-') || !effects.has('(none)')) throw new Error(`${EFFECTS}: the rows - and (none) are missing; regenerate the file`);
  return effects;
}

/**
 * The value of an `Effect:` line read into its effect, or null where it is outside its grammar (E222).
 * @param {string} value the value of the line, without the spaces and tabs at its ends
 * @param {Effects} effects
 * @returns {Effect | null}
 */
export function effectOf(value, effects) {
  if (NONE_ALONE.test(value)) return given('', '(none)', effects);
  const m = WITH_CAPABILITY.exec(value);
  if (!m) return null;
  return given(m[1], m[2] ?? '', effects);
}

/**
 * The row of the table a parenthetical names: as written, or with its marks, which stand after every other word, in
 * the order of the table (`idempotent` before `reversible`), so that the two marks read alike in either order.
 * @param {string} written the parenthetical, or `-`
 */
export function rowKey(written) {
  const words = /^\((.*)\)$/.exec(written)?.[1].split(', ');
  if (!words) return written;
  const first = words.findIndex((w) => MARKS.has(w));
  if (first < 0 || words.slice(first).some((w) => !MARKS.has(w))) return written;
  return `(${[...words.slice(0, first), ...words.slice(first).sort(cmpBytes)].join(', ')})`;
}

/**
 * @param {string} capability
 * @param {string} written the parenthetical, or empty
 * @param {Effects} effects
 * @returns {Effect | null}
 */
function given(capability, written, effects) {
  const row = effects.get(rowKey(written === '' ? '-' : written));
  return row ? { capability, level: row.level, marks: [...row.marks], written } : null;
}

/**
 * Whether `level` is at or above `other`: `none < read < local < external` is a chain, `attest` is outside it and
 * equal only to itself, and `unknown` is above every level, `attest` included.
 * @param {Level} level
 * @param {Level} other
 * @returns {boolean}
 */
export function atOrAbove(level, other) {
  for (const l of [level, other]) {
    if (l !== 'unknown' && !WRITTEN_LEVELS.has(l)) throw new Error(`effect.mjs: "${l}" is no level; the caller passed a value that no table gives`);
  }
  if (level === other || level === 'unknown') return true;
  if (other === 'unknown' || level === 'attest' || other === 'attest') return false;
  return CHAIN.indexOf(level) >= CHAIN.indexOf(other);
}

/**
 * The keys a harness reads as a permission or a hook: columns `key`, `harness`, `since` and `withdrawn-in`, every row,
 * each marked in force or not; a reader reads by the keys in force alone.
 * @param {string} tsvText the bytes of `harness-keys.tsv`, decoded
 * @returns {HarnessKey[]}
 */
export function parseHarnessKeys(tsvText) {
  const tsv = readTsv(tsvText, HARNESS_KEYS);
  const keys = columnOf(tsv, 'key', HARNESS_KEYS);
  const harnesses = columnOf(tsv, 'harness', HARNESS_KEYS);
  const since = columnOf(tsv, 'since', HARNESS_KEYS);
  const withdrawn = columnOf(tsv, 'withdrawn-in', HARNESS_KEYS);
  const current = inForce(tsv, HARNESS_KEYS);
  return keys.map((key, i) => {
    if (key === '' || key.startsWith('base-') || harnesses[i] === '') {
      throw new Error(`${HARNESS_KEYS}: line ${i + 3} has an empty key or harness, or a key of the format; correct the file`);
    }
    return { key, harness: harnesses[i], since: since[i], withdrawnIn: withdrawn[i], inForce: current[i] };
  });
}

/**
 * The digest of a tool, d(t): SHA-256 of the line `tool <address>`, the line `<hex>  section` and, sorted by the bytes
 * of the path, one line `<hex>  <path>` per file of the code closure, each line ended by a line feed.
 * @param {string} address the address of the tool
 * @param {string} sectionHex SHA-256 of the lines of the tool's section, 64 lower-case hexadecimal digits
 * @param {Array<{ path: string, hex: string }>} closure the files of the code closure, in any order
 * @returns {string} `sha256:` and 64 hexadecimal digits
 */
export function toolDigest(address, sectionHex, closure) {
  for (const hex of [sectionHex, ...closure.map((file) => file.hex)]) {
    if (!HEX.test(hex)) throw new Error(`effect.mjs: "${hex}" is no SHA-256 in hexadecimal; the caller passed a digest of another form`);
  }
  const files = [...closure].sort((a, b) => cmpBytes(a.path, b.path));
  const hash = createHash('sha256');
  hash.update(`tool ${address}\n${sectionHex}  section\n`);
  for (const file of files) hash.update(`${file.hex}  ${file.path}\n`);
  return `sha256:${hash.digest('hex')}`;
}
