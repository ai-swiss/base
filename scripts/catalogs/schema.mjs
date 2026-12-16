// The part of JSON Schema (draft 2020-12) that the schemas of the catalogs use, read with no dependency: `type`,
// `required`, `properties`, `additionalProperties: false`, `items`, `minItems`, `minLength`, `pattern`, `enum`,
// `const` and local `$ref` to `#/$defs/<name>`. A schema that uses another keyword is refused by name, so that a
// rule written in the schema is never silently ignored.

const KNOWN = new Set([
  '$schema', '$id', '$ref', '$defs', 'title', 'description', 'type', 'required', 'properties',
  'additionalProperties', 'items', 'minItems', 'minLength', 'pattern', 'enum', 'const',
]);

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

const fits = (value, type) => typeOf(value) === type || (type === 'number' && typeOf(value) === 'integer');

/**
 * The problems of `value` against `schema`, one sentence each, every one naming the place in `where` form
 * (`docs/mechanisms.json mechanisms[3].doors`). An empty list means the value holds.
 */
export function schemaProblems(schema, value, where, root = schema) {
  const problems = [];
  const unknown = Object.keys(schema).filter((key) => !KNOWN.has(key));
  if (unknown.length) return [`${where}: the schema uses ${unknown.join(', ')}, which scripts/catalogs/schema.mjs does not read`];
  if (schema.$ref) {
    const m = /^#\/\$defs\/([\w-]+)$/.exec(schema.$ref);
    const target = m && root.$defs && root.$defs[m[1]];
    if (!target) return [`${where}: the schema refers to ${schema.$ref}, which it does not define`];
    return schemaProblems(target, value, where, root);
  }
  if (schema.type) {
    const types = [].concat(schema.type);
    if (!types.some((type) => fits(value, type))) return [`${where}: is ${typeOf(value)}, the schema asks for ${types.join(' or ')}`];
  }
  if ('const' in schema && value !== schema.const) problems.push(`${where}: must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) problems.push(`${where}: ${JSON.stringify(value)} is none of ${schema.enum.map((v) => JSON.stringify(v)).join(', ')}`);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.trim().length < schema.minLength) problems.push(`${where}: is empty`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) problems.push(`${where}: "${value.slice(0, 60)}" does not match ${schema.pattern}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) problems.push(`${where}: holds ${value.length} entries, at least ${schema.minItems} needed`);
    if (schema.items) value.forEach((item, i) => problems.push(...schemaProblems(schema.items, item, `${where}[${i}]${item && typeof item.id === 'string' ? ` (${item.id})` : ''}`, root)));
  }
  if (typeOf(value) === 'object') {
    for (const key of schema.required || []) {
      if (!(key in value)) problems.push(`${where}: "${key}" is missing`);
    }
    const props = schema.properties || {};
    for (const [key, item] of Object.entries(value)) {
      if (props[key]) problems.push(...schemaProblems(props[key], item, `${where}.${key}`, root));
      else if (schema.additionalProperties === false) problems.push(`${where}: "${key}" is not a key the schema names (${Object.keys(props).join(', ')})`);
    }
  }
  return problems;
}
