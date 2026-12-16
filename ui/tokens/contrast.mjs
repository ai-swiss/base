#!/usr/bin/env node
// The contrast of the colour tokens, both themes, against WCAG 2.2 level AA.
//
//   node ui/tokens/contrast.mjs              prints the table; exits 1 when a pair is under its minimum
//   node ui/tokens/contrast.mjs --markdown   the same table as Markdown
//
// PAIRS is the declared list of what the design system puts on what. It is written by hand and
// never deduced from selectors: a component that pairs two tokens absent from this list is using
// a combination nobody measured, and the pair is added here first.

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { readTokens } from "./build-tokens.mjs";

const TEXT = 4.5; // WCAG 1.4.3, Contrast (Minimum): text under 24 px, or under 18.66 px bold
const SHAPE = 3; // WCAG 1.4.11, Non-text Contrast: the parts of a control and of a graphic needed to understand it

/** [foreground, background, minimum, what the pair is]. A minimum of 0 is a pair shown for the record:
 *  a decorative difference that carries no information on its own. */
export const PAIRS = [
  ["--ink", "--canvas", TEXT, "text on the page"],
  ["--ink", "--surface", TEXT, "text on a card"],
  ["--ink", "--sunken", TEXT, "text in a well, code"],
  ["--ink", "--hover", TEXT, "text on a hovered row or ghost button"],
  ["--ink", "--selected", TEXT, "text on a selected row"],
  ["--ink-soft", "--canvas", TEXT, "secondary text on the page"],
  ["--ink-soft", "--surface", TEXT, "secondary text on a card"],
  ["--ink-soft", "--sunken", TEXT, "secondary text in a well"],
  ["--muted", "--canvas", TEXT, "labels and captions on the page"],
  ["--muted", "--surface", TEXT, "labels and captions on a card, placeholder"],
  ["--muted", "--sunken", TEXT, "table head, disabled control"],
  ["--muted", "--hover", TEXT, "caption on a hovered row"],
  ["--muted", "--selected", TEXT, "caption on a selected row"],
  ["--on-action", "--action", TEXT, "label of a primary button, selected segment, toast"],
  ["--on-action", "--action-hover", TEXT, "label of a hovered primary button"],
  ["--danger", "--surface", TEXT, "error text on a card"],
  ["--danger", "--canvas", TEXT, "error text on the page"],
  ["--danger", "--danger-bg", TEXT, "error text on its banner"],
  ["--ink", "--danger-bg", TEXT, "sentence of an error banner"],
  ["--on-danger", "--danger-strong", TEXT, "label of a destructive button"],
  ["--on-danger", "--danger-strong-hover", TEXT, "label of a hovered destructive button"],
  ["--warn", "--surface", TEXT, "date warning on a card"],
  ["--warn", "--warn-bg", TEXT, "date warning on its banner"],
  ["--ink", "--warn-bg", TEXT, "sentence of a warning banner"],
  ["--ok", "--surface", TEXT, "receipt on a card"],
  ["--ok", "--ok-bg", TEXT, "receipt on its banner"],
  ["--ink", "--ok-bg", TEXT, "sentence of a success banner"],
  ["--info", "--surface", TEXT, "information on a card"],
  ["--info", "--info-bg", TEXT, "information on its banner"],
  ["--ink", "--info-bg", TEXT, "sentence of an information banner"],
  ["--add-ink", "--add-bg", TEXT, "added line of a change"],
  ["--add-ink", "--add-mark", TEXT, "added words inside the line"],
  ["--del-ink", "--del-bg", TEXT, "removed line of a change"],
  ["--del-ink", "--del-mark", TEXT, "removed words inside the line"],
  ["--muted", "--add-bg", TEXT, "line number of an added line"],
  ["--muted", "--del-bg", TEXT, "line number of a removed line"],
  ["--muted", "--danger-bg", TEXT, "caption inside a danger card"],

  ["--line-strong", "--surface", SHAPE, "edge of a control on a card"],
  ["--line-strong", "--canvas", SHAPE, "edge of a control on the page"],
  ["--line-strong", "--sunken", SHAPE, "edge of a control in a well, of a disabled control"],
  ["--line-strong", "--hover", SHAPE, "edge of a hovered control"],
  ["--focus", "--surface", SHAPE, "focus ring on a card"],
  ["--focus", "--canvas", SHAPE, "focus ring on the page"],
  ["--focus", "--sunken", SHAPE, "focus ring in a well"],
  ["--focus", "--selected", SHAPE, "focus ring on a selected row"],
  ["--action", "--surface", SHAPE, "primary fill, tab underline, selected segment on a card"],
  ["--action", "--canvas", SHAPE, "the same on the page"],
  ["--action", "--sunken", SHAPE, "selected segment on its track"],
  ["--action", "--selected", SHAPE, "ink bar of a selected row"],
  ["--danger-strong", "--surface", SHAPE, "destructive fill on a card"],
  ["--danger-strong", "--canvas", SHAPE, "destructive fill on the page"],
  ["--danger", "--danger-bg", SHAPE, "edge and icon of an error banner"],
  ["--warn", "--warn-bg", SHAPE, "edge and icon of a warning banner"],
  ["--ok", "--ok-bg", SHAPE, "edge and icon of a success banner"],
  ["--info", "--info-bg", SHAPE, "edge and icon of an information banner"],
  ["--brand", "--surface", SHAPE, "the mark on a card"],
  ["--brand", "--canvas", SHAPE, "the mark on the page"],

  ["--line", "--surface", 0, "divider, card edge (decorative)"],
  ["--line", "--canvas", 0, "divider on the page (decorative)"],
  ["--surface", "--canvas", 0, "card against page (the card edge separates them)"],
  ["--selected", "--surface", 0, "selected fill (always with an ink bar or weight 600)"],
  ["--add-mark", "--add-bg", 0, "added words against their line (decorative: the whole removed and added lines are shown with their - and + signs, so no information rests on the tint)"],
  ["--del-mark", "--del-bg", 0, "removed words against their line (decorative: the whole removed and added lines are shown with their - and + signs, so no information rests on the tint)"],
  ["--hover", "--surface", 0, "hover fill (a transient cue)"],
];

function channels(value, name) {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (!hex) throw new Error(`ui/tokens/tokens.css: ${name} is "${value}"; a token measured for contrast must be an opaque six-digit hex colour.`);
  return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16) / 255);
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two opaque hex colours. */
export function ratio(a, b) {
  const [hi, lo] = [luminance(channels(a, "a colour")), luminance(channels(b, "a colour"))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The value of a token in a theme, following `var(--x)` to a literal. */
export function resolve(tokens, theme, name, seen = []) {
  if (seen.includes(name)) throw new Error(`ui/tokens/tokens.css: ${[...seen, name].join(" -> ")} refers to itself.`);
  const value = (theme === "dark" && tokens.dark.get(name)) || tokens.light.get(name);
  if (value === undefined) throw new Error(`ui/tokens/tokens.css: ${name} is used by ui/tokens/contrast.mjs and is not defined.`);
  const alias = /^var\((--[a-z0-9-]+)\)$/.exec(value);
  return alias ? resolve(tokens, theme, alias[1], [...seen, name]) : value;
}

/** Every pair measured in both themes: [{ fg, bg, min, role, light: { fgValue, bgValue, ratio, pass }, dark: {...} }]. */
export function measure(tokens = readTokens()) {
  return PAIRS.map(([fg, bg, min, role]) => {
    const row = { fg, bg, min, role };
    for (const theme of ["light", "dark"]) {
      const fgValue = resolve(tokens, theme, fg), bgValue = resolve(tokens, theme, bg);
      const r = ratio(fgValue, bgValue);
      // Compared as displayed, so that a line never reads "4.50 FAIL".
      row[theme] = { fgValue, bgValue, ratio: r, pass: Math.floor(r * 100) / 100 >= min };
    }
    return row;
  });
}

const shown = (r) => (Math.floor(r * 100) / 100).toFixed(2);
const kind = (min) => (min === TEXT ? "text" : min === SHAPE ? "non-text" : "decorative");

/** The rows of measure() as text for a terminal, one block per theme. A ratio is floored to two decimals, so that
 *  4.495 prints 4.49 FAIL against 4.5: the line never reads as passing what the pair fails. */
export function plainTable(rows) {
  const lines = [];
  for (const theme of ["light", "dark"]) {
    lines.push(`== ${theme}`);
    for (const row of rows) {
      const m = row[theme];
      const verdict = row.min === 0 ? "" : m.pass ? `>= ${row.min}` : `FAIL (< ${row.min})`;
      lines.push(`${(row.fg + " on " + row.bg).padEnd(40)} ${m.fgValue} / ${m.bgValue}  ${shown(m.ratio).padStart(5)}:1  ${verdict.padEnd(14)} ${row.role}`);
    }
  }
  return lines.join("\n") + "\n";
}

/** The rows of measure() as one Markdown table, ratios floored to two decimals as in plainTable. */
export function markdownTable(rows) {
  const lines = ["| Foreground | Background | Kind | Minimum | Light | Dark | Use |", "|---|---|---|---|---|---|---|"];
  for (const row of rows) {
    const cell = (m) => `\`${m.fgValue}\` on \`${m.bgValue}\`: ${shown(m.ratio)}${row.min === 0 || m.pass ? "" : " **FAIL**"}`;
    lines.push(`| \`${row.fg}\` | \`${row.bg}\` | ${kind(row.min)} | ${row.min === 0 ? "none" : row.min + ":1"} | ${cell(row.light)} | ${cell(row.dark)} | ${row.role} |`);
  }
  return lines.join("\n") + "\n";
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--markdown")) {
    process.stderr.write("usage: node ui/tokens/contrast.mjs [--markdown]\n");
    process.exitCode = 2;
  } else {
    try {
      const rows = measure();
      process.stdout.write(args.length ? markdownTable(rows) : plainTable(rows));
      const failures = rows.flatMap((row) => ["light", "dark"].filter((t) => !row[t].pass).map((t) => `${row.fg} on ${row.bg} (${t}): ${shown(row[t].ratio)}:1, minimum ${row.min}:1`));
      if (failures.length) {
        process.stderr.write(`ui/tokens/tokens.css: ${failures.length} colour pair(s) under the minimum:\n  ${failures.join("\n  ")}\nChange the value in ui/tokens/tokens.css, then run: node ui/tokens/contrast.mjs\n`);
        process.exitCode = 1;
      }
    } catch (error) {
      process.stderr.write(error.message + "\n");
      process.exitCode = 1;
    }
  }
}
