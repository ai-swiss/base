// References follow: when a change moves a thing, gives it another title, or writes it in its other form, every
// reference to it is spelled again, and so is every reference written in lines that went to another file. The
// facts of the state before say where each reference stands (file, line, columns counted in code points) and what
// it names; the editor says where that line stands now; the spelling depends on the file it stands in, on how it
// is used, and on the kind of its target.

import { splitRowAddress } from '../../core/facts.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { destination, facePath, isSkillFile, relativePath } from '../../core/paths.mjs';
import { splitFileToLines } from './lines.mjs';
import { lastSegment, parentDir, skillFileOf } from './paths.mjs';

/** The path of a folder relative to another folder, both relative to the root; `.` when they are the same. */
function relDirPath(fromDir, toDir) {
  const from = !fromDir || fromDir === '.' ? [] : fromDir.split('/');
  const to = !toDir || toDir === '.' ? [] : toDir.split('/');
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) common++;
  const ups = new Array(from.length - common).fill('..');
  const downs = to.slice(common);
  const joined = [...ups, ...downs].join('/');
  return joined === '' ? '.' : joined;
}

/**
 * How a reference to `targetAddr` is written in `fromFile`. A link names a file, percent-encoded, and a fragment;
 * a reference of a field line names the address, relative to the folder of the file. `kind` is `part`, `skill`,
 * `rule`, `heading-way` (a way of working or a know-how written as a heading), `information`, or the kind of a
 * thing inside a file (passage, table, record, tool). `rawRowSuffix` is the `[...]` of a reference to a row, kept
 * as written.
 */
function formatRefSpelling(fromFile, use, targetAddr, kind, rawRowSuffix = '') {
  const fromDir = parentDir(fromFile);
  const isLink = use === 'link';
  const enc = (p) => (isLink ? destination(p) : p);
  /** A heading of a file: the file from another file, `#` and the slug. */
  const inFile = (file, sl) => (fromFile === file ? `#${sl}` : `${enc(relativePath(fromDir, file))}#${sl}`);
  let base;

  if (kind === 'part') {
    base = isLink ? enc(relativePath(fromDir, facePath(targetAddr))) : relDirPath(fromDir, targetAddr);
  } else if (kind === 'skill') {
    base = isLink ? enc(relativePath(fromDir, `${targetAddr}/SKILL.md`)) : relDirPath(fromDir, targetAddr);
  } else if (kind === 'rule') {
    const [p, sl] = targetAddr.split('#');
    base = isLink ? inFile(facePath(p), sl) : `${relDirPath(fromDir, p)}#${sl}`;
  } else if (kind === 'heading-way') {
    const p = parentDir(targetAddr);
    const sl = lastSegment(targetAddr);
    if (isLink) {
      base = inFile(facePath(p), sl);
    } else {
      const rp = relDirPath(fromDir, p);
      base = rp === '.' ? sl : `${rp}/${sl}`;
    }
  } else if (kind === 'information') {
    base = enc(relativePath(fromDir, targetAddr));
  } else {
    // A tool is a heading of the skill file of its folder; a passage, a table and a record are headings of their file.
    const hash = targetAddr.indexOf('#');
    const holder = targetAddr.slice(0, hash);
    base = inFile(kind === 'tool' ? skillFileOf(holder) : holder, targetAddr.slice(hash + 1));
  }
  return base + rawRowSuffix;
}

const sliceByCp = (str, start1, end1) => Array.from(str).slice(start1 - 1, end1).join('');
const replaceByCp = (str, start1, end1, repl) => {
  const cps = Array.from(str);
  return cps.slice(0, start1 - 1).join('') + repl + cps.slice(end1).join('');
};

/** The kind of what an address of the state before names after the change, as `formatRefSpelling` takes it, or null when the facts do not say. */
function kindAfter(addressBefore, addressAfter, c) {
  const { facts } = c.before;
  const converted = c.newTargetKind.get(addressAfter);
  if (converted) return converted;
  if (facts.parts.has(addressBefore)) return 'part';
  const o = facts.objects.get(addressBefore);
  if (!o) return null;
  if (o.kind === 'way') return isSkillFile(o.file) ? 'skill' : 'heading-way';
  return o.kind;
}

/**
 * Rewrite, in the files of the change, every reference that the change made stale, and return the rows
 * `[place, before, after]` of the result, sorted by place. A reference is stale when its file has another path, or
 * what it names has another address or another form. Two kinds of reference are left as they are: the value of a
 * `Script:` line, which is a name inside its skill folder and moves with it; a reference on a line that the
 * change removed or wrote again, whose words stand as the change gives them; and a reference to what the change
 * drops. M reads them in the state after.
 * A folder that was no valid state has no facts of its references: nothing follows there.
 */
export function rewriteReferences(c) {
  const { addressMap, newTargetKind, editor, stateObj } = c;
  const rewritten = [];
  if (!c.before.valid || (addressMap.size === 0 && newTargetKind.size === 0 && !editor.movedLines)) return rewritten;

  const linesBefore = new Map();
  const lineBefore = (file, line) => {
    if (!linesBefore.has(file)) linesBefore.set(file, splitFileToLines(stateObj.files.get(file)).lines);
    const text = linesBefore.get(file)[line - 1];
    if (text === undefined) throw new Error(`references: ${file} has no line ${line}, where the facts hold a reference`);
    return text;
  };
  // On one line the references are taken from right to left, so that the columns of those to the left stay valid.
  const refs = c.before.facts.refs
    .filter((r) => r.use !== 'Script')
    .sort((a, b) => cmpBytes(a.file, b.file) || a.line - b.line || b.c1 - a.c1);
  for (const r of refs) {
    const where = editor.whereNow(r.file, r.line);
    if (!where) continue;
    const { base: targetBefore } = splitRowAddress(r.target);
    // What the change drops has no spelling after it: the reference stays as written, and M reports it there.
    if (c.plan.droppedAddrs.has(targetBefore) || c.plan.isInsideDropped(targetBefore)) continue;
    const target = addressMap.get(targetBefore) || targetBefore;
    if (where.path === r.file && target === targetBefore && !newTargetKind.has(target)) continue;
    const kind = kindAfter(targetBefore, target, c);
    if (!kind) continue;
    const oldRaw = sliceByCp(lineBefore(r.file, r.line), r.c1, r.c2);
    const lineNow = editor.linesNow(where.path).lines[where.index];
    // The line stands for the one of the state before, with other words where the reference was: an edit wrote them.
    if (sliceByCp(lineNow, r.c1, r.c2) !== oldRaw) continue;
    const newRaw = formatRefSpelling(where.path, r.use, target, kind, splitRowAddress(oldRaw).suffix);
    if (newRaw === oldRaw) continue;
    editor.setLineNow(where.path, where.index, replaceByCp(lineNow, r.c1, r.c2, newRaw));
    rewritten.push([`${where.path}:${where.index + 1}`, oldRaw, newRaw]);
  }
  rewritten.sort((a, b) => cmpBytes(a[0], b[0]));
  return rewritten;
}
