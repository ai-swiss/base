#!/usr/bin/env node
// Build the single-file `.mcpb` Claude Desktop bundle with zero hardcoded machine paths and reproducible ZIP output:
// packages `manifest.json`, `server/base.mjs` (copied from `dist/base.mjs`), and the required licence/attribution
// files (`LICENSE`, `NOTICE`, and `LICENSES/`), passing write permission via `serve --write-mode ${user_config.write_mode}`
// with `"read"` as safe default.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { PROGRAM_VERSION } from '../src/core/version.mjs';
import { isStartedScript } from './lib/entry.mjs';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** Standard IEEE 802.3 CRC-32 lookup table for ZIP entries. */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

/** @param {Buffer} buf */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Build local and central ZIP headers for one entry. */
function zipEntryHeaders(/** @type {Buffer} */ nameBuf, /** @type {number} */ crc, /** @type {number} */ compLen, /** @type {number} */ rawLen, /** @type {number} */ offset) {
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(0, 10);
  local.writeUInt16LE(0x0021, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compLen, 18);
  local.writeUInt32LE(rawLen, 22);
  local.writeUInt16LE(nameBuf.length, 26);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(0, 12);
  central.writeUInt16LE(0x0021, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compLen, 20);
  central.writeUInt32LE(rawLen, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(offset, 42);
  return { local, central };
}

/**
 * Assemble a deterministic ZIP archive (fixed DOS timestamp 1980-01-01 00:00:00) from sorted `[name, Buffer]` entries.
 * @param {Array<[string, Buffer]>} files
 */
function makeZip(files) {
  const sorted = [...files].sort((a, b) => {
    if (a[0] < b[0]) return -1;
    return a[0] > b[0] ? 1 : 0;
  });
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, data] of sorted) {
    const nameBuf = Buffer.from(name, 'utf8');
    const compressed = deflateRawSync(data, { level: 9 });
    const { local, central } = zipEntryHeaders(nameBuf, crc32(data), compressed.length, data.length, offset);
    localParts.push(local, nameBuf, compressed);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }
  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralBuf, eocd]);
}

/** Build the MCPB manifest for BASE 2.0 (zero machine paths, read-only default via `--write-mode`). */
function buildMcpbManifest() {
  return {
    manifest_version: '0.3',
    name: 'base',
    display_name: 'BASE 2.0',
    version: PROGRAM_VERSION,
    description: 'Local MCP server for a BASE 2.0 folder of rules, tables, and ways of working.',
    author: { name: 'Association AI Suisse (AI Swiss)', url: 'https://a-i.swiss' },
    license: 'Apache-2.0 AND CC-BY-4.0 AND OFL-1.1 AND Unicode-3.0',
    server: {
      type: 'node',
      entry_point: 'server/base.mjs',
      mcp_config: {
        command: 'node',
        args: [
          '${__dirname}/server/base.mjs',
          '-C',
          '${user_config.folder}',
          'serve',
          '--write-mode',
          '${user_config.write_mode}',
        ],
        env: {},
      },
    },
    user_config: {
      folder: {
        type: 'directory',
        title: 'BASE folder',
        description: 'Path to the local BASE 2.0 folder to serve.',
        required: true,
      },
      write_mode: {
        type: 'string',
        title: 'Write permission (read or write)',
        description: 'Use read (default, read-only) or write to allow keep and undo after your yes.',
        required: true,
        default: 'read',
      },
    },
  };
}

/** Validate MCPB server section. @param {any} server @param {string[]} errs */
function checkMcpbServer(server, errs) {
  if (server?.type !== 'node') errs.push('server.type must be node');
  if (server?.entry_point !== 'server/base.mjs') errs.push('server.entry_point must be server/base.mjs');
  const args = server?.mcp_config?.args;
  if (!Array.isArray(args) || !args.includes('--write-mode') || !args.includes('${user_config.write_mode}')) {
    errs.push('server.mcp_config.args must pass --write-mode ${user_config.write_mode}');
  }
}

/**
 * Validate an MCPB manifest object against the bundle contract: required fields, valid server config, read-only
 * default, and zero hardcoded machine paths. Returns a list of error strings (empty when valid).
 * @param {any} m
 */
export function validateMcpbManifest(m) {
  if (!m || typeof m !== 'object') return ['manifest must be an object'];
  const errs = [];
  for (const k of ['manifest_version', 'name', 'version', 'description', 'server', 'user_config']) {
    if (!(k in m)) errs.push(`missing required field: ${k}`);
  }
  checkMcpbServer(m.server, errs);
  const folderCfg = m.user_config?.folder;
  if (folderCfg?.type !== 'directory' || folderCfg?.required !== true) errs.push('user_config.folder must be a required directory');
  if (m.user_config?.write_mode?.default !== 'read') errs.push('user_config.write_mode.default must be "read"');
  if (/\/Users\/|\/home\/|[A-Za-z]:\\/.test(JSON.stringify(m))) errs.push('manifest contains a hardcoded machine path');
  return errs;
}

/**
 * Build the `.mcpb` archive at `outPath` from `dist/base.mjs`.
 * @param {{ outPath?: string, bundlePath?: string }} [opts]
 */
export function buildMcpb({ outPath = join(REPO_ROOT, 'dist', 'base.mcpb'), bundlePath = join(REPO_ROOT, 'dist', 'base.mjs') } = {}) {
  const manifest = buildMcpbManifest();
  const errs = validateMcpbManifest(manifest);
  if (errs.length > 0) throw new Error(`invalid MCPB manifest: ${errs.join('; ')}`);
  const serverBytes = readFileSync(bundlePath);
  const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const legalFiles = [
    'LICENSE',
    'NOTICE',
    'LICENSES/Apache-2.0.txt',
    'LICENSES/CC-BY-4.0.txt',
    'LICENSES/OFL-1.1.txt',
    'LICENSES/Unicode-3.0.txt',
  ];
  const zip = makeZip([
    ['manifest.json', manifestBytes],
    ['server/base.mjs', serverBytes],
    ...legalFiles.map((rel) => /** @type {[string, Buffer]} */ ([rel, readFileSync(join(REPO_ROOT, rel))])),
  ]);
  writeFileSync(outPath, zip);
  return { outPath, bytes: zip.length };
}

if (isStartedScript(import.meta.url)) {
  const idx = process.argv.indexOf('--out');
  const outPath = idx !== -1 && process.argv[idx + 1] ? resolve(process.argv[idx + 1]) : join(REPO_ROOT, 'dist', 'base.mcpb');
  const res = buildMcpb({ outPath });
  console.log(`Built ${res.outPath} (${res.bytes} bytes)`);
}
