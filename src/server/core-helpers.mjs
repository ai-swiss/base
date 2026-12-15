// Shared helpers for `src/server/core.mjs`: JSON-RPC envelope predicates, confined put reader,
// tool-call result formatting, audit outcome recording, and MCP host elicitation preview.

import { randomUUID } from 'node:crypto';
import { basename, dirname, isAbsolute, join, sep } from 'node:path';
import { sideStoreOf } from '../core/agreed.mjs';
import { answerEnvelope, makeRefusalEnvelope, RefusalError, refusalWithHint, stateContext } from '../core/envelope.mjs';
import { readNoFollow } from '../core/fsport.mjs';
import { headEntry } from '../core/next.mjs';
import { realPath, resolveRealpath } from '../core/paths.mjs';
import { parseStateRef } from '../core/sources.mjs';
import { renderTextForm } from '../core/text-form.mjs';
import { OPERATION_CALLS } from '../ops/index.mjs';
import { serverOptions } from '../ops/table.mjs';
import { callRecord } from './audit.mjs';
import { askHostForKeep } from './elicitation.mjs';

export const PARSE_ERROR = Object.freeze({ jsonrpc: '2.0', error: Object.freeze({ code: -32700, message: 'Parse error' }) });
export const INVALID_REQUEST = Object.freeze({ code: -32600, message: 'Invalid Request' });
export const MODERN_STATUS = { '-32602': 400, '-32020': 400, '-32022': 400, '-32601': 404 };
export const TRACE_BEFORE_ACT = new Set(['keep', 'undo', 'run', 'test']);

/** @param {unknown} v */
export const isRequestId = (v) => typeof v === 'string' || Number.isInteger(v);
/** @param {any} msg */
export const isMessage = (msg) => msg !== null && typeof msg === 'object' && !Array.isArray(msg) && msg.jsonrpc === '2.0' && typeof msg.method === 'string';

/** Whether a parsed message is a notification (no `id` member). @param {any} msg */
export const isNotification = (msg) => isMessage(msg) && !Object.hasOwn(msg, 'id');
/** The `id` member of the response to a parsed message, or `{}`. @param {any} msg */
export const idMember = (msg) => (msg !== null && typeof msg === 'object' && !Array.isArray(msg) && isRequestId(msg.id) ? { id: msg.id } : {});

/** Decode optional `=?base64?...?=` header value. @param {string | undefined} header */
export function headerValue(header) {
  if (typeof header !== 'string') return undefined;
  const m = /^=\?base64\?([A-Za-z0-9+/=]*)\?=$/.exec(header);
  return m ? Buffer.from(m[1], 'base64').toString('utf8') : header;
}

/** Refuse bare `<path>` entries in `put` on the server door (no stdin). @param {string[] | null | undefined} put */
export function refuseBarePut(put) {
  for (const spec of put ?? []) {
    if (!spec.includes('=')) throw new RefusalError('R01', 'form', `put: ${spec}=<file under .proposed/>`);
  }
}

/**
 * The reader of `put` on the server: a regular file under `.proposed/` or the undone store, by its real parent, opened
 * without following a link. Where the platform has no O_NOFOLLOW the entry is tested by lstat before the open and the
 * file opened must be that same entry, so a link as the last component is refused there too (Part 1, I.3.8); on a
 * volume that gives no file index that sameness cannot be proven, and the read is refused R04 `not read`.
 * `readOptions` are those of `readNoFollow`, named by a test to prove a platform or a volume it does not run on.
 * @param {string} root @param {{ noFollowFlag?: number, statusOf?: (st: import('node:fs').BigIntStats) => import('../core/file-identity.mjs').FileStatus }} [readOptions]
 */
export function confinedRead(root, readOptions = {}) {
  return (/** @type {string} */ file) => {
    const places = [join(resolveRealpath(root), '.proposed'), join(resolveRealpath(sideStoreOf(root).side), 'undone')];
    const abs = isAbsolute(file) ? file : join(root, file);
    /** @type {Buffer | null | 'not a regular file'} */
    let bytes;
    try {
      const parentReal = realPath(dirname(abs));
      const allowed = places.some((place) => parentReal === place || parentReal.startsWith(place + sep));
      if (!allowed) throw new RefusalError('R04', 'not read', file);
      bytes = readNoFollow(join(parentReal, basename(abs)), readOptions);
    } catch (err) {
      if (err instanceof RefusalError) throw err;
      throw new RefusalError('R04', 'not read', file);
    }
    if (!Buffer.isBuffer(bytes)) throw new RefusalError('R04', 'not read', file);
    return bytes;
  };
}

/** Parse state reference options (`from`) before any state is read. @param {any} tool @param {any} argsObj */
export function parseReferences(tool, argsObj) {
  for (const o of serverOptions(tool)) if (o.reference && argsObj[o.name] !== undefined) parseStateRef(argsObj[o.name]);
}

/** Format an operation envelope as an MCP `CallToolResult` with `folder:` header. @param {any} envelope @param {string | null} folderName */
export function formatToolCallResult(envelope, folderName) {
  const isError = envelope.refusal !== null;
  const rendered = renderTextForm(envelope);
  const body = isError
    ? [rendered.stderr, rendered.stdout].filter(Boolean).join('')
    : (rendered.stdout || rendered.stderr);
  const text = folderName === null ? body : `folder: ${folderName}\n${body}`;
  const served = folderName === null ? envelope : { ...envelope, head: [headEntry('folder', [folderName]), ...(envelope.head ?? [])] };
  return { structuredContent: served, content: [{ type: 'text', text }], isError };
}

/** Format a caught error as a refusal envelope, logging defects to stderr. */
export function refusalEnvelopeOf(/** @type {any} */ err, /** @type {string} */ name, /** @type {string} */ opName, /** @type {any} */ envArgs, /** @type {any} */ refCtx, /** @type {any} */ catalog) {
  if (!(err instanceof RefusalError)) {
    process.stderr.write(`serve: R09 defect in the tool ${name}: ${err && err.stack ? err.stack : String(err)}\n`);
  }
  const refErr = err instanceof RefusalError ? err : new RefusalError('R09', 'defect', null);
  if (refErr.code === 'R03' && (!refErr.findings || refErr.findings.length === 0)) {
    refErr.findings = refCtx.errorFindings;
  }
  return makeRefusalEnvelope(refErr, { operation: opName, argumentsObj: envArgs, source: refCtx.source, state: refCtx.state, digest: refCtx.digest }, catalog);
}

/** Append the outcome audit record when auditing is active, substituting an R04 refusal if writing fails. */
export async function recordAuditOutcome(/** @type {any} */ { audit, catalog, envelope, checked, folderName, subject, name, opName, envArgs, refCtx, allowance, callId, elicitationNote }) {
  if (audit === null) return envelope;
  try {
    const recorded = checked ? envelope : { ...envelope, arguments: {} };
    const rec = callRecord({ callId, folder: folderName, subject, tool: name, envelope: recorded, allowance, wordsOf: audit.wordsOf, elicitation: elicitationNote });
    await audit.append(rec);
    return envelope;
  } catch (err) {
    const refErr = err instanceof RefusalError ? err : refusalWithHint('R04', 'not read', audit.file, 'hint not written');
    return makeRefusalEnvelope(refErr, { operation: opName, argumentsObj: envArgs, source: refCtx.source, state: refCtx.state, digest: refCtx.digest }, catalog);
  }
}

/** Bounded address string for `started` audit records (called after schema validation). @param {any} exposedTarget @param {any} envArgs */
function startedAddressOf(exposedTarget, envArgs) {
  if (exposedTarget) return exposedTarget.address;
  if (typeof envArgs.address === 'string') return envArgs.address;
  if (Array.isArray(envArgs.address)) return envArgs.address.join(' ');
  return null;
}

/** Run `change` with `wait: false`, verify witness, render full text print, and prompt the host (X122). */
export async function elicitKeepFor(/** @type {any} */ { envArgs, argsObj, target, transport, onProgress, loadServerState, holdPin, catalog, config, allowRun, allowWrite, allowedRoots, runOptions, elicitation }) {
  const stateObj = loadServerState(argsObj.state ?? 'disk', target.root, onProgress);
  holdPin(stateObj);
  const changeArgs = { ...envArgs };
  delete changeArgs.witness;
  const preview = await OPERATION_CALLS.change(stateObj, changeArgs, {
    catalog, config, standDir: target.root, passStderr: false, wait: false,
    loadFrom: (/** @type {string} */ ref) => loadServerState(ref, target.root, onProgress),
    allowFetch: allowRun, readStdin: () => Buffer.alloc(0), readPut: confinedRead(target.root),
    door: { write: allowWrite }, testOptions: { isServer: true, allowedRoots }, runOptions, onProgress,
  });
  if (preview?.result?.witness !== envArgs.witness) {
    throw new RefusalError('R05', 'changed since shown', 'proposal');
  }
  const previewEnv = answerEnvelope('change', changeArgs, stateContext(stateObj, catalog), preview);
  const rendered = renderTextForm(previewEnv);
  const printText = [rendered.stdout, rendered.stderr].filter(Boolean).join('').trim();
  const timeoutMs = elicitation?.timeoutMs ?? (config.attest_time_limit * 1000);
  return askHostForKeep({ printText, witness: String(envArgs.witness), timeoutMs, elicit: transport.elicit });
}

/** Build an MCP progress callback when the caller supplied a progressToken and the transport supports notify. */
export function progressSink(/** @type {any} */ params, /** @type {any} */ transport) {
  const tok = params?._meta?.progressToken;
  if (typeof transport?.notify !== 'function' || !(typeof tok === 'string' || Number.isInteger(tok))) return null;
  return (/** @type {any} */ p) => transport.notify({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: tok, ...p } });
}

/**
 * Append the trace-before-act `started` audit line; returns `{ callId, refusal }`, the refusal null once the line
 * holds. A line whose append failed once its write began may stand in the record: the line of the refusal is appended
 * after it, where the record takes one, and closes it; the answer is the refusal either way.
 */
export async function writeStartedAudit(/** @type {any} */ { audit, catalog, opName, folderName, subject, name, exposedTarget, envArgs, refCtx, elicitationNote }) {
  if (audit === null || !TRACE_BEFORE_ACT.has(opName)) return { callId: null, refusal: null };
  const callId = randomUUID();
  try {
    await audit.append({
      event: 'started', call_id: callId, folder: folderName, subject, tool: name, operation: opName,
      address: startedAddressOf(exposedTarget, envArgs),
    });
    return { callId, refusal: null };
  } catch (err) {
    const refErr = err instanceof RefusalError ? err : refusalWithHint('R04', 'not read', audit.file, 'hint not written');
    const env = makeRefusalEnvelope(refErr, { operation: opName, argumentsObj: envArgs, source: refCtx.source, state: refCtx.state, digest: refCtx.digest }, catalog);
    await recordAuditOutcome({ audit, catalog, envelope: env, checked: true, folderName, subject, name, opName, envArgs, refCtx, allowance: null, callId, elicitationNote });
    return { callId, refusal: { result: formatToolCallResult(env, folderName) } };
  }
}

/** Write the server-start audit line, having said on stderr each orphan `started` line, fragment and break of the chain. */
export async function recordServerStart(/** @type {any} */ { audit, allowances, hasFolders, folders, baseRootName, rootDir, pin, allowWrite, allowRun }) {
  if (audit === null) return;
  const prev = typeof audit.inspect === 'function' ? audit.inspect() : null;
  if (prev && prev.unknownOutcomes.length > 0) {
    process.stderr.write(`audit: ${audit.file}: ${prev.unknownOutcomes.length} started record(s) have unknown outcome (${prev.unknownOutcomes.map((/** @type {any} */ u) => u.call_id).join(', ')})\n`);
  }
  if (prev && (prev.hasFragment || prev.fragments.length > 0)) {
    process.stderr.write(`audit: ${audit.file}: incomplete fragment in audit record\n`);
  }
  // The new start line chains to the last line as it stands, so a break before it would no longer show: it is said now.
  if (prev && prev.chainBreak !== null) {
    process.stderr.write(`audit: ${audit.file}: line ${prev.chainBreak} does not chain to the line before it: a line was removed or changed\n`);
  }
  const lines = allowances ? [...allowances.values()].flat().map((/** @type {any} */ l) => ['allow', l.root, l.subject, l.date, [...l.pairs]]) : [];
  await audit.append({ event: 'start', folders: Object.fromEntries(hasFolders ? folders : [[baseRootName, rootDir]]), pin, write: allowWrite, run: allowRun, allowances: lines });
}
