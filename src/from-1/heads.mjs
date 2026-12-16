// The root `AGENTS.md` that the `start` of a pre-release of 2.0 wrote into a folder of 1.5.3: a title, the line
// `BASE: 2.0.` (with `Views: pages-3.` for the pages variant), an empty line, and the kernel `none` or `pages-3` of
// that pre-release. Its kernel is a head text the converter replaces by the kernel of 2.0; its title and what follows
// the kernel are the person's, and are kept (program 9.2, The root).

import { withdrawnKernels } from '../core/kernels.mjs';
import { isTitle } from '../core/root-head.mjs';
import { withoutMark } from './words.mjs';

// The two kernels the pre-release wrote are the rows of kernels.tsv withdrawn in 2.0 (program C.7): one source, which
// `check` reads too.
const HEAD_RE = /^# ([^\n\r]+)\nBASE: 2\.0\.( Views: pages-3\.)?\n\n/;

/**
 * The root of a pre-release, or null when the bytes are not one: its title, whether it declared pages, and the text
 * after its kernel, with the line where it starts. It is read as 2.0 reads a text, a byte order mark at its start dropped and each carriage return
 * before a line feed read as the line feed alone, so a checkout that wrote either is the same root.
 * @param {Buffer} raw @returns {{ title: string, pages: boolean, rest: { text: string, line: number } } | null}
 */
export function preReleaseRoot(raw) {
  const text = withoutMark(raw.toString('utf8')).replace(/\r\n/g, '\n');
  const bytes = Buffer.from(text, 'utf8');
  const m = HEAD_RE.exec(text);
  if (!m || !isTitle(m[1])) return null;
  const pages = m[2] !== undefined;
  const kernel = withdrawnKernels().find((k) => k.row.pages === pages && k.row.withdrawn === '2.0');
  if (!kernel) return null;
  const file = Buffer.from(`${kernel.text}\n`, 'utf8');
  const start = Buffer.byteLength(m[0], 'utf8');
  const end = start + file.length;
  if (!bytes.subarray(start, end).equals(file)) return null;
  return { title: m[1], pages, rest: { text: bytes.subarray(end).toString('utf8'), line: bytes.subarray(0, end).toString('utf8').split('\n').length } };
}
