// The texts of `at` (Part 1, I.5.3, The texts): the lines of each thing a session reads, in the order it reads them;
// with --brief the ways of working and their delivered rules alone; with --pack the tiers fitted to a budget and the
// texts left out. Every text is printed through `showHidden`, so that a character a person cannot see is never handed
// on unseen.

import { RefusalError } from '../../core/envelope.mjs';
import { splitRowAddress } from '../../core/facts.mjs';
import { programSuite } from '../../core/m/program.mjs';
import { showHidden } from '../../core/m/show.mjs';
import { cmpBytes } from '../../core/order.mjs';
import { getFileLines } from '../../core/text.mjs';

/** @typedef {{ address: string, nature: string, file: string, first: number, last: number, lines: number, text: string | null }} TextEntry */
/** @typedef {{ address: string, file: string, first: number, last: number, tokens: number }} Omitted */

/** The tokens of a text, counted as one per four bytes of UTF-8, rounded up (Part 1, I.5.3, `--pack`). */
function tokenCount(/** @type {string | null} */ text) {
  if (text === null || text === undefined) return 0;
  return Math.floor((Buffer.byteLength(text, 'utf8') + 3) / 4);
}

/**
 * The lines `first` to `last` of a file of the state, the whole-line comments left out of `text`: the format does not
 * read them (N410), so no session is given what they say. A file that is no text has no lines and `text` null.
 * @param {any} facts @param {any} files @param {string} path @param {number} first @param {number} last
 */
function sliceLines(facts, files, path, first, last) {
  if (!path.endsWith('.md')) return { first: 0, last: 0, lines: 0, text: null };
  const arr = getFileLines(files, path);
  if (!arr || arr.length === 0) return { first: 0, last: 0, lines: 0, text: '' };
  const s = Math.max(1, first);
  const e = Math.min(arr.length, last);
  if (e < s) return { first: 0, last: 0, lines: 0, text: '' };
  const comments = facts.frees.filter((/** @type {any} */ f) => f.path === path && f.kind === 'comment');
  const read = arr.slice(s - 1, e).filter((/** @type {string} */ _, /** @type {number} */ i) => !comments.some((/** @type {any} */ c) => c.first <= s + i && s + i <= c.last));
  return { first: s, last: e, lines: e - s + 1, text: showHidden(read.join('\n'), programSuite().identity) };
}

/**
 * The text entry of an address (Part 1, I.5.3): a row is its own line, the one that answers it (`rowLine`); a way of
 * working, a rule and a tool are `instruction`, every other thing `information`; a file of a code closure has no lines
 * and `text` null. Null for an address that names no object and no row.
 * @param {any} facts @param {any} files @param {string} addr @param {number | null} [rowLine]
 * @returns {TextEntry | null}
 */
export function buildTextEntry(facts, files, addr, rowLine = null) {
  const { base: tblAddr, suffix: rowSuffix } = splitRowAddress(addr);
  if (rowSuffix && !facts.objects.has(addr)) {
    const tbl = facts.objects.get(tblAddr);
    if (!tbl) return null;
    const line = rowLine ?? (facts.rowsByTable.get(addr) || []).find((/** @type {any} */ r) => r.kind === 'answer')?.line ?? null;
    const sl = line === null ? sliceLines(facts, files, tbl.file, tbl.first, tbl.last) : sliceLines(facts, files, tbl.file, line, line);
    return { address: addr, nature: 'information', file: tbl.file, ...sl };
  }
  const obj = facts.objects.get(addr);
  if (!obj) return null;
  const nature = obj.kind === 'way' || obj.kind === 'rule' || obj.kind === 'tool' ? 'instruction' : 'information';
  return { address: addr, nature, file: obj.file, ...sliceLines(facts, files, obj.file, obj.first, obj.last) };
}

/**
 * What a text cites falls in one of three groups, in the order a session reads them (Part 1, I.5.3): rows and
 * tables; passages, records and tools; whole information files. Any other thing (a way of working, a rule) is no
 * citation of this list.
 * @param {any} facts @param {string} addr @returns {1 | 2 | 3 | null}
 */
function citedGroup(facts, addr) {
  if (splitRowAddress(addr).suffix && !facts.objects.has(addr)) return 1;
  const kind = facts.objects.get(addr)?.kind;
  if (kind === 'table') return 1;
  if (kind === 'passage' || kind === 'record' || kind === 'tool') return 2;
  return kind === 'information' ? 3 : null;
}

/** The rules delivered to x, in the order of the `delivered` lines. @param {any} facts @param {string} x */
const deliveredRules = (/** @type {any} */ facts, /** @type {string} */ x) => facts.delivered.filter((/** @type {any} */ d) => d.way === x).map((/** @type {any} */ d) => d.rule);

/**
 * What the delivered rules of a way of working cite: tables, rows and passages, one hop and never a whole file, in
 * the order of the rules and of their links.
 * @param {any} facts @param {string[]} rules
 */
function ruleCited(facts, rules) {
  const out = [];
  for (const r of rules) {
    for (const e of facts.edgesFrom.get(r) || []) {
      if (e.label === 'replaces' || e.label === 'applies-to') continue;
      const group = citedGroup(facts, e.to);
      if (group === 1 || (group === 2 && facts.objects.get(e.to)?.kind !== 'tool')) out.push(e.to);
    }
  }
  return out;
}

// The tier of `--pack` of each group of what the texts cite: rows and tables, then passages and tools, then the other
// information files (Part 1, I.5.3).
const TIER_OF_GROUP = { 1: 2, 2: 3, 3: 4 };

/**
 * What one way of working reads after itself and its rules, each with its tier of `--pack`: the texts it follows, in
 * the order of the `uses` lines (tier 3); then what these texts cite, rows and tables, then passages, then
 * information files, from its `uses` lines and then from what its delivered rules cite.
 * @param {any} facts @param {string} way @param {string[]} rules
 * @returns {{ address: string, tier: number }[]}
 */
function readAfter(facts, way, rules) {
  const uses = facts.uses.filter((/** @type {any} */ u) => u.way === way).map((/** @type {any} */ u) => u.target);
  const followed = uses.filter((u) => facts.objects.get(u)?.kind === 'way').map((address) => ({ address, tier: 3 }));
  const cited = [...uses, ...ruleCited(facts, rules)];
  const byGroup = [1, 2, 3].flatMap((group) =>
    cited.filter((a) => citedGroup(facts, a) === group).map((address) => ({ address, tier: TIER_OF_GROUP[/** @type {1 | 2 | 3} */ (group)] })));
  return [...followed, ...byGroup];
}

/**
 * The texts of each way of working asked, each in the order a session reads it (Part 1, I.5.3): the way of working;
 * the rules delivered to it; then readAfter. A text already given is not given again. Each text comes with its tier of
 * `--pack`: the ways of working and their rules are tier 1.
 * @param {any} facts @param {string[]} ways in the order asked
 * @returns {{ address: string, tier: number }[]}
 */
function readingOrder(facts, ways) {
  const seen = new Set();
  const seq = [];
  for (const w of ways) {
    const rules = deliveredRules(facts, w);
    for (const t of [{ address: w, tier: 1 }, ...rules.map((address) => ({ address, tier: 1 })), ...readAfter(facts, w, rules)]) {
      if (seen.has(t.address)) continue;
      seen.add(t.address);
      seq.push(t);
    }
  }
  return seq;
}

/**
 * The texts of one way of working or of several, in the order asked (Part 1, I.5.3). `--brief` keeps tier 1, the ways
 * of working and their delivered rules. `--pack <n>` keeps tier 1 whole, or refuses the call with R01
 * `budget exceeded` when it alone exceeds the budget, then fills tiers 2 to 4 in order, each text whole while it fits,
 * and lists the others in `omitted`.
 * @param {any} facts @param {any} files @param {string[]} ways @param {{ brief: boolean, pack: number | null }} opts
 * @returns {{ texts: TextEntry[], omitted: Omitted[] }}
 */
export function wayTexts(facts, files, ways, { brief, pack }) {
  const order = readingOrder(facts, ways).filter((t) => !brief || t.tier === 1);
  const entries = order.map((t) => ({ tier: t.tier, entry: buildTextEntry(facts, files, t.address) })).filter((t) => t.entry !== null);
  if (pack === null) return { texts: entries.map((t) => /** @type {TextEntry} */ (t.entry)), omitted: [] };
  const tier1 = entries.filter((t) => t.tier === 1).map((t) => /** @type {TextEntry} */ (t.entry));
  // --brief is tier 1 alone; with --pack its budget still refuses a tier 1 that exceeds it, and leaves nothing out.
  if (brief) return packEntries(tier1, [], pack);
  const rest = [2, 3, 4].flatMap((tier) => entries.filter((t) => t.tier === tier).map((t) => /** @type {TextEntry} */ (t.entry)));
  return packEntries(tier1, rest, pack);
}

/**
 * Tier 1 whole, or R01 `budget exceeded`; then each later text while it fits, the others in `omitted`.
 * @param {TextEntry[]} tier1 @param {TextEntry[]} rest @param {number} budget
 * @returns {{ texts: TextEntry[], omitted: Omitted[] }}
 */
function packEntries(tier1, rest, budget) {
  let used = tier1.reduce((n, e) => n + tokenCount(e.text), 0);
  if (used > budget) throw new RefusalError('R01', 'budget exceeded', `${used} tokens needed (budget ${budget})`);
  const texts = [...tier1];
  /** @type {Omitted[]} */
  const omitted = [];
  for (const e of rest) {
    const t = tokenCount(e.text);
    if (used + t <= budget) {
      used += t;
      texts.push(e);
    } else {
      omitted.push({ address: e.address, file: e.file, first: e.first, last: e.last, tokens: t });
    }
  }
  return { texts, omitted };
}

/**
 * The texts of any other thing (Part 1, I.5.3): its lines. An example line has none. With `--pack` the one text is
 * tier 1: it is kept whole, or the call is refused.
 * @param {any} facts @param {any} files @param {string} addr @param {{ pack: number | null, rowLine?: number | null }} opts
 * @returns {{ texts: TextEntry[], omitted: Omitted[] }}
 */
export function thingTexts(facts, files, addr, { pack, rowLine = null }) {
  const entry = buildTextEntry(facts, files, addr, rowLine);
  if (entry === null) return { texts: [], omitted: [] };
  return pack === null ? { texts: [entry], omitted: [] } : packEntries([entry], [], pack);
}

/**
 * The rules in force at a part, for `at <part> --body` (Part 1, I.5.3, `rules`): the rules
 * delivered to the part, sorted, then the rules of the part whose scope line keeps them from the part itself. All are
 * tier 1: a pack never leaves one out.
 * @param {any} facts @param {any} files @param {string} part @param {{ pack: number | null }} opts
 * @returns {TextEntry[]}
 */
export function partRules(facts, files, part, { pack }) {
  const inForce = [...new Set(deliveredRules(facts, part))].sort(cmpBytes);
  const delivered = new Set(inForce);
  const scoped = [...facts.objects.values()]
    .filter((/** @type {any} */ o) => o.kind === 'rule' && o.part === part && !delivered.has(o.address))
    .filter((/** @type {any} */ o) => (facts.edgesFrom.get(o.address) || []).some((/** @type {any} */ e) => e.label === 'applies-to'))
    .map((/** @type {any} */ o) => o.address)
    .sort(cmpBytes);
  const rules = /** @type {TextEntry[]} */ ([...inForce, ...scoped].map((r) => buildTextEntry(facts, files, r)).filter((e) => e !== null));
  return pack === null ? rules : packEntries(rules, [], pack).texts;
}
