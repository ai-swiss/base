// The server behind the gateway: `base serve --http` started as a child of the gateway, on a Unix socket in a fresh
// folder only this user can enter (a loopback port on Windows, which has no such socket), and the token it prints on
// its standard error once it listens. The token is random at each start and printed nowhere else, so the gateway
// that forwards the calls must be the process that starts the server: a sidecar started apart could never read it.

import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { Failure } from "../lib/cli.mjs";
import { baseProgram, programFault } from "../lib/program.mjs";

// The line the server prints once it listens (program 4.5, The token); its token is 43 characters of base64url.
const STUDIO_LINE = /^studio: (?:http:\/\/(\S+)\/|unix:(.+))#token=([A-Za-z0-9_-]{43})$/;
// How long a server that was asked to end may take before it is stopped by a signal.
const END_GRACE_MS = 5000;

/** A loopback port the system has just handed out; another process may take it before the server does. */
function freePort() {
  return new Promise((done, failed) => {
    const probe = net.createServer();
    probe.once("error", failed);
    probe.listen(0, "127.0.0.1", () => {
      const address = /** @type {import("node:net").AddressInfo} */ (probe.address());
      probe.close(() => done(address.port));
    });
  });
}

/**
 * The bind the server is given: a socket in a fresh folder of mode 0700, or a free loopback port.
 * macOS allows 104 bytes for a socket path, which its long TMPDIR can exceed, so the folder is made under /tmp there.
 * @param {"socket" | "port"} upstream
 */
async function chooseBind(upstream) {
  if (upstream === "port") {
    const port = await freePort();
    return { bind: `127.0.0.1:${port}`, printed: `http://127.0.0.1:${port}/`, target: { host: "127.0.0.1", port }, host: `127.0.0.1:${port}`, folder: null };
  }
  const folder = mkdtempSync(join(process.platform === "darwin" ? "/tmp" : tmpdir(), "base-gateway-"));
  chmodSync(folder, 0o700);
  const path = join(folder, "base.sock");
  return { bind: path, printed: `unix:${path}`, target: { socketPath: path }, host: null, folder };
}

/** How a child ended, in words: its code, or the signal that stopped it. @param {number | null} code @param {string | null} signal */
const endedHow = (code, signal) => (signal ? `signal ${signal}` : `code ${code}`);

/**
 * Lines of a stream, one call each, the last one when the stream ends without a line feed.
 * @param {import("node:stream").Readable} stream @param {(line: string) => void} onLine
 */
function eachLine(stream, onLine) {
  let rest = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    rest += chunk;
    let nl;
    while ((nl = rest.indexOf("\n")) !== -1) {
      onLine(rest.slice(0, nl).replace(/\r$/, ""));
      rest = rest.slice(nl + 1);
    }
  });
  stream.on("end", () => {
    if (rest !== "") onLine(rest);
  });
}

/**
 * @typedef {{ target: { socketPath: string } | { host: string, port: number }, host: string | null, token: string,
 *   shown: string, end: () => Promise<void> }} Upstream
 *   `target` the options of node:http that reach the server; `host` the Host it tests, null on a socket
 */

/**
 * Start `base serve --http <bind> <words>` and wait for its studio line, within `startLimitSeconds`. Every other line
 * of its standard error is relayed to the gateway's; the studio line, which holds the token, never is. Once the
 * server listens, `onEnd` is called if it ends while the gateway did not ask it to.
 * @param {{ base: string, words: string[], upstream: "socket" | "port", startLimitSeconds: number,
 *   onEnd: (how: string) => void }} opts
 * @returns {Promise<Upstream>}
 */
export async function startServer({ base, words, upstream, startLimitSeconds, onEnd }) {
  // The program never lies in the folder it serves, the one `-C` of the words names.
  const at = words.indexOf("-C");
  const found = baseProgram(base, at >= 0 && words[at + 1] ? resolve(words[at + 1]) : null);
  if (found.path === null) throw new Failure(2, "usage", programFault(base, found));
  const chosen = await chooseBind(upstream);
  const isScript = base.endsWith(".mjs") || base.endsWith(".js");
  const args = ["serve", "--http", chosen.bind, ...words];
  // The server lives as long as the gateway: aborting this controller is its end. The IPC channel ends it too when the
  // gateway dies without a word, since the server ends when the channel of its parent closes (program 4.5, The end).
  const life = new AbortController();
  const child = spawn(isScript ? process.execPath : found.path, isScript ? [found.path, ...args] : args, {
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    signal: life.signal,
    windowsHide: true,
  });
  child.on("error", () => {});
  let asked = false;
  const end = async () => {
    asked = true;
    await stopChild(child, life);
    if (chosen.folder !== null) rmSync(chosen.folder, { recursive: true, force: true });
  };
  try {
    const token = await studioToken(child, { base, printed: chosen.printed, startLimitSeconds });
    child.once("exit", (code, signal) => {
      if (!asked) onEnd(endedHow(code, signal));
    });
    return { target: chosen.target, host: chosen.host, token, shown: chosen.printed, end };
  } catch (err) {
    // A server that never said it listens is stopped at once: there is nothing for it to finish.
    life.abort();
    await end();
    throw err;
  }
}

/**
 * The token of the studio line of `child`, once it names the bind the server was given. A child that ends first,
 * that cannot be started, or that prints no such line within the limit is a failure of code 3 that names it.
 * @param {import("node:child_process").ChildProcess} child
 * @param {{ base: string, printed: string, startLimitSeconds: number }} expected
 * @returns {Promise<string>}
 */
function studioToken(child, { base, printed, startLimitSeconds }) {
  return new Promise((done, failed) => {
    // The lines before the studio line, each with the stream of the gateway it goes on to once the server listens.
    /** @type {Array<[NodeJS.WriteStream, string]>} */
    const seen = [];
    let ready = false;
    const said = () => (seen.length > 0 ? seen.map(([, line]) => line).join("\n") : "(nothing)");
    const stop = (/** @type {string} */ detail) => {
      clearTimeout(timer);
      if (!ready) failed(new Failure(3, "server", `${detail}; what it wrote: ${said()}`));
      ready = true;
    };
    const timer = setTimeout(() => stop(`no "studio:" line from ${base} within ${startLimitSeconds} s`), startLimitSeconds * 1000);
    // The server writes its studio line on standard error, or on standard output under `--audit -`: the line is read
    // from either and never passed on, so the token reaches no stream of the gateway.
    const onLine = (/** @type {NodeJS.WriteStream} */ to, /** @type {string} */ line) => {
      const m = STUDIO_LINE.exec(line);
      if (m === null) {
        if (ready) to.write(`${line}\n`);
        else seen.push([to, line]);
        return;
      }
      if (ready) return;
      const named = m[1] !== undefined ? `http://${m[1]}/` : `unix:${m[2]}`;
      if (named !== printed) return stop(`${base} printed the address ${named}, not the bind it was given, ${printed}`);
      ready = true;
      clearTimeout(timer);
      for (const [earlierTo, earlier] of seen) earlierTo.write(`${earlier}\n`);
      done(m[3]);
    };
    eachLine(/** @type {import("node:stream").Readable} */ (child.stderr), (line) => onLine(process.stderr, line));
    eachLine(/** @type {import("node:stream").Readable} */ (child.stdout), (line) => onLine(process.stdout, line));
    child.once("error", (err) => stop(`${base} not started: ${err.message}`));
    child.once("exit", (code, signal) => stop(`the server ended (${endedHow(code, signal)}) before its "studio:" line`));
  });
}

/**
 * End the server: the IPC channel closed first, the way it ends on every system; a signal after `END_GRACE_MS`.
 * @param {import("node:child_process").ChildProcess} child @param {AbortController} life
 */
async function stopChild(child, life) {
  if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
  const ended = new Promise((done) => child.once("exit", done));
  if (child.connected) child.disconnect();
  const grace = setTimeout(() => life.abort(), END_GRACE_MS);
  const last = setTimeout(() => child.kill("SIGKILL"), 2 * END_GRACE_MS);
  await ended;
  clearTimeout(grace);
  clearTimeout(last);
}
