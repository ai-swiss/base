// What the suites of the answer forms read from Part 1 of the program text (specs/program.md): the member tables of
// the operations (I.5), and the hut, the vector `text:3` of the format's suite written out as files (I.1).

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { splitProgram } from '../../scripts/program-parts.mjs';
import { REPO_ROOT, giveAgreement } from './harness.mjs';

const PROGRAM = join(REPO_ROOT, 'specs', 'program.md');

/** The text of Part 1, read once. @type {string | null} */
let _part1 = null;
function part1Text() {
  if (_part1 === null) _part1 = splitProgram(readFileSync(PROGRAM, 'utf8')).part1;
  if (typeof _part1 !== 'string' || _part1 === '') throw new Error('specs/program.md: Part 1 could not be split out (node scripts/program-parts.mjs says why)');
  return _part1;
}

/**
 * The members of the result of an operation, in the order of its table in Part 1: top to bottom, and left to right
 * within a row (I.4.1, The bytes). The table is the first of the section `### I.5.<n> \`<operation>\`` whose header
 * starts with `| Member |`.
 * @param {string} operation
 * @returns {string[]}
 */
function membersOf(operation) {
  const text = part1Text();
  const start = text.search(new RegExp(`^### I\\.5\\.\\d+ \`${operation}\`$`, 'm'));
  if (start < 0) throw new Error(`specs/program.md, Part 1: no section ### I.5.<n> \`${operation}\``);
  const rest = text.slice(start);
  const end = rest.slice(4).search(/^##+ /m);
  const section = end < 0 ? rest : rest.slice(0, end + 4);
  const lines = section.split('\n');
  const head = lines.findIndex((l) => l.startsWith('| Member |'));
  if (head < 0) throw new Error(`specs/program.md, Part 1, I.5 \`${operation}\`: no table whose header starts with | Member |`);
  const members = [];
  for (const line of lines.slice(head + 2)) {
    if (!line.startsWith('|')) break;
    const first = line.split('|')[1];
    for (const m of first.matchAll(/`([^`]+)`/g)) members.push(m[1]);
  }
  if (members.length === 0) throw new Error(`specs/program.md, Part 1, I.5 \`${operation}\`: the member table names no member`);
  return members;
}

/** @type {Set<string> | null} */
let _product = null;
/**
 * The product-level optional members that the program text names under "Present or `null`": a result holds them only
 * where its operation computes them, beside the members of its table in Part 1.
 * @returns {Set<string>}
 */
function productMembers() {
  if (_product !== null) return _product;
  const sentence = /Product-level optional members \(([^)]+)\)/.exec(readFileSync(PROGRAM, 'utf8'));
  if (sentence === null) throw new Error('specs/program.md: no sentence "Product-level optional members (...)" under "Present or `null`"');
  _product = new Set([...sentence[1].matchAll(/`([^`]+)`/g)].map((m) => m[1]));
  return _product;
}

/**
 * The members of a result before the product-level optional members that end it: those a member table of Part 1, or
 * its register `suite-interface/results.tsv`, lists. A product member among them stays, and is then out of its place.
 * @param {any} result
 * @returns {string[]}
 */
export function tableMembers(result) {
  const product = productMembers();
  const keys = result && typeof result === 'object' ? Object.keys(result) : [];
  let end = keys.length;
  while (end > 0 && product.has(keys[end - 1])) end--;
  return keys.slice(0, end);
}

/**
 * Whether the keys of a result are the members of Part 1 in their order, followed by product-level optional members
 * only; the message names both lists.
 * @param {string} operation @param {any} result
 * @returns {string | null} what differs, or null
 */
export function formProblem(operation, result) {
  const want = membersOf(operation);
  const allGot = result && typeof result === 'object' ? Object.keys(result) : [];
  const got = tableMembers(result);
  if (want.join(' ') === got.join(' ')) return null;
  const missing = want.filter((m) => !got.includes(m));
  const extra = got.filter((m) => !want.includes(m));
  return `the result of ${operation} is not in the form of Part 1 (I.5): missing ${JSON.stringify(missing)}, beside it ${JSON.stringify(extra)}; order wanted ${want.join(' ')}, then product members (${[...productMembers()].join(', ')}) only; got ${allGot.join(' ')}`;
}

/** @type {string[]} */
const copies = [];
process.on('exit', () => {
  for (const d of copies) rmSync(d, { recursive: true, force: true });
});

/**
 * A fresh copy of the hut (I.1): the vector `text:3` of `suite/vectors.jsonl.gz`, its member `files` written out,
 * each value decoded from base64. With `agreed`, the hut after `change` and the `keep` of its witness.
 * @param {{ agreed?: boolean }} [opts]
 * @returns {string} the folder
 */
export function hut({ agreed = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'base-hut-'));
  copies.push(dir);
  const line = gunzipSync(readFileSync(join(REPO_ROOT, 'suite', 'vectors.jsonl.gz')))
    .toString('utf8')
    .split('\n')
    .find((l) => l.includes('"id":"text:3"'));
  if (!line) throw new Error('suite/vectors.jsonl.gz holds no vector text:3 (the hut of Part 1, I.1)');
  const v = JSON.parse(line);
  for (const [p, b] of Object.entries(v.files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), Buffer.from(/** @type {string} */ (b), 'base64'));
  }
  if (agreed) giveAgreement(dir);
  return dir;
}
