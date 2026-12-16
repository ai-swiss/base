// The edits of the page as the lines of a change: one JSON array per line. Each edit has one name per field:
// `address`, `token`, `where`, `old`, `next`, `text` (program §2.13, the edit lines of `change --edits`).

import { feedbackFileText } from "./feedback.js";

// A text as a change carries it: its lines joined by line feeds, with no empty line at its end.
/** @param {any} text */
function writeText(text) {
  return String(text ?? "").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
}

function exampleLines(ed) {
  if (ed.tool && typeof ed.text === "string") {
    // A run of a tool kept as an example: the text of the tool with its new example row, built by the screen.
    return [["write", "tool", String(ed.tool), writeText(ed.text)]];
  }
  if (ed.request && ed.expected_way) {
    const path = String(ed.examples_file || "examples.md");
    const entry = `- ${String(ed.request).replace(/\s+/g, " ").trim()} => ${String(ed.expected_way).trim()}\n`;
    if (typeof ed.existing_text === "string" && ed.existing_text.trim().length > 0) {
      const before = ed.existing_text.endsWith("\n") ? ed.existing_text : ed.existing_text + "\n";
      return [["write", "file", path, writeText(before + entry)]];
    }
    return [["write", "file", path, entry.trimEnd()]];
  }
  // An example the page cannot write is sent as an edit the program refuses: nothing is dropped in silence.
  return [["add_example"]];
}

// One function per edit of the page; each returns the lines it becomes.
const LINES = {
  // A missing title is sent as it is and refused by the program, like every malformed edit.
  start: (ed) => [ed.title ? ["start", String(ed.title)] : ["start"]],
  // One edit per field, the token as the format spells it (`title`, a field token, `meta.<key>`).
  set_field: (ed) => [["set", String(ed.address || ""), String(ed.token || ""), ...(Array.isArray(ed.values) ? ed.values.map(String) : [String(ed.value ?? "")])]],
  // The kind is chosen by the screen from the kind of the thing; a missing kind is refused by the program.
  write_text: (ed) => [["write", String(ed.kind || ""), String(ed.address || ""), writeText(ed.text)]],
  row: (ed) => [["row", String(ed.address || ""), ...(Array.isArray(ed.cells) ? ed.cells.map(String) : [])]],
  pin: (ed) => [["pin", String(ed.where || "")]],
  fetch: (ed) => [["fetch", String(ed.where || ""), String(ed.repo || ""), String(ed.tag || ""), ...(ed.folder ? [String(ed.folder)] : [])]],
  renew_record: (ed) => [["record", String(ed.address || "")]],
  // No line: an empty change writes the index pages again.
  rebuild_pages: () => [],
  // No line: a proposal waiting under `.proposed/` is the member `put` of the change (envelope.js).
  put: () => [],
  replace_reference: (ed) => [["replace", String(ed.where || ""), String(ed.old ?? ""), String(ed.next ?? "")]],
  add_feedback: (ed) => {
    const file = feedbackFileText(ed);
    const lines = ed.make_part ? [["write", "part", "feedback", "# Feedback\n\nReports from use."]] : [];
    return lines.concat([["write", "file", file.path, writeText(file.text)]]);
  },
  close_feedback: (ed) => [["set", String(ed.where || ""), "meta.status", "fixed"]],
  add_example: exampleLines
};

// The proposals of the active change as the member `put` takes them, `<path>=<file under .proposed/>`, as
// `base change --put` names them.
/** @param {any[]} edits @returns {string[]} */
export function putsOf(edits) {
  return (edits || []).filter((ed) => ed && ed.op === "put").map((ed) => String(ed.where || "") + "=" + String(ed.file || ""));
}

export function compileEditsToChange(edits) {
  const lines = [];
  for (const ed of edits || []) {
    if (!ed || typeof ed !== "object") continue;
    if (Array.isArray(ed)) lines.push(ed);
    // An edit proposed by an extension, or given as written, keeps its own line.
    else if (Array.isArray(ed.raw)) lines.push(ed.raw.map(String));
    else if (Object.prototype.hasOwnProperty.call(LINES, ed.op)) lines.push(...LINES[ed.op](ed));
    // An edit this page does not know is sent under its own name: the preview refuses it.
    else lines.push([String(ed.op || "")]);
  }
  return lines.map((line) => JSON.stringify(line) + "\n").join("");
}

// The command a read-only page gives for a change: the change on standard input of `base keep <witness> --edits -`,
// the witness of its print, or of `base change --edits -` when there is none, which only prints. A print of no edit of
// the page (the files on the disk, `back`, proposals put) is kept by `base keep <witness>` with the same members.
/** @param {string | null} changeText @param {string} witness @param {any} [members] */
export function readonlyKeepCommand(changeText, witness, members) {
  const quote = (/** @type {any} */ s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
  if (changeText === null) {
    const m = members || {};
    const words = ["base", witness ? "keep" : "change"].concat(witness ? [quote(witness)] : []);
    if (m.back) words.push("--back", quote(m.back));
    if (m.pages) words.push("--pages");
    for (const p of m.only || []) words.push("--only", quote(p));
    for (const p of m.put || []) words.push("--put", quote(p));
    return words.join(" ");
  }
  return "printf '%s\\n' " + quote(String(changeText).trimEnd()) + (witness ? " | base keep " + quote(witness) + " --edits -" : " | base change --edits -");
}

// The command a read-only page gives for the edits of the page: a change of proposals alone by its member `put`, any
// other by its lines.
/** @param {any[]} edits @param {string} witness */
export function keepCommandOf(edits, witness) {
  const put = putsOf(edits);
  return put.length > 0 && put.length === edits.length ? readonlyKeepCommand(null, witness, { put }) : readonlyKeepCommand(compileEditsToChange(edits), witness);
}
