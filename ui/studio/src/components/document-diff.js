// DocumentDiff: the files of a preview with their hunks, each line with its numbers before and after. In its
// interactive form a hunk can be selected and, when `hunkDiscard` is set, discarded; a hunk is accepted as it is
// drawn, so it has no `Accept`. Every file the preview writes is named, a file with no line to show included.

import { pairMarks } from "../diff.js";
import { el } from "../dom.js";
import { t } from "../messages.js";

/** @param {string} type */
function lineSign(type) {
  if (type === "add") return "+";
  return type === "del" ? "-" : " ";
}

/** @param {string} type */
function lineSpoken(type) {
  if (type === "add") return t("S.diff.line_added");
  return type === "del" ? t("S.diff.line_removed") : "";
}

function renderLine(line, mark) {
  const sign = lineSign(line.type);
  const spoken = lineSpoken(line.type);
  const number = (n) => (n !== null && n !== undefined ? String(n) : "");
  // Inside a removed line and the added line paired with it, what differs is marked, as an aid to the eye.
  const text = mark && mark[1] !== ""
    ? el("span", { class: "diff-text" }, mark[0], el("mark", { class: "diff-mark" }, mark[1]), mark[2])
    : el("span", { class: "diff-text" }, line.text);
  return el(
    "div",
    { class: "diff-line diff-line-" + line.type },
    el("span", { class: "diff-ln", "aria-hidden": "true" }, number(line.oldLine)),
    el("span", { class: "diff-ln", "aria-hidden": "true" }, number(line.newLine)),
    el("span", { class: "diff-sign", "aria-hidden": "true" }, sign),
    spoken ? el("span", { class: "sr-only" }, spoken + " ") : null,
    text
  );
}

// `at` is the rank of the hunk among all those drawn and `total` their number: `Hunk {i} of {n}` from two on.
function renderHunk(hunk, hKey, at, total, options) {
  const meta = el(
    "div",
    { class: "diff-hunk-header" },
    el(
      "span",
      { class: "diff-hunk-range" },
      (total > 1 ? t("S.diff.hunk_of", { i: at + 1, n: total }) + ": " : "") + t("S.diff.hunk_lines", { added: hunk.added, removed: hunk.removed })
    )
  );
  if (options.interactive && options.hunkDiscard) {
    // One control, outlined and never filled: the one filled button of the screen stays that of the surface.
    meta.appendChild(
      el(
        "div",
        { class: "row-actions" },
        el(
          "button",
          {
            type: "button",
            class: "btn",
            "data-el": "diff-hunk-discard",
            onClick: (ev) => {
              ev.stopPropagation();
              if (options.onDiscard) options.onDiscard(hKey);
            }
          },
          t("S.diff.discard")
        )
      )
    );
  }
  const marks = pairMarks(hunk.lines);
  return el(
    "div",
    {
      class: "diff-hunk" + (options.selectedHunk === hKey ? " diff-hunk-selected" : ""),
      "data-el": "diff-hunk",
      tabindex: "0",
      onFocus: () => options.onSelectHunk && options.onSelectHunk(hKey),
      onClick: () => options.onSelectHunk && options.onSelectHunk(hKey)
    },
    meta,
    el("div", { class: "diff-hunk-body" }, hunk.lines.map((line, i) => renderLine(line, marks[i])))
  );
}

// Why a file is written with no line shown: removed, an index page the program writes, or only bytes no line shows.
export function fileReasonKey(file) {
  if (file.status === "removed") return "S.diff.file_removed";
  if (/(^|\/)INDEX\.md$/.test(String(file.path || ""))) return "S.diff.file_page";
  return "S.diff.file_no_lines";
}

// `options`: files ([{ path, status, hunks }]), interactive, hunkDiscard, pagesOnly, selectedHunk, onSelectHunk,
// onDiscard.
export function renderDocumentDiff(options) {
  /** @type {Record<string, string>} */
  const attrs = { class: "diff-root", "data-el": "diff-root" };
  if (options.focusable) {
    attrs.tabindex = "-1";
    attrs["aria-label"] = t("S.diff.region_label");
  }
  const root = el("div", attrs);
  const files = (options.files || []).map((f) => Object.assign({}, f, { hunks: Array.isArray(f.hunks) ? f.hunks : [] }));
  const total = files.reduce((n, f) => n + f.hunks.length, 0);

  // A change that only writes the index pages again says so once, in a card of its own.
  const pagesOnly = Boolean(options.pagesOnly) && total === 0;
  let at = 0;
  for (const f of pagesOnly ? [] : files) {
    // The name of a file stands inside the frame that holds its hunks, never floating beside them. A file written
    // with no line to show (an index page the program writes again, a removed file, line endings alone) is still
    // named, with the reason in one line: the count of files to write always matches the files named here.
    const fileBox = el("div", { class: "diff-file" }, f.path ? el("div", { class: "diff-file-header mono" }, f.path) : null);
    if (f.hunks.length === 0) {
      if (!f.path) continue;
      fileBox.appendChild(el("p", { class: "muted diff-file-reason", "data-el": "diff-file-reason" }, t(fileReasonKey(f))));
      root.appendChild(fileBox);
      continue;
    }
    for (const hunk of f.hunks) {
      fileBox.appendChild(renderHunk(hunk, f.path ? f.path + "#" + hunk.index : String(at), at, total, options));
      at++;
    }
    root.appendChild(fileBox);
  }

  // With no line to show, the sentence stands in a card of its own; for a change that only writes the index pages
  // again, it says so, never that nothing changes.
  if (pagesOnly || root.childNodes.length === 0) {
    root.appendChild(el("div", { class: "diff-file diff-empty" }, el("p", { class: "muted" }, t(pagesOnly ? "S.diff.pages_only" : "S.diff.no_lines"))));
  }
  return root;
}
