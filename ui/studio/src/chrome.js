// The top bar, one line: the marks and the title of the folder (or the selector of roots), the tabs of the screens,
// then Search, the health chip with its panel, the Read-only mark and the menu More (language, theme, Reload, and on
// Page 0, which has no tabs, Docs). In a narrow window the tabs take a second line, and Search and the menu are
// drawn as their icons, so that the first line always has room for the name of the product. The tabs a wide bar has
// no room for stand in the menu too: bar-fit.js moves them there once the bar is drawn.

import { el, isNarrow } from "./dom.js";
import { buildShareLink } from "./fragment.js";
import { t, hasMessage, getAvailableLangs, labelOf } from "./messages.js";
import { navigate, reload, updateParams } from "./navigation.js";
import { closeGuide, openGuide, openPalette } from "./overlays.js";
import { isExportMode } from "./recorded.js";
import { invalidate, redraw } from "./render.js";
import { getBaselineDigest } from "./state.js";
import { renderHelpTip } from "./components/help-tip.js";
import { icon, renderAiSwissMark } from "./components/icons.js";
import { copyAndSay } from "./components/toast.js";

// The tabs of the screens, in their order. `shown` hides a tab the server does not offer. Every `data-el` of the
// page is spelt whole where it is given, so that the register of elements can be held against the source.
const TABS = [
  { "data-el": "tab-folder", screen: "folder", label: "S.chrome.tab.folder", active: (app) => (app.screen === "folder" || app.screen === "thing") && !app.params.view && !app.params.ext },
  { "data-el": "tab-try", screen: "try", label: "S.chrome.tab.try" },
  { "data-el": "tab-runs", screen: "runs", label: "S.chrome.tab.runs", shown: (app) => app.tools.has("runs") },
  { "data-el": "tab-change", screen: "change", label: "S.chrome.tab.change", drafts: true },
  { "data-el": "tab-docs", screen: "docs", label: "S.chrome.tab.docs" }
];

function onPage0(app) {
  return Boolean(app.screen === "folder" && app.screenState && app.screenState.page0);
}

// `data-tab` tells a tab from the divider of the row, in the bar as in the menu More.
function renderNavTab(app, attrs, active, go, ...children) {
  const onClick = () => {
    if (app.menuOpen || app.healthPopoverOpen) {
      closePanels(app);
      invalidate("chrome");
    }
    go();
  };
  return el("button", Object.assign({ type: "button", class: "nav-tab", "data-tab": "", "aria-current": active ? "page" : null, onClick }, attrs), ...children);
}

function renderScreenTab(tab, app) {
  const active = tab.active ? tab.active(app) : app.screen === tab.screen;
  const drafts = tab.drafts ? app.draftCount() : 0;
  return renderNavTab(
    app,
    { "data-el": tab["data-el"] },
    active,
    () => navigate(tab.screen, {}),
    t(tab.label),
    drafts > 0 ? el("span", { class: "count-pill", "data-el": "tab-change-count" }, t("S.chrome.drafts_badge", { n: drafts })) : null
  );
}

// After a divider: one tab per view of the configuration, then one per extension of the slot top-tab.
function renderConfiguredTabs(app) {
  const views = app.config.views || [];
  const exts = (app.config.extensions || []).filter((e) => e.slot === "top-tab");
  if (views.length === 0 && exts.length === 0) return [];
  return [
    el("span", { class: "nav-divider", "data-el": "tab-divider", "aria-hidden": "true" }),
    views.map((v) => renderNavTab(app, { "data-el": "tab-view" }, app.params.view === v.id, () => navigate("folder", { view: v.id }), labelOf(v))),
    exts.map((e) => renderNavTab(app, { "data-el": "tab-ext" }, app.params.ext === e.id, () => navigate("folder", { ext: e.id }), labelOf(e)))
  ];
}

function renderNav(app) {
  return el(
    "nav",
    { class: "chrome-nav", "data-el": "chrome-nav", "aria-label": t("S.chrome.nav_label") },
    TABS.filter((tab) => !tab.shown || tab.shown(app)).map((tab) => renderScreenTab(tab, app)),
    renderConfiguredTabs(app)
  );
}

function renderMark() {
  return el("span", { class: "chrome-mark", "data-el": "chrome-mark" }, t("S.chrome.mark"));
}

// One root: its title. Several: a selector, each root named by its title once read, with its alias.
function renderRoot(app) {
  if (app.roots.length <= 1) {
    if (onPage0(app)) return null;
    const title = (app.titles && app.titles["."]) || app.activeRootName() || t("S.chrome.tab.folder");
    return el("span", { class: "chrome-root-title", "data-el": "chrome-root-title", title }, title);
  }
  const current = app.activeRootAlias();
  const label = (r) => (app.rootTitles[r] ? app.rootTitles[r] + " (" + r + ")" : r);
  return el(
    "select",
    { class: "select chrome-root-select", "data-el": "chrome-root-select", "aria-label": t("S.chrome.root_select"), onChange: (ev) => updateParams({ root: ev.target.value }) },
    app.roots.map((r) => el("option", { value: r, selected: current === r }, label(r)))
  );
}

function segButton(named, pressed, label, onClick) {
  return el("button", Object.assign({ type: "button", class: "seg-btn", "aria-pressed": pressed ? "true" : "false", onClick }, named), label);
}

const LANG_BUTTONS = {
  en: { "data-el": "lang-btn-en" },
  fr: { "data-el": "lang-btn-fr" },
  de: { "data-el": "lang-btn-de" },
  it: { "data-el": "lang-btn-it" }
};
const OTHER_LANG_BUTTON = { "data-el": "lang-btn-extra" };
const THEME_BUTTONS = { light: { "data-el": "theme-btn-light" }, dark: { "data-el": "theme-btn-dark" } };

function renderLangToggle(app) {
  const langs = ["en", "fr"].concat(getAvailableLangs().filter((l) => l !== "en" && l !== "fr"));
  return el(
    "div",
    { class: "segmented", "data-el": "lang-toggle", role: "group", "aria-label": t("S.chrome.lang_label") },
    langs.map((lang) => {
      const named = LANG_BUTTONS[lang];
      const label = hasMessage("S.chrome.lang." + lang) ? t("S.chrome.lang." + lang) : lang.toUpperCase();
      return segButton(named || OTHER_LANG_BUTTON, app.lang === lang, label, () => updateParams({ lang }));
    })
  );
}

function renderThemeToggle(app) {
  return el(
    "div",
    { class: "segmented", "data-el": "theme-toggle", role: "group", "aria-label": t("S.chrome.theme_label") },
    ["light", "dark"].map((theme) => segButton(THEME_BUTTONS[theme], app.theme === theme, t("S.chrome.theme." + theme), () => updateParams({ theme })))
  );
}

// The theme changes the document, not the page: its two buttons are marked in place, and nothing is drawn again.
export function markTheme(app) {
  for (const theme of ["light", "dark"]) {
    for (const btn of document.querySelectorAll("[data-el='" + THEME_BUTTONS[theme]["data-el"] + "']")) {
      btn.setAttribute("aria-pressed", app.theme === theme ? "true" : "false");
    }
  }
}

function closePanels(app) {
  app.healthPopoverOpen = false;
  app.menuOpen = false;
}

// The shortcut of the palette as the keyboard of the reader writes it.
function paletteShortcut() {
  const apple = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
  return apple ? "\u2318K" : "Ctrl K";
}

// Search opens the palette. In the bar it is a magnifier, its word and its shortcut (the word is read but not drawn
// while the bar is short of room); in a narrow window it is the magnifier alone, a control of the bar's own size; in
// the menu it is one entry.
function renderSearch(app, narrow, inMenu = false) {
  const open = () => {
    closePanels(app);
    openPalette();
  };
  if (inMenu) return el("button", { type: "button", class: "menu-item", "data-el": "btn-palette", onClick: open }, icon("search"), t("S.chrome.search_btn"));
  if (narrow) {
    return el("button", { type: "button", class: "btn btn-sm btn-icon", "data-el": "btn-palette", onClick: open }, icon("search"), el("span", { class: "sr-only" }, t("S.chrome.search_btn")));
  }
  return el(
    "button",
    { type: "button", class: "search-trigger", "data-el": "btn-palette", onClick: open },
    icon("search"),
    el("span", { class: "sr-only search-trigger-label" }, t("S.chrome.search_btn")),
    el("kbd", {}, paletteShortcut())
  );
}

function menuRow(label, control) {
  return el("div", { class: "menu-row" }, el("span", { class: "menu-label" }, label), control);
}

function renderMenuPanel(app, searchInside) {
  const page0 = onPage0(app);
  const guide = () => {
    closePanels(app);
    if (app.guideOpen) closeGuide();
    else openGuide();
  };
  return el(
    "div",
    { class: "popover-panel menu-panel", "data-el": "chrome-menu", role: "group", "aria-label": t("S.chrome.more") },
    // Where bar-fit.js puts the tabs the bar has no room for; empty, it takes no place.
    el("div", { class: "menu-tabs" }),
    searchInside ? renderSearch(app, true, true) : null,
    !page0 && !app.tools.has("keep") ? el("p", { class: "menu-note muted" }, t("S.chrome.readonly_why")) : null,
    menuRow(t("S.chrome.lang_label"), renderLangToggle(app)),
    menuRow(t("S.chrome.theme_label"), renderThemeToggle(app)),
    // Help has one entry and one name, Docs: the tab of the bar; Page 0 has no tabs, so the menu holds it there.
    page0 ? el("button", { type: "button", class: "menu-item", "data-el": "btn-guide", onClick: guide }, t("S.chrome.tab.docs")) : null,
    page0 || isExportMode()
      ? null
      : el(
          "button",
          {
            type: "button",
            class: "menu-item",
            "data-el": "btn-reload",
            onClick: () => {
              closePanels(app);
              reload();
            }
          },
          t("S.chrome.reload")
        )
  );
}

// The menu More: what a person sets once (language, theme) and what is needed now and then (Reload; Docs on Page 0).
function renderMenu(app, narrow, searchInside) {
  return el(
    "div",
    { class: "popover-anchor" },
    el(
      "button",
      {
        type: "button",
        // In a narrow window the menu is an icon in the box and edge of its neighbours, never a bare glyph.
        class: narrow ? "btn btn-sm btn-icon" : "btn btn-sm btn-ghost",
        "data-el": "chrome-menu-btn",
        "aria-expanded": app.menuOpen ? "true" : "false",
        onClick: () => {
          const open = !app.menuOpen;
          closePanels(app);
          app.menuOpen = open;
          invalidate("chrome");
        }
      },
      narrow ? [icon("more"), el("span", { class: "sr-only" }, t("S.chrome.more"))] : [t("S.chrome.more"), icon("chevron-down")]
    ),
    app.menuOpen ? renderMenuPanel(app, searchInside) : null
  );
}

// A button that copies; the toast says whether the clipboard took the text.
function copyRow(named, cls, idleKey, text, before) {
  return [before, el("button", Object.assign({ type: "button", class: cls, onClick: () => copyAndSay(text()) }, named), t(idleKey))];
}

// The panel of the chip: one sentence on the state, the fingerprint when the page holds one (none before the first
// read: no row then, so nothing copies a dash), the permissions, and the link to this screen. It is a group the
// focus moves through, like the menu, not a dialog: it takes no focus and traps none.
function renderHealthPopover(app, chipLabel, errors) {
  const digest = getBaselineDigest();
  const permissions = [t("S.chrome.health.perm.read")];
  for (const tool of ["keep", "run", "runs"]) {
    if (app.tools.has(tool)) permissions.push(t("S.chrome.health.perm." + (tool === "keep" ? "write" : tool)));
  }
  return el(
    "div",
    { class: "popover-panel", "data-el": "health-popover", role: "group", "aria-label": chipLabel },
    el("p", { class: "popover-state" }, chipLabel),
    el("p", { class: "muted" }, errors > 0 ? t("S.chrome.health.errors_sentence", { n: errors }) : t("S.chrome.health.ok_sentence")),
    digest
      ? el(
          "details",
          { class: "popover-digest" },
          el("summary", {}, t("S.chrome.health.digest")),
          el(
            "div",
            { class: "popover-row" },
            copyRow({ "data-el": "health-copy-digest" }, "btn btn-sm", "S.chrome.copy_digest", () => digest, [
              renderHelpTip("S.help.digest"),
              el("code", { class: "digest", "data-el": "health-digest" }, digest)
            ])
          )
        )
      : null,
    el("div", { class: "popover-row" }, el("span", { class: "muted" }, t("S.chrome.health.permissions")), el("span", { "data-el": "health-permissions" }, permissions.join(", "))),
    el(
      "div",
      { class: "popover-row" },
      copyRow({ "data-el": "health-copy-link" }, "btn btn-sm", "S.chrome.copy_link", () => buildShareLink(app.screen, app.params), null),
      el("span", { class: "muted" }, t("S.chrome.copy_link_hint"))
    )
  );
}

// The chip says the state of the folder by its last `check`; its panel holds the digest, the permissions and the
// link.
function renderHealth(app) {
  const findings = (app.latestCheck.result && app.latestCheck.result.findings) || [];
  const errors = findings.filter((f) => f && f.level === "error").length;
  const label = errors > 0 ? t("S.chrome.health.errors", { n: errors }) : t("S.chrome.health.ok");
  return el(
    "div",
    { class: "popover-anchor" },
    el(
      "button",
      {
        type: "button",
        class: "health-chip" + (errors > 0 ? " health-chip-error" : ""),
        "data-el": "health-chip",
        "aria-expanded": app.healthPopoverOpen ? "true" : "false",
        onClick: () => {
          const open = !app.healthPopoverOpen;
          closePanels(app);
          app.healthPopoverOpen = open;
          invalidate("chrome");
        }
      },
      el("span", { class: "health-dot", "aria-hidden": "true" }),
      label
    ),
    app.healthPopoverOpen ? renderHealthPopover(app, label, errors) : null
  );
}

// A server that writes nothing says so: a flat state mark (it is no control) with the lock and the word. In a narrow
// window the first line has no room for the word beside the name of the product: the lock stands alone and the word
// is read by a screen reader. Its title says why and how to write; the menu More says it in a line as well, for
// whoever has no pointer.
function renderReadonly(narrow) {
  return el(
    "span",
    { class: narrow ? "readonly-mark" : "readonly-pill", "data-el": "chrome-readonly-pill", title: t("S.chrome.readonly_why") },
    icon("lock"),
    el("span", { class: narrow ? "sr-only" : "readonly-word" }, t("S.chrome.readonly"))
  );
}

export function renderChrome(app) {
  const page0 = onPage0(app);
  const narrow = isNarrow();
  const hasChip = !page0 && Boolean(app.latestCheck);
  const readOnly = !page0 && !app.tools.has("keep");
  // A narrow window of a read-only server has no room on its first line for the brand, Search, the state, the lock
  // and the menu: Search then stands in the menu, as its first entry.
  const searchInside = narrow && readOnly;
  const brand = el("div", { class: "chrome-brand" }, renderAiSwissMark(), renderMark(), renderRoot(app));
  const tools = el(
    "div",
    { class: "chrome-tools" },
    page0 || searchInside ? null : renderSearch(app, narrow),
    hasChip ? renderHealth(app) : null,
    readOnly ? renderReadonly(narrow) : null,
    renderMenu(app, narrow, searchInside)
  );
  return el("div", { class: "chrome-bar" }, brand, page0 ? null : renderNav(app), tools);
}

// A press outside an open panel of the bar (the panel of the chip, the menu) closes it. Returns whether one was open.
export function closePanelsFromOutside(app, target) {
  if (!app.healthPopoverOpen && !app.menuOpen) return false;
  if (target && typeof target.closest === "function" && target.closest(".popover-anchor")) return false;
  closePanels(app);
  invalidate("chrome");
  return true;
}

// Escape closes the open panel of the bar and gives the focus back to the control that opened it. Returns whether
// one was open.
export function closePanelsWithEscape(app) {
  const opener = app.menuOpen ? "chrome-menu-btn" : app.healthPopoverOpen ? "health-chip" : null;
  if (!opener) return false;
  closePanels(app);
  redraw("chrome");
  const node = document.querySelector("[data-el='" + opener + "']");
  if (node) node.focus();
  return true;
}
