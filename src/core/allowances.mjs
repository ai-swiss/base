// Allowances to execute (CONCEPTION 4.4). An allowance line is one line of JSON,
// `["allow", <root>, <subject>, <date>, [[<address>, <digest>], ...]]`: the real path of a folder's root, what the
// person said yes to (one tool's address, or a grant in canonical form), the day of the machine, and the tools the line
// covers with their digest d(t) on that day. One test, L, decides: a line lists a tool when its root is this root and
// it holds the pair (address, d(t) computed now). So a line never widens after its date, and a tool whose bytes moved
// is asked for again.
//
// The file is `allowances.jsonl` in the user's configuration directory, or the file `--allowances` names; it lies
// outside every root, so no folder that was cloned or received can carry a yes. It is written like the user record
// (met.mjs): temporary file, sync, compare with the digest read at the start, rename.

import { existsSync, lstatSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { realPath } from './paths.mjs';
import { userConfigDir } from './config.mjs';
import { RefusalError, refusalWithHint } from './envelope.mjs';
import { sha256Hex } from './hash.mjs';
import { toolDigest } from './m/effect.mjs';
import { rewriteRecordFile } from './met.mjs';
import { isPathAtOrBelowRoot } from './paths.mjs';
import { assertExistingAncestorsSafe, readOwnedBytesNoFollow } from './owned-file.mjs';
import { parseStrictJson } from './safe-json.mjs';

/** @typedef {{ root: string, subject: string, date: string, pairs: Map<string, string>, lineNo: number, raw?: string }} Allowance */

const DIGEST = /^sha256:[0-9a-f]{64}$/;

/** The allowance file: the one `--allowances` names (resolved from the working folder), else the user's. */
export function allowancesFile(given = null, env = process.env) {
  return given ? resolve(given) : join(userConfigDir(env), 'allowances.jsonl');
}

/** The real path of a file that may not exist yet: the real path of its nearest existing ancestor, then the rest. */
function realPathOf(file) {
  const rest = [];
  let p = resolve(file);
  while (!existsSync(p)) {
    const up = dirname(p);
    if (up === p) break;
    rest.unshift(p.slice(up.length).replace(/^[/\\]/, ''));
    p = up;
  }
  return join(realPath(p), ...rest);
}

/** Whether a value has the shape of an allowance line. @param {unknown} v @returns {v is [string, string, string, string, Array<[string, string]>]} */
function isAllowanceLine(v) {
  return Array.isArray(v) && v.length === 5 && v[0] === 'allow' && typeof v[1] === 'string' && typeof v[2] === 'string'
    && typeof v[3] === 'string' && Array.isArray(v[4])
    && v[4].every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string' && DIGEST.test(p[1]));
}

/**
 * The allowance file read for one root: its digest at the start of the call (for the write), every line as it was
 * read, and the lines of this root. A file at or below the real path of the root is R07 `inside the root`; a line that
 * is no JSON is R07 `not JSON`, one of another shape R07 `type`, each with the file and the line number.
 * @param {string} file @param {string} realRoot
 */
export function readAllowances(file, realRoot) {
  assertExistingAncestorsSafe(file, file, 'R07');
  let real;
  try {
    real = realPathOf(file);
  } catch {
    throw new RefusalError('R07', 'file not read', file);
  }
  if (isPathAtOrBelowRoot(real, realRoot)) throw new RefusalError('R07', 'inside the root', file);
  let exists = true;
  try {
    lstatSync(file);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err)?.code === 'ENOENT') exists = false;
    else throw new RefusalError('R07', 'file not read', file);
  }
  if (!exists) return { file, digest: 'absent', lines: [], mine: [] };
  const bytes = readOwnedBytesNoFollow(file, file, 'R07');
  const digest = sha256Hex(bytes);
  const raw = bytes.toString('utf8').split('\n');
  /** @type {Allowance[]} */
  const mine = [];
  /** @type {Array<{ raw: string, root: string | null, subject: string | null }>} */
  const lines = [];
  raw.forEach((text, i) => {
    if (text === '') return;
    let v;
    try {
      v = parseStrictJson(text);
    } catch {
      throw new RefusalError('R07', 'not JSON', `${file}: line ${i + 1}`);
    }
    if (!isAllowanceLine(v)) throw new RefusalError('R07', 'type', `${file}: line ${i + 1}`);
    lines.push({ raw: text, root: v[1], subject: v[2] });
    if (v[1] === realRoot) mine.push({ root: v[1], subject: v[2], date: v[3], pairs: new Map(v[4]), lineNo: i + 1, raw: text });
  });
  return { file, digest, lines, mine };
}

/** Test L: the line of this root that holds the pair (address, digest), preferring one whose subject is the tool. */
export function lineListing(mine, address, digest) {
  const listing = mine.filter((l) => l.pairs.get(address) === digest);
  return listing.find((l) => l.subject === address) ?? listing[0] ?? null;
}

/** The line of a subject for this root, or null. */
export function lineOfSubject(mine, subject) {
  return mine.find((l) => l.subject === subject) ?? null;
}

/** The UTC calendar date, `YYYY-MM-DD` (X235: never local time). */
export function today(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/** The text of an allowance line, without its line feed, as the file holds it. @param {string} realRoot @param {string} subject @param {string} date @param {Array<[string, string]>} pairs */
export function allowanceLine(realRoot, subject, date, pairs) {
  return JSON.stringify(['allow', realRoot, subject, date, pairs]);
}

/**
 * Write the line of a subject (replacing the line this root had for it) or, with `line` null, remove it. The file is
 * compared with the digest read at the start; a file changed meanwhile is R05 `changed since shown`, argument the file.
 * A file or a folder the system does not let the program write is R04 `not read`, argument the file, with the hint
 * `hint not written`, never a defect of the program. Once the file is written, a folder that cannot be synced refuses
 * nothing: the return is false, and the call says that the write was made with its durability not confirmed.
 * @param {{ file: string, digest: string, lines: Array<{ raw: string, root: string | null, subject: string | null }> }} read
 * @param {string} realRoot @param {string} subject @param {string | null} line the text allowanceLine gives, or null
 * @returns {boolean} whether the folder of the file was synced after the write
 */
export function writeAllowance(read, realRoot, subject, line) {
  const kept = read.lines.filter((l) => !(l.root === realRoot && l.subject === subject)).map((l) => l.raw);
  if (line !== null) kept.push(line);
  try {
    return rewriteRecordFile(read.file, read.digest, kept.length ? `${kept.join('\n')}\n` : '');
  } catch (err) {
    if (err instanceof RefusalError) throw err;
    throw refusalWithHint('R04', 'not read', read.file, 'hint not written');
  }
}

/** The files of the code closure of a tool, from the facts: the script (edge `runs`) and the files beside it. */
export function closureOf(facts, address) {
  const edges = (facts.edgesFrom.get(address) || []).filter((e) => e.label === 'runs' || e.label === 'beside');
  return [...new Set(edges.map((e) => e.to))].map((path) => {
    const f = facts.files.get(path);
    if (!f) throw new Error(`allowances.mjs: the facts name ${path} in the code of ${address} and hold no file line for it`);
    return { path, size: Number(f.size), digest: f.digest };
  });
}

/**
 * The digest of a tool, d(t), on the state the facts describe: its address, the digest of its section (the digest of
 * its `object` line) and the digest of each file of its code closure.
 */
export function digestOfTool(facts, address) {
  const obj = facts.objects.get(address);
  if (!obj || !DIGEST.test(obj.digest)) throw new Error(`allowances.mjs: the facts hold no object line with a digest for the tool ${address}`);
  return toolDigest(address, obj.digest.slice(7), closureOf(facts, address).map((f) => ({ path: f.path, hex: f.digest.slice(7) })));
}
