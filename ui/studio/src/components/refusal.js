// A refusal of the program in the words of the page: one sentence of the interface, in its language, then each
// finding as a line, the addresses that come near, and the code, cause, message and argument of the program under
// `The program's raw answer`. The page never shows the English of the program as its own words.

import { el, inEnglish } from "../dom.js";
import { failureText } from "../failures.js";
import { inlineTokens } from "../markdown.js";
import { findingText } from "../findings.js";
import { t, hasMessage } from "../messages.js";
import { navigate } from "../navigation.js";
import { renderCallDetails } from "./call-details.js";

// A word of the program as a piece of a key of the register: `changed since shown` is `changed_since_shown`.
const keyWord = (/** @type {unknown} */ word) => String(word ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

// What the page keeps in its state is what was refused, never the sentence: `uiKey` names a sentence of the
// register and `failure` a failed call, both said here, at draw time, in the language of the page as it is now.
// `uiText` is for a caller that makes its sentence while it draws.
export function refusalSentence(refusal) {
  if (!refusal) return "";
  if (typeof refusal.uiText === "string" && refusal.uiText) return refusal.uiText;
  if (typeof refusal.uiKey === "string" && refusal.uiKey) return t(refusal.uiKey);
  if (refusal.failure) return failureText(refusal.failure);
  const code = String(refusal.code || "");
  const cause = keyWord(refusal.cause);
  const argument = String(refusal.argument ?? refusal.detail ?? "");
  // The argument of R05 `changed since shown` names the side that moved since the print (`agreed state`, `proposal`,
  // `both`), each with its sentence; any other takes the sentence of the cause, below.
  const side = "S.refusal.R05.changed_since_shown." + keyWord(argument);
  if (code === "R05" && cause === "changed_since_shown" && hasMessage(side)) return t(side);
  if (code === "R05" && cause === "no_such_target") {
    const where = argument.replace(/^\d+\s*/, "");
    return t("S.refusal.R05.no_such_target", { where: where || "-" });
  }
  if (code === "R05" && cause === "not_a_change") {
    return t("S.refusal.R05.not_a_change", { line: argument.split(":")[0] || "-" });
  }
  // A run with fewer values than inputs says which value lacks first and how many were given.
  const missingValues = code === "R01" && cause === "missing" ? /^(.+): (\d+) of (\d+) values given$/.exec(argument) : null;
  if (missingValues) return t("S.refusal.R01.missing.values", { name: missingValues[1], k: missingValues[2], n: missingValues[3] });
  const specific = "S.refusal." + code + "." + cause;
  if (code && cause && hasMessage(specific)) return t(specific);
  if (code && hasMessage("S.refusal." + code)) return t("S.refusal." + code);
  return t("S.refusal.other");
}

// Each finding of the envelope as a line, so that a refusal such as R05 `new fault` or R03 says what to
// repair, in the sentence the Folder gives it.
export function refusalFindingLines(refusal) {
  const list = refusal && Array.isArray(refusal.findings) ? refusal.findings : [];
  return list
    .filter((f) => f && f.code)
    .map((f) => Object.assign({ place: f.place || "", code: f.code, argument: f.argument || "" }, findingText(f)));
}

export function renderRefusalBox(refusal, app) {
  if (!refusal) return null;
  const box = el("div", { class: "refusal-box", "data-el": "refusal-box", role: "alert" });
  box.appendChild(el("p", { class: "refusal-reason" }, refusalSentence(refusal)));
  if (refusal.expected) {
    box.appendChild(el("div", { class: "muted mono" }, String(refusal.expected)));
  }
  const findingLines = refusalFindingLines(refusal);
  if (findingLines.length > 0) {
    const list = el("ul", { class: "refusal-findings" });
    for (const f of findingLines) {
      // The findings of R03 are those of the folder as it is: their file opens. Those of R05 are of the folder the
      // change would give, where the line may not exist yet: the place stays text.
      const file = f.place.replace(/:\d+$/, "");
      const place = refusal.code === "R03" && app && file
        ? el("button", { type: "button", class: "btn btn-link mono", onClick: () => navigate("thing", { at: file, tab: "text" }) }, f.place)
        : el("span", { class: "mono muted" }, f.place);
      const tokens = inlineTokens(f.text).map((tok) => (tok.type === "code" ? el("code", {}, tok.text) : tok.text));
      const text = f.en ? [inEnglish(...tokens)] : tokens;
      list.appendChild(
        el(
          "li",
          {},
          place,
          " ",
          el("span", { class: "mono badge-code" }, f.code),
          " ",
          ...text,
          f.argument ? [" ", el("code", {}, f.argument)] : null,
          f.en ? [" ", el("span", { class: "muted" }, t("S.chrome.in_english"))] : null
        )
      );
    }
    box.appendChild(list);
  }
  const details = renderCallDetails(refusal);
  if (details) box.appendChild(details);
  return box;
}
