// A feedback item as a file of the part `feedback`: its path and its text, with the link back to the thing it is about.

import { todayIsoDate } from "./text.js";

// The words of a file name: lower case letters, digits and hyphens, so that no slug or id can leave `feedback/`.
const fileWord = (value, fallback) => String(value || fallback).replace(/[^a-z0-9-]/gi, "-").toLowerCase() || fallback;

// The reporter as a double-quoted YAML scalar: control characters (a newline of a pasted name included) become a
// space, a double quote becomes a single one and the backslash is escaped, so the header keeps one line and one value.
function yamlQuoted(value) {
  const flat = Array.from(String(value), (ch) => (ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f ? " " : ch)).join("");
  return '"' + flat.replace(/\\/g, "\\\\").replace(/"/g, "'") + '"';
}

// The Markdown link to the thing, relative to `feedback/`: the file of the thing, and its heading when the
// address names one (a way of working of an AGENTS.md is the heading named by its last segment).
function aboutLine({ address, file, kind }) {
  const hashAt = address.indexOf("#");
  const heading = hashAt !== -1
    ? address.slice(hashAt)
    : kind === "way of working" && /(^|\/)AGENTS\.md$/.test(file)
      ? "#" + address.slice(address.lastIndexOf("/") + 1)
      : "";
  const rawTarget = file ? `../${file}${heading}` : address === "." ? "../AGENTS.md" : "";
  if (!rawTarget) return `About: ${address}`;
  const target = /[\s()]/.test(rawTarget) ? `<${rawTarget}>` : rawTarget;
  const label = address.replace(/[\[\]\r\n]/g, "") || "item";
  return `About: [${label}](${target})`;
}

// `fields`: id, slug, date, reporter, happened, expected, and the address, file and kind of the thing.
export function feedbackFileText(fields) {
  const id = fileWord(fields.id, "fb-item");
  // The local day, as the screen gives it: a UTC day would be yesterday or tomorrow near midnight.
  const day = fields.date || todayIsoDate();
  const happened = String(fields.happened || "");
  const text = [
    "---",
    `id: ${id}`,
    `reported: ${day}`,
    `reporter: ${yamlQuoted(fields.reporter || "Studio")}`,
    "severity: medium",
    "status: open",
    "---",
    `# ${(happened || "Feedback").split(/\r?\n/)[0].slice(0, 80)}`,
    "",
    `What happened: ${happened}`,
    "",
    `What was expected: ${String(fields.expected || "")}`,
    "",
    aboutLine({ address: String(fields.address || ""), file: String(fields.file || ""), kind: String(fields.kind || "") }),
    ""
  ].join("\n");
  return { path: `feedback/${id}-${fileWord(fields.slug, "item")}.md`, text };
}
