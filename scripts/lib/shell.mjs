// POSIX shell word quoting for scripts and tests that write `#!/bin/sh` wrappers, and the check-rules scanner that
// flags any `${...}` interpolation inside a `#!/bin/sh` script template that does not pass through `shellWord(`.

/**
 * Quote one value as a POSIX single-quoted shell word, safe for spaces, apostrophes, `$`, backticks and globs.
 * @param {string | number} value
 * @returns {string}
 */
export function shellWord(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

/**
 * Format `KEY=VALUE` assignments for a POSIX `sh` prefix using `shellWord` on every value.
 * @param {Record<string, string | number>} vars
 * @returns {string}
 */
export function shellEnvPrefix(vars) {
  return Object.entries(vars).map(([k, v]) => `${k}=${shellWord(v)}`).join(' ');
}

/**
 * The end of the quoted text that opens at `i` (' or "), past its closing quote.
 * @param {string} src @param {number} i
 */
function skipQuoted(src, i) {
  let j = i + 1;
  while (j < src.length && src[j] !== src[i]) j += src[j] === '\\' ? 2 : 1;
  return j + 1;
}

/**
 * The end of the expression that opens at `start` inside `${`, past its closing brace, and its text; strings,
 * templates and braces inside it are skipped whole.
 * @param {string} src @param {number} start
 */
function scanBalancedExpr(src, start) {
  let depth = 1;
  let i = start;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"') { i = skipQuoted(src, i); continue; }
    if (c === '`') { i = templateExpressions(src, i).end; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return { end: i + 1, expr: src.slice(start, i).trim() };
    i++;
  }
  return { end: src.length, expr: src.slice(start).trim() };
}

/**
 * Scan one template literal starting at the opening backtick and return each `${expr}` body inside it.
 * @param {string} src @param {number} openTick
 * @returns {{ end: number, exprs: string[] }}
 */
function templateExpressions(src, openTick) {
  /** @type {string[]} */
  const exprs = [];
  let i = openTick + 1;
  while (i < src.length) {
    if (src[i] === '\\') { i += 2; continue; }
    if (src[i] === '`') return { end: i + 1, exprs };
    if (src[i] === '$' && src[i + 1] === '{') {
      const scanned = scanBalancedExpr(src, i + 2);
      exprs.push(scanned.expr);
      i = scanned.end;
      continue;
    }
    i++;
  }
  return { end: src.length, exprs };
}

const QUOTING_CALL_RE = /^(?:shellWord|shellEnvPrefix)\(/;

/**
 * Whether an interpolated expression is one call of shellWord or shellEnvPrefix and nothing else: `shellWord(a) + b`
 * puts `b` in the script unquoted.
 * @param {string} expr
 */
function isSafeShellExpr(expr) {
  const open = QUOTING_CALL_RE.exec(expr);
  if (!open) return false;
  let depth = 0;
  let i = open[0].length - 1;
  while (i < expr.length) {
    const c = expr[i];
    if (c === "'" || c === '"') { i = skipQuoted(expr, i); continue; }
    if (c === '`') { i = templateExpressions(expr, i).end; continue; }
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i === expr.length - 1;
    i++;
  }
  return false;
}

/** @param {string[]} exprs */
const countUnsafe = (exprs) => exprs.filter((e) => !isSafeShellExpr(e)).length;

/**
 * The interpolations of the templates of the expression a quoted shell text stands in, from `from` up to the bracket
 * that closes it or the `;` that ends its statement: the lines of an array (`['#!/bin/sh', `...`]`) or the parts of a
 * sum (`'#!/bin/sh\n' + `...``).
 * @param {string} src @param {number} from
 * @returns {{ end: number, exprs: string[] }}
 */
function enclosingExpressions(src, from) {
  /** @type {string[]} */
  const exprs = [];
  let depth = 0;
  let i = from;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"') { i = skipQuoted(src, i); continue; }
    if (c === '`') {
      const t = templateExpressions(src, i);
      exprs.push(...t.exprs);
      i = t.end;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { if (--depth < 0) return { end: i + 1, exprs }; }
    else if (c === ';' && depth === 0) return { end: i + 1, exprs };
    i++;
  }
  return { end: src.length, exprs };
}

const SHELL_TEXT_RE = /[`'"]#!\/bin\/sh\b/g;

/**
 * Count `${...}` interpolations in the text of a `#!/bin/sh` script that do not pass through `shellWord(` or
 * `shellEnvPrefix(`: in a template that starts with it, and in the templates of the array or sum that a quoted
 * string starting with it opens.
 * @param {string} src
 * @returns {number}
 */
export function countUnquotedShellTemplates(src) {
  let count = 0;
  SHELL_TEXT_RE.lastIndex = 0;
  for (let m = SHELL_TEXT_RE.exec(src); m !== null; m = SHELL_TEXT_RE.exec(src)) {
    const scanned = m[0][0] === '`' ? templateExpressions(src, m.index) : enclosingExpressions(src, m.index);
    count += countUnsafe(scanned.exprs);
    SHELL_TEXT_RE.lastIndex = Math.max(scanned.end, m.index + 1);
  }
  return count;
}
