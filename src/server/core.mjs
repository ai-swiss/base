// The core of the MCP server: one message in, one answer out, whatever the transport. It offers the operations of the
// command line as tools, each only with the permission the server was started with, runs a tool of a folder only
// where the allowance file read at start lists it with its bytes as they are now, and speaks both eras of the
// protocol: `initialize` for the legacy revisions, per-request metadata and `server/discover` for the modern ones
// (program §4, The tool server; CONCEPTION 4.2, 4.4 and 5, item 3).

import { basename } from 'node:path';
import { answerEnvelope, makeEnvelope, RefusalError, refusalWithHint, stateContext } from '../core/envelope.mjs';
import { serverNextLines } from '../ops/next-lines.mjs';
import { resolveRealpath } from '../core/paths.mjs';
import { opRuns } from '../core/run-store.mjs';
import { parseStrictJson } from '../core/safe-json.mjs';
import { createStateCache, loadState } from '../core/sources.mjs';
import { PROGRAM_VERSION } from '../core/version.mjs';
import { toolEffect } from '../core/effect.mjs';
import { OPERATION_CALLS } from '../ops/index.mjs';
import { findWordFilters } from '../ops/find.mjs';
import { rootKernel } from '../ops/root-kernel.mjs';
import { SERVER_TOOLS } from '../ops/table.mjs';
import { createAdditions } from './additions.mjs';
import { lineLists, toolDigestOf } from './allowances.mjs';
import {
  confinedRead, elicitKeepFor, formatToolCallResult, headerValue, idMember, INVALID_REQUEST, isMessage,
  isNotification, isRequestId, MODERN_STATUS, PARSE_ERROR, parseReferences, progressSink, recordAuditOutcome,
  recordServerStart, refusalEnvelopeOf, refuseBarePut, TRACE_BEFORE_ACT, writeStartedAudit,
} from './core-helpers.mjs';
import { shouldElicit } from './elicitation.mjs';
import { META_CAPABILITIES, META_SERVER_INFO, modernRevisionAsked, protocolRevisions, settleLegacyRevision, supportedVersions } from './protocol.mjs';
import { instructionsText, sharedLanguage } from './instructions.mjs';
import { argumentsOf, buildToolSchemas, computeExposedTools, CORE_TOOL_ORDER, mergeExposed, TOOL_ANNOTATIONS, TOOL_DESCRIPTIONS, validateArgsAgainstSchema } from './tools.mjs';

export { idMember, isNotification, PARSE_ERROR };

/**
 * The core of one server: `handleJsonRpc` answers one JSON-RPC message, whatever the transport, and `callTool` one
 * call of a tool. `sessionful` is true for a transport that holds one client for its life (standard input and
 * output): there alone what `initialize` says of the client holds for the calls that follow it.
 * @param {Record<string, any>} opts
 */
export function createMcpCore({
  rootDir,
  folders = null,
  config,
  catalog,
  allowWrite = false,
  allowRun = false,
  allowances = null,
  exposeTools = false,
  runsDir = null,
  runsLabel = runsDir,
  pin = null,
  audit = null,
  elicitation = null,
  stateCache: initialStateCache = null,
  fixedDiskState = null,
  sessionful = false,
}) {
  /** @type {Record<string, unknown> | null} */
  let sessionClientInfo = null;
  /** @type {Record<string, unknown> | null} */
  let sessionClientCaps = null;
  // Writes (keep, undo, run) serialize one by one; reads never wait behind them (X231).
  let writeChain = Promise.resolve();
  const serializeWrite = (/** @type {() => Promise<any>} */ fn) => {
    const next = writeChain.then(fn, fn);
    writeChain = next.then(() => {}, () => {});
    return next;
  };
  const hasFolders = folders !== null && folders.size > 0;
  const schemas = buildToolSchemas(hasFolders);
  const revisions = protocolRevisions();

  // A tool is offered when the option of `serve` that its permission names was given (program §4.3, Permission to
  // write and to execute).
  const granted = { write: allowWrite, run: allowRun, runs: Boolean(runsDir) };
  const toolNamed = new Map(SERVER_TOOLS.map((t) => [t.name, t]));
  const offeredSet = new Set(SERVER_TOOLS.filter((t) => t.permission === null || granted[t.permission]).map((t) => t.name));

  const baseRootName = basename(resolveRealpath(rootDir));
  const folderNames = hasFolders ? [...folders.keys()] : [baseRootName];
  const stateCache = initialStateCache || createStateCache(16);
  const allowedRoots = hasFolders ? [...folders.values()] : [rootDir];
  const loadOpts = { allowStdin: false, allowedRoots, stateCache };

  function loadServerState(refStr, targetRoot, onProgress = null) {
    if (fixedDiskState && refStr === 'disk' && targetRoot === rootDir) {
      return fixedDiskState;
    }
    return loadState(refStr, { standDir: targetRoot, ...loadOpts, onProgress });
  }

  /** The language of the kernel a served folder holds, read at start; null where it holds none or cannot be read. */
  function folderLanguage(/** @type {string} */ root) {
    try {
      return rootKernel(loadServerState('disk', root))?.language ?? null;
    } catch (err) {
      if (err instanceof RefusalError) return null;
      throw err;
    }
  }
  const instructionText = instructionsText(folderNames, sharedLanguage(allowedRoots.map(folderLanguage)));

  // Under `--pin` every answer reads the pinned state or none: a state digest other than the pinned one refuses the
  // call, with both digests, before anything of it is answered.
  function holdPin(stateObj) {
    if (pin === null || !stateObj || !stateObj.facts) return;
    if (stateObj.facts.digest !== pin) {
      throw new RefusalError('R03', 'served state differs from the pinned one', `${stateObj.facts.digest} ${pin}`);
    }
  }

  /** The folders whose tools `--expose-tools` offers: every folder served, each by its root. */
  const exposeRoots = hasFolders ? [...folders.values()] : [rootDir];
  const exposedMemo = new Map(exposeRoots.map((r) => [r, { digest: null, exposed: null }]));
  /** @type {Map<string, string | null>} */
  const exposedWhy = new Map();
  /** @type {Map<string, string>} */
  const withheldSaid = new Map();
  let exposedCount = 0;
  /**
   * Whether an allowance line of the server lists a tool with its bytes now (test L), so that it may be announced
   * read-only.
   * @param {any} stateObj @param {string} address
   */
  const covered = (stateObj, address) => {
    const digest = toolDigestOf(stateObj.facts, address);
    return digest !== null && lineLists(runOptions.allowanceLines(stateObj), address, digest);
  };
  // Some hosts list no more than this many tools of one server.
  const EXPOSED_NOTICE = 40;

  /**
   * The tools offered, and with `--expose-tools` the tools of every folder served: one entry per name, a name that two
   * folders give to two addresses taking the form of a digest, so that one name never runs two tools. `exposedStates`
   * holds the state on the disk each root was listed from, so the call that listed a tool runs on it.
   */
  function getOfferedTools() {
    const tools = [];
    for (const name of CORE_TOOL_ORDER) {
      if (!offeredSet.has(name)) continue;
      tools.push({
        name,
        description: TOOL_DESCRIPTIONS[name],
        inputSchema: schemas[name],
        annotations: TOOL_ANNOTATIONS[name],
      });
    }
    const exposedMap = new Map();
    const exposedStates = new Map();
    if (allowRun && exposeTools) {
      const listed = exposeRoots.map((root) => {
        const exp = computeExposedTools(() => loadServerState('disk', root), hasFolders, exposedMemo.get(root), covered);
        exposedStates.set(root, exp.stateObj);
        tellWhy(root, exp.why);
        tellWithheld(root, exp.withheld);
        return exp;
      });
      const merged = mergeExposed(listed);
      tools.push(...merged.list);
      for (const [n, t] of merged.byName) exposedMap.set(n, t);
      if ((merged.list.length > EXPOSED_NOTICE) !== (exposedCount > EXPOSED_NOTICE)) {
        if (merged.list.length > EXPOSED_NOTICE) process.stderr.write(`expose-tools: ${merged.list.length} folder tools are offered, and some hosts list no more than ${EXPOSED_NOTICE} tools of one server\n`);
      }
      exposedCount = merged.list.length;
    }
    return { tools: additions.listed(tools), exposedMap, exposedStates };
  }

  /**
   * The person who started the server reads on its standard error why the folder tools of a root are missing, once for
   * each change of the reason, and again when they are back.
   * @param {string} root @param {string | null} why
   */
  function tellWhy(root, why) {
    if ((exposedWhy.get(root) ?? null) === why) return;
    process.stderr.write(why === null
      ? `expose-tools: the folder tools${whereOf(root)} are offered again\n`
      : `expose-tools: no folder tool${whereOf(root)} is offered: refused: ${why}\n`);
    exposedWhy.set(root, why);
  }

  /**
   * The person who started the server reads which folder tools of a root are left out for an input that takes a name
   * the server reserves, once for each change of that list.
   * @param {string} root @param {Array<{ address: string, input: string }>} withheld
   */
  function tellWithheld(root, withheld) {
    const said = withheld.map((w) => `${w.address} (input ${w.input})`).join(', ');
    if ((withheldSaid.get(root) ?? '') === said) return;
    withheldSaid.set(root, said);
    if (said !== '') process.stderr.write(`expose-tools: a folder tool${whereOf(root)} is not offered, its input takes a name the server reserves: ${said}\n`);
  }

  /** How a line of the standard error names a root: ` of <name>` on a server of several folders. @param {string} root */
  function whereOf(root) {
    return hasFolders ? ` of ${[...folders].find(([, r]) => r === root)?.[0]}` : '';
  }

  /**
   * The folder a call names: with `--folders`, the property `folder`, required and one of the names given; else
   * the one folder served.
   * @returns {{ name: string, root: string }}
   */
  function targetOf(argsObj) {
    if (!hasFolders) return { name: baseRootName, root: rootDir };
    const list = { folders: folderNames.join(', ') };
    if (!argsObj || argsObj.folder === undefined || argsObj.folder === null) {
      throw refusalWithHint('R01', 'missing', 'folder', 'hint serve folders', list);
    }
    if (!folders.has(argsObj.folder)) {
      throw refusalWithHint('R01', 'form', argsObj.folder, 'hint serve folders', list);
    }
    return { name: argsObj.folder, root: folders.get(argsObj.folder) };
  }

  const runOptions = { allowanceLines: (/** @type {any} */ st) => (allowances ? allowances.get(resolveRealpath(st.rootDir)) || [] : []) };
  const PRINTED_MAX = 1024;
  /** @type {Set<string>} */
  const printed = new Set();
  const printedKey = (/** @type {string} */ root, /** @type {string | null} */ subject, /** @type {string} */ witness) => JSON.stringify([resolveRealpath(root), subject, witness]);

  /**
   * Run a tool over the server: the run clause on the door `server`, with the lines of the allowance file of this
   * root (test L; R06 `no allowance` carries the one line that would allow the tool, for whoever starts the server
   * to add). A witness is taken only from the table of those printed at this root for this subject, and leaves it at
   * use. The record of the call names the line used.
   * @param {any} stateObj @param {string} root @param {any} args @param {string | null} subject
   */
  async function runOverServer(stateObj, root, args, subject, onProgress = null) {
    const lines = runOptions.allowanceLines(stateObj);
    // A witness that the clause needs is taken from the table, once; any other the clause checks against the bytes.
    const witnessPrinted = (/** @type {string} */ w) => printed.delete(printedKey(root, subject, w));
    let out;
    try {
      // The call of the command line, on the door `server`: the same `next:` lines and the same form of the result.
      out = await OPERATION_CALLS.run(stateObj, args, { catalog, config, passStderr: false, runOptions: { ...runOptions, witnessPrinted }, standDir: root, loadFrom: () => { throw new Error('run reads no other state'); }, testOptions: {}, onProgress });
    } catch (err) {
      const shown = err instanceof RefusalError && err.refusalCause === 'call not shown' ? err.result?.witness : null;
      if (typeof shown === 'string') {
        printed.add(printedKey(root, subject, shown));
        if (printed.size > PRINTED_MAX) printed.delete(printed.values().next().value);
      }
      throw err;
    }
    const digest = toolDigestOf(stateObj.facts, args.address);
    return { out, allowance: digest !== null && lineLists(lines, args.address, digest) ? `${args.address} ${digest}` : null };
  }

  // An allowance file that lists a tool of level `attest` is refused when the server starts: no line can allow such
  // a tool, and the server never runs one (Part 1, I.6.2).
  for (const root of allowedRoots) {
    for (const line of runOptions.allowanceLines({ rootDir: root })) {
      for (const address of line.pairs.keys()) {
        let facts;
        try {
          facts = loadServerState('disk', root).facts;
        } catch (err) {
          if (err instanceof RefusalError) break;
          throw err;
        }
        if (facts.objects.get(address)?.kind === 'tool' && toolEffect(facts, address).level === 'attest') throw new RefusalError('R06', 'attest needs a person', address);
      }
    }
  }

  /** Validate permissions, folder, schema, references, and put form before elicitation or started audit. */
  function validateToolRequest({ isDeclaredCore, name, opName, argsObj, exposedTarget, tools, setEnvArgs }) {
    if (isDeclaredCore && !offeredSet.has(name)) {
      throw new RefusalError('R06', 'no permission', toolNamed.get(name).permission);
    }
    if (exposedTarget) {
      const schema = tools.find((/** @type {any} */ t) => t.name === name).inputSchema;
      const exposedVals = exposedTarget.inputs.map((/** @type {string} */ inp) => `${inp}=${argsObj[inp]}`);
      const envArgs = { address: exposedTarget.address, values: exposedTarget.inputs.map((/** @type {string} */ inp) => (argsObj[inp] === undefined ? null : argsObj[inp])), expect: null };
      setEnvArgs(envArgs);
      const target = targetOf(argsObj);
      validateArgsAgainstSchema(argsObj, schema, catalog);
      return { target, envArgs, exposedVals };
    }
    const envArgs = argumentsOf(name, argsObj);
    setEnvArgs(envArgs);
    const target = targetOf(argsObj);
    validateArgsAgainstSchema(argsObj, schemas[name], catalog, name);
    parseReferences(toolNamed.get(name), argsObj);
    if (opName === 'change' || opName === 'keep') refuseBarePut(envArgs.put);
    return { target, envArgs, exposedVals: null };
  }

  async function callTool(name, argsObj, { subject = null, onProgress = null, transport = null } = {}) {
    const isDeclaredCore = CORE_TOOL_ORDER.includes(name);
    const offered = isDeclaredCore ? null : getOfferedTools();
    const tools = offered ? offered.tools : [];
    const exposedTarget = offered ? (offered.exposedMap.get(name) ?? null) : null;
    if ((!isDeclaredCore && !exposedTarget) || !argsObj || typeof argsObj !== 'object' || Array.isArray(argsObj)) {
      return { jsonrpcError: { code: -32602, message: 'Invalid params' } };
    }
    const opName = exposedTarget ? 'run' : toolNamed.get(name).operation;
    const refCtx = { source: 'disk', state: null, digest: null, errorFindings: [] };
    let envArgs = {};
    let folderName = hasFolders ? null : baseRootName;
    let allowance = null;
    let elicitationNote = null;
    let checked = false;
    let target;
    let exposedVals = null;

    const failAudited = async (/** @type {unknown} */ err) => {
      const env = await recordAuditOutcome({
        audit, catalog, envelope: refusalEnvelopeOf(err, name, opName, envArgs, refCtx, catalog),
        checked, folderName, subject, name, opName, envArgs, refCtx, allowance, callId: null, elicitationNote: null,
      });
      return { result: formatToolCallResult(env, folderName) };
    };

    try {
      const prepared = validateToolRequest({ isDeclaredCore, name, opName, argsObj, exposedTarget, tools, setEnvArgs: (/** @type {any} */ a) => { envArgs = a; } });
      target = prepared.target;
      envArgs = prepared.envArgs;
      exposedVals = prepared.exposedVals;
      checked = true;
      folderName = target.name;
    } catch (err) {
      return failAudited(err);
    }

    if (opName === 'keep' && shouldElicit(elicitation, sessionClientInfo, sessionClientCaps, transport)) {
      try {
        elicitationNote = await elicitKeepFor({ envArgs, argsObj, target, transport, onProgress, loadServerState, holdPin, catalog, config, allowRun, allowWrite, allowedRoots, runOptions, elicitation });
      } catch (err) {
        return failAudited(err);
      }
    }

    const runBody = async () => {
      const startedAudit = await writeStartedAudit({ audit, catalog, opName, folderName, subject, name, exposedTarget, envArgs, refCtx, elicitationNote });
      if (startedAudit.refusal) return startedAudit.refusal;
      let envelope;
      try {
        envelope = await answerCall();
        if (elicitationNote !== null && envelope.result && envelope.refusal === null) {
          envelope = { ...envelope, result: { ...envelope.result, elicitation: elicitationNote } };
        }
      } catch (err) {
        envelope = refusalEnvelopeOf(err, name, opName, envArgs, refCtx, catalog);
      }
      if (envelope && Array.isArray(envelope.next)) {
        envelope = { ...envelope, next: serverNextLines(envelope.next, offeredSet) };
      }
      envelope = await recordAuditOutcome({ audit, catalog, envelope, checked, folderName, subject, name, opName, envArgs, refCtx, allowance, callId: startedAudit.callId, elicitationNote });
      return { result: formatToolCallResult(envelope, folderName) };
    };
    return TRACE_BEFORE_ACT.has(opName) ? serializeWrite(runBody) : runBody();

    async function answerCall() {
      if (exposedTarget) {
        const stateObj = offered.exposedStates.get(target.root) ?? loadServerState('disk', target.root, onProgress);
        holdPin(stateObj);
        Object.assign(refCtx, stateContext(stateObj, catalog));
        const ran = await runOverServer(stateObj, target.root, { address: exposedTarget.address, values: exposedVals, expect: null }, subject, onProgress);
        allowance = ran.allowance;
        return answerEnvelope('run', envArgs, refCtx, ran.out);
      }
      if (name === 'runs') return makeEnvelope({ operation: 'runs', argumentsObj: envArgs, result: opRuns(runsDir, argsObj, runsLabel || runsDir) });
      if (opName === 'find') findWordFilters(envArgs);
      const stateObj = loadServerState(argsObj.state ?? 'disk', target.root, onProgress);
      holdPin(stateObj);
      Object.assign(refCtx, stateContext(stateObj, catalog));
      if (opName === 'check' && envArgs.behind && !allowRun) throw new RefusalError('R06', 'no permission', 'run');
      if (opName === 'run') {
        const ran = await runOverServer(stateObj, target.root, { address: envArgs.address, values: envArgs.values, expect: envArgs.expect }, subject, onProgress);
        allowance = ran.allowance;
        return answerEnvelope('run', envArgs, refCtx, ran.out);
      }
      const out = await OPERATION_CALLS[opName](stateObj, envArgs, {
        catalog, config, standDir: target.root, passStderr: false,
        loadFrom: (ref) => { const from = loadServerState(ref, target.root, onProgress); holdPin(ref === 'disk' ? from : null); return from; },
        allowFetch: allowRun, readStdin: () => Buffer.alloc(0), readPut: confinedRead(target.root),
        // A server without `--write` writes no byte anywhere, so its `change` leaves no text waiting under `.proposed/`.
        wait: allowWrite,
        door: { write: allowWrite, run: allowRun }, testOptions: { isServer: true, allowedRoots }, runOptions, onProgress,
      });
      return answerEnvelope(opName, envArgs, refCtx, out);
    }
  }

  /** The members a modern result carries beside its own: its type and the server that answered. */
  const modernResult = (result) => ({ resultType: 'complete', ...result, _meta: { [META_SERVER_INFO]: { name: 'base', version: PROGRAM_VERSION } } });
  /**
   * A modern result a client may cache (`server/discover`, `tools/list`): it names this user's folders, and the folder
   * can change at any moment, so it is private and stale at once.
   */
  const cacheableResult = (result) => modernResult({ ...result, cacheScope: 'private', ttlMs: 0 });
  // The protocol types each member of `experimental` as an object: the server's own facts stand in one member.
  const capabilities = () => {
    const base = hasFolders ? { rootName: baseRootName, roots: [...folders.keys()] } : { rootName: baseRootName };
    return { tools: {}, ...additions.capabilities(), experimental: { base } };
  };

  // The additions of `serve_additions`, each read through the tools of this server.
  const additions = createAdditions({
    names: config.serve_additions,
    folderNames,
    hasFolders,
    stateOf: (/** @type {string} */ name) => {
      const st = loadServerState('disk', hasFolders ? folders.get(name) : rootDir);
      holdPin(st);
      return st;
    },
    callTool,
  });

  /**
   * Whether a modern request over HTTP carries the headers that mirror its body (`MCP-Protocol-Version`,
   * `Mcp-Method`, and `Mcp-Name` for `tools/call`), each equal to its value in the body; else what is wrong.
   * @param {Record<string, string | string[] | undefined>} headers @param {any} msg @param {string} version
   */
  function headerMismatch(headers, msg, version) {
    const h = (/** @type {string} */ k) => {
      const v = headers[k];
      return Array.isArray(v) ? v.join(',') : v;
    };
    if (h('mcp-protocol-version') !== version) return `MCP-Protocol-Version header ${JSON.stringify(h('mcp-protocol-version') ?? null)} does not match the body value ${JSON.stringify(version)}`;
    if (h('mcp-method') !== msg.method) return `Mcp-Method header ${JSON.stringify(h('mcp-method') ?? null)} does not match the body value ${JSON.stringify(msg.method)}`;
    if (msg.method === 'tools/call' && headerValue(h('mcp-name')) !== msg.params.name) {
      return `Mcp-Name header ${JSON.stringify(h('mcp-name') ?? null)} does not match the body value ${JSON.stringify(msg.params.name)}`;
    }
    return null;
  }

  /**
   * Answer one message. `transport.headers`, given by the HTTP transport, are the headers of the request; a modern
   * request over HTTP is checked against them. `status` is the HTTP status of a modern refusal, null otherwise.
   * @param {string} rawText @param {any} [transport]
   * @returns {Promise<{ isNotification: boolean, response: any, status: number | null }>}
   */
  async function handleJsonRpc(rawText, transport = {}) {
    const headers = transport.headers ?? null;
    let msg;
    try {
      msg = parseStrictJson(rawText);
    } catch {
      return { isNotification: false, response: PARSE_ERROR, status: null };
    }

    if (!isMessage(msg)) return { isNotification: false, response: { jsonrpc: '2.0', ...idMember(msg), error: INVALID_REQUEST }, status: null };
    if (isNotification(msg)) return { isNotification: true, response: null, status: null };
    // An id that is no string and no integer fits no revision of the protocol: no answer can carry it.
    if (!isRequestId(msg.id)) return { isNotification: false, response: { jsonrpc: '2.0', error: INVALID_REQUEST }, status: null };

    const id = msg.id;
    const params = msg.params || {};
    const answer = (result) => ({ isNotification: false, response: { jsonrpc: '2.0', id, result }, status: null });
    const fail = (code, message, data, modern = false) => ({
      isNotification: false,
      response: { jsonrpc: '2.0', id, error: data === undefined ? { code, message } : { code, message, data } },
      status: modern ? MODERN_STATUS[String(code)] ?? 400 : null,
    });

    // The era of the message: a request that names its revision in `_meta`, or `server/discover`, is modern and
    // stands alone; any other is legacy, and `initialize` settles its revision.
    const asked = modernRevisionAsked(params);
    const modern = asked !== null || msg.method === 'server/discover';
    if (modern) {
      const caps = asked === null ? null : params._meta[META_CAPABILITIES];
      if (asked === null || !caps || typeof caps !== 'object' || Array.isArray(caps)) return fail(-32602, 'Invalid params', undefined, true);
      const known = revisions.find((r) => r.era === 'modern' && r.revision === asked);
      if (!known) return fail(-32022, 'Unsupported protocol version', { supported: supportedVersions(revisions), requested: asked }, true);
      if (headers !== null) {
        const wrong = headerMismatch(headers, msg, known.revision);
        if (wrong !== null) return fail(-32020, `Header mismatch: ${wrong}`, undefined, true);
      }
      if (msg.method === 'server/discover') {
        return answer(cacheableResult({ supportedVersions: supportedVersions(revisions), capabilities: capabilities(), instructions: instructionText }));
      }
      if (msg.method === 'ping') return answer(modernResult({}));
      if (msg.method === 'tools/list') return answer(cacheableResult({ tools: getOfferedTools().tools }));
      if (msg.method === 'tools/call') {
        const r = await toolCall(params, transport);
        if (r.jsonrpcError) return fail(r.jsonrpcError.code, r.jsonrpcError.message, undefined, true);
        return answer(modernResult(r.result));
      }
      if (additions.handles(msg.method)) {
        const a = await additions.answer(msg.method, params, { subject: transport.subject ?? null });
        if (a.error) return fail(a.error.code, a.error.message, undefined, true);
        return answer(a.cacheable ? cacheableResult(a.result) : modernResult(a.result));
      }
      return fail(-32601, 'Method not found', undefined, true);
    }

    if (msg.method === 'initialize') {
      // Over HTTP the server keeps no session (program §4.5): one client's `initialize` decides nothing for another.
      if (sessionful) {
        sessionClientInfo = params.clientInfo ?? null;
        sessionClientCaps = params.capabilities ?? null;
      }
      return answer({
        protocolVersion: settleLegacyRevision(revisions, params.protocolVersion),
        capabilities: capabilities(),
        serverInfo: { name: 'base', version: PROGRAM_VERSION },
        instructions: instructionText,
      });
    }
    if (msg.method === 'ping') return answer({});
    if (msg.method === 'tools/list') return answer({ tools: getOfferedTools().tools });
    if (msg.method === 'tools/call') {
      const r = await toolCall(params, transport);
      if (r.jsonrpcError) return fail(r.jsonrpcError.code, r.jsonrpcError.message);
      return answer(r.result);
    }
    if (additions.handles(msg.method)) {
      const a = await additions.answer(msg.method, params, { subject: transport.subject ?? null });
      return a.error ? fail(a.error.code, a.error.message) : answer(a.result);
    }
    return fail(-32601, 'Method not found');
  }

  /** One `tools/call`: its name and its arguments, each of the form the protocol gives, then the call. @param {any} params @param {any} transport */
  async function toolCall(params, transport) {
    if (!params || typeof params !== 'object' || typeof params.name !== 'string') return { jsonrpcError: { code: -32602, message: 'Invalid params' } };
    const argsObj = params.arguments === undefined ? {} : params.arguments;
    if (!argsObj || typeof argsObj !== 'object' || Array.isArray(argsObj)) return { jsonrpcError: { code: -32602, message: 'Invalid params' } };
    return callTool(params.name, argsObj, { subject: transport.subject ?? null, onProgress: /** @type {any} */ (progressSink(params, transport)), transport });
  }

  const started = () => recordServerStart({ audit, allowances, hasFolders, folders, baseRootName, rootDir, pin, allowWrite, allowRun });

  return { handleJsonRpc, callTool, started };
}
