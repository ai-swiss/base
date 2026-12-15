#!/usr/bin/env node
// Generate and verify `suite-interface/envelope.schema.json` from `suite-interface/results.tsv` (A49, X4 / AR2 B).
// Also exports `validateEnvelope(env, schema)` so any test or gate can validate envelopes against the published
// Draft 2020-12 JSON Schema without external dependencies.
//
// Usage:
//   node scripts/envelope-schema.mjs          write suite-interface/envelope.schema.json
//   node scripts/envelope-schema.mjs --check  fail if suite-interface/envelope.schema.json differs from results.tsv

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStartedScript } from './lib/entry.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const RESULTS_PATH = join(ROOT, 'suite-interface', 'results.tsv');
const SCHEMA_PATH = join(ROOT, 'suite-interface', 'envelope.schema.json');

/** Parse `suite-interface/results.tsv` into ordered rows grouped by operation. @param {string} text */
export function parseResultsTsv(text) {
  const lines = text.split('\n').filter((l) => l !== '' && !l.startsWith('#'));
  const header = lines[0].split('\t');
  if (header.join('\t') !== 'operation\torder\tmember\ttype\tnull\tproduct\tsince\twithdrawn-in') {
    throw new Error(`results.tsv: unexpected header: ${lines[0]}`);
  }
  /** @type {Map<string, Array<{ order: number, member: string, type: string, nullable: boolean, product: boolean }>>} */
  const byOp = new Map();
  for (let i = 1; i < lines.length; i++) {
    const [op, ord, member, type, nullNote, prod, , withdrawn] = lines[i].split('\t');
    if (withdrawn) continue;
    const list = byOp.get(op) ?? [];
    list.push({ order: Number(ord), member, type, nullable: Boolean(nullNote) || /\bor null\b/.test(type), product: prod === 'yes' });
    byOp.set(op, list);
  }
  for (const list of byOp.values()) list.sort((a, b) => a.order - b.order);
  return byOp;
}

const STR = { type: 'string' };
const STR_NULL = { anyOf: [STR, { type: 'null' }] };
const INT = { type: 'integer' };
const INT_NULL = { anyOf: [INT, { type: 'null' }] };
const BOOL = { type: 'boolean' };
const STR_ARR = { type: 'array', items: STR };
/** @param {Record<string, unknown>} properties @param {string[]} [required] */
const objOf = (properties, required = Object.keys(properties)) => ({ type: 'object', required, properties, additionalProperties: true });
/** @param {unknown} items */
const arrOf = (items) => ({ type: 'array', items });

/** Explicit nested property schemas for every structured member in `results.tsv` (zero `{}` holes). @type {Record<string, Record<string, unknown>>} */
const NESTED_PROPS = {
  'find.words': { word: STR, n: INT },
  'find.not_searched': { word: STR, rule: STR },
  'find.common': { word: STR, n: INT },
  'find.rows': { address: STR, label: STR, title: STR, when: STR_NULL, state: STR_NULL, matched: arrOf({ $ref: '#/$defs/matchedEntry' }) },
  'find.catalogue': { address: STR, title: STR, rules: INT, ways_of_working: INT, information: INT, tables: INT, tools: INT, followed_only: INT },
  'at.gaps': { code: STR, place: STR, repair: STR, withheld: BOOL },
  'at.linked': { by: STR, target: STR, code: STR, place: STR },
  'at.texts': { address: STR, nature: STR, file: STR, first: INT_NULL, last: INT_NULL, lines: INT_NULL, text: STR_NULL },
  'at.delivered': { rule: STR, title: STR, reason: STR },
  'at.replaced': { rule: STR, title: STR, replacer: STR },
  'at.uses': { target: STR, label: STR },
  'at.provisional': { rule: STR, without: STR },
  'at.unread': { unit: STR, code: STR, text: STR_NULL, shown: INT, total: INT },
  'at.followed_by': { address: STR, tool: STR_NULL },
  'at.tools': { address: STR, inputs: arrOf(objOf({ name: STR, type: STR })), effect: STR, run: STR_ARR },
  'at.pre_approve': { key: STR, value: STR },
  'at.free_text': { part: STR, text: STR, shown: INT, total: INT },
  'at.proposed': { path: STR, text: STR_NULL },
  'at.omitted': { address: STR, file: STR, first: INT, last: INT, tokens: INT },
  'at.walk': { step: INT, label: STR, address: STR, file: STR_NULL, lines: INT_NULL, bytes: INT_NULL, note: STR_NULL },
  'at.read_not_delivered': { rule: STR, cause: STR },
  'at.delivered_from_beside': { rule: STR, reason: STR },
  'at.gates': {
    door: STR,
    file: STR_NULL,
    tools: arrOf(objOf({ tool: STR, gate: STR, since: STR_NULL, subject: STR_NULL, cause: STR_NULL })),
  },
  'why.gaps': { code: STR, place: STR, repair: STR, withheld: BOOL },
  'why.scope': { target: STR, holds: STR },
  'why.chain': { part: STR },
  'why.callers': { x: STR, target: STR },
  'why.reaches': { x: STR, answer: STR, replacer: STR_NULL },
  'check.summary': { valid: BOOL, parts: INT_NULL, ways: INT_NULL, followed_only: INT_NULL, rules: INT_NULL, tables: INT_NULL, tools: INT_NULL, information: INT_NULL, errors: INT, notices: INT },
  'check.findings': { place: STR, code: STR, message: STR, argument: STR_NULL, ways: INT_NULL, parts: INT_NULL, repair: STR_NULL },
  'check.partial': { out: INT, gaps: INT, sound: INT },
  'check.due': { day: STR, address: STR, words: STR_NULL },
  'check.due_unread': { unit: STR, path: STR_NULL, line: INT_NULL, text: STR_NULL },
  'check.remarks': { kind: STR, address: STR_NULL, argument: { anyOf: [STR, INT, { type: 'null' }] }, message: STR },
  'check.undone': { entries: INT, size: INT, oldest: STR_NULL },
  'change.agreement': {
    paths: STR_ARR,
    tools: arrOf(objOf({ address: STR, effect: STR, files: INT, bytes: INT })),
    keys: arrOf(objOf({ path: STR, key: STR })),
    harness_files: STR_ARR,
    packages: STR_ARR,
    settings: arrOf(objOf({ file: STR, cause: STR, detail: STR })),
  },
  'change.trust': { class: STR, text: STR },
  'change.findings': { gained: arrOf({ $ref: '#/$defs/changeFindingGained' }), gone: arrOf({ $ref: '#/$defs/finding' }) },
  'change.reach': { x: STR, gained: STR_ARR, lost: STR_ARR },
  'change.things': {
    added: arrOf(objOf({ address: STR, label: STR, title: STR, text: STR_NULL, reaches: STR_ARR })),
    changed: arrOf(objOf({ address: STR, label: STR, title: STR, removed: STR_ARR, added: STR_ARR })),
    removed: STR_ARR,
    moved: arrOf(objOf({ from: STR, to: STR })),
    offered_again: STR_ARR,
    no_longer_offered: STR_ARR,
    examples_added: STR_ARR,
    examples_removed: STR_ARR,
  },
  'change.needs': { x: STR, before: STR_NULL, after: STR_NULL, records: INT },
  'change.files': { path: STR, added: INT, removed: INT },
  'change.references': { rewritten: INT, broken: arrOf(objOf({ path: STR, line: INT, reference: STR })), not_followed: STR_ARR },
  'change.pages': { refresh: STR_ARR, remove: STR_ARR, edited: STR_ARR, not_written: STR_ARR },
  'change.commit': { branch: STR_NULL, subject: STR, repository: STR_NULL },
  'keep.not_placed': { path: STR, reason: STR },
  'keep.pages': { refreshed: INT, removed: INT, replaced: STR_ARR, not_written: STR_ARR, not_committed: INT },
  'undo.not_returned': { path: STR, reason: STR },
  'undo.pages': { refreshed: INT, removed: INT, replaced: STR_ARR, not_written: STR_ARR, not_committed: INT },
  'undo.entries': { date: STR, path: STR, size: INT, call: STR_ARR },
  'undo.proposals': { date: STR, path: STR, size: INT },
  'undo.manifests': { date: STR_NULL, size: INT, witness: STR_NULL },
  'undo.would_drop': { entries: STR_ARR, proposals: STR_ARR, manifests: STR_ARR, keeps: INT },
  'run.inputs': { name: STR, value: STR },
  'run.closure': { files: INT, bytes: INT },
  'run.allowance': { by: STR, subject: STR_NULL, date: STR_NULL },
  'run.wrote': { path: STR, state: STR, reason: STR_NULL },
};

/**
 * The names of the members of an object type, `a, b, c: [{d, e}]` giving `a`, `b` and `c`: each name before a comma
 * or a colon that stands outside every bracket.
 * @param {string} inner the text between the outer braces
 */
function topKeys(inner) {
  const keys = [];
  let depth = 0;
  let word = '';
  let named = false;
  for (const ch of `${inner},`) {
    if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') depth--;
    else if (depth === 0 && (ch === ',' || ch === ':')) {
      if (!named) keys.push(word.trim());
      named = ch === ':';
      word = '';
      continue;
    }
    if (depth === 0 && !named) word += ch;
  }
  return keys;
}

/** Build a JSON Schema property definition from a `results.tsv` type cell. @param {string} typeStr @param {boolean} nullable @param {string} op @param {string} member */
function schemaForType(typeStr, nullable, op, member) {
  const base = typeStr.replace(/ or null$/, '').trim();
  const wrap = (/** @type {unknown} */ s) => (nullable ? { anyOf: [s, { type: 'null' }] } : s);

  if (base === 'boolean') return wrap(BOOL);
  if (base === 'number') return wrap(INT);
  if (base === 'string') return wrap(STR);
  if (base === 'object') {
    if (op === 'change' && member === 'binds_nothing') return wrap({ type: 'object', additionalProperties: INT });
    return wrap({ type: 'object', additionalProperties: true });
  }
  if (base === 'array') return wrap(op === 'find' && member === 'function_words' ? STR_ARR : { type: 'array' });
  if (base === 'array of strings') return wrap(STR_ARR);
  if (base === 'array of lines') return wrap({ type: 'array', items: { type: 'array' } });
  if (base === 'array of calls') return wrap({ type: 'array', items: STR_ARR });
  if (typeStr.trim() === 'text entries, or null') {
    return { anyOf: [{ type: 'array', items: { $ref: '#/$defs/textEntry' } }, { type: 'null' }] };
  }
  if (base === 'string, or array with several addresses' || base === 'as address') {
    return { anyOf: [STR_NULL, { type: 'array', items: STR_NULL }] };
  }

  const key = `${op}.${member}`;
  const nested = NESTED_PROPS[key];

  const objList = /^\[\{([^}]+)\}\]$/.exec(base);
  if (objList) {
    const keys = objList[1].split(',').map((k) => k.trim());
    /** @type {Record<string, any>} */
    const props = {};
    for (const k of keys) {
      if (!nested || !Object.hasOwn(nested, k)) {
        throw new Error(`envelope-schema: missing explicit schema for ${key}[].${k}`);
      }
      props[k] = nested[k];
    }
    return wrap(arrOf(objOf(props, keys)));
  }

  const objShape = /^\{(.+)\}$/.exec(base);
  if (objShape) {
    const keys = topKeys(objShape[1]);
    /** @type {Record<string, any>} */
    const props = {};
    for (const k of keys) {
      if (!nested || !Object.hasOwn(nested, k)) {
        throw new Error(`envelope-schema: missing explicit schema for ${key}.${k}`);
      }
      props[k] = nested[k];
    }
    return wrap(objOf(props, keys));
  }

  throw new Error(`envelope-schema: unsupported type "${typeStr}" for ${key}`);
}

/** Generate the complete Draft 2020-12 JSON Schema for BASE 2.0 form 3 envelopes. @param {string} resultsText */
function buildEnvelopeSchema(resultsText) {
  const byOp = parseResultsTsv(resultsText);
  /** @type {Record<string, any>} */
  const defs = {
    refusal: {
      type: 'object',
      required: ['code', 'cause', 'message', 'argument'],
      properties: {
        code: { type: 'string', pattern: '^R0[1-9]$' },
        cause: { type: 'string', minLength: 1 },
        message: { type: 'string' },
        argument: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      },
      additionalProperties: true,
    },
    finding: {
      type: 'object',
      required: ['place', 'code', 'message', 'argument'],
      properties: {
        place: { type: 'string' },
        code: { type: 'string' },
        message: { type: 'string' },
        argument: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      },
      additionalProperties: true,
    },
    changeFindingGained: {
      type: 'object',
      required: ['place', 'code', 'message', 'argument', 'repair'],
      properties: {
        place: { type: 'string' },
        code: { type: 'string' },
        message: { type: 'string' },
        argument: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        repair: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      },
      additionalProperties: true,
    },
    matchedEntry: {
      type: 'object',
      required: ['word', 'how', 'text_word', 'field', 'line'],
      properties: {
        word: { type: 'string' },
        how: { type: 'string' },
        text_word: { type: 'string' },
        field: { type: 'string' },
        line: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      },
      additionalProperties: true,
    },
    textEntry: {
      type: 'object',
      required: ['address', 'nature', 'file', 'first', 'last', 'lines', 'text'],
      properties: {
        address: { type: 'string' },
        nature: { type: 'string' },
        file: { type: 'string' },
        first: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        last: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        lines: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
        text: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      },
      additionalProperties: true,
    },
    headEntry: {
      type: 'object',
      required: ['id', 'label', 'arguments', 'text'],
      properties: {
        id: { type: 'string' },
        label: { type: 'string' },
        arguments: { type: 'array' },
        text: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      },
      additionalProperties: true,
    },
    nextEntry: {
      type: 'object',
      required: ['id', 'text', 'call'],
      properties: {
        id: { type: 'string' },
        text: { type: 'string' },
        call: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] },
      },
      additionalProperties: true,
    },
  };

  const opBranches = [];
  for (const [op, members] of byOp) {
    /** @type {Record<string, any>} */
    const props = {};
    const req = [];
    for (const m of members) {
      req.push(m.member);
      props[m.member] = schemaForType(m.type, m.nullable, op, m.member);
    }
    if (op === 'find') {
      props.near_words = arrOf(objOf({ word: STR, folder_word: STR }));
    }
    defs[`result_${op}`] = {
      type: 'object',
      required: req,
      properties: props,
      additionalProperties: true,
    };
    opBranches.push({
      if: { properties: { operation: { const: op }, refusal: { type: 'null' } }, required: ['operation', 'refusal'] },
      then: { properties: { result: { $ref: `#/$defs/result_${op}` } } },
    });
  }

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://a-i.swiss/schemas/base-2.0-envelope-form-3.schema.json',
    title: 'BASE 2.0 Envelope (form 3)',
    description: 'Generated from suite-interface/results.tsv by scripts/envelope-schema.mjs. Clients ignore unknown members; no member is removed or renamed under the same form value.',
    type: 'object',
    required: ['base', 'issue', 'form', 'format', 'operation', 'arguments', 'source', 'state', 'digest', 'exit', 'refusal', 'findings', 'result', 'head', 'next'],
    not: { required: ['columns'] },
    properties: {
      base: { type: 'string', const: '2.0' },
      issue: { type: 'string' },
      form: { type: 'integer', const: 3 },
      format: { type: 'string', const: '2.0' },
      operation: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      arguments: { type: 'object', additionalProperties: true },
      source: { type: 'string', enum: ['disk', 'revision', 'facts'] },
      state: { anyOf: [{ type: 'array' }, { type: 'null' }] },
      digest: { anyOf: [{ type: 'string', pattern: '^sha256:[0-9a-f]{64}$' }, { type: 'null' }] },
      exit: { type: 'integer', minimum: 0 },
      refusal: { anyOf: [{ $ref: '#/$defs/refusal' }, { type: 'null' }] },
      findings: { type: 'array', items: { $ref: '#/$defs/finding' } },
      result: { anyOf: [{ type: 'object', additionalProperties: true }, { type: 'null' }] },
      head: { type: 'array', items: { $ref: '#/$defs/headEntry' } },
      next: { type: 'array', items: { $ref: '#/$defs/nextEntry' } },
    },
    additionalProperties: true,
    allOf: opBranches,
    $defs: defs,
  };
}

/** Resolve a local JSON pointer `#/$defs/<name>` inside `root`. @param {string} ref @param {Record<string, any>} root */
function resolveRef(ref, root) {
  const parts = ref.replace(/^#\//, '').split('/');
  let cur = root;
  for (const p of parts) cur = cur?.[p];
  return cur;
}

/**
 * Validate a JSON value against a schema produced by `buildEnvelopeSchema`.
 * Returns an array of error strings (empty when valid).
 * @param {any} value
 * @param {any} schema
 * @param {any} [root]
 * @param {string} [path]
 * @returns {string[]}
 */
export function validateSchema(value, schema, root = schema, path = '$') {
  if (!schema || typeof schema !== 'object') return [];
  if (schema.$ref) return validateSchema(value, resolveRef(schema.$ref, root), root, path);
  const errors = [];
  if (Object.hasOwn(schema, 'const') && value !== schema.const) {
    errors.push(`${path}: expected ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path}: expected one of ${JSON.stringify(schema.enum)}, got ${JSON.stringify(value)}`);
  }
  if (schema.type) {
    const t = schema.type;
    const ok =
      (t === 'null' && value === null) ||
      (t === 'boolean' && typeof value === 'boolean') ||
      (t === 'integer' && Number.isInteger(value)) ||
      (t === 'number' && typeof value === 'number') ||
      (t === 'string' && typeof value === 'string') ||
      (t === 'array' && Array.isArray(value)) ||
      (t === 'object' && value !== null && typeof value === 'object' && !Array.isArray(value));
    if (!ok) {
      /** @type {string} */
      let actual = typeof value;
      if (value === null) actual = 'null';
      else if (Array.isArray(value)) actual = 'array';
      errors.push(`${path}: expected ${t}, got ${actual}`);
      return errors;
    }
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: shorter than ${schema.minLength}`);
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: does not match ${schema.pattern}`);
  }
  if (typeof value === 'number' && schema.minimum !== undefined && value < schema.minimum) {
    errors.push(`${path}: below minimum ${schema.minimum}`);
  }
  if (schema.anyOf) {
    if (!schema.anyOf.some((/** @type {unknown} */ sub) => validateSchema(value, sub, root, path).length === 0)) {
      errors.push(`${path}: matches none of anyOf branches`);
    }
  }
  if (schema.not && validateSchema(value, schema.not, root, path).length === 0) {
    errors.push(`${path}: matched forbidden schema (not)`);
  }
  if (Array.isArray(value) && schema.items) {
    for (let i = 0; i < value.length; i++) errors.push(...validateSchema(value[i], schema.items, root, `${path}[${i}]`));
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const req of schema.required ?? []) {
      if (!Object.hasOwn(value, req)) errors.push(`${path}: missing required member "${req}"`);
    }
    for (const [k, sub] of Object.entries(schema.properties ?? {})) {
      if (Object.hasOwn(value, k)) errors.push(...validateSchema(value[k], sub, root, `${path}.${k}`));
    }
  }
  if (schema.if && validateSchema(value, schema.if, root, path).length === 0 && schema.then) {
    errors.push(...validateSchema(value, schema.then, root, path));
  }
  for (const sub of schema.allOf ?? []) errors.push(...validateSchema(value, sub, root, path));
  return errors;
}

if (isStartedScript(import.meta.url)) {
  const check = process.argv.includes('--check');
  const resultsText = readFileSync(RESULTS_PATH, 'utf8');
  const expected = `${JSON.stringify(buildEnvelopeSchema(resultsText), null, 2)}\n`;
  if (check) {
    let actual = null;
    try { actual = readFileSync(SCHEMA_PATH, 'utf8'); } catch (err) { if (/** @type {NodeJS.ErrnoException} */ (err)?.code !== 'ENOENT') throw err; }
    if (actual !== expected) {
      process.stderr.write('suite-interface/envelope.schema.json differs from results.tsv: run node scripts/envelope-schema.mjs\n');
      process.exit(1);
    }
    process.stdout.write('envelope-schema --check: suite-interface/envelope.schema.json matches results.tsv\n');
  } else {
    writeFileSync(SCHEMA_PATH, expected);
    process.stdout.write('wrote suite-interface/envelope.schema.json\n');
  }
}
