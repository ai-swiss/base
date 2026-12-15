// The harness files (Part 1 of the program text, I.3.1, clause (d)): the files that some harness loads by its own
// convention, from the rows in force of `suite-interface/harness-files.tsv`. Each is in the agreed set where it
// exists, read as bytes. M reads no dot name, so a harness file under a dot folder (`.github/copilot-instructions.md`)
// is read by the interface alone: it is never handed to M, and the agreed set, the witness and the agreement add it
// beside the facts. A `file` ending in `/*.<ext>` names every regular file directly in that folder whose name ends
// with `.<ext>` (I.3.1): the folders of hook files, which hold one file per hook. Folder and name are compared by their
// door key (program 4.3), as the server door compares them, so `approve.JSON` is a hook file where a volume folds case.

import { getData } from './data.mjs';
import { doorKey } from './door-key.mjs';

const COLUMNS = ['harness', 'file', 'since', 'withdrawn-in'];
const GLOB = /^(.+)\/\*(\.[^/*]+)$/;

/**
 * The rows in force of the register, in its order. A register whose header is not the one expected, or a file that
 * holds `*` outside the one form, is a defect of the data and is thrown, naming the file.
 * @param {string} text
 * @returns {{ harness: string, file: string }[]}
 */
function registerRows(text) {
  const [head, ...rows] = text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  if (head.join('\t') !== COLUMNS.join('\t')) throw new Error(`data/harness-files.tsv: the columns are ${head.join(', ')}, not ${COLUMNS.join(', ')}`);
  const inForce = rows.filter((r) => (r[3] ?? '') === '').map(([harness, file]) => ({ harness, file }));
  for (const { file } of inForce) {
    if (file.includes('*') && !GLOB.test(file)) throw new Error(`data/harness-files.tsv: ${file} holds * outside the form <folder>/*.<ext>`);
  }
  return inForce;
}

/** Every harness in force of the register with its file, in the order of the register. */
export const REGISTERED_HARNESSES = registerRows(getData('harness-files.tsv'));

/** Every `file` of the register, as written: a path below the root, or a folder form `<folder>/*.<ext>`. */
export const HARNESS_FILES = REGISTERED_HARNESSES.map((r) => r.file);

/** The folder forms of the register, `{ file, folder, ext }`, `ext` with its full stop. */
const FOLDER_FORMS = HARNESS_FILES.flatMap((file) => {
  const m = GLOB.exec(file);
  return m ? [{ file, folder: m[1], ext: m[2] }] : [];
});
/** The harness files named by their path, every `file` of the register that is no folder form. */
export const EXACT_HARNESS_FILES = HARNESS_FILES.filter((f) => !GLOB.test(f));
const EXACT = new Set(EXACT_HARNESS_FILES);
/** The folders of the folder forms, each with its form and its extension, full stop included. */
const HARNESS_FOLDERS = FOLDER_FORMS.map(({ file, folder, ext }) => ({ file, folder, ext }));

/** The key of a name of the register, which every volume opens as written. @param {string} p */
export function registeredKey(p) {
  const key = doorKey(p);
  if (key === null) throw new Error(`data/harness-files.tsv: ${p} has no door key; a harness file is a name every volume opens as written`);
  return key;
}

/** @type {{ file: string, folder: string, ext: string }[] | null} */
let formKeys = null;

/**
 * The `<folder>/*.<ext>` form of the register that holds a path of this door key, or null: the key lies directly in
 * the key of the form's folder and ends with the key of its extension. The one test of a folder form, for the census
 * and the server door alike.
 * @param {string | null} key
 */
export function folderFormOfKey(key) {
  if (key === null) return null;
  formKeys ??= FOLDER_FORMS.map(({ file, folder, ext }) => ({ file, folder: registeredKey(folder), ext: registeredKey(`x${ext}`).slice(1) }));
  const cut = key.lastIndexOf('/');
  if (cut === -1) return null;
  return formKeys.find((f) => f.folder === key.slice(0, cut) && key.slice(cut + 1).endsWith(f.ext))?.file ?? null;
}

/**
 * The names of a listing of a form's folder that the form holds, by the door key. @param {string} file the form @param
 * {string} folder its folder @param {string[]} names
 */
export const namesOfForm = (file, folder, names) => names.filter((n) => folderFormOfKey(doorKey(`${folder}/${n}`)) === file);

/**
 * The `file` of the register that names a path, or null: the path itself, or the folder form that holds it by the
 * door key.
 * @param {string} p
 */
export function registeredFileOf(p) {
  if (EXACT.has(p)) return p;
  return folderFormOfKey(doorKey(p));
}

/** Whether a path is a harness file. @param {string} p */
export const isHarnessFile = (p) => registeredFileOf(p) !== null;

const underDot = (/** @type {string} */ p) => p.split('/').some((seg) => seg.startsWith('.'));

/** The harness files of the register named by their path whose path holds a dot name: M never reads them. */
export const DOT_HARNESS_FILES = [...EXACT].filter(underDot);

/** The folders of the folder forms that hold a dot name, each with its extension: every one in this edition. */
export const DOT_HARNESS_FOLDERS = HARNESS_FOLDERS.filter((f) => underDot(f.folder));

/** Whether a path is a harness file under a dot name. @param {string} p */
export const isDotHarness = (p) => underDot(p) && isHarnessFile(p);
