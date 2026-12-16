// The drawer of a thing-drawer extension: a panel docked at the right edge of the window, beside the Thing it is
// opened on. It lives in the drawer of the shell, outside the screen, so nothing the screen draws again touches
// its frame: the frame is made when the drawer opens, when the thing shown changes, and after the frames were
// unmounted (extensions.js), and at no other time. Once open it stays open from one thing to the next.

import { icon } from "../components/icons.js";
import { el } from "../dom.js";
import { renderExtensionFrame } from "../extensions.js";
import { t, labelOf } from "../messages.js";
import { isExportMode } from "../recorded.js";
import { invalidate, redraw } from "../render.js";
import { app } from "../state.js";

// The regions this module draws or asks for are declared where they are defined: `drawer` by shell.js,
// `thing.header` by thing.js.

// The class of the document while the drawer is docked: the page leaves it its room (shell.css).
const DOCKED = "drawer-docked";
const BUTTON = "[data-el='thing-btn-ext-drawer']";

export function drawerExtension(state) {
  return (state.config.extensions || []).find((e) => e.slot === "thing-drawer") || null;
}

// The drawer shows on a Thing that names an address, while the person has it open.
function shownOn(state) {
  return state.screen === "thing" && state.thingDrawerOpen && Boolean(state.params.at) && !state.params.ext && !isExportMode();
}

// Opens or closes the drawer. Closed, the focus goes back to its button; opened, it goes to the drawer, whose frame
// the Tab key then enters.
export function toggleThingDrawer(open) {
  app.thingDrawerOpen = open === undefined ? !app.thingDrawerOpen : Boolean(open);
  redraw("drawer");
  invalidate("thing.header");
  const target = app.thingDrawerOpen ? document.getElementById("thing-ext-drawer") : document.querySelector(BUTTON);
  if (target) target.focus();
}

// Docked, the drawer stands under the top bar, whose height follows the window (its tabs wrap when it is narrow, and
// several roots add a selector): the bottom of the bar is measured when the drawer is drawn and when the window
// changes, and given to the style sheet.
function placeUnderChrome() {
  const header = document.querySelector("[data-el='chrome-header']");
  document.documentElement.style.setProperty("--chrome-bottom", (header ? Math.round(header.getBoundingClientRect().height) : 0) + "px");
}

if (typeof window !== "undefined") {
  window.addEventListener("resize", () => {
    if (document.documentElement.classList.contains(DOCKED)) placeUnderChrome();
  });
}

// What the drawer of the shell holds beside a Thing: the head (the label of the extension, Close) and its frame.
export function renderThingDrawer(state) {
  const ext = drawerExtension(state);
  const shown = Boolean(ext) && shownOn(state);
  document.documentElement.classList.toggle(DOCKED, shown);
  if (!shown) return null;
  placeUnderChrome();
  const label = labelOf(ext);
  return el(
    "section",
    { class: "thing-ext-drawer", id: "thing-ext-drawer", "data-el": "thing-ext-drawer", "aria-label": label, tabIndex: "-1" },
    el(
      "header",
      { class: "drawer-head" },
      el("h2", {}, label),
      el(
        "button",
        { type: "button", class: "btn btn-ghost btn-icon", "data-el": "thing-ext-drawer-close", "aria-label": t("S.chrome.close"), onClick: () => toggleThingDrawer(false) },
        icon("close")
      )
    ),
    el("div", { class: "drawer-body" }, renderExtensionFrame(ext, { screen: "thing", address: state.params.at }, { labelled: false, fill: true }))
  );
}
