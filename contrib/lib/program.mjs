// The `base` program as a module starts it: which file, with which environment, and how its JSON envelope is read.

import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, realpathSync, statSync } from "node:fs";
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { Failure } from "./cli.mjs";

// The output of `base` a module reads at most.
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/**
 * The time limit of one run of `base`, in seconds. Longer than the limit of a network call: `base test` runs the
 * examples and plays of the folder, and each of them has its own limit inside the program.
 */
export const BASE_TIMEOUT_SECONDS = 600;

/** The time limit of one `git` command of a module, in seconds. A local git that does not answer in it is stuck. */
export const GIT_TIMEOUT_SECONDS = 60;

/** The program beside the folder contrib/, where the repository and the package both put it. */
export const DEFAULT_BASE = fileURLToPath(new URL("../../dist/base.mjs", import.meta.url));

/**
 * The variables a script of the folder may see: the allow-list of the program for the scripts of a play
 * of the bench (`node scripts/bench.mjs --play`). Every other variable, a key or a token above all, stays with the module. test-contrib checks
 * that this list and the program's give the same answer.
 */
export function scrubEnv(env = process.env) {
  const clean = {};
  const isWin = process.platform === "win32";
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue;
    // A variable name has any case on Windows (`Path`, `ComSpec`): it is compared in upper case there, and kept as written.
    const name = isWin ? k.toUpperCase() : k;
    if (
      name === "PATH" ||
      name === "HOME" ||
      name === "LANG" ||
      name === "TMPDIR" ||
      name.startsWith("LC_") ||
      (isWin && (name === "TEMP" || name === "TMP" || name === "SYSTEMROOT" || name === "COMSPEC" || name === "PATHEXT"))
    ) {
      clean[k] = v;
    }
  }
  return clean;
}

// A program a module starts by name (git) is found as the program finds its own (src/core/programs.mjs, which a
// module may not import): in the entries of PATH that name one folder whatever the current directory, never in the
// current directory nor in an empty or relative entry, where a file of the folder could stand in for it; on Windows
// a `.exe` or `.com` file only. One found at or below the folder is refused, never started, and the program gets PATH
// without those entries. On Windows an App Execution Alias (a file of %LOCALAPPDATA%\Microsoft\WindowsApps, reparse
// tag APPEXECLINK) is refused too: it stands in for a packaged program, in a folder every program of the person can
// write.
const ON_WINDOWS = process.platform === "win32";

/**
 * The folder of the App Execution Aliases by its own two names, any case: it lies there under the Local AppData of
 * every person, and LOCALAPPDATA is the caller's to set, so it does not say where the folder is.
 */
const ALIAS_FOLDER = /[\\/]microsoft[\\/]windowsapps$/i;

/**
 * Whether `path` is an App Execution Alias of Windows: a file of a folder `Microsoft\WindowsApps`, or a link that
 * cannot be opened (the form in which Node shows the reparse tag APPEXECLINK). Never elsewhere.
 * @param {string} path @returns {boolean}
 */
function isAppExecutionAlias(path) {
  if (!ON_WINDOWS) return false;
  if (ALIAS_FOLDER.test(dirname(path))) return true;
  try {
    if (!lstatSync(path).isSymbolicLink()) return false;
    statSync(path);
    return false;
  } catch (err) {
    return err.code === "EACCES";
  }
}

/** @param {string} entry @returns {boolean} */
function isFixedPathEntry(entry) {
  if (entry === "") return false;
  return ON_WINDOWS ? /^[A-Za-z]:[\\/]/.test(entry) || /^\\\\[^\\]/.test(entry) : isAbsolute(entry);
}

// The name of the PATH variable of `env` (any case on Windows) and its entries, a quoted entry of Windows unquoted.
/** @param {NodeJS.ProcessEnv} env @returns {{ key: string, entries: string[] }} */
function pathVariable(env) {
  const key = Object.keys(env).find((k) => (ON_WINDOWS ? k.toUpperCase() === "PATH" : k === "PATH")) ?? "PATH";
  const entries = String(env[key] ?? "").split(delimiter).map((e) => (ON_WINDOWS ? e.replace(/^"(.*)"$/, "$1") : e));
  return { key, entries };
}

// Whether `path` lies at or below `folder` once links are followed; a path that cannot be resolved counts as inside.
/** @param {string} path @param {string} folder @returns {boolean} */
function liesInside(path, folder) {
  try {
    const rel = relative(realpathSync.native(folder), realpathSync.native(path));
    return rel === "" || (rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel));
  } catch {
    return true;
  }
}

/**
 * The program `name`, looked up in the PATH of `env`: `{ path }`, its absolute path; `{ path: null, fault: "not
 * found" }` where no fixed entry holds it; `{ path: null, fault: "inside the folder", found }` where the one found
 * lies at or below `folder`; `{ path: null, fault: "app execution alias", found }` where it is an App Execution Alias.
 * @param {string} name @param {string | null} folder @param {NodeJS.ProcessEnv} [env]
 * @returns {{ path: string, fault: null } | { path: null, fault: "not found" } | { path: null, fault: "inside the folder" | "app execution alias", found: string }}
 */
export function resolveProgram(name, folder, env = process.env) {
  for (const entry of pathVariable(env).entries) {
    const found = isFixedPathEntry(entry) ? programIn(entry, name) : null;
    if (found === null) continue;
    if (folder && liesInside(found, folder)) return { path: null, fault: "inside the folder", found };
    if (isAppExecutionAlias(found)) return { path: null, fault: "app execution alias", found };
    return { path: found, fault: null };
  }
  return { path: null, fault: "not found" };
}

/**
 * Why a program that resolveProgram did not give is not started, in one sentence.
 * @param {string} name @param {{ fault: string, found?: string }} res @returns {string}
 */
export function programFault(name, res) {
  if (res.fault === "inside the folder") return `${name} lies inside the folder, so it is not started: ${res.found}; put a ${name} outside the folder first in PATH`;
  if (res.fault === "app execution alias") return `${name} is an App Execution Alias of Windows, not a program: ${res.found}; put the program itself first in PATH`;
  return `${name} was not found in PATH (only its entries that name a folder whatever the current directory are read)`;
}

// The program file `name` in the folder `entry`, or null: on Windows `<name>.exe` or `<name>.com`, elsewhere an
// executable file.
/** @param {string} entry @param {string} name @returns {string | null} */
function programIn(entry, name) {
  for (const file of ON_WINDOWS ? [`${name}.exe`, `${name}.com`] : [name]) {
    const candidate = join(entry, file);
    if (isAppExecutionAlias(candidate)) return candidate;
    let st;
    try {
      st = statSync(candidate);
    } catch {
      continue;
    }
    if (st.isFile() && (ON_WINDOWS || (st.mode & 0o111) !== 0)) return candidate;
  }
  return null;
}

/**
 * `env` with PATH reduced to its fixed entries that lie outside `folder`; every other variable kept.
 * @param {NodeJS.ProcessEnv} env @param {string | null} folder @returns {NodeJS.ProcessEnv}
 */
export function programEnv(env, folder) {
  const { key, entries } = pathVariable(env);
  if (env[key] === undefined) return { ...env };
  return { ...env, [key]: entries.filter((e) => isFixedPathEntry(e) && !(folder && liesInside(e, folder))).join(delimiter) };
}

// The variables the program reads that name a directory of the person and hold no secret: where it finds the user
// record and the allowance file (`XDG_CONFIG_HOME`, `APPDATA`), its cache (`XDG_CACHE_HOME`, `LOCALAPPDATA`), and its
// configuration file (`BASE_CONFIG`). Without them a `base` started by a module would read another user record than
// the person's own `base`: every agreed folder would be a first meeting, and no allowance would be found.
const PROGRAM_DIRECTORY_VARIABLES = ["XDG_CONFIG_HOME", "XDG_CACHE_HOME", "APPDATA", "LOCALAPPDATA", "BASE_CONFIG"];

/**
 * The program `base` names, as it is started: a bare name found as resolveProgram finds it, or a path made absolute.
 * One at or below the folder is refused like any program found there, whether named by a bare name or by a path, and
 * a `.mjs` or `.js` file too: a received folder never names the program that judges it.
 * @param {string} base @param {string | null} folder @param {NodeJS.ProcessEnv} [env]
 * @returns {{ path: string, fault: null } | { path: null, fault: "not found" } | { path: null, fault: "inside the folder" | "app execution alias", found: string }}
 */
export function baseProgram(base, folder, env = process.env) {
  if (isBareName(base) && !base.endsWith(".mjs") && !base.endsWith(".js")) return resolveProgram(base, folder, env);
  const path = resolve(base);
  // A folder that does not stand holds no program; the program started then refuses that folder itself.
  if (folder && existsSync(folder) && liesInside(path, folder)) return { path: null, fault: "inside the folder", found: path };
  return { path, fault: null };
}

/**
 * Runs `base [-C <folder>] <args>` to its end. `basePath` is a `.mjs` or `.js` file run by this Node, or a program
 * of its own: a path, made absolute once, or a bare name, found as resolveProgram finds it (never in the current
 * directory, never at or below the folder); one not found or refused is a run that did not start, its `error` saying
 * why. The program, and every script of the folder it starts, gets only the allow-list of `scrubEnv`: the
 * module holds keys for a model or a tracker, and a script of the folder must not see them. The variables of
 * PROGRAM_DIRECTORY_VARIABLES pass too, when they are set.
 */
export function runBase(basePath, folder, args, { input, env = process.env, timeoutSeconds = BASE_TIMEOUT_SECONDS } = {}) {
  const isJs = basePath.endsWith(".mjs") || basePath.endsWith(".js");
  const words = [...(folder ? ["-C", folder] : []), ...args];
  const childEnv = programEnv(scrubEnv(env), folder);
  for (const name of PROGRAM_DIRECTORY_VARIABLES) if (env[name]) childEnv[name] = env[name];
  const found = baseProgram(basePath, folder, env);
  if (found.path === null) return notStarted(found.fault === "not found" ? "ENOENT" : "EREFUSED", programFault(basePath, found));
  const program = isJs ? process.execPath : found.path;
  return spawnSync(program, isJs ? [found.path, ...words] : words, {
    input,
    encoding: "utf8",
    env: childEnv,
    maxBuffer: MAX_OUTPUT_BYTES,
    timeout: timeoutSeconds * 1000,
    killSignal: "SIGKILL",
  });
}

/** @param {string} name @returns {boolean} */
function isBareName(name) {
  return !name.includes("/") && !(ON_WINDOWS && name.includes("\\"));
}

/**
 * The answer of spawnSync for a program that was not started, with `code` and `message` as its error.
 * @param {string} code @param {string} message
 */
function notStarted(code, message) {
  const error = Object.assign(new Error(message), { code });
  return { pid: 0, output: [null, "", ""], stdout: "", stderr: "", status: null, signal: null, error };
}

/**
 * Why a run of `runBase` gave no answer, as one line, or null when it ran to its end: a time limit reached, an
 * output too large, or a program that could not start, each named.
 */
export function runFailure(res, basePath, timeoutSeconds = BASE_TIMEOUT_SECONDS) {
  if (!res.error) return null;
  if (res.error.code === "ETIMEDOUT") return `${basePath} gave no answer within ${timeoutSeconds} s`;
  if (res.error.code === "ENOBUFS") return `${basePath} printed more than ${MAX_OUTPUT_BYTES / 1024 / 1024} MiB`;
  return `${basePath} not started (${res.error.code ?? "error"}): ${res.error.message}`;
}

/**
 * The JSON envelope of `base [-C <folder>] --json <args>`, whatever its exit: a refusal is an answer, for the caller
 * to judge. A program that cannot be started, or that prints no JSON, is a `Failure` of code 3, cause `base`.
 */
export function readEnvelope(basePath, folder, args, options = {}) {
  const res = runBase(basePath, folder, ["--json", ...args], options);
  const failure = runFailure(res, basePath, options.timeoutSeconds);
  if (failure) throw new Failure(3, "base", failure);
  try {
    return JSON.parse(res.stdout);
  } catch {
    throw new Failure(3, "base", (res.stderr || res.stdout || `${basePath} ${args.join(" ")} printed no JSON`).trim());
  }
}

/**
 * The refusal of an envelope, `[<id>, <cause>, <message>, <argument>]`, as a `Failure` of `code`: the cause is the
 * refusal's cause, the detail its message, its argument (the path, the address, the word refused) and its id.
 */
export function refusalFailure(envelope, code) {
  const r = envelope.refusal;
  const [id, kind, message, argument] = Array.isArray(r) ? r : [r.code, r.cause, r.message, r.argument];
  const detail = [message, argument].filter((part) => typeof part === "string" && part !== "").join(" ");
  return new Failure(code, kind || "refusal", detail ? `${detail} (${id})` : id);
}

/** The order of the program: two strings compare by their UTF-8 bytes. */
export function compareBytes(a, b) {
  if (a === b) return 0;
  return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}
