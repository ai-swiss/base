// The words the page shows for a thing: its title, and for a card its title with what stands under it.

import { getCurrentLang } from "./messages.js";
import { callTool } from "./rpc.js";
import { app } from "./state.js";

function rememberObjects(objects) {
  for (const o of objects || []) {
    if (o && typeof o.address === "string" && typeof o.kind === "string") {
      app.seenDescriptions.set(o.address, { kind: o.kind === "way" ? "way of working" : o.kind, description: typeof o.description === "string" ? o.description : "" });
    }
  }
}

// `facts` with the relations `delivered`, `field` and `object`, once per root and baseline digest. The `field`
// lines named `title` give each thing its title; the `delivered` lines give the list "Delivered to" of a rule;
// the `object` lines give the kind and description of every thing, so a list that names a thing by its address
// shows its title on any screen, opened from a link or not.
export async function loadDeliveredAndTitles(ctx) {
  const keyFor = (digest) => ((ctx && ctx.root) || "") + "|" + (digest || "");
  const cached = app.deliveredFacts;
  if (app.baseline.digest && cached.key === keyFor(app.baseline.digest) && cached.value) {
    rememberObjects(cached.value.objects);
    return cached.value;
  }
  const res = await callTool("facts", { relations: ["delivered", "field", "object"] }, ctx);
  if (res.notInExport) return { ok: false, notInExport: true, refusal: null, titles: {}, delivered: [], fields: [] };
  const env = res.envelope;
  if (!env.ok || !env.result) return { ok: false, notInExport: false, refusal: env.refusal || null, titles: {}, delivered: [], fields: [] };
  const rels = env.result.relations || {};
  const value = {
    ok: true,
    notInExport: false,
    refusal: null,
    titles: env.result.titles || {},
    delivered: Array.isArray(rels.delivered) ? rels.delivered : [],
    objects: Array.isArray(rels.object) ? rels.object : [],
    fields: Array.isArray(rels.field) ? rels.field : []
  };
  rememberObjects(value.objects);
  app.deliveredFacts = { key: keyFor(env.digest || app.baseline.digest), value };
  return value;
}

const HEADING_KINDS = new Set(["rule", "passage", "table", "tool"]);

// Whether a description says no more than the title shown (the title of a way of working is its description
// with a capital and without its full stop): the page then shows it once.
export function sameWords(a, b) {
  const norm = (x) => String(x || "").trim().replace(/\.$/, "").toLowerCase();
  return norm(a) === norm(b);
}

// The heading of a tool is the word `Tool:` of the format and its name. Beside the pill that says `Tool`, the name
// alone is shown, so that the kind is said once.
export function toolName(heading) {
  return String(heading || "").replace(/^Tool:\s*/, "");
}

// The title shown for a thing: its `title` field; else, for a rule, a passage, a table or a tool, its description,
// which is the text of its heading; else, for a way of working, its description (its `Use when` text) with its
// first letter in capital and without its final full stop; else its address.
export function shownTitle(thing, titles) {
  if (!thing) return "";
  const addr = thing.address || "";
  const seen = app.seenDescriptions.get(addr);
  const kind = thing.kind || (seen && seen.kind) || "";
  const named = writtenTitle(thing, titles);
  if (named) return kind === "tool" ? toolName(named) : named;
  const desc = saidOf(thing) || (seen && seen.kind === kind && seen.description) || "";
  if (desc && kind === "tool") return toolName(desc);
  if (desc && HEADING_KINDS.has(kind)) return desc;
  if (desc && kind === "way of working") return (desc.charAt(0).toUpperCase() + desc.slice(1)).replace(/\.$/, "");
  return addr;
}

// The title written for a thing: the `title` field the facts gave, else the one the thing carries.
function writtenTitle(thing, titles) {
  const addr = thing.address || "";
  return (titles && typeof titles[addr] === "string" && titles[addr]) || thing.title || "";
}

// What a thing says of itself, one precedence for the title and the card: its description (for a way of working,
// its `Use when` text), else the summary a result gave.
function saidOf(thing) {
  for (const value of [thing.description, thing.summary]) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

// French writes an elided word joined to the next word when that word starts with a vowel or an h: the slug
// `solde-d-un-groupe` reads `solde d'un groupe`, while `vitamine-d-pour-adulte` keeps `vitamine d pour adulte`.
const ELISION = /(^|[^\p{L}])(jusqu|lorsqu|puisqu|qu|d|l|n|s|c|j|m|t) (?=[aàâäeéèêëiîïoôöuùûüyh])/giu;

// The last segment of an address as words (`préparer-la-facture-du-solde-d-un-groupe` becomes
// `Préparer la facture du solde d'un groupe` in French), for a card whose `Use when` sentence is too long for a
// heading.
export function humanizeAddressSlug(address) {
  const raw = String(address || "").trim();
  if (!raw || raw === ".") return "";
  const seg = raw.includes("#") ? raw.split("#").pop() : raw.split("/").pop();
  let words = String(seg || "").replace(/-/g, " ").trim();
  if (getCurrentLang() === "fr") words = words.replace(ELISION, "$1$2'");
  if (!words) return raw;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// A way of working whose title would pass this many characters is headed by its address in words, and
// its sentence stands under it: past it, a card heading takes three lines at the narrowest width of a card.
const LONG_TITLE = 54;

// The title of a card, with the `Use when` text of a way of working (`when`) or the description of another kind
// (`summary`) when it says more than the title.
export function cardTitleAndSubtitle(thing, titles) {
  if (!thing) return { title: "", when: "", summary: "" };
  const said = thing.kind === "tool" ? toolName(saidOf(thing)) : saidOf(thing);
  const under = (title, more) => (thing.kind === "way of working" ? { title, when: more, summary: "" } : { title, when: "", summary: more });
  const written = writtenTitle(thing, titles);
  if (written) {
    const title = thing.kind === "tool" ? toolName(written) : written;
    return under(title, said && !sameWords(said, title) ? said : "");
  }
  const shown = shownTitle(thing, titles);
  const slug = longTitleSlug(thing, shown);
  if (slug) return under(slug, said || shown);
  return { title: shown, when: "", summary: said && !sameWords(said, shown) ? said : "" };
}

// The address in words that heads a way of working whose shown title is too long, or "" when the
// shown title stays.
function longTitleSlug(thing, shown) {
  const addr = thing.address || "";
  if (thing.kind !== "way of working" || shown.length <= LONG_TITLE || !addr || addr === ".") return "";
  const slug = humanizeAddressSlug(addr);
  return slug && !sameWords(slug, shown) ? slug : "";
}
