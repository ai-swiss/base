#!/usr/bin/env node
// The latency the gateway adds: N calls of one lookup straight to a server on its private bind, then N through the
// gateway with a client certificate, each over one connection kept alive, as an assistant's client keeps it. Prints
// p50, p95 and the maximum of each, with the machine, the Node version and N. The certificates are throwaway ones made
// for the run (certs.mjs) in a private folder that is removed at the end. Without --folder the example
// mountain-hut is served from a copy in that folder: inside a git repository each call would also read the
// repository, and the measure would be one of git, not of the gateway.
//
//   node contrib/gateway/latency.mjs [--calls <n>] [--folder <folder>] [--words <words>] [--base <program>]
//
// Exit codes: 0 measured; 2 the words of the call; 3 a server or the gateway that did not start or did not answer.

import { spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Failure, fail, readWords, runMain, wholeNumber } from "../lib/cli.mjs";
import { DEFAULT_BASE } from "../lib/program.mjs";
import { throwawaySet } from "./certs.mjs";
import { startServer } from "./server-child.mjs";

const MODULE_NAME = "latency";
const GATEWAY = fileURLToPath(new URL("./gateway.mjs", import.meta.url));
const DEFAULT_FOLDER = fileURLToPath(new URL("../../examples/mountain-hut", import.meta.url));
const WARM_UP_CALLS = 3;
const CALL_LIMIT_SECONDS = 30;
const START_LIMIT_SECONDS = 60;
const UPSTREAM = process.platform === "win32" ? "port" : "socket";

/** @param {string[]} argv */
function readOptions(argv) {
  const given = /** @type {Record<string, string>} */ (readWords(argv, { "--calls": "value", "--folder": "value", "--words": "value", "--base": "value" }));
  const folder = given["--folder"] ?? null;
  if (!existsSync(folder ?? DEFAULT_FOLDER)) fail(2, "usage", `the folder ${folder ?? DEFAULT_FOLDER} is not there; name one with --folder`);
  return {
    calls: given["--calls"] === undefined ? 200 : wholeNumber("--calls", given["--calls"], { max: 100000 }),
    folder,
    words: (given["--words"] ?? "booking").split(/\s+/).filter(Boolean),
    base: given["--base"] ?? DEFAULT_BASE,
  };
}

/**
 * One call and its whole answer, which must be 200 with an envelope that refused nothing.
 * @param {typeof http | typeof https} lib @param {object} options @param {string} body
 * @returns {Promise<void>}
 */
function callOnce(lib, options, body) {
  return new Promise((done, failed) => {
    const req = lib.request({ ...options, method: "POST", path: "/mcp", timeout: CALL_LIMIT_SECONDS * 1000, signal: AbortSignal.timeout(CALL_LIMIT_SECONDS * 1000) }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        const refusal = res.statusCode === 200 ? JSON.parse(text).result?.structuredContent?.refusal : "no envelope";
        if (refusal === null) done();
        else failed(new Failure(3, "call", `answered ${res.statusCode}: ${text.slice(0, 300)}`));
      });
    });
    req.on("error", (err) => failed(new Failure(3, "call", err.message)));
    req.end(body);
  });
}

/**
 * The durations of `n` calls in milliseconds, after the calls of the warm-up, which fill the cache of the server.
 * @param {() => Promise<void>} call @param {number} n
 */
async function measure(call, n) {
  for (let i = 0; i < WARM_UP_CALLS; i++) await call();
  const durations = [];
  for (let i = 0; i < n; i++) {
    const t0 = process.hrtime.bigint();
    await call();
    durations.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  return durations.sort((a, b) => a - b);
}

/** One row: p50 and p95 by nearest rank, and the maximum. @param {string} label @param {number[]} sorted */
function row(label, sorted) {
  const rank = (/** @type {number} */ p) => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)].toFixed(2);
  return `${label.padEnd(8)} p50 ${rank(0.5)} ms  p95 ${rank(0.95)} ms  max ${sorted[sorted.length - 1].toFixed(2)} ms`;
}

/**
 * The gateway started as the operator starts it, with the certificates of `dir`, once it listens: its port.
 * @param {{ base: string, folder: string }} opts @param {Record<string, string>} files @param {AbortSignal} signal
 */
function startGateway(opts, files, signal) {
  const child = spawn(process.execPath, [GATEWAY, "--listen", "127.0.0.1:0", "--tls-cert", files.cert, "--tls-key", files.key, "--client-ca", files.ca, "--base", opts.base, "--", "-C", opts.folder], {
    stdio: ["ignore", "ignore", "pipe", "ipc"],
    signal,
    windowsHide: true,
  });
  child.on("error", () => {});
  return new Promise((done, failed) => {
    let said = "";
    const timer = setTimeout(() => failed(new Failure(3, "gateway", `not listening within ${START_LIMIT_SECONDS} s: ${said.trim()}`)), START_LIMIT_SECONDS * 1000);
    child.stderr?.on("data", (d) => {
      said += d;
      const m = /gateway: listening on https:\/\/127\.0\.0\.1:(\d+)/.exec(said);
      if (m !== null) {
        clearTimeout(timer);
        done({ child, port: Number(m[1]) });
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      failed(new Failure(3, "gateway", `ended (code ${code}) before it listened: ${said.trim()}`));
    });
  });
}

/** The private folder of the run, with the throwaway certificates in it. @param {string} dir */
function writeCertificates(dir) {
  const set = throwawaySet(["latency"]);
  const files = { cert: join(dir, "gateway-cert.pem"), key: join(dir, "gateway-key.pem"), ca: join(dir, "authority.pem") };
  writeFileSync(files.cert, set.server.cert, { mode: 0o600 });
  writeFileSync(files.key, set.server.key, { mode: 0o600 });
  writeFileSync(files.ca, set.authority.cert, { mode: 0o600 });
  return { files, set };
}

async function main() {
  const opts = readOptions(process.argv.slice(2));
  const dir = mkdtempSync(join(tmpdir(), "base-latency-"));
  chmodSync(dir, 0o700);
  const folder = opts.folder ?? join(dir, "mountain-hut");
  if (opts.folder === null) cpSync(DEFAULT_FOLDER, folder, { recursive: true });
  const shown = opts.folder ?? "a copy of examples/mountain-hut";
  const life = new AbortController();
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find", arguments: { words: opts.words } } });
  const onEnd = (/** @type {string} */ how) => {
    process.stderr.write(`${MODULE_NAME}: server: the server ended (${how}) during the measure\n`);
    process.exit(3);
  };
  const direct = await startServer({ base: opts.base, words: ["-C", folder], upstream: UPSTREAM, startLimitSeconds: START_LIMIT_SECONDS, onEnd });
  try {
    const { files, set } = writeCertificates(dir);
    const gateway = await startGateway({ base: opts.base, folder }, files, life.signal);
    const plainAgent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    const tlsAgent = new https.Agent({ keepAlive: true, maxSockets: 1, ca: set.authority.cert, cert: set.clients[0].cert, key: set.clients[0].key });
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${direct.token}`, ...(direct.host ? { Host: direct.host } : {}) };
    const straight = await measure(() => callOnce(http, { ...direct.target, agent: plainAgent, headers }, body), opts.calls);
    const through = await measure(() => callOnce(https, { host: "127.0.0.1", port: gateway.port, agent: tlsAgent, headers: { "Content-Type": "application/json" } }, body), opts.calls);
    plainAgent.destroy();
    tlsAgent.destroy();
    const cpu = cpus();
    process.stdout.write(`latency of find ${JSON.stringify(opts.words.join(" "))} on ${shown}: ${opts.calls} calls each, after ${WARM_UP_CALLS} calls not counted, one connection kept alive\n`);
    process.stdout.write(`machine: ${process.platform} ${process.arch}, ${cpu[0]?.model ?? "unknown processor"}, ${cpu.length} cpus; node ${process.version}; server bind ${UPSTREAM}\n`);
    process.stdout.write(`${row("direct", straight)}\n${row("gateway", through)}\n`);
    if (gateway.child.connected) gateway.child.disconnect();
    await new Promise((done) => gateway.child.once("exit", done));
  } finally {
    life.abort();
    await direct.end();
    rmSync(dir, { recursive: true, force: true });
  }
}

runMain(import.meta.url, MODULE_NAME, main);
