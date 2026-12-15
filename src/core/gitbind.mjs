// The git binding (CONCEPTION 4.2): K is the tree of `HEAD` under the root's path, read as objects; the side store is
// `rev-parse --git-path base`. A keep commits by plumbing (a temporary index, `unpack-objects` of a pack of the texts
// it writes, `update-index`, `write-tree`, `commit-tree --no-gpg-sign`, `update-ref HEAD <new> <old>`), so no hook, filter or
// signing program runs (every call goes through gitSession of src/core/git.mjs), and the compare and swap is git's
// own: `update-ref` takes the `.lock` of the ref by exclusive creation, compares, and renames.
//
// Both sides of every comparison are in git's stored form (`storedForm`). Inside the binding a path is compared by the
// id of the blob of its stored form, so a digest of the disk and the id `ls-tree` gives for K are compared directly;
// every digest that leaves the binding for a witness is the SHA-256 of the stored form, the same in a repository of
// either object format (`witnessDigest`, `agreedDigests`).

import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { RefusalError } from './envelope.mjs';
import { realPath } from './file-identity.mjs';
import { createExclSafe, fsyncParentSafe, renameSafe, unlinkSafe, writeAtomicVerified, writeHeldFileSynced } from './fsport.mjs';
import { gitReadFailure, gitSession } from './git.mjs';
import { packOfBlobs } from './git-pack.mjs';
import { quoteWord } from './next.mjs';
import { PROGRAM_VERSION } from './version.mjs';
import { cmpBytes } from './order.mjs';
import { isView } from './m/stratum0.mjs';
import { isDotHarness } from './harness-files.mjs';

const LFS_VERSION = 'version https://git-lfs.github.com/spec/v1';
/** The files of the git directory that say an operation of git is in progress: a keep waits for none of them. */
const IN_PROGRESS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'rebase-merge', 'rebase-apply'];
/** The hooks a `git commit` would run, which a keep by plumbing does not. */
const COMMIT_HOOKS = ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit'];

// ---------------------------------------------------------------------------------------------------------------
// The stored form and the working form, git's own rules.

/** git's binary test, as CONCEPTION 4.2 writes it. */
export function isBinary(b) {
  let printable = 0;
  let nonPrintable = 0;
  const n = b.length;
  for (let i = 0; i < n; i++) {
    const c = b[i];
    if (c === 0) return true;
    if (c === 13) {
      if (b[i + 1] !== 10) return true; // a CR that no LF follows
      continue;
    }
    if (c === 10) continue;
    if (c === 0x1a && i === n - 1) continue;
    if (c === 127 || (c < 32 && c !== 8 && c !== 9 && c !== 12 && c !== 27)) nonPrintable++;
    else printable++;
  }
  return nonPrintable > Math.floor(printable / 128);
}

const crlfToLf = (b) => Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
const hasCrlf = (b) => b.includes(Buffer.from('\r\n'));

/** The value of `text`, or of `crlf` where `text` is unspecified; another value is unspecified. */
function textValue(attrs) {
  const ok = (v) => (['set', 'unset', 'auto', 'input'].includes(v) ? v : 'unspecified');
  const t = ok(attrs.text ?? 'unspecified');
  return t !== 'unspecified' ? t : ok(attrs.crlf ?? 'unspecified');
}

/** The rule (1 to 4) of the stored form that a path falls under, before the bytes are looked at. */
function ruleOf(attrs, autocrlf) {
  const t = textValue(attrs);
  const eol = attrs.eol ?? 'unspecified';
  if (t === 'unset') return 1;
  if (t === 'set' || t === 'input' || (t === 'unspecified' && (eol === 'lf' || eol === 'crlf'))) return 2;
  if (t === 'auto' || (t === 'unspecified' && eol === 'unspecified' && (autocrlf === 'true' || autocrlf === 'input'))) return 3;
  return 4;
}

/**
 * The stored form of bytes `b` at a path with attributes `attrs`, under `core.autocrlf`; `headHasCrlf` tells, for
 * rule 3, whether the blob of the path in HEAD holds a CR LF and is not binary.
 */
export function storedForm(b, attrs, autocrlf, headHasCrlf = () => false) {
  const rule = ruleOf(attrs, autocrlf);
  // Bytes with no CR LF are their own stored form under every rule: HEAD is never read for them.
  if ((rule === 2 || rule === 3) && !hasCrlf(b)) return b;
  if (rule === 2) return crlfToLf(b);
  if (rule === 3) {
    if (isBinary(b) || headHasCrlf()) return b;
    return crlfToLf(b);
  }
  return b;
}

/** The working form of stored bytes, which an undo and a finish write: a CR before each LF that has none, where due. */
export function workingForm(stored, attrs, { autocrlf, coreEol, windows = process.platform === 'win32' }) {
  const rule = ruleOf(attrs, autocrlf);
  if (rule !== 2 && rule !== 3) return stored;
  if (rule === 3 && (stored.includes(13) || isBinary(stored))) return stored;
  const t = textValue(attrs);
  const eol = attrs.eol ?? 'unspecified';
  const crlf = eol === 'crlf' || (eol === 'unspecified' && t !== 'input'
    && (autocrlf === 'true' || ((autocrlf === 'false' || autocrlf === null) && (coreEol === 'crlf' || (windows && (coreEol === 'native' || coreEol === null))))));
  if (!crlf) return stored;
  return Buffer.from(stored.toString('latin1').replace(/\r?\n/g, '\r\n'), 'latin1');
}

/** The id of a blob of these bytes in a repository of this object format. */
export function blobId(bytes, format = 'sha1') {
  return createHash(format === 'sha256' ? 'sha256' : 'sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

/** The three lines of an LFS pointer, or null for bytes that are no pointer. */
function lfsPointer(bytes) {
  const t = bytes.toString('utf8');
  const m = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:([0-9a-f]{64})\nsize (0|[1-9]\d*)\n$/.exec(t);
  return m ? { oid: m[1], size: Number(m[2]) } : null;
}
const pointerText = (bytes) => Buffer.from(`${LFS_VERSION}\noid sha256:${createHash('sha256').update(bytes).digest('hex')}\nsize ${bytes.length}\n`);

// ---------------------------------------------------------------------------------------------------------------
// The repository of a root.

/**
 * The repository that holds `rootDir`, as git sees it: `{ top, sub, gitDir, commonDir, side, format, shallow,
 * session }`, or `{ unreadable: <cause> }` where git refuses the folder or cannot be run. `gitDir` holds the index and
 * `HEAD` of this work tree; `commonDir` holds the refs, which a linked work tree shares with the main one.
 */
export function openRepository(rootDir) {
  const session = gitSession(rootDir);
  const r = session.sync(['rev-parse', '--show-toplevel', '--absolute-git-dir', '--git-path', 'base', '--show-object-format', '--is-shallow-repository', '--git-common-dir', '--git-path', 'index'], { encoding: 'utf8' });
  if (r.error) return { unreadable: r.error.code === 'ENOENT' ? 'git not found' : 'git could not be started' };
  if (r.status !== 0) {
    if (/safe\.directory|dubious ownership/i.test(r.stderr || '')) return { unreadable: 'git refuses this folder' };
    return { unreadable: `not a repository: ${gitEntryOf(rootDir)}` };
  }
  const [top, gitDir, sidePath, format, shallow, commonPath, idxPath] = r.stdout.split('\n');
  let realTop = top;
  try { realTop = realPath(top); } catch { /* deleted/virtual toplevel: keep git spelling */ }
  const sub = relative(realTop, rootDir).split('\\').join('/');
  // Git gives these relative to the folder of the call where it can (no `--path-format` before git 2.31).
  const side = isAbsolute(sidePath) ? sidePath : resolve(rootDir, sidePath);
  const commonDir = isAbsolute(commonPath) ? commonPath : resolve(rootDir, commonPath);
  let indexPath = join(gitDir, 'index');
  if (idxPath) indexPath = isAbsolute(idxPath) ? idxPath : resolve(rootDir, idxPath);
  return { top: realTop, sub: sub === '.' ? '' : sub, gitDir, commonDir, side, indexPath, format, shallow: shallow === 'true', session: session.at(realTop) };
}

/**
 * The entry `.git` nearest above a folder, from that folder, written with `/` (`.git`, `../.git`): the entry that made
 * the binding git, which the cause names when git finds no repository there.
 * @param {string} dir
 */
function gitEntryOf(dir) {
  for (let d = dir; ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return relative(dir, join(d, '.git')).split('\\').join('/');
    if (dirname(d) === d) return '.git';
  }
}

/** A value of git's boolean type, as `--type=bool` reads it: a key with no value is true. @param {string | null} v */
function gitBool(v) {
  if (v === null) return null;
  const t = v.toLowerCase();
  if (v === '' || ['false', 'no', 'off', '0'].includes(t)) return false;
  return ['true', 'yes', 'on', '1'].includes(t) || v === GIT_IMPLICIT;
}
const GIT_IMPLICIT = '\0implicit';

/**
 * The entries of `core.autocrlf` and `core.eol`, by one `config -z --get-regexp` of their own; null where git cannot
 * list them.
 * @param {any} session @returns {{ key: string, value: string | null }[] | null}
 */
function coreEntriesRead(session) {
  const r = session.sync(['config', '-z', '--get-regexp', '^core\\.(autocrlf|eol)$'], { encoding: 'utf8' });
  if (r.error || (r.status !== 0 && !(r.status === 1 && r.stdout === ''))) return null;
  return r.stdout.split('\0').filter(Boolean).map((/** @type {string} */ cell) => {
    const nl = cell.indexOf('\n');
    return nl === -1 ? { key: cell, value: null } : { key: cell.slice(0, nl), value: cell.slice(nl + 1) };
  });
}

/**
 * The keys of the configuration the binding reads, from the one `config -z --get-regexp` of its session (git.mjs), or,
 * where that listing failed (and every write is refused), from a call of their own, so that lookups still answer:
 * `{ autocrlf: 'true' | 'false' | 'input' | null, eol: string | null }`. The last value of a key wins, as git reads
 * it; a listing that fails is refused.
 * @param {any} repo
 */
function repoConfig(repo) {
  if (repo.config) return repo.config;
  const entries = repo.session.coreEntries ?? coreEntriesRead(repo.session);
  if (entries === null) throw new RefusalError('R04', 'not read', 'git config');
  /** @type {Record<string, string>} */
  const last = {};
  for (const { key, value } of entries) last[key.toLowerCase()] = value ?? GIT_IMPLICIT;
  const crlf = last['core.autocrlf'] ?? null;
  let autocrlf = null;
  if (crlf !== null) {
    if (crlf.toLowerCase() === 'input') autocrlf = 'input';
    else autocrlf = gitBool(crlf) ? 'true' : 'false';
  }
  const eol = last['core.eol'] === undefined || last['core.eol'] === GIT_IMPLICIT ? null : last['core.eol'].toLowerCase();
  repo.config = { autocrlf, eol };
  return repo.config;
}

/**
 * The commit a revision names, read by one `cat-file --batch`: `{ id, tree, parents, witness, committed }`, null for an
 * unborn `HEAD`, or `{ unreadable }`. The witness is the value of the first `Base-Kept:` line of its message;
 * `committed` the date-time of its committer line.
 * @param {any} repo @param {string} rev
 */
function readCommit(repo, rev) {
  const r = repo.session.sync(['cat-file', '--batch'], { input: `${rev}^{commit}\n` });
  if (r.error || r.status !== 0) return { unreadable: 'git could not be started' };
  const out = Buffer.from(r.stdout);
  const nl = out.indexOf(0x0a);
  const header = out.subarray(0, nl === -1 ? out.length : nl).toString('utf8').split(' ');
  if (header.length !== 3 || header[1] !== 'commit') {
    if (rev !== 'HEAD') return { unreadable: `commit ${rev} cannot be read` };
    return unborn(repo) ? null : { unreadable: 'HEAD cannot be read' };
  }
  const text = out.subarray(nl + 1, nl + 1 + Number(header[2])).toString('utf8');
  const parents = [...text.matchAll(/^parent ([0-9a-f]+)$/gm)].map((m) => m[1]);
  const at = text.indexOf('\n\n');
  const committer = /^committer .* (\d+) [+-]\d{4}$/m.exec(text);
  return { id: header[0], tree: /^tree ([0-9a-f]+)$/m.exec(text)?.[1] ?? null, parents, witness: at === -1 ? null : witnessOfMessage(text.slice(at + 2)), committed: committer ? new Date(Number(committer[1]) * 1000).toISOString() : null };
}

/** The witness a commit message carries: the value of its first `Base-Kept:` line, or null. @param {string} msg */
const witnessOfMessage = (msg) => /^Base-Kept: (\S+)$/m.exec(msg)?.[1] ?? null;

/** Whether `HEAD` names a branch that does not exist yet: the state of a repository before its first commit. @param {any} repo */
function unborn(repo) {
  const sym = repo.session.sync(['symbolic-ref', '-q', 'HEAD'], { encoding: 'utf8' });
  if (sym.error || sym.status !== 0) return false;
  const ref = sym.stdout.trim();
  const exists = repo.session.sync(['rev-parse', '-q', '--verify', '--end-of-options', ref], { encoding: 'utf8' });
  return exists.status !== 0 && !existsSync(join(repo.gitDir, ...ref.split('/')));
}

/**
 * The pointer of the agreed state, as the gc of the layer compares it: the commit of `HEAD` and the witness of its
 * trailer, read with no tree. `{ id: 'none' }` for an unborn `HEAD`, `{ id: 'unreadable' }` where it cannot be read.
 * @param {any} repo
 */
function readPointer(repo) {
  const c = readCommit(repo, 'HEAD');
  if (c === null) return { id: 'none', witness: null };
  if (c.unreadable) return { id: 'unreadable', witness: null };
  return { id: c.id, witness: c.witness };
}

/** The commit HEAD names, its tree under the root, its parent and the witness of its trailer; null for an unborn HEAD. */
export function readHead(repo, rev = 'HEAD') {
  const c = readCommit(repo, rev);
  if (c === null || c.unreadable) return c;
  const files = treeFiles(repo, c.id);
  if (files.unreadable) return files;
  return { id: c.id, tree: c.tree, files: files.files, other: files.other, witness: c.witness, previous: c.parents[0] ?? null, date: null, committed: c.committed };
}

/**
 * The path from the root of an entry of the repository (a path from the top), or null for one outside the root or
 * outside the format: a dot name, but for a harness file under one, which the interface holds (I.3.1).
 * @param {any} repo @param {string} full
 */
function pathUnderRoot(repo, full) {
  const prefix = repo.sub ? `${repo.sub}/` : '';
  if (!full.startsWith(prefix)) return null;
  const p = full.slice(prefix.length);
  return p.split('/').some((x) => x.startsWith('.')) && !isDotHarness(p) ? null : p;
}

/** Whether a mode of git is that of a regular file, which K holds. @param {string} mode */
const isFileMode = (mode) => mode === '100644' || mode === '100755';

/** The blobs of a commit's tree under the root: path (from the root) -> `{ sha: <blob id>, mode }`. */
function treeFiles(repo, commit) {
  const args = ['-c', 'core.quotePath=false', 'ls-tree', '-r', '-z', '--end-of-options', commit];
  if (repo.sub) args.push('--', repo.sub);
  const max = 256 * 1024 * 1024;
  const r = repo.session.sync(args, { maxBuffer: max });
  if (r.error || r.status !== 0) return { unreadable: gitReadFailure(`the tree of ${commit} cannot be read`, r, max) };
  const files = new Map();
  const other = [];
  for (const ent of r.stdout.toString('utf8').split('\0').filter(Boolean)) {
    const tab = ent.indexOf('\t');
    const [mode, type, sha] = ent.slice(0, tab).split(' ');
    const p = pathUnderRoot(repo, ent.slice(tab + 1));
    if (p === null) continue;
    if (type === 'blob' && isFileMode(mode)) files.set(p, { sha, mode });
    else other.push(p);
  }
  return { files, other };
}

/**
 * The agreed states of the history of `head` (readHead's answer), newest first, by one `log` of the first-parent
 * chain with the changes of each commit against its first parent: `[{ id, witness, files }]`, `files` as `treeFiles`
 * gives them. `limit` bounds the number of states. Null where git gives no history.
 * @param {any} repo @param {{ id: string, files: Map<string, { sha: string, mode: string }> }} head @param {number | null} [limit]
 */
/** Build `git log` args for `historyStates`, placing `--full-history --sparse` BEFORE `--end-of-options` (B6). */
function historyLogArgs(/** @type {any} */ repo, /** @type {{ id: string }} */ head, /** @type {number | null} */ limit) {
  const args = ['log', '--first-parent', '-m', '--raw', '--no-renames', '--no-abbrev', '--root', '--no-color', '--no-show-signature', '-z', '--format=%H%x00%B'];
  if (limit !== null) args.push(`--max-count=${limit}`);
  if (repo.sub) args.push('--full-history', '--sparse');
  args.push('--end-of-options', head.id);
  if (repo.sub) args.push('--', `:(literal)${repo.sub}`);
  return args;
}

/** @param {any} repo @param {{ id: string, files: Map<string, { sha: string, mode: string }> }} head @param {number | null} [limit] */
export function historyStates(repo, head, limit = null) {
  const args = historyLogArgs(repo, head, limit);
  const max = 256 * 1024 * 1024;
  const r = repo.session.sync(args, { maxBuffer: max });
  if (r.error || r.status !== 0) return null;
  const out = r.stdout.toString('utf8');
  const states = [];
  let files = new Map(head.files);
  let i = 0;
  const upTo = (/** @type {string} */ ch) => {
    const j = out.indexOf(ch, i);
    const cell = out.slice(i, j === -1 ? out.length : j);
    i = j === -1 ? out.length : j + 1;
    return cell;
  };
  while (i < out.length) {
    while (out[i] === '\0' || out[i] === '\n') i++;
    if (i >= out.length) break;
    const id = upTo('\0');
    if (!/^[0-9a-f]{40,64}$/.test(id)) return null;
    const witness = witnessOfMessage(upTo('\0'));
    states.push({ id, witness, files });
    files = new Map(files);
    while (out[i] === '\0' || out[i] === '\n') i++;
    // Each change `:<old mode> <new mode> <old blob> <new blob> <status>`, then its path: undone, it gives the parent.
    while (out[i] === ':') {
      const [oldMode, , oldSha] = upTo('\0').slice(1).split(' ');
      const p = pathUnderRoot(repo, upTo('\0'));
      if (p === null) continue;
      if (isFileMode(oldMode)) files.set(p, { sha: oldSha, mode: oldMode });
      else files.delete(p);
    }
  }
  return states;
}

/**
 * The bytes of blobs by one `cat-file --batch`: blob id -> bytes. A blob git does not give is absent from the map.
 * @param {any} repo @param {Iterable<string>} shas
 */
export function readBlobs(repo, shas) {
  const want = [...new Set(shas)];
  const out = new Map();
  if (!want.length) return out;
  const r = repo.session.sync(['cat-file', '--batch'], { input: `${want.join('\n')}\n` });
  if (r.error || r.status !== 0) return out;
  const buf = Buffer.from(r.stdout);
  let at = 0;
  for (const sha of want) {
    const nl = buf.indexOf(0x0a, at);
    if (nl === -1) break;
    const header = buf.subarray(at, nl).toString('utf8').split(' ');
    if (header.length !== 3) {
      at = nl + 1; // `<sha> missing`
      continue;
    }
    const size = Number(header[2]);
    if (header[1] === 'blob') out.set(sha, Buffer.from(buf.subarray(nl + 1, nl + 1 + size)));
    at = nl + 1 + size + 1;
  }
  return out;
}

/** The attributes of paths that decide their stored form and whether git's own commit is needed. */
const ATTRS = ['text', 'eol', 'crlf', 'filter', 'ident', 'working-tree-encoding'];
/**
 * The attributes of paths (from the root), by one `check-attr --stdin`. A listing git does not give is refused: a
 * stored form computed without its attributes would compare wrong bytes.
 * @param {any} repo @param {string[]} paths
 */
function readAttributes(repo, paths) {
  const out = new Map(paths.map((p) => [p, {}]));
  if (!paths.length) return out;
  const topPaths = paths.map((p) => (repo.sub ? `${repo.sub}/${p}` : p));
  const r = repo.session.sync(['check-attr', '-z', '--stdin', ...ATTRS], { input: `${topPaths.join('\0')}\0`, encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new RefusalError('R04', 'not read', 'git check-attr');
  const cells = r.stdout.split('\0');
  const prefix = repo.sub ? `${repo.sub}/` : '';
  for (let i = 0; i + 2 < cells.length; i += 3) {
    const p = cells[i].slice(prefix.length);
    if (out.has(p)) out.get(p)[cells[i + 1]] = cells[i + 2];
  }
  return out;
}

/**
 * The first path in the order of bytes that a keep of `named` (path -> bytes in D', null for absent) would add to the
 * tree of K (`files`) and that git ignores, by one `check-ignore --no-index --stdin`, or null: the commit would hold a
 * file that no `git add` of the person takes (R05 `ignored by git`). A page is left out: the program writes pages.
 * @param {any} repo @param {Map<string, any>} files @param {Map<string, Buffer | null>} named
 */
export function ignoredPath(repo, files, named) {
  const paths = [...named].filter(([p, b]) => b !== null && !files.has(p) && !isView(b)).map(([p]) => p);
  if (!paths.length) return null;
  const prefix = repo.sub ? `${repo.sub}/` : '';
  const prefixed = paths.map((p) => `${prefix}${p}`).join('\0');
  const r = repo.session.sync(['check-ignore', '--no-index', '-z', '--stdin'], { input: `${prefixed}\0`, encoding: 'utf8' });
  // Exit 1: no path is ignored.
  if (!r.error && r.status === 1) return null;
  if (r.error || r.status !== 0) throw new RefusalError('R04', 'not read', 'git check-ignore');
  const ignored = new Set(r.stdout.split('\0').filter(Boolean).map((t) => t.slice(prefix.length)));
  return [...paths].sort(cmpBytes).find((p) => ignored.has(p)) ?? null;
}

/** What makes a keep under git leave the commit to git itself: a signing key, or a filter on a shown path. */
export function placeNotAgreeReason(repo, paths, attrs = readAttributes(repo, paths)) {
  // Read when asked: a person may set the key between the print and the keep.
  const sign = repo.session.sync(['config', '--type=bool', '--get', 'commit.gpgsign'], { encoding: 'utf8' });
  if (!sign.error && sign.status === 0 && sign.stdout.trim() === 'true') return 'commit.gpgsign is true';
  for (const p of [...paths].sort(cmpBytes)) {
    const a = attrs.get(p) || {};
    for (const k of ['filter', 'ident', 'working-tree-encoding']) {
      const v = a[k];
      const value = v === 'set' ? '' : `=${v}`;
      if (v && v !== 'unspecified' && v !== 'unset') return `${p} has the attribute ${k}${value}`;
    }
  }
  return null;
}

/**
 * The hooks a `git commit` would run here and the hooks the configuration names: each is listed under
 * `hooks not run:`, and none runs. The hooks folder is `core.hooksPath`, read without the program's own value of it.
 */
export function hooksNotRun(repo) {
  const raw = repo.session.raw(['config', '--get', 'core.hooksPath']);
  const configured = raw && raw.status === 0 ? raw.stdout.toString('utf8').trim() : '';
  let dir = join(repo.gitDir, 'hooks');
  if (configured) dir = isAbsolute(configured) ? configured : resolve(repo.top, configured);
  const names = new Set(repo.session.hooks);
  for (const h of COMMIT_HOOKS) {
    try {
      const st = statSync(join(dir, h));
      if (st.isFile() && (process.platform === 'win32' || (st.mode & 0o111) !== 0)) names.add(h);
    } catch { /* no such hook */ }
  }
  return [...names].sort(cmpBytes);
}

/** The first thing in the git directory that says an operation of git is in progress, or null. */
function gitInProgress(repo) {
  for (const f of IN_PROGRESS) if (existsSync(join(repo.gitDir, f))) return f;
  return null;
}

/**
 * The ref `HEAD` names (`refs/heads/main`), or null for a detached or unreadable `HEAD`.
 * @param {any} repo @returns {string | null}
 */
function headRef(repo) {
  const r = repo.session.sync(['symbolic-ref', '-q', 'HEAD'], { encoding: 'utf8' });
  return r.error || r.status !== 0 ? null : r.stdout.trim() || null;
}

/** The ref `HEAD` names as a lookup reads it, once per repository opened; a commit step reads it again. @param {any} repo */
function headRefSeen(repo) {
  if (repo.headRef === undefined) repo.headRef = headRef(repo);
  return repo.headRef;
}

/** The short name of the branch `HEAD` names (`main`), or null. @param {string | null} ref */
function branchOf(ref) {
  return ref === null ? null : ref.replace(/^refs\/heads\//, '');
}

/**
 * The lock files a commit of a keep meets: `index.lock` and `HEAD.lock` of this work tree, and the `.lock` of the ref
 * `HEAD` names, in the git directory that holds the refs.
 * @param {any} repo @param {string | null} ref
 */
function lockFilesOf(repo, ref) {
  const indexLock = `${repo.indexPath || join(repo.gitDir, 'index')}.lock`;
  const files = [indexLock, join(repo.gitDir, 'HEAD.lock')];
  if (ref !== null) files.push(`${join(repo.commonDir || repo.gitDir, ...ref.split('/'))}.lock`);
  return files;
}

/**
 * The lock files of `lockFilesOf` that stand. A lock is never taken over: each stands until a person removes it.
 * @param {any} repo @param {string | null} ref
 */
function standingLocks(repo, ref) {
  return lockFilesOf(repo, ref).filter((f) => {
    try {
      lstatSync(f);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * The first line of the message of a keep: `base keep: pages refreshed` where every committed path is a page,
 * else `base keep: <N> changes` (`1 change`). `isPage(p)` tells a page by the view mark of its bytes.
 * @param {string[]} paths @param {(p: string) => boolean} isPage
 */
function commitSubject(paths, isPage) {
  if (paths.length > 0 && paths.every(isPage)) return 'base keep: pages refreshed';
  return `base keep: ${paths.length} change${paths.length === 1 ? '' : 's'}`;
}

/**
 * What a `keep` of the named paths (`named`: path -> bytes in D', null for absent) would do to the repository, as
 * `change` prints it: `{ commit: { branch, subject, repository } | null, not_agree: <reason> | null }`, `repository`
 * the top of the repository where it is not the root, else null. The committed paths are
 * those whose blob in D' is not the one of K: an unchanged tree makes no commit. `not_agree` is the reason of
 * `placeNotAgreeReason` over the paths keep would write; where it holds, git's own commit agrees and the program makes
 * none. A merge in progress or a detached `HEAD` refuses the keep: no commit either.
 * @param {any} repo @param {{ files: Map<string, {sha: string}>, digest: (p: string, b: Buffer) => string,
 *   oldBytes: (p: string) => any, disk: (p: string) => any, attributesOf: (paths: string[]) => Map<string, any> }} k
 * @param {Map<string, Buffer | null>} named
 */
export function commitPlan(repo, { files, digest, oldBytes, disk, attributesOf }, named) {
  /** @type {string[]} */
  const committed = [];
  /** @type {string[]} */
  const written = [];
  const agreedSha = (/** @type {string} */ p) => files.get(p)?.sha ?? 'absent';
  for (const [p, b] of named) {
    const changesTree = (b === null ? 'absent' : digest(p, b)) !== agreedSha(p);
    const d = disk(p);
    const sameOnDisk = b === null ? d === null : Buffer.isBuffer(d) && d.equals(b);
    if (changesTree) committed.push(p);
    if (changesTree || !sameOnDisk) written.push(p);
  }
  const notAgree = written.length ? placeNotAgreeReason(repo, written, attributesOf(written)) : null;
  if (notAgree !== null || committed.length === 0 || gitInProgress(repo)) return { commit: null, not_agree: notAgree };
  const branch = branchOf(headRefSeen(repo));
  if (branch === null) return { commit: null, not_agree: null };
  committed.sort(cmpBytes);
  const isPage = (/** @type {string} */ p) => {
    const b = named.get(p) ?? oldBytes(p);
    return Buffer.isBuffer(b) && isView(b);
  };
  return { commit: { branch, subject: commitSubject(committed, isPage), repository: repo.sub ? repo.top : null }, not_agree: null };
}

/**
 * The blobs of the person's index for the paths given (paths from the root): path -> blob id; null where git lists
 * none (`ls-files -s -z`, read from the table of I.3.5).
 * @param {any} repo @param {string[]} paths
 * @returns {Map<string, string> | null}
 */
function indexEntries(repo, paths) {
  const prefix = repo.sub ? `${repo.sub}/` : '';
  const wanted = new Set(paths);
  // Avoid passing per-file pathspecs on argv (Windows CreateProcessW 32 KB limit on large folders).
  const r = repo.session.sync(['ls-files', '-s', '-z', ...(repo.sub ? ['--', `:(literal)${repo.sub}`] : [])], { encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  const index = new Map();
  for (const cell of r.stdout.split('\0')) {
    const m = /^\d+ ([0-9a-f]+) \d+\t(.*)$/s.exec(cell);
    if (m && m[2].startsWith(prefix)) {
      const rel = m[2].slice(prefix.length);
      if (wanted.has(rel)) index.set(rel, m[1]);
    }
  }
  return index;
}

/**
 * The first named path, in the order of bytes, whose entry in the person's index is neither the blob of `HEAD` nor the
 * blob `keep` would write (I.3.5, What a repository adds to keep): `<path> (staged)`, the argument of R05 `also
 * changed on the disk`; null where there is none. A path with no entry, or one listed absent with none, stands as
 * `HEAD` does. An index git does not list is no fault found: null.
 * @param {any} repo @param {{ files: Map<string, {sha: string}>, digest: (p: string, b: Buffer) => string }} k
 * @param {Map<string, Buffer | null>} named
 */
export function stagedPath(repo, { files, digest }, named) {
  const paths = [...named.keys()].sort(cmpBytes);
  const index = paths.length ? indexEntries(repo, paths) : null;
  if (index === null) return null;
  for (const p of paths) {
    const entry = index.get(p) ?? 'absent';
    const head = files.get(p)?.sha ?? 'absent';
    const b = named.get(p);
    const proposed = b === null || b === undefined ? 'absent' : digest(p, b);
    if (entry !== head && entry !== proposed) return `${p} (staged)`;
  }
  return null;
}

/**
 * The state line `agreed-outside-base`: the commits after the last commit that carries a `Base-Kept` trailer that
 * touch a path of `agreed` (paths from the root), counted by `rev-list`; arguments the number, then that commit where
 * there is one. Null where none touches it, or where `HEAD` carries the trailer itself (`headWitness`), which needs no
 * call. A path that holds a line feed cannot stand on a line of `--stdin`: its folder is named instead, so the count
 * can only grow, never miss a commit. A count git does not give is said in a line with no id, never taken for none.
 * @param {any} repo @param {string | null} headWitness @param {Iterable<string>} agreed
 */
function outsideBaseLine(repo, headWitness, agreed) {
  if (headWitness) return null;
  const paths = [...agreed];
  if (!paths.length) return null;
  const unverified = { id: null, line: 'agreed outside base not verified: git rev-list gave no count' };
  const last = repo.session.sync(['rev-list', '-1', '--grep=^Base-Kept: ', '--end-of-options', 'HEAD'], { encoding: 'utf8' });
  if (last.error || last.status !== 0) return unverified;
  const trailer = last.stdout.trim();
  const spec = (/** @type {string} */ p) => {
    const at = repo.sub ? `${repo.sub}/${p}` : p;
    const cut = at.includes('\n') ? at.lastIndexOf('/', at.indexOf('\n')) : at.length;
    return `:(literal)${cut > 0 ? at.slice(0, cut) : '.'}`;
  };
  const input = ['HEAD', ...(trailer ? [`^${trailer}`] : []), '--', ...new Set(paths.map(spec))].join('\n');
  const r = repo.session.sync(['rev-list', '--count', '--stdin'], { input: `${input}\n`, encoding: 'utf8' });
  if (r.error || r.status !== 0) return unverified;
  const n = Number(r.stdout.trim());
  if (!Number.isSafeInteger(n)) return unverified;
  if (n === 0) return null;
  const args = trailer ? [String(n), trailer] : [String(n)];
  return { id: 'agreed-outside-base', line: `agreed outside base: ${args.join(', ')}`, arguments: args };
}

/**
 * The state lines of the repository itself: `busy`, once per lock file of git that stands (`index.lock`, `HEAD.lock`,
 * the `.lock` of the ref of `HEAD`), as the plain binding gives `kept.lock`; and, where `agreed` is given (the calls
 * that carry it: `check` and `change`), `agreed-outside-base`.
 * @param {any} repo @param {{ headWitness?: string | null, agreed?: Iterable<string> | null }} [opts]
 */
export function repositoryLines(repo, { headWitness = null, agreed = null } = {}) {
  /** @type {Array<{ id: string | null, line: string, arguments?: string[] }>} */
  const out = [];
  const outside = agreed ? outsideBaseLine(repo, headWitness, agreed) : null;
  if (outside) out.push(outside);
  for (const f of standingLocks(repo, headRefSeen(repo))) out.push({ id: 'busy', line: `busy: ${f}` });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The store of the git binding, for the steps of src/core/consent.mjs.

/**
 * @param {object} repo openRepository's answer
 * @param {{ timeLimits?: { lock: number }, now?: () => string }} opts
 */
export function gitStore(repo, { now = () => new Date().toISOString() } = {}) {
  const S = repo.side;
  const { autocrlf, eol: coreEol } = repoConfig(repo);
  // The attributes of the paths of HEAD and of the paths a call names are read together, by one call of git.
  const attrCache = new Map();
  /** The attributes of the paths not read yet, deduplicated and read by one call of git. @param {Iterable<string>} paths */
  const readAttrs = (paths) => {
    const missing = [...new Set(paths)].filter((p) => !attrCache.has(p));
    if (!missing.length) return;
    for (const [q, a] of readAttributes(repo, missing)) attrCache.set(q, a);
  };
  const attrsOf = (/** @type {string} */ p) => {
    if (!attrCache.has(p)) readAttrs([p, ...headFiles.keys()]);
    return attrCache.get(p) || {};
  };
  /** @type {Map<string, { sha: string, mode: string }>} */
  let headFiles = new Map();
  // The blob ids the object store holds for certain: those of HEAD, of its parent, and those this keep wrote.
  const known = new Set();
  /** @type {Map<string, Buffer | null>} */
  const blobCache = new Map();
  /** @type {Map<string, string>} */
  const digestCache = new Map();
  /** The bytes of blobs, those not read yet read by one call of git, each kept for the rest of the call. @param {string[]} shas */
  const blobsOf = (shas) => {
    const wanted = [...new Set(shas)].filter((sha) => !blobCache.has(sha));
    if (wanted.length) {
      const got = readBlobs(repo, wanted);
      for (const w of wanted) blobCache.set(w, got.get(w) ?? null);
    }
    return blobCache;
  };
  // The blobs of HEAD that a stored form or a pointer may need are read at the first need, all by one call of git.
  const headBlob = (/** @type {string} */ p) => {
    if (!headFiles.has(p)) return null;
    const sha = headFiles.get(p).sha;
    if (!blobCache.has(sha)) blobsOf([...headFiles].filter(([q, f]) => !blobCache.has(f.sha) && (q === p || isLfs(q) || ruleOf(attrsOf(q), autocrlf) === 3)).map(([, f]) => f.sha));
    return blobCache.get(sha) ?? null;
  };
  const headHasCrlf = (/** @type {string} */ p) => () => {
    const b = headBlob(p);
    return b !== null && hasCrlf(b) && !isBinary(b);
  };
  const isLfs = (/** @type {string} */ p) => attrsOf(p).filter === 'lfs';
  const topPath = (/** @type {string} */ p) => (repo.sub ? `${repo.sub}/${p}` : p);
  /** The bytes git stores for bytes at a path: their stored form, or the pointer of an LFS path whose HEAD holds one. */
  const storedBytes = (/** @type {string} */ p, /** @type {Buffer} */ bytes) => {
    const b = Buffer.from(bytes);
    if (isLfs(p)) {
      const head = headBlob(p);
      if (head !== null && lfsPointer(head)) return pointerText(b);
    }
    return storedForm(b, attrsOf(p), autocrlf, headHasCrlf(p));
  };
  const stored = (/** @type {string} */ p, /** @type {Buffer} */ bytes) => storedForm(Buffer.from(bytes), attrsOf(p), autocrlf, headHasCrlf(p));
  const digest = (/** @type {string} */ p, /** @type {Buffer} */ bytes) => blobId(storedBytes(p, bytes), repo.format);
  const useHead = (/** @type {any} */ K) => {
    headFiles = K ? K.files : new Map();
    for (const f of headFiles.values()) known.add(f.sha);
  };
  const readHeadInto = (/** @type {string} */ which) => {
    const h = readHead(repo, which);
    if (h === null) return { id: 'none', K: null };
    if (h.unreadable) return { id: 'unreadable', K: null, unreadable: h.unreadable };
    return { id: h.id, K: h };
  };
  const remarksOf = (/** @type {string[]} */ paths) => {
    readAttrs(paths);
    const out = [];
    for (const p of paths) {
      const a = attrsOf(p);
      for (const k of ['filter', 'ident', 'working-tree-encoding']) {
        const v = a[k];
        if (v && v !== 'unspecified' && v !== 'unset' && !(k === 'filter' && v === 'lfs')) out.push(`kept state not verified: ${k}=${v}`);
      }
    }
    return out;
  };
  /** The working form of a blob of a path, or null where its bytes cannot be had. @param {string} p @param {Buffer | null} b */
  const working = (p, b) => {
    if (b === null) return null;
    const ptr = isLfs(p) ? lfsPointer(b) : null;
    if (!ptr) return workingForm(b, attrsOf(p), { autocrlf, coreEol });
    const f = join(repo.gitDir, 'lfs', 'objects', ptr.oid.slice(0, 2), ptr.oid.slice(2, 4), ptr.oid);
    try {
      const bytes = readFileSync(f);
      return createHash('sha256').update(bytes).digest('hex') === ptr.oid ? bytes : null;
    } catch {
      return null; // agreed bytes missing: `lfs.storage` is not read
    }
  };

  const store = {
    kind: 'git',
    side: S,
    objDir: join(repo.gitDir, 'objects'),
    repo,
    digest,
    /** The SHA-256 of the bytes git stores for bytes at a path: the digest of a witness. */
    witnessDigest: (/** @type {string} */ p, /** @type {Buffer} */ bytes) => createHash('sha256').update(storedBytes(p, bytes)).digest('hex'),
    /**
     * The SHA-256 of the stored bytes of blobs, by blob id, those not given in `have` nor met before read by one call
     * of git, each kept for the rest of the call; a blob git does not give is absent.
     * @param {Iterable<string>} shas @param {Map<string, string>} [have]
     */
    blobDigests: (shas, have = new Map()) => {
      for (const [sha, d] of have) digestCache.set(sha, d);
      const out = new Map(have);
      const blobs = blobsOf([...shas].filter((sha) => !out.has(sha) && !digestCache.has(sha)));
      for (const sha of shas) {
        if (out.has(sha)) continue;
        if (!digestCache.has(sha) && blobs.get(sha)) digestCache.set(sha, createHash('sha256').update(/** @type {Buffer} */ (blobs.get(sha))).digest('hex'));
        if (digestCache.has(sha)) out.set(sha, digestCache.get(sha));
      }
      return out;
    },
    readAttributesOf: readAttrs,
    useHead,
    remarksOf,
    /** The attributes of paths, read with those of HEAD by one call of git. @param {string[]} paths */
    attributesOf: (paths) => {
      readAttrs(paths);
      return new Map(paths.map((p) => [p, attrCache.get(p) || {}]));
    },
    // Objects are git's: the port counts each call of git as one act, so a crash test can stop before any of them. A
    // blob of HEAD, of its parent or written by this keep stands in the object store and asks no call.
    isObject: (fs, p, bytes) => {
      const id = digest(p, bytes);
      if (known.has(id)) return true;
      return fs.git('cat-file -e', () => {
        const r = repo.session.sync(['cat-file', '-e', '--end-of-options', id]);
        return !r.error && r.status === 0;
      });
    },
    readObject: (fs, p, sha) => (blobCache.has(sha) ? working(p, blobCache.get(sha) ?? null) : fs.git('cat-file blob', () => working(p, blobsOf([sha]).get(sha) ?? null))),
    /** The blobs a placing will read, those not read yet read by one call of git, so that it reads none per path. */
    readAhead: (/** @type {any} */ fs, /** @type {string[]} */ shas) => {
      const wanted = [...new Set(shas)].filter((sha) => !blobCache.has(sha));
      if (wanted.length) fs.git('cat-file blob', () => blobsOf(wanted));
    },
    /** The blobs of HEAD of paths whose bytes a call will ask, read by one call of git. @param {string[]} shas */
    readBlobsOf: (shas) => { blobsOf(shas); },
    pointerId: (fs) => fs.git('read the pointer', () => readPointer(repo).id),
    pointerOf: (fs) => fs.git('read the pointer', () => readPointer(repo)),
    headSteps: (a, next) => ({
      [a](L, fs) {
        const h = fs.git('read HEAD', () => {
          const read = readHeadInto('HEAD');
          if (read.unreadable) return read;
          useHead(read.K);
          // The attributes of the paths the call digests, with those of HEAD, by one call of git: a path digested
          // first would otherwise read its own.
          if (L.names.length) readAttrs([...headFiles.keys(), ...L.names]);
          return read;
        });
        L.headId = h.id;
        L.K = h.K;
        if (h.unreadable) L.unreadable = h.unreadable;
        return next;
      },
    }),
    // The finish reads the state its agreement replaced, then gives the person's index the entries of the agreement
    // where they still stand as the replaced state had them (a keep cut between its commit and that index).
    prevSteps: (a, next) => ({
      [a](L, fs) {
        const h = L.K.previous ? fs.git('read parent', () => readHead(repo, L.K.previous)) : null;
        L.prev = h && !h.unreadable ? h : { files: new Map(), unknown: Boolean(L.K.previous) };
        for (const f of L.prev.files.values()) known.add(f.sha);
        return L.prev.unknown ? next : 'gFinishIndex';
      },
      gFinishIndex(L, fs) {
        const all = [...new Set([...L.K.files.keys(), ...L.prev.files.keys()])].filter((p) => L.K.files.get(p)?.sha !== L.prev.files.get(p)?.sha);
        restoreIndex(repo, fs, L, { before: L.prev.files, after: L.K.files, paths: all });
        return next;
      },
    }),
    // K' holds, for each named path, the id of the blob of its stored form (written at gObj, or computed where the
    // commit is left to git), with the mode it has in K or on the disk.
    applyNamed: (L) => {
      const files = new Map(L.K ? L.K.files : []);
      for (const [p, b] of L.P) {
        if (b === null) files.delete(p);
        else files.set(p, { sha: (L.blobs && L.blobs[p]) || digest(p, b), mode: files.has(p) ? files.get(p).mode : modeOnDisk(repo, p) });
      }
      return { files, witness: L.w, previous: L.headId === 'none' ? null : L.headId, date: now() };
    },
    extraSteps: null,
    beforeObjects: (L) => {
      if (L.unreadable) return 'gUnreadable';
      return L.notAgreed ? 'placeOnly' : 'gObj';
    },
    commitSteps: (a, next, abort) => ({
      gUnreadable(L) {
        return abort(L, 'not read', L.unreadable);
      },
      // Objects: the stored form of each named text, written with no filter by one call of git whatever their number.
      // A text whose blob the object store holds already (a page written again as it stands) is not written again.
      gObj(L, fs) {
        const { session, format } = /** @type {any} */ (repo);
        L.blobs = {};
        /** @type {Map<string, Buffer>} */
        const lacking = new Map();
        let first = null;
        for (const p of L.names) {
          const t = L.P.get(p);
          if (t === null) continue;
          const bytes = stored(p, t);
          L.blobs[p] = blobId(bytes, format);
          if (known.has(L.blobs[p]) || lacking.has(L.blobs[p])) continue;
          lacking.set(L.blobs[p], bytes);
          first ??= p;
        }
        if (lacking.size === 0) return 'pend';
        const r = fs.git('unpack-objects', () => session.sync(['unpack-objects', '-q'], { input: packOfBlobs([...lacking.values()], format), write: true, encoding: 'utf8' }));
        if (r.error || r.status !== 0) return abort(L, 'not written', first);
        for (const id of lacking.keys()) known.add(id);
        return 'pend';
      },
      // The commit starts here: an operation of git in progress, a detached HEAD, then the lock files of git.
      [a](L, fs) {
        const busy = gitInProgress(repo);
        if (busy) return abort(L, 'busy', join(repo.gitDir, busy));
        const ref = fs.git('symbolic-ref', () => headRef(repo));
        if (ref === null) return abort(L, 'detached HEAD', null);
        L.ref = ref;
        return 'gLocks';
      },
      // A lock file of git that stands is waited for, `lock_time_limit` seconds, then R05 `busy`: the person's index
      // and the ref are git's to lock; `keep` acquires `index.lock` right before `update-ref` (gLockIndex) so the
      // lock window stays minimal while still spanning `update-ref` through `gPersonIndex`.
      // `kept.lock` of the side store too: a tool's run, an undo or a return holds it until it has placed.
      /** @param {any} L @param {any} fs */
      gLocks(L, fs) {
        const standing = [...(existsSync(join(S, 'kept.lock')) ? [join(S, 'kept.lock')] : []), ...standingLocks(repo, L.ref)];
        if (standing.length) return fs.wait(L, 'lock') ? 'gLocks' : abort(L, 'busy', standing[0]);
        delete L.lockDeadline; // the wait of update-ref, below, has its own limit
        return 'gReadTree';
      },
      /** @param {any} L @param {any} fs */
      gReadTree(L, fs) {
        L.index = join(S, `index.${L.who}`);
        const r = fs.git('read-tree', () => repo.session.sync(L.headId === 'none' ? ['read-tree', '--empty'] : ['read-tree', '--end-of-options', L.headId], { env: { GIT_INDEX_FILE: L.index }, encoding: 'utf8' }));
        if (r.error || r.status !== 0) return abort(L, 'not written', 'git read-tree');
        return 'gIndex';
      },
      gIndex(L, fs) {
        const lines = L.names.map((p) => {
          const t = L.P.get(p);
          if (t === null) return `0 ${'0'.repeat(repo.format === 'sha256' ? 64 : 40)}\t${topPath(p)}`;
          const mode = L.K && L.K.files.has(p) ? L.K.files.get(p).mode : modeOnDisk(repo, p);
          return `${mode} ${L.blobs[p]}\t${topPath(p)}`;
        });
        const r = fs.git('update-index', () => updateIndexEntries(repo, lines, { GIT_INDEX_FILE: L.index }, false));
        if (r.error || r.status !== 0) return abort(L, 'not written', 'git update-index');
        return 'gTree';
      },
      gTree(L, fs) {
        const r = fs.git('write-tree', () => repo.session.sync(['write-tree'], { env: { GIT_INDEX_FILE: L.index }, write: true, encoding: 'utf8' }));
        if (r.error || r.status !== 0) return abort(L, 'not written', 'git write-tree');
        L.tree = r.stdout.trim();
        L.newK = store.applyNamed(L);
        if (L.headId !== 'none' && L.tree === L.K.tree) {
          L.sameTree = true; // an unchanged tree makes no commit
          return next;
        }
        return 'gIdent';
      },
      gIdent(L, fs) {
        const r = fs.git('var', () => repo.session.sync(['var', 'GIT_COMMITTER_IDENT'], { encoding: 'utf8' }));
        if (r.error || r.status !== 0) return abort(L, 'no git identity', null);
        return 'gCommit';
      },
      // The message names the paths the commit changes, the subject as `change` printed it (commitPlan).
      gCommit(L, fs) {
        const before = (/** @type {string} */ p) => (L.K && L.K.files.has(p) ? L.K.files.get(p).sha : 'absent');
        const changed = L.names.filter((/** @type {string} */ p) => (L.P.get(p) === null ? 'absent' : L.blobs[p]) !== before(p));
        const committed = changed.length ? changed : L.names;
        const isPage = (/** @type {string} */ p) => {
          const b = L.P.get(p) ?? headBlob(p);
          return Buffer.isBuffer(b) && isView(b);
        };
        const msg = commitMessage(committed, isPage, L.w);
        const args = ['commit-tree', '--no-gpg-sign', ...(L.headId === 'none' ? [] : ['-p', L.headId]), '-F', '-', '--end-of-options', L.tree];
        const r = fs.git('commit-tree', () => repo.session.sync(args, { input: msg, write: true, encoding: 'utf8' }));
        if (r.error || r.status !== 0) return abort(L, 'not written', 'git commit-tree');
        L.newId = r.stdout.trim();
        return 'gLockIndex';
      },
      // X212: acquire `<git-path index>.lock` right before `update-ref` and hold it until `gPersonIndex` installs the
      // updated index (minimal 4-call window; blocks concurrent git index commands across ref+index update).
      gLockIndex(L, fs) {
        const indexLock = `${repo.indexPath || join(repo.gitDir, 'index')}.lock`;
        const acquired = createExclSafe(indexLock, '');
        if (acquired === 'EEXIST') return fs.wait(L, 'lock') ? 'gLockIndex' : abort(L, 'busy', indexLock);
        if (acquired !== 'ok') return abort(L, 'not written', indexLock);
        L.heldIndexLock = indexLock;
        delete L.lockDeadline;
        return 'gRef';
      },
      gRef(L, fs) {
        const old = L.headId === 'none' ? '' : L.headId;
        const r = fs.git('update-ref', () => repo.session.sync(['update-ref', '--end-of-options', 'HEAD', L.newId, old], { write: true, encoding: 'utf8' }));
        if (r.error || r.status !== 0) {
          // X212: after an update-ref error (including killed child), re-read HEAD before deciding the outcome.
          if (readPointer(repo).id === L.newId) { L.agreed = true; return 'gSync'; }
          if (r.error) return abort(L, 'not written', 'git update-ref');
          const lock = /Unable to create '([^\r\n]+\.lock)':/.exec(r.stderr || '');
          if (lock) return fs.wait(L, 'lock') ? 'gRef' : abort(L, 'busy', lock[1]);
          return abort(L, 'changed since shown', 'agreed state');
        }
        L.agreed = true;
        return 'gSync';
      },
      gSync(L, fs) {
        fs.fsync(repo.gitDir);
        return 'gSyncRef';
      },
      // git syncs the file of the ref it renames, not the folder that names it: the commit point is that folder.
      gSyncRef(L, fs) {
        fs.fsync(dirname(join(repo.commonDir || repo.gitDir, ...L.ref.split('/'))));
        return 'gPersonIndex';
      },
      // The person's index takes the entries of the commit before any path is placed, so that a keep cut from here
      // on leaves no index that stages the reversal of its agreement; the finish repeats this step.
      gPersonIndex(L, fs) {
        restoreIndex(repo, fs, L, { before: L.K ? L.K.files : new Map(), after: L.newK.files, paths: L.names });
        return next;
      },
    }),
    afterPlacing: () => 'gEnd',
    // An abort after the temporary index is made removes it before the refusal (commit, step 7).
    abortStep: 'gAbortIndex',
    cleanupFault: (L, fs) => dropIndex(L, fs),
    record: () => ({ binding: 'git', first: firstCommits(repo), shallow: repo.shallow }),
  };
  store.extraSteps = gitEndSteps(repo, store);
  return store;
}

/**
 * The message of the commit of a keep (I.3.5, The commit, step 4): the subject, an empty line, the paths each indented
 * by four spaces, an empty line, then the trailers `Base-Kept` and `Base-Tool`.
 * @param {string[]} committed @param {(p: string) => boolean} isPage @param {string} witness
 */
function commitMessage(committed, isPage, witness) {
  const summary = committed.map((p) => `    ${p}`).join('\n');
  return `${commitSubject(committed, isPage)}\n\n${summary}\n\nBase-Kept: ${witness}\nBase-Tool: ${PROGRAM_VERSION}\n`;
}

/** The mode of a new path: 100755 when the file on the disk is executable, else 100644. */
function modeOnDisk(repo, p) {
  try {
    const st = lstatSync(join(repo.top, ...(repo.sub ? repo.sub.split('/') : []), ...p.split('/')));
    return process.platform !== 'win32' && (st.mode & 0o111) !== 0 ? '100755' : '100644';
  } catch {
    return '100644';
  }
}

/** The root commits of the history, sorted: the key of a repository in the user record. */
export function firstCommits(repo) {
  const r = repo.session.sync(['rev-list', '--max-parents=0', '--end-of-options', 'HEAD'], { encoding: 'utf8' });
  return r.error || r.status !== 0 ? [] : r.stdout.split('\n').filter(Boolean).sort(cmpBytes);
}

/** The root commits as a lookup reads them, once per repository opened: a lookup writes no commit. @param {any} repo */
export function firstCommitsSeen(repo) {
  if (!repo.first) repo.first = firstCommits(repo);
  return repo.first;
}

/** The temporary index and held index.lock of a keep removed, where made. @param {any} L @param {any} fs */
function dropIndex(L, fs) {
  if (L.heldIndexLock) {
    unlinkSafe(L.heldIndexLock);
    L.heldIndexLock = null;
  }
  if (!L.index) return;
  fs.git('remove the temporary index', () => {
    unlinkSafe(L.index);
  });
}

/**
 * The two calls a person runs where the commit is git's own (I.3.5, Placed, not agreed): `git add --intent-to-add`
 * for the new paths, left out where none is new, then `git commit --only` with the message written to a file of the
 * side store. The program runs neither. A message file that cannot be written leaves no call: null.
 * @param {any} repo @param {any} store @param {any} L
 * @returns {string[][] | null}
 */
function personCommands(repo, store, L) {
  const before = (/** @type {string} */ p) => (L.prev && L.prev.files && L.prev.files.has(p) ? L.prev.files.get(p).sha : 'absent');
  const after = (/** @type {string} */ p) => (L.P.get(p) === null ? 'absent' : store.digest(p, L.P.get(p)));
  const changed = L.names.filter((/** @type {string} */ p) => after(p) !== before(p));
  const committed = changed.length ? changed : L.names;
  const isPage = (/** @type {string} */ p) => Buffer.isBuffer(L.P.get(p)) && isView(L.P.get(p));
  const file = join(repo.side, `message.${L.who}`);
  try {
    writeAtomicVerified(file, commitMessage(committed, isPage, L.w));
  } catch {
    return null;
  }
  const added = committed.filter((/** @type {string} */ p) => before(p) === 'absent' && L.P.get(p) !== null);
  return [
    ...(added.length ? [['git', 'add', '--intent-to-add', '--', ...added]] : []),
    ['git', 'commit', '--only', '--cleanup=verbatim', '-F', file, '--', ...committed],
  ];
}

/**
 * The person's index after a commit of a keep (I.3.5, The commit, step 6): each path of `paths` whose entry still
 * stands as `before` had it (the blob of the replaced state, or no entry where it held none) takes the entry of
 * `after`; an entry the person staged since, or one in conflict, stays. Read and written in one act of the port; run
 * again, it changes nothing. A failure leaves the commit standing, with a remark that names the call that repairs it.
 * @param {any} repo @param {any} fs @param {any} L
 * @param {{ before: Map<string, { sha: string, mode: string }>, after: Map<string, { sha: string, mode: string }>, paths: string[] }} change
 */
function restoreIndex(repo, fs, L, { before, after, paths }) {
  if (!paths.length) return;
  const prefix = repo.sub ? `${repo.sub}/` : '';
  const zero = '0'.repeat(repo.format === 'sha256' ? 64 : 40);
  const ok = fs.git('update the index', () => {
    // Avoid passing per-file pathspecs on argv (Windows CreateProcessW 32 KB limit on large folders).
    const r = repo.session.sync(['ls-files', '-v', '-s', '-z', ...(repo.sub ? ['--', `:(literal)${repo.sub}`] : [])], { encoding: 'utf8' });
    if (r.error || r.status !== 0) return false;
    /** @type {Map<string, string>} */
    const entries = new Map();
    /** @type {Set<string>} */
    const skipWorktree = new Set();
    for (const cell of r.stdout.split('\0')) {
      const m = /^([A-Za-z?]) \d+ ([0-9a-f]+) (\d)\t(.*)$/s.exec(cell);
      if (!m || !m[4].startsWith(prefix)) continue;
      const rel = m[4].slice(prefix.length);
      if (m[1] === 'S') skipWorktree.add(rel);
      entries.set(rel, m[3] === '0' && !entries.has(rel) ? m[2] : 'conflict');
    }
    const updated = paths.filter((p) => (entries.get(p) ?? 'absent') === (before.get(p)?.sha ?? 'absent') && (entries.get(p) ?? 'absent') !== (after.get(p)?.sha ?? 'absent'));
    if (!updated.length) return true;
    const lines = updated.map((p) => {
      const f = after.get(p);
      return f ? `${f.mode} ${f.sha}\t${prefix}${p}` : `0 ${zero}\t${prefix}${p}`;
    });
    const reSkip = updated.filter((p) => skipWorktree.has(p) && after.has(p)).map((p) => `${prefix}${p}`);
    return writePersonIndex(repo, L, lines, reSkip);
  });
  if (!ok) {
    L.remarks = L.remarks || [];
    L.remarks.push(`the git index was not updated: git reset -q -- ${paths.map((p) => quoteWord(p)).join(' ')}`);
  }
}

/**
 * Entries written into an index by one `update-index -z --add --remove --index-info`, each `<mode> <object>\t<path
 * from the top>` (mode 0 removes the path). Each entry is ended by a NUL, so git takes the path after the tab as it
 * stands: without `-z` it unquotes a path that begins with `"` and writes another path than the one shown.
 * @param {any} repo @param {string[]} entries @param {Record<string, string>} env @param {boolean} write
 */
export function updateIndexEntries(repo, entries, env, write) {
  return repo.session.sync(['update-index', '-z', '--add', '--remove', '--index-info'], { input: entries.map((e) => `${e}\0`).join(''), env, write, encoding: 'utf8' });
}

/** Run `git update-index` (and optional `--skip-worktree` restoration) with optional `GIT_INDEX_FILE`. */
function runUpdateIndex(/** @type {any} */ repo, /** @type {string[]} */ lines, /** @type {string[]} */ reSkip, /** @type {Record<string, string>} */ env = {}) {
  const u = updateIndexEntries(repo, lines, env, true);
  if (u.error || u.status !== 0) return false;
  if (!reSkip.length) return true;
  const sk = repo.session.sync(['update-index', '-z', '--skip-worktree', '--stdin'], { input: reSkip.map((p) => `${p}\0`).join(''), env, write: true, encoding: 'utf8' });
  return !sk.error && sk.status === 0;
}

/** Apply `update-index` lines into the person's index: writes & fsyncs into `L.heldIndexLock`, then renames atomically (X212). */
function writePersonIndex(/** @type {any} */ repo, /** @type {any} */ L, /** @type {string[]} */ lines, /** @type {string[]} */ reSkip = []) {
  if (!L.heldIndexLock) return runUpdateIndex(repo, lines, reSkip);
  const idxPath = repo.indexPath || join(repo.gitDir, 'index');
  const stageIdx = join(repo.side, `pindex.${L.who}`);
  try {
    if (existsSync(idxPath)) writeAtomicVerified(stageIdx, readFileSync(idxPath));
    if (!runUpdateIndex(repo, lines, reSkip, { GIT_INDEX_FILE: stageIdx })) return false;
    writeHeldFileSynced(L.heldIndexLock, readFileSync(stageIdx));
    if (renameSafe(L.heldIndexLock, idxPath) !== 'ok') return false;
    L.heldIndexLock = null;
    fsyncParentSafe(idxPath);
    return true;
  } catch {
    return false;
  } finally {
    unlinkSafe(stageIdx);
    if (L.heldIndexLock) { unlinkSafe(L.heldIndexLock); L.heldIndexLock = null; }
  }
}

/**
 * The steps that end a keep under git: the message of a commit left to git, then the temporary index removed.
 * @param {any} repo @param {any} store
 */
function gitEndSteps(repo, store) {
  return {
    gEnd(/** @type {any} */ L) {
      return L.notAgreed ? 'gMessage' : 'gDropIndex';
    },
    // Placed, not agreed: the message of the commit a person makes, in a file of the side store, and the two calls.
    /** @param {any} L @param {any} fs */
    gMessage(L, fs) {
      L.commands = fs.git('write the message file', () => personCommands(repo, store, L)) ?? [];
      return 'gDropIndex';
    },
    /** @param {any} L @param {any} fs */
    gDropIndex(L, fs) {
      dropIndex(L, fs);
      return 'unPending';
    },
    /** @param {any} L @param {any} fs */
    gAbortIndex(L, fs) {
      dropIndex(L, fs);
      return 'unPending';
    },
  };
}
