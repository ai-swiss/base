// Strata 3a and 3b (3.1.5). 3a: two things with one address (E301), and the plain headings of an information file
// whose shared address a reference names (E260). 3b: every other test of stage 3, on the references of the things
// that are not out after 3a; a reference whose target 3a put out, or that case (b) covers, is dark and raises no code.

import { lineAt } from './item.mjs';
import { atOrBelow, joinPath } from './paths.mjs';
import { cutReference, resolve } from './resolve.mjs';

/**
 * @typedef {import('./model.mjs').Ref} Ref
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Target} Target
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./resolve.mjs').Index} Index
 * @typedef {Index & { folders: Set<string>, packageOf: (dir: string) => string | null }} Stage3
 */

/**
 * Stratum 3a.
 * @param {Stage3} s @param {Ref[]} refs
 */
export function stratum3a(s, refs) {
  sharedAddresses(s);
  doubledHeadings(s, citedAddresses(s, refs));
}

/**
 * E301: a way of working of a face whose address is a file or a folder; a skill folder there is out as its file.
 * @param {Stage3} s
 */
function sharedAddresses(s) {
  for (const way of s.ways.values()) {
    if (s.report.thingOut(way, '2') || !way.addressed) continue;
    if (!s.files.has(way.address) && !s.folders.has(way.address)) continue;
    s.report.error('E301', way.address, '', '3a', { kind: 'item', thing: way });
    const skill = s.skills.get(way.address);
    if (skill) s.report.error('E301', way.address, '', '3a', { kind: 'file', file: skill.file });
  }
}

/**
 * The addresses with a fragment that the references as written name, outside the units of O2.
 * @param {Stage3} s @param {Ref[]} refs
 * @returns {Set<string>}
 */
function citedAddresses(s, refs) {
  /** @type {Set<string>} */
  const cited = new Set();
  for (const ref of refs) {
    if (s.report.fileOut(ref.file, '2') || (ref.holder && s.report.thingOut(ref.holder, '2'))) continue;
    const cut = cutReference(ref.text, ref.file.dir, ref.isLink);
    if ('path' in cut && cut.fragment !== null) cited.add(`${cut.self ? ref.file.path : cut.path}#${cut.fragment}`);
  }
  return cited;
}

/**
 * The plain headings of an information file that share an address: E260 on each where a reference names it, N414
 * (`doubled heading`) on each otherwise.
 * @param {Stage3} s @param {Set<string>} cited
 */
function doubledHeadings(s, cited) {
  for (const [address, group] of s.doubled) {
    if (!cited.has(address)) {
      for (const p of group) s.report.notice('N414', lineAt(p.file, p.index), 'doubled heading');
      continue;
    }
    const place = lineAt(group[1].file, group[1].index);
    for (const p of group) s.report.error('E260', place, '', '3a', { kind: 'item', thing: p });
  }
}

/**
 * The code a kind test gives a target, for the use of its reference, or null.
 * @param {Ref} ref @param {Target} t
 * @returns {string | null}
 */
function kindCode(ref, t) {
  const source = /** @type {Thing} */ (ref.source);
  switch (ref.use) {
    case 'Adopts': return adoptsCode(/** @type {Part} */ (/** @type {unknown} */ (ref.source)), t);
    case 'Applies to': return scopeCode(source, t);
    case 'Replaces': return replacesCode(source, t);
    case 'Follows': case 'Record': case 'example': return wayCode(ref.use, source, t);
    default: return null;
  }
}

/**
 * E310, E311 and E318 for an `Applies to:` line.
 * @param {Thing} source @param {Target} t
 * @returns {string | null}
 */
function scopeCode(source, t) {
  if (!['part', 'way', 'information', 'passage', 'table', 'record', 'tool'].includes(t.kind)) return 'E310';
  const part = /** @type {Part} */ (source.part);
  if (!atOrBelow(t.loc, part.dir)) return 'E311';
  return t.thing === part ? 'E318' : null;
}

/**
 * E310 and E312 for a `Replaces:` line.
 * @param {Thing} source @param {Target} t
 * @returns {string | null}
 */
function replacesCode(source, t) {
  if (t.kind !== 'rule' || t.thing === source) return 'E310';
  return /** @type {Thing} */ (t.thing).fields.some((f) => f.token === 'May be replaced.') ? null : 'E312';
}

/**
 * E310 for a `Follows:` line that names no other way of working, and for a record or an example that names no way
 * of working offered for a task.
 * @param {string} use @param {Thing} source @param {Target} t
 * @returns {string | null}
 */
function wayCode(use, source, t) {
  const thing = t.thing;
  const way = thing && 'kind' in thing && thing.kind === 'way' ? thing : null;
  if (use === 'Follows') return way && way !== source ? null : 'E310';
  return way && !way.followedOnly ? null : 'E310';
}

/**
 * E310, E316 and E317 for an `Adopts:` line.
 * @param {Part} part @param {Target} t
 * @returns {string | null}
 */
function adoptsCode(part, t) {
  if (t.kind !== 'part' && t.kind !== 'rule') return 'E310';
  const thing = /** @type {Thing | Part} */ (t.thing);
  if ('kind' in thing && thing.fields.some((f) => f.token === 'Applies to')) return 'E317';
  const owner = 'kind' in thing ? /** @type {Part} */ (thing.part) : thing;
  return atOrBelow(part.dir, owner.dir) ? 'E316' : null;
}

/**
 * A refused reference, by where it stands (3.1.3, clause 4).
 * @param {Stage3} s @param {Ref} ref @param {string} code
 */
function refuse(s, ref, code) {
  const written = /** @type {string[]} */ (ref.file.lines)[ref.index].slice(ref.from, ref.to);
  const place = lineAt(ref.file, ref.index);
  const argument = code === 'E302' ? written : '';
  if (ref.refusal === 'carried') s.report.notice('N408', place, `${code} ${written}`);
  else if (ref.refusal === 'none') s.report.error(code, place, argument, '3b', { kind: 'none' });
  else s.report.error(code, place, argument, '3b', { kind: 'item', thing: ref.refusal });
}

/**
 * Whether the thing a reference stands in is out after stratum 3a: then no test of stage 3 is made on it.
 * @param {Stage3} s @param {Ref} ref
 */
function sourceOut(s, ref) {
  if (s.report.fileOut(ref.file, '3a')) return true;
  return ref.holder !== null && s.report.thingOut(ref.holder, '3a') !== null;
}

/**
 * Stratum 3b on the references.
 * @param {Stage3} s @param {Ref[]} refs
 * @returns {Ref[]} the references that were tested
 */
export function stratum3b(s, refs) {
  /** @type {Ref[]} */
  const tested = [];
  for (const ref of refs) {
    if (sourceOut(s, ref)) continue;
    tested.push(ref);
    const outcome = resolve(ref.file, ref.text, ref.isLink, s, '3a');
    if ('outside' in outcome) continue;
    if ('refused' in outcome) { refuse(s, ref, outcome.refused); continue; }
    if ('dark' in outcome) { ref.cause = outcome.dark; ref.address = outcome.address; continue; }
    acceptTarget(s, ref, outcome.target);
  }
  return tested;
}

/**
 * E324 and the kind test on a reference that resolves; a target that passes both is its target.
 * @param {Stage3} s @param {Ref} ref @param {Target} t
 */
function acceptTarget(s, ref, t) {
  // E324 is tested before the kind, and is then the only finding of the reference (3.5, Packages).
  const pkg = s.packageOf(ref.file.dir);
  if (pkg !== null && !atOrBelow(t.loc, pkg)) {
    s.report.error('E324', lineAt(ref.file, ref.index), '', '3b', { kind: 'package', path: pkg });
    return;
  }
  const code = t.kind === 'row' && ref.use !== 'link' ? 'E310' : kindCode(ref, t);
  if (code) { refuse(s, ref, code); return; }
  ref.target = t;
}

/**
 * E341: a `Script:` line that names no information file inside the skill folder, as a path relative to it.
 * @param {Stage3} s @param {Thing} tool
 * @returns {FileRec | null} the script
 */
export function scriptOf(s, tool) {
  const field = tool.fields.find((f) => f.token === 'Script' && !f.repeated);
  if (!field) return null;
  const dir = /** @type {Thing} */ (tool.owner).file.dir;
  const script = s.files.get(joinPath(dir, field.value));
  if (field.value.split('/').some((seg) => seg === '' || seg.startsWith('.')) || !script || script.cls !== 'information') {
    s.report.error('E341', lineAt(tool.file, field.index), '', '3b', { kind: 'item', thing: tool });
    return null;
  }
  return script;
}
