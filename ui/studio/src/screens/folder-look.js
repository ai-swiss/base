// The zone `Worth a look` of the Folder: the notices and the remarks of `check`, each in a sentence of the page,
// and the sentence of a finding, which `To repair` says the same way.

import { el, inEnglish } from "../dom.js";
import { hasShowFlag } from "../fragment.js";
import { findingText } from "../findings.js";
import { hasMessage, t } from "../messages.js";
import { toggleShow } from "../navigation.js";
import { declareRegions, region } from "../render.js";
import { inlineTokens } from "../markdown.js";
import { thingAnchor, thingName } from "../components/thing-anchor.js";
import { lookItemsOf, settingsOf } from "./folder-model.js";
import { settingCopy } from "../components/setting-copy.js";

declareRegions("folder.look");

// A sentence with code spans: each span drawn as code, never with its backticks, whether the sentence is
// the page's own or the program's.
export function codeSpans(text) {
  return inlineTokens(String(text)).map((tok) => (tok.type === "code" ? el("code", {}, tok.text) : tok.text));
}

// A finding in the language of the page, its code spans drawn as code; the program's English is marked as English.
export function findingSentence(f) {
  const { text, en } = findingText(f);
  const nodes = codeSpans(text);
  return en ? [inEnglish(...nodes), " ", el("span", { class: "muted" }, t("S.chrome.in_english"))] : nodes;
}

// A link to a thing; a remark on delivery opens the tab `Delivered to`, where `Why` answers for a way of working.
function thingLink(address, tab, app) {
  return thingAnchor(address, Object.assign({ params: {} }, app), { class: "look-link", tab }, thingName(address, app.titles));
}

// The code of a finding after its sentence, muted: the person reads what happened first, the code is for a search.
export function findingCode(code) {
  return code ? el("span", { class: "muted finding-code mono" }, "(" + code + ")") : null;
}

function renderNotice(f, app) {
  return el(
    "li",
    { class: "look-item" },
    el("span", {}, ...findingSentence(f), " ", findingCode(f.code)),
    f.where ? thingLink(f.where, "text", app) : null
  );
}

// The key of a remark: S.remark.<kind>, a space of the kind written `-`; a page behind inside a mounted package
// (`published missing`, `published differs`) has a sentence of its own, since no button writes it.
function remarkKey(r, arg) {
  const base = "S.remark." + String(r.kind || "").replace(/ /g, "-");
  return arg.startsWith("published") && hasMessage(base + ".published") ? base + ".published" : base;
}

// A remark by its kind; a count of one has its own sentence where the page has one. A kind the page does not know
// shows its message, else its kind.
function renderRemark(r, app) {
  const arg = r.argument === null || r.argument === undefined ? "" : String(r.argument);
  const base = remarkKey(r, arg);
  const key = arg === "1" && hasMessage(base + "_one") ? base + "_one" : base;
  const sentence = hasMessage(key) ? t(key, { n: arg, other: thingName(arg, app.titles) }) : r.message || r.kind;
  const tab = r.kind === "read-not-delivered" || r.kind === "delivered-from-beside" ? "delivery" : "text";
  return el(
    "li",
    { class: "look-item" },
    el("span", { class: "mono badge-code" }, t("S.remark.label")),
    thingLink(r.address, tab, app),
    el("span", {}, ...codeSpans(sentence))
  );
}

function renderLookDetails(items, app) {
  return el(
    "details",
    { class: "zone card", "data-el": "folder-zone-look", open: hasShowFlag(app.params, "look") },
    el(
      "summary",
      {
        class: "look-summary",
        "data-el": "folder-look-summary",
        onClick: (ev) => {
          ev.preventDefault();
          toggleShow("look");
        }
      },
      t("S.folder.worth_a_look", { n: items.length })
    ),
    el("ul", { class: "look-list", "data-el": "folder-look-list" }, items.map((item) => (item.type === "notice" ? renderNotice(item.finding, app) : renderRemark(item.remark, app))))
  );
}

// The zone exists only when `check` has something to say. Its region holds the `details`, whose `open` follows
// the flag `look` of the fragment.
export function renderLook(state, app) {
  const items = lookItemsOf(state.checkEnv);
  const agreed = settingsOf(state.checkEnv, "agreed");
  if (items.length === 0 && agreed.length === 0) return null;
  return region("folder.look", el("div", { "data-region": "folder.look" }), () => [renderAgreedSettings(agreed), items.length > 0 ? renderLookDetails(items, app) : null]);
}

// The settings the person agreed to that let something happen without their yes: one calm line each, outside the
// disclosure, since what was given up stays in sight for as long as the file holds it.
/** @param {Array<{ file: string, sentence: string }>} agreed */
function renderAgreedSettings(agreed) {
  if (agreed.length === 0) return null;
  return el(
    "ul",
    { class: "look-list card", "data-el": "folder-agreed-settings" },
    agreed.map((s) => el("li", { class: "look-item", "data-el": "folder-agreed-setting" }, el("span", {}, ...codeSpans(t("S.folder.agreed_setting", { sentence: s.sentence, file: s.file }))), settingCopy(s)))
  );
}
