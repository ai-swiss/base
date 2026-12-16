#!/usr/bin/env node
// The gateway unit: one TLS door in front of one `base serve`, which it starts itself on a private socket (a loopback
// port on Windows). It authenticates each client by a certificate of the operator's authority, names the subject by
// the common name of that certificate, and forwards `POST /mcp` alone, with the token of the server and the subject
// header it set itself. The server serves read-only: the words that would let it write, run or bind elsewhere are
// refused before anything starts.
//
//   node contrib/gateway/gateway.mjs --listen <host>:<port> --tls-cert <file> --tls-key <file> --client-ca <file>
//     [--base <program>] [--subject-header <name>] [--upstream socket|port] [--start-limit <s>] [--timeout <s>]
//     -- <words of base serve: -C <folder>, --pin <digest>, --audit <file>, --folders ...>
//
// Exit codes: 0 ended by SIGINT or SIGTERM; 2 the words or files of the operator; 3 the server (not started, no
// studio line within the limit, or ended while the gateway ran).

import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";

import { Failure, fail, oneOf, readWords, runMain, timeoutSeconds, wholeNumber } from "../lib/cli.mjs";
import { DEFAULT_BASE } from "../lib/program.mjs";
import { startServer } from "./server-child.mjs";

const MODULE_NAME = "gateway";
const ON_WINDOWS = process.platform === "win32";
const DEFAULT_SUBJECT_HEADER = "X-Base-Subject";
const DEFAULT_START_LIMIT_SECONDS = 30;
// Same connection and socket bounds as the local HTTP door (src/server/http.mjs): the gateway runs in a container
// without src/, so the numbers are stated once here and held equal by test/cases/contrib-gateway.mjs.
const MAX_CONNECTIONS = 64;
const HEADERS_TIMEOUT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 30_000;
const KEEP_ALIVE_TIMEOUT_MS = 5_000;
const MAX_BODY_BYTES = 16 * 1024 * 1024;
// The words of `base serve` the unit passes, each with whether it takes a value: an allow list, so that a word of a
// later release that grants something (to write, to run, another bind) is refused until it is judged and added here.
const SERVER_WORDS = new Map([
  ["-C", "value"],
  ["--pin", "value"],
  ["--audit", "value"],
  ["--audit-words", "switch"],
  ["--folders", "value"],
  ["--config", "value"],
  ["--lang", "value"],
]);
// Headers that belong to one connection (RFC 9110, 7.6.1), and those the client may not set for the server.
const HOP_BY_HOP = ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "proxy-connection", "te", "trailer", "transfer-encoding", "upgrade", "expect"];
const NOT_FROM_CLIENT = ["host", "authorization", "origin", "cookie", "content-length"];
const FORBIDDEN_BODY = "Forbidden. The client certificate names no single common name in printable ASCII, so the gateway cannot name the subject. Nothing was forwarded.\n";

const WORDS = {
  "--listen": "value",
  "--tls-cert": "value",
  "--tls-key": "value",
  "--client-ca": "value",
  "--base": "value",
  "--subject-header": "value",
  "--upstream": "value",
  "--start-limit": "value",
  "--timeout": "value",
};

/**
 * The address the gateway listens on: `<host>:<port>`, an IPv6 host in brackets; port 0 lets the system choose.
 * @param {string | undefined} raw
 */
function readListen(raw) {
  if (raw === undefined) fail(2, "usage", "--listen <host>:<port> is required");
  const m = /^(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9.-]+):(\d{1,5})$/.exec(String(raw));
  if (m === null || Number(m[2]) > 65535) fail(2, "usage", `invalid --listen ${raw} (a host, a colon and a port from 0 to 65535)`);
  const match = /** @type {RegExpExecArray} */ (m);
  return { host: match[1].replace(/^\[(.*)\]$/, "$1"), port: Number(match[2]) };
}

/**
 * The words given to the server, read as `base serve` reads them: each a word of `SERVER_WORDS`, a word that takes a
 * value followed by it. Any other word, `--write`, `--write-mode`, `--run`, `--http` and `--subject-header` among
 * them, ends the gateway with code 2, named.
 * @param {string[]} words
 */
function checkServerWords(words) {
  for (let i = 0; i < words.length; i++) {
    const form = SERVER_WORDS.get(words[i]);
    if (form === undefined) {
      fail(2, "usage", `${words[i]} is not passed to the server: the gateway unit serves read-only and sets the bind and the subject header itself (only ${[...SERVER_WORDS.keys()].join(", ")} are passed after --)`);
    }
    if (form === "value" && ++i >= words.length) fail(2, "usage", `${words[i - 1]} after -- needs its value`);
  }
  return words;
}

/** @param {string[]} argv */
function readOptions(argv) {
  const cut = argv.indexOf("--");
  const own = /** @type {Record<string, string>} */ (readWords(cut === -1 ? argv : argv.slice(0, cut), WORDS));
  const serverWords = checkServerWords(cut === -1 ? [] : argv.slice(cut + 1));
  for (const word of ["--tls-cert", "--tls-key", "--client-ca"]) {
    if (own[word] === undefined) fail(2, "usage", `${word} <file> is required`);
  }
  const subjectHeader = own["--subject-header"] ?? DEFAULT_SUBJECT_HEADER;
  if (!/^[A-Za-z0-9-]+$/.test(subjectHeader)) fail(2, "usage", `invalid --subject-header ${subjectHeader} (letters, digits and -)`);
  const upstream = oneOf("--upstream", own["--upstream"] ?? (ON_WINDOWS ? "port" : "socket"), ["socket", "port"]);
  if (upstream === "socket" && ON_WINDOWS) fail(2, "usage", "--upstream socket: Windows has no Unix socket the server binds; use --upstream port");
  return {
    listen: readListen(own["--listen"]),
    files: { cert: own["--tls-cert"], key: own["--tls-key"], ca: own["--client-ca"] },
    base: own["--base"] ?? DEFAULT_BASE,
    subjectHeader,
    upstream: /** @type {"socket" | "port"} */ (upstream),
    startLimitSeconds: own["--start-limit"] === undefined ? DEFAULT_START_LIMIT_SECONDS : wholeNumber("--start-limit", own["--start-limit"], { max: 3600 }),
    timeoutSeconds: timeoutSeconds(own["--timeout"]),
    serverWords,
  };
}

/** The certificate, the key and the client authority, read before the server starts. @param {Record<string, string>} files */
function readTls(files) {
  const read = (/** @type {string} */ word, /** @type {string} */ path) => {
    try {
      return readFileSync(path);
    } catch (err) {
      throw new Failure(2, "usage", `${word} ${path} not read: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  return { cert: read("--tls-cert", files.cert), key: read("--tls-key", files.key), ca: read("--client-ca", files.ca) };
}

/**
 * The subject of a request: the one common name of the client certificate, verified against the authority at the
 * handshake. A certificate with none, with several, or with a character a header cannot carry gives null.
 * @param {import("node:tls").TLSSocket} socket
 */
function subjectOf(socket) {
  const cn = socket.getPeerCertificate()?.subject?.CN;
  return typeof cn === "string" && /^[\x20-\x7e]+$/.test(cn) ? cn : null;
}

/**
 * The body of a request, or null once it passes `MAX_BODY_BYTES`; the rest is read and dropped so that the answer
 * 413 reaches a client that is still sending.
 * @param {import("node:http").IncomingMessage} req @returns {Promise<Buffer | null>}
 */
function readBody(req) {
  return new Promise((done, failed) => {
    /** @type {Buffer[]} */
    const chunks = [];
    let total = 0;
    let settled = false;
    const settle = (/** @type {() => void} */ fn) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      req.socket.destroy();
      settle(() => failed(new Error("request body timed out")));
    }, REQUEST_TIMEOUT_MS);
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    req.on("end", () => settle(() => done(total > MAX_BODY_BYTES ? null : Buffer.concat(chunks))));
    req.on("error", (err) => settle(() => failed(err)));
    req.on("close", () => {
      if (!req.complete) settle(() => failed(new Error("request closed before body completed")));
    });
  });
}

/**
 * The headers the server receives: the client's, less those of one connection and those it may not choose, and the
 * Host, token and subject that the gateway alone sets. A client's own subject header is dropped in any case.
 * @param {import("node:http").IncomingHttpHeaders} given
 * @param {{ subjectHeader: string, subject: string, token: string, host: string | null, length: number }} set
 */
function forwardedHeaders(given, { subjectHeader, subject, token, host, length }) {
  const named = String(given.connection ?? "").split(",").map((h) => h.trim().toLowerCase());
  const dropped = new Set([...HOP_BY_HOP, ...NOT_FROM_CLIENT, ...named, subjectHeader.toLowerCase()]);
  /** @type {Record<string, string | string[]>} */
  const out = {};
  for (const [name, value] of Object.entries(given)) if (!dropped.has(name) && value !== undefined) out[name] = value;
  if (host !== null) out.host = host;
  out.authorization = `Bearer ${token}`;
  out[subjectHeader.toLowerCase()] = subject;
  out["content-length"] = String(length);
  return out;
}

/** @param {import("node:http").ServerResponse} res @param {number} status */
function endEmpty(res, status) {
  if (res.headersSent) return void res.destroy();
  res.writeHead(status, { "Cache-Control": "no-store" });
  res.end();
}

/**
 * Forward one call to the server and relay its answer: 504 with no body past the time limit, 502 when the server
 * cannot be reached; each said on the standard error of the gateway.
 * @param {import("./server-child.mjs").Upstream} upstream @param {Record<string, string | string[]>} headers
 * @param {Buffer} body @param {import("node:http").ServerResponse} res @param {number} limitSeconds
 */
function forward(upstream, headers, body, res, limitSeconds) {
  const call = http.request({ ...upstream.target, method: "POST", path: "/mcp", headers, signal: AbortSignal.timeout(limitSeconds * 1000) }, (answer) => {
    const kept = Object.fromEntries(Object.entries(answer.headers).filter(([name]) => !HOP_BY_HOP.includes(name)));
    res.writeHead(answer.statusCode ?? 502, kept);
    answer.pipe(res);
  });
  call.on("error", (err) => {
    const late = err.name === "TimeoutError" || err.name === "AbortError";
    const why = late ? `no answer within ${limitSeconds} s` : `not reached: ${err.message}`;
    process.stderr.write(`${MODULE_NAME}: server: ${why}\n`);
    endEmpty(res, late ? 504 : 502);
  });
  call.end(body);
}

/**
 * The handler of the TLS listener: `POST /mcp` from a client with a subject is forwarded; every other request is
 * answered here and never reaches the server.
 * @param {ReturnType<typeof readOptions>} opts @param {import("./server-child.mjs").Upstream} upstream
 */
function handler(opts, upstream) {
  return async (/** @type {import("node:http").IncomingMessage} */ req, /** @type {import("node:http").ServerResponse} */ res) => {
    try {
      if (req.method !== "POST" || req.url !== "/mcp") return endEmpty(res, 404);
      const subject = subjectOf(/** @type {import("node:tls").TLSSocket} */ (req.socket));
      if (subject === null) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        return void res.end(FORBIDDEN_BODY);
      }
      const body = await readBody(req);
      if (body === null) return endEmpty(res, 413);
      const headers = forwardedHeaders(req.headers, { subjectHeader: opts.subjectHeader, subject, token: upstream.token, host: upstream.host, length: body.length });
      forward(upstream, headers, body, res, opts.timeoutSeconds);
    } catch (err) {
      process.stderr.write(`${MODULE_NAME}: internal: ${req.method} ${req.url}: ${err instanceof Error ? err.stack : String(err)}\n`);
      endEmpty(res, 500);
    }
  };
}

/**
 * Listen with TLS; every client must show a certificate the authority signed, or the handshake fails.
 * @param {ReturnType<typeof readOptions>} opts @param {import("./server-child.mjs").Upstream} upstream
 * @returns {Promise<import("node:https").Server>}
 */
function listen(opts, upstream) {
  const tls = readTls(opts.files);
  const server = https.createServer({ ...tls, requestCert: true, rejectUnauthorized: true, minVersion: "TLSv1.2" }, handler(opts, upstream));
  server.maxConnections = MAX_CONNECTIONS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
  /** @type {Set<import("node:stream").Duplex>} */
  const openSockets = new Set();
  server.on("connection", (socket) => {
    if (openSockets.size >= MAX_CONNECTIONS) {
      socket.destroy();
      return;
    }
    openSockets.add(socket);
    socket.once("close", () => openSockets.delete(socket));
  });
  server.on("tlsClientError", (err, socket) => {
    process.stderr.write(`${MODULE_NAME}: refused a connection from ${socket.remoteAddress ?? "?"}: ${/** @type {any} */ (err).code ?? err.message}\n`);
  });
  return new Promise((done, failed) => {
    server.once("error", (err) => failed(new Failure(2, "usage", `--listen ${opts.listen.host}:${opts.listen.port} cannot be taken: ${/** @type {any} */ (err).code ?? err.message}`)));
    server.listen(opts.listen.port, opts.listen.host, () => done(server));
  });
}

/**
 * The end of the gateway, once: the listener closed, its connections dropped, the server ended, then the exit.
 * @param {{ server: import("node:https").Server | null, upstream: import("./server-child.mjs").Upstream | null }} held
 */
function ender(held) {
  let ending = false;
  return async (/** @type {number} */ code) => {
    if (ending) return;
    ending = true;
    if (held.server !== null) {
      held.server.close();
      held.server.closeAllConnections();
    }
    if (held.upstream !== null) await held.upstream.end();
    process.exit(code);
  };
}

async function main() {
  const opts = readOptions(process.argv.slice(2));
  readTls(opts.files);
  /** @type {{ server: import("node:https").Server | null, upstream: import("./server-child.mjs").Upstream | null }} */
  const held = { server: null, upstream: null };
  const end = ender(held);
  held.upstream = await startServer({
    base: opts.base,
    words: ["--subject-header", opts.subjectHeader, ...opts.serverWords],
    upstream: opts.upstream,
    startLimitSeconds: opts.startLimitSeconds,
    onEnd: (how) => {
      process.stderr.write(`${MODULE_NAME}: server: the server ended (${how}); nothing is forwarded any more, so the gateway ends\n`);
      void end(3);
    },
  });
  try {
    held.server = await listen(opts, held.upstream);
  } catch (err) {
    await held.upstream.end();
    throw err;
  }
  const address = /** @type {import("node:net").AddressInfo} */ (held.server.address());
  const shownHost = address.family === "IPv6" ? `[${address.address}]` : address.address;
  process.stderr.write(`${MODULE_NAME}: listening on https://${shownHost}:${address.port}; forwards POST /mcp to ${held.upstream.shown.replace(/^http:\/\/|\/$/g, "")} with the subject in ${opts.subjectHeader}\n`);
  for (const signal of ON_WINDOWS ? ["SIGINT", "SIGTERM", "SIGBREAK"] : ["SIGINT", "SIGTERM"]) process.once(signal, () => void end(0));
  // A parent that started the gateway with an IPC channel ends it by closing the channel, the one way on Windows.
  if (process.channel) process.once("disconnect", () => void end(0));
}

runMain(import.meta.url, MODULE_NAME, main);
