// The programs the product starts (git, taskkill, an interpreter, the first word of a module or of a backend) are
// found in the caller's PATH, as absolute paths, and started by those paths. A bare name handed to the system would be
// looked up in the current directory and in the working directory of the call first on Windows, and in an empty or
// relative entry of PATH everywhere: a file of the folder read could then stand in for git, taskkill or node. So
// neither is searched, an empty or relative entry of PATH is skipped, and a program whose real path lies at or below
// the root of the call is refused, never started. Each child receives PATH without those entries, so that no program
// it starts is found in the folder either.
//
// On Windows an App Execution Alias (a file of %LOCALAPPDATA%\Microsoft\WindowsApps, reparse tag APPEXECLINK) stands
// in for a packaged program: started, it may open the Store or run another program than the one named, and that
// folder is one every program of the person can write. A resolution to one is refused, with that cause, never
// passed over.

import { spawnSync } from 'node:child_process';
import { lstatSync, statSync } from 'node:fs';
import { delimiter, dirname, extname, isAbsolute, join } from 'node:path';
import { RefusalError } from './envelope.mjs';
import { isPathAtOrBelowRoot } from './paths.mjs';

const WINDOWS = process.platform === 'win32';
// On Windows a program is a `.exe` or `.com` file: a `.cmd` or `.bat` file is run by cmd.exe, which reads its
// arguments again with rules of its own.
const WINDOWS_PROGRAM_EXTENSIONS = ['.exe', '.com'];

/** @typedef {Record<string, string | undefined>} Env */
/**
 * @typedef {{ path: string, fault: null } | { path: null, fault: 'not found' }
 *   | { path: null, fault: 'inside the root' | 'app execution alias', found: string }} Found
 */

/**
 * The name of the PATH variable in an environment: on Windows a variable name has any case (`Path`).
 * @param {Env} env @returns {string}
 */
function pathKey(env) {
  if (!WINDOWS) return 'PATH';
  return Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
}

/**
 * Whether an entry of PATH names one folder whatever the current directory: absolute, and on Windows with its drive.
 * @param {string} entry @returns {boolean}
 */
function isFixedEntry(entry) {
  if (entry === '') return false;
  if (!WINDOWS) return isAbsolute(entry);
  return /^[A-Za-z]:[\\/]/.test(entry) || /^\\\\[^\\]/.test(entry);
}

/**
 * The entries of a PATH value, a quoted entry of Windows unquoted, in their order.
 * @param {string | undefined} value @returns {string[]}
 */
function entriesOf(value) {
  return String(value ?? '').split(delimiter).map((e) => (WINDOWS ? e.replace(/^"(.*)"$/, '$1') : e));
}

/** @param {string} p @returns {boolean} */
function isProgramFile(p) {
  let st;
  try {
    st = statSync(p);
  } catch {
    return false;
  }
  return st.isFile() && (WINDOWS || (st.mode & 0o111) !== 0);
}

/**
 * The folder of the App Execution Aliases by its own two names, `Microsoft\WindowsApps`, any case: it lies there under
 * the Local AppData of every person, and the variable LOCALAPPDATA is the caller's to set (a private home of the
 * suites replaces it), so it does not say where the folder is.
 */
const ALIAS_FOLDER = /[\\/]microsoft[\\/]windowsapps$/i;

/**
 * Whether `p` is an App Execution Alias of Windows: a file of a folder `Microsoft\WindowsApps`, or a link that cannot
 * be opened (Node reads no reparse tag; an APPEXECLINK is reported as a link whose target cannot be opened, EACCES).
 * Never elsewhere.
 * @param {string} p @returns {boolean}
 */
function isAppExecutionAlias(p) {
  if (!WINDOWS) return false;
  if (ALIAS_FOLDER.test(dirname(p))) return true;
  try {
    if (!lstatSync(p).isSymbolicLink()) return false;
    statSync(p);
    return false;
  } catch (err) {
    return /** @type {NodeJS.ErrnoException} */ (err).code === 'EACCES';
  }
}

/** @param {string} p @returns {boolean} */
function isProgramOrAlias(p) {
  return isProgramFile(p) || isAppExecutionAlias(p);
}

/** @param {string} base @returns {string[]} */
function candidatesOf(base) {
  if (!WINDOWS || WINDOWS_PROGRAM_EXTENSIONS.includes(extname(base).toLowerCase())) return [base];
  return WINDOWS_PROGRAM_EXTENSIONS.map((ext) => base + ext);
}

// The lookup is made once per name and value of PATH in a process.
/** @type {Map<string, string | null>} */
const lookedUp = new Map();

/**
 * The absolute path of a program named by `name`, from the fixed entries of `pathValue`; null where none is found.
 * @param {string} name @param {string | undefined} pathValue @returns {string | null}
 */
function lookUp(name, pathValue) {
  const key = `${pathValue}\0${name}`;
  const known = lookedUp.get(key);
  if (known !== undefined) return known;
  /** @type {string | null} */
  let hit = null;
  if (isFixedEntry(name)) {
    hit = candidatesOf(name).find(isProgramOrAlias) ?? null;
  } else if (name !== '' && !name.includes('/') && !(WINDOWS && name.includes('\\'))) {
    // A name with a separator that is not absolute would be read from the working directory of the call: never.
    for (const entry of entriesOf(pathValue)) {
      if (!isFixedEntry(entry)) continue;
      hit = candidatesOf(join(entry, name)).find(isProgramOrAlias) ?? null;
      if (hit !== null) break;
    }
  }
  lookedUp.set(key, hit);
  return hit;
}

/**
 * Whether a path lies at or below one of the roots, by real path; a path that cannot be resolved counts as inside.
 * @param {string} p @param {ReadonlyArray<string | null | undefined>} roots @returns {boolean}
 */
function insideAny(p, roots) {
  return roots.some((root) => {
    if (!root) return false;
    try {
      return isPathAtOrBelowRoot(p, root);
    } catch {
      return true;
    }
  });
}

/**
 * The program `name`, found in the caller's PATH: `{ path }`, its absolute path; or `{ fault }`, `not found` where no
 * entry holds it, `inside the root` where the one found lies at or below a root of `roots`, `app execution alias`
 * (with the path `found`) where the one found is an App Execution Alias of Windows.
 * @param {string} name @param {ReadonlyArray<string | null | undefined>} [roots] @returns {Found}
 */
export function resolveProgram(name, roots = []) {
  const hit = lookUp(String(name ?? ''), process.env[pathKey(process.env)]);
  if (hit === null) return { path: null, fault: 'not found' };
  if (insideAny(hit, roots)) return { path: null, fault: 'inside the root', found: hit };
  if (isAppExecutionAlias(hit)) return { path: null, fault: 'app execution alias', found: hit };
  return { path: hit, fault: null };
}

/**
 * Why the program `name` is not started, in one sentence, for a fault of resolveProgram.
 * @param {string} name @param {Found} found @returns {string}
 */
export function programFault(name, found) {
  if (found.fault === 'app execution alias') return `${name} is an App Execution Alias of Windows, not a program: ${found.found}`;
  return `${name}: ${found.fault ?? 'found'}`;
}

/**
 * The refusal of a helper or of git found inside the root (R04 `not read`).
 * @param {string} name @returns {RefusalError}
 */
function insideRootRefusal(name) {
  return notReadRefusal(`program inside the root: ${name}`);
}

/**
 * The refusal of a helper or of git that resolves where it may not be started (R04 `not read`): inside the root, or
 * an App Execution Alias; null for a program found, or not found (each caller keeps its own answer for an absent git).
 * @param {string} name @param {Found} found @returns {RefusalError | null}
 */
export function refusalOfProgram(name, found) {
  if (found.fault === 'inside the root') return insideRootRefusal(name);
  if (found.fault === 'app execution alias') return notReadRefusal(`program is an App Execution Alias: ${name}`);
  return null;
}

/** @param {string} text @returns {RefusalError} */
function notReadRefusal(text) {
  // envelope.mjs gives the argument of a refusal no type of its own: the text is passed as it is declared there.
  const argument = /** @type {null} */ (/** @type {unknown} */ (text));
  return new RefusalError('R04', 'not read', argument);
}

// The PATH of a child, made once per value of PATH and roots in a process.
/** @type {Map<string, string>} */
const childPaths = new Map();

/**
 * The environment of a child: `env` with PATH reduced to its fixed entries that lie outside every root. Every other
 * variable is kept as given (on Windows a child needs `SystemRoot` and its neighbours to start).
 * @param {Env} env @param {ReadonlyArray<string | null | undefined>} [roots] @returns {Env}
 */
export function childEnv(env, roots = []) {
  const key = pathKey(env);
  const out = { ...env };
  const value = out[key];
  if (value === undefined) return out;
  const memo = `${value}\0${roots.join('\0')}`;
  let cleaned = childPaths.get(memo);
  if (cleaned === undefined) {
    cleaned = entriesOf(value).filter((e) => isFixedEntry(e) && !insideAny(e, roots)).join(delimiter);
    childPaths.set(memo, cleaned);
  }
  out[key] = cleaned;
  return out;
}

/**
 * `spawnSync` of the program `name` found as `resolveProgram` finds it, with the environment of `childEnv`. A program
 * inside the root throws R04 `not read`; one not found answers as a program that could not start (`error`, code
 * `ENOENT`), so that each caller keeps its own answer for an absent git.
 * @param {string} name @param {string[]} args @param {import('node:child_process').SpawnSyncOptions} options
 * @param {ReadonlyArray<string | null | undefined>} [roots]
 * @returns {import('node:child_process').SpawnSyncReturns<any>}
 */
export function runProgramSync(name, args, options, roots = []) {
  const found = resolveProgram(name, roots);
  const refusal = refusalOfProgram(name, found);
  if (refusal !== null) throw refusal;
  if (found.path === null) {
    const error = Object.assign(new Error(`${name}: not found in PATH`), { code: 'ENOENT' });
    const empty = options.encoding ? '' : Buffer.alloc(0);
    return { pid: 0, output: [null, empty, empty], stdout: empty, stderr: empty, status: null, signal: null, error };
  }
  return spawnSync(found.path, args, { timeout: 60000, ...options, env: childEnv(options.env ?? process.env, roots) });
}
