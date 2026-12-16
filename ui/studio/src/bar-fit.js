// The top bar never cuts a word. When its one line is too short for what it holds, the bar gives up, in this
// order and only as far as needed: the word of Search (its icon and its shortcut stay), the title of the folder
// (the heading of the screen says it), then tabs from the last one (the views and extensions, which stand last,
// before the five screens), which stand in the menu More under a heading. The tab of the screen shown is the last
// to leave. Whether the line is too short is measured on the drawn bar, after every draw
// of the chrome, when the width of the window changes and when the text font arrives.
//
// In a narrow window the tabs have a line of their own, which scrolls sideways under a shade: nothing is moved.

import { el, isNarrow } from "./dom.js";
import { t } from "./messages.js";

// The classes the style sheets read: without the word of Search, then without the title of the folder too.
const TIGHT = "chrome-tight";
const TIGHTER = "chrome-tighter";

// The children of the nav as the chrome drew them, in their order, and the nav they belong to. A new draw makes a
// new nav, and its children replace these.
let drawn = { nav: null, children: [] };

const isTab = (node) => node.hasAttribute("data-tab");
const isCurrent = (node) => node.getAttribute("aria-current") === "page";

// The boxes are measured at fractions of a pixel: scrollWidth and clientWidth are whole numbers, under which the last
// tab can lose a pixel of its edge with nothing said.
function fits(bar, nav) {
  const [first, last] = [nav.firstElementChild, nav.lastElementChild];
  if (first && last.getBoundingClientRect().right - first.getBoundingClientRect().left > nav.getBoundingClientRect().width + 0.5) return false;
  const edge = bar.getBoundingClientRect().right + 1;
  for (const child of bar.children) {
    if (child.getBoundingClientRect().right > edge) return false;
  }
  return true;
}

// A tab is drawn as a tab in the bar and as an entry in the menu: the same control, with the class of its place.
function dress(node, inMenu) {
  node.classList.toggle("nav-tab", !inMenu);
  node.classList.toggle("menu-item", inMenu);
}

// The next tab to leave the bar: the last one that is not the screen shown, and that one when it stands alone.
function nextToLeave(nav) {
  const tabs = Array.prototype.filter.call(nav.children, isTab);
  for (let i = tabs.length - 1; i >= 0; i--) if (!isCurrent(tabs[i])) return tabs[i];
  return tabs[0] || null;
}

// A divider with no tab on one of its sides divides nothing: it leaves with the tabs it stood before.
function dropLoneDividers(nav) {
  for (const node of Array.prototype.slice.call(nav.children)) {
    if (isTab(node)) continue;
    const before = node.previousElementSibling;
    const after = node.nextElementSibling;
    if (!before || !after || !isTab(before) || !isTab(after)) node.remove();
  }
}

export function fitBar() {
  if (typeof document === "undefined") return;
  const bar = document.querySelector(".chrome-bar");
  const nav = bar && bar.querySelector(".chrome-nav");
  if (!nav) return;
  if (drawn.nav !== nav) drawn = { nav, children: Array.prototype.slice.call(nav.children) };
  const focused = document.activeElement;

  // From the bar as drawn: every tab in its place, every word shown.
  bar.classList.remove(TIGHT, TIGHTER);
  for (const node of drawn.children) {
    if (isTab(node)) dress(node, false);
    nav.appendChild(node);
  }
  const moved = [];
  if (!isNarrow()) {
    if (!fits(bar, nav)) bar.classList.add(TIGHT);
    if (!fits(bar, nav)) bar.classList.add(TIGHTER);
    while (!fits(bar, nav)) {
      const tab = nextToLeave(nav);
      if (!tab) break;
      tab.remove();
      dropLoneDividers(nav);
      moved.push(tab);
    }
  }

  // The tabs that left stand in the menu when it is open, in the order of the bar; closed, the menu holds them.
  const host = bar.querySelector(".menu-tabs");
  if (host) {
    const inOrder = drawn.children.filter((node) => moved.indexOf(node) >= 0);
    for (const node of inOrder) dress(node, true);
    const heading = inOrder.length > 0 ? [el("p", { class: "menu-label menu-tabs-label" }, t("S.chrome.more_screens"))] : [];
    host.replaceChildren(...heading, ...inOrder);
  }
  // A control that was moved while it had the focus keeps it.
  if (focused && focused !== document.activeElement && focused.isConnected && typeof focused.focus === "function") focused.focus();
  if (isNarrow()) showCurrentTab(nav);
}

// In a narrow window the tabs scroll in their own line: the tab of the screen shown is scrolled into it, whole, clear
// of the padding under the shades. Only the line scrolls, never the page.
function showCurrentTab(nav) {
  const current = nav.querySelector('[aria-current="page"]');
  if (!current) return;
  const box = nav.getBoundingClientRect();
  const style = getComputedStyle(nav);
  const from = box.left + parseFloat(style.paddingLeft || "0");
  const to = box.right - parseFloat(style.paddingRight || "0");
  const tab = current.getBoundingClientRect();
  if (tab.right > to) nav.scrollLeft += tab.right - to;
  else if (tab.left < from) nav.scrollLeft -= from - tab.left;
}
