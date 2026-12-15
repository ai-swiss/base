// One run of the Cursor CLI (`agent`) with `base serve` in a project `.cursor/mcp.json` of a scratch folder. The CLI
// also loads the account's global MCP servers: the server under test is approved by name (`agent mcp enable base`,
// never `--approve-mcps`), every server the CLI lists is recorded, and no global configuration is touched. Its own
// record of the run is its stream of events and the chat store it keeps under ~/.cursor/chats.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { resolveProgram } from '../../src/core/programs.mjs';

/** The CLI and sqlite3 as PATH gives them, by their absolute paths. */
const BIN = resolveProgram('agent').path;
const SQLITE = resolveProgram('sqlite3').path;
const CALL_LIMIT_MS = 15 * 60 * 1000;
const QUICK_LIMIT_MS = 2 * 60 * 1000;
const INSTALL = 'install the Cursor CLI (curl https://cursor.com/install -fsS | bash) and log in with `agent login`';
/** A line the CLI prints on this machine for each system certificate it cannot copy; it says nothing of the run. */
const NOISE = /failed to copy trust settings/;

/** @param {string[]} args @param {string} [cwd] @param {number} [limit] */
function agent(args, cwd, limit = QUICK_LIMIT_MS) {
  const r = spawnSync(/** @type {string} */ (BIN), args, { cwd, encoding: 'utf8', timeout: limit, maxBuffer: 1 << 28 });
  const clean = (/** @type {string | null} */ s) => (s ?? '').split('\n').filter((l) => !NOISE.test(l)).join('\n');
  return { status: r.status, error: r.error, stdout: clean(r.stdout), stderr: clean(r.stderr) };
}

/** The version and the login of the CLI, or the sentence that says what to do first. */
export function cursorReady() {
  if (BIN === null) return { ready: false, why: `the Cursor CLI (agent) is not on PATH: ${INSTALL}` };
  if (SQLITE === null) return { ready: false, why: 'sqlite3 is not on PATH; it reads the chat store of the Cursor CLI: install it (brew install sqlite)' };
  const v = agent(['--version']);
  if (v.error || v.status !== 0) return { ready: false, why: `the Cursor CLI (${BIN}) cannot be started: ${INSTALL}` };
  const s = agent(['status']);
  if (s.status !== 0 || !/Logged in/.test(s.stdout) || /Not logged in/i.test(s.stdout)) {
    return { ready: false, why: 'the Cursor CLI is not logged in (agent status): run `agent login`' };
  }
  return { ready: true, version: v.stdout.trim() };
}

/**
 * Run one prompt in `dir`. The files of the run are written under `out` with the prefix `cursor.`. The tools of
 * `allowed` (`mcp__base__<tool>`) are allowed in the project's own permissions (`.cursor/cli.json`, `Mcp(base:<tool>)`):
 * the CLI rejects an MCP call it was not allowed, and nothing else is allowed.
 * @param {{ dir: string, out: string, server: Record<string, any>, prompt: string, allowed: string[] }} run
 */
export function runCursor({ dir, out, server, prompt, allowed }) {
  const file = (/** @type {string} */ ext) => join(out, `cursor.${ext}`);
  mkdirSync(join(dir, '.cursor'), { recursive: true });
  const config = `${JSON.stringify({ mcpServers: { base: server } }, null, 2)}\n`;
  const allow = allowed.map((t) => /^mcp__base__(.+)$/.exec(t)).filter((m) => m !== null).map((m) => `Mcp(base:${m[1]})`);
  const permissions = `${JSON.stringify({ permissions: { allow, deny: [] } }, null, 2)}\n`;
  for (const [name, text] of [['mcp.json', config], ['cli.json', permissions]]) {
    writeFileSync(join(dir, '.cursor', name), text);
    writeFileSync(file(name), text);
  }
  const enable = agent(['mcp', 'enable', 'base'], dir);
  const list = agent(['mcp', 'list'], dir);
  const tools = agent(['mcp', 'list-tools', 'base'], dir);
  writeFileSync(file('mcp-list.txt'), [enable.stdout, enable.stderr, '--- mcp list', list.stdout, list.stderr, '--- mcp list-tools base', tools.stdout, tools.stderr].join('\n'));
  const start = Date.now();
  const r = agent(['-p', '--trust', '--output-format', 'stream-json', prompt], dir, CALL_LIMIT_MS);
  writeFileSync(file('events.jsonl'), r.stdout);
  writeFileSync(file('err.txt'), r.stderr);
  const events = readEvents(r.stdout);
  const stores = copyStores(start, events.chatId, out);
  const refused = `${tools.stdout} ${tools.stderr}`.replace(/\s+/g, ' ').trim();
  const hostLines = /fail|error/i.test(refused) ? [`mcp list-tools base: ${refused.slice(0, 400)}`] : [];
  return { status: r.status, stderr: r.error ? r.error.message : r.stderr, start, servers: listedServers(list.stdout), hostLines, ...events, stores };
}

/**
 * The servers `agent mcp list` names, each with its state as the CLI prints it.
 * @param {string} text
 */
function listedServers(text) {
  return text.split('\n').map((l) => /^([\w.-]+): (.+)$/.exec(l.trim())).filter((m) => m !== null).map((m) => ({ name: m[1], status: m[2] }));
}

/**
 * What the stream of events says: the chat id, every tool called (an MCP tool with its server), and the final text.
 * @param {string} stream
 */
function readEvents(stream) {
  /** @type {string | null} */
  let chatId = null;
  let text = '';
  /** @type {Map<string, import('./judge.mjs').HostCall>} */
  const calls = new Map();
  for (const line of stream.split('\n')) {
    if (!line.trim().startsWith('{')) continue;
    const e = JSON.parse(line);
    chatId = chatId ?? e.session_id ?? null;
    if (e.type === 'tool_call') readToolCall(e, calls);
    if (e.type === 'result') text = typeof e.result === 'string' ? e.result : '';
  }
  return { chatId, calls: [...calls.values()], text };
}

/**
 * A tool call started, or its result: a result other than `success` (`rejected`, an error) is an error of the host.
 * @param {any} e @param {Map<string, import('./judge.mjs').HostCall>} calls
 */
function readToolCall(e, calls) {
  if (e.subtype === 'started') calls.set(e.call_id, { ...toolOf(e.tool_call ?? {}), error: false, text: '' });
  const done = e.subtype === 'completed' ? calls.get(e.call_id) : undefined;
  if (!done) return;
  const result = Object.values(e.tool_call ?? {})[0]?.result ?? {};
  Object.assign(done, { error: !('success' in result), text: JSON.stringify(result).slice(0, 2000) });
}

/**
 * A tool call of the stream as the server it uses and its name: an MCP tool of a server, a tool of the host that
 * reads a server (a resource, say), or a tool of the host alone. Listing the tools of a server uses none of them.
 * @param {Record<string, any>} call
 */
function toolOf(call) {
  const [kind = 'unknown'] = Object.keys(call);
  const a = call[kind]?.args ?? {};
  if (kind === 'mcpToolCall') return { name: a.toolName ?? a.name ?? 'unknown', server: a.providerIdentifier ?? null };
  const target = typeof a.server === 'string' ? a.server : null;
  const name = target === null ? kind : `${kind}(${target})`;
  return { name, server: kind === 'getMcpToolsToolCall' ? null : target };
}

/**
 * The instructions of `base` and the servers the prompt names, as the chat store holds them: the prompt has one
 * `<namespace name="..." ...>` element per server, with its instructions in the attribute `namespaceUseInstructions`,
 * escaped for XML inside JSON. Null when the store holds no such element of `base`.
 * @param {string} db
 */
export function instructionsInStore(db) {
  const rows = spawnSync(/** @type {string} */ (SQLITE), [db, 'select hex(data) from blobs'], { encoding: 'utf8', timeout: QUICK_LIMIT_MS, maxBuffer: 1 << 28 });
  if (rows.status !== 0) throw new Error(`sqlite3 could not read ${db}: ${rows.stderr}`);
  for (const hex of rows.stdout.split('\n')) {
    let s = Buffer.from(hex, 'hex').toString('utf8');
    if (!s.includes('namespaceUseInstructions')) continue;
    for (let k = 0; k < 3 && s.includes('\\"'); k++) s = unescapeJson(s);
    const namespaces = [...s.matchAll(/<namespace name="([^"]*)"/g)].map((m) => m[1]);
    const mine = /<namespace name="base"[^>]*?namespaceUseInstructions="([^"]*)"/.exec(s);
    if (mine) return { instructions: unescapeXml(mine[1]), namespaces };
  }
  return null;
}

/** One level of the escapes of a JSON string undone. @param {string} s */
const unescapeJson = (s) => s.replace(/\\(["\\/bfnrt]|u[0-9a-fA-F]{4})/g, (_, c) => {
  if (c[0] === 'u') return String.fromCharCode(parseInt(c.slice(1), 16));
  return { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' }[/** @type {'n'} */ (c)] ?? c;
});

/** @param {string} s */
const unescapeXml = (s) => s.replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/**
 * Copy the chat stores written during the run (the chat of `chatId`, else every store changed since `start`) to
 * `out`, and return their copies: the store holds the prompt the model was given, servers' instructions included.
 * @param {number} start @param {string | null} chatId @param {string} out
 */
function copyStores(start, chatId, out) {
  const root = join(homedir(), '.cursor', 'chats');
  if (!existsSync(root)) return [];
  const found = [];
  for (const ws of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    for (const chat of readdirSync(join(root, ws))) {
      const db = join(root, ws, chat, 'store.db');
      if (!existsSync(db)) continue;
      if (chatId !== null ? chat === chatId : statSync(db).mtimeMs >= start) found.push(db);
    }
  }
  // The store keeps its latest pages in its write-ahead log until a checkpoint: the log is copied with it.
  return found.map((db, i) => {
    const copy = join(out, `cursor.store-${i}.db`);
    copyFileSync(db, copy);
    if (existsSync(`${db}-wal`)) copyFileSync(`${db}-wal`, `${copy}-wal`);
    return copy;
  });
}
