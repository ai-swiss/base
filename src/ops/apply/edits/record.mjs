// The edit `record`: the `Record:` line of a record takes the digest that the need of its way of working has now.

import { RefusalError } from '../../../core/envelope.mjs';
import { parseFacts } from '../../../core/facts.mjs';
import { readState as readM } from '../../../core/m/program.mjs';
import { note, refuse, refuseNames } from '../change.mjs';
import { joinLinesToBuf, splitFileToLines } from '../lines.mjs';

function validate(ed, c) {
  const { before } = c;
  const [addr] = ed.args;
  const res = before.resolve(addr, false);
  const hashIdx = addr.indexOf('#');
  const recFile = hashIdx !== -1 ? addr.slice(0, hashIdx) : null;
  // A record may be written by the same change, as a passage or with its whole file.
  const madeInSameChange = c.edits.some(
    (e) =>
      e.op === 'write' &&
      ((e.args[0] === 'passage' && e.args[1] === addr) ||
        (e.args[0] === 'file' && recFile !== null && e.args[1] === recFile))
  );
  if (!res && !madeInSameChange) refuseNames(ed, addr);
  if (res) {
    const isRecordObj =
      res.kind === 'object' &&
      (res.obj.kind === 'record' ||
        (res.obj.kind === 'passage' &&
          (before.facts.edgesFrom.get(addr) || []).some((e) => e.label === 'records')));
    if (!isRecordObj) refuse(ed, 'other kind');
  }
  if (before.isInsideMounted(addr, false)) note(c, ed, 'inside a package');
  c.plan.record(ed, addr, res?.file || recFile || addr);
}

// The digest of a need depends on everything the change wrote before, records included: a record whose file lies in
// the need of another record's way of working changes that need when it is written. So the records are written in
// the order of their lines, each from the facts as the lines before it left them, and then written again, all of them,
// until a whole round changes no digest: the result is the same whatever the order of the lines. A record that its own
// way of working needs would change the digest it has just been given, and is refused at once; records that lie in
// each other's needs never settle, and the first of them that still moves after as many rounds as there are records
// is refused with the same cause, since no digest can be right for it either.
function execute(eds, c) {
  if (eds.length === 0) return;
  const { files, stateObj } = c;
  const factsNow = () => parseFacts(readM(files, stateObj.other || [], stateObj.dots || []).facts);

  // The `Record:` line of the edit and the way of working it records, from facts of the files as they are now.
  const placeOf = (facts, ed) => {
    const mapped = c.addressMap.get(ed.args[0]) || ed.args[0];
    const recEdge = (facts.edgesFrom.get(mapped) || []).find((e) => e.label === 'records');
    if (!recEdge) throw new RefusalError('R05', 'other kind', String(ed.lineNo));
    const needDigest = facts.needs.get(recEdge.to);
    if (!needDigest) throw new RefusalError('R05', 'other kind', String(ed.lineNo));
    const recObj = facts.objects.get(mapped);
    const recRef = facts.refs.find(
      (r) => r.file === recObj.file && r.use === 'Record' && r.line >= recObj.first && r.line <= recObj.last
    );
    if (!recRef) throw new RefusalError('R05', 'other kind', String(ed.lineNo));
    return { way: recEdge.to, needDigest, file: recObj.file, recRef };
  };
  // Writes the digest on the line; true when the line changed.
  const writeDigest = ({ needDigest, file, recRef }) => {
    const before = files.get(file);
    const fp = splitFileToLines(before);
    const lineStr = fp.lines[recRef.line - 1];
    fp.lines[recRef.line - 1] = Array.from(lineStr).slice(0, recRef.c2).join('') + ' ' + needDigest;
    const after = joinLinesToBuf(fp.lines, fp.crlf, fp);
    files.set(file, after);
    return !before.equals(after);
  };

  for (const ed of eds) {
    const place = placeOf(factsNow(), ed);
    writeDigest(place);
    if (factsNow().needs.get(place.way) !== place.needDigest) {
      throw new RefusalError('R05', 'record in its own need', String(ed.lineNo));
    }
  }
  if (eds.length === 1) return;
  for (let round = 0; ; round++) {
    let moved = null;
    for (const ed of eds) {
      if (writeDigest(placeOf(factsNow(), ed)) && moved === null) moved = ed;
    }
    if (moved === null) return;
    if (round >= eds.length) throw new RefusalError('R05', 'record in its own need', String(moved.lineNo));
  }
}

export const record = { worksOnInvalidState: () => false, places: (args) => [args[0]], validate, execute };
