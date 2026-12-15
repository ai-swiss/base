// What the queries answer on a state that is not valid (CONCEPTION 3.1.9, format 3.2; Part 1, I.5.1): a state `none`
// is no BASE folder and gets no answer from them; on a partial state every answer about a sound thing is given whole
// under the head line `set-aside`, an answer about a thing with a shown gap carries one head line `incomplete` per
// cause and prints what was set aside as `unread`, a gap that is withheld and an address inside an out unit get a
// non-answer (exit 3) with its head line. Every function reads the facts and nothing else, but
// for the bytes of the files it prints through `show`.

import { RefusalError } from '../core/envelope.mjs';
import { programSuite } from '../core/m/program.mjs';
import { headEntry, stateSentence } from '../core/next.mjs';
import { show } from '../core/m/show.mjs';
import { cmpBytes } from '../core/order.mjs';

/** The entries out by these codes are on the withheld list: their name is never printed, nor their text. */
const WITHHELD_ENTRY = new Set(['E101', 'E102', 'E103', 'E115', 'E116']);

/** A state `none` answers no query: R03 `no BASE folder`, with the code of its state line.
 * @param {any} facts
 */
export function refuseNone(facts) {
  if (facts.none) throw new RefusalError('R03', 'no BASE folder', facts.state[1]);
}

/** A text up to the first `mark` in it, or the whole text. @param {string} text @param {string} mark */
const cutAt = (text, mark) => (text.includes(mark) ? text.slice(0, text.indexOf(mark)) : text);

/** The path of the place of a finding (`path:line`, `path` or an address). @param {any} place */
const pathOfPlace = (/** @type {any} */ place) => cutAt(cutAt(place, '#'), ':');

/** Whether a unit is never printed: a package, or an entry of the withheld list. @param {any} out */
export const isWithheldUnit = (/** @type {any} */ out) => out.unit === 'package' || (out.unit === 'entry' && (WITHHELD_ENTRY.has(out.code) || CAUSE_REPAIRS.has(out.code)));

/** The units out, each once, in the order of their addresses. @param {any} facts */
export function unitsOut(facts) {
  const seen = new Map();
  for (const o of facts.outs) if (!seen.has(`${o.unit} ${o.address}`)) seen.set(`${o.unit} ${o.address}`, o);
  return [...seen.values()].sort((/** @type {any} */ a, /** @type {any} */ b) => cmpBytes(a.address, b.address));
}

/**
 * The place a head line or a gap gives for an out unit: its place, or for a unit of the withheld list, whose name is
 * never printed, its kind alone.
 * @param {any} out
 */
const placeOfUnit = (/** @type {any} */ out) => {
  if (!isWithheldUnit(out)) return out.place;
  return `${/^[aeiou]/.test(out.unit) ? 'an' : 'a'} ${out.unit}`;
};

/**
 * The arguments of the head line `set-aside` of an answer on a partial state (Part 1, I.5.1): the number of units out
 * and the places of the first three; null when nothing is out.
 * @param {any} facts @returns {string[] | null}
 */
function setAsideArguments(facts) {
  const outs = unitsOut(facts);
  if (outs.length === 0) return null;
  return [String(outs.length), ...outs.slice(0, 3).map(placeOfUnit)];
}

// The causes of I.3.4 that stand in place of a code (cases 3 and 4), with the message that says their repair.
const CAUSE_REPAIRS = new Map([
  ['agreed elsewhere, not met here', 'next first-meeting'],
  ['agreed bytes missing', 'next not-agreed'],
]);

/** The repair of a code, or of a cause in its place, as its message says it.
 * @param {any} catalog @param {any} code
 */
const repairOf = (/** @type {any} */ catalog, /** @type {any} */ code) => catalog?.get(CAUSE_REPAIRS.get(code) ?? code) ?? '';

/**
 * Replaces the E1xx code of each path out by case 3 or 4 of I.3.4 with its cause (Part 1, I.3.4, I.5.1): such a path
 * stands in `unreadable`, M puts it out as E116, and the interface prints the cause in its place. Mutates an unfrozen
 * `facts` object in place so every index map stays consistent; callers caching facts across calls pass a freshly
 * parsed object and freeze the result (as `lookup.mjs` `factsWithCauses` does).
 * @param {any} facts @param {Map<string, string> | undefined} outCauses path -> cause
 */
export function withOutCauses(facts, outCauses) {
  if (!outCauses || outCauses.size === 0) return facts;
  if (Object.isFrozen(facts)) throw new TypeError('withOutCauses expects an unfrozen facts object');
  const at = (/** @type {{ code: string, place: string }} */ c) => {
    const cause = outCauses.get(pathOfPlace(c.place));
    if (cause !== undefined && /^E1\d\d$/.test(c.code)) c.code = cause;
  };
  for (const o of facts.outs) at(o);
  for (const g of facts.gaps) at(g);
  for (const e of facts.edges ?? []) if (e.cause) at(e.cause);
  for (const r of facts.refs ?? []) if (r.cause) at(r.cause);
  return facts;
}

/**
 * The gaps of x (Part 1, I.5.1): `{code, place, repair, withheld}` per cause, each once, in the order of the facts.
 * @param {any} facts @param {string} x @param {any} catalog
 * @returns {{ code: string, place: string, repair: string, withheld: boolean }[]}
 */
export function gapEntries(facts, x, catalog) {
  /** @type {Map<string, { code: string, place: string, repair: string, withheld: boolean }>} */
  const byCause = new Map();
  for (const g of facts.gapsOf.get(x) ?? []) {
    const key = `${g.code}\0${g.place}`;
    const known = byCause.get(key);
    if (known) known.withheld ||= !g.shown;
    else byCause.set(key, { code: g.code, place: g.place, repair: repairOf(catalog, g.code), withheld: !g.shown });
  }
  return [...byCause.values()];
}

/**
 * A head entry of row 12 of Part 1 (I.4.2) with its plain sentence, for a refusal, whose head lines are not given
 * their sentences after the call as an answer's are.
 * @param {string} id @param {string[]} args @param {any} catalog
 */
function refusalHeadEntry(id, args, catalog) {
  const entry = headEntry(id, args);
  return catalog ? { ...entry, text: stateSentence(catalog, id) } : entry;
}

/**
 * The head lines of row 12 of Part 1 (I.4.2) on an answer of `at` or `why` about the things `xs`, or of `find` (no
 * thing): one `incomplete` per cause of a gap of a thing asked, with the code and the place; else, where some unit is
 * out, one `set-aside` with the number of units out and the places of the first three (I.5.1).
 * @param {any} facts @param {string[]} xs @param {any} catalog
 */
export function partialHead(facts, xs, catalog) {
  const seen = new Set();
  const incomplete = [];
  for (const x of xs) {
    for (const g of gapEntries(facts, x, catalog)) {
      const key = `${g.code}\0${g.place}`;
      if (seen.has(key)) continue;
      seen.add(key);
      incomplete.push(headEntry('incomplete', [g.code, g.place]));
    }
  }
  if (incomplete.length > 0) return incomplete;
  const aside = setAsideArguments(facts);
  return aside === null ? [] : [headEntry('set-aside', aside)];
}

/**
 * The repair that the `next:` line `set-aside` of an answer on a partial state offers (Part 1, I.5.1): that of the
 * first gap of a thing asked, else that of the first unit out; null on a whole state, where the line does not stand.
 * @param {any} facts @param {string[]} xs @param {any} catalog @returns {string | null}
 */
export function partialRepair(facts, xs, catalog) {
  for (const x of xs) {
    const g = gapEntries(facts, x, catalog)[0];
    if (g) return g.repair;
  }
  const first = unitsOut(facts)[0];
  return first ? repairOf(catalog, first.code) : null;
}

/** The first withheld gap of x, or null.
 * @param {any} facts @param {any} x
 */
export const withheldGap = (/** @type {any} */ facts, /** @type {any} */ x) => (facts.gapsOf.get(x) ?? []).find((/** @type {any} */ g) => !g.shown) ?? null;

/** The out unit at an address: an item at that address, or a file, an entry or a package that holds it. @param {any} facts @param {any} address */
export function outUnitAt(facts, address) {
  const path = cutAt(cutAt(address, '#'), '[');
  for (const o of unitsOut(facts)) {
    if (o.address === address) return o;
    if (o.unit === 'item' && address.startsWith(`${o.address}[`)) return o;
    if (o.unit === 'file' && filesOfAddress(address).includes(o.address)) return o;
    if ((o.unit === 'entry' || o.unit === 'package') && (path === o.address || path.startsWith(`${o.address}/`))) return o;
  }
  return null;
}

/**
 * The files an address may stand in, read from its form alone (format 3.5, the table of addresses): a path itself;
 * the face of a part (`p`, `p#slug`, `p/slug` for a way of working written as a heading, a bare slug at the root); a
 * skill file (`p`, `p#tool-...`).
 * @param {any} address
 */
function filesOfAddress(address) {
  const path = cutAt(address, '[');
  const hash = path.indexOf('#');
  const base = hash < 0 ? path : path.slice(0, hash);
  const face = (/** @type {string} */ dir) => (dir === '' || dir === '.' ? 'AGENTS.md' : `${dir}/AGENTS.md`);
  const out = [base, face(base), `${base}/SKILL.md`];
  if (hash < 0) out.push(face(base.includes('/') ? base.slice(0, base.lastIndexOf('/')) : ''));
  return out;
}

/**
 * The non-answer for an address inside an out unit, or for x whose gap is withheld (Part 1, I.5.1), with its head line
 * (I.4.2: a non-answer carries the state lines that hold). R03 `withheld` for a unit that is never printed (a package,
 * an entry of the withheld list): the head line `withheld` names the package or the entry and the cause, and nothing of
 * the unit is printed. Otherwise R03 `set aside`: the head line `set-aside` gives the code and the place, and `unread`
 * the text of the unit through `show`. `withheldResult` holds what the non-answer of a withheld gap of x adds about x
 * (for `at`, the text of x or the page of a part).
 * @param {any} stateObj @param {any} out @param {any} catalog @param {Record<string, any>} [withheldResult]
 */
export function nonAnswer(stateObj, out, catalog, withheldResult = {}) {
  const gaps = [{ code: out.code, place: placeOfUnit(out), repair: repairOf(catalog, out.code), withheld: isWithheldUnit(out) }];
  if (isWithheldUnit(out)) {
    const err = new RefusalError('R03', 'withheld', /** @type {any} */ (`rules of ${out.unit === 'package' ? out.address : 'an entry'}, ${out.code}`), { result: { gaps, ...withheldResult } });
    /** @type {any} */ (err).head = [refusalHeadEntry('withheld', [out.unit === 'package' ? out.address : 'an entry', out.code], catalog)];
    throw err;
  }
  const unread = unreadEntry(stateObj, pathOfPlace(out.place) || out.address, out.code, out.address);
  const err = new RefusalError('R03', 'set aside', /** @type {any} */ (`${out.code} ${out.place}`), { result: { gaps, unread: unread === null ? [] : [unread] } });
  /** @type {any} */ (err).head = [refusalHeadEntry('set-aside', [out.code, out.place], catalog)];
  throw err;
}

/** The text of a file through `show`, or null where the state has no files or no such file.
 * @param {any} stateObj @param {any} path @param {any} code
 */
export function unreadText(stateObj, path, code) {
  const bytes = stateObj.files?.get(path);
  if (!bytes) return null;
  return show(bytes, code, programSuite().identity);
}

/**
 * An entry of `unread` (Part 1, I.5.3): the unit, the code, the text of its file through `show`, and the bytes shown
 * and in all; null where the state has no such file.
 * @param {any} stateObj @param {string} path @param {string} code @param {string} unit
 * @returns {{ unit: string, code: string, text: string, shown: number, total: number } | null}
 */
function unreadEntry(stateObj, path, code, unit) {
  const bytes = stateObj.files?.get(path);
  if (!bytes) return null;
  const text = show(bytes, code, programSuite().identity);
  // `show` cuts a text out for a fault of its bytes and says so on its last line, `cut: K of N bytes`.
  const cut = /\ncut: (\d+) of (\d+) bytes$/.exec(text);
  return { unit, code, text, shown: cut ? Number(cut[1]) : bytes.length, total: bytes.length };
}

/**
 * The texts set aside that an answer about x prints `unread` (Part 1, I.5.1): each file a shown gap of x names by its
 * place, through `show`. A withheld gap prints nothing.
 * @param {any} stateObj @param {any} x
 */
export function unreadOf(stateObj, x) {
  const facts = stateObj.facts;
  const rows = [];
  const seen = new Set();
  for (const g of facts.gapsOf.get(x) ?? []) {
    const path = pathOfPlace(g.place);
    if (!g.shown || seen.has(path)) continue;
    seen.add(path);
    // By G4 the misnamed file is printed as what it would be under its exact name (CONCEPTION 3.1.6).
    const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.';
    const would = /skill/i.test(path.slice(path.lastIndexOf('/') + 1)) ? `the skill file of ${dir}` : `the face of ${dir}`;
    const entry = unreadEntry(stateObj, path, g.code, g.rule === 4 ? `${path}, would be ${would} under its exact name` : path);
    if (entry !== null) rows.push(entry);
  }
  return rows;
}

/**
 * The member `linked` (Part 1, I.5.1): every out thing that a link of x, or of a rule delivered to x, points to and
 * that is in no `uses` of x, as `{by, target, code, place}`.
 * @param {any} facts @param {any} x
 */
export function linkedEntries(facts, x) {
  const by = [x, ...facts.delivered.filter((/** @type {any} */ d) => d.way === x).map((/** @type {any} */ d) => d.rule), ...facts.provisional.filter((/** @type {any} */ p) => p.form === 'delivered' && p.x === x).map((/** @type {any} */ p) => p.target)];
  const used = new Set(facts.uses.filter((/** @type {any} */ u) => u.way === x).map((/** @type {any} */ u) => u.target));
  const rows = [];
  for (const from of by) {
    for (const e of facts.edgesFrom.get(from) ?? []) {
      if (e.cause === null || used.has(e.to)) continue;
      if (!['hands-to', 'mentions', 'cites'].includes(e.label)) continue;
      rows.push({ by: from, target: e.to, code: e.cause.code, place: e.cause.place });
    }
  }
  return rows;
}

/**
 * Why a tool may not run or be tested on this state, or null: it has the gaps of the way of working whose skill file
 * declares it, and a tool inside an out unit is set aside with it. R03 `incomplete` carries the first cause.
 * @returns {{ code: string, place: string, withheld: boolean } | null}
 * @param {any} facts @param {any} address
 */
export function toolIncomplete(facts, address) {
  const way = address.includes('#') ? address.slice(0, address.indexOf('#')) : address;
  if (!facts.objects.has(address)) {
    const out = outUnitAt(facts, address);
    if (out) return { code: out.code, place: out.place, withheld: isWithheldUnit(out) };
  }
  const gap = (facts.gapsOf.get(way) ?? [])[0];
  return gap ? { code: gap.code, place: gap.place, withheld: !gap.shown } : null;
}

/**
 * R03 `incomplete` for a tool with a gap, before any byte of its code is read (Part 1, I.6.1, condition X1), or null
 * for a tool with none: argument the first cause, a head line `incomplete` per cause of the tool (I.4.2: the one
 * refusal besides the non-answers that carries head lines), and no result; the repair of the first cause is its hint.
 * @param {any} facts @param {any} address @param {any} catalog @returns {RefusalError | null}
 */
export function incompleteRefusal(facts, address, catalog) {
  const why = toolIncomplete(facts, address);
  if (why === null) return null;
  const way = address.includes('#') ? address.slice(0, address.indexOf('#')) : address;
  const causes = facts.objects.has(address) ? gapEntries(facts, way, catalog) : [];
  const lines = causes.length > 0 ? causes : [{ code: why.code, place: why.place }];
  const err = /** @type {any} */ (new RefusalError('R03', 'incomplete', /** @type {any} */ (`${why.code} ${why.place}`), { result: { hint: repairOf(catalog, why.code) || null } }));
  err.head = lines.map((g) => refusalHeadEntry('incomplete', [g.code, g.place], catalog));
  return err;
}

/** Throws the refusal of incompleteRefusal, where the tool has a gap. @param {any} facts @param {any} address @param {any} catalog */
export function refuseIncompleteTool(facts, address, catalog) {
  const err = incompleteRefusal(facts, address, catalog);
  if (err !== null) throw err;
}

/** The notices that replaced a CP5 error (MIGRATION 6, law 1): carried text, a misplaced view, a hand file. */
const REPLACED_ERRORS = new Set(['N408', 'N409', 'N411', 'N412', 'N414', 'N415', 'N416', 'N425', 'N426', 'N427', 'N428', 'N429']);

/**
 * Whether `apply` takes a state as valid, until `change` and `keep` take its place (MIGRATION 4.4, item 2): valid,
 * and holding no notice that replaced a CP5 error. On such a state the CP6 write engine would run for the first time,
 * with no rule for a hand file at a page path, a face with free text or a misplaced view, so it is refused as CP6
 * refused the state that error made invalid.
 * @param {any} facts
 */
export const validForApply = (/** @type {any} */ facts) => facts.valid && !facts.findings.some((/** @type {any} */ f) => REPLACED_ERRORS.has(f.code));
