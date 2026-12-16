#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["cli"],"mechanism":["ranked-lexical-graph-finder","preview-then-write-edits"]},"title":{"en":"Contrib caller tests (`test/cases/contrib-modules.mjs`): no word of the earlier working state, ci-impact on change --from, sync-feedback through change and keep, the relay on the tools of this edition.","fr":"Tests des appelants de contrib (`test/cases/contrib-modules.mjs`): aucun mot de l'état de travail antérieur, ci-impact sur change --from, sync-feedback par change et keep, le relais sur les outils de cette édition."}}
// The modules of contrib/ on the commands of 2.0: `change --from` in place of `impact`,
// `change --edits -` then `keep <witness> --edits -` in place of `apply`, the calls of the conversation adapter as
// Part 1 states them, and the gated set of attest-relay on the tools of 2.0. Every case that runs a module runs it
// through test/fixtures/contrib-stubs/base-2-0.mjs, which refuses the words of draft 2 as the program refuses a word
// it does not know, and is the real dist/base.mjs for every other word: a module left on a word of draft 2 fails here.
//
//   node test/cases/contrib-modules.mjs

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { BASE_BIN, REPO_ROOT, createSuite, giveAgreement, track, useHermeticGit } from "../lib/harness.mjs";
import { markdownText } from "../../contrib/counterfactual-diff.mjs";
import { homeEnv } from "../../scripts/lib/private-home.mjs";
import { digestOfTool } from "../../src/core/allowances.mjs";
import { runWitness } from "../../src/core/run-clause.mjs";
import { loadState } from "../../src/core/sources.mjs";
import { isProposalWitness } from "../../src/core/witness.mjs";

useHermeticGit();
const { test, finish } = createSuite({ summary: "CONTRIB MODULES", source: new URL(import.meta.url), declares: /^await test\(/gm });

const CONTRIB = join(REPO_ROOT, "contrib");
const STUBS = join(REPO_ROOT, "test", "fixtures", "contrib-stubs");
const BASE_20 = join(STUBS, "base-2-0.mjs");
const FEEDBACK_STUB = join(STUBS, "feedback-base.mjs");
const CONVERSATION_STUB = join(STUBS, "conversation-base.mjs");
const HUT = join(REPO_ROOT, "examples", "mountain-hut");
const V3 = (/** @type {string} */ c) => `v3:${c.repeat(64)}`;
const R3 = (/** @type {string} */ c) => `r3:${c.repeat(64)}`;
// The form a witness had before it carried the whole SHA-256: 128 bits, no form of 2.0.
const V3_SHORT = `v3:${"a".repeat(32)}`;

/** @type {string[]} */
const dirs = [];
process.on("exit", () => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = (/** @type {string} */ prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(d);
  return d;
};

// A module run to its end with `env` alone (PATH when none is given) over the home, configuration and cache folders
// of this suite (homeEnv: the private home of test/lib/harness.mjs, which a module that starts `base` passes on),
// asynchronous so that the mock servers of this process answer while it runs, and bounded.
/**
 * @param {string} script @param {string[]} args
 * @param {{ env?: Record<string, string | undefined> | null, stdin?: string, timeoutMs?: number }} [options]
 * @returns {Promise<{ status: number | null, stdout: string, stderr: string }>}
 */
function runModule(script, args, { env = null, stdin = "", timeoutMs = 120000 } = {}) {
  /** @type {Record<string, string | undefined>} */
  const finalEnv = { ...homeEnv(), ...(env ?? { PATH: process.env.PATH || "" }) };
  if (process.platform === "win32") for (const k of ["SystemRoot", "TEMP", "TMP", "USERPROFILE"]) if (process.env[k]) finalEnv[k] = process.env[k];
  return new Promise((resolve, reject) => {
    const child = track(spawn(process.execPath, [script, ...args], { env: finalEnv, stdio: ["pipe", "pipe", "pipe"] }));
    /** @type {Buffer[]} */
    const out = [];
    /** @type {Buffer[]} */
    const err = [];
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`node ${basename(script)} ${args.join(" ")} did not end within ${timeoutMs / 1000} s`));
    }, timeoutMs);
    child.stdout.on("data", (/** @type {Buffer} */ c) => out.push(c));
    child.stderr.on("data", (/** @type {Buffer} */ c) => err.push(c));
    child.on("close", (/** @type {number | null} */ status) => {
      clearTimeout(timer);
      resolve({ status, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") });
    });
    child.stdin.end(stdin);
  });
}

// A server on 127.0.0.1 that records each request and its JSON body, and answers with `handler`.
/**
 * @param {(rec: any, res: http.ServerResponse) => void} handler
 * @returns {Promise<{ url: string, requests: any[], close: () => Promise<unknown> }>}
 */
function startMockServer(handler) {
  return new Promise((resolve) => {
    /** @type {any[]} */
    const requests = [];
    const server = http.createServer(async (req, res) => {
      let rawBody = "";
      for await (const chunk of req) rawBody += chunk;
      const rec = { method: req.method, url: req.url, headers: req.headers, jsonBody: rawBody ? JSON.parse(rawBody) : null };
      requests.push(rec);
      handler(rec, res);
    });
    server.listen(0, "127.0.0.1", () => {
      resolve({ url: `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (server.address()).port}`, requests, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

/** @param {string} dir @param {string[]} args @param {string} [input] */
const baseJson = (dir, args, input) => {
  const r = spawnSync(process.execPath, [BASE_BIN, "-C", dir, "--json", ...args], { encoding: "utf8", input });
  assert.ok(r.stdout.startsWith("{"), `base ${args.join(" ")} on ${dir} printed no JSON (exit ${r.status}): ${r.stdout}${r.stderr}`);
  return JSON.parse(r.stdout);
};

// -------------------------------------------------------------------------------------------------------------------
// The words of every module
// -------------------------------------------------------------------------------------------------------------------

// The files of contrib/ that these cases cover; contrib/gateway/ is the gateway unit's.
function contribFiles() {
  /** @type {string[]} */
  const files = [];
  const walk = (/** @type {string} */ dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory() && e.name !== "gateway") walk(p);
      else if (e.isFile() && /\.(mjs|md|html)$/.test(e.name)) files.push(p);
    }
  };
  walk(CONTRIB);
  return files;
}

await test("contrib/ names no command word or option of draft 2 in a call it makes or a command it shows", () => {
  /** @type {[RegExp, string][]} */
  const forbidden = [
    [/\bbase(?: -C \S+)? (?:impact|apply|packages|data|help)\b/, "a base command of draft 2"],
    [/\[\s*(?:"--json",\s*)?"(?:impact|apply|packages)"/, "a call of a word of draft 2"],
    [/\bimpact --from\b|\bapply --expect\b|\bapply -(?:\s|"|$)/, "an option of a word of draft 2"],
    [/--instructions\b|--allow-effect\b|check --report\b/, "an option withdrawn in 2.0"],
  ];
  /** @type {string[]} */
  const found = [];
  for (const file of contribFiles()) {
    readFileSync(file, "utf8").split("\n").forEach((line, n) => {
      for (const [re, what] of forbidden) if (re.test(line)) found.push(`${file.slice(REPO_ROOT.length + 1)}:${n + 1}: ${what}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(found, [], `contrib/ still speaks draft 2; say it in 2.0 words:\n${found.join("\n")}`);
});

await test("the stand-in base-2-0.mjs refuses the words of draft 2 as the program refuses an unknown word, and is the program otherwise", () => {
  const dir = tmp("base-contrib-stub-");
  cpSync(HUT, join(dir, "hut"), { recursive: true });
  const hut = join(dir, "hut");
  for (const words of [["impact", "--from", `dir:${hut}`], ["apply", "-"], ["packages"], ["data"], ["help"], ["check", "--report", "x"], ["at", "--instructions", "x"]]) {
    const r = spawnSync(process.execPath, [BASE_20, "-C", hut, ...words], { encoding: "utf8" });
    assert.equal(r.status, 2, words.join(" "));
    assert.match(r.stderr, /^refused: R01 unknown word: /, words.join(" "));
    const real = spawnSync(process.execPath, [BASE_BIN, "-C", hut, "bogus-word"], { encoding: "utf8" });
    assert.ok(real.stderr.startsWith("refused: R01 unknown word: This word is no operation, command, option or property here."), real.stderr);
  }
  const viaStub = spawnSync(process.execPath, [BASE_20, "-C", hut, "--json", "check"], { encoding: "utf8" });
  const direct = spawnSync(process.execPath, [BASE_BIN, "-C", hut, "--json", "check"], { encoding: "utf8" });
  assert.equal(viaStub.status, direct.status);
  assert.equal(viaStub.stdout, direct.stdout);
});

// -------------------------------------------------------------------------------------------------------------------
// ci-impact.mjs: change --from
// -------------------------------------------------------------------------------------------------------------------

// The hut, and a copy changed by a pull request: the code of its tool, a rule gained, a fact added, a table row
// changed, and a reference that names nothing (E302), which the ratchet stops.
function hutPair() {
  const work = tmp("base-contrib-ci-");
  const [before, after] = [join(work, "before"), join(work, "after")];
  for (const d of [before, after]) cpSync(HUT, d, { recursive: true });
  writeFileSync(join(after, "reception", "pricing-tools", "calc.mjs"), `${readFileSync(join(after, "reception", "pricing-tools", "calc.mjs"), "utf8")}// changed\n`);
  const policy = join(after, "policy.md");
  writeFileSync(policy, `${readFileSync(policy, "utf8").replace("| 8.. | 30 |", "| 8.. | 40 |")}\n## Pets\n\nDogs sleep in the boot room.\n`);
  const reception = join(after, "reception", "AGENTS.md");
  writeFileSync(reception, readFileSync(reception, "utf8").replace("## Ways of working", "### Quote prices\n\nAlways quote from [Missing](nowhere.md#x).\n\n## Ways of working"));
  return { before, after };
}

await test("ci-impact.mjs draws its summary from change --from: trust, reach, findings with the ratchet's verdict, things, needs, files", async () => {
  const { before, after } = hutPair();
  const truth = baseJson(after, ["change", "--from", `dir:${before}`]);
  assert.equal(truth.exit, 1, "the ratchet stops the pull request");
  const args = ["-C", after, "--from", `dir:${before}`, "--on", "2026-12-04", "--base", BASE_20];

  const md = await runModule(join(CONTRIB, "ci-impact.mjs"), args);
  assert.equal(md.status, 0, md.stderr);
  const text = md.stdout;
  assert.ok(text.includes("`base change --from dir:"), `the table names the 2.0 call: ${text}`);
  assert.ok(text.includes("**STOPPED**"), `the ratchet's verdict is in the table: ${text}`);
  assert.ok(text.includes("The ratchet stops this change (`new fault`)"), text);
  // Each difference that widens what can happen without a new yes, in the program's own sentence.
  const r = truth.result;
  assert.ok(r.trust.length > 0, "the code of a tool changed: a trust difference");
  for (const t of r.trust) assert.ok(text.includes(`- \`${t.class}\`: ${markdownText(t.text)}`), `trust entry ${t.class} missing: ${text}`);
  assert.ok(text.includes("**E302**") && text.includes("`nowhere.md#x`"), `the new finding is listed: ${text}`);
  const targets = r.reach.filter((/** @type {{ gained: string[] }} */ row) => row.gained.includes("reception#quote-prices")).length;
  assert.ok(targets > 0 && text.includes("**Rules newly delivered:**") && text.includes(`\`reception#quote-prices\`: ${targets} target(s)`), text);
  const t = r.things;
  assert.ok(text.includes(`- Things added: **${t.added.length}**, changed: **${t.changed.length}**, removed: **${t.removed.length}**, moved: **${t.moved.length}**.`), text);
  assert.ok(r.needs.length > 0 && text.includes(`- \`need\` digests changed: **${r.needs.length}** way(s) of working.`), text);
  for (const f of r.files) assert.ok(text.includes(`- \`${f.path}\`: +${f.added} -${f.removed}`), `file ${f.path}: ${text}`);
  assert.ok(text.includes("- Code changed: `reception/pricing-tools/calc.mjs`"), text);

  // --fail-on-failure ends with code 1 when the ratchet stops the change.
  const failing = await runModule(join(CONTRIB, "ci-impact.mjs"), [...args, "--fail-on-failure", "--format", "json"]);
  assert.equal(failing.status, 1, failing.stderr);
  const j = JSON.parse(failing.stdout);
  assert.equal(j.change_exit, 1);
  assert.equal(j.change.refused, "new fault");
  assert.equal(j.change.witness, null);
  assert.equal("impact" in j, false, "the JSON names the 2.0 result");

  // In French, with the house rules of French text.
  const fr = await runModule(join(CONTRIB, "ci-impact.mjs"), [...args, "--lang", "fr"]);
  assert.equal(fr.status, 0, fr.stderr);
  assert.ok(fr.stdout.includes("Le cliquet arrête ce changement (`new fault`)"), fr.stdout);
  assert.ok(fr.stdout.includes("**ARRÊTÉ**"), fr.stdout);
  assert.doesNotMatch(fr.stdout, /[\u2013\u2014\u00a0\u202f]| [:;!?]/, "French: no dash, no no-break space, no space before : ; ! ?");
});

await test("ci-impact.mjs from a facts text says that lines and files are not compared, and passes when the ratchet does", async () => {
  const work = tmp("base-contrib-ci-facts-");
  const [before, after] = [join(work, "before"), join(work, "after")];
  for (const d of [before, after]) cpSync(HUT, d, { recursive: true });
  const policy = join(after, "policy.md");
  writeFileSync(policy, readFileSync(policy, "utf8").replace("| 8.. | 30 |", "| 8.. | 40 |"));
  const factsFile = join(work, "before.facts");
  const facts = spawnSync(process.execPath, [BASE_BIN, "-C", before, "facts"], { encoding: "utf8" });
  writeFileSync(factsFile, facts.stdout);
  // The ratchet's verdict is the row of change and the JSON's change_exit. The copies are not agreed, so the hut's tool
  // examples, whose tool declares its Effect: line, are not run and `test` exits 1: that row is no part of this case.
  const r = await runModule(join(CONTRIB, "ci-impact.mjs"), ["-C", after, "--from", `facts:${factsFile}`, "--on", "2026-12-04", "--base", BASE_20]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`| \`base change --from facts:${factsFile}\` | **PASS** |`), r.stdout);
  const j = await runModule(join(CONTRIB, "ci-impact.mjs"), ["-C", after, "--from", `facts:${factsFile}`, "--on", "2026-12-04", "--base", BASE_20, "--format", "json"]);
  assert.equal(JSON.parse(j.stdout).change_exit, 0, j.stdout);
  assert.ok(r.stdout.includes("One of the two states is a facts text: the changed lines of each thing and the files are not compared."), r.stdout);
});

// -------------------------------------------------------------------------------------------------------------------
// sync-feedback.mjs: change --edits - then keep <witness> --edits -
// -------------------------------------------------------------------------------------------------------------------

/** @param {string} work @param {string} [name] */
function feedbackFolder(work, name = "folder") {
  const root = join(work, name);
  mkdirSync(join(root, "feedback"), { recursive: true });
  writeFileSync(join(root, "AGENTS.md"), "# Probe Co\nBASE: 2.0.\n\nA probe.\n", "utf8");
  writeFileSync(
    join(root, "feedback", "fb-20261122-aaaa-soup-cold.md"),
    "---\nid: fb-20261122-aaaa\nreported: 2026-11-22\nreporter: Anna\nseverity: high\nstatus: open\n---\n# Soup cold\n\nServed cold.\n",
    "utf8",
  );
  return root;
}

// A GitHub of one issue that creates the issues it is given.
async function startTracker() {
  const issues = [
    { number: 7, html_url: "https://github.com/Org/Repo/issues/7", title: "Bread stale", body: "Two days old.", state: "open", state_reason: null, created_at: "2026-11-23T08:00:00Z", user: { login: "bob" }, labels: [{ name: "base-feedback" }] },
  ];
  return startMockServer((/** @type {any} */ req, res) => {
    if (req.method === "POST" && req.url === "/repos/org/repo/issues") {
      const created = { number: 8, html_url: "https://github.com/Org/Repo/issues/8", title: req.jsonBody.title, body: req.jsonBody.body, state: "open", state_reason: null, created_at: "2026-11-24T08:00:00Z", user: { login: "bot" }, labels: req.jsonBody.labels.map((/** @type {string} */ name) => ({ name })) };
      issues.push(created);
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify(created));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(req.method === "GET" ? issues : {}));
  });
}

/** @param {string} root @param {{ url: string }} tracker @param {string} base @param {...string} extra */
const syncArgs = (root, tracker, base, ...extra) => ["-C", root, "--tracker", "github", "--repo", "org/repo", "--site", tracker.url, "--base", base, ...extra];
// The person's configuration directory (useHermeticGit), where the program keeps its user record, and a HOME that
// does not hold it: a module must pass the first to the program, or every agreed folder is a first meeting there.
const syncEnv = { PATH: process.env.PATH || "", GITHUB_TOKEN: "gh-test-token", XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME ?? "", HOME: tmp("base-contrib-home-") };

await test("sync-feedback.mjs prints with change --edits - and writes with keep <witness> --edits -, so a stand-in that refuses apply still syncs", async () => {
  const work = tmp("base-contrib-sync-stub-");
  const root = feedbackFolder(work);
  const tracker = await startTracker();
  try {
    const r = await runModule(join(CONTRIB, "sync-feedback.mjs"), syncArgs(root, tracker, FEEDBACK_STUB), { env: syncEnv });
    assert.equal(r.status, 0, r.stderr);
    const log = readFileSync(join(work, "change-log.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(log.map((e) => e.mode), ["preview", "write"]);
    assert.ok(readFileSync(join(root, "feedback", "fb-20261122-aaaa-soup-cold.md"), "utf8").includes("external-ref: https://github.com/Org/Repo/issues/8"));
  } finally {
    await tracker.close();
  }
});

await test("sync-feedback.mjs --review prints the keep that writes the change, and that very command keeps it through the real program", async () => {
  const work = tmp("base-contrib-sync-live-");
  const root = feedbackFolder(work);
  giveAgreement(root);
  const tracker = await startTracker();
  try {
    const reviewFile = join(work, "review.jsonl");
    const review = await runModule(join(CONTRIB, "sync-feedback.mjs"), syncArgs(root, tracker, BASE_20, "--review", reviewFile), { env: syncEnv });
    assert.equal(review.status, 0, review.stderr);
    const m = new RegExp(`^review: base -C (".*") keep (v3:[0-9a-f]+) --edits (".*")$`, "m").exec(review.stdout);
    assert.ok(m, `the review names keep with its witness and the edit file: ${review.stdout}`);
    assert.ok(isProposalWitness(m[2]), `the review names a witness of change: ${m[2]}`);
    assert.equal(JSON.parse(m[1]), root);
    assert.equal(JSON.parse(m[3]), reviewFile);
    assert.equal(tracker.requests.filter((/** @type {any} */ q) => q.method !== "GET").length, 0, "--review sends nothing to the tracker");
    // The command printed, run as a person would, keeps the change.
    const kept = baseJson(root, ["keep", m[2], "--edits", reviewFile]);
    assert.equal(kept.exit, 0, JSON.stringify(kept.refusal));
    assert.equal(kept.result.outcome, "kept");
    assert.ok(readdirSync(join(root, "feedback")).some((n) => n.endsWith("-bread-stale.md")), "the pulled issue is a file of the folder");

    // A sync writes through the program: what it wrote is agreed, nothing is left to show.
    const first = await runModule(join(CONTRIB, "sync-feedback.mjs"), syncArgs(root, tracker, BASE_20), { env: syncEnv });
    assert.equal(first.status, 0, first.stderr);
    assert.ok(first.stdout.startsWith("created fb-20261122-aaaa https://github.com/Org/Repo/issues/8\n"), first.stdout);
    assert.ok(readFileSync(join(root, "feedback", "fb-20261122-aaaa-soup-cold.md"), "utf8").includes("external-ref: https://github.com/Org/Repo/issues/8"));
    assert.equal(baseJson(root, ["change"]).result.witness, null, "the folder holds nothing that is not agreed");
  } finally {
    await tracker.close();
  }
});

await test("sync-feedback.mjs keeps nothing in a folder that has no agreed state: its keep would be a first agreement of the whole folder", async () => {
  const work = tmp("base-contrib-sync-first-");
  const root = feedbackFolder(work);
  const before = readFileSync(join(root, "feedback", "fb-20261122-aaaa-soup-cold.md"), "utf8");
  const tracker = await startTracker();
  try {
    const r = await runModule(join(CONTRIB, "sync-feedback.mjs"), syncArgs(root, tracker, BASE_20), { env: syncEnv });
    assert.equal(r.status, 3, r.stdout);
    assert.ok(r.stdout.includes("created fb-20261122-aaaa https://github.com/Org/Repo/issues/8\n"), "the issue created is named");
    assert.match(r.stderr, /^sync-feedback: keep: the change would be the first agreement of the folder, which a person gives: base -C .* change, then base keep <witness> on their yes; the folder was not changed\n$/);
    assert.equal(readFileSync(join(root, "feedback", "fb-20261122-aaaa-soup-cold.md"), "utf8"), before);
    assert.equal(existsSync(join(root, ".base")), false, "no agreed state was made");
  } finally {
    await tracker.close();
  }
});

// -------------------------------------------------------------------------------------------------------------------
// conversation-adapter.mjs: at, find, run as Part 1 states them
// -------------------------------------------------------------------------------------------------------------------

await test("conversation-adapter.mjs asks the model for the values of a tool by name, and its stand-in refuses what the program refuses", async () => {
  // The stand-in and the program refuse `at --body` on a way of working, and a word of draft 2, alike.
  const dir = tmp("base-contrib-conv-");
  const hut = join(dir, "hut");
  cpSync(HUT, hut, { recursive: true });
  const real = spawnSync(process.execPath, [BASE_BIN, "-C", hut, "at", "--body", "reception/group-booking"], { encoding: "utf8" });
  const stub = spawnSync(process.execPath, [CONVERSATION_STUB, "-C", hut, "at", "--body", "--", "reception/booking"], { encoding: "utf8" });
  assert.equal(real.status, 2);
  assert.equal(stub.status, 2);
  assert.match(real.stderr, /^refused: R02 kind: /);
  assert.match(stub.stderr, /^refused: R02 kind: /);
  const word = spawnSync(process.execPath, [CONVERSATION_STUB, "-C", hut, "apply", "-"], { encoding: "utf8" });
  assert.equal(word.status, 2);
  assert.match(word.stderr, /^refused: R01 unknown word: apply/);
  const twoValues = spawnSync(process.execPath, [CONVERSATION_STUB, "-C", hut, "run", "--", "reception/booking#tool-quote", "2", "3"], { encoding: "utf8" });
  assert.equal(twoValues.status, 2);
  assert.match(twoValues.stderr, /^refused: R01 form: /);

  // The tool call_tool tells the model to write each value as `base run` takes it.
  const folder = join(dir, "copy");
  cpSync(HUT, folder, { recursive: true });
  const server = await startMockServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Done." } }] }));
  });
  try {
    const r = await runModule(join(CONTRIB, "conversation-adapter.mjs"), ["--protocol", "openai", "--base", CONVERSATION_STUB], {
      stdin: `${JSON.stringify({ module: "conversation", form: 1, folder, request: "Quote two nights", address: "." })}\n`,
      env: { PATH: process.env.PATH || "", BASE_LLM_BASE_URL: server.url, BASE_LLM_API_KEY: "k", BASE_LLM_MODEL: "m" },
    });
    assert.equal(r.status, 0, r.stderr);
    const tools = server.requests[0].jsonBody.tools.map((/** @type {any} */ t) => t.function);
    const callTool = tools.find((/** @type {any} */ t) => t.name === "call_tool");
    assert.match(callTool.parameters.properties.values.description, /<name>=<value>/, JSON.stringify(callTool));
  } finally {
    await server.close();
  }
});

// -------------------------------------------------------------------------------------------------------------------
// attest-relay.mjs: the gated set on the tools of 2.0
// -------------------------------------------------------------------------------------------------------------------

function ed25519Keys() {
  const pair = generateKeyPairSync("ed25519");
  return { privatePem: String(pair.privateKey.export({ type: "pkcs8", format: "pem" })), publicPem: String(pair.publicKey.export({ type: "spki", format: "pem" })) };
}

/** @param {string} publicPem */
async function relayBench(publicPem) {
  const { startAttestRelayServer } = await import("../../contrib/attest-relay.mjs");
  const work = tmp("base-contrib-relay-");
  const upstream = await startMockServer((/** @type {any} */ req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: req.jsonBody?.id ?? null, result: { forwarded: req.jsonBody?.params?.name } }));
  });
  const relay = await startAttestRelayServer({ upstreamUrl: upstream.url, auditLogPath: join(work, "audit.jsonl"), publicKeyPem: publicPem });
  const call = async (/** @type {object} */ params) => {
    const res = await fetch(`${relay.url}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params }) });
    return { status: res.status, body: await res.json() };
  };
  return { upstream, call, close: async () => { await relay.close(); await upstream.close(); } };
}

await test("attest-relay.mjs forwards the read-only tools of 2.0 unapproved, change among them, and gates impact, packages, apply, apply_write, undo, test and any other", async () => {
  const keys = ed25519Keys();
  const bench = await relayBench(keys.publicPem);
  try {
    const reads = [
      ["facts", {}], ["at", { address: "." }], ["find", { words: ["soup"] }], ["why", { rule: ".#x" }], ["check", {}], ["runs", {}],
      ["change", { edits: '["replace","a.md","x","y"]\n' }], ["change", { put: [{ path: "a.md", text: "x" }] }], ["change", { from: "rev:HEAD" }],
    ];
    for (const [name, args] of reads) {
      const r = await bench.call({ name, arguments: args });
      assert.equal(r.status, 200, `${name} ${JSON.stringify(args)} reads only`);
    }
    for (const name of ["impact", "packages", "apply", "apply_write", "undo", "test", "keep", "run", "tool_calc", "put"]) {
      const r = await bench.call({ name, arguments: {} });
      assert.equal(r.status, 403, `${name} needs an approval`);
    }
    assert.equal(bench.upstream.requests.length, reads.length);
  } finally {
    await bench.close();
  }
});

await test("attest-relay.mjs gates a change whose edits hold a fetch line on its arguments, and any edits it cannot read", async () => {
  const { approvalSubject, signWitnessCrypto } = await import("../../contrib/attest-relay.mjs");
  const keys = ed25519Keys();
  const bench = await relayBench(keys.publicPem);
  try {
    const args = { edits: '["replace","a.md","x","y"]\n["fetch","https://example.org/rates.md","rates.md"]\n' };
    const blocked = await bench.call({ name: "change", arguments: args });
    assert.equal(blocked.status, 403);
    for (const edits of ["not json\n", 42, '{"op":"fetch"}\n']) {
      assert.equal((await bench.call({ name: "change", arguments: { edits } })).status, 403, `edits ${JSON.stringify(edits)} cannot be read, so it is gated`);
    }
    assert.equal(bench.upstream.requests.length, 0);
    const tok = signWitnessCrypto({ op: "change", expect: approvalSubject("change", args).subject, privateKeyPem: keys.privatePem, signer: "ops" });
    assert.equal((await bench.call({ name: "change", arguments: args, _meta: { attestation: tok } })).status, 200);
    assert.equal(bench.upstream.requests.length, 1);
  } finally {
    await bench.close();
  }
});

await test("attest-relay.mjs gates keep on the witness of its change: an approval for another witness is refused, its own is forwarded", async () => {
  const { signWitnessCrypto } = await import("../../contrib/attest-relay.mjs");
  const keys = ed25519Keys();
  const bench = await relayBench(keys.publicPem);
  try {
    const keep = { name: "keep", arguments: { witness: V3("a"), edits: '["replace","a.md","x","y"]\n' } };
    const other = signWitnessCrypto({ op: "keep", expect: V3("b"), privateKeyPem: keys.privatePem, signer: "ops" });
    const refused = await bench.call({ ...keep, _meta: { attestation: other } });
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error.message, "Attestation refused for keep: token witness does not match requested expect witness");
    const noWitness = await bench.call({ name: "keep", arguments: { edits: "" } });
    assert.equal(noWitness.body.error.message, "Attestation refused for keep: keep needs arguments.witness, the witness its change printed: call change first");
    const oldForm = await bench.call({ name: "keep", arguments: { witness: `v2:${"a".repeat(64)}.${"b".repeat(64)}.${"c".repeat(64)}` } });
    assert.equal(oldForm.body.error.message, `Attestation refused for keep: arguments.witness is not a witness of change (v3: and 64 hexadecimal digits): v2:${"a".repeat(64)}.${"b".repeat(64)}.${"c".repeat(64)}`);
    const short = await bench.call({ name: "keep", arguments: { witness: V3_SHORT } });
    assert.equal(short.body.error.message, `Attestation refused for keep: arguments.witness is not a witness of change (v3: and 64 hexadecimal digits): ${V3_SHORT}`);
    assert.equal(bench.upstream.requests.length, 0);
    const own = signWitnessCrypto({ op: "keep", expect: V3("a"), privateKeyPem: keys.privatePem, signer: "ops" });
    assert.equal((await bench.call({ ...keep, _meta: { attestation: own } })).status, 200);
    // run is gated on its run witness.
    const run = { name: "run", arguments: { address: "reception/pricing-tools#tool-calc-stay", values: ["nights=2"], expect: R3("c") } };
    const runTok = signWitnessCrypto({ op: "run", expect: R3("c"), privateKeyPem: keys.privatePem, signer: "ops" });
    assert.equal((await bench.call({ ...run, _meta: { attestation: runTok } })).status, 200);
    const runV3 = await bench.call({ name: "run", arguments: { address: "x", expect: V3("c") } });
    assert.equal(runV3.body.error.message, `Attestation refused for run: arguments.expect is not a run witness (r3: and 64 hexadecimal digits): ${V3("c")}`);
    assert.equal(bench.upstream.requests.length, 2);
  } finally {
    await bench.close();
  }
});

await test("attest-relay.mjs --sign takes the witness form of its tool, and names the read-only tools of 2.0 when refused one", async () => {
  const work = tmp("base-contrib-sign-");
  const keys = ed25519Keys();
  const key = join(work, "k.pem");
  writeFileSync(key, keys.privatePem);
  const relay = join(CONTRIB, "attest-relay.mjs");
  const ok = await runModule(relay, ["--sign", "--op", "keep", "--expect", V3("a"), "--key", key]);
  assert.equal(JSON.parse(ok.stdout).expect, V3("a"), ok.stderr);
  assert.equal((await runModule(relay, ["--sign", "--op", "run", "--expect", R3("a"), "--key", key])).status, 0);
  const wrongForm = await runModule(relay, ["--sign", "--op", "keep", "--expect", R3("a"), "--key", key]);
  assert.equal(wrongForm.status, 2);
  assert.equal(wrongForm.stderr, `attest-relay: usage: invalid --expect ${R3("a")} (keep takes the witness of change, v3: and 64 hexadecimal digits)\n`);
  const shortForm = await runModule(relay, ["--sign", "--op", "keep", "--expect", V3_SHORT, "--key", key]);
  assert.equal(shortForm.status, 2);
  const noWitnessTool = await runModule(relay, ["--sign", "--op", "undo", "--expect", V3("a"), "--key", key]);
  assert.equal(noWitnessTool.status, 2);
  assert.equal(noWitnessTool.stderr, "attest-relay: usage: undo takes no witness: approve its call with --arguments <json>\n");
  const readOnly = await runModule(relay, ["--sign", "--op", "at", "--arguments", "{}", "--key", key]);
  assert.equal(readOnly.status, 2);
  assert.equal(readOnly.stderr, "attest-relay: usage: invalid --op at (a tool that writes or runs; facts, at, find, why, check, runs need no approval, nor change without a fetch line)\n");
  assert.equal((await runModule(relay, ["--sign", "--op", "change", "--arguments", '{"edits":"[\\"fetch\\",\\"https://x\\",\\"a.md\\"]\\n"}', "--key", key])).status, 0);
});

await test("attest-relay.mjs holding the server's token asks its own clients for a token it drew: a request without it, or with the server's token, is 401 and reaches nothing upstream, the preview of a run included", async () => {
  const { startAttestRelayServer } = await import("../../contrib/attest-relay.mjs");
  const work = tmp("base-contrib-relay-token-");
  const upstream = await startMockServer((/** @type {any} */ req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: req.jsonBody?.id ?? null, result: { forwarded: req.jsonBody?.params?.name } }));
  });
  const serverToken = "s".repeat(43);
  const relay = await startAttestRelayServer({ upstreamUrl: upstream.url, upstreamToken: serverToken, auditLogPath: join(work, "audit.jsonl"), publicKeyPem: ed25519Keys().publicPem });
  try {
    assert.match(String(relay.token), /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(relay.token, serverToken);
    const post = async (/** @type {object} */ params, /** @type {string | null} */ token) => {
      const headers = { "Content-Type": "application/json", ...(token === null ? {} : { Authorization: `Bearer ${token}` }) };
      const res = await fetch(`${relay.url}/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params }) });
      return { status: res.status, auth: res.headers.get("www-authenticate") };
    };
    const find = { name: "find", arguments: { words: ["x"] } };
    const preview = { name: "run", arguments: { address: "kit#tool-note", values: ["msg=a"] }, _meta: { preview: true } };
    for (const token of [null, serverToken, `${relay.token}x`, String(relay.token).slice(1)]) {
      assert.deepEqual(await post(find, token), { status: 401, auth: "Bearer" }, String(token));
      assert.deepEqual(await post(preview, token), { status: 401, auth: "Bearer" }, String(token));
    }
    assert.equal(upstream.requests.length, 0, "nothing reaches the server without the relay's token");
    assert.equal((await post(find, relay.token)).status, 200);
    assert.equal(upstream.requests.length, 1);
    assert.equal(upstream.requests[0].headers.authorization, `Bearer ${serverToken}`, "the server receives its own token, never the relay's");
  } finally {
    await relay.close();
    await upstream.close();
  }
  // Without the server's token the relay draws none, and the client's own header goes on as it came.
  const bareUpstream = await startMockServer((/** @type {any} */ req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: req.jsonBody?.id ?? null, result: {} }));
  });
  const bare = await startAttestRelayServer({ upstreamUrl: bareUpstream.url, auditLogPath: join(work, "audit2.jsonl"), publicKeyPem: ed25519Keys().publicPem });
  try {
    assert.equal(bare.token, null);
    const res = await fetch(`${bare.url}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${serverToken}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find", arguments: {} } }) });
    assert.equal(res.status, 200);
    assert.equal(bareUpstream.requests[0].headers.authorization, `Bearer ${serverToken}`);
  } finally {
    await bare.close();
    await bareUpstream.close();
  }
});

await test("attest-relay.mjs previews the r3: witness of a run as src/core computes it, with the input names of at (a name that holds a comma included), values in any order, and none for values the server would refuse", async () => {
  const { computeRunPreview } = await import("../../contrib/attest-relay.mjs");
  const dir = tmp("base-contrib-relay-witness-");
  mkdirSync(join(dir, "kit"), { recursive: true });
  writeFileSync(join(dir, "AGENTS.md"), "# Kit\nBASE: 2.0.\n");
  writeFileSync(join(dir, "kit", "SKILL.md"), [
    "---", "name: kit", 'description: "Two tools."', "---", "# kit", "",
    "## Tool: note", "Script: note.mjs", "Effect: notes.write (local): writes a note", "Input: msg, text", "Input: when, as of, text", "Input: who, one of a, b", "",
    "## Tool: one", "Script: one.mjs", "Input: n, number", "",
  ].join("\n"));
  writeFileSync(join(dir, "kit", "note.mjs"), "import './helper.mjs';\n");
  writeFileSync(join(dir, "kit", "helper.mjs"), "export {};\n");
  writeFileSync(join(dir, "kit", "one.mjs"), "process.stdout.write('1');\n");
  const lines = baseJson(dir, ["facts", "object", "field", "edge", "file"]).result.lines;
  const facts = loadState("disk", { standDir: dir }).facts;
  const namesOf = (/** @type {string} */ address) => baseJson(dir, ["at", address]).result.tools.find((/** @type {any} */ t) => t.address === address).inputs.map((/** @type {any} */ i) => i.name);
  assert.deepEqual(namesOf("kit#tool-note"), ["msg", "when, as of", "who"]);
  /** @type {Array<[string, string[], string[] | null]>} */
  const cases = [
    ["kit#tool-note", ["msg=hi", "when, as of=x", "who=a"], ["hi", "x", "a"]],
    ["kit#tool-note", ["who=b", "msg=a=b", "when, as of="], ["a=b", "", "b"]],
    ["kit#tool-note", ["hi", "x", "a"], null],
    ["kit#tool-note", ["msg=1", "msg=2", "who=a", "when, as of=x"], null],
    ["kit#tool-note", ["msg=1", "who=a"], null],
    ["kit#tool-one", ["5"], ["5"]],
    ["kit#tool-one", ["n=5"], ["5"]],
  ];
  for (const [address, values, ordered] of cases) {
    const preview = computeRunPreview(lines, namesOf(address), { address, values });
    if (ordered === null) {
      assert.equal(preview, null, `${address} ${JSON.stringify(values)}`);
      continue;
    }
    const digest = digestOfTool(facts, address);
    assert.equal(preview?.digest, digest, address);
    assert.equal(preview?.witness, runWitness(digest, address, ordered), `${address} ${JSON.stringify(values)}`);
  }
});

finish();
