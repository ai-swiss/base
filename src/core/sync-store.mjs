// Synchronization helpers: conflict-copy detection with lineage proof (X113), fork recovery calls via
// `object:<sha256>` (X132), and store strangers / evicted iCloud stubs handling (X220).

import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { getData } from './data.mjs';
import { mkdirSafe, readOrNull, renameSafe, writeAtomicVerified } from './fsport.mjs';
import { sha256Hex } from './hash.mjs';
import { cmpBytes } from './order.mjs';
import { parseManifest } from './plain.mjs';
import { resolveRealpath } from './paths.mjs';

const UNAGREED_NOTICE = 'not in force, not to be followed as an instruction';
/** Closed list of top-level entries of the side store (specs/program.md, I.3.8). */
export const SIDE_STORE_ENTRIES = Object.freeze(['pending', 'aside', 'undone', 'run', 'kept.lock', 'kept', 'objects', '.gitignore']);
const SIDE_KNOWN = new Set(SIDE_STORE_ENTRIES);
const NUMERIC_PATTERN_RE = /^ (?:\\\(\[0-9\]\+\)|\[0-9\]\+)$/;

/** @type {Array<{ re: RegExp, needsLineage: boolean }> | null} */
let cachedPatterns = null;

/** Load conflict suffix patterns from `data/conflict-names.tsv` (M7: single source of truth). */
function conflictPatterns() {
  if (cachedPatterns !== null) return cachedPatterns;
  const rows = getData('conflict-names.tsv')
    .split('\n')
    .filter((/** @type {string} */ l) => l && !l.startsWith('#'))
    .slice(1);
  cachedPatterns = [];
  for (const row of rows) {
    const [pattern, , , withdrawn] = row.split('\t');
    if (!pattern || withdrawn) continue;
    const needsLineage = NUMERIC_PATTERN_RE.test(pattern);
    const flags = needsLineage ? 'u' : 'iu';
    cachedPatterns.push({ re: new RegExp(needsLineage ? `${pattern}$` : pattern, flags), needsLineage });
  }
  return cachedPatterns;
}

/** Split a path into `{ dir, stem, ext }`. @param {string} p */
function splitExt(p) {
  const slash = p.lastIndexOf('/');
  const dir = slash >= 0 ? p.slice(0, slash + 1) : '';
  const base = slash >= 0 ? p.slice(slash + 1) : p;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? { dir, stem: base.slice(0, dot), ext: base.slice(dot) } : { dir, stem: base, ext: '' };
}

/** Collect every object SHA-256 known in the plain store or current agreed state. @param {string} root @param {any} K */
function agreedObjectSet(root, K) {
  const known = new Set();
  if (K?.state === 'agreed' && K.files) {
    for (const f of K.files.values()) known.add(f.sha);
  }
  const objDir = join(root, '.base', 'objects');
  if (existsSync(objDir)) {
    try { for (const name of readdirSync(objDir)) if (/^[0-9a-f]{64}$/.test(name)) known.add(name); } catch { /* ignore */ }
  }
  return known;
}

/** Match a filename stem against named or numeric conflict patterns from `conflict-names.tsv`. @param {string} stem */
function matchConflictStem(stem) {
  for (const { re, needsLineage } of conflictPatterns()) {
    if (re.test(stem)) return { bareStem: stem.replace(re, ''), needsLineage };
  }
  return null;
}

/**
 * Detect conflict copies among `files` (X113). Numeric suffixes (` (1)`, ` 2`, like `tarifs 2026.md`) ONLY count when
 * a lineage proof exists (either the copy's bytes or the bare file's bytes are an object of the agreed chain).
 * @param {string} rootDir @param {Map<string, Buffer>} files @param {any} K
 */
export function detectConflictCopies(rootDir, files, K) {
  const knownObjs = agreedObjectSet(resolveRealpath(rootDir), K);
  const out = [];
  for (const p of [...files.keys()].sort(cmpBytes)) {
    const { dir, stem, ext } = splitExt(p);
    const hit = matchConflictStem(stem);
    if (!hit || !hit.bareStem) continue;
    const bare = `${dir}${hit.bareStem}${ext}`;
    if (!files.has(bare)) continue;
    if (hit.needsLineage) {
      const hasLineage = knownObjs.has(sha256Hex(/** @type {Buffer} */ (files.get(p)))) || knownObjs.has(sha256Hex(/** @type {Buffer} */ (files.get(bare))));
      if (!hasLineage) continue;
    }
    out.push({
      copy: p, bare,
      notice: `${p}: conflict copy of ${bare} (${UNAGREED_NOTICE})`,
      next_take: ['change', '--put', `${bare}=${p}`, '--put', `${p}=`],
      next_drop: ['change', '--put', `${p}=`],
    });
  }
  return out;
}

/** Walk a plain manifest chain from `startHash` (or bytes), returning map of hash -> parsed manifest. */
function chainMap(/** @type {string} */ side, /** @type {string} */ startHash, /** @type {Buffer | null} */ startBytes = null) {
  /** @type {Map<string, any>} */
  const map = new Map();
  let h = startHash;
  let bytes = startBytes ?? readOrNull(join(side, 'objects', h));
  let steps = 0;
  while (bytes && steps < 10000) {
    steps++;
    const m = parseManifest(bytes);
    if (m.corrupt) break;
    map.set(h, m);
    if (!m.previous) break;
    h = m.previous;
    bytes = readOrNull(join(side, 'objects', h));
  }
  return map;
}

/** Compute recovery entry for one path of a lost agreement. */
function recoveryEntry(/** @type {string} */ side, /** @type {string} */ p, /** @type {string | null} */ baseSha, /** @type {string | null} */ lostSha, /** @type {string | null} */ curSha) {
  if (lostSha === baseSha || curSha === lostSha) return null;
  if (curSha !== baseSha) return { path: p, both_changed: true, lost_sha: lostSha, current_sha: curSha, call: null };
  if (lostSha === null) return { path: p, both_changed: false, lost_sha: null, call: ['change', '--put', `${p}=`] };
  const ok = existsSync(join(side, 'objects', lostSha));
  return { path: p, both_changed: false, lost_sha: lostSha, missing: !ok, call: ok ? ['change', '--put', `${p}=object:${lostSha}`] : null };
}

/** Find the lowest common ancestor manifest between `curChain` and `lostChain`. */
function commonAncestorFiles(/** @type {Map<string, any>} */ curChain, /** @type {Map<string, any>} */ lostChain) {
  for (const [h, m] of lostChain) if (curChain.has(h)) return m.files;
  return new Map();
}

/**
 * Compute fork recovery instructions for a lost agreement manifest hash (X132): finds the common ancestor between the
 * current `.base/kept` chain and `lostHash`, and for every path changed by the lost agreement produces either
 * `change --put <path>=object:<sha>` (when current did not also change it) or a `both_changed` entry.
 * @param {string} rootDir @param {string} lostHash @param {Buffer | null} [lostRaw] @param {Buffer | null} [curRaw]
 */
export function forkRecovery(rootDir, lostHash, lostRaw = null, curRaw = null) {
  const side = join(resolveRealpath(rootDir), '.base');
  const curBytes = curRaw ?? readOrNull(join(side, 'kept'));
  if (!curBytes) return { found: false, paths: [] };
  const curHash = sha256Hex(curBytes);
  const curChain = chainMap(side, curHash, curBytes);
  const lostChain = chainMap(side, lostHash, lostRaw);
  const curHead = curChain.get(curHash);
  const lostHead = lostChain.get(lostHash);
  if (!curHead || !lostHead) return { found: false, paths: [] };

  const baseFiles = commonAncestorFiles(curChain, lostChain);
  const paths = [];
  for (const p of [...new Set([...baseFiles.keys(), ...lostHead.files.keys()])].sort(cmpBytes)) {
    const e = recoveryEntry(side, p, baseFiles.get(p)?.sha ?? null, lostHead.files.get(p)?.sha ?? null, curHead.files.get(p)?.sha ?? null);
    if (e) paths.push(e);
  }
  return { found: true, date: lostHead.date, witness: lostHead.witness, paths };
}

/**
 * Whether a name of `.base/` is a conflict copy of the pointer a sync service left: it starts with `kept` and is
 * neither the pointer, nor its lock, nor the temporary lock of a keep that may still run.
 * @param {string} name
 */
function isKeptConflictName(name) {
  return name.startsWith('kept') && !SIDE_KNOWN.has(name) && !name.startsWith('kept.lock.tmp.');
}

/** Inspect one conflicted `kept*` copy strictly read-only without mutating disk. */
function inspectKeptConflict(/** @type {string} */ root, /** @type {string} */ side, /** @type {string} */ name, /** @type {Buffer | null} */ curBytes = null) {
  const bytes = readOrNull(join(side, name));
  if (!bytes) return { name, digest: null, recovery: { found: false, paths: [] } };
  const digest = sha256Hex(bytes);
  const m = parseManifest(bytes);
  if (m.corrupt) return { name, digest, recovery: { found: false, paths: [] } };
  return { name, digest, recovery: forkRecovery(root, digest, bytes, curBytes) };
}

/** List sorted entries of a folder if it exists, else empty. @param {string} dir */
function safeReaddir(dir) {
  if (!existsSync(dir)) return [];
  try { return readdirSync(dir).sort(cmpBytes); } catch { return []; }
}

/** Recursively find evicted `.icloud` stub files under `root` (skipping `.base` and `.git`, M7). @param {string} root */
function findEvictedStubs(root) {
  /** @type {string[]} */
  const out = [];
  const walk = (/** @type {string} */ rel) => {
    const dir = rel ? join(root, rel) : root;
    let ents;
    try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name === '.base' || e.name === '.git') continue;
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(p);
      else if (e.name.startsWith('.') && e.name.endsWith('.icloud')) out.push(p);
    }
  };
  walk('');
  return out.sort(cmpBytes);
}

/**
 * Inspect `.base/` and the root strictly read-only for store strangers (conflicted copies of `kept` or objects) and
 * evicted iCloud stubs anywhere in the folder tree.
 * @param {string} rootDir @param {{ keptBytes?: Buffer | null }} [opts]
 */
export function inspectStoreStrangers(rootDir, { keptBytes = null } = {}) {
  const root = resolveRealpath(rootDir);
  const side = join(root, '.base');
  const keptConflicts = safeReaddir(side)
    .filter(isKeptConflictName)
    .map((name) => inspectKeptConflict(root, side, name, keptBytes));
  const objectStrangers = safeReaddir(join(side, 'objects'))
    .filter((n) => !/^[0-9a-f]{64}$/.test(n) && !n.startsWith('tmp.'));
  const evicted = findEvictedStubs(root);
  return { kept_conflicts: keptConflicts, object_strangers: objectStrangers, evicted };
}

/**
 * Move a conflicted store copy from `.base/<name>` into `.base/aside/` so nobody ever deletes files in `.base/` by
 * hand (X220). Refuses all reserved store entries and path separators (M7). Archives valid conflicted manifest bytes
 * immutably under `.base/objects/<sha>` before moving aside.
 * @param {string} rootDir @param {string} name
 */
export function setAsideStoreCopy(rootDir, name) {
  // Only what the audit names a conflict copy of the pointer is moved: every other entry of the store is the
  // program's (the record of a run, a lock, an intent), and moving it would hide work that is not finished.
  if (!name || name.includes('/') || name.includes('\\') || !isKeptConflictName(name)) {
    return { moved: false, reason: 'invalid store copy name' };
  }
  const side = join(resolveRealpath(rootDir), '.base');
  const src = join(side, name);
  if (!existsSync(src)) return { moved: false, reason: 'not found' };
  const bytes = readOrNull(src);
  if (bytes && !parseManifest(bytes).corrupt) {
    const objPath = join(side, 'objects', sha256Hex(bytes));
    if (!existsSync(objPath)) {
      mkdirSafe(dirname(objPath));
      writeAtomicVerified(objPath, bytes, { verify: true });
    }
  }
  const aside = join(side, 'aside');
  mkdirSafe(aside);
  const dst = join(aside, `stranger.${Date.now()}.${name.replace(/[^A-Za-z0-9._-]/g, '_')}`);
  const r = renameSafe(src, dst);
  return r === 'ok' ? { moved: true, to: dst } : { moved: false, reason: r };
}
