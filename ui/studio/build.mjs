#!/usr/bin/env node
// Builds data/studio.html, and the copies data/messages-studio.en.tsv and data/messages-studio.fr.tsv, from the
// sources of ui/studio/, with Node.js alone and no dependency.
//
//   node ui/studio/build.mjs            writes them
//   node ui/studio/build.mjs --check    writes nothing; names each of them that is not the build of the
//                                       sources, and exits 1 if one is not
//
// The style of the page is the shared head of ui/tokens/ (the tokens, the element defaults and the embedded text
// font) followed by the files of src/styles/, each in the cascade layer of its name, in the order of LAYERS: a rule
// of a later layer wins over a rule of an earlier one whatever their selectors. A .css file of src/styles/ that
// LAYERS does not name stops the build.
//
// The page script is src/main.js with every module it imports, inlined by scripts/inline-modules.mjs (one closure
// per module). A .js file of src/ that main.js does not reach stops the build: it would be shipped nowhere.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { inlineModules, scanKinds } from "../../scripts/inline-modules.mjs";
import { OPERATION_TABLE, SERVER_TOOLS } from "../../src/ops/table.mjs";
import { tokensCss } from "../tokens/build-tokens.mjs";

const STUDIO_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(STUDIO_DIR, "..", "..");
const SRC_DIR = join(STUDIO_DIR, "src");
const DATA_DIR = join(ROOT, "data");
const STYLES_DIR = join(SRC_DIR, "styles");
const ENTRY = join(SRC_DIR, "main.js");
// The layers of the style, weakest first. `base` holds the shared head; each other layer is the file of its name.
const LAYERS = ["base", "shell", "controls", "components", "screens", "state"];

const sha256Base64 = (/** @type {string} */ str) => createHash("sha256").update(str, "utf8").digest("base64");
const rel = (/** @type {string} */ abs) => relative(ROOT, abs).split(sep).join("/");

/** @param {string} content @param {string} filename */
function parseTsv(content, filename) {
  if (!content.endsWith("\n")) {
    throw new Error(`${filename} must end with LF`);
  }
  const map = Object.create(null);
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes("\r")) {
      throw new Error(`${filename}:${i + 1}: the line holds a carriage return; save the table with LF line ends`);
    }
    if (line === "" || line.startsWith("#")) continue;
    const tab = line.indexOf("\t");
    if (tab <= 0) {
      throw new Error(`${filename}:${i + 1}: missing tab separator`);
    }
    const key = line.slice(0, tab);
    const val = line.slice(tab + 1);
    if (Object.prototype.hasOwnProperty.call(map, key)) {
      throw new Error(`${filename}:${i + 1}: duplicate key ${key}`);
    }
    map[key] = val;
  }
  return map;
}

/** @param {string} dir @returns {string[]} */
function jsFilesUnder(dir) {
  /** @type {string[]} */
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...jsFilesUnder(full));
    else if (ent.name.endsWith(".js")) out.push(full);
  }
  return out.sort();
}

/** The one style sheet of the page: the layers declared in their order, then each layer with its text. */
function buildCss() {
  const files = LAYERS.slice(1).map((name) => name + ".css");
  const strangers = readdirSync(STYLES_DIR).filter((f) => !files.includes(f));
  if (strangers.length) {
    throw new Error(`${strangers.map((f) => rel(join(STYLES_DIR, f))).join(", ")}: not a layer of the page. Name it in LAYERS of ui/studio/build.mjs, or delete it.`);
  }
  const layer = (/** @type {string} */ name, /** @type {string} */ text) => `@layer ${name} {\n${text.trim()}\n}`;
  const parts = [`@layer ${LAYERS.join(", ")};`, layer("base", tokensCss({ fonts: true }))];
  for (const name of LAYERS.slice(1)) {
    const text = readFileSync(join(STYLES_DIR, name + ".css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.trim()).filter((l) => l !== "").join("\n");
    if (text.includes("</")) throw new Error(`${rel(join(STYLES_DIR, name + ".css"))}: contains "</", which would close the <style> element of the page.`);
    parts.push(layer(name, text));
  }
  return parts.join("\n");
}

// "</" would end the <script> element and "<!--" would put the parser of the page in another state: both are
// escaped in the JSON the script holds.
const safeJsonForScript = (obj) => JSON.stringify(obj).replace(/<\//g, "<\\/").replace(/<!--/g, "<\\u0021--");

// The places ({name}) and code spans (`...`) of a value. An English Studio value that is exactly {message} is the
// program's own sentence, which the page passes as it is: its translation takes no place, and its code spans follow
// the program's English message for that code when programEnMap is given.
const placesOf = (value) => [...new Set(value.match(/\{[A-Za-z0-9_]+\}/g) || [])].sort().join(" ");
const PROGRAM_SENTENCE = "{message}";

/** @param {string} value */
function codeSpansOf(value) {
  const ticks = (value.match(/`/g) || []).length;
  if (ticks % 2 !== 0) return { odd: true, spans: [] };
  const spans = [...(value.match(/`[^`]*`/g) || [])].sort();
  return { odd: false, spans };
}

/** @param {string[]} a @param {string[]} b */
function sameList(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** @param {string} key @param {string} enVal @param {Record<string, string> | null} programEnMap */
function codeSpanReference(key, enVal, programEnMap) {
  if (enVal !== PROGRAM_SENTENCE) return enVal;
  if (!programEnMap || !key.startsWith("S.finding.")) return null;
  return programEnMap[key.slice("S.finding.".length)] ?? null;
}

/** @param {string} key @param {string} refText @param {string} translated */
function codeSpanProblem(key, refText, translated) {
  const enCode = codeSpansOf(refText);
  const trCode = codeSpansOf(translated);
  if (trCode.odd) return `${key}: unbalanced backtick in translation`;
  if (enCode.odd || !sameList(enCode.spans, trCode.spans)) {
    return `${key}: code spans differ: English has [${enCode.spans.join(", ")}], translation has [${trCode.spans.join(", ")}]`;
  }
  return null;
}

/**
 * One sentence per key whose translated value differs from English in its places ({name}) or its code spans (`...`).
 * @param {Record<string, string>} enMap
 * @param {Record<string, string>} frMap
 * @param {Record<string, string> | null} [programEnMap]
 */
export function placeProblems(enMap, frMap, programEnMap = null) {
  const problems = [];
  for (const k of Object.keys(enMap)) {
    if (!Object.prototype.hasOwnProperty.call(frMap, k)) continue;
    if (enMap[k] !== PROGRAM_SENTENCE) {
      const en = placesOf(enMap[k]);
      const fr = placesOf(frMap[k]);
      if (en !== fr) problems.push(`${k}: the English value takes ${en || "no place"}, the French value ${fr || "no place"}; give both the same places`);
    }
    const refText = codeSpanReference(k, enMap[k], programEnMap);
    if (refText === null) continue;
    const spanErr = codeSpanProblem(k, refText, frMap[k]);
    if (spanErr) problems.push(spanErr);
  }
  return problems;
}

/** The version of package.json, the one the program and its MCP server give. */
function packageVersion() {
  const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  if (typeof version !== "string" || !version) throw new Error("package.json: no version, which the page gives as its client version.");
  return version;
}

/** Check one translated Studio TSV against the English table and return its raw text. @param {Record<string, string>} enMap @param {string} lang @param {Record<string, string>} programEnMap */
function readCheckedTranslation(enMap, lang, programEnMap) {
  const fname = `messages-studio.${lang}.tsv`;
  const raw = readFileSync(join(STUDIO_DIR, fname), "utf8");
  const map = parseTsv(raw, fname);
  for (const k of Object.keys(enMap)) {
    if (!Object.prototype.hasOwnProperty.call(map, k)) throw new Error(`${fname}: missing translation key: ${k}`);
  }
  for (const k of Object.keys(map)) {
    if (!Object.prototype.hasOwnProperty.call(enMap, k)) throw new Error(`${fname}: extra translation key: ${k}`);
  }
  const places = placeProblems(enMap, map, programEnMap);
  if (places.length) throw new Error(`${fname}:\n  ${places.join("\n  ")}`);
  if (lang === "de" && raw.includes("ß")) throw new Error(`${fname}: Swiss German uses ss, never ß`);
  return { raw, map };
}

/** The outputs, by path relative to the repository, and the script and style the CSP of the server hashes. */
function build() {
  const enRaw = readFileSync(join(STUDIO_DIR, "messages-studio.en.tsv"), "utf8");
  const programEnMap = parseTsv(readFileSync(join(DATA_DIR, "messages-en.tsv"), "utf8"), "messages-en.tsv");
  const cssRaw = buildCss();
  const enMap = parseTsv(enRaw, "messages-studio.en.tsv");
  const fr = readCheckedTranslation(enMap, "fr", programEnMap);
  const extraLangs = readdirSync(STUDIO_DIR)
    .map((f) => /^messages-studio\.([a-z]{2,3})\.tsv$/.exec(f)?.[1] ?? null)
    .filter((l) => l && l !== "en" && l !== "fr")
    .sort()
    .map((l) => [l, readCheckedTranslation(enMap, /** @type {string} */ (l), programEnMap).raw]);
  const frRaw = fr.raw;
  const frMap = fr.map;

  const { blocks, files } = inlineModules(ENTRY, { root: ROOT, transform: (body, abs) => withoutCommentLines(body, rel(abs)) });
  const unreached = jsFilesUnder(SRC_DIR).filter((f) => !files.includes(f)).map(rel);
  if (unreached.length) {
    throw new Error(`${unreached.join(", ")}: not imported by ${rel(ENTRY)} nor by a module it imports, so the page would not hold it. Import it, or delete it.`);
  }

  // The modules are inlined raw between <script> and </script>: a module that writes "</script" or "<!--" would end
  // the element or change how the browser reads it.
  for (const f of files) {
    if (/<\/script|<!--/i.test(readFileSync(f, "utf8"))) {
      throw new Error(`${rel(f)}: holds "</script" or "<!--", which would end or change the <script> element of the page; write "<\\/script" or build the text from two pieces.`);
    }
  }
  const jsBundle = [
    "(function () {",
    '"use strict";',
    // messages.js reads the two tables from this name, rpc.js the version it gives in clientInfo, and cli-command.js
    // the one table of the operations, from which it writes the command of a call.
    "const COMPILED_MESSAGES = " + safeJsonForScript({ en: enMap, fr: frMap }) + ";",
    "const COMPILED_OPERATIONS = " + safeJsonForScript({ operations: OPERATION_TABLE, tools: SERVER_TOOLS }) + ";",
    "const STUDIO_VERSION = " + safeJsonForScript(packageVersion()) + ";",
    blocks.join("\n"),
    "})();",
  ].join("\n");
  // A syntax error stops the build here, not the page in a browser.
  try {
    new Function(jsBundle);
  } catch (e) {
    throw new Error(`the page script does not parse: ${e.message}`);
  }

  const html = [
    "<!DOCTYPE html>",
    '<html lang="en" data-theme="light">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>BASE Studio</title>",
    "<style>",
    cssRaw,
    "</style>",
    "</head>",
    "<body>",
    '<div id="app"></div>',
    '<script id="recorded" type="application/json"></script>',
    "<script>",
    jsBundle,
    "</script>",
    "</body>",
    "</html>",
    ""
  ].join("\n");

  return {
    outputs: new Map([
      ["data/studio.html", html],
      ["data/messages-studio.en.tsv", enRaw],
      ["data/messages-studio.fr.tsv", frRaw],
      ...extraLangs.map(([l, raw]) => [`data/messages-studio.${l}.tsv`, raw]),
    ]),
    css: cssRaw,
    script: jsBundle,
  };
}

// The comments of the sources are for whoever reads ui/studio/src/: the page holds the code alone. A line that holds
// nothing but a comment (or the inside of a block comment) is left out; a comment after code on its line stays, so
// that the scan of the module, which knows strings, template literals and regular expressions, is the only judge.
const COMMENT = 1;
function withoutCommentLines(body, name) {
  const kind = scanKinds(body, name);
  const out = [];
  let at = 0;
  for (const line of body.split("\n")) {
    let code = false;
    for (let i = at; i < at + line.length && !code; i++) code = kind[i] !== COMMENT && !/\s/.test(body[i]);
    if (code) out.push(kind[at] === 0 ? line.trimStart() : line);
    at += line.length + 1;
  }
  return out.join("\n");
}

function main(args) {
  const check = args.length === 1 && args[0] === "--check";
  if (args.length > (check ? 1 : 0)) {
    console.error("usage: node ui/studio/build.mjs [--check]");
    return 2;
  }
  const { outputs, css, script } = build();
  if (check) {
    const stale = [];
    for (const [name, text] of outputs) {
      const abs = join(ROOT, name);
      if (!existsSync(abs)) stale.push(`${name} is missing`);
      else if (!readFileSync(abs).equals(Buffer.from(text, "utf8"))) stale.push(`${name} is not the build of ui/studio/`);
    }
    for (const s of stale) console.error(`DIFFERS ${s}`);
    if (stale.length) {
      console.error(`studio build --check: ${stale.length} file(s) differ. Run npm run build (or node ui/studio/build.mjs). Nothing was written.`);
      return 1;
    }
    console.log("studio build --check: data/studio.html and the two message tables are the build of ui/studio/.");
    return 0;
  }
  mkdirSync(DATA_DIR, { recursive: true });
  for (const [name, text] of outputs) writeFileSync(join(ROOT, name), text, "utf8");
  for (const [name, text] of outputs) {
    const buf = Buffer.from(text, "utf8");
    console.log(`${createHash("sha256").update(buf).digest("hex")}  ${buf.length} bytes  ${name}`);
  }
  console.log(`CSP style-src  'sha256-${sha256Base64("\n" + css + "\n")}'`);
  console.log(`CSP script-src 'sha256-${sha256Base64("\n" + script + "\n")}'`);
  return 0;
}

// Run as a command, never when a test imports placeProblems. Real paths are compared: a temporary folder may be
// reached through a link (/var and /private/var on macOS).
if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`studio build: ${e.message}\nNothing was written.`);
    process.exitCode = 1;
  }
}
