// The model of a folder that the pair generator of T12 draws: faces, skill files, notes and plain files, each
// rendered to bytes with the lines of every item it holds. A file is drawn as a model and not as bytes so that a
// valid repair (the third way of rewriting a damaged file) and an edit of a `Follows:` line can be made by changing
// the model of that one file and rendering it again: every other file keeps its bytes.

/**
 * @typedef {{ title: string, applies: string | null, replaces: string | null, may: boolean, text: string,
 *   fault: string | null }} Rule
 * @typedef {{ title: string, follows: string | null, links: string[], text: string, fault: string | null,
 *   followedOnly: boolean }} Way
 * @typedef {{ kind: 'face', part: string, title: string | null, base: boolean, adopts: string[],
 *   mounts: string | null, rules: Rule[], ways: Way[], fence: boolean }} Face
 * @typedef {{ kind: 'skill', folder: string, header: boolean, way: Way, tool: string | null, fence: boolean }} Skill
 * @typedef {{ kind: 'note', header: boolean, passages: string[], links: string[], fence: boolean }} Note
 * @typedef {{ kind: 'raw', text: string }} Raw
 * @typedef {Face | Skill | Note | Raw} FileModel
 * @typedef {{ files: Map<string, FileModel>, unreadable: Set<string>, pin: string }} Model
 * @typedef {{ address: string, first: number, last: number }} Span the lines of an item, counted from 1
 * @typedef {{ text: string, spans: Span[] }} Rendered
 */

/** The 64 hexadecimal digits that stand for a pin the generator has not computed yet. */
export const NO_PIN = '0'.repeat(64);

/** @param {string} title */
export const slugOf = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** @param {string} part @param {string} title */
export const ruleAddress = (part, title) => `${part}#${slugOf(title)}`;

/** @param {string} part @param {string} title */
export const wayAddress = (part, title) => (part === '.' ? slugOf(title) : `${part}/${slugOf(title)}`);

/**
 * A reference to an address, written from a folder as the resolver reads it (3.5: a field of a face and a link are
 * read from the folder of their file or part).
 * @param {string} folder '' for the root @param {string} address
 * @returns {string}
 */
function relative(folder, address) {
  const hash = address.indexOf('#');
  const path = hash < 0 ? address : address.slice(0, hash);
  const fragment = hash < 0 ? '' : address.slice(hash);
  const from = folder === '' ? [] : folder.split('/');
  const to = path === '.' || path === '' ? [] : path.split('/');
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) common += 1;
  const segments = [...from.slice(common).map(() => '..'), ...to.slice(common)];
  return `${segments.length === 0 ? '.' : segments.join('/')}${fragment}`;
}

/** @param {string} path @returns {string} the folder of a file, '' at the root */
const folderOf = (path) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** The line an item fault adds to the lines of its item, by the name of the fault. */
const FAULT_LINES = /** @type {Record<string, string>} */ ({
  html: '<div>',
  comment: 'See <!-- a note --> here.',
  token: 'Replaces: nothing here',
});

/**
 * Collects the lines of a file and the spans of its items.
 */
class Writer {
  constructor() {
    /** @type {string[]} */
    this.lines = [];
    /** @type {Span[]} */
    this.spans = [];
  }

  /** @param {...string} lines */
  push(...lines) {
    this.lines.push(...lines);
  }

  /**
   * The lines of one item, from its heading to its last line.
   * @param {string} address @param {string[]} lines
   */
  item(address, lines) {
    const first = this.lines.length + 1;
    this.lines.push(...lines);
    this.spans.push({ address, first, last: this.lines.length });
    this.lines.push('');
  }

  /** @param {boolean} fence @returns {Rendered} */
  done(fence) {
    if (fence) this.lines.push('```text', 'a fence that is never closed');
    return { text: `${this.lines.join('\n')}\n`, spans: this.spans };
  }
}

/** @param {Rule} rule @param {string} folder @returns {string[]} */
function ruleLines(rule, folder) {
  const fields = [];
  if (rule.applies !== null) fields.push(`Applies to: ${relative(folder, rule.applies)}`);
  if (rule.replaces !== null) fields.push(`Replaces: ${relative(folder, rule.replaces)}`);
  if (rule.may) fields.push('May be replaced.');
  const body = [rule.text];
  if (rule.fault !== null) body.push(FAULT_LINES[rule.fault]);
  return [`### ${rule.title}`, '', ...fields, ...(fields.length > 0 ? [''] : []), ...body];
}

/** @param {Way} way @param {string} folder @returns {string[]} the field block and the text of a way of working */
function wayBody(way, folder) {
  const when = way.followedOnly ? '(followed only)' : slugOf(way.title) + ' is asked.';
  const fields = [`Use when: ${when}`];
  if (way.follows !== null) fields.push(`Follows: ${relative(folder, way.follows)}`);
  const links = way.links.map((target, i) => ` See [link ${i + 1}](${relative(folder, target)}).`).join('');
  const body = [`${way.text}${links}`];
  if (way.fault !== null) body.push(FAULT_LINES[way.fault]);
  return [...fields, '', ...body];
}

/** @param {string} path @param {Face} face @param {string} pin @returns {Rendered} */
function renderFace(path, face, pin) {
  const w = new Writer();
  const folder = folderOf(path);
  w.push(face.title === null ? 'A face with no title' : `# ${face.title}`);
  if (face.base) w.push('BASE: 2.0.');
  for (const target of face.adopts) w.push(`Adopts: ${relative(folder, target)}`);
  if (face.mounts !== null) w.push(`Mounts: ${face.mounts} sha256:${pin}`);
  w.push('', `Free text of ${path}.`, '');
  if (face.rules.length > 0) w.push('## Rules', '');
  for (const rule of face.rules) w.item(ruleAddress(face.part, rule.title), ruleLines(rule, folder));
  if (face.ways.length > 0) w.push('## Ways of working', '');
  for (const way of face.ways) w.item(wayAddress(face.part, way.title), [`### ${way.title}`, '', ...wayBody(way, folder)]);
  return w.done(face.fence);
}

/** @param {string} path @param {Skill} skill @returns {Rendered} */
function renderSkill(path, skill) {
  const w = new Writer();
  const name = skill.folder.split('/').at(-1);
  if (skill.header) w.push('---', `name: ${name}`, `description: The skill ${name}.`, '---');
  const toolLines = skill.tool === null ? [] : ['', '## Tool: price', '', `Script: ${skill.tool}`, 'Effect: (none)'];
  w.item(skill.folder, [`# ${skill.way.title}`, '', ...wayBody(skill.way, skill.folder), ...toolLines]);
  if (skill.tool !== null) w.spans.push({ address: `${skill.folder}#tool-price`, first: w.lines.length - 4, last: w.lines.length - 1 });
  return w.done(skill.fence);
}

/** @param {string} path @param {Note} note @returns {Rendered} */
function renderNote(path, note) {
  const w = new Writer();
  if (note.header) w.push('---', 'title: a header that is never closed');
  w.push('# A note', '');
  note.passages.forEach((title, i) => {
    const links = i === 0 ? note.links.map((t) => ` See [this](${relative(folderOf(path), t)}).`).join('') : '';
    w.item(`${path}#${slugOf(title)}`, [`## ${title}`, '', `About ${title.toLowerCase()}.${links}`]);
  });
  return w.done(note.fence);
}

/**
 * The bytes of one file of a model, with the spans of its items.
 * @param {string} path @param {FileModel} file @param {string} pin
 * @returns {Rendered}
 */
export function renderFile(path, file, pin) {
  if (file.kind === 'face') return renderFace(path, file, pin);
  if (file.kind === 'skill') return renderSkill(path, file);
  if (file.kind === 'note') return renderNote(path, file);
  return { text: file.text, spans: [] };
}

/**
 * The state a model stands for, as the reader takes it, and where each item of it stands.
 * @param {Model} model
 * @returns {{ files: Map<string, Buffer>, unreadable: Map<string, string>, spans: Map<string, Span[]> }}
 */
export function render(model) {
  /** @type {Map<string, Buffer>} */
  const files = new Map();
  /** @type {Map<string, Span[]>} */
  const spans = new Map();
  for (const [path, file] of model.files) {
    const r = renderFile(path, file, model.pin);
    files.set(path, Buffer.from(r.text, 'utf8'));
    spans.set(path, r.spans);
  }
  const unreadable = new Map([...model.unreadable].map((path) => [path, 'EACCES: permission denied']));
  return { files, unreadable, spans };
}

/**
 * A deep copy of a model, so that an edit of one file leaves the model of S as it was.
 * @param {Model} model
 * @returns {Model}
 */
export function copyModel(model) {
  return { files: new Map([...model.files].map(([p, f]) => [p, structuredClone(f)])), unreadable: new Set(model.unreadable), pin: model.pin };
}
