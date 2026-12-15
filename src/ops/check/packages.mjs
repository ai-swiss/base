// `check --packages` and `check --behind`: the packages the root mounts, each with its pin and its origin, and with
// --behind, for each `https://` origin on a host of `behind_hosts`, whether its repository holds a newer tag (program
// 2.16).

import { RefusalError } from '../../core/envelope.mjs';
import { gitSession } from '../../core/git.mjs';
import { headEntry } from '../../core/next.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { refusalOfProgram, resolveProgram } from '../../core/programs.mjs';
import { originTable } from '../origin.mjs';
import { runWithConcurrency } from '../../core/concurrency.mjs';

// How many repositories `--behind` asks at once. Each `git ls-remote` runs under the time limit of scripts, so with
// the repositories asked one after another a folder that mounts many packages would wait up to that limit once per
// slow repository.
const LS_REMOTE_JOBS = 4;

/**
 * The origins written in the table `packages.md#origin` of the root (program 6.3, The origin table), by the path of
 * the package, read by the names of its columns, and the columns the table lacks, which `check` names. A cell of a
 * column the table lacks is null.
 * @param {any} facts
 * @returns {{ origins: Map<string, { repository: string | null, tag: string | null, folder: string | null }>, missing: string[] }}
 */
function readOrigins(facts) {
  const table = originTable(facts);
  const origins = new Map();
  for (const [path, { cell }] of table?.byPath ?? []) origins.set(path, { repository: cell('Repository'), tag: cell('Tag'), folder: cell('Folder') });
  return { origins, missing: table?.missing ?? [] };
}

/**
 * The address of a repository that `--behind` hands git, or null when it hands none: an origin table is content of the
 * folder, and two parsers of addresses (WHATWG here, libcurl in git) read some spellings apart, as a backslash before
 * an `@` gives them two hosts. So the cell is parsed once, and handed to git only where that parse leaves nothing to
 * read another way: `https:`, no user or password, no query or fragment, no `\`, `%`, `@` or white space, and the
 * parse writes the cell back byte for byte (a final `/` added to an empty path aside). Its host is then the one both
 * read, which `behind_hosts` is compared with.
 * @param {string} repo
 * @returns {string | null}
 */
export function behindAddress(repo) {
  if (!repo.startsWith('https://') || /[\\%@?#\s]/.test(repo)) return null;
  let url;
  try {
    url = new URL(repo);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '' || url.hostname === '') return null;
  return url.href === repo || url.href === `${repo}/` ? url.href : null;
}

/**
 * The last tag of a repository in git's order of versions, as `git ls-remote --tags --refs --sort=version:refname`
 * prints it, with what git wrote to its standard error; `tag` is null when git could not start, ended with another
 * code than 0, ran past the time limit or printed no line.
 */
async function newestTag(repo, { cwd, env, timeoutMs }) {
  const res = await gitSession(cwd).async(['-c', 'credential.helper=', 'ls-remote', '--tags', '--refs', '--sort=version:refname', '--end-of-options', repo], { env, timeoutMs });
  if (!res.started || res.timedOut || res.code !== 0) return { tag: null, stderr: res.stderr };
  const lines = res.stdout.toString('utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { tag: null, stderr: res.stderr };
  const last = lines[lines.length - 1];
  const tab = last.indexOf('\t');
  const refName = tab !== -1 ? last.slice(tab + 1) : '';
  return { tag: refName.startsWith('refs/tags/') ? refName.slice('refs/tags/'.length) : null, stderr: res.stderr };
}

/**
 * `base check --packages [--behind]`, and `base check --behind`, which lists the same (program 2.16): one row per
 * `mounts` edge of the facts, sorted by package, with the columns of PACKAGES_COLUMNS, on every state that is not none,
 * a partial one included (CONCEPTION 3.1.9: every pin is listed), and the remark `origin-columns-missing` when the
 * origin table lacks a column.
 * With `--behind`, each `https://` repository that an origin names is asked once for its last tag when its host is in
 * `behind_hosts`, and `behind` says `no` when that tag is the one written, `yes` when it is another (`newest` is then
 * that tag), `no origin` when the package has no row in the origin table, `not asked: not an https address` for an
 * address of another form, `not asked: <host> is not in the allowed list` when the host of its repository is not in
 * `behind_hosts` (no connection is opened to either), and `not answered` when git gave no list. Without `--behind`,
 * both are null and no git is started.
 * @param {object} stateObj the state read
 * @param {{ behind?: boolean, on?: string|null }} options
 * @param {{ time_limit: number, behind_hosts: string[] }} config
 * @returns {Promise<{ exit: 0, result: { packages: Array }, head: object[] }>}
 * @throws {RefusalError} R01 `together` with `--on`, which belongs to the check of the findings; R01
 *   `source` for `--behind` on a facts text, which has no folder to ask from
 */
export async function opCheckPackages(stateObj, { behind = false, on = null }, config) {
  // The listing prints no finding and no due line: an option of that other answer is refused, never ignored.
  if (on !== null) throw new RefusalError('R01', 'together', 'on: not with packages');
  if (behind && stateObj.sourceKind === 'facts') {
    throw new RefusalError('R01', 'source', stateObj.ref.raw);
  }
  const facts = stateObj.facts;
  const allowedHosts = new Set(config.behind_hosts);

  const mountEdges = facts.edges
    .filter((e) => e.label === 'mounts')
    .sort((a, b) => cmpBytes(a.to, b.to));

  const { origins, missing } = readOrigins(facts);
  const newestByAddress = new Map();
  /** @type {Map<string | null, string>} the repositories that are not asked, by the cell `behind` says why in */
  const notAsked = new Map();

  if (behind) {
    const addresses = new Set();
    for (const e of mountEdges) {
      const o = origins.get(e.to);
      if (!o) continue;
      const address = o.repository ? behindAddress(o.repository) : null;
      const host = address === null ? null : new URL(address).hostname;
      if (host === null) notAsked.set(o.repository, 'not asked: not an https address');
      else if (allowedHosts.has(host)) addresses.add(address);
      else notAsked.set(o.repository, `not asked: ${host} is not in the allowed list`);
    }
    const asked = [...addresses];
    if (asked.length > 0) {
      const env = { GIT_ALLOW_PROTOCOL: 'https' };
      const timeoutMs = config.time_limit * 1000;
      // The repositories are asked together, a few at a time; what each git wrote to its standard error is passed on
      // afterwards, in the order of the repositories, so that two answers never interleave.
      const cwd = stateObj.rootDir || process.cwd();
      // A git found at or below the folder, or an App Execution Alias, is refused, never asked (programs.mjs).
      const refused = refusalOfProgram('git', resolveProgram('git', [cwd]));
      if (refused !== null) throw refused;
      // git is handed the address as parsed, the one whose host was compared, deduplicated after normalization.
      const answers = await runWithConcurrency(asked.map((address) => () => newestTag(address, { cwd, env, timeoutMs })), LS_REMOTE_JOBS);
      asked.forEach((address, i) => {
        if (answers[i].stderr.length > 0) process.stderr.write(answers[i].stderr);
        newestByAddress.set(address, answers[i].tag);
      });
    }
  }

  const rows = [];
  for (const e of mountEdges) {
    const pkg = e.to;
    const pinField = (facts.fieldsByAddr.get(pkg) || []).find((f) => f.token === 'Pin');
    const pin = pinField ? pinField.value : null;
    const orig = origins.get(pkg) || null;
    const repo = orig ? orig.repository : null;
    const tag = orig ? orig.tag : null;
    const folder = orig ? orig.folder : null;

    let newest = null;
    let behindVal = null;
    if (behind) {
      if (!orig) {
        behindVal = 'no origin';
      } else if (notAsked.has(repo)) {
        behindVal = notAsked.get(repo);
      } else {
        const nt = newestByAddress.get(repo ? behindAddress(repo) : null);
        if (!nt) {
          behindVal = 'not answered';
        } else {
          newest = nt;
          behindVal = nt === tag ? 'no' : 'yes';
        }
      }
    }

    rows.push([pkg, e.from, pin, repo, tag, folder, newest, behindVal]);
  }

  const head = missing.length > 0 ? [headEntry('origin-columns-missing', missing)] : [];
  return { exit: 0, result: { packages: rows }, head };
}
