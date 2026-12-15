// The model of `find` that the family r of the interface suite computes its expectations from (lot V5h): Part 1,
// I.5.2 of specs/program.md read on the facts of a folder and the lines of its files. The search fold and the words
// over the identity tables of the suite and the ranges of suite-interface/sfold.tsv; the four fields of each thing;
// the literal relation, the filters, the rows of --exact, the catalogue and the cut. No function of the operation
// `find` of the program (src/ops/find/) is used. test/interface/vectors/r.mjs reads it; the player of the family
// (test/interface/request.mjs) does not: a vector carries what the player needs.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { headingTitle, programSuite, readState } from '../../src/core/m/program.mjs';

/** @typedef {{ word: string, prefix: boolean, label: string }} RequestWord */
/** @typedef {{ title: string[], when: string[], text: string[], examples: { line: string, words: string[] }[] }} Fields */
/**
 * @typedef {Object} Thing
 * @property {string} address
 * @property {string} part the part that holds it; a part holds itself
 * @property {string} kind the kind in the facts, `none` for a part
 * @property {string} label the label of kinds.tsv
 * @property {string} title the title of the row
 * @property {string | null} when
 * @property {string | null} state `incomplete`, `withheld` or null
 * @property {Set<string>} tokens the field tokens of the thing (Table, Record)
 * @property {Fields} fields the words of each field, in reading order
 */
/**
 * @typedef {Object} Reading how a clause is read where readings differ (see the head of test/interface/vectors/r.mjs)
 * @property {boolean} fieldLines field lines are kept in the text of a rule, a way of working and a part
 * @property {boolean} toolSections the sections of its tools are kept in the text of a way of working
 * @property {boolean} examplesByText an example line belongs to the thing whose address is its target as written,
 *   not to each thing its `tests` edges resolve to
 * @property {boolean} baseTitle the title of an information file is its name, not its path
 * @property {boolean} codeLabel a file of a code closure has the label `code of the tool <name>`, and a harness file
 *   the label `read by a harness, outside BASE`
 * @property {'cells' | 'body' | 'lines'} table the text of a table: the cells of its rows with its header, without
 *   it, or its lines after its heading
 * @property {boolean} rawDigits digit groups are joined on the text before the fold, and the words of the groups kept
 * @property {boolean} metNothingAll under `--exact` with no row, every request word stands in `met_nothing`
 */

/** The reading of this file: Part 1 as written. @type {Reading} */
export const PART1 = { fieldLines: true, toolSections: false, examplesByText: false, baseTitle: true, codeLabel: true, table: 'cells', rawDigits: true, metNothingAll: false };
/**
 * The other readings a sweep request must not depend on: every point of I.5.2 where a reader of the design could take
 * the clause otherwise, each taken the other way alone (two points can hide each other: a `Script:` line is a field
 * line inside a tool section), then all of them together. The title of an information file (`baseTitle`) and
 * `met_nothing` under `--exact` (`metNothingAll`) are among them although the consolidation addendum of 4 December
 * (item 2) settled both: a sweep request is then meaningful on the other side too.
 * @type {Reading[]}
 */
export const OTHER_READINGS = [
  ...(/** @type {const} */ (['fieldLines', 'toolSections', 'examplesByText', 'baseTitle', 'codeLabel', 'rawDigits', 'metNothingAll'])).map((k) => ({ ...PART1, [k]: !PART1[k] })),
  { ...PART1, table: 'lines' },
  { fieldLines: false, toolSections: true, examplesByText: true, baseTitle: false, codeLabel: false, table: 'lines', rawDigits: false, metNothingAll: true },
];

// ---------------------------------------------------------------------------------------------------------------
// The fold and the words (I.5.2 The fold, Words)

/** @typedef {{ sfold: (s: string) => string, cut: (s: string) => string[], cutRequest?: (s: string) => string[] }} Cutter */

/** The ranges of suite-interface/sfold.tsv. @param {string} root @returns {{ first: number, last: number, cls: string }[]} */
function sfoldRanges(root) {
  const rows = readFileSync(join(root, 'suite-interface', 'sfold.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  if (!rows[0].startsWith('first\tlast\tclass\tscript')) throw new Error('family r: suite-interface/sfold.tsv has not the columns first, last, class, script');
  return rows.slice(1).map((r) => {
    const [first, last, cls] = r.split('\t');
    return { first: parseInt(first, 16), last: parseInt(last, 16), cls };
  });
}

// A separator between an ASCII digit and exactly three ASCII digits that no ASCII letter, digit or `_` follows.
const GROUP = /(?<=\d)[ \u00A0\u202F\u2009'\u2019](?=\d{3}(?!\w))/g;

/**
 * The two cutters: `raw`, Part 1's (the words of a text as written and those of its copy with the digit groups joined
 * before the fold; a request from the joined copy alone), and `joinedOnly`, which joins the groups after the fold and
 * cuts the joined text alone.
 * @param {string} root @returns {{ joinedOnly: Cutter, raw: Cutter }}
 */
export function cutters(root) {
  const id = programSuite().identity;
  const ranges = sfoldRanges(root);
  const classIn = (/** @type {number} */ cp) => ranges.find((r) => r.first <= cp && cp <= r.last)?.cls ?? null;
  const isMark = (/** @type {number} */ cp) => id.classOf(cp) === 'M';
  const sfold = (/** @type {string} */ s) => {
    let out = '';
    let stripBase = false;
    for (const ch of id.nfd(id.fold(s))) {
      const cp = /** @type {number} */ (ch.codePointAt(0));
      if (!isMark(cp)) stripBase = classIn(cp) === 'strip';
      else if (stripBase) continue;
      out += ch;
    }
    return id.nfc(out);
  };
  const runs = (/** @type {string} */ f) => runWords(f, (cp) => ['L', 'M', 'N'].includes(id.classOf(cp)), (cp) => classIn(cp) === 'nospace');
  const joinedOnly = { sfold, cut: (/** @type {string} */ s) => runs(sfold(s).replace(GROUP, '')) };
  // The groups joined on the text before the fold, and the words of the text without the join kept, the joined ones
  // after them.
  const rawCut = (/** @type {string} */ s) => {
    const plain = runs(sfold(s));
    const joined = s.replace(/(?<=\d)[ \u00A0\u202F\u2009'\u2019](?=\d{3}(?!\w))/g, '');
    return joined === s ? plain : [...plain, ...runs(sfold(joined)).filter((w) => !plain.includes(w))];
  };
  return { joinedOnly, raw: { sfold, cut: rawCut, cutRequest: (s) => rawCut(s.replace(/(?<=\d)[ \u00A0\u202F\u2009'\u2019](?=\d{3}(?!\w))/g, '')) } };
}

/**
 * The words of a folded text: each run of word characters, cut in stretches; a stretch in a range `nospace` gives its
 * overlapping pairs of code points (one code point alone gives itself), any other stretch is one word.
 * @param {string} f @param {(cp: number) => boolean} isWord @param {(cp: number) => boolean} isNospace
 */
function runWords(f, isWord, isNospace) {
  /** @type {string[]} */
  const words = [];
  /** @type {number[]} */
  let stretch = [];
  let nospace = false;
  const flush = () => {
    if (stretch.length === 0) return;
    if (!nospace) words.push(String.fromCodePoint(...stretch));
    else if (stretch.length === 1) words.push(String.fromCodePoint(stretch[0]));
    else for (let i = 0; i + 1 < stretch.length; i++) words.push(String.fromCodePoint(stretch[i], stretch[i + 1]));
    stretch = [];
  };
  for (const ch of f) {
    const cp = /** @type {number} */ (ch.codePointAt(0));
    if (!isWord(cp)) {
      flush();
      continue;
    }
    const ns = isNospace(cp);
    if (stretch.length > 0 && ns !== nospace) flush();
    nospace = ns;
    stretch.push(cp);
  }
  flush();
  return words;
}

/**
 * The request words of the arguments (I.5.2 Request words): joined by one space and cut as a text, each once, in
 * the order given; an argument that ends in `*` makes its last word a prefix word.
 * @param {string[]} args @param {Cutter} cutter @returns {RequestWord[]}
 */
export function requestWords(args, cutter) {
  const cut = cutter.cutRequest ?? cutter.cut;
  const words = cut(args.join(' '));
  const prefixAt = new Set();
  args.forEach((a, i) => {
    if (a.endsWith('*') && cut(a).length > 0) prefixAt.add(cut(args.slice(0, i + 1).join(' ')).length - 1);
  });
  /** @type {RequestWord[]} */
  const out = [];
  words.forEach((word, i) => {
    const prefix = prefixAt.has(i);
    const label = prefix ? `${word}*` : word;
    if (!out.some((w) => w.label === label)) out.push({ word, prefix, label });
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The things searched and their fields (I.5.2 What is searched)

/** Byte order of two strings, which is the order of their code points. @param {string} a @param {string} b */
export const byBytes = (a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));

/** The lines of a file as 3.1 cuts them; a file that is not `.md` has none. @param {Map<string, Buffer>} files @param {string} path */
function fileLines(files, path) {
  if (!path.endsWith('.md')) return [];
  let t = files.get(path)?.toString('utf8') ?? '';
  if (t.startsWith('\uFEFF')) t = t.slice(1);
  if (t === '') return [];
  const lines = t.split(/\r\n|\r|\n/);
  if (/[\r\n]$/.test(t)) lines.pop();
  return lines;
}

/** @typedef {{ rel: (r: string) => any[][], files: Map<string, Buffer> }} Facts */

/** The facts of a folder by relation. @param {any[][]} lines @param {Map<string, Buffer>} files @returns {Facts} */
export function factsOf(lines, files) {
  /** @type {Map<string, any[][]>} */
  const by = new Map();
  for (const l of lines) by.set(l[0], [...(by.get(l[0]) ?? []), l]);
  return { rel: (r) => by.get(r) ?? [], files };
}

/**
 * The numbers of the field lines of a thing in its file: its `field` and `meta` lines, and the `ref` lines of a field
 * token in its file between its first and last line. A `Pin` line stands in the face of the holder.
 * @param {Facts} f @param {string} address @param {string} file @param {number} first @param {number} last
 */
function fieldLineNumbers(f, address, file, first, last) {
  const set = new Set();
  for (const l of f.rel('field')) if (l[1] === address && l[2] !== 'Pin') set.add(l[4]);
  for (const l of f.rel('meta')) if (l[1] === address) set.add(l[4]);
  for (const l of f.rel('ref')) if (l[1] === file && l[5] !== 'link' && l[5] !== 'example' && l[2] >= first && l[2] <= last) set.add(l[2]);
  return set;
}

/** Lines first to last of a file, each with its number. @param {string[]} lines @param {number} first @param {number} last */
function span(lines, first, last) {
  /** @type {{ n: number, text: string }[]} */
  const out = [];
  for (let n = Math.max(first, 1); n <= last && n <= lines.length; n++) out.push({ n, text: lines[n - 1] });
  return out;
}

/** The texts of the lines of a span whose numbers are not in a set. @param {{ n: number, text: string }[]} s @param {Set<number>} drop */
const keep = (s, drop) => s.filter((l) => !drop.has(l.n)).map((l) => l.text);

/** The value of a field line of a thing. @param {Facts} f @param {string} address @param {string} token */
const fieldValue = (f, address, token) => f.rel('field').find((l) => l[1] === address && l[2] === token)?.[3] ?? null;

/** The names of a thing, in the order of their lines. @param {Facts} f @param {string} address */
const namesOf = (f, address) => f.rel('field').filter((l) => l[1] === address && l[2] === 'Names').sort((a, b) => a[4] - b[4]).map((l) => String(l[3]));

/** @typedef {{ title: string[], when: string | null, text: string[] }} RawFields */

/** The raw fields of a part (its description; nothing for the root). @param {Facts} f @param {any[]} p @param {Reading} r @returns {RawFields} */
function partFields(f, p, r) {
  const [, address, , title, , first, last] = p;
  const titles = [title ?? '', ...namesOf(f, address)];
  if (address === '.') return { title: titles, when: null, text: [] };
  const file = `${address}/AGENTS.md`;
  const titleLine = f.rel('field').find((l) => l[1] === address && l[2] === 'title')?.[4] ?? first;
  const drop = r.fieldLines ? new Set() : fieldLineNumbers(f, address, file, first, last);
  return { title: titles, when: null, text: keep(span(fileLines(f.files, file), titleLine + 1, last), drop) };
}

/** The raw fields of a way of working. @param {Facts} f @param {any[]} o @param {Reading} r @returns {RawFields} */
function wayFields(f, o, r) {
  const [, address, , , file, first, last, description] = o;
  const lines = fileLines(f.files, file);
  const when = description === '' ? null : description;
  const drop = r.fieldLines ? new Set() : fieldLineNumbers(f, address, file, first, last);
  if (file.endsWith('SKILL.md') && first === 1) return skillFields(f, o, r, drop);
  return { title: [headingTitle(lines[first - 1]) ?? '', ...namesOf(f, address)], when, text: keep(span(lines, first + 1, last), drop) };
}

/**
 * The raw fields of a skill folder: its lines without the header, the title line, the field lines and, under Part 1,
 * the sections of its tools.
 * @param {Facts} f @param {any[]} o @param {Reading} r @param {Set<number>} drop @returns {RawFields}
 */
function skillFields(f, o, r, drop) {
  const [, address, , , file, , last, description] = o;
  const lines = fileLines(f.files, file);
  const close = lines[0] === '---' ? lines.indexOf('---', 1) + 1 : 0;
  for (let n = 1; n <= close; n++) drop.add(n);
  drop.add(f.rel('field').find((l) => l[1] === address && l[2] === 'title')?.[4] ?? 0);
  const tools = r.toolSections ? [] : f.rel('object').filter((t) => t[2] === 'tool' && t[1].startsWith(`${address}#tool-`));
  for (const t of tools) for (let n = t[5]; n <= t[6]; n++) drop.add(n);
  const title = fieldValue(f, address, 'title') ?? fieldValue(f, address, 'name') ?? '';
  return { title: [String(title), ...namesOf(f, address)], when: description === '' ? null : description, text: keep(span(lines, 1, last), drop) };
}

/** The text of a table: the cells of its rows, as the reading says. @param {Facts} f @param {any[]} o @param {Reading} r */
function tableText(f, o, r) {
  if (r.table === 'lines') return span(fileLines(f.files, o[4]), o[5] + 1, o[6]).map((l) => l.text);
  const rows = f.rel('row').filter((l) => l[1] === o[1] && (l[3] === 'row' || (l[3] === 'header' && r.table === 'cells')));
  return rows.sort((a, b) => a[2] - b[2]).flatMap((l) => l.slice(4).map(String));
}

/** The raw fields of an object that is no way of working. @param {Facts} f @param {any[]} o @param {Reading} r @returns {RawFields} */
function objectFields(f, o, r) {
  const [, address, kind, , file, first, last, description] = o;
  const lines = fileLines(f.files, file);
  if (kind === 'rule') return { title: [description], when: null, text: keep(span(lines, first + 1, last), r.fieldLines ? new Set() : fieldLineNumbers(f, address, file, first, last)) };
  if (kind === 'tool') return { title: [description], when: null, text: span(lines, first + 1, last).map((l) => l.text) };
  if (!address.includes('#')) return { title: [r.baseTitle ? address.slice(address.lastIndexOf('/') + 1) : address], when: null, text: lines };
  if (fieldValue(f, address, 'Table') !== null) return { title: [description], when: null, text: tableText(f, o, r) };
  return { title: [description], when: null, text: span(lines, first + 1, last).map((l) => l.text) };
}

/**
 * The example lines of each thing: route lines, by the targets they test, each target that a `tests` edge of the line
 * resolves to (a line with two targets belongs to both).
 * @param {Facts} f @param {Reading} r
 */
function examplesByTarget(f, r) {
  /** @type {Map<string, { line: string, text: string }[]>} */
  const by = new Map();
  for (const e of f.rel('example')) {
    if (e[2] !== 'route' || e[7] === 'none') continue;
    const targets = r.examplesByText ? [e[7]] : [...new Set(f.rel('edge').filter((l) => l[1] === e[1] && l[2] === 'tests').map((l) => l[3]))];
    for (const target of targets) by.set(target, [...(by.get(target) ?? []), { line: e[1], text: e[6] }]);
  }
  return by;
}

/**
 * The label of an object: that of kinds.tsv, or, under the reading `codeLabel`, the label of a whole file of a code
 * closure (the first tool whose `runs` or `beside` edge reaches it) or of a harness file of the register.
 * @param {Facts} f @param {any[]} o @param {Reading} r @param {string[]} harness
 */
function labelOf(f, o, r, harness) {
  if (o[2] === 'way') return 'way of working';
  if (o[2] !== 'information') return o[2];
  if (fieldValue(f, o[1], 'Table') !== null) return 'table';
  if (!r.codeLabel || o[1].includes('#')) return 'information';
  const tool = f.rel('edge').find((l) => (l[2] === 'runs' || l[2] === 'beside') && l[3] === o[1]);
  if (!tool) return harness.includes(o[1]) ? 'read by a harness, outside BASE' : 'information';
  const title = String(f.rel('object').find((t) => t[1] === tool[1])?.[7]);
  return `code of the tool ${title.replace(/^Tool:\s*/, '')}`;
}

/**
 * The things searched in a folder (every thing that is not out, a way of working followed only excepted), in
 * ascending order of address, each with the words of its fields.
 * @param {Facts} f @param {Cutter} cutter @param {Reading} r @param {string[]} harness the harness files
 * @returns {Thing[]}
 */
function thingsOf(f, cutter, r, harness) {
  const outAt = new Set(f.rel('out').map((l) => l[2]));
  const followed = new Set(f.rel('not-offered').map((l) => l[1]));
  const examples = examplesByTarget(f, r);
  const gaps = (/** @type {string} */ x) => f.rel('gap').filter((l) => l[1] === x);
  const stateOf = (/** @type {string} */ x) => {
    if (gaps(x).length === 0) return null;
    return gaps(x).some((g) => g[5] === 'withheld') ? 'withheld' : 'incomplete';
  };
  const make = (/** @type {Omit<Thing, 'fields'>} */ t, /** @type {RawFields} */ raw) => ({
    ...t,
    fields: { title: raw.title.flatMap(cutter.cut), when: raw.when === null ? [] : cutter.cut(raw.when), text: raw.text.flatMap(cutter.cut), examples: (examples.get(t.address) ?? []).map((e) => ({ line: e.line, words: cutter.cut(e.text) })) },
  });
  /** @type {Thing[]} */
  const things = [];
  for (const p of f.rel('part')) {
    if (outAt.has(p[1])) continue;
    things.push(make({ address: p[1], part: p[1], kind: 'none', label: 'part', title: p[3] ?? '', when: null, state: stateOf(p[1]), tokens: new Set() }, partFields(f, p, r)));
  }
  for (const o of f.rel('object')) {
    if (followed.has(o[1])) continue;
    const raw = o[2] === 'way' ? wayFields(f, o, r) : objectFields(f, o, r);
    const tokens = new Set(f.rel('field').filter((l) => l[1] === o[1]).map((l) => String(l[2])));
    things.push(make({ address: o[1], part: o[3], kind: o[2], label: labelOf(f, o, r, harness), title: raw.title[0], when: raw.when, state: stateOf(o[1]), tokens }, raw));
  }
  return things.sort((a, b) => byBytes(a.address, b.address));
}

// ---------------------------------------------------------------------------------------------------------------
// The answer (I.5.2 Filters, The answer of --exact, No word, The catalogue, The cut, The result)

/** @typedef {{ words: string[], exact: boolean, part: string | null, kind: string | null, meta: string[], limit: number | null }} Request */
/** @typedef {{ word: string, how: string, text_word: string, field: string, line: string | null }} Entry */

/**
 * How a request word meets a text word: `*`, `=` or null.
 * @param {RequestWord} rw @param {string} tw @returns {string | null}
 */
function how(rw, tw) {
  if (rw.prefix) return tw.startsWith(rw.word) ? '*' : null;
  return tw === rw.word ? '=' : null;
}

/** The first entry of a request word in a thing, in the order title, when, text, example; null if it meets none. */
/** @param {RequestWord} rw @param {Thing} t @returns {Entry | null} */
export function entryOf(rw, t) {
  for (const field of /** @type {const} */ (['title', 'when', 'text'])) {
    const tw = t.fields[field].find((w) => how(rw, w));
    if (tw !== undefined) return { word: rw.label, how: /** @type {string} */ (how(rw, tw)), text_word: tw, field, line: null };
  }
  for (const ex of t.fields.examples) {
    const tw = ex.words.find((w) => how(rw, w));
    if (tw !== undefined) return { word: rw.label, how: /** @type {string} */ (how(rw, tw)), text_word: tw, field: 'example', line: ex.line };
  }
  return null;
}

/** The rows of kinds.tsv that `find --kind` takes. @param {string} root */
export function kindRows(root) {
  const lines = readFileSync(join(root, 'suite-interface', 'kinds.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  const head = lines[0].split('\t');
  return lines.slice(1).map((l) => Object.fromEntries(l.split('\t').map((c, i) => [head[i], c]))).filter((row) => row.find === 'yes');
}

/**
 * The harness files: the column `file` of the rows in force of suite-interface/harness-files.tsv (Part 1, I.3.1).
 * @param {string} root @returns {string[]}
 */
export function harnessFiles(root) {
  const lines = readFileSync(join(root, 'suite-interface', 'harness-files.tsv'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  const head = lines[0].split('\t');
  const [file, gone] = [head.indexOf('file'), head.indexOf('withdrawn-in')];
  if (file < 0 || gone < 0) throw new Error('family r: suite-interface/harness-files.tsv has no column file or withdrawn-in');
  return lines.slice(1).map((l) => l.split('\t')).filter((c) => !c[gone]).map((c) => c[file]);
}

/** Whether a thing is of the kind a row of kinds.tsv names. @param {Record<string, string>} row @param {Thing} t */
function kindHolds(row, t) {
  if (row.kind === 'none' && row.selects === 'a part') return t.kind === 'none';
  if (t.kind !== row.kind) return false;
  if (row.selects === '-') return true;
  if (row.selects === 'a Table field') return t.tokens.has('Table');
  if (row.selects === 'a # in the address') return t.address.includes('#');
  if (row.selects === 'a Record field') return t.tokens.has('Record');
  throw new Error(`family r: the column selects of kinds.tsv holds ${row.selects}, which this file does not read`);
}

/** The things searched after the filters. @param {Model} m @param {Request} q */
function searchedOf(m, q) {
  const row = q.kind === null ? null : m.kinds.find((k) => k.value === q.kind);
  if (q.kind !== null && !row) throw new Error(`family r: --kind ${q.kind} is no value that find takes`);
  const pairs = q.meta.map((s) => [s.slice(0, s.indexOf('=')), s.slice(s.indexOf('=') + 1)]);
  const metas = m.f.rel('meta');
  return m.things.filter((t) =>
    (q.part === null || q.part === '.' || t.part === q.part || t.part.startsWith(`${q.part}/`)) &&
    (row === null || row === undefined || kindHolds(row, t)) &&
    pairs.every(([k, v]) => metas.some((l) => l[1] === t.address && l[2] === k && l[3] === v)));
}

/**
 * The catalogue: one entry per part that is not out, at or below the part asked; the parts of the shown rows and
 * those above them first, then the others, each group in ascending order of address.
 * @param {Model} m @param {string | null} part @param {string[]} rowParts
 */
export function catalogueOf(m, part, rowParts) {
  const parents = new Map(m.f.rel('part').map((p) => [p[1], p[2]]));
  const first = new Set();
  for (const p of rowParts) for (let cur = p; cur && !first.has(cur); cur = parents.get(cur)) first.add(cur);
  const parts = m.things.filter((t) => t.kind === 'none' && (part === null || part === '.' || t.address === part || t.address.startsWith(`${part}/`)));
  const ordered = [...parts.filter((p) => first.has(p.address)), ...parts.filter((p) => !first.has(p.address))];
  return ordered.map((p) => m.counts.get(p.address) ?? { address: p.address, title: p.title, rules: 0, ways_of_working: 0, information: 0, tables: 0, tools: 0, followed_only: 0 });
}

/** @typedef {{ address: string, title: string, rules: number, ways_of_working: number, information: number, tables: number, tools: number, followed_only: number }} CatalogueEntry */
/** The entries of the catalogue by part: counts of things by label, the ways followed only apart. @param {Facts} f @param {Thing[]} things @returns {Map<string, CatalogueEntry>} */
function countsOf(f, things) {
  /** @type {Map<string, CatalogueEntry>} */
  const counts = new Map();
  const at = (/** @type {string} */ part) => {
    if (!counts.has(part)) counts.set(part, { address: part, title: things.find((t) => t.address === part)?.title ?? '', rules: 0, ways_of_working: 0, information: 0, tables: 0, tools: 0, followed_only: 0 });
    return /** @type {CatalogueEntry} */ (counts.get(part));
  };
  /** @type {Record<string, 'rules' | 'ways_of_working' | 'information' | 'tables' | 'tools'>} */
  const column = { rule: 'rules', 'way of working': 'ways_of_working', information: 'information', table: 'tables', tool: 'tools' };
  for (const t of things) if (t.kind !== 'none') at(t.part)[column[t.label] ?? 'information']++;
  const followed = new Set(f.rel('not-offered').map((l) => l[1]));
  for (const o of f.rel('object')) if (followed.has(o[1])) at(o[3]).followed_only++;
  return counts;
}

/** @typedef {{ f: Facts, things: Thing[], kinds: Record<string, string>[], counts: Map<string, { address: string, title: string, rules: number, ways_of_working: number, information: number, tables: number, tools: number, followed_only: number }>, cutter: Cutter, reading: Reading }} Model */

/**
 * The model of a folder under a reading.
 * @param {Facts} f @param {Cutter} cutter @param {Reading} reading @param {Record<string, string>[]} kinds
 * @param {string[]} harness the harness files (harnessFiles) @returns {Model}
 */
export function modelOf(f, cutter, reading, kinds, harness) {
  const things = thingsOf(f, cutter, reading, harness);
  return { f, things, kinds, counts: countsOf(f, things), cutter, reading };
}

/**
 * The result of `find` that Part 1 fixes, for a request: every member under `--exact`; without it, the members that
 * do not depend on the finder.
 * @param {Model} m @param {Request} q
 */
export function answerOf(m, q) {
  const request = requestWords(q.words, m.cutter);
  const searched = searchedOf(m, q);
  const meets = request.map((rw) => searched.filter((t) => entryOf(rw, t) !== null));
  /** @type {{ t: Thing, matched: Entry[] }[]} */
  const rows = [];
  if (request.length === 0) for (const t of searched) rows.push({ t, matched: [] });
  else for (const t of searched) {
    const matched = request.map((rw) => entryOf(rw, t));
    if (matched.every((e) => e !== null)) rows.push({ t, matched: /** @type {Entry[]} */ (matched) });
  }
  const n = q.limit ?? 40;
  const shown = rows.slice(0, n);
  const catalogue = catalogueOf(m, q.part, shown.map((r) => r.t.part));
  const metNothing = m.reading.metNothingAll && rows.length === 0 ? request.map((rw) => rw.label) : request.filter((rw, i) => meets[i].length === 0).map((rw) => rw.label);
  return {
    request,
    searchedThings: searched,
    meets,
    result: {
      exact: q.exact,
      searched: searched.length,
      words: request.map((rw, i) => ({ word: rw.label, n: meets[i].length })),
      met_nothing: metNothing,
      rows: shown.map(({ t, matched }) => ({ address: t.address, label: t.label, title: t.title, when: t.when, state: t.state, matched })),
      shown: shown.length,
      total: rows.length,
      catalogue: catalogue.slice(0, n),
      catalogue_shown: Math.min(n, catalogue.length),
      catalogue_total: catalogue.length,
    },
  };
}

/** The words of a call of `find` for a request (after `find`). @param {Request} q */
export function callOf(q) {
  return [
    ...q.words,
    ...(q.exact ? ['--exact'] : []),
    ...(q.part !== null ? ['--part', q.part] : []),
    ...(q.kind !== null ? ['--kind', q.kind] : []),
    ...q.meta.flatMap((s) => ['--meta', s]),
    ...(q.limit !== null ? ['--limit', String(q.limit)] : []),
  ];
}

/**
 * The literal data the four laws need, for a request: for each request word, the things searched it meets literally,
 * each with the text words it meets in each field (`example <line>` for an example line).
 * @param {RequestWord[]} request @param {Thing[]} searched
 */
export function literalData(request, searched) {
  return request.map((rw) => {
    /** @type {Record<string, Record<string, string[]>>} */
    const at = {};
    for (const t of searched) {
      /** @type {Record<string, string[]>} */
      const fields = {};
      for (const field of /** @type {const} */ (['title', 'when', 'text'])) {
        const met = [...new Set(t.fields[field].filter((w) => how(rw, w)))];
        if (met.length) fields[field] = met;
      }
      for (const ex of t.fields.examples) {
        const met = [...new Set(ex.words.filter((w) => how(rw, w)))];
        if (met.length) fields[`example ${ex.line}`] = met;
      }
      if (Object.keys(fields).length) at[t.address] = fields;
    }
    return [rw.label, rw.prefix ? '*' : '=', at];
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The folders

/** @type {Map<string, { files: Record<string, string>, facts: string }> | null} */
let suiteCache = null;

/** A vector of the format's suite by its id: its files (base64) and its facts. @param {string} root @param {string} id */
export function suiteVector(root, id) {
  if (!suiteCache) {
    suiteCache = new Map();
    const text = gunzipSync(readFileSync(join(root, 'suite', 'vectors.jsonl.gz'))).toString('utf8');
    for (const line of text.split('\n')) {
      if (!line) continue;
      const v = JSON.parse(line);
      if (v.files && typeof v.facts === 'string') suiteCache.set(v.id, { files: v.files, facts: v.facts });
    }
  }
  const v = suiteCache.get(id);
  if (!v) throw new Error(`family r: suite:${id} is no vector of suite/vectors.jsonl.gz with files and facts`);
  return v;
}

/**
 * The files of a folder and its facts. A folder of the suite must give the suite's facts with the reader of the
 * program, so that the reader that computes the facts of the lodge is one that the suite holds.
 * @param {string} root @param {string | Record<string, any>} folder a folder of play.mjs, `suite:<id>` or `{files}`
 * @param {string} state the state its facts must hold
 * @returns {{ files: Map<string, Buffer>, facts: any[][] }}
 */
export function folderOf(root, folder, state) {
  const files = new Map();
  let suiteFacts = null;
  if (typeof folder === 'string') {
    const v = suiteVector(root, folder.slice('suite:'.length));
    for (const [p, b] of Object.entries(v.files)) files.set(p, Buffer.from(b, 'base64'));
    suiteFacts = v.facts;
  } else for (const [p, t] of Object.entries(folder.files)) files.set(p, Buffer.from(t, 'utf8'));
  const facts = readState(files).facts;
  if (suiteFacts !== null && facts !== suiteFacts) throw new Error(`family r: the reader of the program does not give the facts of ${folder}`);
  const lines = facts.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const st = lines.find((l) => l[0] === 'state');
  if (!st || st[1] !== state) throw new Error(`family r: the folder ${JSON.stringify(folder).slice(0, 80)} has the state ${JSON.stringify(st)}, not ${state}`);
  return { files, facts: lines };
}
