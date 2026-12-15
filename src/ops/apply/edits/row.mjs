// The edit `row`: the row of a table whose key cells are those given is rewritten, or a new row is added.

import { note, refuse, refuseNames } from '../change.mjs';

/** The names of the key columns of a table, from its `Table:` line. */
export function keyColumnsOf(facts, tableAddress) {
  const tblField = (facts.fieldsByAddr.get(tableAddress) || []).find((f) => f.token === 'Table');
  return tblField ? tblField.value.split(',').map((s) => s.trim()) : [];
}

/** The header row the facts hold for a table, if any. */
export function headerRowOf(facts, tableAddress) {
  return (facts.rowsByTable.get(tableAddress) || []).find((r) => r.kind === 'header');
}

function validate(ed, c) {
  const { before } = c;
  const [addr, ...cells] = ed.args;
  const res = before.resolve(addr, false);
  if (!res) refuseNames(ed, addr);
  if (res.kind !== 'object' || res.obj.kind !== 'table') refuse(ed, 'other kind');
  if (before.isInsideMounted(addr, false)) note(c, ed, 'inside a package');
  const hdr = headerRowOf(before.facts, addr);
  if (!hdr || cells.length !== hdr.cells.length) refuse(ed, 'other kind');
  if (cells.some((cell) => cell.includes('\n') || cell.includes('\r'))) refuse(ed, 'other kind');
  const rowKey = keyColumnsOf(before.facts, addr).map((kn) => String(cells[hdr.cells.indexOf(kn)] ?? '').trim()).join('\0');
  c.plan.record(ed, addr, res.file, { rowKey });
}

function execute(eds, c) {
  const { facts } = c.before;
  for (const ed of eds) {
    const [addr, ...cells] = ed.args;
    const tbl = facts.objects.get(addr);
    const hdr = headerRowOf(facts, addr);
    const keyIndices = keyColumnsOf(facts, addr).map((kn) => hdr.cells.indexOf(kn));
    c.editor.upsertTableRow(tbl.file, tbl.address, facts.rowsByTable.get(tbl.address) || [], keyIndices, cells);
  }
}

export const row = { worksOnInvalidState: () => false, places: (args) => [args[0]], validate, execute };
