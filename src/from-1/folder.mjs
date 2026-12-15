// The two folders of a conversion: the folder read, a folder of 1.5.3, read whole before anything is written; and
// the new folder, which does not exist yet and lies outside the folder read.

import { existsSync, lstatSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { readRegularBytes, readRegularUtf8 } from '../core/fsport.mjs';
import { cmpBytes } from '../core/order.mjs';
import { isPathAtOrBelowRoot, resolveRealpath } from '../core/paths.mjs';
import { said } from './sentences.mjs';
import { normalizePosix, oneLine, Refusal, withoutMark } from './words.mjs';
import { parseStrictJson } from '../core/safe-json.mjs';

// A workspace of 1.x has no agents of its own: its roots are folders of 1.5.3, each converted by a call of its own,
// which the hint of R01 `not 1.5.3` says.
const WORKSPACE_FILE = 'base.workspace.json';

// The new folder is first written below a staging folder beside it, `<new folder>.tmp-<pid>`, renamed at the end
// (convert.mjs, writeNewFolder). A conversion stopped before that rename leaves it behind, and the next call names it.
const STAGING = '.tmp-';

/** The staging folder of this process for a new folder. @param {string} outAbs */
export const stagingFolder = (outAbs) => `${outAbs}${STAGING}${process.pid}`;

/**
 * The staging folder that an earlier conversion to this new folder left behind, by its name beside the new folder, or
 * null. A folder beside it that cannot be listed is R04 `not read`; one that does not exist holds nothing left over.
 * @param {string} outAbs @param {string} outArg @returns {string | null}
 */
function workLeft(outAbs, outArg) {
  let names;
  try {
    names = readdirSync(dirname(outAbs));
  } catch (/** @type {any} */ err) {
    if (err?.code === 'ENOENT') return null;
    throw new Refusal('R04', 'not read', dirname(outArg));
  }
  const stem = `${basename(outAbs)}${STAGING}`;
  return names.filter((n) => n.startsWith(stem) && /^\d+$/.test(n.slice(stem.length))).sort(cmpBytes)[0] ?? null;
}

/**
 * The folder read and the new folder, made absolute, after the checks of program §9.1: the new folder does not exist
 * (R01 `exists`), and no conversion to it stopped half way (R01 `work left`, with the staging folder it left); it
 * neither is nor lies in the folder read, through any link (R01 `inside`); the folder read holds `.ai/agents` (R01
 * `not 1.5.3`).
 * @param {string} folderArg @param {string} outArg
 */
export function checkFolders(folderArg, outArg) {
  const srcAbs = resolve(folderArg);
  const outAbs = resolve(outArg);

  let outExists = false;
  try {
    lstatSync(outAbs);
    outExists = true;
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw new Refusal('R04', 'not read', outArg);
  }
  if (outExists) throw new Refusal('R01', 'exists', outArg);
  const left = workLeft(outAbs, outArg);
  if (left !== null) throw new Refusal('R01', 'work left', join(dirname(outArg), left), said('hint work left', { folder: join(dirname(outArg), left) }));
  const srcReal = resolveRealpath(srcAbs);
  if (isPathAtOrBelowRoot(outAbs, srcAbs)) throw new Refusal('R01', 'inside', outArg);
  const agentsDir = join(srcAbs, '.ai', 'agents');
  if (!existsSync(agentsDir) || !statSync(agentsDir).isDirectory()) {
    throw new Refusal('R01', 'not 1.5.3', folderArg, notOldHint(srcAbs, folderArg));
  }
  return { srcAbs, outAbs, srcReal };
}

// The hint of R01 `not 1.5.3`: for a folder that holds `base.workspace.json`, the sentence and the roots it names,
// each counted from the working folder as the folder read was given; `null` otherwise.
/** @param {string} srcAbs @param {string} folderArg */
function notOldHint(srcAbs, folderArg) {
  const file = join(srcAbs, WORKSPACE_FILE);
  let isFile = false;
  try {
    isFile = lstatSync(file).isFile();
  } catch {
    return null;
  }
  if (!isFile) return null;
  let roots = [];
  try {
    const ws = parseStrictJson(withoutMark(readRegularUtf8(file)));
    if (Array.isArray(ws?.roots)) {
      roots = ws.roots
        .map((r) => (r && typeof r.path === 'string' ? oneLine(r.path) : ''))
        .filter(Boolean)
        .map((p) => {
          if (p.startsWith('/')) return p;
          const joined = normalizePosix(`${folderArg}/${p}`);
          return folderArg.startsWith('/') ? `/${joined}` : joined || '.';
        });
    }
  } catch {
    roots = [];
  }
  return roots.length > 0 ? said('hint workspace roots', { roots }) : said('hint workspace');
}

// Every regular file of the folder, at any depth, dot names included, and every symbolic link. The repository's
// own `.git`, at the root, is no content of the folder and is not read. A link is neither read nor followed; it is
// returned so that the report lists it, because a file left behind without a word is a loss the person cannot see.
// For the same reason `others` holds, with the reason the report gives, what is read neither: a `.git` below the
// root (a repository of its own, a submodule), an entry that is no file, folder or link (a pipe, a socket, a device),
// and an empty folder, since a folder of 2.0 is made by the files it holds. The whole folder is held in memory until
// the new folder is written, since nothing is written before every file is read: a folder of 1.5.3 is a folder of
// texts, and one larger than the memory of the machine is refused by the runtime, with nothing written.
export function walkFolder(rootDir) {
  const out = new Map();
  const links = new Set();
  const others = new Map();
  const walk = (dir, prefix) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => cmpBytes(a.name, b.name));
    } catch {
      throw new Refusal('R04', 'not read', prefix || '.');
    }
    if (entries.length === 0 && prefix) others.set(prefix, said('reason empty folder'));
    for (const ent of entries) {
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      if (ent.name === '.git') {
        if (prefix) others.set(rel, said('reason repository'));
        continue;
      }
      const abs = join(dir, ent.name);
      let st;
      try {
        st = lstatSync(abs);
      } catch {
        throw new Refusal('R04', 'not read', rel);
      }
      if (st.isSymbolicLink()) links.add(rel);
      else if (st.isDirectory()) walk(abs, rel);
      else if (st.isFile()) {
        try {
          out.set(rel, readRegularBytes(abs));
        } catch {
          throw new Refusal('R04', 'not read', rel);
        }
      } else others.set(rel, said('reason not a file'));
    }
  };
  walk(rootDir, '');
  return { files: out, links, others };
}
