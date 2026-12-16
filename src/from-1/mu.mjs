// The converter μ: one function that rewrites a state of draft 1
// only where a form has gone, in three steps.
//   move     each item of a `## Know-how` section of a face goes, lines unchanged, to the end of the section
//            `## Ways of working` of the same face (the heading is renamed when the face has none), and takes the mark
//            as the first line of its field block;
//   mark     in a skill file the header line `base-kind: know-how` under `metadata:` goes (and `metadata:` when
//            nothing is left under it), and the field block starts with `Use when: (followed only)`;
//   follows  one `Follows: <t>` line per target of a `follows` edge of the facts of draft 1, after the last line of
//            the source's field block, sorted by the bytes of the target addresses, a self-link left out. A state
//            whose facts of draft 1 hold no edge line takes its edges from the N419 notices the new reader raises after
//            the first two steps.
// μ touches no `Record:` line, writes no `Effect:` line, keeps `Views:` and every page file, and changes no address.
// It returns the line map of every file it changed: the new index of each old line, and the lines it wrote.

import { blankAt, lex } from '../core/m/lex.mjs';
import { takeBlock } from '../core/m/fields.mjs';
import { PLACES } from '../core/m/words.mjs';
import { cmpBytes } from '../core/order.mjs';
import { Doc } from './doc.mjs';

const MARK = '(followed only)';
const KNOW_HOW = 'Know-how';
const WAYS = 'Ways of working';
const UNDER_METADATA = /^ {2}([a-z][a-z0-9-]*): (.*)$/s;

/**
 * @typedef {import('../core/m/index.mjs').Suite} Suite
 * @typedef {import('./doc.mjs').Line} Line
 * @typedef {import('./doc.mjs').LineMap} LineMap
 * @typedef {{ moved: number, renamed: number, marked: number, follows: number }} Counts
 * @typedef {{ source: string, target: string }} Edge
 * @typedef {{ file: string, line: Line | null }} Source where a source's field block stands: its heading line, or
 *   null for a skill file
 */

/** @param {string} path */
const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);
/** @param {string} path */
const dirOf = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/**
 * The lexical pass over a document, from a line.
 * @param {Doc} doc @param {Suite} suite @param {number} [start]
 */
const lexOf = (doc, suite, start = 0) => lex(doc.texts(), start, { instruction: true, identity: suite.identity });

/**
 * The sections of a face: each heading of level 2, to the next heading of level 1 or 2.
 * @param {import('../core/m/lex.mjs').Lexed} lexed @param {number} n
 * @returns {Array<{ at: number, end: number, title: string }>}
 */
function sectionsOf(lexed, n) {
  /** @type {number[]} */
  const marks = [];
  for (let i = 0; i < n; i++) if ((lexed.headings[i]?.level ?? 3) <= 2) marks.push(i);
  return marks.filter((i) => lexed.headings[i]?.level === 2).map((at) => ({
    at, end: marks.find((j) => j > at) ?? n, title: /** @type {import('../core/m/lex.mjs').Heading} */ (lexed.headings[at]).title,
  }));
}

/**
 * The heading lines of the items of a section (headings of level 3).
 * @param {import('../core/m/lex.mjs').Lexed} lexed @param {{ at: number, end: number }} section
 * @returns {number[]}
 */
function itemsOf(lexed, section) {
  const out = [];
  for (let i = section.at + 1; i < section.end; i++) if (lexed.headings[i]?.level === 3) out.push(i);
  return out;
}

/**
 * Writes the mark as the first line of a field block, the value of an existing `Use when:` line kept after it.
 * @param {Doc} doc @param {Suite} suite @param {{ fields: import('../core/m/model.mjs').Field[], first: number }} block
 * @param {number} emptyAt where the line goes when the block is empty
 * @returns {boolean} whether the mark was written
 */
function writeMark(doc, suite, block, emptyAt) {
  const use = block.fields.find((f) => f.token === 'Use when');
  if (use && suite.words.mark(use.value)) return false;
  if (!use) {
    doc.insert(block.fields.length > 0 ? block.first : emptyAt, [`Use when: ${MARK}`]);
    return true;
  }
  const [line] = doc.remove(use.index, 1);
  line.text = `Use when: ${MARK} ${use.value}`;
  doc.put(block.first, [line]);
  return true;
}

/**
 * The field block under a heading line, and where a first line of it goes.
 * @param {Doc} doc @param {Suite} suite @param {number} at the heading's index
 */
function blockUnder(doc, suite, at) {
  const block = takeBlock(doc.texts(), lexOf(doc, suite), at + 1, PLACES.way, suite.words);
  return { block, emptyAt: at + 1 };
}

/**
 * The field block of a skill file (3.4, a skill file, step 4), or null when the file has no header to stand under.
 * @param {Doc} doc @param {Suite} suite
 */
function skillBlock(doc, suite) {
  const texts = doc.texts();
  if (texts[0] !== '---') return null;
  const close = texts.indexOf('---', 1);
  if (close < 0) return null;
  const lexed = lexOf(doc, suite, close + 1);
  let first = close + 1;
  while (first < texts.length && lexed.live[first] && blankAt(texts, lexed, first)) first++;
  const titled = lexed.headings[first]?.level === 1;
  const block = takeBlock(texts, lexed, titled ? first + 1 : close + 1, PLACES.way, suite.words);
  return { block, emptyAt: titled ? first + 1 : first };
}

/**
 * A skill file with field lines written first in its field block, where the reader of 2.0 reads that block: under the
 * title when only blank lines stand between the header and it, at the first line of the body that is not blank
 * otherwise (a comment before the title makes it no title). The converter from line 1 writes the mark and the `Names:`
 * lines of a skill file by this one rule, so no line it writes stands where no field is read.
 * @param {Buffer} bytes @param {string[]} lines @param {Suite} suite
 * @returns {Buffer}
 */
export function withFieldLines(bytes, lines, suite) {
  const doc = Doc.of(bytes);
  const at = doc && lines.length > 0 ? skillBlock(doc, suite) : null;
  if (!doc || !at) return bytes;
  doc.insert(at.block.fields.length > 0 ? at.block.first : at.emptyAt, lines);
  return doc.bytes();
}

/**
 * Step `move` on one face.
 * @param {Doc} doc @param {Suite} suite @param {Counts} counts
 */
function move(doc, suite, counts) {
  const lexed = lexOf(doc, suite);
  const sections = sectionsOf(lexed, doc.lines.length);
  const knowHow = sections.filter((s) => s.title === KNOW_HOW);
  if (knowHow.length === 0) return;
  const heads = knowHow.flatMap((s) => itemsOf(lexed, s).map((i) => doc.lines[i]));
  let ways = sections.find((s) => s.title === WAYS);
  const moving = ways ? knowHow : knowHow.slice(1);
  if (!ways) {
    ways = knowHow[0];
    doc.rewrite(ways.at, `## ${WAYS}`);
    counts.renamed += 1;
  }
  const last = doc.lines[ways.end - 1];
  const blocks = moving.map((s) => doc.lines.slice(s.at, s.end));
  for (const lines of blocks) doc.remove(doc.lines.indexOf(lines[0]), lines.length);
  doc.put(doc.lines.indexOf(last) + 1, blocks.flatMap((lines) => lines.slice(1)));
  for (const head of heads) {
    const { block, emptyAt } = blockUnder(doc, suite, doc.lines.indexOf(head));
    if (writeMark(doc, suite, block, emptyAt)) counts.moved += 1;
  }
}

/**
 * The value a header of draft 1 gave a plain or double-quoted scalar, or null where draft 1 refused it.
 * @param {string} v
 * @returns {string | null}
 */
function draft1Value(v) {
  if (v.startsWith('"')) {
    const m = /^"((?:[^"\\]|\\"|\\\\)*)"$/s.exec(v);
    return m ? m[1].replace(/\\(["\\])/g, '$1') : null;
  }
  if (v === '' || ' \t"\'[]{}>|*&!%@#,-?`'.includes(v[0])) return null;
  return v.includes(': ') || v.includes(' #') || /[: \t]$/.test(v) ? null : v;
}

/**
 * The header lines of a skill file that say `base-kind: know-how` under `metadata:`, read as draft 1 read them, and the
 * `metadata:` lines that hold nothing else.
 * @param {string[]} texts @param {number} close
 * @returns {number[]} indexes to remove
 */
function knowHowLines(texts, close) {
  /** @type {number[]} */
  const gone = [];
  let meta = -1;
  let kept = 0;
  const closeMeta = () => { if (meta >= 0 && kept === 0 && gone.length > 0 && gone[gone.length - 1] > meta) gone.push(meta); };
  for (let i = 1; i < close; i++) {
    const under = UNDER_METADATA.exec(texts[i]);
    if (texts[i] === 'metadata:') {
      closeMeta();
      meta = i;
      kept = 0;
    } else if (under && meta >= 0) {
      if (under[1] === 'base-kind' && draft1Value(under[2]) === 'know-how') gone.push(i);
      else kept += 1;
    } else {
      closeMeta();
      meta = -1;
    }
  }
  closeMeta();
  return gone.sort((a, b) => b - a);
}

/**
 * Step `mark` on one skill file.
 * @param {Doc} doc @param {Suite} suite @param {Counts} counts
 */
function mark(doc, suite, counts) {
  const texts = doc.texts();
  if (texts[0] !== '---') return;
  const close = texts.indexOf('---', 1);
  if (close < 0) return;
  const gone = knowHowLines(texts, close);
  if (gone.length === 0) return;
  for (const i of gone) doc.remove(i, 1);
  const at = skillBlock(doc, suite);
  if (at && writeMark(doc, suite, at.block, at.emptyAt)) counts.marked += 1;
}

/**
 * A reference from a folder to an address of a way of working (3.5, the resolver walks it from the folder).
 * @param {string} from @param {string} to
 * @returns {string}
 */
export function relative(from, to) {
  const a = from === '' ? [] : from.split('/');
  const b = to.split('/');
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common++;
  return [...Array(a.length - common).fill('..'), ...b.slice(common)].join('/');
}

/**
 * Step `follows` for one source: its lines after the last line of its field block.
 * @param {Doc} doc @param {Suite} suite @param {Line | null} heading null for a skill file
 * @param {string} folder the folder the source's references are read from
 * @param {string[]} targets
 * @returns {number} the lines written
 */
function writeFollows(doc, suite, heading, folder, targets) {
  const at = heading ? blockUnder(doc, suite, doc.lines.indexOf(heading)) : skillBlock(doc, suite);
  if (!at) return 0;
  const have = new Set(at.block.fields.filter((f) => f.token === 'Follows').map((f) => f.value));
  const lines = [...new Set(targets)].sort(cmpBytes).map((t) => `Follows: ${relative(folder, t)}`).filter((l) => !have.has(l.slice(9)));
  const last = at.block.fields[at.block.fields.length - 1];
  doc.insert(last ? last.index + 1 : at.emptyAt, lines);
  return lines.length;
}

/**
 * The `follows` edges of the facts of draft 1, self-links left out; null when the facts hold no `edge` line at all.
 * @param {string[][]} facts
 * @returns {Edge[] | null}
 */
function draft1Edges(facts) {
  const edges = facts.filter((f) => f[0] === 'edge');
  if (edges.length === 0) return null;
  return edges.filter((f) => f[2] === 'follows' && f[1] !== f[3]).map((f) => ({ source: f[1], target: f[3] }));
}

/**
 * The object lines of a facts text, by address: file and first line.
 * @param {string[][]} facts
 * @returns {Map<string, { file: string, first: number, last: number, kind: string }>}
 */
function objectsOf(facts) {
  const out = new Map();
  for (const f of facts) if (f[0] === 'object') out.set(f[1], { kind: f[2], file: f[4], first: Number(f[5]), last: Number(f[6]) });
  return out;
}

/**
 * The edges that the N419 notices of the new reader's facts give: the way of working that holds the link, and the
 * followed-only text it names.
 * @param {string[][]} facts
 * @returns {Edge[]}
 */
function n419Edges(facts) {
  const ways = [...objectsOf(facts)].filter(([, o]) => o.kind === 'way');
  /** @type {Edge[]} */
  const edges = [];
  for (const f of facts) {
    if (f[0] !== 'finding' || f[1] !== 'N419') continue;
    const cut = f[2].lastIndexOf(':');
    const file = f[2].slice(0, cut);
    const line = Number(f[2].slice(cut + 1));
    const holders = ways.filter(([, o]) => o.file === file && o.first <= line && line <= o.last).sort((x, y) => y[1].first - x[1].first);
    if (holders.length > 0 && holders[0][0] !== f[3]) edges.push({ source: holders[0][0], target: f[3] });
  }
  return edges;
}

/**
 * Where a source's field block stands in the converted text, from an object line read in that text's coordinates
 * (`old` false) or in the coordinates of the text of draft 1 (`old` true).
 * @param {Map<string, Doc>} docs @param {{ file: string, first: number }} object @param {boolean} old
 * @returns {{ doc: Doc, heading: Line | null, folder: string } | null}
 */
function locate(docs, object, old) {
  const doc = docs.get(object.file);
  if (!doc) return null;
  if (nameOf(object.file) === 'SKILL.md') return { doc, heading: null, folder: dirOf(object.file) };
  const at = old ? doc.indexOfOld(object.first - 1) : object.first - 1;
  return at < 0 ? null : { doc, heading: doc.lines[at], folder: dirOf(object.file) };
}

/**
 * Step `follows` on a state.
 * @param {Map<string, Doc>} docs @param {Suite} suite @param {Edge[]} edges
 * @param {{ objects: Map<string, { file: string, first: number }>, old: boolean }} where
 * @returns {{ written: number, unplaced: Edge[] }}
 */
function follows(docs, suite, edges, where) {
  /** @type {Map<string, string[]>} */
  const bySource = new Map();
  for (const e of edges) bySource.set(e.source, [...(bySource.get(e.source) ?? []), e.target]);
  const located = [...bySource].map(([source, targets]) => {
    const object = where.objects.get(source);
    return { source, targets, at: object ? locate(docs, object, where.old) : null };
  });
  let written = 0;
  const unplaced = [];
  for (const { source, targets, at } of located) {
    if (at) written += writeFollows(at.doc, suite, at.heading, at.folder, targets);
    else unplaced.push(...targets.map((target) => ({ source, target })));
  }
  return { written, unplaced };
}

/**
 * The files of a state with the documents written back.
 * @param {Map<string, Buffer>} files @param {Map<string, Doc>} docs
 * @returns {Map<string, Buffer>}
 */
function filesOf(files, docs) {
  const out = new Map(files);
  for (const [path, doc] of docs) if (doc.changed) out.set(path, doc.bytes());
  return out;
}

/**
 * The documents of the faces and skill files of a state that are UTF-8: the only files μ rewrites.
 * @param {Map<string, Buffer>} files
 * @returns {Map<string, Doc>}
 */
function docsOf(files) {
  const docs = new Map();
  for (const [path, bytes] of files) {
    const doc = ['AGENTS.md', 'SKILL.md'].includes(nameOf(path)) ? Doc.of(bytes) : null;
    if (doc) docs.set(path, doc);
  }
  return docs;
}

/**
 * μ on one state.
 * @param {Map<string, Buffer>} files
 * @param {string[][]} draft1 the facts draft 1 reads from the state, each line parsed
 * @param {{ suite: Suite, read: (files: Map<string, Buffer>) => string[][], route?: 'n419' }} ctx `read` gives the new
 *   reader's facts; `route` takes the edges from the N419 notices even where the facts of draft 1 hold edges
 * @returns {{ files: Map<string, Buffer>, maps: Map<string, LineMap>, counts: Counts, route: 'edges' | 'n419',
 *   unplaced: Edge[], edges: Edge[] }}
 */
export function mu(files, draft1, ctx) {
  const docs = docsOf(files);
  const counts = { moved: 0, renamed: 0, marked: 0, follows: 0 };
  for (const [path, doc] of docs) {
    if (nameOf(path) === 'AGENTS.md') move(doc, ctx.suite, counts);
    else mark(doc, ctx.suite, counts);
  }
  const fromDraft1 = ctx.route === 'n419' ? null : draft1Edges(draft1);
  const route = fromDraft1 === null ? 'n419' : 'edges';
  const facts = route === 'n419' ? ctx.read(filesOf(files, docs)) : draft1;
  const edges = fromDraft1 ?? n419Edges(facts);
  const { written, unplaced } = follows(docs, ctx.suite, edges, { objects: objectsOf(facts), old: route === 'edges' });
  counts.follows = written;
  /** @type {Map<string, LineMap>} */
  const maps = new Map();
  for (const [path, doc] of docs) if (doc.changed) maps.set(path, doc.map());
  return { files: filesOf(files, docs), maps, counts, route, unplaced, edges };
}

/**
 * What μ would still find in a state: a section `## Know-how` in a face, or a header line `base-kind: know-how`
 * under `metadata:` in a skill file. μ is a fixed point on its own output, so a converted state has none.
 * @param {Map<string, Buffer>} files @param {Suite} suite
 * @returns {string[]} the paths that still hold a form μ rewrites
 */
export function formsLeft(files, suite) {
  const left = [];
  for (const [path, bytes] of files) {
    const doc = Doc.of(bytes);
    if (!doc) continue;
    if (nameOf(path) === 'AGENTS.md' && sectionsOf(lexOf(doc, suite), doc.lines.length).some((s) => s.title === KNOW_HOW)) left.push(path);
    const texts = doc.texts();
    const close = texts[0] === '---' ? texts.indexOf('---', 1) : -1;
    if (nameOf(path) === 'SKILL.md' && close > 0 && knowHowLines(texts, close).length > 0) left.push(path);
  }
  return left;
}
