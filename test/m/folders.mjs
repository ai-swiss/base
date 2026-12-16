// A seeded generator of small folders (1 to 8 files) that mix what the vectors rarely combine: names in many scripts,
// case and normalisation pairs, parts at several depths, links between files, mined contents of the suite's own
// vectors, and a few injected faults. folderOf(seed) gives { files, other, dots } and the same folder for the same seed
// and the same suite. The generator of the fuzz pilot of the expert review, with its corpus mined from suite/ here.

import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { cmpBytes } from '../../src/core/order.mjs';

/** @typedef {{ files: Map<string, Buffer>, other: string[], dots: string[] }} Folder */
/** @typedef {(() => number) & { int: (n: number) => number, pick: <T>(xs: T[]) => T, p: (x: number) => boolean }} Rng */

const VECTORS = new URL('../../suite/vectors.jsonl.gz', import.meta.url);
const PER_KIND = 400;
const LARGEST = 2000;

/** The kind of a mined file, by its name. @param {string} path */
const kindOf = (path) => {
  const name = posix.basename(path);
  if (name === 'AGENTS.md') return 'face';
  if (name === 'SKILL.md') return 'skill';
  return name.endsWith('.md') ? 'md' : 'other';
};

/**
 * The corpus: for each kind, the first 400 distinct UTF-8 texts of at most 2000 bytes, from the vectors in the byte
 * order of their ids.
 * @returns {Record<string, string[]>}
 */
function mineCorpus() {
  const vectors = gunzipSync(readFileSync(VECTORS)).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  vectors.sort((a, b) => cmpBytes(a.id, b.id));
  /** @type {Record<string, Set<string>>} */
  const corpus = { face: new Set(), skill: new Set(), md: new Set(), other: new Set() };
  for (const v of vectors) {
    for (const [path, b64] of Object.entries(/** @type {Record<string, string>} */ (v.files))) {
      const bytes = Buffer.from(b64, 'base64');
      const text = bytes.toString('utf8');
      const set = corpus[kindOf(path)];
      if (bytes.length <= LARGEST && set.size < PER_KIND && Buffer.from(text, 'utf8').equals(bytes)) set.add(text);
    }
  }
  for (const [kind, set] of Object.entries(corpus)) if (set.size === 0) throw new Error(`test/m/folders.mjs: suite/vectors.jsonl.gz gives no file of kind ${kind} to mine; regenerate the suite`);
  return Object.fromEntries(Object.entries(corpus).map(([k, s]) => [k, [...s]]));
}

/** @type {Record<string, string[]> | null} */
let corpusCache = null;
const corpus = () => (corpusCache ??= mineCorpus());

/** mulberry32. @param {number} seed @returns {Rng} */
function rng(seed) {
  let a = seed >>> 0;
  const r = /** @type {Rng} */ (() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
  r.int = (n) => Math.floor(r() * n);
  r.pick = (xs) => xs[r.int(xs.length)];
  r.p = (x) => r() < x;
  return r;
}

// Name stems: groups that collide under folding, NFC and NFD, NFKC, or byte order against UTF-16 order.
const STEMS = [
  'a', 'A', 'b', 'notes', 'Notes', 'NOTES', 'x',
  '\uff21', '\uff41\uff42', '\ufb01le', 'file', 'K', '\u212a', '\u00c5', '\u212b', 'A\u030a',
  'caf\u00e9', 'cafe\u0301', 'Caf\u00c9', '\u00f1', 'n\u0303',
  'Stra\u00dfe', 'STRASSE', 'strasse', '\u0130', 'i\u0307', '\u0131', 'I',
  '\u03a3\u03af\u03c3\u03c5\u03c6\u03bf\u03c2', '\u03c3\u03af\u03c3\u03c5\u03c6\u03bf\u03c3',
  '\u0430', '\u0410',
  '\u{1F600}', '\u{1F600}2', '\u{1F469}\u200d\u{1F467}', '\u{1F1E8}\u{1F1ED}', '\u{20000}',
  '\u4e2d\u6587', '\ufffd', '\ue000', '\uff5e', '\u0645\u0631\u062d\u0628\u0627', '\u05e9\u05dc\u05d5\u05dd',
  'two words', 'a\u00a0b', 'a#b', 'a%20b', 'a(b)', '[x]', 'a.b', '-',
];
/** Stems that a clean folder may hold: composed, visible, no number sign. */
const BAD = ['\u200d', '\ue000', '\ufffd', '\u00a0', '#'];
/** @param {string} s */
const bad = (s) => s === '-' || /[\u0300-\u036f]/.test(s) || BAD.some((c) => s.includes(c));
const SAFE = STEMS.filter((s) => s.normalize('NFC') === s && !bad(s));
const ALL_TITLES = ['T', 'Kitchen', 'Caf\u00e9', 'Cafe\u0301', '\u{1F600} smile', '\u4e2d\u6587', 'Stra\u00dfe', 'STRASSE', '\u03a3\u03bf\u03c6\u03af\u03b1', 'A  B', 'x`y`', '\uff21', 'Same', 'same'];

/**
 * @typedef {object} Mode
 * @property {boolean} hostile
 * @property {string[]} stems
 * @property {string[]} titles
 */

/** A path written as a link writes it: percent-encoded, NFD, NFKC, another case, or as it is. @param {Rng} r @param {Mode} m @param {string} p */
function encodePath(r, m, p) {
  const choice = m.hostile ? r.int(6) : r.pick([0, 2, 3, 4, 5]);
  if (choice === 0) return encodeURI(p).replace(/#/g, '%23');
  if (choice === 1) return p.normalize('NFD');
  if (choice === 2) return p.normalize('NFKC');
  if (choice === 3) return r.p(0.5) ? p.toUpperCase() : p.toLowerCase();
  return p;
}

/** @param {string} from @param {string} to */
function rel(from, to) {
  const r = posix.relative(posix.dirname(from) || '.', to);
  return r === '' ? '.' : r;
}

/** @param {string} t */
const slug = (t) => t.toLowerCase().replace(/\s+/g, '-');

/** A link, a path in a code span or an angle-bracket link from one file to another. @param {Rng} r @param {Mode} m @param {string} from @param {string} to @param {Map<string, string[]>} titles */
function linkTo(r, m, from, to, titles) {
  let t = encodePath(r, m, rel(from, to));
  if (r.p(0.15)) t = `./${t}`;
  const heads = titles.get(to);
  if (to.endsWith('.md') && r.p(0.4) && heads) t += `#${slug(r.pick(heads))}`;
  if (r.p(0.1)) t = posix.dirname(t) === '.' ? '.' : `${posix.dirname(t)}/`;
  const form = r.int(5);
  if (form === 0) return `\`${t}\``;
  if (form === 1 && /[ ()]/.test(t)) return `[l](<${t}>)`;
  return `[l](${t})`;
}

/** @param {Rng} r @param {string} title @param {string[]} mounts */
function faceText(r, title, mounts) {
  const lines = [`# ${title}`];
  if (r.p(0.85)) lines.push(r.p(0.9) ? 'BASE: 2.0.' : r.pick(['BASE: 2.0', 'BASE: 1.6.', 'BASE:  2.0.', 'base: 2.0.']));
  for (const mount of mounts) lines.push(`Mounts: ${mount} sha256:${'0'.repeat(64)}`);
  lines.push('', 'Text.', '');
  return lines;
}

/** @param {string} title @param {string[]} subs */
function infoText(title, subs) {
  const lines = [`# ${title}`, ''];
  for (const s of subs) lines.push(`## ${s}`, '', 'Text.', '');
  return lines;
}

/** One fault of the bytes of a file. @param {Rng} r @param {Buffer} buf */
function fault(r, buf) {
  const k = r.int(9);
  if (k === 0) return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), buf]);
  if (k === 1) return Buffer.from(buf.toString('latin1').replace(/\n/g, '\r\n'), 'latin1');
  if (k === 2) {
    const b = Buffer.from(buf);
    if (b.length) b[r.int(b.length)] = 0xff;
    return b;
  }
  if (k === 3) return Buffer.concat([buf, Buffer.from([0])]);
  if (k === 4) return buf.subarray(0, r.int(buf.length + 1));
  if (k === 5) return Buffer.from(buf.toString('latin1').replace(/\n$/, ''), 'latin1');
  if (k === 6) return Buffer.from(buf.toString('utf8').replace(/\n/, ' \t\n'), 'utf8');
  if (k === 7) return Buffer.from(buf.toString('utf8').replace(/\n/g, '\r'), 'utf8');
  return Buffer.alloc(0);
}

/** A few folders at depths 0 to 3, built from the stems. @param {Rng} r @param {Mode} m */
function dirsOf(r, m) {
  const dirs = [''];
  for (let i = r.int(4); i > 0; i--) {
    const parent = r.pick(dirs);
    const d = (parent ? `${parent}/` : '') + r.pick(m.stems.filter((s) => s !== '-'));
    if (d.split('/').length <= 3) dirs.push(d);
  }
  return dirs;
}

/** The name of one file: a face, a skill file, a file of another kind, or an information file. @param {Rng} r @param {Mode} m */
function nameOf(r, m) {
  const kind = r.int(10);
  const other = r.pick(['data.csv', 'run.sh', 'q.py', 'README']);
  if (kind < 2) return 'AGENTS.md';
  if (kind === 2) return 'SKILL.md';
  if (kind === 3) return other;
  return r.pick(m.stems) + (m.hostile && r.p(0.2) ? '.MD' : '.md');
}

/** The paths of the folder's files, and now and then a case or normalisation twin of one. @param {Rng} r @param {Mode} m @param {string[]} dirs */
function pathsOf(r, m, dirs) {
  const n = 1 + r.int(8);
  const paths = new Set();
  if (r.p(0.9)) paths.add('AGENTS.md');
  while (paths.size < n) {
    const d = r.pick(dirs);
    paths.add((d ? `${d}/` : '') + nameOf(r, m));
  }
  if (r.p(0.25) && paths.size < 8) {
    const p = r.pick([...paths]);
    paths.add(r.pick(m.hostile ? [p.normalize('NFD'), p.toUpperCase(), p.toLowerCase(), p.normalize('NFKC')] : [p.toUpperCase(), p.toLowerCase(), p.normalize('NFKC')]));
  }
  return [...paths];
}

/** The bytes of one file of the folder. @param {Rng} r @param {Mode} m @param {string} p @param {{ list: string[], dirs: string[], titles: Map<string, string[]> }} f */
function fileOf(r, m, p, { list, dirs, titles }) {
  const kind = kindOf(p);
  /** @type {string[]} */
  let lines;
  const heads = titles.get(p) ?? ['T'];
  if (r.p(0.35) || kind === 'skill' || kind === 'other') lines = r.pick(corpus()[kind]).split('\n');
  else if (kind === 'face') {
    const subs = dirs.filter((d) => d && r.p(0.3) && list.includes(`${d}/AGENTS.md`));
    lines = faceText(r, heads[0], subs.map((s) => encodePath(r, m, rel(p, s))));
  } else lines = infoText(heads[0], heads.slice(1));
  for (let k = r.int(4); k > 0; k--) {
    const blanks = lines.map((l, i) => (l === '' ? i + 1 : -1)).filter((i) => i > 0);
    const at = !m.hostile && blanks.length ? r.pick(blanks) : Math.min(lines.length, 1 + r.int(lines.length));
    lines.splice(at, 0, `See ${linkTo(r, m, p, r.pick(list.concat(dirs.filter(Boolean))), titles)}.`, '');
  }
  const buf = Buffer.from(lines.join('\n') + (lines[lines.length - 1] === '' ? '' : '\n'), 'utf8');
  return m.hostile && r.p(0.15) ? fault(r, buf) : buf;
}

/**
 * The folder of a seed.
 * @param {number} seed
 * @returns {Folder}
 */
export function folderOf(seed) {
  const r = rng(seed);
  const hostile = r.p(0.35);
  /** @type {Mode} */
  const m = { hostile, stems: hostile ? STEMS : SAFE, titles: hostile ? ALL_TITLES : ALL_TITLES.filter((t) => t.normalize('NFC') === t) };
  const dirs = dirsOf(r, m);
  const list = pathsOf(r, m, dirs);
  const titles = new Map(list.filter((p) => p.endsWith('.md')).map((p) => [p, [r.pick(m.titles), ...Array.from({ length: r.int(3) }, () => r.pick(m.titles))]]));
  const files = new Map(list.map((p) => [p, fileOf(r, m, p, { list, dirs, titles })]));
  const other = hostile && r.p(0.1) ? [(r.pick(dirs) ? `${r.pick(dirs)}/` : '') + r.pick(STEMS)] : [];
  const dots = r.p(0.05) ? [r.pick(['.git', '.base', '.x.md'])] : [];
  return { files, other: other.filter((o) => !files.has(o)), dots };
}
