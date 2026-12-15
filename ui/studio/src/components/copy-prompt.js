// The prompt for an assistant that shapes the folder, behind one button; the toast says whether the clipboard took
// it. Page 0 and the Folder with no way of working yet both offer it.

import { el } from "../dom.js";
import { t } from "../messages.js";
import { copyAndSay } from "./toast.js";

/**
 * @param {string} title the title of the folder, which the prompt names.
 * @param {{ filled?: boolean }} [options] filled when the button is the only action of the screen.
 * @returns {HTMLButtonElement}
 */
export function copyPromptButton(title, { filled = false } = {}) {
  return el(
    "button",
    { type: "button", class: filled ? "btn btn-primary" : "btn", "data-el": "page0-btn-copy-prompt", onClick: () => copyAndSay(t("S.assist.prompt.text", { title })) },
    t("S.assist.prompt.btn")
  );
}
