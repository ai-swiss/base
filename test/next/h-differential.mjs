// The differential of family `h` (CONCEPTION 3.7, T19; PREUVES item 23): the header of every skill file of a vector is
// read by the scanner (its facts) and by two YAML processors, `yaml` and `js-yaml`, each with the failsafe schema.
// The rule: for every key where the scanner gives a scalar (`name`, `description`, an opaque key or sub-key by rule 1 of
// clause (f), a key of a harness in clear), every processor that accepts the header reads a scalar there with the
// same content. A key the scanner answers by rule 3 or 4 while a processor reads a scalar is a miss on the safe side.
// Two processors that both accept a header and read a key differently are a failure too: the YAML 1.2.2 grammar
// arbitrates, and such a vector stays out of the family until the maintainer rules.
//
// The processors are given the lines of the header as 3.1 cuts them, each ended by a line feed: YAML 1.2.2 reads the
// three line endings alike, and `yaml` keeps a carriage return that ends its input in the scalar before it.
// An empty node is read by `yaml` as null and by `js-yaml` as the empty text; both are the empty content here.

import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { FAILSAFE_SCHEMA, load } from 'js-yaml';
import { parse } from 'yaml';
import { loadSuite, read } from '../../src/core/m/index.mjs';

/** @typedef {{ id: string, files: Record<string, string>, facts: string }} Encoded files as base64 */
/** @typedef {{ compared: number, agree: number, safeMisses: number, failures: string[] }} Result */
/** @typedef {{ name: string, doc: Record<string, unknown> | null }} Reading doc null where the processor refuses */
/** @typedef {{ key: string, value: string, line: number, kind: 'scalar' | 'clear' | 'written' | 'digest' }} Key */
/** @typedef {{ found: boolean, value: unknown }} Lookup */

const DIGEST = /^sha256:[0-9a-f]{64}$/;
const LINE_END = /\r\n|\r|\n/;
const SKILL = /(?:^|\/)SKILL\.md$/;
const BOM = '\uFEFF';
const NOT_PLAIN = /^(?:["'[\]{}|>&*!%@`#,]|[-?:](?:[ \t]|$))/;

/**
 * @param {() => unknown} parseIt
 * @returns {Record<string, unknown> | null} the mapping the processor reads, or null where it throws or reads another node
 */
function mappingOr(parseIt) {
  try {
    const doc = parseIt();
    return doc !== null && typeof doc === 'object' && !Array.isArray(doc) ? /** @type {Record<string, unknown>} */ (doc) : null;
  } catch {
    return null;
  }
}

/** @param {string} header @returns {Reading[]} */
const readings = (header) => [
  { name: 'yaml', doc: mappingOr(() => parse(header, { schema: 'failsafe', logLevel: 'error' })) },
  { name: 'js-yaml', doc: mappingOr(() => load(header, { schema: FAILSAFE_SCHEMA })) },
];

/**
 * The lines of a skill file's header, or null where it has none (3.1: a byte order mark at offset 0 is skipped).
 * @param {string} text
 * @returns {string[] | null}
 */
function headerLines(text) {
  const lines = (text.startsWith(BOM) ? text.slice(1) : text).split(LINE_END);
  const close = lines.indexOf('---', 1);
  return lines[0] === '---' && close > 0 ? lines.slice(1, close) : null;
}

/** @param {unknown} value @returns {string | null} the content of a scalar (an empty node is the empty text), or null */
const scalarOf = (value) => {
  if (value === null) return '';
  return typeof value === 'string' ? value : null;
};

/** @param {unknown} value @returns {string} the value as a sentence shows it */
const shown = (value) => (value === undefined ? 'no scalar' : JSON.stringify(value));

/**
 * How the scanner gave a `meta` value: a digest of rule 4 (unless the header holds that very text); the text of the
 * key's line as written after its colon, by rule 3 (a flow collection, or a scalar that does not follow its form),
 * which starts with a character no plain scalar starts with, while the content of a quoted or block scalar of rule 1
 * is never its own written form; else a scalar of rule 1.
 * @param {string} value
 * @param {string} lineText the line of the key
 * @param {string} header
 * @returns {Key['kind']}
 */
function metaKind(value, lineText, header) {
  if (DIGEST.test(value) && !header.includes(value)) return 'digest';
  if (!NOT_PLAIN.test(value)) return 'scalar';
  for (let at = lineText.indexOf(value); at > 0; at = lineText.indexOf(value, at + 1)) {
    const after = lineText.slice(at + value.length);
    const rest = after.replace(/^[ \t]+/, '');
    const endsLine = rest === '' || (rest !== after && rest.startsWith('#'));
    if (endsLine && /:[ \t]*$/.test(lineText.slice(0, at))) return 'written';
  }
  return 'scalar';
}

/**
 * The keys the scanner gave for the skill file at `path`, from the facts; null where the header is refused (E250).
 * @param {unknown[][]} facts
 * @param {string} path
 * @param {string[]} lines the lines of the header
 * @returns {Key[] | null}
 */
function scannerKeys(facts, path, lines) {
  const address = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.';
  const header = lines.join('\n');
  if (facts.some((f) => f[0] === 'finding' && f[1] === 'E250' && f[2] === path)) return null;
  const harness = new Set(facts.filter((f) => f[0] === 'finding' && f[1] === 'N413' && f[2] === path).map((f) => f[3]));
  /** @type {Key[]} */
  const keys = [];
  for (const [relation, at, key, value, line] of /** @type {Array<[string, string, string, string, number]>} */ (facts)) {
    if (at !== address) continue;
    if (relation === 'field' && (key === 'name' || key === 'description')) keys.push({ key, value, line, kind: 'scalar' });
    else if (relation === 'meta') {
      const lineText = lines[line - 2] ?? '';
      // A key of a harness written as a mapping gives the digest of rule 4, as an opaque block does (clause (g)).
      const given = metaKind(value, lineText, header);
      const kind = harness.has(key) && !/^[ \t]/.test(lineText) && given !== 'digest' ? 'clear' : given;
      keys.push({ key, value, line, kind });
    }
  }
  return keys;
}

/**
 * The value a processor reads at a key of the scanner: a key in column 1 by its name, a sub-key `<key>.<sub>` of rule
 * 2 (its line is indented) by the first cut at a full stop that names a mapping holding the sub-key.
 * @param {Record<string, unknown>} doc
 * @param {Key} key
 * @param {boolean} sub
 * @returns {Lookup}
 */
function lookup(doc, key, sub) {
  if (!sub) return { found: Object.hasOwn(doc, key.key), value: doc[key.key] };
  for (let i = key.key.indexOf('.'); i > 0; i = key.key.indexOf('.', i + 1)) {
    const parent = doc[key.key.slice(0, i)];
    const name = key.key.slice(i + 1);
    if (Object.hasOwn(doc, key.key.slice(0, i)) && parent !== null && typeof parent === 'object' && Object.hasOwn(parent, name)) {
      return { found: true, value: /** @type {Record<string, unknown>} */ (parent)[name] };
    }
  }
  return { found: false, value: undefined };
}

/**
 * What a processor reads at a key, as the scanner would give it: a scalar's content; for a key of a harness also a
 * sequence of scalars joined by a comma and a space (clause (g)); null for any other node or no node.
 * @param {Lookup} found
 * @param {Key['kind']} kind
 * @returns {string | null}
 */
function contentOf(found, kind) {
  if (!found.found) return null;
  const value = found.value;
  if (kind === 'clear' && Array.isArray(value)) {
    const items = value.map(scalarOf);
    return items.every((item) => item !== null) ? items.join(', ') : null;
  }
  return scalarOf(value);
}

/**
 * Compares one key of the scanner with each processor that accepts the header.
 * @param {string} id
 * @param {Key} key
 * @param {Reading[]} reads
 * @param {boolean} sub
 * @returns {{ compared: boolean, failure: string | null, safeMiss: boolean }}
 */
function compareKey(id, key, reads, sub) {
  const accepted = reads.filter((r) => r.doc !== null);
  const contents = accepted.map((r) => contentOf(lookup(/** @type {Record<string, unknown>} */ (r.doc), key, sub), key.kind));
  if (key.kind === 'written' || key.kind === 'digest') {
    return { compared: false, failure: null, safeMiss: contents.some((c) => c !== null) };
  }
  const differs = contents.some((c) => c !== key.value);
  const said = reads.map((r) => {
    const content = r.doc === null ? null : contents[accepted.indexOf(r)];
    return `${r.name} reads ${r.doc === null ? 'nothing (it refuses the header)' : shown(content ?? undefined)}`;
  });
  const failure = differs ? `${id}: at key \`${key.key}\` (line ${key.line}) the scanner reads ${shown(key.value)}, ${said.join(', ')}` : null;
  return { compared: accepted.length > 0, failure, safeMiss: false };
}

/**
 * Two processors that both accept the header and read a top key differently (an empty node is the empty text).
 * @param {string} id
 * @param {Reading[]} reads
 * @returns {string[]}
 */
function processorsDiffer(id, reads) {
  const [a, b] = reads;
  if (a.doc === null || b.doc === null) return [];
  /** @param {unknown} v @returns {string} */
  const canon = (v) => JSON.stringify(v, (_k, x) => (x === null ? '' : x)) ?? 'nothing';
  const docA = a.doc;
  const docB = b.doc;
  const keys = [...new Set([...Object.keys(docA), ...Object.keys(docB)])];
  return keys
    .filter((k) => canon(docA[k]) !== canon(docB[k]))
    .map((k) => `${id}: ${a.name} and ${b.name} read key \`${k}\` differently (${canon(docA[k])}, ${canon(docB[k])}); the 1.2.2 grammar arbitrates`);
}

/**
 * The differential of family `h`: every vector whose id starts with `h:`, each of its skill files.
 * @param {Encoded[]} vectors files as base64, facts as the reader wrote them
 * @returns {Result}
 */
export function differential(vectors) {
  /** @type {Result} */
  const result = { compared: 0, agree: 0, safeMisses: 0, failures: [] };
  for (const vector of vectors.filter((v) => v.id.startsWith('h:'))) {
    const facts = vector.facts.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l));
    for (const [path, base64] of Object.entries(vector.files)) {
      const lines = SKILL.test(path) ? headerLines(Buffer.from(base64, 'base64').toString('utf8')) : null;
      if (lines !== null) compareFile(vector.id, facts, path, lines, result);
    }
  }
  return result;
}

/**
 * @param {string} id
 * @param {unknown[][]} facts
 * @param {string} path
 * @param {string[]} lines
 * @param {Result} result
 */
function compareFile(id, facts, path, lines, result) {
  const reads = readings(lines.map((l) => `${l}\n`).join(''));
  result.failures.push(...processorsDiffer(id, reads));
  for (const key of scannerKeys(facts, path, lines) ?? []) {
    const sub = /^[ \t]/.test(lines[key.line - 2] ?? '');
    const one = compareKey(id, key, reads, sub);
    if (one.safeMiss) result.safeMisses++;
    if (!one.compared) continue;
    result.compared++;
    if (one.failure === null) result.agree++;
    else result.failures.push(one.failure);
  }
}

/**
 * The test that must fail first: a header that the two processors read differently, an escaped line break followed
 * by an empty line in a double-quoted `description`. YAML 1.2.2 (production 113, s-double-escaped) keeps the empty
 * line as a line feed, which the scanner gives; `yaml` folds it to a space and `js-yaml` drops it.
 * @returns {string[]} the failures of the differential on that one vector
 */
export function mustFail() {
  const skill = '---\nname: s\ndescription: "Plan\\\n\n  the week"\n---\n# S\n';
  const files = new Map([['AGENTS.md', '# Hut\nBASE: 2.0.\n'], ['s/SKILL.md', skill]].map(([p, t]) => [p, Buffer.from(t)]));
  const suite = loadSuite(fileURLToPath(new URL('../../suite', import.meta.url)));
  const { facts } = read({ files, other: [], dots: [] }, suite);
  const encoded = Object.fromEntries([...files].map(([p, b]) => [p, b.toString('base64')]));
  return differential([{ id: 'h:must-fail', files: encoded, facts }]).failures;
}
