// The command line of every module of contrib/: how it reads its words, how it ends, and when it runs.
//
// A module ends in one of four ways, and only these:
//   0  done;
//   1  a negative verdict that the module was asked for (`ci-impact --fail-on-failure`, `attest-relay --verify`);
//   2  the caller's word: usage, input, a missing key or model, a folder that is not declared;
//   3  what the module reached: the network, a tracker, a model, the `base` program, or a defect of the module.
// Codes 2 and 3 print one line on standard error, `<module>: <cause>: <detail>`, and nothing else.

import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The end of a module with code 2 or 3. Thrown anywhere, reported once by `runMain`. Its word (`usage`, `network`...)
 * is `kind`: `cause` stays what the standard gives it, the error underneath, so that a stack printed by a tool or a
 * debugger is not misread.
 */
export class Failure extends Error {
  constructor(code, kind, detail) {
    super(detail);
    this.code = code;
    this.kind = kind;
  }
}

export function fail(code, kind, detail) {
  throw new Failure(code, kind, detail);
}

// True when Node was started on the file of `moduleUrl`, false when that file is imported. Both sides are real
// paths: Node gives a module its real path, so the path as typed would differ through a symbolic link, and the
// module would end with code 0 having done nothing. A side whose real path cannot be read is compared as given, so a
// module never ends having done nothing for that reason alone.
export function isMain(moduleUrl) {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return resolve(process.argv[1]) === resolve(fileURLToPath(moduleUrl));
  }
}

/**
 * Runs `main` when the module was started from the command line. A `Failure` prints its line and ends with its
 * code; any other error is a defect of the module: cause `internal`, code 3. A `main` that returns leaves the
 * process to end by itself, so a server it started keeps running.
 */
export function runMain(moduleUrl, moduleName, main) {
  if (!isMain(moduleUrl)) return;
  Promise.resolve()
    .then(main)
    .catch((err) => {
      const failure = err instanceof Failure ? err : new Failure(3, "internal", err instanceof Error ? err.message : String(err));
      process.stderr.write(`${moduleName}: ${failure.kind}: ${failure.message}\n`);
      // The process ends with the code once nothing is pending: process.exit while fetch is still closing a connection
      // aborts Node on Windows (a libuv assertion, src/win/async.c), with a status that is no code of the module.
      // Whatever still holds the loop (a server, a timer) is not waited for longer than a second.
      process.exitCode = failure.code;
      setTimeout(() => process.exit(failure.code), 1000).unref();
    });
}

/**
 * Reads the words of a command line against `spec`, which maps each word the module knows to its form:
 * `"switch"` (the word alone), `"value"` (the word and the next one), `"list"` (a value that may be given again) or
 * `"text"` (a value that may itself start with `--`, such as a sentence).
 * Returns an object with one member per word given. A word the module does not know, a word given twice, or a word
 * whose value is missing ends the module with code 2: a second value would otherwise replace the first in silence.
 * The value of `"value"` and `"list"` may not start with `--` nor be a word of `spec`: in `--repo --dry-run`, the
 * person forgot the repository, and taking `--dry-run` as its name would also drop the switch.
 */
export function readWords(argv, spec) {
  const given = {};
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i];
    const form = Object.hasOwn(spec, word) ? spec[word] : null;
    if (form === null) fail(2, "usage", `unknown option ${word}`);
    if (form !== "list" && Object.hasOwn(given, word)) fail(2, "usage", `duplicate option ${word}`);
    if (form === "switch") {
      given[word] = true;
      continue;
    }
    if (i + 1 >= argv.length) fail(2, "usage", `missing value for ${word}`);
    const value = argv[++i];
    if (form !== "text" && (value.startsWith("--") || Object.hasOwn(spec, value))) {
      fail(2, "usage", `missing value for ${word} (${value} is an option)`);
    }
    if (form === "list") (given[word] ??= []).push(value);
    else given[word] = value;
  }
  return given;
}

/** `value` when it is one of `allowed`; otherwise the module ends with code 2. */
export function oneOf(word, value, allowed) {
  if (!allowed.includes(value)) fail(2, "usage", `unsupported ${word} ${value}; allowed: ${allowed.join(", ")}`);
  return value;
}

/** The whole number written as `raw`, from `min` to `max`; otherwise the module ends with code 2. */
export function wholeNumber(word, raw, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const n = /^[0-9]{1,15}$/.test(raw) ? Number(raw) : NaN;
  if (!(n >= min && n <= max)) fail(2, "usage", `invalid ${word} ${raw} (a whole number from ${min} to ${max})`);
  return n;
}

/** The time limit of every call to a model, a tracker or an upstream server, in seconds. */
export const DEFAULT_TIMEOUT_SECONDS = 120;

export function timeoutSeconds(raw) {
  return raw === undefined ? DEFAULT_TIMEOUT_SECONDS : wholeNumber("--timeout", raw, { max: 999999 });
}
