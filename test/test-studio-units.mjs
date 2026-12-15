#!/usr/bin/env node
// check: {"kind":"case","requires":"none","axes":{"surface":["studio"],"mechanism":["base-studio-workshop","preview-then-write-edits","declarative-views-sandboxed-extensions"]},"title":{"en":"121 Studio unit tests (`test/test-studio-units.mjs`: the register of the 238 `data-el` identifiers against the source, EN/FR TSV parity, zero external URLs, the modules and components of the page run in Node).","fr":"121 tests unitaires de Studio (`test/test-studio-units.mjs`: le registre des 238 identifiants `data-el` comparé à la source, parité EN/FR des TSV, zéro URL externe, les modules et composants de la page exécutés dans Node)."}}
// The acceptance of the BASE Studio page that runs in Node: its build and its single file, its registers of
// data-el and messages, its style sheet, and the modules of the page called as the page calls them, components drawn
// into the fake document of test/lib/fake-dom.mjs. What only a browser can measure (layout, focus, what a click
// sends) is in the journeys of test/e2e/journeys/.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { byDataEl, findAll, installFakeDom } from "./lib/fake-dom.mjs";
import { stringLiterals } from "./lib/js-strings.mjs";
import { missingGlyphs, woff2CodePoints } from "./lib/woff2-cmap.mjs";
import { FONT_FILE } from "../ui/tokens/build-tokens.mjs";
import { createSuite } from "./lib/harness.mjs";
import { WITNESS_DIGITS } from "../src/core/witness.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUILD_ROOT = path.resolve(__dirname, "..");

// What ui/studio/build.mjs reads, copied into `tmp` at the same paths: the sources of the page, the shared tokens,
// the module inliner, the table of the operations and package.json.
/** @param {string} tmp */
function copyStudioBuildTree(tmp) {
  fs.cpSync(STUDIO_DIR, path.join(tmp, "ui", "studio"), { recursive: true });
  fs.cpSync(path.join(BUILD_ROOT, "ui", "tokens"), path.join(tmp, "ui", "tokens"), { recursive: true });
  for (const rel of ["scripts/inline-modules.mjs", "src/ops/table.mjs", "package.json", "data/messages-en.tsv"]) {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.copyFileSync(path.join(BUILD_ROOT, rel), path.join(tmp, rel));
  }
}
const STUDIO_DIR = path.join(BUILD_ROOT, "ui", "studio");
const SRC_DIR = path.join(STUDIO_DIR, "src");
const DATA_DIR = path.join(BUILD_ROOT, "data");

// The cases this file declares, one `test(` at the start of a line each. A case that never runs fails the suite: its
// summary says how many ran of how many are declared, and test/test-all.mjs holds it to that. The read-only command
// is run by `sh`, which Windows lacks: that case is skipped there with this reason.
const NO_SH = "sh is not a command of Windows";
const suite = createSuite({ summary: "Summary", source: new URL(import.meta.url), declares: /^test\(/gm, allowedSkips: [NO_SH] });
/** @type {Array<[string, unknown, unknown]>} */
const queue = [];

// Cases run one after the other, in the order of this file, once every module is loaded; a case may be async.
/** @param {string} name @param {unknown} second the options of the case, or its function @param {unknown} [third] its function */
function test(name, second, third) {
  queue.push([name, second, third]);
}

/** @param {string} content @returns {Record<string, string>} */
function parseTsv(content) {
  const map = Object.create(null);
  for (const line of content.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const tab = line.indexOf("\t");
    assert.ok(tab > 0, `Invalid TSV line: ${line}`);
    map[line.slice(0, tab)] = line.slice(tab + 1);
  }
  return map;
}

// The tokens of the format, from its table of tokens (format 3.4): `Use when`, `May be replaced`, and the others.
function formatTokens() {
  const format = fs.readFileSync(path.join(BUILD_ROOT, "specs", "format.md"), "utf8");
  const table = format.slice(format.indexOf("| Token | Where |")).split("\n\n")[0];
  return [...table.matchAll(/^\| `([A-Za-z ]+)[:.]` \|/gm)].map((m) => m[1]);
}

// The members of a result of `at`, from the two tables of the program specification that list them.
function atMembers() {
  const tables = spec.split("| Member | Kinds | Value |").slice(1).map((after) => after.split("\n\n")[0]);
  return tables.flatMap((table) => table.split("\n").slice(2).flatMap((row) => [...row.split("|")[1].matchAll(/`([a-z_-]+)`/g)].map((m) => m[1])));
}

/** @param {string} dir @returns {string[]} */
function collectJsFiles(dir) {
  /** @type {string[]} */
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...collectJsFiles(full));
    else if (ent.name.endsWith(".js")) out.push(full);
  }
  return out;
}

const html = fs.readFileSync(path.join(DATA_DIR, "studio.html"), "utf8");
const enRaw = fs.readFileSync(path.join(DATA_DIR, "messages-studio.en.tsv"), "utf8");
const frRaw = fs.readFileSync(path.join(DATA_DIR, "messages-studio.fr.tsv"), "utf8");
const enMap = parseTsv(enRaw);
const frMap = parseTsv(frRaw);
// The style sheet: one file per cascade layer, in the order ui/studio/build.mjs lays them.
const STYLES_DIR = path.join(SRC_DIR, "styles");
const STYLE_FILES = ["shell.css", "controls.css", "components.css", "screens.css", "state.css"];
const css = STYLE_FILES.map((f) => fs.readFileSync(path.join(STYLES_DIR, f), "utf8")).join("\n");
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
const spec = fs.readFileSync(path.join(BUILD_ROOT, "specs", "program.md"), "utf8");
const sources = collectJsFiles(SRC_DIR).map((file) => ({ file, rel: path.relative(SRC_DIR, file), text: fs.readFileSync(file, "utf8") }));

// The modules of the page, loaded with the two tables as build.mjs compiles them in, into a fake document.
/** @type {Record<string, unknown>} */ (globalThis).COMPILED_MESSAGES = { en: enMap, fr: parseTsv(fs.readFileSync(path.join(STUDIO_DIR, "messages-studio.fr.tsv"), "utf8")) };
const doc = installFakeDom();
const src = (rel) => import(pathToFileURL(path.join(SRC_DIR, rel)).href);
const { parseFragment, serializeFragment } = await src("fragment.js");
const { buildHunks, pairMarks } = await src("diff.js");
const { markdownBlocks, inlineTokens } = await src("markdown.js");
const messages = await src("messages.js");
const { setCurrentLang, localDate, t } = messages;
const { el } = await src("dom.js");
const { icon } = await src("components/icons.js");
const { app, adoptBaselineDigest, isFolderChanged, startBaseline } = await src("state.js");
const render = await src("render.js");
const navigation = await src("navigation.js");
const changeLines = await src("change-lines.js");
const feedback = await src("feedback.js");
const envelope = await src("envelope.js");
const failures = await src("failures.js");
const docs = await src("docs.js");
const banners = await src("banners.js");
const write = await src("write.js");
const changeDisk = await src("screens/change-disk.js");
const changeAgreements = await src("screens/change-agreements.js");
const actions = await src("actions.js");
const recorded = await src("recorded.js");
const extensions = await src("extensions.js");
const confirmSheet = await src("components/confirm-sheet.js");
const documentDiff = await src("components/document-diff.js");
const refusal = await src("components/refusal.js");
const palette = await src("components/palette.js");
const tabs = await src("components/tabs.js");
const viewTable = await src("components/view-table.js");
const docReader = await src("components/doc-reader.js");
const helpTip = await src("components/help-tip.js");
const pills = await src("components/pills.js");
const folderFilter = await src("screens/folder-filter.js");
const folderLook = await src("screens/folder-look.js");
const folder = await src("screens/folder.js");
const folderModel = await src("screens/folder-model.js");
const change = await src("screens/change.js");
const tryScreen = await src("screens/try.js");
const tryModel = await src("screens/try-model.js");
const tryAnswer = await src("screens/try-answer.js");
const tryTests = await src("screens/try-tests.js");
const runs = await src("screens/runs.js");
const { sha256HexSync } = await src("sha256.js");
const titles = await src("titles.js");
const thingFacts = await src("thing-facts.js");
const shell = await src("shell.js");
const docsScreen = await src("screens/docs.js");
const thing = await src("screens/thing.js");
const folderWays = await src("screens/folder-ways.js");
const findAllModule = await src("find-all.js");
const rpc = await src("rpc.js");
const exportModule = await import(pathToFileURL(path.join(BUILD_ROOT, "src", "server", "export.mjs")).href);
const terms = await import(pathToFileURL(path.join(BUILD_ROOT, "test", "lib", "terms.mjs")).href);

// The text a node shows, its children included.
const textOf = (node) => (node ? node.textContent : "");
const all = (root, pred) => findAll(root, (n) => n.tagName !== "#text" && pred(n));
const withClass = (root, cls) => all(root, (n) => n.classList.contains(cls));
const tagged = (root, tag) => all(root, (n) => String(n.tagName).toLowerCase() === tag);
// A host placed in the document, for a region that must be connected to be drawn.
function placedHost() {
  const host = el("div", {});
  doc.body.appendChild(host);
  return host;
}

// Answers to POST /mcp in place of a server: `answer(tool, args)` returns the structured content of the program.
// With `drafts`, it also answers GET /draft as a server with --write does (program 4.5, request table:
// `{"drafts":[...]}`). Returns the calls the page made, as [tool, args], and a function that removes the stub.
/** @param {(tool: string, args: any) => any} answer @param {{ drafts?: object[] }} [options] */
function stubServer(answer, { drafts } = {}) {
  /** @type {Array<[string, any]>} */
  const calls = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (drafts && url === "/draft" && init && init.method === "GET") return { ok: true, status: 200, json: async () => ({ drafts }) };
    assert.equal(url, "/mcp", "the page asked " + url + ", which this stub does not answer");
    const body = JSON.parse(init.body);
    const { name, arguments: args } = body.params;
    calls.push([name, args]);
    const content = answer(name, args);
    return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: body.id, result: { structuredContent: content } }) };
  };
  return { calls, restore: () => { globalThis.fetch = before; } };
}

const W3 = "v3:" + "d".repeat(WITNESS_DIGITS);
const DIGEST = "v2:" + "a".repeat(64) + "." + "b".repeat(64) + "." + "c".repeat(64);
const envelopeOf = (result, extra) => Object.assign({ exit: 0, refusal: null, digest: DIGEST, result, columns: {} }, extra || {});

// ---------------------------------------------------------------------------------------------------------------
// The build of the page

// The page in data/ is the build of the sources: a stale page fails here, named with the command that rebuilds
// it, and this test writes nothing. A .js file of src/ that main.js does not import stops the build, so it fails
// here too.
test("ui/studio/build.mjs --check: data/studio.html and the two message tables are the build of ui/studio/", () => {
  const r = spawnSync(process.execPath, [path.join(STUDIO_DIR, "build.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, (r.stderr || r.stdout).trim());
});

// The build inlines each module in its own closure (scripts/inline-modules.mjs), so two modules may declare the
// same private name. A form the inliner does not rewrite, a module of Node, an exported let and a source that no
// module imports stop the build, name the file and write nothing; --check names a page edited by hand.
test("ui/studio/build.mjs: private names may repeat across modules; unsupported forms, unreached files and a stale page are named", () => {
  const cases = [
    ["screens/runs.js", "function exampleSentences() { return []; }", null],
    ["screens/runs.js", 'import dom from "../dom.js";', /ui\/studio\/src\/screens\/runs\.js: an import or export form that scripts\/inline-modules\.mjs does not rewrite/],
    ["screens/runs.js", "export let counter = 0;", /ui\/studio\/src\/screens\/runs\.js: `export let counter`: an exported let is copied once/],
    ["screens/runs.js", 'import { readFileSync } from "node:fs";', /ui\/studio\/src\/screens\/runs\.js: imports node:fs, and this build makes a page/],
    ["orphan.js", "export const orphan = 1;", /ui\/studio\/src\/orphan\.js: not imported by ui\/studio\/src\/main\.js/],
  ];
  for (const [rel, line, expected] of cases) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "studio-build-"));
    try {
      copyStudioBuildTree(tmp);
      const file = path.join(tmp, "ui", "studio", "src", rel);
      fs.writeFileSync(file, (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "") + "\n" + line + "\n");
      const build = (...args) => spawnSync(process.execPath, [path.join(tmp, "ui", "studio", "build.mjs"), ...args], { encoding: "utf8" });
      const r = build();
      if (expected === null) {
        assert.equal(r.status, 0, `${rel} + ${JSON.stringify(line)}: ${r.stderr}`);
        new Function(fs.readFileSync(path.join(tmp, "data", "studio.html"), "utf8").match(/<script>([\s\S]*?)<\/script>/)[1]);
        assert.equal(build("--check").status, 0);
        fs.writeFileSync(path.join(tmp, "data", "studio.html"), "edited by hand\n");
        const check = build("--check");
        assert.equal(check.status, 1);
        assert.match(check.stderr, /DIFFERS data\/studio\.html is not the build of ui\/studio\//);
        assert.match(check.stderr, /Run npm run build/);
      } else {
        assert.equal(r.status, 1, `${rel} + ${JSON.stringify(line)}`);
        assert.match(r.stderr, expected, `${rel} + ${JSON.stringify(line)}`);
        assert.ok(!fs.existsSync(path.join(tmp, "data", "studio.html")), `a refused build writes no page: ${JSON.stringify(line)}`);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});

test("studio.html has one <style>, one empty #recorded data script, and one parseable <script>", () => {
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)];
  assert.equal(styles.length, 1, "Expected exactly 1 <style> element");
  const recordedBlocks = [...html.matchAll(/<script id="recorded" type="application\/json">([\s\S]*?)<\/script>/g)];
  assert.equal(recordedBlocks.length, 1, "Expected exactly 1 #recorded JSON script");
  assert.equal(recordedBlocks[0][1].trim(), "", "#recorded must be empty in shipped studio.html");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, "Expected exactly 1 executable <script> element");
  new Function(scripts[0][1]);
});

test("studio.html contains zero external URLs or external resource references", () => {
  // The SVG namespace is a name that the icons give to createElementNS; nothing is fetched from it.
  const addresses = html.split("http://www.w3.org/2000/svg").join("");
  assert.equal(/https?:\/\//i.test(addresses), false, "Found http:// or https:// in studio.html");
  assert.equal(/<link\b/i.test(html), false, "Found <link> tag in studio.html");
  assert.equal(/<script\b[^>]*\bsrc=/i.test(html), false, "Found external script src in studio.html");
  assert.equal(/url\(\s*['"]?https?:/i.test(html), false, "Found external CSS url()");
});

// ---------------------------------------------------------------------------------------------------------------
// The registers: data-el and messages

// Every id of the register is given by the source, and every id the source gives is in the register. An id is given
// as a literal `"data-el": "x"`, as a member `dataEl: "x"`, or as a literal argument to a helper whose parameter is
// named `dataEl`; an id built from a literal prefix (`"data-el": "thing-tab-" + key`) is completed by a literal of the
// same file, and its prefix must start an id of the register. What a prefix completes at run time is held in the
// browser by the data-el collector of the E2E suite.
test("ui/studio/test/elements.tsv holds each data-el once, and matches the data-el the source gives", () => {
  const registered = new Set();
  for (const line of fs.readFileSync(path.join(STUDIO_DIR, "test", "elements.tsv"), "utf8").split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const id = line.split("\t")[0].trim();
    assert.ok(!registered.has(id), `Duplicate ID in elements.tsv: ${id}`);
    registered.add(id);
  }
  const found = new Set();
  const prefixed = [];
  const literals = new Map();
  const splitArgs = (text) => {
    const out = [];
    let depth = 0;
    let cur = "";
    let quote = null;
    for (const ch of text) {
      if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'" || ch === "`") { quote = ch; cur += ch; continue; }
      if ("([{".includes(ch)) depth++;
      if (")]}".includes(ch)) { if (depth === 0) break; depth--; }
      if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  for (const { rel, text } of sources) {
    literals.set(rel, new Set([...text.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1])));
    for (const m of text.matchAll(/["']data-el["']\s*:\s*["']([a-z0-9-]+)["'](?!\s*\+)/g)) found.add(m[1]);
    for (const m of text.matchAll(/\bdataEl\s*:\s*["']([a-z0-9-]+)["']/g)) found.add(m[1]);
    for (const m of text.matchAll(/["']data-el["']\s*:\s*["']([a-z0-9-]+-)["']\s*\+/g)) prefixed.push({ rel, prefix: m[1] });
    for (const fn of text.matchAll(/function\s+(\w+)\s*\(([^)]*)\)/g)) {
      const at = fn[2].split(",").map((p) => p.trim()).indexOf("dataEl");
      if (at < 0) continue;
      for (const call of text.matchAll(new RegExp("\\b" + fn[1] + "\\(", "g"))) {
        const arg = splitArgs(text.slice(call.index + call[0].length))[at];
        const lit = /^["']([a-z0-9-]+)["']$/.exec(arg || "");
        if (lit) found.add(lit[1]);
      }
    }
  }
  const byPrefix = (id) => prefixed.some(({ rel, prefix }) => id.startsWith(prefix) && literals.get(rel).has(id.slice(prefix.length)));
  const missingInCode = [...registered].filter((id) => !found.has(id) && !byPrefix(id));
  const unlistedInTsv = [...found].filter((id) => !registered.has(id));
  const strayPrefixes = prefixed.filter(({ prefix }) => ![...registered].some((id) => id.startsWith(prefix))).map(({ rel, prefix }) => `${rel}: ${prefix}`);
  assert.ok(found.size > 100, `the scan found ${found.size} data-el in ui/studio/src, fewer than the page draws`);
  assert.deepEqual(missingInCode, [], `IDs in elements.tsv missing from source: ${missingInCode.join(", ")}`);
  assert.deepEqual(unlistedInTsv, [], `IDs in source unlisted in elements.tsv: ${unlistedInTsv.join(", ")}`);
  assert.deepEqual(strayPrefixes, [], `data-el prefixes that start no id of the register: ${strayPrefixes.join(", ")}`);
});

test("EN and FR TSV files have exact 1-to-1 key parity and every t() key resolves", () => {
  assert.deepEqual(Object.keys(enMap).sort(), Object.keys(frMap).sort(), "EN and FR TSV key sets differ");
  assert.ok(enRaw.endsWith("\n") && frRaw.endsWith("\n"), "TSV files must end with LF");
  const missingKeys = [];
  for (const { file, text } of sources) {
    for (const m of text.matchAll(/\bt\(\s*["'](S\.[A-Za-z0-9_.-]+)["']/g)) {
      // A key that ends with "." or "_" is a prefix completed at run time: the next tests check its family.
      if (/[._]$/.test(m[1])) continue;
      if (!Object.prototype.hasOwnProperty.call(enMap, m[1])) missingKeys.push(`${path.basename(file)}:${m[1]}`);
    }
  }
  assert.deepEqual(missingKeys, [], `Missing TSV keys referenced in JS: ${missingKeys.join(", ")}`);
});

// The French table says which English table it translates: a stale translation fails loudly here.
test("messages-studio.fr.tsv starts with the source digest of the English table it translates", () => {
  const digest = crypto.createHash("sha256").update(fs.readFileSync(path.join(STUDIO_DIR, "messages-studio.en.tsv"))).digest("hex");
  const first = fs.readFileSync(path.join(STUDIO_DIR, "messages-studio.fr.tsv"), "utf8").split("\n")[0];
  assert.equal(first, "# source sha256:" + digest, "Translate the new English lines, then write the digest of messages-studio.en.tsv on the first line of the French table");
});

// Every key built from a prefix resolves for the values the page gives it (kinds of remarks, edits, writes, refusals).
test("keys built from a prefix exist for each value the page knows", () => {
  const families = {
    // A remark whose kind holds a space (`page behind`) has its key with `-` in its place.
    "S.remark.": ["dead-ignore", "delivered-from-beside", "equal-text", "one-part-scope", "one-user-part", "page-behind", "page-behind.published", "read-not-delivered", "same-name", "same-rule-below", "uncited"],
    "S.confirm.what.": ["new", "changed", "removed"],
    "S.why.answer.": ["delivered", "replaced", "no_scope_line_holds", "not_on_the_way"],
    "S.try.run.executed_": ["yes", "no", "interrupted"],
    "S.refusal.R05.changed_since_shown.": ["agreed_state", "proposal", "both"],
    "S.start.job.": ["AGENTS.md", "CLAUDE.md"],
    // Each notice of the format (the N codes of data/messages-en.tsv) has its sentence in the Studio.
    "S.finding.": fs.readFileSync(path.join(DATA_DIR, "messages-en.tsv"), "utf8").split("\n").map((l) => l.split("\t")[0]).filter((c) => /^N\d+$/.test(c)),
    // The words of a result of `test`, each name of the program in the interface language.
    "S.try.test.verdict.": ["passed", "failed", "not_executed", "holds", "lacks", "skipped", "error", "applied", "not_reported", "fits", "new", "changed", "removed"],
    "S.try.test.reason.": ["connector", "effect", "no_interpreter"],
    "S.try.test.list.": ["tools", "finding", "played", "events", "rules", "applied_not_delivered", "not_opened", "opened_not_in_need", "tools_called", "wrote", "disk_diff", "verifier_results", "scenario_checks"],
    "S.try.test.col.": ["example", "verdict", "output", "expected", "returned", "opened", "kind", "subject", "detail", "rule", "description", "reported", "address", "tool", "fits", "values", "path", "what", "verifier_id", "key"],
    "S.try.test.member.": ["request", "trials", "pass_at_1_bps", "pass_all_k_bps", "pass_any_k_bps", "need_recall_bps", "need_precision_bps", "way_of_working", "played_by", "hint"],
    "S.edge.": ["follows", "hands-to", "cites", "mentions", "applies-to", "replaces", "adopts", "mounts", "records", "tests", "runs"],
    // Each token of the format has its words beside the token quoted in Details; `Pin` is a field line of the facts
    // that the table of tokens does not hold.
    "S.field.": formatTokens().concat(["Pin"]).map((token) => token.toLowerCase().replace(/ /g, "_")),
    // Each member of a result of `at` that Details lists has its name in the interface language.
    "S.member.": atMembers().filter((m) => !["texts", "header", "rows", "walk"].includes(m)).concat(["name"]),
    "S.input_type.": ["whole_number", "number", "yes_or_no", "date", "text", "one_of"],
    "S.value.": ["yes", "no"],
    "S.ai.preset.": ["rule", "table", "way", "fix"],
    "S.ai.preset_goal.": ["rule", "table", "way", "fix"],
  };
  assert.ok(families["S.field."].length >= 20, "specs/format.md gave no table of tokens: its head is `| Token | Where |`");
  assert.ok(families["S.member."].length >= 30, "specs/program.md gave no table of members: its head is `| Member | Kinds | Value |`");
  assert.ok(families["S.finding."].length >= 6, "data/messages-en.tsv gave no notice code N4xx");
  const absent = [];
  for (const [prefix, values] of Object.entries(families)) {
    for (const v of values) if (!Object.prototype.hasOwnProperty.call(enMap, prefix + v)) absent.push(prefix + v);
  }
  const ops = new Set();
  for (const { text } of sources) for (const m of text.matchAll(/\bop:\s*"([a-z_]+)"/g)) ops.add(m[1]);
  for (const op of ops) if (!Object.prototype.hasOwnProperty.call(enMap, "S.change.op." + op)) absent.push("S.change.op." + op);
  assert.deepEqual(absent, [], `Missing keys: ${absent.join(", ")}`);
});

// A word a person reads on the page comes from the two tables, so that no word stays in English in another
// language. Two readings of the source hold it. The first takes every literal that stands where a text of the page
// stands: a child of `el(...)`, a text attribute, a text property. The second takes, in the screens and the
// components, every literal that reads as words wherever it stands, which catches a sentence kept in a constant.
// What may stay is named below, each with its reason; a child of a `code`, `pre` or `kbd` element is quoted source.
const TEXT_ATTRIBUTES = new Set(["title", "aria-label", "aria-description", "aria-roledescription", "aria-valuetext", "placeholder", "alt", "label"]);
const TEXT_PROPERTIES = new Set(["textContent", "innerText", "title", "placeholder", "ariaLabel", "alt"]);
const CODE_ELEMENTS = new Set(["code", "pre", "kbd"]);
const NOT_SHOWN_CALLS = new Set(["Error", "querySelector", "querySelectorAll", "closest", "matches"]);
const WRITTEN_AS_IS = {
  // The name of the association, the same in every language.
  "components/icons.js": ["AI SWISS"],
  // The suffix the program writes after a commit whose folder held changes, quoted as written; and the part of the
  // command that writes a run (the script of the repository outside the program), shown in the type of code.
  "screens/runs.js": ["+dirty", "node scripts/bench.mjs --out"],
  // A part of a command the page builds, shown in the type of code and copied as it is.
  "screens/page0.js": [" | base keep '", " | base change --edits -"],
  // Words of the format and of the program that the page compares, sends or cuts, and never shows as they are.
  "screens/folder-filter.js": ["way of working"],
  "screens/folder-model.js": ["page behind", "harness setting", "not agreed"],
  "screens/thing.js": ["way of working"],
  "screens/thing-edit.js": ["way of working", "Due", "Meta"],
  "screens/thing-tabs.js": ["replaced by "],
  "screens/try-tests.js": ["no interpreter"],
  // Class names.
  "screens/folder-attention.js": ["btn btn-primary"],
};

const QUOTED_SOURCE = "quoted source";

// Where a literal stands when it stands where the page shows a text, QUOTED_SOURCE inside an element of code, else
// null.
function textPlace(literal) {
  if (literal.compared || literal.isKey) return null;
  if (literal.assignedTo && TEXT_PROPERTIES.has(literal.assignedTo)) return `assigned to .${literal.assignedTo}`;
  for (let i = literal.where.length - 1; i >= 0; i--) {
    const w = literal.where[i];
    if (w.kind === "group" || w.kind === "template" || (w.kind === "array" && !w.receiver)) continue;
    if (w.kind === "call" && w.callee === "el" && w.arg >= 2) return CODE_ELEMENTS.has(w.first) ? QUOTED_SOURCE : `a child of el("${w.first}")`;
    if (w.kind === "call" && w.callee === "createTextNode") return "a text node";
    if (w.kind === "object" && w.key && TEXT_ATTRIBUTES.has(w.key)) return `the value of ${w.key}`;
    return null;
  }
  return null;
}

function readsAsWords(literal) {
  if (literal.compared || literal.isKey) return false;
  const inner = literal.where[literal.where.length - 1];
  if (inner && inner.kind === "object" && (inner.key === "class" || inner.key === "data-el")) return false;
  if (inner && inner.kind === "call" && NOT_SHOWN_CALLS.has(inner.callee)) return false;
  return /(^|[^\p{L}])\p{Lu}\p{Ll}/u.test(literal.value) || /\p{L}{2,} \p{L}{2,}/u.test(literal.value);
}

// The literals of a module that the two readings take, as {value, said}; `allowed` are the values left out.
function untranslatedLiterals(rel, text, allowed = []) {
  const everywhere = /^(screens|components)\//.test(rel);
  const found = [];
  for (const literal of stringLiterals(text, `ui/studio/src/${rel}`)) {
    if (/^S\.[A-Za-z0-9_.-]+$/.test(literal.value) || allowed.includes(literal.value)) continue;
    const place = /\p{L}/u.test(literal.value) ? textPlace(literal) : null;
    if (place === QUOTED_SOURCE) continue;
    if (place) found.push({ value: literal.value, said: `${rel}:${literal.line} ${JSON.stringify(literal.value)} is ${place}` });
    else if (everywhere && readsAsWords(literal)) found.push({ value: literal.value, said: `${rel}:${literal.line} ${JSON.stringify(literal.value)} reads as words` });
  }
  return found;
}

// The page finds the sentence of a refusal by its code and cause (components/refusal.js), so a key whose cause is not
// in force is never reached, and the refusal it was written for falls back to the sentence of its code.
test("every key S.refusal.<code>.<cause> names a cause in force of data/refusals.tsv (a variant adds segments after it)", () => {
  const [head, ...rows] = fs.readFileSync(path.join(BUILD_ROOT, "data", "refusals.tsv"), "utf8").split("\n").filter((l) => l !== "" && !l.startsWith("#"));
  const columns = head.split("\t");
  const at = (cells, name) => cells[columns.indexOf(name)];
  const inForce = new Set(rows.map((l) => l.split("\t")).filter((c) => /^R\d\d$/.test(at(c, "code")) && !at(c, "withdrawn-in")).map((c) => `${at(c, "code")}.${at(c, "cause").replace(/[^A-Za-z0-9]+/g, "_")}`));
  const stale = Object.keys(enMap).filter((k) => /^S\.refusal\.R\d\d\./.test(k)).filter((k) => !inForce.has(k.split(".").slice(2, 4).join(".")));
  assert.deepEqual(stale, [], "ui/studio/messages-studio.en.tsv: rename each key to the cause the program gives (data/refusals.tsv), in both tables and in ui/studio/src, then npm run build");
});

test("no text of the page is written in a module: every word a person reads comes from the message tables", () => {
  const modules = sources.map(({ rel, text }) => ({ rel: rel.split(path.sep).join("/"), text }));
  const found = modules.flatMap(({ rel, text }) => untranslatedLiterals(rel, text, WRITTEN_AS_IS[rel])).map((f) => f.said);
  assert.deepEqual(found, [], `${found.length} text(s) of ui/studio/src/ do not come from ui/studio/messages-studio.*.tsv. Give each a key in the two tables and read it with t(), or, for a word shown as written in every language, name it in WRITTEN_AS_IS of test/test-studio-units.mjs with its reason; then run node test/test-studio-units.mjs:\n${found.join("\n")}`);
  // The reading bites: a sentence as a child, as an attribute, as a property and in a constant of a screen.
  const planted = [
    ['el("p", {}, "Use when")', "a child"],
    ['el("button", { "aria-label": "Close the panel" })', "the value of aria-label"],
    ['node.textContent = cond ? "Tool: " + name : t("S.kind.tool");', "assigned to .textContent"],
    ['const TEXT = { fr: { fix: "Un cas réel a donné une mauvaise réponse." } };', "reads as words"],
  ];
  for (const [code, how] of planted) {
    const got = untranslatedLiterals("screens/planted.js", code);
    assert.ok(got.length === 1 && got[0].said.includes(how), `the reading of literals misses ${code}: ${JSON.stringify(got)}`);
  }
  for (const code of ['el("code", {}, "base check")', 'el("p", { class: "muted note" }, t("S.thing.none"))', 'if (kind === "way of working") el("p", {}, kindLabel(kind));', '["light", "dark"].map((x) => el("li", {}, t("S.chrome.theme." + x)))']) {
    assert.deepEqual(untranslatedLiterals("screens/planted.js", code), [], `the reading of literals refuses ${code}`);
  }
  // Each name of WRITTEN_AS_IS is one the readings would take: an exception that excuses nothing is removed.
  for (const [rel, values] of Object.entries(WRITTEN_AS_IS)) {
    const taken = new Set(untranslatedLiterals(rel, (modules.find((m) => m.rel === rel) || { text: "" }).text).map((f) => f.value));
    for (const v of values) assert.ok(taken.has(v), `WRITTEN_AS_IS names ${JSON.stringify(v)} in ${rel}, where nothing needs it: remove the exception`);
  }
});

test("messages-studio.fr.tsv obeys French typography (no em/en dash, no NBSP before punctuation)", () => {
  assert.equal(frRaw.includes("—"), false, "French TSV contains em dash");
  assert.equal(frRaw.includes("–"), false, "French TSV contains en dash");
  assert.equal(/[  ][?!:;]/.test(frRaw), false, "French TSV contains NBSP before punctuation");
  assert.equal(/ [?!:;]/.test(frRaw.replace(/^#.*$/gm, "")), false, "French TSV contains space before : ? ! ;");
  // Guillemets are written as S.chrome.quoted writes them, with no space inside.
  const spaced = frRaw.split("\n").filter((l) => /« | »/.test(l)).map((l) => l.split("\t")[0]);
  assert.deepEqual(spaced, [], `French TSV writes a space inside guillemets: ${spaced.join(", ")}`);
});

test("zero forbidden words in EN and FR Studio messages", () => {
  const forbidden = [
    /(?<!\p{L})Welcome(?!\p{L})/iu, /(?<!\p{L})Pulse(?!\p{L})/iu, /(?<!\p{L})X-Ray(?!\p{L})/iu, /(?<!\p{L})Lab(?!\p{L})/u,
    /(?<!\p{L})Gate(?!\p{L})/u, /(?<!\p{L})bench(?!\p{L})/iu, /(?<!\p{L})instrument(?!\p{L})/iu, /(?<!\p{L})epistemic(?!\p{L})/iu,
    /(?<!\p{L})nature(?!\p{L})/iu, /(?<!\p{L})Fact(?!\p{L})/u, /(?<!\p{L})Area(?!\p{L})/u, /(?<!\p{L})task(?!\p{L})/iu,
    /(?<!\p{L})item(?!\p{L})/iu, /(?<!\p{L})structural(?!\p{L})/iu, /(?<!\p{L})issue(?!\p{L})/iu, /(?<!\p{L})engine(?!\p{L})/iu,
    /(?<!\p{L})LLM(?!\p{L})/u, /(?<!\p{L})AI instruction(?!\p{L})/iu, /(?<!\p{L})computed table(?!\p{L})/iu,
    /(?<!\p{L})unsaved(?!\p{L})/iu, /(?<!\p{L})refresh(?!\p{L})/iu, /(?<!\p{L})match(?:es|ed|ing)?(?!\p{L})/iu,
    /(?<!\p{L})best(?!\p{L})/iu, /(?<!\p{L})score(?!\p{L})/iu, /(?<!\p{L})pass(?!\p{L})/iu, /(?<!\p{L})recall(?!\p{L})/iu,
    /(?<!\p{L})precision(?!\p{L})/iu, /valid 4/i, /offered \/ not offered/i,
  ];
  for (const [lang, map] of [["en", enMap], ["fr", frMap]]) {
    for (const [k, v] of Object.entries(map)) {
      for (const re of forbidden) assert.equal(re.test(v), false, `Forbidden word ${re} found in ${lang} key ${k}: "${v}"`);
    }
  }
});

// The labels the program spec names are in the English table word for word; the effect banner says the declared
// effect and claims nothing of the world; every key the spec cites exists; and the spec cites the words of the page
// as the page writes them.
test("the labels, the effect banner and the keys the spec cites are those of the English table", () => {
  const values = Object.values(enMap);
  for (const label of [
    "Runs", "Record", "The program's raw answer", "To repair · {n}", "Delivered to", "Keep...", "Add as example...", "Correct...",
    "Review and accept this version...", "Add feedback...", "Discard all", "Nothing to repair", "Open work", "Your documents are not changed.",
    "You confirm: {object}", "Copy command",
  ]) {
    assert.ok(values.includes(label), `Required label missing: "${label}"`);
  }
  // The tick box confirms one call; it never says "Allow", which only the person who starts Studio can do.
  assert.equal(enMap["S.try.effect_banner"], 'I confirm this call, whose declared effect is "{effect}".', "Effect banner differs from the spec");
  for (const words of [/acts for real/i, /agit réellement/i]) {
    assert.ok(![enMap["S.try.effect_banner"], frMap["S.try.effect_banner"]].some((v) => words.test(v)), "The effect banner claims that the call acts");
  }
  const cited = [...new Set([...spec.matchAll(/`(S\.[A-Za-z0-9_.-]+)`/g)].map((m) => m[1]))];
  assert.ok(cited.length >= 20, `specs/program.md cites ${cited.length} keys of the register, fewer than expected`);
  const unknown = cited.filter((k) => !Object.prototype.hasOwnProperty.call(enMap, k));
  assert.deepEqual(unknown, [], `specs/program.md cites keys the register lacks: ${unknown.join(", ")}`);
  assert.ok(spec.includes("`" + enMap["S.try.effect_banner"] + "`"), "specs/program.md does not cite the effect banner of Try as the page writes it");
  assert.equal(spec.includes("It runs for real."), false, "specs/program.md still cites a banner the page no longer has");
  for (const k of ["S.runs.state.this", "S.runs.state.earlier", "S.runs.trend_title", "S.runs.no_case"]) {
    assert.ok(spec.includes("`" + enMap[k] + "` (`" + k + "`)"), `specs/program.md does not cite ${k} as the page writes it: ${enMap[k]}`);
  }
  assert.ok(Object.prototype.hasOwnProperty.call(enMap, "S.start.readonly_preview_hint"), "no sentence for a Page 0 command that previews only");
  for (const k of ["S.diff.pages_only", "S.remark.page-behind.published", "S.member.names"]) assert.ok(k in enMap && k in frMap, `${k} is not in both tables`);
  // Every key of the columns of Runs is read by some module of the page.
  const allText = sources.map((s) => s.text).join("\n");
  const unread = Object.keys(enMap).filter((k) => k.startsWith("S.runs.col.") && !allText.includes('"' + k + '"'));
  assert.deepEqual(unread, [], `keys of the columns of runs that no code reads: ${unread.join(", ")}`);
});

// The page asks its own questions in its own dialogs, in its theme and its language.
test("no module of the page calls window.confirm, window.alert or window.prompt", () => {
  for (const { rel, text } of sources) assert.ok(!/window\.(confirm|alert|prompt)\s*\(/.test(text), `${rel}: a question of the page is a dialog of the page`);
});

// ---------------------------------------------------------------------------------------------------------------
// The style sheet

test("the style sheet is the files of styles/, one cascade layer each, each class styled from its own layer on, and has zero !important", () => {
  assert.deepEqual(fs.readdirSync(STYLES_DIR).sort(), STYLE_FILES.slice().sort(), "ui/studio/src/styles/ holds the layers of the page and nothing else");
  assert.equal(/!important/i.test(css), false, "ui/studio/src/styles/: zero !important, the layers order the rules");
  const order = /<style>\s*@layer ([^;]+);/.exec(html);
  assert.ok(order, "data/studio.html: the style sheet does not open with the order of its layers");
  assert.equal(order[1], "base, " + STYLE_FILES.map((f) => f.replace(".css", "")).join(", "), "the order of the layers in data/studio.html");

  // A class belongs to the layer of the file that styles it alone (`.card`, `.card:hover`). A rule of an earlier
  // layer on that class loses to it on every property both set, whatever its selector: such a rule looks like an
  // override and is none. So no file styles a class that a later file owns, and no class has two owners.
  const selectorsOf = (file) => [...fs.readFileSync(path.join(STYLES_DIR, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g)]
    .filter((m) => !m[1].trim().startsWith("@"))
    .flatMap((m) => m[1].split(",").map((sel) => sel.trim().replace(/\s+/g, " ")));
  const subjectClasses = (sel) => [...sel.replace(/::?[\w-]+\([^)]*\)/g, "").split(/ ?[>+~] ?| /).pop().matchAll(/\.([A-Za-z][\w-]*)/g)].map((m) => m[1]);
  const perFile = STYLE_FILES.map(selectorsOf);
  const owner = new Map();
  const faults = [];
  perFile.forEach((selectors, i) => {
    for (const sel of selectors) {
      const alone = /^\.([A-Za-z][\w-]*)(::?[\w-]+)*$/.exec(sel);
      if (!alone) continue;
      if (owner.has(alone[1]) && owner.get(alone[1]) !== i) faults.push(`.${alone[1]} is styled alone in ${STYLE_FILES[owner.get(alone[1])]} and in ${STYLE_FILES[i]}: keep its rules in one layer`);
      else owner.set(alone[1], i);
    }
  });
  perFile.forEach((selectors, i) => {
    for (const sel of selectors) {
      for (const c of subjectClasses(sel)) {
        if (owner.has(c) && owner.get(c) > i) faults.push(`${STYLE_FILES[i]}: "${sel}" styles .${c}, which ${STYLE_FILES[owner.get(c)]} owns in a later layer, so that file wins on every property both set; move the rule to ${STYLE_FILES[owner.get(c)]}`);
      }
    }
  });
  assert.ok(owner.size > 200, `the scan read ${owner.size} classes styled alone in ui/studio/src/styles/, fewer than it holds`);
  assert.deepEqual(faults, [], `ui/studio/src/styles/: ${faults.join("; ")}`);
});

// Every rule aims at something the page draws: a class that a source file names (as a whole word, or after a prefix
// the code completes, "pill-" + family). A data-el is the hook of the tests and never the hook of a rule.
test("every selector of the style sheet names a class the source names, and none names a data-el", () => {
  const jsText = sources.map((s) => s.text).join("\n");
  const jsWords = new Set(jsText.match(/[A-Za-z][\w-]*/g));
  const prefixes = [...new Set([...jsText.matchAll(/"(?:[^"\n]* )?([a-z][\w-]*-)"\s*\+/g)].map((m) => m[1]))];
  const cssClasses = new Set();
  for (const m of cssNoComments.matchAll(/([^{}]+)\{/g)) {
    if (m[1].trim().startsWith("@")) continue;
    for (const c of m[1].matchAll(/\.([A-Za-z][\w-]*)/g)) cssClasses.add(c[1]);
  }
  const deadClasses = [...cssClasses].filter((c) => !jsWords.has(c) && !prefixes.some((p) => c.startsWith(p)));
  assert.ok(cssClasses.size > 200, `the scan read ${cssClasses.size} classes in ui/studio/src/styles/, fewer than it holds`);
  assert.deepEqual(deadClasses, [], `ui/studio/src/styles/ aims at classes no source file names: ${deadClasses.join(", ")}`);
  assert.equal(/\[data-el/.test(cssNoComments), false, "ui/studio/src/styles/: a rule selects a data-el; give the element a class");
});

// The height of a control is a token (--control-sm, --control-md, --control-lg, --hit-min), which the tokens enlarge
// for a finger and for a narrow window. A height written in pixels would not follow them.
test("no rule of the style sheet writes a height, a colour or a text size of its own", () => {
  const found = [];
  for (const m of cssNoComments.matchAll(/(?:^|[;{])\s*((?:min-|max-)?height|font-size|font)\s*:\s*([^;}]+)/g)) {
    // 1px is the box of text that is read and not drawn.
    if (/\d(px|pt)\b/.test(m[2]) && m[2].trim() !== "1px") found.push(m[1] + ": " + m[2].trim());
  }
  for (const m of cssNoComments.matchAll(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g)) found.push(m[0]);
  assert.deepEqual(found, [], "ui/studio/src/styles/: values that belong in ui/tokens/tokens.css");
});

// Red says one thing, an error or a refusal (program 5.10, law 6): no button is drawn in it, the answer of a question
// that loses something included.
test("no rule of the style sheet draws a button in a colour of danger (law 6)", () => {
  const red = cssNoComments.split("}").map((block) => {
    const parts = block.split("{");
    return { body: parts.pop() || "", selector: (parts.pop() || "").trim() };
  }).filter((r) => /var\(--danger/.test(r.body) && /(^|[\s,>+~])button\b|\.btn\b|\.btn-/.test(r.selector)).map((r) => r.selector);
  assert.deepEqual(red, [], "ui/studio/src/styles/: buttons drawn in --danger");
});

// Motion: a rule that moves something takes its duration from --dur-fast or --dur-base, which the tokens set to zero
// under prefers-reduced-motion: reduce (WCAG 2.2, 2.3.3 Animation from Interactions); test/test-tokens.mjs proves
// the zero.
test("every transition and animation of the style sheet takes its duration from a token", () => {
  const moving = [...cssNoComments.matchAll(/(?:^|[;{])\s*(transition|animation)(?:-duration)?\s*:\s*([^;}]+)/g)].map((m) => m[2].trim());
  assert.ok(moving.length > 0, "ui/studio/src/styles/ has no transition left: drop this test");
  const raw = moving.filter((value) => value.split(",").some((part) => !/var\(--dur-(fast|base)\)/.test(part)));
  assert.deepEqual(raw, [], "transitions whose duration is not --dur-fast or --dur-base");
});

// The text font draws every character the page writes. A character it lacks would come out in another face, or as
// an empty box: the page draws arrows, triangles and marks as icons (components/icons.js).
test("the embedded font has a glyph for every character of the two message tables", () => {
  const points = woff2CodePoints(fs.readFileSync(path.join(BUILD_ROOT, FONT_FILE)), FONT_FILE);
  for (const [name, raw] of [["messages-studio.en.tsv", enRaw], ["messages-studio.fr.tsv", frRaw]]) {
    const values = raw.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.slice(l.indexOf("\t") + 1)).join("\n");
    const absent = missingGlyphs(values, points);
    assert.deepEqual(absent.map((ch) => `${ch} (U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")})`), [], `ui/studio/${name}: characters ${FONT_FILE} cannot draw; reword the message or draw an icon`);
  }
});

test("an icon is an inline SVG hidden from a screen reader, and an unknown name is refused", () => {
  const node = icon("search");
  assert.equal(node.tagName.toLowerCase(), "svg");
  assert.equal(node.getAttribute("aria-hidden"), "true");
  assert.equal(node.getAttribute("class"), "icon");
  assert.throws(() => icon("no-such-icon"), /no icon "no-such-icon"/);
});

// ---------------------------------------------------------------------------------------------------------------
// Pure functions of the page

test("fragment parser reads the other names of the screens, preserves parameters, and omits token in share links", () => {
  const parsed = parseFragment("#things&lang=fr&theme=dark&show=open,legend&bogus=1", null);
  assert.equal(parsed.screen, "folder");
  assert.equal(parsed.params.lang, "fr");
  assert.equal(parsed.params.theme, "dark");
  assert.equal(parsed.params.show, "open,legend");
  assert.deepEqual(parsed.warnings, ["bogus=1"]);
  const encoded = serializeFragment("thing", { token: "secret", at: "rules/a", tab: "delivery" }, { omitToken: true });
  assert.equal(encoded, "#thing&at=rules/a&tab=delivery");
  assert.equal(encoded.includes("secret"), false);
  assert.equal(serializeFragment("folder", { view: "matrix" }), "#view=matrix");
});

test("DocumentDiff cuts a difference into hunks with their context and marks what differs inside a pair of lines", () => {
  const before = "line1\nline2\nline3\nline4\nline5\nline6\nline7\nline8\nline9\nline10";
  const after = "line1\nLINE2\nline3\nline4\nline5\nline6\nline7\nline8\nLINE9\nline10";
  const built = buildHunks(before, after, 1);
  assert.equal(built.hunks.length, 2);
  assert.deepEqual(built.hunks[0].lines.map((l) => l.type + ":" + l.text), ["eq:line1", "del:line2", "add:LINE2", "eq:line3"]);
  assert.deepEqual(built.hunks.map((h) => [h.added, h.removed]), [[1, 1], [1, 1]]);
  assert.deepEqual(buildHunks(before, before, 3).hunks, [], "the same text has no hunk");
  // A removed line and the added line after it mark what differs, and nothing else; an uneven run of removed and
  // added lines gets no mark.
  assert.deepEqual(pairMarks([{ type: "del", text: "Send it before Friday." }, { type: "add", text: "Send it well before Friday." }]), [["Send it ", "", "before Friday."], ["Send it ", "well ", "before Friday."]]);
  assert.deepEqual(pairMarks([{ type: "ctx", text: "a" }, { type: "del", text: "before" }, { type: "add", text: "well before" }]), [null, ["", "", "before"], ["", "well ", "before"]]);
  assert.deepEqual(pairMarks([{ type: "del", text: "x1" }, { type: "add", text: "x2" }, { type: "add", text: "x3" }]), [null, null, null]);
  assert.deepEqual(pairMarks([{ type: "del", text: "ab" }, { type: "del", text: "cd" }, { type: "add", text: "aXb" }, { type: "add", text: "cd!" }]), [["a", "", "b"], ["cd", "", ""], ["a", "X", "b"], ["cd", "!", ""]]);
  assert.deepEqual(pairMarks([{ type: "del", text: "é😀" }, { type: "add", text: "é😁" }]), [["é", "😀", ""], ["é", "😁", ""]], "code points, never halves of a pair");
});

// The documentation reader draws the marks of every document it lists. No line of docs/ shows a link as
// `[text](target)`, an emphasis as `*word*`, or a quote with its `>`.
test("the documentation reader leaves no Markdown mark in the text of docs/ and docs/fr/", () => {
  // The prose the reader draws, code spans left out: a code span shows its marks on purpose.
  const proseOf = (text) => inlineTokens(text).filter((tok) => tok.type !== "code").map((tok) => (tok.children ? proseOf(tok.text) : tok.text)).join("");
  const docsDir = path.join(BUILD_ROOT, "docs");
  const files = [...fs.readdirSync(docsDir).filter((f) => f.endsWith(".md")).map((f) => path.join(docsDir, f)), ...fs.readdirSync(path.join(docsDir, "fr")).filter((f) => f.endsWith(".md")).map((f) => path.join(docsDir, "fr", f))];
  const marks = [];
  for (const file of files) {
    for (const b of markdownBlocks(fs.readFileSync(file, "utf8"))) {
      if (b.type === "pre") continue;
      const texts = b.type === "table" ? [b.header, ...b.rows].flat() : (b.items || [b.text]);
      for (const text of texts) {
        const shown = proseOf(text);
        if (/\]\(/.test(shown) || /(^|\s)\*[^\s*]/.test(shown) || /^>/.test(shown)) marks.push(path.relative(BUILD_ROOT, file) + ": " + shown.slice(0, 80));
      }
    }
  }
  assert.ok(files.length > 10, "docs/ holds fewer documents than expected");
  assert.deepEqual(marks.slice(0, 5), [], `Marks left in the reader: ${marks.length}`);
});

const guidePages = fs.readFileSync(path.join(DATA_DIR, "guide.edits"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e[0] === "write" && /\.md$/.test(e[2]));

// The reader leaves out a header by the rule of the format: line 1 exactly `---`, closed by the next line exactly
// `---`. A `---` elsewhere stays a line of the body, and a header left open stays in the text, so that neither a page
// nor its fault disappears. No page of the guide opens on its header.
test("the documentation reader leaves out the header of a page, and only a closed header of line 1", () => {
  assert.deepEqual(markdownBlocks("---\nname: x\n---\n# T"), [{ type: "h2", text: "T" }]);
  assert.deepEqual(markdownBlocks("a\n---\nb").map((b) => b.text), ["a", "---", "b"], "a --- in the body is kept");
  assert.deepEqual(markdownBlocks("---\nname: x\n# T").map((b) => b.text), ["---", "name: x", "T"], "a header left open is kept");
  assert.deepEqual(markdownBlocks("\n---\nname: x\n---\n# T").map((b) => b.text), ["---", "name: x", "---", "T"], "a --- that is not line 1 opens nothing");
  const pages = guidePages.filter((e) => e[3].startsWith("---\n"));
  assert.ok(pages.length > 10, "the guide holds pages with a header");
  const opened = pages.filter((e) => { const first = markdownBlocks(e[3])[0]; return !first || first.text === "---" || /^name: /.test(first.text); }).map((e) => e[2]);
  assert.deepEqual(opened, [], "pages of the guide drawn with their header");
});

// The other names of a page of the guide (its `Names:` lines right under the title) are one discreet line with the
// label of Details, never a paragraph `Names: ...` in English under the title. A `Names:` line anywhere else is a line
// of the body and stays as written, so that nothing of a page disappears.
test("the documentation reader draws the Names: lines under the title as other names, and keeps any other Names: line", () => {
  assert.deepEqual(markdownBlocks("# T\nNames: a"), [{ type: "h2", text: "T" }, { type: "names", items: ["a"] }]);
  assert.deepEqual(markdownBlocks("---\nname: x\n---\n# T\nNames: a\nNames: b\n\n1. s"), [{ type: "h2", text: "T" }, { type: "names", items: ["a", "b"] }, { type: "ol", items: ["s"] }]);
  assert.deepEqual(markdownBlocks("# T\n\nNames: a").map((b) => b.type + ":" + b.text), ["h2:T", "p:Names: a"], "a Names: line after an empty line is a line of the body");
  assert.deepEqual(markdownBlocks("# T\nx\nNames: a").map((b) => b.type + ":" + b.text), ["h2:T", "p:x", "p:Names: a"], "a Names: line in the body stays");
  assert.deepEqual(markdownBlocks("# T\n## U\nNames: a").map((b) => b.type + ":" + b.text), ["h2:T", "h3:U", "p:Names: a"], "only the title of the page has names");
  assert.deepEqual(markdownBlocks("# T\n```\nNames: a\n```").map((b) => b.type + ":" + b.text), ["h2:T", "pre:Names: a"], "a code block is never read as names");
  const raw = guidePages.filter((e) => markdownBlocks(e[3]).some((b) => b.type === "p" && /^Names:/.test(b.text))).map((e) => e[2]);
  assert.deepEqual(raw, [], "pages of the guide that show a raw Names: line");
  assert.ok(guidePages.filter((e) => markdownBlocks(e[3]).some((b) => b.type === "names")).length >= 6, "the guide has pages with other names");
});

test("the reader draws the other names of a page as one line under the label of Details, in the language of the page", () => {
  try {
    for (const lang of ["en", "fr"]) {
      setCurrentLang(lang);
      const page = docReader.renderSimpleMarkdown("# T\nNames: a\nNames: b\n\nBody.");
      const lines = withClass(page, "doc-names");
      assert.equal(lines.length, 1, `${lang}: the names are not one line`);
      assert.equal(textOf(lines[0]), t("S.member.names") + ": a, b", `${lang}: the line of names`);
      assert.equal(tagged(page, "p").filter((p) => /^Names:/.test(textOf(p))).length, 0, `${lang}: a raw Names: paragraph is drawn`);
    }
  } finally {
    setCurrentLang("en");
  }
});

// A table of a result of `test` shows what is judged, then its verdict, then the rest in the order of the program,
// so that the verdict stays on screen at 390 px. The raw answer keeps the order of the program.
test("Try shows the verdict column of a test result right after what it judges", () => {
  const order = (cols) => tryScreen.shownColumnOrder(cols).map((i) => cols[i]);
  assert.deepEqual(order(["example", "expected", "returned", "verdict"]), ["example", "verdict", "expected", "returned"]);
  assert.deepEqual(order(["example", "expected", "opened", "verdict"]), ["example", "verdict", "expected", "opened"]);
  assert.deepEqual(order(["example", "verdict", "output"]), ["example", "verdict", "output"]);
  assert.deepEqual(order(["rule", "description", "reported"]), ["rule", "reported", "description"]);
  assert.deepEqual(order(["path"]), ["path"]);
  assert.deepEqual(order([]), []);
  assert.deepEqual([...tryScreen.shownColumnOrder(["example", "expected", "returned", "verdict"])].sort(), [0, 1, 2, 3], "every column is shown once");
});

test("the head and the cells of a drawn test table follow the order of shownColumnOrder", () => {
  const columns = { tools: ["example", "expected", "returned", "verdict"] };
  const drawn = tryTests.renderTestResult({ tools: [["calc[1,8]", "86", "87", "failed"]] }, columns, { titles: {}, lang: "en" }, {});
  const heads = tagged(drawn, "th").map(textOf);
  assert.deepEqual(heads, ["example", "verdict", "expected", "returned"].map((c) => t("S.try.test.col." + c)));
  const cells = tagged(drawn, "td").map(textOf);
  assert.equal(cells.length, 4);
  // The verdict is its word, after a mark hidden from a screen reader (R0069).
  assert.ok(cells[1].endsWith(t("S.try.test.verdict.failed")), `the second cell is the verdict, in words: ${cells[1]}`);
  assert.deepEqual([cells[2], cells[3]], ["86", "87"], "the expected and returned values follow the verdict");
});

// The name of an input is the value of its `Input:` line up to the last comma that a type follows; an example of a
// tool is named by its values after the names of its inputs, in the order of their lines.
test("Try cuts the name of an input as the program does, and names an example of a tool by its values", () => {
  assert.equal(tryScreen.inputName("size, one of small, large"), "size");
  assert.equal(tryScreen.inputName("a, b, text"), "a, b");
  assert.equal(tryScreen.inputName("guests, whole number"), "guests");
  assert.equal(tryScreen.inputName("plain"), "plain");
  const lines = [
    ["field", "reception/pricing-tools#tool-calc-stay", "Input", "guests, whole number", 12],
    ["field", "reception/pricing-tools#tool-calc-stay", "Input", "nights, whole number", 11],
    ["example", "reception/pricing-tools#tool-calc-stay[1]", "tool", null, null, null, "1\n8\nextra"],
    ["example", "examples.md#3", "finding", null, null, null, "A school asks for beds"],
  ];
  assert.deepEqual(tryScreen.exampleSentences(lines), {
    "reception/pricing-tools#tool-calc-stay[1]": "nights = 1, guests = 8, extra",
    "examples.md#3": "A school asks for beds",
  });
});

test("a French date says 1er for the first day of a month, with no-break spaces; German and Italian dates are Swiss", () => {
  setCurrentLang("fr");
  try {
    assert.equal(localDate("2027-06-01"), "1er juin 2027");
    assert.equal(localDate("2027-06-11"), "11 juin 2027");
    // German and Italian write a date in their Swiss locale, never in English.
    for (const [lang, locale] of [["de", "de-CH"], ["it", "it-CH"]]) {
      setCurrentLang(lang);
      const want = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date("2027-06-11T00:00:00Z")).replace(/\s/g, "\u00a0");
      assert.equal(localDate("2027-06-11"), want, `${lang}: the date is not written in ${locale}`);
    }
  } finally {
    setCurrentLang("en");
  }
  assert.equal(localDate("2027-06-01"), "1 Jun 2027");
  assert.equal(localDate("not a date"), "not a date");
  assert.equal(localDate(null), "");
});

// ---------------------------------------------------------------------------------------------------------------
// What the page sends: the lines of a change, the read-only command, a feedback file, the arguments of a call

// The page writes the text of a thing with a kind of the change format, never with the kind `body`, which `apply`
// refuses; an edit the page cannot write is sent as an edit the program refuses, never dropped.
test("compileEditsToChange writes one JSON line per edit, text with the kind the screen chose and never `body`", { holds: ["B1.M21"] }, () => {
  const edits = [
    { op: "write_text", kind: "rule", address: "reception#confirm-dates-in-writing", text: "Confirm in writing.\r\n\n" },
    { op: "set_field", address: "reception/group-booking", token: "Due", values: ["2027-06-01", "ask the school"] },
    { op: "renew_record", address: "records.md#opening-check" },
    { op: "rebuild_pages" },
    { op: "replace_reference", where: "reception/AGENTS.md", old: "../old.md#a", next: "../policy.md#deposit" },
    { op: "close_feedback", where: "feedback/fb-1.md" },
    { op: "not-an-op" },
    { raw: ["move", "a", "b"] },
  ];
  const lines = changeLines.compileEditsToChange(edits).split("\n");
  assert.equal(lines.pop(), "", "the change ends with a line feed");
  assert.deepEqual(lines.map((l) => JSON.parse(l)), [
    ["write", "rule", "reception#confirm-dates-in-writing", "Confirm in writing."],
    ["set", "reception/group-booking", "Due", "2027-06-01", "ask the school"],
    ["record", "records.md#opening-check"],
    ["replace", "reception/AGENTS.md", "../old.md#a", "../policy.md#deposit"],
    ["set", "feedback/fb-1.md", "meta.status", "fixed"],
    ["not-an-op"],
    ["move", "a", "b"],
  ]);
  // A write without a kind is sent with an empty kind, which the program refuses: the page never guesses `body`.
  assert.deepEqual(JSON.parse(changeLines.compileEditsToChange([{ op: "write_text", address: "a", text: "x" }])), ["write", "", "a", "x"]);
  const everyOp = ["start", "set_field", "write_text", "row", "pin", "fetch", "renew_record", "replace_reference", "add_feedback", "close_feedback", "add_example"];
  const anyKind = changeLines.compileEditsToChange(everyOp.map((op) => ({ op, kind: "rule", address: "x", text: "t", title: "T", happened: "h", where: "w" })));
  assert.ok(!anyKind.split("\n").filter(Boolean).some((l) => { const a = JSON.parse(l); return a[0] === "write" && a[1] === "body"; }), "an edit is written with the kind `body`");
});

// The command a read-only page gives prints the change on standard input of `base keep <witness> --edits -`, the
// witness of the preview; without a witness it is `base change --edits -`, which only prints. The shell gives back the
// change as it was.
test("readonlyKeepCommand pipes the change into base keep '<witness>' --edits -, quoted for the shell, and keeps a print of the disk by its witness", { holds: ['B1.M21'] }, () => {
  const changeText = changeLines.compileEditsToChange([{ op: "write_text", kind: "rule", address: "a#b", text: "It's the guest's choice." }]);
  const cmd = changeLines.readonlyKeepCommand(changeText, DIGEST);
  assert.ok(cmd.endsWith(" | base keep '" + DIGEST + "' --edits -"), cmd);
  assert.ok(changeLines.readonlyKeepCommand(changeText, "").endsWith(" | base change --edits -"), "a command without witness keeps");
  // A print of no edit of the page (the files of the disk, the way back, the pages) is kept by its witness and members.
  assert.equal(changeLines.readonlyKeepCommand(null, W3, {}), "base keep '" + W3 + "'");
  assert.equal(changeLines.readonlyKeepCommand(null, W3, { pages: true, only: ["a.md"] }), "base keep '" + W3 + "' --pages --only 'a.md'");
  assert.equal(changeLines.readonlyKeepCommand(null, "", { back: W3 }), "base change --back '" + W3 + "'");
  if (process.platform === "win32") suite.skip(NO_SH);
  const printed = spawnSync("sh", ["-c", cmd.slice(0, cmd.indexOf(" | base "))], { encoding: "utf8" });
  assert.equal(printed.status, 0, printed.stderr);
  assert.equal(printed.stdout, changeText, "the shell prints another change than the page compiled");
});

// A feedback item links back to its thing with a Markdown link relative to `feedback/`.
test("feedbackFileText writes About: [label](target) relative to feedback/, with the heading the address names", () => {
  const about = (fields) => feedback.feedbackFileText(Object.assign({ id: "fb-1", date: "2027-05-20", happened: "Late" }, fields)).text.split("\n").find((l) => l.startsWith("About:"));
  assert.equal(about({ address: "reception/group-booking", file: "reception/AGENTS.md", kind: "way of working" }), "About: [reception/group-booking](../reception/AGENTS.md#group-booking)");
  assert.equal(about({ address: "reception#confirm-dates-in-writing", file: "reception/AGENTS.md", kind: "rule" }), "About: [reception#confirm-dates-in-writing](../reception/AGENTS.md#confirm-dates-in-writing)");
  assert.equal(about({ address: "notes", file: "my notes/a (1).md", kind: "file" }), "About: [notes](<../my notes/a (1).md>)");
  assert.equal(about({ address: ".", file: "", kind: "part" }), "About: [.](../AGENTS.md)");
  assert.equal(about({ address: "x[1]", file: "", kind: "row" }), "About: x[1]");
  const fileOf = feedback.feedbackFileText({ id: "FB 1", slug: "late", date: "2027-05-20", reporter: 'Lea "L"', happened: "Late\nagain" });
  assert.equal(fileOf.path, "feedback/fb-1-late.md");
  assert.ok(fileOf.text.startsWith("---\nid: fb-1\nreported: 2027-05-20\nreporter: \"Lea 'L'\"\n"), fileOf.text);
  assert.ok(fileOf.text.includes("\n# Late\n"), "the title is the first line of what happened");
  const lines = changeLines.compileEditsToChange([{ op: "add_feedback", make_part: true, id: "fb-1", slug: "late", date: "2027-05-20", happened: "Late", address: "reception/group-booking", file: "reception/AGENTS.md", kind: "way of working" }])
    .trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => l.slice(0, 3)), [["write", "part", "feedback"], ["write", "file", "feedback/fb-1-late.md"]]);
  assert.ok(lines[1][3].includes("About: [reception/group-booking](../reception/AGENTS.md#group-booking)"));
});

test("adaptToolRequest gives each call the arguments the program takes", () => {
  const req = envelope.adaptToolRequest;
  // `change` and `keep` take the members of their operation: the edits of the page as lines, or `pages` alone; `keep`
  // puts the witness of the print first. The tools of the build are sent as written, which the server refuses.
  assert.deepEqual(req("change", { edits: [{ op: "rebuild_pages" }] }), { pages: true });
  assert.deepEqual(req("keep", { edits: [{ op: "renew_record", address: "r" }], witness: W3 }), { witness: W3, edits: '["record","r"]\n' });
  assert.deepEqual(req("keep", { witness: W3 }), { witness: W3 });
  assert.deepEqual(req("change", { back: W3 }), { back: W3 });
  assert.deepEqual(req("undo", { witness: W3, only: ["a.md"] }), { witness: W3, only: ["a.md"] });
  assert.deepEqual(req("check", { packages: true, behind: true }), { packages: true, behind: true });
  assert.deepEqual(req("at", { address: ["a"], body: true, brief: true }), { address: "a", body: true });
  assert.deepEqual(req("at", { address: ["a", "b"], brief: true }), { address: ["a", "b"], brief: true });
  assert.deepEqual(req("change", { from: "" }), { from: "rev:HEAD" });
  assert.deepEqual(req("change", { from: "v1" }), { from: "rev:v1" });
  assert.deepEqual(req("change", { from: "dir:/x" }), { from: "dir:/x" });
  assert.deepEqual(req("runs", { action: "list" }), { limit: 50 });
  assert.deepEqual(req("runs", { action: "trace", run_id: "r", blob_sha256: "sha256:1" }), { run_id: "r", blob_sha256: "sha256:1" });
  assert.deepEqual(req("find", { kind: "rule", part: "p", limit: 5 }), { kind: "rule", part: "p", limit: 5 });
});

test("adaptEnvelope reads an answer of the program in the shape the screens read, its meaning unchanged", () => {
  const checked = envelope.adaptEnvelope("check", { exit: 1, refusal: null, result: { findings: [{ place: "a.md:3", code: "E302", message: "dead link", argument: "x.md" }, { place: "b.md", code: "N401", message: "behind", argument: "" }], remarks: [{ kind: "uncited", address: "r", argument: null, message: "m" }], due: null } });
  assert.equal(checked.ok, true, "check with findings is an answer, not a refusal");
  // `test` exits 1 when an example failed or was not executed (program 2.15): its verdicts are an answer to draw.
  assert.equal(envelope.adaptEnvelope("test", { exit: 1, refusal: null, result: { tools: [{ example: "t#x[1]", verdict: "not executed", output: "not run" }] } }).ok, true, "test with an example not executed is an answer, not a refusal");
  assert.equal(envelope.adaptEnvelope("run", { exit: 1, refusal: null, result: {} }).ok, false, "an exit 1 of another tool is no answer the screens draw");
  assert.deepEqual(checked.result.findings.map((f) => [f.where, f.code, f.level]), [["a.md:3", "E302", "error"], ["b.md", "N401", "notice"]]);
  assert.deepEqual(checked.result.remarkList, [{ kind: "uncited", address: "r", argument: null, message: "m" }]);
  assert.deepEqual(checked.result.dueList, []);
  // The program's advice on the whole check is no remark of the folder; a due row reads its day as `date` (Part 1, I.5.5).
  const advised = envelope.adaptEnvelope("check", { exit: 0, refusal: null, result: { findings: [], remarks: [{ kind: "uncited", address: "r", argument: null, message: "m" }, { kind: "advice", address: null, argument: null, message: "say so" }], due: [{ day: "2027-01-05", address: "a#b", words: null }] } });
  assert.deepEqual(advised.result.remarkList.map((r) => r.kind), ["uncited"]);
  assert.deepEqual(advised.result.dueList.map((d) => [d.date, d.address]), [["2027-01-05", "a#b"]]);
  // Form 3 (AR2 B): each row of find is already a named object {address, label, title, when, state, matched}.
  const found = envelope.adaptEnvelope("find", { exit: 0, result: { rows: [{ address: "a#b", label: "rule", title: "Say it", when: null, state: null, matched: [] }, { address: "a/w", label: "way of working", title: "W", when: "a group asks", state: null, matched: [] }, { address: "a/i.md", label: "information", title: "i.md", when: null, state: null, matched: [] }] } });
  assert.deepEqual(found.result.hits.map((h) => [h.address, h.kind, h.description, h.summary]), [["a#b", "rule", "Say it", "Say it"], ["a/w", "way of working", "a group asks", "a group asks"], ["a/i.md", "information", null, ""]]);
  // A print of `change` (Part 1, I.5.7): its files, with the hunks its unified patch gives, and its pages to refresh.
  const patch = "--- a/a.md\n+++ b/a.md\n@@ -2,2 +2,2 @@\n-old\n+new\n same\n--- /dev/null\n+++ b/n.md\n@@ -0,0 +1 @@\n+# N\n";
  const preview = envelope.adaptEnvelope("change", { exit: 0, result: { witness: W3, files: [{ path: "a.md", added: 1, removed: 1 }, { path: "n.md", added: 1, removed: 0 }, { path: "INDEX.md", added: 1, removed: 1 }], pages: { refresh: ["INDEX.md"], remove: [], edited: [], not_written: [] }, patch } });
  assert.equal(preview.result.witness, W3, "the witness of the print is the member witness");
  assert.ok(!Object.hasOwn(preview, "expect"), "the envelope carries the witness of the build");
  assert.deepEqual(preview.result.writes.map((/** @type {any} */ w) => [w.path, w.status, w.hunks.length]), [["a.md", "changed", 1], ["n.md", "new", 1], ["INDEX.md", "changed", 0]]);
  assert.deepEqual(preview.result.writes[0].hunks[0].lines.map((l) => [l.type, l.oldLine, l.newLine, l.text]), [["del", 2, null, "old"], ["add", null, 2, "new"], ["eq", 3, 3, "same"]]);
  assert.equal(preview.result.writes[1].newText, "# N\n");
  assert.equal(envelope.filesOfPatch("--- /dev/null\n+++ b/m.md\n@@ -0,0 +1 @@\n+last\n\\ No newline at end of file\n")[0].newText, "last", "a file without a final line feed is shown without one");
  assert.deepEqual(preview.result.pagePaths, ["INDEX.md"]);
  const refused = envelope.adaptEnvelope("keep", { exit: 2, refusal: { code: "R05", cause: "new fault", message: "Nothing was written.", argument: "" }, result: null, findings: [{ place: "reception/prices.md:3", code: "E270", message: "No table follows.", argument: "" }] });
  assert.equal(refused.ok, false);
  assert.deepEqual([refused.refusal.code, refused.refusal.cause, refused.refusal.findings.length], ["R05", "new fault", 1]);
});

// The hint of a refusal (program §2.4: its result is {"hint": ...}) reaches the raw answer of the refusal box: a write
// refused R04 `not read` says there that nothing was written.
test("a refusal keeps the hint of its result, and its raw answer says it", () => {
  const hint = "This file or folder could not be written. Where the call was writing a change, every file of the folder is as it was before.";
  const env = envelope.adaptEnvelope("keep", { exit: 4, refusal: { code: "R04", cause: "not read", message: "Nothing was read.", argument: "locks/base-lock-1.lock" }, result: { hint } });
  assert.equal(env.refusal.hint, hint, "the hint of the result is not carried to the refusal");
  assert.ok(textOf(refusal.renderRefusalBox(env.refusal, null)).includes(hint), "the refusal box does not say the hint");
  const plain = envelope.adaptEnvelope("keep", { exit: 2, refusal: { code: "R05", cause: "changed since shown", message: "m", argument: "agreed state" }, result: null });
  assert.equal(plain.refusal.hint, "", "a refusal with no hint says none");
});

// A refusal lists each finding of its envelope: R05 `new fault` says where and what, not the sentence alone.
test("a refusal box lists each finding of its envelope, in the sentence of the page", () => {
  const env = envelope.adaptEnvelope("keep", {
    ok: false,
    refusal: { code: "R05", cause: "new fault", message: "This change would leave the folder with errors to repair. Nothing was written.", argument: "" },
    result: null,
    findings: [{ place: "reception/prices.md:3", code: "E270", message: "This heading announces a table and no table follows its fields.", argument: "" }],
  });
  const lines = refusal.refusalFindingLines(env.refusal);
  assert.equal(lines.length, 1, "the finding of the envelope is not carried to the refusal box");
  assert.equal(lines[0].place, "reception/prices.md:3");
  assert.equal(lines[0].code, "E270");
  assert.ok(lines[0].text.length > 0, "the finding has no sentence");
  // An envelope with no finding draws no line, never an empty list.
  const bare = envelope.adaptEnvelope("keep", { ok: false, refusal: { code: "R05", cause: "changed since shown", message: "m", argument: "agreed state" }, result: null });
  assert.equal(refusal.refusalFindingLines(bare.refusal).length, 0);
  const box = refusal.renderRefusalBox(env.refusal, null);
  assert.equal(box.getAttribute("data-el"), "refusal-box");
  assert.equal(box.getAttribute("role"), "alert");
  assert.equal(tagged(box, "li").length, 1);
  assert.ok(textOf(box).includes("reception/prices.md:3") && textOf(box).includes("E270"), "the line names the place and the code");
  assert.equal(textOf(withClass(box, "refusal-reason")[0]), t("S.refusal.R05.new_fault") || refusal.refusalSentence(env.refusal));
  assert.equal(tagged(refusal.renderRefusalBox(bare.refusal, null), "ul").length, 0, "a refusal without finding draws an empty list");
  // The findings of R03 are those of the folder as it is: their file opens from the box.
  const r03 = envelope.adaptEnvelope("keep", { refusal: { code: "R03", cause: "incomplete", message: "m", argument: "E302 reception/AGENTS.md:4" }, result: null, findings: [{ place: "reception/AGENTS.md:4", code: "E302", message: "m", argument: "" }] });
  assert.equal(tagged(refusal.renderRefusalBox(r03.refusal, app), "li")[0].childNodes[0].tagName, "button", "the place of an R03 finding is no button");
});

// The tables of German and Italian as the server sends them in /studio-config, from its copies in data/.
const servedTables = () => ({ de: parseTsv(fs.readFileSync(path.join(DATA_DIR, "messages-studio.de.tsv"), "utf8")), it: parseTsv(fs.readFileSync(path.join(DATA_DIR, "messages-studio.it.tsv"), "utf8")) });
const PLACE = /\{\w+\}/;

// A refusal box and the Folder say a finding in one sentence: a value that holds the program's sentence as {message}
// is filled in both, so no language of the page shows a place in braces next to the code of a finding.
test("a finding in a refusal box says the sentence of the Folder and never a place in braces, in all four languages", () => {
  const program = parseTsv(fs.readFileSync(path.join(DATA_DIR, "messages-en.tsv"), "utf8"));
  const codes = Object.keys(enMap).filter((k) => k.startsWith("S.finding.")).map((k) => k.slice("S.finding.".length));
  /** @type {string[]} */
  const wrong = [];
  messages.setConfigMessages(servedTables());
  try {
    for (const lang of ["en", "fr", "de", "it"]) {
      setCurrentLang(lang);
      for (const code of codes) {
        const f = { place: "a.md:1", code, message: program[code] || "The sentence of the program.", argument: "" };
        const box = textOf(refusal.renderRefusalBox({ code: "R03", cause: "set aside", findings: [f] }, null));
        const folderSays = textOf(el("span", {}, ...folderLook.findingSentence(f)));
        if (PLACE.test(box) || !box.includes(folderSays)) wrong.push(`${lang} ${code}: ${box}`);
      }
    }
  } finally {
    messages.setConfigMessages({});
    setCurrentLang("en");
  }
  assert.equal(wrong.length, 0, `${wrong.length} findings a refusal box does not say as the Folder does, among them:\n  ${wrong.slice(0, 4).join("\n  ")}`);
});

test("asFailure turns anything thrown into one of four kinds, and failureText says each in the words of the page", () => {
  assert.deepEqual(failures.asFailure({ kind: "denied", code: 403 }), { kind: "denied", code: 403, message: "" });
  assert.deepEqual(failures.asFailure({ kind: "rpc", code: -32000, message: "bad" }), { kind: "rpc", code: -32000, message: "bad" });
  assert.deepEqual(failures.asFailure(new Error("boom")), { kind: "internal", code: "", message: "boom" });
  assert.deepEqual(failures.asFailure("text"), { kind: "internal", code: "", message: "text" });
  assert.deepEqual(failures.asFailure({ kind: "other" }).kind, "internal");
  assert.equal(failures.failureText({ kind: "denied" }), t("S.chrome.err_403"));
  assert.equal(failures.failureText({ kind: "network" }), t("S.chrome.err_network"));
  assert.equal(failures.failureText({ kind: "internal", message: "boom" }), t("S.chrome.err_internal", { message: "boom" }));
  assert.equal(failures.failureText({ kind: "rpc", code: 7, message: "m" }), t("S.chrome.err_rpc", { code: 7, message: "m" }));
  assert.ok(!/\{[a-z]+\}/.test(failures.failureText({ kind: "internal" })), "a placeholder is left in the sentence");
});

// What a write that was not refused says, by `written`; a `written` the page does not know is never a success.
// A write that was done is said by the toast (write.js); the banner is for an answer that needs reading.
test("renderWriteAck says each outcome of keep that is not kept in its sentence, and an outcome it does not know as given", () => {
  assert.equal(banners.renderWriteAck(null), null);
  const msgOf = (/** @type {any} */ ack) => textOf(banners.renderWriteAck(ack).firstChild);
  const unchanged = banners.renderWriteAck({ outcome: "unchanged", files: [], left: [] });
  assert.equal(unchanged.getAttribute("data-el"), "banner-write-ack");
  assert.equal(textOf(unchanged.firstChild), t("S.change.ack.unchanged"));
  assert.equal(msgOf({ outcome: "placed, not agreed", reason: "new fault", files: [], left: [] }), t("S.change.ack.not_agreed", { reason: "new fault" }));
  assert.equal(msgOf({ outcome: "kept; not placed", files: [], left: ["a.md", "b.md"] }), t("S.change.ack.not_placed", { files: "a.md, b.md" }));
  assert.equal(msgOf({ outcome: "maybe", files: [], left: [] }), t("S.change.ack.other", { outcome: "maybe" }));
  // The receipt is read from the result of keep (Part 1, I.5.8): its outcome, its reason, witness and paths not placed.
  assert.deepEqual(write.writeAckFrom({ outcome: "kept; not placed", reason: null, not_placed: [{ path: "a.md" }] }, ["a.md"]), { outcome: "kept; not placed", reason: "", witness: "", files: ["a.md"], left: ["a.md"] });
});

// The print shows what it asks the person to trust first, then the verdict of the ratchet before Keep (CONCEPTION 7.3):
// a print that `keep` would refuse says why, with the errors it brings.
test("renderVerdict shows the trust lines first, then the cause keep would give, in its sentence or as given", () => {
  const verdict = (/** @type {any} */ sheet) => el("div", {}, confirmSheet.renderVerdict(sheet));
  assert.equal(textOf(verdict({ trust: [], refused: null, gained: [] })), "", "a print with nothing to trust and no verdict says nothing");
  const trusted = verdict({ trust: [{ class: "code", text: "the tool a#t runs other code" }], refused: null, gained: [] });
  assert.ok(trusted.querySelector('[data-el="change-trust"]'), "the trust lines are drawn");
  assert.ok(!trusted.querySelector('[data-el="change-refused"]'), "a print keep would take shows no verdict");
  assert.ok(textOf(trusted).includes(t("S.change.trust_title", { n: 1 })) && textOf(trusted).includes("the tool a#t runs other code"));
  const fault = verdict({ trust: [{ class: "code", text: "x" }], refused: "new fault", gained: [["a.md:3", "E302", "dead link", "x.md"]] });
  const text = textOf(fault);
  assert.ok(text.indexOf("x") < text.indexOf(t("S.change.refused.new_fault")), "the trust lines come before the verdict");
  assert.ok(text.includes("dead link"), "the error the change brings is named");
  assert.ok(textOf(verdict({ trust: [], refused: "no permission", gained: [] })).includes(t("S.change.refused.no_permission")));
  assert.ok(textOf(verdict({ trust: [], refused: "bound elsewhere", gained: [] })).includes(t("S.change.refused.other", { cause: "bound elsewhere" })));
});

// The files of the disk that are not agreed are those of a print of `change` with no argument; a disk that is the
// agreed state prints no witness and the section stays empty.
test("diskFiles names the files of a print of the disk, and none when the disk is the agreed state", () => {
  assert.deepEqual(changeDisk.diskFiles(null), []);
  assert.deepEqual(changeDisk.diskFiles({ result: { witness: null, writes: [] } }), []);
  const env = envelope.adaptEnvelope("change", { exit: 0, result: { witness: W3, files: [{ path: "policy.md", added: 1, removed: 0 }], patch: "--- a/policy.md\n+++ b/policy.md\n@@ -1 +1,2 @@\n same\n+typed\n" } });
  assert.deepEqual(changeDisk.diskFiles(env), [{ path: "policy.md", status: "changed" }]);
});

// Files changed outside Studio have the Impact card of an edit made in it, since both are prints of `change` with the
// same reach block (Part 1, I.5.7); a count of one file is said in the singular in every language.
test("the block of files changed outside Studio draws the Impact of its print and says one file in the singular", () => {
  const result = { witness: W3, files: [{ path: "policy.md", added: 1, removed: 0 }], reach: [{ x: "reception", gained: ["reception#confirm"], lost: [] }], findings: { gained: [], gone: [] }, trust: [], refused: null, patch: "--- a/policy.md\n+++ b/policy.md\n@@ -1 +1,2 @@\n same\n+typed\n" };
  const host = placedHost();
  try {
    host.appendChild(changeDisk.diskRegion({ diskEnv: envelope.adaptEnvelope("change", { exit: 0, result }) }, app));
    render.redraw("change.disk");
    assert.equal(withClass(host, "change-impact").length, 1, "the block of the disk draws no Impact card");
    assert.ok(textOf(host).includes(t("S.change.impact.gained", { n: 1 })), "the Impact card does not count the rule gained");
  } finally {
    host.parentNode.removeChild(host);
  }
  for (const lang of ["en", "fr", "de", "it"]) {
    const table = studioTable(lang);
    for (const key of ["S.change.disk.lead", "S.change.disk.undo_ask", "S.change.disk.undone"]) {
      assert.ok(Object.hasOwn(table, key + "_one") && table[key + "_one"] !== table[key], `${lang}: ${key} has no form for one file`);
    }
  }
});

// An agreement is named in the words of the page, by its date and the number of files it changed. Its witness, which
// a command reads and a person does not, stays folded under the technical detail.
test("the Agreements list names each agreement by its date and files, and folds its witness", async () => {
  const witness = "v3:" + "b".repeat(WITNESS_DIGITS);
  const row = { kind: "agreement", date: "2026-12-07T08:00:00Z", subject: "1 path (+1)", subject_id: "agreement-subject-one", added: 1, changed: 0, removed: 0, witness, call: ["change", "--back", witness], who: [] };
  const server = stubServer(() => envelopeOf({ binding: "plain", last_agreed: row.date, clock_note: null, agreements: [row] }));
  /** @type {any} */
  const state = {};
  try {
    await changeAgreements.loadAgreements(state, app);
  } finally {
    server.restore();
  }
  const host = placedHost();
  try {
    host.appendChild(changeAgreements.agreementsRegion(state, app));
    render.redraw("change.agreements");
    const heading = textOf(tagged(host, "strong")[0]);
    assert.ok(!heading.includes("v3:") && heading.includes(localDate("2026-12-07")), `the heading of an agreement is not its date: ${heading}`);
    assert.ok(textOf(host).includes(t("S.change.agreements.files", { n: 1 })), "the agreement does not count its file");
    const folded = tagged(host, "details");
    assert.ok(folded.length === 1 && textOf(folded[0]).includes(witness), "the witness is not folded under the technical detail");
    assert.equal(textOf(host).split(witness).length, 2, "the witness is said outside its fold");
  } finally {
    host.parentNode.removeChild(host);
  }
});

// A print of `change` with the edits of the page is a command a person can type, the edits on standard input: it joins
// `Commands`, and a call that starts ends the banner of the fault before it (main.js, onCall), as `apply -` did.
test("formatBaseCommand gives change and keep with edits on standard input, which the command line reads", async () => {
  const { OPERATION_TABLE, SERVER_TOOLS } = await import(pathToFileURL(path.join(BUILD_ROOT, "src", "ops", "table.mjs")).href);
  /** @type {any} */ (globalThis).COMPILED_OPERATIONS = { operations: OPERATION_TABLE, tools: SERVER_TOOLS };
  const { formatBaseCommand } = await src("cli-command.js");
  const edits = '["set","reception/group-booking","Due","2027-01-01"]\n';
  assert.equal(formatBaseCommand("change", { edits }), "printf '%s\\n' '" + edits.trim() + "' | base change --edits -");
  assert.equal(formatBaseCommand("keep", { witness: W3, edits }), "printf '%s\\n' '" + edits.trim() + "' | base keep " + W3 + " --edits -");
  assert.equal(formatBaseCommand("change", { pages: true }), "base change --pages");
  if (process.platform === "win32") suite.skip(NO_SH);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "studio-units-cmd-"));
  fs.cpSync(path.join(BUILD_ROOT, "examples", "mountain-hut"), path.join(work, "hut"), { recursive: true });
  const cmd = formatBaseCommand("change", { edits }).replace(" | base ", " | node " + JSON.stringify(path.join(BUILD_ROOT, "src", "cli.mjs")) + " -C " + JSON.stringify(path.join(work, "hut")) + " --json ");
  const ran = spawnSync("/bin/sh", ["-c", cmd], { encoding: "utf8", env: { ...process.env, XDG_CONFIG_HOME: path.join(work, "config") } });
  assert.equal(JSON.parse(ran.stdout).operation, "change", ran.stderr);
  assert.match(JSON.parse(ran.stdout).result.witness, /^v3:/, "the command printed no witness");
});

// R05 `changed since shown` names the side that moved since the print (Part 1, the refusal register): `agreed state`
// when another keep moved it, `proposal` when a file of the change moved on the disk, `both`. Each has its sentence,
// in each language; any other argument (a file, none) takes the sentence of the cause.
test("R05 changed since shown says which side moved: one sentence per argument, the cause's own for any other", () => {
  const said = (/** @type {any} */ argument) => refusal.refusalSentence({ code: "R05", cause: "changed since shown", argument });
  const cause = "S.refusal.R05.changed_since_shown";
  const sides = { "agreed state": cause + ".agreed_state", proposal: cause + ".proposal", both: cause + ".both" };
  try {
    for (const lang of ["en", "fr"]) {
      setCurrentLang(lang);
      for (const [argument, key] of Object.entries(sides)) {
        assert.ok(messages.hasMessage(key), `the register of ${lang} has no ${key}`);
        assert.equal(said(argument), t(key), `the argument ${argument} in ${lang}`);
      }
      for (const other of ["reception/prices.md", "", null]) assert.equal(said(other), t(cause), `the argument ${JSON.stringify(other)} in ${lang}`);
      const sentences = [...Object.values(sides), cause].map((k) => t(k));
      assert.equal(new Set(sentences).size, sentences.length, `two sides share one sentence in ${lang}`);
    }
  } finally {
    setCurrentLang("en");
  }
});

// The words of the program that a page of another language shows as they are carry their language (WCAG 3.1.2): the
// code and cause of a refusal, a finding the register has no sentence for, a word of a test result it does not know.
test("a fixed English word of the program shown in a French page carries lang=en", async () => {
  const look = await src("screens/folder-look.js");
  const english = (/** @type {any} */ node) => {
    for (let n = node; n; n = n.parentNode) if (n.getAttribute && n.getAttribute("lang")) return n.getAttribute("lang") === "en";
    return false;
  };
  /** The nodes of `root` whose own text holds `words`. @param {any} root @param {string} words */
  const holding = (root, words) => all(root, (/** @type {any} */ n) => n.childNodes.some((/** @type {any} */ c) => c.tagName === "#text" && c.textContent.includes(words)));
  setCurrentLang("fr");
  try {
    const box = refusal.renderRefusalBox({ code: "R05", cause: "changed since shown", message: "m", argument: "agreed state", findings: [{ place: "a.md:3", code: "E999", message: "Program words here", argument: "" }] }, null);
    const said = holding(box, "R05 changed since shown");
    assert.equal(said.length, 1, "the code and cause of the refusal are shown once");
    assert.ok(english(said[0]), "the code and cause of a refusal carry lang=en");
    const finding = holding(box, "Program words here");
    assert.ok(finding.length === 1 && english(finding[0]), "a finding said in the words of the program carries lang=en");
    const host = el("div", {}, ...look.findingSentence({ code: "E999", message: "Program words here" }));
    assert.ok(english(holding(host, "Program words here")[0]), "a finding of the Folder said in the words of the program carries lang=en");
    const result = tryTests.renderTestResult({ tools: [["unheard verdict"], ["passed"]] }, { tools: ["verdict"] }, folderApp(), {});
    assert.ok(english(holding(result, "unheard verdict")[0]), "a word of a test result the register lacks carries lang=en");
    assert.equal(english(holding(result, t("S.try.test.verdict.passed"))[0]), false, "a word of the register is the page's own");
  } finally {
    setCurrentLang("en");
  }
});

// What a person typed and has not yet put in a change keeps the page from closing unasked (main.js): the editor of a
// thing whose text differs from the file, a feedback, a cell or a field changed, a title or a form of the Folder.
test("a screen says whether it holds text typed and not yet proposed", () => {
  const entry = { address: "a/w", kind: "way of working", file: "a/AGENTS.md", raw: { texts: [{ address: "a/w", text: "## W\n" }] } };
  const thingState = (/** @type {any} */ extra) => Object.assign({ entry, activeAction: null, actionValue: "", actionWords: "", feedbackHappened: "", feedbackExpected: "", feedbackReporter: "", cellEdit: null, fieldDrafts: {} }, extra);
  assert.equal(thing.thingScreen.typedText(thingState({})), false, "nothing typed");
  assert.equal(thing.thingScreen.typedText(thingState({ activeAction: "edit_text", actionValue: "## W\n" })), false, "the editor open on the text of the file");
  assert.equal(thing.thingScreen.typedText(thingState({ activeAction: "edit_text", actionValue: "## W\nmore\n" })), true, "the editor holds a changed text");
  assert.equal(thing.thingScreen.typedText(thingState({ activeAction: "feedback", feedbackHappened: "The key box was empty" })), true, "a feedback typed");
  assert.equal(thing.thingScreen.typedText(thingState({ cellEdit: { r: 0, c: 1, value: "40", from: "38" } })), true, "a cell changed");
  assert.equal(thing.thingScreen.typedText(thingState({ cellEdit: { r: 0, c: 1, value: "38", from: "38" } })), false, "a cell open and not changed");
  assert.equal(thing.thingScreen.typedText(thingState({ fieldDrafts: { "field-title": "New" } })), true, "a field of Details typed");
  assert.equal(thing.thingScreen.typedText(null), false, "a screen not yet loaded");
  const folderState = (/** @type {any} */ extra) => Object.assign({ startTitle: null, correctFinding: null, correctOld: "", correctNew: "", bringPkgPath: "", bringPkgRepo: "", bringPkgTag: "", bringPkgFolder: "" }, extra);
  assert.equal(folder.folderScreen.typedText(folderState({})), false, "nothing typed on the Folder");
  assert.equal(folder.folderScreen.typedText(folderState({ startTitle: "Cabane" })), true, "a title typed on Page 0");
  assert.equal(folder.folderScreen.typedText(folderState({ correctFinding: { where: "a.md:3" }, correctOld: "x.md", correctNew: "y.md" })), true, "a reference corrected");
  assert.equal(folder.folderScreen.typedText(folderState({ bringPkgRepo: "https://example.invalid/r.git" })), true, "a package to bring typed");
});

// The member `gates` of `at` (Part 1, I.5.3) says where the person's yes will be asked when a tool runs: the Thing
// of a tool says it under its Effect: line, the Text tab of a way of working beside each tool.
test("the Thing of a tool says its gate under its Effect line, and a word the page lacks is shown as written", async () => {
  const middle = await src("screens/thing-middle.js");
  const text = await src("screens/thing-text.js");
  const gates = (/** @type {any[]} */ tools) => ({ door: "server", file: null, tools });
  const tool = { address: "kit#tool-a", inputs: [], effect: "kit.a (read): reads", run: ["run", "kit#tool-a"] };
  const at = (/** @type {any} */ result) => envelope.adaptEnvelope("at", { exit: 0, refusal: null, result: Object.assign({ label: "tool", title: "A", file: "kit/SKILL.md", file_label: null, texts: [], tools: [tool] }, result), columns: {} }).result.entries[0];
  const lines = [["object", "kit#tool-a", "tool", "kit", "kit/SKILL.md", 5, 9, "A"], ["field", "kit#tool-a", "Effect", "kit.a (read): reads", 7]];
  const allowed = thingFacts.completeThing(at({ address: "kit#tool-a", gates: gates([{ tool: "kit#tool-a", gate: "allowed", since: "2027-03-04", subject: "kit#tool-a", cause: null }]) }), lines);
  const paragraphs = middle.renderToolTab(allowed, folderApp()).filter((/** @type {any} */ n) => n.tagName && String(n.tagName).toLowerCase() === "p");
  const said = paragraphs.map((/** @type {any} */ p) => textOf(p));
  const effectAt = said.indexOf(t("S.thing.effect", { effect: "kit.a (read): reads" }));
  assert.ok(effectAt >= 0, `no Effect: line: ${said.join(" | ")}`);
  assert.equal(said[effectAt + 1], t("S.gate.allowed", { date: localDate("2027-03-04"), subject: "kit#tool-a" }), "the gate does not stand under the Effect: line");
  const word = thingFacts.completeThing(at({ address: "kit#tool-a", gates: gates([{ tool: "kit#tool-a", gate: "terminal", since: null, subject: null, cause: null }]) }), lines);
  const shown = middle.renderToolTab(word, folderApp()).map((/** @type {any} */ n) => textOf(n));
  assert.ok(shown.includes("terminal"), `a gate the page has no sentence for is not shown as written: ${shown.join(" | ")}`);
  const none = thingFacts.completeThing(at({ address: "kit#tool-a", gates: null }), lines);
  assert.equal(withClass(el("div", {}, middle.renderToolTab(none, folderApp())), "gate-line").length, 0, "a gate drawn where the answer gives none");
  // The Text tab of a way of working: the sentence beside each tool of its card.
  const way = thingFacts.completeThing(at({ address: "kit", label: "way of working", title: "Kit", file: "kit/SKILL.md", texts: [{ address: "kit", nature: "instruction", file: "kit/SKILL.md", first: 1, last: 9, lines: 9, text: "# kit" }], gates: gates([{ tool: "kit#tool-a", gate: "allowance", since: null, subject: null, cause: "no allowance" }]) }), [["object", "kit", "way", ".", "kit/SKILL.md", 1, 9, "Kit"]]);
  const host = placedHost();
  try {
    host.appendChild(el("div", {}, text.renderTextTab(way, { facts: null }, folderApp())));
    assert.ok(textOf(host).includes(t("S.gate.allowance")), `the Text tab of a way of working does not say the gate of its tool: ${textOf(host).slice(0, 300)}`);
  } finally {
    host.parentNode.removeChild(host);
  }
});

// What a part holds comes from the facts, as the members of a part (program 5) say it: its parts, its rules and its
// ways of working with their counts, the ways followed only apart, its files of information. The tab lists each; no
// member is read that nothing gives.
test("thing-facts: a part holds its parts, rules, ways of working, ways followed only and files of information, and its tab lists them", async () => {
  const middle = await src("screens/thing-middle.js");
  const lines = [
    ["part", "kitchen", ".", "Kitchen", "", 1, 3],
    ["part", "kitchen/cellar", "kitchen", "Cellar", "", 1, 2],
    ["object", "kitchen#nuts", "rule", "kitchen", "kitchen/AGENTS.md", 7, 9, "Separate nut-free surface"],
    ["object", "kitchen/dinner", "way", "kitchen", "kitchen/AGENTS.md", 18, 22, "preparing the dinner"],
    ["object", "kitchen/tools", "way", "kitchen", "kitchen/tools/SKILL.md", 1, 9, ""],
    ["object", "kitchen/menu.md", "information", "kitchen", "kitchen/menu.md", 1, 9, ""],
    ["object", "kitchen/menu.md#soups", "information", "kitchen", "kitchen/menu.md", 3, 5, "Soups"],
    ["object", "reception/booking", "way", "reception", "reception/AGENTS.md", 1, 9, "a booking"],
    ["not-offered", "kitchen/tools"],
    ["delivered", "kitchen#nuts", "kitchen/dinner", "part"],
  ];
  const env = envelope.adaptEnvelope("at", { exit: 0, refusal: null, result: { address: "kitchen", label: "part", title: "Kitchen", file: "kitchen/AGENTS.md", file_label: null, texts: [] }, columns: {} });
  const entry = thingFacts.completeThing(env.result.entries[0], lines);
  assert.equal(entry.kind, "part");
  assert.deepEqual(entry.raw.parts, [["kitchen/cellar", "Cellar"]]);
  assert.deepEqual(entry.raw.rules, [["kitchen#nuts", "Separate nut-free surface", 1]]);
  assert.deepEqual(entry.raw.ways_of_working, [["kitchen/dinner", "preparing the dinner", 1]]);
  assert.deepEqual(entry.raw["followed-only"], [["kitchen/tools", ""]]);
  assert.deepEqual(entry.raw.information, [["kitchen/menu.md"]]);
  const drawn = middle.renderPartTab(entry, folderApp());
  assert.equal(drawn.filter((/** @type {any} */ n) => n.tagName && String(n.tagName).toLowerCase() === "section").length, 5, "the tab of the part lists five members");
  // A link names its thing by its title, and by its address where the title says another thing.
  const named = drawn.flatMap((/** @type {any} */ n) => tagged(n, "a")).map((/** @type {any} */ a) => a.getAttribute("title") || textOf(a));
  assert.deepEqual(named, ["kitchen/cellar", "kitchen#nuts", "kitchen/dinner", "kitchen/tools", "kitchen/menu.md"], "the links of the tab of the part, in the order of its sections");
});

// A print refused by this server alone stays a proposal the command line keeps; a verdict of the ratchet does not.
test("keptAtTerminal names the causes of refused that a terminal keeps, and no verdict of the ratchet", () => {
  assert.equal(write.keptAtTerminal("no permission"), true);
  assert.equal(write.keptAtTerminal("not through the server"), true);
  for (const cause of ["new fault", "also changed on the disk", "read-only", null]) assert.equal(write.keptAtTerminal(cause), false, String(cause));
});

// Studio speaks the interface of 2.0 only: no call of the page names a tool of the build (CONCEPTION 6.3).
test("no module of the page calls apply, apply_write, impact or packages", () => {
  const called = /callTool\(\s*"(apply|apply_write|impact|packages)"/;
  const offenders = sources.filter((/** @type {any} */ f) => called.test(f.text)).map((/** @type {any} */ f) => f.rel);
  assert.deepEqual(offenders, []);
  assert.deepEqual(envelope.READ_TOOLS, ["facts", "at", "find", "why", "check"]);
});

// The proposals of an extension are edits of the change language whose length fits their first word; `fetch`, which
// reaches the network, is refused.
test("an extension proposes set with several values and convert to heading or skill, never fetch", () => {
  const ok = extensions.isValidEditShape;
  assert.equal(ok(["set", "a", "Due", "2027-06-01", "words"]), true, "set with several values");
  assert.equal(ok(["set", "a"]), false);
  assert.equal(ok(["convert", "a", "heading"]), true);
  assert.equal(ok(["convert", "a", "skill"]), true);
  assert.equal(ok(["convert", "a", "file"]), false);
  assert.equal(ok(["write", "body", "a", "x"]), false, "write with the kind body");
  assert.equal(ok(["write", "rule", "a", "x"]), true);
  assert.equal(ok(["record", "a", 1]), false, "a value that is no string");
  const parsed = extensions.parseProposedChange('["set","a","Due","2027-06-01","x"]\n\n["convert","b","skill"]\n', "note");
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.edits.map((e) => e.raw), [["set", "a", "Due", "2027-06-01", "x"], ["convert", "b", "skill"]]);
  assert.deepEqual(extensions.parseProposedChange('["fetch","p","file:///x","v1"]').code, "fetch");
  assert.deepEqual(extensions.parseProposedChange("not json").code, "change");
  assert.deepEqual(extensions.parseProposedChange("  \n").code, "change");
});

// ---------------------------------------------------------------------------------------------------------------
// Regions: each part of the page drawn alone

render.declareRegions("unit.a", "unit.parent", "unit.child", "unit.gone", "unit.focus");

test("a region invalidated twice is drawn once in the next frame, and its host holds what it returns", () => {
  const frames = [];
  globalThis.requestAnimationFrame = (fn) => frames.push(fn);
  globalThis.cancelAnimationFrame = () => {};
  try {
    let draws = 0;
    const host = placedHost();
    render.defineRegion("unit.a", host, () => { draws++; return [el("span", {}, "one"), null, [el("span", {}, "two")]]; });
    render.invalidate("unit.a");
    render.invalidate("unit.a");
    assert.equal(frames.length, 1, "two invalidations asked for two frames");
    assert.equal(draws, 0, "a region is drawn before its frame");
    frames[0]();
    assert.equal(draws, 1, "the region is not drawn once");
    assert.equal(textOf(host), "onetwo", "the host does not hold what the region returned");
    render.invalidate("unit.a");
    render.redraw("unit.a");
    assert.equal(draws, 2, "redraw draws before it returns, once");
  } finally {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  }
});

test("a name no module declared throws, in invalidate as in a definition", () => {
  assert.throws(() => render.invalidate("unit.misspelt"), /no region is named "unit\.misspelt": declare it with declareRegions/);
  assert.throws(() => render.defineRegion("unit.misspelt", placedHost(), () => null), /declare it with declareRegions/);
});

test("a region whose host left the document is not drawn, and is forgotten", () => {
  let draws = 0;
  const host = placedHost();
  render.defineRegion("unit.gone", host, () => { draws++; return "x"; });
  doc.body.removeChild(host);
  render.redraw("unit.gone");
  assert.equal(draws, 0, "a detached host is drawn");
  doc.body.appendChild(host);
  render.redraw("unit.gone");
  assert.equal(draws, 0, "a region forgotten once its host left is drawn again");
});

test("a region drawn by its parent in a flush is not drawn a second time by that flush", () => {
  const counts = { parent: 0, child: 0 };
  const host = placedHost();
  let child = null;
  render.defineRegion("unit.parent", host, () => {
    counts.parent++;
    child = render.region("unit.child", el("div", {}), () => { counts.child++; return "c" + counts.child; });
    return child;
  });
  render.redraw("unit.parent");
  assert.deepEqual(counts, { parent: 1, child: 1 });
  const firstChild = child;
  render.redraw("unit.parent", "unit.child");
  assert.deepEqual(counts, { parent: 2, child: 2 }, "the child was drawn twice in one flush");
  assert.equal(firstChild.isConnected, false, "the old host of the child stays in the document");
  render.redraw("unit.child");
  assert.deepEqual(counts, { parent: 2, child: 3 }, "the child is not drawn alone in its new host");
  assert.equal(textOf(host), "c3");
});

// The control that had the focus is found again after its region is drawn, by its data-el and its rank.
test("the control with the focus keeps it through a redraw of its region, by its data-el and rank", () => {
  const host = placedHost();
  render.defineRegion("unit.focus", host, () => [el("button", { "data-el": "unit-btn" }, "a"), el("button", { "data-el": "unit-btn" }, "b")]);
  render.redraw("unit.focus");
  host.childNodes[1].focus();
  const before = doc.activeElement;
  render.redraw("unit.focus");
  assert.notEqual(doc.activeElement, before, "the region was not drawn again");
  assert.equal(doc.activeElement, host.childNodes[1], "the focus is not on the second button drawn again");
  doc.activeElement = doc.body;
});

// A key of the fragment that only changes how the screen draws what it holds redraws regions and calls no load; a
// change of route, a screen not loaded and a failure waiting for a retry load.
test("drawOnlyRegions names the regions of the keys a screen draws, and null for a change that needs a load", () => {
  assert.deepEqual(navigation.changedKeys({ a: "1", b: "2" }, { a: "1", b: "3", c: "4" }), ["b", "c"]);
  assert.deepEqual(navigation.changedKeys(null, {}), []);
  navigation.configureNavigation({ viewRegions: (keys) => folder.folderScreen.viewRegions(keys, app), onDrawChange: () => {}, load: async () => {} });
  const keep = { screenState: app.screenState, networkError: app.networkError };
  try {
    app.screenState = { activeView: null };
    app.networkError = null;
    assert.deepEqual(navigation.drawOnlyRegions(["theme"]), []);
    assert.deepEqual(navigation.drawOnlyRegions(["theme", "lang"]), []);
    assert.deepEqual(navigation.drawOnlyRegions(["filter"]), ["folder.ways", "folder.count", "folder.results"]);
    assert.deepEqual(navigation.drawOnlyRegions(["sort"]), ["folder.results"]);
    assert.equal(navigation.drawOnlyRegions(["at"]), null, "a key the load reads draws regions alone");
    assert.equal(navigation.drawOnlyRegions(["filter", "view"]), null);
    app.screenState = { activeView: { id: "v" } };
    assert.deepEqual(navigation.drawOnlyRegions(["filter"]), ["view.rows"]);
    app.screenState = null;
    assert.deepEqual(navigation.drawOnlyRegions(["theme"]), [], "the theme waits for a screen");
    assert.equal(navigation.drawOnlyRegions(["filter"]), null, "a screen that has not loaded draws regions");
    app.screenState = {};
    app.networkError = { kind: "network" };
    assert.equal(navigation.drawOnlyRegions(["filter"]), null, "a failure waiting for a retry draws regions");
  } finally {
    Object.assign(app, keep);
  }
});

// The load of the Folder reads none of the keys that only change how it draws: with or without them it makes the
// same calls with the same arguments.
test("the Folder loads with the same calls whatever its layout, part, kinds, lacks, show, filter and sort", async () => {
  const server = stubServer((tool) => {
    if (tool === "check") return envelopeOf({ findings: [], remarks: [], due: [] });
    if (tool === "find") return envelopeOf({ rows: [["reception", "part", "Reception", null, null, []]] }, { columns: { rows: ["address", "label", "title", "when", "state", "matched"] } });
    if (tool === "facts") return envelopeOf({ lines: [] });
    throw new Error("the Folder called " + tool);
  });
  const keep = { params: app.params, tools: app.tools };
  try {
    app.tools = new Set(["keep", "run"]);
    const callsFor = async (params) => {
      app.params = Object.assign({ on: "2027-05-20" }, params);
      app.deliveredFacts = { key: null, value: null };
      app.thingFacts = { key: null, value: null };
      server.calls.length = 0;
      await folder.loadFolderScreen(app);
      return JSON.stringify(server.calls);
    };
    const plain = await callsFor({});
    assert.ok(plain.includes('"check"') && plain.includes('"find"'), "the stub saw no call of the Folder");
    const keys = { layout: "table", part: "reception", kinds: "rule", lacks: "example", show: "open,legend", filter: "group", sort: "due" };
    for (const k of Object.keys(keys)) assert.ok(folder.folderScreen.viewRegions([k], app) !== null, `${k} is not drawn without a load`);
    assert.equal(await callsFor(keys), plain, "a key that only changes how the Folder draws is read by its load");
  } finally {
    server.restore();
    Object.assign(app, keep);
    app.screenState = null;
  }
});

// `find` with no word takes a kind: the full list is one call per kind of the facts, never cut, merged in ascending
// address in byte order, and the export records exactly these calls, since a recorded answer is found by its call.
test("the full list of things is one call of find per kind, merged by address, the calls the export records", async () => {
  assert.deepEqual(findAllModule.fullListCalls({}), exportModule.EXPORT_FIND_CALLS, "the export records other calls than the page makes");
  assert.deepEqual(findAllModule.fullListCalls({ part: "p", meta: ["k=v"] }).map((a) => a.kind), ["part", "rule", "way of working", "information", "tool"]);
  const rows = {
    part: [{ address: "a", label: "part", title: "A", when: null, state: null, matched: [] }],
    rule: [{ address: "a#z", label: "rule", title: "Z", when: null, state: null, matched: [] }],
    "way of working": [{ address: "B/w", label: "way of working", title: "W", when: "w", state: null, matched: [] }],
    information: [{ address: "a/i.md", label: "information", title: "a/i.md", when: null, state: null, matched: [] }],
    tool: [],
  };
  let refuse = null;
  // The facts give each card its part, its lines and what it is delivered (find-all.js, thingsWithFacts).
  const factsLines = [["object", "a#z", "rule", "a", "a/AGENTS.md", 3, 4, "Z"], ["object", "B/w", "way", "B", "B/w/SKILL.md", 1, 3, "w"], ["object", "a/i.md", "information", "a", "a/i.md", 1, 4, ""], ["delivered", "a#z", "B/w"], ["field", "a/i.md", "Due", "2027-01-05 pay", 2]];
  const server = stubServer((tool, args) => {
    if (tool === "facts") return envelopeOf({ lines: factsLines });
    if (tool !== "find") throw new Error("the full list called " + tool);
    if (args.kind === refuse) return { exit: 2, refusal: { code: "R02", cause: "names nothing", message: "No such part.", argument: "p" }, result: null };
    return envelopeOf({ rows: rows[args.kind] });
  });
  try {
    app.deliveredFacts = { key: null, value: null };
    const res = await findAllModule.findAll(app.rpcCtx(), {});
    assert.deepEqual(server.calls.filter(([tool]) => tool === "find").map(([, args]) => [args.kind, args.limit, Object.keys(args).filter((k) => k !== "root").length]), [["part", 1000000, 2], ["rule", 1000000, 2], ["way of working", 1000000, 2], ["information", 1000000, 2], ["tool", 1000000, 2]]);
    assert.equal(res.envelope.ok, true);
    assert.deepEqual(res.envelope.result.hits.map((h) => h.address), ["B/w", "a", "a#z", "a/i.md"], "the merged list is not in byte order of address");
    assert.deepEqual(res.envelope.result.rows.map((r) => r.address), ["B/w", "a", "a#z", "a/i.md"]);
    assert.deepEqual(res.envelope.result.hits.map((h) => [h.address, h.part, h.lines, h.delivered, h.due]), [["B/w", "B", 3, 1, null], ["a", "a", null, null, null], ["a#z", "a", 2, 1, null], ["a/i.md", "a", 4, null, "2027-01-05"]]);
    refuse = "information";
    const refused = await findAllModule.findAll(app.rpcCtx(), { part: "p" });
    assert.equal(refused.envelope.ok, false, "a refused call left a shorter list");
    assert.equal(refused.envelope.refusal.code, "R02");
  } finally {
    server.restore();
  }
});

// A server in place of `fetch` that holds every answer until `answerAll()`: `sent` lists the requests unanswered, and
// a call whose arguments hold `fail` gets no answer of the program. `restore()` puts back `fetch` and the baseline.
function heldServer() {
  /** @type {Array<{ tool: string, args: Record<string, any>, id: number, resolve: (v: unknown) => void, reject: (e: Error) => void }>} */
  const sent = [];
  const before = globalThis.fetch;
  const keptBaseline = Object.assign({}, app.baseline);
  globalThis.fetch = /** @type {typeof fetch} */ (/** @type {unknown} */ ((/** @type {unknown} */ url, /** @type {{ body: string }} */ init) => {
    const body = JSON.parse(init.body);
    return new Promise((resolve, reject) => {
      sent.push({ tool: body.params.name, args: body.params.arguments, id: body.id, resolve, reject });
    });
  }));
  const answerAll = () => {
    for (const r of sent.splice(0)) {
      if (r.args.fail) r.reject(new Error("refused"));
      else r.resolve({ ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: r.id, result: { structuredContent: envelopeOf({ rows: [], findings: [] }) } }) });
    }
  };
  const restore = () => {
    globalThis.fetch = before;
    app.baseline = keptBaseline;
  };
  return { sent, answerAll, restore };
}
const turn = () => new Promise((r) => setTimeout(r, 0));

// The server answers one call at a time: a read asked again while the same read waits takes its answer, so a route
// that a newer one supersedes does not double the queue of the newer one (H88: the Record tab of the journey rich
// waited behind two rounds of the index of the Folder). Another argument or folder is another read, and a failure
// reaches every caller that shared the request.
test("a read asked again while the same read waits shares its request and its answer or failure; other arguments or another folder are sent", async () => {
  const server = heldServer();
  const ctx = { token: "", root: "" };
  try {
    const a = rpc.callTool("find", { kind: "part", limit: 1000000 }, ctx);
    const b = rpc.callTool("find", { kind: "part", limit: 1000000 }, ctx);
    const other = rpc.callTool("find", { kind: "rule", limit: 1000000 }, ctx);
    const otherRoot = rpc.callTool("find", { kind: "part", limit: 1000000 }, { token: "", root: "B" });
    await turn();
    assert.deepEqual(server.sent.map((r) => [r.tool, r.args.kind, r.args.folder || ""]), [["find", "part", ""], ["find", "rule", ""], ["find", "part", "B"]], "the same read asked twice while it waits was sent twice, or another read was not sent");
    server.answerAll();
    const [ra, rb] = await Promise.all([a, b, other, otherRoot]);
    assert.equal(ra.envelope.ok, true);
    assert.deepEqual(rb.envelope, ra.envelope, "the read that shared a request got another answer");
    const failA = rpc.callTool("find", { kind: "tool", fail: true }, ctx);
    const failB = rpc.callTool("find", { kind: "tool", fail: true }, ctx);
    await turn();
    assert.equal(server.sent.length, 1);
    server.answerAll();
    const ends = await Promise.allSettled([failA, failB]);
    assert.deepEqual(ends.map((e) => e.status), ["rejected", "rejected"], "a failed request did not reach every read that shared it");
  } finally {
    server.restore();
  }
});

// Only a read that waits is shared: a read asked once the same read answered or failed, after a call that is not a
// read (a write), or after a Reload is sent, never given an answer the server computed before it.
test("a read asked after the same read ended, after a write or after a Reload is sent anew", async () => {
  const server = heldServer();
  const ctx = { token: "", root: "" };
  try {
    for (const args of [{}, { fail: true }]) {
      const first = rpc.callTool("check", args, ctx).catch(() => {});
      await turn();
      server.answerAll();
      await first;
      const again = rpc.callTool("check", args, ctx).catch(() => {});
      await turn();
      assert.equal(server.sent.length, 1, `a read asked after the same read ${args.fail ? "failed" : "answered"} was not sent: an answer was kept past its request`);
      server.answerAll();
      await again;
    }
    const waiting = rpc.callTool("check", {}, ctx);
    rpc.callTool("keep", {}, ctx).catch(() => {});
    const afterWrite = rpc.callTool("check", {}, ctx);
    await turn();
    assert.deepEqual(server.sent.map((r) => r.tool), ["check", "keep", "check"], "a read asked after a write took the answer of a read that the write followed");
    server.answerAll();
    await Promise.all([waiting, afterWrite]);
    const beforeReload = rpc.callTool("check", {}, ctx);
    rpc.forgetReadsInFlight();
    const afterReload = rpc.callTool("check", {}, ctx);
    await turn();
    assert.equal(server.sent.length, 2, "a read asked after a Reload took the answer of a read asked before it");
    server.answerAll();
    await Promise.all([beforeReload, afterReload]);
  } finally {
    server.restore();
  }
});

// A way of working that is followed only is no row of `find`: the Folder makes its card from the facts, in its place
// by address, with the mark `followedOnly`, and a view keeps it by the part the view is limited to.
test("the Folder draws a card for each way of working followed only, from its object line, kept by the part of a view", async () => {
  const server = stubServer((tool, args) => {
    if (tool === "check") return envelopeOf({ findings: [], remarks: [], due: [] });
    if (tool === "find") return envelopeOf({ rows: args.kind === "way of working" ? [{ address: "kitchen/cook", label: "way of working", title: "Cook", when: "cook", state: null, matched: [] }] : [] });
    if (tool === "facts" && args.relations.includes("not-offered")) return envelopeOf({ lines: [["not-offered", "kitchen/bake"], ["not-offered", "hall/greet"]] });
    if (tool === "facts" && args.relations.includes("object")) {
      return envelopeOf({ lines: [["object", "kitchen/bake", "way", "kitchen", "kitchen/bake/SKILL.md", 1, 9, "bake bread"], ["object", "hall/greet", "way", "hall", "hall/greet/SKILL.md", 1, 4, ""], ["delivered", "kitchen#hot", "kitchen/bake"]] });
    }
    if (tool === "facts") return envelopeOf({ lines: [] });
    throw new Error("the Folder called " + tool);
  });
  const keep = { params: app.params, tools: app.tools, config: app.config, cachedThings: app.cachedThings };
  try {
    app.tools = new Set(["keep", "run"]);
    app.params = { on: "2027-05-20" };
    app.deliveredFacts = { key: null, value: null };
    const state = await folder.loadFolderScreen(app);
    assert.equal(state.error, null, JSON.stringify(state.error));
    const hits = folderModel.thingsOf(state.findEnv);
    assert.deepEqual(hits.map((h) => [h.address, Boolean(h.followedOnly)]), [["hall/greet", true], ["kitchen/bake", true], ["kitchen/cook", false]]);
    const bake = hits.find((h) => h.address === "kitchen/bake");
    assert.deepEqual([bake.kind, bake.part, bake.description, bake.delivered, bake.lines, bake.examples, bake.findings, bake.due], ["way of working", "kitchen", "bake bread", 1, null, null, null, null]);
    assert.equal(hits.find((h) => h.address === "hall/greet").description, null);
    app.config = { views: [{ id: "k", where: { part: "kitchen" } }] };
    app.params = { on: "2027-05-20", view: "k" };
    server.calls.length = 0;
    const viewed = await folder.loadFolderScreen(app);
    assert.deepEqual(folderModel.thingsOf(viewed.findEnv).map((h) => h.address), ["kitchen/bake", "kitchen/cook"], "a card outside the part of the view was kept");
    assert.ok(server.calls.filter(([name]) => name === "find").every(([, args]) => args.part === "kitchen" && !("all" in args)), "a call of the view lost its part");
  } finally {
    server.restore();
    Object.assign(app, keep);
    app.screenState = null;
  }
});

// The examples and the users of each card come from the facts of a thing (program 5.4, 5.11): the `tests` edges that
// name a way of working, the `example` lines of a tool, and the `uses` lines on a thing or on a row of a table.
const COUNTED_ROWS = {
  part: [{ address: "w", label: "part", title: "W", when: null, state: null, matched: [] }],
  rule: [{ address: "w#r", label: "rule", title: "R", when: null, state: null, matched: [] }],
  "way of working": [{ address: "w/a", label: "way of working", title: "A", when: "a", state: null, matched: [] }, { address: "w/b", label: "way of working", title: "B", when: "b", state: null, matched: [] }],
  information: ["a.md", "b.md", "notes.md"].map((address) => ({ address, label: "information", title: address, when: null, state: null, matched: [] })).concat([{ address: "prices.md#rates", label: "table", title: "Rates", when: null, state: null, matched: [] }]),
  tool: [{ address: "w/a#tool-x", label: "tool", title: "X", when: null, state: null, matched: [] }, { address: "w/b#tool-y", label: "tool", title: "Y", when: null, state: null, matched: [] }],
};
const COUNTED_OBJECTS = [
  ["object", "w/a", "way", "w", "w/a/SKILL.md", 1, 9, "a"],
  ["object", "w/b", "way", "w", "w/b/SKILL.md", 1, 9, "b"],
  ["object", "w/c", "way", "w", "w/c/SKILL.md", 1, 9, "c"],
  ["object", "w/a#tool-x", "tool", "w", "w/a/SKILL.md", 5, 9, "X"],
  ["object", "w/b#tool-y", "tool", "w", "w/b/SKILL.md", 5, 9, "Y"],
];
const COUNTED_THING_LINES = COUNTED_OBJECTS.concat([
  ["edge", "examples.md#3", "tests", "w/a"],
  ["edge", "examples.md#4", "tests", "w/a"],
  ["example", "w/a#tool-x[7]", "tool", "w", "w/a/SKILL.md", 7, "1", "2"],
  ["uses", "w/a", "w/c"],
  ["uses", "w/a", "notes.md"],
  ["uses", "w/b", "notes.md"],
  ["uses", "w/a", "notes.md"],
  ["uses", "w/b", "prices.md#rates[club]"],
  ["uses", "w/a", "w/a#tool-x"],
]);
/** A server for the Folder whose call of the facts of a thing gives `ofThing(args)`. @param {(args: any) => any} ofThing */
const countedServer = (ofThing) => stubServer((tool, args) => {
  if (tool === "check") return envelopeOf({ findings: [], remarks: [], due: [] });
  if (tool === "find") return envelopeOf({ rows: /** @type {any} */ (COUNTED_ROWS)[args.kind] || [] });
  if (tool !== "facts") throw new Error("the Folder called " + tool);
  if (args.relations.includes("edge")) return ofThing(args);
  if (args.relations.includes("object")) return envelopeOf({ lines: COUNTED_OBJECTS });
  if (args.relations.includes("not-offered")) return envelopeOf({ lines: [["not-offered", "w/c"]] });
  return envelopeOf({ lines: [] });
});
/** The Folder loaded by `server`, in a fresh cache of the facts. @param {any} params */
async function countedFolder(params) {
  app.params = Object.assign({ on: "2027-05-20" }, params);
  app.deliveredFacts = { key: null, value: null };
  app.thingFacts = { key: null, value: null };
  const state = await folder.loadFolderScreen(app);
  assert.equal(state.error, null, JSON.stringify(state.error));
  return state;
}
const keepApp = () => ({ params: app.params, tools: app.tools, config: app.config, cachedThings: app.cachedThings, screen: app.screen, screenState: app.screenState, fragmentWarnings: app.fragmentWarnings });
/** The chip `Without example` of a drawn Folder, or undefined. @param {any} state @param {any} params */
const lacksChipOf = (/** @type {any} */ state, /** @type {any} */ params) => all(folder.renderFolderScreen(state, folderApp({ params })), (/** @type {any} */ n) => n.getAttribute("data-chip") === "lacks:example")[0];

test("the cards carry examples (the tests edges of a way of working, the example rows of a tool) and used_by; another kind keeps null", async () => {
  const server = countedServer(() => envelopeOf({ lines: COUNTED_THING_LINES }));
  const keep = keepApp();
  try {
    app.tools = new Set(["keep", "run"]);
    const state = await countedFolder({});
    const cards = new Map(folderModel.thingsOf(state.findEnv).map((/** @type {any} */ h) => [h.address, [h.examples, h.used_by]]));
    assert.deepEqual(Object.fromEntries(cards), {
      "a.md": [null, []],
      "b.md": [null, []],
      "notes.md": [null, [["w/a"], ["w/b"]]],
      "prices.md#rates": [null, [["w/b"]]],
      w: [null, null],
      "w#r": [null, null],
      "w/a": [2, null],
      "w/a#tool-x": [1, [["w/a"]]],
      "w/b": [0, null],
      "w/b#tool-y": [0, []],
      "w/c": [null, [["w/a"]]],
    });
    assert.equal(folderModel.countsRead(state.findEnv), true);
    assert.ok(server.calls.some(([tool, args]) => tool === "facts" && JSON.stringify(args.relations) === JSON.stringify(thingFacts.THING_RELATIONS)), "the Folder did not make the call of the facts of a thing");
  } finally {
    server.restore();
    Object.assign(app, keep);
    app.screenState = null;
  }
});

test("thing facts refused or not recorded: every card keeps null, the list stands, the chip is absent", async () => {
  const server = countedServer(() => ({ exit: 4, refusal: { code: "R04", cause: "not read", message: "Not read.", argument: null }, result: null }));
  const keep = keepApp();
  const block = el("script", { id: "recorded", type: "application/json" });
  try {
    app.tools = new Set(["keep", "run"]);
    const refused = await countedFolder({});
    const countedTotal = Object.values(COUNTED_ROWS).reduce((n, rows) => n + rows.length, 0) + 1; // +1 for not-offered w/c
    const hits = folderModel.thingsOf(refused.findEnv);
    assert.equal(hits.length, countedTotal, "a refused read of the facts of a thing shortened the list");
    assert.ok(hits.every((/** @type {any} */ h) => h.examples === null && h.used_by === null), "a card holds a count that was not read");
    assert.equal(folderModel.countsRead(refused.findEnv), false);
    assert.equal(lacksChipOf(refused, {}), undefined, "the chip stands with no count read");
    server.restore();
    // An export that recorded every call of the Folder but that of the facts of a thing.
    const entries = /** @type {any[]} */ ([["check", {}, { structuredContent: envelopeOf({ findings: [], remarks: [], due: [] }) }]]).concat(findAllModule.fullListCalls({}).map((/** @type {any} */ args) => ["find", args, { structuredContent: envelopeOf({ rows: /** @type {any} */ (COUNTED_ROWS)[args.kind] }) }]), [
      ["check", { packages: true }, { structuredContent: envelopeOf({ packages: [] }) }],
      ["facts", { relations: ["delivered", "field", "object"] }, { structuredContent: envelopeOf({ lines: COUNTED_OBJECTS }) }],
      ["facts", { relations: ["not-offered"] }, { structuredContent: envelopeOf({ lines: [["not-offered", "w/c"]] }) }],
    ]);
    block.textContent = JSON.stringify(entries);
    /** @type {any} */ (doc).body.appendChild(block);
    assert.equal(recorded.initRecordedData(), true);
    const exported = await countedFolder({});
    const shown = folderModel.thingsOf(exported.findEnv);
    assert.equal(shown.length, countedTotal, "an export without the facts of a thing shortened the list");
    assert.ok(shown.every((/** @type {any} */ h) => h.examples === null && h.used_by === null), "an export card holds a count that was not recorded");
    assert.equal(lacksChipOf(exported, {}), undefined, "the chip stands in an export with no count");
  } finally {
    server.restore();
    if (block.parentNode) block.parentNode.removeChild(block);
    recorded.initRecordedData();
    Object.assign(app, keep);
    app.screenState = null;
  }
});

test("lacks=example keeps the entries whose examples is 0 in zones 2 and 4, never a null", async () => {
  const server = countedServer(() => envelopeOf({ lines: COUNTED_THING_LINES }));
  const keep = keepApp();
  try {
    app.tools = new Set(["keep", "run"]);
    const state = await countedFolder({ lacks: "example" });
    const things = folderModel.thingsOf(state.findEnv);
    const ways = things.filter(folderModel.isWay).filter(folderFilter.folderMatcher({ params: { lacks: "example" }, titles: {}, counted: true })).map((/** @type {any} */ x) => x.address);
    assert.deepEqual(ways, ["w/b"], "zone 2 under lacks=example");
    const others = things.filter((/** @type {any} */ x) => !folderModel.isWay(x));
    assert.deepEqual(folderFilter.visibleThings(others, { params: { lacks: "example" }, titles: {} }, true).map((/** @type {any} */ x) => x.address), ["w/b#tool-y"], "zone 4 under lacks=example");
    assert.equal(folderFilter.visibleThings(others, { params: { lacks: "example" }, titles: {} }, false).length, others.length, "without counts the key kept less than everything");
    const chip = lacksChipOf(state, { lacks: "example" });
    assert.ok(chip, "no chip Without example");
    assert.equal(textOf(chip), t("S.folder.lacks_example", { n: 2 }));
    assert.equal(chip.getAttribute("aria-pressed"), "true");
    assert.equal(textOf(lacksChipOf(state, { part: "w", lacks: "" })), t("S.folder.lacks_example", { n: 2 }), "the chip does not count in the part chosen");
    assert.equal(lacksChipOf(state, { part: "x" }), undefined, "the chip stands in a part with no thing to count");
    assert.ok(folder.folderScreen.viewRegions(["lacks"], app) !== null, "lacks is not drawn without a load");
    app.screen = "folder";
    app.screenState = state;
    app.fragmentWarnings = [];
    assert.deepEqual(folderModel.unreadKeys(app), [], "a key acted on is said not understood");
    app.screenState = Object.assign({}, state, { findEnv: Object.assign({}, state.findEnv, { result: Object.assign({}, state.findEnv.result, { counted: false }) }) });
    assert.deepEqual(folderModel.unreadKeys(app), ["lacks=example"], "lacks=example with no count read is not said at the top");
    assert.ok(textOf(el("div", {}, banners.renderBanners(app))).includes("lacks=example"));
    assert.deepEqual(parseFragment("#folder&lacks=example").params.lacks, "example");
    assert.deepEqual(parseFragment("#folder&lacks=tool").warnings, ["lacks=tool"]);
    assert.equal(serializeFragment("folder", { kinds: "rule", lacks: "example", layout: "table" }), "#folder&kinds=rule&lacks=example&layout=table");
  } finally {
    server.restore();
    Object.assign(app, keep);
  }
});

test("the sort examples puts null after every number", () => {
  const things = [
    { address: "a", examples: null, delivered: 2, findings: null },
    { address: "b", examples: 3, delivered: null, findings: 1 },
    { address: "c", examples: 0, delivered: 0, findings: 4 },
    { address: "d", examples: 1, delivered: null, findings: null },
  ];
  const order = (/** @type {string} */ sort) => folderFilter.sortThings(things, sort).map((/** @type {any} */ x) => x.address);
  assert.deepEqual(order("examples"), ["c", "d", "b", "a"]);
  assert.deepEqual(order("delivered"), ["c", "a", "b", "d"]);
  assert.deepEqual(order("-findings"), ["c", "b", "a", "d"]);
});

// ---------------------------------------------------------------------------------------------------------------
// Components drawn into the fake document

// Enter acts on a summary or a focused button (Write does not receive initial focus) and is blocked anywhere else.
test("blocksEnter lets Enter act on a summary or focused button and blocks it anywhere else", () => {
  const node = (tag, dataEl) => { const n = doc.createElement(tag.toUpperCase()); if (dataEl) n.setAttribute("data-el", dataEl); return n; };
  assert.equal(confirmSheet.blocksEnter(node("summary")), false);
  assert.equal(confirmSheet.blocksEnter(node("button", "confirm-btn-batch")), false);
  assert.equal(confirmSheet.blocksEnter(node("button", "confirm-btn-write")), false);
  assert.equal(confirmSheet.blocksEnter(node("input")), true);
  assert.equal(confirmSheet.blocksEnter(node("div")), true);
  assert.equal(confirmSheet.blocksEnter(null), true);
});

// One Cancel, at the foot; a close button without words at the top, named Close; Write the one filled button.
test("the sheet You confirm has one Cancel, a close button named Close, and Write as its one filled button", async () => {
  const sheet = {
    title: "a.md",
    witness: DIGEST,
    previewWrites: [["a.md", "changed"]],
    diffFiles: [{ path: "a.md", hunks: buildHunks("x\ny", "x\nz", 1).hunks }],
    readonlyCmd: null,
    onKeepInBatch: () => {},
    onConfirm: () => {},
  };
  const root = confirmSheet.renderConfirmSheet(sheet, app);
  const dialog = byDataEl(root, "confirm-sheet")[0];
  assert.equal(dialog.getAttribute("role"), "dialog");
  assert.equal(dialog.getAttribute("aria-modal"), "true");
  const buttons = tagged(root, "button");
  assert.equal(buttons.filter((b) => textOf(b) === t("S.confirm.cancel")).length, 1, "the sheet has not one Cancel");
  const close = byDataEl(root, "confirm-sheet-close")[0];
  assert.equal(close.getAttribute("aria-label"), t("S.chrome.close"));
  assert.equal(findAll(close, (n) => n.tagName && n.tagName.toLowerCase() === "svg").length, 1, "the close button draws the close icon");
  assert.equal(all(close, (n) => n.getAttribute("aria-hidden") === "true").length, 1, "the glyph of the close button is said");
  assert.deepEqual(withClass(root, "btn-primary").map((b) => b.getAttribute("data-el")), ["confirm-btn-write"]);
  assert.equal(byDataEl(root, "diff-hunk-discard").length, 0, "the sheet draws a hunk that can be discarded");
  // O1-T10: initial focus lands on diff-root (never on confirm-btn-write).
  const diffRoot = byDataEl(root, "diff-root")[0];
  assert.ok(diffRoot && diffRoot.getAttribute("tabindex") === "-1", "diff-root must be programmatically focusable for initial focus");
  doc.body.appendChild(root);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(doc.activeElement, diffRoot, "initial focus of ConfirmSheet must land on diff-root, not Write");
  doc.body.removeChild(root);
  assert.ok(textOf(root).includes(DIGEST), "the witness is not in the sheet");
  assert.equal(confirmSheet.renderConfirmSheet(null, app), null);
});

// A hunk is accepted as it is drawn: its one control, Discard, is outlined, and the one filled button of Change stays
// Write...; the eye is helped by marks inside a pair of lines.
test("DocumentDiff draws marks inside a pair of lines, one outlined Discard per hunk, and never a filled button", { holds: ['B1.M21'] }, () => {
  const two = buildHunks("a\nb\nc\nd\ne\nf\ng\nh", "a\nB\nc\nd\ne\nf\ng\nH", 1).hunks;
  const discarded = [];
  const root = documentDiff.renderDocumentDiff({ files: [{ path: "a.md", hunks: two }, { path: "b.md", hunks: buildHunks("Send it before Friday.", "Send it well before Friday.", 1).hunks }], interactive: true, hunkDiscard: true, onDiscard: (k) => discarded.push(k) });
  assert.equal(byDataEl(root, "diff-hunk").length, 3);
  assert.equal(byDataEl(root, "diff-hunk-discard").length, 3, "a hunk has not one Discard");
  // Discard all is a button of the row of the change (screens/change.js), never of the difference.
  assert.equal(byDataEl(root, "diff-discard-all").length, 0);
  assert.equal(all(root, (n) => n.classList.contains("btn-primary") || n.classList.contains("btn-danger")).length, 0, "a control of DocumentDiff is filled");
  assert.ok(!/accept/i.test(textOf(root)), "a hunk carries an Accept");
  const marks = withClass(root, "diff-mark");
  assert.ok(marks.length >= 2 && marks.some((m) => textOf(m) === "well "), "no mark of what differs inside a pair of lines");
  byDataEl(root, "diff-hunk-discard")[1].click();
  assert.deepEqual(discarded, ["a.md#1"]);
  assert.equal(byDataEl(documentDiff.renderDocumentDiff({ files: [{ path: "a.md", hunks: two }], interactive: false }), "diff-hunk-discard").length, 0);
  assert.equal(textOf(documentDiff.renderDocumentDiff({ files: [{ path: "INDEX.md", hunks: [] }], pagesOnly: true })), t("S.diff.pages_only"));
  assert.equal(textOf(documentDiff.renderDocumentDiff({ files: [] })), t("S.diff.no_lines"));
});

// The tabs of Studio follow the WAI-ARIA pattern of tabs: one tab in the order of Tab, the selected one; the arrow
// keys wrap around, Home and End reach the ends, and the tab reached takes the focus and is selected.
test("a tab list holds one tab in the order of Tab, and its tabs move with the arrow keys, Home and End", () => {
  const log = [];
  const made = ["a", "b", "c"].map((id) => tabs.renderTab("t-" + id, id === "b", id, () => log.push("select " + id)));
  assert.deepEqual(made.map((n) => n.getAttribute("tabIndex")), ["-1", "0", "-1"], "only the selected tab is in the order of Tab");
  assert.deepEqual(made.map((n) => n.getAttribute("aria-selected")), ["false", "true", "false"]);
  assert.deepEqual(made.map((n) => n.getAttribute("id")), ["t-a", "t-b", "t-c"], "a tab has no id, so the render that its selection causes cannot give it the focus back");
  assert.deepEqual(made.map((n) => n.getAttribute("role")), ["tab", "tab", "tab"]);
  const list = tabs.renderTablist({ "data-el": "unit-tabs" }, ...made);
  assert.equal(list.getAttribute("role"), "tablist");
  assert.deepEqual(list.listeners.keydown, [tabs.moveBetweenTabs], "the tab list does not move with the keys");
  const press = (key, from) => {
    log.length = 0;
    let prevented = false;
    tabs.moveBetweenTabs({ key, target: made["abc".indexOf(from)], currentTarget: list, preventDefault: () => { prevented = true; } });
    return { focus: doc.activeElement.getAttribute("id"), log: log.join(", "), prevented };
  };
  doc.activeElement = doc.body;
  assert.deepEqual(press("ArrowRight", "b"), { focus: "t-c", log: "select c", prevented: true });
  assert.deepEqual(press("ArrowRight", "c"), { focus: "t-a", log: "select a", prevented: true });
  assert.deepEqual(press("ArrowLeft", "a"), { focus: "t-c", log: "select c", prevented: true });
  assert.deepEqual(press("Home", "c"), { focus: "t-a", log: "select a", prevented: true });
  assert.deepEqual(press("End", "a"), { focus: "t-c", log: "select c", prevented: true });
  assert.deepEqual(press("End", "c"), { focus: "t-c", log: "", prevented: true });
  doc.activeElement = doc.body;
  assert.deepEqual(press("Enter", "b"), { focus: null, log: "", prevented: false });
  assert.deepEqual(press("ArrowDown", "b").prevented, false);
  doc.activeElement = doc.body;
});

// A help button is named after the term it explains, not by its glyph `?`, and its note describes it.
test("a help button is named after its term and described by its note", () => {
  const wrap = helpTip.renderHelpTip("S.help.walk");
  const btn = tagged(wrap, "button")[0];
  const note = withClass(wrap, "help-tip-note")[0];
  assert.equal(btn.getAttribute("aria-label"), t("S.help.trigger_about", { term: t("S.help.walk_term") }));
  assert.notEqual(btn.getAttribute("aria-label"), t("S.help.trigger"));
  assert.equal(btn.getAttribute("aria-describedby"), note.getAttribute("id"));
  assert.equal(btn.getAttribute("aria-controls"), note.getAttribute("id"));
  assert.equal(textOf(note), t("S.help.walk"));
});

// The trigger of the pill legend names its panel while it is open, and only then: the panel exists only open.
test("the legend trigger controls its panel while open, and names no panel while closed", () => {
  const closed = pills.renderPillLegend({ params: {} });
  const trigger = byDataEl(closed, "pill-legend-trigger")[0];
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  assert.equal(trigger.hasAttribute("aria-controls"), false, "a closed trigger names a panel that is not drawn");
  assert.equal(byDataEl(closed, "pill-legend-panel").length, 0);
  const open = pills.renderPillLegend({ params: { show: "legend" } });
  const panel = byDataEl(open, "pill-legend-panel")[0];
  assert.equal(byDataEl(open, "pill-legend-trigger")[0].getAttribute("aria-controls"), panel.getAttribute("id"));
  assert.equal(byDataEl(open, "pill-legend-trigger")[0].getAttribute("aria-expanded"), "true");
});

// The group Do of the palette is made of the actions the screen offers now, and runs them.
test("the palette offers in Do the enabled actions of the screen shown, and runs the action itself", () => {
  const ran = [];
  actions.defineActions("unit-screen", (state) => [
    { id: "go", label: "Go there", run: () => ran.push("go " + state.n) },
    { id: "off", label: "Not now", enabled: false, run: () => ran.push("off") },
    null,
  ]);
  const keep = { screen: app.screen, screenState: app.screenState, cachedThings: app.cachedThings };
  try {
    app.screen = "unit-screen";
    app.screenState = { n: 1 };
    app.cachedThings = [];
    const doHint = t("S.palette.group.do");
    const fromScreen = palette.paletteOptions(app, "").filter((o) => o.hint === doHint && !/^do-(reload|light|dark|lang-|copy-link|legend)/.test(o.id));
    assert.deepEqual(fromScreen.map((o) => o.id), ["do-go"], "Do is not made of the enabled actions of the screen");
    // The option runs the action of the state as it is when chosen, never a button drawn before.
    palette.paletteOptions(app, "go there")[0].run();
    assert.deepEqual(ran, ["go 1"]);
    app.screenState = { n: 3 };
    palette.paletteOptions(app, "go there")[0].run();
    assert.equal(ran[ran.length - 1], "go 3", "the palette runs an action of an earlier state");
    app.screenState = null;
    assert.equal(palette.paletteOptions(app, "go there").length, 0, "a screen that loads offers actions");
  } finally {
    Object.assign(app, keep);
  }
});

test("a view keeps its rows by kind, part and meta, gives meta.<key> columns, and its filter looks in every column", () => {
  const things = [
    { address: "feedback/fb-1.md", kind: "file", part: "feedback", description: "Late dinner" },
    { address: "feedback/fb-2.md", kind: "file", part: "feedback", description: "Deposit unclear" },
    { address: "reception#r", kind: "rule", part: "reception", description: "Confirm in writing" },
    { address: "reception/sub#w", kind: "way of working", part: "reception/sub", description: "a group asks" },
  ];
  const meta = [
    { address: "feedback/fb-1.md", key: "status", value: "open" }, { address: "feedback/fb-1.md", key: "severity", value: "low" },
    { address: "feedback/fb-2.md", key: "status", value: "fixed" }, { address: "feedback/fb-1.md", key: "tag", value: "a" }, { address: "feedback/fb-1.md", key: "tag", value: "b" },
  ];
  const rows = folderFilter.filterThingsForView(things, { where: { meta: { status: "open" } } }, meta, {}, "");
  assert.deepEqual(rows.map((r) => r.address), ["feedback/fb-1.md"]);
  assert.equal(rows[0]["meta.severity"], "low");
  assert.equal(rows[0]["meta.tag"], "a, b");
  assert.deepEqual(folderFilter.filterThingsForView(things, { where: { kind: ["rule", "way of working"] } }, [], {}, "").map((r) => r.address), ["reception#r", "reception/sub#w"]);
  assert.deepEqual(folderFilter.filterThingsForView(things, { where: { part: "reception" } }, [], {}, "").map((r) => r.address), ["reception#r", "reception/sub#w"]);
  assert.deepEqual(folderFilter.filterThingsForView(things, {}, meta, {}, "LOW").map((r) => r.address), ["feedback/fb-1.md"], "the filter does not look in a meta column");
  assert.equal(folderFilter.filterThingsForView(things, { where: { kind: "rule" } }, [], { "reception#r": "Dates in writing" }, "")[0].title, "Dates in writing");
});

test("the Folder keeps a thing by its part, kinds and words, sorts it by its column, and lists kinds in the order of the work", () => {
  const things = [
    { address: "b#2", kind: "rule", part: "b", summary: "two", due: "2027-06-02", findings: 0, examples: 1 },
    { address: "a#1", kind: "way of working", part: "a/x", summary: "one group", due: "2027-06-01", findings: 2, examples: 3 },
    { address: "a", kind: "part", part: ".", summary: "A" },
    { address: "c", kind: "zebra", part: ".", summary: "" },
  ];
  const match = (params) => things.filter(folderFilter.folderMatcher({ params, titles: {} })).map((x) => x.address);
  assert.deepEqual(match({ part: "a" }), ["a#1"]);
  assert.deepEqual(match({ kinds: "rule,part" }), ["b#2", "a"]);
  assert.deepEqual(match({ filter: "GROUP" }), ["a#1"]);
  assert.deepEqual(match({ part: "." }), things.map((x) => x.address));
  assert.deepEqual(folderFilter.sortThings(things, "address").map((x) => x.address), ["a", "a#1", "b#2", "c"]);
  assert.deepEqual(folderFilter.sortThings(things, "due").map((x) => x.address), ["a#1", "b#2", "a", "c"]);
  assert.deepEqual(folderFilter.sortThings(things, "-findings").map((x) => x.address), ["a#1", "b#2", "a", "c"]);
  assert.deepEqual(folderFilter.visibleThings(things, { params: { kinds: "rule,way of working", sort: "examples" }, titles: {} }).map((x) => x.address), ["b#2", "a#1"]);
  assert.deepEqual(folderFilter.partsOf(things), ["a"]);
  assert.deepEqual(folderFilter.presentKinds(things), ["way of working", "rule", "part", "zebra"]);
  assert.deepEqual([...folderFilter.selectedKinds({ params: { kinds: "rule,,part" } })], ["rule", "part"]);
});

test("the rows of a view sort numbers by value and text by bytes, empty values last, equal rows in their order", () => {
  const rows = [{ k: "b", n: 10 }, { k: "", n: 2 }, { k: "a", n: 9 }, { k: "B", n: null }, { k: "a", n: 1, second: true }];
  assert.deepEqual(viewTable.sortViewRows(rows, { key: "n", desc: false }).map((r) => r.n), [1, 2, 9, 10, null]);
  assert.deepEqual(viewTable.sortViewRows(rows, { key: "k", desc: false }).map((r) => r.k + (r.second ? "2" : "")), ["B", "a", "a2", "b", ""]);
  assert.deepEqual(viewTable.sortViewRows(rows, { key: "k", desc: true }).map((r) => r.k + (r.second ? "2" : "")), ["b", "a", "a2", "B", ""]);
});

// An edit in words names the thing by its title, its address below; a new title says the old title.
test("an edit names its thing by its title, and a new title says the old one", () => {
  // The find adapter returns what it saw of each thing; rpc.js keeps it in app.seenDescriptions, as here.
  const found = envelope.adaptEnvelope("find", {
    ok: true,
    result: { rows: [{ address: "reception#confirm-dates-in-writing", label: "rule", title: "Confirm dates and cancellation terms in writing", when: null, state: null, matched: [] }] },
  });
  for (const [address, said] of found.result.seenDescriptions) app.seenDescriptions.set(address, said);
  const written = change.describeEdit({ op: "write", kind: "rule", address: "reception#confirm-dates-in-writing" }, {});
  assert.equal(written.title, "Confirm dates and cancellation terms in writing");
  assert.equal(written.target, "reception#confirm-dates-in-writing");
  const retitle = change.describeEdit({ op: "set_field", token: "title", address: "reception#confirm-dates-in-writing", values: ["Confirm dates in writing"] }, {});
  assert.ok(retitle.label.includes("Confirm dates and cancellation terms in writing"), `the old title is not the title of the thing: ${retitle.label}`);
  assert.ok(!retitle.label.includes("reception#"), `the old title is the address: ${retitle.label}`);
  assert.equal(change.describeEdit({ raw: ["set", "a", "title", "New"] }, { a: "Old" }).label, t("S.change.op.set_title_to", { old: "Old", new: "New" }));
  assert.equal(change.describeEdit(["move", "a", "b"], {}).label, t("S.change.op.raw"));
});

// Cmd-Backspace acts on the hunk that has the focus only while the focus is in DocumentDiff; in a field of Change it
// deletes text and discards nothing. No key accepts a hunk, which is accepted as it is drawn.
test("Cmd-Backspace discards a hunk only from inside DocumentDiff, and no key accepts one", { holds: ['B1.M21'] }, () => {
  const press = (key, inDiff) => {
    const state = { selectedHunk: "prices.md#0" };
    let prevented = false;
    const ev = { key, metaKey: true, ctrlKey: false, target: { closest: (sel) => (inDiff && sel === "[data-el='diff-root']" ? {} : null) }, preventDefault: () => { prevented = true; } };
    return { acted: change.handleChangeKeydown(ev, state, { rerender: () => {} }), prevented };
  };
  assert.deepEqual(press("Backspace", false), { acted: false, prevented: false }, "Cmd-Backspace outside DocumentDiff discards a hunk or is taken from the field");
  assert.deepEqual(press("y", true), { acted: false, prevented: false }, "Cmd-Y in DocumentDiff acts on a hunk");
  assert.deepEqual(press("Enter", true), { acted: false, prevented: false }, "Cmd-Enter in DocumentDiff acts on a hunk");
});

// A folder with no module is in its usual state: a notice, never the box of a refusal.
test("Try says R06 `no module` as a notice and never in the box of a refusal", () => {
  const state = tryModel.initialState(null, "");
  state.mode = "finder";
  state.error = { code: "R06", cause: "no module", message: "m", argument: "" };
  const drawn = el("div", {}, tryAnswer.renderAnswer(state, app));
  assert.equal(byDataEl(drawn, "try-no-module").length, 1);
  assert.equal(byDataEl(drawn, "refusal-box").length, 0, "no module is drawn as a refusal");
  assert.ok(textOf(drawn).includes(t("S.try.no_module_finder")));
  state.error = { code: "R06", cause: "other", message: "m", argument: "" };
  assert.equal(byDataEl(el("div", {}, tryAnswer.renderAnswer(state, app)), "refusal-box").length, 1);
});

// The fields of a tool send each value at its name, as the program reads values (I.5.10): a tool of several inputs
// is refused a value alone.
test("Try sends the value of each input field as <name>=<value>, an empty field sends nothing, and free lines go as typed", () => {
  const entry = { raw: { fields: [["Input", "recipient, text"], ["Input", "quote_id, text"]] } };
  assert.deepEqual(tryModel.runValues(entry, "client@example.org\nQ-2027-014"), ["recipient=client@example.org", "quote_id=Q-2027-014"]);
  assert.deepEqual(tryModel.runValues(entry, "\nQ-1"), ["quote_id=Q-1"]);
  // The whole text of a field is its value, a text that starts with the name of the input included (I.5.10).
  assert.deepEqual(tryModel.runValues(entry, "recipient=a@b.c\nQ-1"), ["recipient=recipient=a@b.c", "quote_id=Q-1"]);
  assert.deepEqual(tryModel.runValues(null, "note=hello\n\nx"), ["note=hello", "x"]);
});

// A tool that no line of the allowance file lists: the box says so and gives the line that whoever starts the server
// adds, as the program printed it.
test("Try says R06 `no allowance` with the line of the allowance file that would allow the tool", () => {
  const state = tryModel.initialState(null, "");
  const line = '["allow","/srv/shop","dispatch#tool-send-quote","2026-12-03",[["dispatch#tool-send-quote","sha256:' + "a".repeat(64) + '"]]]';
  const hint = "This cannot be granted from the conversation. Whoever starts the server adds this line to the allowance file: " + line;
  state.error = { code: "R06", cause: "no allowance", message: "m", argument: "dispatch#tool-send-quote", result: { effect: "mail.send: sends", hint } };
  const drawn = el("div", {}, tryAnswer.renderAnswer(state, app));
  assert.equal(byDataEl(drawn, "refusal-box").length, 1);
  assert.ok(textOf(drawn).startsWith(t("S.try.no_allowance", { effect: "mail.send: sends", line })), textOf(drawn));
  state.error = { code: "R06", cause: "no allowance", message: "m", argument: "x", result: { hint: null } };
  assert.ok(textOf(el("div", {}, tryAnswer.renderAnswer(state, app))).startsWith(t("S.refusal.R06.no_allowance")));
  // The answer of Part 1 (I.4.4, I.5.10): the result of the run kept, and the hint in the text of the entry run-refused.
  const kept = { tool: "dispatch#tool-send-quote", connector: null, inputs: [["to", "a"]], effect: "mail.send: sends", script: "s.mjs", closure: { files: 1, bytes: 9 }, digest: "sha256:" + "a".repeat(64), allowance: null, environment: null, env: [], executed: null, code: null, output: null, wrote: [], witness: null };
  state.error = { code: "R06", cause: "no allowance", message: "m", argument: "x", result: kept, next: [{ id: "run-refused", text: hint, call: null }] };
  assert.ok(textOf(el("div", {}, tryAnswer.renderAnswer(state, app))).startsWith(t("S.try.no_allowance", { effect: "mail.send: sends", line })));
  // A refusal of the clause with no line to add names the grant its Effect: line needs.
  state.error = { code: "R06", cause: "package tool", message: "m", argument: "x", result: { ...kept, effect: "mail.send (idempotent): sends" }, next: [{ id: "run-refused", text: "Only a line that names the tool.", call: null }] };
  assert.ok(textOf(el("div", {}, tryAnswer.renderAnswer(state, app))).startsWith(t("S.try.effect_refused", { effect: "mail.send (idempotent): sends", grant: "mail.send (external)" })));
  assert.deepEqual(["notes.write (local): w", "crm.look (read): r", "x.y: z", "x.y (attest): z", "(none)"].map(tryAnswer.grantOfEffect), ["notes.write (local)", "crm.look (read)", "x.y (external)", null, null]);
});

test("the documentation lists the documents of the language of the page, else English, and never a face of the guide", () => {
  const list = [
    { id: "en/start", group: "docs", lang: "en", title: "Start" },
    { id: "fr/start", group: "docs", lang: "fr", title: "Démarrer" },
    { id: "guide/AGENTS.md", group: "guide", title: "guide/AGENTS.md" },
    { id: "guide/how/INDEX.md", group: "guide", title: "guide/how/INDEX.md" },
    { id: "guide/how/write-a-rule.md", group: "guide", title: "guide/how/write-a-rule.md" },
    { id: "guide/kinds.md", group: "guide", title: "Kinds of things" },
  ];
  const ids = (lang, q) => docs.listedDocs({ docsList: list, lang, docsQuery: q || "" }).map((d) => d.id);
  assert.deepEqual(ids("fr"), ["fr/start", "guide/how/write-a-rule.md", "guide/kinds.md"]);
  assert.deepEqual(ids("de"), ["en/start", "guide/how/write-a-rule.md", "guide/kinds.md"]);
  assert.deepEqual(ids("en", " RULE "), ["guide/how/write-a-rule.md"]);
  assert.deepEqual(docs.listedDocs({ docsList: null, lang: "en", docsQuery: "" }), []);
  assert.equal(docs.docTitle(list[4]), "Write a rule");
  assert.equal(docs.docTitle(list[5]), "Kinds of things");
  assert.equal(docs.docTitle(list[1]), "Démarrer");
  assert.equal(docs.docTitle(null), "");
});

// ---------------------------------------------------------------------------------------------------------------
// The Folder drawn: To repair, its one filled button, and what an export withholds

const brokenFindings = [
  { level: "error", code: "E321", where: "vendor/AGENTS.md", message: "m", argument: "" },
  { level: "error", code: "E302", where: "reception/log.md:4", message: "m", argument: "group-booking" },
];
// The remark `page behind` of `check`, as envelope.js gives it: [kind, address, argument, message].
const pageBehind = (address, argument) => ({ kind: "page behind", address, argument, message: "m" });
const folderApp = (extra) => Object.assign(Object.create(app), { tools: new Set(["keep", "run"]), titles: {}, params: {}, cachedThings: [] }, extra || {});
const filledIn = (root) => all(root, (n) => n.classList.contains("btn-primary")).map((n) => n.getAttribute("data-el") || "-");

// Restraint: a broken folder with several repairs draws one filled button, the first in reading order; with the form
// of Correct... open, its own button is the filled one.
test("a broken Folder draws one filled button, the first repair in reading order, or the submit of Correct...", () => {
  const filled = (state) => filledIn(folder.renderFolderScreen(state, folderApp()));
  const checkEnv = { ok: true, result: { findings: brokenFindings, remarkList: [] } };
  assert.deepEqual(filled({ checkEnv }), ["folder-btn-review-pin"], "a broken folder draws more than one filled button, or not the first repair");
  assert.deepEqual(filled({ checkEnv: { ok: true, result: { findings: brokenFindings.slice(1), remarkList: [] } } }), ["folder-btn-correct"]);
  assert.deepEqual(filled({ checkEnv, correctFinding: brokenFindings[1], correctOld: "group-booking", correctNew: "" }), ["folder-correct-submit"], "the open form of Correct... is not the one filled button");
  // A page behind on a broken folder is no repair of To repair: writing the pages alone leaves the errors.
  const brokenWithPages = folder.renderFolderScreen({ checkEnv: { ok: true, result: { findings: brokenFindings, remarkList: [pageBehind("INDEX.md", "differs")] } } }, folderApp());
  assert.equal(byDataEl(brokenWithPages, "folder-btn-update-pages").length, 0, "a broken folder offers Update pages");
});

// The remark `page behind` (`missing`, `differs`) of a folder with no error is shown in What needs attention with the
// one repair Update pages, filled, once for every page, and never as a finding to repair. A page of a mounted package
// (`published ...`) has no button: it stays in Worth a look with its own sentence.
test("a page behind the folder is shown with Update pages, once, filled, and a page of a package is only told", () => {
  const remarks = [pageBehind("INDEX.md", "differs"), pageBehind("reception/INDEX.md", "missing"), pageBehind("vendor/INDEX.md", "published differs")];
  const state = { checkEnv: { ok: true, result: { findings: [], remarkList: remarks, dueList: [] } }, findEnv: { ok: true, result: { hits: [] } }, packagesEnv: { ok: true, result: { packages: [] } }, asOfDate: "2027-05-20" };
  const root = folder.renderFolderScreen(state, folderApp());
  assert.equal(byDataEl(root, "folder-to-repair").length, 0, "a page behind is drawn as an error to repair");
  assert.equal(byDataEl(root, "folder-btn-update-pages").length, 1, "the pages to write have no Update pages button, or more than one");
  assert.deepEqual(filledIn(root), ["folder-btn-update-pages"], "Update pages is not the one filled button");
  const box = byDataEl(root, "folder-pages-behind")[0];
  assert.deepEqual(withClass(box, "repair-place").map((n) => textOf(n)), ["INDEX.md", "reception/INDEX.md"], "the places of the pages to write");
  assert.deepEqual(folderModel.lookItemsOf(state.checkEnv).map((i) => i.remark && i.remark.argument), ["published differs"], "Worth a look keeps the page of a package only");
});

test("a healthy Folder draws no filled button", () => {
  const state = {
    checkEnv: { ok: true, result: { findings: [], remarkList: [], dueList: [] } },
    findEnv: { ok: true, result: { hits: [{ address: "reception", kind: "part", part: ".", summary: "Reception" }, { address: "reception/group-booking", kind: "way of working", part: "reception", summary: "a group asks" }] } },
    packagesEnv: { ok: true, result: { packages: [] } },
    feedbackEnv: null,
    metaRows: [],
    asOfDate: "2027-05-20",
  };
  const root = folder.renderFolderScreen(state, folderApp());
  assert.equal(byDataEl(root, "folder-zone-ways").length, 1, "the healthy Folder was not drawn");
  assert.deepEqual(filledIn(root), [], "a healthy Folder draws a filled button");
});

// Each code that draws a repair button has a sentence of the page in both languages, and the repair says it, its code
// spans drawn as code, never the message of the program.
test("each finding with a repair button is said in the sentence of the page, in English and in French, without backticks", () => {
  // The codes of errors: those of the messages of the program, and those the page names in its source.
  const codes = [...new Set([
    ...fs.readFileSync(path.join(DATA_DIR, "messages-en.tsv"), "utf8").split("\n").map((l) => l.split("\t")[0]).filter((c) => /^E\d+$/.test(c)),
    ...sources.flatMap((s) => [...s.text.matchAll(/"(E\d{3})"/g)].map((m) => m[1])),
  ])];
  const repaired = [];
  for (const code of codes) {
    const f = { level: "error", code, where: "reception/AGENTS.md:3", message: "THE PROGRAM SAYS", argument: "x" };
    const root = folder.renderFolderScreen({ checkEnv: { ok: true, result: { findings: [f], remarkList: [] } } }, folderApp());
    const buttons = all(root, (n) => /^folder-btn-(review-pin|correct|update-pages)$/.test(n.getAttribute("data-el") || ""));
    if (buttons.length > 0) repaired.push(code);
  }
  for (const code of ["E302", "E321"]) assert.ok(repaired.includes(code), `${code} draws no repair button: the scan of repairs found ${repaired.join(", ")}`);
  const lacking = repaired.filter((c) => !("S.finding." + c in enMap) || !("S.finding." + c in frMap));
  assert.deepEqual(lacking, [], `a code with a repair button has no sentence of the page: ${lacking.join(", ")}`);
  try {
    for (const lang of ["en", "fr"]) {
      setCurrentLang(lang);
      for (const code of repaired) {
        const f = { level: "error", code, where: "reception/AGENTS.md:3", message: "THE PROGRAM SAYS", argument: "x" };
        const root = folder.renderFolderScreen({ checkEnv: { ok: true, result: { findings: [f], remarkList: [] } } }, folderApp());
        const said = textOf(withClass(root, "repair-msg")[0]);
        assert.equal(said, t("S.finding." + code).replace(/`/g, ""), `${lang} ${code}: To repair does not say the sentence of the page`);
      }
    }
  } finally {
    setCurrentLang("en");
  }
  // A sentence of the register that holds code spans is drawn with code elements and no backtick.
  const withSpans = Object.keys(enMap).filter((k) => /^S\.finding\.[EN]\d+$/.test(k) && enMap[k].includes("`"));
  assert.ok(withSpans.length > 0, "no sentence of a finding holds a code span: drop this part of the test");
  for (const key of withSpans) {
    const nodes = el("span", {}, folderLook.findingSentence({ code: key.slice("S.finding.".length), message: "m", argument: "" }));
    assert.ok(!textOf(nodes).includes("`") && tagged(nodes, "code").length > 0, `${key} is drawn with its backticks`);
  }
});

// An export writes nothing: no button of To repair prepares a change, the box says so once, and a preview the export
// never recorded is said, never left without an answer.
test("an export draws no repair button, says once why, and answers a preview it never recorded", async () => {
  const block = el("script", { id: "recorded", type: "application/json" });
  block.textContent = JSON.stringify([["check", {}, { structuredContent: envelopeOf({ findings: [{ place: "vendor/AGENTS.md", code: "E321", message: "m", argument: "" }, { place: "reception/log.md:4", code: "E302", message: "m", argument: "x" }], remarks: [{ kind: "page behind", address: "INDEX.md", argument: "missing", message: "m" }] }) }]]);
  doc.body.appendChild(block);
  const keep = { params: app.params, tools: app.tools, pendingEdits: app.pendingEdits };
  try {
    assert.equal(recorded.initRecordedData(), true, "the recorded block is not read as an export");
    app.params = {};
    app.tools = new Set(envelope.READ_TOOLS);
    const state = await folder.loadFolderScreen(app);
    const root = folder.renderFolderScreen(state, folderApp({ tools: app.tools }));
    assert.equal(byDataEl(root, "folder-to-repair").length, 1, "the export of a broken folder draws no To repair");
    assert.equal(all(root, (n) => /^folder-btn-(review-pin|correct|update-pages)$/.test(n.getAttribute("data-el") || "")).length, 0, "an export draws a button that prepares a change");
    assert.equal(all(root, (n) => textOf(n) === t("S.folder.repair_not_in_export") && n.tagName === "p").length, 1, "the export does not say once why it repairs nothing");
    app.pendingEdits = [{ op: "rebuild_pages" }];
    const changeState = await change.changeScreen.load(app);
    const drawn = el("div", {}, change.changeScreen.draw(changeState, app));
    assert.ok(textOf(drawn).includes(t("S.chrome.not_in_export")), "a preview the export never recorded answers nothing");
  } finally {
    doc.body.removeChild(block);
    recorded.initRecordedData();
    Object.assign(app, keep);
    app.screenState = null;
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Waiting for your yes, and the notice of a return to the page

// What waits for a yes, as `check` gives it: its member `proposals`, one call per form, whose first is the call of the
// line `proposal-waiting`; its state line `not-yet-agreed`, a record behind its text (N401) and a thing nothing uses
// (N405), which stays in Worth a look.
/** @param {string[][]} proposals */
const waitingForms = (proposals) => ({ next: [{ id: "proposal-waiting", text: "t", call: proposals[0] }], proposals });
const putBoth = [["change", "--put", "policy.md=.proposed/policy.md.txt", "--put", "kitchen/menu.md=.proposed/kitchen/menu.md.txt"]];
/** @param {any} [extra] @param {string[][]} [proposals] */
const waitingCheck = (extra, proposals = putBoth) => Object.assign({
  ok: true,
  next: waitingForms(proposals).next,
  head: [{ id: "not-yet-agreed", label: "not yet agreed:", arguments: ["2", "season.md, CLAUDE.md", "2027-05-19T08:00:00Z"], text: null }],
  result: {
    proposals,
    findings: [
      { level: "notice", code: "N401", where: "records.md#opening-check", message: "m", argument: "" },
      { level: "notice", code: "N405", where: "kitchen/notes.md", message: "m", argument: "" },
    ],
    remarkList: [],
    dueList: [],
  },
}, extra || {});
const quietHits = [{ address: "reception", kind: "part", part: ".", summary: "Reception" }, { address: "reception/group-booking", kind: "way of working", part: "reception", summary: "a group asks" }];
const quietFolder = (/** @type {any} */ checkEnv) => ({ checkEnv, findEnv: { ok: true, result: { hits: quietHits } }, packagesEnv: { ok: true, result: { packages: [] } }, metaRows: [], asOfDate: "2027-05-20" });
const idsIn = (/** @type {any} */ root) => all(root, (/** @type {any} */ n) => Boolean(n.getAttribute("data-el"))).map((/** @type {any} */ n) => n.getAttribute("data-el"));

test("waitingOf reads the proposals, the files not yet agreed and the stale records of check, and Worth a look keeps no N401", () => {
  const env = waitingCheck();
  assert.deepEqual(folderModel.waitingOf(env).map((/** @type {any} */ w) => [w.type, w.path || w.file || w.address || w.paths, w.n]), [
    ["proposal", "policy.md", undefined],
    ["proposal", "kitchen/menu.md", undefined],
    ["not-agreed", "season.md, CLAUDE.md", 2],
    ["record", "records.md#opening-check", undefined],
  ], "what waits, in the order of the group");
  assert.deepEqual(folderModel.waitingOf(env).slice(0, 2).map((/** @type {any} */ w) => w.file), [".proposed/policy.md.txt", ".proposed/kitchen/menu.md.txt"], "the file each proposal is put from");
  assert.deepEqual(folderModel.lookItemsOf(env).map((/** @type {any} */ i) => i.finding.code), ["N405"], "Worth a look keeps a stale record, or loses another notice");
  const edits = waitingCheck({ head: [] }, [["change", "--edits", ".proposed/start.edits"]]);
  assert.deepEqual(folderModel.waitingOf(edits).map((/** @type {any} */ w) => [w.type, w.file || w.address]), [["edits", ".proposed/start.edits"], ["record", "records.md#opening-check"]], "a file of edit lines");
  const forms = waitingCheck({ head: [] }, [["change", "--put", "policy.md=.proposed/policy.md.txt"], ["change", "--edits", ".proposed/a.edits"], ["change", "--edits", ".proposed/b.edits"]]);
  assert.deepEqual(folderModel.waitingOf(forms).map((/** @type {any} */ w) => [w.type, w.path || w.file || w.address]), [
    ["proposal", "policy.md"],
    ["edits", ".proposed/a.edits"],
    ["edits", ".proposed/b.edits"],
    ["record", "records.md#opening-check"],
  ], "a text and two files of edit lines: one line each");
  const nothing = { ok: true, next: [{ id: "tidy", text: "t", call: ["connect", "claude"] }], head: [{ id: "not-yet-agreed", arguments: ["0"] }], result: { findings: [], remarkList: [] } };
  assert.deepEqual(folderModel.waitingOf(nothing), [], "a folder where nothing waits");
  assert.deepEqual(folderModel.waitingOf(null), [], "a Folder with no check");
});

test("the Folder draws Waiting for your yes after Open work, or after To repair, one link per line and no button, absent when nothing waits", () => {
  const root = folder.renderFolderScreen(quietFolder(waitingCheck()), folderApp());
  const zone = byDataEl(root, "folder-zone-attention")[0];
  const order = idsIn(zone).filter((id) => ["folder-open-work", "folder-waiting", "folder-to-repair"].includes(id));
  assert.deepEqual(order, ["folder-open-work", "folder-waiting"], "the group does not stand after Open work");
  const group = byDataEl(root, "folder-waiting")[0];
  assert.equal(textOf(tagged(group, "h3")[0]), t("S.folder.waiting_count", { n: 4 }), "the heading of the group counts its lines");
  const links = tagged(group, "a").map((a) => a.getAttribute("data-el"));
  assert.deepEqual(links, ["folder-waiting-proposal", "folder-waiting-proposal", "folder-waiting-not-agreed", "folder-waiting-record"], "each line is one link");
  assert.equal(tagged(group, "button").length, 0, "the group draws a button");
  assert.deepEqual(filledIn(root), [], "the group fills a control");
  assert.ok(textOf(group).includes(t("S.folder.waiting.not_agreed", { n: 2 })), "the files not yet agreed are not counted");
  const record = byDataEl(group, "folder-waiting-record")[0];
  assert.deepEqual(parseFragment(record.getAttribute("href")).params, { at: "records.md#opening-check", tab: "delivery" }, "the record opens on its tab Record");
  assert.equal(byDataEl(folder.renderFolderScreen(quietFolder({ ok: true, result: { findings: [], remarkList: [], dueList: [] } }), folderApp()), "folder-waiting").length, 0, "the group is drawn with nothing in it");
  const broken = folder.renderFolderScreen({ checkEnv: waitingCheck({ result: { proposals: putBoth, findings: brokenFindings, remarkList: [] } }) }, folderApp());
  assert.deepEqual(idsIn(byDataEl(broken, "folder-zone-attention")[0]).filter((id) => ["folder-to-repair", "folder-waiting"].includes(id)), ["folder-to-repair", "folder-waiting"], "a broken folder hides what waits, or shows it before To repair");
  assert.deepEqual(filledIn(broken), ["folder-btn-review-pin"], "the group takes the filled button of To repair");
});

test("a proposal of the group joins the active change once as put, which change and keep send and a read-only page names", () => {
  const keep = { pendingEdits: app.pendingEdits, lastWrite: app.lastWrite, params: app.params };
  /** @type {any} */ (globalThis).window = { location: { hash: "#folder" } };
  try {
    app.pendingEdits = [];
    app.params = {};
    const link = byDataEl(folder.renderFolderScreen(quietFolder(waitingCheck()), folderApp({ pendingEdits: app.pendingEdits })), "folder-waiting-proposal")[0];
    link.click();
    link.click();
    assert.deepEqual(app.pendingEdits, [{ op: "put", where: "policy.md", file: ".proposed/policy.md.txt" }], "the proposal is not in the active change once");
    assert.equal(globalThis.window.location.hash, "#change", "the proposal does not open Changes");
    const put = ["policy.md=.proposed/policy.md.txt"];
    assert.deepEqual(envelope.adaptToolRequest("change", { edits: app.pendingEdits }), { put }, "change does not send the proposal as put");
    assert.deepEqual(envelope.adaptToolRequest("keep", { witness: W3, edits: app.pendingEdits }), { witness: W3, put }, "keep does not send the proposal as put");
    assert.deepEqual(envelope.adaptToolRequest("change", { edits: [app.pendingEdits[0], { op: "rebuild_pages" }] }), { put, pages: true }, "a proposal with the pages");
    assert.deepEqual(envelope.adaptToolRequest("change", { edits: [] }), { edits: "" }, "an empty change is no longer the empty edit lines");
    assert.equal(changeLines.keepCommandOf(app.pendingEdits, W3), `base keep '${W3}' --put 'policy.md=.proposed/policy.md.txt'`, "the command of a read-only page");
    assert.equal(changeLines.keepCommandOf([{ op: "rebuild_pages" }], W3), `printf '%s\\n' '' | base keep '${W3}' --edits -`, "the command of an edit of the page changed");
    assert.equal(change.describeEdit(app.pendingEdits[0], {}).label, t("S.change.op.put"), "the edit is not named in words");
  } finally {
    delete /** @type {any} */ (globalThis).window;
    Object.assign(app, keep);
  }
});

test("an export draws what waits with no link to Changes, says once why, and keeps the link to a record", async () => {
  const block = el("script", { id: "recorded", type: "application/json" });
  const env = waitingCheck();
  block.textContent = JSON.stringify([["check", {}, { structuredContent: envelopeOf({ findings: [{ place: "records.md#opening-check", code: "N401", message: "m", argument: "" }], remarks: [], proposals: env.result.proposals }, { next: env.next, head: env.head }) }]]);
  /** @type {any} */ (doc).body.appendChild(block);
  const keep = { params: app.params, tools: app.tools };
  try {
    assert.equal(recorded.initRecordedData(), true, "the recorded block is not read as an export");
    app.params = {};
    app.tools = new Set(envelope.READ_TOOLS);
    const state = await folder.loadFolderScreen(app);
    const group = byDataEl(folder.renderFolderScreen(state, folderApp({ tools: app.tools })), "folder-waiting")[0];
    assert.deepEqual(all(group, (/** @type {any} */ n) => /^folder-waiting-/.test(n.getAttribute("data-el") || "") && n.getAttribute("data-el") !== "folder-waiting-list").map((/** @type {any} */ n) => [n.getAttribute("data-el"), n.tagName.toLowerCase()]), [
      ["folder-waiting-proposal", "span"],
      ["folder-waiting-proposal", "span"],
      ["folder-waiting-not-agreed", "span"],
      ["folder-waiting-record", "a"],
    ], "an export links to Changes, or not to the record");
    assert.equal(all(group, (/** @type {any} */ n) => textOf(n) === t("S.folder.waiting.not_in_export") && n.tagName === "p").length, 1, "the export does not say once why the lines are no links");
  } finally {
    /** @type {any} */ (doc).body.removeChild(block);
    recorded.initRecordedData();
    Object.assign(app, keep);
    app.screenState = null;
  }
});

test("the stale banner offers See what changed, a link that opens Changes read afresh with its section Not yet agreed in focus", () => {
  const keep = { baseline: app.baseline, params: app.params, focusSectionAfterNav: app.focusSectionAfterNav };
  /** @type {any} */ (globalThis).window = { location: { hash: "#thing&at=policy.md" } };
  let reloads = 0;
  navigation.configureNavigation({ viewRegions: () => null, onDrawChange: () => {}, load: async (/** @type {any} */ opts) => { reloads += opts && opts.freshBaseline ? 1 : 0; } });
  try {
    app.params = { lang: "fr" };
    app.baseline = { root: "", digest: "sha256:a", changed: true };
    const banner = byDataEl(el("div", {}, banners.renderBanners(app)), "banner-stale-folder")[0];
    assert.deepEqual(idsIn(banner).slice(1), ["banner-stale-changes", "btn-stale-reload"], "the banner does not offer the link and Reload");
    const link = byDataEl(banner, "banner-stale-changes")[0];
    assert.equal(link.tagName.toLowerCase(), "a", "See what changed is no link");
    assert.equal(link.getAttribute("href"), "#change&lang=fr", "the link does not name Changes with the keys of the page");
    link.click();
    assert.equal(globalThis.window.location.hash, "#change&lang=fr", "the link does not open Changes");
    assert.deepEqual(navigation.takeNavigationIntent(), { own: true, keepNotice: false, fresh: true }, "Changes is not read on a new baseline");
    assert.equal(app.focusSectionAfterNav, "change-disk-section", "the section Not yet agreed does not take the focus");
    link.click();
    assert.equal(reloads, 1, "on Changes already, the link does not read it again");
  } finally {
    delete /** @type {any} */ (globalThis).window;
    Object.assign(app, keep);
  }
});

test("a return to the page reads check once and silently, and the banner stands when the digest moved; no read in an export, once it stands, or before a digest", async () => {
  /** @type {any[]} */
  const sent = [];
  let digest = "sha256:b";
  const server = stubServer((tool, args) => {
    sent.push([tool, args]);
    return envelopeOf({ findings: [], remarks: [] }, { digest });
  });
  const keep = { baseline: app.baseline, screenCalls: app.screenCalls };
  const ctx = { token: "", root: "" };
  try {
    app.screenCalls = [];
    startBaseline("");
    assert.equal(await rpc.readOnReturn(ctx), false, "a read before the first digest");
    adoptBaselineDigest("sha256:a");
    digest = "sha256:a";
    assert.equal(await rpc.readOnReturn(ctx), true, "no read on a return to the page");
    assert.equal(isFolderChanged(), false, "the same digest raises the banner");
    digest = "sha256:b";
    assert.equal(await rpc.readOnReturn(ctx), true);
    assert.equal(isFolderChanged(), true, "another digest does not raise the banner");
    assert.equal(await rpc.readOnReturn(ctx), false, "a read once the banner stands");
    assert.deepEqual(sent, [["check", {}], ["check", {}]], "the reads of a return are not one check each");
    assert.deepEqual(app.screenCalls, [], "a read of a return joins Commands");
  } finally {
    server.restore();
    Object.assign(app, keep);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Runs, drawn from a state the screen loads

const runsOf = (extra) => [
  Object.assign({ id: "20270601T080000Z_A", run_id: "20270601T080000Z_A", started_at: "2027-06-01T08:00:00.000Z", module_id: "finder-a", hold: 3, lack: 1, trials: 3, pass_all_k_bps: 5000, duration_ms: 1200 }, extra || {}),
  { id: "20270602T080000Z_B", run_id: "20270602T080000Z_B", started_at: "2027-06-02T08:00:00.000Z", module_id: "finder-a", trials: 1, duration_ms: 900 },
];
const runsApp = (params) => folderApp({ params: params || {}, latestCheck: null, lang: "en" });

// The columns of the list of runs are those the spec names, in its order (program §5.14, The `Runs` screen).
test("the list of runs has the columns the spec names, in its order", () => {
  const root = runs.runsScreen.draw({ runs: runsOf(), runsDir: "" }, runsApp());
  const heads = tagged(byDataEl(root, "runs-list")[0], "th").map(textOf);
  const listAt = spec.indexOf("- **The list.** One row per run: ");
  assert.ok(listAt > 0, "specs/program.md no longer describes the list of runs");
  const specList = spec.slice(listAt, spec.indexOf(". ", spec.indexOf("`Time`", listAt)));
  const specCols = [...specList.replace(/\([^()]*(\([^()]*\)[^()]*)*\)/g, "").matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  assert.deepEqual(heads, specCols, "the columns of the list of runs are not those the spec names");
  const oneTrial = runs.runsScreen.draw({ runs: runsOf({ trials: 1 }), runsDir: "" }, runsApp());
  assert.ok(!tagged(byDataEl(oneTrial, "runs-list")[0], "th").map(textOf).includes(t("S.runs.col.all_k")), "In all trials stands when every run has one trial");
});

// The moment of a run is written as the interface language writes it: French says 1er.
test("the moment of a run says 1er in French", () => {
  setCurrentLang("fr");
  try {
    const root = runs.runsScreen.draw({ runs: runsOf(), runsDir: "" }, runsApp());
    const firstCells = tagged(byDataEl(root, "runs-list")[0], "tr").slice(1).map((tr) => textOf(tagged(tr, "td")[0]));
    assert.ok(firstCells.some((c) => /^1er\s/.test(c)), `no moment says 1er: ${firstCells.join(" | ")}`);
  } finally {
    setCurrentLang("en");
  }
});

// A run with no case says so in a sentence, never a table of headings alone; Compare with never writes `-` for counts
// a run does not have.
test("a run with no case says so in a sentence, and Compare with names no count a run lacks", () => {
  const list = runsOf();
  const root = runs.runsScreen.draw({ runs: list, runsDir: "", selectedRun: Object.assign({}, list[0], { cases: [] }) }, runsApp({ run: list[0].id }));
  const detail = byDataEl(root, "runs-detail")[0];
  assert.ok(detail, "the run selected is not drawn");
  assert.ok(textOf(detail).includes(t("S.runs.no_case")), "a run with no case does not say so");
  assert.equal(tagged(detail, "table").length, 0, "a run with no case draws a table");
  const options = tagged(byDataEl(root, "runs-compare-select")[0], "option").map(textOf);
  assert.equal(options.length, 2);
  assert.ok(options.every((o) => !/(\(-\)|· -)\s*$/.test(o)), `Compare with writes a count a run lacks: ${options.join(" | ")}`);
});

// ---------------------------------------------------------------------------------------------------------------
// Modules that only the browser journeys reached: each called here with plain objects

// The digest of an export is written by a SHA-256 of the page's own: it gives the FIPS 180-4 answers, and the digest
// node:crypto gives for any text, characters outside ASCII included.
test("sha256HexSync gives the FIPS 180-4 known answers and the digest of node:crypto for UTF-8 text", () => {
  const known = [
    ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    ["abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"],
    ["a".repeat(1000000), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0"],
  ];
  for (const [text, digest] of known) assert.equal(sha256HexSync(text), digest, `SHA-256 of ${text.length} characters`);
  // Lengths around the 55, 56 and 64 bytes where the padding takes a second block.
  for (const text of ["é", "Préparer la facture", "\u{1F600}", "x".repeat(55), "x".repeat(56), "x".repeat(63), "x".repeat(64), "é".repeat(40)]) {
    assert.equal(sha256HexSync(text), crypto.createHash("sha256").update(text, "utf8").digest("hex"), JSON.stringify(text.slice(0, 20)));
  }
});

// The title of a thing: a tool loses the word `Tool:` of its heading, a way of working is its `Use when` with a capital
// and no full stop, and a card whose title is too long takes the words of its address instead, French or English.
test("the facts give a table as an information object with a Table field line, and the page still names it a table", () => {
  const lines = [
    ["object", "fees.md#fee-schedule", "information", ".", "fees.md", 3, 9, "Fee schedule", "sha256:t"],
    ["object", "fees.md#notes", "information", ".", "fees.md", 10, 12, "Notes", "sha256:n"],
    ["field", "fees.md#fee-schedule", "Table", "Zone", 4],
  ];
  const env = envelope.adaptEnvelope("facts", { exit: 0, result: { lines: lines.map((l) => JSON.stringify(l)) } });
  const kinds = Object.fromEntries(env.result.relations.object.map((o) => [o.address, o.kind]));
  assert.deepEqual(kinds, { "fees.md#fee-schedule": "table", "fees.md#notes": "information" });
});

test("shownTitle, cardTitleAndSubtitle and humanizeAddressSlug give the words a card shows", () => {
  app.seenDescriptions.clear();
  assert.equal(titles.shownTitle({ address: "calc#tool-total", kind: "tool", description: "Tool: total" }, {}), "total");
  assert.equal(titles.shownTitle({ address: "calc#tool-total", kind: "tool" }, { "calc#tool-total": "Tool: order total" }), "order total");
  assert.equal(titles.shownTitle({ address: "quote", kind: "way of working", description: "a customer asks for a quote." }, {}), "A customer asks for a quote");
  assert.equal(titles.shownTitle({ address: "fees.md#fee-schedule", kind: "table", description: "Fee schedule" }, {}), "Fee schedule");
  assert.equal(titles.shownTitle({ address: "notes", kind: "part" }, {}), "notes", "a thing with no title nor description shows its address");
  assert.equal(titles.shownTitle(null, {}), "");

  // A way of working with no title and no `Use when` text shows its address: a long one is shown as the words of its
  // last segment, the address under it. French joins an elided word only when the page is French; English joins
  // nothing (R1165).
  const frAddress = "accueil/reservations-de-groupe/préparer-la-facture-du-solde-d-un-groupe";
  setCurrentLang("fr");
  try {
    const fr = titles.cardTitleAndSubtitle({ address: frAddress, kind: "way of working", description: "" }, {});
    assert.deepEqual(fr, { title: "Préparer la facture du solde d'un groupe", when: frAddress, summary: "" });
    assert.equal(titles.humanizeAddressSlug("a.md#l-equipe-de-nuit"), "L'equipe de nuit");
  } finally {
    setCurrentLang("en");
  }
  const frInEnglish = titles.cardTitleAndSubtitle({ address: frAddress, kind: "way of working", description: "" }, {});
  assert.deepEqual(frInEnglish, { title: "Préparer la facture du solde d un groupe", when: frAddress, summary: "" });
  const longEn = "the person in charge of a group asks for the final invoice of the balance before leaving";
  const en = titles.cardTitleAndSubtitle({ address: "desk/group-balance-invoice", kind: "way of working", description: longEn }, {});
  assert.deepEqual(en, { title: "Group balance invoice", when: longEn, summary: "" });
  const named = titles.cardTitleAndSubtitle({ address: "quote", kind: "way of working", description: "a customer asks for a quote." }, { quote: "Quote" });
  assert.deepEqual(named, { title: "Quote", when: "a customer asks for a quote.", summary: "" });
  const same = titles.cardTitleAndSubtitle({ address: "quote", kind: "way of working", description: "Quote." }, { quote: "Quote" });
  assert.deepEqual(same, { title: "Quote", when: "", summary: "" }, "a description that says the title again is not shown twice");
  assert.equal(titles.humanizeAddressSlug("."), "");
  assert.equal(titles.humanizeAddressSlug("a.md#l-equipe-de-nuit"), "L equipe de nuit");
  assert.equal(titles.humanizeAddressSlug("reception/check-in"), "Check in");
});

// Each region the shell declares has a host in the document once the shell is built, and the skip link moves the focus
// to the main region without touching the fragment.
test("buildShell places a connected host for each region it defines, and its skip link focuses the main region", () => {
  const root = placedHost();
  try {
    const drawn = [];
    const unsubscribe = render.onRegionDrawn((name, host) => drawn.push([name, host]));
    const { relabel } = shell.buildShell(root, () => el("p", {}, "screen"));
    const names = ["chrome", "banners", "screen", "commands", "drawer", "bridge", "sheet", "ask", "palette", "toast"];
    try {
      render.invalidate("screen");
      render.flush();
    } finally {
      if (typeof unsubscribe === "function") unsubscribe();
    }
    const screenHost = drawn.find(([name]) => name === "screen");
    assert.ok(screenHost && screenHost[1].isConnected && textOf(screenHost[1]) === "screen", "the screen region is not drawn into a connected host");
    for (const name of names) assert.doesNotThrow(() => render.invalidate(name), `the shell does not declare the region ${name}`);
    for (const id of ["banners", "screen", "commands", "drawer", "toast", "main"]) assert.ok(doc.getElementById(id) && doc.getElementById(id).isConnected, `#${id} is not in the document`);
    for (const name of ["bridge", "sheet", "ask", "palette"]) assert.equal(root.querySelectorAll(`[data-region="${name}"]`).length, 1, `the host of ${name}`);
    const skip = withClass(root, "skip-link")[0];
    assert.equal(textOf(skip), t("S.chrome.skip_to_main"));
    const main = doc.getElementById("main");
    main.scrollIntoView = () => {};
    const ev = skip.click();
    assert.ok(ev.defaultPrevented, "the skip link follows its href and changes the fragment, which holds the route");
    assert.equal(doc.activeElement, main, "the skip link does not move the focus to the main region");
    relabel();
    assert.equal(textOf(skip), t("S.chrome.skip_to_main"));
  } finally {
    render.flush();
    root.parentNode.removeChild(root);
  }
});

// Documents of the server, read from a stub of GET /docs and GET /docs/<id>: the list is read once, a document already
// read is not read again, a load with no `doc` shows the guide, and a key typed in the fragment asks for a load.
test("loadDocsScreen reads the list once, a document once, and forgets it when the fragment names none", async () => {
  const asked = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url) => {
    asked.push(url);
    const body = url === "/docs" ? { docs: [{ id: "a", title: "A" }] } : { id: url.slice(6), title: url.slice(6).toUpperCase(), text: "text" };
    return { ok: true, status: 200, statusText: "", json: async () => body };
  };
  const keep = { params: app.params, docsList: app.docsList, activeDoc: app.activeDoc };
  try {
    app.docsList = null;
    app.activeDoc = null;
    app.params = { doc: "a" };
    await docsScreen.loadDocsScreen(app);
    assert.deepEqual(asked, ["/docs", "/docs/a"]);
    assert.equal(app.activeDoc.id, "a");
    await docsScreen.loadDocsScreen(app);
    assert.deepEqual(asked, ["/docs", "/docs/a"], "a second load reads the list or the document again");
    app.params = { doc: "b" };
    await docsScreen.loadDocsScreen(app);
    assert.deepEqual(asked.slice(2), ["/docs/b"]);
    app.params = {};
    await docsScreen.loadDocsScreen(app);
    assert.equal(app.activeDoc, null, "a load with no doc keeps the document shown");
    assert.equal(docsScreen.docsScreen.viewRegions(["doc"]), null, "a doc typed in the fragment is drawn without a load");
    assert.equal(docsScreen.docsScreen.viewRegions(["doc", "part"]), null);
  } finally {
    globalThis.fetch = before;
    Object.assign(app, keep);
  }
});

// A token the server does not take is answered 401: the page reads it as it reads a 403, the token that no longer holds.
test("a 401 of the server is read as the failure denied, as a 403 is", async () => {
  const before = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 401, statusText: "Unauthorized", json: async () => null });
  try {
    await assert.rejects(rpc.rpcRequest("tools/list", {}, "token"), (err) => err.kind === "denied");
  } finally {
    globalThis.fetch = before;
  }
});

// A 403 of /ext-call names its cause in its body (a server started without --run); a 401 is the token, as on every call.
test("callExtensionBackend passes on the code and the reason of a 403 of /ext-call, and keeps the token failure for a 401", async () => {
  const before = globalThis.fetch;
  const answer = (status, body) => async () => ({ ok: false, status, statusText: "", json: async () => (body === undefined ? JSON.parse("<p>") : body) });
  try {
    globalThis.fetch = answer(403, { code: "R06", reason: "no permission" });
    assert.deepEqual(await rpc.callExtensionBackend("ext", 1, "token"), { ok: false, code: "R06", reason: "no permission" });
    globalThis.fetch = answer(403, undefined);
    assert.deepEqual(await rpc.callExtensionBackend("ext", 1, "token"), { ok: false, code: "R06", reason: "forbidden" }, "a 403 whose body is no JSON");
    globalThis.fetch = answer(401, null);
    assert.deepEqual(await rpc.callExtensionBackend("ext", 1, "token"), { ok: false, code: "R06", reason: "forbidden" });
  } finally {
    globalThis.fetch = before;
  }
});

// The session opens on the answer of the server itself: POST /mcp goes to the core of `base serve` on two folders,
// so the member Studio reads the names from is the one the server sends, in the shape the protocol accepts.
test("initializeSession reads the name of the root and the served folders from the member base of capabilities.experimental that the server sends", async () => {
  const { createMcpCore } = await import(pathToFileURL(path.join(BUILD_ROOT, "src", "server", "core.mjs")).href);
  const { loadConfig } = await import(pathToFileURL(path.join(BUILD_ROOT, "src", "core", "config.mjs")).href);
  const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "base-studio-init-")));
  const sales = path.join(top, "sales");
  const legal = path.join(top, "legal");
  for (const dir of [sales, legal]) {
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "AGENTS.md"), "# Desk\nBASE: 2.0.\n");
  }
  const { config, catalog } = loadConfig({ configPath: null, langFlag: null, standDir: sales, rootDir: sales });
  const core = createMcpCore({ rootDir: sales, folders: new Map([["sales", sales], ["legal", legal]]), config, catalog });
  const before = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url === "/studio-config") return { ok: true, status: 200, statusText: "", json: async () => ({}) };
    assert.equal(url, "/mcp", "the page asked " + url);
    const { response } = await core.handleJsonRpc(init.body, {});
    return { ok: true, status: 200, statusText: "", json: async () => response };
  };
  try {
    const session = await rpc.initializeSession("token");
    assert.equal(session.rootName, "sales");
    assert.deepEqual(session.roots, ["sales", "legal"]);
  } finally {
    globalThis.fetch = before;
    fs.rmSync(top, { recursive: true, force: true });
  }
});

// The Thing loads its open feedback by the meta lines of each item, and its actions follow what it is and where.
test("the Thing lists the open feedback that links to it, with reporter and date, and offers the actions of its kind", async () => {
  const address = "kitchen/plan-dinner";
  // With `keep` offered the Thing also reads the drafts of its editor (program 5.6, Thing): this folder holds none.
  const server = stubServer((tool, args) => {
    // The answer of `at` (Part 1, I.5.3); the links to the thing are `edge` lines of the facts the Thing reads beside it.
    if (tool === "at") return envelopeOf({ address, label: "way of working", title: "Plan dinner", when: "plan the dinner", file: "kitchen/plan-dinner/SKILL.md", file_label: null, texts: [] });
    if (tool === "facts" && args.relations.includes("edge")) {
      return envelopeOf({ lines: [["object", address, "way", "kitchen", "kitchen/plan-dinner/SKILL.md", 1, 9, "plan the dinner"], ["edge", "feedback/2027-05-salt.md", "mentions", address], ["edge", "kitchen/other", "cites", address]] });
    }
    if (tool === "facts" && args.relations.includes("meta")) return envelopeOf({ lines: [["meta", "feedback/2027-05-salt.md", "reporter", "Ana"], ["meta", "feedback/2027-05-salt.md", "reported", "2027-05-02"], ["meta", "kitchen/other", "reporter", "nobody"]] });
    if (tool === "facts") return envelopeOf({ lines: [] });
    // A note of feedback is a whole information file: find gives it no sentence of its own (its title is its path,
    // Part 1, I.5.2), and the Thing names it by its path.
    if (tool === "find") return envelopeOf({ rows: [{ address: "feedback/2027-05-salt.md", label: "information", title: "feedback/2027-05-salt.md", when: null, state: null, matched: [] }] });
    throw new Error("the Thing called " + tool);
  }, { drafts: [] });
  const keep = { params: app.params, tools: app.tools, screen: app.screen, screenState: app.screenState, pendingEdits: app.pendingEdits };
  try {
    app.params = { at: address };
    app.tools = new Set(["keep", "run", "find", "at", "facts"]);
    app.deliveredFacts = { key: null, value: null };
    app.thingFacts = { key: null, value: null };
    app.pendingEdits = [];
    const state = await thing.thingScreen.load(app);
    assert.equal(state.refusal, null, JSON.stringify(state.refusal));
    assert.deepEqual(state.openFeedback, [{ path: "feedback/2027-05-salt.md", reporter: "Ana", reported: "2027-05-02", text: "feedback/2027-05-salt.md" }]);
    app.screen = "thing";
    app.screenState = state;
    const ids = actions.screenActions(app).map((a) => a.id);
    assert.ok(ids.includes("try") && ids.includes("add_feedback") && ids.includes("new_date"), `the actions of a way of working: ${ids.join(", ")}`);
    assert.ok(!ids.includes("remove_date") && !ids.includes("preview_change"), `a thing with no date and no pending edit offers ${ids.join(", ")}`);
    app.pendingEdits = [{ op: "rebuild_pages" }];
    assert.ok(actions.screenActions(app).some((a) => a.id === "preview_change"), "a pending edit offers no preview");
    state.entry = null;
    assert.deepEqual(actions.screenActions(app), [], "a thing not found offers actions");
  } finally {
    server.restore();
    Object.assign(app, keep);
    app.screenState = null;
  }
});

// What the screens show of a thing beside the answer of `at` comes from the facts (Part 1, I.5.3 gives no fields, links
// or row decision): a row is read in the line that answers it, and the export records the one call of facts they make.
test("thing-facts: a row decides by the cells of the line that answers it, and a fact that lacks is a defect", () => {
  assert.deepEqual(thingFacts.THING_RELATIONS, exportModule.EXPORT_THING_RELATIONS, "the export records another call of facts than the Thing makes");
  const lines = [
    ["object", "t.md#t", "information", ".", "t.md", 3, 9, "T"],
    ["field", "t.md#t", "Table", "K", 4],
    ["field", "t.md#t", "Decides", "V", 5],
    ["row", "t.md#t", 5, "header", "K", "V"],
    ["row", "t.md#t", 7, "row", "a", "1"],
    ["row", "t.md#t", 8, "row", "else", "2"],
    ["edge", "w", "cites", "t.md#t[a]"],
  ];
  assert.deepEqual(thingFacts.rowDecision("t.md#t", "t.md#t[a]", 7, lines), { table: "t.md#t", row: 7, matched: "key", keys: [["K", "a", "a"]], decides: [["V", "1"]] });
  assert.equal(thingFacts.rowDecision("t.md#t", "t.md#t[b]", 8, lines).matched, "else");
  assert.throws(() => thingFacts.rowDecision("t.md#t", "t.md#t[a]", 6, lines), /no row line/);
  assert.throws(() => thingFacts.rowDecision("t.md#t", "t.md#t[a]", 7, lines.filter((l) => l[3] !== "header")), /no row line/);
  assert.throws(() => thingFacts.rowDecision("t.md#t", "t.md#t[a]", 7, lines.filter((l) => l[2] !== "Table")), /no Table field/);
  assert.throws(() => thingFacts.rowDecision("t.md#t", "t.md#t[a]", 7, lines.map((l) => (l[2] === "Table" ? ["field", "t.md#t", "Table", "X", 4] : l))), /no column X/);
  assert.throws(() => thingFacts.rowDecision("t.md#t", "t.md#t[a,b]", 7, lines), /2 values for 1 key columns/);
  const env = envelope.adaptEnvelope("at", { exit: 0, refusal: null, result: { address: "t.md#t[a]", label: "table", title: "T", when: null, file: "t.md", file_label: null, texts: [{ address: "t.md#t[a]", nature: "information", file: "t.md", first: 7, last: 7, lines: 1, text: "| a | 1 |" }] }, columns: {} });
  const entry = thingFacts.completeThing(env.result.entries[0], lines);
  assert.deepEqual([entry.kind, entry.part, entry.raw.row, entry.raw.matched, entry.raw.decides], ["row", ".", 7, "key", [["V", "1"]]]);
  assert.deepEqual(entry.raw.linked_from, [["w", "cites"]]);
  assert.deepEqual(entry.header, ["K", "V"]);
});

// The zone of ways of working: one part draws one grid, several parts one group each with its count, and a filter that
// keeps nothing says so instead of offering the prompt of an empty folder.
test("renderWays draws one grid for one part, a group per part for several, and says when the filter keeps nothing", () => {
  const way = (address, part, description) => ({ address, kind: "way of working", part, description, summary: description });
  const state = (hits) => ({ findEnv: { ok: true, result: { hits } } });
  const draw = (hits, params) => {
    const host = placedHost();
    try {
      host.appendChild(folderWays.renderWays(state(hits), folderApp({ params: params || {} })));
      return host;
    } finally {
      host.parentNode.removeChild(host);
    }
  };
  const one = draw([way("kitchen/a", "kitchen", "cook a"), way("kitchen/b", "kitchen", "cook b")]);
  assert.equal(byDataEl(one, "folder-ways-cards")[0].classList.contains("card-grid"), true, "one part is not one grid");
  assert.equal(withClass(one, "part-group").length, 0);
  const several = draw([way("kitchen/a", "kitchen", "cook a"), way("desk/b", "desk", "greet b"), way("desk/c", "desk", "greet c")]);
  const heads = withClass(several, "part-group-head").map(textOf);
  assert.equal(heads.length, 2, `the groups of several parts: ${heads.join(" | ")}`);
  const count = (n) => ` ${t("S.folder.part_group_count", { n })}`;
  assert.ok(heads[0].startsWith("desk") && heads[0].endsWith(count(2)) && heads[1].endsWith(count(1)), `the heads of the groups: ${heads.join(" | ")}`);
  const none = draw([way("kitchen/a", "kitchen", "cook a")], { filter: "nothing matches this" });
  assert.equal(byDataEl(none, "folder-ways-cards").length, 0);
  assert.equal(byDataEl(none, "folder-ways-empty").length, 0, "a filter that keeps nothing offers the prompt of an empty folder");
  assert.ok(textOf(none).includes(t("S.folder.view_empty")));
  const empty = draw([]);
  assert.equal(byDataEl(empty, "folder-ways-empty").length, 1, "a folder with no way of working does not offer its prompt");
});

// ---------------------------------------------------------------------------------------------------------------
// The words of the page: the register of interface terms, the sentences of the findings, the two tables

const studioTable = (lang) => parseTsv(fs.readFileSync(path.join(STUDIO_DIR, `messages-studio.${lang}.tsv`), "utf8"));
const translatingPages = () => ({ en: fs.readFileSync(path.join(BUILD_ROOT, "TRANSLATING.md"), "utf8"), fr: fs.readFileSync(path.join(BUILD_ROOT, "TRANSLATING.fr.md"), "utf8") });

// One word per notion (TRANSLATING.md): every key the register names says the term of its notion in each language,
// no message says a word the register sets aside, no term of one notion is set aside by another, and the two pages
// carry the same register as ui/studio/terms.tsv.
test("ui/studio/terms.tsv: the register of interface terms agrees with the four message tables and with TRANSLATING.md and TRANSLATING.fr.md", () => {
  const rows = terms.readTerms(fs.readFileSync(path.join(BUILD_ROOT, terms.TERMS_FILE), "utf8"));
  assert.ok(rows.length >= 100, `${terms.TERMS_FILE} holds ${rows.length} notions, fewer than the register of TRANSLATING.md`);
  const problems = terms.termProblems(rows, { en: studioTable("en"), fr: studioTable("fr"), de: studioTable("de"), it: studioTable("it") }, translatingPages());
  assert.deepEqual(problems, [], `${problems.length} disagreement(s) with the register of interface terms; correct the message or the register (both pages and the TSV), then run ${terms.TERMS_COMMAND}:\n  ${problems.join("\n  ")}`);
});

// The check itself, on a register of four lines that breaks each of its rules once.
test("the register check names a missing key, a message without its term, a word set aside, a term set aside by another notion and a page that differs, in each language", () => {
  const head = "id\ten\tfr\tde\tit\tkeys\tnot_en\tnot_fr\tnot_de\tnot_it\tnote\n";
  const tsv = head + [
    "keep\tkeep|kept\tgarder|gardée\tbehalten\tconservare|conserva\tS.a|S.gone\tstage\tconservée\t\t\tKeep.",
    "edit\tedit\tmodification\tBearbeitung\tmodifica\t\tdrafted\tlot\tEntwurf\t\tEdit.",
    "batch\tbatch\tlot\tStapel\tlotto\t\t\t\t\t\tA term the edit line sets aside.",
  ].join("\n") + "\n";
  const rows = terms.readTerms(tsv, "fixture.tsv");
  const tables = {
    en: { "S.a": "Stage example", "S.b": "{n} edits drafted, see `stage`" },
    fr: { "S.a": "Garder", "S.b": "{n} modifications" },
    de: { "S.a": "Speichern", "S.b": "{n} Entwürfe, ein Entwurf" },
    it: { "S.a": "Conserva", "S.b": "{n} modifiche" },
  };
  const deIt = "| keep | behalten | conservare |  |  |\n| edit | Bearbeitung | modifica | Entwurf |  |\n";
  const pages = { en: "| keep | garder | stage | conservée |\n| edit | modification | drafted | lot |\n" + deIt, fr: "| keep | garder | stage | conservée |\n| edit | modification | drafted | lot |\n| batch | lot |  |  |\n" + deIt };
  const said = terms.termProblems(rows, tables, pages, "fixture.tsv");
  const expect = [
    /^fixture\.tsv:2 \(keep\): the key S\.gone is not in messages-studio\.en\.tsv/,
    /^fixture\.tsv:2 \(keep\): S\.a \[en\] says none of keep, kept: "Stage example"/,
    /^fixture\.tsv:2 \(keep\): S\.a \[en\] says "stage", which the register sets aside/,
    /^fixture\.tsv:3 \(edit\): S\.b \[en\] says "drafted"/,
    /^fixture\.tsv:3 \(edit\): "lot" is set aside, yet it is a form of batch \(line 4\) \[fr\]/,
    /^fixture\.tsv:4 \(batch\): TRANSLATING\.md has no row \| batch \| lot \|/,
    /^fixture\.tsv:2 \(keep\): S\.a \[de\] says none of behalten: "Speichern"/,
    /^fixture\.tsv:3 \(edit\): S\.b \[de\] says "Entwurf"/,
    /^fixture\.tsv:4 \(batch\): TRANSLATING\.fr\.md has no row \| batch \| Stapel \| lotto \|/,
  ];
  for (const re of expect) assert.ok(said.some((p) => re.test(p)), `the check does not say ${re}: it said\n  ${said.join("\n  ")}`);
  assert.ok(!said.some((p) => /S\.b \[en\] says "stage"/.test(p)), "a word inside a code span is read as a word of the message");
  assert.doesNotMatch(said.join("\n"), /\[it\]/, "a table that says its terms is named");
  assert.throws(() => terms.readTerms(head + "keep\tkeep\n", "fixture.tsv"), /fixture\.tsv:2: 2 columns, 11 expected/);
});

// Every code of the program can put the Folder in "To repair" (an error) or say a notice there: the page has a French
// sentence for each. An English value of exactly {message} is the program's own sentence; its French value is a
// translation, which keeps at least the code spans of that sentence (a translation may add one, such as `SKILL.md`).
test("every code of suite/codes.tsv has a sentence of the page in French, and the page draws it without the [en] mark", () => {
  const en = studioTable("en");
  const fr = studioTable("fr");
  const program = parseTsv(fs.readFileSync(path.join(DATA_DIR, "messages-en.tsv"), "utf8"));
  // The rows of codes, after the comment and the head of the table.
  // A code withdrawn in this edition (its column withdrawn-in is filled) whose message the tables no longer hold is
  // printed by nothing, so it needs no sentence; every other code does.
  const rows = fs.readFileSync(path.join(BUILD_ROOT, "suite", "codes.tsv"), "utf8").split("\n").filter((l) => /^[EN]\d+\t/.test(l)).map((l) => l.split("\t"));
  const codes = rows.filter((r) => !r[7] || ("S.finding." + r[0]) in en || r[0] in program).map((r) => r[0]);
  assert.ok(codes.length >= 89, `suite/codes.tsv lists ${codes.length} codes, fewer than the program has`);
  const missing = codes.filter((c) => !(("S.finding." + c) in fr) || !(("S.finding." + c) in en));
  assert.deepEqual(missing, [], `codes with no sentence of the page in messages-studio.fr.tsv: ${missing.join(", ")}. Add S.finding.<code> to both tables (English {message} when the program's sentence is enough)`);
  const spans = (s) => (s.match(/`[^`]*`/g) || []).length;
  const untranslated = codes.filter((c) => fr["S.finding." + c] === program[c] || fr["S.finding." + c] === en["S.finding." + c]);
  assert.deepEqual(untranslated, [], `French sentences that are the English one: ${untranslated.join(", ")}`);
  const lostSpans = codes.filter((c) => en["S.finding." + c] === "{message}" && spans(fr["S.finding." + c]) < spans(program[c]));
  assert.deepEqual(lostSpans, [], `French sentences that do not keep the code spans of the program's sentence: ${lostSpans.join(", ")}`);
  const mark = (lang) => { setCurrentLang(lang); return t("S.chrome.in_english"); };
  try {
    for (const lang of ["fr", "en"]) {
      const inEnglish = mark(lang);
      for (const code of codes) {
        const f = { code, message: program[code], argument: "" };
        const said = textOf(el("span", {}, ...folderLook.findingSentence(f)));
        assert.ok(!said.includes(inEnglish), `${lang} ${code}: the finding is drawn in English with ${inEnglish}`);
        if (lang === "en" && en["S.finding." + code] === "{message}") assert.equal(said, program[code].replace(/`/g, ""), `${code}: the English page does not say the program's sentence`);
        if (lang === "fr") assert.ok(!said.includes("{message}"), `${code}: the French page shows a place`);
      }
    }
  } finally {
    setCurrentLang("en");
  }
});

// German and Italian say each finding in their own sentence, the reviewed one of data/messages-<lang>.tsv, and keep its
// code spans. A language whose table lacks the sentence falls back to the program's English, marked as English.
test("every finding of the page has its German and Italian sentence, and one said in the program's English is marked", () => {
  const en = studioTable("en");
  const program = parseTsv(fs.readFileSync(path.join(DATA_DIR, "messages-en.tsv"), "utf8"));
  const spans = (/** @type {string} */ s) => (s.match(/`[^`]*`/g) || []).length;
  for (const lang of ["de", "it"]) {
    const table = studioTable(lang);
    const ownProgram = parseTsv(fs.readFileSync(path.join(DATA_DIR, `messages-${lang}.tsv`), "utf8"));
    const keys = Object.keys(en).filter((k) => k.startsWith("S.finding."));
    const english = keys.filter((k) => table[k] === en[k] || table[k] === program[k.slice("S.finding.".length)]);
    assert.deepEqual(english, [], `${lang}: sentences of findings that are English or a bare place; take them from data/messages-${lang}.tsv`);
    const lost = keys.filter((k) => en[k] === "{message}" && spans(table[k]) < spans(ownProgram[k.slice("S.finding.".length)] || ""));
    assert.deepEqual(lost, [], `${lang}: sentences that drop a code span of data/messages-${lang}.tsv`);
  }
  messages.setConfigMessages({ xx: { "S.chrome.in_english": "(EN)" } });
  setCurrentLang("xx");
  try {
    const f = { place: "a.md:1", code: "E276", message: program.E276, argument: "" };
    assert.ok(textOf(el("span", {}, ...folderLook.findingSentence(f))).includes("(EN)"), "the Folder says the program's English unmarked");
    assert.equal(refusal.refusalFindingLines({ findings: [f] })[0].en, true, "a refusal box says the program's English unmarked");
  } finally {
    messages.setConfigMessages({});
    setCurrentLang("en");
  }
});

// Both tables take the same places in a value, and refuse a carriage return; the page script holds no "</script" nor
// "<!--". Each refusal stops the build, names what to correct and writes nothing.
// The comments of the sources explain them to whoever reads ui/studio/src/; the page a person loads holds the code
// alone. A line that is only a comment is left out of the page script, save the header that names each module; a
// comment that ends a line of code stays, so that no string or regular expression is ever cut.
test("data/studio.html holds no line of its script that is only a comment, save the header of each module", async () => {
  const { scanKinds } = await import(pathToFileURL(path.join(BUILD_ROOT, "scripts", "inline-modules.mjs")).href);
  const pageHtml = fs.readFileSync(path.join(DATA_DIR, "studio.html"), "utf8");
  const script = pageHtml.slice(pageHtml.indexOf("\n<script>\n") + "\n<script>\n".length, pageHtml.lastIndexOf("\n</script>"));
  const kind = scanKinds(script, "data/studio.html");
  const commentOnly = [];
  let at = 0;
  for (const line of script.split("\n")) {
    const start = at + line.search(/\S/);
    at += line.length + 1;
    if (!line.trim() || /^\/\/ === .+ ===$/.test(line)) continue;
    let code = false;
    for (let i = start; i < start + line.trim().length && !code; i++) code = kind[i] !== 1 && !/\s/.test(script[i]);
    if (!code) commentOnly.push(line.trim().slice(0, 60));
  }
  assert.deepEqual(commentOnly.slice(0, 5), [], `${commentOnly.length} lines of the page script are only a comment`);
});

test("ui/studio/build.mjs refuses a French value without the places of its English one, a carriage return and a module that writes </script", async () => {
  const { placeProblems } = await import(pathToFileURL(path.join(STUDIO_DIR, "build.mjs")).href);
  assert.deepEqual(placeProblems(studioTable("en"), studioTable("fr")), [], "the two tables differ in their places");
  assert.deepEqual(placeProblems({ "S.x": "{n} edits of {name}", "S.y": "{message}" }, { "S.x": "{n} modifications", "S.y": "Phrase traduite." }), [
    "S.x: the English value takes {name} {n}, the French value {n}; give both the same places",
  ]);
  assert.deepEqual(placeProblems({ "S.c": "Write `## Title` here" }, { "S.c": "Écrivez `## Titre` ici" }), [
    "S.c: code spans differ: English has [`## Title`], translation has [`## Titre`]",
  ]);
  /** @type {Array<[string, (text: string) => string, RegExp]>} */
  const cases = [
    ["messages-studio.fr.tsv", (text) => text.replace("\nS.chrome.tab.try\t", "\r\nS.chrome.tab.try\t"), /messages-studio\.fr\.tsv:\d+: the line holds a carriage return/],
    ["messages-studio.fr.tsv", (text) => text.replace(/\nS\.thing\.draft\t\{n\} /, "\nS.thing.draft\t"), /S\.thing\.draft: the English value takes \{n\}, the French value no place/],
    ["src/screens/runs.js", (text) => text + '\nexport const closing = "</script>";\n', /ui\/studio\/src\/screens\/runs\.js: holds "<\/script" or "<!--"/],
  ];
  for (const [rel, edit, expected] of cases) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "studio-build-"));
    try {
      copyStudioBuildTree(tmp);
      const file = path.join(tmp, "ui", "studio", rel);
      const before = fs.readFileSync(file, "utf8");
      fs.writeFileSync(file, edit(before));
      assert.notEqual(fs.readFileSync(file, "utf8"), before, `the case for ${rel} changed nothing`);
      const r = spawnSync(process.execPath, [path.join(tmp, "ui", "studio", "build.mjs")], { encoding: "utf8" });
      assert.equal(r.status, 1, `${rel}: the build passed: ${r.stdout}`);
      assert.match(r.stderr, expected);
      assert.ok(!fs.existsSync(path.join(tmp, "data", "studio.html")), `${rel}: a refused build wrote the page`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});

// A key no module reaches is a sentence no person reads: it goes, or a module says it. A key ending in `_one` is the
// singular of its key (t() chooses it by the count); a key under a prefix the page completes at run time is reached by
// that prefix.
test("every key of the message tables is reached by a module of the page", () => {
  const text = sources.map((/** @type {any} */ s) => s.text).join("\n");
  const literals = new Set([...text.matchAll(/["'`](S\.[A-Za-z0-9_.-]*)/g)].map((m) => m[1]));
  const prefixes = [...literals].filter((l) => /[._-]$/.test(l));
  const reached = (/** @type {string} */ k) => literals.has(k) || prefixes.some((p) => k.startsWith(p));
  const unreached = Object.keys(studioTable("en")).filter((k) => !reached(k) && !(k.endsWith("_one") && reached(k.slice(0, -"_one".length))));
  assert.deepEqual(unreached, [], `keys of ui/studio/messages-studio.*.tsv that no module of ui/studio/src reaches: ${unreached.join(", ")}. Delete them from both tables, or use them`);
});

// The overrides of /studio-config are text per language; anything else is left out and named, never thrown by t()
// in a draw. hasMessage answers as t() looks up: the English overrides count.
test("message overrides that are not text are left out and named, and hasMessage follows the lookup of t()", () => {
  const warn = console.warn;
  /** @type {string[]} */
  const said = [];
  console.warn = (m) => said.push(String(m));
  try {
    const dropped = messages.setConfigMessages({ en: { "S.chrome.tab.try": 7, "S.x.only_in_en_override": "Only here" }, fr: null, de: { "S.chrome.tab.try": "Ausprobieren" } });
    assert.deepEqual(dropped, ["en.S.chrome.tab.try", "fr"]);
    assert.ok(said.some((m) => m.includes("en.S.chrome.tab.try")), "what was left out is not said");
    setCurrentLang("en");
    assert.equal(t("S.chrome.tab.try"), enMap["S.chrome.tab.try"], "a number replaced the message");
    setCurrentLang("fr");
    assert.equal(messages.hasMessage("S.x.only_in_en_override"), true, "hasMessage does not see an English override that t() falls back to");
    assert.equal(t("S.x.only_in_en_override"), "Only here");
  } finally {
    console.warn = warn;
    messages.setConfigMessages({});
    setCurrentLang("en");
  }
});

// French joins an elided word to a following vowel or h only, and English joins nothing. One precedence names a thing
// on the card and in its title.
test("an address said as words elides in French before a vowel only, and a card and a title say the same description", () => {
  setCurrentLang("fr");
  try {
    assert.equal(titles.humanizeAddressSlug("santé/vitamine-d-pour-adulte"), "Vitamine d pour adulte");
    assert.equal(titles.humanizeAddressSlug("compta/solde-d-un-groupe"), "Solde d'un groupe");
    assert.equal(titles.humanizeAddressSlug("a/attendre-jusqu-a-midi"), "Attendre jusqu'a midi");
    assert.equal(titles.humanizeAddressSlug("a/lorsqu-il-pleut"), "Lorsqu'il pleut");
    assert.equal(titles.humanizeAddressSlug("a/l-hotel"), "L'hotel");
  } finally {
    setCurrentLang("en");
  }
  assert.equal(titles.humanizeAddressSlug("a/user-s-account"), "User s account");
  const ruleEntry = { kind: "rule", address: "prices.md#deposit", description: "Deposit of thirty percent", summary: "Another sentence" };
  assert.equal(titles.shownTitle(ruleEntry, {}), "Deposit of thirty percent");
  assert.deepEqual(titles.cardTitleAndSubtitle(ruleEntry, {}), { title: "Deposit of thirty percent", when: "", summary: "" });
});

// The name of an input and its type are two words in the label of its field, and so in its accessible name.
test("a named value field reads its name and its type as two words", async () => {
  const tryFields = await src("screens/try-fields.js");
  const root = tryFields.namedValueFields([{ name: "nights", hint: "number" }], "t-", () => "", () => {});
  const label = tagged(root, "label")[0];
  assert.equal(textOf(label).replace(/\s+/g, " ").trim(), "nights number", `the label reads "${textOf(label)}"`);
});

test("X4 (B6): Studio screen modules render form-3 object envelopes cleanly with no [object Object] or TypeError", async () => {
  const thingTabs = await src("screens/thing-tabs.js");
  const thingMiddle = await import("../ui/studio/src/screens/thing-middle.js");
  const tryFound = await src("screens/try-found.js");
  const tryAnswerMod = await src("screens/try-answer.js");
  const trySave = await src("screens/try-save.js");
  const stubApp = { titles: { "sales/quote": "Quote", ".#cap": "Discount cap", "sales#cap2": "Local cap", ".": "Hut", sales: "Sales" }, lang: "en", params: {}, tools: new Set(["run"]) };

  // 1. at: renderWayTab / renderWalkList / renderLinkList with form-3 objects
  const wayEntry = {
    address: "sales/quote",
    kind: "way of working",
    raw: {
      walk: [
        { step: 1, label: "face", address: ".", file: "AGENTS.md", lines: 12, bytes: 240, note: "in scope" },
        { step: 2, label: "way of working", address: "sales/quote", file: "sales/quote/SKILL.md", lines: 8, bytes: 160, note: "" },
      ],
      delivered: [{ rule: ".#cap", title: "Discount cap", reason: "in scope" }],
      replaced: [{ rule: ".#old", title: "Old cap", replacer: "sales#cap2" }],
      read_not_delivered: [{ rule: ".#other", cause: "no scope line holds" }],
      delivered_from_beside: [{ rule: "shared#r", reason: "adopted" }],
    },
  };
  const wayParts = thingTabs.renderWayTab(wayEntry, stubApp);
  const wayText = wayParts.map(textOf).join("\n");
  assert.ok(!wayText.includes("[object Object]"), `renderWayTab leaked [object Object]: ${wayText}`);
  assert.ok(wayText.includes("20") && wayText.includes("2 steps"), `walkSums must sum steps and lines from form-3 objects: ${wayText}`);
  assert.ok(wayText.includes("Discount cap") && wayText.includes("sales/quote/SKILL.md"), `walk and delivered must render titles/files: ${wayText}`);

  // 2. why: renderReachTable & renderWhyResult with form-3 objects
  const reachNode = thingMiddle.renderReachTable([{ x: "sales", answer: "delivered", replacer: null }], stubApp);
  const reachText = textOf(reachNode);
  assert.ok(!reachText.includes("[object Object]") && reachText.includes("Sales") && reachText.includes("delivered"), `renderReachTable failed on form-3: ${reachText}`);
  const whyNode = thingMiddle.renderWhyResult({
    ok: true,
    result: {
      answer: "no scope line holds",
      way_of_working: "sales/quote",
      scope: [{ target: "reception", holds: "does not hold" }],
      chain: [{ part: "." }, { part: "sales" }],
    },
  }, stubApp);
  const whyText = textOf(whyNode);
  assert.ok(!whyText.includes("[object Object]"), `renderWhyResult leaked [object Object]: ${whyText}`);
  assert.ok(whyText.includes("reception") && whyText.includes("Sales"), `renderWhyResult must render scope target and chain parts: ${whyText}`);

  // 3. find: renderFound with form-3 words [{ word, n }] (both hit and empty)
  const foundEmpty = tryFound.renderFound({ resultEnv: { result: { searched: 4, hits: [], words: [{ word: "deposit", n: 0 }] } } }, stubApp);
  const emptyText = textOf(foundEmpty);
  assert.ok(!emptyText.includes("[object Object]") && emptyText.includes("deposit"), `nothingFound leaked [object Object]: ${emptyText}`);
  const foundHit = tryFound.renderFound({
    resultEnv: { result: { searched: 4, hits: [{ address: "sales/quote", kind: "way of working", title: "Quote", summary: "" }], words: [{ word: "quote", n: 1 }] } },
  }, stubApp);
  const hitText = textOf(foundHit);
  assert.ok(!hitText.includes("[object Object]") && hitText.includes("quote"), `wordCounts leaked [object Object]: ${hitText}`);

  // 4. run: renderRunResult & withExampleRow with form-3 inputs [{ name, value }]
  const runNode = tryAnswerMod.renderRunResult({ executed: "yes", script: "calc.mjs", inputs: [{ name: "nights", value: "2" }], code: 0, output: "100\n" });
  const runText = textOf(runNode);
  assert.ok(!runText.includes("[object Object]") && runText.includes("nights = 2"), `renderRunResult leaked [object Object]: ${runText}`);
  const withRow = trySave.withExampleRow(
    { address: "ops/calc#tool-echo", first: 1, texts: [{ address: "ops/calc#tool-echo", first: 1 }] },
    "## Tool: echo\n\n| nights | gives |\n| --- | --- |\n| 1 | 50 |",
    { inputs: [{ name: "nights", value: "2" }], output: "100" },
    [],
    { header: 3, last: 5 }
  );
  assert.ok(withRow && withRow.includes("| 2 | 100 |") && !withRow.includes("[object Object]"), `withExampleRow failed on form-3 inputs: ${withRow}`);

  // 5. test: renderTestResult (no columns) & foundWay with form-3 objects
  const testNode = tryTests.renderTestResult(
    {
      tool_examples: 2,
      passed: 1,
      failed: 0,
      not_executed: 1,
      tools: [
        { example: "ops/calc#tool-echo[a]", verdict: "not executed", output: "no interpreter" },
        { example: "ops/calc#tool-echo[b]", verdict: "passed", output: "b" },
      ],
      finding_examples: 1,
      hold: 1,
      lack: 0,
      finding_not_executed: 0,
      finding: [{ example: "examples.md#3", expected: "sales/quote", returned: "sales/quote", verdict: "holds" }],
    },
    {},
    stubApp,
    {}
  );
  const testText = textOf(testNode);
  assert.ok(!testText.includes("[object Object]"), `renderTestResult leaked [object Object]: ${testText}`);
  const testHeads = tagged(testNode, "th").map(textOf);
  assert.ok(testHeads.length >= 3, `renderTestResult must derive column headers from form-3 keys: ${JSON.stringify(testHeads)}`);
  const verdicts = tagged(testNode, "tbody")[0].childNodes.filter((n) => n.tagName !== "#text").map((r) => textOf(r));
  assert.ok(verdicts[0].includes("ops/calc#tool-echo[b]"), `runRowsFirst must keep executed rows before not-executed: ${JSON.stringify(verdicts)}`);
  const saveState = { resultEnv: { result: { finding: [{ example: "examples.md#3", expected: "sales/quote", returned: "sales/quote", verdict: "holds" }] } }, mode: "finder", ranQuery: "q" };
  await trySave.openSave(saveState, stubApp);
  assert.equal(saveState.saveWay, "sales/quote", `foundWay must read form-3 finding[0].returned: ${saveState.saveWay}`);
});

for (const [name, second, third] of queue) await suite.test(name, second, third);
suite.finish();
