// The things `find` searches and their four fields: the things of the state that are not out
// (parts, rules, ways of working that are not followed only, information files and their passages, tables, tools),
// each with `title`, `when`, `text` and its example lines, read from the facts and the texts of the state.

import { partHeadRange } from '../../core/facts.mjs';
import { isHarnessFile } from '../../core/inforce.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { headingTitle } from '../../core/m/program.mjs';
import { getFileLines } from '../../core/text.mjs';
import { searchFold } from './fold.mjs';

/**
 * @typedef {{ line: string, text: string, words: string[] }} ExampleLine an example line: the address of the line in
 *   the facts, its text and its words
 * @typedef {Object} Thing
 * @property {string} address
 * @property {string} part the part that holds it; a part holds itself
 * @property {'part' | 'rule' | 'way' | 'information' | 'tool'} kind the kind in the facts, `part` for a part
 * @property {string} label one of the six labels, or the label of a file of 3.4, clause 9
 * @property {string[]} values the values of `find --kind` that keep it
 * @property {string} title its title as the facts hold it
 * @property {string | null} when its when value
 * @property {'incomplete' | 'withheld' | null} state
 * @property {number} lines the number of its lines, 0 for a file that is no text
 * @property {string} file the file that holds it
 * @property {{ title: string[], when: string[], text: string[] }} words the words of each field, in reading order
 * @property {{ title: string[], text: string[] }} texts the texts the words of `title` and `text` are cut from (its title
 *   and each of its `Names:`; the lines of its text), so that a second build of a finder cuts them itself
 * @property {ExampleLine[]} examples
 * @property {string[]} lineTexts its lines as written, first to last (for a part, its head), which an order may read
 * @property {boolean} followedOnly a way of working that is followed only: no thing `find` searches, and `at` opens it
 */

// The files some harness loads by its own convention: labelled, never information. They are
// the paths of the register, each at the root (Part 1, I.3.1), as `at` reads them: a CLAUDE.md below the root is an
// information file like any other.

/** The six labels, in the order a catalogue counts them. */

const LABEL_OF_KIND = { part: 'part', rule: 'rule', way: 'way of working', information: 'information', tool: 'tool' };

/**
 * The things searched in a state read from texts, each once, in ascending order of address.
 * @param {any} stateObj @returns {Thing[]}
 */
export function thingsOf(stateObj) {
  return allThings(stateObj).searched;
}

/**
 * The thing at an address, a way of working followed only included, with the fields `find` gives it; null for an
 * address that names no part and no object that is not out.
 * @param {any} stateObj @param {string} address @returns {Thing | null}
 */
export function thingAt(stateObj, address) {
  return allThings(stateObj).byAddress.get(address) ?? null;
}

/** @param {any} stateObj */
function allThings(stateObj) {
  const known = cache.get(stateObj.facts);
  if (known) return known;
  const all = readThings(stateObj);
  // Frozen: every later answer on these facts reads this list and the index built on its order.
  const value = { searched: /** @type {Thing[]} */ (Object.freeze(all.filter((t) => !t.followedOnly))), byAddress: new Map(all.map((t) => [t.address, t])) };
  cache.set(stateObj.facts, value);
  return value;
}

// A state read is never changed, so its things are cut once, for every call on it. They are keyed by its facts: a
// server reads the folder again at each call and keeps the same facts while no byte of it changed, so the list of
// things, and the index a finder builds on it, outlive one call.
/** @type {WeakMap<object, { searched: Thing[], byAddress: Map<string, Thing> }>} */
const cache = new WeakMap();

/** @param {any} stateObj @returns {Thing[]} */
function readThings(stateObj) {
  const facts = stateObj.facts;
  const { words } = searchFold();
  const linesCache = new Map();
  // A whole-line comment is not read (format 3.4, Comment): its lines stand empty here, so no word of it finds a thing.
  const comments = facts.frees.filter((/** @type {any} */ f) => f.kind === 'comment');
  const linesOf = (/** @type {string} */ path) => {
    if (!linesCache.has(path)) {
      const lines = [...(getFileLines(stateObj.files, path) ?? [])];
      for (const c of comments) if (c.path === path) lines.fill('', c.first - 1, c.last);
      linesCache.set(path, lines);
    }
    return linesCache.get(path);
  };
  const slice = (/** @type {string} */ file, /** @type {number} */ first, /** @type {number} */ last) =>
    first > 0 && last >= first ? linesOf(file).slice(first - 1, last) : [];

  // The example lines of each target: the targets of a line are the things its `tests` edges resolve to, never its
  // targets as written (format 3.7), so a line with two targets belongs to both and a line `=> none` to no thing.
  /** @type {Map<string, string[]>} */
  const targetsOf = new Map();
  for (const e of facts.edges) {
    if (e.label !== 'tests') continue;
    const list = targetsOf.get(e.from) ?? [];
    if (!list.includes(e.to)) list.push(e.to);
    targetsOf.set(e.from, list);
  }
  /** @type {Map<string, ExampleLine[]>} */
  const examplesOf = new Map();
  for (const e of facts.examples) {
    if (e.kind !== 'route') continue;
    const line = { line: e.address, text: e.input, words: words(e.input) };
    for (const target of targetsOf.get(e.address) ?? []) {
      const list = examplesOf.get(target) ?? [];
      list.push(line);
      examplesOf.set(target, list);
    }
  }

  // The line ranges of the tool sections of each file: a tool section is a thing of its own, so it is no part of the
  // text of the way of working that holds it.
  /** @type {Map<string, [number, number][]>} */
  const toolRangesOf = new Map();
  for (const o of facts.objects.values()) {
    if ((o.factsKind ?? o.kind) !== 'tool' || typeof o.first !== 'number' || o.first <= 0) continue;
    const list = toolRangesOf.get(o.file) ?? [];
    list.push([o.first, o.last]);
    toolRangesOf.set(o.file, list);
  }

  // The label of a file of a tool's code closure names the tool.
  /** @type {Map<string, string>} */
  const toolOfFile = new Map();
  for (const e of facts.edges) {
    if (e.label !== 'runs' && e.label !== 'beside') continue;
    const tool = facts.objects.get(e.from);
    if (tool && !toolOfFile.has(e.to)) toolOfFile.set(e.to, toolName(tool.description));
  }

  const stateOf = (/** @type {string} */ x) => {
    const gaps = facts.gapsOf.get(x) ?? [];
    if (gaps.length === 0) return null;
    return gaps.some((/** @type {any} */ g) => !g.shown) ? 'withheld' : 'incomplete';
  };
  const namesOf = (/** @type {string} */ x) => facts.namesByAddr.get(x) ?? [];
  const fieldValue = (/** @type {string} */ x, /** @type {string} */ token) => (facts.fieldsByAddr.get(x) ?? []).find((/** @type {any} */ f) => f.token === token)?.value ?? null;

  /** @type {Thing[]} */
  const things = [];
  const push = (/** @type {Omit<Thing, 'words' | 'texts' | 'examples' | 'lineTexts' | 'followedOnly'> & { text: string[], raw: string[], followedOnly?: boolean }} */ t) => {
    const titleTexts = [t.title, ...namesOf(t.address)];
    things.push({
      address: t.address,
      part: t.part,
      kind: t.kind,
      label: t.label,
      values: t.values,
      title: t.title,
      when: t.when,
      state: t.state,
      lines: t.lines,
      file: t.file,
      words: { title: titleTexts.flatMap((s) => words(s)), when: t.when === null ? [] : words(t.when), text: t.text.flatMap((l) => words(l)) },
      texts: { title: titleTexts, text: t.text },
      examples: examplesOf.get(t.address) ?? [],
      lineTexts: t.raw,
      followedOnly: t.followedOnly ?? false,
    });
  };

  for (const p of facts.parts.values()) {
    // The description of the root face, where the fixed head text stands, is no search field: the head of the root
    // gives no text, and the head of any other part gives its lines after its title.
    const head = partHeadRange(facts, stateObj.files, p.address);
    const text = p.address === '.' ? [] : slice(head.file, head.first, head.last).filter((/** @type {string} */ l) => headingTitle(l) !== p.title);
    push({ address: p.address, part: p.address, kind: 'part', label: 'part', values: ['part'], title: p.title ?? '', when: null, state: stateOf(p.address), lines: head.last - head.first + 1, file: head.file, text, raw: slice(head.file, head.first, head.last) });
  }

  for (const o of facts.objects.values()) {
    const kind = o.factsKind ?? o.kind;
    const followedOnly = kind === 'way' && facts.notOffered.has(o.address);
    const isPassage = kind === 'information' && o.address.includes('#');
    const tokens = new Set((facts.fieldsByAddr.get(o.address) ?? []).map((/** @type {any} */ f) => f.token));
    const isTable = kind === 'information' && tokens.has('Table');
    const isRecord = kind === 'information' && tokens.has('Record');
    let label = isTable ? 'table' : LABEL_OF_KIND[/** @type {keyof LABEL_OF_KIND} */ (kind)];
    if (kind === 'information' && !isPassage) {
      if (toolOfFile.has(o.address)) label = `code of the tool ${toolOfFile.get(o.address)}`;
      else if (isHarnessFile(o.address)) label = 'read by a harness, outside BASE';
    }
    const values = kind === 'way' ? ['way of working'] : [kind];
    if (isPassage) values.push('passage');
    if (isTable) values.push('table');
    if (isRecord) values.push('record');

    const lines = slice(o.file, o.first, o.last);
    let title = o.description ?? '';
    let when = null;
    /** @type {string[]} */
    let text = lines.slice(1);
    if (kind === 'way') {
      when = o.description === '' ? null : o.description;
      if (o.file.endsWith('/SKILL.md') && o.first === 1) {
        title = fieldValue(o.address, 'title') ?? fieldValue(o.address, 'name') ?? '';
        const tools = toolRangesOf.get(o.file) ?? [];
        text = bodyOfSkill(lines).filter((l) => !tools.some(([from, to]) => l.line >= from && l.line <= to)).map((l) => l.text);
      } else {
        title = headingTitle(lines[0] ?? '') ?? '';
      }
    } else if (kind === 'information' && !isPassage) {
      title = o.address.slice(o.address.lastIndexOf('/') + 1);
      text = o.file.endsWith('.md') ? lines : [];
    }
    const count = o.file.endsWith('.md') && o.first > 0 && o.last >= o.first ? o.last - o.first + 1 : 0;
    push({ address: o.address, part: o.part, kind, label, values, title, when, state: stateOf(o.address), lines: count, file: o.file, text, raw: o.file.endsWith('.md') ? lines : [], followedOnly });
  }

  return things.sort((a, b) => cmpBytes(a.address, b.address));
}

/** The name of a tool from its title `Tool: <name>`. @param {string} title */
function toolName(title) {
  const colon = title.indexOf(':');
  return colon < 0 ? title : title.slice(colon + 1).trim();
}

/**
 * The body of a skill file that starts at its line 1: its lines after the header and after its title, each with its
 * line number in the file.
 * @param {string[]} lines @returns {{ line: number, text: string }[]}
 */
function bodyOfSkill(lines) {
  let i = 0;
  if (lines[0] === '---') {
    i = lines.indexOf('---', 1);
    i = i < 0 ? lines.length : i + 1;
  }
  while (i < lines.length && lines[i].trim() === '') i++;
  if (i < lines.length && headingTitle(lines[i]) !== null && /^#\s/.test(lines[i])) i++;
  return lines.slice(i).map((text, k) => ({ line: i + k + 1, text }));
}
