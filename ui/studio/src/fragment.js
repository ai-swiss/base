// The fragment of the URL, which holds the route: its grammar, parsed, normalized, validated and serialized
// (program §5.5, The fragment).

import { getAvailableLangs } from "./messages.js";

// A language tag as BCP 47 writes one (`fr`, `de-CH`): anything else in `lang` is refused before it reaches the
// `lang` attribute of the document.
const LANG_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/;

export const FRAGMENT_SCREENS = ["folder", "thing", "try", "runs", "change", "docs"];
export const OTHER_SCREEN_NAMES = { things: "folder", simulate: "try", guide: "docs" };
export const FRAGMENT_KEYS = [
  "token",
  "root",
  "lang",
  "theme",
  "at",
  "tab",
  "view",
  "ext",
  "part",
  "sort",
  "filter",
  "kinds",
  "lacks",
  "layout",
  "show",
  "on",
  "from",
  "run",
  "with",
  "case",
  "doc"
];

export const VALID_TABS = new Set(["text", "delivery", "facts"]);
export const VALID_THEMES = new Set(["light", "dark"]);
export const VALID_LAYOUTS = new Set(["cards", "table"]);
export const VALID_SHOW = new Set(["open", "look", "legend"]);
const VALID_LACKS = new Set(["example"]);
export const VALID_KINDS = new Set([
  "rule",
  "way of working",
  "table",
  "tool",
  "record",
  "information",
  "passage",
  "part"
]);

export function encodeFragmentValue(value) {
  const bytes = new TextEncoder().encode(String(value));
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    const ok =
      (b >= 0x41 && b <= 0x5a) ||
      (b >= 0x61 && b <= 0x7a) ||
      (b >= 0x30 && b <= 0x39) ||
      b === 0x2d ||
      b === 0x2e ||
      b === 0x5f ||
      b === 0x7e ||
      b === 0x2f;
    out += ok ? String.fromCharCode(b) : "%" + b.toString(16).toUpperCase().padStart(2, "0");
  }
  return out;
}

function decodeFragmentValue(raw) {
  try {
    return decodeURIComponent(raw);
  } catch (_) {
    return raw;
  }
}

export function parseFragment(hashString, ctx) {
  const raw = (hashString || "").replace(/^#/, "");
  const state = {
    screen: "folder",
    params: {},
    warnings: []
  };
  if (!raw) return state;

  const pieces = raw.split("&").filter((p) => p.length > 0);
  let startIdx = 0;
  if (pieces.length > 0 && !pieces[0].includes("=")) {
    const first = decodeFragmentValue(pieces[0]);
    if (FRAGMENT_SCREENS.includes(first)) {
      state.screen = first;
    } else if (Object.prototype.hasOwnProperty.call(OTHER_SCREEN_NAMES, first)) {
      state.screen = OTHER_SCREEN_NAMES[first];
    } else {
      state.warnings.push(pieces[0]);
    }
    startIdx = 1;
  }

  for (let i = startIdx; i < pieces.length; i++) {
    const piece = pieces[i];
    const eq = piece.indexOf("=");
    if (eq <= 0) {
      state.warnings.push(piece);
      continue;
    }
    const key = decodeFragmentValue(piece.slice(0, eq));
    const val = decodeFragmentValue(piece.slice(eq + 1));
    if (!FRAGMENT_KEYS.includes(key)) {
      state.warnings.push(piece);
      continue;
    }
    if (key === "tab" && !VALID_TABS.has(val)) {
      state.warnings.push(piece);
      continue;
    }
    // With the configuration read (`ctx`), a language is one the page has a table for; before it, the shape alone.
    if (key === "lang" && (!LANG_TAG.test(val) || (ctx && !getAvailableLangs().includes(val)))) {
      state.warnings.push(piece);
      continue;
    }
    if (key === "theme" && !VALID_THEMES.has(val)) {
      state.warnings.push(piece);
      continue;
    }
    if ((key === "layout" && !VALID_LAYOUTS.has(val)) || (key === "lacks" && !VALID_LACKS.has(val))) {
      state.warnings.push(piece);
      continue;
    }
    if (key === "show") {
      const parts = val.split(",").filter(Boolean);
      const kept = [];
      for (const sp of parts) {
        if (VALID_SHOW.has(sp)) kept.push(sp);
        else state.warnings.push("show=" + sp);
      }
      if (kept.length) state.params.show = kept.join(",");
      continue;
    }
    if (key === "kinds") {
      const parts = val.split(",").filter(Boolean);
      const kept = [];
      for (const kp of parts) {
        if (VALID_KINDS.has(kp)) kept.push(kp);
        else state.warnings.push("kinds=" + kp);
      }
      if (kept.length) state.params.kinds = kept.join(",");
      continue;
    }
    if (key === "view" && ctx && Array.isArray(ctx.views)) {
      if (!ctx.views.some((v) => v.id === val)) {
        state.warnings.push(piece);
        continue;
      }
    }
    if (key === "ext" && ctx && Array.isArray(ctx.extensions)) {
      const extObj = ctx.extensions.find((e) => e.id === val && e.slot === "top-tab");
      if (!extObj) {
        state.warnings.push(piece);
        continue;
      }
    }
    if (val !== "") state.params[key] = val;
  }

  return state;
}

export function serializeFragment(screen, params, options) {
  const omitToken = Boolean(options && options.omitToken);
  const parts = [];
  if (screen && FRAGMENT_SCREENS.includes(screen)) {
    const omitDefaultScreen = screen === "folder" && (params.view || params.ext);
    if (!omitDefaultScreen) parts.push(screen);
  }
  for (const key of FRAGMENT_KEYS) {
    if (omitToken && key === "token") continue;
    const val = params[key];
    if (val === undefined || val === null || val === "") continue;
    parts.push(key + "=" + encodeFragmentValue(val));
  }
  return "#" + parts.join("&");
}

export function hasShowFlag(params, flag) {
  if (!params || !params.show) return false;
  return params.show.split(",").includes(flag);
}

export function toggleShowFlag(params, flag) {
  const set = new Set((params.show || "").split(",").filter(Boolean));
  if (set.has(flag)) set.delete(flag);
  else set.add(flag);
  return Array.from(set).join(",");
}

export function buildShareLink(screen, params) {
  const base = window.location.href.split("#")[0];
  return base + serializeFragment(screen, params, { omitToken: true });
}
