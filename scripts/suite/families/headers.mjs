// Family `h` of the suite (format 3.4, the header scanner; CONCEPTION 3.7 and T19; PREUVES item 23): the header of a
// skill file. Each vector is a base folder (a root `AGENTS.md` with a title and `BASE: 2.0.`) and one skill folder `s`
// whose `SKILL.md` header carries the point. Its states are built from the tables of headers-data.mjs (one scalar,
// tried at three places) and headers-forms.mjs (every other line of a header, and whole files). Each vector is also
// read by two YAML processors in test/next/h-differential.mjs, so no row holds a header they read differently.

import { NAMES, SCALARS } from './headers-data.mjs';
import { FILES, FORMS } from './headers-forms.mjs';

/** @typedef {{ id: string, clause: string, class: 'facts' | 'delivery', files: Record<string, string | Buffer> }} Vector */

const CLAUSE = '3.4 The header scanner';
const ROOT = '# Hut\nBASE: 2.0.\n';
const BASE = 'name: s\ndescription: Plan the week\n';

/**
 * A vector of the family: its class is `delivery` where the header is refused or the skill goes out (a code), `facts`
 * where the point is a value (a tag '', or a rule of clause (f) 'r2' to 'r4').
 * @param {string} slug
 * @param {string} expect
 * @param {string} skill the whole skill file
 * @param {string} [clause]
 * @returns {Vector}
 */
function vector(slug, expect, skill, clause = CLAUSE) {
  const cls = expect === '' || expect.startsWith('r') ? 'facts' : 'delivery';
  return { id: `h:${slug}`, clause, class: cls, files: { 'AGENTS.md': ROOT, 's/SKILL.md': skill } };
}

/** @param {string} header the lines of the header, each ended by a line feed @returns {string} */
const skillFile = (header) => `---\n${header}---\n# S\n`;

/** @param {string} text @returns {string} every line that is not empty indented by two spaces */
const indented = (text) =>
  text
    .split('\n')
    .map((line) => (line === '' ? line : `  ${line}`))
    .join('\n');

/**
 * The scalar rows at their three places: the value of `description`, an opaque key `k` (rule 1, or rules 3 and 4
 * where the form is not followed), and, for a row of several lines that is a scalar there, a sub-key `m.k` of a
 * mapping of rule 2, where indentation is counted from the column of the sub-key.
 * A comment in column 1 would be indented with the rest, and a comment line under a mapping is no key line, so a row
 * that holds one has no sub-key vector.
 * @returns {Vector[]}
 */
function scalarVectors() {
  /** @type {Vector[]} */
  const out = [];
  for (const [slug, block, asDescription, asOpaque] of SCALARS) {
    out.push(vector(`description-${slug}`, asDescription, skillFile(`name: s\ndescription:${block}\n`)));
    out.push(vector(`opaque-${slug}`, asOpaque, skillFile(`${BASE}k:${block}\n`)));
    const sub = indented(`k:${block}`);
    if (block.includes('\n') && !block.includes('\n#') && asOpaque === '') out.push(vector(`sub-key-${slug}`, '', skillFile(`${BASE}m:\n${sub}\n`)));
  }
  return out;
}

/**
 * The header of an information file `prices.md` beside the root (3.4, An information file, step 1): a line whose key
 * starts with `base-` is reserved (N422), and an indented one is no line of the form and gives nothing.
 * @type {Array<[slug: string, header: string]>}
 */
const INFO = [
  ['base-key', 'base-kind: table\nowner: desk\n'],
  ['base-key-no-value', 'base-x:\n'],
  ['base-key-quoted-value', 'base-x: "a"\n'],
  ['base-key-indented', '  base-x: a\n'],
];

/**
 * The vectors of family `h`, in a stable order.
 * @returns {Vector[]}
 */
export function vectors() {
  const out = scalarVectors();
  for (const [slug, block, expect] of NAMES) out.push(vector(`name-${slug}`, expect, skillFile(`name:${block}\ndescription: Plan the week\n`)));
  for (const [group, rows] of FORMS) {
    for (const [slug, text, expect] of rows) out.push(vector(`${group}-${slug}`, expect, skillFile(`${BASE}${text}\n`)));
  }
  for (const [slug, file, expect, clause] of FILES) out.push(vector(`file-${slug}`, expect, file, clause));
  for (const [slug, header] of INFO) {
    out.push({ id: `h:info-${slug}`, clause: '3.4 An information file', class: 'facts', files: { 'AGENTS.md': ROOT, 'prices.md': `---\n${header}---\n# Prices\n` } });
  }
  return out;
}
