#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["studio","portal","sheet"],"mechanism":["base-studio-workshop"]},"title":{"en":"Design-token tests (`test/test-tokens.mjs`): contrast of every pair in both themes, deterministic output.","fr":"Tests des jetons visuels (`test/test-tokens.mjs`): contraste de chaque paire dans les deux thèmes, sortie déterministe."}}
// The shared design tokens (ui/tokens/): the vocabulary is complete and measured, the generated
// head is deterministic, and every surface declared in ui/tokens/surfaces/ carries exactly that
// head and draws with tokens only.
//
//   node test/test-tokens.mjs          checks the surfaces that are declared
//   node test/test-tokens.mjs --all    also fails unless every expected surface is declared

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { FONTS_EMBEDDED, FONT_FILE, MARKER_BEGIN, MARKER_END, REPO_ROOT, SURFACES, fillMarkerBlock, fontFaceCss, loadSurfaces, markerBlock, readTokens, surfaceProblem, tokensCss } from "../ui/tokens/build-tokens.mjs";
import { PAIRS, measure, ratio } from "../ui/tokens/contrast.mjs";
import { eachDeclaration, label, lintAgainstTokens, parseCss, styleBlocks, varReferences } from "./lib/css.mjs";
import { missingGlyphs, woff2Axes, woff2CodePoints } from "./lib/woff2-cmap.mjs";
import { createSuite, runNode } from "./lib/harness.mjs";

const BUILD = path.join(REPO_ROOT, "ui", "tokens", "build-tokens.mjs");
const requireAll = process.argv.slice(2).includes("--all");
if (process.argv.slice(2).some((a) => a !== "--all")) {
  console.error("usage: node test/test-tokens.mjs [--all]");
  process.exit(2);
}

// The cases this file declares: one `await test(` at the start of a line each, and one per descriptor file of
// ui/tokens/surfaces/, counted from the folder before loadSurfaces() reads them, so that a loader that throws leaves
// the run short of cases instead of declaring fewer.
const DESCRIPTORS = fs.readdirSync(path.join(REPO_ROOT, "ui", "tokens", "surfaces")).filter((f) => f.endsWith(".json"));
const { test, finish } = createSuite({ summary: "Summary", source: new URL(import.meta.url), declares: /^await test\(/gm, generated: DESCRIPTORS.length });

const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
const px = (value) => { const m = /^(\d+)px$/.exec(value); assert.ok(m, `"${value}" is not a whole number of px`); return Number(m[1]); };
const rem = (value) => { const m = /^(\d*\.?\d+)rem$/.exec(value); assert.ok(m, `"${value}" is not in rem`); return Number(m[1]); };
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const isColour = (value) => /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i.test(value);

/** The tokens whose value is a colour literal, or a var() of a token that is one, followed to its end. */
function colourTokenNames(values) {
  const colour = (name, seen = new Set()) => {
    if (seen.has(name) || !values.has(name)) return false;
    seen.add(name);
    const value = values.get(name);
    const alias = /^var\(\s*(--[A-Za-z0-9_-]+)\s*\)$/.exec(value);
    return alias ? colour(alias[1], seen) : isColour(value);
  };
  return [...values.keys()].filter((name) => colour(name));
}

const tokens = readTokens();
const defined = new Set(tokens.light.keys());
const sourceNodes = parseCss(read("ui/tokens/tokens.css"), "ui/tokens/tokens.css");

/** The declarations of the `:root` rule inside the media block whose prelude is `query`. */
function mediaRoot(nodes, query) {
  const media = nodes.filter((n) => n.type === "at" && n.name === "media" && n.prelude === query);
  assert.equal(media.length, 1, `ui/tokens/tokens.css: expected one "@media ${query}" block, found ${media.length}`);
  assert.deepEqual(media[0].rules.map(label), [":root"], `ui/tokens/tokens.css: "@media ${query}" holds one :root rule and nothing else`);
  return new Map(media[0].rules[0].declarations.map((d) => [d.property, d.value]));
}

// ---------------------------------------------------------------- the vocabulary

await test("tokens.css: light on :root, dark written once, device overrides on :root only", () => {
  const top = sourceNodes.map(label);
  assert.deepEqual(top.filter((s) => !s.startsWith("@media")), [":root", ':root[data-theme="dark"]'], "the two plain rules of ui/tokens/tokens.css");
  for (const node of sourceNodes.filter((n) => n.type === "at")) {
    assert.deepEqual(node.rules.map(label), [":root"], `ui/tokens/tokens.css: "@media ${node.prelude}" may only set tokens on :root`);
  }
  const strangers = [...tokens.dark.keys()].filter((name) => !defined.has(name));
  assert.deepEqual(strangers, [], "ui/tokens/tokens.css: tokens set in the dark block without a light value on :root");
  const unthemed = [...tokens.light].filter(([name, value]) => isColour(value) && !tokens.dark.has(name)).map(([name]) => name);
  assert.deepEqual(unthemed, [], "ui/tokens/tokens.css: tokens with a literal colour on :root and no value in the dark block");
});

await test("tokens.css: every var() it reads is one of its own tokens", () => {
  const unknown = [];
  eachDeclaration(sourceNodes, ({ property, value }) => { for (const ref of varReferences(value)) if (!defined.has(ref)) unknown.push(`${property} reads ${ref}`); });
  assert.deepEqual(unknown, [], "ui/tokens/tokens.css");
});

await test("type: nine steps that grow, each with its line height; weights 400, 600 and 700; Inter first, system monospace", () => {
  const steps = ["xs", "sm", "md", "base", "prose", "lg", "xl", "2xl", "3xl"];
  const named = [...defined].filter((n) => /^--text-/.test(n)).map((n) => n.slice(7));
  assert.deepEqual(named, steps, "ui/tokens/tokens.css: the --text-* steps, smallest first");
  let previous = 0;
  for (const step of steps) {
    const size = rem(tokens.light.get(`--text-${step}`));
    assert.ok(defined.has(`--leading-${step}`), `ui/tokens/tokens.css: --text-${step} has no --leading-${step}`);
    const leading = rem(tokens.light.get(`--leading-${step}`));
    assert.ok(size > previous, `--text-${step} (${size}rem) is not larger than the step before it`);
    assert.ok(size * 16 >= 12, `--text-${step} is under 12 px`);
    assert.ok(leading / size >= 1.2 && leading / size <= 1.7, `--leading-${step} / --text-${step} = ${(leading / size).toFixed(2)}, outside 1.2 to 1.7`);
    assert.ok(Number.isInteger(leading * 16), `--leading-${step} is not a whole number of px at the default size`);
    previous = size;
  }
  const weights = [...tokens.light].filter(([n]) => n.startsWith("--weight-")).map(([, v]) => v);
  assert.deepEqual(weights, ["400", "600", "700"], "ui/tokens/tokens.css: the --weight-* tokens");
  assert.match(tokens.light.get("--font-sans"), /^"Inter", system-ui, /, "--font-sans starts with the embedded family, then the system font");
  assert.match(tokens.light.get("--font-mono"), /^ui-monospace, /, "--font-mono is the reader's own fixed-width font");
  assert.ok(!tokens.light.get("--font-mono").includes("Inter") && !tokens.light.get("--font-kbd").includes("Inter"), "code and the shortcut hint do not use the embedded family");
});

await test("space is on the 4 px grid; radii grow; the focus ring is at least 2 px wide and stands off the control", () => {
  for (const [name, value] of tokens.light) {
    const step = /^--space-(\d+)(-5)?$/.exec(name);
    if (step) assert.equal(px(value), Number(step[1]) * 4 + (step[2] ? 2 : 0), `${name}: a step n is n times 4 px, a half step adds 2 px`);
  }
  const radii = ["xs", "sm", "md", "lg", "xl", "full"].map((r) => px(tokens.light.get(`--radius-${r}`)));
  assert.deepEqual(radii, [...radii].sort((a, b) => a - b), "--radius-* in growing order");
  assert.ok(px(tokens.light.get("--focus-w")) >= 2 && px(tokens.light.get("--focus-offset")) >= 1, "--focus-w and --focus-offset");
});

await test("control tiers: 28, 34 and 40 on a fine pointer; 44, 44 and 48 under a coarse pointer or 640 px; hit area 24 then 44", () => {
  const fine = ["--control-sm", "--control-md", "--control-lg", "--hit-min"].map((n) => px(tokens.light.get(n)));
  assert.deepEqual(fine, [28, 34, 40, 24]);
  const coarse = mediaRoot(sourceNodes, "(pointer: coarse), (max-width: 639px)");
  assert.deepEqual(["--control-sm", "--control-md", "--control-lg", "--hit-min"].map((n) => px(coarse.get(n) ?? "")), [44, 44, 48, 44]);
});

await test("motion: two durations and one easing, both durations zero under prefers-reduced-motion", () => {
  assert.deepEqual([...defined].filter((n) => n.startsWith("--dur-")), ["--dur-fast", "--dur-base"]);
  for (const name of ["--dur-fast", "--dur-base"]) {
    const ms = /^(\d+)ms$/.exec(tokens.light.get(name));
    assert.ok(ms && Number(ms[1]) > 0 && Number(ms[1]) <= 250, `${name} is "${tokens.light.get(name)}"; an interface transition lasts 1 to 250 ms`);
  }
  assert.ok(defined.has("--ease"));
  const reduced = mediaRoot(sourceNodes, "(prefers-reduced-motion: reduce)");
  assert.deepEqual([...reduced], [["--dur-fast", "0s"], ["--dur-base", "0s"]]);
});

// ---------------------------------------------------------------- contrast

await test("contrast: every declared text pair holds 4.5:1 and every control edge, focus ring and indicator 3:1, light and dark", () => {
  const rows = measure(tokens);
  const failures = rows.flatMap((row) => ["light", "dark"].filter((t) => !row[t].pass).map((t) => `${row.fg} on ${row.bg} (${t}): ${row[t].ratio.toFixed(2)}:1, minimum ${row.min}:1`));
  assert.deepEqual(failures, [], "ui/tokens/tokens.css: change the value, then run: node ui/tokens/contrast.mjs");
  assert.ok(Math.abs(ratio("#000000", "#ffffff") - 21) < 1e-9 && Math.abs(ratio("#777777", "#ffffff") - 4.478) < 0.001, "ui/tokens/contrast.mjs: the ratio formula no longer gives the WCAG reference values");
});

await test("contrast: no colour token is left unmeasured, and the edges and the ring are held to 3:1 on every surface a control sits on", () => {
  const measured = new Set(PAIRS.flatMap(([fg, bg]) => [fg, bg]));
  // A scrim and a shadow are translucent layers: nothing is read against them.
  const exempt = new Set(["--scrim", "--shadow-1", "--shadow-2"]);
  // Every token whose light value is a colour, or a var() of such a token (an alias such as --focus): the exemptions
  // above are the only hand-kept list.
  const colourTokens = colourTokenNames(tokens.light).filter((n) => !exempt.has(n));
  assert.ok(colourTokens.includes("--focus") && colourTokens.includes("--canvas"), "colourTokenNames() finds the literal colours and the aliases of ui/tokens/tokens.css");
  assert.deepEqual(colourTokens.filter((n) => !measured.has(n)), [], "ui/tokens/contrast.mjs: add a pair to PAIRS for each of these tokens");
  const minimum = (fg, bg) => (PAIRS.find((p) => p[0] === fg && p[1] === bg) ?? [])[2];
  for (const bg of ["--surface", "--canvas", "--sunken"]) {
    assert.equal(minimum("--line-strong", bg), 3, `ui/tokens/contrast.mjs: --line-strong on ${bg} must be held to 3:1`);
    assert.equal(minimum("--focus", bg), 3, `ui/tokens/contrast.mjs: --focus on ${bg} must be held to 3:1`);
    assert.equal(minimum("--muted", bg), 4.5, `ui/tokens/contrast.mjs: --muted on ${bg} must be held to 4.5:1`);
  }
});

// ---------------------------------------------------------------- the generated head

const css = tokensCss();
const cssNodes = parseCss(css, "tokensCss()");

await test("tokensCss(): the same bytes on every call and in two separate processes", () => {
  assert.equal(tokensCss(), css);
  const runs = [1, 2].map(() => runNode(BUILD, ["--print"], { cwd: os.tmpdir(), env: { TZ: "Pacific/Kiritimati", LANG: "tr_TR.UTF-8" }, timeoutMs: 30000 }));
  for (const run of runs) assert.equal(run.status, 0, `node ui/tokens/build-tokens.mjs --print failed: ${run.stderr}`);
  assert.equal(sha(runs[0].stdout), sha(runs[1].stdout));
  assert.equal(sha(runs[0].stdout), sha(css), "the command prints what the function returns");
  assert.ok(css.endsWith("\n") && !css.includes("\r") && !/[ \t]\n/.test(css), "no carriage return, no trailing space, a final newline");
});

await test("tokensCss(): the dark block of the source comes out twice, for the system setting and for the reader's choice", () => {
  const declarationsOf = (node) => node.declarations.map((d) => `${d.property}: ${d.value}`);
  const source = declarationsOf(sourceNodes.find((n) => label(n) === ':root[data-theme="dark"]'));
  const chosen = cssNodes.filter((n) => label(n) === ':root[data-theme="dark"]');
  const system = cssNodes.filter((n) => n.type === "at" && n.name === "media" && n.prelude === "(prefers-color-scheme: dark)");
  assert.equal(chosen.length, 1);
  assert.equal(system.length, 1);
  assert.deepEqual(system[0].rules.map(label), [':root:not([data-theme="light"])']);
  assert.deepEqual(declarationsOf(chosen[0]), source);
  assert.deepEqual(declarationsOf(system[0].rules[0]), source);
  assert.ok(source.includes("color-scheme: dark"), "the dark block tells the browser to draw its own controls dark");
});

await test("tokensCss(): safe inside a <style> element and inside a template literal; no comment but its first line", () => {
  for (const bad of ["</", "`", "${", "\\", MARKER_BEGIN, MARKER_END]) assert.ok(!css.includes(bad), `the generated CSS contains ${JSON.stringify(bad)}`);
  assert.equal(css.split("/*").length - 1, 1, "comments of the sources stay in ui/tokens/");
  assert.ok(css.startsWith("/* BASE design tokens"), "the first line says where the text comes from");
});

await test("base.css: element selectors only, and every value from a token", () => {
  const nodes = parseCss(read("ui/tokens/base.css"), "ui/tokens/base.css");
  const classed = [];
  const visit = (list) => { for (const n of list) { if (n.type === "rule" && /[.#]/.test(n.selector)) classed.push(n.selector); if (n.rules) visit(n.rules); } };
  visit(nodes);
  assert.deepEqual(classed, [], "ui/tokens/base.css: a class or an id belongs to a surface, not to the shared defaults");
  assert.deepEqual(lintAgainstTokens(nodes, { file: "ui/tokens/base.css", defined }), []);
  assert.ok(!read("ui/tokens/base.css").includes("!important"), "ui/tokens/base.css: no !important (the portals forbid it)");
  const focus = nodes.find((n) => label(n) === ":focus-visible");
  assert.ok(focus && focus.declarations.some((d) => d.property === "outline" && d.value === "var(--focus-w) solid var(--focus)"), "ui/tokens/base.css: :focus-visible draws the one focus ring from --focus-w and --focus");
});

await test("the token lint catches a colour, a font size, a weight, a duration and an unknown token", () => {
  const sample = ".a { color: #fff; background: rgb(0 0 0 / 0.5); font-size: 13px; font: 600 0.8rem/1 x; font-weight: 500; transition: opacity 0.2s; margin: var(--nope); }" +
    " .b { color: var(--ink); font-size: 0.9em; font-weight: var(--weight-bold); transition: opacity var(--dur-fast) var(--ease); animation-duration: 0s; background: url(\"data:image/svg+xml,%3Csvg fill='%23fff'/%3E\"); --mine: var(--space-2); padding: var(--mine); }" +
    " .c { font-size: var(--text-sm); font: inherit; font: 600 var(--text-sm)/var(--leading-sm) var(--font-sans); font-size: inherit; }" +
    " .d { font-size: 90%; font-size: larger; font-size: 1.2vw; font: 600 var(--text-sm)/1.2 small-caps x; font: 600 var(--text-sm) 12px x; font: 600 x; }";
  const breaches = lintAgainstTokens(parseCss(sample, "sample.css"), { file: "sample.css", defined });
  assert.deepEqual(breaches.filter((b) => b.includes(".b {") || b.includes(".c {")), [], "a token, inherit or an em factor is not a literal font size");
  assert.deepEqual(breaches.filter((b) => !b.includes(".d {")).map((b) => /\{ ([a-z-]+):/.exec(b)[1]), ["color", "background", "font-size", "font", "font-weight", "transition", "margin"], breaches.join("\n"));
  // A percentage, a size keyword, any other unit, and a shorthand with a literal size or no size token are literal sizes.
  assert.deepEqual(breaches.filter((b) => b.includes(".d {")).map((b) => /\{ ([a-z-]+: [^}]*?) \}/.exec(b)[1]), ["font-size: 90%", "font-size: larger", "font-size: 1.2vw", "font: 600 var(--text-sm) 12px x", "font: 600 x"], breaches.join("\n"));
  assert.throws(() => parseCss(".a { color: red;", "sample.css"), /sample\.css:1: the block of "\.a" is not closed/);
});

// ---------------------------------------------------------------- the font slot

const fontBytes = fs.readFileSync(path.join(REPO_ROOT, FONT_FILE));

await test("font: one variable Latin file under 64 KB that covers weights 400 to 700 and the characters of French and English text", () => {
  assert.ok(fontBytes.length <= 64 * 1024, `${FONT_FILE} is ${fontBytes.length} bytes; six carriers embed it`);
  const axes = woff2Axes(fontBytes, FONT_FILE);
  assert.ok(axes.wght && axes.wght.min <= 400 && axes.wght.max >= 700, `${FONT_FILE}: no weight axis from 400 to 700`);
  const points = woff2CodePoints(fontBytes, FONT_FILE);
  let ascii = "";
  for (let c = 0x21; c < 0x7f; c++) ascii += String.fromCharCode(c);
  assert.deepEqual(missingGlyphs(ascii + "àâäçéèêëîïôöùûüÿœæÀÂÇÉÈÊËÎÏÔÖÙÛÜŒÆ«»’‘“”…·×°€§–—", points), [], `${FONT_FILE}: characters without a glyph`);
  // A private-use code point: no published text font carries it, whatever glyphs a later subset adds.
  assert.deepEqual(missingGlyphs("A\uE000B", points), ["\uE000"], "missingGlyphs() names a character the font cannot draw");
  assert.throws(() => woff2CodePoints(Buffer.from("not a font"), "x.woff2"), /x\.woff2: not a readable WOFF2 font/);
});

await test("font slot: the @font-face carries the committed bytes, and a surface gets it only while FONTS_EMBEDDED", () => {
  const face = fontFaceCss();
  const embedded = /url\("data:font\/woff2;base64,([A-Za-z0-9+/=]+)"\) format\("woff2"\)/.exec(face);
  assert.ok(embedded, "fontFaceCss() embeds the font as a WOFF2 data URI");
  assert.ok(Buffer.from(embedded[1], "base64").equals(fontBytes), `fontFaceCss() does not carry the bytes of ${FONT_FILE}`);
  assert.match(face, /font-family: "Inter";[\s\S]*font-weight: 100 900;/);
  assert.ok(!css.includes("@font-face") && !css.includes("data:"), "tokensCss() without fonts embeds nothing");
  const withFonts = tokensCss({ fonts: true });
  if (FONTS_EMBEDDED) {
    assert.equal(withFonts.split(face).length - 1, 1, "tokensCss({ fonts: true }) carries the @font-face once");
    assert.equal(withFonts.replace(face + "\n", ""), css, "with and without fonts differ by the @font-face only");
  } else {
    assert.equal(withFonts, css, "while FONTS_EMBEDDED is false a surface that asks for fonts gets the system stack and nothing else changes");
  }
  assert.throws(() => tokensCss({ fonts: "yes" }), /fonts must be true or false/);
});

// ---------------------------------------------------------------- self-contained files

await test("marker block: --write fills it, --check proves it, a hand edit is refused with the command that repairs it", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "base-tokens-"));
  try {
    const file = path.join(dir, "sheet.html");
    const page = (inside) => `<!doctype html>\n<style>\n${MARKER_BEGIN}${inside}${MARKER_END}\n.own { color: var(--ink); }\n</style>\n<p class="own">x</p>\n`;
    fs.writeFileSync(file, page("\n"));
    const run = (...args) => runNode(BUILD, args, { timeoutMs: 30000 });

    let result = run("--check", file, "--no-fonts");
    assert.equal(result.status, 1, "an empty block is not current");
    assert.match(result.stderr, /sheet\.html: its token block differs from ui\/tokens\. Run: node ui\/tokens\/build-tokens\.mjs --write /);

    result = run("--write", file);
    assert.equal(result.status, 2, "a file no descriptor names needs --fonts or --no-fonts");
    assert.match(result.stderr, /--fonts or --no-fonts/);

    assert.equal(run("--write", file, "--no-fonts").status, 0);
    assert.equal(fs.readFileSync(file, "utf8"), page("\n" + css), "only the inside of the block changes");
    assert.equal(run("--check", file, "--no-fonts").status, 0);
    const once = fs.readFileSync(file);
    assert.equal(run("--write", file, "--no-fonts").status, 0);
    assert.ok(fs.readFileSync(file).equals(once), "writing twice changes nothing");

    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("--canvas: #", "--canvas: #0"));
    assert.equal(run("--check", file, "--no-fonts").status, 1, "one edited character is seen");

    fs.writeFileSync(file, "<style>.own { color: red; }</style>\n");
    result = run("--check", file, "--no-fonts");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /expected exactly one "\/\* tokens:begin \*\/" followed by one "\/\* tokens:end \*\/"/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(markerBlock(fillMarkerBlock(`a${MARKER_BEGIN}old${MARKER_END}b`, "new\n", "f"), "f").inside, "\nnew\n");
  assert.throws(() => markerBlock(`${MARKER_BEGIN}${MARKER_END}${MARKER_BEGIN}${MARKER_END}`, "twice.html"), /twice\.html: expected exactly one/);
});

// ---------------------------------------------------------------- the surfaces

let surfaces = [];
await test("surfaces: every descriptor of ui/tokens/surfaces/ is well formed and names an expected surface", () => {
  surfaces = loadSurfaces();
  const files = surfaces.map((s) => s.file);
  assert.equal(new Set(files).size, files.length, "ui/tokens/surfaces/: two descriptors name the same file");
});

for (const surface of surfaces) {
  await test(`surface ${surface.name}: ${surface.file} carries exactly tokensCss() and draws with tokens only`, () => {
    const problem = surfaceProblem(surface);
    assert.ok(problem === null, problem);
    const head = tokensCss({ fonts: surface.fonts });
    const own = styleBlocks(read(surface.file)).join("\n").replace(head, "").replace(MARKER_BEGIN, "").replace(MARKER_END, "");
    assert.ok(own.trim() !== "" || surface.mode === "inline", `${surface.file}: no <style> element found to check`);
    assert.ok(!own.includes("${"), `${surface.file}: its stylesheet interpolates a JavaScript value, which cannot be checked; write the CSS as plain text and read values through var().`);
    const breaches = lintAgainstTokens(parseCss(own, surface.file), { file: surface.file, defined });
    assert.deepEqual(breaches, [], `${breaches.length} declaration(s) of ${surface.file} bypass ui/tokens/tokens.css`);
  });
}

// The build of the tokens names what it cannot use, in one sentence each: a token spelt outside the house pattern
// (which a browser accepts and the tests would never see), a descriptor whose JSON is null or an array, and a marker
// surface that has no markers. Each is played on a copy of ui/tokens/ in a scratch folder.
await test("build-tokens: a token --Brand, a null descriptor and a marker surface without markers are each named", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tokens-"));
  try {
    const copy = path.join(tmp, "ui", "tokens");
    fs.cpSync(path.join(REPO_ROOT, "ui", "tokens"), copy, { recursive: true });
    const load = async () => import(new URL(`file://${path.join(copy, "build-tokens.mjs")}?${Math.random()}`).href);
    fs.writeFileSync(path.join(copy, "tokens.css"), read("ui/tokens/tokens.css").replace("  --brand:", "  --Brand: #fe3434;\n  --brand:"));
    const withBrand = await load();
    assert.throws(() => withBrand.readTokens(), /ui\/tokens\/tokens\.css: the token --Brand is not written in lower-case letters, digits and hyphens/);
    fs.copyFileSync(path.join(REPO_ROOT, "ui", "tokens", "tokens.css"), path.join(copy, "tokens.css"));
    for (const [json, said] of [["null", /studio\.json: expected exactly \{.*\}, not null\./], ["[]", /studio\.json: expected exactly \{.*\}, not an array\./]]) {
      fs.writeFileSync(path.join(copy, "surfaces", "studio.json"), json);
      const fresh = await load();
      assert.throws(() => fresh.loadSurfaces(), said);
    }
    fs.writeFileSync(path.join(tmp, "page.html"), "<style>no markers</style>\n");
    const fresh = await load();
    const said = fresh.surfaceProblem({ file: "page.html", mode: "marker", fonts: false });
    assert.match(String(said), /page\.html: expected exactly one "\/\* tokens:begin \*\/" followed by one/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

await test(`surfaces on the shared tokens: ${surfaces.length} of ${SURFACES.length}${requireAll ? " (all required)" : ""}`, () => {
  if (!requireAll) return;
  const missing = SURFACES.filter((name) => !surfaces.some((s) => s.name === name));
  assert.deepEqual(missing, [], `ui/tokens/surfaces/: no descriptor for these surfaces. Add ui/tokens/surfaces/<name>.json with { "file", "mode", "fonts" } for each`);
});

console.log(`\n${surfaces.length} of ${SURFACES.length} surfaces on the shared tokens${requireAll ? "" : " (run with --all to require every one)"}`);
finish();
