// The references as written in each file, with their source (whose reference it is), their holder (the item whose
// lines hold it) and what a refusal of it puts out (3.1.3, clause 4). Collected once, read by stratum 3a (does a
// reference name a doubled heading) and by stratum 3b (the resolver); after it, the links that name a plain folder.

import { lineAt } from './item.mjs';
import { resolve } from './resolve.mjs';

/**
 * @typedef {import('./model.mjs').Ref} Ref
 * @typedef {import('./model.mjs').Thing} Thing
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Field} Field
 * @typedef {import('./lex.mjs').Lexed} Lexed
 * @typedef {import('./resolve.mjs').Index} Index
 */

/**
 * @param {Omit<Ref, 'target' | 'cause' | 'address' | 'label'>} given
 * @returns {Ref}
 */
const makeRef = (given) => ({ target: null, cause: null, address: '', label: '', ...given });

/**
 * The links of the lines `from` to `to` of a file.
 * @param {FileRec} file @param {number} from @param {number} to
 * @param {(i: number) => { source: Thing | Part, holder: Thing | null, refusal: Thing | 'carried' | 'none' } | null} who
 * @returns {Ref[]}
 */
function linksOf(file, from, to, who) {
  const lexed = /** @type {Lexed} */ (file.lex);
  /** @type {Ref[]} */
  const refs = [];
  for (let i = from; i < to; i++) {
    const tokens = lexed.tokens.get(i);
    if (!tokens) continue;
    const owner = who(i);
    if (!owner) continue;
    for (const t of tokens) {
      if (t.type !== 'link') continue;
      refs.push(makeRef({
        file, index: i, from: /** @type {number} */ (t.from), to: /** @type {number} */ (t.to), text: /** @type {string} */ (t.text),
        use: 'link', isLink: true, carried: owner.refusal === 'carried', ...owner,
      }));
    }
  }
  return refs;
}

/**
 * The reference of a field line whose value is one reference (`Adopts:`, `Applies to:`, `Replaces:`, `Follows:`),
 * or whose value starts with one (`Record:`).
 * @param {FileRec} file @param {Field} field @param {Thing | Part} source @param {Thing} holder
 * @returns {Ref}
 */
function fieldRef(file, field, source, holder) {
  const text = field.token === 'Record' ? field.value.slice(0, field.value.indexOf(' ')) : field.value;
  return makeRef({
    file, index: field.index, from: field.at, to: field.at + text.length, text, use: field.token, isLink: false,
    source, holder, refusal: holder, carried: false,
  });
}

/**
 * The references of a face: its head lines, the links of its head and free text (from the part), and those of its
 * items. A face read for its head alone gives none: its head lines are out with it.
 * @param {Part} part
 * @returns {Ref[]}
 */
export function refsOfFace(part) {
  const file = part.face;
  if (!file.lex || part.titleIndex < 0) return [];
  const items = [...part.rules, ...part.ways];
  const heads = new Map(part.heads.map((h) => [h.index, h]));
  /** @type {Ref[]} */
  const refs = [];
  for (const h of part.heads) {
    const field = h.fields[0];
    if (field.token === 'Adopts') refs.push(fieldRef(file, field, part, h));
  }
  for (const item of items) {
    for (const field of item.fields) {
      if (['Applies to', 'Replaces', 'Follows'].includes(field.token)) refs.push(fieldRef(file, field, item, item));
    }
  }
  refs.push(...linksOf(file, part.titleIndex + 1, /** @type {string[]} */ (file.lines).length, (i) => {
    if (heads.has(i)) return null;
    const item = items.find((t) => t.index <= i && i < t.end);
    if (!item) return { source: part, holder: null, refusal: 'carried' };
    return { source: item, holder: item, refusal: item.kind === 'rule' ? 'none' : item };
  }));
  return refs;
}

/**
 * The references of a skill file: the links of its body are its way of working's, a refusal puts out the item that
 * holds the line; each `Script:` line is handled by the tool's own test (E341), not by the resolver.
 * @param {Thing} way
 * @returns {Ref[]}
 */
export function refsOfSkill(way) {
  const file = way.file;
  if (!file.lex) return [];
  /** @type {Ref[]} */
  const refs = [];
  for (const field of way.fields) if (field.token === 'Follows') refs.push(fieldRef(file, field, way, way));
  refs.push(...linksOf(file, 0, /** @type {string[]} */ (file.lines).length, (i) => {
    const holder = way.tools.find((t) => t.index <= i && i < t.end) ?? way;
    return { source: way, holder, refusal: holder };
  }));
  return refs;
}

/**
 * The references of an information file: links in carried text are the file's (or its passage's), a `Record:`
 * value and the links of a table or a record are the item's.
 * @param {Thing} info
 * @returns {Ref[]}
 */
export function refsOfInformation(info) {
  const file = info.file;
  if (!file.lex) return [];
  /** @type {Ref[]} */
  const refs = [];
  for (const p of info.passages) {
    for (const field of p.fields) if (field.token === 'Record' && p.kind === 'record') refs.push(fieldRef(file, field, p, p));
  }
  refs.push(...linksOf(file, 0, /** @type {string[]} */ (file.lines).length, (i) => {
    const holding = info.passages.filter((p) => p.index <= i && i < p.end);
    const inner = holding.length > 0 ? holding[holding.length - 1] : null;
    const item = holding.find((p) => p.kind !== 'passage');
    if (item) return { source: inner ?? item, holder: item, refusal: item };
    return { source: inner ?? info, holder: null, refusal: 'carried' };
  }));
  return refs;
}

/**
 * The targets of the examples of an examples file.
 * @param {import('./examples.mjs').Example[]} examples
 * @returns {Ref[]}
 */
export function refsOfExamples(examples) {
  return examples.flatMap((ex) => ex.targets.map((t) => makeRef({
    file: ex.file, index: ex.index, from: t.from, to: t.to, text: t.text, use: 'example', isLink: false, source: ex,
    holder: ex, refusal: ex, carried: false,
  })));
}

/**
 * N427 on each link that stratum 3b tested and that names a folder with no face and no skill file: such a link brings
 * no text, gives no line and puts nothing out (3.5, the resolver, step 5). Its argument is the reference as written.
 * @param {Index} index @param {Ref[]} tested the references stratum 3b tested
 */
export function folderLinks(index, tested) {
  for (const ref of tested) {
    if (!ref.isLink || ref.target || ref.cause) continue;
    if ('folder' in resolve(ref.file, ref.text, true, index, '3a')) {
      index.report.notice('N427', lineAt(ref.file, ref.index), /** @type {string[]} */ (ref.file.lines)[ref.index].slice(ref.from, ref.to));
    }
  }
}
