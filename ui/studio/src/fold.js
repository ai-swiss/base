// Accent-insensitive, case-insensitive text folding matching the program's search fold without
// embedding Unicode tables in the Studio page.

const DIGIT_GROUP_RE = /(?<=\d)[ \u00A0\u202F\u2009'\u2019](?=\d{3}(?!\w))/g;

/** Join ASCII digit groups separated by space, NBSP, narrow NBSP, thin space, or apostrophe (`1'250`, `1 250` -> `1250`), matching src/ops/find/fold.mjs. @param {string} s */
function joinDigitGroups(s) {
  return String(s).replace(DIGIT_GROUP_RE, "");
}

/**
 * Fold a string for local search matching: lowercase, sharp-s and dotless-i folded, Latin/Greek/Cyrillic combining
 * marks stripped after NFD decomposition, and grouped numbers joined.
 * @param {unknown} text
 * @returns {string}
 */
export function foldText(text) {
  return joinDigitGroups(
    String(text || "")
      .replace(/[\u00DF\u1E9E]/g, "ss")
      .replace(/\u0131/g, "i")
      .replace(/\u017F/g, "s")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .normalize("NFC")
  );
}
