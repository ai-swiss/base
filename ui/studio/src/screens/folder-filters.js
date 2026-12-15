// The controls of the Folder that choose what is shown: the chips of parts and kinds and the chip `Without example`
// in the side column, and the toolbar (filter, sort, layout). Each writes a key of the fragment; the regions
// that draw that key are named by `viewRegions` in folder.js.
//
// The filter field and the sort select are drawn once per draw of the zone and never by a key they write: the
// field keeps its node, its caret and its IME composition while the person types.

import { el } from "../dom.js";
import { kindLabel, t } from "../messages.js";
import { app as page } from "../state.js";
import { changedKeys, drawOnlyRegions, updateParams } from "../navigation.js";
import { declareRegions, invalidate, redraw, region } from "../render.js";
import { thingName } from "../components/thing-anchor.js";
import { partsOf, presentKinds, selectedKinds, sortModeOf, withoutExampleCount } from "./folder-filter.js";
import { countsRead, isWay, thingsOf } from "./folder-model.js";

declareRegions("folder.filters", "folder.layout");

const SORTS = ["address", "due", "examples", "delivered", "findings"];

// A chip of the side panel changes the fragment. When that change loads the screen again instead of drawing it
// from what it holds, the panel of a narrow screen that was open opens again, so the chip keeps the focus instead
// of vanishing under a closed panel.
//
// The chip also keeps its place on the screen: the zone of the ways, above the panel, is kept by the same part and
// kinds and may grow or shrink. The panel is drawn now, and the chip, found again in the panel by its key, is
// scrolled back to where it was. The flag that keeps the panel open is set only for a change that loads the screen,
// the one reader of the flag: a change drawn from what the screen holds leaves no flag behind.
function setFilterKey(app, state, params, ev) {
  const chipNode = ev.currentTarget;
  const key = chipNode.getAttribute("data-chip");
  const top = chipNode.getBoundingClientRect().top;
  const loads = drawOnlyRegions(changedKeys(page.params, Object.assign({}, page.params, params))) === null;
  app.keepFolderFiltersOpen = loads && state.mobileFilterOpen === true;
  updateParams(params);
  redraw("folder.filters");
  const panel = document.querySelector('[data-el="folder-sidebar"]');
  const again = panel && key !== null ? Array.prototype.find.call(panel.querySelectorAll(".filter-chip"), (c) => c.getAttribute("data-chip") === key) : null;
  if (again) window.scrollBy(0, again.getBoundingClientRect().top - top);
}

// `key` names the chip among those of the panel ("part:<address>", "kind:<kind>", "part:", "kind:", "lacks:example").
function chip(key, active, label, onClick) {
  return el("button", { type: "button", class: "filter-chip", "data-chip": key, "aria-pressed": active ? "true" : "false", onClick }, label);
}

function renderPartChips(parts, state, app) {
  const active = app.params.part || "";
  return el(
    "div",
    { class: "filter-group", "data-el": "folder-parts-list" },
    el("h3", {}, t("S.folder.parts")),
    chip("part:", !active, t("S.folder.all_parts"), (ev) => setFilterKey(app, state, { part: "" }, ev)),
    parts.map((part) =>
      chip("part:" + part, active === part, thingName(part, app.titles, "part"), (ev) => setFilterKey(app, state, { part: active === part ? "" : part }, ev))
    )
  );
}

// The one chip under the kinds that keeps the things no example tests, in zones 2 and 4; absent when there is none
// in the part chosen, or when no count was read.
/** @param {any} state @param {any} app */
function lacksChip(state, app) {
  const n = withoutExampleCount(thingsOf(state.findEnv), app, countsRead(state.findEnv));
  if (n === 0) return null;
  const active = app.params.lacks === "example";
  return chip("lacks:example", active, t("S.folder.lacks_example", { n }), (/** @type {any} */ ev) => setFilterKey(app, state, { lacks: active ? "" : "example" }, ev));
}

// As for the parts, the first chip is the whole: no kind chosen.
function renderKindChips(kinds, state, app) {
  const chosen = selectedKinds(app);
  const toggle = (k, ev) => {
    const next = new Set(chosen);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setFilterKey(app, state, { kinds: Array.from(next).join(",") }, ev);
  };
  return el(
    "div",
    { class: "filter-group", "data-el": "folder-kinds-list" },
    el("h3", {}, t("S.folder.kinds")),
    chip("kind:", chosen.size === 0, t("S.folder.all_kinds"), (ev) => setFilterKey(app, state, { kinds: "" }, ev)),
    kinds.map((k) => chip("kind:" + k, chosen.has(k), kindLabel(k), (ev) => toggle(k, ev))),
    lacksChip(state, app)
  );
}

function setPanelOpen(sidebar, trigger, open) {
  sidebar.className = "folder-sidebar" + (open ? " folder-sidebar-open" : "");
  trigger.setAttribute("aria-expanded", open ? "true" : "false");
}

// The button that opens the side panel on a narrow screen, and the panel. The region of the panel also sets
// whether it is open, on the panel and on its button, so a click on the button draws the panel alone.
export function renderFilterPanel(state, app) {
  const toggle = () => {
    state.mobileFilterOpen = !state.mobileFilterOpen;
    invalidate("folder.filters");
  };
  const trigger = el(
    "button",
    { type: "button", class: "btn filter-trigger", "data-el": "folder-filter-toggle-mobile", "aria-expanded": state.mobileFilterOpen ? "true" : "false", onClick: toggle },
    t("S.folder.filter_btn")
  );
  const sidebar = el("aside", {
    class: "folder-sidebar" + (state.mobileFilterOpen ? " folder-sidebar-open" : ""),
    "data-el": "folder-sidebar"
  });
  region("folder.filters", sidebar, () => {
    setPanelOpen(sidebar, trigger, state.mobileFilterOpen === true);
    const things = thingsOf(state.findEnv);
    const parts = partsOf(things);
    // The kinds are those of the list beside the column; the ways of working have their own zone.
    const kinds = presentKinds(things.filter((x) => !isWay(x)));
    return [parts.length > 1 ? renderPartChips(parts, state, app) : null, kinds.length > 0 ? renderKindChips(kinds, state, app) : null];
  });
  return { trigger, sidebar };
}

function renderSortSelect(app) {
  const mode = sortModeOf(app);
  return el(
    "select",
    { class: "select", id: "folder-sort-select", "data-el": "folder-sort-select", onChange: (ev) => updateParams({ sort: ev.target.value }) },
    SORTS.map((value) => el("option", { value, selected: mode === value }, t("S.folder.sort." + value)))
  );
}

function renderLayoutButtons(app) {
  const mode = app.params.layout || "cards";
  const seg = (value) =>
    el(
      "button",
      {
        type: "button",
        class: "seg-btn",
        "aria-pressed": mode === value ? "true" : "false",
        "data-el": "folder-layout-" + value,
        onClick: () => updateParams({ layout: value })
      },
      t("S.folder.layout." + value)
    );
  return [seg("cards"), seg("table")];
}

// The filter field and the sort select stay the same nodes while the results are drawn again; when the fragment
// changes under them (the history of the browser), the results region brings them to its values.
export function syncToolbar(toolbar, app) {
  const field = toolbar.field;
  const wanted = app.params.filter || "";
  if (field.value !== wanted && document.activeElement !== field) field.value = wanted;
  const asked = sortModeOf(app);
  // A sort the select does not offer (a column of a view) shows its first option, as the browser draws it.
  const mode = SORTS.includes(asked) ? asked : SORTS[0];
  if (toolbar.sort.value !== mode && document.activeElement !== toolbar.sort) toolbar.sort.value = mode;
}

// `count` is the region of the count, drawn by the results.
export function renderToolbar(app, count) {
  const field = el("input", {
    type: "search",
    id: "folder-filter-input",
    class: "input",
    "data-el": "folder-filter-input",
    "aria-label": t("S.folder.filter_placeholder"),
    placeholder: t("S.folder.filter_placeholder"),
    value: app.params.filter || "",
    onInput: (ev) => updateParams({ filter: ev.target.value })
  });
  const sort = renderSortSelect(app);
  // The sort says its name on the screen ("Sort: Address"), not only to a screen reader.
  const sortField = el("label", { class: "sort-field", for: "folder-sort-select" }, el("span", { class: "sort-field-label" }, t("S.folder.sort_label")), sort);
  const layout = el("div", { class: "segmented", role: "group", "aria-label": t("S.folder.layout_label") });
  region("folder.layout", layout, () => renderLayoutButtons(app));
  return { node: el("div", { class: "toolbar" }, field, sortField, layout, count), field, sort };
}
