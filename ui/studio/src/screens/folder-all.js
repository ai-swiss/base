// The zone `Everything else` of the Folder: every thing the zone of the ways does not show, with the legend of
// the pills, the side column of parts and kinds, the toolbar, the count, and the things the fragment keeps, as cards
// or as a table.

import { el } from "../dom.js";
import { t } from "../messages.js";
import { declareRegions, region } from "../render.js";
import { renderPillLegend } from "../components/pills.js";
import { renderThingCard, renderThingsTable } from "./folder-cards.js";
import { visibleThings } from "./folder-filter.js";
import { renderFilterPanel, renderToolbar, syncToolbar } from "./folder-filters.js";
import { countsRead, isWay, thingsOf } from "./folder-model.js";

declareRegions("folder.legend", "folder.count", "folder.results");

// Below this many things the list is read at a glance: no filter, sort, layout or side column is drawn.
const FEW = 6;

// What the zone above already shows as cards is not listed a second time here, nor the folder itself, whose title
// heads the screen.
function otherThings(state) {
  return thingsOf(state.findEnv).filter((x) => !isWay(x) && !(x.kind === "part" && x.address === "."));
}

function countText(state, app) {
  const all = otherThings(state);
  const shown = visibleThings(all, app, countsRead(state.findEnv)).length;
  // No thing shown is said once, by the sentence of the results: the count stays empty then (program §5.10).
  if (shown === 0) return "";
  return shown === all.length ? t("S.folder.count_all", { n: all.length }) : t("S.folder.count_filtered", { shown, n: all.length });
}

function renderResults(state, app) {
  const shown = visibleThings(otherThings(state), app, countsRead(state.findEnv));
  if (shown.length === 0) return el("p", { class: "muted" }, t("S.folder.view_empty"));
  if ((app.params.layout || "cards") === "table") return renderThingsTable(shown, app);
  return el("div", { class: "card-grid" }, shown.map((item) => renderThingCard(item, app)));
}

export function renderAllZone(state, app) {
  const legend = region("folder.legend", el("div", { "data-region": "folder.legend" }), () => renderPillLegend(app));
  const count = region("folder.count", el("span", { class: "count-badge", "data-el": "folder-count" }), () => countText(state, app));
  const toolbar = renderToolbar(app, count);
  const results = region("folder.results", el("div", { class: "folder-results", "data-el": "folder-results-list" }), () => {
    syncToolbar(toolbar, app);
    return renderResults(state, app);
  });
  const panel = renderFilterPanel(state, app);
  const few = otherThings(state).length < FEW;
  return el(
    "section",
    { class: "zone", "data-el": "folder-zone-all" },
    el("div", { class: "zone-head" }, el("h2", {}, t("S.folder.zone.all")), legend),
    few ? null : panel.trigger,
    el("div", { class: "folder-split" }, few ? null : panel.sidebar, el("div", { class: "folder-main" }, few ? null : toolbar.node, results))
  );
}
