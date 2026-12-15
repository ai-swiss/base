// The state before a change, as the edits read it: what an address names, which paths stage 0 ignores, and which
// folders are mounted packages (an edit never reaches inside one).

import { splitRowAddress } from '../../core/facts.mjs';
import { validForApply } from '../partial.mjs';
import { createStage0IgnoreFilter, faceHead, mountLine } from '../../core/m/program.mjs';
import { facePath } from '../../core/paths.mjs';

/** The folders that the `Mounts:` lines in the heads of the faces name, in any language, relative to the root. */
function mountDirsOf(filesMap) {
  const dirs = new Set();
  for (const [path, buf] of filesMap) {
    if (path !== 'AGENTS.md' && !path.endsWith('/AGENTS.md')) continue;
    const dir = path === 'AGENTS.md' ? '' : path.slice(0, -'/AGENTS.md'.length);
    const lines = buf.toString('utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    for (const f of faceHead(lines, dir === '').fields) {
      const folder = mountLine(lines[f.index], dir)?.folder;
      if (folder) dirs.add(folder);
    }
  }
  return dirs;
}

export class StateBefore {
  /**
   * @param {object} stateObj the state the operation was given
   * @param {Map<string, Buffer>} files the files of the state before. A folder that is no valid state has no
   *   facts: an address is then a path among these files, whatever the edits of the change write later.
   * @param {{ partial?: boolean }} [opts] `partial`: a partial state is read by its facts too, so that a line runs
   *   wherever its address resolves, and an address inside an out unit names nothing
   */
  constructor(stateObj, files, { partial = false } = {}) {
    this.facts = stateObj.facts;
    this.valid = partial ? !this.facts.none : validForApply(this.facts);
    this.paths = [...files.keys()];
    this.pathSet = new Set(this.paths);
    /** Whether stage 0 takes a path out of the state before. */
    this.isIgnored = createStage0IgnoreFilter((p) => stateObj.files.get(p));
    /**
     * The mounted packages: from the facts of a valid state, otherwise from the `Mounts:` lines as written (program
     * §2.13, `inside a package`). A partial state is not valid here even where its edits are allowed: a declared folder
     * that no `Mounts:` line names is out by E322, and is no package.
     */
    this.mounted = this.facts.valid && this.valid ? new Set(this.facts.packageRoots) : mountDirsOf(files);
  }

  /** Whether an address or a path lies inside a mounted package. The package itself counts unless `allowWholePkg`. */
  isInsideMounted(p, allowWholePkg = false) {
    for (const pkg of this.mounted) {
      if (p === pkg) return !allowWholePkg;
      if (p.startsWith(pkg + '/') || p.startsWith(pkg + '#')) return true;
    }
    return false;
  }

  /**
   * What an address names in the state before, or null: a part, an object of the facts, a row of a table (only
   * with `allowRow`), a file, or a folder below which the state has a file. `file` is the file that holds it.
   */
  resolve(addr, allowRow = false) {
    const facts = this.facts;
    if (this.valid) {
      if (facts.parts.has(addr)) return { kind: 'part', part: facts.parts.get(addr), file: facePath(addr) };
      if (facts.objects.has(addr)) {
        const o = facts.objects.get(addr);
        return { kind: 'object', obj: o, file: o.file };
      }
      const rowSplit = allowRow ? splitRowAddress(addr) : { base: addr, suffix: '' };
      if (allowRow && rowSplit.suffix) {
        const tblAddr = rowSplit.base;
        const tbl = facts.objects.get(tblAddr);
        if (tbl && tbl.kind === 'table') {
          return { kind: 'row', table: tbl, keyStr: rowSplit.suffix.slice(1, -1), file: tbl.file };
        }
      }
      if (facts.files.has(addr)) return { kind: 'file', fileInfo: facts.files.get(addr), file: addr };
      for (const p of facts.files.keys()) {
        if (p.startsWith(addr + '/')) return { kind: 'folder', folder: addr };
      }
      return null;
    }
    if (this.pathSet.has(addr) && !this.isIgnored(addr)) return { kind: 'file', file: addr };
    for (const p of this.paths) {
      if (!this.isIgnored(p) && p.startsWith(addr + '/')) return { kind: 'folder', folder: addr };
    }
    return null;
  }
}

/** The things of one kind that a file of the state before holds, as a function of the file. */
export const thingsBefore = (before, kind) => (file) =>
  [...(before.valid ? before.facts.objects.values() : [])].filter((o) => o.kind === kind && o.file === file);
