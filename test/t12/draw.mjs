// Draws a random folder for the pair generator of T12: a root with up to two parts below it (`k`, `m`), a package
// `p` that the root mounts, skill folders, notes and a tool with its script; rules with scope, replacement and
// consent lines, ways of working with `Follows:` lines and links, `Adopts:` lines; then faults, at least one of the
// unit kind asked for. The valid repair of every file a fault was put in is kept beside the model.

import { NO_PIN, ruleAddress, slugOf, wayAddress } from './model.mjs';

/**
 * @typedef {import('./model.mjs').Model} Model
 * @typedef {import('./model.mjs').Face} Face
 * @typedef {import('./model.mjs').Rule} Rule
 * @typedef {import('./model.mjs').Way} Way
 * @typedef {import('./model.mjs').FileModel} FileModel
 * @typedef {import('./rng.mjs').Rng} Rng
 * @typedef {'item' | 'file' | 'entry' | 'package'} UnitKind
 * @typedef {{ address: string, kind: 'part' | 'rule' | 'way' | 'info', part: string, pkg: boolean, place: string,
 *   scoped: boolean }} Target
 * @typedef {Model & { repairs: Map<string, FileModel>, g4: Map<string, string>, faults: string[] }} Drawn
 *   `g4`: an entry put out by a name that a rename turns into a face or a skill file, with that name
 */

export const UNIT_KINDS = /** @type {const} */ (['item', 'file', 'entry', 'package']);

const RULE_TITLES = ['Quiet hours', 'Late check-in', 'Deposit', 'Keys'];
const WAY_TITLES = ['Greet', 'Clean', 'Book', 'Close'];
const NOTES = { 'n.md': ['Rates', 'Deposit'], 'k/list.md': ['Items', 'Rates'] };
/** Names that the rule of E105 refuses near `AGENTS.md`: a rename to `AGENTS.md` repairs each (G4). */
const NEAR_FACE = ['Agent.md', 'agents.md', 'AGENTS.MD', 'Agents-MD', 'AGENTS.md.'];

/** @param {Rng} rng @param {string} part @returns {Face} */
function face(rng, part) {
  /** @type {Face} */
  const f = { kind: 'face', part, title: part === '.' ? 'Root' : `Part ${part}`, base: part === '.' || part === 'p', adopts: [], mounts: null, rules: [], ways: [], fence: false };
  const rules = rng.int(part === 'm' ? 2 : 3);
  for (let i = 0; i < rules; i++) f.rules.push({ title: RULE_TITLES[(i + rng.int(4)) % 4], applies: null, replaces: null, may: false, text: `Rule text ${rng.int(3)}.`, fault: null });
  const ways = rng.int(3);
  for (let i = 0; i < ways; i++) f.ways.push(way(rng, WAY_TITLES[(i + rng.int(4)) % 4]));
  f.rules = f.rules.filter((r, i) => f.rules.findIndex((s) => s.title === r.title) === i);
  f.ways = f.ways.filter((w, i) => f.ways.findIndex((s) => s.title === w.title) === i);
  return f;
}

/** @param {Rng} rng @param {string} title @returns {Way} */
const way = (rng, title) => ({ title, follows: null, links: [], text: `Way text ${rng.int(3)}.`, fault: null, followedOnly: rng.chance(0.1) });

/** The structure: which files exist. @param {Rng} rng @returns {Drawn} */
function structure(rng) {
  /** @type {Drawn} */
  const m = { files: new Map(), unreadable: new Set(), pin: NO_PIN, repairs: new Map(), g4: new Map(), faults: [] };
  m.files.set('AGENTS.md', face(rng, '.'));
  if (rng.chance(0.85)) m.files.set('k/AGENTS.md', face(rng, 'k'));
  if (rng.chance(0.5)) m.files.set('m/AGENTS.md', face(rng, 'm'));
  if (rng.chance(0.45)) {
    m.files.set('p/AGENTS.md', face(rng, 'p'));
    /** @type {Face} */ (m.files.get('AGENTS.md')).mounts = 'p';
  }
  if (rng.chance(0.6)) {
    const tool = rng.chance(0.5) ? 'price.sh' : null;
    m.files.set('k/menu/SKILL.md', { kind: 'skill', folder: 'k/menu', header: true, way: way(rng, 'Menu'), tool, fence: false });
    if (tool) m.files.set('k/menu/price.sh', { kind: 'raw', text: `echo ${rng.int(9)}\n` });
  }
  if (rng.chance(0.4)) m.files.set('tidy/SKILL.md', { kind: 'skill', folder: 'tidy', header: true, way: way(rng, 'Tidy'), tool: null, fence: false });
  for (const [path, passages] of Object.entries(NOTES)) {
    if (rng.chance(0.6)) m.files.set(path, { kind: 'note', header: false, passages, links: [], fence: false });
  }
  return m;
}

/**
 * The addresses of a model: what each names, the part it stands in, whether the package holds it, and its place
 * (the folder of a part or a skill folder, the file of anything else), which `Applies to:` compares (3.5, E311).
 * @param {Model} m
 * @returns {Target[]}
 */
function addresses(m) {
  return [...m.files].flatMap(([path, f]) => addressesIn(m, path, f));
}

/**
 * The addresses of one file.
 * @param {Model} m @param {string} path @param {FileModel} f
 * @returns {Target[]}
 */
function addressesIn(m, path, f) {
  const pkg = path.startsWith('p/');
  const at = (/** @type {string} */ address, /** @type {Target['kind']} */ kind, /** @type {string} */ part, /** @type {string} */ place, scoped = false) => ({ address, kind, part, pkg, place, scoped });
  if (f.kind === 'face') {
    return [
      ...(f.part === '.' ? [] : [at(f.part, 'part', f.part, f.part)]),
      ...f.rules.map((r) => at(ruleAddress(f.part, r.title), 'rule', f.part, path, r.applies !== null)),
      ...f.ways.map((w) => at(wayAddress(f.part, w.title), 'way', f.part, path)),
    ];
  }
  if (f.kind === 'skill') return [at(f.folder, 'way', partOf(m, f.folder), f.folder)];
  if (f.kind !== 'note') return [];
  const part = partOf(m, path);
  return [at(path, 'info', part, path), ...f.passages.map((t) => at(`${path}#${slugOf(t)}`, 'info', part, path))];
}

/** The innermost part whose folder holds a path. @param {Model} m @param {string} path */
function partOf(m, path) {
  const parts = ['k', 'm', 'p'].filter((q) => m.files.has(`${q}/AGENTS.md`) && path.startsWith(`${q}/`));
  return parts[0] ?? '.';
}

/** @param {string} place @param {string} part */
const inside = (place, part) => part === '.' || place === part || place.startsWith(`${part}/`);

/**
 * The ways of working and rules of a model, each with the path of its file.
 * @param {Model} m
 * @returns {Array<{ path: string, thing: Rule | Way, kind: 'rule' | 'way', address: string }>}
 */
export function thingsOf(m) {
  /** @type {Array<{ path: string, thing: Rule | Way, kind: 'rule' | 'way', address: string }>} */
  const out = [];
  for (const [path, f] of m.files) {
    if (f.kind === 'face') {
      for (const r of f.rules) out.push({ path, thing: r, kind: 'rule', address: ruleAddress(f.part, r.title) });
      for (const w of f.ways) out.push({ path, thing: w, kind: 'way', address: wayAddress(f.part, w.title) });
    } else if (f.kind === 'skill') {
      out.push({ path, thing: f.way, kind: 'way', address: f.folder });
    }
  }
  return out;
}

/**
 * Scope, replacement, consent, `Follows:`, links and `Adopts:` lines, each to a thing that the use accepts (3.5,
 * What each use accepts), so that a drawn folder has few faults beside those put in on purpose. A thing of the
 * package names only things of the package (E324).
 * @param {Rng} rng @param {Model} m
 */
function wire(rng, m) {
  const all = addresses(m);
  for (const { thing, kind, address } of thingsOf(m)) {
    const own = /** @type {Target} */ (all.find((a) => a.address === address));
    const pool = all.filter((a) => a.address !== address && (!own.pkg || a.pkg));
    if (kind === 'rule') wireRule(rng, /** @type {Rule} */ (thing), own, pool, m);
    else wireWay(rng, /** @type {Way} */ (thing), pool);
  }
  const scoped = addresses(m);
  for (const [path, f] of m.files) {
    if (f.kind === 'face' && rng.chance(0.4)) {
      const above = (/** @type {string} */ q) => q === '.' || q === f.part || inside(f.part, q);
      const targets = scoped.filter((a) => (a.kind === 'part' || (a.kind === 'rule' && !a.scoped)) && !above(a.part) && (!path.startsWith('p/') || a.pkg));
      if (targets.length > 0) f.adopts.push(rng.pick(targets).address);
    }
    if (f.kind === 'note' && rng.chance(0.3)) f.links.push(rng.pick(all.filter((a) => !a.pkg).map((a) => a.address)));
  }
}

/**
 * @param {Rng} rng @param {Rule} r @param {Target} own @param {Target[]} pool @param {Model} m
 */
function wireRule(rng, r, own, pool, m) {
  const scopes = pool.filter((a) => a.kind !== 'rule' && a.address !== own.part && inside(a.place, own.part));
  if (scopes.length > 0 && rng.chance(0.4)) r.applies = rng.pick(scopes).address;
  const rules = pool.filter((a) => a.kind === 'rule');
  if (rules.length > 0 && rng.chance(0.3)) {
    r.replaces = rng.pick(rules).address;
    const target = thingsOf(m).find((t) => t.address === r.replaces);
    if (target) /** @type {Rule} */ (target.thing).may = true;
  }
}

/** @param {Rng} rng @param {Way} w @param {Target[]} pool */
function wireWay(rng, w, pool) {
  const ways = pool.filter((a) => a.kind === 'way');
  if (ways.length > 0 && rng.chance(0.5)) w.follows = rng.pick(ways).address;
  const links = pool.filter((a) => a.kind !== 'part').map((a) => a.address);
  const n = links.length === 0 ? 0 : rng.int(3);
  for (let i = 0; i < n; i++) w.links.push(rng.pick(links));
}

/**
 * Keeps the valid repair of a file before its first fault.
 * @param {Drawn} m @param {string} path
 */
export function keepRepair(m, path) {
  const f = m.files.get(path);
  if (f && !m.repairs.has(path)) m.repairs.set(path, structuredClone(f));
}

/**
 * A random folder with at least one fault of the kind asked for, and faults of other kinds now and then.
 * @param {Rng} rng @param {UnitKind} kind
 * @param {{ inject: (rng: Rng, m: Drawn, kind: UnitKind) => boolean }} faults
 * @returns {Drawn}
 */
export function draw(rng, kind, faults) {
  for (let tries = 0; tries < 1000; tries++) {
    const m = structure(rng);
    wire(rng, m);
    if (!faults.inject(rng, m, kind)) continue;
    for (const other of UNIT_KINDS) if (other !== kind && rng.chance(0.15)) faults.inject(rng, m, other);
    return m;
  }
  throw new Error(`test/t12/draw.mjs: 1000 folders drawn and no fault of kind ${kind} could be put in any; see test/t12/faults.mjs`);
}

export { NEAR_FACE };
