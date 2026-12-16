// The Markdown forms of specs/program.md that scripts/extract-data.mjs reads and writes: a section between two
// headings, a table, a fenced block, block quotes, and the pages of Annex B. Each function takes and returns text
// and touches no file, so that test/test-build-scripts.mjs can try each form on a few lines; the script keeps what
// reads and writes files, the comparisons and the modes.

export function sectionBounds(text, heading, nextHeadingRe) {
  const start = text.indexOf(heading);
  if (start === -1) throw new Error(`Section not found: ${heading}`);
  if (text.indexOf(heading, start + heading.length) !== -1) throw new Error(`Section heading stands twice: ${heading}`);
  const bodyStart = start + heading.length;
  const m = nextHeadingRe.exec(text.slice(bodyStart));
  if (!m) throw new Error(`End of section not found: ${heading}`);
  return [bodyStart, bodyStart + m.index];
}

export function extractSection(text, heading, nextHeadingRe) {
  const [a, b] = sectionBounds(text, heading, nextHeadingRe);
  return text.slice(a, b);
}

export function replaceBetween(text, heading, nextHeadingRe, fn) {
  const [a, b] = sectionBounds(text, heading, nextHeadingRe);
  return text.slice(0, a) + fn(text.slice(a, b)) + text.slice(b);
}

/**
 * The cells of one table row, trimmed. As in GitHub Markdown, every `|` ends a cell, inside a code span too, except
 * `\|`, which is a `|` of the cell; every other backslash stays as written.
 */
export function tableCells(line) {
  if (!line.startsWith('|') || !line.endsWith('|') || line.endsWith('\\|')) throw new Error(`A table row starts and ends with an unescaped |: ${line}`);
  const cells = [];
  let cell = '';
  for (let i = 1; i < line.length - 1; i++) {
    if (line[i] === '\\' && line[i + 1] === '|') {
      cell += '|';
      i++;
    } else if (line[i] === '|') {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += line[i];
    }
  }
  cells.push(cell.trim());
  return cells;
}

/** One table row from its cells: the inverse of tableCells for a cell with no line feed and no surrounding space. */
export function tableRow(cells) {
  return `| ${cells.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`;
}

/**
 * The rows of the first table of a section as TSV, one line per row, header and delimiter rows left out. A row with
 * another number of cells than the header stops the read, naming the row: a `|` meant inside a cell and written
 * without its backslash would otherwise shift every cell after it.
 */
export function extractTableTsv(sectionText, where) {
  const rows = [];
  let header = null;
  let seenDelim = false;
  for (const line of sectionText.split('\n')) {
    if (line.startsWith('|') && line.endsWith('|')) {
      const cells = tableCells(line);
      if (header === null) {
        header = cells;
        continue;
      }
      if (!seenDelim) {
        seenDelim = true;
        continue;
      }
      if (cells.length !== header.length) {
        throw new Error(`${where}: the row "${line}" has ${cells.length} cells, the header has ${header.length}; a | inside a cell is written \\|`);
      }
      if (cells.some((c) => c.includes('\t'))) throw new Error(`${where}: the row "${line}" holds a tab, which its TSV line cannot carry`);
      rows.push(cells.join('\t'));
    } else if (header !== null) {
      break;
    }
  }
  if (rows.length === 0) throw new Error(`${where}: the table holds no row`);
  return rows.join('\n') + '\n';
}

export function extractFirstCodeBlock(sectionText, where) {
  let fence = null;
  let closed = false;
  const out = [];
  for (const line of sectionText.split('\n')) {
    if (fence === null) {
      const m = /^(`{3,})$/.exec(line);
      if (m) fence = m[1];
    } else {
      if (line === fence) {
        closed = true;
        break;
      }
      out.push(line);
    }
  }
  if (fence === null || !closed) throw new Error(`${where}: the block is missing or not closed`);
  return out.join('\n') + '\n';
}

export function extractBlockquotes(sectionText) {
  const blocks = [];
  let cur = [];
  for (const line of sectionText.split('\n')) {
    if (line.startsWith('>')) {
      cur.push(line === '>' ? '' : line.replace(/^> ?/, ''));
    } else if (cur.length) {
      blocks.push(cur.join('\n'));
      cur = [];
    }
  }
  if (cur.length) blocks.push(cur.join('\n'));
  return blocks;
}

/** Replace the block quotes of a section, in order, by new paragraphs (each block: a list of paragraphs). */
export function replaceBlockquotes(sectionText, newBlocks) {
  const lines = sectionText.split('\n');
  const out = [];
  let n = 0;
  let i = 0;
  while (i < lines.length) {
    if (lines[i].startsWith('>')) {
      while (i < lines.length && lines[i].startsWith('>')) i++;
      if (n >= newBlocks.length) throw new Error('More block quotes in the section than kernels paragraphs to write');
      out.push(newBlocks[n].map((p) => `> ${p}`).join('\n>\n'));
      n++;
    } else {
      out.push(lines[i]);
      i++;
    }
  }
  if (n !== newBlocks.length) throw new Error(`The section holds ${n} block quotes, ${newBlocks.length} are expected`);
  return out.join('\n');
}

/** The pages of Annex B: each `**`path`**` line, then a fenced block that is read up to the fence of the same length. */
export function extractGuidePages(programText) {
  const annexB = extractSection(programText, '## Annex B. The guide', /\n## Annex C\./);
  const lines = annexB.split('\n');
  const pages = [];
  let i = 0;
  while (i < lines.length) {
    const m = /^\*\*`([^`]+)`\*\*$/.exec(lines[i]);
    if (m) {
      const path = m[1];
      const titleLine = i;
      i++;
      while (i < lines.length && lines[i].trim() === '') i++;
      const fm = /^(`{3,})$/.exec(lines[i] || '');
      if (!fm) throw new Error(`Annex B: no fence opens the page ${path}`);
      const fence = fm[1];
      const openLine = i;
      i++;
      const body = [];
      while (i < lines.length && lines[i] !== fence) {
        body.push(lines[i]);
        i++;
      }
      if (i >= lines.length) throw new Error(`Annex B: the fence of the page ${path} is not closed`);
      pages.push({ path, text: body.join('\n'), titleLine, openLine, closeLine: i });
    }
    i++;
  }
  return { pages, lines };
}

/** The fence of a page: one backtick more than the longest run of backticks that starts a line of it, three at least. */
export function fenceFor(text) {
  let longest = 0;
  for (const line of text.split('\n')) {
    const m = /^`+/.exec(line);
    if (m && m[0].length > longest) longest = m[0].length;
  }
  return '`'.repeat(Math.max(3, longest + 1));
}
