// The command palette: one field and one list, in groups: `Go` (the screens, the views, the top-tab extensions),
// `Do` (the actions of the screen shown, with Reload, the themes, the languages, Copy link and the pill legend)
// and `Jump` (every thing of the last list of the folder). It sends no request of its own.

import { screenActions } from "../actions.js";
import { addressNodes, el } from "../dom.js";
import { foldText } from "../fold.js";
import { buildShareLink } from "../fragment.js";
import { t, kindLabel, getAvailableLangs, labelOf } from "../messages.js";
import { navigate, reload, toggleShow, updateParams } from "../navigation.js";
import { closePalette, runPaletteChoice, setPaletteIndex, setPaletteQuery } from "../overlays.js";
import { getExportSearchIndex, isExportMode } from "../recorded.js";
import { declareRegions, invalidate, region } from "../render.js";
import { callTool } from "../rpc.js";
import { shownTitle } from "../titles.js";
import { trapFocus } from "./dialog.js";
import { copyAndSay } from "./toast.js";

declareRegions("palette.list", "palette.status");

const SHOWN_WITHOUT_QUERY = 25;
const SHOWN_AT_MOST = 30;
const PALETTE_PAUSE_MS = 250;
/** @type {ReturnType<typeof setTimeout> | null} */
let pauseTimer = null;
/** @type {AbortController | null} */
let findAbort = null;
let findSeq = 0;

function goOptions(app) {
  const hint = t("S.palette.group.go");
  const go = (id, label, screen, params) => ({ id, label, hint, run: () => navigate(screen, params || {}) });
  return [
    go("nav-folder", t("S.chrome.tab.folder"), "folder"),
    go("nav-try", t("S.chrome.tab.try"), "try"),
    app.tools.has("runs") ? go("nav-runs", t("S.chrome.tab.runs"), "runs") : null,
    go("nav-change", t("S.chrome.tab.change"), "change"),
    go("nav-docs", t("S.chrome.tab.docs"), "docs"),
    ...(app.config.views || []).map((v) => go("view-" + v.id, labelOf(v), "folder", { view: v.id })),
    ...(app.config.extensions || []).filter((e) => e.slot === "top-tab").map((e) => go("ext-" + e.id, labelOf(e), "folder", { ext: e.id }))
  ].filter(Boolean);
}

function doOptions(app) {
  const hint = t("S.palette.group.do");
  // One entry per label: two actions of the screen that say the same words are one choice for the person.
  const seen = new Set();
  const fromScreen = [];
  for (const a of screenActions(app)) {
    if (a.enabled === false || seen.has(a.label)) continue;
    seen.add(a.label);
    fromScreen.push({ id: "do-" + a.id, label: a.label, hint, run: () => a.run() });
  }
  return fromScreen.concat([
    isExportMode() ? null : { id: "do-reload", label: t("S.chrome.reload"), hint, run: () => reload() },
    { id: "do-light", label: t("S.chrome.theme.light"), hint, run: () => updateParams({ theme: "light" }) },
    { id: "do-dark", label: t("S.chrome.theme.dark"), hint, run: () => updateParams({ theme: "dark" }) },
    ...getAvailableLangs().map((tag) => ({ id: "do-lang-" + tag, label: tag.toUpperCase(), hint, run: () => updateParams({ lang: tag }) })),
    { id: "do-copy-link", label: t("S.chrome.copy_link"), hint, run: () => copyAndSay(buildShareLink(app.screen || "folder", app.params || {})) },
    { id: "do-legend", label: t("S.legend.label"), hint, run: () => toggleShow("legend") }
  ].filter(Boolean));
}

/** @param {any} item @param {any} titles */
function thingOption(item, titles) {
  const title = shownTitle(item, titles);
  return {
    id: "thing-" + item.address,
    label: title,
    address: title !== item.address ? item.address : "",
    kind: kindLabel(item.kind),
    hint: t("S.palette.group.jump") + " · " + kindLabel(item.kind),
    run: () => navigate("thing", { at: item.address, tab: "text" })
  };
}

/** @param {any} app */
function jumpOptions(app) {
  return (app.cachedThings || []).map((/** @type {any} */ item) => thingOption(item, app.titles));
}

/** @param {any} o @param {string[]} terms @param {Record<string, string> | null} idx */
function matchesTerms(o, terms, idx) {
  const addr = o.id.startsWith("thing-") ? o.id.slice(6) : "";
  const pre = idx && addr && idx[addr] ? " " + idx[addr] : "";
  const hay = foldText(o.label + " " + o.hint + " " + (o.address || "")) + pre;
  return terms.every((w) => hay.includes(w));
}

// The entries the palette offers for `query`: local filtering uses the program fold (accent-insensitive,
// case-insensitive, multi-word) and the pre-folded export index when present; debounced `find` merges in after.
/** @param {any} app @param {string} query */
export function paletteOptions(app, query) {
  const options = goOptions(app).concat(doOptions(app), jumpOptions(app));
  const q = foldText(String(query || "").trim());
  if (!q) return options.slice(0, SHOWN_WITHOUT_QUERY);
  const terms = q.split(/\s+/).filter(Boolean);
  const idx = getExportSearchIndex();
  const starts = [];
  const rest = [];
  for (const o of options) {
    const label = foldText(o.label);
    if (label.startsWith(q)) starts.push(o);
    else if (matchesTerms(o, terms, idx)) rest.push(o);
  }
  const seen = new Set(starts.concat(rest).map((/** @type {any} */ o) => o.id));
  const extra = ((app.palette && app.palette.findHits) || []).filter((/** @type {any} */ o) => !seen.has(o.id));
  return starts.concat(rest, extra).slice(0, SHOWN_AT_MOST);
}

/** @param {number} count */
function statusSentence(count) {
  if (count === 0) return t("S.palette.empty");
  return t(count === 1 ? "S.palette.status_one" : "S.palette.status", { n: count });
}

function cancelPalettePause() {
  if (pauseTimer) clearTimeout(pauseTimer);
  pauseTimer = null;
  if (findAbort) findAbort.abort();
  findAbort = null;
  findSeq++;
}

/** @param {any} app @param {string} q @param {number} seq */
async function runPaletteFind(app, q, seq) {
  const ac = new AbortController();
  findAbort = ac;
  try {
    const res = await callTool("find", { words: q.split(/\s+/).filter(Boolean), limit: 10 }, app.rpcCtx(), { silent: true, background: true, signal: ac.signal });
    if (findAbort === ac) findAbort = null;
    if (!app.palette.open || seq !== findSeq) return false;
    const hits = (res.envelope && res.envelope.ok && res.envelope.result && res.envelope.result.hits) || [];
    app.palette.findHits = hits.map((/** @type {any} */ item) => thingOption(item, app.titles));
    invalidate("palette.list");
    return true;
  } catch {
    if (findAbort === ac) findAbort = null;
    return Boolean(app.palette.open && seq === findSeq);
  }
}

/** @param {any} app @param {string} rawQuery */
function schedulePalettePause(app, rawQuery) {
  cancelPalettePause();
  app.palette.findHits = [];
  const seq = findSeq;
  const q = String(rawQuery || "").trim();
  if (!q) {
    app.palette.status = "";
    invalidate("palette.status");
    return;
  }
  pauseTimer = setTimeout(async () => {
    pauseTimer = null;
    if (!app.palette.open || seq !== findSeq) return;
    if (!isExportMode() && q.length >= 2) {
      const ok = await runPaletteFind(app, q, seq);
      if (!ok) return;
    }
    app.palette.status = statusSentence(paletteOptions(app, q).length);
    invalidate("palette.status");
  }, PALETTE_PAUSE_MS);
}

function selectedIndex(palette, shown) {
  return Math.min(palette.selectedIndex || 0, Math.max(0, shown.length - 1));
}

function renderOptions(shown, selected) {
  if (shown.length === 0) return el("div", { class: "palette-empty" }, t("S.palette.empty"));
  return shown.map((opt, idx) =>
    el(
      "button",
      {
        type: "button",
        id: "palette-option-" + idx,
        role: "option",
        tabIndex: "-1",
        "aria-selected": idx === selected ? "true" : "false",
        class: "palette-option",
        "data-el": "palette-option",
        onClick: () => runPaletteChoice(opt.run)
      },
      // A hit is its title, then the kind of a thing on every hit; the address stands beside it, quieter, and breaks
      // at its slashes and hashes only. What the hit does (its group) is said on the hit the arrows have reached, and
      // to a screen reader on every hit.
      el(
        "span",
        { class: "palette-option-main" },
        el("span", { class: "palette-option-label" }, opt.label),
        opt.kind ? el("span", { class: "palette-option-kind" }, opt.kind) : null,
        opt.address ? el("span", { class: "palette-option-address" }, ...addressNodes(opt.address)) : null
      ),
      el("span", { class: "palette-option-hint" }, opt.hint)
    )
  );
}

// The field keeps the focus while the arrow keys move through the list: it is named by what it is for, and it
// points a screen reader to the entry the arrows have reached.
function renderInput(palette, app) {
  const current = () => {
    const shown = paletteOptions(app, palette.query);
    return { shown, selected: selectedIndex(palette, shown) };
  };
  return el("input", {
    type: "search",
    role: "combobox",
    "aria-expanded": "true",
    "aria-autocomplete": "list",
    class: "input palette-input",
    "data-el": "palette-input",
    "aria-label": t("S.palette.placeholder"),
    "aria-controls": "palette-listbox",
    placeholder: t("S.palette.placeholder"),
    value: palette.query || "",
    onInput: (ev) => {
      app.palette.findHits = [];
      setPaletteQuery(ev.target.value);
      schedulePalettePause(app, ev.target.value);
    },
    onKeyDown: (ev) => {
      const { shown, selected } = current();
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        setPaletteIndex(Math.min(Math.max(0, shown.length - 1), selected + 1));
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        setPaletteIndex(Math.max(0, selected - 1));
      } else if (ev.key === "Enter" && shown[selected]) {
        ev.preventDefault();
        cancelPalettePause();
        runPaletteChoice(shown[selected].run);
      }
    }
  });
}

// The field is drawn once per opening and keeps its node while the person types; the list is a region of its own,
// and the polite status updates once after typing pauses so screen readers never hear one announcement per key.
export function renderCommandPalette(palette, app) {
  if (!palette || !palette.open) {
    cancelPalettePause();
    return null;
  }
  const input = renderInput(palette, app);
  const listbox = region(
    "palette.list",
    el("div", { id: "palette-listbox", class: "palette-list", role: "listbox", "data-el": "palette-listbox", "aria-label": t("S.palette.title") }),
    () => {
      const shown = paletteOptions(app, palette.query);
      const selected = selectedIndex(palette, shown);
      if (shown.length > 0) input.setAttribute("aria-activedescendant", "palette-option-" + selected);
      else input.removeAttribute("aria-activedescendant");
      return renderOptions(shown, selected);
    }
  );
  const status = region(
    "palette.status",
    el("div", { class: "sr-only", role: "status", "aria-live": "polite", "aria-atomic": "true", "data-el": "palette-status" }),
    () => palette.status || ""
  );
  queueMicrotask(() => {
    try { input.focus(); } catch (_) { /* a palette already closed */ }
  });
  return el(
    "div",
    {
      class: "modal-backdrop",
      onClick: (ev) => {
        if (ev.target === ev.currentTarget) {
          cancelPalettePause();
          closePalette();
        }
      }
    },
    el(
      "div",
      { class: "palette-dialog", "data-el": "palette-dialog", role: "dialog", "aria-modal": "true", "aria-label": t("S.palette.title"), onKeyDown: (ev) => trapFocus(ev, ev.currentTarget) },
      el("div", { class: "palette-header" }, input, el("button", { type: "button", class: "btn btn-ghost", "data-el": "palette-close", onClick: () => { cancelPalettePause(); closePalette(); } }, t("S.chrome.close"))),
      status,
      listbox
    )
  );
}
