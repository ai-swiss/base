// Mounted folders (3.1.3, Mounted folders stay closed). A folder of F' that a `Mounts:` line names is mounted,
// whatever it holds; the line counts when it passes its grammar, in a face that is out or not. A mounted folder is a
// sound package only if its own face declares it and stratum 4 finds its pin equal: in every other case it is out
// as a unit `package`. A declared folder below the root that no line read names is out by E322.

import { cmpBytes } from '../order.mjs';
import { cutReference } from './resolve.mjs';
import { lineAt } from './item.mjs';
import { atOrBelow, parentOf } from './paths.mjs';

/**
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Field} Field
 * @typedef {import('./model.mjs').Finding} Finding
 * @typedef {import('./report.mjs').Report} Report
 * @typedef {{ holder: Part, field: Field, path: string, pin: string, item: Thing | undefined }} MountLine
 * @typedef {{ holder: Part, field: Field, pin: string, text: string }} Mount
 */

/**
 * The mounts of a state, read from every `Mounts:` line that passes its grammar.
 * @typedef {object} Mounts
 * @property {Map<string, Mount>} accepted the packages, by folder
 * @property {Set<string>} mounted every folder a line names, accepted or not
 * @property {(dir: string) => string | null} packageOf the innermost package that holds a folder
 */

/**
 * The folder a `Mounts:` reference names from the folder of its face, as written: its path from the root (`./k`, `k/`
 * and `k` alike), where a path that ends in `AGENTS.md` names the folder of that face when `isPart` holds for it (3.5,
 * the resolver, step 4), with the fragment it carries; null when the reference names no path. M passes the parts it
 * read; the edit lines, which read a head where the facts hold none, take every such folder as a part.
 * @param {string} text @param {string} dir the folder of the face @param {(dir: string) => boolean} isPart
 * @returns {{ dir: string, fragment: string | null } | null}
 */
export function mountedFolder(text, dir, isPart) {
  const cut = cutReference(text, dir, false);
  if (!('path' in cut) || cut.self || cut.row !== null) return null;
  const face = cut.path === 'AGENTS.md' || cut.path.endsWith('/AGENTS.md') ? cut.path.slice(0, -'AGENTS.md'.length).replace(/\/$/, '') : null;
  return { dir: face !== null && isPart(face) ? face : cut.path, fragment: cut.fragment };
}

/**
 * The folder a `Mounts:` line of a face mounts, or '' when it mounts none: a fragment must name a heading of that
 * part's face which opens no item (3.5, the resolver, step 6; `Mounts: k#rules` mounts `k`).
 * @param {Map<string, Part>} parts @param {string} text @param {string} dir the folder of the face
 * @returns {string}
 */
function mountedPath(parts, text, dir) {
  const named = mountedFolder(text, dir, (d) => parts.has(d));
  if (named === null) return '';
  if (named.fragment === null) return named.dir;
  const part = parts.get(named.dir);
  return part && part.anchors.get(named.fragment) === part ? named.dir : '';
}

/**
 * The reference and the pin of a `Mounts:` value that passes its grammar (3.4): one reference, one space, `sha256:` and
 * 64 hexadecimal digits; else null.
 * @param {string} value
 * @returns {{ text: string, pin: string } | null}
 */
export function mountValue(value) {
  const m = /^([^ \t]+) (sha256:[0-9a-f]{64})$/.exec(value);
  return m ? { text: m[1], pin: m[2] } : null;
}

/**
 * The `Mounts:` lines of every face, sorted by the holder's address and the line.
 * @param {Map<string, Part>} parts
 * @returns {MountLine[]}
 */
function mountLines(parts) {
  /** @type {MountLine[]} */
  const lines = [];
  for (const holder of parts.values()) {
    for (const field of holder.fields) {
      const value = field.token === 'Mounts' && !field.refused ? mountValue(field.value) : null;
      if (value === null) continue;
      const path = mountedPath(parts, value.text, holder.dir);
      const item = holder.heads.find((h) => h.index === field.index);
      lines.push({ holder, field, path, pin: value.pin, item });
    }
  }
  return lines.sort((a, b) => cmpBytes(a.holder.address, b.holder.address) || a.field.index - b.field.index);
}

/**
 * The innermost folder of a set that holds a folder, or null.
 * @param {Set<string>} set @param {string} dir
 * @returns {string | null}
 */
function innermost(set, dir) {
  for (let d = dir; d !== ''; d = parentOf(d)) if (set.has(d)) return d;
  return null;
}

/**
 * Whether a `Mounts:` line names a declared part below its holder, in the same package as its holder, that no other
 * line names.
 * @param {Map<string, Part>} parts @param {Set<string>} mounted @param {MountLine[]} lines @param {MountLine} line
 * @returns {boolean}
 */
function accepts(parts, mounted, lines, line) {
  const named = parts.get(line.path);
  if (named === undefined || !named.declared || line.path === line.holder.dir || !atOrBelow(line.path, line.holder.dir)) return false;
  return innermost(mounted, parentOf(line.path)) === innermost(mounted, line.holder.dir) && lines.filter((l) => l.path === line.path).length === 1;
}

/**
 * E322 for a declared folder that no line mounts, and the second unit of a mounted folder that holds an entry out
 * by its name or by E116.
 * @param {{ parts: Map<string, Part>, declared: (dir: string) => boolean, report: Report, entryCause: (dir: string) => Finding | null }} ctx
 * @param {Set<string>} mounted
 */
function closedFolders(ctx, mounted) {
  for (const part of ctx.parts.values()) {
    if (part.dir !== '' && ctx.declared(part.dir) && !mounted.has(part.dir)) ctx.report.error('E322', part.face.path, '', '3b', { kind: 'package', path: part.dir });
  }
  for (const dir of mounted) {
    const cause = ctx.entryCause(dir);
    if (cause) ctx.report.alsoPackage(cause, dir);
  }
}

/**
 * E325 for a dot entry in a package, and N423 in its place for a file the system writes by itself, a dot entry or not.
 * @param {{ dots: string[], system: string[], report: Report }} ctx @param {Set<string>} packages
 */
function entriesInPackages(ctx, packages) {
  const system = new Set(ctx.system);
  for (const dot of ctx.dots) {
    const pkg = innermost(packages, parentOf(dot));
    if (pkg !== null && !system.has(dot)) ctx.report.error('E325', dot, '', '3b', { kind: 'package', path: pkg });
  }
  for (const path of system) if (innermost(packages, parentOf(path)) !== null) ctx.report.notice('N423', path);
}

/**
 * Stratum 3, the mounts: E320 for a line that fails (unit `package` when it names a folder of F', else its line),
 * but for a folder that holds an entry out by its name or by E116, which that finding alone puts out,
 * E322 for a declared folder that no line names, E325 for a dot entry in a package, N423 in its place for a file the
 * system writes by itself (a dot entry or not), and the second unit of an entry out by its name or by E116 inside a
 * mounted folder.
 * @param {{ parts: Map<string, Part>, folders: Set<string>, declared: (dir: string) => boolean, dots: string[],
 *   system: string[], report: Report, entryCause: (dir: string) => Finding | null }} ctx
 * @returns {Mounts}
 */
export function readMounts(ctx) {
  const { parts, folders, report } = ctx;
  const lines = mountLines(parts);
  const mounted = new Set(lines.filter((l) => l.path !== '' && folders.has(l.path)).map((l) => l.path));
  /** @type {Map<string, Mount>} */
  const accepted = new Map();
  for (const line of lines) {
    // A folder that holds an entry out by its name (G4) or by E116 is out by that finding alone: no E320, and no
    // pin is compared, so no E321 (3.2, Mounted folders stay closed, third case).
    if (mounted.has(line.path) && ctx.entryCause(line.path)) continue;
    if (accepts(parts, mounted, lines, line) && !accepted.has(line.path)) {
      accepted.set(line.path, { holder: line.holder, field: line.field, pin: line.pin, text: line.field.value.slice(0, line.field.value.indexOf(' ')) });
      continue;
    }
    const place = lineAt(line.holder.face, line.field.index);
    if (mounted.has(line.path)) report.error('E320', place, '', '3b', { kind: 'package', path: line.path });
    else if (line.item) report.error('E320', place, '', '3b', { kind: 'item', thing: line.item });
  }
  closedFolders(ctx, mounted);
  const packages = new Set([...mounted, ...[...parts.values()].filter((p) => p.dir !== '' && ctx.declared(p.dir)).map((p) => p.dir)]);
  entriesInPackages(ctx, packages);
  return { accepted, mounted, packageOf: (dir) => innermost(packages, dir) };
}
