// A face (3.7, After, a face; 3.1.2): any `AGENTS.md` whose first live line is one title of level 1. What BASE knows
// is computed (the head field block, the items of `## Rules` and `## Ways of working` in any language); everything
// else is carried by position. A face that is out at stratum 1 is read for its head alone, since its `Mounts:` and
// `Adopts:` lines and its declaration still count.

import { carriedNotices, runsOf } from './carried.mjs';
import { baseValue, checkValues } from './fields.mjs';
import { readHead } from './head.mjs';
import { fieldFault, lineAt, tokenInHeading } from './item.mjs';
import { readItem } from './items.mjs';
import { makeThing } from './model.mjs';
import { partAddress } from './paths.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./item.mjs').ItemContext} ItemContext
 * @typedef {ItemContext & { free: Array<[string, number, number, string]> }} FaceContext
 */

// The tags are assembled so that REUSE does not read this line as the licence of this file (as scripts/licences.mjs does).
const SPDX = ['SPDX', ''].join('-');
const SPDX_TAG = new RegExp(`^[ \\t]*(?:${SPDX}License-Identifier:|${SPDX}FileCopyrightText:|${SPDX}FileContributor:|Copyright |©)`);

/**
 * A part with nothing read: what a face that gives no head leaves.
 * @param {FileRec} file
 * @returns {Part}
 */
function emptyPart(file) {
  return {
    address: partAddress(file.dir), dir: file.dir, face: file, title: null, titleIndex: -1, headEnd: 0, headLast: 0,
    fields: [], heads: [], base: '', declared: false, views: null, rules: [], ways: [], sections: [], anchors: new Map(),
    parent: null, digest: '',
  };
}

/**
 * The checks of the head block: E221, the grammar of each value (E222 and E234 at the root's `BASE:` line put the
 * folder out as `root`), N415 for a view name that is not known, E232 for a root face with no `BASE:` line. Below
 * the root a version other than 2.0 is outside the grammar of the value, E222 on its line.
 * @param {FaceContext} ctx @param {Part} part @param {boolean} full whether the head lines are tested as items
 */
function checkHead(ctx, part, full) {
  const file = part.face;
  const isRoot = file.dir === '';
  const base = part.fields.find((f) => f.token === 'BASE');
  if (isRoot && !base) ctx.report.error('E232', 'AGENTS.md', '', '2', { kind: 'root' });
  if (base) {
    const read = baseValue(base.value, ctx.words);
    if (read.unknownView) ctx.report.notice('N415', lineAt(file, base.index), 'unknown view');
    if (isRoot && read.code) ctx.report.error(read.code, lineAt(file, base.index), '', '2', { kind: 'root' });
  }
  if (!full) return;
  const headOf = new Map(part.heads.map((thing) => [thing.index, thing]));
  for (const { field, code } of checkValues(part.fields, ctx.words, ctx.effects).codes) {
    if (isRoot && field === base) continue;
    fieldFault(ctx, /** @type {Thing} */ (headOf.get(field.index)), field, code === 'E234' ? 'E222' : code);
  }
}

/**
 * The head of a face read into its part: title, head block, head items, declaration and view.
 * @param {FileRec} file @param {Part} part @param {import('./head.mjs').Head} head @param {FaceContext} ctx
 */
function fillHead(file, part, head, ctx) {
  const lines = /** @type {string[]} */ (file.lines);
  const title = /** @type {import('./lex.mjs').Heading} */ (head.lexed.headings[head.titleIndex]);
  part.title = title.title;
  part.titleIndex = head.titleIndex;
  part.headEnd = head.headEnd;
  part.fields = head.fields;
  part.declared = head.declared;
  part.heads = head.fields.map((field) => makeThing({
    kind: 'head', address: `${file.path}:${lines[field.index]}`, addressed: false, file, index: field.index,
    end: field.index + 1, title: '', slug: '', fields: [field], part,
  }));
  const base = head.fields.find((f) => f.token === 'BASE');
  part.base = base ? base.value : '';
  const read = base ? baseValue(base.value, ctx.words) : null;
  part.views = read?.views ? { ...read.views, line: /** @type {import('./model.mjs').Field} */ (base).index + 1 } : null;
  let last = head.headEnd;
  while (last > head.titleIndex + 1 && /^[ \t]*$/.test(lines[last - 1])) last--;
  part.headLast = last;
  if (title.slug !== '' && !title.invisible) part.anchors.set(title.slug, part);
}

/**
 * The blocks of a face after its head: each heading of level 1 or 2 opens one, to the next such heading.
 * @param {Lexed} lexed @param {number} from @param {number} n
 * @returns {Array<[number, number]>}
 */
function blocksOf(lexed, from, n) {
  /** @type {number[]} */
  const starts = [];
  for (let i = from; i < n; i++) {
    const level = lexed.headings[i]?.level;
    if (level === 1 || level === 2) starts.push(i);
  }
  return starts.map((s, k) => [s, k + 1 < starts.length ? starts[k + 1] : n]);
}

/**
 * The known sections and their items; every other line after the head is carried, and is returned. A heading of
 * level 1 inside a known section does not close it (3.4, a face, point 5): the items of the section hold it.
 * @param {FileRec} file @param {Part} part @param {FaceContext} ctx
 * @returns {number[]} the carried lines outside the description
 */
function readSections(file, part, ctx) {
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = /** @type {Lexed} */ (file.lex);
  /** @type {number[]} */
  const carried = [];
  const seen = new Set();
  const blocks = blocksOf(lexed, part.headEnd, lines.length);
  for (let b = 0; b < blocks.length; b++) {
    const [start] = blocks[b];
    let stop = blocks[b][1];
    const heading = /** @type {import('./lex.mjs').Heading} */ (lexed.headings[start]);
    const kind = heading.level === 2 ? ctx.words.section(heading.title) : null;
    if (kind === null || seen.has(kind)) {
      for (let i = start; i < stop; i++) carried.push(i);
      continue;
    }
    while (b + 1 < blocks.length && lexed.headings[blocks[b + 1][0]]?.level === 1) stop = blocks[++b][1];
    seen.add(kind);
    readSection(part, ctx, { lexed, kind, span: [start, stop] }, carried);
  }
  return carried;
}

/**
 * One known section: its items, and the lines before its first item, which are carried.
 * @param {Part} part @param {FaceContext} ctx
 * @param {{ lexed: Lexed, kind: string, span: [number, number] }} section the lexed face, the section's kind and lines
 * @param {number[]} carried
 */
function readSection(part, ctx, { lexed, kind, span: [start, stop] }, carried) {
  part.sections.push({ slug: kind === 'Rules' ? 'rules' : 'ways-of-working', line: start + 1 });
  /** @type {number[]} */
  const items = [];
  for (let i = start + 1; i < stop; i++) if (lexed.headings[i]?.level === 3) items.push(i);
  const firstItem = items.length > 0 ? items[0] : stop;
  for (let i = start + 1; i < firstItem; i++) carried.push(i);
  items.forEach((index, k) => {
    const item = readItem(ctx, part, kind === 'Rules' ? 'rule' : 'way', index, k + 1 < items.length ? items[k + 1] : stop);
    (item.kind === 'rule' ? part.rules : part.ways).push(item);
  });
}

/**
 * The anchors of a part and the headings that share a slug: a later heading of an item is E260 on its item; a later
 * heading of carried text is N414 (`doubled heading`). A heading inside an item is a line of its text and has no
 * address, so it neither shares nor takes a slug (3.4, Heading: E260 is for two headings that open items).
 * @param {FileRec} file @param {Part} part @param {FaceContext} ctx
 */
function anchorsOf(file, part, ctx) {
  const lexed = /** @type {Lexed} */ (file.lex);
  const itemAt = new Map([...part.rules, ...part.ways].map((item) => [item.index, item]));
  const owner = (/** @type {number} */ i) => [...part.rules, ...part.ways].find((item) => item.index <= i && i < item.end) ?? null;
  const seen = new Set(part.anchors.keys());
  lexed.headings.forEach((heading, i) => {
    if (!heading || i === part.titleIndex || heading.slug === '' || heading.invisible) return;
    const item = owner(i);
    if (item && !itemAt.has(i)) return;
    if (seen.has(heading.slug)) {
      if (item) ctx.report.error('E260', lineAt(file, i), '', '2', { kind: 'item', thing: item });
      else ctx.report.notice('N414', lineAt(file, i), 'doubled heading');
      return;
    }
    seen.add(heading.slug);
    if (itemAt.has(i)) part.anchors.set(heading.slug, /** @type {Thing} */ (itemAt.get(i)));
    else if (!item) part.anchors.set(heading.slug, part);
  });
}

/**
 * The whole-line comments of a face: N410 and a `free` line of kind `comment` each, but none for the comments of an
 * SPDX header, a run of comments before the title made only of tag lines.
 * @param {FileRec} file @param {Part} part @param {FaceContext} ctx
 */
function commentsOf(file, part, ctx) {
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = /** @type {Lexed} */ (file.lex);
  const before = lexed.comments.filter((c) => c.whole && c.last < part.titleIndex);
  const tagged = (/** @type {import('./lex.mjs').Comment} */ c) => {
    const inner = lines.slice(c.first, c.last + 1).join('\n').replace(/^[ \t]*<!--/, '').replace(/-->[ \t]*$/, '');
    const body = inner.split('\n').filter((l) => !/^[ \t]*$/.test(l));
    return body.length > 0 && body.every((l) => SPDX_TAG.test(l));
  };
  const spdx = before.length > 0 && before.every(tagged);
  for (const c of lexed.comments) {
    if (!c.whole) continue;
    ctx.free.push([file.path, c.first + 1, c.last + 1, 'comment']);
    if (!(spdx && before.includes(c))) ctx.report.notice('N410', lineAt(file, c.first));
  }
}

/**
 * The findings of the lexical pass of a face that stopped at E230 (3.4, a face, step 2: they stay). The file is out
 * already, so each is a finding that puts no unit out: the marks of each live line, and the tests of each heading
 * (E224, E239, E260 against the headings above it). A comment or an HTML line raises nothing here: E203 and E212 are
 * findings of the lines of an item, and the face holds none.
 * @param {FileRec} file @param {Lexed} lexed @param {FaceContext} ctx
 */
function lexicalFindings(file, lexed, ctx) {
  const seen = new Set();
  lexed.headings.forEach((heading, i) => {
    for (const code of lexed.marks.get(i) ?? []) if (code !== 'E203' && code !== 'E212') ctx.report.notice(code, lineAt(file, i));
    if (!heading) return;
    if (tokenInHeading(heading.title, ctx.words)) ctx.report.notice('E224', lineAt(file, i));
    if (heading.slug === '') ctx.report.notice('E239', lineAt(file, i));
    else if (seen.has(heading.slug)) ctx.report.notice('E260', lineAt(file, i));
    seen.add(heading.slug);
  });
}

/**
 * A face read whole, or for its head alone when stratum 1 put it out.
 * @param {FileRec} file
 * @param {FaceContext} ctx
 * @returns {Part}
 */
export function readFace(file, ctx) {
  const part = emptyPart(file);
  if (!file.lines) return part;
  const head = readHead(file.lines, file.dir === '', ctx);
  file.lex = head.lexed;
  const full = ctx.report.fileOut(file, '1') === null;
  if (full && head.lexed.unclosed) ctx.report.error(head.lexed.unclosed.code, lineAt(file, head.lexed.unclosed.index), '', '2', { kind: 'file', file });
  if (head.titleIndex < 0) {
    if (full) {
      ctx.report.error('E230', file.path, head.e230, '2', { kind: 'file', file });
      lexicalFindings(file, head.lexed, ctx);
    }
    return part;
  }
  fillHead(file, part, head, ctx);
  checkHead(ctx, part, full);
  if (!full) return part;
  const title = /** @type {import('./lex.mjs').Heading} */ (head.lexed.headings[head.titleIndex]);
  if (title.invisible) {
    const unknown = Array.from(title.title).find((ch) => {
      const cp = /** @type {number} */ (ch.codePointAt(0));
      return ctx.identity.classOf(cp) === 'U' && !ctx.identity.ignorable(cp);
    });
    if (unknown) ctx.report.error('E115', lineAt(file, head.titleIndex), `U+${(/** @type {number} */ (unknown.codePointAt(0))).toString(16).toUpperCase().padStart(4, '0')}`, '2', { kind: 'file', file });
  }
  const tests = { formC: false, invisible: false };
  const description = Array.from({ length: Math.max(0, head.headEnd - head.blockNext) }, (_, k) => head.blockNext + k);
  carriedNotices(ctx, file, description, tests);
  const carried = readSections(file, part, ctx);
  carriedNotices(ctx, file, carried, tests);
  for (const [first, last] of runsOf(file.lines, head.lexed, carried)) {
    ctx.free.push([file.path, first + 1, last + 1, 'text']);
    ctx.report.notice('N411', lineAt(file, first));
  }
  anchorsOf(file, part, ctx);
  commentsOf(file, part, ctx);
  return part;
}
