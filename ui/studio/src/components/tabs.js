// Tabs after the WAI-ARIA pattern: only the selected tab is in the order of Tab, and the arrow keys, Home and End
// move the focus to another tab and select it. Each tab has an id, by which the redraw that the selection causes
// gives it the focus back.

import { el } from "../dom.js";

export function renderTab(id, selected, label, onSelect, attrs) {
  return el(
    "button",
    Object.assign(
      {
        type: "button",
        role: "tab",
        id,
        "aria-selected": selected ? "true" : "false",
        tabIndex: selected ? "0" : "-1",
        class: "subtab",
        onClick: onSelect
      },
      attrs || {}
    ),
    label
  );
}

export function renderTablist(attrs, ...tabs) {
  return el("div", Object.assign({ class: "subtabs", role: "tablist", onKeyDown: moveBetweenTabs }, attrs || {}), ...tabs);
}

export function moveBetweenTabs(ev) {
  const tabs = Array.from(ev.currentTarget.querySelectorAll('[role="tab"]'));
  const at = tabs.indexOf(ev.target);
  if (at < 0) return;
  const last = tabs.length - 1;
  const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[ev.key];
  if (to === undefined) return;
  ev.preventDefault();
  tabs[to].focus();
  if (to !== at) tabs[to].click();
}
