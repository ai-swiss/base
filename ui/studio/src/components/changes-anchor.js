// A link to the section `Not yet agreed` of Changes: a real anchor whose href is the fragment of Changes, while a plain
// click opens it read afresh, its section in view and focused. The stale banner and the Folder both send there.

import { el } from "../dom.js";
import { hrefOf, openNotYetAgreed } from "../navigation.js";

/**
 * @param {Record<string, string>} attrs attributes of the anchor (class, data-el).
 * @param {...any} children what the link shows.
 * @returns {HTMLAnchorElement}
 */
export function notAgreedAnchor(attrs, ...children) {
  const onClick = (/** @type {MouseEvent} */ ev) => {
    // A click with a modifier opens the href elsewhere, as the browser does for any link.
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    openNotYetAgreed();
  };
  return el("a", Object.assign({}, attrs, { href: hrefOf("change", {}), onClick }), ...children);
}
