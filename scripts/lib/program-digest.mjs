// The digest that a measure of the program names (program C.8): the SHA-256 of dist/base.mjs with the text of
// platforms.tsv it carries replaced by the empty string. Writing a measure into that table changes the bundle, and
// leaves this digest as it was, so a row can name the build it was measured on and that build can carry the row.

import { createHash } from 'node:crypto';

const KEY = '"platforms.tsv":';

/**
 * The digest of a bundle of the program, without the table of platforms it carries. A bundle that does not carry that
 * table once, as JSON, is refused: it was built from other data.
 * @param {string} bundle the text of dist/base.mjs @param {string} platforms the text of data/platforms.tsv
 * @returns {string}
 */
export function programDigest(bundle, platforms) {
  const embedded = KEY + JSON.stringify(platforms);
  const parts = bundle.split(embedded);
  if (parts.length !== 2) throw new Error('dist/base.mjs does not carry the text of data/platforms.tsv once: build it again (npm run build)');
  const digest = createHash('sha256').update(parts.join(KEY + '""'), 'utf8').digest('hex');
  return `sha256:${digest}`;
}
