// The page function of the view pages-3 (format 3.9; CONCEPTION 3.8): the bytes of the page of a part, computed from
// the facts of a state and from the fixed text of `suite/page-text.tsv`, and from nothing else. No file of the folder
// is read here, so a page is the same on every reader that writes the same facts, on a valid state and a partial one.
//
// The facts are taken as an array of fact lines (each a parsed JSON array) or as the text of the facts, one JSON
// array per line. A fact line this module needs that breaks its shape is refused with the line, never skipped.

import { sha256Hex } from '../hash.mjs';
import { cmpBytes } from '../order.mjs';
import { columnOf, readTsv } from './tsv.mjs';

const PAGE_TEXT = 'suite/page-text.tsv';
const ROWS = Object.freeze([
  'note', 'parts', 'ways', 'followed', 'rules', 'delivered', 'every', 'only', 'also', 'count-rules', 'count-need',
  'count-text', 'incomplete', 'incomplete-note', 'set-aside', 'incomplete-line', 'incomplete-mark',
]);
const LANGUAGES = Object.freeze(['en', 'fr', 'de', 'it']);
const VIEWS_VALUE = /^pages-3 (en|fr|de|it)$/;
const SHA256 = /^sha256:[0-9a-f]{64}$/;

/**
 * @typedef {Array<unknown>} FactLine
 * @typedef {Record<string, string>} Texts the fixed texts of one language, by row
 * @typedef {Record<string, Texts>} PageText the fixed texts, by language code
 * @typedef {{ parent: string | null, title: string | null, base: string }} PartFact
 * @typedef {{ kind: string, part: string, file: string, description: string, digest: string }} ObjectFact
 * @typedef {{ unit: string, address: string, code: string, place: string }} OutFact
 * @typedef {{ code: string, place: string }} Cause
 * @typedef {object} Index
 * @property {Map<string, PartFact>} parts
 * @property {Map<string, ObjectFact>} objects
 * @property {Set<string>} notOffered
 * @property {Map<string, string[]>} names
 * @property {Map<string, string>} views the value of the `Views` field, by the address of the part that declares it
 * @property {Map<string, string[]>} deliveredTo the rules of the `delivered` lines, by delivery target
 * @property {Map<string, string>} needs
 * @property {Set<string>} mounted
 * @property {Map<string, string>} files the class of each `file` line, by path
 * @property {OutFact[]} outs
 * @property {Map<string, Cause[]>} gaps
 * @typedef {{ ix: Index, q: string, dir: string, pkg: string | null, t: Texts, packages: string[] }} Context
 */

/**
 * The fixed text of a page, from the bytes of `suite/page-text.tsv`: one row per text, the 17 rows of 3.8 clause 5,
 * a column per language and a column `<language>-reviewed` beside each translated one.
 * @param {string} tsvText
 * @returns {PageText}
 */
export function parsePageText(tsvText) {
  const tsv = readTsv(tsvText, PAGE_TEXT);
  const rows = columnOf(tsv, 'row', PAGE_TEXT);
  const missing = ROWS.filter((row) => !rows.includes(row));
  const unknown = rows.filter((row, i) => !ROWS.includes(row) || rows.indexOf(row) !== i);
  if (missing.length > 0 || unknown.length > 0) {
    throw new Error(`${PAGE_TEXT}: rows missing (${missing.join(', ')}) or unknown or doubled (${unknown.join(', ')}); `
      + 'the file holds the 17 rows of 3.8 clause 5 once each');
  }
  /** @type {PageText} */
  const texts = {};
  for (const language of LANGUAGES) {
    if (language !== 'en') columnOf(tsv, `${language}-reviewed`, PAGE_TEXT);
    const cells = columnOf(tsv, language, PAGE_TEXT);
    /** @type {Texts} */
    const byRow = {};
    rows.forEach((row, i) => {
      if (cells[i] === '') throw new Error(`${PAGE_TEXT}: row ${row} has no ${language} text; write it`);
      byRow[row] = cells[i];
    });
    texts[language] = byRow;
  }
  return texts;
}

/**
 * The view mark of a page whose text after the mark line is `body` (CR LF read as LF), without its line feed.
 * @param {string} body
 * @returns {string}
 */
export function markLine(body) {
  return `<!-- BASE view pages-3 sha256:${sha256Hex(body.replace(/\r\n/g, '\n'))} -->`;
}

/**
 * The bytes of the page of the part q, without the mark line (3.8, clauses 3 to 6), in the language of the `Views`
 * field of the declaration that governs q. A part that no declaration governs has no language: it is refused, unless
 * `fallback` names the language to write it in (`at <part>` prints the page on every state, 3.8 clause 3).
 * @param {string} q the address of a part (`.` for the root)
 * @param {string | FactLine[]} facts
 * @param {PageText} pageText
 * @param {string | null} [fallback] a language code of `pageText`
 * @returns {string}
 */
export function page(q, facts, pageText, fallback = null) {
  const ix = indexFacts(facts);
  return pageOf(ix, q, packagesOf(ix), pageText, fallback);
}

/**
 * Whether a declaration that names the view governs the part q (3.9, The declaration): the `BASE:` line of the
 * innermost package that holds q, or the root's. A part that none governs has no page.
 * @param {string} q the address of a part
 * @param {string | FactLine[]} facts
 * @returns {boolean}
 */
export function viewGoverns(q, facts) {
  const ix = indexFacts(facts);
  const value = ix.views.get(packageHolding(q, packagesOf(ix)) ?? '.');
  return value !== undefined && VIEWS_VALUE.test(value);
}

/**
 * pages(S) of 3.8 clause 3: from each page path to the file written there (the mark line, a line feed, the page),
 * for the parts that the root's own declaration governs and at whose page path no file without the mark stands.
 * Empty when the root declares no view; no path lies inside a package.
 * @param {string | FactLine[]} facts
 * @param {PageText} pageText
 * @returns {Map<string, string>}
 */
export function pages(facts, pageText) {
  const ix = indexFacts(facts);
  const packages = packagesOf(ix);
  /** @type {Map<string, string>} */
  const out = new Map();
  if (!ix.views.has('.')) return out;
  for (const q of [...ix.parts.keys()].sort(cmpBytes)) {
    if (packageHolding(q, packages) !== null) continue;
    const path = join(folderOf(q), 'INDEX.md');
    if (handFileAt(ix, path) || untitled(ix, q)) continue;
    const body = pageOf(ix, q, packages, pageText);
    out.set(path, `${markLine(body)}\n${body}`);
  }
  return out;
}

// -- the facts

/**
 * @param {FactLine} line
 * @param {number} i
 * @returns {string}
 */
function text(line, i) {
  const value = line[i];
  if (typeof value !== 'string') {
    throw new Error(`facts: member ${i} of ${JSON.stringify(line)} is no string; the reader that wrote it breaks the relation table of the format`);
  }
  return value;
}

/**
 * @param {FactLine} line
 * @param {number} i
 * @returns {string | null}
 */
function textOrNull(line, i) {
  return line[i] === null ? null : text(line, i);
}

/**
 * @template T
 * @param {Map<string, T[]>} map
 * @param {string} key
 * @param {T} value
 */
function push(map, key, value) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** @type {Record<string, (ix: Index, line: FactLine) => void>} */
const READ = {
  part: (ix, l) => { ix.parts.set(text(l, 1), { parent: textOrNull(l, 2), title: textOrNull(l, 3), base: textOrNull(l, 4) ?? '' }); },
  object: (ix, l) => {
    ix.objects.set(text(l, 1), { kind: text(l, 2), part: text(l, 3), file: text(l, 4), description: text(l, 7), digest: text(l, 8) });
  },
  'not-offered': (ix, l) => { ix.notOffered.add(text(l, 1)); },
  name: (ix, l) => { push(ix.names, text(l, 1), text(l, 2)); },
  field: (ix, l) => { if (text(l, 2) === 'Views') ix.views.set(text(l, 1), text(l, 3)); },
  delivered: (ix, l) => { push(ix.deliveredTo, text(l, 2), text(l, 1)); },
  need: (ix, l) => { ix.needs.set(text(l, 1), text(l, 2)); },
  edge: (ix, l) => { if (text(l, 2) === 'mounts') ix.mounted.add(text(l, 3)); },
  file: (ix, l) => { ix.files.set(text(l, 1), text(l, 2)); },
  out: (ix, l) => { ix.outs.push({ unit: text(l, 1), address: text(l, 2), code: text(l, 3), place: text(l, 4) }); },
  gap: (ix, l) => { push(ix.gaps, text(l, 1), { code: text(l, 3), place: text(l, 4) }); },
};

/**
 * @param {string | FactLine[]} facts
 * @returns {FactLine[]}
 */
function factLines(facts) {
  if (typeof facts !== 'string') return facts;
  return facts.split('\n').filter((line) => line !== '').map((line, i) => {
    // JSON.parse, as the facts text of a state is M's own in this process, or one validateFactsText read strictly.
    const parsed = JSON.parse(line);
    if (!Array.isArray(parsed)) throw new Error(`facts: line ${i + 1} is no JSON array`);
    return parsed;
  });
}

/**
 * @param {string | FactLine[]} facts
 * @returns {Index}
 */
function indexFacts(facts) {
  /** @type {Index} */
  const ix = {
    parts: new Map(), objects: new Map(), notOffered: new Set(), names: new Map(), views: new Map(),
    deliveredTo: new Map(), needs: new Map(), mounted: new Set(), files: new Map(), outs: [], gaps: new Map(),
  };
  for (const line of factLines(facts)) {
    const read = READ[text(line, 0)];
    if (read) read(ix, line);
  }
  return ix;
}

// -- paths and addresses

/** @param {string} q @returns {string} */
function folderOf(q) {
  return q === '.' ? '' : q;
}

/** @param {string} dir @param {string} name @returns {string} */
function join(dir, name) {
  return dir === '' ? name : `${dir}/${name}`;
}

/** @param {string} path @returns {string} */
function dirOf(path) {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/**
 * The shortest path from the folder `from` to `path`, as POSIX relpath gives it.
 * @param {string} from
 * @param {string} path
 * @returns {string}
 */
function relativePath(from, path) {
  const up = from === '' ? [] : from.split('/');
  const down = path.split('/');
  const name = /** @type {string} */ (down.pop());
  let same = 0;
  while (same < up.length && same < down.length && up[same] === down[same]) same += 1;
  return [...up.slice(same).map(() => '..'), ...down.slice(same), name].join('/');
}

/** @param {string} path @returns {string} */
function destination(path) {
  return path.replace(/[% ()<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}

/** @param {string} value @returns {string} */
function linkText(value) {
  return value.replace(/[\\[\]]/g, (c) => `\\${c}`);
}

/**
 * The packages of the state: the mounted folders, the declared folders below the root and the units `package`.
 * @param {Index} ix
 * @returns {string[]}
 */
function packagesOf(ix) {
  const found = new Set(ix.mounted);
  for (const [address, part] of ix.parts) if (address !== '.' && part.base !== '') found.add(address);
  for (const out of ix.outs) if (out.unit === 'package') found.add(out.address);
  return [...found];
}

/**
 * The innermost package that holds an address, or null.
 * @param {string} address
 * @param {string[]} packages
 * @returns {string | null}
 */
function packageHolding(address, packages) {
  let inner = null;
  for (const pkg of packages) {
    const holds = address === pkg || address.startsWith(`${pkg}/`) || address.startsWith(`${pkg}#`);
    if (holds && (inner === null || pkg.length > inner.length)) inner = pkg;
  }
  return inner;
}

/**
 * An address taken in the package `pkg` (3.9: `.#slug` for a rule of the package's own face).
 * @param {string} address
 * @param {string | null} pkg
 * @returns {string}
 */
function localAddress(address, pkg) {
  if (pkg === null) return address;
  if (address === pkg) return '.';
  if (address.startsWith(`${pkg}#`)) return `.${address.slice(pkg.length)}`;
  if (address.startsWith(`${pkg}/`)) return address.slice(pkg.length + 1);
  return address;
}

/** @param {Index} ix @param {string} path @returns {boolean} */
function handFileAt(ix, path) {
  const cls = ix.files.get(path);
  return cls !== undefined && cls !== 'view';
}

/**
 * The part that holds a path: the nearest folder at or above it that is a part.
 * @param {Index} ix
 * @param {string} path
 * @returns {string}
 */
function partOfPath(ix, path) {
  for (let dir = dirOf(path); dir !== ''; dir = dirOf(dir)) if (ix.parts.has(dir)) return dir;
  return '.';
}

// -- the page

/**
 * @param {Index} ix
 * @param {string} q
 * @param {string[]} packages
 * @param {PageText} pageText
 * @param {string | null} [fallback]
 * @returns {string}
 */
function pageOf(ix, q, packages, pageText, fallback = null) {
  const part = ix.parts.get(q);
  if (!part) throw new Error(`page: the facts hold no part line for ${q}; a page is computed for a part of the state`);
  if (part.title === null) {
    throw new Error(`page: the part ${q} has no title (its face stopped at E230), and 3.8 clause 4 gives its page none; repair the face`);
  }
  const pkg = packageHolding(q, packages);
  const governing = pkg ?? '.';
  const value = ix.views.get(governing);
  const language = (value === undefined ? null : VIEWS_VALUE.exec(value)?.[1]) ?? fallback;
  if (language === null) {
    throw new Error(`page: no view governs the part ${q} (field Views of ${governing}: ${value ?? 'none'}), so its page has no language (3.8 clause 5)`);
  }
  const t = pageText[language];
  if (t === undefined) throw new Error(`page: the page text holds no language ${language}`);
  /** @type {Context} */
  const ctx = { ix, q, dir: folderOf(q), pkg, t, packages };
  const blocks = [`# ${part.title}`, t.note, ...incompleteBlock(ctx), ...partsBlock(ctx), ...waysBlocks(ctx), ...rulesBlock(ctx)];
  return `${blocks.join('\n\n')}\n`;
}

/**
 * @param {Context} ctx
 * @param {string} address
 * @returns {string}
 */
function local(ctx, address) {
  return localAddress(address, ctx.pkg);
}

/**
 * @param {Context} ctx
 * @param {string[]} addresses
 * @returns {string[]}
 */
function sortedLocal(ctx, addresses) {
  return addresses.slice().sort((a, b) => cmpBytes(local(ctx, a), local(ctx, b)));
}

/**
 * A part whose face stopped before its title (E230) is out and no object: it has no page, and its parent's list links
 * its face.
 * @param {Index} ix @param {string} q
 */
const untitled = (ix, q) => ix.parts.get(q)?.title === null;

/**
 * Whether a part has a page in this state (3.8 clause 4, block 3).
 * @param {Context} ctx
 * @param {string} p
 * @returns {boolean}
 */
function hasPage(ctx, p) {
  if (untitled(ctx.ix, p)) return false;
  const path = join(folderOf(p), 'INDEX.md');
  const inner = packageHolding(p, ctx.packages);
  // The page of a part of a package is the one the package read alone gives (3.9, Pages of a package): there a part
  // of the package itself is a part of the root, with the package's declaration.
  if (inner !== null && inner === ctx.pkg) return ctx.ix.views.has(inner) && !handFileAt(ctx.ix, path);
  if (inner !== null) return ctx.ix.files.get(path) === 'view';
  return ctx.ix.views.has('.') && !handFileAt(ctx.ix, path);
}

/**
 * Block 3: every part whose parent is q, a broken one included, so that it stays where a person looks for it: its
 * address where its title is null, and the incomplete mark after a part with a gap.
 * @param {Context} ctx @returns {string[]}
 */
function partsBlock(ctx) {
  const below = [...ctx.ix.parts].filter(([, part]) => part.parent === ctx.q).map(([address]) => address);
  if (below.length === 0) return [];
  const lines = sortedLocal(ctx, below).map((p) => {
    const title = /** @type {PartFact} */ (ctx.ix.parts.get(p)).title ?? local(ctx, p);
    const link = destination(relativePath(ctx.dir, join(folderOf(p), hasPage(ctx, p) ? 'INDEX.md' : 'AGENTS.md')));
    const mark = ctx.ix.gaps.has(p) ? ` ${ctx.t['incomplete-mark']}` : '';
    return `- [${linkText(title)}](${link})${mark}`;
  });
  return [ctx.t.parts, lines.join('\n')];
}

/**
 * The ways of working of q, sorted, each with its object line.
 * @param {Context} ctx
 * @returns {string[]}
 */
function waysOf(ctx) {
  const ways = [...ctx.ix.objects].filter(([, o]) => o.kind === 'way' && o.part === ctx.q).map(([address]) => address);
  return sortedLocal(ctx, ways);
}

/** @param {Context} ctx @param {string} way @returns {ObjectFact} */
function objectOf(ctx, way) {
  return /** @type {ObjectFact} */ (ctx.ix.objects.get(way));
}

/**
 * `- [<address>](<link>)` of a way of working.
 * @param {Context} ctx
 * @param {string} way
 * @returns {string}
 */
function entry(ctx, way) {
  const { file } = objectOf(ctx, way);
  const face = join(ctx.dir, 'AGENTS.md');
  const link = file === face ? `AGENTS.md#${way.slice(way.lastIndexOf('/') + 1)}` : destination(relativePath(ctx.dir, file));
  return `- [${linkText(local(ctx, way))}](${link})`;
}

/** @param {Context} ctx @param {string} way @returns {string} */
function also(ctx, way) {
  const names = ctx.ix.names.get(way);
  return names ? `${ctx.t.also}${names.slice().sort(cmpBytes).join('; ')}.` : '';
}

/**
 * The first 12 hexadecimal digits of a digest of the facts.
 * @param {string} digest
 * @param {string} relation the relation of the line that holds it
 * @param {string} address
 * @returns {string}
 */
function short(digest, relation, address) {
  if (!SHA256.test(digest)) throw new Error(`facts: the ${relation} line of ${address} holds ${digest}, not sha256: and 64 hexadecimal digits`);
  return digest.slice(7, 19);
}

/** @param {Context} ctx @returns {string[]} */
function waysBlocks(ctx) {
  const ways = waysOf(ctx);
  const offered = ways.filter((w) => !ctx.ix.notOffered.has(w));
  const followed = ways.filter((w) => ctx.ix.notOffered.has(w));
  const blocks = [];
  if (offered.length > 0) {
    blocks.push(ctx.t.ways, offered.map((w) => `${entry(ctx, w)}: ${objectOf(ctx, w).description}${also(ctx, w)} ${counts(ctx, w)}`).join('\n'));
  }
  if (followed.length > 0) {
    blocks.push(ctx.t.followed, followed.map((w) => {
      const { description, digest } = objectOf(ctx, w);
      const said = description === '' ? '' : `: ${description}`;
      return `${entry(ctx, w)}${said}${also(ctx, w)} (${ctx.t['count-text']} ${short(digest, 'object', w)})`;
    }).join('\n'));
  }
  return blocks;
}

/**
 * `(<rules> <n>, <need> <d>)` of a way of working in block 4, or the incomplete mark when it has a gap.
 * @param {Context} ctx
 * @param {string} way
 * @returns {string}
 */
function counts(ctx, way) {
  if (ctx.ix.gaps.has(way)) return ctx.t['incomplete-mark'];
  const need = ctx.ix.needs.get(way);
  if (need === undefined) throw new Error(`facts: the way of working ${way} has neither a gap line nor a need line`);
  const n = (ctx.ix.deliveredTo.get(way) ?? []).length;
  return `(${ctx.t['count-rules']} ${n}, ${ctx.t['count-need']} ${short(need, 'need', way)})`;
}

/** @param {Context} ctx @returns {string[]} */
function rulesBlock(ctx) {
  const sound = waysOf(ctx).filter((w) => !ctx.ix.notOffered.has(w) && !ctx.ix.gaps.has(w));
  /** @type {Map<string, string[]>} */
  const receivers = new Map();
  for (const way of sound) for (const rule of ctx.ix.deliveredTo.get(way) ?? []) push(receivers, rule, way);
  if (receivers.size === 0) return [];
  const lines = sortedLocal(ctx, [...receivers.keys()]).map((rule) => {
    const object = ctx.ix.objects.get(rule);
    if (!object) throw new Error(`facts: the rule ${rule} is delivered but has no object line`);
    const to = /** @type {string[]} */ (receivers.get(rule));
    const reach = to.length === sound.length ? ctx.t.every : `${ctx.t.only}${to.map((w) => local(ctx, w)).join(', ')}`;
    const slug = rule.slice(rule.indexOf('#') + 1);
    const where = `[${linkText(local(ctx, rule))}](${destination(relativePath(ctx.dir, object.file))}#${slug})`;
    return `- ${object.description} (${where}). ${ctx.t.delivered} ${reach}.`;
  });
  return [ctx.t.rules, lines.join('\n')];
}

// -- the incomplete block (3.8 clause 6)

/**
 * The face of q and the skill files whose part is q.
 * @param {Context} ctx
 * @returns {string[]}
 */
function filesOfPart(ctx) {
  const skills = [...ctx.ix.files].filter(([path, cls]) => cls === 'skill' && partOfPath(ctx.ix, path) === ctx.q);
  return [join(ctx.dir, 'AGENTS.md'), ...skills.map(([path]) => path)];
}

/**
 * The part whose face or skill file holds the item at an address, or null (a passage, a table, a record).
 * @param {Index} ix
 * @param {string} address
 * @returns {string | null}
 */
function homeOfItem(ix, address) {
  const hash = address.indexOf('#');
  const base = hash < 0 ? address : address.slice(0, hash);
  if (hash >= 0 && ix.parts.has(base)) return base;
  const skill = join(base === '.' ? '' : base, 'SKILL.md');
  if (ix.files.get(skill) === 'skill') return partOfPath(ix, skill);
  if (hash < 0 && !ix.files.has(base) && !ix.parts.has(base)) return dirOf(base) === '' ? '.' : dirOf(base);
  return null;
}

/**
 * Whether the lines of an out unit stand in the face of q or in a skill file of q.
 * @param {Context} ctx
 * @param {string[]} files
 * @param {OutFact} out
 * @returns {boolean}
 */
function standsInPart(ctx, files, out) {
  if (out.unit !== 'item') return files.some((f) => f === out.address || f.startsWith(`${out.address}/`));
  const inFile = files.some((f) => out.place === f || (out.place.startsWith(`${f}:`) && /^\d+$/.test(out.place.slice(f.length + 1))));
  return inFile || (out.place === out.address && homeOfItem(ctx.ix, out.address) === ctx.q);
}

/**
 * @param {string[][]} keyed each a sort key of three strings and the line
 * @returns {string[]}
 */
function sortedLines(keyed) {
  const order = keyed.slice().sort((a, b) => cmpBytes(a[0], b[0]) || cmpBytes(a[1], b[1]) || cmpBytes(a[2], b[2]));
  return [...new Set(order.map((k) => k[3]))];
}

/** @param {Context} ctx @returns {string[]} */
function incompleteBlock(ctx) {
  const files = filesOfPart(ctx);
  const outs = ctx.ix.outs.filter((out) => standsInPart(ctx, files, out)).map((out) => {
    const address = local(ctx, out.address);
    return [address, out.code, out.place, `${ctx.t['set-aside']}${address} (${out.code})`];
  });
  const gaps = [ctx.q, ...waysOf(ctx)].flatMap((x) => (ctx.ix.gaps.get(x) ?? []).map((cause) => {
    const address = local(ctx, x);
    return [address, cause.code, cause.place, `${ctx.t['incomplete-line']}${address} (${cause.code} ${cause.place})`];
  }));
  const lines = [...sortedLines(outs), ...sortedLines(gaps)];
  if (lines.length === 0) return [];
  return [ctx.t.incomplete, ctx.t['incomplete-note'], lines.join('\n')];
}
