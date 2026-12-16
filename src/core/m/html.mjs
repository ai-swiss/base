// The HTML blocks of CommonMark 0.31.2 that a line of an item may not start (E212, 3.1.3): the start conditions of
// types 1 and 3 to 7, read from the line alone.

const BLOCK_TAGS = new Set(('address article aside base basefont blockquote body caption center col colgroup dd details '
  + 'dialog dir div dl dt fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hr html '
  + 'iframe legend li link main menu menuitem nav noframes ol optgroup option p param search section summary table '
  + 'tbody td tfoot th thead title tr track ul').split(' '));
const RAW_TAGS = /^<(?:pre|script|style|textarea)(?:[ \t>]|$)/i;
const RAW_CLOSE = /^<\/(?:pre|script|style|textarea)>/i;
const TAG_NAME = /^<[A-Za-z][A-Za-z0-9-]*/;
const ATTRIBUTE_NAME = /[ \t]+[A-Za-z_:][A-Za-z0-9_.:-]*/y;
const ATTRIBUTE_VALUE = /[ \t]*=[ \t]*(?:[^ \t"'=<>`]+|'[^']*'|"[^"]*")/y;
const TAG_END = /[ \t]*\/?>[ \t]*$/y;
const CLOSE_TAG = /^<\/[A-Za-z][A-Za-z0-9-]*[ \t]*>[ \t]*$/;

/**
 * Whether a line starts a CommonMark 0.31.2 HTML block of type 1 or 3 to 7, or is the closing tag line of a block
 * of type 1. A comment (type 2) is ruled by the lexical pass. Type 7 cannot interrupt a paragraph, so it counts
 * only after a blank or inert line, or at the start of the lines.
 * @param {string} line
 * @param {boolean} afterBreak
 * @returns {boolean}
 */
export function startsHtmlBlock(line, afterBreak) {
  const m = /^ {0,3}(<.*)$/s.exec(line);
  if (!m) return false;
  const text = m[1];
  if (text.startsWith('<!--')) return false;
  if (RAW_TAGS.test(text) || RAW_CLOSE.test(text) || text.startsWith('<?') || /^<![A-Za-z]/.test(text) || text.startsWith('<![CDATA[')) return true;
  const block = /^<\/?([A-Za-z][A-Za-z0-9-]*)(?:[ \t>]|\/>|$)/.exec(text);
  if (block && BLOCK_TAGS.has(block[1].toLowerCase())) return true;
  if (!afterBreak) return false;
  const name = /^<\/?([A-Za-z][A-Za-z0-9-]*)/.exec(text)?.[1].toLowerCase();
  return name !== undefined && !['pre', 'script', 'style', 'textarea'].includes(name) && (openTag(text) || CLOSE_TAG.test(text));
}

/**
 * Whether a text is a complete open tag and nothing else but spaces and tabs (type 7). Each attribute is taken
 * whole before the next: no shorter reading of a name, a value or the spaces around `=` lets the rest match where
 * the whole one does not, so this reads what the one regular expression of CommonMark reads.
 * @param {string} text
 * @returns {boolean}
 */
function openTag(text) {
  const name = TAG_NAME.exec(text);
  if (!name) return false;
  let at = name[0].length;
  for (;;) {
    ATTRIBUTE_NAME.lastIndex = at;
    if (!ATTRIBUTE_NAME.test(text)) break;
    at = ATTRIBUTE_NAME.lastIndex;
    ATTRIBUTE_VALUE.lastIndex = at;
    if (ATTRIBUTE_VALUE.test(text)) at = ATTRIBUTE_VALUE.lastIndex;
  }
  TAG_END.lastIndex = at;
  return TAG_END.test(text);
}
