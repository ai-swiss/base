// The Markdown that the documentation reader of the Guide drawer draws: headings, paragraphs, lists, quotes, code
// blocks and tables, and inside a line code spans, links, strong and emphasis. Pure functions with no DOM, so
// test-studio-units reads every document of docs/ through them. What they do not know stays as written: a
// construct outside this list shows its marks, it is never dropped (program §5.16, How the page is built, and its
// acceptance).

const INLINE = /(`[^`]+`|\[[^\]\n]+\]\([^)\s]+\)|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\s][^*\n]*\*|(?<![\w])_[^_\s][^_\n]*_(?![\w]))/g;

// The tokens of one line: {type: "text" | "code" | "strong" | "em" | "link", text, href?, children?}. A link
// keeps its target in `href`; the text of a link, a strong or an emphasis is read again into `children`.
export function inlineTokens(text) {
  const out = [];
  const s = String(text || "");
  let last = 0;
  for (const m of s.matchAll(INLINE)) {
    if (m.index > last) out.push({ type: "text", text: s.slice(last, m.index) });
    const tok = m[0];
    if (tok.startsWith("`")) out.push({ type: "code", text: tok.slice(1, -1) });
    else if (tok.startsWith("[")) {
      const close = tok.indexOf("](");
      out.push({ type: "link", text: tok.slice(1, close), href: tok.slice(close + 2, -1), children: inlineTokens(tok.slice(1, close)) });
    } else if (tok.startsWith("**") || tok.startsWith("__")) out.push({ type: "strong", text: tok.slice(2, -2), children: inlineTokens(tok.slice(2, -2)) });
    else out.push({ type: "em", text: tok.slice(1, -1), children: inlineTokens(tok.slice(1, -1)) });
    last = m.index + tok.length;
  }
  if (last < s.length) out.push({ type: "text", text: s.slice(last) });
  return out;
}

// The blocks of a document: {type: "h2" | "h3" | "h4" | "p" | "quote", text}, {type: "ul" | "ol", items},
// {type: "pre", text} for a code block fenced by backticks or tildes, and {type: "table", header, rows} for a pipe table. Comments
// of HTML on their own line are left out, and so is a header: a line 1 that is exactly `---` opens it and
// the next line that is exactly `---` closes it, both included (format §3.4, The grammar of each file). A header
// left open is not one: its lines stay in the text, where the fault shows (E250 in `check`). A `---` anywhere else
// is a line of the body. The lines `Names: <name>` of the field block that follows the title `# ` of the page at
// once, with no empty line between, are the other names of the thing, the field `Names:` of the format: they become
// one block {type: "names", items}, drawn right under the title with the label of Details. The other lines of that
// block (`Use when:`, `Follows:`) stay lines of the body, in their order, and do not end it. A line `Names:` anywhere
// else stays a line of the body, as written.
const FIELD_BLOCK_LINE = /^(Use when|Follows):\s/;
function splitTableRow(rawLine) {
  let s = rawLine.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells = [];
  let cur = "";
  let inCode = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "`") {
      inCode = !inCode;
      cur += ch;
    } else if (ch === "\\" && i + 1 < s.length && s[i + 1] === "|" && !inCode) {
      cur += "|";
      i++;
    } else if (ch === "|" && !inCode) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

// The lines of the body: the header `---` ... `---` of line 1 left out when it is closed.
function bodyLines(mdText) {
  const lines = String(mdText || "").replace(/\r\n/g, "\n").split("\n");
  if (lines[0] === "---") {
    const close = lines.indexOf("---", 1);
    if (close > 0) return lines.slice(close + 1);
  }
  return lines;
}

// A fence opens with three backticks or three tildes, or more, and is closed by a line of the same mark, at least as
// long and with nothing after it: inside, a `#` or a `|` line is code, never a heading or a table.
const FENCE = /^(`{3,}|~{3,})/;

function closesFence(line, fence) {
  const m = FENCE.exec(line);
  return Boolean(m) && m[1][0] === fence[0] && m[1].length >= fence.length && line.slice(m[1].length).trim() === "";
}

// The pipe lines gathered: a table when the second line is a delimiter row, else the lines as written.
function tableBlock(table) {
  const delimCells = table.length >= 2 ? splitTableRow(table[1]) : [];
  if (delimCells.length > 0 && delimCells.every((c) => /^:?-{2,}:?$/.test(c))) {
    return { type: "table", header: splitTableRow(table[0]), rows: table.slice(2).map(splitTableRow) };
  }
  return { type: "pre", text: table.join("\n") };
}

// The block of a heading line, or null.
function headingBlock(line) {
  const h = /^(#{1,6})\s+(.*)$/.exec(line);
  if (!h) return null;
  return { type: h[1].length <= 1 ? "h2" : h[1].length === 2 ? "h3" : "h4", text: h[2], top: h[1].length === 1 };
}

// The mark that opens an HTML comment, written in two pieces: the page script is inlined in a <script> element, which
// that mark would change (ui/studio/build.mjs refuses it).
const COMMENT_OPEN = "<" + "!--";

// The reader keeps one open block of each kind that spans lines (a list, a table, a quote, a code fence, the names
// under the title) and closes them in `flush` when a line of another kind comes.
function blockReader() {
  const blocks = [];
  let fence = null;
  let code = [];
  let list = null;
  let table = [];
  let quote = [];
  let names = null;
  const flush = () => {
    if (list) blocks.push(list);
    list = null;
    if (table.length) blocks.push(tableBlock(table));
    table = [];
    if (quote.length) blocks.push({ type: "quote", text: quote.join(" ") });
    quote = [];
  };
  // The names gathered, placed right under the title.
  const closeNames = () => {
    if (names && names.items.length > 0) blocks.splice(names.at, 0, { type: "names", items: names.items });
    names = null;
  };
  // The lines `Names:` of the field block under the title; returns true when the line was one of them.
  const takeName = (raw) => {
    if (!names) return false;
    const n = /^Names:\s+(\S.*)$/.exec(raw.trim());
    if (n) {
      names.items.push(n[1]);
      return true;
    }
    if (FIELD_BLOCK_LINE.test(raw.trim())) {
      blocks.push({ type: "p", text: raw.trim() });
      return true;
    }
    closeNames();
    return false;
  };
  // A fence line, or a line inside a fence; returns true when the line was taken.
  const takeCode = (raw) => {
    const trimmed = raw.trim();
    if (fence) {
      if (closesFence(trimmed, fence)) {
        blocks.push({ type: "pre", text: code.join("\n") });
        code = [];
        fence = null;
      } else code.push(raw);
      return true;
    }
    const open = FENCE.exec(trimmed);
    if (!open) return false;
    flush();
    fence = open[1];
    return true;
  };
  const takeList = (raw, line) => {
    const unindented = !/^\s/.test(raw);
    const ul = unindented ? /^[-*+]\s+(.*)$/.exec(line) : null;
    const ol = unindented ? /^\d+[.)]\s+(.*)$/.exec(line) : null;
    if (ul || ol) {
      const type = ul ? "ul" : "ol";
      if (!list || list.type !== type || table.length || quote.length) {
        flush();
        list = { type, items: [] };
      }
      list.items.push((ul || ol)[1]);
      return true;
    }
    if (list && /^\s/.test(raw)) {
      // A line indented under a list item continues it.
      list.items[list.items.length - 1] += " " + line;
      return true;
    }
    return false;
  };
  const read = (raw) => {
    if (takeName(raw) || takeCode(raw)) return;
    const line = raw.trim();
    if (!line || (line.startsWith(COMMENT_OPEN) && line.endsWith("-->"))) return flush();
    if (line.startsWith("|")) {
      if (list || quote.length) flush();
      table.push(line);
      return;
    }
    if (/^>\s?/.test(line)) {
      if (list || table.length) flush();
      quote.push(line.replace(/^>\s?/, ""));
      return;
    }
    const heading = headingBlock(line);
    if (heading) {
      flush();
      blocks.push({ type: heading.type, text: heading.text });
      if (heading.top && blocks.length === 1) names = { items: [], at: 1 };
      return;
    }
    if (takeList(raw, line)) return;
    flush();
    blocks.push({ type: "p", text: line });
  };
  const end = () => {
    closeNames();
    flush();
    if (fence && code.length) blocks.push({ type: "pre", text: code.join("\n") });
    return blocks;
  };
  return { read, end };
}

export function markdownBlocks(mdText) {
  const reader = blockReader();
  for (const raw of bodyLines(mdText)) reader.read(raw);
  return reader.end();
}
