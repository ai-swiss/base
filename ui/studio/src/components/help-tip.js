// The round "?" beside a word: a button that opens one sentence of help under it.

import { el } from "../dom.js";
import { hasMessage, t } from "../messages.js";

// The note of a help key drawn in a place: `help-tip-note-<key>-<place>`, the same at every draw of that place, so
// two notes of one screen never share an id while a redraw keeps the id that aria-controls names.
function noteIdOf(helpKey, place) {
  const word = (s) => String(s).replace(/[^A-Za-z0-9_-]+/g, "-");
  return "help-tip-note-" + word(helpKey) + (place ? "-" + word(place) : "");
}

/**
 * The help button and its note.
 * @param {string} helpKey the message code of the help sentence (`S.help.<name>`); when the table holds
 *   `<helpKey>_term`, the button is named after that term ("Help: fingerprint"), else plain "Help".
 * @param {object} [vars] the values of the places of the help sentence, as for `t()`.
 * @param {string} [place] a word that sets this tip apart when one screen draws the same help key twice.
 * @returns {HTMLElement} a `span.help-tip-wrap` holding the button and its note, the note hidden.
 */
export function renderHelpTip(helpKey, vars, place) {
  const noteId = noteIdOf(helpKey, place);
  const wrap = el("span", { class: "help-tip-wrap" });
  const note = el("span", { id: noteId, class: "help-tip-note", role: "note", hidden: true }, t(helpKey, vars));
  const termKey = helpKey + "_term";
  const btn = el(
    "button",
    {
      type: "button",
      class: "help-tip-btn",
      "aria-expanded": "false",
      "aria-controls": noteId,
      // The glyph `?` is no name: the button is named after the term it explains, and its note, the help itself,
      // describes it, so that a screen reader says what it helps with before it is opened (WCAG 2.2, 2.4.6 Headings
      // and Labels, and 4.1.2 Name, Role, Value).
      "aria-label": hasMessage(termKey) ? t("S.help.trigger_about", { term: t(termKey) }) : t("S.help.trigger_label"),
      "aria-describedby": noteId,
      onClick: (ev) => {
        // A card or a row around the tip opens its thing on click: the click on "?" opens the note only.
        ev.stopPropagation();
        const open = note.hidden;
        note.hidden = !open;
        btn.setAttribute("aria-expanded", open ? "true" : "false");
      },
      onKeyDown: (ev) => {
        if (ev.key === "Escape" && !note.hidden) {
          // Escape closes the note alone: the dialog or drawer the tip sits in must not close with it.
          ev.stopPropagation();
          note.hidden = true;
          btn.setAttribute("aria-expanded", "false");
        }
      }
    },
    el("span", { class: "help-tip-glyph", "aria-hidden": "true" }, t("S.help.trigger"))
  );
  wrap.appendChild(btn);
  wrap.appendChild(note);
  return wrap;
}
