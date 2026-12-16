// The keys of the fragment that choose what the Folder shows of what it loaded: `part`, `kinds`, `lacks`, `filter`
// and `sort`, and the rows of a view of the configuration. No DOM.

import { foldText } from "../fold.js";
import { compareUtf8Bytes } from "../text.js";
import { getCurrentLang, kindLabel } from "../messages.js";
import { getExportSearchIndex } from "../recorded.js";
import { shownTitle } from "../titles.js";

// The kinds of the filters and of the table, in the order of the work: what a person does, what holds, what is read,
// what is looked up or run, then the rest.
const KIND_ORDER = ["way of working", "rule", "passage", "information", "table", "record", "tool", "part", "example", "row", "file", "page", "face"];

export function selectedKinds(app) {
  return new Set((app.params.kinds || "").split(",").filter(Boolean));
}

// Whether a thing lies in the part of the fragment, or below it; every thing for no part or the root.
/** @param {any} item @param {string} part */
function inPart(item, part) {
  if (!part || part === ".") return true;
  const p = String(item.part || "");
  return p === part || p.startsWith(part + "/");
}

// Whether a thing passes the part, the kinds, the lack and the words of the filter of the fragment `params`; `titles`
// give the words a title is searched by. `lacks=example` keeps the things whose `examples` is 0, never a null, and
// only where the counts were read (`counted`): without them the key keeps everything, and the banner says so.
export function folderMatcher({ params, titles, counted = false }) {
  const kinds = selectedKinds({ params });
  const lacking = params.lacks === "example" && counted;
  const part = params.part || "";
  const words = foldText((params.filter || "").trim());
  const terms = words ? words.split(/\s+/).filter(Boolean) : [];
  const idx = getExportSearchIndex();
  return (item) => {
    if (!inPart(item, part)) return false;
    if (kinds.size > 0 && !kinds.has(item.kind)) return false;
    if (lacking && item.examples !== 0) return false;
    if (terms.length > 0) {
      const pre = idx && item.address && idx[item.address] ? " " + idx[item.address] : "";
      const hay = foldText(shownTitle(item, titles) + " " + (item.address || "") + " " + (item.summary || "")) + pre;
      if (!terms.every((w) => hay.includes(w))) return false;
    }
    return true;
  };
}

// `findings` sorts most first; `-findings`, the spelling of earlier fragments, names the same sort, not its reverse.
const normalSort = (mode) => (mode === "-findings" ? "findings" : mode);

export function sortModeOf(app) {
  return normalSort(app.params.sort || "address");
}

// Two counts in the order `dir` gives (1 fewest first, -1 most first), a value that is no number after every number
// in both orders (program 5.3).
/** @param {unknown} x @param {unknown} y @param {number} dir */
function byCount(x, y, dir) {
  const nx = typeof x === "number";
  const ny = typeof y === "number";
  if (nx && ny) return dir * (/** @type {number} */ (x) - /** @type {number} */ (y));
  return Number(ny) - Number(nx);
}

// The sorts on the columns of `found`; ties by address.
export function sortThings(things, asked) {
  const sortMode = normalSort(asked);
  return things.slice().sort((a, b) => {
    let d = 0;
    if (sortMode === "due") d = compareUtf8Bytes(String(a.due || "9999"), String(b.due || "9999"));
    else if (sortMode === "examples") d = byCount(a.examples, b.examples, 1);
    else if (sortMode === "delivered") d = byCount(a.delivered, b.delivered, 1);
    else if (sortMode === "findings") d = byCount(a.findings, b.findings, -1);
    return d || compareUtf8Bytes(a.address || "", b.address || "");
  });
}

// The things the zone `Everything else` shows for the fragment as it stands, in its sort; `counted` as folderMatcher.
/** @param {any[]} things @param {any} app @param {boolean} [counted] */
export function visibleThings(things, app, counted = false) {
  return sortThings(things.filter(folderMatcher({ params: app.params, titles: app.titles, counted })), sortModeOf(app));
}

// The number the chip `Without example` shows: the things of the part chosen whose `examples` is 0.
/** @param {any[]} things @param {any} app @param {boolean} counted */
export function withoutExampleCount(things, app, counted) {
  if (!counted) return 0;
  const inChosenPart = folderMatcher({ params: { part: app.params.part }, titles: app.titles });
  return things.filter((/** @type {any} */ x) => inChosenPart(x) && x.examples === 0).length;
}

export function partsOf(things) {
  return things.filter((x) => x.kind === "part").map((x) => x.address).sort(compareUtf8Bytes);
}

// The kinds present, in the order of the work, never the order of their English names; a kind the page does not
// know comes last, by its label in the language of the page.
export function presentKinds(things) {
  const rank = (k) => (KIND_ORDER.indexOf(k) >= 0 ? KIND_ORDER.indexOf(k) : KIND_ORDER.length);
  return Array.from(new Set(things.map((x) => x.kind).filter(Boolean))).sort(
    (a, b) => rank(a) - rank(b) || kindLabel(a).localeCompare(kindLabel(b), getCurrentLang())
  );
}

function metaByAddress(metaRows) {
  const byAddr = new Map();
  for (const m of metaRows || []) {
    if (!m || !m.address || !m.key) continue;
    let map = byAddr.get(m.address);
    if (!map) { map = new Map(); byAddr.set(m.address, map); }
    let list = map.get(m.key);
    if (!list) { list = []; map.set(m.key, list); }
    list.push(String(m.value ?? ""));
  }
  return byAddr;
}

// The rows of a view: each thing with its title, its description and its `meta.<key>` columns, kept by the
// `where` of the view and by the words of the filter of the fragment, which look in every column.
export function filterThingsForView(things, viewDef, metaRows, titles, filterRaw) {
  const metaOf = metaByAddress(metaRows);
  let out = things.map((x) => {
    const row = Object.assign({}, x, {
      title: shownTitle(x, titles),
      description: x.description !== undefined ? x.description : (x.summary || "")
    });
    const mm = metaOf.get(x.address);
    if (mm) {
      row._metaLists = mm;
      for (const [k, vals] of mm.entries()) row["meta." + k] = vals.join(", ");
    }
    return row;
  });
  const matchKind = (k, target) => (Array.isArray(target) ? target.includes(k) : k === target);
  if (viewDef.where && typeof viewDef.where === "object") {
    if (viewDef.where.kind) out = out.filter((x) => matchKind(x.kind, viewDef.where.kind));
    if (viewDef.where.part && viewDef.where.part !== ".") {
      const p = viewDef.where.part;
      out = out.filter((x) => x.part === p || String(x.part || "").startsWith(p + "/"));
    }
    // Meta rows that were read decide the condition, none read or a read refused included (no row then passes);
    // `null` means not read, for a `find` that the server already filtered by the same meta.
    if (viewDef.where.meta && typeof viewDef.where.meta === "object" && Array.isArray(metaRows)) {
      for (const [mk, mv] of Object.entries(viewDef.where.meta)) {
        out = out.filter((x) => Boolean(x._metaLists && x._metaLists.get(mk) && x._metaLists.get(mk).includes(String(mv))));
      }
    }
  }
  const q = String(filterRaw || "").trim().toLowerCase();
  if (!q) return out;
  // The words are looked for in what a person can read in the view: the title, the description, the address, the
  // kind, the meta columns and the columns the view names; never in an inner structure of the row.
  const searched = new Set(["title", "description", "address", "kind"].concat(Array.isArray(viewDef.columns) ? viewDef.columns : []));
  const wordsOf = (row) =>
    Object.entries(row)
      .filter(([k, v]) => (searched.has(k) || k.startsWith("meta.")) && v !== null && v !== undefined && (typeof v !== "object" || Array.isArray(v)))
      .map(([, v]) => String(v))
      .join(" ")
      .toLowerCase();
  return out.filter((row) => wordsOf(row).includes(q));
}
