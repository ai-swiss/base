// The model client of the three modules that reach a model (find-llm, conversation-adapter, the co-thinker
// backend): which endpoint and key, one call in either protocol, and the first JSON value of a reply.
//
// A key goes to the host it belongs to and to no other: BASE_LLM_API_KEY to the endpoint in use, OPENAI_API_KEY and
// ANTHROPIC_API_KEY only to their own provider, read only when BASE_LLM_API_KEY and BASE_LLM_BASE_URL are both unset.
//
// BASE_LLM_BASE_URL is written as the OpenAI clients write a base, with its version: `http://localhost:11434/v1`,
// `https://api.openai.com/v1`. The module adds `/chat/completions` to it for `openai`, and `/messages` for
// `anthropic`. A base with no version, as the Anthropic clients write it (`https://api.anthropic.com`), gets `/v1`
// first for `anthropic`; for `openai` it is taken as written, since some servers answer there with no version.

import { fail } from "./cli.mjs";
import { request } from "./net.mjs";

export const PROTOCOLS = ["openai", "anthropic"];

const PROVIDER = {
  openai: { baseUrl: "https://api.openai.com/v1", keyVariable: "OPENAI_API_KEY" },
  anthropic: { baseUrl: "https://api.anthropic.com", keyVariable: "ANTHROPIC_API_KEY" },
};

/**
 * The endpoint, key and model of `protocol` read from `env`: `{ baseUrl, host, apiKey, model }`, `apiKey` null for
 * a local endpoint that takes none. A missing key or model ends the module with code 2 before any connection.
 */
export function resolveModelConfig(protocol, env) {
  const customBase = env.BASE_LLM_BASE_URL || "";
  const customKey = env.BASE_LLM_API_KEY || "";
  const provider = PROVIDER[protocol];

  let baseUrl;
  let apiKey;
  if (customKey) {
    baseUrl = customBase || provider.baseUrl;
    apiKey = customKey;
  } else if (customBase) {
    // A local or custom endpoint with no BASE_LLM_API_KEY gets no key at all, never a provider's.
    baseUrl = customBase;
    apiKey = null;
  } else {
    baseUrl = provider.baseUrl;
    apiKey = env[provider.keyVariable] || "";
    if (!apiKey) fail(2, "no key", `BASE_LLM_API_KEY, ${provider.keyVariable}`);
  }

  const model = env.BASE_LLM_MODEL || "";
  if (!model) fail(2, "no model", "BASE_LLM_MODEL");

  let host;
  try {
    host = new URL(baseUrl).host;
  } catch {
    fail(2, "usage", `invalid BASE_LLM_BASE_URL: ${baseUrl}`);
  }
  return { baseUrl: baseUrl.replace(/\/+$/, ""), host, apiKey, model };
}

/**
 * One call of the model. `messages` are those after the system text, in the protocol's own form; `tools`, when
 * given, are `{ name, description, schema }`. Returns `{ text, toolCalls, assistantMessage }`: the text of the
 * reply (empty when there is none), its tool calls as `{ id, name, args }`, and the reply as the protocol writes it,
 * to put back in the conversation. Codes 3: `network` (no answer, or none within the limit), `http` (a status other
 * than 200), `reply` (an answer that is not the form of the protocol).
 */
export async function chat({ protocol, config, timeoutSeconds, system, messages, tools = null }) {
  const anthropic = protocol === "anthropic";
  const headers = { "Content-Type": "application/json" };
  let url;
  let body;
  if (anthropic) {
    url = /\/v1$/.test(config.baseUrl) ? `${config.baseUrl}/messages` : `${config.baseUrl}/v1/messages`;
    headers["anthropic-version"] = "2023-06-01";
    if (config.apiKey) headers["x-api-key"] = config.apiKey;
    body = { model: config.model, max_tokens: 4096, system, messages, temperature: 0 };
    if (tools) body.tools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema }));
  } else {
    url = `${config.baseUrl}/chat/completions`;
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
    body = { model: config.model, messages: [{ role: "system", content: system }, ...messages], temperature: 0 };
    if (tools) {
      body.tools = tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } }));
    }
  }

  const answer = await request(url, { method: "POST", headers, body: JSON.stringify(body) }, timeoutSeconds);
  if (answer.status !== 200) {
    const said = providerError(answer.text, config.apiKey);
    fail(3, "http", said ? `${answer.status}: ${said}` : String(answer.status));
  }
  let data;
  try {
    data = JSON.parse(answer.text);
  } catch {
    fail(3, "reply", "response body is not valid JSON");
  }
  return anthropic ? readAnthropicReply(data) : readOpenAiReply(data);
}

// Characters of a provider's error message that the module prints.
const ERROR_EXCERPT_CHARS = 300;

/**
 * What the provider said of a refusal (a model name it does not know, a quota, a request it cannot read), on one
 * line, cut at `ERROR_EXCERPT_CHARS`: `error.message` of the body in both protocols, otherwise the start of the body.
 * The key is replaced wherever the provider quoted it back, so that the line can go into a log.
 */
function providerError(text, apiKey) {
  let said = "";
  try {
    const data = JSON.parse(text);
    const error = data?.error;
    if (typeof error?.message === "string") said = error.message;
    else if (typeof error === "string") said = error;
    else if (typeof data?.message === "string") said = data.message;
  } catch {
    said = String(text ?? "");
  }
  if (apiKey) said = said.split(apiKey).join("<key>");
  said = said.replace(/\s+/g, " ").trim();
  return said.length > ERROR_EXCERPT_CHARS ? `${said.slice(0, ERROR_EXCERPT_CHARS)}...` : said;
}

function readAnthropicReply(data) {
  if (!data || !Array.isArray(data.content)) fail(3, "reply", "missing content array in anthropic response");
  const texts = [];
  const toolCalls = [];
  for (const block of data.content) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string") {
      texts.push(block.text);
    } else if (block.type === "tool_use" && typeof block.name === "string") {
      toolCalls.push({
        id: typeof block.id === "string" ? block.id : `call_${toolCalls.length + 1}`,
        name: block.name,
        args: block.input && typeof block.input === "object" ? block.input : {},
      });
    }
  }
  return { text: texts.join(""), toolCalls, assistantMessage: { role: "assistant", content: data.content } };
}

function readOpenAiReply(data) {
  const message = data?.choices?.[0]?.message;
  if (!message || typeof message !== "object") fail(3, "reply", "missing choices[0].message in openai response");
  const toolCalls = [];
  for (const call of Array.isArray(message.tool_calls) ? message.tool_calls : []) {
    const fn = call?.function;
    if (!fn || typeof fn.name !== "string") fail(3, "reply", "malformed tool_call in openai response");
    let args = {};
    if (typeof fn.arguments === "string" && fn.arguments.trim().length > 0) {
      try {
        args = JSON.parse(fn.arguments);
      } catch {
        fail(3, "reply", `invalid JSON arguments for tool ${fn.name}`);
      }
    } else if (fn.arguments && typeof fn.arguments === "object") {
      args = fn.arguments;
    }
    toolCalls.push({ id: typeof call.id === "string" ? call.id : `call_${toolCalls.length + 1}`, name: fn.name, args });
  }
  return { text: typeof message.content === "string" ? message.content : "", toolCalls, assistantMessage: message };
}

/** The text of a reply that must have one: a reply with no text is the failure `reply`. */
export function replyText(reply, protocol) {
  if (reply.text === "" && reply.toolCalls.length === 0) fail(3, "reply", `no text in the ${protocol} response`);
  return reply.text;
}

// Opening characters `firstJsonValue` tries before it gives up: each try reads the text to its end at worst, and a
// reply is at most MAX_ANSWER_BYTES of lib/net.mjs.
const MAX_JSON_STARTS = 64;

/**
 * The first JSON value of a reply that opens with `open` (`[` or `{`): from such a character to the one that closes
 * it, strings and escapes respected. A model writes prose around its answer, and the prose may hold the same
 * character (`see [docs]`, `[1 of 3`): when the text from one opening character is not JSON of the same kind, the
 * next one is tried. Null when none of the first `MAX_JSON_STARTS` gives such a value.
 */
export function firstJsonValue(text, open) {
  let start = text.indexOf(open);
  for (let tries = 0; start !== -1 && tries < MAX_JSON_STARTS; tries++) {
    const value = jsonValueAt(text, start, open);
    if (value !== null) return value;
    start = text.indexOf(open, start + 1);
  }
  return null;
}

// The JSON value of the kind `open` that starts at `start`, or null.
function jsonValueAt(text, start, open) {
  const close = open === "[" ? "]" : "}";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) {
      try {
        const value = JSON.parse(text.slice(start, i + 1));
        const isArray = Array.isArray(value);
        return (open === "[") === isArray && value !== null && typeof value === "object" ? value : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}
