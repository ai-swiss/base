// The edit `move`: a folder (a part, a skill folder, any folder), a file, or a thing written as a heading goes to
// another address. The references to what moved follow, from the addresses noted here.

import { RefusalError } from '../../../core/envelope.mjs';
import { setHeaderKey } from '../../../core/header.mjs';
import { facePath, isSkillFile } from '../../../core/paths.mjs';
import { thingsBefore } from '../before.mjs';
import { note, refuse, refuseNames } from '../change.mjs';
import { faceOfHeadingWay, isDotOrEscape, lastSegment, skillFileOf } from '../paths.mjs';

/** Whether what an address resolved to is a way of working or a know-how kept as a skill folder. */
const isSkillFolder = (res) => res.kind === 'object' && res.obj.kind !== 'tool' && isSkillFile(res.obj.file);

/**
 * A thing written as a heading keeps its slug when it moves, and its address keeps its form (with `#` or without).
 * Returns whether the second address has the form of the first.
 */
function checkHeadingKeepsItsSlug(ed, from, to, c) {
  const fromHash = from.indexOf('#');
  const toHash = to.indexOf('#');
  if ((fromHash === -1) !== (toHash === -1)) {
    note(c, ed, 'other kind');
    return false;
  }
  const slugOf = (addr, hash) => (hash !== -1 ? addr.slice(hash + 1) : lastSegment(addr));
  if (slugOf(to, toHash) !== slugOf(from, fromHash)) note(c, ed, 'slug');
  return true;
}

function validate(ed, c) {
  const { before, plan } = c;
  const [from, to] = ed.args;
  if (from === '.') refuse(ed, 'other kind');
  if (before.isIgnored(from.split('#')[0])) refuseNames(ed, from);
  if (before.isIgnored(to.split('#')[0])) refuseNames(ed, to);
  const res = before.resolve(from, false);
  if (!res) refuseNames(ed, from);
  if (to === from || to.startsWith(from + '/')) note(c, ed, 'other kind');
  const toPath = to.split('#')[0];
  const asHeading = res.kind === 'object' && res.obj.kind !== 'information' && !isSkillFolder(res);
  if (asHeading) {
    // The file that the thing goes to is there once the edits are carried out.
    if (checkHeadingKeepsItsSlug(ed, from, to, c) && !plan.willHold(fileOfHeading(res.obj.kind, to))) note(c, ed, 'no container');
  } else if (to === '' || to.includes('#')) {
    // A folder or a file goes to a path: an address with `#`, or an empty one, names another kind of thing.
    note(c, ed, 'other kind');
  }
  if (toPath && toPath !== '.' && isDotOrEscape(toPath)) note(c, ed, 'dot name', to);
  if (before.isInsideMounted(from, true) || before.isInsideMounted(to, false)) note(c, ed, 'inside a package');
  // A target may be a place that the same change vacates.
  if (plan.movedTo.has(to) || (!plan.isVacated(to) && before.resolve(to, false) !== null)) note(c, ed, 'target exists', to);
  plan.movedTo.add(to);
  plan.record(ed, from, res.file || from, { destFile: toPath });
}

/** The file that holds a thing written as a heading, by its kind and its address. */
function fileOfHeading(kind, addr) {
  const hash = addr.indexOf('#');
  if (kind === 'rule') return facePath(addr.slice(0, hash));
  if (kind === 'tool') return skillFileOf(addr.slice(0, hash));
  if (kind === 'way') return faceOfHeadingWay(addr);
  return addr.slice(0, hash);
}

/** What each move carries: files with their folder, one file, or the lines of a thing written as a heading. */
function whatMoves(eds, c) {
  const { before, files } = c;
  return eds.map((ed) => {
    const [from, to] = ed.args;
    const res = before.resolve(from, false);
    if (res.kind === 'part' || res.kind === 'folder' || isSkillFolder(res)) {
      // The files of the folder in the state before: a file that an earlier edit of the change made stays where it is.
      const movedFiles = [...files].filter(([p]) => p.startsWith(from + '/') && c.stateObj.files.has(p));
      return { ed, kind: 'dir', from, to, movedFiles, isSkill: res.kind === 'object' };
    }
    if (res.kind === 'file' || res.obj.kind === 'information') {
      return { ed, kind: 'file', from, to, buf: files.get(res.file) };
    }
    // A rule, a way of working or a know-how written as a heading, a tool, a passage: its lines.
    return { ed, kind: 'heading', from, to, obj: res.obj, dstFile: fileOfHeading(res.obj.kind, to) };
  });
}

/** Put the files of a folder at its new path. A skill folder is named by its last segment: `name:` follows it. */
function placeFolder(snap, c) {
  const { editor, addressMap } = c;
  const { facts, valid } = c.before;
  for (const [p, buf] of snap.movedFiles) {
    const newP = snap.to + p.slice(snap.from.length);
    editor.moveFile(p, buf, newP);
    if (snap.isSkill && newP === `${snap.to}/SKILL.md`) {
      const updated = setHeaderKey(editor.linesNow(newP).lines, 'name', lastSegment(snap.to));
      if (updated) editor.putLinesNow(newP, updated);
    }
  }
  addressMap.set(snap.from, snap.to);
  if (valid) {
    for (const o of facts.objects.values()) {
      if (o.address.startsWith(snap.from + '/') || o.address.startsWith(snap.from + '#')) {
        addressMap.set(o.address, snap.to + o.address.slice(snap.from.length));
      }
    }
    for (const pt of facts.parts.values()) {
      if (pt.address.startsWith(snap.from + '/')) {
        addressMap.set(pt.address, snap.to + pt.address.slice(snap.from.length));
      }
    }
  }
}

function placeFile(snap, c) {
  const { addressMap } = c;
  const { facts, valid } = c.before;
  c.editor.moveFile(snap.from, snap.buf, snap.to);
  addressMap.set(snap.from, snap.to);
  if (valid) {
    for (const o of facts.objects.values()) {
      if (o.address.startsWith(snap.from + '#')) {
        addressMap.set(o.address, snap.to + o.address.slice(snap.from.length));
      }
    }
  }
}

/** Take the lines of a thing written as a heading out of its file; each keeps what it stands for in the file it goes to. */
function takeHeading(snap, c) {
  const { editor } = c;
  const first = editor.placeNow(snap.obj.file, snap.obj.first);
  const last = editor.placeNow(snap.obj.file, snap.obj.last);
  snap.lines = editor.linesNow(first.path).lines.slice(first.index, last.index + 1);
  snap.was = snap.lines.map((_, i) => editor.carry(first.path, first.index + i, snap.dstFile));
  editor.dropLinesNow(first.path, first.index + 1, last.index + 1);
}

const SECTION_OF = { rule: '## Rules', way: '## Ways of working' };

/**
 * Put the lines of a thing written as a heading into the file its new address names, as a new thing of its kind
 * is added there: below the last of its kind in a face, at the end of any other file.
 */
function placeHeading(snap, c) {
  const { editor, addressMap } = c;
  const { obj, dstFile, lines, was } = snap;
  if (!c.files.get(dstFile)) throw new RefusalError('R05', 'no container', String(snap.ed.lineNo));
  if (SECTION_OF[obj.kind]) {
    editor.addLinesToFace(dstFile, SECTION_OF[obj.kind], obj.kind, lines, thingsBefore(c.before, obj.kind), was);
  } else {
    editor.appendAtEndNow(dstFile, lines, was);
  }
  addressMap.set(snap.from, snap.to);
  // The passages inside a passage go with it: each keeps its slug in the file it is in now.
  const hash = snap.from.indexOf('#');
  if (hash === -1) return;
  for (const o of c.before.facts.objects.values()) {
    if (o.file === obj.file && o.first > obj.first && o.last <= obj.last && o.address.startsWith(snap.from.slice(0, hash + 1))) {
      addressMap.set(o.address, snap.to.slice(0, snap.to.indexOf('#')) + o.address.slice(hash));
    }
  }
}

// Folders and files first, then the things written as headings: the address a heading moves to is an address of
// the state after every move, so the file it names may be one that another move of the change has just placed.
// In each of the two rounds every source is removed before any destination is placed: two moves of one change may
// so exchange two places.
function execute(eds, c) {
  if (eds.length === 0) return;
  const moves = whatMoves(eds, c);
  const whole = moves.filter((snap) => snap.kind !== 'heading');
  const headings = moves.filter((snap) => snap.kind === 'heading');
  for (const snap of whole) for (const [p] of snap.kind === 'dir' ? snap.movedFiles : [[snap.from]]) c.files.delete(p);
  for (const snap of whole) (snap.kind === 'dir' ? placeFolder : placeFile)(snap, c);
  for (const snap of headings) takeHeading(snap, c);
  for (const snap of headings) {
    // A file that the change makes, or writes whole, gets the heading once it is written.
    if (!c.files.get(snap.dstFile) || c.plan.wholeWrites.has(snap.dstFile)) c.afterWholeWrites.push(() => placeHeading(snap, c));
    else placeHeading(snap, c);
  }
}

export const move = { worksOnInvalidState: () => true, places: (args) => [args[0], args[1]], validate, execute };
