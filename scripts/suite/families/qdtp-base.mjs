// The base folder of the families `q`, `d`, `t20` and `p`, and the one way to turn a change into a state: every vector
// of those families is this folder plus the part under test, so each shows one point (the shape of the vector
// `code:001` of the suite of draft 1, converted: a root face with a rule and two ways of working, two parts, a skill folder
// with a tool, an information file with a table).

import { createHash } from 'node:crypto';

/**
 * @typedef {Record<string, string | Buffer>} Files
 * @typedef {{ id: string, clause: string, class: 'facts' | 'delivery', files: Files, other?: string[], dots?: string[] }} Vector
 * @typedef {object} Change
 * @property {Array<[string, string, string]>} [edit] in the file at the path, the first occurrence of the text replaced
 * @property {Files} [add] files added, or replaced whole
 * @property {string[]} [drop] files removed
 * @property {string[]} [other] the set X
 * @property {string[]} [dots] the set D
 */

export const SKILL = 'reception/booking/SKILL.md';

/** @type {Readonly<Record<string, string>>} */
export const BASE = Object.freeze({
  'AGENTS.md': '# Hut\nBASE: 2.0.\n\nThe hut by the lake.\n\n## Rules\n\n### When a guest writes\n\nAnswer in two days.\n\n'
    + '## Ways of working\n\n### Greet\nUse when: a guest arrives.\nFollows: tone\n\nSay hello.\n\n'
    + '### Tone\nUse when: (followed only) how to write.\n\nBe brief.\n',
  'kitchen/AGENTS.md': '# Kitchen\n\n## Ways of working\n\n### Order\nUse when: food is ordered.\n\nOrder on Monday.\n',
  'reception/AGENTS.md': '# Reception\n\n## Rules\n\n### When a key is lent\n\nSign the register.\n',
  [SKILL]: '---\nname: booking\ndescription: A group asks for beds.\n---\n# Booking\n\nSee [Deposit](../../prices.md#deposit).\n\n'
    + '## Tool: quote\nScript: quote.py\nInput: nights, whole number\nEffect: (none)\n\n| nights | gives |\n|---|---|\n| 2 | 64 |\n',
  'reception/booking/quote.py': 'print(64)\n',
  'prices.md': '# Prices\n\n## Deposit\nTable: Party, People\nRanges: People\nDecides: Deposit\n\n'
    + '| Party | People | Deposit |\n|---|---|---|\n| club | ..9 | none |\n| club | 10.. | half |\n| else | * | ask |\n\n'
    + '## Notes\n\nText.\n',
});

/**
 * A change that puts a line directly after the anchor text of a file.
 * @param {string} path @param {string} anchor
 * @returns {(line: string) => Change}
 */
const after = (path, anchor) => (line) => ({ edit: [[path, anchor, `${anchor}${line}\n`]] });

/** Where a line goes in the base folder, by the place it then has. */
export const AT = Object.freeze({
  head: after('AGENTS.md', '# Hut\n'),
  description: after('AGENTS.md', 'The hut by the lake.\n'),
  ruleField: after('AGENTS.md', '### When a guest writes\n'),
  ruleText: after('AGENTS.md', 'Answer in two days.\n'),
  wayField: after('AGENTS.md', 'Follows: tone\n'),
  wayText: after('AGENTS.md', 'Say hello.\n'),
  partHead: after('kitchen/AGENTS.md', '# Kitchen\n'),
  partField: after('kitchen/AGENTS.md', 'Use when: food is ordered.\n'),
  partText: after('kitchen/AGENTS.md', 'Order on Monday.\n'),
  receptionRules: after('reception/AGENTS.md', '## Rules\n\n'),
  skillField: after(SKILL, '# Booking\n'),
  skillText: after(SKILL, 'See [Deposit](../../prices.md#deposit).\n'),
  toolField: after(SKILL, 'Effect: (none)\n'),
  tableField: after('prices.md', 'Decides: Deposit\n'),
  tableText: after('prices.md', '| else | * | ask |\n\n'),
  infoText: after('prices.md', 'Text.\n'),
});

/**
 * Changes joined into one; the edits apply in order.
 * @param {...Change} changes
 * @returns {Change}
 */
export function join(...changes) {
  return {
    edit: changes.flatMap((c) => c.edit ?? []), add: Object.assign({}, ...changes.map((c) => c.add ?? {})),
    drop: changes.flatMap((c) => c.drop ?? []), other: changes.flatMap((c) => c.other ?? []),
    dots: changes.flatMap((c) => c.dots ?? []),
  };
}

/**
 * The text of a file with the first occurrence of a text replaced; a missing anchor is a fault of the family, so it
 * throws rather than give a vector that does not hold its point.
 * @param {string} text @param {string} find @param {string} replace @param {string} path
 */
function replaceOnce(text, find, replace, path) {
  const at = text.indexOf(find);
  if (at < 0) throw new Error(`qdtp: ${JSON.stringify(find)} is not in ${path}`);
  return text.slice(0, at) + replace + text.slice(at + find.length);
}

/**
 * The state of a change on a starting folder (the base folder by default).
 * @param {Change} change @param {Readonly<Record<string, string>>} [start]
 * @returns {{ files: Files, other: string[], dots: string[] }}
 */
function state(change, start = BASE) {
  /** @type {Files} */
  const files = { ...start };
  for (const [path, find, replace] of change.edit ?? []) {
    const text = files[path];
    if (typeof text !== 'string') throw new Error(`qdtp: no text at ${path}`);
    files[path] = replaceOnce(text, find, replace, path);
  }
  Object.assign(files, change.add ?? {});
  for (const path of change.drop ?? []) delete files[path];
  const sorted = (/** @type {string[]} */ list) => [...new Set(list)].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return { files, other: sorted(change.other ?? []), dots: sorted(change.dots ?? []) };
}

/**
 * A vector from its id, clause, class and change.
 * @param {string} id @param {string} clause @param {'facts' | 'delivery'} cls @param {Change} change
 * @param {Readonly<Record<string, string>>} [start]
 * @returns {Vector}
 */
export function vector(id, clause, cls, change, start = BASE) {
  const { files, other, dots } = state(change, start);
  /** @type {Vector} */
  const v = { id, clause, class: cls, files };
  if (other.length > 0) v.other = other;
  if (dots.length > 0) v.dots = dots;
  return v;
}

/**
 * Bytes: a text with the first occurrence of a text replaced by raw bytes (for what UTF-8 cannot write).
 * @param {string} text @param {string} find @param {number[]} bytes
 */
export function withBytes(text, find, bytes) {
  const at = text.indexOf(find);
  if (at < 0) throw new Error(`qdtp: ${JSON.stringify(find)} is not in the text`);
  return Buffer.concat([Buffer.from(text.slice(0, at)), Buffer.from(bytes), Buffer.from(text.slice(at + find.length))]);
}

/**
 * Whether a file is a view (3.9): a `.md` file that is no instruction or examples file and whose bytes start with the
 * 15 bytes of the view mark.
 * @param {string} path @param {string | Buffer} bytes
 */
function isView(path, bytes) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return name.endsWith('.md') && !['AGENTS.md', 'SKILL.md', 'examples.md'].includes(name)
    && Buffer.from(bytes).subarray(0, 15).toString('latin1') === '<!-- BASE view ';
}

/**
 * The digest of a part (3.6, Digests): the SHA-256 of `<hex>  <relative path>` lines for every file at or below its
 * folder that is no view, sorted by the bytes of the relative path.
 * @param {Files} files @param {string} folder
 * @returns {string}
 */
function partDigest(files, folder) {
  const prefix = `${folder}/`;
  const lines = Object.keys(files).filter((p) => p.startsWith(prefix) && !isView(p, files[p])).map((p) => p.slice(prefix.length))
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    .map((rel) => `${createHash('sha256').update(files[prefix + rel]).digest('hex')}  ${rel}\n`);
  return `sha256:${createHash('sha256').update(lines.join('')).digest('hex')}`;
}

/** A digest of the right form that is the digest of nothing in these states. */
export const WRONG_PIN = `sha256:${'0'.repeat(64)}`;

/**
 * A change with a folder made a package: its face declared, and a `Mounts:` line in the holder's face pinned to the
 * digest of the folder as the change leaves it (or to the pin given). The pin is computed last, so a change inside
 * the folder is in it.
 * @param {Change} change
 * @param {{ folder?: string, holder?: string, anchor?: string, pin?: string, declare?: boolean,
 *   start?: Readonly<Record<string, string>> }} [how]
 * @returns {Change}
 */
export function mount(change, how = {}) {
  const { folder = 'kitchen', holder = 'AGENTS.md', anchor = '# Hut\n', declare = true, start = BASE } = how;
  const title = (start[`${folder}/AGENTS.md`] ?? '').split('\n')[0];
  const declared = declare ? join({ edit: [[`${folder}/AGENTS.md`, `${title}\n`, `${title}\nBASE: 2.0.\n`]] }, change) : change;
  const pin = how.pin ?? partDigest(state(declared, start).files, folder);
  const line = holder === 'AGENTS.md' ? folder : folder.slice(folder.lastIndexOf('/') + 1);
  return join(declared, { edit: [[holder, anchor, `${anchor}Mounts: ${line} ${pin}\n`]] });
}
