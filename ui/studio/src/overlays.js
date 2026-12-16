// The dialogs over the page: the guide, the prompt for an assistant, the sheet `You confirm`, a question with two
// answers and the palette. They form a stack: each remembers the control that opened it and gives it the focus
// back when it closes, and Escape closes the one on top.

import { unmountAllExtensions, remountExtensions } from "./extensions.js";
import { asFailure } from "./failures.js";
import { currentOpener, focusBack } from "./focus.js";
import { navigate } from "./navigation.js";
import { invalidate, redraw } from "./render.js";
import { app } from "./state.js";

function push(name) {
  const { node, key } = currentOpener();
  app.overlays = app.overlays.filter((o) => o.name !== name).concat([{ name, opener: node, openerKey: key }]);
}

// Takes the dialog off the stack and returns the control that opened it, for the caller to give the focus back.
function pop(name) {
  const entry = app.overlays.find((o) => o.name === name) || { opener: null, openerKey: null };
  app.overlays = app.overlays.filter((o) => o.name !== name);
  return entry;
}

export function topOverlay() {
  return app.overlays.length > 0 ? app.overlays[app.overlays.length - 1].name : null;
}

// --- You confirm ---

// Every extension frame leaves the document before the sheet is drawn, in the same task: a frame never sees the
// page while a write is being confirmed. `sheet.onConfirm` runs once at a time; a call of it that fails is said
// in the sheet, which stays open with what it showed.
export function openConfirmSheet(sheet) {
  unmountAllExtensions();
  push("sheet");
  const confirm = sheet.onConfirm;
  app.confirmSheet = Object.assign({ busy: false, error: null }, sheet, {
    onConfirm: async () => {
      if (!app.confirmSheet || app.confirmSheet.busy) return;
      app.confirmSheet.busy = true;
      app.confirmSheet.error = null;
      redraw("sheet");
      try {
        await confirm();
      } catch (err) {
        setConfirmSheetError({ failure: asFailure(err) });
      } finally {
        if (app.confirmSheet) {
          app.confirmSheet.busy = false;
          invalidate("sheet");
        }
      }
    }
  });
  redraw("sheet");
}

export function setConfirmSheetError(refusal) {
  if (!app.confirmSheet) return;
  app.confirmSheet.error = refusal;
  app.confirmSheet.busy = false;
  invalidate("sheet");
}

// The slots still shown mount new frames, unless a load of the route follows (`loads`), which draws them itself.
// While the write runs the sheet stays: Escape, Cancel and the close button would hide a write that goes on and
// mount frames during it. Only the write itself closes it then (`settled`). Returns whether the sheet closed.
export function closeConfirmSheet(options) {
  if (!app.confirmSheet) return false;
  if (app.confirmSheet.busy && !(options && options.settled)) return false;
  const { opener, openerKey } = pop("sheet");
  app.confirmSheet = null;
  redraw("sheet");
  if (!(options && options.loads)) remountExtensions();
  focusBack(opener, openerKey);
  return true;
}

// --- A question with two answers ---

export function openAskDialog(ask) {
  push("ask");
  app.askDialog = ask;
  redraw("ask");
}

export function closeAskDialog(yes) {
  const ask = app.askDialog;
  if (!ask) return;
  const { opener, openerKey } = pop("ask");
  app.askDialog = null;
  redraw("ask");
  focusBack(opener, openerKey);
  if (yes && typeof ask.onYes === "function") {
    // A call that fails after the yes is said in the banner of the page.
    Promise.resolve().then(() => ask.onYes()).catch((err) => {
      app.callFault = asFailure(err);
      invalidate("banners");
    });
  }
}

// --- The palette ---

export function openPalette() {
  push("palette");
  app.palette = { open: true, query: "", selectedIndex: 0, status: "", findHits: [] };
  redraw("palette");
}

export function closePalette() {
  if (!app.palette.open) return;
  const { opener, openerKey } = pop("palette");
  app.palette.open = false;
  redraw("palette");
  focusBack(opener, openerKey);
}

// A choice of the palette: when it opens another screen, the focus goes to the heading of that screen once it is
// drawn; otherwise it goes back to the control that opened the palette.
export function runPaletteChoice(run) {
  const { opener, openerKey } = pop("palette");
  const before = window.location.hash;
  app.palette.open = false;
  redraw("palette");
  run();
  if (window.location.hash !== before) app.focusHeadingAfterNav = true;
  else if (topOverlay() === null) focusBack(opener, openerKey);
}

// The field keeps its node while the person types: only the list is drawn again.
export function setPaletteQuery(query) {
  app.palette.query = query;
  app.palette.selectedIndex = 0;
  invalidate("palette.list");
}

export function setPaletteIndex(index) {
  app.palette.selectedIndex = index;
  invalidate("palette.list");
}

// --- The prompt for an assistant ---

export function openAiBridge(context) {
  push("bridge");
  app.aiBridge = Object.assign({ address: "", title: "", goal: "" }, context || {});
  redraw("bridge");
}

export function closeAiBridge() {
  if (!app.aiBridge) return;
  const { opener, openerKey } = pop("bridge");
  app.aiBridge = null;
  redraw("bridge");
  focusBack(opener, openerKey);
}

// --- The guide ---

// On Page 0 the guide opens as a drawer over the page; on a folder that is a BASE it is the screen `Docs`.
export function openGuide() {
  if (app.screen === "folder" && app.screenState && app.screenState.page0) {
    push("guide");
    app.guideOpen = true;
    redraw("drawer", "chrome");
    return;
  }
  navigate("docs", {});
}

// The focus goes back to the control that opened the guide, found again by its key when the menu that held it was
// drawn again (closed), else to the heading of the screen, as for every dialog.
export function closeGuide() {
  if (!app.guideOpen) return;
  const { opener, openerKey } = pop("guide");
  app.guideOpen = false;
  redraw("drawer", "chrome");
  focusBack(opener, openerKey);
}

const CLOSERS = {
  sheet: closeConfirmSheet,
  ask: () => closeAskDialog(false),
  palette: closePalette,
  bridge: closeAiBridge,
  guide: closeGuide
};

// Escape: closes the dialog on top and says whether it closed; `You confirm` stays open while it writes.
export function closeTopOverlay() {
  const name = topOverlay();
  if (!name) return false;
  return CLOSERS[name]() !== false;
}
