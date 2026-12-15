// The sentence of a finding in the language of the page, one function for every screen that says a finding: the
// Folder, its repairs and a refusal box.

import { getCurrentLang, hasMessage, t } from "./messages.js";

// The value of the register that holds the program's own sentence and nothing else.
const PROGRAM_SENTENCE = "{message}";

/**
 * The sentence S.finding.<code> of the register with its place {message} filled by the program's sentence, else that
 * sentence alone. `en` is true where the words shown are the program's English on a page in another language.
 * @param {{ code?: string, message?: string }} f
 * @returns {{ text: string, en: boolean }}
 */
export function findingText(f) {
  const key = "S.finding." + String(f.code || "");
  const message = String(f.message || f.code || "");
  const foreign = getCurrentLang() !== "en";
  if (!f.code || !hasMessage(key)) return { text: message, en: foreign };
  return { text: t(key, { message }), en: foreign && t(key) === PROGRAM_SENTENCE };
}
