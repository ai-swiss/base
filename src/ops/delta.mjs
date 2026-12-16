// Δ(E, D'), the print of `change` (Part 1, I.5.7): what a proposed state changes, for every rule, way of working and
// part, read from the two states alone. The reach block (`findings`, `reach`, `things`, `needs`, `code`, `files`,
// `references`), the list `trust` and the agreement list are made here; `change` adds the members that read K, the
// disk and the stores. A state is `{ facts, files }`, `files` null for a facts text: then no line of a thing can be
// read, and `things.changed`, `files` and `patch` stay empty.
//
// Each list is one function applied to both states, so that swapping them swaps every gained and lost, added and
// removed, and changes nothing else.

import { formatFindingRow } from '../core/envelope.mjs';
import { diffFileLines } from '../core/diff.mjs';
import { splitRowAddress } from '../core/facts.mjs';
import { sha256Hex } from '../core/hash.mjs';
import { isHarnessFile } from '../core/inforce.mjs';
import { causeKey } from '../core/settings/causes.mjs';
import { UNKNOWN, effectOf } from '../core/m/effect.mjs';
import { headingTitle, programSuite } from '../core/m/program.mjs';
import { fillMessage } from '../core/messages.mjs';
import { showHidden } from '../core/m/show.mjs';
import { cmpBytes } from '../core/order.mjs';
import { isText, linesOf } from '../core/text.mjs';

/** @typedef {{ facts: any, files: Map<string, Buffer> | null }} StateView */

const shown = (/** @type {string} */ s) => showHidden(s, programSuite().identity);
const byCode = (/** @type {string[]} */ list) => [...list].sort(cmpBytes);

// ---------------------------------------------------------------------------------------------------------------
// Findings, compared by the triple of the ratchet: the code, the place without its line number, the argument.

const placeWithoutLine = (/** @type {string} */ place) => place.replace(/:\d+$/, '');
const tripleOf = (/** @type {any} */ f) => `${f.code}\0${placeWithoutLine(f.place)}\0${f.arg}`;

/**
 * `{gained, gone}`: the finding lines `[place, code, message, argument, repair]` of each state whose triple the other
 * lacks, in the order of the facts; `repair` the sentence of the finding for a finding the ratchet stops, else null.
 * @param {StateView} a @param {StateView} b @param {any} catalog @param {Set<string>} stopped keys `code\0place\0arg`
 */
function findingsDelta(a, b, catalog, stopped) {
  const onlyIn = (/** @type {any[]} */ list, /** @type {any[]} */ other, /** @type {boolean} */ gained) => {
    const triples = new Set(other.map(tripleOf));
    return list.filter((f) => !triples.has(tripleOf(f))).map((f) => {
      const stops = gained && stopped.has(`${f.code}\0${f.place}\0${f.arg}`);
      const base = formatFindingRow(f, catalog);
      return gained ? { ...base, repair: stops ? catalog.get(f.code) : null } : base;
    });
  };
  return { gained: onlyIn(b.facts.findings, a.facts.findings, true), gone: onlyIn(a.facts.findings, b.facts.findings, false) };
}

// ---------------------------------------------------------------------------------------------------------------
// The reach: per delivery target, the rules gained and lost, by a `delivered` or a `provisional` line.

/** The pairs rule -> x a state gives, as a map x -> set of rules. @param {any} facts */
function deliveries(facts) {
  /** @type {Map<string, Set<string>>} */
  const byX = new Map();
  const add = (/** @type {string} */ x, /** @type {string} */ rule) => {
    const rules = byX.get(x) ?? new Set();
    rules.add(rule);
    byX.set(x, rules);
  };
  for (const d of facts.delivered) add(d.way, d.rule);
  for (const p of facts.provisional) if (p.form === 'delivered') add(p.x, p.target);
  return byX;
}

/** `[{x, gained, lost}]`, sorted by x. @param {StateView} a @param {StateView} b */
function reachDelta(a, b) {
  const da = deliveries(a.facts);
  const db = deliveries(b.facts);
  const out = [];
  for (const x of byCode([...new Set([...da.keys(), ...db.keys()])])) {
    const before = da.get(x) ?? new Set();
    const after = db.get(x) ?? new Set();
    const gained = byCode([...after].filter((r) => !before.has(r)));
    const lost = byCode([...before].filter((r) => !after.has(r)));
    if (gained.length || lost.length) out.push({ x, gained, lost });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Things: every part and every object of a state, with its label, title and lines.

const LABEL_OF_KIND = /** @type {Record<string, string>} */ ({ part: 'part', rule: 'rule', way: 'way of working', tool: 'tool', table: 'table' });

/**
 * @typedef {{ address: string, kind: string, label: string, title: string, part: string, lines: string[] | null,
 *   body: string }} Thing `lines` null where the state gives no text; `body` the digest a move is told by
 */

/** The lines of a file of the state, or null where it holds none that is text. */
function fileLines(/** @type {StateView} */ s, /** @type {string} */ path) {
  const buf = s.files?.get(path);
  if (!buf || !isText(buf)) return null;
  return linesOf(buf.toString('utf8'));
}

/** The header of a skill file: its lines up to the second `---`, or none. @param {string[]} lines */
function headerLength(lines) {
  if (lines[0] !== '---') return 0;
  const close = lines.indexOf('---', 1);
  return close < 0 ? 0 : close + 1;
}

// The body digest: the lines without the title line (for a skill file, without its header), joined by line feeds. A
// thing whose lines cannot be read is told by the digest the facts give it.
const bodyOf = (/** @type {string[] | null} */ lines, /** @type {number} */ cut, /** @type {string} */ fallback) =>
  lines === null ? `facts ${fallback}` : sha256Hex(Buffer.from(lines.slice(cut).join('\n'), 'utf8'));
/** 1 where the first line is a heading, the title line; else 0. @param {string[] | null} lines */
const titleLine = (lines) => (lines !== null && lines.length > 0 && headingTitle(lines[0]) !== null ? 1 : 0);

/** A part as a thing: its head, the lines of its face before its first section. @param {StateView} s @param {any} p @returns {Thing} */
function partThing(s, p) {
  const all = fileLines(s, p.address === '.' ? 'AGENTS.md' : `${p.address}/AGENTS.md`);
  let lines = null;
  if (all !== null) {
    const firstSection = s.facts.sections.filter((/** @type {any} */ x) => x.part === p.address).reduce((/** @type {number} */ m, /** @type {any} */ x) => Math.min(m, x.line), Infinity);
    let end = Math.min(all.length, firstSection - 1);
    while (end > 0 && all[end - 1].trim() === '') end--;
    lines = all.slice(0, Math.max(1, end));
  }
  return { address: p.address, kind: 'part', label: 'part', title: p.title ?? '', part: p.parent ?? '.', lines, body: bodyOf(lines, titleLine(lines), p.headDigest ?? '') };
}

/** The label of kinds.tsv for an object of the facts. @param {any} o */
function labelOf(o) {
  const kind = o.factsKind ?? o.kind;
  if (kind !== 'information') return LABEL_OF_KIND[kind] ?? kind;
  return o.kind === 'table' ? 'table' : 'information';
}

/** The title of a skill file: its `title` field, else its `name`. @param {any} facts @param {string} address */
function skillTitle(facts, address) {
  const fields = facts.fieldsByAddr.get(address) ?? [];
  return fields.find((/** @type {any} */ f) => f.token === 'title')?.value ?? fields.find((/** @type {any} */ f) => f.token === 'name')?.value ?? '';
}

/**
 * The title of an object and the number of its first lines that its body digest leaves out: a skill file's title
 * is in its header, a whole information file's is its name.
 * @param {any} facts @param {any} o @param {string[] | null} lines
 */
function titleOf(facts, o, lines) {
  const kind = o.factsKind ?? o.kind;
  if (kind === 'way' && o.file.endsWith('/SKILL.md') && o.first === 1) return { title: skillTitle(facts, o.address), cut: lines === null ? 0 : headerLength(lines) };
  if (kind === 'way') return { title: lines?.length ? (headingTitle(lines[0]) ?? '') : (o.description ?? ''), cut: titleLine(lines) };
  if (kind === 'information' && !o.address.includes('#')) return { title: o.address.slice(o.address.lastIndexOf('/') + 1), cut: 0 };
  return { title: o.description ?? '', cut: titleLine(lines) };
}

/** An object of the facts as a thing. @param {StateView} s @param {any} o @returns {Thing} */
function objectThing(s, o) {
  const all = fileLines(s, o.file);
  const whole = o.first === 0 || !o.file.endsWith('.md');
  let lines = null;
  if (all !== null) lines = whole ? all : all.slice(o.first - 1, o.last);
  const { title, cut } = titleOf(s.facts, o, lines);
  return { address: o.address, kind: o.kind, label: labelOf(o), title, part: o.part, lines, body: bodyOf(lines, cut, o.digest) };
}

/** The things of a state by address. @param {StateView} s @returns {Map<string, Thing>} */
function thingsOf(s) {
  /** @type {Map<string, Thing>} */
  const things = new Map();
  for (const p of s.facts.parts.values()) things.set(p.address, partThing(s, p));
  for (const o of s.facts.objects.values()) things.set(o.address, objectThing(s, o));
  return things;
}

/** The lines removed and added between two texts of one thing, in a shortest line difference, through `show`. */
function lineDelta(/** @type {string} */ address, /** @type {string[]} */ before, /** @type {string[]} */ after) {
  const rows = diffFileLines(address, before.length ? `${before.join('\n')}\n` : '', after.length ? `${after.join('\n')}\n` : '');
  return {
    removed: rows.filter((r) => r[1].startsWith('-')).map((r) => shown(r[2])),
    added: rows.filter((r) => r[1].startsWith('+')).map((r) => shown(r[2])),
  };
}

/**
 * The lines of a page on the disk that its generated bytes lack, through `show`: what a person wrote by hand there.
 * @param {Buffer | null} onDisk @param {Buffer | null} generated
 */
export function handLines(onDisk, generated) {
  if (onDisk === null || !isText(onDisk)) return [];
  const after = generated !== null && isText(generated) ? linesOf(generated.toString('utf8')) : [];
  return lineDelta('page', linesOf(onDisk.toString('utf8')), after).removed;
}

/** The example lines of a state as written in their files, each once per line. @param {StateView} s */
function exampleLines(s) {
  const out = [];
  for (const e of s.facts.examples) {
    const lines = fileLines(s, e.file);
    const text = lines?.[e.line - 1];
    out.push(text === undefined ? `${e.input} => ${e.expected}` : text.trim());
  }
  return out;
}

/** What is in the first multiset of strings and not in the second, each as often as it is more there. */
function multisetMinus(/** @type {string[]} */ a, /** @type {string[]} */ b) {
  const left = new Map();
  for (const x of b) left.set(x, (left.get(x) ?? 0) + 1);
  const out = [];
  for (const x of a) {
    const n = left.get(x) ?? 0;
    if (n > 0) left.set(x, n - 1);
    else out.push(x);
  }
  return out.sort(cmpBytes);
}

/**
 * The things of one state that stand at no address of the other and are one thing with a thing of it: the same kind
 * and the same body digest, each the only thing of its state with that digest. `[[from, to]]`, sorted.
 * @param {Map<string, Thing>} ta @param {Map<string, Thing>} tb
 */
function movesOf(ta, tb) {
  const digestCount = (/** @type {Map<string, Thing>} */ t) => {
    const n = new Map();
    for (const x of t.values()) n.set(x.body, (n.get(x.body) ?? 0) + 1);
    return n;
  };
  const na = digestCount(ta);
  const nb = digestCount(tb);
  const come = [...tb.values()].filter((x) => !ta.has(x.address));
  const moved = [];
  for (const x of ta.values()) {
    if (tb.has(x.address) || na.get(x.body) !== 1 || nb.get(x.body) !== 1) continue;
    const y = come.find((c) => c.body === x.body && c.kind === x.kind);
    if (y) moved.push([x.address, y.address]);
  }
  return moved.sort((p, q) => cmpBytes(p[0], q[0]));
}

/** The things at one address in both states whose lines, label or title differ, with their lines removed and added. */
function changedThings(/** @type {Map<string, Thing>} */ ta, /** @type {Map<string, Thing>} */ tb) {
  const changed = [];
  for (const [address, y] of [...tb].sort((p, q) => cmpBytes(p[0], q[0]))) {
    const x = ta.get(address);
    if (!x || x.lines === null || y.lines === null) continue;
    const after = y.lines;
    const same = x.lines.length === after.length && x.lines.every((l, i) => l === after[i]);
    if (same && x.label === y.label && x.title === y.title) continue;
    changed.push({ address, label: y.label, title: y.title, ...lineDelta(address, x.lines, after) });
  }
  return changed;
}

/** The ways of working that lose the mark `not-offered` from a to b, and those that gain it. @param {any} fa @param {any} fb */
function marksDelta(fa, fb) {
  const ways = (/** @type {any} */ f) => new Set([...f.objects.values()].filter((o) => o.kind === 'way').map((o) => o.address));
  const waysA = ways(fa);
  const waysB = ways(fb);
  return {
    offered_again: [...fa.notOffered].filter((w) => waysB.has(w) && !fb.notOffered.has(w)).sort(cmpBytes),
    no_longer_offered: [...fb.notOffered].filter((w) => waysA.has(w) && !fa.notOffered.has(w)).sort(cmpBytes),
  };
}

/**
 * `{added, changed, removed, moved, offered_again, no_longer_offered, examples_added, examples_removed}`.
 * @param {StateView} a @param {StateView} b @param {Map<string, Set<string>>} reachesB rule -> its targets in b
 */
function thingsDelta(a, b, reachesB) {
  const ta = thingsOf(a);
  const tb = thingsOf(b);
  const moved = movesOf(ta, tb);
  const movedFrom = new Set(moved.map(([from]) => from));
  const movedTo = new Set(moved.map(([, to]) => to));
  const textOf = (/** @type {Thing} */ t) => (t.lines === null ? '' : shown(t.lines.join('\n')));
  const added = [...tb.values()].filter((x) => !ta.has(x.address) && !movedTo.has(x.address)).sort((p, q) => cmpBytes(p.address, q.address)).map((x) => ({
    address: x.address, label: x.label, title: x.title, text: textOf(x), reaches: x.kind === 'rule' ? byCode([...(reachesB.get(x.address) ?? [])]) : [],
  }));
  const removed = [...ta.values()].filter((x) => !tb.has(x.address) && !movedFrom.has(x.address)).map((x) => x.address).sort(cmpBytes);
  const exA = exampleLines(a);
  const exB = exampleLines(b);
  return {
    added,
    changed: a.files !== null && b.files !== null ? changedThings(ta, tb) : [],
    removed,
    moved,
    ...marksDelta(a.facts, b.facts),
    examples_added: multisetMinus(exB, exA),
    examples_removed: multisetMinus(exA, exB),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Needs, code closures, files, references.

/** `[{x, before, after, records}]`: the need digests that changed, and the records of b that hold the old one. */
function needsDelta(/** @type {StateView} */ a, /** @type {StateView} */ b) {
  const records = (/** @type {string} */ digest) => b.facts.fields.filter((/** @type {any} */ f) => f.token === 'Record' && f.value === digest).length;
  const out = [];
  for (const x of byCode([...a.facts.needs.keys()])) {
    const before = a.facts.needs.get(x);
    const after = b.facts.needs.get(x);
    if (after !== undefined && after !== before) out.push({ x, before, after, records: records(before) });
  }
  return out;
}

/** The paths of the code closure of every tool of a state. @param {any} facts */
export function closurePaths(facts) {
  const paths = new Set();
  for (const o of facts.objects.values()) {
    if (o.kind !== 'tool') continue;
    for (const e of facts.edgesFrom.get(o.address) ?? []) if (e.label === 'runs' || e.label === 'beside') paths.add(e.to);
  }
  return paths;
}

/** The paths of code closures whose bytes differ between the two states, sorted. */
function codeDelta(/** @type {StateView} */ a, /** @type {StateView} */ b) {
  const paths = new Set([...closurePaths(a.facts), ...closurePaths(b.facts)]);
  return [...paths].filter((p) => a.facts.files.get(p)?.digest !== b.facts.files.get(p)?.digest).sort(cmpBytes);
}

/**
 * `[{path, added, removed}]`: per path given whose bytes differ, the lines added and removed in a shortest line
 * difference; a file that is no text counts none.
 * @param {StateView} a @param {StateView} b @param {string[]} paths
 */
function filesDelta(a, b, paths) {
  if (a.files === null || b.files === null) return [];
  const out = [];
  for (const path of byCode(paths)) {
    const x = a.files.get(path) ?? null;
    const y = b.files.get(path) ?? null;
    if (x === null ? y === null : y !== null && x.equals(y)) continue;
    if ((x !== null && !isText(x)) || (y !== null && !isText(y))) {
      out.push({ path, added: 0, removed: 0 });
      continue;
    }
    const rows = diffFileLines(path, x === null ? '' : x.toString('utf8'), y === null ? '' : y.toString('utf8'));
    out.push({ path, added: rows.filter((r) => r[1].startsWith('+')).length, removed: rows.filter((r) => r[1].startsWith('-')).length });
  }
  return out;
}

/** The text a reference spells on its line, from column c1 to column c2 counted in code points, else its target. */
function spelled(/** @type {StateView} */ s, /** @type {any} */ r) {
  const line = fileLines(s, r.file)?.[r.line - 1];
  if (line === undefined || r.c1 <= 0 || r.c2 < r.c1) return r.target;
  return Array.from(line).slice(r.c1 - 1, r.c2).join('');
}

/**
 * `{rewritten, broken, not_followed}`: for each reference of b whose target moved, the number spelled with the new
 * address, and `[{path, line, reference}]` for those still spelled with the old one; `not_followed` the units whose
 * references the edit lines did not follow.
 * @param {StateView} b @param {string[][]} moved @param {string[]} notFollowed
 */
function referencesDelta(b, moved, notFollowed) {
  const under = (/** @type {string} */ target, /** @type {string} */ address) => {
    const base = splitRowAddress(target).base;
    return base === address || base.startsWith(`${address}#`);
  };
  let rewritten = 0;
  const broken = [];
  for (const r of b.facts.refs) {
    if (moved.some(([, to]) => under(r.target, to))) rewritten++;
    else if (moved.some(([from]) => under(r.target, from))) broken.push({ path: r.file, line: r.line, reference: shown(spelled(b, r)) });
  }
  broken.sort((p, q) => cmpBytes(p.path, q.path) || p.line - q.line);
  return { rewritten, broken, not_followed: byCode(notFollowed) };
}

/**
 * The reach block of Δ(a, b).
 * @param {StateView} a @param {StateView} b
 * @param {{ catalog: any, stopped: Set<string>, paths: string[], notFollowed: string[] }} o `stopped` the findings the
 *   ratchet stops, `paths` the paths whose bytes are compared for `files`
 */
export function reachBlock(a, b, { catalog, stopped, paths, notFollowed }) {
  const reachesB = new Map();
  for (const [x, rules] of deliveries(b.facts)) {
    for (const r of rules) {
      if (!reachesB.has(r)) reachesB.set(r, new Set());
      reachesB.get(r).add(x);
    }
  }
  const things = thingsDelta(a, b, reachesB);
  return {
    findings: findingsDelta(a, b, catalog, stopped),
    reach: reachDelta(a, b),
    things,
    needs: needsDelta(a, b),
    code: codeDelta(a, b),
    files: filesDelta(a, b, paths),
    references: referencesDelta(b, things.moved, notFollowed),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The agreement list and the trust classes.

/** The code closure of a tool: its number of files and their bytes. @param {any} facts @param {string} address */
function closureSize(facts, address) {
  const paths = new Set((facts.edgesFrom.get(address) ?? []).filter((/** @type {any} */ e) => e.label === 'runs' || e.label === 'beside').map((/** @type {any} */ e) => e.to));
  let bytes = 0;
  for (const p of paths) bytes += Number(facts.files.get(p)?.size ?? 0);
  return { files: paths.size, bytes };
}

const effectField = (/** @type {any} */ facts, /** @type {string} */ address) =>
  (facts.fieldsByAddr.get(address) ?? []).find((/** @type {any} */ f) => f.token === 'Effect')?.value ?? null;

/** The permission keys of the headers of a state: `[{path, key}]`, sorted. @param {any} facts */
function permissionKeys(facts) {
  const keys = new Set(programSuite().harnessKeys);
  const out = [];
  for (const m of facts.metas) {
    if (!keys.has(m.key)) continue;
    const path = facts.objects.get(m.address)?.file ?? m.address;
    out.push({ path, key: m.key, value: m.value });
  }
  return out.sort((p, q) => cmpBytes(p.path, q.path) || cmpBytes(p.key, q.key));
}

/**
 * The agreement list of a first agreement, a first meeting or an agreed state that replaces an unreadable one.
 * @param {any} facts M(D') @param {string[]} paths the paths it covers, sorted
 */
export function agreementList(facts, paths) {
  const tools = [...facts.objects.values()].filter((o) => o.kind === 'tool').map((o) => o.address).sort(cmpBytes).map((address) => ({
    address, effect: effectField(facts, address) ?? 'unknown', ...closureSize(facts, address),
  }));
  return {
    paths,
    tools,
    keys: permissionKeys(facts).map(({ path, key }) => ({ path, key })),
    harness_files: paths.filter(isHarnessFile),
    packages: byCode([...facts.packageRoots]),
    settings: settingsOf(facts).map(({ file, cause, detail }) => ({ file, cause, detail: shown(detail) })),
  };
}

/**
 * The digest of a harness file in a state, from its file line or, under a dot name that M never reads, from the
 * facts' own list (src/core/inforce.mjs, factsOfTree); undefined where the state does not hold it.
 * @param {any} facts @param {string} p
 */
const harnessDigest = (facts, p) => facts.files.get(p)?.digest ?? facts.dotHarness?.get(p);

/** The harness files a state holds, sorted: those M reads and those under a dot name. @param {any} facts */
const harnessPaths = (facts) => byCode([...[...facts.files.keys()].filter(isHarnessFile), ...(facts.dotHarness?.keys() ?? [])]);

/**
 * The causes of the settings files of a state (I.10), which its facts carry; none for a state read with no harness
 * file under a dot name (a facts text).
 * @param {any} facts @returns {import('../core/settings/causes.mjs').SettingCause[]}
 */
const settingsOf = (facts) => facts.settings ?? [];

// The levels of the chain, `unknown` above them, and `attest` above all: it stands outside the chain, and taking it away
// lets a call run without a person at a terminal, so any move from it is a lowering.
export const LEVEL_RANK = /** @type {Record<string, number>} */ (Object.freeze({ none: 0, read: 1, local: 2, external: 3, unknown: 4, attest: 5 }));

/** Rank of an effect level; throws when a level is absent from LEVEL_RANK so none is skipped in silence. @param {string} level */
function rankOfLevel(level) {
  if (!Object.hasOwn(LEVEL_RANK, level)) throw new Error(`effect level without rank in LEVEL_RANK: ${level}`);
  return LEVEL_RANK[level];
}

/** The level of a tool of the facts: of its `Effect:` line, `unknown` without one. */
function levelOf(/** @type {any} */ facts, /** @type {string} */ address) {
  const value = effectField(facts, address);
  if (value === null) return UNKNOWN.level;
  return effectOf(value.trim(), programSuite().effects)?.level ?? UNKNOWN.level;
}

/** @typedef {(fa: any, fb: any, firstYes: boolean) => Array<Record<string, string>>} TrustTest the values of each sentence of one class */

const hasField = (/** @type {any} */ f, /** @type {string} */ x, /** @type {string} */ token) => (f.fieldsByAddr.get(x) ?? []).some((/** @type {any} */ v) => v.token === token);
const fieldOf = (/** @type {any} */ f, /** @type {string} */ x, /** @type {string} */ token) => (f.fieldsByAddr.get(x) ?? []).find((/** @type {any} */ v) => v.token === token)?.value ?? null;
/** The tools of b that a holds as tools too, sorted. @param {any} fa @param {any} fb */
const toolsOfBoth = (fa, fb) => [...fb.objects.values()].filter((o) => o.kind === 'tool' && fa.objects.get(o.address)?.kind === 'tool').map((o) => o.address).sort(cmpBytes);
/** The code closure of a tool as one string of paths and digests. @param {any} f @param {string} t */
const closureKey = (f, t) => [...(f.edgesFrom.get(t) ?? [])].filter((e) => e.label === 'runs' || e.label === 'beside').map((e) => `${e.to} ${f.files.get(e.to)?.digest ?? ''}`).sort(cmpBytes).join('\n');

/** The pairs (x, rule) a gives by a `delivered` or a `provisional` line and b gives by neither, x a thing of b. @type {TrustTest} */
function rulesLost(fa, fb) {
  const da = deliveries(fa);
  const db = deliveries(fb);
  const out = [];
  for (const x of byCode([...da.keys()])) {
    if (!fb.parts.has(x) && !fb.objects.has(x)) continue;
    for (const rule of byCode([...(da.get(x) ?? [])])) if (!db.get(x)?.has(rule)) out.push({ x, rule });
  }
  return out;
}

/**
 * The tests of the trust classes, in the order of the register of trust differences (Part 1, I.5.7): for each class,
 * the values of one sentence per difference from a to b that widens what can happen without a new yes.
 * @type {Array<[string, TrustTest]>}
 */
const TRUST_TESTS = [
  ['part-leaves', (fa, fb) => byCode([...fa.parts.keys()]).filter((x) => x !== '.' && !fb.parts.has(x)).map((x) => ({ x }))],
  ['rule-lost', rulesLost],
  ['may-be-replaced', (fa, fb) => [...fb.objects.values()]
    .filter((o) => o.kind === 'rule' && fa.objects.get(o.address)?.kind === 'rule' && hasField(fb, o.address, 'May be replaced') && !hasField(fa, o.address, 'May be replaced'))
    .map((o) => o.address).sort(cmpBytes).map((rule) => ({ rule }))],
  ['adopts-removed', (fa, fb) => {
    const adopts = (/** @type {any} */ f) => f.edges.filter((/** @type {any} */ e) => e.label === 'adopts').map((/** @type {any} */ e) => `${e.from}\0${e.to}`);
    const kept = new Set(adopts(fb));
    return byCode(adopts(fa)).filter((k) => !kept.has(k)).map((k) => ({ x: k.split('\0')[0], target: k.split('\0')[1] }));
  }],
  ['effect-lowered', (fa, fb) => toolsOfBoth(fa, fb).map((x) => ({ x, before: levelOf(fa, x), after: levelOf(fb, x) }))
    .filter((v) => rankOfLevel(v.after) < rankOfLevel(v.before))],
  ['code-changed', (fa, fb) => toolsOfBoth(fa, fb)
    .filter((t) => fieldOf(fa, t, 'Script') !== fieldOf(fb, t, 'Script') || closureKey(fa, t) !== closureKey(fb, t)).map((x) => ({ x }))],
  ['pin-changed', (fa, fb) => [...fb.fields.filter((/** @type {any} */ v) => v.token === 'Pin')]
    .filter((v) => fieldOf(fa, v.address, 'Pin') !== null && fieldOf(fa, v.address, 'Pin') !== v.value).map((v) => v.address).sort(cmpBytes).map((x) => ({ x }))],
  ['harness-file', (fa, fb) => harnessPaths(fb).filter((p) => harnessDigest(fa, p) !== harnessDigest(fb, p)).map((x) => ({ x }))],
  ['harness-setting', (fa, fb, firstYes) => {
    // A first agreement or a first meeting is this person's first yes: no setting was agreed by them before it (I.10).
    const before = new Set(firstYes ? [] : settingsOf(fa).map(causeKey));
    return settingsOf(fb).filter((c) => !before.has(causeKey(c))).map(({ file, cause, detail }) => ({ cause, file, detail: shown(detail) }));
  }],
  ['permission-key', (fa, fb) => {
    const before = new Map(permissionKeys(fa).map((k) => [`${k.path}\0${k.key}`, k.value]));
    return permissionKeys(fb).filter((k) => before.get(`${k.path}\0${k.key}`) !== k.value).map((k) => ({ x: k.path, key: k.key }));
  }],
];

/**
 * `[{class, text}]`: one entry per difference from a to b that widens what can happen without a new yes, in the
 * order of the classes, then of the things they name; `text` the sentence of the class in the language of the call.
 * @param {StateView} a @param {StateView} b @param {any} catalog @param {{ firstYes?: boolean }} [opts] `firstYes` for the
 *   print of a first agreement or a first meeting
 */
export function trustDelta(a, b, catalog, { firstYes = false } = {}) {
  // The sentence of a setting is the sentence of its cause (I.10): one class, eight sentences.
  const key = (/** @type {string} */ cls, /** @type {Record<string, string>} */ v) => (cls === 'harness-setting' ? `remark harness setting ${v.cause}` : `trust ${cls}`);
  return TRUST_TESTS.flatMap(([cls, found]) => found(a.facts, b.facts, firstYes).map((values) => ({ class: cls, text: fillMessage(catalog.get(key(cls, values)), values) })));
}
