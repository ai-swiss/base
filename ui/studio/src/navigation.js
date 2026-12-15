// Moving through the page by the fragment. A change of route sets `location.hash`, and the page loads the screen
// when the browser says the fragment changed. A change that only alters how the screen draws what it holds (a
// filter, a sort, the theme, the language) is written with `history.replaceState`: no entry of the history, no
// request, and only the regions concerned are drawn again.

import { parseFragment, serializeFragment, toggleShowFlag } from "./fragment.js";
import { getAvailableLangs, setCurrentLang } from "./messages.js";
import { getExportLang } from "./recorded.js";
import { app } from "./state.js";

const KEPT_ACROSS_SCREENS = ["token", "root", "lang", "theme"];
const PAGE_KEYS = ["theme", "lang"];

let router = { viewRegions: () => null, onDrawChange: () => {}, load: async () => {} };
let ownNavigation = false;
let keepNoticeNext = false;
let freshNext = false;

// main.js gives what navigation cannot know: `viewRegions(changedKeys, intent)`, the regions of the screen
// shown that draw those keys, or null when one of them needs a load (`intent` is what the caller of updateParams
// said of the change, such as `{ fromPage: true }`); `onDrawChange(changedKeys, regions)`, called
// after a change written without a load; and `load(options)`, which loads the route of the fragment.
export function configureNavigation(given) {
  router = given;
}

function cleaned(params) {
  const out = {};
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== "" && v !== null && v !== undefined) out[k] = v;
  }
  return out;
}

export function changedKeys(before, after) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  return [...keys].filter((k) => (before || {})[k] !== (after || {})[k]);
}

// The regions to draw again when only `keys` changed on the screen shown, or null when the change is a route: the
// screen has not loaded, a failure waits for a retry, or one key is read by the load.
export function drawOnlyRegions(keys, intent) {
  if (!app.screenState || app.networkError) return keys.every((k) => k === "theme") ? [] : null;
  const viewKeys = keys.filter((k) => !PAGE_KEYS.includes(k));
  return viewKeys.length === 0 ? [] : router.viewRegions(viewKeys, intent || null);
}

// The fragment of a screen as `navigate` writes it: the keys kept across screens, then those given.
/** @param {string} screen @param {Record<string, string>} [nextParams] */
export function hrefOf(screen, nextParams) {
  const kept = {};
  for (const k of KEPT_ACROSS_SCREENS) {
    if (app.params[k]) kept[k] = app.params[k];
  }
  return serializeFragment(screen, Object.assign(kept, nextParams || {}));
}

// Opens a screen, and says whether the fragment changed. `keepNotice` lets what the banners say survive the load that
// follows; `fresh` loads it on a new baseline, as Reload does.
export function navigate(screen, nextParams, options) {
  const target = hrefOf(screen, nextParams);
  if (window.location.hash === target) return false;
  ownNavigation = true;
  keepNoticeNext = Boolean(options && options.keepNotice);
  freshNext = Boolean(options && options.fresh);
  window.location.hash = target;
  return true;
}

// Changes on its section `Not yet agreed`, read afresh: what the person is sent to see is the folder as it stands,
// and the screen it draws is the new baseline. With edits in the active change, Changes shows them and no such section.
export function openNotYetAgreed() {
  app.focusSectionAfterNav = "change-disk-section";
  if (!navigate("change", {}, { fresh: true })) reload();
}

// `intent` tells the screen why the keys change (`{ fromPage: true }`: the page has already drawn what they show).
export function updateParams(patch, intent) {
  const next = cleaned(Object.assign({}, app.params, patch || {}));
  const keys = changedKeys(app.params, next);
  if (keys.length === 0) return;
  const regions = drawOnlyRegions(keys, intent);
  if (regions === null) {
    ownNavigation = true;
    window.location.hash = serializeFragment(app.screen, next);
    return;
  }
  app.params = next;
  window.history.replaceState(window.history.state, "", serializeFragment(app.screen, next));
  router.onDrawChange(keys, regions);
}

export function toggleShow(flag) {
  updateParams({ show: toggleShowFlag(app.params, flag) });
}

// Loads the route of the fragment again from the server, with a new baseline. What the banners say stays.
export function reload() {
  return router.load({ keepNotice: true, freshBaseline: true });
}

// Whether the change of fragment under way was made by the page (a click) and not by the history of the browser;
// read once by the route loader, with whether the notices of the page are to survive it and whether the load starts
// a new baseline.
export function takeNavigationIntent() {
  const intent = { own: ownNavigation, keepNotice: keepNoticeNext, fresh: freshNext };
  ownNavigation = false;
  keepNoticeNext = false;
  freshNext = false;
  return intent;
}

function preferredBrowserLang() {
  const available = getAvailableLangs();
  const wanted = [];
  if (typeof navigator !== "undefined") {
    if (Array.isArray(navigator.languages)) wanted.push(...navigator.languages);
    if (navigator.language) wanted.push(navigator.language);
  }
  for (const tag of wanted) {
    const code = String(tag || "").toLowerCase().split("-")[0];
    if (code && available.includes(code)) return code;
  }
  return "en";
}

function systemPrefersDark() {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

// Without the key `lang`, the first language of the browser that has a table, else `en`; without the key `theme`,
// the scheme of the system. Nothing is stored.
export function applyThemeAndLang() {
  app.lang = app.params.lang || getExportLang() || preferredBrowserLang();
  setCurrentLang(app.lang);
  document.documentElement.lang = app.lang;
  app.theme = app.params.theme || (systemPrefersDark() ? "dark" : "light");
  document.documentElement.setAttribute("data-theme", app.theme);
}

// The theme follows the system while the fragment names none. `onChange` is called after the document is set.
export function followSystemTheme(onChange) {
  const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  if (!mq || typeof mq.addEventListener !== "function") return;
  mq.addEventListener("change", () => {
    if (app.params.theme) return;
    applyThemeAndLang();
    onChange();
  });
}

export function readFragment(config) {
  return parseFragment(window.location.hash, config);
}
