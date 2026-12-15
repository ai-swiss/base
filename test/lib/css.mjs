// A CSS reader for tests: enough of the syntax to walk rules and declarations of the stylesheets
// of this repository (comments, strings, url(), at-rules, nested blocks), and the lint that holds
// a surface to the shared design tokens. It reads structure; it does not validate values.

/**
 * Parses a stylesheet into nodes:
 *   { type: "rule", selector, declarations: [{ property, value }], rules: [nested] }
 *   { type: "at", name, prelude, declarations, rules }     rules is null for a statement such as @import
 * Throws with the file name and the line when the braces do not balance.
 */
export function parseCss(text, file = "stylesheet") {
  let at = 0;
  const lineOf = (index) => text.slice(0, index).split("\n").length;
  const fail = (index, why) => { throw new Error(`${file}:${lineOf(index)}: ${why}`); };

  function block(isTop) {
    const declarations = [], rules = [];
    let buffer = "";
    const declaration = (index) => {
      const source = buffer.trim();
      buffer = "";
      if (!source) return;
      if (source.startsWith("@")) { rules.push(atNode(source, [], null)); return; }
      const colon = source.indexOf(":");
      if (isTop || colon <= 0) fail(index, `"${source.slice(0, 60)}" is neither a rule nor a declaration`);
      declarations.push({ property: source.slice(0, colon).trim(), value: source.slice(colon + 1).trim() });
    };
    while (at < text.length) {
      const ch = text[at];
      if (ch === "/" && text[at + 1] === "*") {
        const end = text.indexOf("*/", at + 2);
        if (end === -1) fail(at, "a comment is not closed");
        at = end + 2;
      } else if (ch === '"' || ch === "'") {
        let end = at + 1;
        while (end < text.length && text[end] !== ch) end += text[end] === "\\" ? 2 : 1;
        if (end >= text.length) fail(at, "a string is not closed");
        buffer += text.slice(at, end + 1);
        at = end + 1;
      } else if (/^url\(/i.test(text.slice(at, at + 4)) && !/^\s*["']/.test(text.slice(at + 4, at + 40))) {
        // An unquoted URL may hold any character, a semicolon included (data:font/woff2;base64,...).
        const end = text.indexOf(")", at);
        if (end === -1) fail(at, "a url( is not closed");
        buffer += text.slice(at, end + 1);
        at = end + 1;
      } else if (ch === "{") {
        const prelude = buffer.trim().replace(/\s+/g, " ");
        const start = at;
        buffer = "";
        at++;
        const inner = block(false);
        if (text[at] !== "}") fail(start, `the block of "${prelude.slice(0, 60)}" is not closed`);
        at++;
        rules.push(prelude.startsWith("@") ? atNode(prelude, inner.declarations, inner.rules) : { type: "rule", selector: prelude, declarations: inner.declarations, rules: inner.rules });
      } else if (ch === ";") {
        declaration(at);
        at++;
      } else if (ch === "}") {
        if (isTop) fail(at, "a closing brace has no opening one");
        declaration(at);
        return { declarations, rules };
      } else {
        buffer += ch;
        at++;
      }
    }
    declaration(at);
    return { declarations, rules };
  }

  function atNode(prelude, declarations, rules) {
    const match = /^@([a-zA-Z-]+)\s*([\s\S]*)$/.exec(prelude);
    return { type: "at", name: match[1].toLowerCase(), prelude: match[2].trim(), declarations, rules };
  }

  return block(true).rules;
}

/** Calls visit(declaration, rule, enclosing) for every declaration, where `enclosing` lists the at-rules
 *  and parent rules around the rule, outermost first. */
export function eachDeclaration(nodes, visit, enclosing = []) {
  for (const node of nodes) {
    for (const declaration of node.declarations) visit(declaration, node, enclosing);
    if (node.rules) eachDeclaration(node.rules, visit, [...enclosing, node]);
  }
}

/** How a node reads in a message: its selector, or its at-rule. */
export function label(node) {
  return node.type === "rule" ? node.selector : `@${node.name}${node.prelude ? " " + node.prelude : ""}`;
}

/** The custom properties a value reads through var(), fallbacks included. */
export function varReferences(value) {
  return [...value.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)].map((m) => m[1]);
}

/** The text of every <style> element of an HTML page, or of an HTML template held in a script. */
export function styleBlocks(text) {
  return [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
}

const COLOUR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const HEX_COLOUR = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/i;
// A font size is a var(--text-*) token, `inherit`, or an em factor of the size around it (code in running text is
// 0.92em of whatever token the paragraph uses). Any other length, a percentage or a size keyword is a literal size.
const RELATIVE_FONT_SIZE = /^(?:\d*\.?\d+em|inherit)$/i;
const TEXT_TOKEN = /^var\(--text-[a-z0-9]+\)$/;
const GLOBAL_KEYWORD = /^(?:inherit|initial|unset|revert|revert-layer)$/i;
const SIZE_KEYWORD = /(?<![\w-])(?:xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|smaller|larger|math)(?![\w-])/i;
const LENGTH_OR_PERCENT = /(?<![\w.-])\d*\.?\d+(?:%|[a-z]+\b)/i;
/** Whether a font-size value, or the size inside a font shorthand, is written as a literal instead of a token. */
function literalFontSize(name, value) {
  if (name === "font-size") return !TEXT_TOKEN.test(value) && !RELATIVE_FONT_SIZE.test(value);
  if (GLOBAL_KEYWORD.test(value)) return false;
  // The shorthand carries its size in a var(--text-*); what stands outside every var() may hold a weight, never a size.
  const outside = value.replace(/var\([^)]*\)/g, " ");
  return !/var\(--text-[a-z0-9]+\)/.test(value) || SIZE_KEYWORD.test(outside) || LENGTH_OR_PERCENT.test(outside.replace(/(?<![\w.-])\d+(?![\w.%])/g, " "));
}
const RAW_TIME = /(?<![\w.-])(\d*\.?\d+)m?s\b/gi;
const WEIGHTS = new Set(["400", "600", "700", "normal", "bold", "inherit"]);

/**
 * Holds component CSS to the design tokens: every colour, font size, weight and duration comes
 * from a token, and every token read exists. Returns one sentence per breach, each naming the
 * file, the rule and the declaration.
 * @param {object[]} nodes    parseCss() of the component CSS, without the shared token head
 * @param {object} options    file: name used in messages; defined: Set of the token names of ui/tokens/tokens.css
 */
export function lintAgainstTokens(nodes, { file, defined }) {
  const local = new Set();
  eachDeclaration(nodes, ({ property }) => { if (property.startsWith("--")) local.add(property); });
  const breaches = [];
  eachDeclaration(nodes, ({ property, value }, rule) => {
    const say = (what) => breaches.push(`${file}: ${label(rule)} { ${property}: ${value.length > 70 ? value.slice(0, 67) + "..." : value} } ${what}`);
    // What sits inside a string or a URL is data, not a style value.
    const bare = value.replace(/url\([^)]*\)/gi, "url()").replace(/"[^"]*"|'[^']*'/g, '""');
    const name = property.toLowerCase();
    for (const ref of varReferences(value)) {
      if (!defined.has(ref) && !local.has(ref)) say(`reads ${ref}, which neither ui/tokens/tokens.css nor this stylesheet defines.`);
    }
    if (HEX_COLOUR.test(bare) || COLOUR_FUNCTION.test(bare)) say("writes a colour; use a colour token of ui/tokens/tokens.css.");
    if ((name === "font-size" || name === "font") && literalFontSize(name, bare.trim())) say("writes a font size; use var(--text-*) with its var(--leading-*).");
    if (name === "font-weight" && !WEIGHTS.has(bare.toLowerCase()) && !/^var\(--weight-[a-z]+\)$/.test(bare)) say("uses a weight other than 400, 600 or 700; use var(--weight-regular), var(--weight-semibold) or var(--weight-bold).");
    if (/^(?:transition|animation)(?:-|$)/.test(name)) {
      for (const time of bare.matchAll(RAW_TIME)) if (Number(time[1]) !== 0) { say("writes a duration; use var(--dur-fast) or var(--dur-base), which reduced motion sets to zero."); break; }
    }
  });
  return breaches;
}
