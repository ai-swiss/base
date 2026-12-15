// Family `n`: names refused on every platform (format 3.1 Names: the device names and the short forms of
// `suite/names-refused.tsv`), and the order of bytes above U+E000 (X03): where UTF-16 order and byte order differ, the
// facts and every digest follow the bytes. An entry that cannot be read (E116) has no form in a vector and is not here.
// A conflicted copy (N420) is judged by a program's own list of suffixes, which the suite does not hold: its cases are
// the reference program's (test/cases/conflict-copies.mjs).

import { readFileSync } from 'node:fs';
import { rule, vector, wayFace } from './uewn-common.mjs';

/** @typedef {import('./uewn-common.mjs').Vector} Vector */

const NAMES = '3.1 Names';
const REFUSED = new URL('../../../suite/names-refused.tsv', import.meta.url);
const NOTE = '# Note\n';
const DESK = `# Desk\n\n## Rules\n${rule('Greet')}`;

/** A name in an id: lower case, every other character than a letter or a digit as a hyphen. @param {string} name */
const nameTag = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * The rows of `names-refused.tsv`: each name and its reason.
 * @returns {Array<{ name: string, reason: string }>}
 */
function refusedRows() {
  const lines = readFileSync(REFUSED, 'utf8').split('\n').filter((line) => line !== '' && !line.startsWith('#'));
  if (lines[0].split('\t')[0] !== 'name') throw new Error(`${REFUSED.pathname}: the first column is not "name"`);
  return lines.slice(1).map((line) => {
    const [name, reason] = line.split('\t');
    return { name, reason };
  });
}

/**
 * A device name as a folder, as written, and as a file with an extension in lower case: both are E103, compared
 * after the fold with the extension removed. A digit written as a superscript is told apart in the id.
 * @param {string} name
 * @returns {Vector[]}
 */
function device(name) {
  const tag = name.replace(/[\u00b9\u00b2\u00b3]/g, (s) => `-sup${' \u00b9\u00b2\u00b3'.indexOf(s)}`);
  return [
    vector(`n:device-${nameTag(tag)}-folder`, NAMES, 'delivery', { [`${name}/note.md`]: NOTE }),
    vector(`n:device-${nameTag(tag)}-lower-case-with-extension`, NAMES, 'delivery', { [`${name.toLowerCase()}.txt`]: 'a list\n' }),
  ];
}

/** Device names written with a superscript digit: refused by the rows COM1 to LPT3, to which they fold (3.3). */
const SUPERSCRIPT_DEVICES = ['COM\u00b9', 'COM\u00b2', 'COM\u00b3', 'LPT\u00b9', 'LPT\u00b2', 'LPT\u00b3'];

/**
 * A short form of a reserved name beside the part it would name: E105, and for a short form of `AGENTS.md` the
 * gap G4 of every thing at or below its folder.
 * @param {string} name
 * @returns {Vector}
 */
function shortForm(name) {
  return vector(`n:short-form-${nameTag(name)}`, '3.2 Gaps', 'delivery', { 'desk/AGENTS.md': DESK, [`desk/${name}`]: NOTE });
}

/** Names close to a device name that are no device name. @returns {Vector[]} */
function nearDevices() {
  /** @type {Array<[string, string]>} */
  const rows = [['console', 'CONSOLE.md'], ['com10', 'COM10.md'], ['lpt-alone', 'LPT.md'], ['con-inside', 'falcon.md'], ['con-underscore', 'CON_.md'], ['nul-suffix', 'NULL.md']];
  return [
    ...rows.map(([id, name]) => vector(`n:not-a-device-${id}`, NAMES, 'facts', { [`docs/${name}`]: NOTE })),
    vector('n:device-two-extensions', NAMES, 'delivery', { 'docs/aux.tar.gz': 'x' }),
    vector('n:device-full-width', NAMES, 'delivery', { 'docs/\uff23\uff2f\uff2e.md': NOTE }),
    vector('n:not-a-device-space-before-extension', NAMES, 'facts', { 'docs/NUL .md': NOTE }),
  ];
}

/**
 * X03: characters from U+E000 to U+FFFF beside supplementary characters, where the order of UTF-16 code units and
 * the order of bytes differ. Each list of the facts and each digest follows the bytes.
 * @returns {Vector[]}
 */
function byteOrder() {
  const wide = '\uff21';
  const smile = '\u{1f600}';
  const order = '3.7 M';
  return [
    vector('n:byte-order-part-beside-supplementary', '3.6 Digests', 'facts', {
      [`${wide}/AGENTS.md`]: '# Wide\n', [`${wide}/x.md`]: '# X\n', [`${smile}.md`]: '# a\n', [`${smile}2.md`]: '# b\n', [`${smile}3.md`]: '# c\n',
    }),
    vector('n:byte-order-private-use-part', '3.6 Digests', 'facts', { '\ue000/AGENTS.md': '# Private\n', '\ue000/x.md': '# X\n', [`${smile}.md`]: '# a\n' }),
    vector('n:byte-order-files-of-a-part', '3.6 Digests', 'facts', { 'desk/AGENTS.md': DESK, [`desk/${wide}.md`]: '# a\n', [`desk/${smile}.md`]: '# b\n', 'desk/z.md': '# c\n' }),
    vector('n:byte-order-need-of-a-way', '3.6 Digests', 'delivery', {
      'AGENTS.md': wayFace('Booking', '', `Read [the wide list](${wide}.md) and [the smile list](${smile}.md).`), [`${wide}.md`]: '# a\n', [`${smile}.md`]: '# b\n',
    }),
    vector('n:byte-order-file-lines', order, 'facts', { [`${smile}.md`]: '# a\n', [`${wide}.md`]: '# b\n', '\ufffc.md': '# c\n', '\u{10000}.md': '# d\n' }),
    vector('n:byte-order-doubled-name-place', NAMES, 'delivery', { [`docs/\u{1d400}.md`]: NOTE, [`docs/${wide}.md`]: NOTE }),
  ];
}

/** @returns {Vector[]} */
export function vectors() {
  const rows = refusedRows();
  return [
    ...rows.filter((r) => r.reason === 'device').flatMap((r) => device(r.name)),
    ...SUPERSCRIPT_DEVICES.flatMap(device),
    ...nearDevices(),
    ...rows.filter((r) => r.reason.startsWith('short form of ')).map((r) => shortForm(r.name)),
    ...byteOrder(),
  ];
}
