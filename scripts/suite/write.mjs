// The forms the generator writes: a line of vectors.jsonl, a history file of the suite, a vector of a new family,
// and the counts of a suite folder that its MANIFEST states.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { cmpBytes } from '../../src/core/order.mjs';

/**
 * @typedef {{ id: string, clause: string, class: 'facts' | 'delivery', files: Record<string, string | Buffer>, other?: string[], dots?: string[] }} NewVector
 * @typedef {import('./regenerate.mjs').Reader} Reader
 */

/** The members of a vector in the order a line writes them. */
const MEMBERS = ['blind', 'blind_delivery', 'class', 'clause', 'dots', 'facts', 'files', 'id', 'other', 'pages', 'pages_blind', 'was'];

/**
 * One line of vectors.jsonl: the members in one order, so the same suite gives the same bytes.
 * @param {Record<string, unknown>} v
 * @returns {string}
 */
export function lineOf(v) {
  const extra = Object.keys(v).filter((k) => !MEMBERS.includes(k));
  if (extra.length > 0) throw new Error(`vector ${v.id}: no member ${extra.join(', ')} in a line of the suite`);
  return `${JSON.stringify(Object.fromEntries(MEMBERS.filter((k) => k in v).map((k) => [k, v[k]])))}\n`;
}

/**
 * A history file of the suite: a `#` line that says what it is, the columns, one row per line.
 * @param {string} what @param {string[]} columns @param {string[][]} rows
 * @returns {string}
 */
export function tsv(what, columns, rows) {
  for (const row of rows) {
    if (row.length !== columns.length || row.some((c) => /[\t\n\r]/.test(c))) throw new Error(`a row of "${what}" does not fit its columns: ${JSON.stringify(row)}`);
  }
  const sorted = rows.slice().sort((a, b) => cmpBytes(a.join('\t'), b.join('\t')));
  const body = sorted.map((r) => r.join('\t') + '\n').join('');
  return `# BASE format, edition 2.0: ${what}.\n${columns.join('\t')}\n${body}`;
}

/**
 * The pages of a state (format 3.10, the member `pages`): those a generator run at the root writes and, for each
 * package, the pages of the package read alone as a root, under the package's path. None for a state that is `none`.
 * @param {{ files: Map<string, Buffer>, other: string[], dots: string[] }} state @param {Reader} read
 * @param {{ facts: string, pages: () => Map<string, string> }} [done] the reading of the state, when it is at hand
 * @returns {Map<string, string>}
 */
export function pagesOf(state, read, done = read(state)) {
  if (/^\["state","none"/m.test(done.facts)) return new Map();
  const out = new Map(done.pages());
  // The outermost packages: a package's own packages are found when it is read alone, so each is read once.
  const mounted = done.facts.split('\n').filter((l) => l.startsWith('["edge"') && l.includes('"mounts"')).map((l) => String(JSON.parse(l)[3]));
  const packages = mounted.filter((k) => !mounted.some((o) => k.startsWith(`${o}/`)));
  for (const pkg of packages) {
    const inside = (/** @type {string} */ p) => p.startsWith(`${pkg}/`);
    const cut = (/** @type {string} */ p) => p.slice(pkg.length + 1);
    const alone = { files: new Map([...state.files].filter(([p]) => inside(p)).map(([p, b]) => [cut(p), b])), other: state.other.filter(inside).map(cut), dots: state.dots.filter(inside).map(cut) };
    for (const [p, s] of pagesOf(alone, read)) out.set(`${pkg}/${p}`, s);
  }
  return out;
}

/**
 * A vector of a new family, its facts and pages written by the new reader.
 * @param {NewVector} v @param {{ read: Reader }} ctx
 * @returns {Record<string, unknown>}
 */
export function familyVector(v, ctx) {
  if (!/^[a-z0-9]+:[!-~]+$/.test(v.id)) throw new Error(`a new vector has the id ${JSON.stringify(v.id)}: a family prefix, a colon and printable ASCII`);
  const files = new Map(Object.entries(v.files).map(([k, c]) => [k, typeof c === 'string' ? Buffer.from(c, 'utf8') : c]));
  const other = (v.other ?? []).slice().sort(cmpBytes);
  const dots = (v.dots ?? []).slice().sort(cmpBytes);
  const r = ctx.read({ files, other, dots });
  /** @type {Record<string, unknown>} */
  const out = {
    id: v.id, clause: v.clause, class: v.class, other, dots, facts: r.facts, blind: [], blind_delivery: [],
    files: Object.fromEntries([...files].sort(([a], [b]) => cmpBytes(a, b)).map(([k, b]) => [k, b.toString('base64')])),
  };
  const pages = pagesOf({ files, other, dots }, ctx.read, r);
  if (pages.size > 0) {
    out.pages = Object.fromEntries([...pages].sort(([a], [b]) => cmpBytes(a, b)).map(([k, s]) => [k, Buffer.from(s, 'utf8').toString('base64')]));
    out.pages_blind = [];
  }
  return out;
}

/**
 * The rows of a TSV file of the suite (its two head lines left out), or of a JSON lines file.
 * @param {string} dir @param {string} name
 */
function rowsOf(dir, name) {
  const lines = readFileSync(join(dir, name), 'utf8').split('\n').filter((l) => l !== '');
  return name.endsWith('.tsv') ? lines.slice(2) : lines;
}

/**
 * The counts of a suite folder, read from its files, in the names of the MANIFEST.
 * @param {string} dir
 * @returns {Map<string, number>}
 */
export function countsOf(dir) {
  const gz = join(dir, 'vectors.jsonl.gz');
  if (!existsSync(gz)) throw new Error(`${gz} is missing: run node scripts/suite/generate.mjs`);
  const vectors = gunzipSync(readFileSync(gz)).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return new Map([
    ['vectors', vectors.length],
    ['page vectors', vectors.filter((v) => 'pages' in v).length],
    ['maps that are no state', rowsOf(dir, 'nostate.jsonl').length],
    ['lines that are no vector', rowsOf(dir, 'notvectors.jsonl').length],
    ['cases of a tool', rowsOf(dir, 'tools.jsonl').length],
    ['cases of a name', rowsOf(dir, 'names.tsv').length],
    ['size vectors', vectors.filter((v) => /^s1[01]:size-/.test(v.id)).length],
    ['provisional vectors', vectors.filter((v) => Array.isArray(v.blind) && v.blind.length === 0).length],
    ['open vectors', vectors.filter((v) => 'readings' in v).length],
    ['retired vectors', rowsOf(dir, 'retired.tsv').length],
  ]);
}
