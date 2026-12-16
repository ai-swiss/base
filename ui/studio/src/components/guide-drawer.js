// The guide drawer of Page 0: the guide of the page itself and, when the server holds documentation, a second tab
// that lists it and opens a document in place.

import { GUIDE_SECTIONS, closeDoc, docTitle, listedDocs, openDoc, setDocsQuery } from "../docs.js";
import { el } from "../dom.js";
import { t } from "../messages.js";
import { closeGuide } from "../overlays.js";
import { declareRegions, redraw, region } from "../render.js";
import { icon } from "./icons.js";
import { focusDialog, trapFocus } from "./dialog.js";
import { docOpenerFor, renderSimpleMarkdown } from "./doc-reader.js";
import { renderTab, renderTablist } from "./tabs.js";

declareRegions("guide.body", "guide.list");

function setGuideTab(app, tab) {
  app.guideTab = tab;
  redraw("drawer");
}

function renderQuickGuide() {
  return [
    el("p", {}, t("S.guide.intro")),
    GUIDE_SECTIONS.map(([titleKey, bodyKey]) => el("section", { class: "guide-section" }, el("h3", {}, t(titleKey)), el("p", {}, t(bodyKey))))
  ];
}

function renderOpenDoc(app) {
  return [
    el(
      "div",
      { class: "row-inline" },
      el("button", { type: "button", class: "btn btn-ghost", id: "guide-doc-back", onClick: () => closeDoc() }, icon("arrow-left"), t("S.guide.docs_tab")),
      el("strong", {}, docTitle(app.activeDoc))
    ),
    app.activeDoc.failed
      ? el("p", { class: "refusal-box", role: "alert" }, t("S.guide.doc_failed"))
      : renderSimpleMarkdown(app.activeDoc.text || "", docOpenerFor(app, openDoc))
  ];
}

// The documents listedDocs keeps (those of the interface language when it has any, else the English ones), then
// the pages of the guide. A document that is not in the language of the page is marked by its language.
function renderDocItems(app) {
  const rank = (d) => (d.group === "docs" ? 0 : 1);
  const langOf = (d) => (d.group === "guide" ? "en" : d.lang);
  return listedDocs(app)
    .map((d, i) => ({ d, i }))
    .sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i)
    .map(({ d }) =>
      el(
        "li",
        {},
        el(
          "button",
          { type: "button", class: "row-btn", id: "guide-doc-" + d.id, onClick: () => openDoc(d.id) },
          el("strong", {}, docTitle(d)),
          el("span", { class: "muted mono" }, langOf(d) !== app.lang ? langOf(d).toUpperCase() : "")
        )
      )
    );
}

function renderDocsTab(app) {
  if (app.activeDoc) return renderOpenDoc(app);
  return [
    el("input", {
      type: "search",
      id: "guide-docs-search",
      class: "input",
      "aria-label": t("S.folder.filter_placeholder"),
      placeholder: t("S.folder.filter_placeholder"),
      value: app.docsQuery || "",
      onInput: (ev) => setDocsQuery(ev.target.value)
    }),
    region("guide.list", el("ul", { class: "guide-doc-list" }), () => renderDocItems(app))
  ];
}

export function renderGuideDrawer(isOpen, app) {
  if (!isOpen) return null;
  const hasLiveDocs = Array.isArray(app.docsList) && app.docsList.length > 0;
  const activeTab = hasLiveDocs && app.guideTab === "docs" ? "docs" : "quick";
  const bodyAttrs = hasLiveDocs
    ? { id: "guide-tabpanel", role: "tabpanel", "aria-labelledby": activeTab === "docs" ? "guide-tab-docs" : "guide-tab-quick" }
    : {};
  const body = region(
    "guide.body",
    el("div", Object.assign({ class: "modal-body", tabindex: "0" }, bodyAttrs)),
    () => (activeTab === "docs" ? renderDocsTab(app) : renderQuickGuide())
  );
  const card = el(
    "div",
    {
      class: "modal-card guide-drawer",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "guide-drawer-title",
      tabIndex: "-1",
      onKeyDown: (ev) => trapFocus(ev, ev.currentTarget)
    },
    el(
      "div",
      { class: "modal-header" },
      el("h2", { id: "guide-drawer-title" }, t("S.guide.title")),
      el("button", { type: "button", class: "btn btn-ghost", onClick: () => closeGuide() }, t("S.chrome.close"))
    ),
    hasLiveDocs
      ? renderTablist(
          {},
          renderTab("guide-tab-quick", activeTab === "quick", t("S.guide.btn"), () => setGuideTab(app, "quick"), { "aria-controls": "guide-tabpanel" }),
          renderTab("guide-tab-docs", activeTab === "docs", t("S.guide.docs_tab"), () => setGuideTab(app, "docs"), { "aria-controls": "guide-tabpanel" })
        )
      : null,
    body
  );
  // The drawer takes the focus when it opens; a redraw after a click inside it leaves the focus where it is.
  focusDialog(card);
  return el(
    "div",
    {
      class: "modal-backdrop",
      onClick: (ev) => {
        if (ev.target === ev.currentTarget) closeGuide();
      }
    },
    card
  );
}
