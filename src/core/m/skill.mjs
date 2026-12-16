// A skill file (3.7, the header of a skill file; F: 3.4, a skill file): its header, read by the scanner of 3.7, and
// its body. The body outside its tool sections is the text of its way of working; each section under a tool heading
// of level 2 is a tool. A skill file has no carried text.

import { wholeLineComments } from './comments.mjs';
import { scanHeader } from './header.mjs';
import { effectOf, UNKNOWN } from './effect.mjs';
import { takeBlock } from './fields.mjs';
import { checkBlock, checkItemLines, itemError, itemFieldShape, lineAt } from './item.mjs';
import { lastLineOf, readWayFields } from './items.mjs';
import { blankAt, lex } from './lex.mjs';
import { makeThing } from './model.mjs';
import { nameOf } from './paths.mjs';
import { textDigest } from './digest.mjs';
import { tableOf } from './table.mjs';
import { OUT_OF_PLACE, PLACES } from './words.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./item.mjs').ItemContext} ItemContext
 * @typedef {import('./comments.mjs').CommentContext & { harnessKeys: string[], remarks: Array<{ path: string, remark: string, key: string }> }} SkillContext
 * @typedef {SkillContext & { doubled: Map<string, Thing[]> }} SkillReading the context of a skill file's reading: stratum 3a reads
 *   the plain headings that share an address from `doubled`
 */

/**
 * The header of a skill file: its findings, and its values on the way of working.
 * @param {SkillContext} ctx @param {FileRec} file @param {Thing} way
 * @returns {number} the index of the first line of the body, or -1 when the header stops the reading (E250)
 */
function readHeader(ctx, file, way) {
  const header = scanHeader(/** @type {string[]} */ (file.lines), nameOf(file.dir), ctx.harnessKeys);
  for (const f of header.findings) {
    if (f.code.startsWith('E')) ctx.report.error(f.code, file.path, f.argument, '2', { kind: 'file', file });
    else ctx.report.notice(f.code, file.path, f.argument);
  }
  for (const r of header.remarks) ctx.remarks.push({ path: file.path, ...r });
  if (header.findings.some((f) => f.code === 'E250')) return -1;
  way.metas = header.metas;
  way.header = { name: header.name, description: header.description };
  return header.close + 1;
}

/**
 * The tool sections of a body: each heading of level 2 whose title is a form of `Tool: <name>`, to the next heading
 * of level 1 or 2.
 * @param {SkillContext} ctx @param {FileRec} file @param {number} start
 * @returns {Array<{ index: number, end: number }>}
 */
function toolSections(ctx, file, start) {
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = /** @type {Lexed} */ (file.lex);
  /** @type {Array<{ index: number, end: number }>} */
  const sections = [];
  for (let i = start; i < lines.length; i++) {
    const heading = lexed.headings[i];
    if (!heading || heading.level !== 2 || ctx.words.toolName(heading.title) === null) continue;
    let end = lines.length;
    for (let j = i + 1; j < lines.length; j++) if ((lexed.headings[j]?.level ?? 9) <= 2) { end = j; break; }
    sections.push({ index: i, end });
  }
  return sections;
}

/**
 * The table of examples of a tool: the first run of lines that starts with `|` after its block. Its header is the
 * input names and `gives` (E278); two rows with equal inputs are E282 at the later row.
 * @param {SkillContext} ctx @param {Thing} tool @param {number} from @param {string[]} inputs
 */
function readToolTable(ctx, tool, from, inputs) {
  const lines = /** @type {string[]} */ (tool.file.lines);
  const lexed = /** @type {Lexed} */ (tool.file.lex);
  for (let i = from; i < tool.end; i++) {
    if (!lexed.live[i] || lexed.headings[i] || !/^[ \t]*\|/.test(lines[i])) continue;
    const run = [];
    for (let j = i; j < tool.end && lexed.live[j] && !lexed.headings[j] && !blankAt(lines, lexed, j); j++) run.push({ line: j + 1, text: lines[j] });
    const table = tableOf(run);
    const expected = [...inputs, 'gives'];
    if (!table || table.header.cells.length !== expected.length || table.header.cells.some((cell, c) => cell !== expected[c])) {
      itemError(ctx, 'E278', tool, tool.index);
      return;
    }
    tool.table = table;
    const seen = new Set();
    for (const row of table.rows) {
      const given = row.cells.slice(0, -1).join(',');
      if (seen.has(given)) itemError(ctx, 'E282', tool, row.line - 1);
      seen.add(given);
    }
    return;
  }
}

/**
 * A tool section, read with its checks.
 * @param {SkillContext} ctx @param {Thing} way @param {{ index: number, end: number }} section
 * @returns {Thing}
 */
function readTool(ctx, way, section) {
  const file = way.file;
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = /** @type {Lexed} */ (file.lex);
  const heading = /** @type {import('./lex.mjs').Heading} */ (lexed.headings[section.index]);
  // The address is `#tool-` and the slug of the name, whatever form of `Tool:` the heading uses (3.4, step 5).
  const slug = `tool-${ctx.identity.slug(/** @type {string} */ (ctx.words.toolName(heading.title)))}`;
  const tool = makeThing({
    kind: 'tool', address: `${way.address}#${slug}`, addressed: !heading.invisible, file, index: section.index,
    end: section.end, title: heading.title, slug, owner: way, part: way.part, description: heading.title,
  });
  tool.last = lastLineOf(lines, section.index, section.end);
  tool.digest = textDigest(file, tool.first, tool.last);
  const block = takeBlock(lines, lexed, section.index + 1, PLACES.tool, ctx.words);
  tool.fields = block.fields;
  const inputs = checkBlock(ctx, tool, block.fields);
  const present = (/** @type {string} */ token) => block.fields.some((f) => f.token === token);
  if (present('Script') === present('Connector')) itemError(ctx, 'E279', tool, section.index);
  const effect = block.fields.find((f) => f.token === 'Effect' && !f.repeated);
  tool.effect = effect ? effectOf(effect.value, ctx.effects) : UNKNOWN;
  if (!effect) ctx.report.notice('N407', tool.address);
  itemFieldShape(ctx, tool, block.next);
  readToolTable(ctx, tool, block.next, inputs);
  return tool;
}

/**
 * The lines of a body and which item each belongs to: a tool section to its tool, every other line to the way.
 * @param {SkillContext} ctx @param {Thing} way @param {number} start @param {Set<number>} wayBlock
 * @param {number} title the line of the title, or -1
 */
function checkBody(ctx, way, start, wayBlock, title) {
  const toolKeys = ctx.words.keysOf(OUT_OF_PLACE.tool);
  const wayKeys = ctx.words.keysOf(OUT_OF_PLACE.instruction);
  let from = start;
  for (const tool of way.tools) {
    checkItemLines(ctx, way, { from, to: tool.index, block: wayBlock, keys: () => wayKeys, title });
    checkItemLines(ctx, tool, { from: tool.index, to: tool.end, block: new Set(tool.fields.map((f) => f.index)), keys: () => toolKeys });
    from = tool.end;
  }
  checkItemLines(ctx, way, { from, to: /** @type {string[]} */ (way.file.lines).length, block: wayBlock, keys: () => wayKeys, title });
}

/**
 * The anchors of a skill folder: a tool heading names its tool, every other heading the way of working. A heading
 * with an empty slug is E239 on the item it stands in; a later heading with a slug already met is E260 on its item
 * when either of the two is a tool heading, since two tools or a tool and a passage would share an address. Plain
 * headings that share a slug are read as those of an information file (3.2, Two headings with one address): none has
 * an address, and stratum 3a gives each N414 (`doubled heading`), or E260 where a reference names the address. A
 * heading that is no tool heading and whose words before a colon are a form of `Tool` or `Run` is E256.
 * @param {SkillReading} ctx @param {Thing} way @param {number} start
 */
function anchorsOf(ctx, way, start) {
  const lexed = /** @type {Lexed} */ (way.file.lex);
  const toolAt = new Map(way.tools.map((t) => [t.index, t]));
  const near = new Set([...ctx.words.keysOf(['Tool']), 'run']);
  /** @type {Map<string, number[]>} the lines of the plain headings of each slug */
  const plain = new Map();
  lexed.headings.forEach((heading, i) => {
    if (!heading || i < start) return;
    const owner = way.tools.find((t) => t.index <= i && i < t.end) ?? way;
    const colon = heading.title.indexOf(':');
    if (!toolAt.has(i) && colon > 0 && near.has(ctx.identity.key(heading.title.slice(0, colon)))) itemError(ctx, 'E256', owner, i);
    // A heading with an empty slug is E239 on the item it stands in: the body outside the tool sections is the
    // text of the way of working (3.2, Units).
    if (heading.slug === '') itemError(ctx, 'E239', owner, i);
    const slug = toolAt.get(i)?.slug ?? heading.slug;
    if (slug !== '' && !heading.invisible) anchorOf(ctx, way, { i, slug, tool: toolAt.get(i) ?? null, owner }, plain);
  });
  for (const [slug, at] of plain) if (at.length > 1) doubledPassages(ctx, way, slug, at);
}

/**
 * The anchor of one heading of a skill file with a slug: a plain heading whose slug a plain heading took joins it in
 * `plain`; a slug already taken where a tool heading is one of the two is E260 on the item of the later heading.
 * @param {SkillReading} ctx @param {Thing} way
 * @param {{ i: number, slug: string, tool: Thing | null, owner: Thing }} at the heading's line, its slug, its tool and its item
 * @param {Map<string, number[]>} plain the lines of the plain headings of each slug
 */
function anchorOf(ctx, way, { i, slug, tool, owner }, plain) {
  const earlier = way.anchors.get(slug);
  if (!tool && plain.has(slug)) {
    plain.set(slug, [...(plain.get(slug) ?? []), i]);
    return;
  }
  if (earlier) { itemError(ctx, 'E260', owner, i); return; }
  way.anchors.set(slug, tool ?? way);
  if (!tool) plain.set(slug, [i]);
}

/**
 * Plain headings of a skill file that share a slug: the slug leaves the anchors of the way of working, and each heading
 * becomes a passage of the shared address, to the next heading of its level or above, for stratum 3a to read.
 * @param {SkillReading} ctx @param {Thing} way @param {string} slug @param {number[]} at the lines of the headings
 */
function doubledPassages(ctx, way, slug, at) {
  const lines = /** @type {string[]} */ (way.file.lines);
  const lexed = /** @type {Lexed} */ (way.file.lex);
  way.anchors.delete(slug);
  const address = `${way.address}#${slug}`;
  ctx.doubled.set(address, at.map((index) => {
    const level = /** @type {import('./lex.mjs').Heading} */ (lexed.headings[index]).level;
    let end = index + 1;
    while (end < lines.length && (lexed.headings[end]?.level ?? 7) > level) end++;
    const passage = makeThing({ kind: 'passage', address, file: way.file, index, end, title: /** @type {import('./lex.mjs').Heading} */ (lexed.headings[index]).title, slug, owner: way });
    passage.last = lastLineOf(lines, index, end);
    return passage;
  }));
}

/**
 * A skill file, read with its checks, as its way of working and its tools; null when its header stops the reading.
 * @param {FileRec} file
 * @param {SkillReading} ctx
 * @returns {Thing | null}
 */
export function readSkill(file, ctx) {
  const lines = /** @type {string[]} */ (file.lines);
  const way = makeThing({ kind: 'way', address: file.dir, file, index: 0, end: lines.length, title: '', slug: '' });
  way.last = lastLineOf(lines, -1, lines.length);
  const start = readHeader(ctx, file, way);
  if (start < 0) return null;
  file.lex = lex(lines, start, { instruction: true, identity: ctx.identity });
  way.digest = textDigest(file, 1, way.last);
  if (file.lex.unclosed) ctx.report.error(file.lex.unclosed.code, lineAt(file, file.lex.unclosed.index), '', '2', { kind: 'file', file });
  let first = start;
  while (first < lines.length && file.lex.live[first] && blankAt(lines, file.lex, first)) first++;
  const titled = file.lex.headings[first]?.level === 1;
  if (titled) {
    way.title = /** @type {import('./lex.mjs').Heading} */ (file.lex.headings[first]).title;
    way.titleLine = first + 1;
  }
  const block = takeBlock(lines, file.lex, titled ? first + 1 : start, PLACES.way, ctx.words);
  way.fields = block.fields;
  checkBlock(ctx, way, block.fields);
  readWayFields(ctx, way, block.fields);
  if (!way.hasUseWhen) way.description = way.header?.description?.value ?? '';
  itemFieldShape(ctx, way, block.next);
  way.tools = toolSections(ctx, file, start).map((section) => readTool(ctx, way, section));
  checkBody(ctx, way, start, new Set(block.fields.map((f) => f.index)), titled ? first : -1);
  anchorsOf(ctx, way, start);
  wholeLineComments(file, ctx);
  return way;
}
