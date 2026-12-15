// The paths and addresses that edits name: which ones the program never writes, and the parts an address is made of.

import { SHORT_83_RE } from '../../core/door-key.mjs';
import { facePath } from '../../core/paths.mjs';

/** Windows reserved device names (with or without extension) refused in named paths (X231). */
const RESERVED_DEVICE_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;

/** Whether a string contains any ASCII control character (including NUL). @param {string} s */
function hasControlChar(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return true;
  }
  return false;
}

/**
 * Shared hostile-path validator (X231): rejects backslashes, colons (ADS/drive-relative), control/NUL characters,
 * empty segments, trailing dot/space, Windows reserved device names, and 8.3 short names (`~1`).
 * @param {string} p
 */
export function isHostilePath(p) {
  if (!p || p.includes('\\') || p.includes(':') || hasControlChar(p)) return true;
  for (const seg of p.split('/')) {
    const badTrail = seg !== '.' && seg !== '..' && /[. ]$/.test(seg);
    if (seg === '' || badTrail || RESERVED_DEVICE_RE.test(seg) || SHORT_83_RE.test(seg)) return true;
  }
  return false;
}

/** Whether a path is none the program writes: empty, absolute, hostile, `.`, `..` or a dot name. */
export function isDotOrEscape(p) {
  if (!p || p.startsWith('/') || p.endsWith('/') || p.includes('//') || isHostilePath(p)) return true;
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.' || seg === '..' || seg.startsWith('.')) return true;
  }
  return false;
}

/** The last segment of a path or of an address without `#`. */
export function lastSegment(addr) {
  return addr.includes('/') ? addr.slice(addr.lastIndexOf('/') + 1) : addr;
}

/** The folder of a path, `.` for a path of one segment. */
export function parentDir(p) {
  return p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '.';
}

/** The face that holds a way of working or a know-how written as a heading: that of the part its address is in. */
export function faceOfHeadingWay(addr) {
  return facePath(parentDir(addr));
}

/** The skill file of a skill folder; the root itself is written `.`. */
export function skillFileOf(addr) {
  return addr === '.' ? 'SKILL.md' : `${addr}/SKILL.md`;
}

/**
 * The address of a thing written as a heading once its heading has the slug `newSlug`, or null when the address
 * stays: the slug is what follows `#`, or the last segment of an address without one.
 */
export function addressWithSlug(addr, newSlug) {
  const hash = addr.indexOf('#');
  const oldSlug = hash !== -1 ? addr.slice(hash + 1) : lastSegment(addr);
  if (!newSlug || newSlug === oldSlug) return null;
  if (hash !== -1) return addr.slice(0, hash + 1) + newSlug;
  return addr.includes('/') ? addr.slice(0, addr.lastIndexOf('/') + 1) + newSlug : newSlug;
}
