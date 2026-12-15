// The agreed set A(S) and the state in force E (CONCEPTION 4.1.1 and 4.1.3).
//
// A(S) is the set of paths that bind: (a) every instruction file; (b) every file that holds a member of some
// `uses(x)`, or of the provisional `uses` of an x with a gap, the code closure of tools included, and every file a
// link of a rule or of the description of a face names; (c) every file of a mounted package; (d) every harness file
// that exists; (e) every examples file. No page is in it. Every other file binds nothing. A harness file under a dot
// name is never handed to M: the facts carry it beside the files they read (`dotHarness`), and the set adds it.
//
// E has, for each path p: the agreed bytes if p is agreed (K holds it and it is in A(E°)); nothing if p is not agreed
// and is an instruction, examples or harness file by its name; the bytes of the disk otherwise. E° is K's bytes for
// every path K holds and what the rule above gives elsewhere. So no rule, example line or script that nobody agreed
// is delivered, steers a `find` or runs. Where no agreed state exists yet, E is the disk; where K holds no face at the
// root, no text of the folder was agreed yet, and its instruction and examples files are read from the disk, counted
// as not yet agreed, as before that agreement (a first keep of a harness file alone disables no text).

import { MISSING, openAgreed } from './agreed.mjs';
import { NOT_REGULAR } from './consent.mjs';
import { parseFacts } from './facts.mjs';
import { DiskPort } from './fsport.mjs';
import { DOT_HARNESS_FILES, DOT_HARNESS_FOLDERS, HARNESS_FILES, isDotHarness, isHarnessFile, namesOfForm } from './harness-files.mjs';
import { deepFreeze } from './freeze.mjs';
import { sha256Hex } from './hash.mjs';
import { readState as readM } from './m/program.mjs';
import { cmpBytes } from './order.mjs';
import { resolveRealpath } from './paths.mjs';
import { settingsCauses } from './settings/causes.mjs';

export { HARNESS_FILES, isHarnessFile };

const INSTRUCTION_NAME = /^(?:agents|skill)\.md$/i;
const EXAMPLES_NAME = /^examples\.md$/i;
const baseName = (/** @type {string} */ p) => p.slice(p.lastIndexOf('/') + 1);

/**
 * Whether a path is an instruction file, an examples file or a harness file by its name. A name that differs from
 * `AGENTS.md`, `SKILL.md` or `examples.md` by case alone counts: gap rule G4 and E104 tie such an entry to that name.
 * @param {string} p
 */
function bindsByName(p) {
  const b = baseName(p);
  return INSTRUCTION_NAME.test(b) || EXAMPLES_NAME.test(b) || isHarnessFile(p);
}

/**
 * Whether an agreed state holds the face of the root, `AGENTS.md` at the root in any case (gap rule G4 ties such a
 * name to it): until one does, no agreement has covered a text of the folder (I.3.3).
 * @param {any} K
 */
export function holdsRootFace(K) {
  return K.state === 'agreed' && [...K.files.keys()].some((/** @type {string} */ p) => /^agents\.md$/i.test(p));
}

/**
 * Whether a path that is not agreed is out of E by its name (I.3.3, rule 2): an instruction, examples or harness file;
 * before an agreement holds the face of the root, a harness file alone, the texts of the folder being read as before.
 * @param {boolean} faceHeld
 */
const outByName = (faceHeld) => (/** @type {string} */ p) => bindsByName(p) && (faceHeld || isHarnessFile(p));

/**
 * A(S), from the facts of S.
 * @param {any} facts
 * @returns {Set<string>}
 */
export function agreedSet(facts) {
  const A = new Set();
  if (facts.none) {
    for (const p of facts.files.keys()) if (bindsByName(p)) A.add(p);
    for (const p of facts.dotHarness?.keys() ?? []) A.add(p);
    return A;
  }
  const isView = (/** @type {string} */ p) => facts.files.get(p)?.cls === 'view';
  /** @param {string | null} p */
  const add = (/** @type {string | null} */ p) => {
    if (p !== null && facts.files.has(p) && !isView(p)) A.add(p);
  };
  for (const [p, f] of facts.files) {
    if (f.cls === 'face' || f.cls === 'skill' || f.cls === 'examples' || isHarnessFile(p)) add(p);
  }
  const fileOf = (/** @type {string} */ target) => {
    const o = facts.objects.get(target);
    if (o) return o.file;
    const path = target.includes('#') ? target.slice(0, target.indexOf('#')) : target;
    return facts.files.has(path) ? path : null;
  };
  for (const u of facts.uses) add(fileOf(u.target));
  for (const pv of facts.provisional) if (pv.form === 'uses') add(fileOf(pv.target));
  // A link in the free text of a face adds nothing to the set.
  const inFree = (/** @type {any} */ r) => facts.frees.some((/** @type {any} */ f) => f.path === r.file && r.line >= f.first && r.line <= f.last);
  for (const r of facts.refs) {
    const cls = facts.files.get(r.file)?.cls;
    if ((cls === 'face' || cls === 'skill') && !inFree(r)) add(fileOf(r.target));
  }
  for (const pkg of facts.packageRoots) for (const p of facts.files.keys()) if (p.startsWith(`${pkg}/`)) add(p);
  for (const p of facts.dotHarness?.keys() ?? []) A.add(p);
  return A;
}

/**
 * The facts of a tree. `unreadable` holds the entries taken as entries that cannot be read, each with its reason (E116).
 * A harness file under a dot name among the files is not handed to M: the facts carry it in `dotHarness`, path ->
 * `sha256:<digest>`, which the agreed set and the trust classes read.
 * @param {{ files: Map<string, Buffer>, other: string[], dots: string[], unreadable?: Map<string, string> }} tree
 */
export function factsOfTree(tree) {
  const dot = [...tree.files.keys()].filter(isDotHarness);
  const files = dot.length ? new Map([...tree.files].filter(([p]) => !isDotHarness(p))) : tree.files;
  const facts = parseFacts(readM(files, tree.other, tree.dots, tree.unreadable).facts);
  withDot(facts, new Map(dot.sort(cmpBytes).map((p) => [p, /** @type {Buffer} */ (tree.files.get(p))])));
  return facts;
}

/**
 * Gives the facts of a state the harness files under a dot name that it holds: `dotHarness`, path ->
 * `sha256:<digest>`, which the agreed set and the trust classes read, and `settings`, the causes of its settings files
 * (I.10), which `check` and the trust class `harness-setting` read. Facts kept frozen by a cache already carry both.
 * @param {any} facts @param {Map<string, Buffer>} dot
 */
export function withDot(facts, dot) {
  if (Object.isFrozen(facts)) return facts;
  facts.dotHarness = dotDigests(dot);
  facts.settings = settingsCauses(dot);
  return facts;
}

// The facts of the trees E met last, by the SHA-256 of their content: a server reads the state in force at each call,
// and the facts of the same bytes are the same object, so that what a lookup builds on them holds across calls.
const FACTS_KEPT = 16;
/** @type {Map<string, any>} */
const factsByContent = new Map();

/**
 * The facts of a tree, made once for the same content: the SHA-256 of each file with its path, the other entries, the
 * dot names and the entries that cannot be read with their causes, all in the order of their bytes.
 * @param {{ files: Map<string, Buffer>, other: string[], dots: string[], unreadable?: Map<string, string> }} tree
 */
function factsOfContent(tree) {
  const lines = [
    ...[...tree.files].map(([p, b]) => `f\0${p}\0${sha256Hex(b)}`),
    ...tree.other.map((p) => `o\0${p}`),
    ...tree.dots.map((p) => `d\0${p}`),
    ...[...(tree.unreadable ?? [])].map(([p, c]) => `u\0${p}\0${c}`),
  ].sort(cmpBytes);
  const key = sha256Hex(Buffer.from(lines.join('\n'), 'utf8'));
  let facts = factsByContent.get(key);
  if (facts === undefined) {
    facts = deepFreeze(factsOfTree(tree));
    if (factsByContent.size >= FACTS_KEPT) factsByContent.delete(/** @type {string} */ (factsByContent.keys().next().value));
  } else factsByContent.delete(key);
  factsByContent.set(key, facts);
  return facts;
}

/**
 * The files of a map that M may read: the harness files under a dot name left out.
 * @param {Map<string, Buffer>} files
 */
export const withoutDotHarness = (files) => ([...files.keys()].some(isDotHarness) ? new Map([...files].filter(([p]) => !isDotHarness(p))) : files);

/**
 * The harness files under a dot name that stand on the disk of a root as regular files, no component a link, with
 * their bytes. The disk tree holds no dot entry; the interface reads these (I.3.1, clause (d)).
 * @param {string} rootDir
 * @returns {Map<string, Buffer>}
 */
export function readDotHarness(rootDir) {
  const port = new DiskPort(resolveRealpath(rootDir));
  const out = new Map();
  const inFolders = DOT_HARNESS_FOLDERS.flatMap(({ file, folder }) => namesOfForm(file, folder, port.readdir(folder) ?? []).map((n) => `${folder}/${n}`));
  for (const p of [...DOT_HARNESS_FILES, ...inFolders].sort(cmpBytes)) {
    if (port.unsafePath(p)) continue;
    const b = port.read(p);
    if (b !== null && b !== NOT_REGULAR) out.set(p, Buffer.from(b));
  }
  return out;
}

/** The digests of the harness files under a dot name, by path. @param {Map<string, Buffer>} dot */
export const dotDigests = (dot) => new Map([...dot].map(([p, b]) => [p, `sha256:${sha256Hex(b)}`]));

/** The cause of a path out on a first meeting (I.3.4, case 4), in place of a code. */
export const NOT_MET = 'agreed elsewhere, not met here';
/** The cause of a path out for an agreed object missing (I.3.4, case 3), in place of a code. */
const BYTES_MISSING = 'agreed bytes missing';

/**
 * The paths of A(E) ∪ A(D) whose bytes on the disk are not their agreed bytes, sorted (I.3.3, Not yet agreed).
 * @param {string[]} paths @param {(p: string) => Buffer | undefined} onDisk @param {(p: string) => Buffer | undefined} agreedBytes
 */
function notAgreedOf(paths, onDisk, agreedBytes) {
  return [...new Set(paths)]
    .filter((p) => {
      const d = onDisk(p);
      const k = agreedBytes(p);
      if (d === undefined) return k !== undefined;
      return k === undefined || !k.equals(d);
    })
    .sort(cmpBytes);
}

/**
 * The state in force of a root, from the disk tree read by the program: `{ K, files, dotFiles, diskDot, other,
 * unreadable, facts, agreed, notAgreed, missing, notMet, outCauses }`. `files` is E; `dotFiles` the harness files under
 * a dot name that E holds, which M never reads, and `diskDot` those of the disk; `facts` the facts of E (those of the
 * disk where E is the disk); `agreed` the paths that are agreed; `notAgreed` the paths of A(E) ∪ A(D) whose bytes on the
 * disk are not their agreed bytes, sorted; `missing` the agreed paths whose bytes K cannot give (I.3.4, case 3);
 * `notMet`, on a first meeting (case 4), the agreed paths whose bytes on the disk are not K's. Each path of `missing`
 * and `notMet` is out as an entry that cannot be read (it stands in `unreadable`, and M puts it out by E116 with the
 * class of its name, so a face keeps its part): neither the disk's text nor K's is in force, steers a `find` or runs.
 * `outCauses` gives the cause of each, which the interface prints in place of the code.
 * @param {string} rootDir
 * @param {{ files: Map<string, Buffer>, other: string[], dots: string[] }} disk the disk tree D
 * @param {any} diskFacts M(D)
 * @param {{ pin?: string | null }} [opts]
 */
export function stateInForce(rootDir, disk, diskFacts, { pin = null } = {}) {
  const K = openAgreed(rootDir, { pin });
  // D holds the harness files under a dot name that stand on the disk: its facts carry them beside the files M read.
  // Facts kept by a state cache carry them already, read with the disk and part of its key, and are never written.
  const diskDot = readDotHarness(rootDir);
  withDot(diskFacts, diskDot);
  if (K.state !== 'agreed' || K.binding === 'declared') {
    return { K, files: disk.files, dotFiles: diskDot, diskDot, other: disk.other, unreadable: new Map(), facts: diskFacts, agreed: new Set(), notAgreed: [], missing: [], notMet: [], outCauses: new Map() };
  }
  const onDisk = (/** @type {string} */ p) => disk.files.get(p) ?? diskDot.get(p);
  // Under git, the attributes of every path of the disk are read with those of HEAD by one call of git, and the agreed
  // bytes the disk does not hold by one more.
  if (K.binding === 'git') {
    const git = /** @type {any} */ (K);
    git.readAttributesWith([...disk.files.keys(), ...diskDot.keys()]);
    git.readBlobsWith([...git.files.keys()]);
  }
  const missing = [];
  const kBytes = new Map();
  for (const p of K.files.keys()) {
    const b = K.bytes(p);
    if (b === MISSING) missing.push(p);
    else if (b !== null) kBytes.set(p, b);
  }
  // E°: K's bytes where K holds the path; elsewhere nothing for a file that binds by its name, else the disk.
  const outUnlessAgreed = outByName(holdsRootFace(K));
  const e0 = new Map();
  for (const [p, b] of disk.files) if (!K.holds(p) && !outUnlessAgreed(p)) e0.set(p, b);
  for (const [p, b] of kBytes) e0.set(p, b);
  const facts0 = factsOfTree({ files: e0, other: disk.other, dots: disk.dots });
  const A0 = agreedSet(facts0);
  const agreed = new Set([...kBytes.keys()].filter((p) => A0.has(p)));
  // A first meeting: each agreed path whose bytes on the disk are not K's is out until the keep of the print.
  const firstMeeting = K.lines().some((/** @type {any} */ l) => l.id === 'first-meeting');
  const differsFromK = (/** @type {string} */ p) => {
    const d = onDisk(p);
    return d === undefined || !d.equals(/** @type {Buffer} */ (kBytes.get(p)));
  };
  const notMet = firstMeeting ? [...agreed].filter(differsFromK).sort(cmpBytes) : [];
  /** @type {Map<string, string>} */
  const outCauses = new Map();
  for (const p of missing) outCauses.set(p, BYTES_MISSING);
  for (const p of notMet) outCauses.set(p, NOT_MET);
  // E: a path K holds outside A(E°) is seen and binds nothing: the disk gives it.
  const E = new Map();
  for (const [p, b] of disk.files) if ((!outUnlessAgreed(p) || agreed.has(p)) && !outCauses.has(p)) E.set(p, b);
  const dotFiles = new Map();
  for (const p of agreed) {
    if (outCauses.has(p)) continue;
    (isDotHarness(p) ? dotFiles : E).set(p, /** @type {Buffer} */ (kBytes.get(p)));
  }
  const other = disk.other;
  // A harness file under a dot name is no entry of M: it is out of E, and never handed to M as unreadable.
  const unreadable = new Map([...outCauses].filter(([p]) => !isDotHarness(p)));
  const same = outCauses.size === 0 && dotFiles.size === 0 && diskDot.size === 0 && E.size === disk.files.size && [...E].every(([p, b]) => disk.files.get(p)?.equals(b));
  const facts = same ? diskFacts : factsOfContent({ files: new Map([...E, ...dotFiles]), other, dots: disk.dots, unreadable });
  const notAgreed = notAgreedOf([...agreedSet(facts), ...agreedSet(diskFacts)], onDisk, (p) => (agreed.has(p) ? kBytes.get(p) : undefined));
  return { K, files: E, dotFiles, diskDot, other, unreadable, facts, agreed, notAgreed, missing, notMet, outCauses };
}
