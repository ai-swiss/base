// A document of the documentation as a page: its Markdown drawn as headings, lists, tables and code, its links to
// other listed documents as buttons that open them.

import { docTitle } from "../docs.js";
import { el } from "../dom.js";
import { inlineTokens, markdownBlocks } from "../markdown.js";
import { t } from "../messages.js";

function isSoloLinkLine(tokens) {
  const meaningful = tokens.filter((x) => !(x.type === "text" && !x.text.trim()));
  if (meaningful.length === 1 && (meaningful[0].type === "em" || meaningful[0].type === "strong")) {
    return isSoloLinkLine(meaningful[0].children || inlineTokens(meaningful[0].text));
  }
  return (
    meaningful.length > 0 &&
    meaningful[meaningful.length - 1].type === "link" &&
    (meaningful.length === 1 || (meaningful.length === 2 && meaningful[0].type === "text" && /:\s*$/.test(meaningful[0].text)))
  );
}

// The length up to which a code span is kept whole on its line: a name, a mark, a short command.
const SHORT_CODE = 24;

// A line of a document: code spans as code, never with their backticks; a link as its text, which opens
// the document when the list holds the file it names, else stays plain text, drawn as no link since it leads nowhere
// in the page; strong and emphasis as such.
function renderInlineTokens(tokens, openDocFor, solo) {
  return tokens.map((tok) => {
    // A short code span stays on one line: a name or a mark cut in two reads as two words.
    if (tok.type === "code") return el("code", { class: tok.text.length <= SHORT_CODE ? "code-short" : null }, tok.text);
    if (tok.type === "strong") return el("strong", {}, ...renderInlineTokens(tok.children || inlineTokens(tok.text), openDocFor, solo));
    if (tok.type === "em") return el("em", {}, ...renderInlineTokens(tok.children || inlineTokens(tok.text), openDocFor, solo));
    if (tok.type === "link") {
      const hit = typeof openDocFor === "function" ? openDocFor(tok.href) : null;
      // A link whose text is a file path opens the listed document under its title.
      const pathText = /^[\w./-]+\.md$/i.test(String(tok.text).replace(/`/g, "").trim());
      const inner = hit && pathText ? [hit.title] : renderInlineTokens(tok.children || inlineTokens(tok.text), null, false);
      return hit
        ? el("button", { type: "button", class: "btn-link doc-link" + (solo ? " doc-link-solo" : ""), onClick: hit.open }, ...inner)
        : el("span", { class: "doc-link-text" }, ...inner);
    }
    return tok.text;
  });
}

function renderInlineMarkdown(text, openDocFor) {
  const tokens = inlineTokens(text);
  // A link alone on its line, or after a short label that ends with a colon, is a target of its own, as high as a
  // control.
  return renderInlineTokens(tokens, openDocFor, isSoloLinkLine(tokens));
}

// `title` is the title the page already shows above the document: a first heading that says it again is left out.
export function renderSimpleMarkdown(mdText, openDocFor, title) {
  const frag = el("div", { class: "guide-doc-article" });
  const line = (x) => renderInlineMarkdown(x, openDocFor);
  const blocks = markdownBlocks(mdText);
  const first = blocks[0];
  const said = (x) => String(x || "").replace(/[`*_]/g, "").trim().toLowerCase();
  if (title && first && /^h[2-4]$/.test(first.type) && said(first.text) === said(title)) blocks.shift();
  for (const b of blocks) {
    if (b.type === "pre") frag.appendChild(el("pre", { class: "code-preview" }, b.text));
    else if (b.type === "table") {
      frag.appendChild(
        el(
          "div",
          { class: "table-scroll" },
          el(
            "table",
            { class: "data-table" },
            el("thead", {}, el("tr", {}, ...b.header.map((h) => el("th", { scope: "col" }, ...line(h))))),
            el("tbody", {}, ...b.rows.map((r) => el("tr", {}, ...r.map((c) => el("td", {}, ...line(c))))))
          )
        )
      );
    }
    else if (b.type === "ul" || b.type === "ol") frag.appendChild(el(b.type, {}, ...b.items.map((it) => el("li", {}, line(it)))));
    else if (b.type === "quote") frag.appendChild(el("blockquote", { class: "doc-quote" }, line(b.text)));
    else if (b.type === "names") frag.appendChild(el("p", { class: "doc-names" }, t("S.member.names_line", { names: b.items.join(", ") })));
    else frag.appendChild(el(b.type, {}, line(b.text)));
  }
  return frag;
}

// The path of a listed document in the repository: `en/<name>` is docs/<name>.md, `fr/<name>` is
// docs/fr/<name>.md, and a page of the guide is named by its path.
export function docPath(d) {
  if (!d) return "";
  if (d.group === "guide") return String(d.id);
  return d.lang === "en" ? "docs/" + String(d.id).replace(/^en\//, "") + ".md" : "docs/" + String(d.id) + ".md";
}

// The document of the list that a link of a document names: its target resolved against the path of the document
// that holds it, then looked for among the paths of the list. Nothing is fetched for a link the list does not hold.
export function docOpenerFor(app, openDoc) {
  const list = Array.isArray(app.docsList) ? app.docsList : [];
  const current = list.find((d) => app.activeDoc && d.id === app.activeDoc.id);
  const base = current ? docPath(current).split("/").slice(0, -1) : [];
  return (href) => {
    const target = String(href || "").split("#")[0];
    if (!target || /^[a-z]+:/i.test(target)) return null;
    const segs = target.startsWith("/") ? [] : base.slice();
    for (const part of target.replace(/^\//, "").split("/")) {
      if (part === "..") segs.pop();
      else if (part && part !== ".") segs.push(part);
    }
    const resolved = segs.join("/");
    const hit = list.find((d) => docPath(d) === resolved);
    return hit ? { open: () => openDoc(hit.id), title: docTitle(hit) } : null;
  };
}
