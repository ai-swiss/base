// A stand-in for `base` in the sync-feedback cases of test/test-contrib.mjs: `facts` of the feedback/ files (file,
// title field, meta lines), and the edit lines `set meta.<key>` and `write file` shown by `change --edits -` with a
// fixed witness, then written by `keep <witness> --edits -`. A folder that holds the file
// `refuse-preview-of-written-files` refuses the print of a change that writes a file. Every other word, `apply` of draft 2
// among them, is refused as the program refuses a word it does not know, so a module left on `apply` fails here.
// One live case runs sync-feedback through the real dist/base.mjs instead, so that this stand-in cannot drift from
// the program's contract unnoticed.
//
//   node feedback-base.mjs -C <folder> [--json] facts | change --edits - | keep <witness> --edits -
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const args = process.argv.slice(2);
let dir = process.cwd();
let i = 0;
if (args[i] === "-C") { dir = args[i + 1]; i += 2; }
if (args[i] === "--json") i++;
const op = args[i++];
// The log of the change and keep calls sits beside the folder, in the work folder of the test case.
const LOG = join(dirname(resolve(dir)), "change-log.jsonl");

function parseHeader(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const meta = [];
  let title = "";
  let idx = 0;
  if (lines[0] === "---") {
    idx = 1;
    while (idx < lines.length && lines[idx] !== "---") {
      const m = lines[idx].match(/^([a-z0-9-]+):\s*(.*)$/);
      if (m) {
        let v = m[2];
        if (v.startsWith('"') && v.endsWith('"')) {
          v = JSON.parse(v);
        }
        meta.push([m[1], v]);
      }
      idx++;
    }
    idx++;
  }
  for (let j = idx; j < lines.length; j++) {
    const hm = lines[j].match(/^#\s+(.*)$/);
    if (hm) { title = hm[1].trim(); break; }
  }
  return { meta, title };
}

function setHeaderKey(filePath, key, val) {
  const raw = readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
  const lines = raw.split("\n");
  let end = -1;
  if (lines[0] === "---") {
    for (let j = 1; j < lines.length; j++) {
      if (lines[j] === "---") { end = j; break; }
    }
  }
  if (end === -1) throw new Error("no header in " + filePath);
  const formatted = val.includes(": ") || val === "" ? JSON.stringify(val) : val;
  const newLine = key + ": " + formatted;
  let replaced = false;
  for (let j = 1; j < end; j++) {
    if (lines[j].startsWith(key + ":")) {
      lines[j] = newLine;
      replaced = true;
      break;
    }
  }
  if (!replaced) lines.splice(end, 0, newLine);
  writeFileSync(filePath, lines.join("\n"), "utf8");
}

if (op === "facts") {
  const rows = [["base","2.0","16.0.0"]];
  const fbDir = join(dir, "feedback");
  if (existsSync(fbDir)) {
    for (const name of readdirSync(fbDir).sort()) {
      if (!name.endsWith(".md")) continue;
      const rel = "feedback/" + name;
      const kind = name === "AGENTS.md" ? "face" : "information";
      const content = readFileSync(join(fbDir, name), "utf8");
      rows.push(["file", rel, kind, Buffer.byteLength(content), "sha256:0"]);
      if (kind === "information") {
        const parsed = parseHeader(content);
        if (parsed.title) rows.push(["field", rel, "title", parsed.title, 1]);
        for (const [k, v] of parsed.meta) {
          rows.push(["meta", rel, k, v]);
        }
      }
    }
  }
  rows.push(["state","valid",4]);
  process.stdout.write(JSON.stringify({ result: { lines: rows } }) + "\n");
  process.exit(0);
}

// One envelope of the JSON form, with the exit it states.
/** @param {number} exit @param {any} result @param {string[] | null} [refusal] */
function answer(exit, result, refusal = null) {
  process.stdout.write(JSON.stringify({ base: "2.0", operation: op, exit, refusal, result }) + "\n");
  process.exit(exit);
}

const WITNESS = `v3:${"0123456789abcdef".repeat(4)}`;
const editsOption = args.indexOf("--edits");
if ((op === "change" || op === "keep") && (editsOption === -1 || args[editsOption + 1] !== "-")) {
  answer(2, null, ["R01", "missing", "This stand-in reads the edit lines on standard input alone: --edits -", "edits"]);
}

if (op === "change") {
  const edits = readFileSync(0, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  // A folder that holds this marker refuses the print of a change that writes a file.
  if (existsSync(join(dir, "refuse-preview-of-written-files")) && edits.some((e) => e[0] === "write")) {
    answer(2, null, ["R05", "not a change", "a written file is refused", "1"]);
  }
  appendFileSync(LOG, JSON.stringify({ mode: "preview", count: edits.length }) + "\n");
  answer(0, { case: null, trust: [], refused: null, witness: WITNESS });
}

if (op === "keep") {
  const witness = args[i];
  const edits = readFileSync(0, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  if (witness !== WITNESS) answer(2, null, ["R05", "changed since shown", "The yes no longer covers it.", "proposal"]);
  for (const e of edits) {
    if (e[0] === "set" && e[2].startsWith("meta.")) {
      setHeaderKey(join(dir, e[1]), e[2].slice(5), e[3]);
    } else if (e[0] === "write" && e[1] === "file") {
      const target = join(dir, e[2]);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, e[3] + "\n", "utf8");
    }
  }
  appendFileSync(LOG, JSON.stringify({ mode: "write", count: edits.length, edits }) + "\n");
  answer(0, { outcome: "kept", reason: null, witness, not_placed: [], commands: [] });
}

process.stderr.write(`refused: R01 unknown word: This word is no operation, command, option or property here. ${op}\n`);
answer(2, null, ["R01", "unknown word", "This word is no operation, command, option or property here.", op]);
