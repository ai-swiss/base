// Regions: the named parts of the page, each drawn alone. A region is a host element and a function that returns
// what the host holds. `invalidate` asks for a redraw, and every region asked for is drawn once in the next
// animation frame. Nothing else replaces what a host holds.
//
// A region drawn inside another (a screen declares its own) is defined by the draw of its parent: when the parent
// is drawn again its old hosts leave the document and their regions go with them.
//
// The one rule that protects a caret and an IME composition: the handler of a text field never invalidates the
// region that holds the field. It invalidates the region that shows the result.

import { focusKey, findByKey } from "./focus.js";

const declared = new Set();
const regions = new Map();
const invalid = new Set();
const drawnListeners = [];
let frame = 0;
let drawing = null;
// The regions drawn by the flush under way: one that its parent has just drawn is not drawn a second time.
let drawnNow = null;
// A focus that the flush could not give back waits for the draw that brings its control back (a load): it is tried by
// the next flushes, at most PENDING_FOCUS_FLUSHES of them, then dropped, so that a control that never comes back
// cannot move the focus long after. A load draws in a few flushes; main.js also forgets it once the load has drawn.
const PENDING_FOCUS_FLUSHES = 30;
let pendingFocus = null;
const failureListeners = [];

// Every name a module will define is declared when the module loads, so that a misspelt name in `invalidate`
// throws instead of drawing nothing.
export function declareRegions(...names) {
  for (const name of names) declared.add(name);
}

function known(name) {
  if (!declared.has(name)) throw new Error('no region is named "' + name + '": declare it with declareRegions');
}

function flat(drawn, out) {
  if (Array.isArray(drawn)) for (const item of drawn) flat(item, out);
  else if (drawn !== null && drawn !== undefined && drawn !== false) out.push(drawn);
  return out;
}

function draw(name) {
  const entry = regions.get(name);
  const outer = drawing;
  drawing = name;
  try {
    entry.host.replaceChildren(...flat(entry.draw(), []));
  } finally {
    drawing = outer;
  }
  if (drawnNow) drawnNow.add(name);
  for (const listener of drawnListeners) listener(name, entry.host);
}

// Defines a region of the shell: its host stays in the document for the life of the page. Drawn on `invalidate`.
export function defineRegion(name, host, drawFn) {
  known(name);
  regions.set(name, { host, draw: drawFn });
  return host;
}

// Defines a region inside the region being drawn and fills its host now. Returns the host, for the parent to place.
export function region(name, host, drawFn) {
  defineRegion(name, host, drawFn);
  draw(name);
  return host;
}

// The name of the region being drawn, null outside a draw.
export function currentRegion() {
  return drawing;
}

export function onRegionDrawn(listener) {
  drawnListeners.push(listener);
}

// What the page does with a region whose draw threw: main.js says it in the banner of the page. With no listener the
// error is thrown again once the other regions are drawn, so that it is never lost.
export function onDrawFailure(listener) {
  failureListeners.push(listener);
}

function reportDrawFailure(err) {
  if (failureListeners.length === 0) throw err;
  for (const listener of failureListeners) listener(err);
}

export function invalidate(...names) {
  for (const name of names) {
    known(name);
    invalid.add(name);
  }
  if (frame || invalid.size === 0) return;
  if (typeof requestAnimationFrame === "function") frame = requestAnimationFrame(flush);
  else frame = setTimeout(flush, 0);
}

export function invalidateAll() {
  invalidate(...regions.keys());
}

// `invalidate`, drawn before it returns: for a caller that reads the document right after (the focus of a dialog
// that closes, a frame that must be gone before a sheet shows).
export function redraw(...names) {
  invalidate(...names);
  flush();
}

function holdsFocus(names) {
  const active = typeof document !== "undefined" ? document.activeElement : null;
  if (!active || active === document.body) return null;
  for (const name of names) {
    const entry = regions.get(name);
    if (entry && entry.host.contains(active)) return active;
  }
  return null;
}

// What a redraw must give back: the control that had the focus, by its id or its key, and the selection of a field.
function captureFocus(names) {
  const active = holdsFocus(names);
  if (!active) return null;
  const wanted = { id: active.id || "", key: focusKey(active), start: null, end: null };
  if (!wanted.id && !wanted.key) return null;
  try {
    if (typeof active.selectionStart === "number") {
      wanted.start = active.selectionStart;
      wanted.end = active.selectionEnd;
    }
  } catch (_) { /* a field without a selection */ }
  return wanted;
}

function restoreFocus(wanted) {
  const again = (wanted.id ? document.getElementById(wanted.id) : null) || findByKey(wanted.key);
  if (!again || typeof again.focus !== "function") return false;
  if (document.activeElement !== again) again.focus();
  try {
    if (wanted.start !== null && typeof again.setSelectionRange === "function") again.setSelectionRange(wanted.start, wanted.end);
  } catch (_) { /* a field without a selection */ }
  return true;
}

// Each region is drawn in its own `try`: one that throws leaves the others drawn, is reported once the flush ends,
// and stays asked for, so that the next flush (on any later `invalidate`) draws it again; no frame is asked for it
// alone, which would draw a region that keeps failing in every frame. A flush asked for inside a draw (a `redraw`
// of a listener, say) draws what it was asked for with its own set of regions drawn, and the outer flush goes on.
export function flush() {
  if (frame) {
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
    else clearTimeout(frame);
    frame = 0;
  }
  if (invalid.size === 0) return;
  // The order of definition: a parent is drawn before the regions it holds, whose hosts it then replaces.
  const names = [...regions.keys()].filter((name) => invalid.has(name));
  invalid.clear();
  const captured = captureFocus(names);
  const wanted = captured || (pendingFocus && pendingFocus.wanted);
  const triesLeft = captured ? PENDING_FOCUS_FLUSHES : pendingFocus ? pendingFocus.triesLeft - 1 : 0;
  const outer = drawnNow;
  const mine = new Set();
  const failures = [];
  drawnNow = mine;
  try {
    for (const name of names) {
      const entry = regions.get(name);
      if (!entry || !entry.host.isConnected || mine.has(name)) continue;
      try {
        draw(name);
      } catch (err) {
        invalid.add(name);
        failures.push(err);
      }
    }
  } finally {
    drawnNow = outer;
  }
  for (const [name, entry] of regions) {
    if (!entry.host.isConnected) regions.delete(name);
  }
  // A control that changes the route is drawn again only once its screen has loaded: its key waits for that draw.
  if (wanted) pendingFocus = restoreFocus(wanted) || triesLeft <= 0 ? null : { wanted, triesLeft };
  for (const err of failures) reportDrawFailure(err);
}

// The key of a control kept through a load is spent once the load has drawn: a later draw never moves the focus by it.
export function forgetPendingFocus() {
  pendingFocus = null;
}

// Whether a focus waits for its control: for the unit tests of the expiry.
export function hasPendingFocus() {
  return pendingFocus !== null;
}
