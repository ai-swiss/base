// What the check of a change learns before any edit is carried out: which target each edit touches (two edits on
// one target are refused unless the pair is one the program allows), which addresses the change vacates or drops,
// which files it makes, and the `replace` edits of each file.

import { facePath, isSkillFile } from '../../core/paths.mjs';
import { skillFileOf } from './paths.mjs';

/** Whether a path is an address or lies below it. @param {string} path @param {string} addr */
const atOrBelow = (path, addr) => path === addr || path.startsWith(addr + '/');

/**
 * Whether an edit `opName` may follow an edit `prev` on the same target:
 * (1) move and write; (2) write and record; (3) set of distinct tokens; (4) row of distinct key cells;
 * (5) set and row; (6) move or record with any set and row. Every other pair is refused as `twice`.
 */
function mayShareTarget(prev, opName, rec, extra) {
  if (prev === 'set' && opName === 'set') return !rec.setTokens.has(extra.tokenKey);
  if (prev === 'row' && opName === 'row') return !rec.rowKeys.has(extra.rowKey);
  if ((prev === 'set' && opName === 'row') || (prev === 'row' && opName === 'set')) return true;
  if ((prev === 'move' && opName === 'write') || (prev === 'write' && opName === 'move')) return true;
  if ((prev === 'write' && opName === 'record') || (prev === 'record' && opName === 'write')) return true;
  return (
    ((prev === 'move' || prev === 'record') && (opName === 'set' || opName === 'row')) ||
    ((opName === 'move' || opName === 'record') && (prev === 'set' || prev === 'row'))
  );
}

export class Plan {
  /**
   * @param {object[]} edits the edits of the change
   * @param {import('./before.mjs').StateBefore} before
   */
  constructor(edits, before) {
    this.before = before;
    this.edits = edits;
    /** How a refusal is noted for the edit being checked: `(ed, cause, what)`. The context sets it. */
    this.note = null;
    this.wholeWrites = new Set(); // files of the state before that a `write` writes whole
    this.insideEdits = new Set(); // files of the state before one of whose things an edit names
    // Known before the first edit is checked: an edit may name a place that a later line of the change vacates.
    this.droppedAddrs = new Set(edits.filter((e) => e.op === 'drop').map((e) => e.args[0]));
    this.movedFrom = new Set(edits.filter((e) => e.op === 'move').map((e) => e.args[0]));
    this.movedTo = new Set();
    this.structuredFiles = new Set(); // files that an edit other than `replace` writes in
    this.fileOps = new Map(); // file -> Set<opName> for line-order `fetch` vs non-`fetch` conflict checks
    this.replaceFiles = new Map(); // path -> list of { lineNo, oldText, newText }
    this.seenByTarget = new Map(); // address -> { ops: string[], setTokens: Set<string>, rowKeys: Set<string>, file: string }
  }

  /** Record that `opName` touches `file`, refusing a `fetch` paired with any non-`fetch` edit on the same file.
   * @param {any} ed @param {string | undefined} file @param {string} opName
   */
  touchFile(ed, file, opName) {
    if (!file) return;
    let ops = this.fileOps.get(file);
    if (!ops) {
      ops = new Set();
      this.fileOps.set(file, ops);
    }
    if ((opName === 'fetch' && [...ops].some((p) => p !== 'fetch')) || (opName !== 'fetch' && ops.has('fetch'))) {
      this.note(ed, 'same target', file);
    }
    ops.add(opName);
  }

  /** Whether the change takes away what stands at an address, by a drop or a move. */
  isVacated(addr) {
    return this.droppedAddrs.has(addr) || this.movedFrom.has(addr);
  }

  /** Whether an address lies inside something the change drops: below its path, or among its lines. */
  isInsideDropped(addr) {
    if (!addr) return false;
    const { before } = this;
    for (const d of this.droppedAddrs) {
      if (addr !== d && (addr.startsWith(d + '/') || addr.startsWith(d + '#'))) return true;
      if (before.valid && addr !== d) {
        const dObj = before.facts.objects.get(d);
        const aObj = before.facts.objects.get(addr);
        if (dObj && aObj && dObj.file === aObj.file && aObj.first > dObj.first && aObj.last <= dObj.last) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * The edits that give a file a text of their own: a `write` that writes or makes it, a `convert` that makes it, a
   * `move` that brings a file of the state before there.
   * @param {string} file
   */
  textsOf(file) {
    const { pathSet } = this.before;
    return this.edits.filter((e) => {
      const [a, b] = e.args;
      if (e.op === 'write') return (a === 'file' ? b : a === 'skill' ? skillFileOf(b) : a === 'part' ? facePath(b) : null) === file;
      if (e.op === 'convert') return b === 'skill' && skillFileOf(a) === file;
      return e.op === 'move' && atOrBelow(file, b) && pathSet.has(a + file.slice(b.length));
    });
  }

  /**
   * Whether a file is there once the edits are carried out: a file of the state before that no edit takes away,
   * the place a move gives a file of the state before, or a file that a `write` or a `convert` of the change makes.
   */
  willHold(file) {
    const { pathSet } = this.before;
    if (this.textsOf(file).length > 0) return true;
    if (!pathSet.has(file)) return false;
    return ![...this.droppedAddrs, ...this.movedFrom].some((addr) => atOrBelow(file, addr));
  }

  /**
   * Note that edit `ed` touches the target `addr`, in the file `editFile`. Noted as `twice` when a `replace`
   * already writes in that file, when an earlier edit on the same target does not go with this one, or when one
   * edit writes a file whole (`extra.whole`) and another names a thing that the file held: the lines of that thing
   * are no longer there. `extra` also carries the token of a `set` (`tokenKey`) and the key cells of a `row`
   * (`rowKey`).
   */
  record(ed, addr, editFile, extra = {}) {
    const opName = ed.op;
    const refuseAt = (e, cause, what) => this.note(e, cause, what);
    if (editFile && this.replaceFiles.has(editFile)) refuseAt(ed, 'same target', editFile);
    if (editFile) this.structuredFiles.add(editFile);
    this.touchFile(ed, editFile, opName);
    const destFile = /** @type {any} */ (extra).destFile;
    if (destFile && destFile !== editFile) this.touchFile(ed, destFile, opName);
    const thing = this.before.valid ? this.before.facts.objects.get(addr) : undefined;
    // A thing with lines of its own inside a file: not the file itself, and not a skill folder, which is its file.
    const inside = thing && thing.kind !== 'information' && (thing.kind === 'tool' || !isSkillFile(thing.file));
    if (extra.whole) {
      if (this.insideEdits.has(editFile)) refuseAt(ed, 'same target', editFile);
      this.wholeWrites.add(editFile);
    } else if (inside) {
      if (this.wholeWrites.has(thing.file)) refuseAt(ed, 'same target', thing.file);
      this.insideEdits.add(thing.file);
    }
    let rec = this.seenByTarget.get(addr);
    if (!rec) {
      rec = { ops: [], setTokens: new Set(), rowKeys: new Set(), file: editFile || addr };
      this.seenByTarget.set(addr, rec);
    }
    const fLabel = editFile || rec.file || addr;
    if (rec.ops.some((prev) => !mayShareTarget(prev, opName, rec, extra))) refuseAt(ed, 'same target', fLabel);
    rec.ops.push(opName);
    if (opName === 'set' && extra.tokenKey) rec.setTokens.add(extra.tokenKey);
    if (opName === 'row' && extra.rowKey !== undefined) rec.rowKeys.add(extra.rowKey);
  }

  /**
   * Note a `replace` in a file; `span` is `[start, end]` of the one place of its old text in the file, or null
   * when it has none. Noted as `twice` when another kind of edit already writes in that file, or when the place
   * overlaps that of an earlier `replace`.
   */
  recordReplace(ed, path, oldText, newText, span) {
    if (this.structuredFiles.has(path)) this.note(ed, 'same target', path);
    if (!this.replaceFiles.has(path)) this.replaceFiles.set(path, []);
    const reps = this.replaceFiles.get(path);
    if (span !== null && reps.some((r) => r.span !== null && span[0] < r.span[1] && r.span[0] < span[1])) this.note(ed, 'same target', path);
    reps.push({ lineNo: ed.lineNo, oldText, newText, span });
  }
}
