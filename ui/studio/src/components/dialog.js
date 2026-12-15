// What every dialog of the page shares: Tab and Shift-Tab stay inside it, and it takes the focus when it opens.

// Tab and Shift-Tab stay inside an open dialog.
export function trapFocus(ev, container) {
  if (ev.key !== "Tab") return;
  const focusables = Array.from(
    container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')
  ).filter((n) => (n.offsetParent !== null || n === document.activeElement) && n.getAttribute("tabindex") !== "-1");
  if (focusables.length === 0) {
    ev.preventDefault();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (ev.shiftKey && (active === first || active === container || !container.contains(active))) {
    ev.preventDefault();
    last.focus();
  } else if (!ev.shiftKey && (active === last || !container.contains(active))) {
    ev.preventDefault();
    first.focus();
  }
}

// The dialog takes the focus once drawn, unless a control inside it already has it (a redraw after a click) or the
// dialog left the page before its turn (closed, or drawn again as a new node).
export function focusDialog(dialog, target = dialog) {
  setTimeout(() => {
    try {
      if (dialog.isConnected && !dialog.contains(document.activeElement)) (target || dialog).focus();
    } catch (_) { /* a dialog already closed */ }
  }, 0);
}


