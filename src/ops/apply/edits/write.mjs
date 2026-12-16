// The edit `write`: a text is written where an address says. A file or a skill file is written whole; the head of a
// part is replaced; a thing written as a heading is replaced where it stands, or added to its file when it is new.

import { RefusalError } from '../../../core/envelope.mjs';
import { facePath, isSkillFile } from '../../../core/paths.mjs';
import { thingsBefore } from '../before.mjs';
import { note, refuseNames } from '../change.mjs';
import { headingSlug } from '../lines.mjs';
import { addressWithSlug, faceOfHeadingWay, isDotOrEscape, lastSegment, skillFileOf } from '../paths.mjs';

/** A text as the bytes of a file: it ends with one line ending, and an empty text is an empty line. */
const asFileText = (text) => Buffer.from(text === '' ? '\n' : (text.endsWith('\n') ? text : text + '\n'), 'utf8');

/** The file a `write` writes in: that of the thing when it is there, otherwise the one its kind and address give. */
function containerFileOfWrite(kind, addr, existing) {
  if (existing?.file) return existing.file;
  if (kind === 'file') return addr;
  if (kind === 'part') return facePath(addr);
  if (kind === 'skill') return skillFileOf(addr);
  if (kind === 'rule') return facePath(addr.slice(0, addr.indexOf('#')));
  if (kind === 'tool') return skillFileOf(addr.slice(0, addr.indexOf('#')));
  if (kind === 'passage') return addr.slice(0, addr.indexOf('#'));
  return faceOfHeadingWay(addr);
}

/**
 * The kind a `write` gives for what an address names in the state before, or null for a folder with no face,
 * which has none: a part or a skill folder may be made of it.
 */
function kindOfWrite(existing) {
  if (existing.kind === 'part') return 'part';
  if (existing.kind === 'file') return 'file';
  if (existing.kind !== 'object') return null;
  const { kind, file } = existing.obj;
  if (kind === 'information') return 'file';
  if (kind === 'way') return isSkillFile(file) ? 'skill' : 'way of working';
  if (kind === 'table' || kind === 'record') return 'passage';
  return kind; // rule, tool, passage
}

/**
 * The file that holds a new thing written as a heading, and what the refusal says when that file is not there:
 * `{ file, missing }`, or null for a kind that is written as a whole file.
 */
function containerOfNewThing(kind, addr) {
  const hash = addr.indexOf('#');
  if (kind === 'rule') {
    // The argument names the part that is missing, and how the root, a part too, is written.
    const partAddr = addr.slice(0, hash);
    return { file: facePath(partAddr), missing: `(no part "${partAddr}"; the root is the part ".", as in ".#${addr.slice(hash + 1)}")` };
  }
  if (kind === 'way of working') {
    const slash = addr.lastIndexOf('/');
    const partAddr = slash === -1 ? '.' : addr.slice(0, slash);
    return { file: facePath(partAddr), missing: `(no part "${partAddr}")` };
  }
  if (kind === 'tool') {
    const file = `${addr.slice(0, hash)}/SKILL.md`;
    return { file, missing: `(missing "${file}"; create the skill file first with ["write","file",...])` };
  }
  if (kind === 'passage') {
    const file = addr.slice(0, hash);
    return { file, missing: `(missing "${file}"; create it first with ["write","file","${file}",...])` };
  }
  return null;
}

/**
 * A new thing written as a heading: its address has the form of its kind and ends with the slug of the heading
 * its text starts with, and the file that holds it is there once the edits are carried out.
 */
function checkNewThing(ed, kind, addr, text, c) {
  const withHash = kind === 'rule' || kind === 'tool' || kind === 'passage';
  if (!withHash && kind !== 'way of working') return;
  const hash = addr.indexOf('#');
  if (withHash && hash === -1) {
    note(c, ed, 'other kind');
    return;
  }
  const expectedSlug = withHash ? addr.slice(hash + 1) : lastSegment(addr);
  const actualSlug = headingSlug(text);
  if (actualSlug !== expectedSlug) note(c, ed, 'slug', `(heading slug is "${actualSlug}", got "${expectedSlug}")`);
  const container = containerOfNewThing(kind, addr);
  if (!c.plan.willHold(container.file)) note(c, ed, 'no container', container.missing);
}

function validate(ed, c) {
  const { before } = c;
  const [kind, addr, text] = ed.args;
  const addrPath = addr.split('#')[0];
  if (addrPath && addrPath !== '.' && isDotOrEscape(addrPath)) note(c, ed, 'dot name', addr);
  if (addrPath && addrPath !== '.' && before.isIgnored(addrPath)) refuseNames(ed, addr);
  if (before.isInsideMounted(addr, false)) note(c, ed, 'inside a package');
  if (before.valid && kind === 'file' && before.facts.files.get(addr)?.cls === 'view') note(c, ed, 'view');
  const existing = before.resolve(addr, false);
  const wFile = containerFileOfWrite(kind, addr, existing);
  let kindFits = true;
  if (existing) {
    const kindThere = kindOfWrite(existing);
    kindFits = !(kind === 'part' && existing.kind === 'object') && (kindThere === null || kindThere === kind);
    if (!kindFits) note(c, ed, 'other kind');
  } else {
    checkNewThing(ed, kind, addr, text, c);
  }
  // A file or a skill file that is there is written whole: no other edit names a thing in it.
  const whole = Boolean(existing) && kindFits && (kind === 'file' || kind === 'skill') && before.pathSet.has(wFile);
  c.plan.record(ed, addr, wFile, { whole });
}

/**
 * The path a whole file is written at: where the file of the state before stands now, when another edit of the
 * change moved it (it gets the text and the place); otherwise the path as given.
 */
const pathToWrite = (path, c) => c.editor.pathOf(path) ?? path;

/** The head of a part that is there is replaced up to its first section; any other face is written whole. */
function writePart(addr, text, c) {
  const { before, editor } = c;
  const faceFile = editor.pathOf(facePath(addr));
  if (faceFile !== null && before.valid && before.facts.parts.has(addr)) {
    const faceLines = editor.linesNow(faceFile).lines;
    const secs = before.facts.sections.filter((s) => s.part === addr).sort((a, b) => a.line - b.line);
    let headEnd = secs.length ? editor.placeNow(facePath(addr), secs[0].line).index : faceLines.length;
    while (headEnd > 0 && faceLines[headEnd - 1].trim() === '') headEnd--;
    editor.spliceLines(faceFile, 0, headEnd, text.split('\n'));
  } else {
    editor.writeWhole(facePath(addr), asFileText(text));
  }
}

/** Replace a thing written as a heading where it stands. A heading with another slug gives the thing another address. */
function writeOverThing(existing, addr, text, c) {
  const { editor } = c;
  // The thing keeps its first and its last line, so that an edit after this one still finds where it stands.
  const first = editor.placeNow(existing.file, existing.first);
  const last = editor.placeNow(existing.file, existing.last);
  const { was } = editor.linesNow(first.path);
  const newLines = text.split('\n');
  const newWas = newLines.map(() => []);
  newWas[0] = [...was[first.index]];
  newWas[newLines.length - 1] = [...newWas[newLines.length - 1], ...was[last.index]];
  editor.spliceLines(first.path, first.index, last.index - first.index + 1, newLines, newWas);
  // The address the thing has now: another edit of the change may have moved it.
  const newAddr = addressWithSlug(c.addressMap.get(addr) || addr, headingSlug(text));
  if (newAddr !== null) c.addressMap.set(addr, newAddr);
}

const FACE_KINDS = { rule: ['## Rules', 'rule'], 'way of working': ['## Ways of working', 'way'] };

/** Add a new thing written as a heading to the file that holds its kind; a file that is not there is `no container`. */
function writeNewThing(ed, c) {
  const { before, files, editor } = c;
  const [kind, addr, text] = ed.args;
  const { file, missing } = containerOfNewThing(kind, addr);
  if (!files.has(file)) throw new RefusalError('R05', 'no container', `${ed.lineNo} ${missing}`);
  if (FACE_KINDS[kind]) {
    const [section, thingKind] = FACE_KINDS[kind];
    editor.addLinesToFace(file, section, thingKind, text.split('\n'), thingsBefore(before, thingKind));
  } else {
    editor.appendAtEndNow(file, text.split('\n'));
  }
}

// The files, the skill files and the faces first, then the headings that move into a file the change makes, then
// the things written as headings: a change is a set of edits, and the file of a new thing may be made by a later line.
function execute(eds, c) {
  const { before, editor } = c;
  const isWhole = (ed) => ed.args[0] === 'file' || ed.args[0] === 'skill' || ed.args[0] === 'part';
  for (const ed of eds.filter(isWhole)) {
    const [kind, addr, text] = ed.args;
    if (kind === 'file') editor.writeWhole(pathToWrite(addr, c), asFileText(text));
    else if (kind === 'skill') editor.writeWhole(pathToWrite(`${addr}/SKILL.md`, c), asFileText(text));
    else writePart(addr, text, c);
  }
  for (const place of c.afterWholeWrites.splice(0)) place();
  for (const ed of eds.filter((e) => !isWhole(e))) {
    const [, addr, text] = ed.args;
    const existing = before.valid ? before.facts.objects.get(addr) : null;
    if (existing) writeOverThing(existing, addr, text, c);
    else writeNewThing(ed, c);
  }
}

export const write = { worksOnInvalidState: (args) => args[0] === 'file', places: (args) => [args[1]], validate, execute };
