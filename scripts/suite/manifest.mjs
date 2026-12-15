// The MANIFEST of a suite edition (format 3.10, the last row of the table of files): the name of the edition; the
// digest of the format text (the program text and its Part 1 are named with no digest until they exist in their 2.0
// form); one line per file of the suite; the version of each character table; the counts. Written by the generator
// and read, strictly, by the conformance runner, which compares every line with the files.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const EDITION = '2.0-draft.1';
const TABLES = ['casefold.txt', 'ccc.txt', 'chars.txt', 'compose.txt', 'decomp.txt', 'ignorable.txt'];
const COUNTS = [
  'vectors', 'page vectors', 'maps that are no state', 'lines that are no vector', 'cases of a tool', 'cases of a name',
  'size vectors', 'provisional vectors', 'open vectors', 'retired vectors',
];
/** The program text: its 2.0 form, and the Part 1 that one command extracts, come with lots V5f and V5g. */
const NOT_YET = ['text none  specs/program.md', 'text none  specs/program.md, Part 1'];

/** @param {Buffer} bytes */
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The line of the MANIFEST that names the format text with its digest and size. @param {{ path: string, bytes: Buffer }} text */
const textLine = (text) => `text ${sha256(text.bytes)}  ${text.bytes.length}  ${text.path}`;

/**
 * The files of a suite folder that the MANIFEST lists: every file but the MANIFEST, and the decompressed
 * `vectors.jsonl` beside its `.gz`, in the order of their bytes.
 * @param {string} dir
 * @returns {Array<{ name: string, bytes: Buffer }>}
 */
export function suiteFiles(dir) {
  const names = readdirSync(dir).filter((n) => n !== 'MANIFEST').sort();
  const out = names.map((name) => ({ name, bytes: readFileSync(join(dir, name)) }));
  const gz = out.find((f) => f.name === 'vectors.jsonl.gz');
  if (gz && !names.includes('vectors.jsonl')) out.push({ name: 'vectors.jsonl', bytes: gunzipSync(gz.bytes) });
  return out.sort((a, b) => Buffer.compare(Buffer.from(a.name), Buffer.from(b.name)));
}

/**
 * The version of a character table: the greatest age in its lines.
 * @param {Buffer} bytes
 * @returns {string}
 */
function tableVersion(bytes) {
  let best = [0, 0, 0];
  for (const line of bytes.toString('utf8').split('\n')) {
    if (line === '' || line.startsWith('#')) continue;
    const age = line.slice(line.lastIndexOf(' ') + 1).split('.').map(Number);
    if (age.length === 3 && age.every(Number.isInteger) && (age[0] - best[0] || age[1] - best[1] || age[2] - best[2]) > 0) best = age;
  }
  return best.join('.');
}

/**
 * The text of the MANIFEST.
 * @param {{ dir: string, text: { path: string, bytes: Buffer }, counts: Map<string, number> }} at
 * @returns {string}
 */
export function manifestText({ dir, text, counts }) {
  const files = suiteFiles(dir);
  const missing = COUNTS.filter((c) => !counts.has(c));
  if (missing.length > 0) throw new Error(`MANIFEST: no count for ${missing.join(', ')}; the generator computes every count`);
  const lines = [
    `BASE conformance suite, edition ${EDITION}`,
    textLine(text),
    ...NOT_YET,
    ...files.map((f) => `${sha256(f.bytes)}  ${f.bytes.length}  ${f.name}`),
    ...TABLES.map((t) => `table ${t} ${tableVersion(/** @type {{ bytes: Buffer }} */ (files.find((f) => f.name === t)).bytes)}`),
    ...COUNTS.map((c) => `${c} ${counts.get(c)}`),
  ];
  return `${lines.join('\n')}\n`;
}

/**
 * The differences between the MANIFEST of a folder and what it would be now, each a sentence; empty when it holds.
 * @param {{ dir: string, text: { path: string, bytes: Buffer }, counts: Map<string, number> }} at
 * @returns {string[]}
 */
export function manifestDiffers(at) {
  const path = join(at.dir, 'MANIFEST');
  if (!existsSync(path)) return [`${path} is missing: run node scripts/suite/generate.mjs`];
  const have = readFileSync(path, 'utf8').split('\n');
  const want = manifestText(at).split('\n');
  const out = [];
  for (let i = 0; i < Math.max(have.length, want.length); i++) {
    if (have[i] !== want[i]) out.push(`MANIFEST line ${i + 1} is ${JSON.stringify(have[i] ?? null)}, the suite gives ${JSON.stringify(want[i] ?? null)}`);
  }
  return out;
}

/**
 * Whether the MANIFEST of a folder names the format text as it is now: its second line alone, so that a change of the
 * text is caught in milliseconds where manifestDiffers reads every file of the suite.
 * @param {{ dir: string, text: { path: string, bytes: Buffer } }} at
 * @returns {string[]} the difference as a sentence; empty when it holds
 */
export function manifestTextDiffers(at) {
  const path = join(at.dir, 'MANIFEST');
  if (!existsSync(path)) return [`${path} is missing: run node scripts/suite/generate.mjs`];
  const have = readFileSync(path, 'utf8').split('\n')[1];
  const want = textLine(at.text);
  return have === want ? [] : [`MANIFEST line 2 is ${JSON.stringify(have ?? null)}, the text gives ${JSON.stringify(want)}`];
}
