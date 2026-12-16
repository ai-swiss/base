// The toast: one short line at the foot of the window that says a press was taken (`Copied`, `Written: ...`), then
// leaves by itself. It is held as a key of the register and its values, so that it follows the language of the
// page, and it is said to a screen reader by the region that holds it (role `status`).

import { copyText, el } from "../dom.js";
import { t } from "../messages.js";
import { invalidate } from "../render.js";
import { app } from "../state.js";

const SHOWN_MS = 4000;
// A sentence that names files or says why nothing was copied takes longer to read than one word.
const LONG_MS = 8000;
let timer = 0;

// Shows the message `key` of the register with `vars`; a toast already shown is replaced.
export function showToast(key, vars, options) {
  app.toast = { key, vars: vars || null };
  if (timer) clearTimeout(timer);
  timer = setTimeout(hideToast, options && options.long ? LONG_MS : SHOWN_MS);
  invalidate("toast");
}

export function hideToast() {
  if (timer) clearTimeout(timer);
  timer = 0;
  if (!app.toast) return;
  app.toast = null;
  invalidate("toast");
}

export function renderToast(toast) {
  if (!toast) return null;
  return el("div", { class: "toast", "data-el": "toast" }, t(toast.key, toast.vars || undefined));
}

// Copies `text` and says so: `Copied` when the clipboard took it, else why it did not. Returns whether it did.
export async function copyAndSay(text) {
  const ok = await copyText(text);
  if (ok) showToast("S.chrome.copied");
  else showToast("S.chrome.copy_failed", null, { long: true });
  return ok;
}
