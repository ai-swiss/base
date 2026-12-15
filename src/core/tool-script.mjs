// A tool of the folder: what its section says (inputs, script, connector, effect) and the run of its script by its
// interpreter, in a private copy of its code with a scrubbed environment, within the time limit, with its output read
// as UTF-8 (CONCEPTION 4.4). `run` and `test` both call a tool through these.

import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, isAbsolute, join, relative, sep } from 'node:path';
import { readRegularBytes } from './fsport.mjs';
import { sha256Hex } from './hash.mjs';
import { resolveRealpath } from './paths.mjs';
import { programFault, resolveProgram, runProgramSync } from './programs.mjs';
import { cutInput } from './m/tool.mjs';
import { runSubprocess } from './subprocess.mjs';
import { commandOf } from './tool-sandbox.mjs';
import { copyFolder } from './tool-copy.mjs';
import { decodeUtf8 } from './text.mjs';

/** The inputs of a tool, `{ name, type }` in the order of its `Input:` lines, each cut as M cuts it. */
export function parseToolInputs(facts, toolAddr) {
  const fields = (facts.fieldsByAddr.get(toolAddr) || [])
    .filter((f) => f.token === 'Input')
    .sort((a, b) => a.line - b.line);
  return fields.map((f) => {
    const input = cutInput(f.value);
    // M refuses such a line (E222), so a valid state holds none: one here is a defect, never a guess.
    if (input === null) throw new Error(`${toolAddr}: the Input line ${f.line} is outside its grammar: ${f.value}`);
    return input;
  });
}

/** What the facts say of a tool: its inputs, its script and the digest of it, its folder, connector and effect. */
export function getToolInfo(facts, toolAddr) {
  const fields = facts.fieldsByAddr.get(toolAddr) || [];
  const runsEdge = (facts.edgesFrom.get(toolAddr) || []).find((e) => e.label === 'runs');
  const scriptField = fields.find((f) => f.token === 'Script');
  const connectorField = fields.find((f) => f.token === 'Connector');
  const effectField = fields.find((f) => f.token === 'Effect');
  const scriptPath = runsEdge ? runsEdge.to : null;
  const scriptDigest = scriptPath ? (facts.files.get(scriptPath)?.digest ?? null) : null;
  const scriptRawName = scriptField ? scriptField.value.trim() : null;
  const toolObj = facts.objects.get(toolAddr);
  const skillDir = toolObj ? dirname(toolObj.file) : (scriptPath ? dirname(scriptPath) : '.');
  return {
    inputs: parseToolInputs(facts, toolAddr),
    scriptPath,
    scriptRawName,
    skillDir,
    scriptDigest,
    connector: connectorField ? connectorField.value : null,
    effect: effectField ? effectField.value : null,
  };
}

/**
 * Why an interpreter that did not start is no interpreter, where the person could not tell: an App Execution Alias of
 * Windows (the person would otherwise see a Python installed and no reason it is not used). Undefined otherwise.
 * @param {{ code?: string, message?: string } | null | undefined} error @returns {string | undefined}
 */
function notStartedReason(error) {
  return error?.code === 'EAPPEXECLINK' ? error.message : undefined;
}

/**
 * The variables the program sets for a call (I.6.4): `--env` never names one, since the call would show a variable it
 * does not pass.
 */
export const RESERVED_ENV = new Set(['HOME', 'TMPDIR', 'TEMP', 'TMP', 'PATH', 'BASE_ROOT', 'BASE_IDEMPOTENCY_KEY']);

/** The user's cache directory for BASE (CONCEPTION 4.4): where the private copy of a tool's code is made. */
function userCacheDir(env = process.env) {
  if (process.platform === 'win32') {
    const base = env.LOCALAPPDATA && isAbsolute(env.LOCALAPPDATA) ? env.LOCALAPPDATA : join(homedir(), 'AppData', 'Local');
    return join(base, 'base', 'cache');
  }
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Caches', 'base');
  return env.XDG_CACHE_HOME && isAbsolute(env.XDG_CACHE_HOME) ? join(env.XDG_CACHE_HOME, 'base') : join(homedir(), '.cache', 'base');
}

const TRUSTED_WIN_PRINCIPALS = new Set([
  'nt authority\\system', 'autorité nt\\système', 'autorite nt\\système', 'autorite nt\\system', 'nt-autorität\\system', 's-1-5-18',
  'builtin\\administrators', 'builtin\\administrateurs', 'vordefiniert\\administratoren', 'builtin\\amministratori', 's-1-5-32-544',
  'nt service\\trustedinstaller', 'creator owner', 'créateur propriétaire', 'createur proprietaire', 'ersteller-besitzer', 'autore proprietario', 's-1-3-0',
]);
const WIN_WRITE_RIGHTS = new Set(['F', 'M', 'W', 'WD', 'GW', 'GA', 'WDAC', 'WO', 'DC', 'D', 'DE']);

/** Whether an icacls principal is this user or a Windows system/administrator account. */
function isTrustedWinPrincipal(/** @type {string} */ principal, /** @type {string | null} */ currentUser) {
  const norm = principal.trim().toLowerCase();
  if (TRUSTED_WIN_PRINCIPALS.has(norm)) return true;
  if (!currentUser) return false;
  const me = currentUser.trim().toLowerCase();
  if (norm === me) return true;
  // Never match a different domain when currentUser carries DOMAIN\user; only match bare username when no domain is known.
  if (me.includes('\\')) return false;
  return Boolean(me) && norm === me;
}

/** Whether an icacls rights block grants effective write access on this folder (skipping DENY and inherit-only ACEs). */
function icaclsGrantsWrite(/** @type {string} */ rightsPart, /** @type {boolean} */ isDriveRoot) {
  /** @type {string[]} */
  const groups = [];
  for (let i = rightsPart.indexOf('('); i !== -1; ) {
    const close = rightsPart.indexOf(')', i + 1);
    if (close === -1) break;
    groups.push(rightsPart.slice(i + 1, close).toUpperCase());
    i = rightsPart.indexOf('(', close + 1);
  }
  if (groups.some((g) => g === 'DENY' || g === 'N' || g === 'IO')) return false;
  for (const g of groups) {
    for (const atom of g.split(',')) {
      if (WIN_WRITE_RIGHTS.has(atom) || (!isDriveRoot && atom === 'AD')) return true;
    }
  }
  return false;
}

/**
 * Parse `icacls <dir>` output and return true when any principal other than `currentUser`, SYSTEM, or Administrators
 * holds an effective write ACE on `dir`, or when output is empty/unparsed (fail closed, e.g. NULL DACL).
 * On a local drive root (`C:\`), stock Windows grants Authenticated Users `(AD)`.
 * @param {string} stdout @param {string} dir @param {string | null} currentUser @param {{ isDriveRoot?: boolean }} [opts]
 */
export function parseIcaclsUnsafe(stdout, dir, currentUser, { isDriveRoot = false } = {}) {
  const lines = stdout.split(/\r?\n/);
  let parsedAces = 0;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (i === 0 && line.toLowerCase().startsWith(dir.toLowerCase())) line = line.slice(dir.length);
    const trimmed = line.trim();
    if (!trimmed) break;
    const colon = trimmed.indexOf(':(');
    if (colon < 1) {
      if (parsedAces > 0 && i > 0 && !/^\s/.test(lines[i])) break; // trailing icacls summary line
      return true; // unparsed ACE or NULL DACL: fail closed
    }
    parsedAces++;
    const principal = trimmed.slice(0, colon);
    const rights = trimmed.slice(colon + 1);
    if (!isTrustedWinPrincipal(principal, currentUser) && icaclsGrantsWrite(rights, isDriveRoot)) return true;
  }
  return parsedAces === 0;
}

/** System32 executable path on Windows, avoiding PATH lookup when a caller strips PATH. @param {string} exe */
const winSystemExe = (exe) => join(process.env.SystemRoot || 'C:\\Windows', 'System32', exe);

/** @type {string | null | undefined} */
let cachedWinUser;
function windowsCurrentUser() {
  if (cachedWinUser !== undefined) return cachedWinUser;
  const r = runProgramSync(winSystemExe('whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', timeout: 5000 }, []);
  const m = !r.error && r.status === 0 ? /^"([^"]+)"/.exec(r.stdout.trim()) : null;
  cachedWinUser = m ? m[1] : (process.env.USERNAME || null);
  return cachedWinUser;
}

/** Windows ancestor ACL check via `icacls`: returns the first unsafe ancestor, failing closed if icacls cannot read it. */
function unsafeWindowsAncestor(/** @type {string} */ dir) {
  const user = windowsCurrentUser();
  for (let d = dir; ; d = dirname(d)) {
    const isDriveRoot = /^[a-z]:\\$/i.test(d);
    const r = runProgramSync(winSystemExe('icacls.exe'), [d], { encoding: 'utf8', timeout: 5000 }, []);
    if (r.error || r.status !== 0) return d;
    if (parseIcaclsUnsafe(r.stdout, d, user, { isDriveRoot })) return d;
    if (dirname(d) === d) return null;
  }
}

/**
 * The first ancestor of a folder that someone other than this user or the administrator can write, or null: one
 * owned by another, or one its group or all can write. A bare import resolves upward from the private copy, so such
 * an ancestor could plant code the tool would load. A folder with its sticky bit (`/tmp`) lets no one replace
 * another's entry, so it passes.
 * @param {string} dir
 */
export function unsafeAncestor(dir) {
  if (process.platform === 'win32') return unsafeWindowsAncestor(dir);
  if (typeof process.getuid !== 'function') return null;
  const me = process.getuid();
  for (let d = dir; ; d = dirname(d)) {
    const st = statSync(d);
    const owner = st.uid === me || st.uid === 0;
    const others = (st.mode & 0o022) !== 0 && (st.mode & 0o1000) === 0;
    if (!owner || others) return d;
    if (dirname(d) === d) return null;
  }
}

/**
 * The variables a script receives: of the caller's, only the language, the names given to `--env` and, on Windows,
 * what a program needs to start (a name has any case there: `ComSpec`); then the variables of the call (`extra`).
 *
 * On Windows the runtime gives a child, from its parent, each of the variables it holds a program needs whenever the
 * environment passed lacks it (libuv's list): the caller's name, domain, logon server and home would reach the script
 * that way. Each is set here instead, so none comes from the caller: the identity empty, the home the fresh one of
 * the call, the folder of the system and its drive read from `SystemRoot`, which passes.
 * @param {Record<string, string>} extra @param {string[]} names @param {Record<string, string | undefined>} [env]
 * @returns {Record<string, string>}
 */
export function callEnv(extra, names, env = process.env) {
  /** @type {Record<string, string>} */
  const out = {};
  const isWin = process.platform === 'win32';
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue;
    const name = isWin ? k.toUpperCase() : k;
    if (name === 'LANG' || name.startsWith('LC_') || (isWin && ['SYSTEMROOT', 'COMSPEC', 'PATHEXT'].includes(name)) || names.includes(k)) out[k] = v;
  }
  return isWin ? { ...out, ...windowsFilled(out, extra), ...extra } : { ...out, ...extra };
}

/**
 * The variables Windows would otherwise copy from the caller (see callEnv), each with a value of the call.
 * @param {Record<string, string>} passed @param {Record<string, string>} extra
 */
function windowsFilled(passed, extra) {
  const systemRoot = Object.entries(passed).find(([k]) => k.toUpperCase() === 'SYSTEMROOT')?.[1] ?? '';
  const home = extra.HOME ?? '';
  const drive = (/** @type {string} */ p) => (/^[A-Za-z]:/.test(p) ? p.slice(0, 2) : '');
  return {
    USERNAME: '', USERDOMAIN: '', LOGONSERVER: '',
    HOMEDRIVE: drive(home), HOMEPATH: home.slice(drive(home).length), USERPROFILE: home,
    WINDIR: systemRoot, SYSTEMDRIVE: drive(systemRoot),
  };
}

/**
 * Run the script of a tool on its values (CONCEPTION 4.4, The environment of a call). Each file of the code closure is
 * read once and written to a private copy, a fresh directory of mode 0700 under the user's cache directory; the script
 * of the copy runs there, as its working directory, at every level. `HOME` and `TMPDIR` (and on Windows `TEMP` and
 * `TMP`) are a fresh empty directory, `PATH` is the interpreter's directory, `LANG` and the `LC_` variables pass, and
 * the names of `envNames`. A tool of level `local` or above is given the real path of the root in `BASE_ROOT`. The
 * witness, when given and matched, is passed in `BASE_IDEMPOTENCY_KEY`.
 *
 * The answer has a `status`: `no_interpreter` (with the argument of its refusal and a reason; under `tool_sandbox`, the
 * sandbox program that is missing or cannot apply), `not_agreed` (a byte read now is not the byte the facts
 * named), `unsafe` (an ancestor of the copy), `time_limit` (with the limit and the output read until the stop),
 * `stopped` (`abort` was raised: the program was asked to stop, and stopped the tool first),
 * `not_read` (the script wrote more than the program keeps),
 * or `ran`, with the code and the output. The caller makes the refusal: `run` and `test` do not refuse alike.
 *
 * With `settleCopy`, a tool of level `local` or above works in a copy of the folder, made in the folder of the call and
 * given in `BASE_ROOT`; `settleCopy` brings back what the tool wrote there before the copy is removed, on every exit.
 * @param {{ rootDir: string, toolInfo: any, closure: Array<{ path: string, digest: string }>, values: string[],
 *   config: any, level?: string, idempotencyKey?: string | null, envNames?: string[],
 *   settleCopy?: ((folder: string) => Promise<void>) | null, abort?: AbortSignal | null }} call
 */
export async function executeToolScript({ rootDir, toolInfo, closure, values, config, level = 'none', idempotencyKey = null, envNames = [], settleCopy = null, abort = null }) {
  const scriptPath = toolInfo.scriptPath;
  const ext = extname(scriptPath);
  // Looked up by own key: an extension such as `.constructor` is no member of every object (config.mjs).
  const interp = Object.hasOwn(config.interpreters, ext) ? config.interpreters[ext] : null;
  // The argument of R06 `no interpreter` (Part 1, I.6.4) is the extension where none is known or found for it, the
  // script's path where it has no extension, and the path of the program where one was found and is not accepted.
  if (!interp) return { status: 'no_interpreter', scriptPath, argument: ext || scriptPath, reason: `no interpreter for ${ext || 'a name with no extension'}` };
  // The interpreter is resolved before the call, in the caller's PATH, never at or below the root (programs.mjs).
  const found = resolveProgram(interp[0], [rootDir]);
  if (found.path === null) return { status: 'no_interpreter', scriptPath, argument: 'found' in found ? found.found : (ext || scriptPath), reason: programFault(interp[0], found) };

  const cache = userCacheDir();
  let work;
  /** @type {string | null} */
  let copied = null;
  try {
    mkdirSync(cache, { recursive: true, mode: 0o700 });
    const unsafe = unsafeAncestor(cache);
    if (unsafe !== null) return { status: 'unsafe', scriptPath, ancestor: unsafe };
    work = mkdtempSync(join(cache, 'run-'));
  } catch {
    // No private copy can be made: nothing runs, and the refusal names the folder that could not be written.
    return { status: 'unsafe', scriptPath, ancestor: cache };
  }
  try {
    chmodSync(work, 0o700);
    const copy = join(work, 'code');
    const home = join(work, 'home');
    mkdirSync(home, { mode: 0o700 });
    const skillDir = toolInfo.skillDir ?? dirname(scriptPath);
    for (const f of closure) {
      const bytes = readRegularBytes(join(rootDir, f.path));
      if (`sha256:${sha256Hex(bytes)}` !== f.digest) return { status: 'not_agreed', scriptPath, path: f.path };
      const rel = relative(skillDir, f.path);
      mkdirSync(dirname(join(copy, rel)), { recursive: true, mode: 0o700 });
      writeFileSync(join(copy, rel), bytes, { mode: 0o600 });
    }
    const rawScriptArg = relative(skillDir, scriptPath).split(sep).join('/');
    const scriptArg = rawScriptArg.startsWith('-') ? `./${rawScriptArg}` : rawScriptArg;
    /** @type {Record<string, string>} */
    const extra = { HOME: home, TMPDIR: home, PATH: dirname(found.path) };
    if (process.platform === 'win32') Object.assign(extra, { TEMP: home, TMP: home, USERPROFILE: home });
    if (idempotencyKey) extra.BASE_IDEMPOTENCY_KEY = idempotencyKey;
    // The real path of the root, as the allowance line names it (`GetFinalPathNameByHandle` on Windows).
    if (['local', 'external', 'attest', 'unknown'].includes(level)) extra.BASE_ROOT = resolveRealpath(rootDir);
    if (settleCopy !== null && extra.BASE_ROOT) {
      const fault = copyFolder(extra.BASE_ROOT, join(work, 'folder'));
      if (fault !== null) return { status: 'unsafe', scriptPath, ancestor: fault };
      extra.BASE_ROOT = copied = resolveRealpath(join(work, 'folder'));
    }
    const box = commandOf(config, interp, found.path, [scriptArg, ...values], { work, cwd: copy, root: extra.BASE_ROOT ?? null, roots: [rootDir] });
    if ('refused' in box) return { status: 'no_interpreter', scriptPath, ...box.refused };
    const res = await runSubprocess(box.cmd, {
      cwd: copy, root: rootDir, env: callEnv(extra, envNames), timeoutMs: config.time_limit * 1000, abort,
    });
    if (!res.started) return { status: 'no_interpreter', scriptPath, argument: found.path, reason: notStartedReason(res.error) ?? res.error?.message };
    // A run past its time limit is stopped with its process tree; what it wrote until then is handed back, since the
    // caller reports it (`run`: executed `interrupted`, the output read so far).
    if (res.aborted) return { status: 'stopped', scriptPath, output: decodeUtf8(res.stdout), stderr: res.stderr };
    if (res.timedOut) return { status: 'time_limit', scriptPath, limit: config.time_limit, output: decodeUtf8(res.stdout), stderr: res.stderr };
    // A script that writes more than the program keeps is stopped: what it wrote was not read (program §2.14).
    if (res.overflowed) return { status: 'not_read', scriptPath };
    return {
      status: 'ran',
      // A script stopped by a signal has no exit code (`signal` names it); `code` is then null and the call exits 1.
      code: res.code,
      signal: res.signal,
      output: decodeUtf8(res.stdout),
      stderr: res.stderr,
    };
  } finally {
    try {
      if (copied !== null && settleCopy !== null) await settleCopy(copied);
    } finally {
      // The copy is the tool's working folder for one call: a write there is lost, by design.
      rmSync(work, { recursive: true, force: true });
    }
  }
}
