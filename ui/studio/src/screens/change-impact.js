// What the change printed does beyond its lines, read from the reach block of the print (Part 1, I.5.7): the files
// it writes, the needs it changes, the rules each delivery target gains and loses, the things it moves, the error
// findings it adds or clears, and the references it spells again.

import { el } from "../dom.js";
import { t } from "../messages.js";

/** @param {any} v @returns {any[]} */
const list = (v) => (Array.isArray(v) ? v : []);
/** @param {any} rows @param {string} key */
const sumOf = (rows, key) => list(rows).reduce((a, r) => a + list(r && r[key]).length, 0);
/** A member that is an object, else an empty one. @param {any} v @returns {any} */
const objectOr = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});

/** @param {any} result @param {any} edits @returns {string[]} */
export function impactItems(result, edits) {
  /** @type {string[]} */
  const items = [];
  const count = (/** @type {string} */ key, /** @type {number} */ n) => {
    if (n > 0) items.push(t(key, { n }));
  };
  const things = result.things && typeof result.things === "object" ? result.things : {};
  const findings = objectOr(result.findings);
  // A new title gives a heading a new address: what it delivered is lost at the old address and gained at the new
  // one. When the change sets a title, adds and removes a thing, and gains as many deliveries as it loses, the two
  // counts are one move, said in one line; gains and losses that differ are counted as they are.
  const setsTitle = (edits || []).some((/** @type {any} */ ed) => ed && !Array.isArray(ed) && ed.op === "set_field" && ed.token === "title");
  const gained = sumOf(result.reach, "gained");
  const lost = sumOf(result.reach, "lost");
  const titleMoves = setsTitle && list(things.added).length > 0 && list(things.removed).length > 0;
  count("S.change.impact.files", list(result.files).length);
  count("S.change.impact.need", list(result.needs).length);
  if (titleMoves && gained === lost) {
    count("S.change.impact.title_moves", gained);
  } else {
    count("S.change.impact.gained", gained);
    count("S.change.impact.lost", lost);
  }
  count("S.change.impact.findings_new", list(findings.gained).length);
  count("S.change.impact.findings_gone", list(findings.gone).length);
  count("S.change.impact.moved", list(things.moved).length);
  if (titleMoves && gained !== lost) items.push(t("S.change.impact.title_address"));
  const refs = result.references && typeof result.references === "object" ? result.references : {};
  count("S.change.impact.references", Number(refs.rewritten) || 0);
  return items;
}

/** @param {any} result @param {any} edits */
export function renderImpact(result, edits) {
  const items = impactItems(result, edits);
  return el(
    "section",
    { class: "card change-impact" },
    el("h2", {}, t("S.change.impact_title")),
    items.length > 0 ? el("ul", { class: "impact-list" }, items.map((/** @type {string} */ x) => el("li", {}, x))) : el("p", { class: "muted" }, t("S.change.impact.none"))
  );
}
