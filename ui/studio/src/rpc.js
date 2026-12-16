// How the page reaches the program: JSON-RPC calls to POST /mcp, the reads of /studio-config, /docs and /ext-call,
// and in an export the recorded answers in place of a server. The one place that sends a request.

import { formatBaseCommand } from "./cli-command.js";
import { adaptEnvelope, adaptToolRequest, READ_TOOLS } from "./envelope.js";
import { t } from "./messages.js";
import { isExportMode, lookupRecorded } from "./recorded.js";
import { invalidate } from "./render.js";
import { adoptBaselineDigest, app, getBaselineDigest, isFolderChanged, markFolderChanged, setBaselineDigest, startBaseline } from "./state.js";

// A call that got no answer of the program: the network (`network`), a read that did not end within its limit
// (`timeout`, with the limit in seconds as its code), a token or an origin the server refuses (`denied`, with the
// status 401 or 403 as its code), or an answer that is no JSON-RPC result (`rpc`, with the code and the message).
export class RpcFailure extends Error {
  constructor(kind, code, message) {
    super(message || kind);
    this.kind = kind;
    this.code = code === undefined ? "" : code;
  }
}

// How long the page waits, tied to the limits of the server. A read that runs no module (the session, the
// configuration, the documentation) waits at most for the longest step the server bounds on such a read, a git
// call of 60 s (src/core/git.mjs), and 30 s more: past that it never answers, and the page says so. `tools/call`
// is never cut: `test` and `run` call modules one after the other, each under `time_limit` or
// `module_time_limit` of the configuration, which the page does not know, so a long call is said to be still
// running after `stillRunningMs` and its answer is awaited. `/ext-call` is bounded by the server itself
// (`timeout_ms` of the backend, else `module_time_limit`) and always answers.
export const RPC_LIMITS = { readMs: 90000, stillRunningMs: 10000 };

const EMPTY_CONFIG = () => ({ views: [], extensions: [], messages: {} });

// The revision of MCP the page speaks: a property of this code, which changes only with the way it calls, so it is
// written here. The version of the page is the version of the package: ui/studio/build.mjs writes it into the page
// as `STUDIO_VERSION`. The modules read from source (the unit tests) have no build, and say `source`.
export const MCP_PROTOCOL_VERSION = "2025-11-25";
export const STUDIO_CLIENT_VERSION = typeof STUDIO_VERSION === "string" ? STUDIO_VERSION : "source";
let nextRpcId = 1;
let onCall = null;
let onBaselineChanged = null;

// What the page does when a call joins the list of `Commands` (`onCall`), and when an answer shows another state
// of the folder than the baseline (`onBaselineChanged`, with the new digest).
export function observeCalls(observer) {
  onCall = observer.onCall || null;
  onBaselineChanged = observer.onBaselineChanged || null;
}

function authHeaders(token, withJsonContentType) {
  const h = { "X-BASE-Studio": "1" };
  if (token) h["Authorization"] = "Bearer " + token;
  if (withJsonContentType) h["Content-Type"] = "application/json";
  return h;
}

// Every request of the page: with a limit in milliseconds, it is aborted once the limit passes and fails as
// `timeout`; with null it waits for the server, which bounds it. With `reads403`, the caller reads a 403 itself.
/** @param {string} path @param {any} init @param {number | null} limitMs @param {boolean} [reads403] @param {AbortSignal} [outerSignal] */
async function send(path, init, limitMs, reads403 = false, outerSignal = undefined) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) controller.abort();
    else outerSignal.addEventListener("abort", onAbort, { once: true });
  }
  const timer = limitMs ? setTimeout(() => controller.abort(), limitMs) : 0;
  let resp;
  try {
    resp = await fetch(path, Object.assign({}, init, { signal: controller.signal }));
  } catch (_) {
    if (outerSignal && outerSignal.aborted) throw new RpcFailure("aborted");
    if (controller.signal.aborted) throw new RpcFailure("timeout", Math.round(limitMs / 1000));
    throw new RpcFailure("network");
  } finally {
    if (timer) clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener("abort", onAbort);
  }
  // A token the server does not take (401) or a request it does not answer (403): the page says the same thing.
  if (resp.status === 401 || (resp.status === 403 && !reads403)) throw new RpcFailure("denied", resp.status);
  return resp;
}

async function jsonOf(resp) {
  try {
    return await resp.json();
  } catch (_) {
    throw new RpcFailure("rpc", resp.status, t("S.chrome.err_detail.not_json"));
  }
}

/** @param {string} method @param {any} params @param {string} token @param {AbortSignal} [signal] */
export async function rpcRequest(method, params, token, signal) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: nextRpcId++, method, params: params || {} });
  const resp = await send("/mcp", { method: "POST", headers: authHeaders(token, true), body }, method === "tools/call" ? null : RPC_LIMITS.readMs, false, signal);
  if (!resp.ok) throw new RpcFailure("rpc", resp.status, resp.statusText || t("S.chrome.err_detail.http"));
  const data = await jsonOf(resp);
  if (data && data.error) throw new RpcFailure("rpc", data.error.code, data.error.message);
  return data ? data.result : null;
}

// The configuration of the server, or `{ unread: <status> }` beside an empty one when the server could not give
// it: the page then says so instead of showing a Studio without its views and extensions.
export async function fetchStudioConfig(token) {
  if (isExportMode()) return EMPTY_CONFIG();
  const resp = await send("/studio-config", { method: "GET", headers: authHeaders(token, false) }, RPC_LIMITS.readMs);
  if (!resp.ok) return Object.assign(EMPTY_CONFIG(), { unread: resp.status });
  const cfg = await jsonOf(resp);
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return Object.assign(EMPTY_CONFIG(), { unread: resp.status });
  return {
    views: Array.isArray(cfg.views) ? cfg.views : [],
    extensions: Array.isArray(cfg.extensions) ? cfg.extensions : [],
    messages: cfg.messages && typeof cfg.messages === "object" ? cfg.messages : {}
  };
}

// The refusal of a 403 of `/ext-call`: the code and the reason its JSON body names (a server started without `--run`
// answers R06 `no permission`), else the request refused before any backend, `forbidden`.
async function forbiddenOf(resp) {
  let data = null;
  try {
    data = await resp.json();
  } catch (_) {
    // A 403 with the server's fixed sentence (another host, another origin, no subject) holds no JSON.
  }
  if (data && typeof data.code === "string" && typeof data.reason === "string") return { ok: false, code: data.code, reason: data.reason };
  return { ok: false, code: "R06", reason: "forbidden" };
}

// The answer is for the frame of an extension: a code and a reason in English, never shown to the person.
export async function callExtensionBackend(extensionId, payload, token) {
  let resp;
  try {
    resp = await send("/ext-call", { method: "POST", headers: authHeaders(token, true), body: JSON.stringify({ extension: extensionId, payload }) }, null, true);
  } catch (err) {
    if (err && err.kind === "denied") return { ok: false, code: "R06", reason: "forbidden" };
    return { ok: false, code: "R08", reason: "network error" };
  }
  if (resp.status === 403) return forbiddenOf(resp);
  if (resp.status === 404) return { ok: false, code: "R08", reason: "extension backend not configured" };
  if (resp.status === 400) return { ok: false, code: "shape", reason: "invalid payload" };
  try {
    const data = await resp.json();
    if (!resp.ok) return { ok: false, code: (data && data.code) || "R08", reason: (data && data.reason) || "backend failed" };
    return { ok: true, result: data };
  } catch {
    // Non-JSON response body from extension backend.
    return { ok: false, code: "R08", reason: "not JSON" };
  }
}

export async function initializeSession(token) {
  if (isExportMode()) {
    return { rootName: "", roots: [], tools: new Set(READ_TOOLS), config: EMPTY_CONFIG() };
  }
  const initRes = await rpcRequest(
    "initialize",
    { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "base-studio", version: STUDIO_CLIENT_VERSION } },
    token
  );
  const toolsRes = await rpcRequest("tools/list", {}, token);
  const config = await fetchStudioConfig(token);
  // The server's own facts stand in the one member `base` of `experimental` (program 4.1).
  const exp = (initRes && initRes.capabilities && initRes.capabilities.experimental) || {};
  const base = exp.base && typeof exp.base === "object" ? exp.base : {};
  const tools = new Set();
  for (const tool of (toolsRes && Array.isArray(toolsRes.tools) ? toolsRes.tools : [])) {
    if (tool && tool.name) tools.add(tool.name);
  }
  return { rootName: typeof base.rootName === "string" ? base.rootName : "", roots: Array.isArray(base.roots) ? base.roots : [], tools, config };
}

// A read of the documentation: `{ ok: true, value }`, or `{ ok: false, status }` with the HTTP status (0 when the
// server was not reached, with `timedOut` when it did not answer within its limit). An export has no documentation
// to read and is never asked.
async function readDocs(path, token) {
  let resp;
  try {
    resp = await send(path, { method: "GET", headers: authHeaders(token, false) }, RPC_LIMITS.readMs);
  } catch (err) {
    if (err && err.kind === "denied") return { ok: false, status: 403 };
    return err && err.kind === "timeout" ? { ok: false, status: 0, timedOut: true } : { ok: false, status: 0 };
  }
  if (!resp.ok) return { ok: false, status: resp.status };
  try {
    return { ok: true, value: await resp.json() };
  } catch (_) {
    return { ok: false, status: resp.status };
  }
}

/** @param {string} token */
export async function fetchDocsList(token) {
  const res = await readDocs("/docs", token);
  if (!res.ok) return res;
  return Array.isArray(res.value && res.value.docs) ? { ok: true, value: res.value.docs } : { ok: false, status: 200 };
}

export function fetchDocContent(docId, token) {
  return readDocs("/docs/" + encodeURIComponent(docId), token);
}

// The drafts of the editor, which a server with `--write` holds under `.proposed/` (program 4.5, 5.1). Each answer
// says whether it was taken: a draft not kept, or drafts not read, are said to the person, never taken for done.
/**
 * The drafts of the folder: `{ ok: true, drafts }`, or `{ ok: false, status }` where they could not be read (status 0:
 * no answer).
 * @param {{ token?: string, root?: string }} ctx
 */
export async function fetchDrafts(ctx) {
  if (isExportMode()) return { ok: true, drafts: [] };
  try {
    const h = authHeaders(ctx ? ctx.token : "", false);
    if (ctx && ctx.root) h["X-BASE-Folder"] = ctx.root;
    const resp = await send("/draft", { method: "GET", headers: h }, RPC_LIMITS.readMs);
    if (!resp.ok) return { ok: false, status: resp.status };
    const data = await resp.json();
    return Array.isArray(data && data.drafts) ? { ok: true, drafts: data.drafts } : { ok: false, status: resp.status };
  } catch (err) {
    return { ok: false, status: 0, error: String(err) };
  }
}

/**
 * Save or discard one draft: `{ ok: true }`, or `{ ok: false, status, code }` (status 0: no answer).
 * @param {{ token?: string, root?: string }} ctx
 * @param {{ action: "save" | "discard", address: string, file: string, text?: string, base?: string }} entry
 */
export async function postDraft(ctx, entry) {
  if (isExportMode()) return { ok: true };
  try {
    const body = Object.assign({}, entry, ctx && ctx.root ? { folder: ctx.root } : {});
    const resp = await send("/draft", { method: "POST", headers: authHeaders(ctx ? ctx.token : "", true), body: JSON.stringify(body) }, RPC_LIMITS.readMs);
    if (resp.ok) return { ok: true };
    let code = null;
    try {
      const answered = await resp.json();
      code = answered && typeof answered.code === "string" ? answered.code : null;
    } catch {
      // A refusal with no JSON body (413) is named by its status alone.
    }
    return { ok: false, status: resp.status, code };
  } catch (err) {
    return { ok: false, status: 0, code: null, error: String(err) };
  }
}

function definedOnly(rawArgs) {
  const args = {};
  for (const [k, v] of Object.entries(rawArgs && typeof rawArgs === "object" ? rawArgs : {})) {
    if (v !== undefined) args[k] = v;
  }
  return args;
}

// Holds the digest of an answer against the baseline of the root shown: the first digest becomes the baseline,
// a `keep` or an `undo` that wrote moves it to the state the call leaves (the digest of its envelope), and any other
// digest means that the folder changed. An
// answer for a root that is no longer shown (the person switched while it ran) says nothing of the root shown.
// state.js is the one writer of the baseline.
function holdAgainstBaseline(tool, env, rootKey) {
  if (app.baseline.root !== rootKey) return;
  const written = (tool === "keep" || tool === "undo") && !env.refusal && env.result && typeof env.result.outcome === "string";
  if (written) {
    setBaselineDigest(env.digest);
  } else if (!getBaselineDigest()) {
    adoptBaselineDigest(env.digest);
  } else if (getBaselineDigest() !== env.digest) {
    markFolderChanged();
    if (typeof onBaselineChanged === "function") onBaselineChanged(env.digest);
  }
}

// A call that has not answered after `stillRunningMs` is said in the banners (`app.stillRunning`) until it
// answers or fails; the last call to start is the one said.
async function whileSayingStillRunning(tool, run) {
  const mine = { tool };
  const timer = setTimeout(() => {
    app.stillRunning = mine;
    invalidate("banners");
  }, RPC_LIMITS.stillRunningMs);
  try {
    return await run();
  } finally {
    clearTimeout(timer);
    if (app.stillRunning === mine) {
      app.stillRunning = null;
      invalidate("banners");
    }
  }
}

// The call joins the list of `Commands`, unless it is silent or no command makes it (the tool `runs` reads the store
// of runs of the server, which the command line has no word for): the list holds only commands a person can type.
function recordCall(tool, args, opts) {
  if (opts.silent) return;
  const command = formatBaseCommand(tool, args);
  if (command === null) return;
  app.screenCalls.push({ tool, args, command });
  if (typeof onCall === "function") onCall();
}

// What a `find` answer said of each thing (its kind and description) is kept for the titles of the root shown.
function keepSeenDescriptions(env) {
  const seen = env && env.result && Array.isArray(env.result.seenDescriptions) ? env.result.seenDescriptions : [];
  for (const [address, said] of seen) app.seenDescriptions.set(address, said);
}

// In an export: the answer recorded for this call, whose digest is the baseline of the export.
function callRecorded(tool, args) {
  const hit = lookupRecorded(tool, args);
  if (!hit) return { notInExport: true, envelope: null, isError: false, text: "" };
  const env = adaptEnvelope(tool, hit.structuredContent || null);
  if (env && env.digest && !getBaselineDigest()) adoptBaselineDigest(env.digest);
  keepSeenDescriptions(env);
  return { notInExport: false, envelope: env, isError: Boolean(hit.isError), text: hit.content && hit.content[0] ? hit.content[0].text : "" };
}

// The reads unanswered, by tool, arguments (the folder included) and token. The server answers one call at a time,
// so a read asked again while the same read waits (a screen whose load a newer route superseded asks for the index
// that the new route asks for too) takes that answer instead of queueing a second request behind it. A call that is
// not a read, and a Reload, empty the list: a read asked after either is sent, never given an answer that the server
// computed before it.
/** @type {Map<string, Promise<any>>} */
const readsInFlight = new Map();

export function forgetReadsInFlight() {
  readsInFlight.clear();
}

/** @param {string} tool @param {Record<string, unknown>} sendArgs @param {string} token @param {any} [opts] @returns {Promise<any>} */
function sendToolCall(tool, sendArgs, token, opts) {
  if (opts && opts.background) return rpcRequest("tools/call", { name: tool, arguments: sendArgs }, token, opts.signal);
  const request = () => whileSayingStillRunning(tool, () => rpcRequest("tools/call", { name: tool, arguments: sendArgs }, token, opts && opts.signal));
  if (!READ_TOOLS.includes(tool)) {
    readsInFlight.clear();
    return request();
  }
  const key = JSON.stringify([tool, sendArgs, token]);
  const pending = readsInFlight.get(key);
  if (pending) return pending;
  const sent = request().finally(() => {
    if (readsInFlight.get(key) === sent) readsInFlight.delete(key);
  });
  readsInFlight.set(key, sent);
  return sent;
}

// To the server: the call for the root of `ctx`, its answer held against the baseline of that root.
/** @param {string} tool @param {any} args @param {any} ctx @param {any} opts */
async function callLive(tool, args, ctx, opts) {
  const sendArgs = Object.assign({}, args);
  const rootKey = (ctx && ctx.root) || "";
  // A server of several folders takes the folder of each call in the property `folder`.
  if (rootKey) sendArgs.folder = rootKey;
  // The baseline digest belongs to one root: another root starts its own, so switching roots never reads as
  // "the folder changed".
  if (!opts.sideRoot && app.baseline.root !== rootKey) startBaseline(rootKey);

  const res = await sendToolCall(tool, sendArgs, ctx ? ctx.token : "", opts);
  if (!res || !res.structuredContent || typeof res.structuredContent !== "object") {
    throw new RpcFailure("rpc", "", t("S.chrome.err_detail.no_answer", { tool }));
  }
  const env = adaptEnvelope(tool, res.structuredContent);
  const isDiskState = (!sendArgs.state || sendArgs.state === "disk") && (!env.source || env.source === "disk");
  if (env.digest && isDiskState && !opts.ignoreDigestDrift && !opts.sideRoot) holdAgainstBaseline(tool, env, rootKey);
  if (!opts.sideRoot) keepSeenDescriptions(env);
  return { notInExport: false, envelope: env, isError: Boolean(res.isError), text: res.content && res.content[0] ? res.content[0].text : "" };
}

// Calls a tool and returns `{ notInExport, envelope, isError, text }`. `envelope` is always an object, in the
// shape of envelope.js, except in an export that never recorded the call (`notInExport`, envelope null).
// Options: `silent` keeps the call out of `Commands`; `sideRoot` is a call for another root than the one shown,
// which leaves the baseline alone; `ignoreDigestDrift` reads a state that is known to differ.
export async function callTool(tool, rawArgs, ctx, options) {
  const opts = options || {};
  const args = adaptToolRequest(tool, definedOnly(rawArgs));
  recordCall(tool, args, opts);
  return isExportMode() ? callRecorded(tool, args) : callLive(tool, args, ctx, opts);
}

// The read of a return to the page (program 5.2): one `check`, kept out of `Commands`, whose digest is held against
// the baseline as the digest of every answer is, so that a folder changed meanwhile raises the banner and nothing else
// moves. None in an export, which has no server, none once the page knows the folder changed, and none before a
// first answer gave a digest to compare with. Says whether it read.
/** @param {any} ctx @returns {Promise<boolean>} */
export async function readOnReturn(ctx) {
  if (isExportMode() || isFolderChanged() || !getBaselineDigest()) return false;
  await callTool("check", {}, ctx, { silent: true });
  return true;
}
