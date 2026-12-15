// What the cases of the converter from line 1 share (test/test-from-1.mjs, test/cases/paths-containment.mjs): a folder
// written from a map of texts, a call of the converter and the person's yes to it, its report read from JSON, the
// facts of a folder, and the digest of a tree.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { REPO_ROOT, runBase, runNode } from './harness.mjs';
import { witnessForm } from '../../src/core/witness.mjs';

export const FROM1_BIN = join(REPO_ROOT, 'dist', 'base-from-1.mjs');

/**
 * The result of the converter (program §9.1, Output), as its JSON form gives it.
 * @typedef {object} Report
 * @property {number} files_read
 * @property {number} files_carried
 * @property {number} files_not_carried
 * @property {number} files_written
 * @property {Array<{ before: string, after: string, what: string }>} carried
 * @property {Array<{ number: number, kind: number, after: string | null, text: string }>} questions
 * @property {Array<{ before: string, reason: string }>} not_carried
 * @property {Array<{ path: string, lines: number | null, digest: string }>} files
 * @property {number} follows_written
 * @property {Array<{ face: string, line: number, package: string, pinned: string, now: string, repinned: string }>} pins
 * @property {number} records_now_predate_it
 * @property {'yes' | 'no'} written
 * @property {string} in_force
 * @property {Array<{ path: string, code: string }>} not_flushed
 * @property {string} witness
 * @property {string | null} next
 * @property {string | null} patch
 */

/**
 * A folder written from a map of paths to texts.
 * @param {string} dir @param {Record<string, string>} files
 * @returns {string} the folder
 */
export function writeTree(dir, files) {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text, 'utf8');
  }
  return dir;
}

/**
 * One call of the converter, from a working folder.
 * @param {string[]} args @param {string} cwd
 */
export function convert(args, cwd) {
  return runNode(FROM1_BIN, args, { cwd });
}

/**
 * The report of a call made with `--json`.
 * @param {{ stdout: string }} call
 * @returns {Report}
 */
export function reportOf(call) {
  return JSON.parse(call.stdout).result;
}

/**
 * A conversion and the person's yes: the first call prints the whole new folder and its witness and writes nothing;
 * the same call with `--expect <witness>` writes it, and is returned, in the form `args` asks (text or JSON).
 * @param {string[]} args @param {string} cwd
 */
export function convertAndKeep(args, cwd) {
  const out = join(cwd, args[args.indexOf('--out') + 1]);
  const shown = convert([...args.filter((a) => a !== '--json'), '--json'], cwd);
  assert.equal(shown.status, 0, shown.stdout + shown.stderr);
  const res = reportOf(shown);
  assert.equal(res.written, 'no');
  assert.ok(!existsSync(out), 'the first call writes nothing');
  assert.match(res.witness, witnessForm('v3'));
  const kept = convert([...args, '--expect', res.witness], cwd);
  assert.equal(kept.status, 0, kept.stdout + kept.stderr);
  return kept;
}

/**
 * The facts of a folder, one line each, as `base facts` prints them.
 * @param {string} dir
 * @returns {string[][]}
 */
export function factsOf(dir) {
  const r = runBase(['-C', dir, 'facts']);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim().split('\n').map((l) => JSON.parse(l));
}

/**
 * The digest of every path and byte below a folder, to show that a call changed nothing there.
 * @param {string} dir
 */
export function treeDigest(dir) {
  const h = createHash('sha256');
  /** @param {string} d @param {string} prefix */
  const walk = (d, prefix) => {
    for (const e of readdirSync(d).sort()) {
      const abs = join(d, e);
      const rel = `${prefix}/${e}`;
      if (lstatSync(abs).isDirectory()) walk(abs, rel);
      else h.update(`${rel}\0`).update(readFileSync(abs)).update('\0');
    }
  };
  walk(dir, '');
  return h.digest('hex');
}

/**
 * The block of a list in the text form: its line `<name>: <n>` and its n entries.
 * @param {string} stdout @param {string} name
 */
export function listBlock(stdout, name) {
  const lines = stdout.split('\n');
  const i = lines.findIndex((l) => l.startsWith(`${name}: `));
  assert.notEqual(i, -1, `no list ${name}`);
  const n = Number(lines[i].slice(name.length + 2));
  return lines.slice(i, i + 1 + n);
}

/**
 * The rows of a list of an answer, each an object read by the names its `columns` give (program 2.2).
 * @param {{ result: Record<string, any>, columns: Record<string, string[]> | null }} env @param {string} member
 * @returns {Record<string, any>[]}
 */
export function rowsOf(env, member) {
  const rows = env.result?.[member];
  assert.ok(Array.isArray(rows), `the answer gives no list for ${member}`);
  if (rows.length === 0 || (typeof rows[0] === 'object' && rows[0] !== null && !Array.isArray(rows[0]))) return rows;
  const names = env.columns?.[member];
  assert.ok(Array.isArray(names), `the answer gives no columns for ${member}`);
  return rows.map((/** @type {any[]} */ row) => Object.fromEntries(names.map((n, i) => [n, row[i]])));
}

/**
 * The refusal of an answer by the names of its four members (program 2.4: code, cause, message, argument), or null.
 * @param {{ refusal: any }} env
 */
export function refusalOf(env) {
  if (!env.refusal) return null;
  if (!Array.isArray(env.refusal)) return env.refusal;
  const [code, cause, message, argument] = env.refusal;
  return { code, cause, message, argument };
}

/**
 * A module to load with `node --import` before the converter: it notes each flush in the file `FSYNC_LOG` names
 * (`<file|folder> <access> <path>`, access `rw` or `r`), and answers as a file system does where `FSYNC_MODE` asks:
 * `windows` refuses a flush through a handle with no write access (EPERM, as FlushFileBuffers does) and the opening
 * of a folder (EISDIR); `folders` refuses the flush of every folder (EINVAL, as some network and FUSE mounts do);
 * `after` refuses the flush of every folder outside the staging folder (EIO).
 * @param {string} dir the folder that holds the module @returns {string} its path
 */
export function fsyncProbe(dir) {
  const file = join(dir, 'fsync-probe.mjs');
  writeFileSync(file, [
    "import fs from 'node:fs';",
    "import { syncBuiltinESMExports } from 'node:module';",
    'const { O_ACCMODE = 3, O_RDONLY = 0 } = fs.constants;',
    'const open = fs.openSync, sync = fs.fsyncSync, stat = fs.statSync, mode = process.env.FSYNC_MODE ?? "";',
    'const opened = new Map();',
    "const fail = (code) => { throw Object.assign(new Error(`${code}: flush refused by the probe`), { code, syscall: 'fsync' }); };",
    'fs.openSync = (p, flags = "r", ...rest) => {',
    '  let folder = false;',
    '  try { folder = stat(p).isDirectory(); } catch { folder = false; }',
    "  if (mode === 'windows' && folder) throw Object.assign(new Error('EISDIR: illegal operation on a directory, open'), { code: 'EISDIR', syscall: 'open' });",
    "  const readOnly = typeof flags === 'number' ? (flags & O_ACCMODE) === O_RDONLY : flags === 'r';",
    '  const fd = open(p, flags, ...rest);',
    '  opened.set(fd, { p: String(p), folder, readOnly });',
    '  return fd;',
    '};',
    'fs.fsyncSync = (fd) => {',
    '  const o = opened.get(fd);',
    "  if (o && process.env.FSYNC_LOG) fs.appendFileSync(process.env.FSYNC_LOG, `${o.folder ? 'folder' : 'file'} ${o.readOnly ? 'r' : 'rw'} ${o.p}\\n`);",
    "  if (o && mode === 'windows' && !o.folder && o.readOnly) fail('EPERM');",
    "  if (o && mode === 'folders' && o.folder) fail('EINVAL');",
    "  if (o && mode === 'after' && o.folder && !o.p.includes('.tmp-')) fail('EIO');",
    '  return sync(fd);',
    '};',
    'syncBuiltinESMExports();',
  ].join('\n') + '\n');
  return file;
}
