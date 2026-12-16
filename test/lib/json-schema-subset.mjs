// A validator for the subset of JSON Schema (draft-07 and 2020-12) that the official schemas of the tool protocol use,
// so that the gate checks every message of the server with no dependency. A schema that uses a keyword outside the
// subset is refused when it is read, never validated in part: a new revision of the protocol that needs more fails the
// check by name.

const ASSERTIONS = new Set(['type', 'const', 'enum', 'properties', 'required', 'additionalProperties', 'items', 'anyOf', 'allOf', '$ref', 'minimum', 'maximum', 'maxItems']);
const ANNOTATIONS = new Set(['description', '$schema', 'title', 'default', 'examples', 'format', 'deprecated', 'readOnly', 'writeOnly', '$comment']);
const DEFINITIONS = ['definitions', '$defs'];

/** @param {unknown} v @returns {string[]} */
function typesOf(v) {
  if (v === null) return ['null'];
  if (Array.isArray(v)) return ['array'];
  if (typeof v === 'number') return Number.isInteger(v) ? ['integer', 'number'] : ['number'];
  if (typeof v === 'string' || typeof v === 'boolean' || typeof v === 'object') return [typeof v];
  return [];
}

/** Deep equality of two JSON values, the rule of `const` and `enum`. @param {unknown} a @param {unknown} b @returns {boolean} */
function same(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && same(/** @type {any} */ (a)[k], /** @type {any} */ (b)[k]));
}

/** Check one keyword entry of a schema node against the supported subset. @param {string} k @param {any} v @param {string} at */
function checkKeyword(k, v, at) {
  if (DEFINITIONS.includes(k) || k === 'properties') {
    for (const [name, sub] of Object.entries(v)) refuseUnknown(sub, `${at}/${k}/${name}`);
    return;
  }
  if (k === 'items' || (k === 'additionalProperties' && typeof v === 'object')) {
    refuseUnknown(v, `${at}/${k}`);
    return;
  }
  if (k === 'anyOf' || k === 'allOf') {
    v.forEach((/** @type {any} */ sub, /** @type {number} */ i) => refuseUnknown(sub, `${at}/${k}/${i}`));
    return;
  }
  if (!ASSERTIONS.has(k) && !ANNOTATIONS.has(k)) {
    throw new Error(`${at}: the keyword "${k}" is outside the subset of test/lib/json-schema-subset.mjs; extend the validator and its cases (node test/cases/server-mcp-schemas.mjs)`);
  }
}

/** Every keyword of a schema document, checked against the subset: one outside it throws with its path. @param {any} node @param {string} at */
function refuseUnknown(node, at) {
  if (typeof node === 'boolean') return;
  if (node === null || typeof node !== 'object' || Array.isArray(node)) throw new Error(`${at}: a schema is an object or a boolean`);
  for (const [k, v] of Object.entries(node)) checkKeyword(k, v, at);
}

/** Check object properties and required keys on `obj`. @param {any} s @param {Record<string, unknown>} obj @param {string} at @param {(s: any, v: unknown, at: string) => string[]} check @param {string[]} errs */
function checkObject(s, obj, at, check, errs) {
  for (const r of s.required ?? []) if (!Object.hasOwn(obj, r)) errs.push(`${at}: the member "${r}" is missing`);
  const props = s.properties ?? {};
  for (const [k, x] of Object.entries(obj)) {
    if (Object.hasOwn(props, k)) errs.push(...check(props[k], x, `${at}.${k}`));
    else if (s.additionalProperties !== undefined) errs.push(...check(s.additionalProperties, x, `${at}.${k}`));
  }
}

/** Check numeric, array, and object structural constraints on `v`. @param {any} s @param {unknown} v @param {string} at @param {(s: any, v: unknown, at: string) => string[]} check @param {string[]} errs */
function checkStructured(s, v, at, check, errs) {
  if (typeof v === 'number') {
    if (s.minimum !== undefined && v < s.minimum) errs.push(`${at}: below ${s.minimum}`);
    if (s.maximum !== undefined && v > s.maximum) errs.push(`${at}: above ${s.maximum}`);
    return;
  }
  if (Array.isArray(v)) {
    if (s.maxItems !== undefined && v.length > s.maxItems) errs.push(`${at}: more than ${s.maxItems} items`);
    if (s.items !== undefined) v.forEach((x, i) => errs.push(...check(s.items, x, `${at}[${i}]`)));
    return;
  }
  if (v !== null && typeof v === 'object') checkObject(s, /** @type {Record<string, unknown>} */ (v), at, check, errs);
}

/** Check `allOf` and `anyOf` combinators on `v`. @param {any} s @param {unknown} v @param {string} at @param {(s: any, v: unknown, at: string) => string[]} check @param {string[]} errs */
function checkCombinators(s, v, at, check, errs) {
  if (s.allOf !== undefined) for (const sub of s.allOf) errs.push(...check(sub, v, at));
  if (s.anyOf !== undefined) {
    const tries = s.anyOf.map((/** @type {any} */ sub) => check(sub, v, at));
    if (!tries.some((/** @type {string[]} */ t) => t.length === 0)) errs.push(`${at}: fits no branch of anyOf (${tries.map((/** @type {string[]} */ t) => t[0]).join('; ')})`);
  }
}

/**
 * A validator over one schema document.
 * @param {any} doc the parsed schema
 * @returns {{ names: string[], validate: (name: string, value: unknown) => string[] }}
 */
export function schemaValidator(doc) {
  refuseUnknown(doc, '#');
  const key = DEFINITIONS.find((k) => doc[k]);
  if (key === undefined) throw new Error('the schema holds no definitions');
  const defs = doc[key];
  const resolve = (/** @type {string} */ ref) => {
    const m = /^#\/(definitions|\$defs)\/(.+)$/.exec(ref);
    if (!m || !Object.hasOwn(defs, m[2])) throw new Error(`the reference ${ref} names no definition`);
    return defs[m[2]];
  };
  /** @param {any} s @param {unknown} v @param {string} at @returns {string[]} */
  function check(s, v, at) {
    if (s === true) return [];
    if (s === false) return [`${at}: no value is allowed here`];
    /** @type {string[]} */
    const errs = [];
    if (s.$ref !== undefined) errs.push(...check(resolve(s.$ref), v, at));
    if (s.type !== undefined) {
      const wanted = Array.isArray(s.type) ? s.type : [s.type];
      if (!typesOf(v).some((t) => wanted.includes(t))) return [...errs, `${at}: expected ${wanted.join(' or ')}, got ${typesOf(v)[0] ?? typeof v}`];
    }
    if (s.const !== undefined && !same(s.const, v)) errs.push(`${at}: expected ${JSON.stringify(s.const)}`);
    if (s.enum !== undefined && !s.enum.some((/** @type {unknown} */ e) => same(e, v))) errs.push(`${at}: expected one of ${JSON.stringify(s.enum)}`);
    checkStructured(s, v, at, check, errs);
    checkCombinators(s, v, at, check, errs);
    return errs;
  }
  return {
    names: Object.keys(defs),
    validate(name, value) {
      if (!Object.hasOwn(defs, name)) throw new Error(`the schema has no definition ${name}`);
      return check(defs[name], value, '$');
    },
  };
}
