// A stand-in for `base` that answers as the 2.0 program does once the words of CP6 are gone (MIGRATION, annex A.2):
// the words `impact`, `apply`, `packages`, `data` and `help`, and the options that left with them, are refused with
// R01 `unknown word`, exit 2, as the program refuses any word it does not know. Every other call is the real
// dist/base.mjs of this repository, run with the same words, input and environment. A module that still calls a
// word of CP6 fails through this stand-in today, before the program itself drops the word.
//
//   node base-2-0.mjs [-C <folder>] [--json] <words of base>
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../../../dist/base.mjs", import.meta.url));
const WITHDRAWN_WORDS = new Set(["impact", "apply", "packages", "data", "help"]);
// Options withdrawn on the operation named (MIGRATION, annex A.2); `--expect` stays on `run` and `undo` alone.
/** @type {Record<string, string[]>} */
const WITHDRAWN_OPTIONS = {
  at: ["--instructions"],
  find: ["--all", "--any", "--in-text", "--rank", "--changed"],
  check: ["--report"],
  run: ["--effect", "--allow-effect"],
  serve: ["--roots", "--allow-effect"],
  change: ["--expect"],
  keep: ["--expect"],
};
// The options before the word that take a value.
const GLOBAL_WITH_VALUE = new Set(["-C", "--state", "--lang", "--config"]);

const args = process.argv.slice(2);
let i = 0;
while (i < args.length && args[i].startsWith("-")) i += GLOBAL_WITH_VALUE.has(args[i]) ? 2 : 1;
const word = args[i];
const rest = args.slice(i + 1);
const endOfOptions = rest.indexOf("--");
const options = endOfOptions === -1 ? rest : rest.slice(0, endOfOptions);
const refused = WITHDRAWN_WORDS.has(word) ? word : (WITHDRAWN_OPTIONS[word] ?? []).find((/** @type {string} */ o) => options.includes(o));

if (refused !== undefined) {
  const message = "This word is no operation, command, option or property here.";
  if (args.includes("--json")) {
    const envelope = { base: "2.0", operation: null, arguments: {}, exit: 2, refusal: ["R01", "unknown word", message, refused], result: null };
    process.stdout.write(`${JSON.stringify(envelope)}\n`);
  } else {
    process.stderr.write(`refused: R01 unknown word: ${message} ${refused}\n`);
  }
  process.exit(2);
}

const ran = spawnSync(process.execPath, [DIST, ...args], { stdio: "inherit" });
if (ran.error) {
  process.stderr.write(`base-2-0 stand-in: ${DIST} not started: ${ran.error.message}\n`);
  process.exit(3);
}
process.exit(ran.status ?? 3);
