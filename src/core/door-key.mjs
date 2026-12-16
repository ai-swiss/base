// The key by which the server door compares paths (specs/program.md 4.3, "Not through the server"): every spelling
// that a volume BASE runs on may open as one entry has one key, and a spelling whose entry no rule can tell has none.
// The key folds what any of those volumes equates, so it may equate two names one volume keeps apart: the door then
// refuses more, never less.
//
// It folds, in each segment: `\` as a separator (Windows); an invisible character, class I of format 3.3 (HFS+
// ignores the joiners, the marks of direction and U+FEFF); final full stops and spaces (Win32, on NTFS, FAT and
// exFAT); canonical equivalence, NFD against NFC (APFS, HFS+); case by the full folding of Unicode with no locale
// (APFS opens `strasse` under the name `straße` and `file` under `ﬁle`), with the dotless `ı` as `i`, both of which
// NTFS upper-cases to `I`. It refuses: an empty segment, `.` and `..`; a colon (a stream or a drive on Windows); a
// short name `NAME~1` (Windows opens under it an entry whose name does not show it); a device name of
// `names-refused.tsv` with any extension, its stem read as Windows reads it (case folded, final full stops and ASCII
// spaces dropped, the superscript digits `¹²³` as digits) and by no NFKC mapping, so `ｃｏｎ.md` is no device; a
// character the suite's tables do not hold (class U), whose fold a newer volume may know; the private-use characters
// U+F000 to U+F0FF, by which SMB clients spell the characters NTFS refuses in a name (`:`, `*`, `?` and others); a
// text that is no sequence of Unicode scalar values.

import { programSuite } from './m/program.mjs';

/** The pattern of a Windows 8.3 short name (`PROGRA~1`, `FILE~2.md`), which Windows opens as another entry. */
export const SHORT_83_RE = /~\d+(?:\.|$)/;

const SEPARATOR = /[\\/]/;
const LONE_SURROGATE = /\p{Cs}/u;
const SMB_FIRST = 0xf000;
const SMB_LAST = 0xf0ff;
/** The one letter NTFS upper-cases as another letter whose case folding differs: `ı` and `i` are both `I` there. */
const DOTLESS_I = /\u0131/g;
/** The superscript digits Windows reads as the digits of `COM¹` and `LPT³`. */
const SUPERSCRIPT = /[\u00b9\u00b2\u00b3]/g;
const DIGIT_OF = /** @type {Record<string, string>} */ ({ '\u00b9': '1', '\u00b2': '2', '\u00b3': '3' });

/** A name without its final full stops and ASCII spaces, which Win32 drops, and no other space. @param {string} name */
function withoutWin32Trail(name) {
  let end = name.length;
  while (end > 0 && (name[end - 1] === '.' || name[end - 1] === ' ')) end--;
  return name.slice(0, end);
}

/** The fold of case of the door: full case folding and canonical equivalence, `ı` as `i`. @param {string} name */
const caseKey = (name) => programSuite().identity.caseless(name.replace(DOTLESS_I, 'i'));

/** Whether Windows opens a device under this name, whatever its extension. @param {string} name */
function isDevice(name) {
  const dot = name.indexOf('.');
  const stem = withoutWin32Trail(dot < 0 ? name : name.slice(0, dot)).replace(SUPERSCRIPT, (d) => DIGIT_OF[d]);
  return programSuite().refused.devices.has(caseKey(stem));
}

/**
 * A segment without its invisible characters and its final full stops and spaces, or null where it holds a character
 * the door cannot fold. @param {string} segment
 */
function shownName(segment) {
  const { identity } = programSuite();
  let shown = '';
  for (const ch of segment) {
    const cp = /** @type {number} */ (ch.codePointAt(0));
    const invisible = identity.classOf(cp) === 'I' || identity.ignorable(cp);
    if ((!invisible && identity.classOf(cp) === 'U') || (cp >= SMB_FIRST && cp <= SMB_LAST)) return null;
    if (!invisible) shown += ch;
  }
  return withoutWin32Trail(shown);
}

/** The key of one segment, or null where the segment has none. @param {string} segment */
function segmentKey(segment) {
  const name = shownName(segment);
  if (name === null || name === '' || name.includes(':') || SHORT_83_RE.test(name) || isDevice(name)) return null;
  return caseKey(name);
}

/**
 * The key of a path at the server door, or null where no rule tells which entry the spelling opens.
 * @param {string} path
 * @returns {string | null}
 */
export function doorKey(path) {
  if (LONE_SURROGATE.test(path)) return null;
  const keys = [];
  for (const segment of path.split(SEPARATOR)) {
    const key = segmentKey(segment);
    if (key === null) return null;
    keys.push(key);
  }
  return keys.join('/');
}
