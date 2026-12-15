// The new families of the suite (MIGRATION 6, "New vector families"), each a module whose `vectors()` gives its states;
// the generator writes their expected facts and pages with the new reader.

import * as effects from './effects.mjs';
import * as headers from './headers.mjs';
import * as include from './include.mjs';
import * as names from './names.mjs';
import * as pages from './pages.mjs';
import * as place from './place.mjs';
import * as reach from './reach.mjs';
import * as unicode from './unicode.mjs';
import * as words from './words.mjs';
import * as writings from './writings.mjs';

/** @type {Array<{ vectors: () => import('../write.mjs').NewVector[] }>} */
export const FAMILIES = [reach, place, include, pages, headers, unicode, effects, words, names, writings];
