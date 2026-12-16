// What only a measure of the drawn page can decide: whether a table is wider than its box, and whether a panel
// that opens under a control would leave the screen.

import { t } from "./messages.js";

// A table wider than its box scrolls inside it. Such a box is a named region that the keyboard reaches. Its name
// says what the table holds: the name its screen gives it (`data-region-label`), else the heading of its section,
// and only where neither exists the words that say it scrolls. A box that fits again loses what this function gave
// it (marked by `data-scroll-named`), never a name its screen set.
export function markScrollRegions(root) {
  for (const box of root.querySelectorAll(".table-scroll")) {
    if (box.scrollWidth > box.clientWidth + 1) {
      box.setAttribute("tabindex", "0");
      box.setAttribute("role", "region");
      if (!box.getAttribute("aria-label")) {
        const own = (box.getAttribute("data-region-label") || "").trim();
        const section = box.closest("section, .card, details");
        const heading = section && section.querySelector("h1, h2, h3, summary");
        box.setAttribute("aria-label", own || (heading ? heading.textContent.trim() : "") || t("S.chrome.table_scroll"));
        box.setAttribute("data-scroll-named", "");
      }
    } else if (box.getAttribute("role") === "region") {
      box.removeAttribute("tabindex");
      box.removeAttribute("role");
      if (box.hasAttribute("data-scroll-named")) {
        box.removeAttribute("aria-label");
        box.removeAttribute("data-scroll-named");
      }
    }
  }
}

// A panel that opens under a control stays on the screen. Its place of the style sheet (aligned on the right of its
// control) holds while it fits; where it would start left of the screen or end right of it, it is moved by what
// it overflows, so that it keeps a margin from each edge of the window.
export function placePopovers() {
  for (const panel of document.querySelectorAll(".popover-panel")) {
    panel.style.left = "";
    panel.style.right = "";
    const rect = panel.getBoundingClientRect();
    const width = window.innerWidth || document.documentElement.clientWidth;
    let shift = 0;
    if (rect.left < 8) shift = 8 - rect.left;
    else if (rect.right > width - 8) shift = width - 8 - rect.right;
    if (shift !== 0) {
      const anchor = panel.offsetParent || panel.parentElement;
      panel.style.right = "auto";
      panel.style.left = Math.round(rect.left + shift - anchor.getBoundingClientRect().left) + "px";
    }
  }
}
