// The zone `What this folder knows how to do` of the Folder: its ways of working, followed only or not, kept by the part
// and the filter of the fragment, under a heading per part when they come from several. The kinds of the fragment
// are those of the list under it, and leave this zone as it is.

import { el } from "../dom.js";
import { compareUtf8Bytes } from "../text.js";
import { t } from "../messages.js";
import { declareRegions, region } from "../render.js";
import { copyPromptButton } from "../components/copy-prompt.js";
import { thingName } from "../components/thing-anchor.js";
import { renderThingCard } from "./folder-cards.js";
import { folderMatcher } from "./folder-filter.js";
import { countsRead, isWay, pagesToWriteOf, startTitleOf, thingsOf } from "./folder-model.js";

declareRegions("folder.ways");

// The room a part takes on a wide window, by its number of cards (one, two, three or more), so that two small parts
// share a line.
const GROUP_ROOM = ["", "part-group-1", "part-group-2", "part-group-3"];

// The ways grouped by part once, in the order of the parts.
function waysByPart(ways) {
  const byPart = new Map();
  for (const w of ways) {
    const part = w.part || ".";
    if (!byPart.has(part)) byPart.set(part, []);
    byPart.get(part).push(w);
  }
  return Array.from(byPart.keys())
    .sort(compareUtf8Bytes)
    .map((part) => [part, byPart.get(part)]);
}

function renderPartGroup(address, inPart, app) {
  return el(
    "div",
    { class: "part-group " + GROUP_ROOM[Math.min(inPart.length, 3)] },
    el(
      "h3",
      { class: "part-group-head" },
      thingName(address, app.titles, "part"),
      " ",
      el("span", { class: "part-group-count muted" }, t("S.folder.part_group_count", { n: inPart.length }))
    ),
    el("div", { class: "card-grid" }, inPart.map((w) => renderThingCard(w, app, { underPartHeading: true })))
  );
}

function renderWayCards(ways, app) {
  const groups = waysByPart(ways);
  if (groups.length <= 1) {
    return el("div", { class: "card-grid", "data-el": "folder-ways-cards" }, ways.map((w) => renderThingCard(w, app)));
  }
  return el(
    "div",
    { class: "part-groups", "data-el": "folder-ways-cards" },
    groups.map(([address, inPart]) => renderPartGroup(address, inPart, app))
  );
}

// A folder with no way of working yet offers the prompt that asks an assistant to shape one: the one action of the
// zone, filled unless the pages behind the folder hold the filled button of the screen (folder-attention.js).
function renderNoWays(state, app) {
  return el(
    "div",
    { class: "card", "data-el": "folder-ways-empty" },
    el("p", {}, t("S.folder.ways_empty")),
    copyPromptButton(startTitleOf(state, app.activeRootName()), { filled: pagesToWriteOf(state.checkEnv).length === 0 })
  );
}

function renderWaysBody(state, app) {
  const allWays = thingsOf(state.findEnv).filter(isWay);
  const ways = allWays.filter(folderMatcher({ params: { ...app.params, kinds: "" }, titles: app.titles, counted: countsRead(state.findEnv) }));
  if (ways.length > 0) return renderWayCards(ways, app);
  if (allWays.length > 0) return el("p", { class: "muted" }, t("S.folder.view_empty"));
  return renderNoWays(state, app);
}

export function renderWays(state, app) {
  const body = () => [el("h2", {}, t("S.folder.zone.ways")), renderWaysBody(state, app)];
  return region("folder.ways", el("section", { class: "zone", "data-el": "folder-zone-ways" }), body);
}
