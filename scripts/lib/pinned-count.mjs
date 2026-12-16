// The rule pinned-count of scripts/check-rules.mjs: an assertion that holds the size of a list (`.length`, `.size`)
// to a number of 10 or more written in the test, in either order and over several lines, where the number should be
// read from the source or the specification.

const ASSERT_CALL_RE = /\bassert\.(equal|strictEqual|ok)\(/g;
const SIZE_RE = /\.(?:length|size)$/;
const PINNED_RE = /^[1-9][\d_]*\d$/;
const SIZE_THEN_NUMBER_RE = /\.(?:length|size)\s*===?\s*[1-9][\d_]*\d\b/;
const NUMBER_THEN_SIZE_RE = /\b[1-9][\d_]*\d\s*===?\s*[\w$.()[\]]+\.(?:length|size)\b/;

/**
 * The end of the quoted text that opens at `i` (', " or a template), past its closing quote.
 * @param {string} src @param {number} i
 */
function skipQuoted(src, i) {
  const quote = src[i];
  let j = i + 1;
  while (j < src.length && src[j] !== quote) {
    if (src[j] === '\\') j++;
    else if (quote === '`' && src[j] === '$' && src[j + 1] === '{') j = argsEnd(src, j + 2, '}').end - 1;
    j++;
  }
  return j + 1;
}

/**
 * The arguments at depth 0 from `start` up to the bracket `close` that ends them, strings and nested brackets skipped.
 * @param {string} src @param {number} start @param {string} close
 * @returns {{ end: number, args: string[] }}
 */
function argsEnd(src, start, close) {
  const args = [];
  let depth = 0;
  let from = start;
  let i = start;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') { i = skipQuoted(src, i); continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (depth === 0 && c === close) { args.push(src.slice(from, i).trim()); return { end: i + 1, args }; }
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (depth === 0 && c === ',') { args.push(src.slice(from, i).trim()); from = i + 1; }
    i++;
  }
  return { end: src.length, args };
}

/** Whether one assertion, by its name and arguments, pins a size. @param {string} name @param {string[]} args */
function pins(name, args) {
  if (name === 'ok') return SIZE_THEN_NUMBER_RE.test(args[0] ?? '') || NUMBER_THEN_SIZE_RE.test(args[0] ?? '');
  const [a = '', b = ''] = args;
  return (SIZE_RE.test(a) && PINNED_RE.test(b)) || (PINNED_RE.test(a) && SIZE_RE.test(b));
}

/** The number of assertions of a test file that pin a size. @param {string} src */
export function pinnedCounts(src) {
  let n = 0;
  for (const m of src.matchAll(ASSERT_CALL_RE)) {
    const { args } = argsEnd(src, /** @type {number} */ (m.index) + m[0].length, ')');
    if (pins(m[1], args)) n++;
  }
  return n;
}
