// What the server reads of the allowances: the file named by `serve --allowances <file>`, read once at start, and the
// lines of it whose root is a served folder. The server takes no other allowance: none from its command line, none
// from a call. A tool the lines do not cover is refused with the line that would cover it, for whoever starts the
// server to add (CONCEPTION 4.4, The allowance file; addendum of 3 Dec 2026, item 5).
//
// An allowance line is `["allow", <root>, <subject>, <date>, [[<address>, <digest>], ...]]`: the real path of the
// folder's root, what the person said yes to (an address or a grant), the day it was given, and each tool it covers
// with the digest d(t) of that tool when it was given. A line lists a tool when its root is this root and it holds
// the pair (address, d(t) computed now): equality of digests, so a line never widens after its date.

import { resolve } from 'node:path';
import { digestOfTool } from '../core/allowances.mjs';
import { RefusalError } from '../core/envelope.mjs';
import { isPathAtOrBelowRoot, resolveRealpath } from '../core/paths.mjs';
import { readOwnedFileNoFollow } from '../core/owned-file.mjs';
import { parseStrictJson } from '../core/safe-json.mjs';

const DIGEST = /^sha256:[0-9a-f]{64}$/;

/**
 * @typedef {[string, string, string, string, Array<[string, string]>]} AllowanceLine
 */

/**
 * Whether a parsed JSON value has the shape of an allowance line.
 * @param {unknown} v
 * @returns {v is AllowanceLine}
 */
function isAllowanceLine(v) {
  if (!Array.isArray(v) || v.length !== 5 || v[0] !== 'allow') return false;
  const [, root, subject, date, pairs] = v;
  if (typeof root !== 'string' || root === '' || typeof subject !== 'string' || subject === '' || typeof date !== 'string') return false;
  return Array.isArray(pairs) && pairs.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && p[0] !== '' && typeof p[1] === 'string' && DIGEST.test(p[1]));
}

/**
 * The lines of the allowance file whose root is the real path of a served folder, by that real path. The file is
 * read once. A file that cannot be read is R07 `file not read`; one at or below a served root is R07 `inside the root`
 * (a received folder never allows its own tools); a line that is no JSON is R07 `not JSON`, one of another shape R07
 * `type`, each with the file and the line number. A line of another root is kept by nobody and refuses nothing.
 * @param {string} file the path as given, counted from `standDir`
 * @param {string} standDir
 * @param {string[]} roots the real paths of the served folders
 * @returns {Map<string, import('../core/allowances.mjs').Allowance[]>} the lines of each served root, in the form the run
 *   clause reads (src/core/allowances.mjs), each with its line number in the file
 */
export function readServeAllowances(file, standDir, roots) {
  const abs = resolve(standDir, file);
  const text = readOwnedFileNoFollow(abs, file, 'R07');
  const real = resolveRealpath(abs);
  for (const root of roots) {
    if (isPathAtOrBelowRoot(real, root)) throw new RefusalError('R07', 'inside the root', file);
  }
  /** @type {Map<string, import('../core/allowances.mjs').Allowance[]>} */
  const byRoot = new Map(roots.map((r) => [r, []]));
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  lines.forEach((line, i) => {
    let value;
    try {
      value = parseStrictJson(line);
    } catch {
      throw new RefusalError('R07', 'not JSON', `${file}:${i + 1}`);
    }
    if (!isAllowanceLine(value)) throw new RefusalError('R07', 'type', `${file}:${i + 1}`);
    const kept = byRoot.get(value[1]);
    if (kept) kept.push({ root: value[1], subject: value[2], date: value[3], pairs: new Map(value[4]), lineNo: i + 1 });
  });
  return byRoot;
}

/**
 * d(t), the digest of a tool as the facts give it: its section, by the digest of its object, and every file of its
 * code closure, the script and the files beside it (CONCEPTION 3.5).
 * @param {any} facts @param {string} address
 * @returns {string | null} null for an address that names no tool
 */
export function toolDigestOf(facts, address) {
  const obj = facts.objects.get(address);
  if (!obj || obj.kind !== 'tool' || !DIGEST.test(obj.digest)) return null;
  // One d(t) for every door: the one the run clause computes (src/core/allowances.mjs).
  return digestOfTool(facts, address);
}

/**
 * Whether a line of this root lists the tool with these bytes (test L).
 * @param {import('../core/allowances.mjs').Allowance[]} lines @param {string} address @param {string} digest
 */
export function lineLists(lines, address, digest) {
  return lines.some((l) => l.pairs.get(address) === digest);
}
