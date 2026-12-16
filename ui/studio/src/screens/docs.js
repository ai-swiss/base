// Screen: Docs. The guide of the page itself, and the documentation the server holds: a rail that lists the
// documents and an article that shows the one open.

import { GUIDE_SECTIONS, closeDoc, docTitle, forgetDoc, listedDocs, loadDoc, loadDocsList, openDoc, setDocsQuery } from "../docs.js";
import { el } from "../dom.js";
import { markdownBlocks } from "../markdown.js";
import { t } from "../messages.js";
import { reload, updateParams } from "../navigation.js";
import { isExportMode } from "../recorded.js";
import { declareRegions, redraw, region } from "../render.js";
import { app } from "../state.js";
import { docOpenerFor, docPath, renderSimpleMarkdown } from "../components/doc-reader.js";

declareRegions("docs.rail", "docs.list", "docs.article");

// An export holds no documentation: it shows the guide of the page alone. The key `doc` of the fragment names the
// document shown: a load with no `doc` shows the guide. A document whose read failed is read again by each load,
// Reload included.
export async function loadDocsScreen(app) {
  if (app.docsList === null && !isExportMode()) await loadDocsList();
  if (!app.params.doc) forgetDoc();
  else if (!isExportMode() && (!app.activeDoc || app.activeDoc.id !== app.params.doc || app.activeDoc.failed)) {
    await loadDoc(app.params.doc);
  }
  return {};
}

// A click of the page opens a document and writes its name in the fragment, so that the address opens it again.
// The regions are already drawn by then, and the change says so (`{ fromPage: true }`): `viewRegions` asks for no
// load. Any other change of `doc` (the history, an address typed) is a load.

// The document opened by the page takes the focus on its title once it is drawn, and its top is brought into view:
// the rail may have been scrolled far from it, and a reader of the screen hears which document opened.
export function focusArticleTitle() {
  const heading = typeof document !== "undefined" ? document.getElementById("docs-article-title") : null;
  if (!heading) return;
  heading.focus({ preventScroll: true });
  if (typeof heading.scrollIntoView === "function") heading.scrollIntoView({ block: "start" });
}

export async function show(docId) {
  const opened = docId ? openDoc(docId) : (closeDoc(), null);
  updateParams({ doc: docId }, { fromPage: true });
  await opened;
  // A later choice has replaced this one: the focus is that choice's to move.
  if ((docId || null) !== (app.activeDoc ? app.activeDoc.id : null)) return;
  redraw("docs.rail", "docs.article");
  focusArticleTitle();
}

function viewRegions(keys, _app, intent) {
  return intent && intent.fromPage && keys.every((k) => k === "doc") ? [] : null;
}

function railButton(id, label, current, onClick) {
  return el(
    "button",
    { type: "button", id, class: "rail-btn", "aria-current": current ? "true" : "false", onClick },
    label
  );
}

// The two pages a reader starts with lead the list of the documentation, in either language; the others keep the
// order the server gives. A page that is not listed is simply not lifted.
const START_PAGES = ["en/discovery", "en/quickstart", "fr/decouverte", "fr/demarrage-rapide"];

export function railOrder(docs) {
  const rank = (d) => {
    const i = START_PAGES.indexOf(d.id);
    return i === -1 ? START_PAGES.length : i;
  };
  return docs.map((d, i) => [d, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(([d]) => d);
}

// The pages of the guide are in English. In another language their group is folded, unless it holds the document
// open or the filter is typed: the list then leads with the pages of the page language.
function renderDocList(app) {
  const docs = listedDocs(app);
  const button = (d) => railButton("docs-rail-" + d.id, docTitle(d), Boolean(app.activeDoc && app.activeDoc.id === d.id), () => show(d.id));
  const own = railOrder(docs.filter((d) => d.group === "docs"));
  const guide = docs.filter((d) => d.group === "guide");
  const out = [];
  if (own.length > 0) out.push(el("div", { class: "rail-group-title" }, t("S.guide.docs_tab")), ...own.map(button));
  if (guide.length > 0) {
    if (app.lang === "en") out.push(el("div", { class: "rail-group-title" }, t("S.guide.group_english")), ...guide.map(button));
    else {
      const open = Boolean((app.docsQuery || "").trim()) || guide.some((d) => app.activeDoc && app.activeDoc.id === d.id);
      out.push(el("details", { class: "rail-fold", open }, el("summary", { class: "rail-group-title" }, t("S.guide.group_english")), ...guide.map(button)));
    }
  }
  return out;
}

// Where the rail stands above the article (the layout puts it beside the article from 1024 px on), it is folded behind
// one control named after the document open, so that the article starts on the first screen.
const RAIL_ABOVE = "(max-width: 1023px)";

function railAbove() {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(RAIL_ABOVE).matches;
  } catch (_) {
    return false;
  }
}

function renderRail(app) {
  const hasLiveDocs = Array.isArray(app.docsList) && app.docsList.length > 0;
  const entries = [
    hasLiveDocs
      ? el("input", {
          type: "search",
          id: "docs-screen-search",
          class: "input",
          "aria-label": t("S.docs.filter_label"),
          placeholder: t("S.docs.filter_label"),
          value: app.docsQuery || "",
          onInput: (ev) => setDocsQuery(ev.target.value)
        })
      : null,
    railButton("docs-rail-guide", t("S.guide.title"), !app.activeDoc, () => show(null)),
    hasLiveDocs ? region("docs.list", el("div", { "data-region": "docs.list", class: "docs-rail-list" }), () => renderDocList(app)) : null
  ];
  if (!railAbove()) return entries;
  const shown = app.activeDoc ? railTitleOf(app, app.activeDoc.id) : t("S.guide.title");
  return el("details", { class: "docs-rail-fold" }, el("summary", { class: "docs-rail-summary" }, t("S.docs.rail_summary", { title: shown })), entries);
}

// The title a document has in the rail, also while it is read.
function railTitleOf(app, docId) {
  const listed = Array.isArray(app.docsList) ? app.docsList.find((d) => d.id === docId) : null;
  return listed ? docTitle(listed) : docTitle(app.activeDoc);
}

// The title of a document on its page: its own first `# ` heading, which the text then does not repeat, else the
// title of the rail. One title is shown.
export function articleTitle(doc, listedTitle) {
  const first = markdownBlocks(doc && doc.text ? doc.text : "")[0];
  if (first && first.type === "h2" && first.text.trim()) return first.text.replace(/[`*_]/g, "").trim();
  return listedTitle;
}

function articleHeading(text) {
  return el("h1", { id: "docs-article-title", tabIndex: "-1" }, text);
}

function renderArticle(app) {
  const doc = app.activeDoc;
  if (doc && doc.loading) {
    return [
      el("header", { class: "page-head" }, articleHeading(railTitleOf(app, doc.id))),
      el("p", { class: "muted", role: "status" }, t("S.docs.reading"))
    ];
  }
  if (doc) {
    const listed = Array.isArray(app.docsList) ? app.docsList.find((d) => d.id === doc.id) : null;
    const title = doc.failed ? railTitleOf(app, doc.id) : articleTitle(doc, railTitleOf(app, doc.id));
    const docLang = (listed && listed.lang) || doc.lang || (listed && listed.group === "guide" ? "en" : null);
    const body = doc.failed
      ? el(
          "p",
          { class: "refusal-box", role: "alert" },
          t("S.guide.doc_failed"),
          " ",
          el("button", { type: "button", class: "btn", onClick: () => reload() }, t("S.chrome.reload"))
        )
      : renderSimpleMarkdown(doc.text || "", docOpenerFor(app, show), title);
    const foreignLang = !doc.failed && docLang && docLang !== app.lang;
    return [
      el("header", { class: "page-head" }, articleHeading(title), listed ? el("span", { class: "thing-address" }, docPath(listed)) : null),
      foreignLang ? el("div", { lang: docLang }, body) : body
    ];
  }
  return [
    el("header", { class: "page-head" }, articleHeading(t("S.guide.title")), el("p", { class: "lead" }, t("S.guide.intro"))),
    // The list of the documentation could not be read: said here, with the way to ask again, never shown as "none".
    app.docsUnread !== null
      ? el(
          "p",
          { class: "refusal-box", role: "alert" },
          t("S.docs.unread", { status: app.docsUnread }),
          " ",
          el("button", { type: "button", class: "btn", onClick: () => reload() }, t("S.chrome.reload"))
        )
      : null,
    GUIDE_SECTIONS.map(([titleKey, bodyKey]) => el("section", { class: "guide-section" }, el("h2", {}, t(titleKey)), el("p", {}, t(bodyKey))))
  ];
}

export function renderDocsScreen(state, app) {
  return el(
    "div",
    { class: "screen-docs", "data-el": "docs-screen" },
    region("docs.rail", el("nav", { class: "docs-rail", "aria-label": t("S.guide.docs_tab") }), () => renderRail(app)),
    region("docs.article", el("article", { class: "docs-article", "aria-labelledby": "docs-article-title" }), () => renderArticle(app))
  );
}

export const docsScreen = { load: loadDocsScreen, draw: renderDocsScreen, viewRegions };
