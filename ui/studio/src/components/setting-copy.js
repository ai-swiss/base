// The quiet control beside a line of a harness setting, waiting or agreed: it copies, for an assistant, the file and
// what the setting lets happen without the person's yes (specs/program.md 5.11).

import { el } from "../dom.js";
import { t } from "../messages.js";
import { copyAndSay } from "./toast.js";

/** @param {{ file: string, sentence: string }} item */
export function settingCopy(item) {
  const onClick = () => copyAndSay(t("S.folder.setting_prompt", { file: item.file, sentence: item.sentence }));
  return el("button", { type: "button", class: "btn btn-sm", "data-el": "folder-setting-copy-assistant", onClick }, t("S.folder.copy_assistant"));
}
