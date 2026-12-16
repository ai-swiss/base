// The resolve hook of test/t12/variant.mjs. A module of src/core/m/ imported under the query `?t12=<name>` hands
// the query to every module of src/core/m/ it imports, so the variant is a whole second reader; where that reader's
// outcome.mjs imports gaps.mjs, the hook gives it the variant's module instead. Every other import resolves as usual.

const CORE = new URL('../../src/core/m/', import.meta.url).href;

/** The module that replaces gaps.mjs in each variant. */
const REPLACEMENTS = /** @type {Record<string, string>} */ ({
  'by-thing': new URL('./gaps-by-thing.mjs', import.meta.url).href,
  'without-g2': new URL('./gaps-without-g2.mjs', import.meta.url).href,
});

/**
 * @param {string} specifier
 * @param {{ parentURL?: string }} context
 * @param {(specifier: string, context: object) => Promise<{ url: string }>} next
 */
export async function resolve(specifier, context, next) {
  const resolved = await next(specifier, context);
  const variant = /[?&]t12=([\w-]+)/.exec(context.parentURL ?? '')?.[1];
  if (variant === undefined || !resolved.url.startsWith(CORE)) return resolved;
  const replacement = REPLACEMENTS[variant];
  if (replacement === undefined) throw new Error(`test/t12/variant-hook.mjs: no replacement for the variant ${variant}`);
  const bare = resolved.url.split('?')[0];
  if (bare === `${CORE}gaps.mjs` && (context.parentURL ?? '').startsWith(`${CORE}outcome.mjs`)) return { ...resolved, url: replacement, shortCircuit: true };
  return { ...resolved, url: `${bare}?t12=${variant}`, shortCircuit: true };
}
