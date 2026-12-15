// Text from bytes: one strict UTF-8 decoder for every reader of the program, and the lines of a text.

const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/**
 * The text of bytes that are well-formed UTF-8, or null. A leading byte order mark stays the first character of
 * the text: what a file or a script holds is read as it is, never with a character dropped (format §3.4, The
 * result of a call: the raw output is preserved verbatim, a byte order mark included).
 */
export function decodeUtf8(bytes) {
  try {
    return STRICT_UTF8.decode(bytes);
  } catch {
    return null;
  }
}

/** Whether bytes are a text: well-formed UTF-8 that holds no NUL. */
export function isText(bytes) {
  if (!bytes) return false;
  if (bytes.includes(0)) return false;
  return decodeUtf8(bytes) !== null;
}

/** The lines of a text without their endings; CR LF, LF and a lone CR each end a line, and a last ending adds no line. */
export function linesOf(text) {
  if (!text) return [];
  const norm = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (norm === '') return [];
  return norm.endsWith('\n') ? norm.slice(0, -1).split('\n') : norm.split('\n');
}

/**
 * The name of an entry from its stored bytes: read as UTF-8, with each maximal run of bytes that are no UTF-8
 * written as one U+FFFD (format §3.1, State, and bytes to lines; the cases are those of `suite/names.tsv`).
 */
export function decodeEntryName(buf) {
  const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  let out = '';
  let inBadRun = false;
  let i = 0;
  const n = bytes.length;
  const isCont = (b) => b >= 0x80 && b <= 0xbf;
  while (i < n) {
    const b0 = bytes[i];
    if (b0 <= 0x7f) {
      out += String.fromCharCode(b0);
      inBadRun = false;
      i += 1;
      continue;
    }
    if (b0 >= 0xc2 && b0 <= 0xdf && i + 1 < n && isCont(bytes[i + 1])) {
      const cp = ((b0 & 0x1f) << 6) | (bytes[i + 1] & 0x3f);
      out += String.fromCodePoint(cp);
      inBadRun = false;
      i += 2;
      continue;
    }
    if (i + 2 < n && isCont(bytes[i + 2])) {
      const b1 = bytes[i + 1];
      const ok3 =
        (b0 === 0xe0 && b1 >= 0xa0 && b1 <= 0xbf) ||
        (((b0 >= 0xe1 && b0 <= 0xec) || (b0 >= 0xee && b0 <= 0xef)) && isCont(b1)) ||
        (b0 === 0xed && b1 >= 0x80 && b1 <= 0x9f);
      if (ok3) {
        const cp = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (bytes[i + 2] & 0x3f);
        out += String.fromCodePoint(cp);
        inBadRun = false;
        i += 3;
        continue;
      }
    }
    if (i + 3 < n && isCont(bytes[i + 2]) && isCont(bytes[i + 3])) {
      const b1 = bytes[i + 1];
      const ok4 =
        (b0 === 0xf0 && b1 >= 0x90 && b1 <= 0xbf) ||
        (b0 >= 0xf1 && b0 <= 0xf3 && isCont(b1)) ||
        (b0 === 0xf4 && b1 >= 0x80 && b1 <= 0x8f);
      if (ok4) {
        const cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
        out += String.fromCodePoint(cp);
        inBadRun = false;
        i += 4;
        continue;
      }
    }
    if (!inBadRun) {
      out += '\ufffd';
      inBadRun = true;
    }
    i += 1;
  }
  return out;
}

/**
 * The lines of a file of the state, or null where the state has no files (a facts text) or no such file. The bytes
 * are read as UTF-8, and the lines are those of linesOf.
 *
 * @param {Map<string, Buffer>|null} files the files of the state
 * @param {string} path the path of the file from the root
 * @returns {string[]|null}
 */
export function getFileLines(files, path) {
  if (!files) return null;
  const buf = files.get(path);
  if (!buf) return null;
  return linesOf(buf.toString('utf8'));
}
