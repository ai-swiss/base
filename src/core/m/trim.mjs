// Trimming by a set of characters, code unit by code unit, in linear time: the spaces and tabs a reader strips at
// the ends of a value, and the full stops and spaces at the end of a name.

/**
 * The text without the characters of `chars` at its end.
 * @param {string} text
 * @param {string} chars
 * @returns {string}
 */
export function trimEnd(text, chars) {
  let end = text.length;
  while (end > 0 && chars.includes(text[end - 1])) end -= 1;
  return text.slice(0, end);
}

/**
 * The text without the characters of `chars` at its start.
 * @param {string} text
 * @param {string} chars
 * @returns {string}
 */
export function trimStart(text, chars) {
  let start = 0;
  while (start < text.length && chars.includes(text[start])) start += 1;
  return text.slice(start);
}

/**
 * The text without the characters of `chars` at either end.
 * @param {string} text
 * @param {string} chars
 * @returns {string}
 */
export function trimBoth(text, chars) {
  return trimStart(trimEnd(text, chars), chars);
}
