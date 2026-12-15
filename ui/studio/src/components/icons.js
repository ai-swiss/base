// The marks the page draws itself: the AI Swiss mark, and the icons. An icon is an inline SVG that takes the
// colour of the text around it and is hidden from a screen reader: the words beside it say what it means. The
// text font has no arrow, triangle or spark, so the page draws those as icons and never as characters.

import { el } from "../dom.js";

// The name of the SVG namespace: an identifier, from which nothing is fetched. The checks for external addresses
// in the built page set this one name aside, and it alone.
const SVG_NS = "http://www.w3.org/2000/svg";

// Each icon as the `d` of its paths, drawn as strokes on the grid of the `viewBox` set below.
const PATHS = {
  "arrow-left": ["M13 8H3", "M7 4 3 8l4 4"],
  "arrow-right": ["M3 8h10", "M9 4l4 4-4 4"],
  "chevron-down": ["M4 6l4 4 4-4"],
  "chevron-right": ["M6 4l4 4-4 4"],
  close: ["M4 4l8 8", "M12 4l-8 8"],
  copy: ["M6 6h7v7H6z", "M10 6V3H3v7h3"],
  lock: ["M4 7.5h8v6H4z", "M5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5"],
  more: ["M3.5 8h.01", "M8 8h.01", "M12.5 8h.01"],
  search: ["M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10z", "M14 14l-3.4-3.4"],
  spark: ["M8 1.5l1.6 4.9 4.9 1.6-4.9 1.6L8 14.5l-1.6-4.9-4.9-1.6 4.9-1.6z"]
};

export function icon(name) {
  const paths = PATHS[name];
  if (!paths) throw new Error('no icon "' + name + '" among ' + Object.keys(PATHS).join(", "));
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}

export function renderAiSwissMark() {
  return el(
    "span",
    { class: "ai-swiss-badge", "aria-hidden": "true" },
    el("span", { class: "ai-swiss-glyph" }),
    el("span", { class: "ai-swiss-word" }, "AI SWISS")
  );
}
