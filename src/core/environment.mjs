// Environment capability probe (X105): binding, git, sync service, hard links (probed only on a writing call),
// and language. Every field says how the fact was observed; when the path shows no sync service, it explicitly states
// "not seen from path; a system folder backup would not be seen" and never claims "not synced" blindly.

import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gitVersion, newerThanTested, underGitEntry } from './agreed.mjs';
import { DiskPort } from './fsport.mjs';
import { resolveRealpath } from './paths.mjs';

const SYNC_PATTERNS = [
  { service: 'Dropbox', re: /(?:^|[/\\])Dropbox(?:[/\\]|$)/i },
  { service: 'iCloud Drive', re: /Library[/\\]Mobile Documents[/\\]|iCloud~|com~apple~CloudDocs/i },
  { service: 'SharePoint (OneDrive)', re: /(?:^|[/\\])(?:OneDrive(?: - [^/\\]+)?|CloudStorage[/\\]OneDrive-[^/\\]+)[/\\][^/\\]+ - Documents(?:[/\\]|$)/i },
  { service: 'SharePoint (OneDrive)', re: /(?:^|[/\\])SharePoint(?:[/\\]|$)/i },
  { service: 'OneDrive', re: /(?:^|[/\\])OneDrive(?: - [^/\\]+)?(?:[/\\]|$)|CloudStorage[/\\]OneDrive-[^/\\]+(?:[/\\]|$)/i },
  { service: 'Google Drive', re: /(?:CloudStorage[/\\]GoogleDrive-|Google Drive(?:[/\\]|$)|My Drive(?:[/\\]|$))/i },
  { service: 'Nextcloud', re: /(?:^|[/\\])Nextcloud(?:[/\\]|$)/i },
];
const NETWORK_OR_USER_BACKUP_RE = /^\\\\[^\\]+\\|^\/Volumes\/|^\/mnt\/|^\/net\/|(?:^|[/\\])(?:Desktop|Documents|Downloads)(?:[/\\]|$)/i;

/** Whether `root` can be positively proven local & non-synced (strictly closed by default for user-backed / network paths). */
function isPositivelyLocalNonSynced(/** @type {string} */ root, /** @type {boolean} */ pathOnly) {
  if (pathOnly || NETWORK_OR_USER_BACKUP_RE.test(root)) return false;
  const localTmp = resolveRealpath(tmpdir());
  return root === localTmp || root.startsWith(`${localTmp}/`) || root.startsWith(`${localTmp}\\`);
}

/** Detect a sync service from path markers or marker files inside ancestors. @param {string} root @param {boolean} pathOnly */
function detectSync(root, pathOnly) {
  for (const { service, re } of SYNC_PATTERNS) {
    if (re.test(root)) {
      return { value: service, service, detected: true, positively_non_synced: false, seen_by: 'path' };
    }
  }
  if (!pathOnly) {
    for (let d = root; ; d = dirname(d)) {
      if (existsSync(join(d, '.stfolder'))) return { value: 'Syncthing', service: 'Syncthing', detected: true, positively_non_synced: false, seen_by: 'marker (.stfolder)' };
      if (existsSync(join(d, '.dropbox'))) return { value: 'Dropbox', service: 'Dropbox', detected: true, positively_non_synced: false, seen_by: 'marker (.dropbox)' };
      if (dirname(d) === d) break;
    }
  }
  return {
    value: 'not seen from path; a system folder backup would not be seen',
    service: null,
    detected: false,
    positively_non_synced: isPositivelyLocalNonSynced(root, pathOnly),
    seen_by: 'path',
  };
}

/** Probe hard-link capability only when explicitly requested on a writing call. @param {string} root @param {boolean} run */
function probeHardLinks(root, run) {
  if (!run) return { value: 'not probed on read', seen_by: 'skipped' };
  const fault = new DiskPort(root).probeLinks('.base');
  if (fault === null) return { value: 'supported', seen_by: 'link probe in .base' };
  return { value: typeof fault === 'string' ? fault : 'not written', seen_by: 'link probe in .base' };
}

/** Resolve git version info without redundant git spawns when already known. */
function gitVersionInfo(/** @type {string} */ root, /** @type {boolean} */ pathOnly, /** @type {boolean} */ inGit, /** @type {string | null | undefined} */ given) {
  if (pathOnly) return { value: 'not found', newer_than_tested: false, seen_by: 'skipped' };
  let gv = given;
  if (gv === undefined) gv = inGit ? gitVersion(root) : null;
  if (gv) return { value: gv, newer_than_tested: newerThanTested(gv), seen_by: 'git version' };
  return { value: 'not found', newer_than_tested: false, seen_by: inGit ? 'PATH' : 'skipped' };
}

/**
 * Probe environment capabilities for a folder (X105). Hard links are probed ONLY when `probeLinks: true`.
 * @param {string} rootDir @param {{ probeLinks?: boolean, pathOnly?: boolean, lang?: string, gitVersionValue?: string | null }} [opts]
 */
export function probeEnvironment(rootDir, { probeLinks = false, pathOnly = false, lang = 'en', gitVersionValue = undefined } = {}) {
  const root = pathOnly ? rootDir : resolveRealpath(rootDir);
  const inGit = !pathOnly && underGitEntry(root);
  const binding = { value: inGit ? 'git' : 'plain', seen_by: inGit ? '.git ancestor' : 'no .git ancestor' };
  return {
    binding,
    git: gitVersionInfo(root, pathOnly, inGit, gitVersionValue),
    sync: detectSync(root, pathOnly),
    hard_links: probeHardLinks(root, probeLinks && !pathOnly),
    language: { value: lang, seen_by: 'call' },
  };
}
