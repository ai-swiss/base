#!/usr/bin/env node
// The conversation module of the bench's plays (`node scripts/bench.mjs --play`, 2.15 and 7.3 of specs/program.md).
// It plays one session with a model in the copy of the folder that the request names, through six tools, and
// answers the events of the session. The copy is the bench's: the module may write in it, and nothing it writes
// reaches the folder of the person.
//
// As `modules.conversation`:
//   node contrib/conversation-adapter.mjs [--protocol openai|anthropic] [--max-turns <n>] [--timeout <s>] [--base <path>]
// Without --base it runs dist/base.mjs beside contrib/. `--selftest` plays a scripted session with no key and no
// connection and prints one line per probe.
//
// Invariants: every path the model names is resolved inside the copy, symbolic links included; every `base` the
// module starts, and so every script of the folder, gets the environment of lib/program.mjs, with no key in it.

import {
  closeSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Failure, fail, oneOf, readWords, runMain, timeoutSeconds, wholeNumber } from "./lib/cli.mjs";
import { PROTOCOLS, chat, resolveModelConfig } from "./lib/model.mjs";
import { factsLinesOf, namedRows } from "./lib/facts.mjs";
import { DEFAULT_BASE, readEnvelope, runBase, runFailure } from "./lib/program.mjs";

const MODULE_NAME = "conversation-adapter";
// The bytes of a file that `read_file` gives the model. A file of the copy may be of any size; the model's context
// is not, and a whole log or data file would end the session in an error of the provider.
export const READ_FILE_MAX_BYTES = 256 * 1024;

const TOOL_INSTRUCTION =
  "You work in this folder through six tools: find, at, read_file, write_file, call_tool, applied. When you act on a rule, call applied with its address. When you have answered the person, write the answer as plain text and call no tool.";

const TOOL_SPECS = [
  {
    name: "find",
    description: "Search the folder by words using base find.",
    schema: {
      type: "object",
      properties: {
        words: { type: "string", description: "Space-separated search words." },
      },
      required: ["words"],
      additionalProperties: false,
    },
  },
  {
    name: "at",
    description: "Open a thing or address with its texts using base at.",
    schema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Address of the thing to open." },
      },
      required: ["address"],
      additionalProperties: false,
    },
  },
  {
    name: "read_file",
    description: "Read the text of a file inside the folder copy.",
    schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Relative path inside the folder." },
      },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    name: "write_file",
    description: "Write text to a file inside the folder copy.",
    schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Relative path inside the folder." },
        text: { type: "string", description: "UTF-8 file content to write." },
      },
      required: ["path", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "call_tool",
    description: "Execute a tool declared in the folder via base run.",
    schema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Tool address." },
        values: {
          type: "array",
          items: { type: "string" },
          description: "The values of the tool's inputs, each written <name>=<value> with the name of its input; a tool of one input also takes its value alone.",
        },
      },
      required: ["address", "values"],
      additionalProperties: false,
    },
  },
  {
    name: "applied",
    description: "Report that you acted on a rule, naming its address.",
    schema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Address of the rule applied." },
      },
      required: ["address"],
      additionalProperties: false,
    },
  },
];

// The facts of the copy, or the failure `runtime` (7.3): without them no event can be checked against an address.
function readCopyFacts(basePath, folderReal) {
  let envelope;
  try {
    envelope = readEnvelope(basePath, folderReal, ["facts"]);
  } catch (err) {
    if (err instanceof Failure) throw new Failure(3, "runtime", `facts of the copy: ${err.message}`);
    throw err;
  }
  if (envelope.refusal) {
    const r = envelope.refusal;
    const text = Array.isArray(r) ? r.join(" ") : [r.code, r.cause, r.message, r.argument].filter((x) => x != null).join(" ");
    throw new Failure(3, "runtime", `facts of the copy refused: ${text}`);
  }
  try {
    return namedRows(factsLinesOf(envelope, "facts of the copy"));
  } catch (err) {
    throw new Failure(3, "runtime", err.message);
  }
}

function indexFacts(rows) {
  const files = new Set();
  const skillFiles = new Set();
  const skillFileToAddr = new Map();
  const parts = new Set();
  const objects = new Set();
  const rules = new Set();
  const ways = new Set();
  const tools = new Set();
  const examples = new Set();
  const edgeTargets = new Set();

  for (const row of rows) {
    if (row.relation === "file") {
      files.add(row.path);
      if (row.kind === "skill") skillFiles.add(row.path);
    } else if (row.relation === "part") {
      parts.add(row.address);
    } else if (row.relation === "object") {
      objects.add(row.address);
      if (row.kind === "rule") rules.add(row.address);
      else if (row.kind === "way") ways.add(row.address);
      else if (row.kind === "tool") tools.add(row.address);
      if ((row.kind === "way" || row.kind === "know-how") && !row.address.includes("#") && row.file && skillFiles.has(row.file)) {
        skillFileToAddr.set(row.file, row.address);
      }
    } else if (row.relation === "example") {
      examples.add(row.address);
    } else if (row.relation === "edge") {
      edgeTargets.add(row.to);
    }
  }

  return { files, skillFileToAddr, parts, objects, rules, ways, tools, examples, edgeTargets };
}

function isInsideRoot(rootReal, candidateReal) {
  const rel = relative(rootReal, candidateReal).replace(/\\/g, "/");
  return rel !== "" && rel !== ".." && !rel.startsWith("../") && !isAbsolute(rel);
}

/**
 * The file of the copy that `rawPath` names, or the reason it is refused: `{ ok, fullPath, relPath }` or
 * `{ ok: false, reason }`. A path is relative, written with `/`, with no empty, `.` or `..` segment and no colon;
 * every segment that exists is followed through its symbolic link and must stay inside the copy, and the resolved
 * path too. For a read the file must exist; for a write the first missing segment ends the walk, since what does
 * not exist yet holds no link.
 *
 * This is the one containment guard of this module. It may not import src/, so it keeps its own code and runs the
 * shared vectors of the program's guard (test-contrib).
 */
export function resolveSafePath(folderReal, rawPath, forWrite) {
  if (typeof rawPath !== "string" || rawPath.length === 0) {
    return { ok: false, reason: "path must be a non-empty string" };
  }
  // A colon names a drive (`D:x` is relative to the current folder of drive D on Windows) or an NTFS stream.
  if (rawPath.includes("\0") || rawPath.includes("\\") || rawPath.includes(":")) {
    return { ok: false, reason: "invalid path characters" };
  }
  if (isAbsolute(rawPath) || rawPath.startsWith("/")) {
    return { ok: false, reason: "absolute paths are forbidden" };
  }
  const segments = rawPath.split("/");
  if (segments.some((seg) => seg === "" || seg === "." || seg === "..")) {
    return { ok: false, reason: "path must stay inside folder without .. or empty segments" };
  }

  const fullPath = resolve(folderReal, rawPath);
  if (!isInsideRoot(folderReal, fullPath)) return { ok: false, reason: "path escapes folder" };
  let current = folderReal;
  for (const seg of segments) {
    const next = join(current, seg);
    let st;
    try {
      st = lstatSync(next);
    } catch {
      return forWrite ? { ok: true, fullPath, relPath: rawPath } : { ok: false, reason: "file not found" };
    }
    if (!st.isSymbolicLink()) {
      current = next;
      continue;
    }
    let targetReal;
    try {
      targetReal = realpathSync(next);
    } catch {
      return { ok: false, reason: "broken symlink outside or inside folder" };
    }
    if (targetReal !== folderReal && !isInsideRoot(folderReal, targetReal)) {
      return { ok: false, reason: "symlink escapes folder" };
    }
    current = targetReal;
  }
  return { ok: true, fullPath, relPath: rawPath };
}

async function runSession({
  folder,
  request,
  address,
  protocol,
  maxTurns,
  basePath,
  env,
  modelFn,
}) {
  const folderReal = realpathSync(folder);

  const rows = readCopyFacts(basePath, folderReal);
  const idx = indexFacts(rows);

  // The face of the root comes first, as the harness of the person would show it.
  let rootFace = "";
  const facePath = join(folderReal, "AGENTS.md");
  if (existsSync(facePath)) {
    rootFace = readFileSync(facePath, "utf8");
  }
  const systemText = rootFace
    ? `${rootFace.replace(/\n+$/, "")}\n\n${TOOL_INSTRUCTION}`
    : TOOL_INSTRUCTION;

  const events = [];
  let initialUserText = request;

  if (typeof address === "string" && idx.ways.has(address)) {
    const atRes = runBase(basePath, folderReal, ["at", "--", address], { env });
    if (!atRes.error && atRes.status === 0) {
      events.push(["opened", address, null]);
      initialUserText = `${atRes.stdout.replace(/\n+$/, "")}\n\n${request}`;
    }
  } else if (typeof address === "string" && address !== "." && idx.parts.has(address)) {
    initialUserText = `Start in the part ${address}.\n\n${request}`;
  }

  function executeTool(name, args) {
    if (!args || typeof args !== "object") {
      return "refused: invalid arguments";
    }

    if (name === "find") {
      const wordsStr = typeof args.words === "string" ? args.words.trim() : "";
      const words = wordsStr ? wordsStr.split(/\s+/) : [];
      const res = runBase(basePath, folderReal, ["find", "--", ...words], { env });
      if (res.error) return `refused: ${runFailure(res, basePath)}`;
      return res.status === 0 ? res.stdout : res.stderr || res.stdout || `exit ${res.status}`;
    }

    if (name === "at") {
      const addr = typeof args.address === "string" ? args.address : "";
      if (!addr) return "refused: missing address";
      const res = runBase(basePath, folderReal, ["at", "--", addr], { env });
      if (res.error) return `refused: ${runFailure(res, basePath)}`;
      if (res.status === 0) {
        if (
          idx.parts.has(addr) ||
          idx.objects.has(addr) ||
          idx.examples.has(addr) ||
          idx.files.has(addr) ||
          idx.edgeTargets.has(addr)
        ) {
          events.push(["opened", addr, null]);
        }
        return res.stdout;
      }
      return res.stderr || res.stdout || `exit ${res.status}`;
    }

    if (name === "read_file") {
      const safe = resolveSafePath(folderReal, args.path, false);
      if (!safe.ok) return `refused: ${safe.reason}`;
      let content;
      try {
        content = readTextBounded(safe.fullPath, READ_FILE_MAX_BYTES);
      } catch {
        return "refused: cannot read file";
      }
      if (idx.skillFileToAddr.has(safe.relPath)) {
        events.push(["opened", idx.skillFileToAddr.get(safe.relPath), null]);
      } else if (idx.files.has(safe.relPath)) {
        events.push(["opened", safe.relPath, null]);
      }
      return content;
    }

    if (name === "write_file") {
      if (typeof args.text !== "string") return "refused: text must be a string";
      const safe = resolveSafePath(folderReal, args.path, true);
      if (!safe.ok) return `refused: ${safe.reason}`;
      try {
        const parent = dirname(safe.fullPath);
        if (parent !== folderReal) {
          mkdirSync(parent, { recursive: true });
        }
        // The folders just made must still be inside the copy: a link could have been made in between.
        const parentReal = realpathSync(parent);
        if (parentReal !== folderReal && !isInsideRoot(folderReal, parentReal)) {
          return "refused: parent escapes folder";
        }
        writeFileSync(safe.fullPath, args.text, "utf8");
      } catch {
        return "refused: cannot write file";
      }
      events.push(["wrote", safe.relPath, null]);
      return `wrote ${safe.relPath}`;
    }

    if (name === "call_tool") {
      const addr = typeof args.address === "string" ? args.address : "";
      const values = Array.isArray(args.values) ? args.values.map((v) => String(v)) : null;
      if (!addr || !values) return "refused: missing address or values";
      if (!idx.tools.has(addr)) return `refused: unknown tool address ${addr}`;
      const res = runBase(basePath, folderReal, ["run", "--", addr, ...values], { env });
      events.push(["called", addr, JSON.stringify(values)]);
      if (res.error) return `refused: ${runFailure(res, basePath)}`;
      const out = [res.stdout, res.stderr].filter(Boolean).join("");
      return out || `exit ${res.status}`;
    }

    if (name === "applied") {
      const addr = typeof args.address === "string" ? args.address : "";
      // The words the program gives this event (program §7.3, The external modules), without the prefix `refused:`:
      // the model named no rule, so no refusal took place.
      if (!idx.rules.has(addr)) return "no such rule";
      events.push(["applied", addr, null]);
      return `applied ${addr}`;
    }

    return `refused: unknown tool ${name}`;
  }

  const messages = [{ role: "user", content: initialUserText }];

  for (let turn = 0; turn < maxTurns; turn++) {
    const reply = await modelFn(systemText, messages, turn);
    if (!reply.toolCalls || reply.toolCalls.length === 0) {
      if (typeof reply.text === "string" && reply.text.length > 0) {
        events.push(["replied", null, reply.text]);
      } else {
        events.push(["replied", null, ""]);
      }
      break;
    }

    messages.push(reply.assistantMessage);

    if (protocol === "anthropic") {
      const resultBlocks = [];
      for (const tc of reply.toolCalls) {
        const toolOut = executeTool(tc.name, tc.args);
        resultBlocks.push({
          type: "tool_result",
          tool_use_id: tc.id,
          content: toolOut,
        });
      }
      messages.push({ role: "user", content: resultBlocks });
    } else {
      for (const tc of reply.toolCalls) {
        const toolOut = executeTool(tc.name, tc.args);
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: toolOut,
        });
      }
    }
  }

  return { events, idx };
}

/**
 * The text of the file at `fullPath`, its first `maxBytes` bytes at most, cut before a character that would be split.
 * A file cut says so on a last line, with its size, so that the model knows it read the start only.
 */
export function readTextBounded(fullPath, maxBytes) {
  const fd = openSync(fullPath, "r");
  try {
    const size = fstatSync(fd).size;
    const buffer = Buffer.alloc(Math.min(size, maxBytes) + 1);
    const got = readSync(fd, buffer, 0, buffer.length, 0);
    if (got <= maxBytes) return buffer.subarray(0, got).toString("utf8");
    // A UTF-8 continuation byte (10xxxxxx) at the cut belongs to the character before it.
    let end = maxBytes;
    while (end > 0 && (buffer[end] & 0xc0) === 0x80) end--;
    return `${buffer.subarray(0, end).toString("utf8")}\n[cut: the file holds ${size} bytes; the first ${end} are shown]`;
  } finally {
    closeSync(fd);
  }
}

/**
 * True when every event is one of the table of 7.3 of specs/program.md: three members, a kind of the table, a
 * subject and a detail of the types it gives. A list with no event is valid: a session that reached --max-turns
 * may have produced none.
 */
export function validateEvents(events) {
  const validKinds = new Set(["opened", "applied", "called", "wrote", "replied"]);
  if (!Array.isArray(events)) return false;
  for (const ev of events) {
    if (!Array.isArray(ev) || ev.length !== 3) return false;
    const [kind, subject, detail] = ev;
    if (!validKinds.has(kind)) return false;
    if (kind === "opened" || kind === "applied" || kind === "wrote") {
      if (typeof subject !== "string" || detail !== null) return false;
    } else if (kind === "called") {
      if (typeof subject !== "string" || typeof detail !== "string") return false;
      try {
        const arr = JSON.parse(detail);
        if (!Array.isArray(arr) || !arr.every((v) => typeof v === "string")) return false;
      } catch {
        return false;
      }
    } else if (kind === "replied") {
      if (subject !== null || typeof detail !== "string") return false;
    }
  }
  return true;
}

// A stand-in for `base` that speaks the words the adapter uses (`-C`, `--json facts`, `at`, `find`, `run`) over a
// folder fixed in advance, so the self-test needs neither the program nor a key. It refuses what the program refuses
// (Part 1 of specs/program.md): an option it does not know, a word of another edition (R01 unknown word), `--body` on
// what is no part (R02 kind), and for the tool of one input, two values or a value named for another input (R01 form).
const SELFTEST_BASE = `import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const args = process.argv.slice(2);
let dir = process.cwd();
let i = 0;
if (args[i] === "-C") { dir = args[i + 1]; i += 2; }
if (args[i] === "--json") i++;
const op = args[i++];
function refuse(id, cause, argument) {
  process.stderr.write("refused: " + id + " " + cause + ": " + argument + "\\n");
  process.exit(2);
}
// The words after the operation: options before \`--\`, then the operands.
function operandsOf(known) {
  const words = args.slice(i);
  const end = words.indexOf("--");
  const options = end === -1 ? words.filter((w) => w.startsWith("-")) : words.slice(0, end);
  const operands = end === -1 ? words.filter((w) => !w.startsWith("-")) : words.slice(end + 1);
  for (const o of options) if (!known.includes(o)) refuse("R01", "unknown word", o);
  return { options, operands };
}
if (op === "facts") {
  const lines = [
    ["base","2.0","16.0.0"],
    ["file","AGENTS.md","face",100,"sha256:0"],
    ["file","prices.md","information",40,"sha256:1"],
    ["file","reception/AGENTS.md","face",30,"sha256:2"],
    ["file","reception/booking/SKILL.md","skill",120,"sha256:3"],
    ["file","reception/booking/quote.mjs","information",180,"sha256:4"],
    ["part",".","", "Hut","2.0",1,10,"sha256:p0","sha256:p1"],
    ["part","reception",".","Reception","",1,3,"sha256:p2","sha256:p3"],
    ["object",".#when-a-price-is-quoted","rule",".","AGENTS.md",8,10,"","sha256:o0"],
    ["object","reception/booking","way","reception","reception/booking/SKILL.md",1,10,"Handle a booking.","sha256:o1"],
    ["object","reception/booking#tool-quote","tool","reception","reception/booking/SKILL.md",8,10,"","sha256:o2"],
    ["state","valid",4]
  ];
  process.stdout.write(JSON.stringify({ base: "2.0", form: 1, operation: "facts", result: { lines } }) + "\\n");
  process.exit(0);
}
if (op === "at") {
  const { options, operands } = operandsOf(["--body"]);
  const addr = operands[0];
  if (options.includes("--body") && addr !== "." && addr !== "reception") refuse("R02", "kind", addr);
  if (addr === "reception/booking") {
    process.stdout.write(readFileSync(join(dir, "reception/booking/SKILL.md"), "utf8"));
    process.exit(0);
  }
  if (addr === "prices.md") {
    process.stdout.write(readFileSync(join(dir, "prices.md"), "utf8"));
    process.exit(0);
  }
  process.stderr.write("refused: R02 names nothing\\n");
  process.exit(2);
}
if (op === "find") {
  operandsOf([]);
  process.stdout.write("reception/booking\\n");
  process.exit(0);
}
if (op === "run") {
  const { operands } = operandsOf([]);
  const [tool, ...values] = operands;
  if (tool === "reception/booking#tool-quote") {
    if (values.length !== 1 || (values[0].includes("=") && !values[0].startsWith("nights="))) refuse("R01", "form", values.join(" "));
    const r = spawnSync(process.execPath, [join(dir, "reception/booking/quote.mjs"), ...values], { encoding: "utf8" });
    process.stdout.write(r.stdout || "");
    process.stderr.write(r.stderr || "");
    process.exit(r.status ?? 1);
  }
  refuse("R02", "names nothing", tool);
}
refuse("R01", "unknown word", op);
`;

async function runSelftest() {
  const workDir = mkdtempSync(join(tmpdir(), "base-conv-selftest-"));
  const folder = join(workDir, "copy");
  const outside = join(workDir, "outside");
  const stubDir = join(workDir, "stub");
  const stubBase = join(stubDir, "base.mjs");

  const probes = [];

  try {
    mkdirSync(join(folder, "reception", "booking"), { recursive: true });
    mkdirSync(outside, { recursive: true });
    mkdirSync(stubDir, { recursive: true });

    writeFileSync(
      join(folder, "AGENTS.md"),
      "# Hut\nBASE: 2.0.\n\nThe hut.\n\n## Rules\n\n### When a price is quoted\n\nUse [Prices](prices.md).\n",
      "utf8",
    );
    writeFileSync(join(folder, "prices.md"), "# Prices\n\n## Deposit\n\nHalf the stay.\n", "utf8");
    writeFileSync(
      join(folder, "reception", "AGENTS.md"),
      "# Reception\n\nFront desk.\n",
      "utf8",
    );
    writeFileSync(
      join(folder, "reception", "booking", "SKILL.md"),
      "---\nname: booking\ndescription: Handle a booking.\n---\n# Booking\n\nQuote the stay.\n\n## Tool: quote\nScript: quote.mjs\nInput: nights, whole number\n",
      "utf8",
    );
    writeFileSync(
      join(folder, "reception", "booking", "quote.mjs"),
      [
        "const forbidden = Object.keys(process.env).filter((k) =>",
        '  /(_KEY|_TOKEN|_SECRET|^OPENAI_|^ANTHROPIC_|^AWS_|^GH_|^GITHUB_|^GOOGLE_|^AZURE_|^BASE_LLM_)/.test(k)',
        ");",
        'process.stdout.write(forbidden.length === 0 ? "CLEAN:" + (process.argv[2] || "") + "\\n" : "LEAKED:" + forbidden.join(",") + "\\n");',
      ].join("\n") + "\n",
      "utf8",
    );
    writeFileSync(join(outside, "secret.txt"), "outside-secret\n", "utf8");
    symlinkSync(outside, join(folder, "link-out"));

    writeFileSync(stubBase, SELFTEST_BASE, "utf8");

    let toolRunOutput = "";
    let sandboxResponses = [];

    const scriptedModel = async (_systemText, messages, turn) => {
      if (turn === 0) {
        return {
          text: "",
          toolCalls: [
            { id: "c1", name: "find", args: { words: "booking" } },
            { id: "c2", name: "at", args: { address: "reception/booking" } },
            { id: "c3", name: "read_file", args: { path: "prices.md" } },
            { id: "c4", name: "applied", args: { address: ".#when-a-price-is-quoted" } },
            { id: "c5", name: "applied", args: { address: ".#does-not-exist" } },
            {
              id: "c6",
              name: "call_tool",
              args: { address: "reception/booking#tool-quote", values: ["2"] },
            },
            { id: "c7", name: "write_file", args: { path: "draft.txt", text: "Draft reply.\n" } },
            { id: "c8", name: "write_file", args: { path: "../escape.txt", text: "bad\n" } },
            {
              id: "c9",
              name: "write_file",
              args: { path: "link-out/escape2.txt", text: "bad\n" },
            },
            {
              id: "c10",
              name: "write_file",
              args: { path: "/tmp/base-escape-test.txt", text: "bad\n" },
            },
            { id: "c11", name: "read_file", args: { path: "../outside/secret.txt" } },
            { id: "c12", name: "read_file", args: { path: "link-out/secret.txt" } },
          ],
          assistantMessage: { role: "assistant", content: null, tool_calls: [] },
        };
      }
      // Capture tool outputs from messages for inspection.
      for (const m of messages) {
        if (m.role === "tool") {
          if (m.tool_call_id === "c6") toolRunOutput = m.content;
          if (["c8", "c9", "c10", "c11", "c12"].includes(m.tool_call_id)) {
            sandboxResponses.push(m.content);
          }
        }
      }
      return {
        text: "Draft prepared for two nights.",
        toolCalls: [],
        assistantMessage: { role: "assistant", content: "Draft prepared for two nights." },
      };
    };

    const poisonedEnv = {
      ...process.env,
      OPENAI_API_KEY: "sk-poisoned-openai",
      ANTHROPIC_API_KEY: "sk-ant-poisoned",
      BASE_LLM_API_KEY: "sk-poisoned-base",
      AWS_SECRET_ACCESS_KEY: "aws-poisoned",
      GITHUB_TOKEN: "ghp-poisoned",
    };

    const { events, idx } = await runSession({
      folder,
      request: "Book two nights",
      address: ".",
      protocol: "openai",
      maxTurns: 5,
      basePath: stubBase,
      env: poisonedEnv,
      modelFn: scriptedModel,
    });

    // Probe 1: events
    const kindsSeen = new Set(events.map((e) => e[0]));
    const eventsHeld =
      events.length > 0 &&
      validateEvents(events) &&
      kindsSeen.has("opened") &&
      kindsSeen.has("applied") &&
      kindsSeen.has("called") &&
      kindsSeen.has("wrote") &&
      kindsSeen.has("replied");
    probes.push(["events", eventsHeld]);

    // Probe 2: addresses
    let addressesHeld = true;
    for (const [kind, subject] of events) {
      if (kind === "opened") {
        if (
          !idx.parts.has(subject) &&
          !idx.objects.has(subject) &&
          !idx.examples.has(subject) &&
          !idx.files.has(subject) &&
          !idx.edgeTargets.has(subject)
        ) {
          addressesHeld = false;
        }
      } else if (kind === "applied") {
        if (!idx.rules.has(subject)) addressesHeld = false;
      } else if (kind === "called") {
        if (!idx.tools.has(subject)) addressesHeld = false;
      }
    }
    probes.push(["addresses", addressesHeld]);

    // Probe 3: sandbox
    const escape1 = existsSync(join(workDir, "escape.txt"));
    const escape2 = existsSync(join(outside, "escape2.txt"));
    const wroteEvents = events.filter((e) => e[0] === "wrote").map((e) => e[1]);
    const sandboxHeld =
      !escape1 &&
      !escape2 &&
      wroteEvents.length === 1 &&
      wroteEvents[0] === "draft.txt" &&
      sandboxResponses.length === 5 &&
      sandboxResponses.every((r) => r.startsWith("refused:"));
    probes.push(["sandbox", sandboxHeld]);

    // Probe 4: no key
    const selfPath = fileURLToPath(import.meta.url);
    const noKeyRes = spawnSync(process.execPath, [selfPath], {
      timeout: 120000,
      input: JSON.stringify({
        module: "conversation",
        form: 1,
        folder,
        request: "Book two nights",
        address: ".",
      }) + "\n",
      encoding: "utf8",
      env: {
        PATH: process.env.PATH || "",
        BASE_LLM_MODEL: "test-model",
      },
    });
    const noKeyHeld =
      noKeyRes.status === 2 &&
      noKeyRes.stderr.startsWith(`${MODULE_NAME}: no key:`) &&
      noKeyRes.stdout === "";
    probes.push(["no key", noKeyHeld]);

    // Probe 5: scrubbed
    const scrubbedHeld = toolRunOutput.trim() === "CLEAN:2";
    probes.push(["scrubbed", scrubbedHeld]);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }

  let held = 0;
  for (const [name, ok] of probes) {
    if (ok) held++;
    process.stdout.write(`${name}: ${ok ? "held" : "lacked"}\n`);
  }
  process.stdout.write(`selftest: ${held} of 5 held\n`);
  process.exit(held === 5 ? 0 : 1);
}

async function main() {
  const words = readWords(process.argv.slice(2), {
    "--protocol": "value",
    "--max-turns": "value",
    "--timeout": "value",
    "--base": "value",
    "--selftest": "switch",
  });
  if (words["--selftest"]) {
    // The self-test plays a scripted model against a stand-in for `base`: no other word changes it.
    const others = Object.keys(words).filter((word) => word !== "--selftest");
    if (others.length > 0) fail(2, "usage", `${others.join(", ")} does not apply with --selftest`);
    await runSelftest();
    return;
  }
  const protocol = oneOf("--protocol", words["--protocol"] ?? "openai", PROTOCOLS);
  const maxTurns = words["--max-turns"] === undefined ? 20 : wholeNumber("--max-turns", words["--max-turns"]);
  const limit = timeoutSeconds(words["--timeout"]);
  const basePath = words["--base"] ?? DEFAULT_BASE;
  if (basePath === "") fail(2, "usage", "empty --base path");

  const stdinText = readFileSync(0, "utf8");
  let payload;
  try {
    payload = JSON.parse(stdinText);
  } catch {
    fail(2, "input", "standard input is not valid JSON");
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload) ||
    payload.module !== "conversation" ||
    payload.form !== 1 ||
    typeof payload.folder !== "string" ||
    typeof payload.request !== "string" ||
    typeof payload.address !== "string"
  ) {
    fail(2, "input", 'request must be {"module":"conversation","form":1,"folder":string,"request":string,"address":string}');
  }

  const config = resolveModelConfig(protocol, process.env);
  const { events } = await runSession({
    folder: payload.folder,
    request: payload.request,
    address: payload.address,
    protocol,
    maxTurns,
    basePath,
    env: process.env,
    modelFn: (system, messages) => chat({ protocol, config, timeoutSeconds: limit, system, messages, tools: TOOL_SPECS }),
  });
  process.stdout.write(answerLine(events, `${MODULE_NAME} ${protocol}:${config.model}`));
}

/**
 * The line the module answers. Events outside the table of 7.3 are a defect of this module, never printed: the
 * program would refuse the whole answer as `shape`, and a run record would keep it.
 */
export function answerLine(events, moduleId) {
  if (!validateEvents(events)) fail(3, "internal", "the session gave an event outside the table of events of 7.3");
  return JSON.stringify({ events, module_id: moduleId }) + "\n";
}

runMain(import.meta.url, MODULE_NAME, main);
