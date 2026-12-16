// Where the focus goes when the control that had it is drawn again or when a dialog closes. A control is found
// again by a key (its `data-el` and its rank among the controls of that `data-el`), never by the node itself,
// since a redraw replaces the node.

const HEADING = "h1:not(.sr-only), h2:not(.sr-only)";

// The key of a control: its `data-el` and rank; else, for a "?" button or a chip of a filter, its rank among those
// of the page, which a redraw draws in the same order. Null for any other control.
export function focusKey(node) {
  if (!node || typeof document === "undefined" || node === document.body) return null;
  const id = node.getAttribute && node.getAttribute("data-el");
  if (id && !/['\\]/.test(id)) {
    const selector = "[data-el='" + id + "']";
    return { selector, rank: Math.max(0, Array.prototype.indexOf.call(document.querySelectorAll(selector), node)) };
  }
  const classes = node.classList;
  for (const cls of ["help-tip-btn", "filter-chip"]) {
    if (classes && classes.contains(cls)) {
      return { selector: "." + cls, rank: Array.prototype.indexOf.call(document.querySelectorAll("." + cls), node) };
    }
  }
  return null;
}

export function findByKey(key) {
  if (!key || key.rank < 0 || typeof document === "undefined") return null;
  return document.querySelectorAll(key.selector)[key.rank] || null;
}

// The heading of the screen, made focusable; the main region when the screen has none.
export function screenHeading() {
  const main = document.getElementById("main");
  const target = (main && (main.querySelector(HEADING) || main.querySelector("h1, h2"))) || main;
  if (target && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  return target;
}

// The heading of a section of the screen, by the `data-el` of the section, made focusable; the heading of the screen
// when the section is not drawn.
/** @param {string} dataEl */
export function sectionHeading(dataEl) {
  const section = document.querySelector("[data-el='" + dataEl + "']");
  const heading = section && section.querySelector(HEADING);
  if (!heading) return screenHeading();
  if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
  return heading;
}

// Gives the focus back after a dialog closes: to the control that opened it, or, when a redraw drew a new one, to
// the control its key finds; with neither, to the heading of the screen. Never to the body of the page.
export function focusBack(node, key) {
  if (typeof document === "undefined") return;
  let target = node && document.body.contains(node) ? node : null;
  if (!target) target = findByKey(key);
  if (!target && node && node.getAttribute && node.getAttribute("data-el")) {
    target = document.querySelector("[data-el='" + node.getAttribute("data-el") + "']");
  }
  if (!target) target = screenHeading();
  if (target && typeof target.focus === "function") target.focus();
}

// The control that has the focus now, with its key, for a dialog that will give it back.
export function currentOpener() {
  const active = typeof document !== "undefined" ? document.activeElement : null;
  const node = active && active !== document.body ? active : null;
  return { node, key: focusKey(node) };
}
