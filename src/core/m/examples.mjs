// An examples file (F: 3.4, an examples file): an optional title, then one example of finding per line,
// `- <request> => <targets>`. Each line is its own item (3.1.1); a line that is no example is E281 on that line.

import { wholeLineComments } from './comments.mjs';
import { checkItemLines, itemError, lineAt } from './item.mjs';
import { blankAt, lex } from './lex.mjs';
import { makeThing } from './model.mjs';
import { trimBoth, trimStart } from './trim.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./item.mjs').ItemContext} ItemContext
 * @typedef {{ text: string, from: number, to: number }} ExampleTarget
 * @typedef {Thing & { request: string, targets: ExampleTarget[] }} Example
 */

/**
 * A line of an examples file cut at its last ` => `, or null when it is no example.
 * @param {string} line
 * @param {(s: string) => string} slugOf
 * @returns {{ request: string, slug: string, targets: ExampleTarget[] } | null}
 */
function exampleOf(line, slugOf) {
  const cut = line.lastIndexOf(' => ');
  if (!line.startsWith('- ') || cut < 3) return null;
  const request = trimBoth(line.slice(2, cut), ' \t');
  const slug = slugOf(request);
  if (slug === '') return null;
  const rest = line.slice(cut + 4);
  if (rest.trim() === 'none') return { request, slug, targets: [] };
  /** @type {ExampleTarget[]} */
  const targets = [];
  let at = cut + 4;
  for (const piece of rest.split(',')) {
    const lead = piece.length - trimStart(piece, ' \t').length;
    const text = trimBoth(piece, ' \t');
    if (text === '' || text === 'none') return null;
    targets.push({ text, from: at + lead, to: at + lead + text.length });
    at += piece.length + 1;
  }
  return { request, slug, targets };
}

/**
 * The thing of one line of an examples file: an example where the line has the form, else the line itself.
 * @param {FileRec} file @param {string} line @param {number} i @param {ReturnType<typeof exampleOf>} found
 * @returns {Example}
 */
function exampleThing(file, line, i, found) {
  if (!found) {
    const thing = makeThing({ kind: 'example', address: `${file.path}:${line}`, addressed: false, file, index: i, end: i + 1, title: '', slug: '' });
    return /** @type {Example} */ ({ ...thing, request: '', targets: [] });
  }
  const thing = makeThing({
    kind: 'example', address: `${file.path}#${found.slug}`, addressed: true, file, index: i, end: i + 1, title: found.request, slug: found.slug,
  });
  return /** @type {Example} */ ({ ...thing, request: found.request, targets: found.targets });
}

/**
 * The two tests the lexical pass makes on every heading, made in an examples file too, beside the E281 the line may
 * raise: an empty slug is E239, and a slug an earlier heading of the file has is E260.
 * @param {ItemContext} ctx @param {Example} line the line as its own item @param {import('./lex.mjs').Heading} heading
 * @param {Set<string>} seen the slugs of the earlier headings
 */
function headingTests(ctx, line, heading, seen) {
  if (heading.slug === '') itemError(ctx, 'E239', line, line.index);
  else if (seen.has(heading.slug)) itemError(ctx, 'E260', line, line.index);
  seen.add(heading.slug);
}

/**
 * An examples file, read as its examples, each with its checks. E280 for an examples file outside a part's folder
 * is raised by the caller, which knows the parts.
 * @param {FileRec} file
 * @param {import('./comments.mjs').CommentContext} ctx
 * @returns {Example[]}
 */
export function readExamples(file, ctx) {
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = lex(lines, 0, { instruction: true, identity: ctx.identity });
  file.lex = lexed;
  if (lexed.unclosed) ctx.report.error(lexed.unclosed.code, lineAt(file, lexed.unclosed.index), '', '2', { kind: 'file', file });
  /** @type {Example[]} */
  const examples = [];
  const slugs = new Set();
  /** @type {Set<string>} */
  const headingSlugs = new Set();
  let titled = false;
  lines.forEach((line, i) => {
    // A heading with no title is E206 and a blank line for every other test (F2): the line is its own item.
    if (lexed.live[i] && lexed.untitled[i]) itemError(ctx, 'E206', exampleThing(file, line, i, null), i);
    if (lexed.live[i] && blankAt(lines, lexed, i)) return;
    const heading = lexed.headings[i];
    if (heading) headingTests(ctx, exampleThing(file, line, i, null), heading, headingSlugs);
    if (heading && heading.level === 1 && !titled && examples.length === 0) { titled = true; return; }
    const found = lexed.live[i] && !heading ? exampleOf(line, ctx.identity.slug) : null;
    const example = exampleThing(file, line, i, found);
    checkItemLines(ctx, example, { from: i, to: i + 1, block: new Set(), keys: () => new Set() });
    if (!found) { itemError(ctx, 'E281', example, i); return; }
    if (slugs.has(found.slug)) { itemError(ctx, 'E282', example, i); return; }
    slugs.add(found.slug);
    examples.push(example);
  });
  wholeLineComments(file, ctx);
  return examples;
}
