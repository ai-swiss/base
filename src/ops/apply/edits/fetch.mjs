// The edit `fetch`: the files of one tag of a repository become a package of the folder. The package replaces what
// stood at its path, its origin is noted in `packages.md#origin`, and it is pinned.

import { ArchiveError, fetchHttpsArchive } from '../../../core/archive.mjs';
import { RefusalError } from '../../../core/envelope.mjs';
import { fetchTagTree, isAllowedRepo, isValidGitTagName } from '../../../core/git.mjs';
import { digestOfFileList, sha256Hex } from '../../../core/hash.mjs';
import { cmpBytes } from '../../../core/order.mjs';
import { resolveProgram } from '../../../core/programs.mjs';
import { ORIGIN_TABLE, originCells, originFile, originTable } from '../../origin.mjs';
import { note, refuse, refuseAt, refuseNames } from '../change.mjs';
import { joinLinesToBuf, splitFileToLines } from '../lines.mjs';
import { isDotOrEscape } from '../paths.mjs';

// Everything is checked before git is called: the repository, the tag and the folder are also cells of a table, so
// none holds a line ending, and a `|` of the repository or the folder is refused while one of a tag is escaped in its
// cell. An origin table that stands is written by the names of its columns, so one that lacks a column is refused with
// that column named, and a file with no table that the facts hold (none, or one out, as for a key written twice,
// E273) is refused with the table named.
function validate(ed, c) {
  const { before, files } = c;
  const [pkgPath, repo, tag, folder = '.'] = ed.args;
  if (isDotOrEscape(pkgPath)) note(c, ed, 'dot name', pkgPath);
  if (before.isIgnored(pkgPath)) refuseNames(ed, pkgPath);
  if (!isAllowedRepo(repo) || /[\r\n|]/.test(repo)) refuse(ed, 'other kind');
  if (/[\r\n|]/.test(folder)) refuse(ed, 'other kind');
  if (!isValidGitTagName(tag)) refuse(ed, 'other kind');
  if (files.has('packages.md')) {
    const table = before.valid ? originTable(before.facts) : null;
    if (table === null || table.duplicates.length > 0) refuseAt(ed, 'other kind', ORIGIN_TABLE);
    else if (table.missing.length > 0) refuseAt(ed, 'other kind', `${ORIGIN_TABLE} ${table.missing.join(', ')}`);
  }
  c.plan.record(ed, pkgPath, 'packages.md');
}

/**
 * Note where a package comes from: its row of the table `packages.md#origin`, by the names of its columns, in the
 * table of the state before, or in a file this change makes (`c.originMade`), to which a second `fetch` adds its row.
 * `validate` refused every other case, so a file there of another making is a defect, never a place to append to.
 * @param {import('../../origin.mjs').OriginRow} origin @param {any} c
 */
function noteOrigin(origin, c) {
  const { before, files } = c;
  const table = before.pathSet.has('packages.md') ? originTable(before.facts) : null;
  if (table !== null) {
    c.editor.upsertTableRow('packages.md', ORIGIN_TABLE, table.rows, [table.header.indexOf('Path')], originCells(table, origin));
  } else if (c.originMade) {
    const made = splitFileToLines(files.get('packages.md'));
    made.lines.push(/** @type {string} */ (originFile(origin).at(-1)));
    made.eols.push(made.crlf ? '\r\n' : '\n');
    files.set('packages.md', joinLinesToBuf(made.lines, made.crlf, made));
  } else if (files.has('packages.md')) {
    throw new Error('fetch: packages.md stands with no origin table, which validate refuses');
  } else {
    files.set('packages.md', joinLinesToBuf(originFile(origin)));
    c.originMade = true;
  }
}

/**
 * The remark of a tag that the origin table wrote with one commit and that names another now: `[package, tag, commit
 * written, commit fetched]`, or null. Another repository or another tag names another commit as a matter of course,
 * and a fetch without git knows no commit to compare: its tree is checked against the row's instead.
 * @param {import('../../origin.mjs').OriginRow} origin @param {any} c
 * @returns {string[] | null}
 */
function tagMoved(origin, c) {
  if (origin.Commit === '') return null;
  const table = c.before.valid ? originTable(c.before.facts) : null;
  const row = table?.byPath.get(origin.Path);
  const written = row?.cell('Commit');
  if (!row || !written || row.cell('Repository') !== origin.Repository || row.cell('Tag') !== origin.Tag || written === origin.Commit) return null;
  return [origin.Path, origin.Tag, written, origin.Commit];
}

/**
 * The address of the `.tar.gz` archive of a tag, where git is absent: `<repository>/archive/refs/tags/<tag>.tar.gz`,
 * the repository without a final `.git`, each segment of the tag percent-encoded and its `/` kept. A host that serves
 * its archives at another address answers none there, and the fetch is refused.
 * @param {string} repo @param {string} tag
 */
function archiveUrlFor(repo, tag) {
  const clean = repo.replace(/\/$/, '').replace(/\.git$/, '');
  return `${clean}/archive/refs/tags/${tag.split('/').map(encodeURIComponent).join('/')}.tar.gz`;
}

/** Look up an expected Git tree hash in `packages.md#origin` for the same package/repo/tag/folder (X2c, M2). */
function expectedTreeOf(/** @type {any} */ c, /** @type {string} */ pkgPath, /** @type {string} */ repo, /** @type {string} */ tag, /** @type {string} */ folder) {
  const table = c.before.valid ? originTable(c.before.facts) : null;
  const row = table?.byPath.get(pkgPath);
  if (!row || row.cell('Repository') !== repo || row.cell('Tag') !== tag || (row.cell('Folder') || '.') !== folder) return null;
  const tree = row.cell('Tree');
  return tree && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(tree) ? tree : null;
}

/**
 * Fetch one package via git, or via the HTTPS `.tar.gz` archive of its tag when git is absent: `{ files, other,
 * commit, tree, verified }`. The archive names no commit, so `commit` is empty there. A fault of the archive or of a
 * name the folder could not hold is R05 `not fetched` with the line and that cause.
 * @param {string} rootDir @param {{ repo: string, tag: string, folder: string, timeoutMs: number, expectedTree?: string | null }} opts
 * @param {number} lineNo @param {() => never} failFetch
 */
async function fetchSource(rootDir, opts, lineNo, failFetch) {
  const byGit = resolveProgram('git', [rootDir]).fault !== 'not found' || !opts.repo.startsWith('https://');
  try {
    if (byGit) return await fetchTagTree(rootDir, opts, failFetch);
    const arc = await fetchHttpsArchive({ url: archiveUrlFor(opts.repo, opts.tag), folder: opts.folder, expectedTree: opts.expectedTree ?? null, timeoutMs: opts.timeoutMs });
    return { files: arc.files, other: [], commit: '', tree: arc.tree, verified: arc.verified };
  } catch (err) {
    if (err instanceof ArchiveError) throw new RefusalError('R05', 'not fetched', `${lineNo} ${err.archiveCause}`);
    // The archive path reaches the network through the runtime: a failed connection, a timeout or an abort is no
    // archive, as a failed `git fetch` is no commit.
    const name = /** @type {any} */ (err)?.name;
    if (!byGit && (name === 'TypeError' || name === 'AbortError' || name === 'TimeoutError')) return failFetch();
    throw err;
  }
}

async function execute(eds, c) {
  const { before, files, stateObj } = c;
  for (const ed of eds) {
    const [pkgPath, repo, tag, folder = '.'] = ed.args;
    const failFetch = () => { throw new RefusalError('R05', 'not fetched', String(ed.lineNo)); };
    const expectedTree = expectedTreeOf(c, pkgPath, repo, tag, folder);
    const fetched = await fetchSource(stateObj.rootDir, { repo, tag, folder, timeoutMs: (c.config.fetch_time_limit ?? c.config.time_limit) * 1000, expectedTree }, ed.lineNo, failFetch);
    for (const p of fetched.other) c.fetchOtherEntries.push(`${pkgPath}/${p}`);
    for (const p of [...files.keys()]) {
      if ((p === pkgPath || p.startsWith(pkgPath + '/')) && !before.isIgnored(p)) files.delete(p);
    }
    for (const [rel, buf] of fetched.files) files.set(`${pkgPath}/${rel}`, buf);
    const origin = { Path: pkgPath, Repository: repo, Tag: tag, Commit: fetched.commit, Folder: folder, Tree: fetched.tree ?? '' };
    const moved = tagMoved(origin, c);
    if (moved !== null) c.tagsMoved.push(moved);
    noteOrigin(origin, c);
    const digest = digestOfFileList([...fetched.files.keys()].sort(cmpBytes).map((rel) => [rel, sha256Hex(fetched.files.get(rel))]));
    c.fetched.push([pkgPath, repo, tag, folder, fetched.files.size, digest, fetched.verified === 'tree' ? 'tree verified' : 'bytes only']);
    c.pinsOfFetch.push({ lineNo: ed.lineNo, pkgPath });
  }
}

export const fetch = { worksOnInvalidState: () => true, places: (args) => [args[0]], validate, execute };
