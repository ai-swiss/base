// The faults the pair generator of T12 puts into a drawn folder, by the kind of unit they put out (3.1.1): an item
// (an HTML line, a comment inside a line, a token out of place, a refused reference, two things with one address, a
// replacement without consent, a script that is missing), a file (a fence never closed, a face with no title, a
// header never closed), an entry (a near miss of a reserved name, a colon in a folder name, two names equal after
// folding, an entry that cannot be read) and a package (a pin that differs, a mounted face with no `BASE:` line, a
// reference out of the package, a declared folder that nothing mounts). The root face is spared most of the time:
// a fault there gives every way of working and every part a gap, so its pairs compare nothing.

import { NEAR_FACE, keepRepair, thingsOf } from './draw.mjs';

/**
 * @typedef {import('./draw.mjs').Drawn} Drawn
 * @typedef {import('./draw.mjs').UnitKind} UnitKind
 * @typedef {import('./model.mjs').Face} Face
 * @typedef {import('./model.mjs').Rule} Rule
 * @typedef {import('./model.mjs').Way} Way
 * @typedef {import('./rng.mjs').Rng} Rng
 * @typedef {(rng: Rng, m: Drawn) => boolean} Fault
 */

/** @param {string} path */
const outsideRoot = (path) => path !== 'AGENTS.md';

/** @param {Rng} rng @param {Drawn} m */
function thingToBreak(rng, m) {
  const things = thingsOf(m).filter((t) => outsideRoot(t.path) || rng.chance(0.05));
  return things.length === 0 ? null : rng.pick(things);
}

/** @type {Record<string, Fault>} */
const ITEM = {
  line: (rng, m) => {
    const t = thingToBreak(rng, m);
    if (!t) return false;
    keepRepair(m, t.path);
    t.thing.fault = rng.pick(['html', 'comment', 'token']);
    return true;
  },
  refused: (rng, m) => {
    const t = thingToBreak(rng, m);
    if (!t) return false;
    keepRepair(m, t.path);
    if (t.kind === 'rule') /** @type {Rule} */ (t.thing).applies = 'k#nothing-here';
    else /** @type {Way} */ (t.thing).follows = 'm/nothing-here';
    return true;
  },
  twice: (rng, m) => {
    const faces = [...m.files].filter(([p, f]) => f.kind === 'face' && f.rules.length > 0 && outsideRoot(p));
    if (faces.length === 0) return false;
    const [path, f] = rng.pick(faces);
    keepRepair(m, path);
    const face = /** @type {Face} */ (f);
    face.rules.push({ ...face.rules[0], text: 'The same title again.' });
    return true;
  },
  consent: (rng, m) => {
    const rules = thingsOf(m).filter((t) => t.kind === 'rule' && /** @type {Rule} */ (t.thing).replaces !== null && outsideRoot(t.path));
    const target = rules.length === 0 ? null : thingsOf(m).find((t) => t.address === /** @type {Rule} */ (rng.pick(rules).thing).replaces);
    if (!target) return false;
    keepRepair(m, target.path);
    /** @type {Rule} */ (target.thing).may = false;
    return true;
  },
  script: (_rng, m) => {
    const skill = m.files.get('k/menu/SKILL.md');
    if (skill?.kind !== 'skill' || skill.tool === null) return false;
    keepRepair(m, 'k/menu/SKILL.md');
    skill.tool = 'missing.sh';
    return true;
  },
};

/** @type {Record<string, Fault>} */
const FILE = {
  fence: (rng, m) => {
    const paths = [...m.files].filter(([p, f]) => f.kind !== 'raw' && p !== 'AGENTS.md').map(([p]) => p);
    if (paths.length === 0) return false;
    const path = rng.pick(paths);
    keepRepair(m, path);
    /** @type {{ fence: boolean }} */ (m.files.get(path)).fence = true;
    return true;
  },
  untitled: (rng, m) => {
    const paths = ['k/AGENTS.md', 'm/AGENTS.md'].filter((p) => m.files.has(p));
    if (paths.length === 0) return false;
    const path = rng.pick(paths);
    keepRepair(m, path);
    /** @type {Face} */ (m.files.get(path)).title = null;
    return true;
  },
  header: (rng, m) => {
    const paths = [...m.files].filter(([, f]) => f.kind === 'note' || f.kind === 'skill').map(([p]) => p);
    if (paths.length === 0) return false;
    const path = rng.pick(paths);
    keepRepair(m, path);
    const f = /** @type {import('./model.mjs').Note | import('./model.mjs').Skill} */ (m.files.get(path));
    f.header = f.kind === 'note';
    return true;
  },
};

/**
 * Moves a file to another name in its folder.
 * @param {Drawn} m @param {string} from @param {string} to
 */
function move(m, from, to) {
  const f = m.files.get(from);
  if (!f || m.files.has(to)) return false;
  m.files.delete(from);
  m.files.set(to, f);
  return true;
}

/** @type {Record<string, Fault>} */
const ENTRY = {
  nearFace: (rng, m) => {
    const name = rng.pick(NEAR_FACE);
    const path = rng.pick(['k', 'm']);
    if (!move(m, `${path}/AGENTS.md`, `${path}/${name}`)) return false;
    m.g4.set(`${path}/${name}`, 'AGENTS.md');
    return true;
  },
  nearSkill: (rng, m) => {
    const name = rng.pick(['Skill.md', 'skills.md', 'SKILL.MD']);
    const folder = rng.pick(['k/menu', 'tidy']);
    if (!move(m, `${folder}/SKILL.md`, `${folder}/${name}`)) return false;
    m.g4.set(`${folder}/${name}`, 'SKILL.md');
    return true;
  },
  colon: (rng, m) => {
    m.files.set('a:b/x.md', { kind: 'note', header: false, passages: ['Inside'], links: [], fence: false });
    if (rng.chance(0.5)) m.files.set('a:b/y.md', { kind: 'raw', text: 'y\n' });
    return true;
  },
  folded: (_rng, m) => {
    if (!m.files.has('n.md') || m.files.has('N.md')) return false;
    m.files.set('N.md', { kind: 'note', header: false, passages: ['Other'], links: [], fence: false });
    return true;
  },
  unreadable: (rng, m) => {
    const paths = [...m.files.keys()].filter((p) => p !== 'AGENTS.md' && !p.startsWith('p/'));
    if (paths.length === 0) return false;
    m.unreadable.add(rng.pick(paths));
    return true;
  },
};

/** @type {Record<string, Fault>} */
const PACKAGE = {
  pin: (rng, m) => {
    const p = m.files.get('p/AGENTS.md');
    if (p?.kind !== 'face') return false;
    keepRepair(m, 'p/AGENTS.md');
    p.rules.push({ title: 'Added after the pin', applies: null, replaces: null, may: false, text: `Late ${rng.int(9)}.`, fault: null });
    return true;
  },
  undeclared: (_rng, m) => {
    const p = m.files.get('p/AGENTS.md');
    if (p?.kind !== 'face') return false;
    keepRepair(m, 'p/AGENTS.md');
    p.base = false;
    return true;
  },
  escape: (rng, m) => {
    const p = m.files.get('p/AGENTS.md');
    const outside = thingsOf(m).filter((t) => t.kind === 'way' && !t.path.startsWith('p/'));
    if (p?.kind !== 'face' || p.ways.length === 0 || outside.length === 0) return false;
    keepRepair(m, 'p/AGENTS.md');
    p.ways[0].follows = rng.pick(outside).address;
    return true;
  },
  stray: (_rng, m) => {
    const k = m.files.get('k/AGENTS.md');
    if (k?.kind !== 'face') return false;
    keepRepair(m, 'k/AGENTS.md');
    k.base = true;
    return true;
  },
};

const BY_KIND = { item: ITEM, file: FILE, entry: ENTRY, package: PACKAGE };

/**
 * Puts one fault of a kind into a drawn folder, or a second one now and then.
 * @param {Rng} rng @param {Drawn} m @param {UnitKind} kind
 * @returns {boolean} whether a fault was put in
 */
export function inject(rng, m, kind) {
  const table = BY_KIND[kind];
  const names = Object.keys(table);
  let done = false;
  for (let attempt = 0; attempt < 6 && !done; attempt++) {
    const name = rng.pick(names);
    if (table[name](rng, m)) {
      m.faults.push(`${kind}:${name}`);
      done = true;
    }
  }
  if (done && rng.chance(0.2)) inject(rng, m, kind);
  return done;
}
