// The program's calls of git, every one through gitSync or gitAsync (CONCEPTION 4.2, the git binding). No program
// that the repository or its configuration names is run: no filter, hook, signing program or text converter.
//
// - Each call is `git -C <dir>` with `-c core.hooksPath=<d>`, d an empty folder made for this process outside every
//   folder and git directory, and `-c core.fsmonitor=false`; and, for each hook the configuration names
//   (`hook.<name>.command`, listed once per session before its other calls), `-c hook.<name>.enabled=false`.
// - Every variable `GIT_*` is removed from the environment, with `SSH_ASKPASS` and `DISPLAY`; the program sets
//   `GIT_TERMINAL_PROMPT=0`, `LC_ALL=C` (git speaks English: some answers are told apart by the words it prints) and
//   what a call names (a temporary index, the protocols a fetch allows).
// - Git is found in the caller's PATH, never in the folder read (programs.mjs): a git found at or below that folder is
//   refused with R04 `not read`, `program inside the root: git`; it receives PATH without its empty, relative and
//   inside-root entries, so no program it starts is found in the folder.
// - A call that writes objects or a ref carries `-c core.fsync=objects,reference -c core.fsyncMethod=fsync`.
// - `--end-of-options` stands before the values of every call that takes one.

import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { ArchiveError, checkPackagePaths } from './archive.mjs';
import { RefusalError, refusalWithHint } from './envelope.mjs';
import { resolveRealpath } from './paths.mjs';
import { refusalOfProgram, resolveProgram, runProgramSync } from './programs.mjs';
import { runSubprocess } from './subprocess.mjs';
import { decodeEntryName } from './text.mjs';
import { cmpBytes } from './order.mjs';

/** Threshold above which reading a git revision announces its wait immediately on stderr (X123). */
const GIT_ANNOUNCE_FILES = 200;

/** The variables no call of git receives from the caller: each could point git at another repository or program. */
const DROPPED = (name) => /^GIT_/i.test(name) || name === 'SSH_ASKPASS' || name === 'DISPLAY';

/** The environment of every call of git: the caller's, without the variables above, and with the program's own. */
function gitEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!DROPPED(k)) env[k] = v;
  return { ...env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', ...extra };
}

let hooksDir = null;
/** The empty folder that `core.hooksPath` names on every call: made once per process, removed when it ends. */
function emptyHooksDir() {
  if (hooksDir === null) {
    hooksDir = mkdtempSync(join(tmpdir(), 'base-no-hooks-'));
    const dir = hooksDir;
    process.once('exit', () => rmSync(dir, { recursive: true, force: true }));
  }
  return hooksDir;
}

/** @type {((args: string[]) => void) | null} */
let observer = null;

/**
 * Run `fn` with each call of git it starts told to `onCall`, its arguments as git receives them: how a suite counts
 * the calls of one operation. The program itself never installs one; it is removed when `fn` ends.
 * @template T @param {(args: string[]) => void} onCall @param {() => T} fn @returns {Promise<Awaited<T>>}
 */
export async function observeGitCalls(onCall, fn) {
  if (observer !== null) throw new Error('observeGitCalls: an observer is installed already');
  observer = onCall;
  try {
    return await fn();
  } finally {
    observer = null;
  }
}

/** The one place a call of git is started from, synchronously. @param {string[]} args @param {any} opts @param {string[]} roots */
function runGit(args, opts, roots) {
  observer?.(args);
  return runProgramSync('git', args, opts, roots);
}

const FIXED_OPTIONS = (allowSsh = false) => [
  '-c', `core.hooksPath=${emptyHooksDir()}`, '-c', 'core.fsmonitor=false', '-c', 'protocol.ext.allow=never',
  ...(allowSsh ? [] : ['-c', 'core.sshCommand=false']),
];
/** The options of a call that writes: objects and refs synced (git 2.36 and later). */
const WRITE_OPTIONS = ['-c', 'core.fsync=objects,reference', '-c', 'core.fsyncMethod=fsync'];

/** @typedef {{ hooks: string[], filters: string[], core: { key: string, value: string | null }[] }} ConfigRead */
/** The keys `readConfigKeys` reads: the programs the configuration names, and the two keys of the stored form. */
const CONFIG_KEYS = '^(hook\\..*\\.command|filter\\..*\\.(clean|smudge|process)|core\\.(autocrlf|eol))$';

/** The argument of R04 `not read` for a writing call where git could not list the programs the configuration names. */
export const HOOKS_UNREAD = 'git config: the hooks and filters the configuration names could not be listed';

/**
 * The keys of the configuration the program reads, in one `config -z --get-regexp`: the hooks
 * (`hook.<name>.command`) and the filter drivers (`filter.<name>.clean`, `smudge`, `process`), which git would run on
 * a file it hashes again, such as a racily clean entry of the person's index when it writes that index, and
 * `core.autocrlf` and `core.eol`, which the git binding reads for the stored form (gitbind.mjs). Each program named is
 * disabled on every later call of the session. None where git lists none (its exit 1); null where the listing fails,
 * which refuses every call that writes and every reading of the stored form. A git older than the key ignores
 * `hook.<name>.enabled` and runs no configured hook either.
 * @param {string} dir @param {string[]} roots @returns {ConfigRead | null}
 */
function readConfigKeys(dir, roots) {
  const r = runGit(['-C', dir, ...FIXED_OPTIONS(), 'config', '-z', '--get-regexp', CONFIG_KEYS], { encoding: 'utf8', env: gitEnv(), timeout: 60000 }, roots);
  if (!r.error && r.status === 1 && r.stdout === '') return { hooks: [], filters: [], core: [] };
  if (r.error || r.status !== 0) return null;
  // Each entry is the key, a line feed and the value, or the key alone for a key written without `=`.
  const entries = r.stdout.split('\0').filter(Boolean).map((cell) => {
    const nl = cell.indexOf('\n');
    return nl === -1 ? { key: cell, value: null } : { key: cell.slice(0, nl), value: cell.slice(nl + 1) };
  });
  const names = (/** @type {RegExp} */ re) => [...new Set(entries.map((e) => re.exec(e.key)?.[1]).filter((n) => n !== undefined && n !== ''))].sort(cmpBytes);
  return {
    hooks: names(/^hook\.(.*)\.command$/i),
    filters: names(/^filter\.(.*)\.(?:clean|smudge|process)$/i),
    core: entries.filter((e) => /^core\.(?:autocrlf|eol)$/i.test(e.key)),
  };
}

/** The options that disable the programs a configuration names. @param {{ hooks: string[], filters: string[] }} programs */
const disabling = ({ hooks, filters }) => [
  ...hooks.flatMap((name) => ['-c', `hook.${name}.enabled=false`]),
  ...filters.flatMap((name) => ['-c', `filter.${name}.clean=`, '-c', `filter.${name}.smudge=`, '-c', `filter.${name}.process=`, '-c', `filter.${name}.required=false`]),
];

/**
 * A session of git calls on one folder: the configured programs are listed once, before the first call that could run
 * one (`version` runs none), and every call carries the options above. `roots` are the folders no program may be
 * found in (by default `dir`); `programs`, the listing of a session on the same repository, spares its listing again.
 * @param {string} dir @param {{ roots?: string[], programs?: ConfigRead | null, allowSsh?: boolean }} [opts]
 */
export function gitSession(dir, { roots = [dir], programs = undefined, allowSsh = false } = {}) {
  /** @type {ConfigRead | null | undefined} */
  let listed = programs;
  const programsOf = () => {
    if (listed === undefined) listed = readConfigKeys(dir, roots);
    return listed;
  };
  const argv = (/** @type {string[]} */ args, /** @type {boolean} */ write) => {
    const known = args[0] === 'version' && !write ? { hooks: [], filters: [] } : programsOf();
    if (known === null && write) throw new RefusalError('R04', 'not read', HOOKS_UNREAD);
    return ['-C', dir, ...FIXED_OPTIONS(allowSsh), ...disabling(known ?? { hooks: [], filters: [] }), ...(write ? WRITE_OPTIONS : []), ...args];
  };
  return {
    dir,
    /** The hooks the configuration names, sorted; null where git could not list them. */
    get hooks() {
      return programsOf()?.hooks ?? null;
    },
    /** The entries of `core.autocrlf` and `core.eol`, in the order git gives them; null where git could not list them. */
    get coreEntries() {
      return programsOf()?.core ?? null;
    },
    /** A session on another folder of the same repository, with the programs this one listed. @param {string} other */
    at(other) {
      return gitSession(other, { roots, programs: programsOf() });
    },
    /** A call to its end: spawnSync's answer (`error`, `status`, `stdout`, `stderr`). */
    sync(args, { input, env = {}, write = false, encoding, timeout = 60000, maxBuffer = 256 * 1024 * 1024 } = {}) {
      return runGit(argv(args, write), { input, encoding, env: gitEnv(env), timeout, maxBuffer }, roots);
    },
    /**
     * A read of the configuration without the program's own `-c` values, for the one key the program sets on every
     * call and must read as the repository has it (`core.hooksPath`). A read of the configuration runs no program.
     */
    raw(args) {
      return runGit(['-C', dir, ...args], { env: gitEnv(), timeout: 60000 }, roots);
    },
    /** A call in a process group of its own, stopped at its time limit (subprocess.mjs). */
    async(args, { input = null, env = {}, write = false, timeoutMs = 60000 } = {}) {
      const words = argv(args, write);
      observer?.(words);
      return runSubprocess(['git', ...words], { cwd: dir, root: roots[0] ?? dir, input, env: gitEnv(env), timeoutMs });
    },
  };
}

/**
 * The argument of a read that git could not give: the read itself, and where the output of git was over the buffer the
 * program keeps for it, that limit (`over 64 MiB of output`), which is no failure of git and asks another repair.
 * @param {string} what @param {{ error?: any }} r @param {number} maxBuffer
 */
export function gitReadFailure(what, r, maxBuffer) {
  return r.error?.code === 'ENOBUFS' ? `${what}: over ${Math.round(maxBuffer / (1024 * 1024))} MiB of output` : what;
}

/** The only addresses of a package that git is handed: strictly `https://` and `ssh://`. */
export const ALLOWED_REPO_RE = /^(?:https:\/\/|ssh:\/\/)/;

/**
 * Whether `repo` is an allowed package repository URL: `https://` or `ssh://`, with no secret in it. The address is
 * written in `packages.md`, printed, agreed and committed, so an `https://` address carries no user or password (an
 * `@` or `\` before its path, which another parser could read as one, counts as one) and an `ssh://` address no
 * password; a credential helper or an SSH key gives git what it needs.
 * @param {string} repo
 */
export function isAllowedRepo(repo) {
  if (!ALLOWED_REPO_RE.test(repo)) return false;
  let url;
  try {
    url = new URL(repo);
  } catch {
    return false;
  }
  if (url.password !== '') return false;
  if (url.protocol === 'ssh:') return true;
  const authority = repo.slice('https://'.length).split('/')[0];
  return url.username === '' && !/[@\\]/.test(authority);
}

/**
 * A tag that git reads as one name of a reference, never as an option, a refspec (a `:` would add a destination that
 * writes a reference into the repository) or a revision expression: the rules of git for a name of a reference, and
 * no space, no control character and no character that git reads as a pattern.
 */
export function isValidGitTagName(tag) {
  if (typeof tag !== 'string' || !tag || tag.length > 256) return false;
  if (tag.startsWith('-') || tag.startsWith('/') || tag.endsWith('/') || tag.endsWith('.')) return false;
  if (tag.includes(':') || tag.includes('..') || tag.includes('@{') || tag.includes('//') || tag.includes('\\')) return false;
  if (/[\x00-\x20\x7f~^?*[\]]/.test(tag)) return false;
  for (const seg of tag.split('/')) {
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.') || seg.endsWith('.lock')) return false;
  }
  return true;
}

/**
 * `git rev-parse --show-toplevel` in `dir`, as spawnSync answers it (`error`, `status`, `stdout`, `stderr`): one call,
 * the only one `why` makes outside a repository. It carries the fixed options and the scrubbed environment, and lists
 * no configured hook first, since `rev-parse` runs none: a session lists them before the calls that follow it.
 */
export function revParseTopLevel(dir) {
  return runGit(['-C', dir, ...FIXED_OPTIONS(), 'rev-parse', '--show-toplevel'], { encoding: 'utf8', env: gitEnv(), timeout: 60000 }, [dir]);
}

/**
 * Whether `dir` lies in the work tree of a Git repository, as git says, by the one call above. Every other answer (git
 * absent, no repository, a bare repository, git failing or running past its time) is false.
 */
export function isInRepository(dir) {
  if (!dir) return false;
  const res = revParseTopLevel(dir);
  return !res.error && res.status === 0 && res.stdout.trim() !== '';
}

/**
 * The blobs that `git cat-file --batch` wrote for `blobs` (`{ path, hash }`, in the order they were asked), as a map
 * from path to bytes. An answer of any other shape calls `fail`, which throws the refusal of the caller.
 */
export function readCatFileBatch(buf, blobs, fail) {
  const files = new Map();
  let offset = 0;
  for (const b of blobs) {
    const nl = buf.indexOf(0x0a, offset);
    if (nl === -1) fail();
    const header = buf.subarray(offset, nl).toString('utf8');
    const parts = header.split(' ');
    if (parts.length < 3 || parts[1] !== 'blob' || !/^(?:0|[1-9]\d*)$/.test(parts[2])) {
      fail();
    }
    const size = Number(parts[2]);
    const start = nl + 1;
    const end = start + size;
    if (!Number.isSafeInteger(size) || end >= buf.length || buf[end] !== 0x0a) {
      fail();
    }
    files.set(b.path, Buffer.from(buf.subarray(start, end)));
    offset = end + 1; // git ends each blob with one line feed of its own
  }
  return files;
}

/**
 * Fetch one tag of a repository and read the tree of the tag, or of one folder of it (`.` for the whole tree):
 * `{ files, other, commit }`, where `commit` is the commit the tag names, `files` maps each path of a regular file to its
 * bytes and `other` lists the paths of the entries that are no regular file (a symbolic link, a submodule). Paths
 * are relative to the folder read; an entry at or below a dot name is left out. What git writes on its standard
 * error while it fetches is passed on. Any failure, and any answer of another shape, calls `fail`, which throws the
 * refusal of the caller. Nothing is written in the folder, nor in the repository that holds it: the tag is fetched,
 * one commit deep, into a bare repository made for the call in the temporary folder and removed at its end, so the
 * holder's store never takes the publisher's history, and a fetch of the person at the same moment (which writes
 * FETCH_HEAD) cannot make the call pin another commit.
 */
/** Protocol options for `fetchTagTree`: strictly `https` and `ssh`. */
function fetchProtocolConfig() {
  return {
    protoOpts: [
      '-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always', '-c', 'protocol.ssh.allow=always',
      '-c', 'fetch.fsckObjects=true',
    ],
    env: { GIT_ALLOW_PROTOCOL: 'https:ssh' },
  };
}

/** The id of the tree of a fetched commit or of one folder of it, or null where the commit holds no such folder. */
async function fetchedTreeSha(/** @type {(args: string[]) => Promise<any>} */ git, /** @type {string} */ commitSha, /** @type {string} */ folder) {
  const treeRes = await git(['rev-parse', '--verify', '--end-of-options', folder === '.' ? `${commitSha}^{tree}` : `${commitSha}:${folder}`]);
  return treeRes.started && treeRes.code === 0 ? treeRes.stdout.toString('utf8').trim() : null;
}

export async function fetchTagTree(rootDir, { repo, tag, folder, timeoutMs }, fail) {
  const { protoOpts, env } = fetchProtocolConfig();
  const refused = refusalOfProgram('git', resolveProgram('git', [rootDir]));
  if (refused !== null) throw refused;
  if (!isValidGitTagName(tag) || repo.startsWith('-') || !isAllowedRepo(repo)) fail();
  const scratch = mkdtempSync(join(tmpdir(), 'base-fetch-'));
  try {
    const made = gitSession(scratch, { roots: [rootDir], allowSsh: true }).sync(['init', '--bare', '-q'], { write: true });
    if (made.error || made.status !== 0) fail();
    const session = gitSession(scratch, { roots: [rootDir], allowSsh: true });
    const git = (/** @type {string[]} */ args, /** @type {string | null} */ input = null) => session.async(args, { input, env, timeoutMs, write: true });
    const ref = `refs/base/fetch-${randomBytes(16).toString('hex')}`;
    const fRes = await git([...protoOpts, 'fetch', '--depth=1', '--no-tags', '--no-write-fetch-head', '--end-of-options', repo, `+refs/tags/${tag}:${ref}`]);
    if (fRes.stderr.length > 0) process.stderr.write(fRes.stderr);
    if (!fRes.started || fRes.timedOut || fRes.code !== 0) fail();
    const revRes = await git(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]);
    if (!revRes.started || revRes.code !== 0) fail();
    const commitSha = revRes.stdout.toString('utf8').trim();
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commitSha)) fail();
    const treeSha = await fetchedTreeSha(git, commitSha, folder);
    if (treeSha === null) throw new ArchiveError('no folder', folder);
    return { ...(await readFetchedTree(git, commitSha, folder, fail)), commit: commitSha, tree: treeSha, verified: 'tree' };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * The tree of a fetched commit, or of one folder of it, read from the store of the call: `{ files, other }`. A name the
 * folder could not hold apart throws the ArchiveError of `checkPackagePaths`, as the archive path does.
 * @param {(args: string[], input?: string | null) => Promise<any>} git @param {string} commitSha @param {string} folder
 * @param {() => never} fail
 */
async function readFetchedTree(git, commitSha, folder, fail) {
  const lsRes = await git(['ls-tree', '-r', '-z', '--end-of-options', folder === '.' ? commitSha : `${commitSha}:${folder}`]);
  if (!lsRes.started || lsRes.code !== 0) fail();
  const blobs = [];
  const other = [];
  const seen = new Set();
  for (const ent of lsRes.stdout.toString('utf8').split('\0').filter(Boolean)) {
    const tab = ent.indexOf('\t');
    if (tab === -1) fail();
    const meta = ent.slice(0, tab).split(' ');
    if (meta.length < 3) fail();
    const mode = meta[0];
    const hash = meta[2];
    const p = ent.slice(tab + 1);
    const segs = p.split('/');
    if (!p || segs.some((s) => s === '')) fail();
    if (segs.some((s) => s.startsWith('.'))) continue;
    if (seen.has(p)) fail();
    seen.add(p);
    if (mode.startsWith('100')) blobs.push({ path: p, hash });
    else other.push(p);
  }
  checkPackagePaths(seen);

  let files = new Map();
  if (blobs.length > 0) {
    const catRes = await git(['cat-file', '--batch'], blobs.map((b) => b.hash).join('\n') + '\n');
    if (!catRes.started || catRes.code !== 0) fail();
    files = readCatFileBatch(catRes.stdout, blobs, fail);
  }
  return { files, other };
}

/**
 * The tree of a revision, at the path the root has in its repository, as M takes a folder: `{ files, other, dots }`.
 * Git lists the entries and gives the blobs; nothing is checked out. A revision that starts with `-` is refused
 * before git is called, so that it is never read as an option.
 */
/** @param {string} rootDir @param {string} rev @param {string} refArg @param {{ onProgress?: ((p: any) => void) | null }} [opts] */
export function readGitRevTree(rootDir, rev, refArg, { onProgress = null } = {}) {
  if (typeof rev !== 'string' || rev === '' || rev.startsWith('-')) {
    throw new RefusalError('R04', 'not read', refArg);
  }
  // The two usual causes, no repository and no such revision, are told by the words git prints, so git prints them
  // in English; each has its hint, and any other failure of git is refused with none (program §2.4, The refusal
  // register, R04 `not read`).
  const topRes = revParseTopLevel(rootDir);
  if (!topRes.error && topRes.status !== 0 && /not a git repository/i.test(topRes.stderr || '')) {
    throw refusalWithHint('R04', 'not read', refArg, 'hint no repository');
  }
  if (topRes.error || topRes.status !== 0) {
    throw new RefusalError('R04', 'not read', refArg);
  }
  const topDir = resolveRealpath(topRes.stdout.trim());
  const realRoot = resolveRealpath(rootDir);
  const sub = relative(topDir, realRoot).replace(/\\/g, '/');
  const treeSpec = sub === '' || sub === '.' ? rev : `${rev}:${sub}`;

  const session = gitSession(topDir, { roots: [rootDir] });
  const lsMax = 64 * 1024 * 1024;
  const lsRes = session.sync(['-c', 'core.quotePath=false', 'ls-tree', '-r', '-z', '--end-of-options', treeSpec], { maxBuffer: lsMax });
  if (!lsRes.error && lsRes.status !== 0 && /not a valid object name/i.test(String(lsRes.stderr || ''))) {
    throw refusalWithHint('R04', 'not read', refArg, 'hint no revision', { rev });
  }
  if (lsRes.error || lsRes.status !== 0) {
    throw new RefusalError('R04', 'not read', gitReadFailure(refArg, lsRes, lsMax));
  }

  const rawOut = Buffer.isBuffer(lsRes.stdout) ? lsRes.stdout : Buffer.from(lsRes.stdout || '');
  const rawEntries = [];
  let pos = 0;
  while (pos < rawOut.length) {
    const nul = rawOut.indexOf(0x00, pos);
    const end = nul === -1 ? rawOut.length : nul;
    if (end > pos) rawEntries.push(rawOut.subarray(pos, end));
    if (nul === -1) break;
    pos = nul + 1;
  }
  // The entries are taken in the order of the bytes of their stored names: where two names that are no UTF-8
  // decode to one string, the one whose bytes come first is kept (format §3.1, State, and bytes to lines).
  const parsedEntries = rawEntries.map((entBuf) => {
    const tab = entBuf.indexOf(0x09);
    if (tab === -1) throw new RefusalError('R04', 'not read', refArg);
    const meta = entBuf.subarray(0, tab).toString('utf8').split(' ');
    if (meta.length < 3) throw new RefusalError('R04', 'not read', refArg);
    const pathBuf = entBuf.subarray(tab + 1);
    return { mode: meta[0], hash: meta[2], pathBuf, rawKey: pathBuf.toString('hex') };
  });
  parsedEntries.sort((a, b) => Buffer.compare(a.pathBuf, b.pathBuf));

  const blobsToRead = [];
  const seenRawKeys = new Set();
  const seenDecodedPaths = new Set();
  const other = [];
  const dots = [];

  for (const { mode, hash, pathBuf, rawKey } of parsedEntries) {
    if (seenRawKeys.has(rawKey)) throw new RefusalError('R04', 'not read', refArg);
    seenRawKeys.add(rawKey);
    // A path is cut at the byte 0x2f before each segment is decoded, so that no decoding of a segment can ever
    // produce a `/` (format §3.1, State, and bytes to lines).
    const segBufs = [];
    let sStart = 0;
    for (let k = 0; k <= pathBuf.length; k++) {
      if (k === pathBuf.length || pathBuf[k] === 0x2f) {
        segBufs.push(pathBuf.subarray(sStart, k));
        sStart = k + 1;
      }
    }
    if (pathBuf.length === 0 || segBufs.some((sb) => sb.length === 0)) {
      throw new RefusalError('R04', 'not read', refArg);
    }
    const segs = segBufs.map((sb) => decodeEntryName(sb));
    const path = segs.join('/');
    const dotIdx = segs.findIndex((s) => s.startsWith('.'));
    if (dotIdx !== -1) {
      dots.push(segs.slice(0, dotIdx + 1).join('/'));
      continue;
    }
    if (seenDecodedPaths.has(path)) continue;
    seenDecodedPaths.add(path);
    if (mode.startsWith('100')) {
      blobsToRead.push({ path, hash });
    } else {
      other.push(path);
    }
  }

  let files = new Map();
  if (blobsToRead.length > 0) {
    if (blobsToRead.length > GIT_ANNOUNCE_FILES) {
      const msg = `waiting: reading ${blobsToRead.length} files from git revision ${rev}; do not start a second call.`;
      try { writeSync(2, `${msg}\n`); } catch { /* stderr closed */ }
      if (onProgress) onProgress({ progress: 0, total: blobsToRead.length, message: msg });
    }
    const input = blobsToRead.map((b) => b.hash).join('\n') + '\n';
    // One call of git hands over at most this much; a revision past it is refused with the size named (program §2.1).
    const catMax = 256 * 1024 * 1024;
    const catRes = session.sync(['cat-file', '--batch'], { input, maxBuffer: catMax });
    if (catRes.error || catRes.status !== 0) {
      throw new RefusalError('R04', 'not read', /** @type {any} */ (gitReadFailure(refArg, catRes, catMax)));
    }
    files = readCatFileBatch(catRes.stdout, blobsToRead, () => {
      throw new RefusalError('R04', 'not read', refArg);
    });
  }

  return { files, other, dots: [...new Set(dots)] };
}
