// A link to a thing: a real anchor whose href is the fragment of the Thing screen (so it can be opened in a new tab,
// copied, and is announced as a link), while a plain click navigates inside the page without a reload.

import { el } from "../dom.js";
import { serializeFragment } from "../fragment.js";
import { t } from "../messages.js";
import { navigate } from "../navigation.js";
import { shownTitle } from "../titles.js";

/**
 * The words that name an address: its title, the root folder by its title or by the sentence S.reason.root, else
 * the shown title of a thing of that kind (which falls back to the address as written). One rule for every screen.
 * @param {string} address
 * @param {object} [titles] the titles of the folder, by address.
 * @param {string} [kind] the kind of the thing when the caller knows it ("part" for a part heading).
 * @returns {string}
 */
export function thingName(address, titles, kind) {
  const a = String(address);
  const known = titles || {};
  if (typeof known[a] === "string" && known[a]) return known[a];
  if (a === ".") return t("S.reason.root");
  return shownTitle(kind ? { address: a, kind } : { address: a }, known);
}

/**
 * @param {string} address the address of the thing.
 * @param {object} app the page state; its params are kept in the href, as navigate keeps them.
 * @param {object} [attrs] attributes of the anchor (class, data-el, ...); `tab` names the tab to open (default text).
 * @param {...any} children what the link shows.
 * @returns {HTMLAnchorElement}
 */
export function thingAnchor(address, app, attrs, ...children) {
  const { tab = "text", ...rest } = attrs || {};
  return el(
    "a",
    Object.assign({}, rest, {
      href: serializeFragment("thing", Object.assign({}, app.params, { at: address, tab })),
      onClick: (ev) => {
        // A click with a modifier opens the href elsewhere, as the browser does for any link.
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        navigate("thing", { at: address, tab });
      }
    }),
    ...children
  );
}
