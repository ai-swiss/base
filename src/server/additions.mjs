// The additions to the tool protocol that the configuration key `serve_additions` turns on, each alone: MCP resources
// that read `at` and `facts` with no tool call, the five prompts of the guide, and an output schema on every tool. An
// addition that is off announces nothing and answers nothing: its methods stay unknown (-32601). A read of a resource
// is a call of `at` or `facts` through the tools of the server: it reads no more than that call would, under the same
// pin, and is recorded as that call is, with its subject. The listings and a prompt read only the names and the
// descriptions of the folder, under the same pin, and are recorded as `tools/list` is: not at all. A description the
// folder gives is marked as the folder's, as the description of a folder tool is.

import { RefusalError } from '../core/envelope.mjs';
import { FOLDER_TOOL_PREFIX } from './tools.mjs';

/** The scheme of the resources: `base://<folder>/facts`, `base://<folder>/facts/<relation>`, `base://<folder>/at/<address>`. */
const SCHEME = 'base://';

/**
 * The members every envelope holds that a session reads first, as the output schema of every tool. The schema is kept
 * this short because each tool repeats it in every listing.
 */
export const ENVELOPE_OUTPUT_SCHEMA = Object.freeze({ type: 'object', required: Object.freeze(['operation', 'exit', 'refusal', 'result', 'next']) });

/**
 * The prompts of the guide, each the address of its way of working in a folder that holds the guide as its part
 * `guide/`. A prompt carries one sentence that sends the session to `at`, never a copy of the guide's text.
 */
const GUIDE_PROMPTS = Object.freeze([
  ['tidy-up', 'guide/shape/tidy-up'],
  ['ledger', 'guide/work/run-a-work-ledger'],
  ['propose-adoption', 'guide/start/propose-adoption'],
  ['decision-sheet', 'guide/work/create-a-decision-sheet'],
  ['delegate', 'guide/work/delegate-to-branches'],
]);

/** The names of the prompts of the guide, which the pages cite beside the pages they open. */
export const GUIDE_PROMPT_NAMES = Object.freeze(GUIDE_PROMPTS.map(([name]) => name));

/** The methods of each addition. */
const METHODS = { resources: ['resources/list', 'resources/templates/list', 'resources/read'], prompts: ['prompts/list', 'prompts/get'] };
/** The results a client may cache, which a modern revision marks with how long. */
const CACHEABLE = new Set(['resources/list', 'resources/templates/list', 'resources/read', 'prompts/list']);

/**
 * @typedef {{ result?: any, error?: { code: number, message: string }, cacheable?: boolean }} Answer
 * @typedef {{ subject: string | null }} Caller who asks, as the transport names them
 * @typedef {{ folderNames: string[], hasFolders: boolean, stateOf: (folder: string) => any,
 *   callTool: (name: string, args: any, caller: Caller) => Promise<any> }} Server
 */

/** A JSON-RPC error of an addition. @param {number} code @param {string} message @returns {Answer} */
const failure = (code, message) => ({ error: { code, message } });
const invalid = () => failure(-32602, 'Invalid params');
const notFound = () => failure(-32002, 'Resource not found');

/** @param {string} folder @param {string} rest */
const uriOf = (folder, rest) => `${SCHEME}${encodeURIComponent(folder)}/${rest}`;
/** An address in a URI: each segment encoded, so that `#` stays part of the path. @param {string} address */
const addressPath = (address) => address.split('/').map(encodeURIComponent).join('/');
/** A description the folder gives, marked as the folder's; none where it gives none. @param {string | null | undefined} text */
const declared = (text) => (text ? FOLDER_TOOL_PREFIX + text : '');
/** The name of a thing of a folder: the folder first when several are served. @param {Server} s @param {string} folder @param {string} name */
const named = (s, folder, name) => (s.hasFolders ? `${folder} ${name}` : name);
/** The arguments of a call on a folder: `folder` named when several are served. @param {Server} s @param {string} folder @param {Record<string, any>} args */
const onFolder = (s, folder, args) => (s.hasFolders ? { ...args, folder } : args);

/**
 * The objects of a served folder, or null when it cannot be read: the person who started the server reads why on its
 * standard error, as for the tools of the folder.
 * @param {Server} s @param {string} folder
 */
function objectsOf(s, folder) {
  try {
    return s.stateOf(folder).facts.objects;
  } catch (err) {
    if (!(err instanceof RefusalError)) throw err;
    process.stderr.write(`serve: the folder ${folder} is not listed by the additions: refused: ${err.code} ${err.refusalCause}\n`);
    return null;
  }
}

/** The facts of each folder and each of its ways of working. @param {Server} s */
function listResources(s) {
  const resources = [];
  for (const folder of s.folderNames) {
    resources.push({ uri: uriOf(folder, 'facts'), name: named(s, folder, 'facts'), mimeType: 'text/plain' });
    for (const o of objectsOf(s, folder)?.values() ?? []) {
      if (o.kind !== 'way') continue;
      const description = o.description ? { description: declared(o.description) } : {};
      resources.push({ uri: uriOf(folder, `at/${addressPath(o.address)}`), name: named(s, folder, o.address), ...description, mimeType: 'text/plain' });
    }
  }
  return { resources };
}

/** `at` of any address and `facts` of one relation, for each folder. @param {Server} s */
function listTemplates(s) {
  return {
    resourceTemplates: s.folderNames.flatMap((folder) => [
      { uriTemplate: uriOf(folder, 'at/{address}'), name: named(s, folder, 'at'), mimeType: 'text/plain' },
      { uriTemplate: uriOf(folder, 'facts/{relation}'), name: named(s, folder, 'facts of one relation'), mimeType: 'text/plain' },
    ]),
  };
}

/**
 * The call a resource stands for, or null for a URI of no resource of this server.
 * @param {Server} s @param {string} uri
 */
function callOf(s, uri) {
  if (!uri.startsWith(SCHEME)) return null;
  const [rawFolder, op, ...rest] = uri.slice(SCHEME.length).split('/');
  let folder;
  let tail;
  try {
    folder = decodeURIComponent(rawFolder);
    tail = decodeURIComponent(rest.join('/'));
  } catch {
    return null;
  }
  if (!s.folderNames.includes(folder)) return null;
  if (op === 'facts') return { name: 'facts', args: onFolder(s, folder, { relations: tail === '' ? [] : [tail] }) };
  if (op === 'at' && tail !== '') return { name: 'at', args: onFolder(s, folder, { address: [tail] }) };
  return null;
}

/**
 * The text a call of the resource's tool answers, refusal included.
 * @param {Server} s @param {any} params @param {Caller} caller @returns {Promise<Answer>}
 */
async function readResource(s, params, caller) {
  if (typeof params?.uri !== 'string') return invalid();
  const call = callOf(s, params.uri);
  if (call === null) return notFound();
  const r = await s.callTool(call.name, call.args, caller);
  if (r.jsonrpcError) return failure(r.jsonrpcError.code, r.jsonrpcError.message);
  return { result: { contents: [{ uri: params.uri, mimeType: 'text/plain', text: r.result.content[0].text }] } };
}

/** The prompts whose way of working a served folder holds, each with the first folder that holds it. @param {Server} s */
function heldPrompts(s) {
  const objects = new Map(s.folderNames.map((f) => [f, objectsOf(s, f)]));
  return GUIDE_PROMPTS.flatMap(([name, address]) => {
    const folder = s.folderNames.find((f) => objects.get(f)?.get(address)?.kind === 'way');
    return folder === undefined ? [] : [{ name, address, folder, description: declared(objects.get(folder)?.get(address)?.description) }];
  });
}

/** One message that sends the session to `at` on the prompt's way of working. @param {Server} s @param {any} params @returns {Answer} */
function getPrompt(s, params) {
  const p = heldPrompts(s).find((h) => h.name === params?.name);
  if (!p) return invalid();
  const where = s.hasFolders ? `the folder ${p.folder}, ` : '';
  const text = `Call the tool at with ${where}the address ${p.address}, then work as the way of working it delivers says.`;
  return { result: { description: p.description, messages: [{ role: 'user', content: { type: 'text', text } }] } };
}

/** @param {Server} s @param {string} method @param {any} params @param {Caller} caller @returns {Promise<Answer>} */
async function answerOf(s, method, params, caller) {
  if (method === 'resources/list') return { result: listResources(s) };
  if (method === 'resources/templates/list') return { result: listTemplates(s) };
  if (method === 'resources/read') return readResource(s, params, caller);
  if (method === 'prompts/list') return { result: { prompts: heldPrompts(s).map(({ name, description }) => (description ? { name, description } : { name })) } };
  return getPrompt(s, params);
}

/**
 * The additions of one server: what `initialize` announces, the tools as listed, and the answer to their methods.
 * @param {Server & { names: readonly string[] }} server
 */
export function createAdditions({ names, ...server }) {
  const on = new Set(names);
  return {
    /** The members of `capabilities` the additions that are on announce. */
    capabilities: () => ({ ...(on.has('resources') ? { resources: {} } : {}), ...(on.has('prompts') ? { prompts: {} } : {}) }),
    /** The tools as listed, each with the output schema when that addition is on. @param {any[]} tools */
    listed: (tools) => (on.has('output_schemas') ? tools.map((t) => ({ ...t, outputSchema: ENVELOPE_OUTPUT_SCHEMA })) : tools),
    /** Whether a method belongs to an addition that is on. @param {string} method */
    handles: (method) => Object.entries(METHODS).some(([name, methods]) => on.has(name) && methods.includes(method)),
    /**
     * The answer to a method of an addition that is on, asked by `caller`.
     * @param {string} method @param {any} params @param {Caller} caller @returns {Promise<Answer>}
     */
    answer: async (method, params, caller) => ({ ...(await answerOf(server, method, params, caller)), cacheable: CACHEABLE.has(method) }),
  };
}
