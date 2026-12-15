// The kernel of a folder (CONCEPTION 5, item 1): the text of `data/kernels.tsv` that the description of the root face
// starts with, the head field block being no part of it. `find` reads the language of the folder from it; `check`
// reads it for its remarks `no kernel found`, `kernel withdrawn in <version>` and `page language differs from the
// kernel's`; the `next:` id `no-kernel` stands when it is found nowhere, with the sentence that this module reads
// from the kernel file; and a change that adds or removes `Views:` gives the root the variant of its kernel that fits
// the declaration.

import { getData } from '../core/data.mjs';
import { kernelAtStart, kernelFor, kernelTexts } from '../core/kernels.mjs';
import { readHead } from '../core/m/head.mjs';
import { programSuite } from '../core/m/program.mjs';

/** @typedef {import('../core/kernels.mjs').KernelRow} KernelRow */

/**
 * The text of the root face of a state and the offset at which its description starts: after the title, the root head
 * field block (read by M's own `readHead`, covering `Adopts:`, `Mounts:`, `Meta:`, `Ignore:`, leading comments and
 * BOM), and any blank or whitespace-only lines below it. `undefined` where the state has no root face to read.
 * @param {any} stateObj @returns {{ raw: string, from: number } | undefined}
 */
function descriptionAt(stateObj) {
  const buf = stateObj.files?.get('AGENTS.md');
  const root = stateObj.facts?.parts?.get('.');
  if (!buf || !root || stateObj.facts.none) return undefined;
  /** @type {string} */
  const raw = buf.toString('utf8');
  const body = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
  const lines = body.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const head = readHead(lines, true, programSuite());
  if (head.titleIndex < 0) return undefined;
  let lineIdx = head.blockNext;
  while (lineIdx < lines.length && /^[ \t]*$/.test(lines[lineIdx])) lineIdx++;
  const nlRe = /\r\n|\n|\r/g;
  let from = 0;
  for (let i = 0; i < lineIdx && from < raw.length; i++) {
    nlRe.lastIndex = from;
    const m = nlRe.exec(raw);
    from = m ? m.index + m[0].length : raw.length;
  }
  return { raw, from: Math.min(from, raw.length) };
}

/**
 * The kernel the root face of a state starts with: its row, `null` where the root face starts with none, `undefined`
 * where the state has no root face to read.
 * @param {any} stateObj @returns {KernelRow | null | undefined}
 */
export function rootKernel(stateObj) {
  const at = descriptionAt(stateObj);
  return at === undefined ? undefined : kernelAtStart(at.raw.slice(at.from));
}

/**
 * The language of the token `Views:` the root face declares (the facts write it `<view> <language>`), or null.
 * @param {any} facts @returns {string | null}
 */
export function viewsLanguage(facts) {
  const f = (facts?.fields ?? []).find((/** @type {any} */ x) => x.address === '.' && x.token === 'Views');
  return f ? (String(f.value).split(' ')[1] ?? null) : null;
}

/**
 * The clause of the kernel that the line `no-kernel` ends with (CONCEPTION 4.6, item 5): the first sentence of
 * paragraph 4 of the kernel of a language (English where the language has none), from its second clause on ("show the
 * exact text ..."), without its stop. A kernel file whose paragraph 4 has no such sentence is a defect of the data,
 * thrown naming the file, never a line printed short.
 * @param {string | null | undefined} lang @returns {string}
 */
export function kernelClause(lang) {
  const { file } = kernelFor(lang, false);
  const fourth = getData(file).replace(/\r\n/g, '\n').split(/\n{2,}/)[3] ?? '';
  const end = fourth.search(/\.(?:\s|$)/);
  const first = end < 0 ? '' : fourth.slice(0, end);
  const cut = first.indexOf(', ');
  if (cut < 0) throw new Error(`${file}: paragraph 4 opens with no sentence of two clauses, which the line no-kernel ends with`);
  return first.slice(cut + 2);
}

/**
 * The root face of a proposed state with the kernel that fits its declaration `Views:` (CONCEPTION 5, item 1; the
 * head text follows the declaration): where the declaration of the state in force and that of the proposed state
 * differ, one declaring `Views:` and the other not, and the description of the proposed root starts with a kernel of
 * `kernels.tsv` byte for byte (its lines ended by LF or by CR LF) that is not the variant the declaration asks, that
 * kernel gives way to the one of its language that is. Null where nothing is to be swapped: a kernel rewrapped or
 * edited is the person's text and stays as given. The facts of the proposed state are read only when the face holds
 * the text of a kernel.
 * @param {Buffer} face the proposed bytes of the root face @param {() => any} proposedFacts the facts of the proposed
 *   state @param {any} factsInForce the facts of the state in force
 * @returns {Buffer | null}
 */
export function kernelFittingViews(face, proposedFacts, factsInForce) {
  const raw = face.toString('utf8');
  const spellings = (/** @type {string} */ text) => [text, text.replaceAll('\n', '\r\n')];
  if (!kernelTexts().some((k) => spellings(k.text).some((t) => raw.includes(t)))) return null;
  const facts = proposedFacts();
  const declared = viewsLanguage(facts) !== null;
  if (declared === (viewsLanguage(factsInForce) !== null)) return null;
  const at = descriptionAt({ files: new Map([['AGENTS.md', face]]), facts });
  if (at === undefined) return null;
  for (const k of kernelTexts()) {
    const old = spellings(k.text);
    const eol = old.findIndex((t) => at.raw.startsWith(t, at.from));
    if (eol < 0) continue;
    if (k.row.pages === declared) return null;
    const fit = kernelTexts().find((x) => x.row.language === k.row.language && x.row.pages === declared);
    if (!fit) throw new Error(`kernels.tsv: ${k.row.file} has no ${declared ? 'pages variant' : 'kernel'} in its language ${k.row.language}`);
    return Buffer.from(at.raw.slice(0, at.from) + spellings(fit.text)[eol] + at.raw.slice(at.from + old[eol].length), 'utf8');
  }
  return null;
}
