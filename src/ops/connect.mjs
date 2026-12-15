// Operation `connect <harness>` (CONCEPTION 5, item 5; 6.1; X101): keeps one nature per host kind.
// - Folder instruction files (`claude`, `gemini`, `copilot`): proposes the harness file via `change --put`.
// - Folder MCP JSON files (`claude-code`, `cursor`, `vscode`): merges the portable `base serve` entry into the
//   existing JSON file without dropping any other server and without machine-specific paths, then proposes via `change --put`.
// - External-file hosts (`claude-desktop`): prints a snippet and OS paths without writing anything.
// - Paste-only hosts without server `instructions` (`chatgpt`, `claude-web`, `paste`): prints the kernel text and
//   its length against the host limit without writing anything.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getData } from '../core/data.mjs';
import { NOT_REGULAR } from '../core/consent.mjs';
import { RefusalError, refusalWithHint } from '../core/envelope.mjs';
import { readNoFollow } from '../core/fsport.mjs';
import { harnessList, harnessRow } from '../core/harnesses.mjs';
import { kernelFor } from '../core/kernels.mjs';
import { fillMessage } from '../core/messages.mjs';
import { realPath } from '../core/paths.mjs';
import { opChange } from './change.mjs';
import { opConnectSettings } from './connect-settings.mjs';
import { draftHarness } from './settings-draft.mjs';
import { parseStrictJson } from '../core/safe-json.mjs';

const EXTERNAL_HOSTS = {
  'claude-desktop': {
    paths: {
      macos: '~/Library/Application Support/Claude/claude_desktop_config.json',
      windows: '%APPDATA%\\Claude\\claude_desktop_config.json',
      linux: '~/.config/Claude/claude_desktop_config.json',
    },
    snippet: { mcpServers: { base: { command: 'base', args: ['-C', '<path-to-folder>', 'serve'] } } },
  },
};

const PASTE_HOSTS = {
  'claude-web': { limit: 8000 },
  chatgpt: { limit: 8000 },
  paste: { limit: 8000 },
};

const EXTRA_HARNESSES = [...Object.keys(EXTERNAL_HOSTS), ...Object.keys(PASTE_HOSTS)];

const HANDSHAKE_REQUEST = `${JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'base-connect', version: '2.0' } },
})}\n`;

/**
 * Bounded MCP `initialize` handshake probe against `base -C <rootDir> serve` (X101).
 * @param {string} rootDir
 * @returns {{ ok: boolean, server?: string, protocol?: string, error?: string }}
 */
function probeMcpHandshake(rootDir) {
  const cliUrl = new URL('../cli.mjs', import.meta.url);
  let entry = null;
  if (existsSync(fileURLToPath(cliUrl))) entry = realPath(fileURLToPath(cliUrl));
  else if (process.argv[1] && existsSync(process.argv[1])) entry = realPath(process.argv[1]);
  if (!entry || !existsSync(entry)) return { ok: false, error: 'server entrypoint not found' };
  const res = spawnSync(process.execPath, [entry, '-C', rootDir, 'serve'], {
    input: HANDSHAKE_REQUEST,
    encoding: 'utf8',
    timeout: 5000,
    windowsHide: true,
  });
  if (res.error) return { ok: false, error: /** @type {NodeJS.ErrnoException} */ (res.error).code || res.error.message };
  const firstLine = String(res.stdout || '').split('\n').find((l) => l.trim().startsWith('{'));
  if (!firstLine) return { ok: false, error: (res.stderr || '').trim() || `exit ${res.status}` };
  try {
    const msg = parseStrictJson(firstLine);
    if (msg && msg.id === 1 && msg.result && msg.result.serverInfo) {
      return {
        ok: true,
        server: String(msg.result.serverInfo.name || 'base'),
        protocol: String(msg.result.protocolVersion || ''),
      };
    }
    return { ok: false, error: msg?.error?.message || 'unexpected initialize response' };
  } catch {
    return { ok: false, error: 'invalid JSON response' };
  }
}

/** @param {{ ok: boolean, server?: string, protocol?: string, error?: string }} hs @param {any} catalog */
function formatHandshake(hs, catalog) {
  return hs.ok
    ? fillMessage(catalog.get('hint connect handshake ok'), { server: hs.server ?? 'base', protocol: hs.protocol ?? '' })
    : fillMessage(catalog.get('hint connect handshake failed'), { reason: hs.error ?? 'unknown' });
}

/**
 * Merge the portable `base serve` server entry into existing JSON bytes without removing any existing servers (X101).
 * @param {string} absPath @param {string} relPath @param {'mcpServers' | 'servers'} rootKey
 * @returns {Buffer}
 */
function mergeMcpJson(absPath, relPath, rootKey) {
  /** @type {Record<string, unknown>} */
  let baseObj = {};
  const existing = readNoFollow(absPath);
  if (existing !== null && existing !== NOT_REGULAR && existing.length > 0) {
    let parsed;
    try {
      parsed = parseStrictJson(existing.toString('utf8'));
    } catch {
      throw new RefusalError('R07', 'not JSON', relPath);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new RefusalError('R07', 'not JSON', relPath);
    }
    baseObj = /** @type {Record<string, unknown>} */ (parsed);
  }
  const prev = baseObj[rootKey];
  const existingServers = prev && typeof prev === 'object' && !Array.isArray(prev) ? /** @type {Record<string, unknown>} */ (prev) : {};
  const entry = rootKey === 'servers'
    ? { type: 'stdio', command: 'base', args: ['serve'] }
    : { command: 'base', args: ['serve'] };
  const merged = { ...baseObj, [rootKey]: { ...existingServers, base: entry } };
  return Buffer.from(`${JSON.stringify(merged, null, 2)}\n`, 'utf8');
}

/**
 * The answer for a host that is no row of the register, which `connect` writes nothing for; null for any other name.
 * @param {any} stateObj @param {string} harness @param {any} catalog
 */
function nothingWritten(stateObj, harness, catalog) {
  if (Object.hasOwn(EXTERNAL_HOSTS, harness)) {
    const ext = EXTERNAL_HOSTS[/** @type {keyof typeof EXTERNAL_HOSTS} */ (harness)];
    const handshake = probeMcpHandshake(stateObj.rootDir);
    return {
      exit: 0,
      result: {
        host: harness,
        written: false,
        notice: catalog.get('hint connect nothing'),
        paths: ext.paths,
        snippet: JSON.stringify(ext.snippet, null, 2),
        handshake,
        handshake_text: formatHandshake(handshake, catalog),
      },
    };
  }
  if (!Object.hasOwn(PASTE_HOSTS, harness)) return null;
  const text = String(getData(kernelFor(catalog?.lang || 'en', false).file)).trimEnd();
  const limit = PASTE_HOSTS[/** @type {keyof typeof PASTE_HOSTS} */ (harness)].limit;
  return {
    exit: 0,
    result: {
      host: harness,
      written: false,
      notice: catalog.get('hint connect nothing'),
      text,
      length: text.length,
      limit,
      length_text: fillMessage(catalog.get('hint connect length'), { length: text.length, limit }),
    },
  };
}

/**
 * The members the print of the harness file adds: for a harness with drafted settings, the call that drafts them, a
 * second preview and a second yes; for a host file of servers, the answer of one `initialize`.
 * @param {any} result @param {any} stateObj @param {string} harness @param {boolean} isMcp @param {any} catalog
 */
function addToPrint(result, stateObj, harness, isMcp, catalog) {
  if (!result || typeof result !== 'object') return;
  if (draftHarness(harness) !== null) {
    result.settings_call = ['connect', harness, '--settings'];
    result.settings_hint = fillMessage(catalog.get('hint connect settings second'), { call: `base connect ${harness} --settings` });
  }
  if (isMcp) {
    const handshake = probeMcpHandshake(stateObj.rootDir);
    result.handshake = handshake;
    result.handshake_text = formatHandshake(handshake, catalog);
  }
}

/**
 * @param {any} stateObj @param {{ harness: string, settings?: boolean, set?: string[] }} args @param {any} ctx
 */
export async function opConnect(stateObj, args, ctx) {
  if (args.settings) return opConnectSettings(stateObj, { harness: args.harness, set: args.set ?? [] }, ctx);
  if ((args.set ?? []).length > 0) throw new RefusalError('R01', 'missing', 'settings');
  const elsewhere = nothingWritten(stateObj, args.harness, ctx.catalog);
  if (elsewhere !== null) return elsewhere;
  const row = harnessRow(args.harness);
  if (row === null) {
    const all = [harnessList(), ...EXTRA_HARNESSES].join(', ');
    throw refusalWithHint('R01', 'form', `harness: ${args.harness}`, 'hint connect harness', { harnesses: all });
  }
  const isMcp = row.text === 'merge:mcpServers' || row.text === 'merge:servers';
  const rootKey = row.text === 'merge:servers' ? 'servers' : 'mcpServers';
  const text = isMcp ? mergeMcpJson(join(stateObj.rootDir, row.file), row.file, rootKey) : Buffer.from(`${row.text}\n`, 'utf8');
  const out = await opChange(stateObj, { put: [row.file] }, { ...ctx, readStdin: () => text, edits_file: undefined });
  addToPrint(out.result, stateObj, args.harness, isMcp, ctx.catalog);
  return out;
}
