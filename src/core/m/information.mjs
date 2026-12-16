// An information file (3.1.2; F: 3.4, an information file): carried text, but for its tables (a passage with a
// `Table:` line) and its records (a passage with a `Record:` line), which are items. Two plain headings with one
// address have no address while no reference names it (N414); stratum 3a puts them out when one does (E260).

import { codePoint, lineChars } from './chars.mjs';
import { carriedNotices } from './carried.mjs';
import { takeBlock } from './fields.mjs';
import { scanInformationHeader } from './header.mjs';
import { checkBlock, checkItemLines, itemError, lineAt } from './item.mjs';
import { lastLineOf } from './items.mjs';
import { blankAt, lex } from './lex.mjs';
import { makeThing } from './model.mjs';
import { textDigest } from './digest.mjs';
import { checkTable, tableOf } from './table.mjs';
import { OUT_OF_PLACE, PLACES } from './words.mjs';

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./item.mjs').ItemContext} ItemContext
 */

/**
 * The checks of a table passage (E270 to E277), each at the heading of its passage.
 * @param {ItemContext} ctx @param {Thing} passage @param {number} from the line after the block
 */
function readTablePassage(ctx, passage, from) {
  const lines = /** @type {string[]} */ (passage.file.lines);
  const lexed = /** @type {Lexed} */ (passage.file.lex);
  let first = from;
  while (first < passage.end && lexed.live[first] && blankAt(lines, lexed, first)) first++;
  const run = [];
  for (let j = first; j < passage.end && lexed.live[j] && !lexed.headings[j] && !blankAt(lines, lexed, j); j++) run.push({ line: j + 1, text: lines[j] });
  const table = run.length > 0 ? tableOf(run) : null;
  const value = (/** @type {string} */ token) => passage.fields.find((f) => f.token === token && !f.repeated)?.value ?? null;
  const checked = checkTable(table, { table: value('Table'), ranges: value('Ranges'), decides: value('Decides') });
  for (const f of checked.findings) itemError(ctx, f.code, passage, passage.index, f.argument);
  if (table && checked.keys) passage.table = { ...table, keys: checked.keys };
}

/**
 * E109, E111 and E115 on the lines of a table or a record: once per item, at the first such line (3.1.3, clauses 1
 * and 2).
 * @param {ItemContext} ctx @param {Thing} passage
 */
function charactersOf(ctx, passage) {
  const lines = /** @type {string[]} */ (passage.file.lines);
  /** @type {Set<string>} */
  const raised = new Set();
  for (let i = passage.index; i < passage.end; i++) {
    const chars = lineChars(lines[i], ctx.identity);
    if (!chars.nfc && !raised.has('E109')) { raised.add('E109'); itemError(ctx, 'E109', passage, i); }
    if (chars.invisible !== null && !raised.has('E111')) { raised.add('E111'); itemError(ctx, 'E111', passage, i, codePoint(chars.invisible)); }
    if (chars.unknown !== null && !raised.has('E115')) { raised.add('E115'); itemError(ctx, 'E115', passage, i, codePoint(chars.unknown)); }
  }
}

/**
 * The passages of an information file, one per heading with an address, each to the next heading of the same or a
 * higher level.
 * @param {FileRec} file @param {Thing} info @param {number} start
 * @returns {Thing[]}
 */
function passagesOf(file, info, start) {
  const lines = /** @type {string[]} */ (file.lines);
  const lexed = /** @type {Lexed} */ (file.lex);
  /** @type {Thing[]} */
  const passages = [];
  for (let i = start; i < lines.length; i++) {
    const heading = lexed.headings[i];
    if (!heading || heading.slug === '' || heading.invisible) continue;
    let end = lines.length;
    for (let j = i + 1; j < lines.length; j++) if ((lexed.headings[j]?.level ?? 9) <= heading.level) { end = j; break; }
    const passage = makeThing({
      kind: 'passage', address: `${file.path}#${heading.slug}`, file, index: i, end, title: heading.title,
      slug: heading.slug, owner: info, part: info.part, description: heading.title,
    });
    passage.last = lastLineOf(lines, i, end);
    passage.digest = textDigest(file, passage.first, passage.last);
    passages.push(passage);
  }
  return passages;
}

/**
 * The field block of a passage, kept on it.
 * @param {ItemContext} ctx @param {Thing} passage
 * @returns {ReturnType<typeof takeBlock>}
 */
function blockOf(ctx, passage) {
  const block = takeBlock(/** @type {string[]} */ (passage.file.lines), /** @type {Lexed} */ (passage.file.lex), passage.index + 1, PLACES.passage, ctx.words);
  passage.fields = block.fields;
  return block;
}

/**
 * The kind of a passage from its field block, with E272 for the forms that cannot stand together. A line that the
 * field block of any passage took, a passage nested in this one included, is no token out of place here (E220).
 * @param {ItemContext} ctx @param {Thing} passage @param {ReturnType<typeof takeBlock>} block
 * @param {Set<number>} taken the lines of every field block of the file
 */
function kindOf(ctx, passage, block, taken) {
  const has = (/** @type {string} */ token) => block.fields.some((f) => f.token === token);
  if (has('Table')) passage.kind = 'table';
  else if (has('Record')) passage.kind = 'record';
  // `Ranges:` or `Decides:` with no `Table:` is E272 whatever the kind; the passage, read with its block, goes out.
  const refused = ((has('Ranges') || has('Decides')) && !has('Table')) || (has('Record') && has('Table'));
  // The field block of every passage is read: its values are tested by their grammar (format 3.4, an information
  // file, step 2), a plain passage's too.
  checkBlock(ctx, passage, block.fields);
  if (passage.kind === 'passage' && !refused) return;
  if (refused) itemError(ctx, 'E272', passage, passage.index);
  if (passage.kind === 'passage') return;
  if (passage.kind === 'table') readTablePassage(ctx, passage, block.next);
  const keys = ctx.words.keysOf(OUT_OF_PLACE.information);
  checkItemLines(ctx, passage, { from: passage.index + 1, to: passage.end, block: taken, keys: () => keys, note: true });
  charactersOf(ctx, passage);
}

/**
 * Plain headings that share an address: none has an address, and stratum 3a reads whether a reference names it
 * (E260) or not (N414 `doubled heading` on each). A table or a record that shares its address with a later heading keeps it,
 * and the later heading is E260.
 * @param {ItemContext} ctx @param {Thing} info @param {Thing[]} passages
 * @returns {Map<string, Thing[]>} the plain passages that share an address, by address
 */
function doubled(ctx, info, passages) {
  /** @type {Map<string, Thing[]>} */
  const byAddress = new Map();
  for (const p of passages) byAddress.set(p.address, [...(byAddress.get(p.address) ?? []), p]);
  /** @type {Map<string, Thing[]>} */
  const shared = new Map();
  for (const [address, group] of byAddress) {
    if (group.length === 1) { info.anchors.set(group[0].slug, group[0]); continue; }
    if (group.some((p) => p.kind !== 'passage')) {
      info.anchors.set(group[0].slug, group[0]);
      for (const later of group.slice(1)) itemError(ctx, 'E260', later, later.index);
      continue;
    }
    shared.set(address, group);
  }
  return shared;
}

/**
 * The carried lines of an information file: every line from `start` outside a table or a record and outside the
 * field block of a passage, which is read.
 * @param {number} count the number of lines @param {Thing[]} passages @param {number} start
 * @returns {number[]}
 */
function carriedLines(count, passages, start) {
  const inItem = new Uint8Array(count);
  for (const p of passages) {
    if (p.kind !== 'passage') inItem.fill(1, p.index, p.end);
    for (const f of p.fields) inItem[f.index] = 1;
  }
  const carried = [];
  for (let i = start; i < count; i++) if (!inItem[i]) carried.push(i);
  return carried;
}

/**
 * An information file read as its thing, its passages and its carried text.
 * @param {FileRec} file
 * @param {ItemContext & { doubled: Map<string, Thing[]> }} ctx
 * @param {boolean} readable whether stratum 1 left the file in: an out file is not read
 * @returns {Thing}
 */
export function readInformation(file, ctx, readable) {
  const lines = file.lines ?? [];
  const info = makeThing({ kind: 'information', address: file.path, file, index: -1, end: lines.length, title: '', slug: '' });
  info.first = lines.length > 0 ? 1 : 0;
  info.last = lines.length;
  info.digest = `sha256:${file.digest ?? ''}`;
  if (!file.lines || !readable) return info;
  const header = scanInformationHeader(file.lines);
  for (const f of header.findings) ctx.report.error(f.code, file.path, f.argument, '2', { kind: 'file', file });
  if (header.findings.length > 0) return info;
  for (const n of header.notices) ctx.report.notice(n.code, `${file.path}:${n.line}`, n.argument);
  info.metas = header.metas;
  const start = header.close + 1;
  file.lex = lex(file.lines, start, { instruction: false, identity: ctx.identity });
  if (file.lex.unclosed) ctx.report.error(file.lex.unclosed.code, lineAt(file, file.lex.unclosed.index), '', '2', { kind: 'file', file });
  const passages = passagesOf(file, info, start);
  const blocks = passages.map((p) => blockOf(ctx, p));
  const taken = new Set(blocks.flatMap((b) => b.fields.map((f) => f.index)));
  passages.forEach((p, i) => kindOf(ctx, p, blocks[i], taken));
  info.passages = passages;
  for (const [address, group] of doubled(ctx, info, passages)) ctx.doubled.set(address, group);
  carriedNotices(ctx, file, carriedLines(file.lines.length, passages, start), { formC: true, invisible: true });
  return info;
}
