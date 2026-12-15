// Agreement history, bounded replay lookup (X114), `change --back` listing (X115), `kept:<witness>` resolution
// (X116), and provenance-labeled `who` entries (X303). No author identity is ever stored in a plain manifest (X118).

import { join } from 'node:path';
import { openAgreed, witnessDigests } from './agreed.mjs';
import { RefusalError } from './envelope.mjs';
import { readOrNull } from './fsport.mjs';
import { readGitRevTree } from './git.mjs';
import { historyStates } from './gitbind.mjs';
import { agreedSet, factsOfTree } from './inforce.mjs';
import { createMessageCatalog, fillMessage } from './messages.mjs';
import { cmpBytes } from './order.mjs';
import { parseManifest } from './plain.mjs';
import { resolveRealpath } from './paths.mjs';
import { computePagesFromFacts } from './views.mjs';
import { proposalWitness, witnessMatches } from './witness.mjs';
import { parseStrictJson } from './safe-json.mjs';

const REPLAY_SEARCH_LIMIT = 200;

/** Count added, changed, and removed paths between two file maps `{ sha }`. @param {Map<string, any>} prev @param {Map<string, any>} curr */
function diffCounts(prev, curr) {
  let added = 0;
  let changed = 0;
  let removed = 0;
  for (const [p, f] of curr) {
    if (!prev.has(p)) added++;
    else if (prev.get(p).sha !== f.sha) changed++;
  }
  for (const p of prev.keys()) if (!curr.has(p)) removed++;
  return { added, changed, removed };
}

/** Compute a localized subject and message ID from diff counts using the message catalog (X115, M9). */
function subjectOf(/** @type {{ added: number, changed: number, removed: number }} */ c, /** @type {any} */ catalog) {
  const cat = catalog ?? createMessageCatalog('en');
  const parts = [];
  if (c.added) parts.push(`+${c.added}`);
  if (c.changed) parts.push(`~${c.changed}`);
  if (c.removed) parts.push(`-${c.removed}`);
  const total = c.added + c.changed + c.removed;
  if (total === 0) return { subject: cat.get('agreement-subject-none'), subject_id: 'agreement-subject-none' };
  const id = total === 1 ? 'agreement-subject-one' : 'agreement-subject-many';
  return { subject: fillMessage(cat.get(id), { n: total, parts: parts.join(', ') }), subject_id: id };
}

/** Read verified signed approvals from an attest-relay JSONL log, indexed by witness. @param {string | null} relayLog */
function readRelayApprovals(relayLog) {
  /** @type {Map<string, Array<{ kind: string, label: string, value: string, method: string }>>} */
  const map = new Map();
  if (!relayLog) return map;
  const raw = readOrNull(relayLog);
  if (!raw) return map;
  for (const line of raw.toString('utf8').split('\n').filter(Boolean)) {
    try {
      const rec = parseStrictJson(line);
      if (!rec || typeof rec.witness !== 'string' || rec.verified !== true) continue;
      const list = map.get(rec.witness) ?? [];
      list.push({
        kind: 'signed-approval',
        label: 'signed approval (verified):',
        value: String(rec.subject ?? ''),
        method: String(rec.method ?? 'signature'),
      });
      map.set(rec.witness, list);
    } catch { /* malformed line ignored */ }
  }
  return map;
}

/**
 * Label the provenance of a git commit's identity (X303): verified signature takes precedence over `git says:`.
 * @param {{ author?: string | null, sigStatus?: string | null, signer?: string | null }} info
 */
export function parseGitWho({ author = null, sigStatus = null, signer = null }) {
  const out = [];
  if (sigStatus === 'G' && signer) {
    out.push({ kind: 'signed-commit', label: 'signed commit (verified):', value: signer });
  } else if (author) {
    out.push({ kind: 'git-says', label: 'git says:', value: author });
  }
  return out;
}

/** Read commit metadata (date, author, signature status, signer) scoped to `repo.sub` in one git call (B6). */
function readGitMeta(/** @type {any} */ repo, /** @type {number} */ limit, /** @type {string} */ startRef = 'HEAD') {
  const args = [
    'log', '--first-parent', `--max-count=${limit}`, '--no-color', '-z', '--format=%H%x00%cI%x00%an <%ae>%x00%G?%x00%GS',
    ...(repo.sub ? ['--full-history', '--sparse'] : []),
    '--end-of-options', startRef,
    ...(repo.sub ? ['--', `:(literal)${repo.sub}`] : []),
  ];
  const r = repo.session.sync(args, { encoding: 'utf8' });
  /** @type {Map<string, { date: string, author: string, sigStatus: string, signer: string }>} */
  const map = new Map();
  if (r.error || r.status !== 0) return map;
  const cells = r.stdout.split('\0');
  for (let i = 0; i + 4 < cells.length; i += 5) {
    const id = cells[i].replace(/^\n+/, '');
    if (!id) continue;
    map.set(id, { date: cells[i + 1], author: cells[i + 2], sigStatus: cells[i + 3], signer: cells[i + 4] });
  }
  return map;
}

/**
 * Walk plain manifest chain up to `limit`, keeping chain order (newest first) and flagging a broken link.
 * @param {string} root @param {number} limit
 */
function walkPlainChain(root, limit) {
  const side = join(root, '.base');
  const entries = [];
  let bytes = readOrNull(join(side, 'kept'));
  let missingDigest = /** @type {string | null} */ (null);
  let truncated = false;
  let count = 0;
  while (bytes !== null) {
    if (count >= limit) { truncated = true; break; }
    count++;
    const m = parseManifest(bytes);
    if (m.corrupt) break;
    entries.push({ witness: m.witness, date: m.date, files: m.files, previous: m.previous, tool: m.tool ?? null });
    if (!m.previous) break;
    const nextBytes = readOrNull(join(side, 'objects', m.previous));
    if (nextBytes === null) { missingDigest = m.previous; break; }
    bytes = nextBytes;
  }
  return { entries, missingDigest, truncated, side };
}

/**
 * Bounded search for `witness` in the folder's agreement history (X114, step 3 of `keep`).
 * @param {string} rootDir @param {string} witness @param {{ limit?: number, K?: any }} [opts]
 */
export function findKeptEarlier(rootDir, witness, { limit = REPLAY_SEARCH_LIMIT, K: givenK = null } = {}) {
  const root = resolveRealpath(rootDir);
  /** @type {any} */
  const K = givenK ?? openAgreed(root);
  if (K.state !== 'agreed') return { found: false, searched: 0, truncated: false, date: null, agreements_since: 0 };
  if (K.binding === 'plain') {
    const { entries, truncated } = walkPlainChain(root, limit);
    const idx = entries.findIndex((e) => e.witness === witness);
    if (idx >= 0) return { found: true, date: entries[idx].date, agreements_since: idx, searched: entries.length, truncated };
    return { found: false, searched: entries.length, truncated, date: null, agreements_since: 0 };
  }
  if (K.binding === 'git') {
    const states = historyStates(K.repo, K, limit + 1) ?? [];
    const truncated = states.length > limit;
    const bounded = truncated ? states.slice(0, limit) : states;
    const idx = bounded.findIndex((s) => s.witness === witness);
    if (idx >= 0) {
      const meta = readGitMeta(K.repo, 1, bounded[idx].id).get(bounded[idx].id);
      return { found: true, date: meta?.date ?? K.committed ?? null, agreements_since: idx, searched: bounded.length, truncated };
    }
    return { found: false, searched: bounded.length, truncated, date: null, agreements_since: 0 };
  }
  return { found: false, searched: 0, truncated: false, date: null, agreements_since: 0 };
}

/** Build agreement list for a plain-binding folder. */
function listPlainAgreements(/** @type {string} */ root, /** @type {number} */ limit, /** @type {Map<string, any[]>} */ approvals, /** @type {any} */ catalog) {
  const { entries, missingDigest } = walkPlainChain(root, limit);
  /** @type {any[]} */
  const agreements = entries.map((e, i) => {
    const counts = diffCounts(entries[i + 1]?.files ?? new Map(), e.files);
    return {
      kind: 'agreement', date: e.date, ...subjectOf(counts, catalog), ...counts,
      witness: e.witness, call: ['change', '--back', e.witness], who: approvals.get(e.witness) ?? [],
    };
  });
  if (missingDigest) agreements.push({ kind: 'missing-manifest', digest: missingDigest });
  return {
    binding: 'plain', last_agreed: entries[0]?.date ?? null,
    clock_note: (catalog ?? createMessageCatalog('en')).get('agreement-clock-note'),
    agreements,
  };
}

/** Build agreement list for a git-binding folder. */
function listGitAgreements(/** @type {any} */ K, /** @type {number} */ limit, /** @type {Map<string, any[]>} */ approvals, /** @type {any} */ catalog) {
  const states = historyStates(K.repo, K, limit) ?? [];
  const meta = readGitMeta(K.repo, limit);
  const agreements = states.map((s, i) => {
    const counts = diffCounts(states[i + 1]?.files ?? new Map(), s.files);
    const m = meta.get(s.id) ?? { date: null, author: null, sigStatus: null, signer: null };
    const who = [...parseGitWho(m), ...(s.witness ? (approvals.get(s.witness) ?? []) : [])];
    return {
      kind: 'agreement', date: m.date, ...subjectOf(counts, catalog), ...counts,
      commit: s.id, witness: s.witness, call: s.witness ? ['change', '--back', s.witness] : null, who,
    };
  });
  return {
    binding: 'git', last_agreed: agreements[0]?.date ?? K.committed ?? null,
    clock_note: null, agreements,
  };
}

/**
 * The agreement that carries `witness` among those made after the agreed state `base` (the id a call read, or `none`),
 * as `{ date, agreements_since }`, or null: what tells a keep that lost its compare and swap to the same keep made by
 * another call from an older agreement that happens to carry its witness.
 * @param {string} rootDir @param {string} witness @param {string} base
 */
export function keptSince(rootDir, witness, base) {
  const root = resolveRealpath(rootDir);
  /** @type {any} */
  const K = openAgreed(root);
  if (K.state !== 'agreed') return null;
  if (K.binding === 'plain') {
    const { entries } = walkPlainChain(root, REPLAY_SEARCH_LIMIT);
    let id = K.id;
    for (const [i, e] of entries.entries()) {
      if (id === base) return null;
      if (e.witness === witness) return { date: e.date, agreements_since: i };
      id = e.previous;
    }
    return null;
  }
  const states = historyStates(K.repo, K, REPLAY_SEARCH_LIMIT) ?? [];
  for (const [i, s] of states.entries()) {
    if (s.id === base) return null;
    if (s.witness === witness) return { date: readGitMeta(K.repo, 1, s.id).get(s.id)?.date ?? K.committed ?? null, agreements_since: i };
  }
  return null;
}

/**
 * List kept agreements of a folder under either binding.
 * @param {string} rootDir @param {{ limit?: number, relayLog?: string | null, catalog?: any, agreed?: any }} [opts]
 */
export function listAgreements(rootDir, { limit = REPLAY_SEARCH_LIMIT, relayLog = null, catalog = null, agreed = null } = {}) {
  const root = resolveRealpath(rootDir);
  /** @type {any} */
  const K = agreed ?? openAgreed(root);
  const approvals = readRelayApprovals(relayLog);
  if (K.state !== 'agreed') {
    return { binding: K.binding, last_agreed: null, clock_note: null, agreements: [] };
  }
  return K.binding === 'plain' ? listPlainAgreements(root, limit, approvals, catalog) : listGitAgreements(K, limit, approvals, catalog);
}

/**
 * Resolve `kept:<witness>` to a state tree `{ files, other, dots }` (X116): the state that `keep <witness>` PRODUCED.
 * Under git, verifies the commit's `Base-Kept:` trailer against the witness recomputed from parent + commit tree.
 * @param {string} rootDir @param {string} witness @param {string} refArg
 */
export function readKeptStateTree(rootDir, witness, refArg) {
  const root = resolveRealpath(rootDir);
  /** @type {any} */
  const K = openAgreed(root);
  if (K.state !== 'agreed') throw new RefusalError('R05', 'no such target', witness);
  if (K.binding === 'plain') return readPlainKeptTree(root, witness);
  return readGitKeptTree(root, K, witness, refArg);
}

/** Read a plain-binding `kept:<witness>` state tree from `.base/objects/`. @param {string} root @param {string} witness */
function readPlainKeptTree(root, witness) {
  const { entries } = walkPlainChain(root, 100000);
  const found = entries.find((e) => e.witness === witness);
  if (!found) throw new RefusalError('R05', 'no such target', witness);
  const side = join(root, '.base');
  const files = new Map();
  for (const [p, info] of found.files) {
    const b = readOrNull(join(side, 'objects', info.sha));
    if (b === null) throw new RefusalError('R04', 'not read', p);
    files.set(p, b);
  }
  return { files, other: [], dots: [] };
}

/** Read and trailer-verify a git-binding `kept:<witness>` state tree. @param {string} root @param {any} K @param {string} witness @param {string} refArg */
function readGitKeptTree(root, K, witness, refArg) {
  const states = historyStates(K.repo, K);
  if (!states) throw new RefusalError('R04', 'not read', refArg);
  const matches = states.map((s, i) => (s.witness === witness ? i : -1)).filter((i) => i >= 0);
  if (matches.length === 0) throw new RefusalError('R05', 'no such target', witness);
  if (matches.length > 1) throw new RefusalError('R05', 'ambiguous', witness);
  const wrote = states[matches[0]];
  const parent = states[matches[0] + 1] ?? null;
  const wroteTree = readGitRevTree(root, wrote.id, refArg);
  const digests = witnessDigests(K);
  /** @type {Array<[string, string]>} */
  let agreedEntries = [];
  if (parent) {
    const parentAgreed = [...agreedSet(factsOfTree(readGitRevTree(root, parent.id, refArg)))].filter((p) => parent.files.has(p)).sort(cmpBytes);
    const parentDigests = digests.agreed(parentAgreed, parent.files);
    agreedEntries = parentAgreed.map((p) => [p, /** @type {string} */ (parentDigests.get(p))]);
  }
  const wroteFacts = factsOfTree(wroteTree);
  const parentFiles = parent ? parent.files : new Map();
  const changed = [...new Set([...parentFiles.keys(), ...wrote.files.keys()])].filter((p) => parentFiles.get(p)?.sha !== wrote.files.get(p)?.sha);
  const listed = [...new Set([...agreedSet(wroteFacts), ...changed, ...computePagesFromFacts(wroteFacts).keys()])].sort(cmpBytes);
  const wroteDigests = digests.agreed(listed.filter((p) => wrote.files.has(p)), wrote.files);
  /** @type {Array<[string, string]>} */
  const proposedEntries = listed.map((p) => [p, wrote.files.has(p) ? /** @type {string} */ (wroteDigests.get(p)) : 'absent']);
  if (!witnessMatches(witness, proposalWitness(agreedEntries, proposedEntries))) {
    throw new RefusalError('R05', 'changed since shown', `copied trailer ${witness}`);
  }
  return wroteTree;
}
