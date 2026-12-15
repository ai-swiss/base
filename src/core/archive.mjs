// Safe HTTPS `.tar.gz` package extraction (B2.V23, X2) and in-memory Git tree hash verification (AR4 D, X2c).
// No file is ever written to disk during extraction or tree hashing, so executable modes (100755) survive Windows
// and trapped archive entries are refused before a single byte touches a folder.

import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { cmpBytes } from './order.mjs';

const DEFAULT_MAX_BYTES = 64 * 1024 * 1024;
const DEFAULT_MAX_FILES = 10000;
const MAX_REDIRECTS = 5;
const BLOCK = 512;

/** Typed error raised for a rejected archive, HTTPS fetch, or package path that a fetch by git would deliver. */
export class ArchiveError extends Error {
  /** @param {string} cause @param {string} detail */
  constructor(cause, detail) {
    super(`${cause}: ${detail}`);
    this.archiveCause = cause;
    this.detail = detail;
  }
}

/** @param {Buffer} buf @param {number} start @param {number} end */
function readAscii(buf, start, end) {
  let stop = start;
  while (stop < end && buf[stop] !== 0) stop++;
  return buf.subarray(start, stop).toString('utf8');
}

/** @param {string} s */
function stripTrailingNuls(s) {
  let end = s.length;
  while (end > 0 && s.charCodeAt(end - 1) === 0) end--;
  return s.slice(0, end);
}

/** @param {Buffer} buf @param {number} start @param {number} end */
function readOctal(buf, start, end) {
  const s = readAscii(buf, start, end).trim();
  if (s === '') return 0;
  if (!/^[0-7]+$/.test(s)) throw new ArchiveError('truncated', `invalid octal field "${s}"`);
  return parseInt(s, 8);
}

/** @param {Buffer} header */
function verifyChecksum(header) {
  const expected = readOctal(header, 148, 156);
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 0x20 : header[i];
  if (sum !== expected) throw new ArchiveError('truncated', 'tar header checksum mismatch');
}

/** Parse PAX extended header records (`<len> <key>=<value>\n`) on raw UTF-8 byte lengths (M1). @param {Buffer} data */
function parsePax(data) {
  /** @type {Record<string, string>} */
  const out = {};
  let pos = 0;
  while (pos < data.length) {
    const sp = data.indexOf(0x20, pos);
    if (sp < 0) throw new ArchiveError('truncated', 'malformed PAX record');
    const lenStr = data.subarray(pos, sp).toString('ascii');
    if (!/^[1-9]\d*$/.test(lenStr)) throw new ArchiveError('truncated', 'malformed PAX length');
    const len = Number(lenStr);
    const minLen = (sp - pos) + 2;
    if (!Number.isSafeInteger(len) || len < minLen || pos + len > data.length) {
      throw new ArchiveError('truncated', 'PAX length out of bounds');
    }
    if (data[pos + len - 1] !== 0x0a) throw new ArchiveError('truncated', 'PAX record missing trailing LF');
    const rec = data.subarray(sp + 1, pos + len - 1).toString('utf8');
    const eq = rec.indexOf('=');
    if (eq > 0) out[rec.slice(0, eq)] = rec.slice(eq + 1);
    pos += len;
  }
  return out;
}

/** Reject unsafe tar entry typeflags. @param {string} type @param {string} name */
function checkTypeFlag(type, name) {
  if (type === '0' || type === '\0' || type === '5') return;
  if (type === '2') throw new ArchiveError('symlink', name);
  if (type === '1') throw new ArchiveError('hardlink', name);
  if (type === '3' || type === '4') throw new ArchiveError('device', name);
  if (type === '6') throw new ArchiveError('fifo', name);
  throw new ArchiveError('unsupported entry', `${type} at ${name}`);
}

/** Validate a raw entry path and split into safe segments. @param {string} raw */
function safeSegments(raw) {
  if (!raw || raw.includes('\0') || raw.includes('\\')) throw new ArchiveError('outside root', raw);
  if (raw.startsWith('/')) throw new ArchiveError('absolute path', raw);
  const trimmed = raw.endsWith('/') ? raw.slice(0, -1) : raw;
  const segs = trimmed.split('/');
  for (const s of segs) {
    if (s === '' || s === '.' || s === '..') throw new ArchiveError('path traversal', raw);
  }
  return segs;
}

/** Read one tar block header + payload slice. @param {Buffer} tar @param {number} offset */
function readTarEntry(tar, offset) {
  const hdr = tar.subarray(offset, offset + BLOCK);
  if (hdr.every((b) => b === 0)) return null;
  verifyChecksum(hdr);
  const size = readOctal(hdr, 124, 136);
  const dataStart = offset + BLOCK;
  const dataEnd = dataStart + size;
  const nextOffset = dataStart + Math.ceil(size / BLOCK) * BLOCK;
  if (dataEnd > tar.length || nextOffset > tar.length) throw new ArchiveError('truncated', 'entry exceeds tar stream');
  const prefix = readAscii(hdr, 345, 500);
  const baseName = readAscii(hdr, 0, 100);
  return {
    type: String.fromCharCode(hdr[156]),
    ustarName: prefix ? `${prefix}/${baseName}` : baseName,
    modeBits: readOctal(hdr, 100, 108),
    data: Buffer.from(tar.subarray(dataStart, dataEnd)),
    nextOffset,
  };
}

/** Parse raw tar bytes into raw records `{ segs, dir, mode, bytes }`. @param {Buffer} tar @param {number} maxFiles */
function parseTarRecords(tar, maxFiles) {
  /** @type {Array<{ segs: string[], dir: boolean, mode: string, bytes: Buffer }>} */
  const records = [];
  /** @type {Record<string, string>} */
  let globalPax = {};
  /** @type {Record<string, string>} */
  let nextPax = {};
  let gnuLongName = /** @type {string | null} */ (null);
  let fileCount = 0;
  let offset = 0;

  while (offset + BLOCK <= tar.length) {
    const ent = readTarEntry(tar, offset);
    if (ent === null) return records;
    offset = ent.nextOffset;
    if (ent.type === 'x') { nextPax = { ...nextPax, ...parsePax(ent.data) }; continue; }
    if (ent.type === 'g') { globalPax = { ...globalPax, ...parsePax(ent.data) }; continue; }
    if (ent.type === 'L') { gnuLongName = stripTrailingNuls(ent.data.toString('utf8')); continue; }
    const rawName = nextPax.path ?? gnuLongName ?? globalPax.path ?? ent.ustarName;
    nextPax = {};
    gnuLongName = null;
    checkTypeFlag(ent.type, rawName);
    const segs = safeSegments(rawName);
    if (ent.type === '5') {
      records.push({ segs, dir: true, mode: '40000', bytes: Buffer.alloc(0) });
      continue;
    }
    if (++fileCount > maxFiles) throw new ArchiveError('size limit', `more than ${maxFiles} files`);
    records.push({ segs, dir: false, mode: (ent.modeBits & 0o111) !== 0 ? '100755' : '100644', bytes: ent.data });
  }
  throw new ArchiveError('truncated', 'missing tar end-of-archive blocks');
}

/** Decompress gzip bytes with a hard output-size ceiling. @param {Buffer} gzBytes @param {number} maxBytes */
function decompressBounded(gzBytes, maxBytes) {
  try {
    return gunzipSync(gzBytes, { maxOutputLength: maxBytes });
  } catch (err) {
    const code = /** @type {any} */ (err)?.code;
    if (code === 'ERR_BUFFER_TOO_LARGE' || /output length/i.test(String(err))) throw new ArchiveError('bomb/size limit', `exceeds ${maxBytes} bytes`);
    throw new ArchiveError('truncated gzip', err instanceof Error ? err.message : String(err));
  }
}

/** Whether a segment is `.git` as git's own check of a tree reads it, which no fetch by git accepts. @param {string} seg */
const isDotGit = (seg) => seg.toLowerCase() === '.git';

/**
 * The path of an entry relative to the folder asked for, or null where it lies outside it. An entry named `.git`
 * anywhere is refused, as git refuses a tree that holds one; any other dot name, at any depth, is kept for the tree
 * and left out of the files by `extractTarGz`, as the fetch by git counts it in the tree id and does not deliver it.
 * @param {string[]} segs @param {string[]} prefix
 */
function relativeArchivePath(segs, prefix) {
  if (segs.length === 0) return null;
  if (segs.some(isDotGit)) throw new ArchiveError('dot entry', segs.join('/'));
  if (prefix.length === 0) return segs.join('/');
  if (segs.length <= prefix.length || prefix.some((p, i) => segs[i] !== p)) return null;
  return segs.slice(prefix.length).join('/');
}

/** Whether a path relative to the package holds a dot name, which no fetch delivers. @param {string} rel */
const holdsDotName = (rel) => rel.split('/').some((s) => s.startsWith('.'));

/**
 * Refuse the paths a package would deliver that the folder could not hold apart, whatever brought them: a name that
 * leaves its folder (`\`, `..`, `/` first), the same name twice, two names one case-insensitive volume or one
 * Unicode form folds together, and a file that is also a folder of another. The fetch by git and the archive path
 * both call it, so one edit line is refused alike on every machine.
 * @param {Iterable<string>} paths
 */
export function checkPackagePaths(paths) {
  const seen = new Set();
  const folded = new Set();
  const dirs = new Set();
  for (const p of paths) {
    safeSegments(p);
    if (seen.has(p)) throw new ArchiveError('duplicate path', p);
    seen.add(p);
    const fold = p.normalize('NFC').toLowerCase();
    if (folded.has(fold)) throw new ArchiveError('case collision', p);
    folded.add(fold);
    const segs = fold.split('/');
    for (let i = 1; i < segs.length; i++) dirs.add(segs.slice(0, i).join('/'));
  }
  for (const p of seen) {
    if (dirs.has(p.normalize('NFC').toLowerCase())) throw new ArchiveError('path collision', p);
  }
}

/**
 * Safely extract a `.tar.gz` buffer in memory, stripping a single common top-level wrapper directory when every entry
 * shares one (as GitHub/GitLab tag archives do), and enforcing every B2.V23 safety rule. `entries` are every file of
 * the folder asked for, dot names included, as its git tree holds them; `files` are those a fetch delivers. A folder
 * the archive does not hold is refused (`no folder`), as git refuses to read it.
 * @param {Buffer} gzBytes @param {{ maxBytes?: number, maxFiles?: number, folder?: string }} [opts]
 * @returns {{ files: Map<string, Buffer>, entries: Array<{ path: string, mode: string, bytes: Buffer }> }}
 */
export function extractTarGz(gzBytes, { maxBytes = DEFAULT_MAX_BYTES, maxFiles = DEFAULT_MAX_FILES, folder = '.' } = {}) {
  const records = parseTarRecords(decompressBounded(gzBytes, maxBytes), maxFiles);
  const topDir = records.length > 0 ? records[0].segs[0] : null;
  const stripTop = topDir !== null && records.every((r) => r.segs[0] === topDir && (r.segs.length > 1 || r.dir));
  const prefix = folder === '.' ? [] : folder.split('/').filter(Boolean);
  /** @type {Array<{ path: string, mode: string, bytes: Buffer }>} */
  const entries = [];
  const inTree = new Set();
  for (const r of records) {
    const rel = relativeArchivePath(stripTop ? r.segs.slice(1) : r.segs, prefix);
    if (rel === null || r.dir) continue;
    if (inTree.has(rel)) throw new ArchiveError('duplicate path', rel);
    inTree.add(rel);
    entries.push({ path: rel, mode: r.mode, bytes: r.bytes });
  }
  if (prefix.length > 0 && entries.length === 0) throw new ArchiveError('no folder', folder);
  entries.sort((a, b) => cmpBytes(a.path, b.path));
  const delivered = entries.filter((e) => !holdsDotName(e.path));
  checkPackagePaths(delivered.map((e) => e.path));
  return { files: new Map(delivered.map((e) => [e.path, e.bytes])), entries };
}

/** Git object hash of `type <len>\0<body>` as raw digest bytes. @param {string} type @param {Buffer} body @param {'sha1'|'sha256'} format */
function gitObjectDigest(type, body, format) {
  return createHash(format === 'sha256' ? 'sha256' : 'sha1').update(`${type} ${body.length}\0`).update(body).digest();
}

/** Git's own tree-entry sort order: directories compare as if suffixed with `/`. @param {{ name: string, dir: boolean }} a @param {{ name: string, dir: boolean }} b */
function cmpGitTree(a, b) {
  return cmpBytes(a.dir ? `${a.name}/` : a.name, b.dir ? `${b.name}/` : b.name);
}

/**
 * Recompute a Git tree hash purely in memory from `{ path, mode, bytes }` entries (AR4 D, X2c).
 * @param {Array<{ path: string, mode: string, bytes: Buffer }>} entries @param {'sha1' | 'sha256'} [format]
 */
export function computeGitTreeHash(entries, format = 'sha1') {
  /** @type {any} */
  const root = { dirs: new Map(), files: new Map() };
  for (const e of entries) {
    const segs = e.path.split('/');
    let node = root;
    for (let i = 0; i < segs.length - 1; i++) {
      if (node.files.has(segs[i])) throw new ArchiveError('path collision', e.path);
      if (!node.dirs.has(segs[i])) node.dirs.set(segs[i], { dirs: new Map(), files: new Map() });
      node = node.dirs.get(segs[i]);
    }
    const leaf = segs[segs.length - 1];
    if (node.dirs.has(leaf)) throw new ArchiveError('path collision', e.path);
    node.files.set(leaf, { mode: e.mode, digest: gitObjectDigest('blob', e.bytes, format) });
  }
  /** @param {any} node @returns {Buffer} */
  const hashNode = (node) => {
    /** @type {Array<{ name: string, mode: string, digest: Buffer, dir: boolean }>} */
    const list = [];
    for (const [name, f] of node.files) list.push({ name, mode: f.mode, digest: f.digest, dir: false });
    for (const [name, sub] of node.dirs) list.push({ name, mode: '40000', digest: hashNode(sub), dir: true });
    list.sort(cmpGitTree);
    const body = Buffer.concat(list.map((x) => Buffer.concat([Buffer.from(`${x.mode} ${x.name}\0`, 'utf8'), x.digest])));
    return gitObjectDigest('tree', body, format);
  };
  return hashNode(root).toString('hex');
}

/**
 * Verify that an extracted archive's recomputed Git tree hash matches `expectedTree` (AR4 D, X2c).
 * @param {Array<{ path: string, mode: string, bytes: Buffer }>} entries @param {string} expectedTree @param {'sha1' | 'sha256'} [format]
 */
export function verifyArchiveTree(entries, expectedTree, format = 'sha1') {
  const actual = computeGitTreeHash(entries, format);
  if (actual !== expectedTree) {
    throw new ArchiveError(
      'tree mismatch',
      `expected ${expectedTree}, computed ${actual} (content changed or archive carries export-ignore / export-subst)`,
    );
  }
  return { ok: true, tree: actual };
}

/** Validate HTTPS URL string. @param {string} raw */
function requireHttps(raw) {
  let parsed;
  try { parsed = new URL(raw); } catch { throw new ArchiveError('https required', raw); }
  if (parsed.protocol !== 'https:') throw new ArchiveError('https required', raw);
}

/** Resolve next redirect location, requiring HTTPS. @param {Response} res @param {string} current */
function nextHttpsRedirect(res, current) {
  const loc = res.headers.get('location');
  if (!loc) throw new ArchiveError('redirect', 'missing location header');
  const next = new URL(loc, current).href;
  if (!next.startsWith('https://')) throw new ArchiveError('redirect to non-https', next);
  return next;
}

/** Read an HTTP response body with a strict compressed byte ceiling before gunzip (M2). @param {Response} res @param {number} maxBytes */
async function readBoundedBody(res, maxBytes) {
  const cl = Number(res.headers.get('content-length'));
  if (Number.isFinite(cl) && cl > maxBytes) throw new ArchiveError('bomb/size limit', `compressed size ${cl} exceeds ${maxBytes} bytes`);
  if (!res.body || typeof res.body.getReader !== 'function') {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new ArchiveError('bomb/size limit', `compressed size exceeds ${maxBytes} bytes`);
    return buf;
  }
  const reader = res.body.getReader();
  /** @type {Buffer[]} */
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = Buffer.from(value);
    total += chunk.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new ArchiveError('bomb/size limit', `compressed size exceeds ${maxBytes} bytes`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

/**
 * Fetch and safely extract an HTTPS `.tar.gz` archive, refusing non-HTTPS URLs, cleartext redirects, and timeouts.
 * The tree is hashed in the object format of the expected tree (64 digits: SHA-256), else in SHA-1.
 * @param {{ url: string, folder?: string, expectedTree?: string | null, timeoutMs?: number, maxBytes?: number, fetchFn?: typeof fetch }} opts
 */
export async function fetchHttpsArchive({ url, folder = '.', expectedTree = null, timeoutMs = 30000, maxBytes = DEFAULT_MAX_BYTES, fetchFn = globalThis.fetch }) {
  /** @type {'sha1' | 'sha256'} */
  const format = expectedTree?.length === 64 ? 'sha256' : 'sha1';
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    requireHttps(current);
    const res = await fetchFn(current, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    if (res.status >= 300 && res.status < 400) {
      current = nextHttpsRedirect(res, current);
      continue;
    }
    if (!res.ok) throw new ArchiveError('http error', `status ${res.status}`);
    const gzBytes = await readBoundedBody(res, maxBytes);
    const extracted = extractTarGz(gzBytes, { maxBytes, folder });
    const tree = computeGitTreeHash(extracted.entries, format);
    if (expectedTree) verifyArchiveTree(extracted.entries, expectedTree, format);
    return { ...extracted, tree, verified: expectedTree ? 'tree' : 'bytes' };
  }
  throw new ArchiveError('redirect', `more than ${MAX_REDIRECTS} redirects`);
}
