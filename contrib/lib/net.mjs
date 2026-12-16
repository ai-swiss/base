// Requests from a module to the outside: one bounded call, and the one host test that decides where a key may go.

import { Failure } from "./cli.mjs";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/** True when `hostname` names this machine. */
export function isLoopbackHost(hostname) {
  return LOOPBACK_HOSTS.has(String(hostname).toLowerCase());
}

/** True when `url` is an address on this machine (a test server stands there in place of a tracker). */
export function isLoopbackUrl(url) {
  try {
    return isLoopbackHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** The largest answer a module reads. A model reply, a page of issues or a pull-request listing stays far below it. */
export const MAX_ANSWER_BYTES = 32 * 1024 * 1024;

/**
 * One request, its whole answer read as text, within `timeoutSeconds`. The limit covers the body too: an endpoint
 * that accepts the connection and then stays silent would otherwise hold the module for ever, and nothing outside
 * it (a pipeline, a person) would end it. An answer longer than `MAX_ANSWER_BYTES` is not read to its end, so an
 * endpoint cannot fill the memory of the module: it is a `Failure` of code 3, cause `reply`. A request that got no
 * answer is a `Failure` of code 3, cause `network`; any status is returned, for the caller to judge.
 */
export async function request(url, options, timeoutSeconds) {
  try {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutSeconds * 1000) });
    const text = await readBounded(res);
    return { status: res.status, headers: res.headers, text };
  } catch (err) {
    if (err instanceof Failure) throw err;
    if (err && err.name === "TimeoutError") throw new Failure(3, "network", `no answer within ${timeoutSeconds} s`);
    throw new Failure(3, "network", err instanceof Error ? err.message : String(err));
  }
}

// The body of `res` as UTF-8 text, as `res.text()` decodes it, read chunk by chunk up to `MAX_ANSWER_BYTES`.
async function readBounded(res) {
  if (!res.body) return "";
  const chunks = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_ANSWER_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Failure(3, "reply", `answer larger than ${MAX_ANSWER_BYTES / 1024 / 1024} MiB, not read`);
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}
