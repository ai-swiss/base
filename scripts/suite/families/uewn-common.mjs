// What the families `u`, `e`, `w` and `n` share: the base folder every state starts from, a vector made from it, and
// the small texts (a rule, a way of working, a skill folder) that the parts under test are written into. Each state
// is the base folder plus the part under test, so a vector shows one point.

/**
 * @typedef {'facts' | 'delivery'} VectorClass
 * @typedef {{ id: string, clause: string, class: VectorClass, files: Record<string, string | Buffer> }} Vector
 */

/** The root face of every state: a title and `BASE: 2.0.` on line 2. */
const ROOT = '# Hut\nBASE: 2.0.\n';

/**
 * The root face with lines after its head.
 * @param {string} [rest] what follows line 2, from its own first line feed
 * @returns {string}
 */
export const rootFace = (rest = '') => `${ROOT}${rest}`;

/**
 * A root face that holds one section `## Rules` with the given rules.
 * @param {...string} rules each a heading title and its text, as `rule()` writes them
 * @returns {string}
 */
export const rulesFace = (...rules) => rootFace(`\n## Rules\n${rules.join('')}`);

/**
 * One rule: a heading of level 3 and one line of text.
 * @param {string} title
 * @param {string} [text]
 * @param {string} [fields] field lines under the heading, each ended by a line feed
 * @returns {string}
 */
export const rule = (title, text = 'Answer within a day.', fields = '') => `\n### ${title}\n${fields === '' ? '\n' : fields}${text}\n`;

/**
 * A root face that holds one section `## Ways of working` with one way of working.
 * @param {string} title
 * @param {string} fields field lines under the heading, each ended by a line feed
 * @param {string} [text]
 * @returns {string}
 */
export const wayFace = (title, fields, text = 'Ask for the dates first.') => rootFace(`\n## Ways of working\n\n### ${title}\n${fields}${text}\n`);

/**
 * A skill file with its header, its title and a body.
 * @param {string} name the folder's name, which `name` must equal
 * @param {string} body what follows the title, from its own first line feed
 * @param {string} [title]
 * @returns {string}
 */
export const skillFile = (name, body, title = 'Booking') => `---\nname: ${name}\ndescription: Books a room for a guest.\n---\n# ${title}\n${body}`;

/**
 * A skill file whose body is a short text and one tool section.
 * @param {string} name
 * @param {string} tool the tool heading's title and its lines, from the heading's own text on
 * @returns {string}
 */
export const toolSkill = (name, tool) => skillFile(name, `\nTake the booking.\n\n## ${tool}`);

/**
 * A vector over the base folder: the root face is added unless the files name one.
 * @param {string} id
 * @param {string} clause
 * @param {VectorClass} cls
 * @param {Record<string, string | Buffer>} files
 * @returns {Vector}
 */
export function vector(id, clause, cls, files) {
  return { id, clause, class: cls, files: 'AGENTS.md' in files ? files : { 'AGENTS.md': ROOT, ...files } };
}

/**
 * A code point written as in an id: lower-case hexadecimal of at least four digits after `u`.
 * @param {number} cp
 * @returns {string}
 */
export const cpTag = (cp) => `u${cp.toString(16).padStart(4, '0')}`;

/**
 * The SHA-256 of a part, as `Mounts:` pins it: one line `<hex>  <path relative to the folder>` per file, sorted by
 * the bytes of the relative path.
 * @param {(bytes: Buffer) => string} sha256 the hexadecimal digest of some bytes
 * @param {Record<string, string>} files the files of the part, by path relative to its folder
 * @returns {string}
 */
export function partDigest(sha256, files) {
  const lines = Object.keys(files)
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    .map((path) => `${sha256(Buffer.from(files[path]))}  ${path}\n`);
  return sha256(Buffer.from(lines.join('')));
}
