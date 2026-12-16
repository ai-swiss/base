// An item of a face (3.7, a face, steps 6 and 7): a rule under `## Rules`, a way of working written as a heading under
// `## Ways of working`. Its lines run from its heading to the next heading of level 2 or 3; a heading of level 4 or
// deeper inside it is a line of its text, and a heading of level 1 inside it is an error of the item (E213).

import { checkBlock, checkItemLines, itemError, itemFieldShape, lineAt, someLineCounts } from './item.mjs';
import { takeBlock } from './fields.mjs';
import { makeThing } from './model.mjs';
import { joinPath } from './paths.mjs';
import { textDigest } from './digest.mjs';
import { OUT_OF_PLACE, PLACES } from './words.mjs';

/**
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').Field} Field
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./item.mjs').ItemContext} ItemContext
 */

/**
 * The index of the last line that is not blank among the lines of a thing, counted from 1.
 * @param {string[]} lines @param {number} index the heading @param {number} end
 */
export function lastLineOf(lines, index, end) {
  let last = end;
  while (last > index + 1 && /^[ \t]*$/.test(lines[last - 1])) last--;
  return last;
}

/**
 * The reading of the `Use when:`, `Follows:` and `Names:` lines of a way of working, in either form.
 * @param {ItemContext} ctx @param {Thing} way @param {Field[]} fields
 */
export function readWayFields(ctx, way, fields) {
  const when = fields.find((f) => f.token === 'Use when' && !f.repeated);
  way.hasUseWhen = when !== undefined;
  if (when) {
    const mark = ctx.words.mark(when.value);
    way.followedOnly = mark !== null;
    way.description = mark ? mark.description : when.value;
    if (!mark && ctx.words.nearMark(when.value)) ctx.report.notice('N412', lineAt(way.file, when.index), 'near mark');
  }
  way.names = fields.filter((f) => f.token === 'Names').map((f) => f.value);
}

/**
 * The address of an item that has one: `<part>#<slug>` for a rule, the part's folder and the slug for a way of working.
 * @param {Part} part @param {'rule' | 'way'} kind @param {string} slug
 * @returns {string}
 */
function itemAddress(part, kind, slug) {
  return kind === 'rule' ? `${part.address}#${slug}` : joinPath(part.dir, slug);
}

/**
 * E213 on each heading of level 1 inside an item: Markdown shows it as a title of the file, which the person may not
 * have meant, and reading it as one would close the section and lose the items after it (3.4, a face, point 5).
 * @param {ItemContext} ctx @param {Thing} item @param {Lexed} lexed
 */
function levelOneHeadings(ctx, item, lexed) {
  for (let i = item.index + 1; i < item.end; i++) if (lexed.headings[i]?.level === 1) itemError(ctx, 'E213', item, i);
}

/**
 * An item of a face, read with its checks.
 * @param {ItemContext} ctx
 * @param {Part} part
 * @param {'rule' | 'way'} kind
 * @param {number} index the line of its heading
 * @param {number} end the line after its last
 * @returns {Thing}
 */
export function readItem(ctx, part, kind, index, end) {
  const file = part.face;
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = /** @type {Lexed} */ (file.lex);
  const heading = /** @type {import('./lex.mjs').Heading} */ (lexed.headings[index]);
  const addressed = heading.slug !== '' && !heading.invisible;
  const address = addressed ? itemAddress(part, kind, heading.slug) : `${file.path}:${lines[index]}`;
  const item = makeThing({ kind, address, addressed, file, index, end, title: heading.title, slug: heading.slug, part });
  item.last = lastLineOf(lines, index, end);
  item.digest = textDigest(file, item.first, item.last);
  if (heading.slug === '') itemError(ctx, 'E239', item, index);
  const block = takeBlock(lines, lexed, index + 1, kind === 'rule' ? PLACES.rule : PLACES.way, ctx.words);
  item.fields = block.fields;
  checkBlock(ctx, item, block.fields);
  const blockLines = new Set(block.fields.map((f) => f.index));
  if (!someLineCounts(lines, lexed, index + 1, end, blockLines)) itemError(ctx, 'E240', item, index);
  itemFieldShape(ctx, item, block.next);
  const keys = ctx.words.keysOf(OUT_OF_PLACE.instruction);
  checkItemLines(ctx, item, { from: index, to: end, block: blockLines, keys: () => keys });
  levelOneHeadings(ctx, item, lexed);
  if (kind === 'rule') item.description = heading.title;
  else readWayFields(ctx, item, block.fields);
  return item;
}
