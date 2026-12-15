// Stratum 4, the reach of every fault, and the facts (3.1.5 to 3.1.7). The references are dark after stratum 4 when
// their target lies in O; every way of working and part gets its gaps; the lines are sorted by their bytes.

import { cmpBytes } from '../order.mjs';
import { partDigest } from './digest.mjs';
import { fact, fieldLines, objectLines, refLines, rowLines } from './emit.mjs';
import { formsIn, labelAll } from './labels.mjs';
import { stage4Notices } from './notices.mjs';
import { deliveryLines, headDigest, outcomes } from './outcome.mjs';
import { atOrBelow } from './paths.mjs';
import { textOf } from './stratum0.mjs';
import { stratum4 } from './stratum4.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Ref} Ref
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Finding} Finding
 * @typedef {import('./deliver.mjs').Graph} Graph
 * @typedef {import('./report.mjs').Report} Report
 * @typedef {(...members: Array<string | number | null>) => void} Put
 * @typedef {object} Context
 * @property {import('./stratum0.mjs').State} state
 * @property {import('./index.mjs').Suite} suite
 * @property {{ files: Map<string, FileRec> }} s0
 * @property {import('./stage2.mjs').Read} read
 * @property {Report} report
 * @property {Ref[]} refs the references stratum 3b tested
 * @property {import('./mounts.mjs').Mounts} mounts
 * @property {Map<Thing, FileRec | null>} scripts
 * @property {FileRec[]} sorted
 * @property {Map<string, Finding>} g4
 */

/**
 * The code closure of a tool (3.5): its script, and every other file at or below the folder of its skill file that
 * lies under no other instruction file's folder and is not a view.
 * @param {Context} c @param {Thing} tool
 * @returns {FileRec[]}
 */
function closureOf(c, tool) {
  const dir = tool.file.dir;
  const script = c.scripts.get(tool) ?? null;
  const inner = c.sorted.filter((f) => (f.cls === 'face' || f.cls === 'skill') && f.dir !== dir && atOrBelow(f.dir, dir)).map((f) => f.dir);
  const files = c.sorted.filter((f) => f !== tool.file && f.cls !== 'view' && atOrBelow(f.path, dir) && f.path !== dir
    && !inner.some((d) => atOrBelow(f.path, d)));
  return script && !files.includes(script) ? [script, ...files] : files;
}

/**
 * The graph delivery reads, with the units of a stratum.
 * @param {Context} c @param {string} upTo
 * @returns {Graph}
 */
function graphOf(c, upTo) {
  /** @type {Map<Thing | Part, Ref[]>} */
  const refsBy = new Map();
  for (const ref of c.refs) refsBy.set(ref.source, [...(refsBy.get(ref.source) ?? []), ref]);
  const packages = new Set(c.mounts.accepted.keys());
  return {
    refsBy, parts: c.read.parts,
    isOut: (thing) => 'kind' in thing && c.report.thingOut(thing, upTo) !== null,
    packageOf: (dir) => {
      for (let d = dir; d !== ''; d = d.includes('/') ? d.slice(0, d.lastIndexOf('/')) : '') if (packages.has(d)) return d;
      return null;
    },
    closureOf: (tool) => closureOf(c, tool),
    scriptOf: (tool) => c.scripts.get(tool) ?? null,
  };
}

/**
 * A reference whose target stratum 3b or 4 put out is dark after stratum 4, with the unit that holds its target.
 * @param {Context} c
 */
function darkenAfterStratum4(c) {
  for (const ref of c.refs) {
    const t = ref.target?.thing;
    if (!ref.target || !t) continue;
    const cause = 'kind' in t ? c.report.thingOut(t, '4') : c.report.fileOut(t.face, '4');
    if (!cause) continue;
    ref.address = ref.target.address;
    ref.target = null;
    ref.cause = cause;
  }
  labelAll(c.refs, formsIn(c.s0.files));
}

/**
 * The `base` line: v(S), the greatest age among the characters of S that the table holds, and u(S), the number of
 * characters it does not hold.
 * @param {Context} c @param {Put} put
 */
function baseLine(c, put) {
  const { identity } = c.suite;
  /** @type {string | null} */
  let v = null;
  let u = 0;
  const texts = [...c.s0.files.keys(), ...[...c.s0.files.values()].map(charactersOf)];
  for (const text of texts) {
    const seen = charsRead(text);
    for (const ch of new Set(seen)) v = greater(identity, identity.ageOf(/** @type {number} */ (ch.codePointAt(0))), v);
    if (seen === text) u += unknownIn(identity, text);
  }
  // A state with no character the table holds needs no version of it: the smallest age, which every table holds.
  put('base', '2.0', v ?? identity.earliest, u);
}

/**
 * The characters a file brings to S: the text of a `.md` file, and of a view too when it is UTF-8 (a view is a `.md`
 * file whose bytes are carried, not refused); nothing for any other file.
 * @param {import('./model.mjs').FileRec} file
 * @returns {string}
 */
function charactersOf(file) {
  if (file.cls === 'view' && file.bytes !== null) return textOf(file.bytes) ?? '';
  return file.text ?? '';
}

/**
 * The characters of a text whose ages the `base` line reads: an ASCII text counts as the one character `a`, or as
 * none when it is empty.
 * @param {string} text
 * @returns {string}
 */
function charsRead(text) {
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 0x7f) return text;
  return text === '' ? '' : 'a';
}

/**
 * The greater of two ages of the table, null being less than any age.
 * @param {Context['suite']['identity']} identity @param {string | null} age @param {string | null} v
 * @returns {string | null}
 */
function greater(identity, age, v) {
  if (age === null) return v;
  return v === null || identity.cmpVersion(age, v) > 0 ? age : v;
}

/**
 * The number of characters of class U in a text: `ignorable.txt` holds the reserved default-ignorable code points.
 * @param {Context['suite']['identity']} identity @param {string} text
 * @returns {number}
 */
function unknownIn(identity, text) {
  let u = 0;
  for (const ch of text) {
    const cp = /** @type {number} */ (ch.codePointAt(0));
    if (identity.classOf(cp) === 'U' && !identity.ignorable(cp)) u++;
  }
  return u;
}

/**
 * The lines of every part, of its head and of its items that are not out.
 * @param {Context} c @param {Put} put
 */
function partLines(c, put) {
  for (const part of c.read.parts.values()) {
    const read = part.titleIndex >= 0;
    put('part', part.address, part.parent ? part.parent.address : null, part.title, part.base, read ? 1 : 0, read ? part.headLast : 0, headDigest(part), partDigest(part.dir, c.sorted));
    if (read && c.report.fileOut(part.face) === null) readPartLines(c, put, part);
  }
}

/**
 * The lines of a part whose face was read and is not out: its title, its head, its sections and its items.
 * @param {Context} c @param {Put} put @param {Part} part
 */
function readPartLines(c, put, part) {
  put('field', part.address, 'title', part.title, part.titleIndex + 1);
  for (const head of part.heads) if (!c.report.thingOut(head)) fieldLines(put, part.address, head.fields);
  if (part.views) put('field', part.address, 'Views', `${part.views.view} ${part.views.lang}`, part.views.line);
  for (const section of part.sections) put('section', part.address, section.slug, section.line);
  for (const item of [...part.rules, ...part.ways]) if (!c.report.thingOut(item)) objectLines(put, item, item.kind);
}

/**
 * The lines of the skill folders, their tools, the information files, their passages and the examples.
 * @param {Context} c @param {Put} put
 */
function thingLines(c, put) {
  for (const way of c.read.skills.values()) if (!c.report.thingOut(way)) skillLines(c, put, way);
  for (const ways of [c.read.ways.values(), c.read.skills.values()]) {
    for (const way of ways) if (way.followedOnly && !c.report.thingOut(way)) put('not-offered', way.address);
  }
  for (const info of c.read.infos.values()) if (!c.report.thingOut(info)) informationLines(c, put, info);
  exampleLines(c, put);
}

/**
 * The lines of a skill folder that is not out, and of its tools.
 * @param {Context} c @param {Put} put @param {Thing} way
 */
function skillLines(c, put, way) {
  objectLines(put, way, 'way');
  if (way.title && way.titleLine) put('field', way.address, 'title', way.title, way.titleLine);
  const header = way.header;
  if (header?.name) put('field', way.address, 'name', header.name.value, header.name.line);
  if (header?.description) put('field', way.address, 'description', header.description.value, header.description.line);
  for (const tool of way.tools) if (!c.report.thingOut(tool)) toolLines(c, put, tool);
}

/**
 * The lines of an information file that is not out, and of its passages. Place decides kind: every passage of an
 * information file is an `information` object, a table and a record included; what makes one a table or a record is
 * its `Table:` or `Record:` field line, which a passage that is not out always has in the facts (an E221 or an E222
 * on that line puts it out).
 * @param {Context} c @param {Put} put @param {Thing} info
 */
function informationLines(c, put, info) {
  objectLines(put, info, 'information');
  for (const p of info.passages) {
    if (c.report.thingOut(p)) continue;
    objectLines(put, p, 'information');
    if (p.table) rowLines(put, p.address, p.table);
  }
}

/**
 * The lines of the examples that are not out.
 * @param {Context} c @param {Put} put
 */
function exampleLines(c, put) {
  for (const ex of c.read.examples) {
    if (c.report.thingOut(ex)) continue;
    const expected = ex.targets.length > 0 ? ex.targets.map((t) => t.text).join(', ') : 'none';
    put('example', ex.address, 'route', /** @type {Part} */ (ex.part).address, ex.file.path, ex.index + 1, ex.request, expected);
  }
}

/**
 * The lines of a tool that is not out: its object, its rows and examples, its script and its code closure.
 * @param {Context} c @param {Put} put @param {Thing} tool
 */
function toolLines(c, put, tool) {
  objectLines(put, tool, 'tool');
  if (tool.table) {
    rowLines(put, tool.address, tool.table);
    for (const row of tool.table.rows) {
      const address = `${tool.address}[${row.cells.slice(0, -1).join(',')}]`;
      put('example', address, 'tool', /** @type {Part} */ (tool.part).address, tool.file.path, row.line, row.cells.slice(0, -1).join('\n'), row.cells[row.cells.length - 1]);
      put('edge', address, 'tests', tool.address);
    }
  }
  const script = c.scripts.get(tool);
  const field = tool.fields.find((f) => f.token === 'Script' && !f.repeated);
  if (script && field) {
    put('ref', tool.file.path, field.index + 1, field.at + 1, field.at + Array.from(field.value).length, 'Script', script.path);
    put('edge', tool.address, 'runs', script.path);
  }
  for (const file of closureOf(c, tool)) if (file !== script) put('edge', tool.address, 'beside', file.path);
}

/**
 * The `ref`, `edge` and `row` answer lines of the references, and the lines of the accepted mounts.
 * @param {Context} c @param {Put} put
 */
function linkLines(c, put) {
  const edges = new Set();
  for (const ref of c.refs) {
    if (!ref.target && !ref.cause) continue;
    if (c.report.fileOut(ref.file) || (ref.holder && c.report.thingOut(ref.holder))) continue;
    refLines(put, ref, edges);
    if (ref.target?.kind === 'row') put('row', ref.target.address, /** @type {number} */ (ref.target.line), 'answer');
  }
  for (const [dir, mount] of c.mounts.accepted) {
    const package_ = c.read.parts.get(dir);
    if (!package_) continue;
    const head = mount.holder.heads.find((h) => h.index === mount.field.index);
    if (head && !c.report.thingOut(head)) put('ref', mount.holder.face.path, mount.field.index + 1, mount.field.at + 1, mount.field.at + Array.from(mount.text).length, 'Mounts', package_.address);
    put('edge', mount.holder.address, 'mounts', package_.address);
    put('field', package_.address, 'Pin', mount.pin, mount.field.index + 1);
  }
}

/**
 * The facts of the state.
 * @param {Context} c
 * @returns {string}
 */
export function emitFacts(c) {
  /** @type {Set<string>} */
  const lines = new Set();
  /** @type {Put} */
  const put = (...members) => { lines.add(fact(members)); };
  baseLine(c, put);
  for (const f of c.sorted) put('file', f.path, f.cls, f.bytes === null ? null : f.bytes.length, f.digest === null ? null : `sha256:${f.digest}`);
  if (c.report.root) {
    // A state none holds its base and file lines, the one finding of unit root, and its state line (3.7).
    put('finding', c.report.root.code, c.report.root.place, c.report.root.argument);
    put('state', 'none', c.report.root.code);
    return `${[...lines].sort(cmpBytes).join('\n')}\n`;
  }
  const parts = [...c.read.parts.values()];
  const rules = parts.flatMap((p) => p.rules);
  const ways = [...c.read.ways.values(), ...c.read.skills.values()];
  const xs = [...parts, ...ways];
  stratum4({ graph: graphOf(c, '3b'), report: c.report, rules, targets: xs, mounts: c.mounts.accepted, parts: c.read.parts, sorted: c.sorted });
  darkenAfterStratum4(c);
  const graph = graphOf(c, '4');
  const all = outcomes({ graph, report: c.report, g4: c.g4, refsBy: graph.refsBy }, xs);
  const records = [...c.read.infos.values()].flatMap((i) => i.passages.filter((p) => p.kind === 'record'));
  const instructionFiles = c.sorted.filter((f) => f.cls === 'face' || f.cls === 'skill');
  stage4Notices({ report: c.report, graph, refs: c.refs, outcomes: all, rules, ways, records, instructionFiles });
  partLines(c, put);
  thingLines(c, put);
  linkLines(c, put);
  for (const [path, first, last, kind] of c.read.free) put('free', path, first, last, kind);
  deliveryLines(put, all);
  for (const f of c.report.findings.values()) put('finding', f.code, f.place, f.argument);
  for (const o of c.report.outs) put('out', o.unit, o.unitAddress, o.code, o.place);
  const errors = [...c.report.findings.values()].filter((f) => f.code.startsWith('E')).length;
  const gapped = all.filter((o) => o.gaps.length > 0).length;
  if (errors === 0) put('state', 'valid');
  else put('state', 'partial', errors, gapped);
  return `${[...lines].sort(cmpBytes).join('\n')}\n`;
}
