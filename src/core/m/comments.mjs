// The whole-line comments of an instruction file and of an examples file (3.4, Lexical pass, step 2): such a comment is
// not read, so each gives a `free` line and notice N410, and the person learns that no agent is told what it says.

import { lineAt } from './item.mjs';

/**
 * @typedef {import('./item.mjs').ItemContext & { free: Array<[string, number, number, string]> }} CommentContext
 */

/**
 * The whole-line comments of a file: a `free` line of kind `comment` and N410 each, the notice left out for the
 * comments of an SPDX header, which only a face has.
 * @param {import('./model.mjs').FileRec} file @param {CommentContext} ctx
 * @param {(comment: import('./lex.mjs').Comment) => boolean} [spdx] whether a comment belongs to the SPDX header
 */
export function wholeLineComments(file, ctx, spdx = () => false) {
  for (const c of /** @type {import('./lex.mjs').Lexed} */ (file.lex).comments) {
    if (!c.whole) continue;
    ctx.free.push([file.path, c.first + 1, c.last + 1, 'comment']);
    if (!spdx(c)) ctx.report.notice('N410', lineAt(file, c.first));
  }
}
