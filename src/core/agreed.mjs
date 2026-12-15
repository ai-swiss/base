// The agreed state K behind its interface of two questions (CONCEPTION 4.1.2): which paths differ from it, and the
// bytes of a path it holds. Three bindings answer them:
//
// - git, when the root lies in a git work tree: K is the tree of HEAD under the root's path (src/core/gitbind.mjs);
// - plain, otherwise: K is the manifest `.base/kept` with its objects (src/core/plain.mjs); git is not required;
// - declared, under `--pin sha256:<digest>`: K is the disk, by the operator's word, and nothing is kept.
//
// Where the root lies under an entry `.git` the binding is git and never plain: no git, or one older than the read
// minimum of data/platforms.tsv, or than REFTABLE_MINIMUM in a repository that stores its refs as reftable, makes the
// agreed state unreadable with that cause.
//
// The writing calls (keep, the finish, undo) run the steps of src/core/consent.mjs on the disk port. Every writing
// call first finishes an interrupted keep, with no yes, and says so in one line (`finishedLine`).

import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { NOT_REGULAR, initFinish, initKeep, initPurge, initReturn, initTests, initUndo, makeSteps, purgeSteps, runSteps, witnessTag } from './consent.mjs';
import { getData } from './data.mjs';
import { RefusalError, refusalWithHint } from './envelope.mjs';
import { DiskPort, readNoFollow, rmdirSafe, unlinkSafe, unsafeEntries } from './fsport.mjs';
import { HOOKS_UNREAD, gitSession } from './git.mjs';
import { commitPlan, firstCommits, firstCommitsSeen, gitStore, hooksNotRun, ignoredPath, openRepository, placeNotAgreeReason, readHead, repositoryLines, stagedPath } from './gitbind.mjs';
import { busyRefusal, releaseLock, takeLock, waitWhileStands } from './lock.mjs';
import { findMetByChain, hasMet, metLineOf, recordMet } from './met.mjs';
import { resolveRealpath } from './paths.mjs';
import { UNREADABLE, parseManifest, plainStore } from './plain.mjs';
import { forkRecovery, inspectStoreStrangers } from './sync-store.mjs';
import { undoneEntries } from './undone.mjs';
import { sha256Hex } from './hash.mjs';
import { cmpBytes } from './order.mjs';

/** What `bytes` answers for a path K holds whose bytes cannot be had: the path alone is out (4.1.2, case 3). */
export const MISSING = 'agreed bytes missing';

// ---------------------------------------------------------------------------------------------------------------
// data/platforms.tsv: the platforms, the two minimums of git and the versions of git the matrix played.

/** The rows of data/platforms.tsv, by kind and name. */
export function platforms() {
  const [head, ...rows] = getData('platforms.tsv').split('\n').filter(Boolean);
  const cols = head.split('\t');
  return rows.map((/** @type {string} */ r) => Object.fromEntries(r.split('\t').map((/** @type {string} */ v, /** @type {number} */ i) => [cols[i], v])));
}
/** The value of the row `git <name>`. @param {'read-minimum' | 'write-minimum' | 'tested'} name */
function gitRow(name) {
  const row = platforms().find((r) => r.kind === 'git' && r.name === name);
  if (!row) throw new Error(`data/platforms.tsv has no row git ${name}`);
  return row.value;
}
const gitMinimum = (/** @type {'read-minimum' | 'write-minimum'} */ name) => gitRow(name);

/**
 * What is wrong with the cells of the last measure of a row of data/platforms.tsv, or null. A row `measured` names the
 * date of its measure and the digest of the program it ran (`measured-on`); any other row names neither.
 * @param {Record<string, string>} row
 * @returns {string | null}
 */
export function platformMeasureFault(row) {
  const { status, date } = row;
  const on = row['measured-on'];
  if (status !== 'measured') return date === '' && on === '' ? null : `"${status}" with a date or a measured-on`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '"measured" with no date of its measure (YYYY-MM-DD)';
  if (!/^sha256:[0-9a-f]{64}$/.test(on)) return '"measured" with no digest of the program it ran (measured-on)';
  return null;
}

/**
 * The state a row of data/platforms.tsv shows for the program of the digest given (program C.8): `measured` only where
 * the measure ran that program, else `not measured on this build`, with the date and the digest of the last measure.
 * @param {Record<string, string>} row @param {string} digest
 */
export function platformState(row, digest) {
  if (row.status !== 'measured' || row['measured-on'] === digest) return row.status;
  return `not measured on this build (last measured ${row.date} on ${row['measured-on']})`;
}
const versionParts = (v) => (/^(\d+)\.(\d+)(?:\.(\d+))?/.exec(v) || []).slice(1, 4).map((x) => Number(x || 0));
/** Whether version a is older than b. */
export function olderThan(a, b) {
  const [x, y] = [versionParts(a), versionParts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
}
/**
 * Whether a version of git is newer than every version the matrix played (the row `git tested`): the binding then
 * names it in the remark `git-newer-than-tested`, since a newer git may run a program the binding does not disable.
 * @param {string} version
 */
export function newerThanTested(version) {
  const newest = gitRow('tested').split(' ').filter(Boolean).reduce((a, b) => (olderThan(a, b) ? b : a));
  return olderThan(newest, version);
}
/** The version of the git the program would start, or null where none is found. */
export function gitVersion(dir) {
  // Read at each opening, never kept: a shim such as /usr/bin/git of macOS keeps its own file when the git it starts changes.
  const r = gitSession(dir).sync(['version'], { encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  const m = /git version (\d+\.\d+(?:\.\d+)?)/.exec(r.stdout);
  return m ? m[1] : null;
}

// ---------------------------------------------------------------------------------------------------------------
// The binding of a root.

/** The entry `.git` nearest above a folder (in it, or in a folder above it), or null. @param {string} dir */
function gitEntryAbove(dir) {
  for (let d = dir; ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return join(d, '.git');
    if (dirname(d) === d) return null;
  }
}

/** Whether a folder lies under an entry `.git` (it, or a folder above it, holds one). @param {string} dir */
export const underGitEntry = (dir) => gitEntryAbove(dir) !== null;

/** The first version of git that reads a repository whose refs are stored as reftable (`extensions.refStorage`). */
export const REFTABLE_MINIMUM = '2.45.0';

/**
 * The file of configuration of the repository of an entry `.git`: in the git directory, or in the common directory a
 * linked work tree names. Null where the entry is a file that names no git directory.
 * @param {string} entry
 */
function configOfEntry(entry) {
  let gitDir = entry;
  if (!statSync(entry).isDirectory()) {
    const text = readNoFollow(entry);
    const m = Buffer.isBuffer(text) ? /^gitdir: (.+?)\r?\n?$/.exec(text.toString('utf8')) : null;
    if (m === null) return null;
    gitDir = resolve(dirname(entry), m[1]);
  }
  const common = readNoFollow(join(gitDir, 'commondir'));
  if (Buffer.isBuffer(common)) gitDir = resolve(gitDir, common.toString('utf8').trim());
  return join(gitDir, 'config');
}

/**
 * Why a git that could not open the repository above a root cannot read it, where its version says so: a repository
 * whose configuration stores its refs as reftable, under a git older than REFTABLE_MINIMUM, which knows no such
 * format and finds no repository there. `git config --file` reads the file with no repository to open. Else null.
 * @param {string} root @param {string} version
 */
function refStorageFault(root, version) {
  if (!olderThan(version, REFTABLE_MINIMUM)) return null;
  const entry = gitEntryAbove(root);
  let config;
  try {
    config = entry === null ? null : configOfEntry(entry);
  } catch {
    // An entry that moved since git was called: the cause git gave stands.
    return null;
  }
  if (config === null) return null;
  const r = gitSession(root).raw(['config', '--file', config, '--get', 'extensions.refstorage']);
  if (r.error || r.status !== 0) return null;
  return String(r.stdout).trim().toLowerCase() === 'reftable' ? `git ${version} is older than ${REFTABLE_MINIMUM}` : null;
}

/** A path read from the disk under the root, with no link followed; null where absent. */
function diskReader(root) {
  const port = new DiskPort(root);
  return (p) => port.read(p);
}

/**
 * The agreed state of a root: `{ binding, state, cause, differing(paths), bytes(path), holds(path), witness, id,
 * lines() }`. `state` is `none` (no agreed state yet), `agreed`, or `unreadable` with its cause.
 */
export function openAgreed(rootDir, { pin = null } = {}) {
  const root = resolveRealpath(rootDir);
  const disk = diskReader(root);
  if (pin) return declaredBinding(root, disk);
  if (underGitEntry(root)) return gitBinding(root, disk);
  return plainBinding(root, disk);
}

function declaredBinding(root, disk) {
  return {
    binding: 'declared', root, state: 'agreed', cause: null, witness: null, id: null,
    holds: (p) => disk(p) !== null,
    differing: () => [],
    bytes: (p) => {
      const b = disk(p);
      return b === NOT_REGULAR ? null : b;
    },
    lines: () => [],
  };
}

/**
 * An agreed state that cannot be read. `id` is the digest of the pointer's bytes where they could be read (a manifest
 * that is no manifest): the keep of the print of `change` replaces that pointer by compare and swap (I.3.4, case 2).
 * @param {string} binding @param {string} root @param {string} cause @param {string | null} [id]
 */
function unreadableBinding(binding, root, cause, id = null) {
  return { binding, root, state: 'unreadable', cause, witness: null, id, holds: () => false, differing: () => [], bytes: () => null, lines: () => [{ id: 'not-agreed', line: `agreed state unreadable: ${cause}` }] };
}

function plainBinding(root, disk) {
  const S = join(root, '.base');
  const unsafe = unsafeEntries(S, root, root, new Set());
  if (unsafe) return unreadableBinding('plain', root, 'unsafe kept state');
  let kept;
  try {
    kept = disk('.base/kept');
  } catch {
    return unreadableBinding('plain', root, UNREADABLE);
  }
  if (kept === NOT_REGULAR) return unreadableBinding('plain', root, 'unsafe kept state');
  const base = { binding: 'plain', root };
  if (kept === null) return { ...base, ...noAgreedState(root, disk, 'plain') };
  const m = parseManifest(kept);
  if (m.corrupt) return unreadableBinding('plain', root, m.corrupt, sha256Hex(kept));
  const id = sha256Hex(kept);
  const objectBytes = (h) => {
    const b = disk(`.base/objects/${h}`);
    return b === null || b === NOT_REGULAR || sha256Hex(b) !== h ? null : b;
  };
  const digestOnDisk = (p) => onDiskDigest(disk(p), sha256Hex);
  return {
    ...base,
    state: 'agreed', cause: null, id, witness: m.witness, date: m.date, files: m.files,
    holds: (p) => m.files.has(p),
    differing: (paths = []) => sortedDiffering(m.files, paths, (p) => digestOnDisk(p), (p) => m.files.get(p).sha),
    bytes: (p) => {
      if (!m.files.has(p)) return null;
      const h = m.files.get(p).sha;
      const b = objectBytes(h);
      if (b !== null) return b;
      const d = disk(p); // a folder not yet synced: bytes on the disk with the agreed digest are the agreed bytes
      return d !== null && d !== NOT_REGULAR && sha256Hex(d) === h ? d : MISSING;
    },
    lines: () => stateLines({ root, binding: 'plain', side: S, witness: m.witness, id, chain: (from) => walkChain(disk, from, m.previous) }),
  };
}

/** The digest of what the disk gave: `absent`, the mark of an entry that is no regular file, or `digest(bytes)`. */
function onDiskDigest(d, digest) {
  if (d === null) return 'absent';
  if (d === NOT_REGULAR) return NOT_REGULAR;
  return digest(d);
}

/** The paths of K and of `paths` whose bytes on the disk are not their agreed bytes, sorted. */
function sortedDiffering(files, paths, onDisk, agreed) {
  const all = new Set([...files.keys(), ...paths]);
  return [...all].filter((p) => onDisk(p) !== (files.has(p) ? agreed(p) : 'absent')).sort(cmpBytes);
}

function noAgreedState(root, disk, binding) {
  return {
    state: 'none', cause: null, id: null, witness: null, files: new Map(),
    holds: () => false,
    differing: (paths = []) => paths.filter((p) => disk(p) !== null).sort(cmpBytes),
    bytes: () => null,
    lines: () => [{ id: 'not-agreed', line: 'no agreed state yet' }, ...sideLines(binding === 'plain' ? join(root, '.base') : null, null)],
  };
}

/**
 * The agreed-state handle for a repository that holds a `HEAD` commit: attributes are batched on demand per call of
 * `bytes`, `differing`, `remarks` or `staged` instead of per file.
 * @param {string} root @param {any} repo @param {any} head @param {any} store @param {any} fakeFs
 * @param {(p: string) => any} disk @param {Record<string, any>} ofRepository
 */
function agreedGitHandle(root, repo, head, store, fakeFs, disk, ofRepository) {
  let headAttrsRead = false;
  const ensureHeadAttrs = () => { if (!headAttrsRead) { headAttrsRead = true; store.readAttributesOf([...head.files.keys()]); } };
  // The stored form of the bytes the disk holds at a path, digested once for as long as those bytes stand.
  const seen = new Map();
  const ofDisk = (/** @type {string} */ p) => {
    const d = disk(p);
    if (d === null || d === NOT_REGULAR) return d;
    const last = seen.get(p);
    if (last && last.bytes.equals(d)) return last;
    /** @type {{ bytes: Buffer, blob: string, witness?: string }} */
    const entry = { bytes: d, blob: store.digest(p, d) };
    seen.set(p, entry);
    return entry;
  };
  const onDisk = (/** @type {string} */ p) => {
    const e = ofDisk(p);
    if (e === null) return 'absent';
    return e === NOT_REGULAR ? NOT_REGULAR : e.blob;
  };
  const lines = (/** @type {{ agreed?: Iterable<string> | null }} */ { agreed = null } = {}) => {
    const out = withRepositoryLines(stateLines({ root, binding: 'git', side: repo.side, witness: head.witness, id: head.id, repo }), repositoryLines(repo, { headWitness: head.witness, agreed }));
    if (existsSync(join(root, '.base', 'kept'))) out.push({ id: null, line: `kept store ignored under git: ${join(root, '.base', 'kept')}` });
    return out;
  };
  /** @type {Map<string, { sha: string }>[]} */
  let history = [];
  const agreedDigests = (/** @type {string[]} */ paths, of = head.files) => {
    ensureHeadAttrs();
    const pairs = [...paths.map((p) => [p, /** @type {any} */ (of.get(p)).sha]), ...history.flatMap((files) => [...files].map(([p, f]) => [p, f.sha]))];
    history = [];
    const have = new Map();
    for (const [p, sha] of pairs) {
      if (have.has(sha)) continue;
      const e = ofDisk(p);
      if (e && e !== NOT_REGULAR && e.blob === sha) {
        if (e.witness === undefined) e.witness = store.witnessDigest(p, e.bytes);
        have.set(sha, e.witness);
      }
    }
    const wanted = pairs.map(([, sha]) => sha);
    const bySha = store.blobDigests(wanted.filter((sha) => !have.has(sha)), have);
    return new Map(paths.map((p) => {
      const d = bySha.get(/** @type {any} */ (of.get(p)).sha);
      if (d === undefined) throw new RefusalError('R04', 'not read', `git cat-file: the agreed blob of ${p}`);
      return [p, d];
    }));
  };
  return {
    binding: 'git', root, state: 'agreed', cause: null, id: head.id, witness: head.witness, files: head.files, committed: head.committed,
    holds: (/** @type {string} */ p) => head.files.has(p),
    differing: (/** @type {string[]} */ paths = []) => { headAttrsRead = true; store.readAttributesOf([...head.files.keys(), ...paths]); return sortedDiffering(head.files, paths, onDisk, (/** @type {string} */ p) => head.files.get(p).sha); },
    // The attributes of the paths of the disk, read with those of HEAD by one call of git before the first digest:
    // the state in force reads them all, and a proposal digests them.
    readAttributesWith: (/** @type {string[]} */ paths) => { headAttrsRead = true; store.readAttributesOf([...head.files.keys(), ...paths]); },
    // The agreed bytes of the paths that the disk does not hold as K does, read by one call of git before `bytes` asks
    // the first of them: one call per path would grow with the folder.
    readBlobsWith: (/** @type {string[]} */ paths) => {
      ensureHeadAttrs();
      store.readBlobsOf(paths.filter((p) => head.files.has(p) && onDisk(p) !== head.files.get(p).sha).map((p) => head.files.get(p).sha));
    },
    bytes: (/** @type {string} */ p) => {
      if (!head.files.has(p)) return null;
      ensureHeadAttrs();
      const e = ofDisk(p);
      if (e && e !== NOT_REGULAR && e.blob === head.files.get(p).sha) return e.bytes;
      const b = store.readObject(fakeFs, p, head.files.get(p).sha);
      return b ?? MISSING;
    },
    agreedDigests,
    noteHistory: (/** @type {any[]} */ states) => {
      history = states.map((st) => st.files);
    },
    remarks: (/** @type {string[]} */ paths) => { store.readAttributesOf(paths); return store.remarksOf(paths); },
    staged: (/** @type {Map<string, Buffer | null>} */ named) => { store.readAttributesOf([...named.keys()]); return stagedPath(repo, { files: head.files, digest: store.digest }, named); },
    ...ofRepository,
    lines,
  };
}

/**
 * The git binding of a root. Besides the two questions it answers what a `keep` would do to the repository
 * (`commitPlan(named)`, for the members `commit` and `not_agree` of `change`), and its state lines take the options
 * `{ agreed }`: the paths of the agreed set, given by the calls that carry `agreed-outside-base` (`check`, `change`).
 * A `HEAD` that holds no path under the root is no agreed state of it (I.3.4, case 1): nothing was agreed here yet,
 * and the keep of its first print commits on that `HEAD`.
 * @param {string} root @param {(p: string) => any} disk
 */
function gitBinding(root, disk) {
  const v = gitVersion(root);
  if (v === null) return unreadableBinding('git', root, 'git not found');
  const min = gitMinimum('read-minimum');
  if (olderThan(v, min)) return unreadableBinding('git', root, `git ${v} is older than ${min}`);
  const repo = /** @type {any} */ (openRepository(root));
  if (repo.unreadable) return unreadableBinding('git', root, refStorageFault(root, v) ?? repo.unreadable);
  const head = /** @type {any} */ (readHead(repo));
  if (head && head.unreadable) return unreadableBinding('git', root, head.unreadable);
  const fakeFs = { git: (/** @type {string} */ _w, /** @type {() => any} */ fn) => fn() };
  const store = /** @type {any} */ (gitStore(repo));
  store.useHead(head);
  /** @type {Map<string, { sha: string, mode: string }>} */
  const files = head ? head.files : new Map();
  // One plan per proposal: `change` asks it for two members.
  const plans = new WeakMap();
  const planOf = (/** @type {Map<string, Buffer | null>} */ named) => {
    if (!plans.has(named)) {
      store.readAttributesOf([...named.keys()]);
      const oldBytes = (/** @type {string} */ p) => (files.has(p) ? store.readObject(fakeFs, p, files.get(p)?.sha) : null);
      plans.set(named, commitPlan(repo, { files, digest: store.digest, oldBytes, disk, attributesOf: store.attributesOf }, named));
    }
    return plans.get(named);
  };
  const ofRepository = {
    repo, gitVersion: v, hooksNotRun: () => hooksNotRun(repo), placeNotAgree: (/** @type {string[]} */ paths) => placeNotAgreeReason(repo, paths, store.attributesOf(paths)), commitPlan: planOf,
    // The attributes of every path digested and of every path of HEAD are read by one call of git, before the first
    // digest: a path read alone would cost a call of its own.
    witnessDigestsOf: (/** @type {Map<string, Buffer>} */ proposed) => {
      store.readAttributesOf([...files.keys(), ...proposed.keys()]);
      return new Map([...proposed].map(([p, b]) => [p, store.witnessDigest(p, b)]));
    },
    ignored: (/** @type {Map<string, Buffer | null>} */ named) => ignoredPath(repo, files, named),
  };
  if (head === null || (head.files.size === 0 && head.other.length === 0)) {
    const none = noAgreedState(root, disk, 'git');
    const lines = () => [...none.lines(), ...sideLines(repo.side, null), ...repositoryLines(repo)];
    // The pointer the keep of the first print replaces: the commit of HEAD, or none where HEAD is unborn.
    return { binding: 'git', root, ...none, id: head ? head.id : null, ...ofRepository, lines };
  }
  return agreedGitHandle(root, repo, head, store, fakeFs, disk, ofRepository);
}

/**
 * The digests a witness takes for a binding (I.3.5, The stored form): under git the SHA-256 of the stored form, in a
 * repository of either object format; elsewhere the SHA-256 of the bytes. `agreed(paths, files)` gives those of the
 * agreed lines, for K or a state of its history (`files` by path, as K holds them); `proposed(files)` those of the
 * lines of D' (`files`: path -> bytes), all at once, so that the binding reads what it needs for them in one call.
 * @param {any} K
 */
export function witnessDigests(K) {
  return {
    agreed: (/** @type {string[]} */ paths, /** @type {Map<string, { sha: string }>} */ files = K.files) =>
      (K.agreedDigests ? K.agreedDigests(paths, files) : new Map(paths.map((p) => [p, /** @type {any} */ (files.get(p)).sha]))),
    /** @param {Map<string, Buffer>} files @returns {Map<string, string>} */
    proposed: (files) => (K.witnessDigestsOf ? K.witnessDigestsOf(files) : new Map([...files].map(([p, b]) => [p, sha256Hex(b)]))),
  };
}

/**
 * The lines of the repository among the state lines of the side store: `agreed-outside-base` before the lines of a
 * placing and of a lock, each `busy` of git after the `busy` of `kept.lock`.
 * @param {any[]} out @param {any[]} extra
 */
function withRepositoryLines(out, extra) {
  const at = (/** @type {string[]} */ ids) => {
    const i = out.findIndex((l) => ids.includes(l.id));
    return i < 0 ? out.length : i;
  };
  const outside = extra.filter((l) => l.id === 'agreed-outside-base');
  const busy = extra.filter((l) => l.id === 'busy');
  out.splice(at(['displaced', 'first-meeting', 'replaced-elsewhere']), 0, ...busy);
  out.splice(at(['placing-incomplete', 'busy', 'displaced']), 0, ...outside);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// State lines of a lookup (data: V5b and V5f put them in the answers).

/**
 * The lines the side store gives: a placing to finish (an intent of a keep, a file in `aside/`, or the record of a run
 * whose return the program did not make, which src/core/wrote.mjs writes as `run/pending.json`), a lock left, saves
 * moved to the undone store, by path.
 */
function sideLines(side, witness) {
  if (!side) return [];
  const out = [];
  const ls = (d) => {
    try {
      return readdirSync(join(side, d));
    } catch {
      return [];
    }
  };
  const tag = witness ? `${witnessTag(witness)}.` : null;
  if ((tag && ls('pending').some((f) => f.startsWith(tag) && !f.endsWith('.tmp'))) || ls('aside').some((f) => !f.startsWith('stranger.')) || existsSync(join(side, 'run', 'pending.json'))) {
    out.push({ id: 'placing-incomplete', line: 'placing incomplete: the next writing call finishes it' });
  }
  if (existsSync(join(side, 'kept.lock'))) out.push({ id: 'busy', line: `busy: ${join(side, 'kept.lock')}` });
  const displaced = undoneEntries(side).filter((e) => e.why === 'displaced').map((e) => e.path);
  if (displaced.length) out.push({ id: 'displaced', line: `saves moved to the undone store: ${[...new Set(displaced)].sort(cmpBytes).join(', ')}` });
  return out;
}

/**
 * The walk of `previous` from the manifest in force (its digest and the digest it names): the digests met, and
 * whether an object of the chain could not be read (`cut`).
 */
function walkChain(disk, from, previous) {
  const seen = [from];
  for (let h = previous, n = 0; h && n < 100000; n++) {
    seen.push(h);
    const b = disk(`.base/objects/${h}`);
    if (b === null || b === NOT_REGULAR) return { seen, cut: true };
    const m = parseManifest(b);
    if (m.corrupt) return { seen, cut: true };
    h = m.previous;
  }
  return { seen, cut: false };
}

/** Build the first-meeting state line, noting if `met.jsonl` saw this chain under another path (X131). */
function firstMeetingLine(/** @type {string} */ root, /** @type {string} */ binding, /** @type {string | null} */ id, /** @type {any} */ chain, /** @type {string[] | null} */ first) {
  const chainIds = binding === 'plain' && chain ? chain(id).seen : null;
  const movedFrom = findMetByChain(root, { binding, chainIds, first });
  if (movedFrom) return { id: 'first-meeting', moved_from: movedFrom, line: `first meeting: it was you, here, under another path (${movedFrom})` };
  return { id: 'first-meeting', line: 'first meeting: agreed elsewhere or by hand' };
}

/** Plain-binding extra state lines: replaced-elsewhere with X132 recovery, and X220 store strangers. */
function plainExtras(/** @type {string} */ root, /** @type {string} */ id, /** @type {any} */ chain) {
  const out = [];
  const mine = metLineOf(root);
  if (mine && mine.manifest && mine.manifest !== id) {
    const walk = chain(id);
    if (!walk.seen.includes(mine.manifest)) {
      out.push({ id: 'replaced-elsewhere', line: `agreed state replaced elsewhere: your keep of ${mine.date} is not in force${walk.cut ? ' (not verified)' : ''}`, recovery: forkRecovery(root, mine.manifest) });
    }
  }
  const strangers = inspectStoreStrangers(root);
  if (strangers.kept_conflicts.length || strangers.object_strangers.length || strangers.evicted.length) {
    out.push({ id: 'store-strangers', line: 'store strangers or evicted files found', strangers });
  }
  return out;
}

function stateLines({ root, binding, side, witness, id, chain = null, repo = null }) {
  const out = sideLines(side, witness);
  const first = binding === 'git' ? firstCommitsSeen(repo) : null;
  const shallow = repo ? repo.shallow : false;
  if (!hasMet(root, { binding, first, shallow })) {
    out.push(firstMeetingLine(root, binding, id, chain, first));
    return out;
  }
  if (binding === 'plain') out.push(...plainExtras(root, id, chain));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The side store of a root, and `kept.lock` taken by a writer that is no keep, so that it and a keep exclude each
// other by one lock.

/**
 * The side store of a root, as a path: `.base/` outside git, `rev-parse --git-path base` under git, with the repository
 * opened to name it (null outside git), so that a caller that needs it too does not open it again.
 */
export function sideStoreOf(rootDir) {
  const root = resolveRealpath(rootDir);
  if (!underGitEntry(root)) return { root, side: join(root, '.base'), sideRoot: root, plain: true, repo: null };
  const repo = /** @type {any} */ (openRepository(root));
  if (repo.unreadable) throw new RefusalError('R04', 'not read', repo.unreadable);
  return { root, side: repo.side, sideRoot: repo.gitDir, plain: false, repo };
}

/** Give back `kept.lock`, and, outside git, the side store with it when it holds nothing else. */
export function releaseWriteLock(held) {
  releaseLock(held);
  if (held) dropEmptySide(held.side);
}

/** Remove a side store of the plain binding that holds nothing but its `.gitignore`. */
function dropEmptySide(side) {
  if (!side) return;
  let names;
  try {
    names = readdirSync(side);
  } catch {
    return;
  }
  if (names.some((n) => n !== '.gitignore')) return;
  dropMadeSide(side);
}

function dropMadeSide(side) {
  unlinkSafe(join(side, '.gitignore'));
  rmdirSafe(side);
}

// ---------------------------------------------------------------------------------------------------------------
// The writing calls.

/** A name for this process in the files it sets aside: never reused, so no file set aside is written twice. */
function whoAmI() {
  return `${process.pid}-${randomBytes(4).toString('hex')}`;
}

/** The store and the port of a root, for a writing call; a refusal where the binding cannot write. */
function writer(rootDir, { timeLimits = { lock: 10, rename: 10 }, onCall = null } = {}) {
  const root = resolveRealpath(rootDir);
  let store;
  let sideRoot = root;
  let gitignore = true;
  if (underGitEntry(root)) {
    const v = gitVersion(root);
    if (v === null) throw new RefusalError('R04', 'not read', 'git not found');
    const min = gitMinimum('write-minimum');
    if (olderThan(v, min)) throw new RefusalError('R04', 'not read', `git ${v} is older than ${min}`);
    const repo = openRepository(root);
    if (repo.unreadable) throw new RefusalError('R04', 'not read', repo.unreadable);
    // A hook the configuration names and git could not list could run on a call that writes: nothing is written.
    if (repo.session.hooks === null) throw new RefusalError('R04', 'not read', HOOKS_UNREAD);
    store = gitStore(repo);
    sideRoot = repo.gitDir;
    gitignore = false;
  } else {
    store = plainStore({ side: '.base' });
  }
  const port = new DiskPort(root, { sideRoot, gitignore, lockTimeLimit: timeLimits.lock, renameTimeLimit: timeLimits.rename, onCall, record: (rec) => recordMet(root, rec) });
  return { root, store, port, steps: makeSteps(store) };
}

/** What a run of the steps gives, with the remarks of the port (sync, permissions, user record). */
function ran(w, L) {
  const out = runSteps(w.steps, L, w.port);
  return { ...out, remarks: [...new Set([...(out.remarks || []), ...w.port.remarks])] };
}

/**
 * The tests of step 1 of a writing call (I.5.8): the side store is safe, the volume of the root makes hard links and
 * the side store lies on it, and no name set aside for `names` passes 255 bytes. They write nothing but the folders
 * of the side store. Outcome `ready`, or `refused` with the cause (`read-only` with no argument: the caller names
 * whom to send the proposal to).
 * @param {string} rootDir @param {any} [opts]
 */
export function testsAgreed(rootDir, { names = [], witness = null, timeLimits, onCall } = {}) {
  const w = writer(rootDir, { timeLimits, onCall });
  return ran(w, initTests({ who: whoAmI(), names, witness }));
}

/**
 * Agree the named paths of a proposal (step 7 of keep) and place their texts (step 8), after finishing any
 * interrupted keep. `named` maps each named path to its bytes in D' (null: absent); `witness` is the witness of the
 * print; `base` is the agreed state that print was made on (`id` of openAgreed, or `none`). `notAgreed`, under git,
 * is the reason the commit must be git's own: the texts are placed and nothing is agreed. `tested`: the tests of
 * step 1 were made by this call already (testsAgreed).
 * @param {string} rootDir @param {any} [opts]
 */
export function keepAgreed(rootDir, { named, witness, base, notAgreed = null, exempt = null, respell = [], tested = false, timeLimits, onCall } = {}) {
  const w = writer(rootDir, { timeLimits, onCall });
  return ran(w, initKeep({ who: whoAmI(), named, witness, base: base ?? 'none', notAgreed, exempt, respell, tested }));
}

/** Finish an interrupted keep, with no yes: the call every writing call makes first, before any test that can decline it. * @param {string} rootDir @param {any} [opts]
 */
export function finishAgreed(rootDir, { tested = false, timeLimits, onCall } = {}) {
  const w = writer(rootDir, { timeLimits, onCall });
  return ran(w, initFinish({ who: whoAmI(), tested }));
}

/**
 * Take `kept.lock` of the side store for a call that holds it from before it reads K until it has placed.
 * @param {string} rootDir @param {{ timeLimit?: number, call?: string | null, onProgress?: ((p: any) => void) | null }} [opts]
 */
export async function holdAgreed(rootDir, { timeLimit = 10, call = null, onProgress = null } = {}) {
  const { side, plain } = sideStoreOf(rootDir);
  return takeLock(join(side, 'kept.lock'), { timeLimit, shownAs: plain ? '.base/kept.lock' : join(side, 'kept.lock'), call, onProgress });
}

/**
 * `holdAgreed` for a writing call: a lock the system does not let the call make (no room, no permission, a volume
 * that fails) is R04 `not read`, argument the lock, hint `hint not written`, never a defect of the program.
 * @param {string} rootDir @param {{ timeLimit?: number, call?: string | null, onProgress?: ((p: any) => void) | null }} [opts]
 */
export async function lockAgreed(rootDir, opts = {}) {
  try {
    return await holdAgreed(rootDir, opts);
  } catch (err) {
    if (err instanceof RefusalError) throw err;
    const { side, plain } = sideStoreOf(rootDir);
    throw refusalWithHint('R04', 'not read', plain ? '.base/kept.lock' : join(side, 'kept.lock'), 'hint not written');
  }
}

/**
 * Wait, without holding the program, while `kept.lock` of the side store stands.
 * @param {string} rootDir @param {{ timeLimit?: number, onProgress?: ((p: any) => void) | null }} [opts]
 */
export async function waitForAgreedLock(rootDir, { timeLimit = 10, onProgress = null } = {}) {
  let at;
  try { at = sideStoreOf(rootDir); } catch { return; }
  const file = join(at.side, 'kept.lock');
  await waitWhileStands(file, { timeLimit, shownAs: at.plain ? '.base/kept.lock' : file, onProgress });
}

/**
 * Return the shown paths of the disk to K (`seen`: path -> the digest the print showed on the disk; or `seenBytes`:
 * path -> the bytes it showed, null for absent, digested here by the store of the binding).
 * @param {string} rootDir @param {any} [opts]
 */
export function undoAgreed(rootDir, { seen, seenBytes = null, base, witness, respell = [], tested = false, timeLimits, onCall } = {}) {
  const w = writer(rootDir, { timeLimits, onCall });
  if (seenBytes) {
    // The attributes of the paths are read together before the first digest: one call of git, not one per path.
    w.store.readAttributesOf([...seenBytes.keys()]);
    seen = new Map([...seenBytes].map(([p, b]) => [p, b === null ? 'absent' : w.store.digest(p, b)]));
  }
  return ran(w, initUndo({ who: whoAmI(), seen, base: base ?? 'none', witness, respell, tested }));
}

/**
 * Return the files a tool wrote or removed to K (I.6.5), by the placing routine: `ret` maps each path to `{ tool,
 * prior }`, the bytes the tool left (null where it removed the file) and the bytes the file held before the call where
 * K cannot give them back (else null). Run under kept.lock (holdAgreed), after the finish.
 * @param {string} rootDir @param {any} [opts]
 */
export function returnAgreed(rootDir, { ret, base, tested = false, timeLimits, onCall } = {}) {
  const w = writer(rootDir, { timeLimits, onCall });
  const entries = new Map([...ret].map(([p, e]) => [p, { tool: e.tool === null ? 'absent' : w.store.digest(p, e.tool), prior: e.prior }]));
  return ran(w, initReturn({ who: whoAmI(), ret: entries, base: base ?? 'none', tested }));
}

/**
 * The `keep` of a first meeting whose print names no path (I.5.8, step 1): the line of the user record, and nothing
 * else. Returns the remarks (a record that cannot be written gives `kept state not verified: user record`).
 * @param {string} rootDir @param {any} K
 */
export function acknowledgeMeeting(rootDir, K) {
  const root = resolveRealpath(rootDir);
  const port = new DiskPort(root, { record: (rec) => recordMet(root, rec) });
  const rec = K.binding === 'git' ? { binding: 'git', first: firstCommits(K.repo), shallow: K.repo.shallow } : { binding: 'plain', manifest: K.id };
  port.record(rec);
  return [...port.remarks];
}

/**
 * Drop the entries of the undone store named `path\0date`, the one way an entry leaves it (`undo --drop`, under
 * kept.lock): by the steps of the drop (src/core/consent.mjs), which lose no entry a writing call makes meanwhile.
 * Returns the number dropped.
 * @param {string} rootDir @param {Iterable<string>} keys
 */
export function dropUndoneEntries(rootDir, keys) {
  const { root, side, sideRoot, plain } = sideStoreOf(rootDir);
  const port = new DiskPort(root, { sideRoot, gitignore: plain });
  const out = runSteps(purgeSteps(side), initPurge({ who: whoAmI(), rule: { entries: [...keys] } }), port);
  const refusal = refusalOf(out, root);
  if (refusal) throw refusal;
  return out.dropped;
}

/** The one line a writing call prints when it finished an interrupted keep. */
export function finishedLine(finished) {
  if (!finished) return null;
  return `finished an interrupted keep (${finished.witness}): ${finished.placed} path${finished.placed === 1 ? '' : 's'} placed again`;
}

/**
 * The refusal of an outcome `refused` (R05 or R04, with the argument of the registry), or null. `readOnly` gives the
 * argument of R05 `read-only`: whom to send the proposal to.
 * @param {any} out @param {string} rootDir @param {{ readOnly?: () => string | null }} [opts]
 */
export function refusalOf(out, rootDir, { readOnly = () => null } = {}) {
  if (!out || out.kind !== 'refused') return null;
  const { cause, argument } = out;
  // R05 `read-only` (I.5.8, step 1): the argument names whom to send the proposal to.
  if (cause === 'read-only') return new RefusalError('R05', 'read-only', readOnly());
  if (cause === 'busy') return busyRefusal(isAbsolute(argument) ? argument : join(resolveRealpath(rootDir), argument), argument);
  if (cause === 'not written') return refusalWithHint('R04', 'not read', argument, 'hint not written');
  if (cause === 'not read') return new RefusalError('R04', 'not read', argument);
  // The argument is the folder (I.3.6); the hint says where to move it.
  if (cause === 'no hard links') return refusalWithHint('R05', 'no hard links', resolveRealpath(rootDir), 'hint no hard links');
  return new RefusalError('R05', cause, argument);
}
