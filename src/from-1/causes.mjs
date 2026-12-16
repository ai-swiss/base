// The refusals of the converter `base-from-1` that are its own: the converter is a program of its own beside `base`,
// and these five causes of R01 and its own sentence for R05 `changed since shown` stand outside the registry of `base`
// (suite-interface/refusals.tsv). Their messages are rows of sentences.mjs, in every language the converter speaks.
// scripts/extract-data.mjs reads this list, so that the specification may name them.

import { SENTENCES } from './sentences.mjs';

const OWN_CAUSES = ['R01 exists', 'R01 work left', 'R01 inside', 'R01 not 1.5.3', 'R01 same path', 'R05 changed since shown'];

/** The English message of each cause of the converter's own. @type {Readonly<Record<string, string>>} */
export const CONVERTER_MESSAGES = Object.freeze(Object.fromEntries(OWN_CAUSES.map((k) => [k, SENTENCES.en[k]])));
