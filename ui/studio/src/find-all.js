// The full list of the things of a folder. `find` with no word needs a kind, so the list is one call per kind of the
// facts (`information` also gives the passages, tables, records and files), each with a limit no folder reaches,
// merged in ascending address. The export records the same calls (src/server/export.mjs, EXPORT_FIND_CALLS): an
// exported page finds a recorded answer by its exact call, and a unit test holds the two lists equal.
//
// A way of working that is followed only is never a row of `find`: its card is made from its `object` line of the
// facts and the `not-offered` relation, with the columns those lines cannot fill left null.
//
// `examples` and `used_by` come from the call of `facts` that `Thing` makes (program 5.4): a refusal of that call, or
// an export that did not record it, leaves both null on every card and the list whole, and `counted` says so.

import { callTool } from "./rpc.js";
import { compareUtf8Bytes } from "./text.js";
import { countsOfThings, loadThingFacts } from "./thing-facts.js";
import { loadDeliveredAndTitles } from "./titles.js";

export const FULL_LIST_KINDS = ["part", "rule", "way of working", "information", "tool"];

// Larger than any folder holds: `find` cuts its rows at 40 by default, and a full list is never cut.
export const FULL_LIST_LIMIT = 1000000;

// The arguments of each call of a full list; `extra` holds the `part` and `meta` of a view, never a kind or a limit.
export function fullListCalls(extra) {
  return FULL_LIST_KINDS.map((kind) => Object.assign({ kind, limit: FULL_LIST_LIMIT }, extra || {}));
}

const byAddress = (a, b) => compareUtf8Bytes(String((a && a.address) || ""), String((b && b.address) || ""));

// The answers of the calls of a full list as one envelope: the first answer's envelope with `rows` and `hits`
// of every answer, in ascending address in byte order.
export function mergeFindEnvelopes(envelopes) {
  const resultOf = (env) => (env && env.result) || {};
  const hits = envelopes.flatMap((env) => (Array.isArray(resultOf(env).hits) ? resultOf(env).hits : [])).sort(byAddress);
  const rows = envelopes
    .flatMap((env) => (Array.isArray(resultOf(env).rows) ? resultOf(env).rows : []))
    .sort(byAddress);
  return Object.assign({}, envelopes[0], { result: { rows, hits } });
}

// The full list, as `callTool` answers: `{ notInExport, envelope, isError, counts }`. A refusal of any call of `find`
// or of the titles is the answer, never a shorter list; an export that did not record one of the calls has not
// recorded the list. Each thing gets what its card shows beside the row of `find` from the facts the page reads for
// the titles and for a thing (thingsWithFacts); `counts` is null where the second read gave none.
export async function findAll(ctx, extra, options) {
  const answers = await Promise.all(fullListCalls(extra).map((args) => callTool("find", args, ctx, options)));
  if (answers.some((a) => a.notInExport)) return { notInExport: true, envelope: null, isError: false, counts: null };
  const refused = answers.find((a) => !a.envelope || !a.envelope.ok);
  if (refused) return { ...refused, counts: null };
  const envelope = mergeFindEnvelopes(answers.map((a) => a.envelope));
  const facts = await loadDeliveredAndTitles(ctx);
  if (facts.notInExport) return { notInExport: true, envelope: null, isError: false, counts: null };
  if (!facts.ok) return { notInExport: false, envelope: { ok: false, refusal: facts.refusal || { uiKey: "S.refusal.other" } }, isError: false, counts: null };
  const thing = await loadThingFacts(ctx);
  const counts = thing.ok ? countsOfThings(thing.lines) : null;
  envelope.result.hits = thingsWithFacts(envelope.result.hits, facts, counts);
  envelope.result.counted = counts !== null;
  return { notInExport: false, envelope, isError: false, counts };
}

// The kinds that `used_by` is given for (program 2.7): a way of working followed only, information, a passage, a
// table, a record, a tool.
const USED_KINDS = new Set(["information", "passage", "table", "record", "tool"]);

/**
 * What a card shows of the examples and the users of a thing; both null where no count was read.
 * @param {string} address @param {string} kind @param {boolean} followedOnly @param {ReturnType<typeof countsOfThings> | null} counts
 */
function countsOf(address, kind, followedOnly, counts) {
  if (counts === null) return { examples: null, used_by: null };
  const used = followedOnly || USED_KINDS.has(kind);
  return {
    examples: followedOnly ? null : counts.examples(address, kind),
    used_by: used ? counts.usedBy(address, kind === "table").map((u) => [u]) : null
  };
}

/**
 * The things of `find` with what a card shows of each, from the `object`, `delivered` and `field` lines of the facts:
 * the kind (a passage and a record apart from an information file), the part, the number of lines, the rules a way
 * of working receives or a rule is delivered to, and the first `Due:` day; and from the facts of a thing, its
 * examples and the ways of working that use it. `find` gives none of them (Part 1, I.5.2).
 * @param {any[]} hits @param {any} facts what loadDeliveredAndTitles gives: `objects`, `delivered`, `fields`
 * @param {ReturnType<typeof countsOfThings> | null} counts
 */
function thingsWithFacts(hits, facts, counts) {
  const objects = new Map((facts.objects || []).map((/** @type {any} */ o) => [o.address, o]));
  const { tokens, due } = fieldsByThing(facts.fields || []);
  const toWay = countBy(facts.delivered || [], (d) => d.way);
  const ofRule = countBy(facts.delivered || [], (d) => d.rule);
  return (hits || []).map((h) => {
    const o = objects.get(h.address);
    const kind = kindOfHit(h, tokens.get(h.address) || new Set());
    const lines = o && String(o.file || "").endsWith(".md") && o.first > 0 ? o.last - o.first + 1 : null;
    let delivered = null;
    if (kind === "way of working") delivered = toWay.get(h.address) || 0;
    else if (kind === "rule") delivered = ofRule.get(h.address) || 0;
    let part = o ? o.part : null;
    if (h.kind === "part") part = h.address;
    return Object.assign({}, h, { kind, part, lines, delivered }, countsOf(h.address, kind, false, counts), { findings: null, due: due.get(h.address) || null });
  });
}

/** The tokens of the field lines of each thing, and the first day of its `Due:` lines. @param {any[]} fields */
function fieldsByThing(fields) {
  const tokens = new Map();
  const due = new Map();
  for (const f of fields) {
    if (!tokens.has(f.address)) tokens.set(f.address, new Set());
    tokens.get(f.address).add(f.token);
    const day = f.token === "Due" ? String(f.value || "").trim().slice(0, 10) : "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && (!due.has(f.address) || day < due.get(f.address))) due.set(f.address, day);
  }
  return { tokens, due };
}

/**
 * How many items of a list fall under each key.
 * @param {any[]} list @param {(x: any) => string} key @returns {Map<string, number>}
 */
function countBy(list, key) {
  const counts = new Map();
  for (const x of list) counts.set(key(x), (counts.get(key(x)) || 0) + 1);
  return counts;
}

/**
 * The kind a card shows: a passage and a record apart from an information file, by their field lines.
 * @param {any} h @param {Set<string>} tokens
 */
function kindOfHit(h, tokens) {
  if (h.kind !== "information" || !String(h.address).includes("#")) return h.kind;
  return tokens.has("Record") ? "record" : "passage";
}

// The card of each way of working that is followed only, from its `object` line (`objects` as envelope.js reads
// the facts) and the `delivered` lines that name it; `keep` says whether a card belongs to the list asked for, and
// `counts` are those findAll read, or null.
export function followedOnlyCards(objects, delivered, followedOnly, keep, counts = /** @type {ReturnType<typeof countsOfThings> | null} */ (null)) {
  const toWay = new Map();
  for (const d of delivered || []) toWay.set(d.way, (toWay.get(d.way) || 0) + 1);
  const cards = (objects || []).filter((o) => o.kind === "way" && followedOnly.has(o.address)).map((o) => cardOf(o, toWay.get(o.address) || 0, counts));
  return keep ? cards.filter(keep) : cards;
}

/** @param {any} o @param {number} delivered @param {ReturnType<typeof countsOfThings> | null} counts */
function cardOf(o, delivered, counts) {
  const description = o.description ? o.description : null;
  return {
    address: o.address,
    kind: "way of working",
    part: o.part,
    description,
    lines: null,
    delivered,
    ...countsOf(o.address, "way of working", true, counts),
    findings: null,
    due: null,
    summary: description || "",
    followedOnly: true
  };
}

// The envelope of a full list with the cards beside its rows, all in ascending address.
export function withCards(envelope, cards) {
  if (!envelope || !envelope.result || cards.length === 0) return envelope;
  const hits = (Array.isArray(envelope.result.hits) ? envelope.result.hits : []).concat(cards).sort(byAddress);
  return Object.assign({}, envelope, { result: Object.assign({}, envelope.result, { hits }) });
}
