// The head of a new root (CONCEPTION 5, item 1): its title, the `BASE:` line, an empty line and the kernel of the
// language, or its pages variant, whose declaration `Views:` is written in the language of that kernel (CONCEPTION
// 3.8, clause 5). `start` and the converter write it here, so that a folder gets the same bytes whichever route made it.

import { getData } from './data.mjs';
import { kernelFor, viewsWord } from './kernels.mjs';

/**
 * Whether a text can be the title of a root: not blank, and on one line, so that the `BASE:` line stays the second.
 * @param {unknown} title @returns {title is string}
 */
export const isTitle = (title) => typeof title === 'string' && title.trim() !== '' && !/[\n\r]/.test(title);

/**
 * The text of a new root `AGENTS.md`, its kernel last, with its line feed. A caller checks the title first (isTitle);
 * one that does not is a defect, thrown.
 * @param {string} title @param {string | null | undefined} lang @param {boolean} pages
 * @returns {string}
 */
export function rootHead(title, lang, pages) {
  if (!isTitle(title)) throw new Error(`the title ${JSON.stringify(title)} of a new root is not one line`);
  const row = kernelFor(lang, pages);
  const baseLine = pages ? `BASE: 2.0. ${viewsWord(row.language)}: pages-3.` : 'BASE: 2.0.';
  return `# ${title}\n${baseLine}\n\n${getData(row.file)}`;
}
