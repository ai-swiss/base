#!/usr/bin/env node
// BASE work ledger runner: keeps the state of a long or parallel piece of work in a ledger folder.
// A release asset of the guide with no dependency; its commands and checks are those of section 8.12 of the
// BASE program specification.
//
// It is one file on purpose: guide.change writes it into a skill folder, where a person runs it with `node prog.mjs`
// and reads it before trusting it, and where nothing installs or bundles anything. Its parts follow one another in
// this order: helpers and limits, Git, the lock, the shape of the data files, loading, rendering, the check, the
// dispatch, the commands (one entry each in COMMANDS, read by one option parser), the selftest, and the entry point.

import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync,
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// The limits of the runner. A child that outlives its limit is stopped and the call says so in one line.
const GIT_TIMEOUT_MS = 60000;
const RENDERER_TIMEOUT_MS = 60000;
// Closure 1 of 8.12: test_command runs under a limit of ten minutes.
const TEST_TIMEOUT_MS = 600000;
// Closure 5 of 8.12: `next --lite` prints under 2,048 bytes; the brief takes under 1,536 of them.
const NEXT_LITE_MAX_BYTES = 2048;

const ALLOWED_STATE_KEYS = new Set([
  'form', 'programme', 'created', 'vcs', 'seq', 'test_command', 'pages',
  'evidence', 'ignored_ok', 'names', 'superseded', 'max_lag_days',
  'state_words', 'lanes', 'items',
]);

const ALLOWED_ITEM_KEYS = new Set([
  'id', 'title', 'status', 'needs', 'blocked_by', 'decisions', 'writes',
  'weight', 'lane', 'lease', 'artifacts', 'left', 'source', 'test',
  'done_at', 'abandon_reason',
]);

// The lane rules that `init` copies when no templates/lane-rules.md sits beside the runner (a runner used
// outside its skill folder). The text is the template of the guide, word for word.
const DEFAULT_LANE_RULES = `# Lane rules

How several sessions work on one programme without stepping on each other. This page is information for the sessions that share the ledger. It tells no state: where the work stands is in the brief.

## One lane, one scope

A lane is one session, or one branch started by a session. It has an identifier and a scope: the paths it may write. Two lanes never share a path. The scope is written in the state when the lane is declared, and the check refuses a lane that wrote outside it.

## Claim before working

A lane takes an item with a claim, which holds a lease for a stated time, two hours unless said otherwise. A lane renews the lease of what it still works on. A lease that ran out is an orphan: the check names it, and any lane may take the item again after reading what the first lane noted.

## Findings are appended, never rewritten

Each lane appends its findings to the findings file, one line each, with its lane and the time. No lane changes or removes a line. Two lanes that append at once merge without conflict, because the file is merged by union and the order of its lines carries no meaning.

## The state has one writer at a time

The state is written by the runner alone, under a lock, to a temporary file that then takes the place of the old one. A lane that finds the lock taken waits and tries again; it never writes around it.

## When to run in parallel

Two ready items can run at once when the paths they write are disjoint and neither needs the other. Work whose parts depend on each other stays in one lane.

## A proof is a file

What proves a claim is the raw output of a test or a measurement, kept as a file in the folder of the lane. Nothing that proves lives in a temporary folder or in a folder that Git ignores. A test that pins a decided value carries the tag of that decision, the letter D and its number.

## The hand-back

A lane ends by handing back what it holds, with the files it produced and with what it did not do. The runner runs the tests itself; a lane never says that they pass. A lane that comes near a limit writes its notes, whose last line starts with NEXT, and hands back a part with what is left, before it stops. The last message of a lane is no hand-back: what is in no file was not delivered.

## Relayed returns

A session that records what a branch returned says that it relays. The return is then listed until that session has verified the claims that matter and noted it.

## Abandoning

A lane that cannot go on abandons what it holds, with the reason. Nothing is removed: the item stays, with its reason, and can be reopened.

## What only the person decides

What a lane could not decide goes to the decision queue, never into a note. Pushing, tagging and publishing are the person's gestures.
`;

// A file the runner was given and cannot take as it is (not JSON, missing): the call is refused, exit 2.
class Refused extends Error {
  constructor(message) {
    super(message);
    this.exitCode = 2;
  }
}

// The ledger lock stayed held by another runner for the whole wait: exit 3.
class LockBusy extends Error {
  constructor(message) {
    super(message);
    this.exitCode = 3;
  }
}

function refuse(message) {
  throw new Refused(message);
}

// The JSON value of a ledger file, or a refusal that names the file by its path inside the ledger.
function readJsonFile(filePath, relLabel) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    throw new Refused(`${relLabel}: ${err instanceof SyntaxError ? 'not JSON' : `cannot be read (${err.code || err.message})`}`);
  }
}

function sha256(bufOrStr) {
  return createHash('sha256').update(bufOrStr).digest('hex');
}

function nowIso() {
  return new Date().toISOString();
}

// The calendar date of the place the runner runs in, as both sheets date their answers.
function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The order of the UTF-8 bytes of two strings, the one order on strings of the program. Comparing UTF-16 units with
// `<` disagrees with it when one string holds a character of U+E000 to U+FFFF where the other holds one above U+FFFF.
export function cmpBytes(a, b) {
  const c = Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  return c < 0 ? -1 : c > 0 ? 1 : 0;
}

// Whether `target` is `root` or lies under it. The caller gives both absolute and resolved to their real place: this
// is the one test of containment of the runner. A name that starts with two dots (`..b`) is inside; a path on
// another drive is outside.
export function isInside(root, target) {
  const rel = relative(root, target);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`));
}

// A text cut to at most `maxBytes` bytes of UTF-8, on a character boundary, with `...` where it was cut.
function cutBytes(text, maxBytes) {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
  let out = '';
  let used = 0;
  for (const ch of text) {
    const len = Buffer.byteLength(ch, 'utf8');
    if (used + len > maxBytes - 3) break;
    out += ch;
    used += len;
  }
  return out + '...';
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function atomicWrite(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  const fd = openSync(tmpPath, 'w');
  try {
    writeFileSync(fd, content, typeof content === 'string' ? 'utf8' : undefined);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmpPath, filePath);
}

function appendJsonl(filePath, obj) {
  mkdirSync(dirname(filePath), { recursive: true });
  appendFileSync(filePath, JSON.stringify(obj) + '\n', 'utf8');
}

// The decision sheet renderer: in the installed guide it is in the sibling skill folder; in the release
// assets it sits beside the runner.
function findRendererPath() {
  const candidates = [
    join(__dirname, '../create-a-decision-sheet/render-decision-sheet.mjs'),
    join(__dirname, 'render-decision-sheet.mjs'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

// The renderer run as a child, bounded: { ok, said } where `said` is its standard error, or what stopped it.
function runRenderer(renderer, args) {
  const r = spawnSync(process.execPath, [renderer, ...args], { encoding: 'utf8', timeout: RENDERER_TIMEOUT_MS, killSignal: 'SIGKILL' });
  if (r.error) {
    const said = r.error.code === 'ETIMEDOUT' ? `render-decision-sheet.mjs did not end within ${RENDERER_TIMEOUT_MS / 1000} seconds` : `render-decision-sheet.mjs could not start (${r.error.code || r.error.message})`;
    return { ok: false, said };
  }
  return { ok: r.status === 0, said: (r.stderr || r.stdout || '').trim() };
}

// ---------------------------------------------------------------------------------------------------------------
// Git. Every call goes through git(), bounded: a Git that waits (a lock of its own, a prompt) ends the call with a
// sentence instead of holding the ledger lock.
//
// Git is started by its absolute path, found in the entries of PATH that name one folder whatever the current
// directory. The current directory, an empty entry and a relative entry are never searched: a file of the folder
// could stand in for git there. A git found at or below the folder a call names with -C is refused, never started,
// and every git gets PATH without those entries. On Windows git is a .exe or .com file only, and an App Execution
// Alias (a file of %LOCALAPPDATA%\Microsoft\WindowsApps, a folder every program of the person can write) is refused.

const ON_WINDOWS = process.platform === 'win32';

/** @param {string} entry @returns {boolean} */
function isFixedPathEntry(entry) {
  if (entry === '') return false;
  return ON_WINDOWS ? /^[A-Za-z]:[\\/]/.test(entry) || /^\\\\[^\\]/.test(entry) : isAbsolute(entry);
}

// The name of the PATH variable (any case on Windows) and its entries, a quoted entry of Windows unquoted.
function pathVariable() {
  const key = Object.keys(process.env).find((k) => (ON_WINDOWS ? k.toUpperCase() === 'PATH' : k === 'PATH')) ?? 'PATH';
  const entries = String(process.env[key] ?? '').split(delimiter).map((e) => (ON_WINDOWS ? e.replace(/^"(.*)"$/, '$1') : e));
  return { key, entries };
}

// Whether `path` lies at or below `folder` once links are followed; a path that cannot be resolved counts as inside.
/** @param {string} path @param {string} folder @returns {boolean} */
function liesInside(path, folder) {
  try {
    const rel = relative(realpathSync.native(folder), realpathSync.native(path));
    return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
  } catch {
    return true;
  }
}

// The absolute path of each program looked up, or null where PATH holds none; looked up once per name.
/** @type {Map<string, string | null>} */
const programsFound = new Map();
/** @param {string} name @returns {string | null} */
function programOnPath(name) {
  if (programsFound.has(name)) return programsFound.get(name) ?? null;
  let found = null;
  for (const entry of pathVariable().entries) {
    found = isFixedPathEntry(entry) ? programIn(entry, name) : null;
    if (found !== null) break;
  }
  programsFound.set(name, found);
  return found;
}

// A program found in the folder of the App Execution Aliases of Windows is refused, never started. The folder is
// known by its two names, any case: LOCALAPPDATA is the caller's to set, so it does not say where the folder is.
const ALIAS_FOLDER = /[\\/]microsoft[\\/]windowsapps$/i;
/** @param {string} name @param {string} path */
function refuseAlias(name, path) {
  if (ON_WINDOWS && ALIAS_FOLDER.test(dirname(path))) {
    refuse(`${name} is an App Execution Alias of Windows, not a program: ${path}; put the program itself first in PATH`);
  }
}

// The program file `name` in the folder `entry`, or null: on Windows `<name>.exe` or `<name>.com`, elsewhere an
// executable file.
/** @param {string} entry @param {string} name @returns {string | null} */
function programIn(entry, name) {
  for (const file of ON_WINDOWS ? [`${name}.exe`, `${name}.com`] : [name]) {
    let st = null;
    try {
      st = statSync(join(entry, file));
    } catch { /* not in this entry */ }
    if (st && st.isFile() && (ON_WINDOWS || (st.mode & 0o111) !== 0)) return join(entry, file);
  }
  return null;
}

// The environment of a program the runner starts: PATH reduced to its fixed entries outside `folder` (all of them
// where `folder` is null), so that no program it starts in turn is found in the folder.
/** @param {string | null} folder */
function programEnv(folder) {
  const { key, entries } = pathVariable();
  return { ...process.env, [key]: entries.filter((e) => isFixedPathEntry(e) && !(folder !== null && liesInside(e, folder))).join(delimiter) };
}

function git(args, { input } = {}) {
  const folder = args[0] === '-C' ? args[1] : null;
  const program = programOnPath('git');
  if (program === null) return { status: null, stdout: '', stderr: '', error: 'git could not start (ENOENT)' };
  if (folder !== null && liesInside(program, folder)) {
    refuse(`git lies inside the folder ${folder}, so it is not started: ${program}; put a git outside the folder first in PATH`);
  }
  refuseAlias('git', program);
  const env = programEnv(folder);
  const r = spawnSync(program, args, {
    input,
    encoding: 'utf8',
    env,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    timeout: GIT_TIMEOUT_MS,
    killSignal: 'SIGKILL',
  });
  let error = null;
  if (r.error) error = r.error.code === 'ETIMEDOUT' ? `git did not answer within ${GIT_TIMEOUT_MS / 1000} seconds` : `git could not start (${r.error.code || r.error.message})`;
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error };
}

// Whether git answers; with `dir`, a git inside that folder is refused before it is asked.
/** @param {string | null} [dir] @returns {boolean} */
function hasGitInstalled(dir = null) {
  const r = git(dir === null ? ['--version'] : ['-C', dir, '--version']);
  return !r.error && r.status === 0;
}

function isInsideGitWorkTree(dir) {
  const r = git(['-C', dir, 'rev-parse', '--is-inside-work-tree']);
  return !r.error && r.status === 0 && r.stdout.trim() === 'true';
}

function gitHeadRev(dir) {
  const r = git(['-C', dir, 'rev-parse', 'HEAD']);
  return !r.error && r.status === 0 ? r.stdout.trim() : null;
}

// `vcs` "auto" means Git when Git is installed and the root lies in a Git work tree.
function usesGit(vcs, rootDir) {
  return vcs === 'git' || (vcs === 'auto' && hasGitInstalled(rootDir) && isInsideGitWorkTree(rootDir));
}

// The paths that Git ignores among `relPaths`, all inside the work tree of `rootDir`: { ignored: Set } when Git
// answered, { error: <its first line> } when it did not. A path is never read as "not ignored" without Git
// having said so.
function gitIgnoredSet(rootDir, relPaths) {
  if (relPaths.length === 0) return { ignored: new Set() };
  const r = git(['-C', rootDir, 'check-ignore', '--stdin'], { input: relPaths.join('\n') + '\n' });
  if (r.error) return { error: r.error };
  // check-ignore exits 0 when a path is ignored, 1 when none is, and another code when it failed.
  if (r.status !== 0 && r.status !== 1) {
    const said = r.stderr.trim().split('\n')[0];
    return { error: said || `exit ${r.status}` };
  }
  return { ignored: new Set(r.stdout.split('\n').map((s) => s.trim()).filter(Boolean)) };
}

function matchesGlob(filePath, pattern) {
  if (pattern === '**' || pattern === '*' || pattern === '.') return true;
  const p = filePath.replace(/\\/g, '/');
  const pat = pattern.replace(/\\/g, '/');
  if (pat.endsWith('/**')) {
    const base = pat.slice(0, -3);
    return p === base || p.startsWith(base + '/');
  }
  const reStr = '^' + pat
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '___DOUBLE___')
    .replace(/\*/g, '[^/]*')
    .replace(/___DOUBLE___/g, '.*') + '$';
  return new RegExp(reStr).test(p);
}

function inLaneScope(relPath, scopePatterns) {
  if (!scopePatterns || scopePatterns.length === 0) return true;
  return scopePatterns.some((pat) => matchesGlob(relPath, pat));
}

// Two `writes` overlap as the dispatch table of 8.12 says: a pattern of one, cut at its first `*`, is a prefix of a
// pattern of the other by path segments. A whole segment covers only that name (`doc` covers `doc/a.md`, never
// `docs`); the segment that the `*` cuts covers every name that starts with it (`doc*` covers `docs`).
/** @param {string} a @param {string} b */
export function patternsOverlap(a, b) {
  const pa = cutPattern(a);
  const pb = cutPattern(b);
  return segmentPrefix(pa, pb) || segmentPrefix(pb, pa);
}

/** A pattern cut at its first `*`: its segments, and whether the last one is the start of a name. @param {string} pattern */
function cutPattern(pattern) {
  const star = pattern.indexOf('*');
  const head = star < 0 ? pattern : pattern.slice(0, star);
  const segments = head.split('/');
  // A cut that ends at a `/` (`docs/*`) leaves an empty last segment: the start of every name below.
  return { segments, open: star >= 0 };
}

/**
 * Whether every path that `p` covers by its segments can stand below or at a path that `q` covers.
 * @param {{ segments: string[], open: boolean }} p @param {{ segments: string[], open: boolean }} q
 */
function segmentPrefix(p, q) {
  const n = p.segments.length;
  if (n > q.segments.length) return false;
  for (let i = 0; i < n - 1; i++) if (p.segments[i] !== q.segments[i]) return false;
  const last = p.segments[n - 1];
  const other = q.segments[n - 1];
  // The segment of q at that place may itself be cut by a `*` when it is q's last one.
  const otherOpen = q.open && n === q.segments.length;
  if (p.open && otherOpen) return other.startsWith(last) || last.startsWith(other);
  if (p.open) return other.startsWith(last);
  if (otherOpen) return last.startsWith(other);
  return last === other;
}

// ---------------------------------------------------------------------------------------------------------------
// The lock: data/.lock, created exclusively, with the process, a nonce and the time in it.

function acquireLedgerLock(ledgerDir) {
  const lockPath = join(ledgerDir, 'data', '.lock');
  mkdirSync(dirname(lockPath), { recursive: true });
  const deadline = Date.now() + 5000;
  let tookOver = false;

  const nonce = randomBytes(8).toString('hex');
  while (true) {
    try {
      const fd = openSync(lockPath, 'wx');
      writeFileSync(fd, JSON.stringify({ pid: process.pid, nonce, at: nowIso(), ts: Date.now() }) + '\n');
      closeSync(fd);
      return { lockPath, nonce, tookOver };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    // A lock older than 30 seconds whose process is gone, or whose body cannot be read, is taken over.
    let judged;
    let st;
    try {
      st = statSync(lockPath);
      judged = readFileSync(lockPath, 'utf8');
    } catch {
      // The lock went away between two looks: the next turn takes it.
      continue;
    }
    let info = null;
    try {
      info = JSON.parse(judged);
    } catch {
      info = null;
    }
    const ageMs = Date.now() - Math.min((info && info.ts) || st.mtimeMs, st.mtimeMs);
    const deadOrCorrupt = !info || typeof info.pid !== 'number' || !isProcessAlive(info.pid);
    if (ageMs > 30000 && deadOrCorrupt && takeOverStaleLock(lockPath, judged)) {
      tookOver = true;
      appendJsonl(join(ledgerDir, 'data', 'findings.jsonl'), {
        t: nowIso(),
        lane: 'runner',
        item: null,
        text: info && typeof info.pid === 'number'
          ? `Took over stale lock from dead process ${info.pid}.`
          : 'Took over corrupt stale lock file.',
      });
      continue;
    }
    if (Date.now() >= deadline) throw new LockBusy('lock: could not acquire data/.lock within 5 seconds');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
}

// Removes the lock judged stale, when the file at `lockPath` is still the one judged: the bytes read before the
// decision. It is renamed aside first, so two runners that both judged it stale cannot both remove it; and between
// the read and the rename another runner may have taken it over and created a fresh lock, which is then put back
// where it was and nothing is taken. Returns whether the stale lock is gone.
//
// What stays open: a third runner that creates its lock in the instant the fresh one is aside keeps it, and the
// fresh one is not put back over it; its holder's release then removes nothing that is not its own.
export function takeOverStaleLock(lockPath, judgedText) {
  const aside = `${lockPath}.stale.${process.pid}.${randomBytes(4).toString('hex')}`;
  try {
    renameSync(lockPath, aside);
  } catch {
    // Another runner moved or released it first.
    return false;
  }
  let moved = null;
  try {
    moved = readFileSync(aside, 'utf8');
  } catch {
    moved = null;
  }
  if (moved === judgedText) {
    try { unlinkSync(aside); } catch { /* left aside, it holds nothing */ }
    return true;
  }
  try { linkSync(aside, lockPath); } catch { /* a third runner holds the place: its lock stands */ }
  try { unlinkSync(aside); } catch { /* the copy aside holds nothing once the lock is back */ }
  return false;
}

function releaseLedgerLock(lock) {
  if (!lock) return;
  try {
    const cur = JSON.parse(readFileSync(lock.lockPath, 'utf8'));
    if (cur && cur.nonce === lock.nonce) unlinkSync(lock.lockPath);
  } catch { /* no lock, or not ours: nothing to release */ }
}

function resolveLedgerDir(dirFlag, cwd = process.cwd()) {
  if (dirFlag) return resolve(cwd, dirFlag);
  const dotLedger = join(cwd, '.ledger');
  if (existsSync(dotLedger)) {
    const subs = readdirSync(dotLedger, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    if (subs.length === 1) return join(dotLedger, subs[0]);
  }
  return null;
}

function getRootDir(ledgerDir) {
  const realLedger = realpathSync(ledgerDir);
  const parent = dirname(realLedger);
  if (dirname(parent) && relative(dirname(parent), parent) === '.ledger') {
    return dirname(parent);
  }
  return parent;
}

// ---------------------------------------------------------------------------------------------------------------
// The shape of the data files (the rule `form` of 8.12: a member missing or of another type). Each file is tested
// once, where it is loaded: `check` prints each fault as a line FAIL form, and every other command refuses a file
// that has one, in one line, before it reads anything of it.

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const isStrList = (v) => Array.isArray(v) && v.every(isStr);
const isWhole = (v) => Number.isInteger(v) && v >= 0;
const orNull = (test) => (v) => v === null || test(v);
const oneOf = (...words) => (v) => words.includes(v);

const TYPE = {
  string: [isStr, 'not a string'],
  stringOrNull: [orNull(isStr), 'not a string or null'],
  strings: [isStrList, 'not a list of strings'],
  list: [Array.isArray, 'not a list'],
  object: [isObj, 'not an object'],
  whole: [isWhole, 'not a whole number'],
};

// Pushes `<path>: <fault>` for each member of `members` ([name, [test, fault], required]) that `obj` lacks or holds
// with another type.
function checkMembers(obj, members, at, faults) {
  for (const [name, [test, fault], required] of members) {
    const path = at ? `${at}.${name}` : name;
    if (!(name in obj)) {
      if (required) faults.push(`${path}: missing`);
    } else if (!test(obj[name])) {
      faults.push(`${path}: ${fault}`);
    }
  }
}

function compiles(pattern, flags) {
  try {
    new RegExp(pattern, flags);
    return true;
  } catch {
    return false;
  }
}

const STATE_MEMBERS = [
  ['form', [(v) => v === 2, 'not 2'], true],
  ['programme', TYPE.string, true],
  ['created', TYPE.string, true],
  ['vcs', [oneOf('auto', 'git', 'none'), 'not auto, git or none'], true],
  ['seq', TYPE.whole, true],
  ['test_command', TYPE.stringOrNull, true],
  ['pages', TYPE.strings, true],
  ['evidence', TYPE.strings, true],
  ['ignored_ok', TYPE.strings, true],
  ['names', [(v) => isObj(v) && Object.values(v).every(isStr), 'not an object of patterns'], true],
  ['superseded', [(v) => isObj(v) && Object.values(v).every(isStr), 'not an object of paths'], true],
  ['max_lag_days', [(v) => typeof v === 'number' && v >= 0, 'not a number of days'], true],
  ['state_words', TYPE.strings, true],
  ['lanes', TYPE.list, true],
  ['items', TYPE.list, true],
];

const ITEM_MEMBERS = [
  ['id', [(v) => isStr(v) && v.length > 0, 'not a name'], true],
  ['title', TYPE.string, true],
  ['status', [oneOf('todo', 'ready', 'claimed', 'done', 'blocked', 'abandoned'), 'not a status'], true],
  ['needs', TYPE.strings, true],
  ['blocked_by', TYPE.strings, true],
  ['decisions', TYPE.strings, true],
  ['writes', TYPE.strings, true],
  ['weight', [oneOf('mechanical', 'deep'), 'not mechanical or deep'], true],
  ['lane', TYPE.stringOrNull, true],
  ['lease', [orNull((v) => isObj(v) && isStr(v.lane) && isStr(v.until)), 'not a lease (lane, until) or null'], true],
  ['artifacts', [(v) => Array.isArray(v) && v.every((a) => isObj(a) && isStr(a.path) && isStr(a.sha256) && (a.rev === null || isStr(a.rev))), 'not a list of produced files (path, sha256, rev)'], true],
  ['left', TYPE.stringOrNull, true],
  ['source', [oneOf(null, 'verbatim', 'relayed'), 'not verbatim, relayed or null'], true],
  ['test', [orNull((v) => isObj(v) && isStr(v.command) && Number.isInteger(v.exit) && isStr(v.sha256) && isStr(v.at)), 'not a test outcome (command, exit, sha256, at) or null'], true],
  ['done_at', TYPE.string, false],
  ['abandon_reason', TYPE.string, false],
];

const LANE_MEMBERS = [
  ['id', TYPE.string, true],
  ['scope', TYPE.strings, true],
];

// The faults of shape of data/state.json, each `<member>: <fault>`; none when it can be read.
function stateShapeFaults(state) {
  const faults = [];
  if (!isObj(state)) return ['/: not an object'];
  checkMembers(state, STATE_MEMBERS, '', faults);
  if (isStrList(state.state_words)) {
    state.state_words.forEach((p, i) => { if (!compiles(p, 'i')) faults.push(`state_words[${i}]: invalid pattern`); });
  }
  if (isObj(state.names)) {
    for (const [folder, p] of Object.entries(state.names)) {
      if (isStr(p) && !compiles(p)) faults.push(`names.${folder}: invalid pattern`);
    }
  }
  if (Array.isArray(state.lanes)) {
    state.lanes.forEach((lane, i) => {
      if (!isObj(lane)) faults.push(`lanes[${i}]: not an object`);
      else checkMembers(lane, LANE_MEMBERS, `lanes[${i}]`, faults);
    });
  }
  if (Array.isArray(state.items)) {
    state.items.forEach((item, i) => {
      if (!isObj(item)) faults.push(`items[${i}]: not an object`);
      else checkMembers(item, ITEM_MEMBERS, `items[${i}]`, faults);
    });
  }
  return faults;
}

const DECISIONS_MEMBERS = [
  ['form', [(v) => v === 1, 'not 1'], true],
  ['programme', TYPE.string, true],
  ['decisions', TYPE.list, true],
  ['sheets', TYPE.list, true],
];

const DECISION_MEMBERS = [
  ['id', TYPE.string, true],
  ['title', TYPE.string, true],
  ['option', TYPE.string, true],
  ['label', TYPE.string, true],
  ['comment', TYPE.string, true],
  ['date', TYPE.string, true],
  ['sheet', TYPE.string, true],
  ['earlier', [(v) => Array.isArray(v) && v.every(isObj), 'not a list of answers'], true],
];

const SHEET_MEMBERS = [
  ['number', [(v) => Number.isInteger(v) && v >= 1, 'not a sheet number'], true],
  ['spec_file', TYPE.string, true],
  ['spec_sha256', TYPE.string, true],
  ['sheet_file', TYPE.string, true],
  ['export_file', TYPE.stringOrNull, true],
  ['exports', [(v) => Array.isArray(v) && v.every((e) => isObj(e) && isStr(e.file) && isStr(e.sha256)), 'not a list of returned files (file, sha256)'], false],
];

function decisionsShapeFaults(data) {
  const faults = [];
  if (!isObj(data)) return ['/: not an object'];
  checkMembers(data, DECISIONS_MEMBERS, '', faults);
  if (Array.isArray(data.decisions)) {
    data.decisions.forEach((d, i) => {
      if (!isObj(d)) faults.push(`decisions[${i}]: not an object`);
      else checkMembers(d, DECISION_MEMBERS, `decisions[${i}]`, faults);
    });
  }
  if (Array.isArray(data.sheets)) {
    data.sheets.forEach((s, i) => {
      if (!isObj(s)) faults.push(`sheets[${i}]: not an object`);
      else checkMembers(s, SHEET_MEMBERS, `sheets[${i}]`, faults);
    });
  }
  return faults;
}

// The shape of one line of each file read as a set of lines; each test gives the faults of a line.
const LINE_SHAPES = {
  'data/findings.jsonl': [['t', TYPE.string, true], ['lane', TYPE.string, true], ['item', TYPE.stringOrNull, true], ['text', TYPE.string, true]],
  'data/inputs.jsonl': [['t', TYPE.string, true], ['source', [oneOf('verbatim', 'relayed'), 'not verbatim or relayed'], true], ['words', TYPE.string, true]],
  'data/events.jsonl': [['t', TYPE.string, true], ['command', TYPE.string, true], ['item', TYPE.stringOrNull, true], ['lane', TYPE.stringOrNull, true]],
  'data/pending-decisions.jsonl': [['id', [(v) => isStr(v) && v.length > 0, 'not a name'], true], ['title', TYPE.string, true], ['holds', TYPE.strings, false]],
};

function lineShapeFaults(relLabel, obj) {
  if (!isObj(obj)) return ['not an object'];
  const faults = [];
  checkMembers(obj, LINE_SHAPES[relLabel], '', faults);
  return faults;
}

// ---------------------------------------------------------------------------------------------------------------
// Loading. A file that cannot be read, or that has a fault of shape, refuses the command in one line; `check`
// reads the same files with `failOut` and prints FAIL form lines instead.

// The lines of a file read as a set of lines (8.12 closure 6): a line twice is one line. With `failOut`, a line that
// is no JSON or of the wrong shape becomes a FAIL form line and is left out; without it, it refuses the command.
function readJsonlSet(filePath, relLabel, failOut = null) {
  if (!existsSync(filePath)) return [];
  const raw = readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  const seen = new Set();
  const out = [];
  const lines = raw.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    let obj;
    try {
      obj = JSON.parse(t);
    } catch {
      if (failOut) {
        failOut.push(`FAIL form ${relLabel}:${i + 1}: invalid JSON line`);
        continue;
      }
      throw new Refused(`${relLabel}:${i + 1}: not JSON`);
    }
    const faults = lineShapeFaults(relLabel, obj);
    if (faults.length > 0) {
      if (failOut) {
        for (const f of faults) failOut.push(`FAIL form ${relLabel}:${i + 1}: ${f}`);
        continue;
      }
      throw new Refused(`${relLabel}:${i + 1}: ${faults[0]}; run check`);
    }
    out.push(obj);
  }
  return out;
}

function loadState(ledgerDir) {
  const p = join(ledgerDir, 'data', 'state.json');
  if (!existsSync(p)) throw new Refused(`data/state.json: not found in ${ledgerDir}`);
  const state = readJsonFile(p, 'data/state.json');
  const faults = stateShapeFaults(state);
  if (faults.length > 0) throw new Refused(`data/state.json: ${faults[0]}; run check`);
  return state;
}

function loadDecisions(ledgerDir) {
  const p = join(ledgerDir, 'data', 'decisions.json');
  if (!existsSync(p)) return { form: 1, programme: '', decisions: [], sheets: [] };
  const data = readJsonFile(p, 'data/decisions.json');
  const faults = decisionsShapeFaults(data);
  if (faults.length > 0) throw new Refused(`data/decisions.json: ${faults[0]}; run check`);
  return data;
}

// The pending cards. A card queued again replaces the one of the same id: the last line wins.
function loadPending(ledgerDir, failOut = null) {
  const cards = readJsonlSet(join(ledgerDir, 'data', 'pending-decisions.jsonl'), 'data/pending-decisions.jsonl', failOut);
  const map = new Map();
  for (const c of cards) map.set(c.id, c);
  return [...map.values()];
}

function loadFindings(ledgerDir, failOut = null) {
  return readJsonlSet(join(ledgerDir, 'data', 'findings.jsonl'), 'data/findings.jsonl', failOut);
}

function savePending(ledgerDir, cards) {
  const p = join(ledgerDir, 'data', 'pending-decisions.jsonl');
  const text = cards.map((c) => JSON.stringify(c)).join('\n') + (cards.length ? '\n' : '');
  atomicWrite(p, text);
}

// The status of an item that is neither claimed, done nor abandoned: blocked by a pending decision, ready
// when all it needs is done, todo otherwise.
function openItemStatus(item, itemsById) {
  if (item.blocked_by && item.blocked_by.length > 0) return 'blocked';
  const allNeedsDone = (item.needs || []).every((nid) => itemsById.get(nid)?.status === 'done');
  return allNeedsDone ? 'ready' : 'todo';
}

function recomputeStatuses(state) {
  const byId = new Map(state.items.map((it) => [it.id, it]));
  for (const it of state.items) {
    if (it.status === 'todo' || it.status === 'ready' || it.status === 'blocked') {
      it.status = openItemStatus(it, byId);
    }
    if (it.status !== 'claimed') it.lease = null;
    if (it.status !== 'claimed' && it.status !== 'done') it.lane = null;
  }
}

function unverifiedRelayedItems(items, findings) {
  return (items || []).filter((i) => {
    if (i.status !== 'done' || i.source !== 'relayed') return false;
    const verified = (findings || []).some((f) => f.item === i.id && f.t && (!i.done_at || f.t > i.done_at));
    return !verified;
  });
}

// The items that rest on a decision, and every item that needs one of them, to the end of the chain.
function itemsRestingOn(items, decisionId) {
  const affected = new Set();
  for (const it of items) {
    if ((it.decisions || []).includes(decisionId)) affected.add(it.id);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const it of items) {
      if (!affected.has(it.id) && (it.needs || []).some((n) => affected.has(n))) {
        affected.add(it.id);
        grew = true;
      }
    }
  }
  return affected;
}

function renderAllContent(state, decisionsData, pendingCards, findings = []) {
  recomputeStatuses(state);
  const items = state.items || [];
  const total = items.length;
  const doneItems = items.filter((i) => i.status === 'done');
  const readyItems = items.filter((i) => i.status === 'ready');
  const claimedItems = items.filter((i) => i.status === 'claimed');
  const blockedItems = items.filter((i) => i.status === 'blocked');
  const abandonedItems = items.filter((i) => i.status === 'abandoned');
  const relayedItems = unverifiedRelayedItems(items, findings);

  const firstAction =
    readyItems.length > 0
      ? `Claim ${readyItems[0].id}: ${readyItems[0].title}`
      : pendingCards.length > 0
        ? `Await decision sheet (${pendingCards.length} pending)`
        : 'Nothing ready.';

  // brief.md stays under 1,536 bytes: each list shows fewer entries until it fits, and a brief still too long
  // is cut with (+more).
  const formatCapped = (arr, fmt, maxN) => {
    if (arr.length === 0) return '(none)';
    const shown = arr.slice(0, maxN).map(fmt);
    if (arr.length > maxN) shown.push(`(+${arr.length - maxN} more)`);
    return shown.join('\n');
  };

  let brief = '';
  for (const cap of [5, 3, 2, 1]) {
    brief = [
      `# Brief: ${state.programme}`,
      '',
      `Rendered from the state by the runner at sequence ${state.seq}. Do not edit: run the runner.`,
      '',
      `${doneItems.length} of ${total} items done, ${readyItems.length} ready, ${claimedItems.length} claimed, ${blockedItems.length} waiting for a decision, ${abandonedItems.length} abandoned.`,
      '',
      '## Do first',
      '',
      firstAction,
      '',
      '## Held by a lane',
      '',
      formatCapped(claimedItems, (i) => `- ${i.id}: ${i.title}, lane ${i.lane}, until ${i.lease?.until || ''}`, cap),
      '',
      '## Ready',
      '',
      formatCapped(readyItems, (i) => `- ${i.id}: ${i.title} (${i.weight})`, cap),
      '',
      '## Waiting for the person',
      '',
      formatCapped(
        pendingCards,
        (c) => `- ${c.id}: ${c.title}, holds ${(c.holds || []).join(', ')}${c.person_comment ? ` (person said: "${c.person_comment}")` : ''}`,
        cap
      ),
      '',
      '## Handed back by relay, to verify',
      '',
      formatCapped(relayedItems, (i) => `- ${i.id}: ${i.title}, left: ${i.left}`, cap),
      '',
    ].join('\n');
    if (Buffer.byteLength(brief, 'utf8') < 1536) break;
  }
  if (Buffer.byteLength(brief, 'utf8') >= 1536) {
    const suffix = '\n(+more)\n';
    const maxBytes = 1535 - Buffer.byteLength(suffix, 'utf8');
    let out = '';
    let used = 0;
    for (const ch of brief) {
      const len = Buffer.byteLength(ch, 'utf8');
      if (used + len > maxBytes) break;
      out += ch;
      used += len;
    }
    brief = out + suffix;
  }

  // data/rows.json
  const rowsObj = {
    form: 1,
    programme: state.programme,
    seq: state.seq,
    rows: items.map((i) => ({
      id: i.id,
      title: i.title,
      status: i.status,
      lane: i.lane ?? null,
      needs: i.needs || [],
      blocked_by: i.blocked_by || [],
      decisions: i.decisions || [],
      weight: i.weight || 'mechanical',
      writes: i.writes || [],
      artifacts: (i.artifacts || []).map((a) => a.path),
      left: i.left ?? null,
      source: i.source ?? null,
    })),
  };
  const rowsJson = JSON.stringify(rowsObj, null, 2) + '\n';

  // LEDGER.md. A cell is one line of a Markdown table: a `|` in it is escaped and a line break becomes a space, so
  // a title or a command never opens a column or a row of its own.
  const cell = (v) => String(v ?? '').replace(/\r\n|\r|\n/g, ' ').replace(/\|/g, '\\|');
  const row = (cells) => `| ${cells.map(cell).join(' | ')} |`;
  const itemRows = items.map(
    (i) => row([i.id, i.title, i.status, i.lane || '', (i.needs || []).join(', '), (i.blocked_by || []).join(', '), (i.decisions || []).join(', '), i.left || ''])
  );
  const artRows = [];
  const testRows = [];
  for (const i of items) {
    for (const a of i.artifacts || []) {
      artRows.push(row([i.id, a.path, a.sha256, a.rev || '', i.source || '']));
    }
    if (i.test) {
      testRows.push(row([i.id, i.test.command, i.test.exit, i.test.sha256, i.test.at]));
    }
  }
  const ledgerMd = [
    `# Ledger: ${state.programme}`,
    '',
    `Rendered from the state by the runner at sequence ${state.seq}. Do not edit: run the runner.`,
    '',
    '## Items',
    '',
    '| Item | Title | Status | Lane | Needs | Waits for | Rests on | Left |',
    '|---|---|---|---|---|---|---|---|',
    ...itemRows,
    '',
    '## Produced files',
    '',
    '| Item | File | Digest | Revision | Handed back |',
    '|---|---|---|---|---|',
    ...artRows,
    '',
    '## Tests run by the runner',
    '',
    '| Item | Command | Exit | Digest of the output | At |',
    '|---|---|---|---|---|',
    ...testRows,
    '',
  ].join('\n');

  // STATE.md
  const stateMd = [
    `# State: ${state.programme}`,
    '',
    `Rendered from the state by the runner at sequence ${state.seq}. Do not edit: run the runner.`,
    '',
    '## Where the work stands',
    '',
    `${doneItems.length} of ${total} items done, ${readyItems.length} ready, ${claimedItems.length} claimed, ${blockedItems.length} waiting for a decision, ${abandonedItems.length} abandoned.`,
    '',
    '## Ready now',
    '',
    ...readyItems.map((i) => `- ${i.id}: ${i.title} (${i.weight})`),
    '',
    '## Held by a lane',
    '',
    ...claimedItems.map((i) => `- ${i.id}: ${i.title}, lane ${i.lane}, until ${i.lease?.until || ''}`),
    '',
    '## Waiting for a decision',
    '',
    ...pendingCards.map((c) => `- ${c.id}: ${c.title}, holds ${(c.holds || []).join(', ')}`),
    '',
    '## Handed back by relay, to verify',
    '',
    ...relayedItems.map((i) => `- ${i.id}: ${i.title}, left: ${i.left}`),
    '',
    '## Abandoned',
    '',
    ...abandonedItems.map((i) => `- ${i.id}: ${i.title}, because ${i.abandon_reason || ''}`),
    '',
  ].join('\n');

  // DECISIONS.md
  const decBlocks = [];
  for (const d of decisionsData.decisions || []) {
    const earlierStr = (d.earlier || []).map((e) => `${e.option} (${e.date})`).join('; ') || 'none';
    decBlocks.push(
      `## ${d.id}: ${d.title}`,
      '',
      `- Answer: ${d.option ?? 'none'} (${d.label || ''})`,
      `- Recommended: ${d.recommended || ''}`,
      `- Comment: ${d.comment || ''}`,
      `- Decided: ${d.date || ''}, from ${d.sheet || ''}`,
      `- Replaces: ${earlierStr}`,
      ''
    );
  }
  const decisionsMd = [
    `# Decisions: ${state.programme}`,
    '',
    'Rendered from the decisions data by the runner. Each answer and each comment stands here word for word, with the sheet it came from.',
    '',
    ...decBlocks,
  ].join('\n');

  return {
    'brief.md': brief,
    'data/rows.json': rowsJson,
    'LEDGER.md': ledgerMd,
    'STATE.md': stateMd,
    'DECISIONS.md': decisionsMd,
  };
}

function writeRenderedFiles(ledgerDir, state, decisionsData, pendingCards) {
  const findings = loadFindings(ledgerDir);
  const rendered = renderAllContent(state, decisionsData, pendingCards, findings);
  for (const [rel, content] of Object.entries(rendered)) {
    atomicWrite(join(ledgerDir, rel), content);
  }
  return rendered;
}

function commitStateAndRender(ledgerDir, state, commandName, itemId = null, laneId = null) {
  state.seq = (state.seq || 0) + 1;
  recomputeStatuses(state);
  atomicWrite(join(ledgerDir, 'data', 'state.json'), JSON.stringify(state, null, 2) + '\n');
  appendJsonl(join(ledgerDir, 'data', 'events.jsonl'), {
    t: nowIso(),
    command: commandName,
    item: itemId,
    lane: laneId,
  });
  const decs = loadDecisions(ledgerDir);
  const pend = loadPending(ledgerDir);
  writeRenderedFiles(ledgerDir, state, decs, pend);
}

function writeSnapshot(ledgerDir, state) {
  const snapDir = join(ledgerDir, 'data', 'snapshots');
  mkdirSync(snapDir, { recursive: true });
  const snapPath = join(snapDir, `${state.seq}.json`);
  atomicWrite(snapPath, JSON.stringify(state, null, 2) + '\n');
  return snapPath;
}

// The lines of a page, with those inside a fenced code block blanked: nothing there is read as a path or a state.
function stripFencedBlocks(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let inFence = false;
  let fenceChar = '';
  return lines.map((l, idx) => {
    const fm = /^ {0,3}(`{3,}|~{3,})/.exec(l);
    if (fm) {
      if (!inFence) { inFence = true; fenceChar = fm[1][0]; }
      else if (fm[1][0] === fenceChar) { inFence = false; fenceChar = ''; }
      return { lineNo: idx + 1, text: '' };
    }
    return { lineNo: idx + 1, text: inFence ? '' : l };
  });
}

function runCheck(ledgerDir, laneFilter = null) {
  const fails = [];
  const stales = [];

  const rootDir = getRootDir(ledgerDir);
  const statePath = join(ledgerDir, 'data', 'state.json');
  if (!existsSync(statePath)) {
    fails.push('FAIL form data/state.json: missing file');
    return { fails, stales };
  }

  let state;
  try {
    state = JSON.parse(readFileSync(statePath, 'utf8'));
  } catch {
    fails.push('FAIL form data/state.json: invalid JSON');
    return { fails, stales };
  }

  // FAIL form: the shape of the state. No other rule reads a state of the wrong shape.
  const stateFaults = stateShapeFaults(state);
  if (stateFaults.length > 0) {
    for (const f of stateFaults) fails.push(`FAIL form data/state.json: ${f}`);
    return { fails, stales };
  }

  // FAIL form: strict keys, duplicate ids, missing needs, cycle in needs
  for (const k of Object.keys(state)) {
    if (!ALLOWED_STATE_KEYS.has(k)) fails.push(`FAIL form data/state.json: unknown key ${k}`);
  }
  const items = state.items;
  const itemIds = new Set();
  const byId = new Map();
  for (const it of items) {
    for (const k of Object.keys(it)) {
      if (!ALLOWED_ITEM_KEYS.has(k)) fails.push(`FAIL form data/state.json: item ${it.id} unknown key ${k}`);
    }
    if (itemIds.has(it.id)) fails.push(`FAIL form data/state.json: duplicate item id ${it.id}`);
    itemIds.add(it.id);
    byId.set(it.id, it);
  }
  for (const it of items) {
    for (const nid of it.needs) {
      if (!byId.has(nid)) fails.push(`FAIL form data/state.json: item ${it.id} needs unknown ${nid}`);
    }
  }
  // FAIL form: a cycle in needs (an item that waits, through others, for itself).
  const visitState = new Map();
  const hasCycle = (id) => {
    const st = visitState.get(id) || 0;
    if (st === 1) return true;
    if (st === 2) return false;
    visitState.set(id, 1);
    for (const n of byId.get(id)?.needs || []) {
      if (byId.has(n) && hasCycle(n)) return true;
    }
    visitState.set(id, 2);
    return false;
  };
  for (const it of items) {
    if (hasCycle(it.id)) {
      fails.push(`FAIL form data/state.json: cycle in needs at ${it.id}`);
      break;
    }
  }

  const lanesById = new Map(state.lanes.map((l) => [l.id, l]));
  let decisionsData = { form: 1, programme: state.programme, decisions: [], sheets: [] };
  const decisionsPath = join(ledgerDir, 'data', 'decisions.json');
  if (existsSync(decisionsPath)) {
    try {
      decisionsData = JSON.parse(readFileSync(decisionsPath, 'utf8'));
    } catch {
      fails.push('FAIL form data/decisions.json: invalid JSON');
      return { fails, stales };
    }
    const decisionFaults = decisionsShapeFaults(decisionsData);
    if (decisionFaults.length > 0) {
      for (const f of decisionFaults) fails.push(`FAIL form data/decisions.json: ${f}`);
      return { fails, stales };
    }
  }
  const pendingCards = loadPending(ledgerDir, fails);
  const findingsList = loadFindings(ledgerDir, fails);
  readJsonlSet(join(ledgerDir, 'data', 'inputs.jsonl'), 'data/inputs.jsonl', fails);

  // FAIL reference: findings[].item and pendingCards[].holds[] must name existing items
  for (const f of findingsList) {
    if (f.item !== null && !byId.has(f.item)) {
      fails.push(`FAIL reference data/findings.jsonl: unknown item ${f.item}`);
    }
  }
  for (const c of pendingCards) {
    for (const hid of c.holds || []) {
      if (!byId.has(hid)) {
        fails.push(`FAIL reference data/pending-decisions.jsonl: card ${c.id} holds unknown item ${hid}`);
      } else if (!byId.get(hid).blocked_by.includes(c.id)) {
        fails.push(`FAIL reference data/pending-decisions.jsonl: card ${c.id} holds ${hid}, which does not wait for it`);
      }
    }
  }
  // FAIL reference: an item waits only for a card that is pending. The queue and the state are two files written
  // one after the other; a run cut between them leaves them disagreeing, and this rule says so.
  const pendingIds = new Set(pendingCards.map((c) => c.id));
  for (const it of items) {
    for (const cardId of it.blocked_by) {
      if (!pendingIds.has(cardId)) fails.push(`FAIL reference data/state.json: item ${it.id} waits for ${cardId}, which is no pending card`);
    }
  }

  // Per-item checks (artifact, proof, order, lease, scope)
  const realRoot = realpathSync(rootDir);
  const realLedger = realpathSync(ledgerDir);
  const nowMs = Date.now();

  for (const it of items) {
    if (laneFilter && it.lane !== laneFilter) continue;

    if (it.status === 'done') {
      if (!it.left) fails.push(`FAIL proof ${it.id}: done item has no left field`);
      if (state.test_command && !it.test) fails.push(`FAIL proof ${it.id}: test_command is set but item holds no test outcome`);
      if (it.test && it.test.sha256) {
        const testLogPath = join(ledgerDir, 'lanes', it.lane || 'main', `test-${it.id}.log`);
        if (!existsSync(testLogPath)) {
          fails.push(`FAIL proof ${it.id}: test log missing (${relative(ledgerDir, testLogPath)}); hand back again`);
        } else if (sha256(readFileSync(testLogPath)) !== it.test.sha256) {
          fails.push(`FAIL proof ${it.id}: test log digest mismatch (${relative(ledgerDir, testLogPath)}); hand back again`);
        }
      }
      for (const nid of it.needs || []) {
        const dep = byId.get(nid);
        if (dep && dep.status !== 'done') {
          fails.push(`FAIL order ${it.id} -> ${nid}: item is done while need is ${dep.status}`);
        } else if (dep && dep.done_at && it.done_at && dep.done_at > it.done_at) {
          fails.push(`FAIL order ${it.id} -> ${nid}: need finished again after item`);
        }
      }
    } else if (Array.isArray(it.artifacts) && it.artifacts.length > 0) {
      fails.push(`FAIL artifact ${it.id}: item is ${it.status} and still holds stale artifacts; hand back again`);
    }

    if (it.status === 'claimed' && it.lease && it.lease.until) {
      if (Date.parse(it.lease.until) < nowMs) {
        fails.push(`FAIL lease ${it.id} (${it.lane}): lease expired; run release, claim or abandon`);
      }
    }

    const laneScope = it.lane && lanesById.has(it.lane) ? lanesById.get(it.lane).scope : null;
    for (const a of it.artifacts || []) {
      const abs = resolve(rootDir, a.path);
      if (!existsSync(abs)) {
        fails.push(`FAIL artifact ${it.id} ${a.path}: file is gone; produce or hand back again`);
        continue;
      }
      const rp = realpathSync(abs);
      if (!isInside(realRoot, rp) && !isInside(realLedger, rp)) {
        fails.push(`FAIL artifact ${it.id} ${a.path}: resolves outside root and ledger`);
        continue;
      }
      const curSha = sha256(readFileSync(abs));
      if (curSha !== a.sha256) {
        fails.push(`FAIL artifact ${it.id} ${a.path}: digest mismatch; produce or hand back again`);
      }
      if (laneScope && !inLaneScope(a.path, laneScope)) {
        fails.push(`FAIL scope ${a.path} (${it.lane}): produced file outside lane scope`);
      }
    }
  }

  // FAIL sheet: a returned decisions file in the ledger root or in data/sheets that names a sheet this ledger did
  // not write, or that was not ingested. A file is ingested when its bytes are those of a recorded export.
  const knownSpecs = new Set(decisionsData.sheets.map((s) => s.spec_sha256));
  const ingestedFiles = new Set();
  const ingestedDigests = new Set();
  for (const sheet of decisionsData.sheets) {
    for (const e of recordedExports(sheet)) {
      ingestedFiles.add(e.file);
      if (e.sha256) ingestedDigests.add(e.sha256);
    }
  }
  const isReturnedSheetName = (name) =>
    name.endsWith('.decisions.md') || name.endsWith('-filled.md') || (/^decisions-.*\.md$/.test(name));
  const scanSheetDir = (dirAbs, relPrefix) => {
    if (!existsSync(dirAbs)) return;
    for (const ent of readdirSync(dirAbs, { withFileTypes: true })) {
      if (!ent.isFile() || !isReturnedSheetName(ent.name)) continue;
      const relPath = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      const bytes = readFileSync(join(dirAbs, ent.name));
      const block = parseDecisionExport(bytes.toString('utf8'));
      if (!block || !knownSpecs.has(block.spec_sha256)) {
        fails.push(`FAIL sheet ${relPath}: names a sheet this ledger did not write; take it out of the ledger`);
      } else if (!ingestedFiles.has(relPath) && !ingestedDigests.has(sha256(bytes))) {
        fails.push(`FAIL sheet ${relPath}: returned decisions file has not been ingested; run decide-ingest`);
      }
    }
  };
  scanSheetDir(ledgerDir, '');
  scanSheetDir(join(ledgerDir, 'data', 'sheets'), 'data/sheets');

  // STALE-1 generated
  if (!laneFilter) {
    const expectedRendered = renderAllContent(state, decisionsData, pendingCards, findingsList);
    for (const [rel, expected] of Object.entries(expectedRendered)) {
      const abs = join(ledgerDir, rel);
      if (!existsSync(abs) || readFileSync(abs, 'utf8') !== expected) {
        stales.push(`STALE-1 generated ${rel}: run render`);
      }
    }
  }

  // STALE-2 path, STALE-3 state, STALE-4 superseded
  const pages = [...state.pages].sort(cmpBytes);
  // Every pattern compiles: stateShapeFaults refused the state otherwise.
  const stateWordRes = state.state_words.map((p) => new RegExp(p, 'i'));
  const supersededMap = state.superseded || {};
  const supersededFiles = new Set(Object.keys(supersededMap));

  for (const pageRel of pages) {
    const pageAbs = join(ledgerDir, pageRel);
    if (!existsSync(pageAbs)) {
      stales.push(`STALE-2 path ${pageRel}: page does not exist`);
      continue;
    }
    const raw = readFileSync(pageAbs, 'utf8');
    const lines = stripFencedBlocks(raw);
    const pageDir = dirname(pageAbs);

    for (const { lineNo, text } of lines) {
      if (!text) continue;
      // STALE-3 state
      for (const re of stateWordRes) {
        if (re.test(text)) {
          stales.push(`STALE-3 state ${pageRel}:${lineNo}: delete the sentence; the state is in STATE.md`);
          break;
        }
      }

      // Extract markdown links and path-like code spans for STALE-2 and STALE-4
      const refs = [];
      for (const m of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
        let dest = m[1].trim();
        if (dest.startsWith('<') && dest.endsWith('>')) dest = dest.slice(1, -1);
        else {
          try { dest = decodeURIComponent(dest); } catch { /* a stray % is read as written */ }
        }
        if (/^(https?:|mailto:|#)/i.test(dest)) continue;
        refs.push(dest);
      }
      for (const m of text.matchAll(/`([^`\s]+)`/g)) {
        const sp = m[1];
        if (/[<*{]/.test(sp)) continue;
        if (sp.includes('/') || /\.(md|json|jsonl|mjs)$/.test(sp)) {
          if (/^(https?:|mailto:)/i.test(sp)) continue;
          refs.push(sp);
        }
      }

      for (const rawRef of refs) {
        const cleaned = rawRef.split('#')[0].replace(/:\d+(?:-\d+)?$/, '').normalize('NFC');
        if (!cleaned) continue;
        const cands = [resolve(pageDir, cleaned), resolve(ledgerDir, cleaned), resolve(rootDir, cleaned)];
        const foundAbs = cands.find((c) => existsSync(c));
        if (!foundAbs) {
          stales.push(`STALE-2 path ${pageRel}:${lineNo} ${cleaned}: correct the page`);
        } else {
          const relFromLedger = relative(ledgerDir, foundAbs).replace(/\\/g, '/').normalize('NFC');
          const relFromRoot = relative(rootDir, foundAbs).replace(/\\/g, '/').normalize('NFC');
          if (supersededFiles.has(relFromLedger) || supersededFiles.has(relFromRoot) || supersededFiles.has(cleaned)) {
            stales.push(`STALE-4 superseded ${pageRel}:${lineNo} ${cleaned}: names a superseded file as current; run supersede`);
          }
        }
      }
    }
  }

  // STALE-4 superseded banner checks
  for (const [oldFile, newFile] of Object.entries(supersededMap)) {
    const abs = existsSync(join(ledgerDir, oldFile)) ? join(ledgerDir, oldFile) : join(rootDir, oldFile);
    const expectedBanner = `> Superseded by ${newFile}.`;
    if (!existsSync(abs)) {
      stales.push(`STALE-4 superseded ${oldFile}: superseded file missing; run supersede`);
    } else {
      const firstLine = readFileSync(abs, 'utf8').replace(/\r\n/g, '\n').split('\n')[0];
      if (firstLine !== expectedBanner) {
        stales.push(`STALE-4 superseded ${oldFile}: missing banner; run supersede`);
      }
    }
  }
  // Check if any file in ledger carries banner without being listed
  const scanForUnlistedSuperseded = (dir, relBase) => {
    if (!existsSync(dir)) return;
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.')) continue;
      const abs = join(dir, ent.name);
      const rel = relBase ? `${relBase}/${ent.name}` : ent.name;
      if (ent.isDirectory()) scanForUnlistedSuperseded(abs, rel);
      else if (ent.isFile() && ent.name.endsWith('.md')) {
        const firstLine = readFileSync(abs, 'utf8').replace(/\r\n/g, '\n').split('\n')[0];
        if (/^> Superseded by .+\.$/.test(firstLine) && !supersededFiles.has(rel)) {
          stales.push(`STALE-4 superseded ${rel}: carries banner but not listed; run supersede`);
        }
      }
    }
  };
  scanForUnlistedSuperseded(ledgerDir, '');

  // FAIL form: `evidence` names folders of the root. One that resolves outside it is refused here and read by
  // no rule below.
  const evidenceDirs = [];
  for (const ev of state.evidence || []) {
    const absEv = resolve(rootDir, ev);
    if (!isInside(realRoot, existsSync(absEv) ? realpathSync(absEv) : absEv)) {
      fails.push(`FAIL form evidence ${ev}: outside the root`);
    } else {
      evidenceDirs.push(absEv);
    }
  }

  // STALE-5 ignored (with Git)
  if (usesGit(state.vcs, rootDir)) {
    const ignoredOk = new Set(state.ignored_ok || []);
    const allProofs = [];
    const walkProofs = (dir) => {
      if (!existsSync(dir)) return;
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        const abs = join(dir, ent.name);
        if (ent.isDirectory()) {
          if (ent.name === '.git') continue;
          walkProofs(abs);
        } else if (ent.isFile()) {
          const rp = realpathSync(abs);
          const relL = relative(realLedger, rp).replace(/\\/g, '/');
          const relR = relative(realRoot, rp).replace(/\\/g, '/');
          if (ignoredOk.has(relL) || ignoredOk.has(relR)) continue;
          allProofs.push({ rp, relR });
        }
      }
    };
    walkProofs(ledgerDir);
    for (const dir of evidenceDirs) walkProofs(dir);
    // Git answers for its work tree only, and refuses the whole list for one path outside it: a ledger kept
    // outside the root (--dir) is not asked about.
    const inTree = allProofs.filter((x) => isInside(realRoot, x.rp));
    const answer = gitIgnoredSet(rootDir, inTree.map((x) => x.relR));
    if (answer.error) {
      fails.push(`FAIL form git check-ignore: ${answer.error}`);
    } else {
      for (const p of inTree) {
        if (answer.ignored.has(p.relR)) {
          stales.push(`STALE-5 ignored ${p.relR}: take out of .gitignore or list under ignored_ok`);
        }
      }
    }
  }

  // STALE-6 name
  for (const [folderRel, patternStr] of Object.entries(state.names || {})) {
    const absFolder = join(ledgerDir, folderRel);
    if (!existsSync(absFolder)) continue;
    const re = new RegExp(patternStr);
    const numExtMap = new Map();
    for (const ent of readdirSync(absFolder, { withFileTypes: true })) {
      if (!ent.isFile() || ent.name.startsWith('.')) continue;
      if (!re.test(ent.name)) {
        stales.push(`STALE-6 name ${folderRel}/${ent.name}: rename the file`);
      } else {
        const numMatch = /\d+/.exec(ent.name);
        const dotIdx = ent.name.indexOf('.');
        const ext = dotIdx !== -1 ? ent.name.slice(dotIdx) : '';
        if (numMatch) {
          const key = `${numMatch[0]}|${ext}`;
          if (numExtMap.has(key)) {
            stales.push(`STALE-6 name ${folderRel}/${ent.name}: shares number with ${numExtMap.get(key)}; rename the file`);
          } else {
            numExtMap.set(key, ent.name);
          }
        }
      }
    }
  }

  // STALE-7 lag
  const eventsPath = join(ledgerDir, 'data', 'events.jsonl');
  const events = readJsonlSet(eventsPath, 'data/events.jsonl', fails);
  if (events.length > 0 && existsSync(eventsPath)) {
    const lastEvMs = statSync(eventsPath).mtimeMs;
    const maxLagMs = (state.max_lag_days ?? 1) * 86400 * 1000;
    const checkLagDir = (sub) => {
      const dir = join(ledgerDir, sub);
      if (!existsSync(dir)) return;
      const walk = (d) => {
        for (const ent of readdirSync(d, { withFileTypes: true })) {
          if (ent.name.startsWith('.')) continue;
          const abs = join(d, ent.name);
          if (ent.isDirectory()) walk(abs);
          else if (ent.isFile()) {
            const st = statSync(abs);
            const diffMs = st.mtimeMs - lastEvMs;
            if (diffMs > maxLagMs) {
              const days = Math.round(diffMs / 86400000);
              stales.push(`STALE-7 lag ${sub}/${relative(dir, abs).replace(/\\/g, '/')}: changed ${days} days after last event; record through the runner`);
            }
          }
        }
      };
      walk(dir);
    };
    checkLagDir('data');
    checkLagDir('lanes');
  }

  return { fails, stales };
}

function computeDispatch(state, pendingCards, checkRes) {
  recomputeStatuses(state);
  const ready = (state.items || []).filter((i) => i.status === 'ready');
  const readyIds = new Set(ready.map((i) => i.id));
  const firstReady = ready[0] || null;
  const weight = firstReady ? (firstReady.weight || 'mechanical') : 'mechanical';
  const model = weight === 'deep' ? 'heavier' : 'standard';

  // Parallel groups of ready items with disjoint writes and no mutual needs
  const groups = [];
  for (const it of ready) {
    let placed = false;
    for (const grp of groups) {
      const conflict = grp.some((other) => {
        if ((it.needs || []).includes(other.id) || (other.needs || []).includes(it.id)) return true;
        const wa = it.writes || [];
        const wb = other.writes || [];
        return wa.some((pa) => wb.some((pb) => patternsOverlap(pa, pb)));
      });
      if (!conflict) {
        grp.push(it);
        placed = true;
        break;
      }
    }
    if (!placed) groups.push([it]);
  }
  const parallel = groups.map((g) => g.map((i) => i.id));

  const hasCheckIssue = checkRes.fails.length > 0 || checkRes.stales.length > 0;
  const blockingPending = pendingCards.filter((c) => (c.holds || []).some((h) => readyIds.has(h)));
  let until = 'nothing ready';
  if (hasCheckIssue) until = checkRes.fails[0] || checkRes.stales[0];
  else if (blockingPending.length > 0) until = `pending decision ${blockingPending[0].id}`;
  else if (firstReady && firstReady.weight === 'deep') until = `deep item ${firstReady.id}`;
  else if (firstReady) until = `next checkpoint after ${firstReady.id}`;
  else if (pendingCards.length > 0) until = `pending decision ${pendingCards[0].id}`;

  const loop =
    !hasCheckIssue &&
    ready.some((i) => i.weight === 'mechanical') &&
    blockingPending.length === 0
      ? 'advance'
      : 'stop';

  return { weight, model, parallel, loop, until };
}

// The state block of a returned decisions file, `<!-- base-decisions {...} -->`, as the decision sheet writes it
// (8.11). The last block wins; a file without one, or with one that is not JSON, gives null.
function parseDecisionExport(rawText) {
  const blockRe = /<!--\s*base-decisions\s+(\{[\s\S]*?\})\s*-->/g;
  let last = null;
  let m;
  while ((m = blockRe.exec(rawText)) !== null) last = m;
  if (!last) return null;
  try { return JSON.parse(last[1]); } catch { return null; }
}

// The returned files recorded for a sheet, in the order they were ingested: `exports`, or for a sheet recorded
// before that member existed, its one `export_file`, whose digest is read from the file.
function recordedExports(sheet, ledgerDir = null) {
  if (Array.isArray(sheet.exports)) return sheet.exports;
  if (!sheet.export_file) return [];
  const abs = ledgerDir ? join(ledgerDir, sheet.export_file) : null;
  return [{ file: sheet.export_file, sha256: abs && existsSync(abs) ? sha256(readFileSync(abs)) : null }];
}

// The number of the sheet a recorded answer came from, read from the path of its archive.
function sheetNumberOf(archiveRel) {
  const m = /^data\/sheets\/(\d+)\.decisions(?:\.md$|\/)/.exec(archiveRel || '');
  return m ? Number(m[1]) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// The commands. Each entry of COMMANDS says what it reads on its command line (`positional` names, `options` of
// three kinds: a `flag`, a `value`, or a `list` of the words up to the next `--`), whether it works on a ledger,
// and whether runCommand takes the lock around it. `run` gets the words read and the ledger, and returns the exit
// code or throws Refused.

// The words of a command line, read against the entry of its command. Every fault refuses the call in one line.
function parseCommandLine(command, args) {
  const options = command.options || {};
  const names = command.positional || [];
  const values = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const kind = Object.hasOwn(options, a) ? options[a] : null;
    if (kind === 'flag') {
      values[a] = true;
    } else if (kind === 'value') {
      if (i + 1 >= args.length || args[i + 1] === '') refuse(`${a} requires a value`);
      values[a] = args[++i];
    } else if (kind === 'list') {
      const list = values[a] || [];
      while (i + 1 < args.length && !args[i + 1].startsWith('--')) list.push(args[++i]);
      if (list.length === 0) refuse(`${a} requires a value`);
      values[a] = list;
    } else if (a.startsWith('--')) {
      refuse(`unknown option: ${a}`);
    } else if (positional.length < names.length) {
      positional.push(a);
    } else {
      refuse(`unexpected argument: ${a}`);
    }
  }
  const words = { values };
  names.forEach((name, i) => { words[name] = positional[i] ?? null; });
  return words;
}

function cmdInit(w, { dirFlag }) {
  const programme = w.programme;
  const vcs = w.values['--vcs'] ?? 'auto';
  const testCommand = w.values['--test-command'] ?? null;
  if (!programme) refuse('init requires <programme>');
  if (programme.includes('/') || programme.includes('\\') || programme === '.' || programme === '..') {
    refuse(`invalid programme name: ${programme}`);
  }
  if (!['auto', 'git', 'none'].includes(vcs)) refuse(`invalid --vcs: ${vcs}`);

  const ledgerDir = dirFlag ? resolve(dirFlag) : resolve('.ledger', programme);
  if (existsSync(join(ledgerDir, 'data', 'state.json'))) refuse(`ledger already exists: ${ledgerDir}`);

  mkdirSync(join(ledgerDir, 'data', 'sheets'), { recursive: true });
  mkdirSync(join(ledgerDir, 'data', 'snapshots'), { recursive: true });
  mkdirSync(join(ledgerDir, 'lanes', 'main'), { recursive: true });

  const state = {
    form: 2,
    programme,
    created: todayIso(),
    vcs,
    seq: 0,
    test_command: testCommand,
    pages: ['lane-rules.md'],
    evidence: [],
    ignored_ok: ['data/.lock'],
    names: {
      'data/snapshots': '^[0-9]+\\.json$',
      'data/sheets': '^[0-9]+\\.(spec\\.json|sheet\\.html|decisions\\.md)$',
    },
    superseded: {},
    max_lag_days: 1,
    state_words: [
      '\\bnot (yet )?(committed|merged|pushed)\\b',
      '\\buncommitted\\b',
      '\\b(is|are|still) (owed|pending|in progress)\\b',
      '\\bas of (today|now)\\b',
    ],
    lanes: [{ id: 'main', scope: ['**'] }],
    items: [],
  };

  const decisions = { form: 1, programme, decisions: [], sheets: [] };
  atomicWrite(join(ledgerDir, 'data', 'state.json'), JSON.stringify(state, null, 2) + '\n');
  atomicWrite(join(ledgerDir, 'data', 'decisions.json'), JSON.stringify(decisions, null, 2) + '\n');
  atomicWrite(join(ledgerDir, 'data', 'inputs.jsonl'), '');
  atomicWrite(join(ledgerDir, 'data', 'findings.jsonl'), '');
  atomicWrite(join(ledgerDir, 'data', 'events.jsonl'), JSON.stringify({ t: nowIso(), command: 'init', item: null, lane: null }) + '\n');
  atomicWrite(join(ledgerDir, 'data', 'pending-decisions.jsonl'), '');
  const templateLaneRulesPath = join(__dirname, 'templates', 'lane-rules.md');
  const laneRulesText = existsSync(templateLaneRulesPath)
    ? readFileSync(templateLaneRulesPath, 'utf8')
    : DEFAULT_LANE_RULES;
  atomicWrite(join(ledgerDir, 'lane-rules.md'), laneRulesText);

  const rootDir = getRootDir(ledgerDir);
  if (usesGit(vcs, rootDir)) {
    atomicWrite(
      join(ledgerDir, '.gitattributes'),
      'data/findings.jsonl merge=union\ndata/inputs.jsonl merge=union\ndata/events.jsonl merge=union\n'
    );
  }

  writeRenderedFiles(ledgerDir, state, decisions, []);
  console.log(`initialized: ${ledgerDir}`);
  return 0;
}

function cmdCheck(w, { ledgerDir }) {
  const { fails, stales } = runCheck(ledgerDir, w.values['--lane'] ?? null);
  for (const f of fails) console.log(f);
  for (const s of stales) console.log(s);
  if (fails.length === 0 && stales.length === 0) {
    console.log('check: sound and true');
    return 0;
  }
  console.log(`check: ${fails.length} failed, ${stales.length} stale`);
  return 1;
}

function cmdNext(w, { ledgerDir }) {
  const laneFilter = w.values['--lane'] ?? null;
  const state = loadState(ledgerDir);
  const pending = loadPending(ledgerDir);
  const checkRes = runCheck(ledgerDir, laneFilter);
  const dispatch = computeDispatch(state, pending, checkRes);
  const checkLine =
    checkRes.fails.length === 0 && checkRes.stales.length === 0
      ? 'check: sound and true'
      : `check: ${checkRes.fails.length} failed, ${checkRes.stales.length} stale`;

  const relayedIds = unverifiedRelayedItems(state.items, loadFindings(ledgerDir)).map((i) => i.id);
  if (w.values['--json']) {
    console.log(JSON.stringify({
      programme: state.programme,
      seq: state.seq,
      check: checkLine,
      ready: state.items.filter((i) => i.status === 'ready').map((i) => i.id),
      claimed: state.items.filter((i) => i.status === 'claimed').map((i) => ({ id: i.id, lane: i.lane })),
      pending: pending.map((c) => c.id),
      relayed: relayedIds,
      dispatch,
    }));
    return 0;
  }

  // `--lite` and the plain form print the same bytes: the brief already holds the whole checkpoint. Each part has a
  // bound, so the print stays under NEXT_LITE_MAX_BYTES whatever the ids, the lanes and the lines of check hold.
  const briefPath = join(ledgerDir, 'brief.md');
  const brief = existsSync(briefPath) ? readFileSync(briefPath, 'utf8').trimEnd() : '';
  let laneLine = '';
  if (laneFilter) {
    const held = state.items.filter((i) => i.status === 'claimed' && i.lane === laneFilter).map((i) => i.id);
    const shown = held.slice(0, 5).join(', ') + (held.length > 5 ? ` (+${held.length - 5} more)` : '');
    laneLine = '\n' + cutBytes(`lane ${laneFilter} holds: ${shown || '(none)'}`, 160);
  }
  const dispatchLine = `dispatch: weight=${dispatch.weight} model=${dispatch.model} loop=${dispatch.loop} until=${cutBytes(dispatch.until, 160)}`;
  const text = `${cutBytes(brief, 1535)}${laneLine}\n\n${checkLine}\n${dispatchLine}\n`;
  const size = Buffer.byteLength(text, 'utf8');
  if (size >= NEXT_LITE_MAX_BYTES) {
    throw new Error(`next would print ${size} bytes, over the bound of ${NEXT_LITE_MAX_BYTES}: a bound of prog.mjs is wrong`);
  }
  process.stdout.write(text);
  return 0;
}

function cmdImpactDecision(w, { ledgerDir }) {
  const decId = w.decision;
  if (!decId) refuse('impact-decision requires <decision>');
  const state = loadState(ledgerDir);
  const rootDir = getRootDir(ledgerDir);
  const affected = itemsRestingOn(state.items, decId);
  // The id of a decision is its tag (`D7`). A produced file holds the tag when it stands there as a whole
  // word, so D1 never matches D10.
  const tagRe = new RegExp(`(?<![A-Za-z0-9_-])${decId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_-])`);
  const taggedFiles = [];
  for (const it of state.items) {
    for (const a of it.artifacts) {
      const abs = resolve(rootDir, a.path);
      if (existsSync(abs) && tagRe.test(readFileSync(abs, 'utf8'))) {
        taggedFiles.push(a.path);
      }
    }
  }
  console.log(`items: ${[...affected].join(', ') || '(none)'}`);
  console.log(`files: ${taggedFiles.join(', ') || '(none)'}`);
  return 0;
}

// The shell that runs test_command in `rootDir`, with its environment, or why there is none.
/**
 * @param {string} rootDir
 * @returns {{ path: string, env: NodeJS.ProcessEnv, failure: null } | { path?: undefined, env?: undefined, failure: string }}
 */
function testShell(rootDir) {
  const name = ON_WINDOWS ? 'cmd' : 'sh';
  const path = programOnPath(name);
  if (path === null) return { failure: `could not start: no ${name} in the fixed entries of PATH` };
  if (liesInside(path, rootDir)) {
    refuse(`${name} lies inside the folder ${rootDir}, so test_command is not run: ${path}; put a ${name} outside the folder first in PATH`);
  }
  refuseAlias(name, path);
  const env = programEnv(rootDir);
  if (ON_WINDOWS) env.NoDefaultCurrentDirectoryInExePath = '1';
  return { path, env, failure: null };
}

// test_command, run in the root with its output written to `logPath` as it comes, through a file descriptor: no
// buffer bounds the output. The outcome says how it ended, in the words of a refusal when it did not end with 0.
//
// test_command is a command line of the shell of the system (8.12), so it is handed whole to that shell: `sh -c`, and on
// Windows `cmd.exe /d /s /c`, as Node's own `shell` option does, and a line that quotes, chains or pipes keeps its
// meaning. The shell is found as git is, by its absolute path in the fixed entries of PATH, and one at or below the root
// is refused. The shell gets PATH without the empty, relative and inside-root entries, so no program the line names is
// found in the folder; cmd.exe also gets NoDefaultCurrentDirectoryInExePath, without which it looks for a program in
// its current directory, the root, before PATH.
function runTestCommand(command, rootDir, logPath) {
  const shell = testShell(rootDir);
  if (shell.failure !== null) return { exit: null, sha256: null, failure: shell.failure };
  const args = ON_WINDOWS ? ['/d', '/s', '/c', `"${command}"`] : ['-c', command];
  mkdirSync(dirname(logPath), { recursive: true });
  const tmpPath = `${logPath}.tmp.${process.pid}.${Date.now()}`;
  const fd = openSync(tmpPath, 'w');
  let r;
  try {
    r = spawnSync(shell.path, args, {
      cwd: rootDir, env: shell.env, windowsVerbatimArguments: ON_WINDOWS, stdio: ['ignore', fd, fd], timeout: TEST_TIMEOUT_MS, killSignal: 'SIGKILL',
    });
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(tmpPath, logPath);
  let failure = null;
  if (r.error && r.error.code === 'ETIMEDOUT') failure = `timed out after ${TEST_TIMEOUT_MS / 60000} minutes`;
  else if (r.error) failure = `could not start (${r.error.code || r.error.message})`;
  else if (r.signal) failure = `was stopped by ${r.signal}`;
  else if (r.status !== 0) failure = `exited ${r.status}`;
  return { exit: r.status ?? 1, sha256: sha256(readFileSync(logPath)), failure };
}

// The hand-back. test_command runs before the lock is taken, so a suite of several minutes never holds the other
// lanes; the claim is verified again under the lock before anything is recorded.
function cmdDone(w, { ledgerDir }) {
  const id = w.id;
  const artifactArgs = w.values['--artifact'] || [];
  const left = w.values['--left'] ?? null;
  const relayed = Boolean(w.values['--relayed']);
  if (!id || left === null) refuse('done requires <id> --left <text>');

  const preState = loadState(ledgerDir);
  const rootDir = getRootDir(ledgerDir);
  const useGit = usesGit(preState.vcs, rootDir);
  const preItem = preState.items.find((x) => x.id === id);
  if (!preItem) refuse(`unknown item: ${id}`);
  if (preItem.status === 'done') refuse(`item ${id} is already done`);
  if (preItem.status !== 'claimed') refuse(`item ${id} is ${preItem.status}, must be claimed first`);
  if (preItem.lease && Date.parse(preItem.lease.until) < Date.now()) {
    refuse(`done refused: lease expired for ${id} (${preItem.lane}); run release, claim or abandon`);
  }
  const expectedLane = preItem.lane;
  const preLaneObj = preState.lanes.find((l) => l.id === expectedLane);
  if (!preLaneObj) refuse(`unknown lane: ${expectedLane}; declare it with lane first`);
  const itemWrites = preItem.writes.length > 0 ? preItem.writes : null;

  const realRoot = realpathSync(rootDir);
  const realLedger = realpathSync(ledgerDir);
  for (const ap of artifactArgs) {
    const abs = resolve(rootDir, ap);
    if (!existsSync(abs)) refuse(`artifact not found: ${ap}`);
    const rp = realpathSync(abs);
    if (!isInside(realRoot, rp) && !isInside(realLedger, rp)) refuse(`artifact resolves outside root and ledger: ${ap}`);
    const relPath = relative(realRoot, rp).replace(/\\/g, '/');
    if (!inLaneScope(relPath, preLaneObj.scope)) refuse(`artifact ${relPath} outside lane ${expectedLane} scope`);
    if (itemWrites && !inLaneScope(relPath, itemWrites)) refuse(`artifact ${relPath} outside item ${id} writes patterns`);
  }

  let testOutcome = null;
  if (preState.test_command) {
    // test_command is code that a data file names, and any lane or pulled commit can change that file: a command
    // that no hand-back ran before is printed before it runs.
    if (!preState.items.some((i) => i.test && i.test.command === preState.test_command)) {
      console.log(`done: runs test_command, new since the last hand-back: ${preState.test_command}`);
    }
    const outcome = runTestCommand(preState.test_command, rootDir, join(ledgerDir, 'lanes', expectedLane, `test-${id}.log`));
    if (outcome.failure) refuse(`done refused: test_command ${outcome.failure}`);
    testOutcome = { command: preState.test_command, exit: outcome.exit, sha256: outcome.sha256, at: nowIso() };
  }

  const doneLock = acquireLedgerLock(ledgerDir);
  try {
    const state = loadState(ledgerDir);
    const item = state.items.find((x) => x.id === id);
    if (!item || item.status !== 'claimed' || item.lane !== expectedLane) {
      refuse(`done refused: item ${id} is no longer claimed by ${expectedLane}`);
    }
    if (item.lease && Date.parse(item.lease.until) < Date.now()) {
      refuse(`done refused: lease expired for ${id} (${item.lane}); run release, claim or abandon`);
    }
    const rev = useGit ? gitHeadRev(rootDir) : null;
    const recordedArts = [];
    for (const ap of artifactArgs) {
      const abs = resolve(rootDir, ap);
      if (!existsSync(abs)) refuse(`artifact not found: ${ap}`);
      const rp = realpathSync(abs);
      recordedArts.push({ path: relative(realRoot, rp).replace(/\\/g, '/'), sha256: sha256(readFileSync(rp)), rev });
    }
    item.status = 'done';
    item.artifacts = recordedArts;
    item.left = left;
    item.source = relayed ? 'relayed' : 'verbatim';
    item.test = testOutcome;
    item.lease = null;
    item.done_at = nowIso();
    commitStateAndRender(ledgerDir, state, 'done', id, item.lane);
    if (!useGit) writeSnapshot(ledgerDir, state);
    console.log(`done: ${id}`);
    return 0;
  } finally {
    releaseLedgerLock(doneLock);
  }
}

function cmdAdd(w, { ledgerDir, state }) {
  const { id, title } = w;
  const weight = w.values['--weight'] ?? 'mechanical';
  if (!id || !title) refuse('add requires <id> <title>');
  if (!['mechanical', 'deep'].includes(weight)) refuse(`invalid weight: ${weight}`);
  if (state.items.some((x) => x.id === id)) refuse(`item exists: ${id}`);
  state.items.push({
    id,
    title,
    status: 'todo',
    needs: w.values['--needs'] || [],
    blocked_by: [],
    decisions: w.values['--decision'] || [],
    writes: w.values['--writes'] || [],
    weight,
    lane: null,
    lease: null,
    artifacts: [],
    left: null,
    source: null,
    test: null,
  });
  commitStateAndRender(ledgerDir, state, 'add', id);
  console.log(`added: ${id}`);
  return 0;
}

function cmdLane(w, { ledgerDir, state }) {
  const id = w.id;
  const scope = w.values['--scope'] || [];
  if (!id || scope.length === 0) refuse('lane requires <id> --scope <pattern>...');
  if (id.includes('/') || id.includes('\\') || id === '.' || id === '..') refuse(`invalid lane id: ${id}`);
  const existing = state.lanes.find((l) => l.id === id);
  if (existing) existing.scope = scope;
  else state.lanes.push({ id, scope });
  mkdirSync(join(ledgerDir, 'lanes', id), { recursive: true });
  commitStateAndRender(ledgerDir, state, 'lane', null, id);
  console.log(`lane: ${id}`);
  return 0;
}

function cmdClaim(w, { ledgerDir, state }) {
  const id = w.id;
  const lane = w.values['--lane'] ?? null;
  const ttlText = w.values['--ttl'] ?? '120';
  if (!id || !lane) refuse('claim requires <id> --lane <lane>');
  if (!/^(0|[1-9][0-9]{0,5})$/.test(ttlText)) refuse(`--ttl takes a whole number of minutes: ${ttlText}`);
  const ttl = Number(ttlText);
  if (!state.lanes.some((l) => l.id === lane)) refuse(`unknown lane: ${lane}; declare it with lane first`);
  recomputeStatuses(state);
  const item = state.items.find((x) => x.id === id);
  if (!item) refuse(`unknown item: ${id}`);
  if (item.status === 'claimed' && item.lane !== lane && item.lease && Date.parse(item.lease.until) > Date.now()) {
    refuse(`item ${id} already claimed by ${item.lane}`);
  }
  if (item.status !== 'ready' && item.status !== 'claimed') refuse(`item ${id} is ${item.status}, cannot claim`);
  item.status = 'claimed';
  item.lane = lane;
  item.lease = { lane, until: new Date(Date.now() + ttl * 60000).toISOString() };
  mkdirSync(join(ledgerDir, 'lanes', lane), { recursive: true });
  commitStateAndRender(ledgerDir, state, 'claim', id, lane);
  console.log(`claimed: ${id} (${lane})`);
  return 0;
}

// The status table of 8.12: a claimed item is released by its lane, or by anyone once the lease ran out.
function cmdRelease(w, { ledgerDir, state }) {
  const id = w.id;
  const lane = w.values['--lane'] ?? null;
  if (!id) refuse('release requires <id> [--lane <lane>]');
  const item = state.items.find((x) => x.id === id);
  if (!item || item.status !== 'claimed') refuse(`item ${id} is not claimed`);
  const leaseRuns = item.lease && Date.parse(item.lease.until) > Date.now();
  if (leaseRuns && lane !== item.lane) {
    refuse(`release refused: ${id} is held by lane ${item.lane} until ${item.lease.until}; pass --lane ${item.lane}, or wait until the lease runs out`);
  }
  const oldLane = item.lane;
  item.status = 'todo';
  item.lane = null;
  item.lease = null;
  commitStateAndRender(ledgerDir, state, 'release', id, oldLane);
  console.log(`released: ${id}`);
  return 0;
}

// The status table of 8.12: todo, ready, claimed and blocked items are abandoned; a done item is reopened first.
function cmdAbandon(w, { ledgerDir, state }) {
  const id = w.id;
  const lane = w.values['--lane'] ?? null;
  const reason = w.values['--reason'] ?? null;
  if (!reason || (!id && !lane)) refuse('abandon requires <id> or --lane <lane>, and --reason <text>');
  const targets = id
    ? state.items.filter((x) => x.id === id)
    : state.items.filter((x) => x.lane === lane && x.status === 'claimed');
  if (targets.length === 0) refuse('no matching item to abandon');
  for (const it of targets) {
    if (it.status === 'done') refuse(`abandon refused: ${it.id} is done; reopen it first`);
    if (it.status === 'abandoned') refuse(`abandon refused: ${it.id} is abandoned already`);
  }
  for (const it of targets) {
    it.status = 'abandoned';
    it.lease = null;
    it.abandon_reason = reason;
    appendJsonl(join(ledgerDir, 'data', 'findings.jsonl'), {
      t: nowIso(),
      lane: it.lane || lane || 'main',
      item: it.id,
      text: `abandoned: ${reason}`,
    });
  }
  commitStateAndRender(ledgerDir, state, 'abandon', id, lane);
  console.log(`abandoned: ${targets.map((t) => t.id).join(', ')}`);
  return 0;
}

function cmdReopen(w, { ledgerDir, state }) {
  const id = w.id;
  if (!id) refuse('reopen requires <id>');
  const item = state.items.find((x) => x.id === id);
  if (!item) refuse(`unknown item: ${id}`);
  if (item.status !== 'abandoned' && item.status !== 'done') refuse(`item ${id} cannot be reopened from ${item.status}`);
  item.status = 'todo';
  item.lane = null;
  item.lease = null;
  appendJsonl(join(ledgerDir, 'data', 'findings.jsonl'), { t: nowIso(), lane: 'main', item: id, text: `reopened ${id}` });
  commitStateAndRender(ledgerDir, state, 'reopen', id);
  console.log(`reopened: ${id}`);
  return 0;
}

function cmdNote(w, { ledgerDir, state }) {
  const text = w.text;
  const itemId = w.values['--item'] ?? null;
  const laneId = w.values['--lane'] ?? 'main';
  if (!text) refuse('note requires <text>');
  if (itemId !== null && !state.items.some((x) => x.id === itemId)) refuse(`unknown item: ${itemId}`);
  appendJsonl(join(ledgerDir, 'data', 'findings.jsonl'), { t: nowIso(), lane: laneId, item: itemId, text });
  appendJsonl(join(ledgerDir, 'data', 'events.jsonl'), { t: nowIso(), command: 'note', item: itemId, lane: laneId });
  writeRenderedFiles(ledgerDir, state, loadDecisions(ledgerDir), loadPending(ledgerDir));
  console.log('noted');
  return 0;
}

function cmdInput(w, { ledgerDir }) {
  const words = w.words;
  if (!words) refuse('input requires <words>');
  appendJsonl(join(ledgerDir, 'data', 'inputs.jsonl'), { t: nowIso(), source: w.values['--relayed'] ? 'relayed' : 'verbatim', words });
  appendJsonl(join(ledgerDir, 'data', 'events.jsonl'), { t: nowIso(), command: 'input', item: null, lane: null });
  console.log('recorded input');
  return 0;
}

function cmdDecideQueue(w, { ledgerDir, state, useGit }) {
  const fragPath = w.values['--add'] ?? null;
  if (!fragPath || !existsSync(fragPath)) refuse('decide-queue requires --add <fragment.json>');
  let card;
  try {
    card = JSON.parse(readFileSync(fragPath, 'utf8'));
  } catch {
    refuse('invalid decision card fragment: not JSON');
  }
  if (!isObj(card) || !isStr(card.id) || !card.id || !isStr(card.title) || !card.title) refuse('invalid decision card fragment');
  if (card.holds !== undefined && !isStrList(card.holds)) refuse('invalid decision card fragment: holds is not a list of item ids');
  for (const hid of card.holds || []) {
    if (!state.items.some((x) => x.id === hid)) refuse(`decide-queue refused: card ${card.id} holds unknown item ${hid}`);
  }
  // The fragment is tested by the renderer (--check) inside a one-card spec before any item is blocked.
  // Without the renderer nothing can test it, and a card nobody tested is never queued.
  const renderer = findRendererPath();
  if (!renderer) refuse('decide-queue refused: render-decision-sheet.mjs is not beside the runner, so the card cannot be checked');
  const tmpSpecDir = mkdtempSync(join(tmpdir(), 'base-card-check-'));
  try {
    const checkSpec = {
      form: 1,
      title: `Check: ${card.id}`,
      intro: 'Check single card fragment.',
      map: { title: 'Card', columns: ['Card', 'Title'], rows: [{ cells: [card.id, card.title], card: card.id }] },
      sections: [{ title: 'Card', cards: [card] }],
    };
    const tmpSpecPath = join(tmpSpecDir, 'spec.json');
    writeFileSync(tmpSpecPath, JSON.stringify(checkSpec, null, 2) + '\n', 'utf8');
    const chk = runRenderer(renderer, [tmpSpecPath, '--check']);
    if (!chk.ok) refuse(`invalid decision card fragment: ${chk.said}`);
  } finally {
    rmSync(tmpSpecDir, { recursive: true, force: true });
  }

  // The queue is written first and the state last: a run cut between the two leaves a card that holds an item
  // which does not wait for it, and check names it (FAIL reference).
  const pending = loadPending(ledgerDir).filter((c) => c.id !== card.id);
  pending.push(card);
  savePending(ledgerDir, pending);
  for (const hid of card.holds || []) {
    const it = state.items.find((x) => x.id === hid);
    if (!it.blocked_by.includes(card.id)) it.blocked_by.push(card.id);
    if (!it.decisions.includes(card.id)) it.decisions.push(card.id);
    if (it.status !== 'done' && it.status !== 'abandoned') {
      it.status = 'blocked';
      it.lease = null;
      it.lane = null;
    }
  }
  commitStateAndRender(ledgerDir, state, 'decide-queue', null, null);
  if (!useGit) writeSnapshot(ledgerDir, state);
  console.log(`queued: ${card.id}`);
  return 0;
}

function cmdDecideSheet(w, { ledgerDir, state }) {
  const outOverride = w.values['--out'] ?? null;
  const lang = w.values['--lang'] ?? null;
  const pending = loadPending(ledgerDir);
  if (pending.length === 0) refuse('no pending decisions to render');
  const renderer = findRendererPath();
  if (!renderer) refuse('render-decision-sheet.mjs not found');

  const sheetsDir = join(ledgerDir, 'data', 'sheets');
  mkdirSync(sheetsDir, { recursive: true });
  const existingNums = readdirSync(sheetsDir)
    .map((n) => /^(\d+)\.spec\.json$/.exec(n))
    .filter(Boolean)
    .map((m) => parseInt(m[1], 10));
  const nextNum = existingNums.length ? Math.max(...existingNums) + 1 : 1;

  const cleanCards = pending.map((c) => {
    const { person_comment, last_answer, ...rest } = c;
    if (person_comment && typeof rest.context === 'string' && !rest.context.includes(person_comment)) {
      return { ...rest, context: `${rest.context}\n\nEarlier answer (${last_answer || 'none'}): ${person_comment}` };
    }
    return rest;
  });
  const spec = {
    form: 1,
    title: `Decisions: ${state.programme} (sheet ${nextNum})`,
    intro: `Pending choices for ${state.programme}.`,
    map: {
      title: 'Pending choices',
      columns: ['Card', 'Title', 'Holds'],
      rows: cleanCards.map((c) => ({
        cells: [c.id, c.title, (c.holds || []).join(', ') || 'none'],
        card: c.id,
      })),
    },
    sections: [{ title: 'Decisions', cards: cleanCards }],
  };
  const specPath = join(sheetsDir, `${nextNum}.spec.json`);
  const specText = JSON.stringify(spec, null, 2) + '\n';
  atomicWrite(specPath, specText);
  // The sheet is always kept in data/sheets/, where `sheet_file` names it; `--out` puts a copy where the
  // person wants to open it.
  const htmlPath = join(sheetsDir, `${nextNum}.sheet.html`);
  const outPath = outOverride ? resolve(outOverride) : htmlPath;
  const rendered = runRenderer(renderer, [specPath, '--out', htmlPath, ...(lang ? ['--lang', lang] : [])]);
  if (!rendered.ok) refuse(`render-decision-sheet.mjs failed: ${rendered.said.split('\n')[0]}`);
  if (outPath !== htmlPath) {
    mkdirSync(dirname(outPath), { recursive: true });
    copyFileSync(htmlPath, outPath);
  }

  const decs = loadDecisions(ledgerDir);
  decs.sheets.push({
    number: nextNum,
    spec_file: `data/sheets/${nextNum}.spec.json`,
    spec_sha256: sha256(specText),
    sheet_file: `data/sheets/${nextNum}.sheet.html`,
    export_file: null,
    exports: [],
  });
  atomicWrite(join(ledgerDir, 'data', 'decisions.json'), JSON.stringify(decs, null, 2) + '\n');
  appendJsonl(join(ledgerDir, 'data', 'events.jsonl'), { t: nowIso(), command: 'decide-sheet', item: null, lane: null });
  console.log(outPath);
  return 0;
}

// The answers of a returned file, each tested against the card of the sheet before anything is written: the call
// records every answer of the file or none.
function readReturnedAnswers(block, cardsById, sheetRec, decs, olderSheet) {
  const answers = [];
  for (const [cardId, ans] of Object.entries(block.answers)) {
    if (!isObj(ans)) refuse(`decide-ingest refused: the answer to ${cardId} is not an object`);
    const card = cardsById.get(cardId);
    if (!card) refuse(`decide-ingest refused: ${cardId} is no card of sheet ${sheetRec.number}`);
    const opt = ans.option ?? null;
    const optionIds = (card.options || []).map((o) => o.id);
    if (opt !== null && opt !== 'none' && !optionIds.includes(opt)) {
      refuse(`decide-ingest refused: the answer to ${cardId} names ${String(opt)}, which is no option of the card (${optionIds.join(', ')} or none)`);
    }
    if (ans.comment !== undefined && !isStr(ans.comment)) refuse(`decide-ingest refused: the comment of ${cardId} is not text`);
    if (opt === null) continue;
    const existing = decs.decisions.find((d) => d.id === cardId);
    const wasSheet = existing ? sheetNumberOf(existing.sheet) : null;
    if (!olderSheet && wasSheet !== null && wasSheet > sheetRec.number) {
      refuse(`decide-ingest refused: ${cardId} was answered on sheet ${wasSheet}, later than sheet ${sheetRec.number} of this file; pass --older-sheet to replace that answer`);
    }
    answers.push({ cardId, card, opt, custom: ans.custom ?? '', comment: ans.comment ?? '' });
  }
  return answers;
}

function cmdDecideIngest(w, { ledgerDir, state }) {
  const exportPath = w.file;
  if (!exportPath || !existsSync(exportPath)) refuse('decide-ingest requires <decisions file>');
  const rawBytes = readFileSync(exportPath);
  const stateBlock = parseDecisionExport(rawBytes.toString('utf8'));
  if (!stateBlock || !isStr(stateBlock.spec_sha256) || !isObj(stateBlock.answers)) {
    refuse('invalid decisions export: missing state block');
  }

  const decs = loadDecisions(ledgerDir);
  const sheetRec = decs.sheets.find((s) => s.spec_sha256 === stateBlock.spec_sha256);
  if (!sheetRec) refuse('spec_sha256 does not match any sheet written by this ledger');
  const exportSha = sha256(rawBytes);
  for (const sheet of decs.sheets) {
    const seen = recordedExports(sheet, ledgerDir).find((e) => e.sha256 === exportSha);
    if (seen) refuse(`decide-ingest refused: this file was ingested already, as ${seen.file}`);
  }

  const specAbs = resolve(ledgerDir, sheetRec.spec_file);
  if (!isInside(resolve(ledgerDir), specAbs)) refuse(`data/decisions.json: ${sheetRec.spec_file} lies outside the ledger; run check`);
  const specObj = readJsonFile(specAbs, sheetRec.spec_file);
  const cardsById = new Map();
  for (const sec of specObj.sections || []) {
    for (const c of sec.cards || []) cardsById.set(c.id, c);
  }
  const answers = readReturnedAnswers(stateBlock, cardsById, sheetRec, decs, Boolean(w.values['--older-sheet']));

  // Each returned file of a sheet is kept under its own name: the first where 8.12 puts it, `<n>.decisions.md`,
  // the next ones in the folder `<n>.decisions/`, numbered in the order they came back.
  const prior = recordedExports(sheetRec, ledgerDir);
  let k = prior.length + 1;
  const archiveOf = (n) => (n === 1 ? `data/sheets/${sheetRec.number}.decisions.md` : `data/sheets/${sheetRec.number}.decisions/${n}.md`);
  while (existsSync(join(ledgerDir, archiveOf(k))) && resolve(exportPath) !== resolve(ledgerDir, archiveOf(k))) k++;
  const archiveRel = archiveOf(k);
  const archivePath = join(ledgerDir, archiveRel);
  if (resolve(exportPath) !== resolve(archivePath)) atomicWrite(archivePath, rawBytes);
  sheetRec.export_file = archiveRel;
  sheetRec.exports = [...prior, { file: archiveRel, sha256: exportSha }];

  const pendingById = new Map(loadPending(ledgerDir).map((c) => [c.id, c]));
  const dateStr = isStr(stateBlock.date) && /^\d{4}-\d{2}-\d{2}$/.test(stateBlock.date) ? stateBlock.date : todayIso();

  for (const { cardId, card, opt, custom, comment } of answers) {
    const recOpt = (card.options || []).find((o) => o.recommended)?.id || '';
    const chosenObj = (card.options || []).find((o) => o.id === opt);
    const label = chosenObj
      ? chosenObj.label
      : (custom === true ? 'own answer' : (isStr(custom) && custom ? custom : 'Not this'));

    const existingDec = decs.decisions.find((d) => d.id === cardId);
    const changed = existingDec && (existingDec.option !== opt || existingDec.comment !== comment);
    if (existingDec) {
      existingDec.earlier.push({
        option: existingDec.option,
        label: existingDec.label,
        comment: existingDec.comment,
        date: existingDec.date,
        sheet: existingDec.sheet,
      });
      Object.assign(existingDec, { option: opt, label, comment, custom, date: dateStr, sheet: archiveRel });
    } else {
      decs.decisions.push({ id: cardId, title: card.title, option: opt, label, recommended: recOpt, comment, custom, date: dateStr, sheet: archiveRel, earlier: [] });
    }

    if (opt !== 'none') {
      // A concrete option releases the items the card held and takes the card out of the queue.
      pendingById.delete(cardId);
      for (const it of state.items) it.blocked_by = it.blocked_by.filter((b) => b !== cardId);
    } else {
      // `none` (Not this, or an answer of the person's own) keeps the card pending with the person's words, and
      // its items stay blocked until a session queues the card again, rewritten.
      pendingById.set(cardId, { ...card, person_comment: comment, last_answer: label });
      for (const hid of card.holds || []) {
        const it = state.items.find((x) => x.id === hid);
        if (!it) continue;
        if (!it.blocked_by.includes(cardId)) it.blocked_by.push(cardId);
        if (it.status !== 'done' && it.status !== 'abandoned') {
          it.status = 'blocked';
          it.lease = null;
          it.lane = null;
        }
      }
    }

    // An answer that changed sends back to todo every done or claimed item that rested on the decision, with one
    // line of the findings each (8.12, closure 4).
    if (changed) {
      const affected = itemsRestingOn(state.items, cardId);
      for (const it of state.items) {
        if (affected.has(it.id) && (it.status === 'done' || it.status === 'claimed')) {
          it.status = 'todo';
          it.lane = null;
          it.lease = null;
          appendJsonl(join(ledgerDir, 'data', 'findings.jsonl'), { t: nowIso(), lane: 'runner', item: it.id, text: `invalidated by changed decision ${cardId}` });
        }
      }
    }
  }

  // The state is written last (see decide-queue).
  atomicWrite(join(ledgerDir, 'data', 'decisions.json'), JSON.stringify(decs, null, 2) + '\n');
  savePending(ledgerDir, [...pendingById.values()]);
  commitStateAndRender(ledgerDir, state, 'decide-ingest', null, null);
  console.log(`ingested: ${archiveRel}`);
  return 0;
}

function cmdSupersede(w, { ledgerDir, state, rootDir }) {
  const oldFile = w.file;
  const byFile = w.values['--by'] ?? null;
  if (!oldFile || !byFile) refuse('supersede requires <file> --by <file>');
  if (/[\r\n]/.test(byFile)) refuse('invalid --by path');
  const absOld = existsSync(join(ledgerDir, oldFile)) ? join(ledgerDir, oldFile) : resolve(rootDir, oldFile);
  if (!existsSync(absOld) || !statSync(absOld).isFile()) refuse(`file not found: ${oldFile}`);
  const realOld = realpathSync(absOld);
  if (!isInside(realpathSync(rootDir), realOld) && !isInside(realpathSync(ledgerDir), realOld)) {
    refuse(`supersede path lies outside root and ledger: ${oldFile}`);
  }
  const content = readFileSync(absOld, 'utf8').replace(/\r\n/g, '\n');
  const banner = `> Superseded by ${byFile}.`;
  const nextContent = content.startsWith(banner) ? content : `${banner}\n\n${content}`;
  atomicWrite(absOld, nextContent);
  state.superseded[oldFile] = byFile;
  commitStateAndRender(ledgerDir, state, 'supersede', null, null);

  // Print the pages that still name the old file.
  for (const pageRel of state.pages) {
    const pAbs = join(ledgerDir, pageRel);
    if (existsSync(pAbs) && readFileSync(pAbs, 'utf8').includes(oldFile)) {
      console.log(`still referenced in: ${pageRel}`);
    }
  }
  console.log(`superseded: ${oldFile} -> ${byFile}`);
  return 0;
}

function cmdRender(w, { ledgerDir, state }) {
  writeRenderedFiles(ledgerDir, state, loadDecisions(ledgerDir), loadPending(ledgerDir));
  console.log('rendered');
  return 0;
}

function cmdSnapshot(w, { ledgerDir, state }) {
  console.log(`snapshot: ${writeSnapshot(ledgerDir, state)}`);
  return 0;
}

// `ledger`: whether the command works on a ledger folder. `needsLock`: whether runCommand takes the lock around
// it and gives it the state, loaded under the lock. `done` takes the lock itself, after its test has run.
const COMMANDS = {
  init: { ledger: false, positional: ['programme'], options: { '--vcs': 'value', '--test-command': 'value' }, run: cmdInit },
  selftest: { ledger: false, run: () => runSelftest() },
  check: { ledger: true, needsLock: false, options: { '--lane': 'value' }, run: cmdCheck },
  next: { ledger: true, needsLock: false, options: { '--lane': 'value', '--json': 'flag', '--lite': 'flag' }, run: cmdNext },
  'impact-decision': { ledger: true, needsLock: false, positional: ['decision'], run: cmdImpactDecision },
  done: { ledger: true, needsLock: false, positional: ['id'], options: { '--artifact': 'list', '--left': 'value', '--relayed': 'flag' }, run: cmdDone },
  add: { ledger: true, needsLock: true, positional: ['id', 'title'], options: { '--needs': 'list', '--writes': 'list', '--decision': 'list', '--weight': 'value' }, run: cmdAdd },
  lane: { ledger: true, needsLock: true, positional: ['id'], options: { '--scope': 'list' }, run: cmdLane },
  claim: { ledger: true, needsLock: true, positional: ['id'], options: { '--lane': 'value', '--ttl': 'value' }, run: cmdClaim },
  release: { ledger: true, needsLock: true, positional: ['id'], options: { '--lane': 'value' }, run: cmdRelease },
  abandon: { ledger: true, needsLock: true, positional: ['id'], options: { '--lane': 'value', '--reason': 'value' }, run: cmdAbandon },
  reopen: { ledger: true, needsLock: true, positional: ['id'], run: cmdReopen },
  note: { ledger: true, needsLock: true, positional: ['text'], options: { '--item': 'value', '--lane': 'value' }, run: cmdNote },
  input: { ledger: true, needsLock: true, positional: ['words'], options: { '--relayed': 'flag' }, run: cmdInput },
  'decide-queue': { ledger: true, needsLock: true, options: { '--add': 'value' }, run: cmdDecideQueue },
  'decide-sheet': { ledger: true, needsLock: true, options: { '--out': 'value', '--lang': 'value' }, run: cmdDecideSheet },
  'decide-ingest': { ledger: true, needsLock: true, positional: ['file'], options: { '--older-sheet': 'flag' }, run: cmdDecideIngest },
  supersede: { ledger: true, needsLock: true, positional: ['file'], options: { '--by': 'value' }, run: cmdSupersede },
  render: { ledger: true, needsLock: true, run: cmdRender },
  snapshot: { ledger: true, needsLock: true, run: cmdSnapshot },
};

// The dispatcher: reads `--dir` wherever it stands, finds the command and its ledger, takes the lock where the
// command needs it, and returns the exit code. A refusal (Refused, LockBusy) is printed by the entry point.
function runCommand(argv) {
  let dirFlag = null;
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dir') {
      if (i + 1 >= argv.length || argv[i + 1] === '') refuse('--dir requires a value');
      dirFlag = argv[++i];
    } else {
      rest.push(argv[i]);
    }
  }
  const [name, ...args] = rest;
  if (!name) refuse('usage: prog.mjs <command> [--dir <ledger>]');
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : null;
  if (!command) refuse(`unknown command: ${name}`);
  const words = parseCommandLine(command, args);
  if (!command.ledger) return command.run(words, { dirFlag });

  const ledgerDir = resolveLedgerDir(dirFlag);
  if (!ledgerDir || !existsSync(join(ledgerDir, 'data', 'state.json'))) refuse('ledger not found; pass --dir <ledger folder>');
  if (!command.needsLock) return command.run(words, { ledgerDir });
  const lock = acquireLedgerLock(ledgerDir);
  try {
    const state = loadState(ledgerDir);
    const rootDir = getRootDir(ledgerDir);
    return command.run(words, { ledgerDir, state, rootDir, useGit: usesGit(state.vcs, rootDir) });
  } finally {
    releaseLedgerLock(lock);
  }
}

// The runner run as a child by the selftest, bounded by the limit of a test command.
function runSub(args, cwd) {
  return spawnSync(process.execPath, [__filename, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: TEST_TIMEOUT_MS,
  });
}

// The cases selftest declares. A case that cannot be played here is printed and counts as not held: the last
// line always says how many of these held.
const SELFTEST_CASES = 12;

function runSelftest() {
  const baseTmp = mkdtempSync(join(tmpdir(), 'prog-selftest-'));
  const gitAvail = hasGitInstalled();
  let held = 0;
  let recorded = 0;

  const makeFreshLedger = (name, { withGit = false, testCmd = null } = {}) => {
    const workDir = join(baseTmp, name);
    mkdirSync(workDir, { recursive: true });
    if (withGit && gitAvail) {
      for (const args of [['init', '-q'], ['config', 'user.email', 'test@example.com'], ['config', 'user.name', 'Test']]) {
        const r = git(['-C', workDir, ...args]);
        if (r.error || r.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${workDir}: ${r.error || r.stderr.trim()}`);
      }
    }
    const initArgs = ['init', name, '--vcs', withGit ? 'git' : 'none'];
    if (testCmd) initArgs.push('--test-command', testCmd);
    const r = runSub(initArgs, workDir);
    if (r.status !== 0) throw new Error(`init failed for ${name}: ${r.stderr}`);
    return { workDir, ledgerDir: join(workDir, '.ledger', name) };
  };

  const record = (name, ok, detail = '') => {
    recorded++;
    if (ok) {
      held++;
      console.log(`${name}: held`);
    } else {
      console.log(`${name}: FAILED${detail ? ' (' + detail + ')' : ''}`);
    }
  };

  try {
    // The probe `generated` (STALE-1).
    {
      const { workDir, ledgerDir } = makeFreshLedger('p1-generated');
      const stPath = join(ledgerDir, 'STATE.md');
      writeFileSync(stPath, readFileSync(stPath, 'utf8') + 'x');
      const c1 = runSub(['check', '--dir', ledgerDir], workDir);
      const lines = c1.stdout.trim().split('\n');
      const ok1 = c1.status === 1 && lines.length === 2 && lines[0].startsWith('STALE-1 generated') && lines[0].includes('STATE.md');
      runSub(['render', '--dir', ledgerDir], workDir);
      const c2 = runSub(['check', '--dir', ledgerDir], workDir);
      record('generated', ok1 && c2.status === 0, lines.join(' | '));
    }

    // The probe `path` (STALE-2). The page first holds the hard forms of the reading (8.12): a name with an accent
    // written in another normal form, a name with a space between `<` and `>` and as percent escapes, a line
    // range, carriage returns before the line feeds, and a missing path inside a fenced block. All of them are
    // sound, so `check` passes; then one link to a missing file is the one line of STALE-2.
    {
      const { workDir, ledgerDir } = makeFreshLedger('p2-path');
      const lr = join(ledgerDir, 'lane-rules.md');
      const orig = readFileSync(lr, 'utf8');
      const accented = 'Caf\u00e9 notes.md';
      writeFileSync(join(ledgerDir, 'lanes', 'main', accented), '# Notes\n');
      writeFileSync(join(ledgerDir, 'lanes', 'main', 'plan.md'), '# Plan\n');
      const hard = [
        '',
        `See [the notes](<lanes/main/${accented.normalize('NFD')}>).`,
        'See [the notes](lanes/main/Caf%C3%A9%20notes.md).',
        'See `lanes/main/plan.md:12-20`.',
        '```',
        'See [an example](no-such-example.md).',
        '```',
        '',
      ].join('\r\n');
      writeFileSync(lr, orig + hard);
      const c0 = runSub(['check', '--dir', ledgerDir], workDir);
      writeFileSync(lr, orig + hard + 'See [missing](no-such-file.md).\r\n');
      const c1 = runSub(['check', '--dir', ledgerDir], workDir);
      const lines = c1.stdout.trim().split('\n');
      const ok1 = c1.status === 1 && lines.length === 2 && lines[0].startsWith('STALE-2 path') && lines[0].includes('lane-rules.md') && lines[0].includes('no-such-file.md');
      writeFileSync(lr, orig);
      const c2 = runSub(['check', '--dir', ledgerDir], workDir);
      record('path', c0.status === 0 && ok1 && c2.status === 0, [c0.stdout.trim(), ...lines].join(' | '));
    }

    // The probe `state` (STALE-3).
    {
      const { workDir, ledgerDir } = makeFreshLedger('p3-state');
      const lr = join(ledgerDir, 'lane-rules.md');
      const orig = readFileSync(lr, 'utf8');
      writeFileSync(lr, orig + '\nThis lane is still pending.\n');
      const c1 = runSub(['check', '--dir', ledgerDir], workDir);
      const lines = c1.stdout.trim().split('\n');
      const ok1 = c1.status === 1 && lines.length === 2 && lines[0].startsWith('STALE-3 state') && lines[0].includes('lane-rules.md');
      writeFileSync(lr, orig);
      const c2 = runSub(['check', '--dir', ledgerDir], workDir);
      record('state', ok1 && c2.status === 0, lines.join(' | '));
    }

    // The probe `superseded` (STALE-4).
    {
      const { workDir, ledgerDir } = makeFreshLedger('p4-superseded');
      const oldF = join(ledgerDir, 'old-doc.md');
      const newF = join(ledgerDir, 'new-doc.md');
      writeFileSync(oldF, '# Old\n');
      writeFileSync(newF, '# New\n');
      runSub(['supersede', 'old-doc.md', '--by', 'new-doc.md', '--dir', ledgerDir], workDir);
      writeFileSync(oldF, '# Old without banner\n');
      const c1 = runSub(['check', '--dir', ledgerDir], workDir);
      const lines = c1.stdout.trim().split('\n');
      const ok1 = c1.status === 1 && lines.length === 2 && lines[0].startsWith('STALE-4 superseded') && lines[0].includes('old-doc.md');
      runSub(['supersede', 'old-doc.md', '--by', 'new-doc.md', '--dir', ledgerDir], workDir);
      const c2 = runSub(['check', '--dir', ledgerDir], workDir);
      record('superseded', ok1 && c2.status === 0, lines.join(' | '));
    }

    // The probe `ignored` (STALE-5).
    if (!gitAvail) {
      recorded++;
      console.log('ignored: not played, no git');
    } else {
      const { workDir, ledgerDir } = makeFreshLedger('p5-ignored', { withGit: true });
      writeFileSync(join(workDir, '.gitignore'), '*.proof\n');
      const proofFile = join(ledgerDir, 'lanes', 'main', 'check.proof');
      writeFileSync(proofFile, 'ok\n');
      const c1 = runSub(['check', '--dir', ledgerDir], workDir);
      const lines = c1.stdout.trim().split('\n');
      const ok1 = c1.status === 1 && lines.length === 2 && lines[0].startsWith('STALE-5 ignored') && lines[0].includes('check.proof');
      writeFileSync(join(workDir, '.gitignore'), '');
      const c2 = runSub(['check', '--dir', ledgerDir], workDir);
      record('ignored', ok1 && c2.status === 0, lines.join(' | '));
    }

    // The probe `name` (STALE-6).
    {
      const { workDir, ledgerDir } = makeFreshLedger('p6-name');
      const bad = join(ledgerDir, 'data', 'snapshots', 'seven.json');
      writeFileSync(bad, '{}\n');
      const c1 = runSub(['check', '--dir', ledgerDir], workDir);
      const lines = c1.stdout.trim().split('\n');
      const ok1 = c1.status === 1 && lines.length === 2 && lines[0].startsWith('STALE-6 name') && lines[0].includes('seven.json');
      unlinkSync(bad);
      const c2 = runSub(['check', '--dir', ledgerDir], workDir);
      record('name', ok1 && c2.status === 0, lines.join(' | '));
    }

    // The probe `lag` (STALE-7).
    {
      const { workDir, ledgerDir } = makeFreshLedger('p7-lag');
      const noteF = join(ledgerDir, 'lanes', 'main', 'notes.md');
      writeFileSync(noteF, 'NEXT: continue\n');
      const future = new Date(Date.now() + 3 * 86400 * 1000);
      utimesSync(noteF, future, future);
      const c1 = runSub(['check', '--dir', ledgerDir], workDir);
      const lines = c1.stdout.trim().split('\n');
      const ok1 = c1.status === 1 && lines.length === 2 && lines[0].startsWith('STALE-7 lag') && lines[0].includes('lanes/');
      const now = new Date();
      utimesSync(noteF, now, now);
      const c2 = runSub(['check', '--dir', ledgerDir], workDir);
      record('lag', ok1 && c2.status === 0, lines.join(' | '));
    }

    // The probe `resume`.
    {
      const { workDir, ledgerDir } = makeFreshLedger('p8-resume');
      runSub(['add', 'I1', 'First task', '--dir', ledgerDir], workDir);
      runSub(['add', 'I2', 'Second task', '--dir', ledgerDir], workDir);
      runSub(['add', 'I3', 'Blocked task', '--dir', ledgerDir], workDir);
      runSub(['claim', 'I1', '--lane', 'main', '--dir', ledgerDir], workDir);
      const frag = join(workDir, 'frag.json');
      writeFileSync(frag, JSON.stringify({
        id: 'C1', kind: 'confirm', title: 'Confirm choice', context: 'Ctx',
        options: [{ id: 'a', label: 'Opt A', recommended: true }],
        holds: ['I3'],
      }));
      runSub(['decide-queue', '--add', frag, '--dir', ledgerDir], workDir);
      const nx = runSub(['next', '--lite', '--dir', ledgerDir], workDir);
      const briefBytes = readFileSync(join(ledgerDir, 'brief.md'), 'utf8').trimEnd();
      const ok =
        nx.status === 0 &&
        Buffer.byteLength(nx.stdout, 'utf8') < 2048 &&
        nx.stdout.startsWith(briefBytes) &&
        nx.stdout.includes('I1') &&
        nx.stdout.includes('I2') &&
        nx.stdout.includes('C1');
      record('resume', ok);
    }

    // The probe `compaction`.
    {
      const { workDir, ledgerDir } = makeFreshLedger('p9-compaction');
      // A temporary file left by a cut write, and the lock of a dead process, older than 30 seconds.
      writeFileSync(join(ledgerDir, 'data', 'state.json.tmp.999999.0'), '{torn');
      const lockP = join(ledgerDir, 'data', '.lock');
      writeFileSync(lockP, JSON.stringify({ pid: 999999, at: '2020-01-01T00:00:00Z', ts: 1000 }) + '\n');
      const oldTime = new Date(Date.now() - 60000);
      utimesSync(lockP, oldTime, oldTime);
      const addRes = runSub(['add', 'I1', 'After crash', '--dir', ledgerDir], workDir);
      unlinkSync(join(ledgerDir, 'data', 'state.json.tmp.999999.0'));
      const chk = runSub(['check', '--dir', ledgerDir], workDir);
      const findings = readFileSync(join(ledgerDir, 'data', 'findings.jsonl'), 'utf8');
      const ok = addRes.status === 0 && chk.status === 0 && chk.stdout.includes('check: sound and true') && findings.includes('stale lock');
      record('compaction', ok);
    }

    // The probe `lanes`.
    {
      const { workDir, ledgerDir } = makeFreshLedger('p10-lanes');
      runSub(['lane', 'L1', '--scope', 'a/**', '--dir', ledgerDir], workDir);
      runSub(['lane', 'L2', '--scope', 'b/**', '--dir', ledgerDir], workDir);
      runSub(['add', 'A1', 'Task A', '--writes', 'a/**', '--dir', ledgerDir], workDir);
      runSub(['add', 'B1', 'Task B', '--writes', 'b/**', '--dir', ledgerDir], workDir);
      runSub(['claim', 'A1', '--lane', 'L1', '--dir', ledgerDir], workDir);
      runSub(['claim', 'B1', '--lane', 'L2', '--dir', ledgerDir], workDir);
      runSub(['note', 'finding from L1', '--lane', 'L1', '--item', 'A1', '--dir', ledgerDir], workDir);
      runSub(['note', 'finding from L2', '--lane', 'L2', '--item', 'B1', '--dir', ledgerDir], workDir);
      mkdirSync(join(workDir, 'a'), { recursive: true });
      writeFileSync(join(workDir, 'a', 'out.txt'), 'done\n');
      runSub(['done', 'A1', '--artifact', 'a/out.txt', '--left', 'none', '--relayed', '--dir', ledgerDir], workDir);
      runSub(['abandon', 'B1', '--reason', 'dead end', '--dir', ledgerDir], workDir);
      runSub(['reopen', 'B1', '--dir', ledgerDir], workDir);
      const nx = runSub(['next', '--json', '--dir', ledgerDir], workDir);
      const nxObj = JSON.parse(nx.stdout);
      const chk = runSub(['check', '--dir', ledgerDir], workDir);
      const fnd = loadFindings(ledgerDir);
      const ok =
        fnd.some((x) => x.text === 'finding from L1') &&
        fnd.some((x) => x.text === 'finding from L2') &&
        nxObj.relayed.includes('A1') &&
        nxObj.ready.includes('B1') &&
        chk.status === 0;
      record('lanes', ok);
    }

    // The probe `decisions`.
    {
      const { workDir, ledgerDir } = makeFreshLedger('p11-decisions');
      runSub(['add', 'T1', 'Task 1', '--dir', ledgerDir], workDir);
      runSub(['add', 'T2', 'Task 2', '--dir', ledgerDir], workDir);
      const f1 = join(workDir, 'd1.json');
      const f2 = join(workDir, 'd2.json');
      writeFileSync(f1, JSON.stringify({
        id: 'D1', kind: 'real-choice', title: 'Choice 1', context: 'Ctx 1',
        current: 'Current state 1', proposed: 'Proposed state 1', why: 'Why 1', what_breaks: 'Nothing breaks',
        options: [{ id: 'x', label: 'X', recommended: true }, { id: 'y', label: 'Y' }],
        holds: ['T1'],
      }));
      writeFileSync(f2, JSON.stringify({
        id: 'D2', kind: 'confirm', title: 'Choice 2', context: 'Ctx 2',
        options: [{ id: 'p', label: 'P', recommended: true }],
        holds: ['T2'],
      }));
      runSub(['decide-queue', '--add', f1, '--dir', ledgerDir], workDir);
      runSub(['decide-queue', '--add', f2, '--dir', ledgerDir], workDir);
      const s1 = runSub(['decide-sheet', '--dir', ledgerDir], workDir);
      const spec1Text = readFileSync(join(ledgerDir, 'data', 'sheets', '1.spec.json'), 'utf8');
      const sha1 = sha256(spec1Text);

      // An export that answers D1 with x and leaves D2 unanswered (null)
      const exp1 = join(workDir, 'exp1.md');
      writeFileSync(exp1, `# Export\n<!-- base-decisions ${JSON.stringify({
        form: 1,
        spec_sha256: sha1,
        date: '2026-11-22',
        answers: { D1: { option: 'x', custom: false, comment: 'Use X verbatim' }, D2: { option: null, custom: false, comment: '' } },
      })} -->\n`);
      const ing1 = runSub(['decide-ingest', exp1, '--dir', ledgerDir], workDir);

      // Sheet 2 holds D2 alone.
      runSub(['decide-sheet', '--dir', ledgerDir], workDir);
      const spec2 = JSON.parse(readFileSync(join(ledgerDir, 'data', 'sheets', '2.spec.json'), 'utf8'));

      // Complete T1, then ingest an export changing D1 from x to y
      runSub(['claim', 'T1', '--lane', 'main', '--dir', ledgerDir], workDir);
      writeFileSync(join(workDir, 't1.txt'), 'v1\n');
      runSub(['done', 'T1', '--artifact', 't1.txt', '--left', 'none', '--dir', ledgerDir], workDir);

      const exp2 = join(workDir, 'exp2.md');
      writeFileSync(exp2, `# Export 2\n<!-- base-decisions ${JSON.stringify({
        form: 1,
        spec_sha256: sha1,
        date: '2026-11-23',
        answers: { D1: { option: 'y', custom: false, comment: 'Switched to Y' } },
      })} -->\n`);
      runSub(['decide-ingest', exp2, '--dir', ledgerDir], workDir);

      const stAfter = loadState(ledgerDir);
      const t1 = stAfter.items.find((x) => x.id === 'T1');
      const decsAfter = loadDecisions(ledgerDir);
      const d1Rec = decsAfter.decisions.find((d) => d.id === 'D1');
      const ok =
        s1.status === 0 &&
        ing1.status === 0 &&
        spec2.sections[0].cards.length === 1 &&
        spec2.sections[0].cards[0].id === 'D2' &&
        d1Rec.earlier.length === 1 &&
        d1Rec.earlier[0].comment === 'Use X verbatim' &&
        t1.status === 'ready';
      record('decisions', ok);
    }

    // The probe `no-git`.
    {
      const { workDir, ledgerDir } = makeFreshLedger('p12-nogit', {
        withGit: false,
        // Node by its own path: the probe runs where PATH names no node, as on a machine without Git.
        testCmd: `${JSON.stringify(process.execPath)} -e "process.exit(require('fs').readFileSync('flag.txt','utf8').trim()==='ok'?0:1)"`,
      });
      runSub(['add', 'N1', 'No git task', '--dir', ledgerDir], workDir);
      runSub(['claim', 'N1', '--lane', 'main', '--dir', ledgerDir], workDir);
      writeFileSync(join(workDir, 'flag.txt'), 'fail\n');
      const dFail = runSub(['done', 'N1', '--artifact', 'flag.txt', '--left', 'none', '--dir', ledgerDir], workDir);
      const stMid = loadState(ledgerDir);
      writeFileSync(join(workDir, 'flag.txt'), 'ok\n');
      const dOk = runSub(['done', 'N1', '--artifact', 'flag.txt', '--left', 'none', '--dir', ledgerDir], workDir);
      const snaps = readdirSync(join(ledgerDir, 'data', 'snapshots'));
      writeFileSync(join(workDir, 'flag.txt'), 'mutated\n');
      const chk = runSub(['check', '--dir', ledgerDir], workDir);
      const ok =
        dFail.status === 2 &&
        stMid.items[0].status === 'claimed' &&
        dOk.status === 0 &&
        snaps.length >= 1 &&
        chk.status === 1 &&
        chk.stdout.includes('FAIL artifact');
      record('no-git', ok);
    }
  } finally {
    rmSync(baseTmp, { recursive: true, force: true });
  }

  if (recorded !== SELFTEST_CASES) {
    console.log(`selftest: ${recorded} cases ran where ${SELFTEST_CASES} are declared; correct SELFTEST_CASES or the cases in prog.mjs`);
    return 1;
  }
  console.log(`selftest: ${held} of ${SELFTEST_CASES} held`);
  return held === SELFTEST_CASES ? 0 : 1;
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(process.argv[1]));
  } catch {
    return false;
  }
})();

if (isMain) {
  try {
    process.exitCode = runCommand(process.argv.slice(2));
  } catch (err) {
    if (!(err instanceof Refused) && !(err instanceof LockBusy)) throw err;
    process.stderr.write(err.message + '\n');
    process.exitCode = err.exitCode;
  }
}
