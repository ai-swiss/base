// The pill that names the kind of a thing, and the legend of the pill styles.

import { el } from "../dom.js";
import { hasShowFlag } from "../fragment.js";
import { t, kindLabel, kindFamily } from "../messages.js";
import { toggleShow } from "../navigation.js";

export function renderKindPill(kind) {
  return el("span", { class: "pill pill-" + kindFamily(kind) }, kindLabel(kind));
}

export function renderPillLegend(app) {
  const isOpen = hasShowFlag(app.params, "legend");
  const wrap = el("div", { class: "legend-wrap" });
  const btn = el(
    "button",
    {
      type: "button",
      // The same round "?" as every other help of the page; the panel opens under the row.
      class: "help-tip-btn",
      "data-el": "pill-legend-trigger",
      "aria-label": t("S.legend.label"),
      "aria-expanded": isOpen ? "true" : "false",
      // The panel exists only while open: the button names it then, and Escape closes it.
      "aria-controls": isOpen ? "pill-legend-panel" : null,
      onClick: () => toggleShow("legend")
    },
    el("span", { class: "help-tip-glyph", "aria-hidden": "true" }, t("S.legend.trigger"))
  );
  wrap.appendChild(btn);

  if (isOpen) {
    const panel = el(
      "div",
      { class: "legend-panel", id: "pill-legend-panel", "data-el": "pill-legend-panel", role: "region", "aria-label": t("S.legend.label") },
      el(
        "div",
        { class: "legend-row", "data-el": "pill-legend-solid" },
        el("span", { class: "pill pill-solid" }, kindLabel("table")),
        el("span", {}, t("S.legend.solid"))
      ),
      el(
        "div",
        { class: "legend-row", "data-el": "pill-legend-dashed" },
        el("span", { class: "pill pill-dashed" }, kindLabel("rule")),
        el("span", {}, t("S.legend.dashed"))
      ),
      el(
        "div",
        { class: "legend-row", "data-el": "pill-legend-plain" },
        el("span", { class: "pill pill-plain" }, kindLabel("information")),
        el("span", {}, t("S.legend.plain"))
      )
    );
    wrap.appendChild(panel);
  }
  return wrap;
}
