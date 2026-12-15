// The character tests of one line of a text (3.1, Text; 3.3, Class U): the refused characters, with the joiners a
// text allows, the characters the table does not hold, and form C. It reads the identity tables and nothing else, so
// every stage can ask it.

/** @typedef {import('./identity.mjs').Identity} Identity */

/**
 * @typedef {object} LineChars
 * @property {boolean} nfc every run of the line that holds no character of class U is in form C
 * @property {number | null} invisible the first refused character: class I or a reserved default-ignorable one,
 *   a joiner between two characters at or above U+0080 that are neither of class I nor U excepted
 * @property {number | null} unknown the first character of class U
 */

/**
 * Whether a code point is refused in a text wherever it stands.
 * @param {number | undefined} cp
 * @param {Identity} identity
 */
function invisible(cp, identity) {
  if (cp === undefined) return true;
  const c = identity.classOf(cp);
  return c === 'I' || identity.ignorable(cp);
}

/**
 * The character tests of one line of a text.
 * @param {string} line
 * @param {Identity} identity
 * @returns {LineChars}
 */
export function lineChars(line, identity) {
  if (/^[\t\x20-\x7e]*$/.test(line)) return { nfc: true, invisible: null, unknown: null };
  const cps = Array.from(line, (ch) => /** @type {number} */ (ch.codePointAt(0)));
  /** @type {LineChars} */
  const out = { nfc: true, invisible: null, unknown: null };
  let run = '';
  const endRun = () => {
    if (run !== '' && !identity.isNfc(run)) out.nfc = false;
    run = '';
  };
  cps.forEach((cp, i) => {
    // A reserved default-ignorable code point has no class in the table and is treated as class I (3.3, Class U).
    if (identity.classOf(cp) === 'U' && !identity.ignorable(cp)) {
      endRun();
      if (out.unknown === null) out.unknown = cp;
      return;
    }
    run += String.fromCodePoint(cp);
    if (cp === 0x09 || out.invisible !== null || !invisible(cp, identity)) return;
    const joiner = cp === 0x200c || cp === 0x200d;
    const beside = (/** @type {number | undefined} */ other) => other !== undefined && other >= 0x80 && !invisible(other, identity) && identity.classOf(other) !== 'U';
    if (!(joiner && beside(cps[i - 1]) && beside(cps[i + 1]))) out.invisible = cp;
  });
  endRun();
  return out;
}

/** `U+` and at least four upper-case hexadecimal digits. @param {number} cp */
export const codePoint = (cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
