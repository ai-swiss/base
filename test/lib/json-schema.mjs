// A short validator of JSON Schema (draft 2020-12) for the schemas the repository ships, which keep to a small set of
// keywords. A keyword outside that set is refused when the schema is read, before any value is judged: a schema that
// grew a keyword this validator does not read would otherwise pass every value in silence on that keyword.

const ANNOTATIONS = new Set(['$schema', '$id', 'title', 'description', '$comment']);
const KEYWORDS = new Set(['type', 'const', 'enum', 'pattern', 'properties', 'required', 'additionalProperties', 'items', 'oneOf', 'anyOf', 'minimum']);

/**
 * Every keyword of `schema` and of the schemas it holds is one this validator reads; otherwise an error that names
 * the keyword and where it stands.
 * @param {any} schema @param {string} [at]
 */
export function assertKnownKeywords(schema, at = '#') {
  if (typeof schema === 'boolean') return;
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) throw new Error(`${at}: a schema is an object or a boolean`);
  for (const [key, value] of Object.entries(schema)) {
    if (ANNOTATIONS.has(key)) continue;
    if (!KEYWORDS.has(key)) throw new Error(`${at}: the keyword ${key} is not read by test/lib/json-schema.mjs (it reads ${[...KEYWORDS].join(', ')}); keep the schema to these or teach the validator the keyword first`);
    for (const [where, sub] of subschemas(key, value)) assertKnownKeywords(sub, `${at}/${key}${where}`);
  }
}

/** The schemas a keyword holds, each with its place under the keyword. @param {string} key @param {any} value @returns {Array<[string, any]>} */
function subschemas(key, value) {
  if (key === 'properties') return Object.entries(value).map(([name, sub]) => [`/${name}`, sub]);
  if (key === 'items' || key === 'additionalProperties') return [['', value]];
  if (key === 'oneOf' || key === 'anyOf') return value.map((/** @type {any} */ sub, /** @type {number} */ i) => [`/${i}`, sub]);
  return [];
}

/** The JSON type of a value, `integer` for a whole number. @param {unknown} v */
function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

/** @param {unknown} v @param {string} type */
const hasType = (v, type) => typeOf(v) === type || (type === 'number' && typeOf(v) === 'integer');

/** The errors of `value` against the keywords of one object, each naming where it stands. @param {any} s @param {any} v @param {string} at */
function objectErrors(s, v, at) {
  if (typeOf(v) !== 'object') return [];
  const errors = [];
  for (const name of s.required ?? []) if (!Object.hasOwn(v, name)) errors.push(`${at}: the member ${name} is missing`);
  for (const [name, member] of Object.entries(v)) {
    if (s.properties && Object.hasOwn(s.properties, name)) errors.push(...errorsOf(s.properties[name], member, `${at}/${name}`));
    else if (s.additionalProperties !== undefined) errors.push(...errorsOf(s.additionalProperties, member, `${at}/${name}`));
  }
  return errors;
}

/** @param {any} s @param {any} v @param {string} at */
function scalarErrors(s, v, at) {
  const errors = [];
  const types = s.type === undefined ? null : [s.type].flat();
  if (types && !types.some((t) => hasType(v, t))) errors.push(`${at}: ${JSON.stringify(v)} is not of type ${types.join(' or ')}`);
  if (Object.hasOwn(s, 'const') && JSON.stringify(v) !== JSON.stringify(s.const)) errors.push(`${at}: ${JSON.stringify(v)} is not ${JSON.stringify(s.const)}`);
  if (s.enum && !s.enum.some((/** @type {unknown} */ e) => JSON.stringify(e) === JSON.stringify(v))) errors.push(`${at}: ${JSON.stringify(v)} is none of ${JSON.stringify(s.enum)}`);
  if (s.pattern !== undefined && typeof v === 'string' && !new RegExp(s.pattern, 'u').test(v)) errors.push(`${at}: ${JSON.stringify(v)} does not match ${s.pattern}`);
  if (s.minimum !== undefined && typeof v === 'number' && v < s.minimum) errors.push(`${at}: ${v} is below ${s.minimum}`);
  return errors;
}

/**
 * The errors of `value` against `schema`, empty when it is valid.
 * @param {any} schema @param {unknown} value @param {string} [at]
 * @returns {string[]}
 */
function errorsOf(schema, value, at = '#') {
  if (schema === true) return [];
  if (schema === false) return [`${at}: no value is allowed here`];
  const errors = [...scalarErrors(schema, value, at), ...objectErrors(schema, value, at)];
  if (schema.items !== undefined && Array.isArray(value)) value.forEach((item, i) => errors.push(...errorsOf(schema.items, item, `${at}/${i}`)));
  if (schema.anyOf && !schema.anyOf.some((/** @type {any} */ sub) => errorsOf(sub, value, at).length === 0)) errors.push(`${at}: matches none of anyOf`);
  if (schema.oneOf) {
    const fits = schema.oneOf.filter((/** @type {any} */ sub) => errorsOf(sub, value, at).length === 0).length;
    if (fits !== 1) errors.push(`${at}: matches ${fits} branches of oneOf, not one`);
  }
  return errors;
}

/**
 * The errors of `value` against `schema`, empty when it is valid; a schema with a keyword this validator does not read
 * throws first.
 * @param {any} schema @param {unknown} value @returns {string[]}
 */
export function validate(schema, value) {
  assertKnownKeywords(schema);
  return errorsOf(schema, value);
}
