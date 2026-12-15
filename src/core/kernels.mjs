// The kernels the program carries (CONCEPTION 5, item 1): one text per language, `kernel.<lang>.md`, its variant for a
// folder that declares `Views:`, `kernel.pages.<lang>.md`, and the short text the server sends in `instructions`,
// `kernel.server.<lang>.md`, each a row of `kernels.tsv`. The table is the one source of which texts exist: a file the
// table names and the build does not hold is a defect of the build. A server text is never the kernel of a folder. A
// row with a `withdrawn-in` is a text an earlier program wrote into folders: it is found at the start of a root, so
// that `check` names it, and never written, sent or swapped (program C.7).

import { getData, hasData } from './data.mjs';
import { RefusalError } from './envelope.mjs';
import { sha256Prefixed } from './hash.mjs';

/** The columns of `kernels.tsv`, in order: the first line of the file. */
const KERNEL_COLUMNS = ['file', 'language', 'digest', 'words', 'named line', 'harness', 'model', 'date', 'arm', 'conversations', 'scores', 'measured-on', 'verdict', 'withdrawn-in'];
/** The words the verdict column takes; `measured: pass` is the one a release asks of the English and French rows. */
const KERNEL_VERDICTS = ['measured: pass', 'measured: fail', 'trial', 'not measured'];

/**
 * @typedef {{ file: string, language: string, digest: string, words: string, named: string, date: string, measuredOn: string, verdict: string, pages: boolean, server: boolean, withdrawn: string | null }} KernelRow
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;

/**
 * What is wrong with the cells of the last measure of a row, or null. The verdict is one of the four; `not measured`
 * has no date and no `measured-on`; any other verdict has the date of its measure and the digest of the text measured.
 * @param {{ verdict: string, date: string, measuredOn: string }} m
 * @returns {string | null}
 */
export function measureFault({ verdict, date, measuredOn }) {
  if (!KERNEL_VERDICTS.includes(verdict)) return `the verdict "${verdict}" is not one of ${KERNEL_VERDICTS.join(', ')}`;
  if (verdict === 'not measured') return date === '' && measuredOn === '' ? null : 'the verdict "not measured" has a date or a measured-on';
  if (!DAY.test(date)) return `the verdict "${verdict}" has no date of its measure (YYYY-MM-DD)`;
  if (!DIGEST.test(measuredOn)) return `the verdict "${verdict}" has no digest of the text it was measured on (measured-on)`;
  return null;
}

/**
 * The verdict a build shows for a kernel whose file has the digest given: the verdict of its row where its measure was
 * made on that text, else `not measured on this build`, with the date and the digest of the last measure. A measure
 * holds for the bytes it read, never for a text changed since.
 * @param {{ verdict: string, date: string, measuredOn: string }} row @param {string} digest
 */
export function shownVerdict(row, digest) {
  if (row.verdict === 'not measured' || row.measuredOn === digest) return row.verdict;
  return `not measured on this build (last measured ${row.date} on ${row.measuredOn})`;
}

/** @type {KernelRow[] | null} */
let cached = null;

/** Every row of `kernels.tsv`, read once; a line of another form, or a file the build lacks, throws naming it. */
function allRows() {
  if (cached) return cached;
  const [head, ...lines] = String(getData('kernels.tsv')).split('\n').filter((/** @type {string} */ l) => l !== '');
  if (head !== KERNEL_COLUMNS.join('\t')) throw new Error(`kernels.tsv: the first line is not the header ${KERNEL_COLUMNS.join(', ')}`);
  /** @type {KernelRow[]} */
  const rows = lines.map((/** @type {string} */ l) => {
    const c = l.split('\t');
    if (c.length !== KERNEL_COLUMNS.length) throw new Error(`kernels.tsv: the line of ${c[0]} has ${c.length} cells, ${KERNEL_COLUMNS.length} are expected`);
    const [file, language, digest, words, named] = c;
    const date = c[KERNEL_COLUMNS.indexOf('date')];
    const [measuredOn, verdict, withdrawn] = c.slice(-3);
    const fault = measureFault({ verdict, date, measuredOn });
    if (fault) throw new Error(`kernels.tsv: the line of ${file}: ${fault}`);
    // R09 raised on purpose keeps its argument, the name of the file (program 2.4, R09 row).
    if (!hasData(file)) throw new RefusalError('R09', 'defect', file);
    return { file, language, digest, words, named, date, measuredOn, verdict, pages: file.startsWith('kernel.pages.'), server: file.startsWith('kernel.server.'), withdrawn: withdrawn || null };
  });
  cached = rows;
  return rows;
}

/** The rows of `kernels.tsv` in force, in its order: the texts the program writes, sends and swaps. */
export const kernelRows = () => allRows().filter((r) => r.withdrawn === null);

/** Every row of `kernels.tsv`, withdrawn ones included, in its order: what `version` lists. */
export const listedKernelRows = () => allRows();

/**
 * The H12 status line for a translated kernel not measured on the text this build holds, or null.
 * @param {KernelRow | null | undefined} row
 * @returns {string | null}
 */
export function kernelNotice(row) {
  if (!row || row.language === 'en' || !shownVerdict(row, row.digest).startsWith('not measured')) return null;
  return `kernel: ${row.language} translation, not measured`;
}

/**
 * The kernel file for a language and a declaration: the row of that language, else the English one.
 * @param {string | null | undefined} lang
 * @param {boolean} pages
 * @returns {KernelRow}
 */
export function kernelFor(lang, pages) {
  const all = kernelRows().filter((r) => !r.server && r.pages === pages);
  const row = all.find((r) => r.language === lang) ?? all.find((r) => r.language === 'en');
  if (!row) throw new Error(`kernels.tsv holds no ${pages ? 'pages variant' : 'kernel'} in English`);
  return row;
}

/**
 * The text of a kernel row, each CR LF read as LF, without its last line feed. The file must have the digest its row
 * gives: a build whose file and table differ is a defect, named.
 * @param {KernelRow} row
 */
function textOf(row) {
  const bytes = String(getData(row.file));
  if (sha256Prefixed(Buffer.from(bytes, 'utf8')) !== row.digest) throw new Error(`kernels.tsv: the digest of ${row.file} is not the one of the file this build holds`);
  let text = bytes.replace(/\r\n/g, '\n');
  while (text.endsWith('\n')) text = text.slice(0, -1);
  return text;
}

/**
 * The text the server sends for a language, without its last line feed: the server row of that language, else the
 * English one.
 * @param {string | null} lang @returns {{ row: KernelRow, text: string }}
 */
export function serverKernel(lang) {
  const all = kernelRows().filter((r) => r.server);
  const row = all.find((r) => r.language === lang) ?? all.find((r) => r.language === 'en');
  if (!row) throw new Error('kernels.tsv holds no server text in English');
  return { row, text: textOf(row) };
}

/** A text with every run of white space made one space: a kernel rewrapped by an editor reads as the kernel. */
const spaced = (/** @type {string} */ t) => t.split(/\s/).filter((w) => w !== '').join(' ');

/** @type {{ row: KernelRow, text: string }[] | null} */
let texts = null;

/**
 * Every kernel row with its text, line feeds as LF and no last line feed, the longest first: a text is never read as a
 * shorter one it starts with.
 * @returns {{ row: KernelRow, text: string }[]}
 */
export function kernelTexts() {
  texts ??= kernelRows().map((row) => ({ row, text: textOf(row) })).filter(({ text }) => text !== '').sort((a, b) => b.text.length - a.text.length);
  return texts;
}

/** @type {{ row: KernelRow, text: string }[] | null} */
let withdrawnTexts = null;

/**
 * Every withdrawn row with its text, line feeds as LF and no last line feed, in the order of `kernels.tsv`.
 * @returns {{ row: KernelRow, text: string }[]}
 */
export function withdrawnKernels() {
  withdrawnTexts ??= allRows().filter((r) => r.withdrawn !== null).map((row) => ({ row, text: textOf(row) }));
  return withdrawnTexts;
}

/**
 * The kernel a description starts with (CONCEPTION 5, item 1): the row in force whose text, of the digest the row
 * gives, the description starts with, each CR LF read as LF; else the row in force whose text it starts with once
 * every run of white space is one space on both sides (a kernel an editor rewrapped still gives the language of the
 * folder); else the withdrawn row whose text it starts with, byte for byte, since a withdrawn text rewrapped or edited
 * is the person's. A server text is never the kernel of a folder (8.1), in any of the three. Null when it starts with
 * none.
 * @param {string} description @returns {KernelRow | null}
 */
export function kernelAtStart(description) {
  const text = description.replace(/\r\n/g, '\n');
  const folderTexts = kernelTexts().filter(({ row }) => !row.server);
  const exact = folderTexts.find((k) => text.startsWith(k.text));
  if (exact) return exact.row;
  const loose = spaced(text);
  const rewrapped = folderTexts.find((k) => loose.startsWith(spaced(k.text)));
  if (rewrapped) return rewrapped.row;
  return withdrawnKernels().find((k) => !k.row.server && text.startsWith(k.text))?.row ?? null;
}

/**
 * The form of the token `Views` in a language, from the reserved words (`words.tsv`); English where the language has
 * no column.
 * @param {string} lang @returns {string}
 */
export function viewsWord(lang) {
  const [head, ...lines] = String(getData('words.tsv')).split('\n').filter((/** @type {string} */ l) => l !== '' && !l.startsWith('#')).map((/** @type {string} */ l) => l.split('\t'));
  const row = lines.find((/** @type {string[]} */ r) => r[0] === 'Views');
  if (!row) throw new Error('words.tsv holds no row Views');
  const at = head.indexOf(lang);
  return (at > 0 && row[at]) || row[head.indexOf('en')];
}
