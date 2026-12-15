// The remark `harness-setting` of `check` (Part 1 of the program text, I.10, In check): once per `(file, cause, detail)`
// of the settings files of the state read, with `agreed` where the file holds its agreed bytes and `not agreed`
// otherwise. It blocks nothing and changes no exit. On the root's disk the files are read from the disk and compared
// with the agreed state; on another state they are those the state holds, and none is agreed for this person.

import { lstatSync } from 'node:fs';
import { join } from 'node:path';

import { headEntry } from '../../core/next.mjs';
import { fillMessage } from '../../core/messages.mjs';
import { showHidden } from '../../core/m/show.mjs';
import { programSuite } from '../../core/m/program.mjs';
import { settingsCauses } from '../../core/settings/causes.mjs';
import { DOT_HARNESS_FILES, DOT_HARNESS_FOLDERS, isDotHarness, namesOfForm } from '../../core/harness-files.mjs';
import { DiskPort } from '../../core/fsport.mjs';
import { NOT_REGULAR } from '../../core/consent.mjs';
import { settingsFiles } from '../../core/settings/registers.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { inForceOf, readsRootDisk } from '../state-head.mjs';

/** The kind of the remark in the member `remarks`, whose argument is `agreed` or `not agreed`. */
const SETTING_REMARK = 'harness setting';

/**
 * The causes of the state read, each with whether its file is agreed.
 * @param {any} st
 * @returns {{ file: string, cause: string, detail: string, agreed: boolean }[]}
 */
function causesOf(st) {
  if (readsRootDisk(st)) {
    const f = inForceOf(st);
    const notAgreed = new Set(f.notAgreed);
    const read = settingsCauses(f.diskDot).map((c) => ({ ...c, agreed: f.agreed.has(c.file) && !notAgreed.has(c.file) }));
    const unread = unreadable(st.rootDir).map((file) => ({ file, cause: 'not read', detail: NOT_A_FILE, agreed: false }));
    // One order for both, by file (I.10): a stable sort keeps the order of the rows within a file.
    return [...read, ...unread].sort((a, b) => cmpBytes(a.file, b.file));
  }
  const held = new Map([...(st.files ?? new Map())].filter(([p]) => isDotHarness(p)));
  return settingsCauses(held).map((c) => ({ ...c, agreed: false }));
}

// The detail of a settings file that stands on the disk and that the program cannot read as a regular file reached
// without a link (a link, a folder, a file it may not open): the agreed set leaves it out, and its harness may still
// read it.
const NOT_A_FILE = 'not a regular file';

/**
 * The settings files that stand at their path on the disk of the root but that the program cannot read as regular
 * files reached without a link: said here, never passed over. A hook folder behind a link is named by its register
 * entry; a file of a hook folder, by its path.
 * @param {string} rootDir @returns {string[]}
 */
function unreadable(rootDir) {
  const settings = new Set(settingsFiles());
  const port = new DiskPort(rootDir);
  const stands = (/** @type {string} */ p) => {
    try {
      lstatSync(join(rootDir, ...p.split('/')));
      return true;
    } catch {
      return false;
    }
  };
  const unread = (/** @type {string} */ p) => {
    if (port.unsafePath(p) !== null) return true;
    const b = port.read(p);
    return b === null || b === NOT_REGULAR;
  };
  const out = DOT_HARNESS_FILES.filter((p) => settings.has(p) && stands(p) && unread(p));
  for (const { file, folder } of DOT_HARNESS_FOLDERS) {
    if (!settings.has(file) || !stands(folder)) continue;
    if (port.unsafePath(`${folder}/x`) !== null) {
      out.push(file);
      continue;
    }
    for (const name of namesOfForm(file, folder, port.readdir(folder) ?? [])) if (unread(`${folder}/${name}`)) out.push(`${folder}/${name}`);
  }
  return out.sort(cmpBytes);
}

/**
 * The rows of the remark for the member `remarks` (`[kind, file, agreed or not agreed, sentence]`) and its head entries.
 * @param {any} st the state read @param {any} catalog
 * @returns {{ rows: any[][], head: any[] }}
 */
export function settingRemarks(st, catalog) {
  /** @type {any[][]} */
  const rows = [];
  /** @type {any[]} */
  const head = [];
  // A state none is no BASE folder: no remark is made on it.
  if (st.facts?.none) return { rows, head };
  for (const c of causesOf(st)) {
    const detail = showHidden(c.detail, programSuite().identity);
    const word = c.agreed ? 'agreed' : 'not agreed';
    const said = fillMessage(catalog.get(`remark harness setting ${c.cause}`), { file: c.file, detail });
    rows.push([SETTING_REMARK, c.file, word, c.agreed ? said : `${said} ${catalog.get('remark harness setting not agreed')}`]);
    head.push(headEntry('harness-setting', [c.file, c.cause, detail, word]));
  }
  return { rows, head };
}
