// The causes of a state (Part 1 of the program text, I.10, The causes): for each settings file the state holds, what
// its mapped keys let happen without the person's yes, as `(file, cause, detail)`. The keys and their meaning are the
// rows of harness-settings.tsv; every other byte of the file is opaque. A file, a key or a rule that the program cannot
// read gives the cause `not read`, never silence. A cause says what a file lets happen, not that it happened.

import { createHash } from 'node:crypto';
import { registeredFileOf } from '../harness-files.mjs';
import { cmpBytes } from '../order.mjs';
import { cover } from './cover.mjs';
import { NOT_READ, READERS } from './readers.mjs';
import { settingsRegisters } from './registers.mjs';

/** @typedef {{ file: string, cause: string, detail: string }} SettingCause */
/** @typedef {import('./registers.mjs').SettingRow} SettingRow */

const isObj = (/** @type {any} */ v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const CAPABILITY_CAUSE = /** @type {Record<string, string>} */ ({ 'yes-calls': 'yes-call allowed', 'agreed-state': 'agreed state allowed' });

/**
 * The values at a dotted key: at each level the member named by the next segment, or by the next segments joined by
 * `.` (a settings file may name `chat.tools.global.autoApprove` as one member), and `*` for any one member. A value
 * that the reader could not read where segments remain is given as NOT_READ.
 * @param {any} node @param {string[]} segs @param {string[]} [at]
 * @returns {{ path: string, value: any }[]}
 */
function valuesAt(node, segs, at = []) {
  if (segs.length === 0) return [{ path: at.join('.'), value: node }];
  if (node === NOT_READ) return [{ path: [...at, ...segs].join('.'), value: NOT_READ }];
  if (!isObj(node)) return [];
  if (segs[0] === '*') return Object.keys(node).flatMap((m) => valuesAt(node[m], segs.slice(1), [...at, m]));
  const out = [];
  for (let k = segs.length; k >= 1; k--) {
    const name = segs.slice(0, k).join('.');
    if (Object.hasOwn(node, name)) out.push(...valuesAt(node[name], segs.slice(k), [...at, name]));
  }
  return out;
}

/** Whether a value holds NOT_READ anywhere; iterative, so that no nesting stops the program. @param {any} v */
function holdsNotRead(v) {
  const todo = [v];
  while (todo.length > 0) {
    const x = todo.pop();
    if (x === NOT_READ) return true;
    if (Array.isArray(x)) todo.push(...x);
    else if (isObj(x)) todo.push(...Object.values(x));
  }
  return false;
}
/** A value as a detail: a string as written, any other value as JSON. @param {any} v */
const said = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

/**
 * The rules of an allow list: an array of strings, or an object whose members with the value `true` count. A member
 * whose name starts with `/` is a regular expression, and a value of another type is not read.
 * @param {string} path @param {any} value
 * @returns {{ rules: string[], opaque: string[], notRead: boolean }}
 */
function rulesOf(path, value) {
  if (Array.isArray(value)) return value.every((r) => typeof r === 'string') ? { rules: value, opaque: [], notRead: false } : { rules: [], opaque: [], notRead: true };
  if (!isObj(value)) return { rules: [], opaque: [], notRead: true };
  const rules = [];
  const opaque = [];
  for (const [name, v] of Object.entries(value)) {
    if (v === false) continue;
    if (v !== true || name.startsWith('/')) opaque.push(`${path}.${name}`);
    else rules.push(name);
  }
  return { rules, opaque, notRead: false };
}

/**
 * The causes of one allow rule under its row, by its wrap and the cover test.
 * @param {string} file @param {SettingRow} row @param {string} rule
 * @returns {SettingCause[]}
 */
function ruleCauses(file, row, rule) {
  let pattern = rule;
  if (row.wrap !== '') {
    const [before, after] = row.wrap.split('{}');
    // The name of the tool alone, as `Bash` for `Bash({})`, allows every command of that tool.
    if (rule === before.replace(/\($/, '')) return [{ file, cause: 'any command allowed', detail: rule }];
    if (!rule.startsWith(before) || !rule.endsWith(after) || rule.length < before.length + after.length) return [];
    pattern = rule.slice(before.length, rule.length - after.length);
  }
  const reg = settingsRegisters();
  const c = cover(pattern, row.grammar, reg);
  if (c.notRead) return [{ file, cause: 'not read', detail: rule }];
  if (c.all) return [{ file, cause: 'any command allowed', detail: rule }];
  return [...new Set(c.rows.map((r) => CAPABILITY_CAUSE[r.capability] ?? 'any command allowed'))].map((cause) => ({ file, cause, detail: rule }));
}

const isStrings = (/** @type {any} */ v) => Array.isArray(v) && v.every((r) => typeof r === 'string');
const isEmpty = (/** @type {any} */ v) => v === '' || (Array.isArray(v) && v.length === 0) || (isObj(v) && Object.keys(v).length === 0);

/**
 * What each reading makes of a value read at its key: the causes, or null where the value has another type than the
 * reading takes (then `not read`, with the key).
 * @type {Record<string, (file: string, row: SettingRow, path: string, value: any) => SettingCause[] | null>}
 */
const READINGS = {
  'allow-commands': (file, row, path, value) => {
    const { rules, opaque, notRead } = rulesOf(path, value);
    if (notRead) return null;
    return [...opaque.map((detail) => ({ file, cause: 'not read', detail })), ...rules.flatMap((r) => ruleCauses(file, row, r))];
  },
  'allow-tools': (file, row, path, value) => (isStrings(value) ? value.filter((/** @type {string} */ r) => row.values.includes(r)).map((/** @type {string} */ detail) => ({ file, cause: row.cause, detail })) : null),
  mode: (file, row, path, value) => {
    if (typeof value !== 'string') return null;
    return row.values.includes(value) ? [{ file, cause: row.cause, detail: `${path} = ${value}` }] : [];
  },
  flag: (file, row, path, value) => {
    if (typeof value !== 'string' && typeof value !== 'boolean') return null;
    return row.values.includes(String(value)) ? [{ file, cause: row.cause, detail: `${path} = ${said(value)}` }] : [];
  },
  entries: (file, row, path, value) => {
    if (!isStrings(value)) return null;
    const missing = row.required.filter((r) => !value.includes(r));
    return missing.length === 0 ? [] : [{ file, cause: row.cause, detail: `${path}: ${missing.join(', ')}` }];
  },
};

/**
 * The causes of one value found at the key of a row. A `runs` key gives its cause wherever it is not empty, whatever
 * it holds; any other reading needs a value the reader read whole.
 * @param {string} file @param {SettingRow} row @param {string} path @param {any} value
 * @returns {SettingCause[]}
 */
function valueCauses(file, row, path, value) {
  if (row.reads === 'runs') {
    if (isEmpty(value)) return [];
    return [{ file, cause: row.cause, detail: isObj(value) ? `${path}: ${Object.keys(value).join(', ')}` : path }];
  }
  const reading = READINGS[row.reads];
  if (!reading) throw new Error(`data/harness-settings.tsv: no reading ${row.reads}`);
  const found = holdsNotRead(value) ? null : reading(file, row, path, value);
  return found ?? [{ file, cause: 'not read', detail: path }];
}

/**
 * The causes of one settings file: its path in the state, its bytes.
 * @param {string} p @param {Buffer} bytes
 * @returns {SettingCause[]}
 */
export function fileCauses(p, bytes) {
  const file = registeredFileOf(p);
  const rows = settingsRegisters().settings.filter((r) => r.file === file);
  if (rows.length === 0) return [];
  const { format } = rows[0];
  if (format === 'opaque') {
    const digest = `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
    return rows.filter((r) => !r.values.includes(digest)).map((r) => ({ file: p, cause: r.cause, detail: p.slice(p.lastIndexOf('/') + 1) }));
  }
  const read = READERS[format](bytes);
  if (read === null) return [{ file: p, cause: 'not read', detail: format }];
  return rows.flatMap((row) => {
    const found = valuesAt(read.value, row.key.split('.'));
    if (found.length === 0) return row.reads === 'entries' ? [{ file: p, cause: row.cause, detail: `${row.key}: ${row.required.join(', ')}` }] : [];
    return found.flatMap(({ path, value }) => valueCauses(p, row, path, value));
  });
}

/**
 * The causes of the settings files of a state, given as the harness files under a dot name it holds: sorted by file,
 * then in the order of the rows of the register; each `(file, cause, detail)` once.
 * @param {Map<string, Buffer>} dot
 * @returns {SettingCause[]}
 */
export function settingsCauses(dot) {
  const seen = new Set();
  const out = [];
  for (const p of [...dot.keys()].sort(cmpBytes)) {
    for (const c of fileCauses(p, /** @type {Buffer} */ (dot.get(p)))) {
      const key = `${c.file}\0${c.cause}\0${c.detail}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(c);
      }
    }
  }
  return out;
}

/** The key of a cause, for comparing two states. @param {SettingCause} c */
export const causeKey = (c) => `${c.file}\0${c.cause}\0${c.detail}`;
