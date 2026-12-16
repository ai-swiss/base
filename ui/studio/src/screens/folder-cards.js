// A thing of the Folder as a card, or as a row of the table. A card is one link to its thing, its title, which
// takes a click anywhere on the card; `Try` stands beside that link, never inside it.

import { addressNodes, el } from "../dom.js";
import { localDate, t } from "../messages.js";
import { navigate } from "../navigation.js";
import { isExportMode } from "../recorded.js";
import { cardTitleAndSubtitle, shownTitle } from "../titles.js";
import { renderKindPill } from "../components/pills.js";
import { thingAnchor } from "../components/thing-anchor.js";

// `Try` opens with the thing chosen: a walk for a way of working, a row for a table, a call for a tool.
function quickTryButton(item, app) {
  const canTry = !isExportMode() && (item.kind === "way of working" || item.kind === "table" || item.kind === "tool");
  if (!canTry) return null;
  const onClick = () => {
    if (item.kind === "way of working") app.tryPrefill = { mode: "walk", query: item.address };
    else if (item.kind === "table") app.tryPrefill = { mode: "row", query: item.address, values: "" };
    else app.tryPrefill = { mode: "tool", address: item.address, values: [] };
    navigate("try", {});
  };
  return el("button", { type: "button", class: "btn btn-sm thing-card-try", onClick }, t("S.folder.card.try"));
}

// The counts that are neither null nor zero.
function cardCounts(item) {
  const counts = [];
  if (typeof item.delivered === "number" && item.delivered > 0) {
    const base = item.kind === "way of working" ? "S.folder.card.receives" : "S.folder.card.delivered";
    counts.push(t(base, { n: item.delivered }));
  }
  if (typeof item.examples === "number" && item.examples > 0) counts.push(t("S.folder.card.examples", { n: item.examples }));
  if (typeof item.due === "string" && item.due) counts.push(t("S.folder.due_date_only", { date: localDate(item.due) }));
  return counts;
}

function cardLink(item, title, app) {
  return thingAnchor(item.address, app, { class: "thing-card-link" + (title === item.address ? " mono" : "") }, title);
}

// A way of working that is followed only (the `not-offered` lines of the facts) is proposed for no task: its card
// says so beside its pill, as a mark of the way of working and never as another kind.
function followedOnlyMark(item) {
  return item.followedOnly ? el("span", { class: "badge-code", "data-el": "folder-card-followed-only" }, t("S.folder.followed_only")) : null;
}

// A card: its pill, the mark followed only and its part, its shown title (the `title` field, else the description of a rule, a passage, a
// table or a tool, else the `Use when` text of a way of working, else the address), its description when it says
// more than the title, and its counts. `underPartHeading`: the card stands under the heading of its part, which
// already names it.
export function renderThingCard(item, app, { underPartHeading = false } = {}) {
  const hidePart = underPartHeading;
  const { title, when, summary } = cardTitleAndSubtitle(item, app.titles);
  const counts = cardCounts(item);
  const partLabel =
    !hidePart && item.part && item.part !== "." && item.kind !== "part"
      ? el("span", { class: "thing-card-part" }, shownTitle({ address: item.part, kind: "part" }, app.titles))
      : null;
  return el(
    "article",
    { class: "thing-card" },
    el("div", { class: "thing-card-top" }, el("span", {}, renderKindPill(item.kind), item.followedOnly ? " " : null, followedOnlyMark(item)), partLabel),
    el("h3", {}, cardLink(item, title, app)),
    when ? el("p", { class: "thing-card-text" }, el("strong", {}, t("S.folder.when_prefix") + " "), when) : null,
    summary ? el("p", { class: "thing-card-text" }, summary) : null,
    counts.length ? el("p", { class: "thing-card-counts" }, counts.join(" · ")) : null,
    quickTryButton(item, app)
  );
}

// The table layout: one row per thing, its title a real link with its address under it (an address breaks at its
// slashes and hashes only, so a narrow window stacks it instead of cutting it letter by letter), then its kind. A
// click anywhere on the row opens the thing too, as a convenience; the link is what a keyboard and a screen reader
// meet.
export function renderThingsTable(items, app) {
  const head = el(
    "thead",
    {},
    el("tr", {}, el("th", { scope: "col" }, t("S.folder.col.title")), el("th", { scope: "col" }, t("S.folder.col.kind")))
  );
  const rows = items.map((item) => {
    const title = shownTitle(item, app.titles);
    return el(
      "tr",
      {
        class: "clickable-row",
        onClick: (ev) => {
          if (ev.target && typeof ev.target.closest === "function" && ev.target.closest("a")) return;
          navigate("thing", { at: item.address, tab: "text" });
        }
      },
      el(
        "td",
        { class: "thing-row-title" },
        thingAnchor(item.address, app, { class: "thing-row-link" }, title),
        title !== item.address ? el("span", { class: "thing-row-address mono muted" }, ...addressNodes(item.address)) : null
      ),
      el("td", {}, renderKindPill(item.kind))
    );
  });
  return el("div", { class: "table-scroll" }, el("table", { class: "data-table things-table" }, head, el("tbody", {}, rows)));
}
