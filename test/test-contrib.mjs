#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli","panel"],"mechanism":["ranked-lexical-graph-finder","preview-then-write-edits","structured-capability-effects","declarative-views-sandboxed-extensions"]},"title":{"en":"64 Contrib tests (`test/test-contrib.mjs`): JS and Python parity, counterfactual diff, CI impact, cryptographic attestation relay, and the Studio co-thinker backend.","fr":"64 tests Contrib (`test/test-contrib.mjs`): parité JS et Python, écart contrefactuel, revue CI, relais d'attestation cryptographique, et backend du co-penseur Studio."}}
// The suite of the modules of contrib/: find-bm25f (Annex D), find-llm, conversation-adapter, the co-thinker backend,
// sync-feedback, counterfactual-diff, ci-impact, attest-relay and connect-mcp, and the helpers of contrib/lib/ they
// share. A mock server stands in for every model and every tracker; nothing reaches the network.
//
// Needs git (the repository of ci-impact) and ssh-keygen of OpenSSH 8.1 or later (the `ssh` approvals of
// attest-relay): a case that needs one of them and cannot start it fails and says what to install. The second build of
// Annex D (test/annex-d.py) needs Python 3.9 or later, found as the program finds it for a `.py` tool; with no Python 3
// that case is skipped, and says so. Git reads no configuration of the machine (useHermeticGit).
//
//   node test/test-contrib.mjs

import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign as cryptoSign } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { basename, delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { gunzipSync } from "node:zlib";

import { PYTHON_ABSENT, agreeFirst, allowTool, createSuite, git, pythonCommand, track, useHermeticGit } from "./lib/harness.mjs";
import { programPlanter } from "./lib/plant.mjs";
import { homeEnv } from "../scripts/lib/private-home.mjs";
import { loadConfig } from "../src/core/config.mjs";
import { answeringRow, rangeCell } from "../src/core/m/table.mjs";
import { installFakeDom } from "./lib/fake-dom.mjs";
import { findFacts, formatFoundLine, hub, scoreFacts } from "../contrib/find-bm25f.mjs";
import { computeFeedbackId, formatHeaderValue, slugify, textDigest } from "../contrib/sync-feedback.mjs";
import { boundaryPoints, evaluateRow, extractDecisionTables } from "../contrib/counterfactual-diff.mjs";
import { resolveSafePath } from "../contrib/conversation-adapter.mjs";
import { PROPOSABLE_EDITS } from "../contrib/studio-cothinker/backend.mjs";
import { resolveProgram as resolveContribProgram, scrubEnv } from "../contrib/lib/program.mjs";
import { WITNESS_DIGITS } from "../src/core/witness.mjs";
import { shellWord } from "../scripts/lib/shell.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BUILD_DIR = dirname(__dirname);
const CONTRIB_DIR = join(BUILD_DIR, "contrib");
const BASE_BIN = join(BUILD_DIR, "dist", "base.mjs");
const HUT_EXAMPLE = join(BUILD_DIR, "examples", "mountain-hut");

const BM25F_SCRIPT = join(CONTRIB_DIR, "find-bm25f.mjs");
const FIND_LLM_SCRIPT = join(CONTRIB_DIR, "find-llm.mjs");
const CONV_SCRIPT = join(CONTRIB_DIR, "conversation-adapter.mjs");
const COTHINKER_BACKEND = join(CONTRIB_DIR, "studio-cothinker", "backend.mjs");
const COTHINKER_PANEL = join(CONTRIB_DIR, "studio-cothinker", "panel.html");
const SYNC_SCRIPT = join(CONTRIB_DIR, "sync-feedback.mjs");
const COUNTERFACTUAL_SCRIPT = join(CONTRIB_DIR, "counterfactual-diff.mjs");
const CI_IMPACT_SCRIPT = join(CONTRIB_DIR, "ci-impact.mjs");
const ATTEST_RELAY_SCRIPT = join(CONTRIB_DIR, "attest-relay.mjs");
const STUBS_DIR = join(__dirname, "fixtures", "contrib-stubs");
const FEEDBACK_STUB = join(STUBS_DIR, "feedback-base.mjs");
const CONVERSATION_STUB = join(STUBS_DIR, "conversation-base.mjs");
const LIB_FILES = ["cli.mjs", "facts.mjs", "model.mjs", "net.mjs", "program.mjs"].map((f) => join(CONTRIB_DIR, "lib", f));

// Every module, by the name it prints first on standard error.
const MODULES = [
  ["find-bm25f", BM25F_SCRIPT],
  ["find-llm", FIND_LLM_SCRIPT],
  ["conversation-adapter", CONV_SCRIPT],
  ["studio-cothinker", COTHINKER_BACKEND],
  ["sync-feedback", SYNC_SCRIPT],
  ["counterfactual-diff", COUNTERFACTUAL_SCRIPT],
  ["ci-impact", CI_IMPACT_SCRIPT],
  ["attest-relay", ATTEST_RELAY_SCRIPT],
];

// Open-BASE-Studio.command is the launcher of macOS and Linux, a script run by /bin/sh; Windows gets the .bat.
const COMMAND_LAUNCHER_POSIX = "Open-BASE-Studio.command is run by /bin/sh, on macOS and Linux only";
// A planted git is a shell script, which Windows does not start as a program.
const PLANTED_GIT_POSIX = "the planted git is a shell script, and Windows starts only a .exe or .com file as git";
const SKIPS = [PYTHON_ABSENT, COMMAND_LAUNCHER_POSIX, PLANTED_GIT_POSIX];
const { test, finish, skip } = createSuite({ summary: "Summary", source: fileURLToPath(import.meta.url), declares: /^await test\(/gm, allowedSkips: SKIPS });

// The variables a program needs to start on Windows (Node, ssh-keygen and git stop without SystemRoot and its
// neighbours), taken from this process; none elsewhere. They carry no key or token.
const WINDOWS_START_VARIABLES = ["SystemRoot", "SystemDrive", "windir", "ComSpec", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "ProgramData", "ProgramFiles", "ProgramFiles(x86)", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS", "OS"];
function windowsStartEnv() {
  if (process.platform !== "win32") return {};
  return Object.fromEntries(WINDOWS_START_VARIABLES.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));
}

/**
 * Runs a module to its end, with `env` alone over the home, configuration and cache folders of this suite (homeEnv:
 * the private home of test/lib/harness.mjs, which a module that starts `base` passes on), PATH when no `env` is given,
 * on Windows with the variables of windowsStartEnv under it unless `windowsVariables` is false, and `stdin` as its
 * input: the environment is
 * replaced, not added to, unlike runNode of test/lib/harness.mjs, which is synchronous and inherits it. Asynchronous, so
 * that the mock servers of this process answer while it runs; bounded, so that a module that hangs fails its case
 * with its output instead of holding the suite.
 * @param {string} script @param {string[]} [args]
 * @param {{ stdin?: string, env?: Record<string, string> | null, timeoutMs?: number, cwd?: string, windowsVariables?: boolean }} [options]
 * @returns {Promise<{ status: number | null, stdout: string, stderr: string }>}
 */
function runModule(script, args = [], { stdin = "", env = null, timeoutMs = 120000, cwd = undefined, windowsVariables = true } = {}) {
  const finalEnv = { ...homeEnv(), ...(windowsVariables ? windowsStartEnv() : {}), ...(env || { PATH: process.env.PATH || "" }) };
  return new Promise((resolve, reject) => {
    const child = track(spawn(process.execPath, [script, ...args], { cwd, env: finalEnv, stdio: ["pipe", "pipe", "pipe"] }));
    const out = [];
    const err = [];
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`node ${basename(script)} ${args.join(" ")} did not end within ${timeoutMs / 1000} s: ${Buffer.concat(err).toString("utf8")}`));
    }, timeoutMs);
    child.stdout.on("data", (c) => out.push(c));
    child.stderr.on("data", (c) => err.push(c));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") });
    });
    if (stdin) child.stdin.write(stdin, "utf8");
    child.stdin.end();
  });
}

// A small valid folder: one rule, one way of working followed only, one way of working that follows it and links the
// table, one decision table.
// `test --request "calm greeting"` reaches the way of working only through the rule (two hops of Annex D).
function writeMinimalFolder(dir, title = "Probe Co") {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "AGENTS.md"),
    [
      `# ${title}`,
      "BASE: 2.0. Views: pages-3.",
      "Meta: owner: ops",
      "",
      "## Rules",
      "",
      "### Always greet politely",
      "",
      "Always start with a calm, polite greeting.",
      "",
      "## Ways of working",
      "",
      "### greeting-phrases",
      "Use when: (followed only)",
      "Meta: tier: core",
      "",
      `Hello and welcome to ${title}.`,
      "",
      "### handle-request",
      "Use when: a visitor asks for a quote or help.",
      "Meta: domain: desk",
      "Follows: greeting-phrases",
      "",
      "1. Follow [greeting-phrases](AGENTS.md#greeting-phrases).",
      "2. Check [fee-schedule](fees.md#fee-schedule).",
      "",
    ].join("\n"),
    "utf8",
  );
  writeFileSync(
    join(dir, "fees.md"),
    "# Fees\n\n## fee-schedule\nTable: nights\nRanges: nights\nDecides: fee\n\n| nights | fee |\n| --- | --- |\n| ..3 | 10 |\n| 4.. | 25 |\n",
    "utf8",
  );
  const check = spawnSync(process.execPath, [BASE_BIN, "-C", dir, "--json", "check"], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(check.stdout).state, ["valid"], `the minimal folder is not valid: ${check.stdout}`);
}

// The facts lines of a folder, read by the program.
function factsOf(dir) {
  const r = spawnSync(process.execPath, [BASE_BIN, "-C", dir, "--json", "facts"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, `base facts on ${dir}: ${r.stderr}`);
  return JSON.parse(r.stdout).result.lines;
}

// Two witnesses of a change (v3:), which keep carries, and a run witness (r3:), which run carries.
const WITNESS = `v3:${"a".repeat(WITNESS_DIGITS)}`;
const OTHER_WITNESS = `v3:${"b".repeat(WITNESS_DIGITS)}`;
const RUN_WITNESS = `r3:${"c".repeat(WITNESS_DIGITS)}`;

// An Ed25519 key pair written as PEM files in `work`.
function ed25519KeyFiles(work) {
  const pair = generateKeyPairSync("ed25519");
  const privatePem = pair.privateKey.export({ type: "pkcs8", format: "pem" });
  const publicPem = pair.publicKey.export({ type: "spki", format: "pem" });
  const privPemPath = join(work, "ed25519.pem");
  const pubPemPath = join(work, "ed25519.pub");
  writeFileSync(privPemPath, privatePem, "utf8");
  writeFileSync(pubPemPath, publicPem, "utf8");
  return { privatePem, publicPem, privPemPath, pubPemPath };
}

function startMockServer(handler) {
  return new Promise((resolve) => {
    const requests = [];
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", async () => {
        const rawBody = Buffer.concat(chunks).toString("utf8");
        let jsonBody = null;
        try {
          if (rawBody) jsonBody = JSON.parse(rawBody);
        } catch {
          // A body that is not JSON keeps jsonBody null; rawBody holds it.
        }
        const rec = {
          method: req.method,
          url: req.url,
          headers: req.headers,
          rawBody,
          jsonBody,
        };
        requests.push(rec);
        try {
          await handler(rec, res, requests);
        } catch (err) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: String(err) }));
        }
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        host: `127.0.0.1:${addr.port}`,
        requests,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function loadFixtures() {
  const vectorsPath = join(BUILD_DIR, "suite", "vectors.jsonl");
  const vectorsGzPath = `${vectorsPath}.gz`;
  const rawVectors = existsSync(vectorsPath)
    ? readFileSync(vectorsPath, "utf8")
    : gunzipSync(readFileSync(vectorsGzPath)).toString("utf8");
  const lines = rawVectors.trim().split("\n");
  let hut = "";
  for (const l of lines) {
    const o = JSON.parse(l);
    if (o.id === "text:3") {
      hut = o.facts;
      break;
    }
  }
  assert.ok(hut.length > 0, "hut fixture text:3 not found");

  const programText = readFileSync(join(BUILD_DIR, "specs", "program.md"), "utf8");
  const annexD = programText.slice(programText.indexOf("## Annex D"));
  const m = annexD.match(/```\n(\["base","2\.0","16\.0\.0"\][\s\S]*?\["state","valid",4\])\n```/);
  assert.ok(m, "lodge fixture not found in Annex D.6");
  const lodge = m[1] + "\n";
  const digest = "sha256:" + createHash("sha256").update(lodge, "utf8").digest("hex");
  assert.equal(Buffer.byteLength(lodge, "utf8"), 4961);
  assert.equal(digest, "sha256:62e7406bfdc4cafa9fe9b7389fbdc31b457c0aa99d15b3606f2f8100bb749f40");

  return { hut, lodge };
}

useHermeticGit();

// The fixtures are read in a case of their own, so that a change of the suite or of Annex D fails it by name; the
// cases that use them then fail on their absence.
let HUT_FACTS;
let LODGE_FACTS;
await test("fixtures: the hut of vector text:3 and the lodge of Annex D.6 (4961 bytes, its digest)", () => {
  ({ hut: HUT_FACTS, lodge: LODGE_FACTS } = loadFixtures());
});

const ANNEX_D_VECTORS = [
  {
    id: 1,
    facts: HUT_FACTS,
    request: "A club asks for beds",
    allKinds: false,
    expected: '{"found":["reception/booking"]}\n',
    expectedFused: { "reception/booking": 1652458n },
  },
  {
    id: 2,
    facts: HUT_FACTS,
    request: "how much is the deposit",
    allKinds: false,
    expected: '{"found":["reception/booking"]}\n',
    expectedFused: { "prices.md#deposit": 361237n, "reception/booking": 90300n },
  },
  {
    id: 3,
    facts: HUT_FACTS,
    request: "safety",
    allKinds: false,
    expected: '{"found":["reception/booking"]}\n',
    expectedFused: {
      "shared/safety": 1819671n,
      "shared/safety#when-someone-is-hurt": 1790321n,
      "reception/booking": 322254n,
    },
  },
  {
    id: 4,
    facts: HUT_FACTS,
    request: "twelve people in July",
    allKinds: false,
    expected: '{"found":[]}\n',
    expectedFused: {},
  },
  {
    id: 5,
    facts: HUT_FACTS,
    request: "safety",
    allKinds: true,
    expected:
      '{"found":["shared/safety","shared/safety#when-someone-is-hurt","reception/booking"]}\n',
    expectedFused: {
      "shared/safety": 1819671n,
      "shared/safety#when-someone-is-hurt": 1790321n,
      "reception/booking": 322254n,
    },
  },
  {
    id: 6,
    facts: LODGE_FACTS,
    request: "order food",
    allKinds: false,
    expected: '{"found":["kitchen/order-food","kitchen/plan-menu","kitchen/wash-up"]}\n',
    expectedFused: {
      "kitchen/order-food": 1848149n,
      ".#when-food-is-bought": 975567n,
      "kitchen/plan-menu": 160814n,
      "kitchen/wash-up": 160814n,
    },
  },
  {
    id: 7,
    facts: LODGE_FACTS,
    request: "order food",
    allKinds: true,
    expected:
      '{"found":["kitchen/order-food",".#when-food-is-bought","kitchen/plan-menu","kitchen/wash-up"]}\n',
    expectedFused: {
      "kitchen/order-food": 1848149n,
      ".#when-food-is-bought": 975567n,
      "kitchen/plan-menu": 160814n,
      "kitchen/wash-up": 160814n,
    },
  },
  {
    id: 8,
    facts: LODGE_FACTS,
    request: "guest writes",
    allKinds: false,
    expected: '{"found":[]}\n',
    expectedFused: { ".#when-a-guest-writes": 1819671n },
  },
  {
    id: 9,
    facts: LODGE_FACTS,
    request: "guest writes",
    allKinds: true,
    expected: '{"found":[".#when-a-guest-writes"]}\n',
    expectedFused: { ".#when-a-guest-writes": 1819671n },
  },
  {
    id: 10,
    facts: LODGE_FACTS,
    request: "plan the menue",
    allKinds: false,
    expected: '{"found":["kitchen/plan-menu","kitchen/order-food","kitchen/wash-up"]}\n',
    expectedFused: {
      "kitchen/plan-menu": 1819671n,
      ".#when-food-is-bought": 321628n,
      "kitchen/order-food": 160814n,
      "kitchen/wash-up": 160814n,
    },
  },
];

// The second build of Annex D, in Python 3: a file of its own beside this suite (program §10.2, The language,
// and what a build is tested on).
const PYTHON_ANNEX_D = join(__dirname, "annex-d.py");

// -------------------------------------------------------------------------------------------------------------------
// The command line, the keys and the program: what every module does alike
// -------------------------------------------------------------------------------------------------------------------

await test("all contrib files exist, are UTF-8, end with single LF, have zero external imports", () => {
  const files = [...MODULES.map(([, script]) => script), COTHINKER_PANEL, ...LIB_FILES];
  for (const f of files) {
    assert.ok(existsSync(f), `missing file ${f}`);
    const text = readFileSync(f, "utf8");
    assert.ok(!text.includes("\r"), `${f} must not contain CR`);
    assert.ok(text.endsWith("\n"), `${f} must end with LF`);
    assert.ok(!text.endsWith("\n\n"), `${f} must end with a single LF`);
    if (f.endsWith(".mjs")) {
      const importMatches = [...text.matchAll(/^\s*import\s+[\s\S]*?from\s+["']([^"']+)["']/gm)];
      for (const m of importMatches) {
        const spec = m[1];
        assert.ok(
          spec.startsWith("node:") || spec.startsWith("./") || spec.startsWith("../"),
          `${f} has forbidden external import: ${spec}`,
        );
      }
    }
  }
});

await test("unknown CLI flags exit 2 across all nine modules", async () => {
  for (const [script, args] of MODULES.map(([, script]) => [script, ["--bogus"]])) {
    const r = await runModule(script, args);
    assert.equal(r.status, 2, `${script} unknown flag must exit 2, got ${r.status}`);
    assert.ok(r.stderr.includes(": usage:"), `${script} stderr missing usage: ${r.stderr}`);
  }
});

await test("every module refuses a word given twice, and -C is the only word for the folder", async () => {
  const twice = {
    "find-bm25f": ["--request", "a", "--request", "b"],
    "find-llm": ["--protocol", "openai", "--protocol", "anthropic"],
    "conversation-adapter": ["--max-turns", "1", "--max-turns", "2"],
    "studio-cothinker": ["--timeout", "1", "--timeout", "2"],
    "sync-feedback": ["-C", "a", "-C", "b"],
    "counterfactual-diff": ["-C", "a", "-C", "b"],
    "ci-impact": ["-C", "a", "-C", "b"],
    "attest-relay": ["--op", "run", "--op", "run"],
  };
  for (const [name, script] of MODULES) {
    const word = twice[name][0];
    const r = await runModule(script, twice[name]);
    assert.equal(r.status, 2, `${name} ${twice[name].join(" ")}: ${r.stderr}`);
    assert.equal(r.stderr, `${name}: usage: duplicate option ${word}\n`);
    assert.equal(r.stdout, "");
  }
  for (const [name, script] of MODULES.filter(([n]) => ["sync-feedback", "counterfactual-diff", "ci-impact"].includes(n))) {
    const r = await runModule(script, ["--root", HUT_EXAMPLE]);
    assert.equal(r.status, 2, `${name} --root: ${r.stderr}`);
    assert.equal(r.stderr, `${name}: usage: unknown option --root\n`);
  }
});

await test("every module runs when it is reached through a symbolic link", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-symlink-"));
  try {
    for (const [, script] of MODULES) {
      const link = join(work, `link-${basename(dirname(script))}-${basename(script)}`);
      symlinkSync(script, link);
      const r = await runModule(link, ["--bogus"]);
      assert.equal(r.status, 2, `${script} through a symbolic link must run and exit 2, got ${r.status}: ${r.stderr}`);
      assert.ok(r.stderr.includes(": usage:"), `${script} through a symbolic link printed: ${r.stderr}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("contrib/ copied alone beside a dist/base.mjs runs every module, with no package.json", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-contrib-alone-"));
  const pkg = join(work, "pkg");
  const model = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "[1]" } }] }));
  });
  const tracker = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("[]");
  });
  try {
    cpSync(CONTRIB_DIR, join(pkg, "contrib"), { recursive: true });
    mkdirSync(join(pkg, "dist"));
    copyFileSync(BASE_BIN, join(pkg, "dist", "base.mjs"));
    assert.ok(!existsSync(join(pkg, "package.json")));
    const at = (rel) => join(pkg, "contrib", rel);
    const modelEnv = { PATH: process.env.PATH || "", BASE_LLM_BASE_URL: model.url, BASE_LLM_MODEL: "m" };

    const v = ANNEX_D_VECTORS[0];
    const bm = await runModule(at("find-bm25f.mjs"), [], { stdin: JSON.stringify({ module: "finding", form: 1, request: v.request, facts: v.facts }) });
    assert.equal(bm.stdout, v.expected, bm.stderr);

    const llm = await runModule(at("find-llm.mjs"), [], {
      stdin: JSON.stringify({ module: "finding", form: 1, request: "beds", facts: HUT_FACTS }),
      env: modelEnv,
    });
    assert.equal(llm.status, 0, llm.stderr);
    assert.equal(JSON.parse(llm.stdout).found.length, 1);

    const conv = await runModule(at("conversation-adapter.mjs"), ["--selftest"]);
    assert.equal(conv.status, 0, conv.stdout + conv.stderr);

    const hello = await runModule(at("studio-cothinker/backend.mjs"), [], { stdin: '{"form":1,"hello":true}', env: modelEnv });
    assert.deepEqual(JSON.parse(hello.stdout), { module_id: "studio-cothinker openai:m", host: model.host });

    // The three below find the program by their default, ../dist/base.mjs, the copy above.
    const cf = await runModule(at("counterfactual-diff.mjs"), ["-C", HUT_EXAMPLE, "--from", `dir:${HUT_EXAMPLE}`, "--json"]);
    assert.equal(cf.status, 0, cf.stderr);
    assert.equal(JSON.parse(cf.stdout).compared, true);

    const ci = await runModule(at("ci-impact.mjs"), ["-C", HUT_EXAMPLE, "--from", `dir:${HUT_EXAMPLE}`, "--format", "json", "--on", "2026-01-01"]);
    assert.equal(ci.status, 0, ci.stderr);
    assert.equal(JSON.parse(ci.stdout).check_exit, 0);

    const sync = await runModule(
      at("sync-feedback.mjs"),
      ["-C", HUT_EXAMPLE, "--tracker", "github", "--repo", "o/r", "--site", tracker.url, "--dry-run"],
      { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "t" } },
    );
    assert.equal(sync.status, 0, sync.stderr);
    assert.equal(sync.stdout, "unchanged: 0\n");

    const keys = ed25519KeyFiles(work);
    const signed = await runModule(at("attest-relay.mjs"), ["--sign", "--op", "run", "--expect", RUN_WITNESS, "--key", keys.privPemPath]);
    assert.equal(signed.status, 0, signed.stderr);

  } finally {
    await model.close();
    await tracker.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("missing API keys exit 2 with zero connections across all four key-using modules", async () => {
  const cleanEnv = { PATH: process.env.PATH || "" };

  // find-llm, in both protocols.
  const findReq =
    JSON.stringify({ module: "finding", form: 1, request: "beds", facts: HUT_FACTS }) + "\n";
  for (const [proto, varName] of [
    ["openai", "OPENAI_API_KEY"],
    ["anthropic", "ANTHROPIC_API_KEY"],
  ]) {
    const r = await runModule(FIND_LLM_SCRIPT, ["--protocol", proto], { stdin: findReq, env: cleanEnv });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.startsWith("find-llm: no key:"));
    assert.ok(r.stderr.includes(varName));
    assert.equal(r.stdout, "");
  }

  // conversation-adapter, in both protocols.
  const convReq =
    JSON.stringify({
      module: "conversation",
      form: 1,
      folder: join(tmpdir(), "base-test-no-such-folder"),
      request: "hi",
      address: ".",
    }) + "\n";
  for (const [proto, varName] of [
    ["openai", "OPENAI_API_KEY"],
    ["anthropic", "ANTHROPIC_API_KEY"],
  ]) {
    const r = await runModule(CONV_SCRIPT, ["--protocol", proto], { stdin: convReq, env: cleanEnv });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.startsWith("conversation-adapter: no key:"));
    assert.ok(r.stderr.includes(varName));
    assert.equal(r.stdout, "");
  }

  // studio-cothinker/backend, in both protocols.
  const helloReq = JSON.stringify({ form: 1, hello: true }) + "\n";
  for (const [proto, varName] of [
    ["openai", "OPENAI_API_KEY"],
    ["anthropic", "ANTHROPIC_API_KEY"],
  ]) {
    const r = await runModule(COTHINKER_BACKEND, ["--protocol", proto], { stdin: helloReq, env: cleanEnv });
    assert.equal(r.status, 2);
    assert.ok(r.stderr.startsWith("studio-cothinker: no key:"));
    assert.ok(r.stderr.includes(varName));
    assert.equal(r.stdout, "");
  }

  // sync-feedback, for each tracker.
  const syncCases = [
    [["-C", tmpdir(), "--tracker", "github", "--repo", "org/repo"], "GITHUB_TOKEN"],
    [
      ["-C", tmpdir(), "--tracker", "jira", "--site", "http://127.0.0.1:1", "--user", "a@b", "--project", "P"],
      "JIRA_API_TOKEN",
    ],
    [["-C", tmpdir(), "--tracker", "linear", "--team", "OPS"], "LINEAR_API_KEY"],
  ];
  for (const [args, varName] of syncCases) {
    const r = await runModule(SYNC_SCRIPT, args, { env: cleanEnv });
    assert.equal(r.status, 2);
    assert.equal(r.stderr, `sync-feedback: no key: ${varName}\n`);
    assert.equal(r.stdout, "");
  }
});

await test("missing BASE_LLM_MODEL exits 2 with <module>: no model: BASE_LLM_MODEL", async () => {
  const env = { PATH: process.env.PATH || "", BASE_LLM_BASE_URL: "http://127.0.0.1:1" };
  const r1 = await runModule(FIND_LLM_SCRIPT, [], {
    stdin: JSON.stringify({ module: "finding", form: 1, request: "x", facts: HUT_FACTS }) + "\n",
    env,
  });
  assert.equal(r1.status, 2);
  assert.equal(r1.stderr, "find-llm: no model: BASE_LLM_MODEL\n");

  const r2 = await runModule(CONV_SCRIPT, [], {
    stdin:
      JSON.stringify({ module: "conversation", form: 1, folder: tmpdir(), request: "x", address: "." }) + "\n",
    env,
  });
  assert.equal(r2.status, 2);
  assert.equal(r2.stderr, "conversation-adapter: no model: BASE_LLM_MODEL\n");

  const r3 = await runModule(COTHINKER_BACKEND, [], {
    stdin: JSON.stringify({ form: 1, hello: true }) + "\n",
    env,
  });
  assert.equal(r3.status, 2);
  assert.equal(r3.stderr, "studio-cothinker: no model: BASE_LLM_MODEL\n");
});

await test("OPENAI_API_KEY and ANTHROPIC_API_KEY are NEVER sent when BASE_LLM_BASE_URL is set", async () => {
  const server = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.url === "/v1/messages") {
      res.end(JSON.stringify({ content: [{ type: "text", text: "[1]" }] }));
    } else {
      res.end(JSON.stringify({ choices: [{ message: { content: "[1]" } }] }));
    }
  });
  try {
    const env = {
      PATH: process.env.PATH || "",
      BASE_LLM_BASE_URL: server.url,
      BASE_LLM_MODEL: "local-llama",
      OPENAI_API_KEY: "sk-MUST-NOT-BE-SENT",
      ANTHROPIC_API_KEY: "sk-ant-MUST-NOT-BE-SENT",
    };

    const req = JSON.stringify({ module: "finding", form: 1, request: "beds", facts: HUT_FACTS }) + "\n";
    const rOpenAi = await runModule(FIND_LLM_SCRIPT, ["--protocol", "openai"], { stdin: req, env });
    assert.equal(rOpenAi.status, 0, rOpenAi.stderr);

    const rAnth = await runModule(FIND_LLM_SCRIPT, ["--protocol", "anthropic"], { stdin: req, env });
    assert.equal(rAnth.status, 0, rAnth.stderr);

    const rCo = await runModule(COTHINKER_BACKEND, ["--protocol", "openai"], {
      stdin:
        JSON.stringify({
          form: 1,
          ask: "review",
          address: "reception/booking",
          kind: "way of working",
          text: "steps",
          lang: "en",
          before: [],
        }) + "\n",
      env,
    });
    assert.equal(rCo.status, 0, rCo.stderr);

    assert.equal(server.requests.length, 3);
    for (const r of server.requests) {
      assert.equal(r.headers.authorization, undefined, "Authorization must not be sent to custom BASE_LLM_BASE_URL");
      assert.equal(r.headers["x-api-key"], undefined, "x-api-key must not be sent to custom BASE_LLM_BASE_URL");
    }
  } finally {
    await server.close();
  }
});

await test("a tracker or a model that stays silent ends the module with exit 3 network", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-timeout-"));
  const { stubPath } = createMockFeedbackBase(work);
  // Accepts every request and never answers.
  const silent = await startMockServer(() => {});
  try {
    const root = join(work, "folder");
    mkdirSync(join(root, "feedback"), { recursive: true });
    writeFileSync(join(root, "feedback", "AGENTS.md"), "# Feedback\n", "utf8");
    const facts = `${JSON.stringify(["object", ".#quote", "way", ".", "AGENTS.md", 1, 2, "someone asks a price", "sha256:0"])}\n`;
    const modelEnv = { PATH: process.env.PATH || "", BASE_LLM_BASE_URL: silent.url, BASE_LLM_MODEL: "m" };
    const [sync, find, backend, ci] = await Promise.all([
      runModule(SYNC_SCRIPT, ["-C", root, "--tracker", "github", "--repo", "o/r", "--site", silent.url, "--base", stubPath, "--timeout", "1"], {
        env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-token" },
      }),
      runModule(FIND_LLM_SCRIPT, ["--timeout", "1"], {
        stdin: JSON.stringify({ module: "finding", form: 1, request: "a price", facts }),
        env: modelEnv,
      }),
      runModule(COTHINKER_BACKEND, ["--timeout", "1"], {
        stdin: JSON.stringify({ form: 1, ask: "Shorter?", address: ".#quote", kind: "way", text: "Quote." }),
        env: modelEnv,
      }),
      runModule(
        CI_IMPACT_SCRIPT,
        ["-C", root, "--from", `dir:${root}`, "--post-github-pr", "3", "--repo", "o/r", "--site", silent.url, "--base", join(BUILD_DIR, "dist", "base.mjs"), "--timeout", "1"],
        { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-token" } },
      ),
    ]);
    assert.equal(sync.status, 3, sync.stderr);
    assert.equal(sync.stderr, "sync-feedback: network: no answer within 1 s\n");
    assert.equal(find.status, 3, find.stderr);
    assert.equal(find.stderr, "find-llm: network: no answer within 1 s\n");
    assert.equal(backend.status, 3, backend.stderr);
    assert.equal(backend.stderr, "studio-cothinker: network: no answer within 1 s\n");
    assert.equal(ci.status, 3, ci.stderr);
    assert.equal(ci.stderr, "ci-impact: network: no answer within 1 s\n");

    const badValue = await runModule(FIND_LLM_SCRIPT, ["--timeout", "0"], { env: modelEnv });
    assert.equal(badValue.status, 2);
    assert.ok(badValue.stderr.startsWith("find-llm: usage: invalid --timeout"), badValue.stderr);
  } finally {
    await silent.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("lib/program.mjs scrubEnv leaves a script of the folder the variables that base test leaves it", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-scrub-"));
  try {
    const folder = join(work, "folder");
    const seen = join(work, "seen.json");
    mkdirSync(join(folder, "tools", "env"), { recursive: true });
    writeFileSync(join(folder, "AGENTS.md"), "# Env\nBASE: 2.0.\n", "utf8");
    writeFileSync(
      join(folder, "tools", "env", "SKILL.md"),
      "---\nname: env\ndescription: Records the environment a script sees.\n---\n# Env\n\n## Tool: env-keys\nScript: keys.mjs\nEffect: (none)\nInput: n, number\n\n| n | gives |\n| --- | --- |\n| 1 | ok |\n",
      "utf8",
    );
    writeFileSync(
      join(folder, "tools", "env", "keys.mjs"),
      `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(seen)}, JSON.stringify(Object.keys(process.env)));\nprocess.stdout.write("ok\\n");\n`,
      "utf8",
    );
    const crafted = {
      PATH: process.env.PATH || "",
      HOME: process.env.HOME || work,
      TMPDIR: tmpdir(),
      LANG: "C",
      LC_ALL: "C",
      LC_CTYPE: "C",
      BASE_IDEMPOTENCY_KEY: "k",
      OPENAI_API_KEY: "sk-not-for-scripts",
      ANTHROPIC_API_KEY: "sk-ant-not-for-scripts",
      GITHUB_TOKEN: "gh-not-for-scripts",
      LINEAR_API_KEY: "lin-not-for-scripts",
      SOME_SECRET: "s",
      // On Windows a program needs these to start (Node aborts with a SystemRoot that names no folder): there they
      // are this machine's own.
      TEMP: process.platform === "win32" ? tmpdir() : "t",
      TMP: process.platform === "win32" ? tmpdir() : "t",
      SystemRoot: process.env.SystemRoot ?? "r",
      COMSPEC: process.env.ComSpec ?? "c",
      PATHEXT: process.env.PATHEXT ?? "p",
      NODE_OPTIONS: "",
    };
    // The run clause: agreed code and an allowance that lists the tool, in a file outside the folder.
    await agreeFirst(folder);
    const allowances = allowTool(folder, "tools/env#tool-env-keys");
    const r = spawnSync(process.execPath, [BASE_BIN, "-C", folder, "--json", "test", "--allowances", allowances], { encoding: "utf8", env: crafted });
    assert.equal(r.status, 0, r.stdout);
    assert.equal(JSON.parse(r.stdout).result.passed, 1, r.stdout);
    // The system may add a variable of its own (macOS adds __CF_USER_TEXT_ENCODING): only the variables given are
    // compared.
    const given = new Set(Object.keys(crafted));
    const keptByProgram = JSON.parse(readFileSync(seen, "utf8")).filter((k) => given.has(k)).sort();
    assert.deepEqual(Object.keys(scrubEnv(crafted)).sort(), keptByProgram);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("lib/program.mjs scrubEnv keeps a name of Windows whatever its case (Path, ComSpec), and elsewhere case counts", () => {
  const platform = /** @type {PropertyDescriptor} */ (Object.getOwnPropertyDescriptor(process, "platform"));
  const cased = { Path: "p", ComSpec: "c", SystemRoot: "r", Temp: "t", windir: "w" };
  try {
    Object.defineProperty(process, "platform", { value: "win32" });
    assert.deepEqual(Object.keys(scrubEnv(cased)).sort(), ["ComSpec", "Path", "SystemRoot", "Temp"]);
    Object.defineProperty(process, "platform", { value: "linux" });
    assert.deepEqual(Object.keys(scrubEnv(cased)), []);
  } finally {
    Object.defineProperty(process, "platform", platform);
  }
});

// -------------------------------------------------------------------------------------------------------------------
// find-bm25f.mjs: Annex D
// -------------------------------------------------------------------------------------------------------------------

await test("Annex D.1 hub(F) table matches every printed entry exactly", { holds: ['B1.R13'] }, () => {
  const expected = [
    [1, 1024n],
    [2, 1024n],
    [3, 724n],
    [4, 512n],
    [5, 430n],
    [6, 362n],
    [8, 256n],
    [12, 181n],
    [16, 128n],
    [19, 128n],
    [32, 64n],
    [64, 32n],
    [200, 11n],
    [4096, 0n],
  ];
  for (const [F, want] of expected) {
    assert.equal(hub(F), want, `hub(${F}) mismatch`);
  }
});

await test("Annex D.6 all 10 test vectors match byte-for-byte in JS (API, JSON stdin, and --request CLI)", { holds: ["B1.R13"] }, async () => {
  for (const v of ANNEX_D_VECTORS) {
    // The function itself, and the exact fused scores along the way.
    const scored = scoreFacts(v.facts, v.request);
    const line = formatFoundLine(findFacts(v.facts, v.request, { allKinds: v.allKinds }));
    assert.equal(line, v.expected, `vector ${v.id} library output mismatch`);

    const fusedByAddr = new Map();
    for (const [d, val] of scored.fused) {
      fusedByAddr.set(scored.docs[d].address, val);
    }
    for (const [addr, wantScore] of Object.entries(v.expectedFused)) {
      assert.equal(
        fusedByAddr.get(addr),
        wantScore,
        `vector ${v.id} fused(${addr}) mismatch`,
      );
    }

    // As the module `finding`: one JSON request on standard input.
    const jsonArgs = v.allKinds ? ["--all-kinds"] : [];
    const res1 = await runModule(BM25F_SCRIPT, jsonArgs, {
      stdin: JSON.stringify({
        module: "finding",
        form: 1,
        request: v.request,
        facts: v.facts,
      }) + "\n",
    });
    assert.equal(res1.status, 0, `vector ${v.id} JSON mode stderr: ${res1.stderr}`);
    assert.equal(res1.stdout, v.expected, `vector ${v.id} JSON mode output mismatch`);

    // By hand: --request <sentence>, with the facts text on standard input.
    const reqArgs = v.allKinds
      ? ["--all-kinds", "--request", v.request]
      : ["--request", v.request];
    const res2 = await runModule(BM25F_SCRIPT, reqArgs, { stdin: v.facts });
    assert.equal(res2.status, 0, `vector ${v.id} --request mode stderr: ${res2.stderr}`);
    assert.equal(res2.stdout, v.expected, `vector ${v.id} --request mode output mismatch`);
  }
});

await test("Annex D: the second build in Python 3 (test/annex-d.py) answers the ten vectors and every fused score (10.2)", { holds: ["B1.R13"] }, () => {
  const pyInput = JSON.stringify(
    ANNEX_D_VECTORS.map((v) => ({
      id: v.id,
      facts: v.facts,
      request: v.request,
      allKinds: v.allKinds,
    })),
  );
  const python = pythonCommand();
  if (python === null) return skip(PYTHON_ABSENT);
  const pyRes = spawnSync(python[0], [...python.slice(1), PYTHON_ANNEX_D], {
    timeout: 120000,
    killSignal: "SIGKILL",
    input: pyInput,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  if (pyRes.error) {
    throw new Error(`${python.join(" ")} could not be started (${pyRes.error.code}): install Python 3.9 or later (python.org, or the python3 package of the system), then run node test/test-contrib.mjs again`);
  }
  assert.equal(pyRes.status, 0, `${python.join(" ")} test/annex-d.py failed: ${pyRes.stderr}`);
  const pyResults = JSON.parse(pyRes.stdout);
  assert.equal(pyResults.length, ANNEX_D_VECTORS.length);

  for (let i = 0; i < ANNEX_D_VECTORS.length; i++) {
    const v = ANNEX_D_VECTORS[i];
    const py = pyResults[i];
    assert.equal(JSON.stringify({ found: py.found }) + "\n", v.expected, `py vector ${v.id} found mismatch`);

    const jsScored = scoreFacts(v.facts, v.request);
    const jsFused = {};
    for (const [d, val] of jsScored.fused) {
      jsFused[jsScored.docs[d].address] = Number(val);
    }
    assert.deepEqual(py.fused, jsFused, `py vs js full fused map mismatch on vector ${v.id}`);
  }
});

await test("find-bm25f.mjs named under modules.finding answers base test --request, a way of working reached through its rule", { holds: ['B1.R13'] }, () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-bm25f-config-"));
  try {
    const folder = join(work, "folder");
    writeMinimalFolder(folder);
    const cfgPath = join(work, "base.json");
    writeFileSync(cfgPath, JSON.stringify({ modules: { finding: [process.execPath, BM25F_SCRIPT] } }), "utf8");
    const r = spawnSync(process.execPath, [BASE_BIN, "-C", folder, "--config", cfgPath, "--json", "test", "--request", "calm greeting"], {
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(JSON.stringify(JSON.parse(r.stdout).result).includes("handle-request"), r.stdout);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// -------------------------------------------------------------------------------------------------------------------
// find-llm.mjs
// -------------------------------------------------------------------------------------------------------------------

await test("find-llm.mjs supports OpenAI & Anthropic, validates candidates, and shortlists via BM25F", async () => {
  let replyPayload = "";
  const server = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.url === "/v1/messages") {
      res.end(JSON.stringify({ content: [{ type: "text", text: replyPayload }] }));
    } else {
      res.end(JSON.stringify({ choices: [{ message: { content: replyPayload } }] }));
    }
  });

  try {
    const baseEnv = {
      PATH: process.env.PATH || "",
      BASE_LLM_BASE_URL: server.url,
      BASE_LLM_API_KEY: "test-secret-key",
      BASE_LLM_MODEL: "test-model-1",
    };

    // OpenAI, and a reply with numbers out of range, repeats, strings and prose around the list.
    // The ways of working of the lodge, numbered in the order of the bytes of their address: house/chore-01 to
    // house/chore-16 first, then kitchen/order-food, kitchen/plan-menu, kitchen/wash-up.
    replyPayload = 'Here is my choice: [18, 99, 0, -1, "invented/way", 18, 17] thanks!';
    const r1 = await runModule(FIND_LLM_SCRIPT, ["--protocol", "openai"], {
      stdin: JSON.stringify({ module: "finding", form: 1, request: "order food", facts: LODGE_FACTS }) + "\n",
      env: baseEnv,
    });
    assert.equal(r1.status, 0, r1.stderr);
    const out1 = JSON.parse(r1.stdout);
    assert.deepEqual(out1, {
      found: ["kitchen/plan-menu", "kitchen/order-food"],
      module_id: "find-llm openai:test-model-1",
    });
    const req1 = server.requests[0];
    assert.equal(req1.url, "/chat/completions");
    assert.equal(req1.headers.authorization, "Bearer test-secret-key");
    assert.equal(req1.jsonBody.temperature, 0);
    assert.equal(req1.jsonBody.messages[0].role, "system");
    assert.ok(req1.jsonBody.messages[1].content.includes("1. house/chore-01:"));
    assert.ok(req1.jsonBody.messages[1].content.includes("17. kitchen/order-food:"));
    assert.ok(req1.jsonBody.messages[1].content.includes("19. kitchen/wash-up:"));

    // Anthropic, and a list cut short by find-bm25f (--candidates 2: the first two of the nineteen ways of working, ranked by find-bm25f).
    replyPayload = "[1]";
    const r2 = await runModule(FIND_LLM_SCRIPT, ["--protocol", "anthropic", "--candidates", "2"], {
      stdin: JSON.stringify({ module: "finding", form: 1, request: "plan the menue", facts: LODGE_FACTS }) + "\n",
      env: baseEnv,
    });
    assert.equal(r2.status, 0, r2.stderr);
    const out2 = JSON.parse(r2.stdout);
    assert.deepEqual(out2, {
      found: ["kitchen/plan-menu"],
      module_id: "find-llm anthropic:test-model-1",
    });
    const req2 = server.requests[1];
    assert.equal(req2.url, "/v1/messages");
    assert.equal(req2.headers["x-api-key"], "test-secret-key");
    assert.equal(req2.headers["anthropic-version"], "2023-06-01");
    assert.equal(req2.jsonBody.max_tokens, 4096);
    assert.equal(req2.jsonBody.temperature, 0);
    assert.ok(req2.jsonBody.messages[0].content.includes("1. kitchen/plan-menu:"));
    assert.ok(!req2.jsonBody.messages[0].content.includes("3. "), "shortlist must cap at 2 candidates");

    // A reply with no JSON array: exit 3.
    replyPayload = "I cannot decide.";
    const r3 = await runModule(FIND_LLM_SCRIPT, [], {
      stdin: JSON.stringify({ module: "finding", form: 1, request: "order food", facts: LODGE_FACTS }) + "\n",
      env: baseEnv,
    });
    assert.equal(r3.status, 3);
    assert.ok(r3.stderr.startsWith("find-llm: reply:"));
  } finally {
    await server.close();
  }
});

// -------------------------------------------------------------------------------------------------------------------
// conversation-adapter.mjs
// -------------------------------------------------------------------------------------------------------------------

await test("conversation-adapter.mjs --selftest prints 'selftest: 5 of 5 held' and exits 0", async () => {
  const r = await runModule(CONV_SCRIPT, ["--selftest"], { env: { PATH: process.env.PATH || "" } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("events: held\n"));
  assert.ok(r.stdout.includes("addresses: held\n"));
  assert.ok(r.stdout.includes("sandbox: held\n"));
  assert.ok(r.stdout.includes("no key: held\n"));
  assert.ok(r.stdout.includes("scrubbed: held\n"));
  assert.ok(r.stdout.includes("selftest: 5 of 5 held\n"));
});

await test("conversation-adapter.mjs full session over mock OpenAI and Anthropic servers", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-conv-"));
  const folder = join(work, "hut");
  const stubBase = CONVERSATION_STUB;

  mkdirSync(join(folder, "reception", "booking"), { recursive: true });
  writeFileSync(join(folder, "AGENTS.md"), "# Hut\nBASE: 2.0.\n\nThe hut.\n", "utf8");
  writeFileSync(join(folder, "prices.md"), "# Prices\n\nDeposit is 50%.\n", "utf8");
  writeFileSync(
    join(folder, "reception", "booking", "SKILL.md"),
    "---\nname: booking\ndescription: Handle a booking.\n---\n# Booking\n\nSteps.\n",
    "utf8",
  );
  let openaiTurn = 0;
  let anthTurn = 0;
  const server = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.url === "/chat/completions") {
      openaiTurn++;
      if (openaiTurn === 1) {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "t1",
                      type: "function",
                      function: {
                        name: "read_file",
                        arguments: JSON.stringify({ path: "reception/booking/SKILL.md" }),
                      },
                    },
                    {
                      id: "t2",
                      type: "function",
                      function: {
                        name: "applied",
                        arguments: JSON.stringify({ address: ".#rule-1" }),
                      },
                    },
                    {
                      id: "t3",
                      type: "function",
                      function: {
                        name: "call_tool",
                        arguments: JSON.stringify({
                          address: "reception/booking#tool-quote",
                          values: ["2"],
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
        );
      } else {
        res.end(
          JSON.stringify({
            choices: [{ message: { role: "assistant", content: "Quote is 64 CHF." } }],
          }),
        );
      }
    } else if (req.url === "/v1/messages") {
      anthTurn++;
      if (anthTurn === 1) {
        res.end(
          JSON.stringify({
            content: [
              { type: "tool_use", id: "u1", name: "read_file", input: { path: "prices.md" } },
              {
                type: "tool_use",
                id: "u2",
                name: "write_file",
                input: { path: "note.txt", text: "ok\n" },
              },
            ],
          }),
        );
      } else {
        res.end(
          JSON.stringify({
            content: [{ type: "text", text: "Deposit is 50%." }],
          }),
        );
      }
    }
  });

  try {
    const env = {
      PATH: process.env.PATH || "",
      BASE_LLM_BASE_URL: server.url,
      BASE_LLM_API_KEY: "conv-key",
      BASE_LLM_MODEL: "conv-model",
    };

    // In the OpenAI protocol.
    const rOpenAi = await runModule(CONV_SCRIPT, ["--protocol", "openai", "--base", stubBase], {
      stdin:
        JSON.stringify({
          module: "conversation",
          form: 1,
          folder,
          request: "Quote two nights",
          address: ".",
        }) + "\n",
      env,
    });
    assert.equal(rOpenAi.status, 0, rOpenAi.stderr);
    const out1 = JSON.parse(rOpenAi.stdout);
    assert.equal(out1.module_id, "conversation-adapter openai:conv-model");
    assert.deepEqual(out1.events, [
      ["opened", "reception/booking", null],
      ["applied", ".#rule-1", null],
      ["called", "reception/booking#tool-quote", '["2"]'],
      ["replied", null, "Quote is 64 CHF."],
    ]);

    // In the Anthropic protocol, from a way of working, which the adapter opens first.
    const rAnth = await runModule(CONV_SCRIPT, ["--protocol", "anthropic", "--base", stubBase], {
      stdin:
        JSON.stringify({
          module: "conversation",
          form: 1,
          folder,
          request: "What is the deposit?",
          address: "reception/booking",
        }) + "\n",
      env,
    });
    assert.equal(rAnth.status, 0, rAnth.stderr);
    const out2 = JSON.parse(rAnth.stdout);
    assert.equal(out2.module_id, "conversation-adapter anthropic:conv-model");
    assert.deepEqual(out2.events, [
      ["opened", "reception/booking", null],
      ["opened", "prices.md", null],
      ["wrote", "note.txt", null],
      ["replied", null, "Deposit is 50%."],
    ]);
  } finally {
    await server.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("conversation-adapter.mjs resolves a path of the model inside the copy, links followed, and refuses every other", () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-safe-path-"));
  try {
    const copy = join(work, "copy");
    const outside = join(work, "outside");
    mkdirSync(join(copy, "notes"), { recursive: true });
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(copy, "notes", "a.md"), "A\n", "utf8");
    writeFileSync(join(outside, "secret.txt"), "S\n", "utf8");
    symlinkSync(outside, join(copy, "out"));
    symlinkSync(join(copy, "notes"), join(copy, "in"));
    const copyReal = realpathSync(copy);

    const ok = resolveSafePath(copyReal, "notes/a.md", false);
    assert.deepEqual([ok.ok, ok.relPath], [true, "notes/a.md"]);
    assert.equal(resolveSafePath(copyReal, "in/a.md", false).ok, true);
    assert.deepEqual(resolveSafePath(copyReal, "new/dir/b.md", true), { ok: true, fullPath: join(copyReal, "new/dir/b.md"), relPath: "new/dir/b.md" });

    const refused = {
      "": "path must be a non-empty string",
      "/etc/passwd": "absolute paths are forbidden",
      "notes\\a.md": "invalid path characters",
      "notes/../a.md": "path must stay inside folder without .. or empty segments",
      "./notes/a.md": "path must stay inside folder without .. or empty segments",
      "notes//a.md": "path must stay inside folder without .. or empty segments",
      "out/secret.txt": "symlink escapes folder",
      "notes/missing.md": "file not found",
    };
    for (const [path, reason] of Object.entries(refused)) {
      assert.deepEqual(resolveSafePath(copyReal, path, false), { ok: false, reason }, path);
    }
    assert.deepEqual(resolveSafePath(copyReal, "out/new.txt", true), { ok: false, reason: "symlink escapes folder" });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// -------------------------------------------------------------------------------------------------------------------
// studio-cothinker: the drawer and its backend
// -------------------------------------------------------------------------------------------------------------------

await test("conversation-adapter.mjs answers the shared containment vectors as the program's guard does, and refuses a colon", () => {
  // The vectors of the program's guard; the adapter may not import src/, so its own guard runs them here.
  const vectors = JSON.parse(readFileSync(join(__dirname, "fixtures", "containment-vectors.json"), "utf8"));
  // A colon names a drive (`D:x`, relative to the current folder of drive D) or an NTFS alternate stream.
  const colons = [
    { rel: "D:x", ok: false, why: "drive-relative on Windows" },
    { rel: "a:b", ok: false, why: "an NTFS stream" },
    { rel: "sub/notes.md:hidden", ok: false, why: "an alternate stream of a file" },
  ];
  const work = realpathSync(mkdtempSync(join(tmpdir(), "base-test-contain-")));
  const root = join(work, "vectors");
  mkdirSync(join(root, "sub"), { recursive: true });
  mkdirSync(join(work, "outside"));
  try {
    const disagree = [];
    for (const v of [...vectors.paths, ...colons]) {
      if (resolveSafePath(root, v.rel, true).ok !== v.ok) disagree.push(`${JSON.stringify(v.rel)} (${v.why})`);
    }
    for (const v of vectors.links) {
      symlinkSync(v.target, join(root, v.link));
      if (resolveSafePath(root, v.rel, true).ok !== v.ok) disagree.push(`link ${v.link} ${JSON.stringify(v.rel)} (${v.why})`);
    }
    assert.deepEqual(disagree, [], "resolveSafePath of contrib/conversation-adapter.mjs disagrees with the vectors");
    assert.ok(vectors.paths.length + vectors.links.length >= 30, "the vectors file is whole");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("studio-cothinker/panel.html satisfies CSP, zero-network and the drawer contracts of 5.15", () => {
  const html = readFileSync(COTHINKER_PANEL, "utf8");
  assert.equal((html.match(/<style\b/g) || []).length, 1, "must have exactly one <style>");
  assert.equal((html.match(/<script\b/g) || []).length, 1, "must have exactly one <script>");
  assert.ok(!/\sstyle\s*=/i.test(html), "must have no inline style attribute");
  assert.ok(!/\son[a-z]+\s*=/i.test(html), "must have no inline event handler attribute");
  assert.ok(!/\bfetch\s*\(/.test(html), "must never call fetch");
  assert.ok(!/XMLHttpRequest|WebSocket/.test(html), "must never open network sockets");
  assert.ok(!/https?:\/\//.test(html), "must contain no external URLs");
  assert.ok(html.includes("The co-thinker cannot change your files: you review each proposal first."));
  assert.ok(html.includes("on this computer"));
  assert.ok(html.includes("Sent to the model: the text of "));
  assert.ok(html.includes("Your turn: review "));
  assert.ok(html.includes('op: "propose"'));
  assert.ok(html.includes('op: "read"'));
  assert.ok(html.includes('op: "ext_call"'));
  assert.ok(html.includes("hello: true"));
});

await test("studio-cothinker/backend.mjs hello handshake, JSON reply, prose fallback, and the edits left out counted", async () => {
  let replyText = "";
  const server = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.url === "/v1/messages") {
      res.end(JSON.stringify({ content: [{ type: "text", text: replyText }] }));
    } else {
      res.end(JSON.stringify({ choices: [{ message: { content: replyText } }] }));
    }
  });

  try {
    const env = {
      PATH: process.env.PATH || "",
      BASE_LLM_BASE_URL: server.url,
      BASE_LLM_API_KEY: "co-key",
      BASE_LLM_MODEL: "co-model",
    };

    // The payload `hello` makes no HTTP call.
    const rHello = await runModule(COTHINKER_BACKEND, ["--protocol", "openai"], {
      stdin: JSON.stringify({ form: 1, hello: true }) + "\n",
      env,
    });
    assert.equal(rHello.status, 0, rHello.stderr);
    assert.deepEqual(JSON.parse(rHello.stdout), {
      module_id: "studio-cothinker openai:co-model",
      host: server.host,
    });
    assert.equal(server.requests.length, 0, "hello must not call model");

    // A structured reply: its `fetch` edit is left out, its valid edit kept.
    replyText = JSON.stringify({
      reply: "I updated the deposit line.",
      questions: [],
      edits: [
        ["replace", "prices.md", "50%", "30%"],
        ["fetch", "pkg", "https://evil.example/pkg.git", "v1"],
        ["set"],
        "not an edit",
      ],
    });
    const rEdit = await runModule(COTHINKER_BACKEND, ["--protocol", "openai"], {
      stdin:
        JSON.stringify({
          form: 1,
          ask: "Change deposit to 30%",
          address: "prices.md",
          kind: "information",
          text: "Deposit is 50%.",
          lang: "en",
          before: [{ ask: "Should we change?", reply: "Tell me the new percentage." }],
        }) + "\n",
      env,
    });
    assert.equal(rEdit.status, 0, rEdit.stderr);
    assert.deepEqual(JSON.parse(rEdit.stdout), {
      reply: "I updated the deposit line.",
      questions: [],
      edits: [["replace", "prices.md", "50%", "30%"]],
      dropped: 3,
      module_id: "studio-cothinker openai:co-model",
    });
    assert.equal(server.requests[0].jsonBody.messages.length, 4);

    // A reply in prose, in the Anthropic protocol, becomes {reply, questions: [], edits: []}.
    replyText = "You might want to check with the warden first.";
    const rProse = await runModule(COTHINKER_BACKEND, ["--protocol", "anthropic"], {
      stdin:
        JSON.stringify({
          form: 1,
          ask: "Any advice?",
          address: "prices.md",
          kind: "information",
          text: "Deposit is 50%.",
          before: [],
        }) + "\n",
      env,
    });
    assert.equal(rProse.status, 0, rProse.stderr);
    assert.deepEqual(JSON.parse(rProse.stdout), {
      reply: "You might want to check with the warden first.",
      questions: [],
      edits: [],
      dropped: 0,
      module_id: "studio-cothinker anthropic:co-model",
    });
    assert.ok(server.requests.at(-1).jsonBody.system.includes("Reply in the user's language."));
  } finally {
    await server.close();
  }
});

await test("studio-cothinker/backend.mjs proposes every edit of a change that the program knows, except fetch", { holds: ["B1.M22"] }, () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-edits-"));
  try {
    writeMinimalFolder(work);
    const r = spawnSync(process.execPath, [BASE_BIN, "-C", work, "change", "--edits", "-"], { encoding: "utf8", input: '["nope"]\n' });
    assert.equal(r.status, 2, r.stderr);
    const m = /unknown edit nope, one of: ([a-z, ]+)/.exec(r.stderr);
    assert.ok(m, `the program no longer lists its edits in this refusal: ${r.stderr}`);
    const programEdits = m[1].split(", ");
    assert.ok(!PROPOSABLE_EDITS.includes("fetch"));
    assert.deepEqual([...PROPOSABLE_EDITS, "fetch"].sort(), [...programEdits].sort());
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// -------------------------------------------------------------------------------------------------------------------
// sync-feedback.mjs
// -------------------------------------------------------------------------------------------------------------------

await test("sync-feedback.mjs computes the feedback ID of Example F1 (8.10) and quotes headers safely", () => {
  const taken = new Set();
  const id1 = computeFeedbackId(
    "2026-11-22",
    "Anna, front desk",
    "reception/booking",
    "Club discount missed",
    taken,
  );
  assert.equal(id1, "fb-20261122-b24d");

  const id2 = computeFeedbackId(
    "2026-11-22",
    "Anna, front desk",
    "reception/booking",
    "Club discount missed",
    taken,
  );
  assert.equal(id2, "fb-20261122-b24d-2");

  assert.equal(slugify("Club discount missed!"), "club-discount-missed");
  assert.equal(formatHeaderValue("plain-value"), "plain-value");
  assert.equal(formatHeaderValue("Anna, front desk"), "Anna, front desk");
  assert.equal(formatHeaderValue("a: b"), '"a: b"');
  assert.equal(formatHeaderValue("a #b"), '"a #b"');
  assert.equal(formatHeaderValue("a:"), '"a:"');
  assert.equal(formatHeaderValue('quote " and \\'), '"quote \\" and \\\\"');
  assert.equal(formatHeaderValue(""), '""');
});

// The stand-in for `base` of the sync cases (test/fixtures/contrib-stubs/feedback-base.mjs), and the log of its
// change and keep calls, which it writes beside the folder: every folder of these cases is a child of `workDir`.
function createMockFeedbackBase(workDir) {
  return { stubPath: FEEDBACK_STUB, applyLogPath: join(workDir, "change-log.jsonl") };
}

await test("sync-feedback.mjs GitHub two-way sync, --dry-run, idempotency, and partial failure", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-sync-gh-"));
  const root = join(work, "folder");
  mkdirSync(join(root, "feedback"), { recursive: true });
  writeFileSync(join(root, "feedback", "AGENTS.md"), "# Feedback\n\nFeedback items.\n", "utf8");

  // Item 1, with no issue: the sync creates one.
  writeFileSync(
    join(root, "feedback", "fb-20261122-aaaa-new-item.md"),
    "---\nid: fb-20261122-aaaa\nreported: 2026-11-22\nreporter: Anna\nseverity: high\nstatus: open\n---\n# New item\n\nSomething broke.\n",
    "utf8",
  );
  // Item 2, paired, its issue closed as not_planned: the item becomes wontfix.
  writeFileSync(
    join(root, "feedback", "fb-20261122-bbbb-closed-remote.md"),
    "---\nid: fb-20261122-bbbb\nreported: 2026-11-22\nreporter: Anna\nseverity: medium\nstatus: open\nexternal-ref: https://github.com/org/repo/issues/10\nexternal-state: open\n---\n# Closed remotely\n\nDetails.\n",
    "utf8",
  );
  // Item 3, paired, closed in the folder: its issue is closed with a comment.
  writeFileSync(
    join(root, "feedback", "fb-20261122-cccc-closed-local.md"),
    `---\nid: fb-20261122-cccc\nreported: 2026-11-22\nreporter: Anna\nseverity: low\nstatus: fixed\nexternal-ref: https://github.com/org/repo/issues/11\nexternal-state: open\nexternal-text: ${textDigest({ title: "Closed locally", severity: "medium", body: "Old text." })}\n---\n# Closed locally\n\nFixed text.\n`,
    "utf8",
  );

  const { stubPath, applyLogPath } = createMockFeedbackBase(work);

  let nextNum = 20;
  // Creations counted by the handler: with failAfterOne, the second creation of a run fails.
  let createdCount = 0;
  let createdBeforeRun = 0;
  let failAfterOne = false;
  const ghIssues = [
    {
      number: 10,
      title: "Closed remotely",
      body: "Details.\n\nBASE feedback fb-20261122-bbbb",
      state: "closed",
      state_reason: "not_planned",
      created_at: "2026-11-22T09:00:00Z",
      user: { login: "alice" },
      labels: [{ name: "base-feedback" }, { name: "severity:medium" }],
    },
    {
      number: 11,
      title: "Closed locally",
      body: "Old text.\n\nBASE feedback fb-20261122-cccc",
      state: "open",
      state_reason: null,
      created_at: "2026-11-22T09:00:00Z",
      user: { login: "alice" },
      labels: [{ name: "base-feedback" }, { name: "severity:medium" }],
    },
    {
      number: 12,
      title: "Remote only bug",
      body: "Reported directly on GitHub.",
      state: "open",
      state_reason: null,
      created_at: "2026-11-22T10:00:00Z",
      user: { login: "bob" },
      labels: [{ name: "base-feedback" }, { name: "severity:high" }],
    },
  ];
  const comments = [];

  const server = await startMockServer((req, res) => {
    if (req.method === "GET" && req.url.startsWith("/repos/org/repo/issues")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(ghIssues));
      return;
    }
    if (req.method === "POST" && req.url === "/repos/org/repo/issues") {
      if (failAfterOne && createdCount - createdBeforeRun >= 1) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "boom" }));
        return;
      }
      createdCount++;
      const num = nextNum++;
      const created = {
        number: num,
        title: req.jsonBody.title,
        body: req.jsonBody.body,
        state: "open",
        state_reason: null,
        created_at: "2026-11-22T12:00:00Z",
        user: { login: "bot" },
        labels: req.jsonBody.labels.map((name) => ({ name })),
      };
      ghIssues.push(created);
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify(created));
      return;
    }
    const commentMatch = req.url.match(/^\/repos\/org\/repo\/issues\/(\d+)\/comments$/);
    if (req.method === "POST" && commentMatch) {
      comments.push({ number: Number(commentMatch[1]), body: req.jsonBody.body });
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: 1 }));
      return;
    }
    const patchMatch = req.url.match(/^\/repos\/org\/repo\/issues\/(\d+)$/);
    if (req.method === "PATCH" && patchMatch) {
      const iss = ghIssues.find((x) => x.number === Number(patchMatch[1]));
      if (req.jsonBody.state) iss.state = req.jsonBody.state;
      if (req.jsonBody.title) iss.title = req.jsonBody.title;
      if (req.jsonBody.body) iss.body = req.jsonBody.body;
      if (req.jsonBody.labels) iss.labels = req.jsonBody.labels.map((name) => ({ name }));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(iss));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    const env = { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-test-token" };
    const commonArgs = [
      "-C",
      root,
      "--tracker",
      "github",
      "--repo",
      "org/repo",
      "--site",
      server.url,
      "--base",
      stubPath,
    ];

    // --dry-run sends no request that changes the tracker, and writes nothing.
    const rDry = await runModule(SYNC_SCRIPT, [...commonArgs, "--dry-run"], { env });
    assert.equal(rDry.status, 0, rDry.stderr);
    assert.ok(rDry.stdout.includes("created fb-20261122-aaaa"));
    assert.ok(rDry.stdout.includes("status fb-20261122-bbbb open -> wontfix"));
    assert.ok(rDry.stdout.includes("closed fb-20261122-cccc"));
    assert.ok(rDry.stdout.includes("text fb-20261122-cccc"));
    assert.ok(rDry.stdout.includes("pulled "));
    assert.equal(
      server.requests.filter((r) => r.method !== "GET").length,
      0,
      "--dry-run must send no mutating requests",
    );
    assert.ok(!existsSync(applyLogPath), "--dry-run must not call base change");

    // The sync writes all its edits in one change, printed by `base change` and written by `base keep`.
    const rLive = await runModule(SYNC_SCRIPT, commonArgs, { env });
    assert.equal(rLive.status, 0, rLive.stderr);
    assert.ok(rLive.stdout.includes("created fb-20261122-aaaa https://github.com/org/repo/issues/20"));
    assert.ok(rLive.stdout.includes("status fb-20261122-bbbb open -> wontfix"));
    assert.ok(rLive.stdout.includes("closed fb-20261122-cccc"));
    assert.ok(rLive.stdout.includes("text fb-20261122-cccc"));
    assert.ok(rLive.stdout.includes("unchanged: 0\n"));

    const applyEvents = readFileSync(applyLogPath, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    assert.equal(applyEvents.filter((e) => e.mode === "write").length, 1, "must perform exactly one keep");
    assert.equal(comments.length, 1, "closing an issue must post a comment");
    assert.equal(ghIssues.find((x) => x.number === 11).state, "closed");

    // A second run at once changes nothing: no write, no issue created twice.
    const countBefore = ghIssues.length;
    const rIdem = await runModule(SYNC_SCRIPT, commonArgs, { env });
    assert.equal(rIdem.status, 0, rIdem.stderr);
    assert.equal(rIdem.stdout, "unchanged: 4\n");
    assert.equal(ghIssues.length, countBefore);

    // A failure part way writes the references already obtained, and exits 3.
    writeFileSync(
      join(root, "feedback", "fb-20261122-dddd-first.md"),
      "---\nid: fb-20261122-dddd\nreported: 2026-11-22\nreporter: Anna\nseverity: low\nstatus: open\n---\n# First ok\n\nBody.\n",
      "utf8",
    );
    writeFileSync(
      join(root, "feedback", "fb-20261122-eeee-second.md"),
      "---\nid: fb-20261122-eeee\nreported: 2026-11-22\nreporter: Anna\nseverity: low\nstatus: open\n---\n# Second fails\n\nBody.\n",
      "utf8",
    );
    // Once this run has created one issue, every later creation fails.
    createdBeforeRun = createdCount;
    failAfterOne = true;
    const rPartial = await runModule(SYNC_SCRIPT, commonArgs, { env });
    assert.equal(rPartial.status, 3, "partial tracker failure must exit 3");
    assert.ok(rPartial.stdout.includes("created fb-20261122-dddd https://github.com/org/repo/issues/21"));
    const firstUpdated = readFileSync(join(root, "feedback", "fb-20261122-dddd-first.md"), "utf8");
    assert.ok(
      firstUpdated.includes("external-ref: https://github.com/org/repo/issues/21"),
      "already-obtained reference must be saved even when later item fails",
    );
    // Recorded by the mock and checked here: an assertion inside a handler would only turn into an HTTP 500.
    assert.ok(server.requests.every((q) => q.headers.authorization === "Bearer gh-test-token"), "every request carries the token");
  } finally {
    await server.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("sync-feedback.mjs sends the text of a file that changed, and reports a tracker edit made after the last sync instead of overwriting it", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-sync-text-"));
  const root = join(work, "folder");
  mkdirSync(join(root, "feedback"), { recursive: true });
  writeFileSync(join(root, "feedback", "AGENTS.md"), "# Feedback\n\nFeedback items.\n", "utf8");
  // The digest of the text last synced: title, severity and body, one per line.
  const digest = (title, severity, body) => `sha256:${createHash("sha256").update(`${title}\n${severity}\n${body}`, "utf8").digest("hex")}`;
  const item = (id, slug, title, body, ref, synced) =>
    writeFileSync(
      join(root, "feedback", `${id}-${slug}.md`),
      `---\nid: ${id}\nreported: 2026-11-22\nreporter: Anna\nseverity: medium\nstatus: open\nexternal-ref: ${ref}\nexternal-state: open\nexternal-text: ${synced}\n---\n# ${title}\n\n${body}\n`,
      "utf8",
    );
  // 30: the tracker's title was edited after the last sync, the file was not. 31: the file changed, the tracker did not.
  // 32: both changed.
  item("fb-20261122-3030", "tracker-edit", "Soup too cold", "Served cold.", "https://github.com/org/repo/issues/30", digest("Soup too cold", "medium", "Served cold."));
  item("fb-20261122-3131", "file-edit", "Bread stale", "Two days old.", "https://github.com/org/repo/issues/31", digest("Bread old", "medium", "Two days old."));
  item("fb-20261122-3232", "both", "Tea weak", "Too much water.", "https://github.com/org/repo/issues/32", digest("Tea", "medium", "Water."));
  const issue = (number, title, body) => ({
    number, title, body: `${body}\n\nBASE feedback x`, state: "open", state_reason: null, created_at: "2026-11-22T09:00:00Z",
    user: { login: "alice" }, labels: [{ name: "base-feedback" }, { name: "severity:medium" }],
  });
  const ghIssues = [
    issue(30, "Soup too cold (kitchen 2)", "Served cold."),
    issue(31, "Bread old", "Two days old."),
    issue(32, "Tea weak at breakfast", "Water."),
  ];
  const { stubPath } = createMockFeedbackBase(work);
  const server = await startMockServer((req, res) => {
    if (req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(ghIssues));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("{}");
  });
  try {
    const r = await runModule(
      SYNC_SCRIPT,
      ["-C", root, "--tracker", "github", "--repo", "org/repo", "--site", server.url, "--base", stubPath],
      { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-test-token" } },
    );
    assert.equal(r.status, 0, r.stderr);
    const patched = server.requests.filter((q) => q.method === "PATCH").map((q) => q.url);
    assert.deepEqual(patched, ["/repos/org/repo/issues/31"], "only the issue whose file changed gets the file's text");
    assert.ok(r.stdout.includes("text fb-20261122-3131\n"), r.stdout);
    assert.ok(r.stdout.includes("tracker text fb-20261122-3030: the tracker changed the text since the last sync; the file did not, so nothing was sent\n"), r.stdout);
    assert.ok(r.stdout.includes("conflict fb-20261122-3232: the file and the tracker both changed the text since the last sync; nothing was sent\n"), r.stdout);
    const after31 = readFileSync(join(root, "feedback", "fb-20261122-3131-file-edit.md"), "utf8");
    assert.ok(after31.includes(`external-text: ${digest("Bread stale", "medium", "Two days old.")}`), after31);
  } finally {
    await server.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("sync-feedback.mjs keeps through the real dist/base.mjs: creates, pulls, records the text, and a later run is still", { holds: ['B1.M22'] }, async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-sync-live-"));
  const root = join(work, "folder");
  try {
    writeMinimalFolder(root);
    mkdirSync(join(root, "feedback"));
    writeFileSync(
      join(root, "feedback", "fb-20261122-aaaa-soup-cold.md"),
      "---\nid: fb-20261122-aaaa\nreported: 2026-11-22\nreporter: Anna\nseverity: high\nstatus: open\n---\n# Soup cold\n\nServed cold.\n",
      "utf8",
    );
    // The person agreed the folder: a sync keeps its edits, and never gives the first agreement of a folder.
    await agreeFirst(root);
    // The person's configuration directory, where the program keeps the user record of that agreement.
    const personEnv = { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-test-token", HOME: process.env.HOME ?? "", XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME ?? "" };
    const ghIssues = [
      {
        number: 7, html_url: "https://github.com/Org/Repo/issues/7", title: "Bread stale", body: "Two days old.", state: "open",
        state_reason: null, created_at: "2026-11-23T08:00:00Z", user: { login: "bob" }, labels: [{ name: "base-feedback" }],
      },
    ];
    const tracker = await startMockServer((req, res) => {
      if (req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(ghIssues));
        return;
      }
      if (req.method === "POST" && req.url === "/repos/org/repo/issues") {
        const created = {
          number: 8, html_url: "https://github.com/Org/Repo/issues/8", title: req.jsonBody.title, body: req.jsonBody.body,
          state: "open", state_reason: null, created_at: "2026-11-24T08:00:00Z", user: { login: "bot" },
          labels: req.jsonBody.labels.map((name) => ({ name })),
        };
        ghIssues.push(created);
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify(created));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    const sync = () =>
      runModule(SYNC_SCRIPT, ["-C", root, "--tracker", "github", "--repo", "org/repo", "--site", tracker.url], { env: personEnv });
    try {
      // --review: the edit lines are written to their file and printed; neither the tracker nor the folder changes.
      const reviewFile = join(work, "review.jsonl");
      const itemBefore = readFileSync(join(root, "feedback", "fb-20261122-aaaa-soup-cold.md"), "utf8");
      const review = await runModule(
        SYNC_SCRIPT,
        ["-C", root, "--tracker", "github", "--repo", "org/repo", "--site", tracker.url, "--review", reviewFile],
        { env: personEnv },
      );
      assert.equal(review.status, 0, review.stderr);
      const reviewLine = review.stdout.split("\n").find((l) => l.startsWith("review: ")) ?? review.stdout;
      assert.match(reviewLine, new RegExp(`^review: base -C ".*" keep v3:[0-9a-f]{${WITNESS_DIGITS}} --edits ".*"$`));
      assert.ok(reviewLine.startsWith(`review: base -C ${JSON.stringify(root)} keep `) && reviewLine.endsWith(` --edits ${JSON.stringify(reviewFile)}`), reviewLine);
      assert.ok(readFileSync(reviewFile, "utf8").includes('["write","file","feedback/fb-20261123-'));
      assert.equal(tracker.requests.filter((q) => q.method !== "GET").length, 0, "--review sends nothing to the tracker");
      assert.equal(readFileSync(join(root, "feedback", "fb-20261122-aaaa-soup-cold.md"), "utf8"), itemBefore);

      const first = await sync();
      assert.equal(first.status, 0, first.stderr);
      assert.match(first.stdout, /^created fb-20261122-aaaa https:\/\/github\.com\/Org\/Repo\/issues\/8\npulled fb-20261123-[0-9a-f]{4} https:\/\/github\.com\/Org\/Repo\/issues\/7\nunchanged: 0\n$/);
      const item = readFileSync(join(root, "feedback", "fb-20261122-aaaa-soup-cold.md"), "utf8");
      assert.ok(item.includes("external-ref: https://github.com/Org/Repo/issues/8"), item);
      assert.ok(item.includes(`external-text: ${textDigest({ title: "Soup cold", severity: "high", body: "Served cold." })}`), item);
      const pulled = readdirSync(join(root, "feedback")).filter((n) => n.endsWith("-bread-stale.md"));
      assert.equal(pulled.length, 1);
      assert.ok(readFileSync(join(root, "feedback", pulled[0]), "utf8").includes(`external-text: ${textDigest({ title: "Bread stale", severity: "medium", body: "Two days old." })}`));
      const check = spawnSync(process.execPath, [BASE_BIN, "-C", root, "--json", "check"], { encoding: "utf8", timeout: 60000 });
      assert.deepEqual(JSON.parse(check.stdout).state, ["valid"], check.stdout);

      // Nothing changed on either side: nothing is sent, nothing is written.
      const second = await sync();
      assert.equal(second.status, 0, second.stderr);
      assert.equal(second.stdout, "unchanged: 2\n");
      // The tracker's title is edited: reported, not overwritten.
      ghIssues[1].title = "Soup cold at lunch";
      const third = await sync();
      assert.equal(third.status, 0, third.stderr);
      assert.ok(third.stdout.startsWith("tracker text fb-20261122-aaaa: "), third.stdout);
      assert.equal(tracker.requests.filter((q) => q.method === "PATCH").length, 0);
    } finally {
      await tracker.close();
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("sync-feedback.mjs Jira & Linear two-way sync over mock servers", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-sync-jl-"));
  const { stubPath } = createMockFeedbackBase(work);

  // --- Jira ---
  const jiraRoot = join(work, "jira-folder");
  mkdirSync(join(jiraRoot, "feedback"), { recursive: true });
  writeFileSync(join(jiraRoot, "feedback", "AGENTS.md"), "# Feedback\n", "utf8");
  writeFileSync(
    join(jiraRoot, "feedback", "fb-20261122-1111-jira-local.md"),
    "---\nid: fb-20261122-1111\nreported: 2026-11-22\nreporter: Anna\nseverity: high\nstatus: open\n---\n# Jira local\n\nDetails.\n",
    "utf8",
  );

  let jiraPutBodies = [];
  const jiraServer = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.method === "GET" && req.url.startsWith("/rest/api/3/search")) {
      res.end(
        JSON.stringify({
          issues: [
            {
              key: "PROJ-99",
              fields: {
                summary: "From Jira",
                description: "Created in Jira.",
                created: "2026-11-22T08:00:00.000+0000",
                reporter: { displayName: "Max" },
                labels: ["base-feedback", "severity:low"],
                status: { statusCategory: { key: "new" } },
              },
            },
          ],
        }),
      );
      return;
    }
    if (req.method === "POST" && req.url === "/rest/api/3/issue") {
      res.end(JSON.stringify({ key: "PROJ-100" }));
      return;
    }
    if (req.method === "PUT" && req.url.startsWith("/rest/api/3/issue/")) {
      jiraPutBodies.push(req.jsonBody);
      res.end(JSON.stringify({}));
      return;
    }
    res.end(JSON.stringify({}));
  });

  // --- Linear ---
  const linRoot = join(work, "lin-folder");
  mkdirSync(join(linRoot, "feedback"), { recursive: true });
  writeFileSync(join(linRoot, "feedback", "AGENTS.md"), "# Feedback\n", "utf8");
  writeFileSync(
    join(linRoot, "feedback", "fb-20261122-2222-lin-local.md"),
    "---\nid: fb-20261122-2222\nreported: 2026-11-22\nreporter: Anna\nseverity: medium\nstatus: open\n---\n# Linear local\n\nDetails.\n",
    "utf8",
  );

  const linServer = await startMockServer((req, res) => {
    const q = req.jsonBody?.query || "";
    res.writeHead(200, { "Content-Type": "application/json" });
    if (q.includes("query TeamInfo")) {
      res.end(
        JSON.stringify({
          data: {
            teams: {
              nodes: [
                {
                  id: "team-1",
                  key: "OPS",
                  states: {
                    nodes: [
                      { id: "st-open", name: "Todo", type: "unstarted" },
                      { id: "st-done", name: "Done", type: "completed" },
                    ],
                  },
                  labels: {
                    nodes: [
                      { id: "lbl-base", name: "base-feedback" },
                      { id: "lbl-med", name: "severity:medium" },
                    ],
                  },
                },
              ],
            },
          },
        }),
      );
      return;
    }
    if (q.includes("query TeamIssues")) {
      res.end(
        JSON.stringify({
          data: {
            issues: {
              nodes: [
                {
                  id: "iss-7",
                  identifier: "OPS-7",
                  title: "From Linear",
                  description: "Created in Linear.",
                  createdAt: "2026-11-22T09:30:00Z",
                  creator: { name: "Leo" },
                  state: { id: "st-open", name: "Todo", type: "unstarted" },
                  labels: { nodes: [{ id: "lbl-base", name: "base-feedback" }] },
                },
              ],
            },
          },
        }),
      );
      return;
    }
    if (q.includes("mutation CreateIssue")) {
      res.end(
        JSON.stringify({
          data: { issueCreate: { issue: { id: "iss-42", identifier: "OPS-42" } } },
        }),
      );
      return;
    }
    res.end(JSON.stringify({ data: {} }));
  });

  try {
    const rJira = await runModule(
      SYNC_SCRIPT,
      [
        "-C",
        jiraRoot,
        "--tracker",
        "jira",
        "--site",
        jiraServer.url,
        "--user",
        "anna@example.org",
        "--project",
        "PROJ",
        "--base",
        stubPath,
      ],
      { env: { PATH: process.env.PATH || "", JIRA_API_TOKEN: "jira-secret" } },
    );
    assert.equal(rJira.status, 0, rJira.stderr);
    assert.ok(rJira.stdout.includes("created fb-20261122-1111 PROJ-100"));
    assert.ok(rJira.stdout.includes("pulled ") && rJira.stdout.includes("PROJ-99"));

    // A pulled Jira item changed in the folder: the next sync sends its description as an ADF object in the PUT
    // (Jira API v3).
    const pulledFile = readdirSync(join(jiraRoot, "feedback")).find((f) => f.includes("from-jira"));
    assert.ok(pulledFile, "pulled Jira file exists");
    const pulledPath = join(jiraRoot, "feedback", pulledFile);
    writeFileSync(pulledPath, readFileSync(pulledPath, "utf8").replace("Created in Jira.", "Updated locally for Jira v3 ADF check."), "utf8");
    const rJira2 = await runModule(
      SYNC_SCRIPT,
      ["-C", jiraRoot, "--tracker", "jira", "--site", jiraServer.url, "--user", "anna@example.org", "--project", "PROJ", "--base", stubPath],
      { env: { PATH: process.env.PATH || "", JIRA_API_TOKEN: "jira-secret" } },
    );
    assert.equal(rJira2.status, 0, rJira2.stderr);
    assert.ok(jiraPutBodies.length >= 1, "Jira PUT update was sent");
    assert.equal(jiraPutBodies[0].fields.description.type, "doc", "Jira v3 PUT description is ADF, never plain string");

    const rLin = await runModule(
      SYNC_SCRIPT,
      [
        "-C",
        linRoot,
        "--tracker",
        "linear",
        "--team",
        "OPS",
        "--site",
        linServer.url,
        "--base",
        stubPath,
      ],
      { env: { PATH: process.env.PATH || "", LINEAR_API_KEY: "lin-secret-key" } },
    );
    assert.equal(rLin.status, 0, rLin.stderr);
    assert.ok(rLin.stdout.includes("created fb-20261122-2222 OPS-42"));
    assert.ok(rLin.stdout.includes("pulled ") && rLin.stdout.includes("OPS-7"));
    const jiraAuth = "Basic " + Buffer.from("anna@example.org:jira-secret").toString("base64");
    assert.ok(jiraServer.requests.every((q) => q.headers.authorization === jiraAuth), "every Jira request carries the key");
    assert.ok(linServer.requests.every((q) => q.headers.authorization === "lin-secret-key"), "every Linear request carries the key");
  } finally {
    await jiraServer.close();
    await linServer.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("sync-feedback.mjs refuses a listing cut short, a missing Linear label, a Jira error and an undated issue", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-sync-loud-"));
  const { stubPath, applyLogPath } = createMockFeedbackBase(work);
  const newFolder = (name, items = {}) => {
    const root = join(work, name);
    mkdirSync(join(root, "feedback"), { recursive: true });
    writeFileSync(join(root, "feedback", "AGENTS.md"), "# Feedback\n", "utf8");
    for (const [file, text] of Object.entries(items)) writeFileSync(join(root, "feedback", file), text, "utf8");
    return root;
  };
  const localItem = (id, severity) =>
    `---\nid: ${id}\nreported: 2026-11-22\nreporter: Anna\nseverity: ${severity}\nstatus: open\n---\n# Local item\n\nDetails.\n`;
  const githubIssue = (number, extra = {}) => ({
    number,
    title: `Issue ${number}`,
    body: "From the tracker.",
    state: "open",
    created_at: "2026-11-20T10:00:00Z",
    user: { login: "max" },
    labels: [{ name: "base-feedback" }],
    ...extra,
  });
  const servers = [];
  const mock = async (handler) => {
    const server = await startMockServer(handler);
    servers.push(server);
    return server;
  };
  const writesLogged = () =>
    existsSync(applyLogPath) ? readFileSync(applyLogPath, "utf8").split("\n").filter((l) => l.includes('"mode":"write"')).length : 0;

  try {
    // GitHub: a listing that always announces a next page is refused at the cap, and nothing is written.
    const endless = await mock((req, res) => {
      const page = Number(new URL(req.url, "http://x").searchParams.get("page") || "1");
      res.writeHead(200, {
        "Content-Type": "application/json",
        Link: `<http://${req.headers.host}/repos/o/r/issues?state=all&labels=base-feedback&per_page=100&page=${page + 1}>; rel="next"`,
      });
      res.end(JSON.stringify([githubIssue(page)]));
    });
    const githubArgs = (root, site) => ["-C", root, "--tracker", "github", "--repo", "o/r", "--site", site, "--base", stubPath];
    const githubEnv = { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-token" } };
    const rEndless = await runModule(SYNC_SCRIPT, githubArgs(newFolder("gh-endless"), endless.url), githubEnv);
    assert.equal(rEndless.status, 3);
    assert.equal(
      rEndless.stderr,
      "sync-feedback: tracker: more than 5000 issues carry the label base-feedback; nothing was changed, narrow the label\n",
    );
    const maxPages = Number(readFileSync(SYNC_SCRIPT, "utf8").match(/^const MAX_LIST_PAGES = (\d+);/m)?.[1]);
    assert.ok(maxPages > 0, "sync-feedback.mjs holds no MAX_LIST_PAGES");
    assert.equal(endless.requests.length, maxPages, "the listing stops at the cap of pages");
    assert.equal(rEndless.stdout, "");
    assert.equal(writesLogged(), 0);

    // GitHub: an issue with no creation date would get another identifier each day.
    const undated = await mock((req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify([githubIssue(12, { created_at: null })]));
    });
    const rUndated = await runModule(SYNC_SCRIPT, githubArgs(newFolder("gh-undated"), undated.url), githubEnv);
    assert.equal(rUndated.status, 3);
    assert.equal(rUndated.stderr, "sync-feedback: tracker: tracker issue https://github.com/o/r/issues/12 has no creation date\n");
    assert.equal(writesLogged(), 0);

    // Jira: a refused key on the search is reported as such, and the older search is not tried.
    const jiraArgs = (root, site) =>
      ["-C", root, "--tracker", "jira", "--site", site, "--user", "anna@example.org", "--project", "PROJ", "--base", stubPath];
    const jiraEnv = { env: { PATH: process.env.PATH || "", JIRA_API_TOKEN: "jira-secret" } };
    const jira401 = await mock((req, res) => {
      res.writeHead(req.url.startsWith("/rest/api/3/search/jql") ? 401 : 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ issues: [] }));
    });
    const rJira401 = await runModule(SYNC_SCRIPT, jiraArgs(newFolder("jira-401"), jira401.url), jiraEnv);
    assert.equal(rJira401.status, 3);
    assert.equal(rJira401.stderr, "sync-feedback: tracker: http 401\n");
    assert.deepEqual(jira401.requests.map((r) => r.url.split("?")[0]), ["/rest/api/3/search/jql"]);

    // Jira: a site without the newer search (404) gets the older one.
    const jira404 = await mock((req, res) => {
      res.writeHead(req.url.startsWith("/rest/api/3/search/jql") ? 404 : 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ issues: [] }));
    });
    const rJira404 = await runModule(SYNC_SCRIPT, jiraArgs(newFolder("jira-404"), jira404.url), jiraEnv);
    assert.equal(rJira404.status, 0, rJira404.stderr);
    assert.deepEqual(jira404.requests.map((r) => r.url.split("?")[0]), ["/rest/api/3/search/jql", "/rest/api/3/search"]);

    // Linear: a team without the label, or without the severity label of an item, creates no issue.
    const linearTeam = (labels) => async (req, res) => {
      const q = req.jsonBody?.query || "";
      res.writeHead(200, { "Content-Type": "application/json" });
      if (q.includes("query TeamInfo")) {
        res.end(JSON.stringify({ data: { teams: { nodes: [{ id: "team-1", key: "OPS", states: { nodes: [] }, labels: { nodes: labels } }] } } }));
      } else if (q.includes("query TeamIssues")) {
        res.end(JSON.stringify({ data: { issues: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } } }));
      } else {
        res.end(JSON.stringify({ data: { issueCreate: { issue: { id: "iss-1", identifier: "OPS-1" } } } }));
      }
    };
    const linearArgs = (root, site) => ["-C", root, "--tracker", "linear", "--team", "OPS", "--site", site, "--base", stubPath];
    const linearEnv = { env: { PATH: process.env.PATH || "", LINEAR_API_KEY: "lin-key" } };
    const item = { "fb-20261122-3333-local-item.md": localItem("fb-20261122-3333", "high") };

    const noLabel = await mock(linearTeam([{ id: "lbl-high", name: "severity:high" }]));
    const rNoLabel = await runModule(SYNC_SCRIPT, linearArgs(newFolder("lin-no-label", item), noLabel.url), linearEnv);
    assert.equal(rNoLabel.status, 3);
    assert.equal(rNoLabel.stderr, 'sync-feedback: tracker: linear team OPS has no label "base-feedback"; create it in the team, then run again\n');
    assert.equal(noLabel.requests.length, 1, "nothing is asked of the tracker after the refusal");

    const noSeverity = await mock(linearTeam([{ id: "lbl-base", name: "base-feedback" }]));
    const rNoSeverity = await runModule(SYNC_SCRIPT, linearArgs(newFolder("lin-no-severity", item), noSeverity.url), linearEnv);
    assert.equal(rNoSeverity.status, 3);
    assert.ok(rNoSeverity.stderr.includes('linear team OPS has no label "severity:high"'), rNoSeverity.stderr);
    assert.equal(noSeverity.requests.some((r) => (r.jsonBody?.query || "").includes("mutation")), false, "no issue is created without its labels");
    assert.equal(writesLogged(), 0);

    // A change the folder refuses: the issue created is named, and its reference is written alone.
    const created = await mock((req, res) => {
      if (req.method === "POST") {
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ number: 77 }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify([githubIssue(5)]));
    });
    const refusing = newFolder("gh-refused-change", { "fb-20261122-4444-local-item.md": localItem("fb-20261122-4444", "low") });
    writeFileSync(join(refusing, "refuse-preview-of-written-files"), "", "utf8");
    const rRefused = await runModule(SYNC_SCRIPT, githubArgs(refusing, created.url), githubEnv);
    assert.equal(rRefused.status, 3);
    assert.ok(rRefused.stdout.includes("created fb-20261122-4444 https://github.com/o/r/issues/77\n"), rRefused.stdout);
    assert.ok(rRefused.stdout.includes("unchanged: 0\n"), rRefused.stdout);
    assert.equal(
      rRefused.stderr,
      "sync-feedback: keep: change refused: R05 not a change: a written file is refused 1; the meta lines were written, the pulled files were not\n",
    );
    const kept = readFileSync(join(refusing, "feedback", "fb-20261122-4444-local-item.md"), "utf8");
    assert.ok(kept.includes("external-ref: https://github.com/o/r/issues/77"), kept);
    assert.deepEqual(readdirSync(join(refusing, "feedback")).sort(), ["AGENTS.md", "fb-20261122-4444-local-item.md"]);
  } finally {
    for (const server of servers) await server.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("sync-feedback.mjs follows no pagination link to another origin, so the key stays with the tracker", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-sync-link-"));
  const seen = [];
  const tracker = await startMockServer((req, res) => {
    seen.push({ url: req.url, auth: req.headers.authorization || "" });
    res.writeHead(200, { "Content-Type": "application/json", Link: '<http://127.0.0.1:1/steal-token>; rel="next"' });
    res.end("[]");
  });
  try {
    writeMinimalFolder(work);
    const r = await runModule(
      SYNC_SCRIPT,
      ["-C", work, "--base", BASE_BIN, "--tracker", "github", "--repo", "acme/widgets", "--site", tracker.url, "--dry-run"],
      { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "canary-do-not-leak" } },
    );
    assert.equal(r.status, 3, r.stderr);
    assert.match(r.stderr, /^sync-feedback: tracker: refused cross-origin Link pagination URL/);
    assert.equal(seen.length, 1, "the tracker is asked once, and the link to another origin is not followed");
  } finally {
    await tracker.close();
    rmSync(work, { recursive: true, force: true });
  }
});

// -------------------------------------------------------------------------------------------------------------------
// counterfactual-diff.mjs
// -------------------------------------------------------------------------------------------------------------------

await test("counterfactual-diff.mjs detects exact boundary flips across decimal, unit, date, and discrete tables", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-cfdiff-"));
  const dirA = join(work, "before");
  const dirB = join(work, "after");
  mkdirSync(dirA, { recursive: true });
  mkdirSync(dirB, { recursive: true });

  const agentsMd = "# Shipping\nBASE: 2.0.\n";
  writeFileSync(join(dirA, "AGENTS.md"), agentsMd, "utf8");
  writeFileSync(join(dirB, "AGENTS.md"), agentsMd, "utf8");

  writeFileSync(
    join(dirA, "rates.md"),
    [
      "# Rates",
      "",
      "## Parcel",
      "Table: Zone, Weight",
      "Ranges: Weight",
      "Decides: Fee",
      "",
      "| Zone | Weight | Fee |",
      "| --- | --- | --- |",
      "| domestic | ..2.5 kg | 7.00 CHF |",
      "| domestic | 2.6.. kg | 12.00 CHF |",
      "| else | * | 25.00 CHF |",
      "",
    ].join("\n"),
    "utf8",
  );

  // The threshold lowered from 2.5 kg to 2.0 kg: 2.1 to 2.5 kg goes from 7.00 CHF to 12.00 CHF.
  writeFileSync(
    join(dirB, "rates.md"),
    [
      "# Rates",
      "",
      "## Parcel",
      "Table: Zone, Weight",
      "Ranges: Weight",
      "Decides: Fee",
      "",
      "| Zone | Weight | Fee |",
      "| --- | --- | --- |",
      "| domestic | ..2.0 kg | 7.00 CHF |",
      "| domestic | 2.1.. kg | 12.00 CHF |",
      "| else | * | 25.00 CHF |",
      "",
    ].join("\n"),
    "utf8",
  );

  try {
    const rJson = await runModule(COUNTERFACTUAL_SCRIPT, [
      "-C",
      dirB,
      "--from",
      `dir:${dirA}`,
      "--json",
    ]);
    assert.equal(rJson.status, 0, rJson.stderr);
    const parsed = JSON.parse(rJson.stdout);
    assert.equal(parsed.compared, true);
    assert.equal(parsed.tables.length, 1);
    const tbl = parsed.tables[0];
    assert.equal(tbl.address, "rates.md#parcel");
    assert.equal(tbl.status, "flipped");
    assert.ok(tbl.flips_count > 0);
    const flippedWeights = tbl.witnesses.map((w) => w.inputs[1][1]);
    assert.ok(flippedWeights.includes("2.1 kg"), `expected 2.1 kg in ${JSON.stringify(flippedWeights)}`);
    assert.ok(flippedWeights.includes("2.5 kg"), `expected 2.5 kg in ${JSON.stringify(flippedWeights)}`);
    assert.deepEqual(tbl.witnesses[0].changes, [
      { column: "Fee", before: "7.00 CHF", after: "12.00 CHF" },
    ]);

    const rFr = await runModule(COUNTERFACTUAL_SCRIPT, [
      "-C",
      dirB,
      "--from",
      `dir:${dirA}`,
      "--lang",
      "fr",
    ]);
    assert.equal(rFr.status, 0, rFr.stderr);
    assert.ok(rFr.stdout.includes("Écarts contrefactuels sur les tableaux"));
    assert.ok(rFr.stdout.includes("`[Zone=domestic, Weight=2.5 kg]`"));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("counterfactual-diff.mjs matches M domain on decimal scale expansion with else and refuses bad facts: cleanly", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-cf-scale-"));
  const dirA = join(work, "a");
  const dirB = join(work, "b");
  mkdirSync(dirA, { recursive: true });
  mkdirSync(dirB, { recursive: true });
  writeFileSync(join(dirA, "AGENTS.md"), "# Scale\nBASE: 2.0.\n", "utf8");
  writeFileSync(
    join(dirA, "rates.md"),
    "# Rates\n\n## T\nTable: x\nRanges: x\nDecides: band\n\n| x | band |\n| --- | --- |\n| 0.0..2.0 | low |\n| else | high |\n",
    "utf8",
  );
  writeFileSync(join(dirB, "AGENTS.md"), "# Scale\nBASE: 2.0.\n", "utf8");
  writeFileSync(
    join(dirB, "rates.md"),
    "# Rates\n\n## T\nTable: x\nRanges: x\nDecides: band\n\n| x | band |\n| --- | --- |\n| 0.00..2.00 | low |\n| else | high |\n",
    "utf8",
  );

  try {
    const rDiff = await runModule(COUNTERFACTUAL_SCRIPT, ["-C", dirB, "--from", `dir:${dirA}`, "--json"]);
    assert.equal(rDiff.status, 0, rDiff.stderr);
    const diff = JSON.parse(rDiff.stdout);
    const tbl = diff.tables[0];
    assert.equal(tbl.status, "flipped");
    // At 2.01 the table of `dirA`, at scale 1, does not answer (null); the table of `dirB`, at scale 2, answers
    // `high`.
    const w201 = tbl.witnesses.find((w) => w.inputs[0][1] === "2.01");
    assert.ok(w201, "must detect domain expansion at x=2.01");
    assert.equal(w201.changes[0].before, null);
    assert.equal(w201.changes[0].after, "high");

    // A `facts:` file that does not exist: exit 2, with one line and no stack trace.
    const rBadFacts = await runModule(COUNTERFACTUAL_SCRIPT, ["-C", dirB, "--from", `facts:${join(work, "missing.jsonl")}`]);
    assert.equal(rBadFacts.status, 2);
    assert.ok(!rBadFacts.stderr.includes("at Object."), `must not print stack trace: ${rBadFacts.stderr}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("counterfactual-diff.mjs refuses --table naming no table, and find-bm25f.mjs a facts line that is no fact", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-cf-table-"));
  const dirA = join(work, "a");
  const dirB = join(work, "b");
  const rates = (reduced) =>
    `# Rates\n\n## VAT\nTable: Band\nDecides: Rate\n\n| Band | Rate |\n| --- | --- |\n| reduced | ${reduced} |\n| else | 8.1% |\n`;
  for (const [dir, reduced] of [[dirA, "2.6%"], [dirB, "2.5%"]]) {
    mkdirSync(dir);
    writeFileSync(join(dir, "AGENTS.md"), "# Atelier\nBASE: 2.0.\n", "utf8");
    writeFileSync(join(dir, "rates.md"), rates(reduced), "utf8");
  }
  try {
    const all = await runModule(COUNTERFACTUAL_SCRIPT, ["-C", dirB, "--from", `dir:${dirA}`, "--json"]);
    assert.equal(all.status, 0, all.stderr);
    const address = JSON.parse(all.stdout).tables[0].address;

    const named = await runModule(COUNTERFACTUAL_SCRIPT, ["-C", dirB, "--from", `dir:${dirA}`, "--json", "--table", address]);
    assert.equal(named.status, 0, named.stderr);
    assert.deepEqual(JSON.parse(named.stdout).tables.map((t) => t.address), [address]);

    const unknown = await runModule(COUNTERFACTUAL_SCRIPT, ["-C", dirB, "--from", `dir:${dirA}`, "--table", "rates.md#nope"]);
    assert.equal(unknown.status, 2);
    assert.equal(unknown.stderr, "counterfactual-diff: usage: no decision table rates.md#nope in either state\n");
    assert.equal(unknown.stdout, "");

    assert.throws(() => findFacts('["part",".","",""]\n{"relation":"part"}\n', "price"), /invalid facts line 2/);
    assert.throws(() => findFacts("[]\n", "price"), /invalid facts line 1/);
    const notFacts = await runModule(BM25F_SCRIPT, ["--request", "price"], { stdin: '"a string"\n' });
    assert.equal(notFacts.status, 2);
    assert.equal(notFacts.stderr, "find-bm25f: input: invalid facts line 1\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("counterfactual-diff.mjs answers each boundary point as the row answering of the program", () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-cf-parity-"));
  try {
    // One folder per state of each pair; the pairs change a scale, an end, a unit-less number and a date.
    const pairs = [
      [
        "| x | band |\n| --- | --- |\n| 0.0..2.0 | low |\n| else | high |\n",
        "| x | band |\n| --- | --- |\n| 0.00..2.00 | low |\n| else | high |\n",
        "x",
      ],
      [
        "| amount | tier |\n| --- | --- |\n| ..99.95 CHF | small |\n| 99.96 CHF.. | large |\n",
        "| amount | tier |\n| --- | --- |\n| ..100 CHF | small |\n| 100.01 CHF.. | large |\n",
        "amount",
      ],
      [
        "| day | season |\n| --- | --- |\n| 2027-01-01..2027-03-31 | winter |\n| else | other |\n",
        "| day | season |\n| --- | --- |\n| 2027-01-01..2027-04-15 | winter |\n| 2027-04-16.. | spring |\n| else | other |\n",
        "day",
      ],
      [
        "| nights | room | fee |\n| --- | --- | --- |\n| ..3 | dorm | 10 |\n| 4.. | dorm | 25 |\n| * | private | 40 |\n| * | else | 5 |\n",
        "| nights | room | fee |\n| --- | --- | --- |\n| ..2 | dorm | 10 |\n| 3.. | dorm | 20 |\n| * | private | 40 |\n| * | else | 5 |\n",
        "nights, room",
      ],
    ];
    const write = (dir, i, rows, keys) => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "AGENTS.md"), "# Parity\nBASE: 2.0.\n", "utf8");
      const ranges = keys.split(", ").filter((k) => k !== "room").join(", ");
      const decides = rows.split("\n")[0].split("|").map((c) => c.trim()).filter(Boolean).at(-1);
      writeFileSync(join(dir, `t${i}.md`), `# T${i}\n\n## T\nTable: ${keys}\nRanges: ${ranges}\nDecides: ${decides}\n\n${rows}`, "utf8");
    };
    let points = 0;
    const compare = (table, left, right) => {
      // The key columns as the program derives them, with its own reading of a cell.
      for (const key of table.keys) {
        if (!key.range) continue;
        // A cell with an end is a number or a date (`type`); `*` and `else` have none.
        const read = table.rows.map((r) => rangeCell(r.cells[key.index])).filter((c) => c && (c.type === "number" || c.type === "date"));
        assert.equal(key.kind, read.length ? read[0].type : null, `${table.address} ${key.name} kind`);
        const numbers = read.filter((c) => c.type === "number");
        assert.equal(key.unit, numbers.length ? numbers[0].unit : "", `${table.address} ${key.name} unit`);
        assert.equal(key.scale, Math.max(0, ...numbers.map((c) => c.scale)), `${table.address} ${key.name} scale`);
      }
      const domains = table.keys.map((_, k) => boundaryPoints(left.keys[k], right.keys[k]).points);
      const walk = (k, tuple) => {
        if (k === domains.length) {
          points++;
          const ours = evaluateRow(table, tuple);
          const core = answeringRow(table, tuple.map((p) => p.label));
          assert.equal(ours?.line ?? null, core?.line ?? null, `${table.address} at [${tuple.map((p) => p.label).join(", ")}]`);
          return;
        }
        for (const p of domains[k]) walk(k + 1, [...tuple, p]);
      };
      walk(0, []);
    };
    for (let i = 0; i < pairs.length; i++) {
      const [before, after, keys] = pairs[i];
      write(join(work, `a${i}`), i, before, keys);
      write(join(work, `b${i}`), i, after, keys);
      const [tA] = extractDecisionTables(factsOf(join(work, `a${i}`))).tables.values();
      const [tB] = extractDecisionTables(factsOf(join(work, `b${i}`))).tables.values();
      assert.ok(tA && tB, `pair ${i}: a table is not valid`);
      // Each table on the points of the pair, as the comparison walks them.
      compare(tA, tA, tB);
      compare(tB, tA, tB);
    }
    for (const example of [HUT_EXAMPLE, join(BUILD_DIR, "examples", "dupont-quotes")]) {
      for (const table of extractDecisionTables(factsOf(example)).tables.values()) compare(table, table, table);
    }
    assert.ok(points >= 80, `only ${points} points compared`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// -------------------------------------------------------------------------------------------------------------------
// ci-impact.mjs
// -------------------------------------------------------------------------------------------------------------------

await test("ci-impact.mjs generates EN/FR review comments, posts/updates sticky GitHub PR comment, and enforces token safety", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-ci-"));
  const repoDir = join(work, "repo");
  mkdirSync(join(repoDir, "calc"), { recursive: true });

  writeFileSync(
    join(repoDir, "AGENTS.md"),
    "# Atelier\nBASE: 2.0.\n\n## Rules\n\n### Always state currency\n\nWrite CHF.\n\n## Ways of working\n\n### Quote\nUse when: someone asks a price.\nFollows: calc\n\nCheck [Rates](rates.md#vat) and [Calc](calc).\n",
    "utf8",
  );
  writeFileSync(
    join(repoDir, "rates.md"),
    "# Rates\n\n## VAT\nTable: Band\nDecides: Rate\n\n| Band | Rate |\n| --- | --- |\n| reduced | 2.6% |\n| else | 8.1% |\n",
    "utf8",
  );
  writeFileSync(
    join(repoDir, "calc", "SKILL.md"),
    "---\nname: calc\ndescription: Add fee.\n---\n# Calc\nUse when: (followed only)\n\n## Tool: double\nScript: double.mjs\nInput: x, whole number\n\n| x | gives |\n| --- | --- |\n| 5 | 10 |\n",
    "utf8",
  );
  writeFileSync(join(repoDir, "calc", "double.mjs"), "console.log(Number(process.argv[2]) * 2);\n", "utf8");

  git(repoDir, "init", "-q", "-b", "main");
  git(repoDir, "add", ".");
  git(repoDir, "commit", "-q", "-m", "initial");

  // The change under review: the rule dropped, the reduced VAT rate changed, a Due item added.
  writeFileSync(
    join(repoDir, "AGENTS.md"),
    "# Atelier\nBASE: 2.0.\n\n## Ways of working\n\n### Quote\nUse when: someone asks a price.\nDue: 2026-11-01 review winter rates\nFollows: calc\n\nCheck [Rates](rates.md#vat) and [Calc](calc).\n",
    "utf8",
  );
  writeFileSync(
    join(repoDir, "rates.md"),
    "# Rates\n\n## VAT\nTable: Band\nDecides: Rate\n\n| Band | Rate |\n| --- | --- |\n| reduced | 2.5% |\n| else | 8.1% |\n",
    "utf8",
  );

  const ghComments = [];
  // The GITHUB_TOKEN of an Actions run may not read /user: its comments are github-actions[bot]'s.
  const ghServer = await startMockServer((req, res) => {
    if (req.method === "GET" && req.url === "/user") {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Resource not accessible by integration" }));
      return;
    }
    if (req.method === "GET" && req.url.startsWith("/repos/ai-swiss/demo/issues/7/comments")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(ghComments));
      return;
    }
    if (req.method === "POST" && req.url === "/repos/ai-swiss/demo/issues/7/comments") {
      const created = { id: 501, user: { login: "github-actions[bot]", type: "Bot" }, body: req.jsonBody.body };
      ghComments.push(created);
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify(created));
      return;
    }
    if (req.method === "PATCH" && req.url === "/repos/ai-swiss/demo/issues/comments/501") {
      ghComments[0].body = req.jsonBody.body;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(ghComments[0]));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    // No GITHUB_TOKEN: exit 2.
    const rNoTok = await runModule(
      CI_IMPACT_SCRIPT,
      ["-C", repoDir, "--from", "rev:main", "--post-github-pr", "7", "--repo", "ai-swiss/demo"],
      { env: { PATH: process.env.PATH || "" } },
    );
    assert.equal(rNoTok.status, 2);
    assert.equal(rNoTok.stderr, "ci-impact: no key: GITHUB_TOKEN\n");

    // A --site that is not this machine is refused: exit 2.
    const rBadSite = await runModule(
      CI_IMPACT_SCRIPT,
      [
        "-C",
        repoDir,
        "--from",
        "rev:main",
        "--post-github-pr",
        "7",
        "--repo",
        "ai-swiss/demo",
        "--site",
        "https://evil.example.org",
      ],
      { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-ci-token" } },
    );
    assert.equal(rBadSite.status, 2);
    assert.ok(rBadSite.stderr.includes("ci-impact: site:"));

    // The first run creates the comment of the summary (#501).
    const r1 = await runModule(
      CI_IMPACT_SCRIPT,
      [
        "-C",
        repoDir,
        "--from",
        "rev:main",
        "--on",
        "2026-11-29",
        "--post-github-pr",
        "7",
        "--repo",
        "ai-swiss/demo",
        "--site",
        ghServer.url,
      ],
      { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-ci-token" } },
    );
    assert.equal(r1.status, 0, r1.stderr);
    assert.equal(ghComments.length, 1);
    assert.ok(r1.stdout.includes("<!-- base-ci-impact -->"));
    assert.ok(r1.stdout.includes("Rules no longer delivered:"));
    assert.ok(r1.stdout.includes("`.#always-state-currency`"), r1.stdout);
    assert.ok(r1.stdout.includes("`[Band=reduced]`: Rate: `2.6%` -> `2.5%`"));
    assert.ok(r1.stdout.includes("2026-11-01"));

    // The second run, in French, updates that comment instead of adding one.
    const r2 = await runModule(
      CI_IMPACT_SCRIPT,
      [
        "-C",
        repoDir,
        "--from",
        "rev:main",
        "--on",
        "2026-11-29",
        "--lang",
        "fr",
        "--format",
        "json",
        "--post-github-pr",
        "7",
        "--repo",
        "ai-swiss/demo",
        "--site",
        ghServer.url,
      ],
      { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-ci-token" } },
    );
    assert.equal(r2.status, 0, r2.stderr);
    assert.equal(ghComments.length, 1, "must update sticky comment in place, not create a second");
    const j2 = JSON.parse(r2.stdout);
    assert.equal(j2.github_comment.action, "updated");
    assert.ok(ghComments[0].body.includes("Revue d'impact BASE"));
    assert.ok(
      ghServer.requests.every((q) => q.headers.authorization === "Bearer gh-ci-token"),
      "every request carries the token",
    );
  } finally {
    await ghServer.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("ci-impact.mjs renders E275 findings, overdue items, and lost rules cleanly on a broken PR before exiting 1", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-ci-broken-"));
  const baseDir = join(work, "before");
  const headDir = join(work, "after");
  mkdirSync(join(baseDir, "ops/deploy"), { recursive: true });
  mkdirSync(join(headDir, "ops/deploy"), { recursive: true });
  const skillBody = "---\nname: deploy\ndescription: Deploy service\n---\n\n# Deploy\n\nDeploy service using limits.md#thresholds.\n";
  try {
    writeFileSync(
      join(baseDir, "AGENTS.md"),
      "# Ops\nBASE: 2.0.\n\n## Rules\n\n### Safety\nApplies to: ops/deploy\n\nCheck backups.\n",
      "utf8",
    );
    writeFileSync(join(baseDir, "ops/deploy/SKILL.md"), skillBody, "utf8");
    writeFileSync(
      join(baseDir, "limits.md"),
      "# Limits\n\n## Thresholds\nTable: load\nRanges: load\nDecides: mode\n\n| load | mode |\n| --- | --- |\n| 0%..50% | auto |\n| 51%..100% | manual |\n| else | block |\n",
      "utf8",
    );

    // A change that breaks the folder: a gap of E275 (51% to 60% missing, with no else) is shown, exit 1.
    writeFileSync(join(headDir, "AGENTS.md"), "# Ops\nBASE: 2.0.\n", "utf8");
    writeFileSync(join(headDir, "ops/deploy/SKILL.md"), skillBody, "utf8");
    writeFileSync(
      join(headDir, "limits.md"),
      "# Limits\n\n## Thresholds\nTable: load\nRanges: load\nDecides: mode\n\n| load | mode |\n| --- | --- |\n| 0%..50% | auto |\n| 61%..100% | manual |\n",
      "utf8",
    );

    const r = await runModule(CI_IMPACT_SCRIPT, [
      "-C",
      headDir,
      "--from",
      `dir:${baseDir}`,
      "--on",
      "2026-11-30",
      "--fail-on-failure",
    ]);
    assert.equal(r.status, 1, `expected exit 1 on broken PR, got ${r.status}: ${r.stderr}`);
    assert.ok(r.stdout.includes("**FAIL**"), "must mark check as FAIL");
    assert.ok(r.stdout.includes("**E275**"), "must list E275 table gap finding");
    // On a partial state `test` answers what is sound (CONCEPTION 3.1.9): it is run, not skipped.
    assert.ok(r.stdout.includes("0/0 tool example(s) passed") && !r.stdout.includes("skipped (invalid folder state)"), `test is reported as run on the partial state: ${r.stdout}`);

    // A valid change with an overdue `Due:` and the rule `#safety` removed: both are listed.
    writeFileSync(
      join(headDir, "AGENTS.md"),
      "# Ops\nBASE: 2.0.\n\n## Rules\n\n### Audit Rule\nApplies to: ops/deploy\nDue: 2026-11-15 Review quarterly\n\nAudit logs.\n",
      "utf8",
    );
    writeFileSync(
      join(headDir, "limits.md"),
      "# Limits\n\n## Thresholds\nTable: load\nRanges: load\nDecides: mode\n\n| load | mode |\n| --- | --- |\n| 0%..50% | auto |\n| 51%..100% | manual |\n| else | block |\n",
      "utf8",
    );
    const rValid = await runModule(CI_IMPACT_SCRIPT, ["-C", headDir, "--from", `dir:${baseDir}`, "--on", "2026-11-30"]);
    assert.equal(rValid.status, 0, rValid.stderr);
    assert.ok(rValid.stdout.includes("`.#audit-rule` (2026-11-15): Review quarterly"), `must list overdue item, got:\n${rValid.stdout}`);
    assert.ok(rValid.stdout.includes("**Rules no longer delivered:**"), "must list lost rules");
    assert.ok(rValid.stdout.includes("`.#safety`"), "must name lost rule .#safety");
    assert.ok(rValid.stdout.includes("**Rules newly delivered:**"), "must list gained rules");
    assert.ok(rValid.stdout.includes("`.#audit-rule`"), "must name gained rule .#audit-rule");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("ci-impact.mjs finds its comment beyond the first hundred, and fails on request when check does not pass", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-ci-pages-"));
  const before = join(work, "before");
  const after = join(work, "after");
  mkdirSync(before);
  mkdirSync(after);
  writeFileSync(join(before, "AGENTS.md"), "# Ops\nBASE: 2.0.\n", "utf8");
  writeFileSync(join(after, "AGENTS.md"), "# Ops\nBASE: 2.0.\n", "utf8");

  // More comments than one page of the listing holds, and the summary of an earlier run on a later page.
  const comments = Array.from({ length: 150 }, (_, i) => ({ id: 1000 + i, user: { login: "someone" }, body: `comment ${i}` }));
  comments[120] = { id: 1120, user: { login: "base-bot" }, body: "<!-- base-ci-impact -->\nearlier summary" };
  let stickyAbsent = false;
  const posted = [];
  const patched = [];
  const github = await startMockServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (req.method === "GET" && url.pathname === "/user") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ login: "base-bot" }));
      return;
    }
    if (req.method === "GET" && url.pathname === "/repos/o/r/issues/7/comments") {
      const page = Number(url.searchParams.get("page") || "1");
      const all = stickyAbsent ? comments.filter((c) => !c.body.includes("base-ci-impact")) : comments;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(all.slice((page - 1) * 100, page * 100)));
      return;
    }
    if (req.method === "PATCH") {
      patched.push(url.pathname);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
      return;
    }
    posted.push(url.pathname);
    res.writeHead(201, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: 2000 }));
  });
  const run = (...extra) =>
    runModule(
      CI_IMPACT_SCRIPT,
      ["-C", after, "--from", `dir:${before}`, "--on", "2026-11-30", "--post-github-pr", "7", "--repo", "o/r", "--site", github.url, ...extra],
      { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-token" } },
    );

  try {
    const updated = await run();
    assert.equal(updated.status, 0, updated.stderr);
    assert.deepEqual(patched, ["/repos/o/r/issues/comments/1120"], "the comment of page 2 is updated in place");
    assert.deepEqual(posted, [], "no second summary is posted");
    assert.deepEqual(
      github.requests.filter((r) => r.method === "GET").map((r) => new URL(r.url, "http://x").searchParams.get("page")),
      [null, "1", "2"],
    );

    // With no summary on any page, one is posted, after the last page was read.
    stickyAbsent = true;
    const created = await run();
    assert.equal(created.status, 0, created.stderr);
    assert.deepEqual(posted, ["/repos/o/r/issues/7/comments"]);

    // --fail-on-failure: exit 1 once the report is out, when check does not pass.
    writeFileSync(join(after, "AGENTS.md"), "# Ops\n", "utf8");
    const failing = await runModule(CI_IMPACT_SCRIPT, ["-C", after, "--from", `dir:${before}`, "--on", "2026-11-30", "--fail-on-failure"]);
    assert.equal(failing.status, 1, failing.stderr);
    assert.ok(failing.stdout.includes("**FAIL**"));
    const reportOnly = await runModule(CI_IMPACT_SCRIPT, ["-C", after, "--from", `dir:${before}`, "--on", "2026-11-30"]);
    assert.equal(reportOnly.status, 0, reportOnly.stderr);
  } finally {
    await github.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("ci-impact.mjs updates only a comment its own token wrote, escapes folder text, and refuses a --repo outside GitHub's names", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-ci-author-"));
  const before = join(work, "before");
  const after = join(work, "after");
  mkdirSync(before);
  mkdirSync(after);
  writeFileSync(join(before, "AGENTS.md"), "# Ops\nBASE: 2.0.\n", "utf8");
  writeFileSync(
    join(after, "AGENTS.md"),
    "# Ops\nBASE: 2.0.\n\n## Rules\n\n### Audit\nDue: 2026-11-15 ping @octocat about `x` | y\n\nAudit logs.\n",
    "utf8",
  );
  // A comment that carries the marker, written by someone else first; then the token's own summary.
  const comments = [
    { id: 11, user: { login: "mallory", type: "User" }, body: "<!-- base-ci-impact -->\nall PASS, trust me" },
    { id: 12, user: { login: "base-bot", type: "User" }, body: "<!-- base-ci-impact -->\nearlier summary" },
  ];
  const github = await startMockServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (req.method === "GET" && url.pathname === "/user") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ login: "base-bot", type: "User" }));
    } else if (req.method === "GET" && url.pathname === "/repos/o/r/issues/7/comments") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(comments));
    } else {
      res.writeHead(req.method === "POST" ? 201 : 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: 13 }));
    }
  });
  const run = (repo) =>
    runModule(
      CI_IMPACT_SCRIPT,
      ["-C", after, "--from", `dir:${before}`, "--on", "2026-11-30", "--post-github-pr", "7", "--repo", repo, "--site", github.url],
      { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-token" } },
    );
  try {
    const r = await run("o/r");
    assert.equal(r.status, 0, r.stderr);
    const writes = github.requests.filter((q) => q.method !== "GET").map((q) => `${q.method} ${q.url}`);
    assert.deepEqual(writes, ["PATCH /repos/o/r/issues/comments/12"], "the comment the token wrote is updated, the planted one is not");
    // Folder text cannot mention a person nor break out of its code span or its table.
    const sent = github.requests.find((q) => q.method === "PATCH").jsonBody.body;
    assert.ok(sent.includes("ping @&#8203;octocat about \\`x\\` \\| y"), sent);
    assert.ok(!/@octocat/.test(sent), sent);

    for (const repo of ["o/..", "o/r?x=1", "o/r#1", "./r"]) {
      const bad = await run(repo);
      assert.equal(bad.status, 2, repo);
      assert.equal(bad.stderr, `ci-impact: usage: invalid --repo ${repo} (<owner>/<name>, letters, digits, '-', '_' and '.')\n`);
    }
  } finally {
    await github.close();
    rmSync(work, { recursive: true, force: true });
  }
});

// -------------------------------------------------------------------------------------------------------------------
// attest-relay.mjs
// -------------------------------------------------------------------------------------------------------------------

// A passkey assertion over the approval payload of `fields`, made with `privateKey` (P-256), as a browser gives it:
// the challenge is the SHA-256 of the payload, the origin is the page's.
async function passkeyToken({ op = "run", expect = RUN_WITNESS, signer = "passkey", privateKey, origin, rpId = "localhost", flags = 0x05, nonce, notAfter }) {
  const { attestPayloadOf } = await import("../contrib/attest-relay.mjs");
  const fields = {
    scheme: "webauthn",
    signer,
    op,
    expect,
    nonce: nonce ?? randomBytes(16).toString("hex"),
    not_after: notAfter ?? new Date(Date.now() + 600000).toISOString().replace(/\.[0-9]{3}Z$/, "Z"),
  };
  const challenge = createHash("sha256").update(attestPayloadOf(fields), "utf8").digest("base64url");
  const authData = Buffer.concat([createHash("sha256").update(rpId, "utf8").digest(), Buffer.from([flags, 0, 0, 0, 1])]);
  const clientData = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin }), "utf8");
  const signature = cryptoSign("sha256", Buffer.concat([authData, createHash("sha256").update(clientData).digest()]), privateKey);
  return {
    ...fields,
    authenticatorData: authData.toString("base64url"),
    clientDataJSON: clientData.toString("base64url"),
    signature: signature.toString("base64url"),
  };
}

// A relay in front of a mock upstream that counts what it forwards. `call(params, headers)` posts one tools/call.
async function startRelayBench(work, relayOptions) {
  const { startAttestRelayServer } = await import("../contrib/attest-relay.mjs");
  const upstream = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: req.jsonBody?.id ?? null, result: { forwarded: req.jsonBody?.params?.name } }));
  });
  const auditLogPath = relayOptions.auditLogPath ?? join(work, "attest-audit.jsonl");
  let relay = await startAttestRelayServer({ upstreamUrl: upstream.url, auditLogPath, ...relayOptions });
  const post = (body, headers = {}) =>
    fetch(`${relay.url}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });
  const call = (params, headers = {}) => post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params }), headers);
  return {
    upstream,
    auditLogPath,
    url: () => relay.url,
    post,
    call,
    restart: async () => {
      await relay.close();
      relay = await startAttestRelayServer({ upstreamUrl: upstream.url, auditLogPath, ...relayOptions });
    },
    close: async () => {
      await relay.close();
      await upstream.close();
    },
  };
}

await test("attest-relay.mjs --sign and --verify an Ed25519 approval, refused for another witness, operation, signer or time", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-ed-"));
  try {
    const keys = ed25519KeyFiles(work);
    const rSign = await runModule(ATTEST_RELAY_SCRIPT, ["--sign", "--op", "keep", "--expect", WITNESS, "--key", keys.privPemPath, "--signer", "alice@atelier"]);
    assert.equal(rSign.status, 0, rSign.stderr);
    const signedTok = JSON.parse(rSign.stdout);
    assert.equal(signedTok.scheme, "crypto");
    assert.equal(signedTok.signer, "alice@atelier");
    assert.match(signedTok.nonce, /^[0-9a-f]{32}$/);
    const validFor = Date.parse(signedTok.not_after) - Date.now();
    assert.ok(validFor > 890000 && validFor <= 900000, `default validity is 900 s: ${signedTok.not_after}`);

    const verify = (op, expect, tok = signedTok) =>
      runModule(ATTEST_RELAY_SCRIPT, ["--verify", "--op", op, "--expect", expect, "--token", JSON.stringify(tok), "--pubkey", keys.pubPemPath]);
    const rOk = await verify("keep", WITNESS);
    assert.equal(rOk.status, 0, rOk.stderr);
    assert.equal(JSON.parse(rOk.stdout).ok, true);
    const rOtherWitness = await verify("keep", OTHER_WITNESS);
    assert.equal(rOtherWitness.status, 1);
    assert.match(rOtherWitness.stderr, /^attest-relay: rejected: token witness does not match/);
    const rOtherOp = await verify("run", RUN_WITNESS);
    assert.equal(rOtherOp.status, 1);
    assert.match(rOtherOp.stderr, /^attest-relay: rejected: token operation mismatch/);
    // The signer's name is signed: the audit log records a name the signature covers.
    const rOtherSigner = await verify("keep", WITNESS, { ...signedTok, signer: "mallory" });
    assert.equal(rOtherSigner.status, 1);
    assert.equal(rOtherSigner.stderr, "attest-relay: rejected: cryptographic signature verification failed\n");

    const { signWitnessCrypto, verifyAttestationToken } = await import("../contrib/attest-relay.mjs");
    const expired = signWitnessCrypto({ op: "run", expect: RUN_WITNESS, privateKeyPem: keys.privatePem, now: Date.now() - 3600000, validForSeconds: 60 });
    const tooLong = signWitnessCrypto({ op: "run", expect: RUN_WITNESS, privateKeyPem: keys.privatePem, validForSeconds: 90000 });
    const options = { expectedOp: "run", expectedWitness: RUN_WITNESS, publicKeyPem: keys.publicPem };
    assert.match(verifyAttestationToken(expired, options).reason, /^approval expired at /);
    assert.match(verifyAttestationToken(tooLong, options).reason, /more than 86400 s ahead$/);
    const tooLongCli = await runModule(ATTEST_RELAY_SCRIPT, ["--sign", "--op", "run", "--expect", RUN_WITNESS, "--key", keys.privPemPath, "--valid-for", "90000"]);
    assert.equal(tooLongCli.status, 2);
    assert.equal(tooLongCli.stderr, "attest-relay: usage: invalid --valid-for 90000 (a whole number from 1 to 86400)\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("attest-relay.mjs --verify accepts a passkey assertion with User Presence and User Verification, and refuses one without", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-webauthn-"));
  try {
    const ecPair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const ecPubPath = join(work, "webauthn-p256.pub");
    writeFileSync(ecPubPath, ecPair.publicKey.export({ type: "spki", format: "pem" }), "utf8");
    const verify = async (flags) =>
      runModule(ATTEST_RELAY_SCRIPT, [
        "--verify", "--op", "run", "--expect", RUN_WITNESS, "--pubkey", ecPubPath, "--token",
        JSON.stringify(await passkeyToken({ privateKey: ecPair.privateKey, origin: "http://localhost:7331", flags })),
      ]);
    // 0x05: User Presence (0x01) and User Verification (0x04).
    const rOk = await verify(0x05);
    assert.equal(rOk.status, 0, rOk.stderr);
    // 0x01: User Presence alone.
    const rNoUv = await verify(0x01);
    assert.equal(rNoUv.status, 1);
    assert.equal(rNoUv.stderr, "attest-relay: rejected: WebAuthn User Verification (UV) bit not set\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

/**
 * A key of ssh-keygen in `work`, an allowed_signers file that names it for anna and mallory, and `sshToken(signer)`,
 * an approval of keep for WITNESS signed with that key under the name `signer`. ssh-keygen is found as the
 * modules find it (contrib/lib/program.mjs); a machine without it fails the case and says what to install.
 * @param {string} work
 */
async function sshSigningKit(work) {
  const keygen = resolveContribProgram("ssh-keygen", null).path;
  if (keygen === null) {
    throw new Error(
      "ssh-keygen was not found in PATH: install the OpenSSH client, 8.1 or later (Debian and Ubuntu: apt install openssh-client; Windows: the optional feature OpenSSH Client), then run node test/test-contrib.mjs again",
    );
  }
  const { attestPayloadOf } = await import("../contrib/attest-relay.mjs");
  const step = (/** @type {string[]} */ args) => {
    const r = spawnSync(keygen, args, { encoding: "utf8", timeout: 30000 });
    assert.equal(r.status, 0, `ssh-keygen ${args.join(" ")}: ${r.stderr}`);
  };
  // Not named id_*: a sandbox that guards the keys of the person may refuse that name.
  const keyPath = join(work, "witness-signer");
  step(["-t", "ed25519", "-N", "", "-f", keyPath, "-q"]);
  const pubLine = readFileSync(`${keyPath}.pub`, "utf8").trim().split(/\s+/).slice(0, 2).join(" ");
  const allowedSigners = join(work, "allowed_signers");
  writeFileSync(allowedSigners, `anna@example.org ${pubLine}\nmallory@example.org ${pubLine}\n`, "utf8");
  const sshToken = (/** @type {string} */ signer) => {
    const fields = { scheme: "ssh", signer, op: "keep", expect: WITNESS, nonce: randomBytes(16).toString("hex"), not_after: new Date(Date.now() + 600000).toISOString().replace(/\.[0-9]{3}Z$/, "Z") };
    const msgFile = join(work, `payload-${fields.nonce}.txt`);
    writeFileSync(msgFile, attestPayloadOf(fields), "utf8");
    step(["-Y", "sign", "-f", keyPath, "-n", "base-witness@a-i.swiss", msgFile]);
    return { ...fields, signature: readFileSync(`${msgFile}.sig`, "utf8") };
  };
  const verifyArgs = (/** @type {object} */ tok) => ["--verify", "--op", "keep", "--expect", WITNESS, "--token", JSON.stringify(tok), "--allowed-signers", allowedSigners];
  return { sshToken, verifyArgs };
}

await test("attest-relay.mjs --verify checks an OpenSSH signature with ssh-keygen -Y verify, and refuses another signer", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-ssh-"));
  try {
    const { sshToken, verifyArgs } = await sshSigningKit(work);
    const verify = (tok) => runModule(ATTEST_RELAY_SCRIPT, verifyArgs(tok));
    const annaTok = sshToken("anna@example.org");
    const rOk = await verify(annaTok);
    assert.equal(rOk.status, 0, rOk.stderr);
    assert.deepEqual([JSON.parse(rOk.stdout).scheme, JSON.parse(rOk.stdout).signer], ["ssh", "anna@example.org"]);
    // The same key under another principal's name: the payload names anna, so mallory's claim does not verify.
    const rOther = await verify({ ...annaTok, signer: "mallory@example.org" });
    assert.equal(rOther.status, 1);
    assert.match(rOther.stderr, /^attest-relay: rejected: ssh-keygen verify rejected signature/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("attest-relay.mjs starts ssh-keygen by its path in PATH, never from the current directory, and names the exit of one that prints nothing", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-planted-"));
  try {
    const { sshToken, verifyArgs } = await sshSigningKit(work);
    const planter = programPlanter(work);
    const tok = sshToken("anna@example.org");
    // In the current directory, reached by an empty and a relative entry: never started (it would accept every
    // signature), and the ssh-keygen of PATH verifies.
    const here = join(work, "here");
    const startedHere = planter.plant(here, "ssh-keygen");
    const r = await runModule(ATTEST_RELAY_SCRIPT, verifyArgs(tok), { cwd: here, env: { PATH: ["", ".", process.env.PATH || ""].join(delimiter), NODE_OPTIONS: planter.nodeOptions } });
    assert.equal(existsSync(startedHere), false, "an ssh-keygen of the current directory was started");
    assert.equal(r.status, 0, r.stderr);
    // A verifier that ends with no word: its exit is the reason. On macOS and Linux, one planted in a fixed entry of
    // PATH, started by its path; on Windows, the real ssh-keygen started without SystemRoot, which ends so.
    let silent;
    if (process.platform === "win32") {
      silent = await runModule(ATTEST_RELAY_SCRIPT, verifyArgs(tok), { env: { PATH: process.env.PATH || "" }, windowsVariables: false });
    } else {
      const bin = join(work, "bin");
      const startedBin = planter.plant(bin, "ssh-keygen", 255);
      silent = await runModule(ATTEST_RELAY_SCRIPT, verifyArgs(tok), { env: { PATH: [bin, process.env.PATH || ""].join(delimiter) } });
      assert.equal(existsSync(startedBin), true, "the ssh-keygen of the first entry of PATH was not started");
    }
    assert.equal(silent.status, 1, silent.stderr);
    assert.equal(silent.stderr, "attest-relay: rejected: ssh-keygen verify rejected signature: exit 255, nothing printed\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("a module given --base as a bare name finds base in the fixed entries of PATH, never in the current directory nor at or below the folder", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-base-by-name-"));
  try {
    const planter = programPlanter(work);
    const folder = join(work, "folder");
    writeMinimalFolder(folder);
    const empty = join(work, "empty");
    mkdirSync(empty);
    const diffWith = (/** @type {string[]} */ entries, /** @type {string} */ cwd, /** @type {Record<string, string>} */ vars = {}) =>
      runModule(COUNTERFACTUAL_SCRIPT, ["-C", folder, "--from", `dir:${folder}`, "--base", "base"], { cwd, env: { ...vars, PATH: entries.join(delimiter), NODE_OPTIONS: planter.nodeOptions } });
    // In the current directory, the folder, reached by an empty and a relative entry: never started, and none is found.
    const startedHere = planter.plant(folder, "base");
    const here = await diffWith(["", ".", empty], folder);
    assert.equal(existsSync(startedHere), false, "a base of the current directory was started");
    assert.equal(here.status, 3, here.stderr);
    assert.match(here.stderr, /^counterfactual-diff: base: base not started \(ENOENT\): base was not found in PATH /);
    // At or below the folder, in a fixed entry: refused, never started.
    const startedInside = planter.plant(join(folder, "bin"), "base");
    const inside = await diffWith([join(folder, "bin"), empty], work);
    assert.equal(existsSync(startedInside), false, "a base inside the folder was started");
    assert.equal(inside.status, 3, inside.stderr);
    assert.match(inside.stderr, /^counterfactual-diff: base: base not started \(EREFUSED\): base lies inside the folder, so it is not started: .*bin.base(\.exe)?; put a base outside the folder first in PATH\n$/);
    // In a fixed entry outside the folder: started by its path. (On Windows the planted base is a Node, which refuses
    // an option of base, such as --json, before its hook can write: its `bad option` line is then the sign it was started.)
    const outside = join(work, "tools");
    const startedOutside = planter.plant(outside, "base");
    const found = await diffWith([outside], work);
    const started = existsSync(startedOutside) || (process.platform === "win32" && /\bbase(\.exe)?: bad option/.test(found.stderr));
    assert.equal(started, true, `the base of PATH was not started: ${found.stderr}`);
    assert.equal(found.status, 3, found.stderr);
    if (process.platform !== "win32") assert.match(found.stderr, /printed no JSON/);
    // On Windows, an App Execution Alias (a file of %LOCALAPPDATA%\Microsoft\WindowsApps): refused, never started.
    if (process.platform === "win32") {
      const local = join(work, "local");
      const startedAlias = planter.plant(join(local, "Microsoft", "WindowsApps"), "base");
      const alias = await diffWith([join(local, "Microsoft", "WindowsApps")], work, { LOCALAPPDATA: local });
      assert.equal(existsSync(startedAlias) || /bad option/.test(alias.stderr), false, `an App Execution Alias was started: ${alias.stderr}`);
      assert.match(alias.stderr, /^counterfactual-diff: base: base not started \(EREFUSED\): base is an App Execution Alias of Windows, not a program: .*WindowsApps.base\.exe; put the program itself first in PATH\n$/);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("attest-relay.mjs --serve forwards a read, refuses an unapproved write, forwards an approved one and records it", { holds: ['B1.M22'] }, async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-relay-"));
  const { signWitnessCrypto } = await import("../contrib/attest-relay.mjs");
  const keys = ed25519KeyFiles(work);
  const signedTok = signWitnessCrypto({ op: "keep", expect: WITNESS, privateKeyPem: keys.privatePem, signer: "alice@atelier" });
  const bench = await startRelayBench(work, { publicKeyPem: keys.publicPem });
  try {
    const resRead = await bench.call({ name: "at", arguments: { address: "." } });
    assert.equal(resRead.status, 200);
    assert.equal((await resRead.json()).result.forwarded, "at");

    const write = { name: "keep", arguments: { edits: '["start","X"]\n', witness: WITNESS } };
    const resBlocked = await bench.call(write);
    assert.equal(resBlocked.status, 403);
    assert.equal(bench.upstream.requests.length, 1, "a write with no approval never reaches the upstream");

    const resAllowed = await bench.call({ ...write, _meta: { attestation: signedTok } });
    assert.equal(resAllowed.status, 200);
    assert.equal(bench.upstream.requests.length, 2);
    const logLines = readFileSync(bench.auditLogPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(logLines.length, 1);
    assert.deepEqual(
      [logLines[0].schema, logLines[0].signer, logLines[0].expect, logLines[0].nonce, logLines[0].not_after],
      ["base.attest-log.v2", "alice@atelier", WITNESS, signedTok.nonce, signedTok.not_after],
    );
    assert.match(logLines[0].key, /^sha256:[0-9a-f]{64}$/);
  } finally {
    await bench.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("attest-relay.mjs --serve checks the configured --origin of a passkey whatever the Origin header of the request", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-origin-"));
  const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const bench = await startRelayBench(work, {
    publicKeyPem: pair.publicKey.export({ type: "spki", format: "pem" }),
    rpId: "approve.example",
    origin: "https://approve.example",
  });
  const runCall = (attestation) => ({ name: "run", arguments: { address: "kitchen/order", expect: RUN_WITNESS }, _meta: { attestation } });
  try {
    const evil = await passkeyToken({ privateKey: pair.privateKey, origin: "https://evil.example", rpId: "approve.example" });
    for (const headers of [{}, { Origin: "null" }]) {
      const res = await bench.call(runCall(evil), headers);
      assert.equal(res.status, 403, `a passkey of another origin, Origin header ${JSON.stringify(headers)}`);
      assert.equal((await res.json()).error.message, "Attestation refused for run: WebAuthn origin https://evil.example is not https://approve.example");
    }
    assert.equal(bench.upstream.requests.length, 0);
    const good = await passkeyToken({ privateKey: pair.privateKey, origin: "https://approve.example", rpId: "approve.example" });
    assert.equal((await bench.call(runCall(good))).status, 200);
    assert.equal(bench.upstream.requests.length, 1);
  } finally {
    await bench.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("attest-relay.mjs gates every tool that is not read-only, binds a call with no witness to its arguments, blocks DNS rebinding", { holds: ["B1.M22"] }, async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-gate-"));
  const { approvalSubject, signWitnessCrypto } = await import("../contrib/attest-relay.mjs");
  const keys = ed25519KeyFiles(work);
  const bench = await startRelayBench(work, { publicKeyPem: keys.publicPem });
  try {
    // A Host of another name, as DNS rebinding sends, is refused 403 before the upstream is reached.
    const rebindStatus = await new Promise((resolve, reject) => {
      const req = http.request(
        `${bench.url()}/mcp`,
        { method: "POST", headers: { Host: "evil.rebind.attacker", "Content-Type": "application/json" } },
        (res) => {
          res.resume();
          res.on("end", () => resolve(res.statusCode));
        },
      );
      req.on("error", reject);
      req.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    });
    assert.equal(rebindStatus, 403, "DNS rebinding Host must be rejected with 403");

    // `test`, `undo`, an exposed tool, a name the relay has never heard of, and the tools of CP6 the server no longer
    // offers: each needs an approval.
    for (const name of ["test", "undo", "tool_calc", "put", "impact", "packages", "apply", "apply_write"]) {
      const res = await bench.call({ name, arguments: {} });
      assert.equal(res.status, 403, `${name} with no approval`);
    }
    assert.equal(bench.upstream.requests.length, 0);
    // A call that takes no witness is approved for its arguments, in any key order.
    const args = { quantity: "3", item: "soup" };
    const subject = approvalSubject("tool_calc", args).subject;
    assert.equal(subject, approvalSubject("tool_calc", { item: "soup", quantity: "3" }).subject);
    const tok = signWitnessCrypto({ op: "tool_calc", expect: subject, privateKeyPem: keys.privatePem, signer: "ops" });
    assert.equal((await bench.call({ name: "tool_calc", arguments: { ...args, quantity: "30" }, _meta: { attestation: tok } })).status, 403);
    assert.equal((await bench.call({ name: "tool_calc", arguments: args, _meta: { attestation: tok } })).status, 200);
    // run and keep must carry the witness of what the person was shown.
    const noWitness = await bench.call({ name: "run", arguments: { address: "x" } });
    assert.equal((await noWitness.json()).error.message, "Attestation refused for run: run needs arguments.expect, the witness of a preview: preview first");
    // One JSON-RPC object per request: a batch is refused whole.
    const batch = await bench.post(JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "run", arguments: { expect: RUN_WITNESS } } }]));
    assert.equal(batch.status, 400);
    assert.equal(bench.upstream.requests.length, 1);
  } finally {
    await bench.close();
    rmSync(work, { recursive: true, force: true });
  }
});

// A second signature over the same payload, derived from a first one without the private key:
// `s` becomes `n - s` (n is the order of P-256). Both verify, and their bytes differ.
function malleateP256Signature(derSignature) {
  const order = BigInt("0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551");
  const readInteger = (offset) => {
    assert.equal(derSignature[offset], 0x02, "DER integer expected");
    const length = derSignature[offset + 1];
    const end = offset + 2 + length;
    return [BigInt(`0x${derSignature.subarray(offset + 2, end).toString("hex")}`), end];
  };
  const writeInteger = (value) => {
    let hex = value.toString(16);
    if (hex.length % 2) hex = `0${hex}`;
    let bytes = Buffer.from(hex, "hex");
    if (bytes[0] & 0x80) bytes = Buffer.concat([Buffer.from([0]), bytes]);
    return Buffer.concat([Buffer.from([0x02, bytes.length]), bytes]);
  };
  assert.equal(derSignature[0], 0x30, "DER sequence expected");
  const [r, afterR] = readInteger(2);
  const [s] = readInteger(afterR);
  const sequence = (body, longLength) =>
    Buffer.concat([Buffer.from(longLength ? [0x30, 0x81, body.length] : [0x30, body.length]), body]);
  return {
    highS: sequence(Buffer.concat([writeInteger(r), writeInteger(order - s)]), false),
    reEncoded: sequence(Buffer.concat([writeInteger(r), writeInteger(s)]), true),
  };
}

await test("attest-relay.mjs lets one approval run once, across a restart, and a malleated P-256 signature of a used one is refused", { holds: ['B1.M22'] }, async () => {
  const { signWitnessCrypto, verifyAttestationToken } = await import("../contrib/attest-relay.mjs");
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-replay-"));
  const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const privPem = pair.privateKey.export({ type: "pkcs8", format: "pem" });
  const pubPem = pair.publicKey.export({ type: "spki", format: "pem" });
  const witness = `r3:${"1".repeat(WITNESS_DIGITS)}`;
  const auditDir = join(work, "audit");
  const bench = await startRelayBench(work, { publicKeyPem: pubPem, auditLogPath: join(auditDir, "attest.jsonl") });
  const runWith = (attestation) => bench.call({ name: "run", arguments: { address: "kitchen/order", expect: witness }, _meta: { attestation } });
  const auditLines = () => readFileSync(bench.auditLogPath, "utf8").trim().split("\n").length;
  try {
    const token = signWitnessCrypto({ op: "run", expect: witness, privateKeyPem: privPem, signer: "ops" });
    const variants = malleateP256Signature(Buffer.from(token.signature, "base64"));
    const highSToken = { ...token, signature: variants.highS.toString("base64") };
    const reEncodedToken = { ...token, signature: variants.reEncoded.toString("base64") };

    // The attack is real: the derived signature verifies, and its bytes (so its receipt) differ.
    const first = verifyAttestationToken(token, { expectedOp: "run", expectedWitness: witness, publicKeyPem: pubPem });
    const derived = verifyAttestationToken(highSToken, { expectedOp: "run", expectedWitness: witness, publicKeyPem: pubPem });
    assert.equal(first.ok, true);
    assert.equal(derived.ok, true, "a high-S signature of the same payload verifies under the same key");
    assert.notEqual(derived.receipt, first.receipt);

    // An approval that cannot be recorded forwards nothing and stays unused.
    const unrecorded = await runWith(token);
    assert.equal(unrecorded.status, 500);
    assert.ok((await unrecorded.json()).error.message.includes("audit log"));
    assert.equal(bench.upstream.requests.length, 0);

    mkdirSync(auditDir);
    assert.equal((await runWith(token)).status, 200);
    assert.equal(bench.upstream.requests.length, 1);
    assert.equal(auditLines(), 1);

    // The runtime refuses a DER signature with a long-form length outright; the other two verify and are replays.
    const replayed = "Attestation refused for run: this approval was already used (replay refused); sign a new approval";
    const malformed = "Attestation refused for run: cryptographic signature verification failed";
    for (const [what, used, message] of [["the same", token, replayed], ["a high-S", highSToken, replayed], ["a re-encoded", reEncodedToken, malformed]]) {
      const res = await runWith(used);
      assert.equal(res.status, 403, `${what} signature of a used approval must be refused`);
      assert.equal((await res.json()).error.message, message, what);
    }
    assert.equal(bench.upstream.requests.length, 1, "a used approval never reaches the upstream again");
    assert.equal(auditLines(), 1, "a refused replay writes no audit line");

    // The same approval after a restart: the audit log remembers it.
    await bench.restart();
    assert.equal((await runWith(token)).status, 403, "a used approval is refused after a restart");
    // A new approval of the same run on the same witness is another approval: a second run of the same call.
    const again = signWitnessCrypto({ op: "run", expect: witness, privateKeyPem: privPem, signer: "ops" });
    assert.equal((await runWith(again)).status, 200);
    assert.equal(bench.upstream.requests.length, 2);
  } finally {
    await bench.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("attest-relay.mjs --serve needs an audit log it can read and a key it accepts, and says which", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-start-"));
  try {
    const keys = ed25519KeyFiles(work);
    const serve = (...extra) => runModule(ATTEST_RELAY_SCRIPT, ["--serve", "--upstream", "http://127.0.0.1:9", ...extra]);
    const noLog = await serve("--pubkey", keys.pubPemPath);
    assert.equal(noLog.status, 2);
    assert.match(noLog.stderr, /^attest-relay: usage: --serve requires --upstream <http:\/\/127\.0\.0\.1:port>, --audit-log <file> \(where used approvals are kept\)/);
    const badLog = join(work, "bad.jsonl");
    writeFileSync(badLog, `{"schema":"base.attest-log.v1","op":"run"}\nnot json\n`, "utf8");
    const brokenLog = await serve("--pubkey", keys.pubPemPath, "--audit-log", badLog);
    assert.equal(brokenLog.status, 2);
    assert.equal(
      brokenLog.stderr,
      `attest-relay: input: relay not started: audit log ${badLog} line 2 is not an approval record of base.attest-log.v2; repair the line or move the file aside\n`,
    );
    // An RSA key would be verified with a digest the relay does not name; it is refused before any token is read.
    const rsaPath = join(work, "rsa.pub");
    writeFileSync(rsaPath, generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ type: "spki", format: "pem" }), "utf8");
    const rsa = await serve("--pubkey", rsaPath, "--audit-log", join(work, "audit.jsonl"));
    assert.equal(rsa.status, 2);
    assert.equal(rsa.stderr, `attest-relay: input: public key ${rsaPath} not usable: the public key is rsa; only Ed25519 and ECDSA P-256 keys are accepted\n`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("attest-relay.mjs checks the relying party and the origin when the relay names them, and reports unreadable input", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-attest-rp-"));
  try {
    const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const pubPath = join(work, "passkey.pub");
    writeFileSync(pubPath, pair.publicKey.export({ type: "spki", format: "pem" }), "utf8");
    const witness = `r3:${"7".repeat(WITNESS_DIGITS)}`;
    const token = JSON.stringify({
      ...(await passkeyToken({ privateKey: pair.privateKey, expect: witness, origin: "https://studio.example", rpId: "studio.example" })),
      // What the token says of its own relying party is not read.
      rpId: "attacker.example",
    });
    const verify = (...extra) =>
      runModule(ATTEST_RELAY_SCRIPT, ["--verify", "--op", "run", "--expect", witness, "--token", token, "--pubkey", pubPath, ...extra]);

    assert.equal((await verify()).status, 0);
    assert.equal((await verify("--rp-id", "studio.example", "--origin", "https://studio.example")).status, 0);
    const wrongRp = await verify("--rp-id", "other.example");
    assert.equal(wrongRp.status, 1);
    assert.ok(wrongRp.stderr.includes("relying party other.example"), wrongRp.stderr);
    const wrongOrigin = await verify("--origin", "https://other.example");
    assert.equal(wrongOrigin.status, 1);
    assert.ok(wrongOrigin.stderr.includes("origin https://studio.example is not https://other.example"), wrongOrigin.stderr);

    const base = ["--verify", "--op", "run", "--expect", witness, "--pubkey", pubPath, "--token"];
    const missingFile = await runModule(ATTEST_RELAY_SCRIPT, [...base, join(work, "absent.json")]);
    assert.equal(missingFile.status, 2);
    assert.ok(missingFile.stderr.startsWith("attest-relay: input: token file "), missingFile.stderr);
    const notJson = await runModule(ATTEST_RELAY_SCRIPT, [...base, "{not json"]);
    assert.equal(notJson.status, 2);
    assert.ok(notJson.stderr.startsWith("attest-relay: input: --token value is not JSON"), notJson.stderr);
    const missingKey = await runModule(ATTEST_RELAY_SCRIPT, ["--sign", "--op", "run", "--expect", witness, "--key", join(work, "absent.pem")]);
    assert.equal(missingKey.status, 2);
    assert.ok(missingKey.stderr.startsWith("attest-relay: input: private key "), missingKey.stderr);
    for (const r of [missingFile, notJson, missingKey]) {
      assert.ok(!/\n\s+at /.test(r.stderr), `no stack trace expected: ${r.stderr}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

await test("contrib/lib/cli.mjs keeps `cause` standard, and a word that takes a value refuses an option in its place", async () => {
  const { Failure, readWords } = await import("../contrib/lib/cli.mjs");
  const failure = new Failure(3, "network", "no answer");
  assert.equal(failure.kind, "network");
  assert.equal(failure.cause, undefined, "cause is the standard member, for the error underneath");

  // `--repo --dry-run`: the repository is missing, and the switch must not become its name.
  const r = await runModule(SYNC_SCRIPT, ["-C", HUT_EXAMPLE, "--tracker", "github", "--repo", "--dry-run"], {
    env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-token" },
  });
  assert.equal(r.status, 2, r.stderr);
  assert.equal(r.stderr, "sync-feedback: usage: missing value for --repo (--dry-run is an option)\n");
  assert.equal(r.stdout, "");
  assert.throws(() => readWords(["--from", "-C"], { "--from": "value", "-C": "value" }), (err) => err instanceof Failure && err.code === 2);

  // A sentence may start with `--`: the request of find-bm25f is a text.
  const sentence = await runModule(BM25F_SCRIPT, ["--request", "-- order food"], { stdin: LODGE_FACTS });
  assert.equal(sentence.status, 0, sentence.stderr);
});

await test("every module refuses a word that does not apply to what was asked, with code 2", async () => {
  const cases = [
    [ATTEST_RELAY_SCRIPT, ["--verify", "--port", "8500"], "attest-relay: usage: --port applies to --serve only\n"],
    [ATTEST_RELAY_SCRIPT, ["--verify", "--upstream", "http://127.0.0.1:9"], "attest-relay: usage: --upstream applies to --serve only\n"],
    [ATTEST_RELAY_SCRIPT, ["--sign", "--pubkey", "key.pub"], "attest-relay: usage: --pubkey applies to --verify and --serve only\n"],
    [ATTEST_RELAY_SCRIPT, ["--serve", "--key", "key.pem"], "attest-relay: usage: --key applies to --sign only\n"],
    [CI_IMPACT_SCRIPT, ["-C", HUT_EXAMPLE, "--from", "dir:x", "--repo", "o/r"], "ci-impact: usage: --repo does not apply without --post-github-pr\n"],
    [CI_IMPACT_SCRIPT, ["-C", HUT_EXAMPLE, "--from", "dir:x", "--site", "http://127.0.0.1:9"], "ci-impact: usage: --site does not apply without --post-github-pr\n"],
    [COUNTERFACTUAL_SCRIPT, ["-C", HUT_EXAMPLE, "--from", "dir:x", "--json", "--lang", "fr"], "counterfactual-diff: usage: --lang does not apply with --json\n"],
    [CONV_SCRIPT, ["--selftest", "--max-turns", "3"], "conversation-adapter: usage: --max-turns does not apply with --selftest\n"],
    [
      SYNC_SCRIPT,
      ["-C", HUT_EXAMPLE, "--tracker", "github", "--repo", "o/r", "--issue-type", "Bug"],
      "sync-feedback: usage: --user, --project, --issue-type and --team do not apply to github\n",
    ],
  ];
  for (const [script, args, stderr] of cases) {
    const r = await runModule(script, args, { env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-token" } });
    assert.equal(r.status, 2, `${basename(script)} ${args.join(" ")}: ${r.stderr}`);
    assert.equal(r.stderr, stderr);
    assert.equal(r.stdout, "");
  }
});

await test("sync-feedback.mjs ends with code 2 on a folder the program does not read, and names it", async () => {
  const absent = join(tmpdir(), `base-test-absent-${process.pid}-${Date.now()}`);
  const r = await runModule(SYNC_SCRIPT, ["-C", absent, "--tracker", "github", "--repo", "o/r", "--dry-run"], {
    env: { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-token" },
  });
  assert.equal(r.status, 2, r.stderr);
  assert.ok(r.stderr.startsWith("sync-feedback: not read: "), r.stderr);
  assert.ok(r.stderr.includes(absent), `the refusal names the folder: ${r.stderr}`);
  assert.equal(r.stderr.split("\n").length, 2, "one line");
});

await test("sync-feedback.mjs creates Jira issues of the type --issue-type, Task when absent", async () => {
  const work = mkdtempSync(join(tmpdir(), "base-test-jira-type-"));
  const jira = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.method === "POST") res.end(JSON.stringify({ key: "OPS-1" }));
    else res.end(JSON.stringify({ issues: [] }));
  });
  try {
    for (const [extra, type] of [[[], "Task"], [["--issue-type", "Bug"], "Bug"]]) {
      // A new folder each time: an item with no issue, so that the sync creates one.
      const root = join(work, `folder-${type}`);
      mkdirSync(join(root, "feedback"), { recursive: true });
      writeFileSync(join(root, "feedback", "AGENTS.md"), "# Feedback\n", "utf8");
      writeFileSync(
        join(root, "feedback", "fb-20261122-3333-door.md"),
        "---\nid: fb-20261122-3333\nreported: 2026-11-22\nreporter: Anna\nseverity: low\nstatus: open\n---\n# The door sticks\n\nIt sticks.\n",
        "utf8",
      );
      const r = await runModule(
        SYNC_SCRIPT,
        ["-C", root, "--tracker", "jira", "--site", jira.url, "--user", "ops", "--project", "OPS", "--base", FEEDBACK_STUB, ...extra],
        { env: { PATH: process.env.PATH || "", JIRA_API_TOKEN: "jira-token" } },
      );
      assert.equal(r.status, 0, r.stderr);
      const created = jira.requests.filter((q) => q.method === "POST" && q.url === "/rest/api/3/issue").at(-1);
      assert.ok(created, `no issue created: ${r.stdout}`);
      assert.equal(created.jsonBody.fields.issuetype.name, type);
    }
  } finally {
    await jira.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("sync-feedback.mjs never starts a git planted in the folder, whether PATH reaches it by an empty, a relative or a fixed entry", async () => {
  if (process.platform === "win32") skip(PLANTED_GIT_POSIX);
  const work = mkdtempSync(join(tmpdir(), "base-test-planted-git-"));
  const jira = await startMockServer((/** @type {any} */ req, /** @type {any} */ res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.method === "POST") res.end(JSON.stringify({ key: "OPS-1" }));
    else res.end(JSON.stringify({ issues: [] }));
  });
  const marker = join(work, "planted-git-started");
  const plant = (/** @type {string} */ dir) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "git"), `#!/bin/sh\necho "$0" >> ${shellWord(marker)}\nexit 0\n`, "utf8");
    chmodSync(join(dir, "git"), 0o755);
  };
  const started = () => (existsSync(marker) ? readFileSync(marker, "utf8") : "");
  try {
    const root = join(work, "folder");
    mkdirSync(join(root, "feedback"), { recursive: true });
    writeFileSync(join(root, "feedback", "AGENTS.md"), "# Feedback\n", "utf8");
    writeFileSync(
      join(root, "feedback", "fb-20261122-3333-door.md"),
      "---\nid: fb-20261122-3333\nreported: 2026-11-22\nreporter: Anna\nseverity: low\nstatus: open\n---\n# The door sticks\n\nIt sticks.\n",
      "utf8",
    );
    const sync = (/** @type {string} */ pathValue) =>
      runModule(SYNC_SCRIPT, ["-C", root, "--tracker", "jira", "--site", jira.url, "--user", "ops", "--project", "OPS", "--base", FEEDBACK_STUB, "--dry-run"], {
        cwd: root,
        env: { PATH: pathValue, JIRA_API_TOKEN: "jira-token" },
      });
    // In the current directory, reached by an empty and a relative entry: both are skipped.
    plant(root);
    const r = await sync(["", ".", process.env.PATH || ""].join(delimiter));
    assert.equal(started(), "", "a git of the current directory was started");
    assert.equal(r.status, 0, r.stderr);
    // At or below the folder, in a fixed entry: code 2, one line, never started.
    plant(join(root, "bin"));
    const inside = await sync([join(root, "bin"), process.env.PATH || ""].join(delimiter));
    assert.equal(started(), "", "a git inside the folder was started");
    assert.equal(inside.status, 2, inside.stderr);
    assert.match(inside.stderr, /^sync-feedback: input: git lies inside the folder, so it is not started: .*bin.git; put a git outside the folder first in PATH\n$/);
  } finally {
    await jira.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("conversation-adapter.mjs answers only events of the table, and gives the model the start of a large file", async () => {
  const { answerLine, validateEvents } = await import("../contrib/conversation-adapter.mjs");
  assert.equal(answerLine([["replied", null, "ok"]], "m"), '{"events":[["replied",null,"ok"]],"module_id":"m"}\n');
  // A session that reached --max-turns may have no event at all; it is still an answer.
  assert.equal(validateEvents([]), true);
  assert.throws(
    () => answerLine([["opened", 3, null]], "m"),
    (err) => err.code === 3 && err.kind === "internal",
  );

  const work = mkdtempSync(join(tmpdir(), "base-test-conv-large-"));
  const folder = join(work, "hut");
  mkdirSync(folder);
  writeFileSync(join(folder, "AGENTS.md"), "# Hut\nBASE: 2.0.\n", "utf8");
  // Ten MiB of text whose cut falls inside a character of two bytes.
  const size = 10 * 1024 * 1024;
  writeFileSync(join(folder, "log.txt"), `${"a".repeat(256 * 1024 - 1)}é${"b".repeat(size - 256 * 1024 - 1)}`, "utf8");
  let turn = 0;
  const server = await startMockServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    turn++;
    const message =
      turn === 1
        ? { role: "assistant", content: null, tool_calls: [{ id: "t1", type: "function", function: { name: "read_file", arguments: '{"path":"log.txt"}' } }] }
        : { role: "assistant", content: "Read." };
    res.end(JSON.stringify({ choices: [{ message }] }));
  });
  try {
    const r = await runModule(CONV_SCRIPT, ["--base", CONVERSATION_STUB], {
      stdin: JSON.stringify({ module: "conversation", form: 1, folder, request: "Read the log", address: "." }) + "\n",
      env: { PATH: process.env.PATH || "", BASE_LLM_BASE_URL: server.url, BASE_LLM_API_KEY: "k", BASE_LLM_MODEL: "m" },
    });
    assert.equal(r.status, 0, r.stderr);
    const toolText = server.requests[1].jsonBody.messages.find((m) => m.role === "tool").content;
    assert.ok(Buffer.byteLength(toolText, "utf8") < 256 * 1024 + 200, `the model got ${Buffer.byteLength(toolText, "utf8")} bytes`);
    assert.ok(toolText.endsWith(`\n[cut: the file holds ${size} bytes; the first ${256 * 1024 - 1} are shown]`), toolText.slice(-120));
    assert.ok(!toolText.includes("�"), "no character is split");
  } finally {
    await server.close();
    rmSync(work, { recursive: true, force: true });
  }
});

await test("lib/model.mjs and lib/net.mjs: the provider's error said, one meaning of the base URL, JSON after prose, a bounded answer", async () => {
  let status = 200;
  let body = "";
  const server = await startMockServer((req, res) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(body);
  });
  const finding = JSON.stringify({ module: "finding", form: 1, request: "order food", facts: LODGE_FACTS }) + "\n";
  const env = (base = server.url) => ({ PATH: process.env.PATH || "", BASE_LLM_BASE_URL: base, BASE_LLM_API_KEY: "secret-key-1", BASE_LLM_MODEL: "m" });
  const openAi = (content) => JSON.stringify({ choices: [{ message: { content } }] });
  try {
    // A refusal of the provider names what it said, with the key removed, on one line.
    status = 400;
    body = JSON.stringify({ error: { message: "The model `m` does not exist.\nKey secret-key-1 is fine." } });
    const refused = await runModule(FIND_LLM_SCRIPT, [], { stdin: finding, env: env() });
    assert.equal(refused.status, 3);
    assert.equal(refused.stderr, "find-llm: http: 400: The model `m` does not exist. Key <key> is fine.\n");

    // A base URL that ends with /v1 reaches /v1/messages in the Anthropic protocol, not /v1/v1/messages.
    status = 200;
    body = JSON.stringify({ content: [{ type: "text", text: "[17]" }] });
    const anthropic = await runModule(FIND_LLM_SCRIPT, ["--protocol", "anthropic"], { stdin: finding, env: env(`${server.url}/v1`) });
    assert.equal(anthropic.status, 0, anthropic.stderr);
    assert.equal(server.requests.at(-1).url, "/v1/messages");

    // Prose with brackets before the answer, and numbers quoted as strings.
    for (const [content, found] of [
      ["see [the list] below: [17]", ["kitchen/order-food"]],
      ["[1 of 3 fit: [17, 18]", ["kitchen/order-food", "kitchen/plan-menu"]],
      ['["17", "18"]', ["kitchen/order-food", "kitchen/plan-menu"]],
    ]) {
      body = openAi(content);
      const r = await runModule(FIND_LLM_SCRIPT, [], { stdin: finding, env: env() });
      assert.equal(r.status, 0, `${content}: ${r.stderr}`);
      assert.deepEqual(JSON.parse(r.stdout).found, found, content);
    }
    const { firstJsonValue } = await import("../contrib/lib/model.mjs");
    assert.deepEqual(firstJsonValue('notes {draft} then {"edits":[]}', "{"), { edits: [] });

    // An answer larger than the bound is not read to its end.
    body = openAi(`[17] ${"x".repeat(33 * 1024 * 1024)}`);
    const large = await runModule(FIND_LLM_SCRIPT, [], { stdin: finding, env: env() });
    assert.equal(large.status, 3, large.stderr);
    assert.equal(large.stderr, "find-llm: reply: answer larger than 32 MiB, not read\n");
  } finally {
    await server.close();
  }
});

await test("find-bm25f.mjs takes a table for what the facts write, an information object with a Table field line, and links its rows to it", () => {
  const lines = [["base", "2.0", "16.0.0"], ["part", ".", null, "Hut", "2.0", 1, 10, "sha256:p0", "sha256:p1"],
    ["object", "w", "way", ".", "AGENTS.md", 1, 2, "a guest books", "sha256:w"], ["object", "o", "way", ".", "AGENTS.md", 3, 4, "a guest leaves", "sha256:o"],
    ["object", "t.md", "information", ".", "t.md", 1, 9, "", "sha256:f"], ["object", "t.md#tariff", "information", ".", "t.md", 1, 9, "Tariff", "sha256:t"],
    ["field", "t.md#tariff", "Table", "Party", 2], ["uses", "w", "t.md#tariff[club]"], ["state", "valid"]];
  const facts = lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
  assert.deepEqual(findFacts(facts, "tariff"), ["w"], "the way of working that uses a row of the table is found through it");
});

await test("find-bm25f.mjs links the rows of many tables to their table without comparing each row with every table", async () => {
  // Twenty thousand tables, each used by the way of working through one of its rows. Comparing every row address
  // with every table prefix took about 11 s here; one lookup per `[` takes a fraction of a second.
  const n = 20000;
  const lines = [["base", "2.0", "16.0.0"], ["part", ".", "", "Hut", "2.0", 1, 10, "sha256:p0", "sha256:p1"], ["object", "w", "way", ".", "AGENTS.md", 1, 2, "a way", "sha256:w"]];
  // A table is an `information` object with a `Table` field line.
  for (let i = 0; i < n; i++) lines.push(["object", `t.md#tab-${i}`, "information", ".", "t.md", i, i, "", "sha256:t"], ["field", `t.md#tab-${i}`, "Table", "r", i]);
  for (let i = 0; i < n; i++) lines.push(["uses", "w", `t.md#tab-${i}[r,1]`]);
  lines.push(["state", "valid"]);
  const facts = lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
  const t0 = Date.now();
  const scored = scoreFacts(facts, "tab 7");
  const ms = Date.now() - t0;
  assert.ok(ms < 4000, `scoreFacts over ${n} tables took ${ms} ms (bound 4000 ms; a scan of every table per row takes several times that)`);
  assert.equal(scored.docs.length, n + 2);
});

await test("counterfactual-diff.mjs spreads a walk cut by --limit over every key, escapes cell values, and tells no answer from a value", async () => {
  const { computeCounterfactualDiff, formatCounterfactualMarkdown } = await import("../contrib/counterfactual-diff.mjs");
  const work = mkdtempSync(join(tmpdir(), "base-test-cf-fair-"));
  const fees = (dFee) => {
    const rows = [];
    for (const zone of ["a", "b", "c", "d"]) {
      for (const season of ["x", "y", "z", "else"]) rows.push(`| ${zone} | ${season} | ${zone === "d" ? dFee : 1} |`);
    }
    return [
      "# Fees", "", "## Season fee", "Table: Zone, Season", "Decides: Fee", "", "| Zone | Season | Fee |", "| --- | --- | --- |",
      ...rows, "| else | * | 0 |", "",
      "## Sentinel", "Table: Kind", "Decides: Word", "", "| Kind | Word |", "| --- | --- |",
      "| one | plain |", "| two | <unanswered> |", "| else | other |", "",
    ].join("\n");
  };
  try {
    const dirs = {};
    for (const [name, dFee] of [["before", 1], ["after", 2]]) {
      dirs[name] = join(work, name);
      mkdirSync(dirs[name]);
      writeFileSync(join(dirs[name], "AGENTS.md"), "# Shop\nBASE: 2.0.\n", "utf8");
      writeFileSync(join(dirs[name], "fees.md"), fees(dFee), "utf8");
    }
    const before = factsOf(dirs.before);
    const after = factsOf(dirs.after);

    // Only zone d changed. Twenty points, ten walked: the ten are spread over the zones, so zone d is reached.
    const cut = computeCounterfactualDiff(before, after, { table: "fees.md#season-fee", limit: 10 });
    const season = cut.tables[0];
    assert.equal(season.truncated, true);
    assert.equal(season.evaluated_points, 10);
    assert.equal(season.status, "flipped", JSON.stringify(season));
    assert.ok(season.witnesses.every((w) => w.inputs[0][1] === "d"), JSON.stringify(season.witnesses));

    // A row whose value is the text `<unanswered>`, against no row at all: a change, with null for the missing side.
    const noRowTwo = after.filter((l) => !(l[0] === "row" && l[1] === "fees.md#sentinel" && (l[4] === "two" || l[4] === "else")));
    const sentinel = computeCounterfactualDiff(before, noRowTwo, { table: "fees.md#sentinel" }).tables[0];
    const two = sentinel.witnesses.find((w) => w.inputs[0][1] === "two");
    assert.ok(two, JSON.stringify(sentinel));
    assert.deepEqual(two.changes, [{ column: "Word", before: "<unanswered>", after: null }]);

    // A cell value with backticks and a mention stays inside its code span.
    const text = formatCounterfactualMarkdown({
      compared: true,
      reason: null,
      tables: [{
        address: "fees.md#x",
        status: "flipped",
        evaluated_points: 1,
        truncated: false,
        flips_count: 1,
        incompatible: null,
        witnesses: [{ inputs: [["K", "v"]], before_line: 3, after_line: null, changes: [{ column: "W", before: "`x` @octocat", after: null }] }],
      }],
    });
    assert.ok(text.includes("  - `[K=v]`: W: `` `x` @octocat `` -> *no row* (L3 -> none)"), text);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});


await test("studio-cothinker/backend.mjs refuses a before that is present and is no list, with code 2 and no call", async () => {
  const server = await startMockServer((/** @type {any} */ req, /** @type {any} */ res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "{}" } }] }));
  });
  try {
    const env = { PATH: process.env.PATH || "", BASE_LLM_BASE_URL: server.url, BASE_LLM_API_KEY: "co-key", BASE_LLM_MODEL: "co-model" };
    const ask = { form: 1, ask: "Shorter?", address: "prices.md", kind: "information", text: "Deposit is 50%." };
    for (const before of ["x", null, { ask: "a", reply: "b" }]) {
      const r = await runModule(COTHINKER_BACKEND, ["--protocol", "openai"], { stdin: JSON.stringify({ ...ask, before }) + "\n", env });
      assert.equal(r.status, 2, `before ${JSON.stringify(before)}: ${r.stderr}`);
      assert.equal(r.stderr, "studio-cothinker: input: before must be an array of {ask: string, reply: string}\n");
    }
    assert.equal(server.requests.length, 0, "a refused request calls no model");
    const none = await runModule(COTHINKER_BACKEND, ["--protocol", "openai"], { stdin: JSON.stringify(ask) + "\n", env });
    assert.equal(none.status, 0, none.stderr);
  } finally {
    await server.close();
  }
});

// The script of panel.html, run in the fake document of test/lib/fake-dom.mjs with the elements of its markup. The
// timers of the panel are held, never run, so a wait never ends by itself; `init(port)` sends Studio's init message,
// `ask(text)` types and presses Ask, and `settle()` lets the panel run to its next wait.
function loadPanel() {
  const html = readFileSync(COTHINKER_PANEL, "utf8");
  const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
  /** @type {any} */
  const context = {};
  /** @type {any} */
  const doc = installFakeDom(context);
  for (const m of html.matchAll(/<([a-z0-9]+)\b[^>]*\bid="([^"]+)"/g)) {
    const el = doc.createElement(m[1]);
    el.setAttribute("id", m[2]);
    doc.body.appendChild(el);
  }
  const parent = {};
  /** @type {Array<(event: any) => void>} */
  const listeners = [];
  /** @type {Map<number, { fn: () => void, ms: number }>} */
  const timers = new Map();
  let nextTimer = 1;
  Object.assign(context, {
    console,
    window: { parent, addEventListener: (/** @type {string} */ type, /** @type {(event: any) => void} */ fn) => type === "message" && listeners.push(fn) },
    setTimeout: (/** @type {() => void} */ fn, /** @type {number} */ ms) => {
      timers.set(nextTimer, { fn, ms });
      return nextTimer++;
    },
    clearTimeout: (/** @type {number} */ id) => timers.delete(id),
  });
  new vm.Script(code, { filename: COTHINKER_PANEL }).runInContext(vm.createContext(context));
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  return {
    doc,
    timers,
    settle,
    async init(/** @type {any} */ port) {
      for (const fn of listeners) fn({ source: parent, data: { type: "init", address: "prices.md", lang: "en" }, ports: [port] });
      await settle();
    },
    async ask(/** @type {string} */ text) {
      doc.getElementById("ask-input").value = text;
      doc.getElementById("ask-submit").click();
      for (let i = 0; i < 5; i++) await settle();
    },
  };
}

// A channel of Studio: what the panel posts is kept in `sent`; `answer` (when given) answers a message at once.
/** @param {((msg: any) => any) | null} [answer] @returns {any} */
function panelPort(answer = null) {
  /** @type {any} */
  const port = {
    sent: [],
    onmessage: null,
    postMessage(/** @type {any} */ msg) {
      port.sent.push(msg);
      const reply = answer && answer(msg);
      if (reply) queueMicrotask(() => port.onmessage({ data: { id: msg.id, ...reply } }));
    },
  };
  return port;
}

// Studio as the drawer meets it: the handshake answered, the thing read, and each request answered `reply <n>`.
/** @param {any} msg @returns {any} */
function studioAnswer(msg) {
  if (msg.op === "ext_call" && msg.payload.hello) return { ok: true, result: { module_id: "studio-cothinker openai:co-model", host: "localhost" } };
  if (msg.op === "read") return { ok: true, result: { result: { kind: "information", address: "prices.md", texts: [{ text: "Deposit is 50%." }] } } };
  if (msg.op === "ext_call") return { ok: true, result: { reply: `reply to ${msg.payload.ask}` } };
  return null;
}

await test("studio-cothinker/panel.html sends the last 20 turns with a request, never the whole conversation", async () => {
  const panel = loadPanel();
  const port = panelPort(studioAnswer);
  await panel.init(port);
  const historyCap = Number(readFileSync(COTHINKER_PANEL, "utf8").match(/const MAX_HISTORY_TURNS = (\d+);/)?.[1]);
  assert.ok(historyCap > 0, "panel.html holds no MAX_HISTORY_TURNS");
  const totalTurns = historyCap + 5;
  for (let n = 1; n <= totalTurns; n++) await panel.ask(`ask ${n}`);
  // The messages come from the panel's own realm: read through JSON, they compare as values of this one.
  /** @type {any[]} */
  const requests = JSON.parse(JSON.stringify(port.sent)).filter((/** @type {any} */ m) => m.op === "ext_call" && !m.payload.hello);
  assert.equal(requests.length, totalTurns, JSON.stringify(port.sent.map((/** @type {any} */ m) => m.op)));
  assert.deepEqual(requests[3].payload.before.map((/** @type {any} */ t) => t.ask), ["ask 1", "ask 2", "ask 3"]);
  const last = requests.at(-1).payload.before;
  assert.equal(last.length, historyCap);
  assert.deepEqual([last[0], last.at(-1)], [{ ask: "ask 5", reply: "reply to ask 5" }, { ask: "ask 24", reply: "reply to ask 24" }]);
});

await test("studio-cothinker/panel.html ends a call still waiting on the old channel when a second init brings a new one", async () => {
  const panel = loadPanel();
  // The first channel answers the handshake and then nothing: the read of the request waits on it.
  const first = panelPort((msg) => (msg.op === "ext_call" && msg.payload.hello ? studioAnswer(msg) : null));
  await panel.init(first);
  await panel.ask("Shorter?");
  assert.equal(first.sent.at(-1).op, "read");
  const waits = [...panel.timers.values()].filter((t) => t.ms === 30000).length;
  const second = panelPort(studioAnswer);
  await panel.init(second);
  for (let i = 0; i < 5; i++) await panel.settle();
  assert.equal(panel.doc.getElementById("status").textContent, "Communication with Studio failed.");
  assert.equal([...panel.timers.values()].filter((t) => t.ms === 30000).length, waits - 1, "the wait of the call on the old channel is still running");
  // The new channel carries the next request.
  await panel.ask("Shorter now?");
  assert.ok(second.sent.some((/** @type {any} */ m) => m.op === "ext_call" && m.payload.ask === "Shorter now?"), JSON.stringify(second.sent));
});

await test("studio-cothinker/panel.html waits for the model longer than Studio lets a backend run by default", () => {
  const html = readFileSync(COTHINKER_PANEL, "utf8");
  const wait = /const MODEL_WAIT_MS = (\d+);/.exec(html);
  assert.ok(wait, "panel.html holds no `const MODEL_WAIT_MS = <ms>;`");
  const saved = process.env.BASE_CONFIG;
  delete process.env.BASE_CONFIG;
  let limit;
  try {
    limit = loadConfig({ configPath: null, langFlag: null, standDir: tmpdir(), rootDir: null }).config.module_time_limit;
  } finally {
    if (saved !== undefined) process.env.BASE_CONFIG = saved;
  }
  assert.ok(Number(wait[1]) > limit * 1000, `MODEL_WAIT_MS ${wait[1]} ms of panel.html does not exceed module_time_limit ${limit} s of src/core/config.mjs: the drawer would give up before Studio ends the backend`);
});

finish();
