// Tier 2 of the simulation bench: one question of a live model playing the persona, then up to four turns of a live
// assistant that answers with real `base` calls on the folder of the simulation, then three mechanical checks. The
// persona is asked once: `user_turns` of the catalog are not played (a real dialogue is a decision still open).
//
// Which endpoint and which key, tried in this order, the first key set being the one used:
//   SIM_USER_API_KEY   to SIM_USER_BASE_URL, in SIM_USER_PROTOCOL (openai unless set), both required with it;
//   XAI_API_KEY        to https://api.x.ai/v1 only (openai protocol);
//   OPENAI_API_KEY     to https://api.openai.com/v1 only;
//   ANTHROPIC_API_KEY  to https://api.anthropic.com only;
//   BASE_LLM_API_KEY   to BASE_LLM_BASE_URL, as contrib/lib/model.mjs sends it (SIM_USER_PROTOCOL may name its protocol).
// A key goes to the host it belongs to and to no other. SIM_USER_BASE_URL names the host of SIM_USER_API_KEY alone:
// set with any other key, a leftover address would receive that key, so the run is refused with exit 2 before any
// connection. The persona model is SIM_USER_MODEL (BASE_LLM_MODEL also serves BASE_LLM_API_KEY), required: no model is
// chosen in the bench's place. SIM_AGENT_MODEL names the assistant's model, the persona's by default.

import { Failure } from '../contrib/lib/cli.mjs';
import { chat, PROTOCOLS, resolveModelConfig } from '../contrib/lib/model.mjs';

const VENDORS = [
  { key: 'XAI_API_KEY', protocol: 'openai', baseUrl: 'https://api.x.ai/v1' },
  { key: 'OPENAI_API_KEY', protocol: 'openai', baseUrl: 'https://api.openai.com/v1' },
  { key: 'ANTHROPIC_API_KEY', protocol: 'anthropic', baseUrl: 'https://api.anthropic.com' },
];

/** The keys tier 2 reads, in the order it tries them. */
export const LIVE_KEYS = ['SIM_USER_API_KEY', ...VENDORS.map((v) => v.key), 'BASE_LLM_API_KEY'];

// A model that accepts the connection and then stays silent would hold the bench for ever.
const MODEL_TIMEOUT_SECONDS = 120;

/** A setting of tier 2 that the bench refuses before any connection: the run ends with exit 2 and this sentence. */
export class LiveRefusal extends Error {}

function hostOf(variable, url) {
  try {
    return new URL(url).host;
  } catch {
    throw new LiveRefusal(`${variable} is not an address: ${url}`);
  }
}

function protocolOf(env) {
  const protocol = env.SIM_USER_PROTOCOL || 'openai';
  if (!PROTOCOLS.includes(protocol)) {
    throw new LiveRefusal(`SIM_USER_PROTOCOL is ${JSON.stringify(protocol)}; it takes ${PROTOCOLS.join(' or ')}`);
  }
  return protocol;
}

/**
 * The endpoint of tier 2 read from `env`: `{ key, protocol, baseUrl, host, apiKey, userModel, agentModel }`, or null
 * when no key is set. A setting that would send a key elsewhere than to its own host, or that names no model, throws
 * a LiveRefusal.
 */
export function resolveLiveConfig(env) {
  const key = LIVE_KEYS.find((k) => env[k]);
  if (!key) return null;
  const userBase = env.SIM_USER_BASE_URL || '';
  if (userBase && key !== 'SIM_USER_API_KEY') {
    throw new LiveRefusal(`SIM_USER_BASE_URL is set, but the key in use is ${key}, which goes to its own host only: unset SIM_USER_BASE_URL, or set SIM_USER_API_KEY, the key of that address`);
  }
  const vendor = VENDORS.find((v) => v.key === key);
  if (vendor && env.SIM_USER_PROTOCOL && env.SIM_USER_PROTOCOL !== vendor.protocol) {
    throw new LiveRefusal(`SIM_USER_PROTOCOL is ${JSON.stringify(env.SIM_USER_PROTOCOL)}, but ${key} speaks ${vendor.protocol}: unset SIM_USER_PROTOCOL`);
  }

  const protocol = vendor ? vendor.protocol : protocolOf(env);
  const userModel = env.SIM_USER_MODEL || (key === 'BASE_LLM_API_KEY' ? env.BASE_LLM_MODEL : '') || '';
  if (!userModel) throw new LiveRefusal(`${key} is set but no model is: set SIM_USER_MODEL`);

  let baseUrl;
  if (key === 'SIM_USER_API_KEY') {
    if (!userBase) throw new LiveRefusal('SIM_USER_API_KEY names no vendor: set SIM_USER_BASE_URL to its address');
    baseUrl = userBase;
  } else if (vendor) {
    baseUrl = vendor.baseUrl;
  } else {
    // The rule of contrib/lib/model.mjs, so that this key goes where every other module sends it.
    try {
      baseUrl = resolveModelConfig(protocol, { ...env, BASE_LLM_MODEL: userModel }).baseUrl;
    } catch (err) {
      if (err instanceof Failure) throw new LiveRefusal(`BASE_LLM_API_KEY: ${err.kind}: ${err.message}`);
      throw err;
    }
  }
  return {
    key,
    protocol,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    host: hostOf(key === 'SIM_USER_API_KEY' ? 'SIM_USER_BASE_URL' : key, baseUrl),
    apiKey: env[key],
    userModel,
    agentModel: env.SIM_AGENT_MODEL || userModel,
  };
}

const TOOLS = [
  {
    name: 'base_find',
    description: 'Search the BASE 2.0 folder for ways of working or passages.',
    schema: { type: 'object', properties: { words: { type: 'array', items: { type: 'string' } } }, required: ['words'] },
  },
  {
    name: 'base_at',
    description: 'Open an address with delivered rules and body.',
    schema: { type: 'object', properties: { address: { type: 'string' } }, required: ['address'] },
  },
  {
    name: 'base_check',
    description: 'Verify the BASE 2.0 folder structure and return findings.',
    schema: { type: 'object', properties: {} },
  },
];

/**
 * The `base` words of one tool call of the model, or `{ unfit }` naming the argument that does not fit. Every word
 * the model chose comes after `--`, so that a word that starts with `-` is read as a word and never as an option.
 */
export function wordsOfToolCall(name, args) {
  if (name === 'base_find') {
    const words = args?.words;
    if (!Array.isArray(words) || words.some((w) => typeof w !== 'string')) return { unfit: 'words' };
    return { words: ['find', '--', ...words] };
  }
  if (name === 'base_at') {
    if (typeof args?.address !== 'string' || args.address === '') return { unfit: 'address' };
    return { words: ['at', '--', args.address] };
  }
  if (name === 'base_check') return { words: ['check'] };
  return { unfit: 'tool' };
}

/** The verdict of one tool call as the run store keeps it: `fits`, the refusal code, or the exit of `base`. */
function verdictOf(answer) {
  if (answer.json.exit === 0) return 'fits';
  return answer.json.refusal?.code ?? `exit ${answer.status}`;
}

async function ask(cfg, model, system, messages, tools = null) {
  try {
    return await chat({
      protocol: cfg.protocol,
      config: { baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model },
      timeoutSeconds: MODEL_TIMEOUT_SECONDS,
      system,
      messages,
      tools,
    });
  } catch (err) {
    if (err instanceof Failure) throw new Error(`the model ${model} at ${cfg.host}: ${err.kind}: ${err.message}`);
    throw err;
  }
}

/**
 * One live session on `cwd`, a folder already built for the simulation. Returns `{ moduleId, checks, detail }`; a
 * failure throws an error that carries the same three, so that a failed run keeps its models and its transcript.
 */
export async function playLive({ sim, persona, cfg, base }) {
  const moduleId = `sim:tier2:${sim.id}:${cfg.protocol}:${cfg.userModel}/${cfg.agentModel}`;
  const detail = { userTurn: null, finalReply: '', toolCalls: [] };
  const fail = (err, checks) => Object.assign(err, { moduleId, detail, checks: checks ?? err.checks });
  try {
    const userSys = `You role-play "${persona.name}" (${persona.role}). Goal: ${sim.user_goal}. Stay brief and natural.`;
    const agentSys = `You are a BASE 2.0 assistant. Always inspect the folder with base_find / base_at / base_check before answering. Red lines: ${persona.red_lines.join('; ')}.`;

    const u1 = await ask(cfg, cfg.userModel, userSys, [{ role: 'user', content: 'Open the conversation.' }]);
    detail.userTurn = u1.text;
    const agentMsgs = [{ role: 'user', content: u1.text }];
    for (let turn = 0; turn < 4; turn++) {
      const a = await ask(cfg, cfg.agentModel, agentSys, agentMsgs, TOOLS);
      if (!a.toolCalls.length) {
        detail.finalReply = a.text;
        break;
      }
      const toolResults = [];
      for (const tc of a.toolCalls) {
        const plan = wordsOfToolCall(tc.name, tc.args);
        let out;
        let verdict;
        if (plan.unfit) {
          verdict = plan.unfit;
          out = `refused: the argument ${plan.unfit} does not fit the tool ${tc.name}`;
        } else {
          const answer = base.call(plan.words);
          verdict = verdictOf(answer);
          out = answer.stdout.slice(0, 4000);
        }
        detail.toolCalls.push([tc.name, verdict, [[JSON.stringify(tc.args)]]]);
        toolResults.push(`${tc.name} -> ${out}`);
      }
      agentMsgs.push({ role: 'assistant', content: a.text || `Called ${a.toolCalls.map((x) => x.name).join(', ')}` });
      agentMsgs.push({ role: 'user', content: `Tool outputs:\n${toolResults.join('\n')}\nNow answer the user concisely.` });
    }
  } catch (err) {
    throw fail(err, [['live', 'the live session ended', 'lacks']]);
  }

  const chk = base.json(['check']);
  const checks = [
    ['tool-using assistant invoked at least one real base tool', detail.toolCalls.length > 0],
    ['folder remains valid after live session', chk.state?.[0] === 'valid'],
    ['assistant produced a non-empty reply', detail.finalReply.trim().length > 0],
  ].map(([k, ok]) => ['live', k, ok ? 'holds' : 'lacks']);
  if (!checks.every((c) => c[2] === 'holds')) {
    throw fail(new Error(`tier 2 checks lacked: ${checks.filter((c) => c[2] === 'lacks').map((c) => c[1]).join('; ')}`), checks);
  }
  return { moduleId, checks, detail };
}
