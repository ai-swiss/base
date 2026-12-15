// Family `u`: class U, the annex, the normaliser (format 3.1 Names and Text, 3.2 The unit of a code by place and The
// rule of carried text, 3.3). The generator reads every vector with the full tables, so a character of the 17.0.0
// annex is held here and shows only through the `base` line; what the 16.0.0 reading gives is in the notes of lot V4a.

import { forms } from './unicode-forms.mjs';
import { identity } from './unicode-identity.mjs';
import { matrix } from './unicode-places.mjs';

/** @returns {import('./uewn-common.mjs').Vector[]} */
export function vectors() {
  return [...matrix(), ...forms(), ...identity()];
}
