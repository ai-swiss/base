// The `base` command of a call of the page: the call of a tool written as the command line takes it, generated from
// the one table of the operations (src/ops/table.mjs), which ui/studio/build.mjs embeds in the page as
// COMPILED_OPERATIONS. Every command printed here is read by the command line as the same call, and a shell gives
// every value to the program as it is, whatever its characters.

// The table embedded by the build. The unit tests read the modules from source; test/lib/fake-dom.mjs installs it.
function operationsTable() {
  if (typeof COMPILED_OPERATIONS === "undefined") {
    throw new Error("cli-command.js: the table of the operations is missing. ui/studio/build.mjs embeds it as COMPILED_OPERATIONS; installFakeDom of test/lib/fake-dom.mjs installs it for a unit test.");
  }
  return COMPILED_OPERATIONS;
}

/**
 * A word as a POSIX shell reads it back: as it is when every character is plain and it does not start a comment,
 * otherwise between single quotes, each single quote written '\''. A word that starts with `-` is given after `--`
 * by formatBaseCommand: quotes would not keep the program from reading it as an option.
 * @param {unknown} word
 */
export function quoteCliWord(word) {
  const s = String(word);
  if (/^[A-Za-z0-9_./:=,@%+-][A-Za-z0-9_./:=,@%+#-]*$/.test(s)) return s;
  return "'" + s.replace(/'/g, "'\\''") + "'";
}

/** @param {string} name */
const optionWord = (name) => "--" + name.replace(/_/g, "-");

/**
 * The words of the options a call gives, in the order of the table, and `--state` for a query, with the text of the
 * one option that holds the text of a file (`--edits`), which the command reads on standard input and `-` names; null
 * when a second such option would need a second input. An option the tool fixes is written with its value.
 * @param {import("../../../src/ops/table.mjs").Operation} op
 * @param {import("../../../src/ops/table.mjs").Tool} tool
 * @param {Record<string, any>} args
 * @returns {{ words: string[], stdinText: string | null } | null}
 */
function optionWords(op, tool, args) {
  const fixed = tool.fixed || {};
  const without = (tool.without || []).filter((name) => !Object.prototype.hasOwnProperty.call(fixed, name));
  const words = [];
  /** @type {string | null} */
  let stdinText = null;
  for (const o of op.options) {
    const v = Object.prototype.hasOwnProperty.call(fixed, o.name) ? fixed[o.name] : args[o.name];
    if (o.surface === "cli" || without.includes(o.name) || v === undefined || v === null || v === false) continue;
    if (o.file) {
      if (stdinText !== null) return null;
      stdinText = String(v);
      words.push(optionWord(o.name), "-");
    } else if (o.kind === "flag") words.push(optionWord(o.name));
    else if (o.kind === "repeat") for (const x of v) words.push(optionWord(o.name), quoteCliWord(x));
    else words.push(optionWord(o.name), quoteCliWord(v));
  }
  if (op.kind === "query" && args.state) words.push("--state", quoteCliWord(args.state));
  return { words, stdinText };
}

/**
 * The positional words of a call, in the order of the table, and the text it gives on standard input: the text of a
 * change, which the command line reads from a file and `-` names.
 * @param {import("../../../src/ops/table.mjs").Operation} op
 * @param {Record<string, any>} args
 */
function positionalWords(op, args) {
  /** @type {string | null} */
  let stdinText = null;
  /** @type {string[]} */
  const words = [];
  for (const p of op.positionals) {
    const v = args[p.name];
    if (v === undefined || v === null) continue;
    if (p.file) {
      stdinText = String(v);
      words.push("-");
    } else {
      for (const x of Array.isArray(v) ? v : [v]) words.push(String(x));
    }
  }
  return { words, stdinText };
}

/**
 * The command of a call of the tool `tool` with the properties `args`, as a person types it, or null for a call no
 * command makes (the tool `runs`, a tool of the folder, a value that is the text of a file). The text of a change,
 * which the command line reads from a file, is given on standard input of `base change --edits -`.
 * @param {string} tool
 * @param {Record<string, any> | null | undefined} args
 * @returns {string | null}
 */
export function formatBaseCommand(tool, args) {
  const { operations, tools } = operationsTable();
  const t = tools.find((x) => x.name === tool);
  const op = t ? operations.find((o) => o.name === t.operation) : null;
  if (!t || !op) return null;
  const a = args && typeof args === "object" ? args : {};
  const fromOptions = optionWords(op, t, a);
  if (fromOptions === null) return null;
  const options = fromOptions.words;
  const fromPositionals = positionalWords(op, a);
  const positionals = fromPositionals.words;
  if (fromOptions.stdinText !== null && fromPositionals.stdinText !== null) return null;
  const stdinText = fromOptions.stdinText ?? fromPositionals.stdinText;
  // A word that starts with `-` is read as an option before `--`: the options come first, then `--` and the words.
  const dashed = positionals.some((x) => x.startsWith("-") && x !== "-");
  const words = dashed ? [...options, "--", ...positionals.map(quoteCliWord)] : [...positionals.map(quoteCliWord), ...options];
  const command = ["base", op.name, ...words].join(" ");
  if (stdinText === null) return command;
  // printf ends the text with one line feed: the change keeps its lines, and its last one ends as a line should.
  let end = stdinText.length;
  while (end > 0 && stdinText[end - 1] === "\n") end--;
  return "printf '%s\\n' " + quoteCliWord(stdinText.slice(0, end)) + " | " + command;
}
