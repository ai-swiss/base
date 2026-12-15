// The pages of a state (format 3.9), from its facts alone, by the one page function of the reader: `apply`, `check`,
// `impact` and `at` read them here, so the pages the program writes are the bytes the suite holds for every page vector,
// and `at <part>` prints the bytes of the page file after its mark line (CONCEPTION 3.8, clause 3).

import { sha256Prefixed } from './hash.mjs';
import { programSuite } from './m/program.mjs';
import { page, pages, viewGoverns } from './m/page.mjs';

/**
 * What `at <part>` prints: the bytes of the page of the part, without the mark line, on every state, in the language
 * of the declaration that governs it; a hand file at its page path does not change it (I.8). A part that no
 * declaration governs has no page: null (format 3.9, The declaration).
 * @param {{ text: string }} facts the facts of the state
 * @param {string} part the address of a part of the facts
 * @returns {string | null}
 */
export function partPage(facts, part) {
  if (!viewGoverns(part, facts.text)) return null;
  return page(part, facts.text, programSuite().pageText);
}

/**
 * The pages of a state, from each path to its text and the digest of its bytes. A page inside a package is the
 * package's own, written when the package is read alone, so none stands here (format 3.9).
 * @param {{ text: string, none?: boolean }} facts the facts of the state
 * @returns {Map<string, { content: string, digest: string, inPackage: boolean }>}
 */
export function computePagesFromFacts(facts) {
  const out = new Map();
  if (facts.none) return out;
  for (const [path, content] of pages(facts.text, programSuite().pageText)) {
    out.set(path, { content, digest: sha256Prefixed(Buffer.from(content, 'utf8')), inPackage: false });
  }
  return out;
}
