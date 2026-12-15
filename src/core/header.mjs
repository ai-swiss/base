// The header of a file, the lines between two `---` at its top: where it ends, the form of a value written in it,
// and the change of one key (program §2.13, <hvalue>).

/** The form of a key of a header, which is also that of the key of a `Meta:` line. */
export const META_KEY_RE = /^[a-z][a-z0-9-]*$/;

/** The keys of a skill header that the format reads itself: no `Meta:` line and no `set` of a `meta.` token writes one of them. */
export const RESERVED_HEADER_KEYS = new Set(['name', 'description', 'metadata', 'kind']);

const FORBIDDEN_FIRST_HVALUE = new Set([
  ' ', '\t', '`', '"', "'", '[', ']', '{', '}', '>', '|', '*', '&', '!', '%', '@', '#', ',', '-', '?',
]);

/**
 * A value as the program writes it in a header: plain where its first character, its content and its end allow,
 * otherwise between double quotes with `\` and `"` escaped; null for a value with a line ending, which no header
 * holds. M reads back exactly the characters given, in both forms (program §2.13, `apply`, A header value).
 */
export function formatHeaderValue(value) {
  if (typeof value !== 'string') return null;
  if (value.includes('\n') || value.includes('\r')) return null;
  const plainOk =
    value.length > 0 &&
    !FORBIDDEN_FIRST_HVALUE.has(value[0]) &&
    !value.includes(': ') &&
    !value.includes(' #') &&
    !value.endsWith(':') &&
    !value.endsWith(' ') &&
    !value.endsWith('\t');
  if (plainOk) return value;
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

/** The header of a file as `{ start: 0, end }`, the indexes of its two `---` lines, or null for a file with none. */
export function parseHeaderBounds(lines) {
  if (lines.length < 2 || lines[0] !== '---') return null;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---') return { start: 0, end: i };
  }
  return null;
}

/** The number of spaces that start a line. @param {string} line */
const indentOf = (line) => line.length - line.replace(/^ +/, '').length;

/**
 * The index after the last line of the value of the key on line `at`: every line below it that is indented more than
 * the key, or that is a `-` entry at the key's own indentation, with the blank lines between them. Replacing or
 * removing a key replaces or removes all of them, so no line of an old block scalar, plain continuation or sequence
 * is left behind to be read as part of the new value.
 * @param {string[]} hLines @param {number} at
 */
function valueEnd(hLines, at) {
  const indent = indentOf(hLines[at]);
  let end = at + 1;
  for (let i = at + 1; i < hLines.length; i++) {
    const line = hLines[i];
    if (line.trim() === '') continue;
    const n = indentOf(line);
    const entry = n === indent && (line.slice(n) === '-' || line.slice(n).startsWith('- '));
    if (n <= indent && !entry) break;
    end = i + 1;
  }
  return end;
}

/**
 * The line of the key `key` two spaces in under the `metadata:` line at `metaIdx`, or -1.
 * @param {string[]} hLines @param {number} metaIdx @param {string} key
 */
function subKeyIndex(hLines, metaIdx, key) {
  const end = valueEnd(hLines, metaIdx);
  for (let i = metaIdx + 1; i < end; i++) if (indentOf(hLines[i]) === 2 && hLines[i].startsWith(`  ${key}:`)) return i;
  return -1;
}

/**
 * The lines of a file with one key of its header written, or removed when `value` is null: at the top level, or two
 * spaces in under `metadata:` with `underMetadata`; the lines of the key's old value go with it. A file with no
 * header gets one only with `createHeader`. Returns null for a value that no header can hold.
 */
export function setHeaderKey(lines, key, value, { underMetadata = false, createHeader = false } = {}) {
  const out = lines.slice();
  const bounds = parseHeaderBounds(out);
  if (!bounds) {
    if (value === null || !createHeader) return out;
    const hv = formatHeaderValue(value);
    if (hv === null) return null;
    return ['---', `${key}: ${hv}`, '---', ...out];
  }
  const hLines = out.slice(1, bounds.end);
  if (underMetadata) {
    const metaIdx = hLines.findIndex((l) => l === 'metadata:');
    if (value === null) {
      if (metaIdx === -1) return out;
      const at = subKeyIndex(hLines, metaIdx, key);
      if (at !== -1) hLines.splice(at, valueEnd(hLines, at) - at);
      return ['---', ...hLines, '---', ...out.slice(bounds.end + 1)];
    }
    const hv = formatHeaderValue(value);
    if (hv === null) return null;
    if (metaIdx === -1) {
      hLines.push('metadata:', `  ${key}: ${hv}`);
      return ['---', ...hLines, '---', ...out.slice(bounds.end + 1)];
    }
    const at = subKeyIndex(hLines, metaIdx, key);
    if (at !== -1) hLines.splice(at, valueEnd(hLines, at) - at, `  ${key}: ${hv}`);
    else hLines.splice(valueEnd(hLines, metaIdx), 0, `  ${key}: ${hv}`);
    return ['---', ...hLines, '---', ...out.slice(bounds.end + 1)];
  }

  const topIdx = hLines.findIndex((l) => !l.startsWith(' ') && l.startsWith(`${key}:`));
  if (value === null) {
    if (topIdx !== -1) hLines.splice(topIdx, valueEnd(hLines, topIdx) - topIdx);
    if (hLines.length === 0 && createHeader) {
      return out.slice(bounds.end + 1);
    }
    return ['---', ...hLines, '---', ...out.slice(bounds.end + 1)];
  }
  const hv = formatHeaderValue(value);
  if (hv === null) return null;
  if (topIdx !== -1) {
    hLines.splice(topIdx, valueEnd(hLines, topIdx) - topIdx, `${key}: ${hv}`);
  } else {
    const metaIdx = hLines.findIndex((l) => l === 'metadata:');
    if (metaIdx !== -1) hLines.splice(metaIdx, 0, `${key}: ${hv}`);
    else hLines.push(`${key}: ${hv}`);
  }
  return ['---', ...hLines, '---', ...out.slice(bounds.end + 1)];
}
