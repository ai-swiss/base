// The gap rules of src/core/m/gaps.mjs with G2 (adoption) taken away: the reader then reads no gap through an
// `Adopts:` line. Used only by the variant `without-g2` of test/t12/variant.mjs, so that the pair generator shows it
// reaches an adoption from a damaged face, as the exhaustive search shows it on the annex without G2.

import { gapsOf as reference } from '../../src/core/m/gaps.mjs';

/**
 * @param {Parameters<typeof reference>[0]} s @param {Parameters<typeof reference>[1]} x
 * @param {Parameters<typeof reference>[2]} reach
 */
export const gapsOf = (s, x, reach) => reference(s, x, { ...reach, adopts: [] });
