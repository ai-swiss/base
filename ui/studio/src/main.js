// BASE Studio: boot, the route read from the fragment and the load of its screen, and the listeners of the page.
// The state is in state.js, the shell and its regions in shell.js and render.js; this file ties them together.

import { fitBar } from "./bar-fit.js";
import { closePanelsFromOutside, closePanelsWithEscape, markTheme } from "./chrome.js";
import { openDoc } from "./docs.js";
import { NARROW_QUERY, el } from "./dom.js";
import { todayIsoDate } from "./text.js";
import { forgetUnmountedExtensions, remountExtensions, renderExtensionFrame, setProposalHandler, tellExtensionsTheme, unmountAllExtensions } from "./extensions.js";
import { asFailure } from "./failures.js";
import { screenHeading, sectionHeading } from "./focus.js";
import { hasShowFlag, serializeFragment } from "./fragment.js";
import { markScrollRegions, placePopovers } from "./measure.js";
import { setConfigMessages } from "./messages.js";
import { applyThemeAndLang, changedKeys, configureNavigation, drawOnlyRegions, followSystemTheme, navigate, readFragment, takeNavigationIntent, toggleShow } from "./navigation.js";
import { closePalette, closeTopOverlay, openPalette, topOverlay } from "./overlays.js";
import { getExportMessages, initRecordedData, isExportMode } from "./recorded.js";
import { forgetPendingFocus, invalidate, invalidateAll, onDrawFailure, onRegionDrawn, redraw } from "./render.js";
import { callTool, forgetReadsInFlight, initializeSession, observeCalls, readOnReturn } from "./rpc.js";
import { buildShell } from "./shell.js";
import { app, resetScreenCalls, restartBaseline, switchRoot } from "./state.js";
import { loadDeliveredAndTitles } from "./titles.js";
import { blocksEnter } from "./components/confirm-sheet.js";
import { changeScreen } from "./screens/change.js";
import { docsScreen } from "./screens/docs.js";
import { folderScreen } from "./screens/folder.js";
import { runsScreen } from "./screens/runs.js";
import { thingScreen } from "./screens/thing.js";
import { tryScreen } from "./screens/try.js";

// Each screen: `load(app)` makes its state from the server, `draw(state, app)` returns its root and declares its
// regions, `viewRegions(keys, app, intent)` names the regions that draw those keys of the fragment (null when one
// needs a load; `intent` is what updateParams was told of the change), `onKeyDown(ev, state, app)` takes the keys of the
// screen, and `typedText(state)` says whether its fields hold words not yet proposed.
const SCREENS = { folder: folderScreen, thing: thingScreen, try: tryScreen, runs: runsScreen, change: changeScreen, docs: docsScreen };

// An extension of the slot top-tab fills the screen under the top bar. The screen region holds its frame, and is
// drawn again on a change of route only.
const extensionScreen = {
  load: async (app) => ({ activeExt: activeTopExtension(app) }),
  draw: (state) => (state && state.activeExt ? el("div", { class: "screen-folder" }, renderExtensionFrame(state.activeExt, { screen: app.screen })) : null)
};

// The screens whose lists name things by their titles and have no load of their own that reads them.
const NEEDS_TITLES = ["try", "runs", "change"];
const MODAL = ["ask", "sheet", "guide"];

let shell = null;
let routeSeq = 0;
// The scroll offset of each route left, by its fragment: going back in the history returns to it.
const scrollMemory = new Map();

function activeTopExtension(state) {
  if (!state.params.ext) return null;
  return (state.config.extensions || []).find((e) => e.id === state.params.ext && e.slot === "top-tab") || null;
}

function activeScreen() {
  return activeTopExtension(app) ? extensionScreen : SCREENS[app.screen] || folderScreen;
}

function drawScreen() {
  return activeScreen().draw(app.screenState, app);
}

// The route as a key of the scroll memory: its fragment without what does not choose the screen.
function routeKey() {
  const params = Object.assign({}, app.params);
  for (const k of ["token", "theme", "lang"]) delete params[k];
  return serializeFragment(app.screen, params);
}

// A change of the fragment that needs no load: the document takes the theme and the language, and the regions
// that draw the changed keys are drawn again. A change of language draws every region from the state held, with
// new frames for the extensions, and reads the open document again.
function onDrawChange(keys, regions) {
  if (keys.includes("theme") || keys.includes("lang")) applyThemeAndLang();
  if (keys.includes("lang")) {
    unmountAllExtensions();
    forgetUnmountedExtensions();
    shell.relabel();
    invalidateAll();
    if (app.screen === "docs" && app.activeDoc && !isExportMode()) openDoc(app.activeDoc.id);
    return;
  }
  if (keys.includes("theme")) themeChanged();
  if (regions.length > 0) invalidate(...regions);
}

// The document already wears the theme: the two buttons of the menu are marked, and the live frames are told.
function themeChanged() {
  markTheme(app);
  tellExtensionsTheme(app.theme);
}

// Every root of the selector is named by its title, read once per root with `facts`, without waiting for a visit;
// a refusal leaves the name the server gave the root.
function loadRootTitles() {
  if (isExportMode() || app.roots.length < 2) return;
  const pending = app.roots.filter((r) => !app.rootTitles[r] && !app.rootTitlesAsked.has(r));
  if (pending.length === 0) return;
  for (const r of pending) app.rootTitlesAsked.add(r);
  // A call that fails leaves that root under the name the server gave it, and the failure in the banner; the chrome
  // is drawn whatever the others answered.
  Promise.all(
    pending.map(async (r) => {
      try {
        const res = await callTool("facts", { relations: ["field"] }, { token: app.params.token || "", root: r }, { silent: true, sideRoot: true });
        const title = res.envelope.ok && res.envelope.result && res.envelope.result.titles ? res.envelope.result.titles["."] : null;
        if (typeof title === "string" && title) app.rootTitles[r] = title;
      } catch (err) {
        app.rootTitlesAsked.delete(r);
        showFailure(err);
      }
    })
  ).finally(() => invalidate("chrome"));
}

// What every screen but Folder needs beside its own load: the state of the folder for the chip, and the titles.
async function loadShared(isCurrent) {
  if (app.screen !== "folder" && !app.latestCheck) {
    const res = await callTool("check", isExportMode() ? {} : { on: todayIsoDate() }, app.rpcCtx());
    if (!isCurrent()) return;
    if (!res.notInExport && res.envelope.ok) app.latestCheck = res.envelope;
  }
  if (NEEDS_TITLES.includes(app.screen)) {
    const facts = await loadDeliveredAndTitles(app.rpcCtx());
    if (!isCurrent()) return;
    if (facts.ok) app.setTitles(facts.titles);
    else if (facts.refusal) app.noticeRefusal = facts.refusal;
  }
}

// Reads the fragment into the state and resets what belongs to the screen left. Returns whether the screen drawn
// stays while its new state loads (a reload of the route shown), instead of an empty screen.
function enterRoute(parsed, opts) {
  scrollMemory.set(routeKey(), window.scrollY);
  if (!opts.keepNotice) {
    app.noticeOf = null;
  }
  // The frames were given the state of the route left.
  unmountAllExtensions();
  forgetUnmountedExtensions();
  resetScreenCalls();
  app.noticeRefusal = null;
  app.healthPopoverOpen = false;
  app.menuOpen = false;
  if (opts.freshBaseline) {
    restartBaseline();
    forgetReadsInFlight();
    app.latestCheck = null;
  }
  const keepDrawn = Boolean(opts.freshBaseline && app.screenState && parsed.screen === app.screen && changedKeys(app.params, parsed.params).length === 0);
  app.screen = parsed.screen;
  app.params = parsed.params;
  app.fragmentWarnings = parsed.warnings;
  const root = app.activeRootAlias();
  if (app.loadedRoot !== null && app.loadedRoot !== root) switchRoot(root);
  app.loadedRoot = root;
  if (!keepDrawn) app.screenState = null;
  applyThemeAndLang();
  return keepDrawn;
}

// The screen region says it is read again (aria-busy) from the start of a load of its route until the load that is
// still current has drawn: what it shows meanwhile is the state before, kept drawn by a Reload. Assistive
// technology waits for it, and so does a journey that reads the screen after a write (test/e2e/journeys/flow.mjs).
/** @param {boolean} on */
function screenBusy(on) {
  const host = document.getElementById("screen");
  if (!host) return;
  if (on) host.setAttribute("aria-busy", "true");
  else host.removeAttribute("aria-busy");
}

// `fromHash`: the browser says the fragment changed. Such a change may need no load (the keys that only change how
// the screen draws what it holds); Reload and the first load always load.
async function loadRoute(options) {
  const intent = takeNavigationIntent();
  const opts = Object.assign({ keepNotice: intent.keepNotice, freshBaseline: intent.fresh }, options || {});
  const parsed = readFragment(app.config);
  if (opts.fromHash && parsed.screen === app.screen) {
    const keys = changedKeys(app.params, parsed.params);
    const regions = drawOnlyRegions(keys);
    if (regions !== null) {
      app.params = parsed.params;
      app.fragmentWarnings = parsed.warnings;
      onDrawChange(keys, regions.concat(["banners"]));
      return;
    }
  }
  const mySeq = ++routeSeq;
  const isCurrent = () => mySeq === routeSeq;
  screenBusy(true);
  const keepDrawn = enterRoute(parsed, opts);
  redraw(...(keepDrawn ? ["chrome", "banners", "commands"] : ["chrome", "banners", "screen", "commands"]));

  try {
    app.networkError = null;
    app.callFault = null;
    const state = await activeScreen().load(app);
    if (!isCurrent()) return;
    app.screenState = state;
    await loadShared(isCurrent);
  } catch (err) {
    if (!isCurrent()) return;
    app.networkError = asFailure(err);
  }
  if (!isCurrent()) return;
  // The drawer of a Thing is drawn with the screen it stands beside: its frame is given the thing now shown.
  redraw("chrome", "banners", "screen", "commands", "drawer");
  screenBusy(false);
  forgetPendingFocus();
  loadRootTitles();
  // A click starts the screen at its top; going back in the history returns to where the person was.
  if (!keepDrawn) window.scrollTo(0, intent.own || !opts.fromHash ? 0 : scrollMemory.get(routeKey()) || 0);
  focusAfterLoad();
}

// A choice of the palette gives the focus to the heading of the screen it opened; a link to a section of a screen,
// to the heading of that section, or of the screen when the section is not drawn.
function focusAfterLoad() {
  const section = app.focusSectionAfterNav;
  const heading = app.focusHeadingAfterNav;
  app.focusSectionAfterNav = null;
  app.focusHeadingAfterNav = false;
  let target = null;
  if (section) target = sectionHeading(section);
  else if (heading) target = screenHeading();
  if (target) target.focus();
}

// The person comes back to the tab: one read tells whether the folder changed while the page was out of sight, and
// the screen stays as drawn (rpc.js, readOnReturn).
function onReturnToPage() {
  if (document.visibilityState === "visible") readOnReturn(app.rpcCtx()).catch(showFailure);
}

// An extension proposed edits: they are shown on `Change`, where the person keeps or discards them.
function stageExtensionProposal(ext, edits, note) {
  app.extensionProposal = { ext, edits: edits.slice(), note: note || "" };
  if (app.screen === "change") invalidate("screen", "chrome");
  else navigate("change", {});
}

// Any failure that no control caught is said in the banner of the page: nothing fails in the console alone.
function showFailure(thrown) {
  app.callFault = asFailure(thrown);
  invalidate("banners");
}

function onKeyDown(ev) {
  if (ev.key === "Escape" && closeTopOverlay()) {
    ev.preventDefault();
    return;
  }
  const top = topOverlay();
  // Enter never writes while `You confirm` is open: the write takes a click on Write.
  if (top === "sheet" && ev.key === "Enter" && blocksEnter(ev.target)) ev.preventDefault();
  if (MODAL.includes(top)) return;
  if (ev.key === "Escape" && hasShowFlag(app.params, "legend")) {
    ev.preventDefault();
    const trigger = document.querySelector("[data-el='pill-legend-trigger']");
    if (trigger) trigger.focus();
    toggleShow("legend");
    return;
  }
  if (ev.key === "Escape" && closePanelsWithEscape(app)) {
    ev.preventDefault();
    return;
  }
  const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
  const inField = tag === "input" || tag === "textarea" || tag === "select" || (ev.target && ev.target.isContentEditable);
  const paletteKey = ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") || (ev.key === "/" && !inField && !ev.metaKey && !ev.ctrlKey && !ev.altKey);
  if (paletteKey) {
    ev.preventDefault();
    if (app.palette.open) closePalette();
    else openPalette();
    return;
  }
  const screen = activeScreen();
  if (typeof screen.onKeyDown === "function") screen.onKeyDown(ev, app.screenState, app);
}

// Whether the page holds words typed and not yet proposed: the edits of the active change, which live in this page
// only, an extension's edits not yet kept, and what the screen shown holds in its fields (`typedText`).
function typedNotProposed() {
  const screen = activeScreen();
  return app.pendingEdits.length > 0 || app.extensionProposal !== null || (typeof screen.typedText === "function" && screen.typedText(app.screenState));
}

function listen() {
  // The browser asks before the tab closes or leaves the page while something typed would be lost with it.
  window.addEventListener("beforeunload", (ev) => {
    if (!typedNotProposed()) return;
    ev.preventDefault();
    // The form an older browser asks for.
    ev.returnValue = true;
  });
  window.addEventListener("hashchange", () => loadRoute({ fromHash: true }));
  window.addEventListener("unhandledrejection", (ev) => showFailure(ev.reason));
  window.addEventListener("error", (ev) => showFailure(ev.error || ev.message));
  window.addEventListener("keydown", onKeyDown);
  document.addEventListener("visibilitychange", onReturnToPage);
  onDrawFailure(showFailure);
  document.addEventListener("pointerdown", (ev) => closePanelsFromOutside(app, ev.target));

  // A box that scrolls at one width may fit at another, and a panel may leave the screen: measured again when the
  // width changes, once per frame.
  let measuring = 0;
  window.addEventListener("resize", () => {
    if (measuring) return;
    measuring = window.requestAnimationFrame(() => {
      measuring = 0;
      fitBar();
      markScrollRegions(document);
      placePopovers();
    });
  });
  onRegionDrawn((name, host) => {
    markScrollRegions(host);
    if (name === "chrome") {
      fitBar();
      placePopovers();
    }
  });
  // The bar was measured with the font of the system when the text font was not there yet: its words change width.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitBar);

  // Search stands in the bar of a wide window and in the menu of a narrow one.
  window.matchMedia(NARROW_QUERY).addEventListener("change", () => invalidate("chrome"));
  followSystemTheme(themeChanged);
}

async function boot() {
  initRecordedData();
  const exportMsgs = getExportMessages();
  if (exportMsgs) setConfigMessages(exportMsgs);
  if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
  app.params = readFragment(null).params;
  applyThemeAndLang();
  shell = buildShell(document.getElementById("app"), drawScreen);
  configureNavigation({
    viewRegions: (keys, intent) => {
      const screen = activeScreen();
      return typeof screen.viewRegions === "function" ? screen.viewRegions(keys, app, intent) : null;
    },
    onDrawChange,
    load: loadRoute
  });
  observeCalls({
    // A call that starts ends what the banner said of the one before.
    onCall: () => {
      if (app.callFault) {
        app.callFault = null;
        invalidate("banners");
      }
      invalidate("commands");
    },
    // The frames were given the state before: they go, and the slots still shown mount new ones.
    onBaselineChanged: () => {
      unmountAllExtensions();
      remountExtensions();
      invalidate("banners");
    }
  });
  setProposalHandler(stageExtensionProposal);
  listen();

  try {
    const session = await initializeSession(app.params.token || "");
    app.rootName = session.rootName;
    app.roots = session.roots;
    app.tools = session.tools;
    app.config = session.config;
    app.configUnread = session.config.unread === undefined ? null : session.config.unread;
    setConfigMessages(session.config.messages);
  } catch (err) {
    app.networkError = asFailure(err);
  }
  await loadRoute();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
}
