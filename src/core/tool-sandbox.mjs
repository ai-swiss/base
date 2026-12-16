// The system sandbox of a tool's script, turned on by the configuration key `tool_sandbox`: Seatbelt
// (`sandbox-exec`) on macOS, bubblewrap (`bwrap`) on Linux, each a program the system ships, none a program of BASE.
// Inside it the script reads no file of the person's home but its private copy and its interpreter, and writes
// nowhere but the folder of the call and, at a level that writes, the root. Where the key is on and the system's
// program is missing or cannot apply its sandbox, the script does not run: never unsandboxed in silence.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname } from 'node:path';
import { isPathAtOrBelowRoot, resolveRealpath } from './paths.mjs';
import { childEnv, programFault, resolveProgram } from './programs.mjs';

/** The member `environment` of a script that ran (Part 1, I.5.10), by the key. @param {{ tool_sandbox?: boolean }} config */
export function environmentOf(config) {
  return config.tool_sandbox ? 'sandboxed, working folder a copy' : 'scrubbed, working folder a copy';
}

/**
 * The command of a script: its interpreter as configured and its words, or, under `tool_sandbox`, the interpreter by
 * its absolute path inside the system's sandbox, or why it cannot run there (see sandboxed).
 * @param {{ tool_sandbox?: boolean }} config @param {string[]} interp the interpreter's words of the configuration
 * @param {string} program the absolute path the interpreter resolved to @param {string[]} words the script and its values
 * @param {{ work: string, cwd: string, root: string | null, roots: string[] }} where
 * @returns {{ cmd: string[] } | { refused: { argument: string, reason: string } }}
 */
export function commandOf(config, interp, program, words, where) {
  if (!config.tool_sandbox) return { cmd: [...interp, ...words] };
  return sandboxed([program, ...interp.slice(1), ...words], where);
}

/** The system's sandbox program, by platform; none elsewhere (Windows ships no such program). */
const PROGRAM = new Map([['darwin', 'sandbox-exec'], ['linux', 'bwrap']]);

// Seatbelt keeps the last rule that matches. The metadata of an entry stays readable, since a runtime resolves its
// paths one parent at a time; its content, a listing and its extended attributes do not.
const PROFILE = [
  '(version 1)',
  '(allow default)',
  '(deny file-read-data file-read-xattr (subpath (param "HOME")) (subpath (param "ACCOUNT_HOME")))',
  '(deny file-write* (subpath "/"))',
  '(allow file-write* (subpath (param "WORK")) (regex #"^/dev/"))',
  '(allow file-read-data file-read-xattr (subpath (param "WORK")) (subpath (param "INTERPRETER")) (subpath (param "INTERPRETER_REAL")))',
].join('\n');
const ROOT_RULE = '\n(allow file-read-data file-read-xattr file-write* (subpath (param "ROOT")))';

/** The homes hidden from a script: the one of `HOME` and the account's own, by real path, each that exists. */
export function homes() {
  const found = [homedir(), userInfo().homedir].filter((h) => h !== '' && existsSync(h)).map((h) => resolveRealpath(h));
  return [...new Set(found)];
}

/**
 * The folder that holds an interpreter's files, as narrow as it must be: the parent of its `bin`, unless that folder
 * holds a home, in which case its own folder, else the file alone.
 * @param {string} program @param {string[]} hidden
 */
function interpreterDir(program, hidden) {
  const holdsHome = (/** @type {string} */ d) => hidden.some((h) => isPathAtOrBelowRoot(h, d));
  for (const d of [dirname(dirname(program)), dirname(program)]) if (!holdsHome(d)) return d;
  return program;
}

/** The least sandbox each program applies: what fails it fails every sandbox of that program. */
const PROBE = new Map([['sandbox-exec', ['-p', '(version 1)(allow default)']], ['bwrap', ['--die-with-parent', '--ro-bind', '/', '/', '--dev', '/dev']]]);

/** @type {Map<string, string | null>} */
const applies = new Map();

/**
 * Whether the sandbox program can apply a sandbox here, once per process: it cannot inside another sandbox, or where
 * the kernel refuses an unprivileged namespace. Null when it can, else what it said.
 * @param {string} program @param {string[]} words its words before the command
 */
function cannotApply(program, words) {
  if (!applies.has(program)) {
    const r = spawnSync(program, [...words, process.execPath, '-e', ''], { encoding: 'utf8', timeout: 30000, env: childEnv(process.env) });
    applies.set(program, r.status === 0 ? null : (r.stderr || r.error?.message || `exit ${r.status ?? r.signal}`).trim().split('\n')[0]);
  }
  return /** @type {string | null} */ (applies.get(program));
}

/**
 * The command that runs `cmd` inside the system sandbox, or why it cannot: `{ cmd }` or `{ refused: { argument,
 * reason } }`, the argument being the sandbox program.
 * @param {string[]} cmd the interpreter by its absolute path, then its words
 * @param {{ work: string, cwd: string, root: string | null, roots: string[] }} where `work` the folder of the call,
 *   `cwd` the script's working directory inside it, `root` the real path of the root a tool of a writing level may
 *   write, null otherwise, `roots` the folders no program is taken from
 * @returns {{ cmd: string[] } | { refused: { argument: string, reason: string } }}
 */
function sandboxed(cmd, { work, cwd, root, roots }) {
  const name = PROGRAM.get(process.platform);
  if (name === undefined) return { refused: { argument: 'tool_sandbox', reason: `tool_sandbox: ${process.platform} ships no sandbox program` } };
  const found = resolveProgram(name, roots);
  if (found.path === null) return { refused: { argument: name, reason: `tool_sandbox: ${programFault(name, found)}` } };
  const hidden = homes();
  const holder = root === null ? undefined : hidden.find((h) => isPathAtOrBelowRoot(h, root));
  if (holder !== undefined) return { refused: { argument: name, reason: `tool_sandbox: the root holds the home ${holder}` } };
  const interpreter = interpreterDir(cmd[0], hidden);
  const interpreterReal = interpreterDir(resolveRealpath(cmd[0]), hidden);
  const writable = root === null ? [work] : [work, root];
  const words = name === 'bwrap'
    ? bwrapWords(hidden, writable, [interpreter, interpreterReal], cwd)
    : seatbeltWords(hidden, work, root, interpreter, interpreterReal);
  const fault = cannotApply(found.path, PROBE.get(name) ?? []);
  if (fault !== null) return { refused: { argument: name, reason: `tool_sandbox: ${name} cannot apply its sandbox here: ${fault}` } };
  return { cmd: [found.path, ...words, ...cmd] };
}

/**
 * The words of `sandbox-exec` before the command: the profile and the paths it names.
 * @param {string[]} hidden @param {string} work @param {string | null} root @param {string} interpreter
 * @param {string} interpreterReal @returns {string[]}
 */
function seatbeltWords(hidden, work, root, interpreter, interpreterReal) {
  const params = { HOME: hidden[0] ?? work, ACCOUNT_HOME: hidden.at(-1) ?? work, WORK: resolveRealpath(work), INTERPRETER: interpreter, INTERPRETER_REAL: interpreterReal, ...(root === null ? {} : { ROOT: root }) };
  return [...Object.entries(params).flatMap(([k, v]) => ['-D', `${k}=${v}`]), '-p', PROFILE + (root === null ? '' : ROOT_RULE)];
}

/**
 * The words of `bwrap` before the command: the system read only, each home an empty folder, then the folders of the
 * call written into it and the interpreter's read.
 * @param {string[]} hidden @param {string[]} writable @param {string[]} readable @param {string} cwd @returns {string[]}
 */
function bwrapWords(hidden, writable, readable, cwd) {
  return [
    '--die-with-parent', '--ro-bind', '/', '/', '--dev', '/dev',
    ...hidden.flatMap((h) => ['--tmpfs', h]),
    ...readable.flatMap((p) => ['--ro-bind', p, p]),
    ...writable.flatMap((p) => ['--bind', p, p]),
    '--chdir', cwd,
  ];
}
