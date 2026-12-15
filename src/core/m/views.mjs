// The page notices of M (3.8, clause 7): they read a path and the class its first 15 bytes give, and the governing
// declaration, and nothing of a page's text. N415 (`no declared view`): a view where no declared view writes one.
// N416: a file without the mark at a page path, a hand file. None is raised where no view is declared and none
// stands.

/**
 * @typedef {import('./model.mjs').FileRec} FileRec
 * @typedef {import('./model.mjs').Part} Part
 * @typedef {import('./report.mjs').Report} Report
 */

/**
 * N415 and N416 over the files of F'.
 * @param {{ sorted: FileRec[], parts: Map<string, Part>, packageOf: (dir: string) => string | null, report: Report }} s
 */
export function viewNotices(s) {
  const governing = (/** @type {string} */ dir) => s.parts.get(s.packageOf(dir) ?? '')?.views ?? null;
  const pagePath = (/** @type {FileRec} */ f) => f.name === 'INDEX.md' && s.parts.has(f.dir) && governing(f.dir) !== null;
  for (const f of s.sorted) {
    if (f.cls === 'view' && !pagePath(f)) s.report.notice('N415', f.path, 'no declared view');
    else if (f.cls !== 'view' && pagePath(f)) s.report.notice('N416', f.path);
  }
}
