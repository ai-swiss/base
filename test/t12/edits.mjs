// The edits that turn S into S' by the definition of T12 (CONCEPTION 3.1.8): (i) the bytes of a file damaged in S,
// rewritten three ways (random bytes in the lines of its out unit, random lines anywhere in the file, a valid
// repair), or a `Follows:` line added, removed or retargeted in it; the files at or below an out entry or package
// added or removed; (ii) an out entry removed, or renamed within its folder, to `AGENTS.md` or `SKILL.md` only when
// G4 held by it in S. Nothing outside those files changes.

import { renderFile } from './model.mjs';
import { thingsOf } from './draw.mjs';
import { atOrBelow } from './facts.mjs';

/**
 * @typedef {import('./draw.mjs').Drawn} Drawn
 * @typedef {import('./facts.mjs').OutUnit} OutUnit
 * @typedef {import('./model.mjs').Span} Span
 * @typedef {import('./model.mjs').Way} Way
 * @typedef {import('./rng.mjs').Rng} Rng
 * @typedef {{ files: Map<string, Buffer>, unreadable: Map<string, string> }} State
 * @typedef {{ state: State, model: Drawn, spans: Map<string, Span[]> }} Source
 */

/** Lines that the format reads: headings, field lines, links, fences, comments, HTML, text. */
const LINES = [
  '', 'text', '# Title', '## Rules', '## Ways of working', '### Quiet hours', '### Greet', '### Clean',
  'Applies to: k', 'Applies to: greet', 'Replaces: .#deposit', 'May be replaced.', 'Adopts: k', 'Adopts: m#keys',
  'Follows: greet', 'Follows: k/clean', 'Use when: asked.', 'Use when: (followed only)', 'See [n](n.md#rates).',
  'See [w](k/menu).', '```', '```sh', '<!--', '-->', '<!-- note -->', 'a <!-- c --> b', '<div>', '---', 'BASE: 2.0.',
  'Mounts: p sha256:00', '## Tool: price', 'Script: price.sh', 'Effect: (none)',
];

/** @param {Rng} rng @returns {string} a line of random bytes, read back as latin1 so that every byte survives */
function randomBytes(rng) {
  const n = rng.int(24);
  const bytes = Buffer.alloc(n);
  for (let i = 0; i < n; i++) bytes[i] = rng.chance(0.8) ? 0x20 + rng.int(95) : rng.int(256);
  return bytes.toString('latin1').replaceAll('\n', ' ');
}

/** @param {State} s @param {string} path @returns {string[]} */
const linesOf = (s, path) => (s.files.get(path) ?? Buffer.alloc(0)).toString('latin1').split('\n');

/** @param {State} s @param {string} path @param {string[]} lines */
function setLines(s, path, lines) {
  s.files.set(path, Buffer.from(lines.join('\n'), 'latin1'));
  s.unreadable.delete(path);
}

/** Way 1: random bytes in the lines of the out unit (the whole file for a unit that is not an item). */
function bytesInUnit(/** @type {Rng} */ rng, /** @type {State} */ s, /** @type {string} */ path, /** @type {Span | null} */ span) {
  const lines = linesOf(s, path);
  const first = span ? span.first - 1 : 0;
  const last = span ? span.last - 1 : lines.length - 1;
  const fresh = Array.from({ length: rng.int(last - first + 3) }, () => randomBytes(rng));
  lines.splice(first, last - first + 1, ...fresh);
  setLines(s, path, lines);
}

/** Way 2: random lines anywhere in the file. */
function randomLines(/** @type {Rng} */ rng, /** @type {State} */ s, /** @type {string} */ path) {
  const lines = linesOf(s, path);
  for (let n = 1 + rng.int(3); n > 0; n--) {
    const at = rng.int(lines.length + 1);
    const r = rng.next();
    if (r < 0.4 || at === lines.length) lines.splice(at, 0, rng.pick(LINES));
    else if (r < 0.7) lines[at] = rng.pick(LINES);
    else lines.splice(at, 1);
  }
  setLines(s, path, lines);
}

/** Way 3: a valid repair, the file as it was before the generator put its fault in. */
function repair(/** @type {State} */ s, /** @type {Drawn} */ m, /** @type {string} */ path) {
  const f = m.repairs.get(path) ?? m.files.get(path);
  if (!f) return false;
  s.files.set(path, Buffer.from(renderFile(path, f, m.pin).text, 'utf8'));
  s.unreadable.delete(path);
  return true;
}

/** A `Follows:` line added, removed or retargeted in a way of working of the file. */
function follows(/** @type {Rng} */ rng, /** @type {State} */ s, /** @type {Drawn} */ m, /** @type {string} */ path) {
  const f = structuredClone(m.files.get(path));
  /** @type {Way[]} */
  let ways = [];
  if (f?.kind === 'face') ways = f.ways;
  else if (f?.kind === 'skill') ways = [f.way];
  if (!f || ways.length === 0) return false;
  const w = rng.pick(ways);
  const targets = [...thingsOf(m).filter((t) => t.kind === 'way').map((t) => t.address), 'k/nothing-here'];
  w.follows = w.follows !== null && rng.chance(0.4) ? null : rng.pick(targets);
  s.files.set(path, Buffer.from(renderFile(path, f, m.pin).text, 'utf8'));
  s.unreadable.delete(path);
  return true;
}

/**
 * One rewrite of a damaged file, by a way drawn among those that apply; its name is returned.
 * @param {Rng} rng @param {State} s @param {Source} src @param {string} path @param {OutUnit} unit
 * @returns {string}
 */
export function rewrite(rng, s, src, path, unit) {
  const way = rng.pick(['bytes', 'lines', 'repair', 'follows']);
  if (way === 'repair' && repair(s, src.model, path)) return 'repair';
  if (way === 'follows' && follows(rng, s, src.model, path)) return 'follows';
  if (way === 'lines') {
    randomLines(rng, s, path);
    return 'lines';
  }
  const span = unit.kind === 'item' ? (src.spans.get(path) ?? []).find((sp) => sp.address === unit.address) ?? null : null;
  bytesInUnit(rng, s, path, span);
  return 'bytes';
}

/** The names a file may take in its folder when it is renamed. @param {string} name */
const freeName = (name) => `renamed-${name.replace(/[^A-Za-z0-9]/g, '')}.md`;

/**
 * (ii): an out entry removed, or renamed within its folder; with it, everything below it moves or goes.
 * @param {Rng} rng @param {State} s @param {Source} src @param {string} entry
 * @returns {string}
 */
export function moveEntry(rng, s, src, entry) {
  const below = [...s.files.keys()].filter((p) => atOrBelow(p, entry));
  const slash = entry.lastIndexOf('/');
  const folder = slash < 0 ? '' : entry.slice(0, slash + 1);
  const reserved = src.model.g4.get(entry);
  const names = [freeName(entry.slice(slash + 1))];
  if (reserved !== undefined && !s.files.has(`${folder}${reserved}`)) names.push(reserved, reserved);
  const remove = rng.chance(0.4);
  const to = `${folder}${rng.pick(names)}`;
  for (const p of below) {
    const bytes = /** @type {Buffer} */ (s.files.get(p));
    const unread = s.unreadable.get(p);
    s.files.delete(p);
    s.unreadable.delete(p);
    if (remove) continue;
    const moved = to + p.slice(entry.length);
    s.files.set(moved, bytes);
    if (unread !== undefined && rng.chance(0.5)) s.unreadable.set(moved, unread);
  }
  return remove ? 'remove' : `rename to ${to}`;
}

/**
 * A file added at or below an out entry or package that is a folder, or one there removed.
 * @param {Rng} rng @param {State} s @param {string} at
 * @returns {string | null}
 */
export function addOrRemoveBelow(rng, s, at) {
  const below = [...s.files.keys()].filter((p) => p.startsWith(`${at}/`));
  if (below.length > 0 && rng.chance(0.5)) {
    const p = rng.pick(below);
    s.files.delete(p);
    s.unreadable.delete(p);
    return `remove ${p}`;
  }
  if (below.length === 0 && s.files.has(at)) return null;
  const p = `${at}/${rng.pick(['added.md', 'AGENTS.md', 'more/SKILL.md', 'notes/x.md'])}`;
  if (s.files.has(p)) return null;
  s.files.set(p, Buffer.from(rng.pick(['# Added\n\nText.\n', '# Added part\n\n## Rules\n\n### New rule\n\nDo it.\n', '---\nname: more\ndescription: More.\n---\n# More\n\nUse when: more.\n\nMore.\n']), 'utf8'));
  return `add ${p}`;
}
