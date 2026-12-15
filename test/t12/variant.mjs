// Loads the reference reader of src/core/m/, or a variant of it in which one module is replaced, without touching
// src/core/m/: a variant is the same modules imported again under a query `?t12=<name>`, and the hook of
// variant-hook.mjs hands the replacement to the one module that imports the replaced one. The reference reader and a
// variant can live in one process, since a query makes every module of the variant a module of its own.

import { register } from 'node:module';

/** The variants, by name: what each replaces, and why it exists. */
const VARIANTS = {
  'by-thing': 'gap rules G1 to G7 of FUSION-v2 (2.1.3), which go by thing and not by damaged file; T12 is false for them',
  'without-g2': 'the gap rules of src/core/m/gaps.mjs with G2 (adoption) taken away',
};

let registered = false;

/**
 * The function `read` of the reference reader, or of a variant.
 * @param {string | null} variant
 * @returns {Promise<typeof import('../../src/core/m/index.mjs')>}
 */
export async function loadReader(variant) {
  if (variant === null) return import('../../src/core/m/index.mjs');
  if (!Object.hasOwn(VARIANTS, variant)) {
    throw new Error(`test/t12/variant.mjs: no variant "${variant}"; the variants are ${Object.keys(VARIANTS).join(', ')}`);
  }
  if (!registered) {
    register('./variant-hook.mjs', import.meta.url);
    registered = true;
  }
  return import(`../../src/core/m/index.mjs?t12=${variant}`);
}
