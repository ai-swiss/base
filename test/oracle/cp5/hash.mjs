// SHA-256 as the program writes it: hexadecimal, hexadecimal after `sha256:`, and the short form of a digest
// that the pages-3 index prints. A string is hashed as its UTF-8 bytes.

import { createHash } from 'node:crypto';

export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function sha256Prefixed(data) {
  return 'sha256:' + sha256Hex(data);
}

/**
 * The digest of a part or of a package from its files: SHA-256 of one line `<64 hex>  <path>\n` per file, where
 * `entries` gives `[path, hexadecimal digest of the bytes]` with paths relative to the part, in the byte order of
 * the paths.
 */
export function digestOfFileList(entries) {
  const hash = createHash('sha256');
  for (const [path, hex] of entries) hash.update(`${hex}  ${path}\n`);
  return `sha256:${hash.digest('hex')}`;
}

/** The first 12 hexadecimal digits of a `sha256:` digest. */
export function shortDigest(digest) {
  return digest.slice(7, 19);
}
