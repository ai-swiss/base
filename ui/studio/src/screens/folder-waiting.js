// The group `Waiting for your yes` of What needs attention: what the one `check` of the Folder says waits for a
// person, each line a link to where the yes is given. A proposal opens Changes with its text put, the files not yet
// agreed open Changes on that section, a record behind its text opens the record with its renewal. The yes itself is
// given in `You confirm`, with its witness, and nowhere here.

import { el } from "../dom.js";
import { t } from "../messages.js";
import { hrefOf, navigate } from "../navigation.js";
import { isExportMode } from "../recorded.js";
import { notAgreedAnchor } from "../components/changes-anchor.js";
import { thingAnchor, thingName } from "../components/thing-anchor.js";
import { settingCopy } from "../components/setting-copy.js";
import { findingSentence } from "./folder-look.js";
import { waitingOf } from "./folder-model.js";

// The proposal joins the active change once, as `change --put <path>=<file>` takes it, and Changes prints it.
/** @param {{ path: string, file: string }} item @param {any} app */
function openProposal(item, app) {
  if (!app.pendingEdits.some((/** @type {any} */ e) => e && e.op === "put" && e.where === item.path)) {
    app.addPendingEdit({ op: "put", where: item.path, file: item.file });
  }
  navigate("change", {});
}

// What a line holds: its kind, what it names, and its words.
/** @param {string} kind @param {any} named @param {any} words */
function lineParts(kind, named, words) {
  return [el("span", { class: "waiting-kind muted" }, kind), named, el("span", { class: "open-work-words muted" }, words)];
}

// A line that is no link: a file of edit lines, which only the command line opens, and in an export, which prepares
// no change, a line that opens Changes.
/** @param {string} dataEl @param {any[]} parts */
function plainLine(dataEl, parts) {
  return el("span", { class: "open-work-link", "data-el": dataEl }, parts);
}

/** @param {{ path: string, file: string }} item @param {any} app */
function proposalLine(item, app) {
  const parts = lineParts(t("S.folder.waiting.proposal"), el("span", { class: "open-work-thing mono" }, item.path), t("S.folder.waiting.proposal_words"));
  if (isExportMode()) return plainLine("folder-waiting-proposal", parts);
  const onClick = (/** @type {Event} */ ev) => {
    ev.preventDefault();
    openProposal(item, app);
  };
  return el("a", { class: "open-work-link", "data-el": "folder-waiting-proposal", href: hrefOf("change", {}), onClick }, parts);
}

/** @param {{ n: number, paths: string }} item */
function notAgreedLine(item) {
  const parts = lineParts(t("S.change.disk.title"), el("span", { class: "open-work-thing mono" }, item.paths), t("S.folder.waiting.not_agreed", { n: item.n }));
  return isExportMode() ? plainLine("folder-waiting-not-agreed", parts) : notAgreedAnchor({ class: "open-work-link", "data-el": "folder-waiting-not-agreed" }, parts);
}

// A setting nobody agreed yet: the file and what it lets happen, in the muted ink of the group (amber stays for an
// age, red for To repair); the link opens the files not yet agreed in Changes, and the control beside it, outside
// the link, gives an assistant the file and the sentence.
/** @param {{ file: string, sentence: string }} item */
function settingLine(item) {
  const parts = lineParts(t("S.folder.waiting.setting"), el("span", { class: "open-work-thing mono" }, item.file), item.sentence);
  const link = isExportMode() ? plainLine("folder-waiting-setting", parts) : notAgreedAnchor({ class: "open-work-link", "data-el": "folder-waiting-setting" }, parts);
  return [link, settingCopy(item)];
}

/** @param {any} item @param {any} app */
function renderLine(item, app) {
  if (item.type === "setting") return settingLine(item);
  if (item.type === "proposal") return proposalLine(item, app);
  if (item.type === "not-agreed") return notAgreedLine(item);
  if (item.type === "edits") {
    return plainLine("folder-waiting-edits", lineParts(t("S.folder.waiting.proposal"), el("code", {}, item.file), t("S.folder.waiting.edits_words", { file: item.file })));
  }
  const named = el("span", { class: "open-work-thing" }, thingName(item.address, app.titles));
  return thingAnchor(item.address, app, { class: "open-work-link", "data-el": "folder-waiting-record", tab: "delivery" }, lineParts(t("S.kind.record"), named, findingSentence(item.finding)));
}

// The group, absent when nothing waits, as `To repair` is absent when nothing is to repair. An export says once
// that the lines that open Changes are no links there.
/** @param {any} checkEnv @param {any} app */
export function renderWaiting(checkEnv, app) {
  const items = waitingOf(checkEnv);
  if (items.length === 0) return null;
  const opensChanges = items.some((i) => i.type === "proposal" || i.type === "not-agreed" || i.type === "setting");
  return el(
    "div",
    { class: "card", "data-el": "folder-waiting" },
    el("h3", {}, t("S.folder.waiting_count", { n: items.length })),
    el("ul", { class: "open-work-list", "data-el": "folder-waiting-list" }, items.map((item) => el("li", { class: "open-work-item" }, ...[renderLine(item, app)].flat()))),
    isExportMode() && opensChanges ? el("p", { class: "muted" }, t("S.folder.waiting.not_in_export")) : null
  );
}
