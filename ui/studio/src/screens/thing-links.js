// Thing: how a panel names another thing (its title, which opens it) and lists things, shared by the tabs of
// thing-tabs.js, thing-text.js, thing-middle.js and thing-details.js.

import { thingAnchor, thingName } from "../components/thing-anchor.js";
import { el } from "../dom.js";
import { hasMessage, localDate, t } from "../messages.js";
import { app as page } from "../state.js";
import { shownTitle } from "../titles.js";

// The words for an address inside a reason: its title, the root by name, else the address as written.
export function nameOf(app) {
  return (address) => thingName(address, app.titles);
}

// A thing named in a list: its title, a link that opens it (an anchor with the address of its screen, as every
// link to a thing). Its address is the tooltip of the link; the page of the thing shows it in full. No tab is
// named: the thing opens on the tab that says most about its kind.
export function thingLink(address, titles, kind) {
  const title = shownTitle({ address, kind }, titles);
  return thingAnchor(address, page, { tab: null, class: "btn btn-link", title: title !== address ? address : null }, title);
}

// The gate of a tool in the answer of `at` (Part 1, I.5.3, `gates`), as one sentence of the register,
// `S.gate.<gate>`, with its day as the page writes a date and the subject of its line; a word the page has no sentence
// for is shown as the program wrote it. Null where the answer gives the tool no gate.
/** @param {any} raw @param {string} address */
export function gateSentence(raw, address) {
  /** @type {any[]} */
  const gates = raw && raw.gates && Array.isArray(raw.gates.tools) ? raw.gates.tools : [];
  const gate = gates.find((g) => g && g.tool === address);
  if (!gate) return null;
  const key = "S.gate." + String(gate.gate).replace(/ /g, "_");
  const words = hasMessage(key) ? t(key, { date: gate.since ? localDate(gate.since) : "", subject: gate.subject || "" }) : String(gate.gate);
  return el("span", { class: "gate-line", "data-gate": gate.gate }, words);
}

// A list of things, each a link; `extra(row)` adds what follows the link on its line.
export function renderLinkList(rows, titles, extra) {
  if (!Array.isArray(rows) || rows.length === 0) return el("p", { class: "muted" }, t("S.thing.none"));
  return el(
    "ul",
    { class: "link-list" },
    rows.map((row) => {
      let addr = row;
      if (Array.isArray(row)) addr = row[0];
      else if (row && typeof row === "object") addr = row.rule ?? row.address ?? row.target ?? row.part ?? row.x ?? "";
      return el("li", {}, thingLink(String(addr), titles), extra ? extra(row) : null);
    })
  );
}

export function section(titleText, ...children) {
  return el("section", { class: "thing-section" }, el("h2", {}, titleText), ...children);
}
