// Thing: the tab Text, the text of the thing with its references as links, read as lines or as a page, with the
// rail of context beside it.

import { renderDocumentDiff } from "../components/document-diff.js";
import { buildHunks } from "../diff.js";
import { thingAnchor } from "../components/thing-anchor.js";
import { el } from "../dom.js";
import { app as page } from "../state.js";
import { inlineTokens, markdownBlocks } from "../markdown.js";
import { t } from "../messages.js";
import { isExportMode } from "../recorded.js";
import { declareRegions, invalidate, region } from "../render.js";
import { sameWords, shownTitle, toolName } from "../titles.js";
import { ownText, renderTextEditor } from "./thing-edit.js";
import { gateSentence, renderLinkList, section, thingLink } from "./thing-links.js";

declareRegions("thing.panel", "thing.rail");

function refLink(app, target, text) {
  return thingAnchor(target, app, { tab: null, class: "btn-link" }, text);
}

// A line of the source with the spans that `references` names turned into links to their targets.
function renderLineWithRefs(line, lineRefs, app) {
  if (!app || !Array.isArray(lineRefs) || lineRefs.length === 0) return line;
  const cps = Array.from(line);
  const sorted = lineRefs
    .filter((r) => Array.isArray(r) && Number.isInteger(r[1]) && Number.isInteger(r[2]) && r[1] >= 1 && r[2] >= r[1] && r[2] <= cps.length && r[4])
    .slice()
    .sort((a, b) => a[1] - b[1]);
  if (sorted.length === 0) return line;
  const parts = [];
  let pos = 0;
  for (const r of sorted) {
    const start0 = r[1] - 1;
    const end0 = r[2];
    if (start0 < pos) continue;
    if (start0 > pos) parts.push(cps.slice(pos, start0).join(""));
    parts.push(refLink(app, String(r[4]), cps.slice(start0, end0).join("")));
    pos = end0;
  }
  if (pos < cps.length) parts.push(cps.slice(pos).join(""));
  return parts;
}

function renderNumberedLines(text, first, refs, app) {
  const lines = String(text).split("\n");
  const start = Number.isInteger(first) ? first : 1;
  const refsByLine = new Map();
  for (const r of Array.isArray(refs) ? refs : []) {
    if (!Array.isArray(r) || !Number.isInteger(r[0])) continue;
    if (!refsByLine.has(r[0])) refsByLine.set(r[0], []);
    refsByLine.get(r[0]).push(r);
  }
  return el(
    "div",
    { class: "numbered-text", role: "group" },
    lines.map((line, i) => {
      const lineNo = start + i;
      const content = renderLineWithRefs(line, refsByLine.get(lineNo), app);
      return el(
        "div",
        { class: "numbered-line" },
        el("span", { class: "line-no", "aria-hidden": "true" }, String(lineNo)),
        el("span", { class: "line-text" }, ...(Array.isArray(content) ? content : [content]))
      );
    })
  );
}

// Inline Markdown tokens as nodes; a link whose target `references` resolved opens that thing. A link the program
// did not resolve is drawn as its words: it is no code, and it cannot be followed from here.
function drawInline(tokens, refByHref, app) {
  return (tokens || []).map((tok) => {
    if (tok.type === "code") return el("code", {}, tok.text);
    if (tok.type === "strong") return el("strong", {}, drawInline(tok.children || [], refByHref, app));
    if (tok.type === "em") return el("em", {}, drawInline(tok.children || [], refByHref, app));
    if (tok.type !== "link") return tok.text;
    const resolved = refByHref.get(tok.href);
    const labelNodes = drawInline(tok.children || [], refByHref, app);
    const label = labelNodes.length ? labelNodes : tok.text || tok.href;
    if (!resolved) return el("span", { class: "unresolved-link" }, label);
    return thingAnchor(resolved, app || page, { tab: "text", class: "doc-link" }, label);
  });
}

// A heading that says what the page already says above the text (the title of the thing, or the link that names an
// entry) is not drawn a second time by the readable view. The source view shows every line.
function withoutRepeatedHeading(blocks, title) {
  const first = blocks[0];
  const repeats = first && /^h[2-4]$/.test(first.type) && (sameWords(first.text, title) || sameWords(toolName(first.text), title));
  return repeats ? blocks.slice(1) : blocks;
}

// The `Use when:` line of a way of working is said by the header of the page (When to open it): the readable view
// leaves it out, as it leaves out the title. The token itself stays in the source view and in the file.
export function withoutWhenLine(blocks, kind) {
  if (kind !== "way of working") return blocks;
  const at = blocks.findIndex((b) => b.type === "p" && /^Use when:\s/.test(String(b.text)));
  return at >= 0 && at <= 1 ? blocks.slice(0, at).concat(blocks.slice(at + 1)) : blocks;
}

function readableBlock(b, inline) {
  if (b.type === "pre") return el("pre", { class: "code-preview" }, b.text);
  if (b.type === "table") {
    return el(
      "div",
      { class: "table-scroll" },
      el(
        "table",
        { class: "data-table" },
        el("thead", {}, el("tr", {}, b.header.map((h) => el("th", { scope: "col" }, inline(h))))),
        el("tbody", {}, b.rows.map((r) => el("tr", {}, r.map((c) => el("td", {}, inline(c))))))
      )
    );
  }
  if (b.type === "ul" || b.type === "ol") return el(b.type, { class: "readable-list" }, b.items.map((it) => el("li", {}, inline(it))));
  if (b.type === "quote") return el("blockquote", { class: "doc-quote" }, inline(b.text));
  if (b.type === "names") return el("p", { class: "muted" }, t("S.member.names") + ": " + b.items.join(", "));
  const tag = ["h2", "h3", "h4", "p"].includes(b.type) ? b.type : "p";
  return el(tag, {}, inline(b.text));
}

// `references` names a link by its line and by the columns of its target in that line (code points, from 1). The
// readable view finds a link by the target as written: the span is read back from the text, and a target written
// the same way twice resolves the same way.
function referenceTargets(text, first, refs) {
  const lines = String(text || "").split("\n");
  const start = Number.isInteger(first) ? first : 1;
  const byHref = new Map();
  for (const r of Array.isArray(refs) ? refs : []) {
    if (!Array.isArray(r) || !Number.isInteger(r[0]) || !Number.isInteger(r[1]) || !Number.isInteger(r[2]) || typeof r[4] !== "string") continue;
    const line = lines[r[0] - start];
    if (typeof line !== "string") continue;
    const href = Array.from(line).slice(r[1] - 1, r[2]).join("");
    if (href) byHref.set(href, r[4]);
  }
  return byHref;
}

function renderReadableMarkdown(tx, title, refs, app, kind) {
  const refByHref = referenceTargets(tx.text, tx.first, refs);
  const inline = (source) => drawInline(inlineTokens(source), refByHref, app);
  const blocks = withoutWhenLine(withoutRepeatedHeading(markdownBlocks(String(tx.text || "")), title), kind);
  return el("div", { class: "readable-sheet" }, blocks.map((b) => readableBlock(b, inline)));
}

/** @param {string} heading @param {any[]} rows @param {any} titles @param {((row: any) => any) | undefined} [extra] */
function contextCard(heading, rows, titles, extra) {
  return el("section", { class: "context-card" }, el("h3", {}, heading, el("span", { class: "count" }, String(rows.length))), renderLinkList(rows, titles, extra));
}

// The cards of the rail beside the text: what a way of working delivers and uses, the ways a rule is delivered to.
function railCards(entry, state, app) {
  const raw = entry.raw || {};
  const cards = [];
  if (entry.kind === "way of working") {
    if (Array.isArray(raw.delivered) && raw.delivered.length > 0) cards.push(contextCard(t("S.thing.delivered_rules"), raw.delivered, app.titles));
    // Each tool with its gate beside it: where the person's yes will be asked when it runs.
    if (Array.isArray(raw.tools) && raw.tools.length > 0) cards.push(contextCard(t("S.thing.tools"), raw.tools, app.titles, (/** @type {any} */ row) => gateSentence(raw, Array.isArray(row) ? row[0] : row)));
    if (Array.isArray(raw.uses) && raw.uses.length > 0) cards.push(contextCard(t("S.thing.uses"), raw.uses, app.titles));
  } else if (entry.kind === "rule" && state.facts && state.facts.ok) {
    const mine = state.facts.delivered.filter((d) => d.rule === entry.address).map((d) => d.way);
    if (mine.length > 0) cards.push(contextCard(t("S.thing.tab.rule"), mine, state.facts.titles));
  }
  return cards;
}

function textModeButton(state, mode, dataEl, label) {
  const on = (state.textMode || "readable") === mode;
  return el(
    "button",
    {
      type: "button",
      class: "seg-btn",
      "aria-pressed": on ? "true" : "false",
      "data-el": dataEl,
      onClick: () => {
        state.textMode = mode;
        invalidate("thing.panel");
      }
    },
    label
  );
}

// The line above the text: the file it is read from, and the choice between the two views. While the text is
// edited the field shows the source, so the choice is not offered.
function textHead(entry, state) {
  const raw = entry.raw || {};
  return el(
    "div",
    { class: "zone-head text-head" },
    el("span", { class: "text-file" }, raw.file || entry.file || entry.address),
    state.activeAction === "edit_text"
      ? null
      : el(
          "div",
          { class: "segmented", role: "group", "aria-label": t("S.thing.view.label") },
          textModeButton(state, "readable", "thing-view-readable", t("S.thing.view.readable")),
          textModeButton(state, "source", "thing-view-source", t("S.thing.view.source"))
        )
  );
}

// With `from` in the fragment: the lines of the thing that changed since that state.
function fromDiff(entry, state, app) {
  const raw = entry.raw || {};
  const { hunks } = buildHunks(ownText(state.fromEntry) || "", ownText(entry) || "", 3);
  if (hunks.length === 0) return el("p", { class: "muted" }, t("S.change.compare_same"));
  return el(
    "div",
    { class: "thing-from-diff" },
    el("p", { class: "muted" }, t("S.thing.from_to_disk", { from: app.params.from })),
    renderDocumentDiff({ files: [{ path: raw.file || entry.file || entry.address, hunks }], interactive: false })
  );
}

// One entry of `texts`. The thing's own text stands first, under the title of the page; an entry of another thing
// is headed by the link that names it and by its lines. The own text gives its place to the editor while edited.
function textEntry(entry, tx, txIdx, mode, state, app) {
  const raw = entry.raw || {};
  const own = tx.address === entry.address;
  const block = el("article", { class: "text-entry" });
  if (own && state.activeAction === "edit_text" && tx.text === ownText(entry)) {
    block.appendChild(renderTextEditor(state));
    return block;
  }
  if (mode === "source" || !own) {
    block.appendChild(
      el(
        "div",
        { class: "text-entry-head" },
        own ? null : el("h2", {}, thingLink(tx.address, app.titles)),
        el("span", { class: "muted" }, t("S.thing.source_lines", { file: tx.file || "-", first: tx.first ?? "-", last: tx.last ?? "-" }))
      )
    );
  }
  const refs = txIdx === 0 ? raw.references : null;
  const hasText = typeof tx.text === "string" && (tx.lines || tx.text.length > 0);
  const title = own ? state.shownTitle || shownTitle(entry, app.titles) : shownTitle({ address: tx.address }, app.titles);
  const body = !hasText
    ? el("p", { class: "muted" }, t("S.thing.not_text"))
    : mode === "readable"
    ? renderReadableMarkdown(tx, title, refs, app, own ? entry.kind : null)
    : renderNumberedLines(tx.text, tx.first, refs, app);
  if (tx.nature === "information" && tx.address !== entry.address) {
    block.appendChild(el("div", { class: "info-frame" }, el("div", { class: "info-frame-label" }, t("S.thing.info_frame")), body));
  } else {
    block.appendChild(body);
  }
  return block;
}

export function renderTextTab(entry, state, app) {
  const mode = state.textMode || "readable";
  const panel = el("section", { id: "thing-panel-text", class: "thing-panel", role: "tabpanel", "aria-labelledby": "thing-tab-text", "data-el": "thing-text-panel" });
  const raw = entry.raw || {};
  const texts = Array.isArray(raw.texts) ? raw.texts : [];
  if (texts.length > 0) panel.appendChild(textHead(entry, state));
  if (app.params.from && state.fromEntry) panel.appendChild(fromDiff(entry, state, app));
  let holder = panel;
  if (entry.kind === "information" || texts.some((x) => x && x.nature === "information" && x.address === entry.address)) {
    holder = el("div", { class: "info-frame", "data-el": "thing-info-frame" }, el("div", { class: "info-frame-label" }, t("S.thing.info_frame")));
    panel.appendChild(holder);
  }
  if (texts.length === 0) {
    holder.appendChild(el("p", { class: "muted" }, t("S.thing.source_lines", { file: raw.file || entry.file || "-", first: raw.first ?? "-", last: raw.last ?? "-" })));
    holder.appendChild(el("p", { class: "muted" }, isExportMode() ? t("S.thing.text_not_in_export") : t("S.thing.not_text")));
  }
  texts.forEach((tx, txIdx) => {
    if (tx) holder.appendChild(textEntry(entry, tx, txIdx, mode, state, app));
  });
  if (railCards(entry, state, app).length === 0) return panel;
  const rail = el("aside", { class: "thing-context-rail", "aria-label": t("S.thing.context_title") });
  return el("div", { class: "thing-split-layout" }, panel, region("thing.rail", rail, () => railCards(entry, state, app)));
}
