// The findings of a state and the units they put out (3.1.1). A finding is one line of the facts however many units
// it puts out; each unit it puts out is one `out` line. The unit of a code comes from the column `unit` of the
// register, and a code whose unit is `by-place` takes the unit its caller computed by the clauses of 3.1.3: a unit
// of another kind than the register gives is a defect of the reader, and is thrown as one.

import { cmpBytes } from '../order.mjs';
import { atOrBelow } from './paths.mjs';

/**
 * @typedef {import('./model.mjs').Finding} Finding
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').UnitKind} UnitKind
 * @typedef {{ kind: 'item', thing: Thing } | { kind: 'file', file: FileRec } | { kind: 'entry' | 'package', path: string }
 *   | { kind: 'none' } | { kind: 'root' }} Unit
 */

/** The strata in their order (3.1.5); a query up to a stratum reads the units of that stratum and the earlier ones. */
const STRATA = ['1', '2', '3a', '3b', '4'];

/** The bytes of a finding's line in the facts, by which findings are ordered as the facts order them. @param {Finding} f */
const lineOf = (f) => JSON.stringify(['finding', f.code, f.place, f.argument]);

/**
 * Of several units that hold one thing, the one whose finding comes first in the order of the facts (3.2, Dark), so
 * that the cause never depends on the order in which the files were read.
 * @param {Array<Finding | null | undefined>} units
 * @returns {Finding | null}
 */
function firstInFacts(units) {
  /** @type {Finding | null} */
  let first = null;
  for (const u of units) if (u && (first === null || cmpBytes(lineOf(u), lineOf(first)) < 0)) first = u;
  return first;
}

/** @param {string} stratum */
const rank = (stratum) => {
  const r = STRATA.indexOf(stratum);
  if (r < 0) throw new Error(`report.mjs: no stratum "${stratum}"`);
  return r;
};

export class Report {
  /** @param {Map<string, string>} units the column `unit` of the register, by code */
  constructor(units) {
    this.units = units;
    /** @type {Map<string, Finding>} the findings, by code, place and argument */
    this.findings = new Map();
    /** @type {Finding[]} every unit put out, with the finding that puts it out */
    this.outs = [];
    /** @type {Map<string, Finding[]>} entry and package units, by path */
    this.outPaths = new Map();
    /** @type {Map<string, Finding[]>} file units, by path */
    this.outFiles = new Map();
    /** @type {Map<string, Finding[]>} item units, by the path of their file */
    this.outItems = new Map();
    /** @type {Finding | null} the first finding of unit `root`: the folder is no BASE folder */
    this.root = null;
  }

  /**
   * A notice: a finding that puts nothing out.
   * @param {string} code @param {string} place @param {string} [argument]
   */
  notice(code, place, argument = '') {
    this.add(code, place, argument);
  }

  /**
   * An error finding and the unit it puts out.
   * @param {string} code @param {string} place @param {string} argument @param {string} stratum @param {Unit} unit
   * @returns {Finding}
   */
  error(code, place, argument, stratum, unit) {
    const column = this.units.get(code);
    if (column === undefined) throw new Error(`report.mjs: the register has no row ${code}`);
    if (column !== 'by-place' && column !== unit.kind) throw new Error(`report.mjs: ${code} puts out a unit ${column}, not ${unit.kind}`);
    this.add(code, place, argument);
    /** @type {Finding} */
    const finding = { code, place, argument, unit: unit.kind, unitAddress: '', stratum, file: null, thing: null };
    if (unit.kind === 'root' && this.root === null) this.root = finding;
    if (unit.kind === 'item') this.putOut(finding, this.outItems, unit.thing.file.path, unit.thing.address, unit.thing.file, unit.thing);
    else if (unit.kind === 'file') this.putOut(finding, this.outFiles, unit.file.path, unit.file.path, unit.file, null);
    else if (unit.kind === 'entry' || unit.kind === 'package') this.putOut(finding, this.outPaths, unit.path, unit.path, null, null);
    rank(stratum);
    return finding;
  }

  /**
   * The second unit one finding puts out (3.1.1, Containment): a mounted folder that holds an entry out by its name
   * or by E116 is out as a package, with the same code and place.
   * @param {Finding} finding @param {string} path
   */
  alsoPackage(finding, path) {
    this.putOut({ ...finding, unit: 'package', stratum: '3b' }, this.outPaths, path, path, null, null);
  }

  /**
   * @param {Finding} finding @param {Map<string, Finding[]>} index @param {string} key @param {string} address
   * @param {FileRec | null} file @param {Thing | null} thing
   */
  putOut(finding, index, key, address, file, thing) {
    const out = { ...finding, unitAddress: address, file, thing };
    const list = index.get(key) ?? [];
    if (list.some((f) => f.code === out.code && f.place === out.place && f.unitAddress === address && f.thing === thing)) return;
    list.push(out);
    index.set(key, list);
    this.outs.push(out);
  }

  /** @param {string} code @param {string} place @param {string} argument */
  add(code, place, argument) {
    const key = `${code}\n${place}\n${argument}`;
    if (!this.findings.has(key)) this.findings.set(key, { code, place, argument, unit: 'none', unitAddress: '', stratum: '', file: null, thing: null });
  }

  /**
   * The entry or package unit, of a stratum up to `upTo`, that holds a path; of several, the first in the facts.
   * @param {string} path @param {string} [upTo]
   * @returns {Finding | null}
   */
  pathOut(path, upTo = '4') {
    const limit = rank(upTo);
    const held = [...this.outPaths].filter(([at]) => atOrBelow(path, at)).flatMap(([, list]) => list);
    return firstInFacts(held.filter((f) => rank(f.stratum) <= limit));
  }

  /**
   * The unit that puts a whole file out: the file itself, or an entry or a package that holds it.
   * @param {FileRec} file @param {string} [upTo]
   * @returns {Finding | null}
   */
  fileOut(file, upTo = '4') {
    const limit = rank(upTo);
    return firstInFacts([...(this.outFiles.get(file.path) ?? []).filter((f) => rank(f.stratum) <= limit), this.pathOut(file.path, upTo)]);
  }

  /**
   * The unit that puts a thing out: its own item, an item whose lines hold its lines, its file, or what holds it; of
   * several, the first in the facts.
   * @param {Thing} thing @param {string} [upTo]
   * @returns {Finding | null}
   */
  thingOut(thing, upTo = '4') {
    const limit = rank(upTo);
    const items = (this.outItems.get(thing.file.path) ?? []).filter((f) => rank(f.stratum) <= limit);
    const holding = items.filter((f) => f.thing === thing || (f.thing !== null && f.thing.kind !== 'head' && f.thing.first <= thing.first && thing.last <= f.thing.last));
    return firstInFacts([...holding, this.fileOut(thing.file, upTo)]);
  }

  /**
   * Every unit that damages a file (3.1.6): the file out, an entry or a package out that holds it, an item out in it.
   * @param {FileRec} file
   * @returns {Finding[]}
   */
  damaging(file) {
    /** @type {Finding[]} */
    const out = [...(this.outFiles.get(file.path) ?? []), ...(this.outItems.get(file.path) ?? [])];
    for (const [at, list] of this.outPaths) if (atOrBelow(file.path, at)) out.push(...list);
    return out;
  }

  /** Whether some error finding stands. */
  hasError() {
    for (const f of this.findings.values()) if (f.code.startsWith('E')) return true;
    return false;
  }
}
