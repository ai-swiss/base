// Stratum 2 (3.1.5): the grammar of every file whose path lies in no unit of stratum 1 and whose class is not
// `view`. A face that stratum 1 put out is still read for its head; every other out file is not read.

import { readExamples } from './examples.mjs';
import { readFace } from './face.mjs';
import { readInformation } from './information.mjs';
import { parentOf } from './paths.mjs';
import { readSkill } from './skill.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./examples.mjs').Example} Example
 * @typedef {import('./skill.mjs').SkillContext} SkillContext
 */

/**
 * What stratum 2 read.
 * @typedef {object} Read
 * @property {Map<string, Part>} parts by folder
 * @property {Map<string, Thing>} skills the ways of working of skill folders, by folder
 * @property {Map<string, Thing>} ways the ways of working written as headings, by address
 * @property {Map<string, Thing>} infos by path
 * @property {Example[]} examples
 * @property {Map<string, Thing[]>} doubled
 * @property {Array<[string, number, number, string]>} free
 * @property {Array<{ path: string, remark: string, key: string }>} remarks
 */

/**
 * The part that holds a folder: the nearest folder at or above it with a part.
 * @param {Map<string, Part>} parts @param {string} dir
 * @returns {Part | null}
 */
function partOfDir(parts, dir) {
  for (let d = dir; ; d = parentOf(d)) {
    const part = parts.get(d);
    if (part) return part;
    if (d === '') return null;
  }
}

/**
 * E261, E262 and E263: a skill file that stands where no skill folder can, and a face or a skill file inside a
 * skill folder.
 * @param {FileRec} file @param {{ faces: Set<string>, skills: Set<string> }} dirs @param {SkillContext} ctx
 * @returns {boolean} whether the file is out for its place
 */
function misplaced(file, dirs, ctx) {
  const unit = /** @type {const} */ ({ kind: 'file', file });
  let insideSkill = false;
  for (let d = parentOf(file.dir); d !== ''; d = parentOf(d)) if (dirs.skills.has(d) && !dirs.faces.has(d)) insideSkill = true;
  if (file.cls === 'skill' && file.dir === '') { ctx.report.error('E263', file.path, '', '2', unit); return true; }
  if (file.cls === 'skill' && dirs.faces.has(file.dir)) { ctx.report.error('E261', file.path, '', '2', unit); return true; }
  if (file.dir !== '' && insideSkill) { ctx.report.error('E262', file.path, '', '2', unit); return true; }
  return false;
}

/**
 * Stratum 2 over F'.
 * @param {Map<string, FileRec>} files
 * @param {Omit<SkillContext, 'free'>} base
 * @returns {Read}
 */
export function stratum2(files, base) {
  /** @type {Read} */
  const read = { parts: new Map(), skills: new Map(), ways: new Map(), infos: new Map(), examples: [], doubled: new Map(), free: [], remarks: base.remarks };
  const ctx = { ...base, free: read.free, doubled: read.doubled };
  const all = [...files.values()];
  const dirs = { faces: new Set(all.filter((f) => f.cls === 'face').map((f) => f.dir)), skills: new Set(all.filter((f) => f.cls === 'skill').map((f) => f.dir)) };
  const readable = (/** @type {FileRec} */ f) => f.lines !== undefined && ctx.report.fileOut(f, '1') === null;
  for (const file of all.filter((f) => f.cls === 'face')) {
    const part = readFace(file, ctx);
    read.parts.set(file.dir, part);
    if (readable(file)) misplaced(file, dirs, ctx);
    for (const way of part.ways) read.ways.set(way.address, way);
  }
  // The root has no face (3.4, a face, step 4, first case): the folder is no BASE folder, and nothing below has a part.
  if (!read.parts.has('')) ctx.report.error('E232', 'AGENTS.md', '', '2', { kind: 'root' });
  for (const part of read.parts.values()) part.parent = part.dir === '' ? null : partOfDir(read.parts, parentOf(part.dir));
  for (const file of all) readOther(file, read, { dirs, ctx, readable });
  placeThings(read);
  return read;
}

/**
 * Stratum 2 on a file that is no face: a skill file in its place, an information file, an examples file.
 * @param {FileRec} file @param {Read} read
 * @param {{ dirs: { faces: Set<string>, skills: Set<string> }, ctx: Parameters<typeof readSkill>[1] & { doubled: Map<string, Thing[]> }, readable: (f: FileRec) => boolean }} with
 *   the folders of the faces and skill files, the context of the readers, and whether a file can be read
 */
function readOther(file, read, { dirs, ctx, readable }) {
  if (file.cls === 'skill' && readable(file) && !misplaced(file, dirs, ctx)) {
    const way = readSkill(file, ctx);
    if (way) read.skills.set(file.dir, way);
  } else if (file.cls === 'information') {
    read.infos.set(file.path, readInformation(file, ctx, readable(file)));
  } else if (file.cls === 'examples' && readable(file)) {
    if (!dirs.faces.has(file.dir)) ctx.report.error('E280', file.path, '', '2', { kind: 'file', file });
    else read.examples.push(...readExamples(file, ctx));
  }
}

/**
 * The part of every thing: the part that holds its file.
 * @param {Read} read
 */
function placeThings(read) {
  /** @type {Thing[]} */
  const things = [...read.skills.values(), ...read.infos.values(), ...read.examples];
  for (const t of [...things]) things.push(...t.tools, ...t.passages);
  for (const t of things) t.part = partOfDir(read.parts, t.file.dir);
}
