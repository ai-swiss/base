#!/usr/bin/env node
// The one stylesheet head every BASE surface starts with: the tokens of tokens.css, the element
// defaults of base.css and, when the surface asks for it, the embedded text font.
//
//   tokensCss({ fonts })   the CSS text, a pure function of the files in this directory
//   --print                writes that text to standard output
//   --write <file>         fills the marker block of a self-contained file
//   --check <file>         exits 1 when the file does not carry that text
//
// A surface built by a script (Studio, the portals) concatenates tokensCss() in front of its own
// CSS. A surface that must stay one hand-readable file (the sheets, the co-thinker panel) keeps a
// copy between two marker comments; --write refreshes the copy and --check proves it current.
// Each surface is declared by one file in surfaces/.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..", "..");

/** Whether a surface that asks for the text font gets it embedded. While true, the page that carries
 *  the surface must allow `font-src data:` and the file that holds it carries OFL-1.1 in REUSE.toml.
 *  While false, every surface draws with the reader's own fonts. Only a release decision of the
 *  maintainer flips it (dropping the embedded font, for its licence or its weight); the case "font slot"
 *  of test/test-tokens.mjs checks the branch in force, so the other branch is untested until then. */
export const FONTS_EMBEDDED = true;

export const FONT_FILE = "ui/tokens/fonts/Inter-latin.var.woff2";
export const MARKER_BEGIN = "/* tokens:begin */";
export const MARKER_END = "/* tokens:end */";
const DARK_SELECTOR = ':root[data-theme="dark"]';
const COMMAND = "node ui/tokens/build-tokens.mjs";

/** The surfaces expected to draw with these tokens; a descriptor in surfaces/ carries one of these names. */
export const SURFACES = ["studio", "portal-mechanisms", "portal-simulations", "proposition", "decision-sheet", "cothinker-panel"];

function source(name) {
  const text = fs.readFileSync(path.join(HERE, name), "utf8");
  if (text.includes("\r")) throw new Error(`ui/tokens/${name}: contains a carriage return; the output must not depend on the checkout. Save the file with LF line endings.`);
  return text;
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** Splits tokens.css around its single dark block: { before, darkBody, after }. */
function splitDark(css) {
  const first = css.indexOf(DARK_SELECTOR);
  if (first === -1 || css.indexOf(DARK_SELECTOR, first + 1) !== -1) {
    throw new Error(`ui/tokens/tokens.css: expected exactly one ${DARK_SELECTOR} block; the build writes the second one itself.`);
  }
  const open = css.indexOf("{", first);
  const close = css.indexOf("}", open);
  if (css.slice(first + DARK_SELECTOR.length, open).trim() !== "" || css.slice(open + 1, close).includes("{")) {
    throw new Error(`ui/tokens/tokens.css: the ${DARK_SELECTOR} block must be a plain list of declarations.`);
  }
  return { before: css.slice(0, first), darkBody: css.slice(open + 1, close), after: css.slice(close + 1) };
}

// Every custom property is read, whatever its spelling, so that none escapes the contrast and the token tests; a name
// outside the house pattern stops the build (a browser would accept --Brand or --text_xs, and the tests would not
// see them).
function declarations(body) {
  const map = new Map();
  for (const match of body.matchAll(/(--[A-Za-z0-9_-]+)\s*:\s*([^;]+);/g)) {
    if (!/^--[a-z0-9-]+$/.test(match[1])) throw new Error(`ui/tokens/tokens.css: the token ${match[1]} is not written in lower-case letters, digits and hyphens; rename it.`);
    map.set(match[1], match[2].trim());
  }
  return map;
}

/** The tokens as written, before any `var()` is followed: { light: Map(name -> value), dark: Map }.
 *  `light` holds every token; `dark` holds the ones the dark theme changes. */
export function readTokens() {
  const { before, darkBody } = splitDark(stripComments(source("tokens.css")));
  const rootOpen = before.indexOf("{", before.indexOf(":root"));
  return { light: declarations(before.slice(rootOpen + 1, before.indexOf("}", rootOpen))), dark: declarations(darkBody) };
}

/** The @font-face rule that embeds the text font. Latin only: the file has no other glyphs. */
export function fontFaceCss() {
  const base64 = fs.readFileSync(path.join(REPO_ROOT, FONT_FILE)).toString("base64");
  return `@font-face {\n  font-family: "Inter";\n  font-style: normal;\n  font-weight: 100 900;\n  font-display: block;\n  src: url("data:font/woff2;base64,${base64}") format("woff2");\n}\n`;
}

/**
 * The shared head of a surface's stylesheet.
 * @param {{ fonts?: boolean }} options  fonts: the surface wants the embedded text font (given only while FONTS_EMBEDDED).
 */
export function tokensCss({ fonts = false } = {}) {
  if (typeof fonts !== "boolean") throw new Error("tokensCss({ fonts }): fonts must be true or false.");
  const { before, darkBody, after } = splitDark(stripComments(source("tokens.css")));
  const indented = darkBody.replace(/\n(?=.)/g, "\n  ");
  const tokens =
    before +
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {${indented}  }\n}\n\n` +
    `${DARK_SELECTOR} {${darkBody}}` +
    after;
  const head = `/* BASE design tokens and element defaults, generated from ui/tokens/. Edit there, then run: ${COMMAND} --write <this file> */\n`;
  const css = head + (fonts && FONTS_EMBEDDED ? fontFaceCss() + "\n" : "") + tokens + "\n" + stripComments(source("base.css"));
  // The text is pasted inside <style> elements and inside JavaScript template literals.
  for (const [bad, why] of [["</", "it would close a <style> element"], ["`", "it would close a template literal"], ["${", "a template literal would evaluate it"], ["\\", "a template literal would read it as an escape"], [MARKER_END, "it would end the marker block early"]]) {
    if (css.includes(bad)) throw new Error(`ui/tokens: the generated CSS contains ${JSON.stringify(bad)}; ${why}. Remove it from tokens.css or base.css.`);
  }
  return css;
}

/** The text between the two markers of a self-contained file. Throws unless there is exactly one pair. */
export function markerBlock(text, file) {
  const begin = text.indexOf(MARKER_BEGIN);
  const end = text.indexOf(MARKER_END);
  if (begin === -1 || end === -1 || end < begin || text.indexOf(MARKER_BEGIN, begin + 1) !== -1 || text.indexOf(MARKER_END, end + 1) !== -1) {
    throw new Error(`${file}: expected exactly one "${MARKER_BEGIN}" followed by one "${MARKER_END}" in its stylesheet. Add the two comments where the tokens go, then run: ${COMMAND} --write ${file}`);
  }
  return { begin: begin + MARKER_BEGIN.length, end, inside: text.slice(begin + MARKER_BEGIN.length, end) };
}

/** `text` with its marker block replaced by `css`. */
export function fillMarkerBlock(text, css, file) {
  const { begin, end } = markerBlock(text, file);
  return text.slice(0, begin) + "\n" + css + text.slice(end);
}

/** The descriptors of surfaces/, sorted by name: [{ name, file, mode, fonts }]. Throws on a malformed one. */
export function loadSurfaces() {
  const dir = path.join(HERE, "surfaces");
  const surfaces = [];
  for (const entry of fs.readdirSync(dir).sort()) {
    if (!entry.endsWith(".json")) continue;
    const where = `ui/tokens/surfaces/${entry}`;
    const name = entry.slice(0, -5);
    if (!SURFACES.includes(name)) throw new Error(`${where}: "${name}" is not a known surface (${SURFACES.join(", ")}). Rename the file, or add the name to SURFACES in ui/tokens/build-tokens.mjs.`);
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(dir, entry), "utf8")); } catch (error) { throw new Error(`${where}: not valid JSON (${error.message}).`); }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(`${where}: expected exactly { "file": "<path from the repository root>", "mode": "inline" | "marker", "fonts": true | false }, not ${data === null ? "null" : Array.isArray(data) ? "an array" : typeof data}.`);
    const keys = Object.keys(data).sort().join(",");
    if (keys !== "file,fonts,mode" || typeof data.file !== "string" || !["inline", "marker"].includes(data.mode) || typeof data.fonts !== "boolean") {
      throw new Error(`${where}: expected exactly { "file": "<path from the repository root>", "mode": "inline" | "marker", "fonts": true | false }.`);
    }
    if (path.isAbsolute(data.file) || data.file.split(/[\\/]/).includes("..")) throw new Error(`${where}: "file" must be a path inside the repository, written from its root.`);
    surfaces.push({ name, ...data });
  }
  return surfaces;
}

/** Why the file of a surface does not carry tokensCss(), as one sentence with the command that repairs it; null when it does. */
export function surfaceProblem({ file, mode, fonts }) {
  const full = path.join(REPO_ROOT, file);
  if (!fs.existsSync(full)) return `${file}: the file does not exist. Correct "file" in its descriptor under ui/tokens/surfaces/, or build the surface.`;
  const text = fs.readFileSync(full, "utf8");
  const css = tokensCss({ fonts });
  if (mode === "marker") {
    let block;
    try {
      block = markerBlock(text, file);
    } catch (error) {
      return error.message;
    }
    if (block.inside !== "\n" + css) return `${file}: its token block differs from ui/tokens. Run: ${COMMAND} --write ${file}`;
    return null;
  }
  const count = text.split(css).length - 1;
  if (count !== 1) return `${file}: carries the text of tokensCss() ${count} times, expected once. Rebuild it: npm run build && npm run build:catalogs`;
  return null;
}

function main(argv) {
  const usage = `usage: ${COMMAND} --print [--fonts] | --write <file> [--fonts | --no-fonts] | --check <file> [--fonts | --no-fonts]`;
  const flags = new Set(argv.filter((a) => a === "--fonts" || a === "--no-fonts"));
  const rest = argv.filter((a) => !flags.has(a));
  const [action, target] = rest;
  if (flags.size === 2 || !["--print", "--write", "--check"].includes(action) || rest.length !== (action === "--print" ? 1 : 2)) {
    process.stderr.write(usage + "\n");
    return 2;
  }
  if (action === "--print") {
    process.stdout.write(tokensCss({ fonts: flags.has("--fonts") }));
    return 0;
  }
  const file = path.relative(REPO_ROOT, path.resolve(target)).split(path.sep).join("/");
  const declared = loadSurfaces().find((s) => s.file === file);
  if (declared && flags.size) {
    process.stderr.write(`${file}: its fonts are set by ui/tokens/surfaces/${declared.name}.json; drop the flag.\n`);
    return 2;
  }
  if (!declared && !flags.size) {
    process.stderr.write(`${file}: no descriptor in ui/tokens/surfaces/ names this file, so say which head it takes: --fonts or --no-fonts.\n`);
    return 2;
  }
  const surface = declared ?? { name: file, file, mode: "marker", fonts: flags.has("--fonts") };
  if (action === "--check") {
    const problem = surfaceProblem(surface);
    if (problem) { process.stderr.write(problem + "\n"); return 1; }
    process.stdout.write(`${file}: carries the current tokens.\n`);
    return 0;
  }
  if (surface.mode === "inline") {
    process.stderr.write(`${file}: this surface is written by its build, which inlines the tokens. Run: npm run build && npm run build:catalogs\n`);
    return 2;
  }
  const full = path.join(REPO_ROOT, file);
  const before = fs.readFileSync(full, "utf8");
  const after = fillMarkerBlock(before, tokensCss({ fonts: surface.fonts }), file);
  if (after !== before) fs.writeFileSync(full, after);
  process.stdout.write(`${file}: ${after === before ? "already current" : "token block written"}.\n`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(error.message + "\n");
    process.exitCode = 1;
  }
}
