// The answer of `Search by words`: one numbered row per thing found, in the order of `found`, which is the order
// the finder gives. Under an empty result, a sentence of the page from `searched` and `words`; the program's `hint`
// is shown only in the program's raw answer.

import { renderRawCall } from "../components/call-details.js";
import { renderKindPill } from "../components/pills.js";
import { thingAnchor } from "../components/thing-anchor.js";
import { el } from "../dom.js";
import { t } from "../messages.js";
import { cardTitleAndSubtitle } from "../titles.js";

function nothingFound(res, words) {
  const searched = typeof res.searched === "number" ? res.searched : 0;
  // Each word between the quotation marks of the language, as Check a table row quotes a value.
  const wordOf = (/** @type {string | string[] | { word?: string }} */ w) => {
    if (Array.isArray(w)) return w[0];
    if (w && typeof w === "object") return w.word;
    return String(w);
  };
  const wordList = words
    .map((w) => t("S.chrome.quoted", { v: wordOf(w) }))
    .join(", ");
  return el("p", { class: "notice" }, t(searched === 1 ? "S.try.found_none_single" : "S.try.found_none", { n: searched, words: wordList }));
}

// A link to the thing found; the fragment of the page goes with it, for a link opened elsewhere.
function foundItem(h, app) {
  const meta = cardTitleAndSubtitle(h, app.titles);
  const descText = meta.when || meta.summary;
  return el(
    "li",
    { class: "found-item" },
    renderKindPill(h.kind),
    " ",
    thingAnchor(h.address, app, { tab: "text", class: "found-link" }, meta.title),
    descText ? el("p", { class: "muted found-desc" }, descText) : null
  );
}

function wordCounts(words) {
  if (words.length === 0) return null;
  const list = words
    .map((w) => {
      if (Array.isArray(w)) return t("S.try.word_count", { word: t("S.chrome.quoted", { v: w[0] }), n: w[1] });
      if (w && typeof w === "object") return t("S.try.word_count", { word: t("S.chrome.quoted", { v: w.word }), n: w.n });
      return String(w);
    })
    .join(". ");
  return el("p", { class: "muted" }, t("S.try.words_counts", { list }));
}

export function renderFound(state, app) {
  const res = state.resultEnv.result || {};
  const hits = Array.isArray(res.hits) ? res.hits : [];
  const words = Array.isArray(res.words) ? res.words : [];
  const raw = Object.assign({ searched: res.searched, words: res.words, found: res.found, hits: res.hits }, Object.prototype.hasOwnProperty.call(res, "hint") ? { hint: res.hint } : {});
  return el(
    "section",
    { class: "try-result", "data-el": "try-found" },
    hits.length === 0 ? nothingFound(res, words) : [el("ol", { class: "found-list" }, hits.map((h) => foundItem(h, app))), wordCounts(words)],
    renderRawCall(raw, res.hint)
  );
}
