// The edit `drop`: a part, a folder, a file, a thing written as a heading or a row of a table leaves the folder.
// A mounted package may be dropped whole; its `Mounts:` line and its row of origin go with it.

import { facePath, isSkillFile } from '../../../core/paths.mjs';
import { originTable } from '../../origin.mjs';
import { note, refuse, refuseNames } from '../change.mjs';
import { headerRowOf, keyColumnsOf } from './row.mjs';

function validate(ed, c) {
  const { before } = c;
  const [addr] = ed.args;
  if (addr === '.') refuse(ed, 'other kind');
  const res = before.resolve(addr, true);
  if (!res) refuseNames(ed, addr);
  if (res.kind === 'row' && rowOf(res, before.facts) === null) refuseNames(ed, addr);
  if (before.valid && res.kind === 'file' && res.fileInfo.cls === 'view') note(c, ed, 'view');
  if (before.isInsideMounted(addr, true)) note(c, ed, 'inside a package');
  c.plan.record(ed, addr, res.file || addr);
}

/** The row of a table that the key cells in the brackets of an address name, or null. */
function rowOf(res, facts) {
  const tRows = facts.rowsByTable.get(res.table.address) || [];
  const hdr = headerRowOf(facts, res.table.address);
  const keyIndices = keyColumnsOf(facts, res.table.address).map((kn) => hdr.cells.indexOf(kn));
  const targetKeys = res.keyStr.split(',').map((s) => s.trim());
  if (targetKeys.length !== keyIndices.length) return null;
  return tRows.find((r) => r.kind === 'row' && keyIndices.every((ci, i) => r.cells[ci] === targetKeys[i])) ?? null;
}

/** Take away what ties a dropped package to its holder: the `Mounts:` line of the face, the row of `packages.md#origin`. */
function dropMountOf(addr, c) {
  const { editor } = c;
  const { facts } = c.before;
  const mEdge = facts.edges.find((e) => e.label === 'mounts' && e.to === addr);
  if (mEdge) {
    const pinField = (facts.fieldsByAddr.get(addr) || []).find((f) => f.token === 'Pin');
    // A holder that the same change drops takes its line with it.
    const where = pinField ? editor.whereNow(facePath(mEdge.from), pinField.line) : null;
    if (where) editor.spliceLines(where.path, where.index, 1, []);
  }
  // The row of the package is found by the column `Path`, the key of the table: a table without it names no package.
  const origin = originTable(facts)?.byPath.get(addr);
  const where = origin ? editor.whereNow('packages.md', origin.row.line) : null;
  if (where) editor.spliceLines(where.path, where.index, 1, []);
}

/** Remove the row of a table that the key cells in the brackets of the address name. */
function dropRow(res, c) {
  const match = rowOf(res, c.before.facts);
  const where = c.editor.placeNow(res.file, match.line);
  c.editor.spliceLines(where.path, where.index, 1, []);
}

/**
 * Remove a file of the state before, where it stands now. What another edit of the change put at its path (a move
 * onto the place that the drop vacates) is another file and stays.
 */
function removeFile(pathBefore, c) {
  const path = c.editor.pathOf(pathBefore);
  if (path !== null) c.files.delete(path);
}

function execute(eds, c) {
  const { before, editor } = c;
  for (const ed of eds) {
    const [addr] = ed.args;
    const res = before.resolve(addr, true);
    if (!res) continue;
    // A tool is a heading of a skill file: it loses its lines, as a rule does. Any other thing of a skill file is its folder.
    if (res.kind === 'part' || res.kind === 'folder' || (res.kind === 'object' && res.obj.kind !== 'tool' && isSkillFile(res.obj.file))) {
      for (const p of c.stateObj.files.keys()) {
        if (p === addr || p.startsWith(addr + '/')) removeFile(p, c);
      }
      if (before.mounted.has(addr) && before.valid) dropMountOf(addr, c);
    } else if (res.kind === 'file' || (res.kind === 'object' && res.obj.kind === 'information')) {
      removeFile(res.file, c);
    } else if (res.kind === 'row') {
      dropRow(res, c);
    } else if (res.kind === 'object') {
      const first = editor.placeNow(res.file, res.obj.first);
      const last = editor.placeNow(res.file, res.obj.last);
      editor.dropLinesNow(first.path, first.index + 1, last.index + 1);
    }
  }
}

export const drop = { worksOnInvalidState: () => true, places: () => [], validate, execute };
