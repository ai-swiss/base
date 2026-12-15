// A view of the configuration: the rows its `where` keeps, in its columns, under its `group_by` headings, drawn by
// the page from the list of the folder with no code of the author of the view. Its filter and its sort redraw the
// rows alone.

import { addressNodes, el, formatCellValue } from "../dom.js";
import { compareUtf8Bytes } from "../text.js";
import { t, columnLabel, labelOf } from "../messages.js";
import { navigate, updateParams } from "../navigation.js";
import { declareRegions, region } from "../render.js";
import { renderKindPill } from "./pills.js";
import { thingAnchor } from "./thing-anchor.js";

declareRegions("view.rows");

const DEFAULT_COLUMNS = ["address", "description", "kind"];

// The columns a view may name that the page knows: each is said with the label Details gives the same field, in the
// language of the page. A `meta.<key>` column is said by its key, the word the author of the folder chose.
const KNOWN_COLUMNS = {
  address: "S.member.address",
  title: "S.member.title",
  description: "S.member.description",
  kind: "S.member.kind",
  delivered: "S.member.delivered"
};

export function viewColumnLabel(col) {
  if (KNOWN_COLUMNS[col]) return t(KNOWN_COLUMNS[col]);
  if (typeof col === "string" && col.startsWith("meta.")) return col.slice(5);
  return columnLabel(col);
}

// The groups the person closed, by view and heading path, so that a redraw of the rows (each key of the filter)
// draws them closed again. Kept for the life of the page.
const closedGroups = new Set();

// The sort of the view: the key of the fragment, else that of the view, else its first column; `-` reverses.
function sortOf(viewDef, cols, app) {
  const raw = app.params.sort || viewDef.sort || cols[0];
  const desc = raw.startsWith("-");
  return { key: desc ? raw.slice(1) : raw, desc };
}

// A number, or a text that writes one as the program prints numbers (`12`, `-3.5`): compared by value.
const NUMERIC_TEXT = /^-?\d+(?:\.\d+)?$/;
function numberOf(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && NUMERIC_TEXT.test(v)) return Number(v);
  return null;
}

// Numbers by value (given as numbers or as text), everything else by the bytes of its text; empty values last;
// equal rows keep their order.
export function sortViewRows(rows, sort) {
  const isEmpty = (v) => v === null || v === undefined || v === "";
  return rows
    .map((row, idx) => ({ row, idx }))
    .sort((x, y) => {
      const va = x.row[sort.key];
      const vb = y.row[sort.key];
      if (isEmpty(va) !== isEmpty(vb)) return isEmpty(va) ? 1 : -1;
      if (isEmpty(va)) return x.idx - y.idx;
      const na = numberOf(va);
      const nb = numberOf(vb);
      const cmp = na !== null && nb !== null ? (na < nb ? -1 : na > nb ? 1 : 0) : compareUtf8Bytes(String(va), String(vb));
      if (cmp !== 0) return sort.desc ? -cmp : cmp;
      return x.idx - y.idx;
    })
    .map((x) => x.row);
}

// The first column of a row with an address is its link: the title first, the address under it. A row with no
// address opens nothing and takes no focus.
function firstCell(row, col, app) {
  if (!row.address) return el("td", {}, formatCellValue(row[col]));
  const title = row.title || row.address;
  return el(
    "td",
    { class: "thing-row-title" },
    thingAnchor(row.address, app, { class: "thing-row-link" }, col === "address" ? title : formatCellValue(row[col])),
    col === "address" && title !== row.address ? el("span", { class: "thing-row-address mono muted" }, ...addressNodes(row.address)) : null
  );
}

function cellOf(row, col, idx, app) {
  if (idx === 0) return firstCell(row, col, app);
  if (col === "kind" && row[col]) return el("td", {}, renderKindPill(row[col]));
  return el("td", {}, formatCellValue(row[col]));
}

function renderTable(items, cols, sort, app) {
  const thead = el(
    "thead",
    {},
    el(
      "tr",
      {},
      cols.map((col) =>
        el(
          "th",
          { scope: "col", "aria-sort": sort.key === col ? (sort.desc ? "descending" : "ascending") : "none" },
          el(
            "button",
            { type: "button", class: "th-sort-btn", onClick: () => updateParams({ sort: sort.key === col && !sort.desc ? "-" + col : col }) },
            viewColumnLabel(col)
          )
        )
      )
    )
  );
  const tbody = el(
    "tbody",
    {},
    items.map((row) =>
      el(
        "tr",
        row.address
          ? {
              // A click anywhere on the row opens the thing too; the link of its first cell is what a keyboard meets.
              class: "clickable-row",
              onClick: (ev) => {
                if (ev.target && typeof ev.target.closest === "function" && ev.target.closest("a")) return;
                navigate("thing", { at: row.address, tab: "text" });
              }
            }
          : {},
        cols.map((col, idx) => cellOf(row, col, idx, app))
      )
    )
  );
  return el("div", { class: "table-scroll" }, el("table", { class: "data-table" }, thead, tbody));
}

// One level of headings per column of `group_by`, in the order of their values, the rows without a value last.
function renderGroups(rows, groupCols, depth, table, path) {
  if (depth >= groupCols.length) return [table(rows)];
  const byValue = new Map();
  for (const r of rows) {
    const k = formatCellValue(r[groupCols[depth]]);
    if (!byValue.has(k)) byValue.set(k, []);
    byValue.get(k).push(r);
  }
  const order = (a, b) => (a === b ? 0 : a === "-" ? 1 : b === "-" ? -1 : compareUtf8Bytes(a, b));
  return Array.from(byValue.keys()).sort(order).map((k) => {
    const id = path + "\u0000" + k;
    return el(
      "details",
      {
        class: "view-group-details",
        "data-el": "view-table-group",
        open: !closedGroups.has(id),
        onToggle: (ev) => {
          if (ev.currentTarget.open) closedGroups.delete(id);
          else closedGroups.add(id);
        }
      },
      el("summary", {}, k),
      el("div", { class: "view-group-inner" }, ...renderGroups(byValue.get(k), groupCols, depth + 1, table, id))
    );
  });
}

function renderRows(viewDef, rows, app) {
  if (rows.length === 0) return el("p", { class: "muted" }, t("S.folder.view_empty"));
  const cols = Array.isArray(viewDef.columns) && viewDef.columns.length > 0 ? viewDef.columns : DEFAULT_COLUMNS;
  const sort = sortOf(viewDef, cols, app);
  const sorted = sortViewRows(rows, sort);
  const table = (items) => renderTable(items, cols, sort, app);
  if (!viewDef.group_by) return table(sorted);
  return renderGroups(sorted, Array.isArray(viewDef.group_by) ? viewDef.group_by : [viewDef.group_by], 0, table, String(viewDef.id));
}

// `rowsNow()` gives the rows of the view for the filter of the fragment as it stands; it is asked at each redraw
// of the rows. The field of the filter is outside that region and keeps its node.
export function renderViewTable(viewDef, rowsNow, app) {
  return el(
    "section",
    { class: "view-table-root", "data-el": "view-table-root" },
    el("h2", {}, labelOf(viewDef)),
    el(
      "div",
      { class: "toolbar-row" },
      el("input", {
        type: "search",
        id: "view-filter-input",
        class: "input",
        "aria-label": t("S.folder.filter_placeholder"),
        placeholder: t("S.folder.filter_placeholder"),
        value: app.params.filter || "",
        onInput: (ev) => updateParams({ filter: ev.target.value })
      })
    ),
    region("view.rows", el("div", { "data-region": "view.rows" }), () => renderRows(viewDef, rowsNow(), app))
  );
}
