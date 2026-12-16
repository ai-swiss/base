// Seeded mixes of the spellings under which some volume opens a path (src/core/volume-spellings.mjs): drawn from a
// seeded source, so that a failure names a spelling that replays.

import { SEGMENT } from '../../src/core/volume-spellings.mjs';

export { SEGMENT };

/** A spelling of `path` that some volume opens as it, by one to three changes. @param {string} path @param {import('../t12/rng.mjs').Rng} r */
export function variantOf(path, r) {
  let segments = path.split('/');
  for (let n = 1 + r.int(3); n > 0; n--) {
    const at = r.int(segments.length);
    segments = segments.map((s, i) => (i === at ? r.pick(SEGMENT)(s, r) : s));
  }
  const glue = segments.length > 1 && r.chance(0.25) ? '\\' : '/';
  return segments.join(glue);
}
