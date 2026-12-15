// A state from its reference (`disk`, `dir:`, `rev:`, `facts:`): its files and its facts. The root of a call is found
// here and nowhere else (`findRoot`), so every operation and the server read the same folder for the same call.

import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { NOT_REGULAR } from './consent.mjs';
import { parseFacts, validateFactsText } from './facts.mjs';
import { readKeptStateTree } from './agreements.mjs';
import { deepFreeze } from './freeze.mjs';
import { hashNoFollow, readNoFollow } from './fsport.mjs';
import { dotDigests, readDotHarness, stateInForce, withDot } from './inforce.mjs';
import { RefusalError, refusalWithHint } from './envelope.mjs';
import { hintSentence } from './hints.mjs';
import { readGitRevTree } from './git.mjs';
import { sha256Hex } from './hash.mjs';
import { createStage0IgnoreFilter, readState as readM } from './m/program.mjs';
import { cmpBytes } from './order.mjs';
import { isPathAtOrBelowRoot } from './paths.mjs';
import { decodeUtf8 } from './text.mjs';
import { isProposalWitness } from './witness.mjs';

/** Stated memory ceiling in bytes for loading a single BASE folder (X225; DECISIONS.md R0627). */
export const FOLDER_LOAD_BYTE_LIMIT = 256 * 1024 * 1024;

/** The version of Unicode of the runtime, or the refusal R04 `unicode` where it is older than the format needs. */
export function checkUnicodeSupport() {
  const ver = process.versions.unicode || '0.0.0';
  const parts = ver.split('.').map((n) => parseInt(n, 10) || 0);
  const major = parts[0] || 0;
  if (major < 16) {
    throw new RefusalError('R04', 'unicode', ver);
  }
  return ver;
}

/**
 * Whether a folder is declared at its root. M answers, with no rule of this program beside it: the folder holds a
 * regular file `AGENTS.md`, and the facts of the state made of that one file hold no finding of stage 1, no E230
 * (no single title) and no E232 (no `BASE:` line) (format §3.4, Whether a folder is declared).
 */
export function isDeclaredRoot(dirPath) {
  const agentsPath = join(dirPath, 'AGENTS.md');
  let bytes;
  try {
    bytes = readNoFollow(agentsPath);
  } catch {
    throw new RefusalError('R04', 'not read', agentsPath);
  }
  if (bytes === null || bytes === NOT_REGULAR) return false;
  const { facts: factsText } = readM(new Map([['AGENTS.md', bytes]]), [], []);
  const f = parseFacts(factsText);
  if (f.none) return false;
  for (const fi of f.findings) {
    if (fi.code === 'E230' || fi.code === 'E232') return false;
    if (fi.code.startsWith('E1')) return false;
  }
  return true;
}

/**
 * The root of a call that reads the disk: the outermost declared folder among `standDir` and the folders above it,
 * or `standDir` if none is declared. The walk stops at a folder whose name starts with a dot: a folder above it does
 * not read what lies below that name, so it is not counted (program §3.3, The root).
 */
export function findRoot(standDir) {
  let cur = resolve(standDir);
  let outermost = null;
  while (true) {
    if (isDeclaredRoot(cur)) outermost = cur;
    const parent = dirname(cur);
    if (parent === cur) break;
    if (basename(cur).startsWith('.')) break;
    cur = parent;
  }
  return outermost ?? resolve(standDir);
}

/**
 * A bounded cache of states for the server, in memory only. Its key is everything M reads: the sorted list of the
 * entries of the folder with the SHA-256 of the bytes of each file. A folder whose bytes did not change is not parsed
 * again, and one that changed can never be answered from the cache (program §4.6, What a long-lived server keeps of
 * the facts).
 */
export function createStateCache(maxEntries = 16) {
  const entries = new Map();
  return {
    computeKey(tree) {
      const h = createHash('sha256');
      if (tree.digests) {
        const keys = [...tree.digests.keys()].sort(cmpBytes);
        for (const p of keys) h.update(`f\0${p}\0${tree.digests.get(p).sha256}\n`);
      } else {
        const fileKeys = [...tree.files.keys()].sort(cmpBytes);
        for (const p of fileKeys) {
          const buf = tree.files.get(p);
          const fh = sha256Hex(buf);
          h.update(`f\0${p}\0${fh}\n`);
        }
      }
      const otherKeys = [...(tree.other || [])].sort(cmpBytes);
      for (const p of otherKeys) h.update(`o\0${p}\n`);
      const dotKeys = [...(tree.dots || [])].sort(cmpBytes);
      for (const p of dotKeys) h.update(`d\0${p}\n`);
      const unreadableKeys = [...(tree.unreadable?.keys() || [])].sort(cmpBytes);
      for (const p of unreadableKeys) h.update(`u\0${p}\0${tree.unreadable.get(p)}\n`);
      return h.digest('hex');
    },
    get(key) {
      if (!entries.has(key)) return null;
      const val = entries.get(key);
      entries.delete(key);
      entries.set(key, val);
      return val;
    },
    set(key, val) {
      if (entries.has(key)) entries.delete(key);
      entries.set(key, val);
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        entries.delete(oldest);
      }
    },
  };
}

/**
 * A state reference (`disk`, `in-force`, `dir:<path>`, `rev:<revision>`, `facts:<file>`) as its kind and its value.
 * A reference of another form is R01 `form`, argument the reference as given (Part 1, I.3.3, I.4.4).
 */
export function parseStateRef(ref) {
  if (ref === 'disk') return { kind: 'disk', raw: ref };
  // The state in force E of the root (Part 1, I.3.3): the disk read, then each path at its agreed bytes where it is
  // agreed; its answers have the source `disk`.
  if (ref === 'in-force') return { kind: 'in-force', raw: ref };
  if (ref.startsWith('dir:')) {
    const p = ref.slice(4);
    if (!p) throw new RefusalError('R01', 'form', ref);
    return { kind: 'dir', path: p, raw: ref };
  }
  if (ref.startsWith('rev:')) {
    const rev = ref.slice(4);
    if (!rev) throw new RefusalError('R01', 'form', ref);
    return { kind: 'rev', rev, raw: ref };
  }
  if (ref.startsWith('kept:')) {
    const witness = ref.slice(5);
    if (!isProposalWitness(witness)) throw new RefusalError('R01', 'form', ref);
    return { kind: 'kept', witness, raw: ref };
  }
  if (ref.startsWith('facts:')) {
    const p = ref.slice(6);
    if (!p) throw new RefusalError('R01', 'form', ref);
    return { kind: 'facts', path: p, raw: ref };
  }
  // A reference with no prefix (`HEAD`, `../other`) was meant as a revision or a folder: the hint names the
  // reference with its prefix, `dir:` for a value that starts as a path does, `rev:` otherwise (program §2.4, The
  // refusal register, R01 `form`).
  const err = new RefusalError('R01', 'form', ref);
  if (ref !== '' && !ref.includes(':')) {
    const meant = /^[./~]/.test(ref) ? `dir:${ref}` : `rev:${ref}`;
    err.hintFor = (catalog) => hintSentence(meant, catalog);
  }
  throw err;
}

function sourceKindOfRef(parsedRef) {
  if (parsedRef.kind === 'disk' || parsedRef.kind === 'dir' || parsedRef.kind === 'in-force') return 'disk';
  if (parsedRef.kind === 'rev' || parsedRef.kind === 'kept') return 'revision';
  return 'facts';
}

/** Decode a directory entry name strictly: UTF-8 on Unix, scalar-value UTF-16 on Windows; invalid bytes become U+FFFD (E103). */
function decodeEntryName(raw) {
  if (Buffer.isBuffer(raw)) {
    const strict = decodeUtf8(raw);
    return strict !== null ? { name: strict, valid: true } : { name: raw.toString('utf8'), valid: false };
  }
  // Windows UTF-16 string: replace any lone surrogate with U+FFFD so checkNames raises E103.
  let out = '';
  let valid = true;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = raw.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { out += raw[i] + raw[++i]; } else { out += '\uFFFD'; valid = false; }
    } else if (c >= 0xdc00 && c <= 0xdfff) { out += '\uFFFD'; valid = false; } else { out += raw[i]; }
  }
  return { name: out, valid };
}

/**
 * Shared walk for a disk folder: resolves stage-0 ignore filter, traverses regular entries without following links,
 * and delegates each regular file leaf to `onFile(abs, rel, remainingBytes)`.
 * @param {string} rootDir @param {string} refArg @param {number} maxBytes
 * @param {(abs: string, rel: string, remaining: number) => number | typeof NOT_REGULAR | void} onFile
 * @param {(rel: string) => void} onInvalidName
 */
function walkDiskTree(rootDir, refArg, maxBytes, onFile, onInvalidName) {
  let rootStat;
  try {
    // A root reached through a link is followed, for the root alone (format §3.1, State, and bytes to lines).
    rootStat = statSync(rootDir);
  } catch (err) {
    const code = /** @type {NodeJS.ErrnoException} */ (err)?.code;
    if (code === 'ENOENT' || code === 'ENOTDIR') throw refusalWithHint('R04', 'not read', refArg, 'hint no folder');
    throw new RefusalError('R04', 'not read', refArg);
  }
  if (!rootStat.isDirectory()) throw refusalWithHint('R04', 'not read', refArg, 'hint no folder');

  /** @type {string[]} */
  const other = [];
  /** @type {string[]} */
  const dots = [];
  /** @type {Map<string, string>} */
  const unreadable = new Map();
  let totalBytes = 0;
  const isWin = process.platform === 'win32';

  // What stage 0 ignores is settled before any folder is walked, and an ignored entry is never opened: one that
  // cannot be read stops nothing (format §3.1, State, and bytes to lines).
  const isIgnored = createStage0IgnoreFilter((relFace) => {
    const absFace = join(rootDir, relFace);
    try {
      const bytes = readNoFollow(absFace, { retries: 3, retryDelayMs: 25, maxBytes });
      return bytes === null || bytes === NOT_REGULAR ? null : bytes;
    } catch {
      return null;
    }
  });

  /** @param {string} absDir @param {string} relPrefix */
  function walk(absDir, relPrefix) {
    /** @type {Array<import('node:fs').Dirent<string> | import('node:fs').Dirent<Buffer>>} */
    let entries;
    try {
      entries = isWin ? readdirSync(absDir, { withFileTypes: true }) : readdirSync(absDir, { withFileTypes: true, encoding: 'buffer' });
    } catch (err) {
      if (!relPrefix) throw new RefusalError('R04', 'not read', refArg);
      unreadable.set(relPrefix, /** @type {NodeJS.ErrnoException} */ (err)?.code || 'not read');
      return;
    }
    for (const ent of entries) {
      const { name, valid } = decodeEntryName(ent.name);
      const rel = relPrefix ? `${relPrefix}/${name}` : name;
      if (name.startsWith('.')) {
        dots.push(rel);
        continue;
      }
      if (isIgnored(rel)) continue;
      if (!valid) {
        onInvalidName(rel);
        continue;
      }
      const abs = join(absDir, name);
      let st;
      try {
        st = lstatSync(abs);
      } catch (err) {
        unreadable.set(rel, /** @type {NodeJS.ErrnoException} */ (err)?.code || 'not read');
        continue;
      }
      if (st.isDirectory()) {
        walk(abs, rel);
      } else if (st.isFile()) {
        try {
          const remaining = Math.max(0, maxBytes - totalBytes);
          const added = onFile(abs, rel, remaining);
          if (added === NOT_REGULAR) other.push(rel);
          else if (typeof added === 'number') totalBytes += added;
        } catch (err) {
          const e = /** @type {NodeJS.ErrnoException} */ (err);
          unreadable.set(rel, e?.code === 'EFBIG' ? e.message : (e?.code || 'not read'));
        }
      } else {
        other.push(rel);
      }
    }
  }

  walk(rootDir, '');
  return { other, dots, unreadable };
}

/**
 * A folder of the disk as M takes it: `files` maps each path of a regular file to its bytes, `other` lists the
 * entries that are neither a file nor a folder, `dots` the dot entries, which are never opened, and `unreadable`
 * maps entries that could not be read after a bounded retry to their reason (E116, format §3.1).
 */
export function readDiskTree(rootDir, refArg, { maxBytes = FOLDER_LOAD_BYTE_LIMIT } = {}) {
  const files = new Map();
  const res = walkDiskTree(
    rootDir,
    refArg,
    maxBytes,
    (abs, rel, remaining) => {
      const bytes = readNoFollow(abs, { retries: 3, retryDelayMs: 25, maxBytes: remaining });
      if (bytes === NOT_REGULAR) return NOT_REGULAR;
      if (bytes === null) return null;
      files.set(rel, bytes);
      return bytes.length;
    },
    (rel) => files.set(rel, Buffer.alloc(0)),
  );
  return { files, ...res };
}

/**
 * Digest-only streaming walk of a disk folder using 64 KiB chunk hashing under `O_NOFOLLOW` (X225): never retains file
 * bodies in memory.
 */
export function hashDiskTree(rootDir, refArg, { maxBytes = FOLDER_LOAD_BYTE_LIMIT } = {}) {
  const digests = new Map();
  const res = walkDiskTree(
    rootDir,
    refArg,
    maxBytes,
    (abs, rel, remaining) => {
      const h = hashNoFollow(abs, { retries: 3, retryDelayMs: 25, maxBytes: remaining });
      if (h === NOT_REGULAR) return NOT_REGULAR;
      if (h === null) return null;
      digests.set(rel, h);
      return h.size;
    },
    (rel) => digests.set(rel, { sha256: sha256Hex(Buffer.alloc(0)), size: 0 }),
  );
  return { digests, ...res };
}

/**
 * Load any state reference into { sourceKind, rootDir, rootNotice, files, other, dots, facts }.
 * @param {string} refStr @param {any} [opts]
 */
export function loadState(refStr, { standDir, stdin = null, allowStdin, allowedRoots, stateCache, foundRoot = null, onProgress = null } = {}) {
  const parsed = parseStateRef(refStr);
  const sourceKind = sourceKindOfRef(parsed);
  allowStdin = allowStdin !== false;
  allowedRoots = Array.isArray(allowedRoots) ? allowedRoots : null;
  stateCache = stateCache || null;

  if (parsed.kind === 'facts') {
    if (parsed.path === '-' && !allowStdin) {
      throw new RefusalError('R01', 'source', parsed.raw);
    }
    // A facts text is read as bytes and decoded strictly: bytes that are no UTF-8 are no facts text, and its digest is
    // that of the bytes read.
    let input;
    if (parsed.path === '-') {
      try {
        input = stdin !== null ? stdin : readFileSync(0);
      } catch {
        throw new RefusalError('R04', 'not read', parsed.raw);
      }
    } else {
      const abs = isAbsolute(parsed.path) ? parsed.path : resolve(standDir, parsed.path);
      if (allowedRoots && !allowedRoots.some((r) => isPathAtOrBelowRoot(abs, r))) {
        throw new RefusalError('R01', 'source', parsed.raw);
      }
      try {
        const raw = readNoFollow(abs);
        if (raw === null || raw === NOT_REGULAR) throw new Error('not read');
        input = raw;
      } catch {
        throw new RefusalError('R04', 'not read', parsed.raw);
      }
    }
    const text = typeof input === 'string' ? input : decodeUtf8(input);
    if (text === null || !validateFactsText(text)) {
      throw new RefusalError('R04', 'not read', parsed.raw);
    }
    const facts = parseFacts(text);
    return {
      sourceKind: 'facts',
      ref: parsed,
      rootDir: null,
      rootNotice: null,
      files: null,
      other: null,
      dots: null,
      facts,
    };
  }

  let rootDir;
  let rootNotice = null;
  if (parsed.kind === 'dir') {
    rootDir = isAbsolute(parsed.path) ? parsed.path : resolve(standDir, parsed.path);
    if (allowedRoots && !allowedRoots.some((r) => isPathAtOrBelowRoot(rootDir, r))) {
      throw new RefusalError('R01', 'source', parsed.raw);
    }
  } else if (allowedRoots) {
    // On the server, `disk` and `rev:` are read at the root the call names and never at a folder above it, so that a
    // call cannot leave the roots the server was given.
    rootDir = resolve(standDir);
    if (!allowedRoots.some((r) => isPathAtOrBelowRoot(rootDir, r))) {
      throw new RefusalError('R01', 'source', parsed.raw);
    }
  } else {
    rootDir = foundRoot ?? findRoot(standDir);
    const rel = relative(resolve(standDir), rootDir).replace(/\\/g, '/');
    if (rel !== '' && rel !== '.') rootNotice = rel;
  }

  let tree;
  if (parsed.kind === 'rev') {
    tree = readGitRevTree(rootDir, parsed.rev, parsed.raw, { onProgress });
  } else if (parsed.kind === 'kept') {
    tree = readKeptStateTree(rootDir, parsed.witness, parsed.raw);
  } else {
    tree = readDiskTree(rootDir, parsed.kind === 'dir' ? parsed.raw : standDir);
  }

  const diskRoot = parsed.kind === 'rev' ? null : rootDir;
  const facts = stateCache ? cachedFacts(stateCache, tree, diskRoot) : parseFacts(readM(tree.files, tree.other, tree.dots, tree.unreadable).facts);
  const read = {
    sourceKind,
    ref: parsed,
    rootDir,
    rootNotice,
    files: tree.files,
    other: tree.other,
    dots: tree.dots,
    facts,
  };
  return parsed.kind === 'in-force' ? inForceOf(read) : read;
}

/**
 * The facts of a tree from the state cache, parsed once per content and frozen. For a disk, the harness files under a
 * dot name are read with it and are part of the key, so that the facts kept are never written after (freeze.mjs).
 * @param {any} stateCache @param {any} tree @param {string | null} rootDir the root of a disk, null for a revision
 */
function cachedFacts(stateCache, tree, rootDir) {
  const dot = rootDir === null ? null : readDotHarness(rootDir);
  const dotKey = dot === null ? '\0rev' : [...dotDigests(dot)].map(([p, d]) => '\0' + p + '\0' + d).join('');
  const key = stateCache.computeKey(tree) + dotKey;
  const cached = stateCache.get(key);
  if (cached) return cached;
  const facts = parseFacts(readM(tree.files, tree.other, tree.dots, tree.unreadable).facts);
  if (dot !== null) withDot(facts, dot);
  stateCache.set(key, deepFreeze(facts));
  return facts;
}

/**
 * The state in force of a root whose disk was read (Part 1, I.3.3): E in place of the disk, which stays beside it as
 * `disk` for the state lines. In cases 1 and 2 of I.3.4 (no agreed state, or one that cannot be read) E is the disk.
 * @param {any} read the state of the root's disk
 */
function inForceOf(read) {
  const disk = { files: read.files, other: read.other, dots: read.dots, facts: read.facts };
  const f = /** @type {any} */ (stateInForce(read.rootDir, disk, read.facts));
  // The reading is held with the state read, so the state lines of the same call take it again (state-head.mjs).
  return { ...read, files: f.files, other: f.other ?? read.other, facts: f.facts, inForce: true, disk, heldInForce: f };
}
