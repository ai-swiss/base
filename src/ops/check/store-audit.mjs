// Store audit for `check`, newer-tool-edition remark, and store strangers/evicted stubs.
// Checks missing objects, broken manifest chain, leftovers (kept.lock, kept.lock.tmp.*, orphaned pending intents,
// aside/*, tmp.*, undone/purge.lock), and object count under both bindings without extra git calls.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { olderThan } from '../../core/agreed.mjs';
import { readOrNull } from '../../core/fsport.mjs';
import { sha256Hex } from '../../core/hash.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { parseManifest } from '../../core/plain.mjs';
import { inspectStoreStrangers } from '../../core/sync-store.mjs';
import { PROGRAM_VERSION } from '../../core/version.mjs';
import { readsRootDisk } from '../state-head.mjs';

/** List entries of a directory sorted in UTF-8 byte order, or empty array. @param {string} dir */
function listDir(dir) {
  try { return readdirSync(dir).sort(cmpBytes); } catch { return []; }
}

/** Walk `previous` links to detect a broken plain manifest chain. @param {string} objDir @param {string | null} start */
function findBrokenChain(objDir, start) {
  const broken = [];
  let prev = start;
  let steps = 0;
  while (prev && steps < 100000) {
    steps++;
    const b = readOrNull(join(objDir, prev));
    if (!b) { broken.push(prev); break; }
    const pm = parseManifest(b);
    if (pm.corrupt) { broken.push(prev); break; }
    prev = pm.previous;
  }
  return broken;
}

/** Audit `.base/objects/` and `.base/kept` for a plain-binding store. @param {string} side */
function auditPlainStore(side) {
  const objDir = join(side, 'objects');
  const leftovers = [];
  /** @type {string[]} */
  const missingObjects = [];
  /** @type {Array<[string, string | null, string | null, string]>} */
  const remarks = [];
  let objectsCount = 0;

  for (const n of listDir(objDir)) {
    if (n.startsWith('tmp.')) leftovers.push({ path: `.base/objects/${n}`, kind: 'tmp', repair: 'base change', note: 'temporary file of a write; a writing call removes it once no call can still be writing it' });
    else objectsCount++;
  }
  const keptBytes = readOrNull(join(side, 'kept'));
  const headM = keptBytes ? parseManifest(keptBytes) : null;
  if (!headM || headM.corrupt) return { objectsCount, missingObjects, brokenChain: [], leftovers, remarks, witness: null, keptBytes };

  if (headM.tool && olderThan(PROGRAM_VERSION, headM.tool)) {
    remarks.push(['kept by newer tool', '.base/kept', headM.tool, `Agreed state was kept by BASE ${headM.tool} (this program is ${PROGRAM_VERSION}).`]);
  }
  // An object whose bytes are not those it is named by (truncated, emptied by a sync service) gives nothing back:
  // it is missing, as an absent one is.
  for (const [p, f] of headM.files) {
    const bytes = readOrNull(join(objDir, f.sha));
    if (bytes === null || sha256Hex(bytes) !== f.sha) {
      missingObjects.push(f.sha);
      remarks.push(['store missing object', p, f.sha, `Agreed object ${f.sha} for ${p} is missing from .base/objects/.`]);
    }
  }
  return { objectsCount, missingObjects, brokenChain: findBrokenChain(objDir, headM.previous), leftovers, remarks, witness: headM.witness, keptBytes };
}

/** Audit lock, temp lock, pending, aside, and purge.lock leftovers in either binding without opening git. */
function auditSideLeftovers(/** @type {string} */ side, /** @type {boolean} */ plain, /** @type {string | null} */ witness) {
  const out = [];
  const base = plain ? '.base' : side;
  for (const n of listDir(side)) {
    if (n === 'kept.lock') out.push({ path: `${base}/kept.lock`, kind: 'lock', repair: null, note: 'lock stands; inspect holder before releasing' });
    else if (n.startsWith('kept.lock.tmp.')) out.push({ path: `${base}/${n}`, kind: 'tmp', repair: 'base change', note: 'temporary lock file of a keep; a writing call removes it once no call can still be writing it' });
  }
  const activePrefix = witness ? `${String(witness).replace(/[^A-Za-z0-9]/g, '-')}.` : null;
  for (const f of listDir(join(side, 'pending'))) {
    if (f.endsWith('.tmp') || !activePrefix || !f.startsWith(activePrefix)) {
      out.push({ path: `${base}/pending/${f}`, kind: 'pending', repair: 'base change', note: 'orphaned intent cleaned by the next writing call' });
    }
  }
  for (const f of listDir(join(side, 'aside'))) {
    if (!f.startsWith('stranger.')) {
      out.push({ path: `${base}/aside/${f}`, kind: 'aside', repair: 'base change', note: 'interrupted placing file resolved by the next writing call' });
    }
  }
  if (existsSync(join(side, 'undone', 'purge.lock'))) {
    out.push({ path: `${base}/undone/purge.lock`, kind: 'lock', repair: null, note: 'purge lock stands from an interrupted undo --drop' });
  }
  return out;
}

/**
 * Audit the side store of a disk root for `check`. Plain binding reads `.base/` directly without git calls; under git,
 * reuses the already-opened `K` handle so no extra git calls are made.
 * @param {any} stateObj @param {any} [K]
 */
export function auditStore(stateObj, K = null) {
  if (!readsRootDisk(stateObj)) return { audit: null, remarks: [] };
  if (K?.binding === 'git' && K.repo?.side) {
    const leftovers = auditSideLeftovers(K.repo.side, false, K.witness ?? null);
    return {
      audit: { binding: 'git', objects_count: 0, missing_objects: [], broken_chain: [], leftovers, kept_conflicts: [], object_strangers: [], evicted: [] },
      remarks: [],
    };
  }
  const plainSide = join(stateObj.rootDir, '.base');
  if (!existsSync(plainSide)) return { audit: null, remarks: [] };
  const p = auditPlainStore(plainSide);
  const leftovers = [...p.leftovers, ...auditSideLeftovers(plainSide, true, p.witness)];
  const strangers = inspectStoreStrangers(stateObj.rootDir, { keptBytes: p.keptBytes });
  return {
    audit: {
      binding: 'plain',
      objects_count: p.objectsCount,
      missing_objects: [...new Set(p.missingObjects)].sort(cmpBytes),
      broken_chain: p.brokenChain,
      leftovers,
      kept_conflicts: strangers.kept_conflicts.map((c) => ({ name: c.name, digest: c.digest, repair: `base keep --set-aside ${c.name}` })),
      object_strangers: strangers.object_strangers,
      evicted: strangers.evicted,
    },
    remarks: p.remarks,
  };
}
