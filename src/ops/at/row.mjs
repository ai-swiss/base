// The row of a table that answers an address that no link names (Part 1, I.5.3): the text of a row is the line that
// answers it, and M alone says which line that is.

import { RefusalError } from '../../core/envelope.mjs';
import { parseFacts } from '../../core/facts.mjs';
import { createStage0IgnoreFilter, readState as readM } from '../../core/m/program.mjs';
import { destination } from '../../core/paths.mjs';

/**
 * The row that answers a row address that no link of the state names. The address is resolved by writing a one-line
 * probe that links to it and reading the state again with M: the program then has one resolver, M's, and `at` never
 * accepts an address that a link in a file could not reach. The probe takes the first of `probe.md`, `probe-1.md`,
 * `probe-2.md`... whose path is in no `file` line, as the specification says, and that is besides no path of the
 * files read, no folder of them and of the other entries, and no path that stage 0 takes out: M would not read a
 * probe at an ignored path, so the address would be refused for a reason that is not its own. The ignore test is
 * M's own (`createStage0IgnoreFilter`), so that a name hidden by any form of `Ignore:` value is seen as hidden.
 */
export function resolveRowProbe(stateObj, addr) {
  if (stateObj.sourceKind === 'facts') {
    throw new RefusalError('R01', 'source', stateObj.ref.raw);
  }
  const files = stateObj.files || new Map();
  const isIgnored = createStage0IgnoreFilter((p) => files.get(p));
  const isBlockedProbeName = (name) => {
    if (stateObj.facts.files.has(name) || files.has(name) || isIgnored(name)) return true;
    const prefix = name + '/';
    for (const p of files.keys()) if (p.startsWith(prefix)) return true;
    for (const p of stateObj.other || []) {
      if (p === name || p.startsWith(prefix)) return true;
    }
    return false;
  };
  let probeName = 'probe.md';
  let idx = 1;
  while (isBlockedProbeName(probeName)) {
    probeName = `probe-${idx}.md`;
    idx++;
  }
  const dest = destination(addr);
  const probeBytes = Buffer.from(`[row](${dest})\n`, 'utf8');
  const nextFiles = new Map(stateObj.files);
  nextFiles.set(probeName, probeBytes);
  const { facts: probeFactsText } = readM(nextFiles, stateObj.other || [], stateObj.dots || []);
  const pf = parseFacts(probeFactsText);

  const probeEdge = pf.edges.find((e) => e.from === probeName);
  if (probeEdge) {
    const rowAddr = probeEdge.to;
    const ansRow = (pf.rowsByTable.get(rowAddr) || []).find((r) => r.kind === 'answer');
    return {
      address: rowAddr,
      rowLine: ansRow ? ansRow.line : null,
    };
  }
  throw new RefusalError('R02', 'no row', addr);
}
