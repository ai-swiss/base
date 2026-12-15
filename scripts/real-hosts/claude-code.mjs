// One run of the Claude Code CLI with `base serve` as its only MCP server (`--strict-mcp-config`), the settings of the
// account left out (`--setting-sources project` in a scratch folder that holds none), the tools it may call named one
// by one. Its own record of the run is its stream of events and its debug log.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { resolveProgram } from '../../src/core/programs.mjs';

const CALL_LIMIT_MS = 15 * 60 * 1000;
const QUICK_LIMIT_MS = 60 * 1000;
const INSTALL = 'install it (npm install -g @anthropic-ai/claude-code), run `claude` once and log in with /login';
/** The CLI as PATH gives it, by its absolute path. */
const BIN = resolveProgram('claude').path;

/** The version and the login of the CLI, or the sentence that says what to do first. */
export function claudeCodeReady() {
  if (BIN === null) return { ready: false, why: `the Claude Code CLI (claude) is not on PATH: ${INSTALL}` };
  const v = spawnSync(BIN, ['--version'], { encoding: 'utf8', timeout: QUICK_LIMIT_MS });
  if (v.error || v.status !== 0) return { ready: false, why: `the Claude Code CLI (${BIN}) cannot be started: ${INSTALL}` };
  const a = spawnSync(BIN, ['auth', 'status'], { encoding: 'utf8', timeout: QUICK_LIMIT_MS });
  let loggedIn;
  try {
    loggedIn = JSON.parse(a.stdout).loggedIn === true;
  } catch {
    loggedIn = false;
  }
  if (!loggedIn) return { ready: false, why: 'the Claude Code CLI is not logged in (claude auth status): run `claude auth login`' };
  return { ready: true, version: v.stdout.trim() };
}

/**
 * Run one prompt. `server` is the MCP entry of `base serve` (command, args, env); `allowed` the tools the session may
 * call. The files of the run are written under `out` with the prefix `claude-code.`.
 * @param {{ dir: string, out: string, server: Record<string, any>, prompt: string, allowed: string[] }} run
 */
export function runClaudeCode({ dir, out, server, prompt, allowed }) {
  const file = (/** @type {string} */ ext) => join(out, `claude-code.${ext}`);
  writeFileSync(file('mcp.json'), `${JSON.stringify({ mcpServers: { base: { type: 'stdio', ...server } } }, null, 2)}\n`);
  // The prompt comes first: the options that take a list would read it as one more of their values.
  const args = [
    '-p', prompt, '--mcp-config', file('mcp.json'), '--strict-mcp-config', '--setting-sources', 'project',
    '--no-session-persistence', '--debug-file', file('debug.log'), '--output-format', 'stream-json', '--verbose',
    '--allowedTools', allowed.join(','),
  ];
  const r = spawnSync(/** @type {string} */ (BIN), args, { cwd: dir, encoding: 'utf8', timeout: CALL_LIMIT_MS, maxBuffer: 1 << 28 });
  writeFileSync(file('events.jsonl'), r.stdout ?? '');
  writeFileSync(file('err.txt'), r.stderr ?? '');
  const stderr = r.error ? r.error.message : (r.stderr ?? '');
  return { status: r.status, stderr, ...readEvents(r.stdout ?? ''), hostLines: debugLines(file('debug.log')) };
}

/**
 * What the stream of events says: the servers the host connected and their state, every tool it called with its
 * result, and the final text.
 * @param {string} stream
 */
function readEvents(stream) {
  /** @type {Array<{ name: string, status: string }>} */
  let servers = [];
  /** @type {Map<string, import('./judge.mjs').HostCall>} */
  const calls = new Map();
  let text = '';
  for (const line of stream.split('\n')) {
    if (line.trim() === '') continue;
    const e = JSON.parse(line);
    if (e.type === 'system' && e.subtype === 'init') servers = e.mcp_servers ?? [];
    if (e.type === 'result') text = typeof e.result === 'string' ? e.result : '';
    for (const c of e.message?.content ?? []) readBlock(e.type, c, calls);
  }
  return { servers, calls: [...calls.values()], text };
}

/**
 * A block of a message: a tool used by the assistant, or the result the host gave it back.
 * @param {string} type @param {any} c @param {Map<string, import('./judge.mjs').HostCall>} calls
 */
function readBlock(type, c, calls) {
  if (type === 'assistant' && c.type === 'tool_use') calls.set(c.id, { ...toolOf(c.name, c.input), error: false, text: '' });
  const call = c.type === 'tool_result' ? calls.get(c.tool_use_id) : undefined;
  if (call) Object.assign(call, { error: c.is_error === true, text: typeof c.content === 'string' ? c.content : JSON.stringify(c.content) });
}

/**
 * The lines of the debug log about the server `base` that say it failed, erred or was cut. The log escapes the quotes
 * and line feeds of a line it writes as a JSON string. A run with no debug log says so.
 * @param {string} file
 */
function debugLines(file) {
  if (!existsSync(file)) return [`no debug log at ${file}`];
  return readFileSync(file, 'utf8').split('\n')
    .filter((l) => (l.includes('MCP server "base"') || l.includes('MCP server \\"base\\"')) && /fail|error|invalid|truncat/i.test(l))
    .map((l) => l.replace(/\\n\s*/g, ' ').slice(0, 400));
}

/**
 * A tool of Claude Code as the server and the name it calls: `mcp__<server>__<tool>`, the host's tools that read the
 * resources of a server named in their input, or a tool of the host itself (server null).
 * @param {string} name @param {any} input
 */
function toolOf(name, input) {
  const cut = name.startsWith('mcp__') ? name.indexOf('__', 5) : -1;
  if (cut > 5) return { server: name.slice(5, cut), name: name.slice(cut + 2) };
  if (name.includes('McpResource')) return { server: typeof input?.server === 'string' ? input.server : null, name };
  return { server: null, name };
}
