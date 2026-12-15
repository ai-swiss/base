// Small states for the cases of the reader, built from the text of their files, and the parsed lines of their facts.

import { fileURLToPath } from 'node:url';
import { loadSuite, read } from '../../src/core/m/index.mjs';

/** @typedef {Array<string | number | null>} Line */
/** @typedef {{ files: Map<string, Buffer> }} State */

export const suite = loadSuite(fileURLToPath(new URL('../../suite', import.meta.url)));

/**
 * A state from the text of its files.
 * @param {Record<string, string>} texts
 * @returns {State}
 */
export const stateOf = (texts) => ({ files: new Map(Object.entries(texts).map(([path, text]) => [path, Buffer.from(text, 'utf8')])) });

/**
 * The fact lines of a state, parsed.
 * @param {State} state
 * @returns {Line[]}
 */
export function factLines(state) {
  return read(state, suite).facts.trimEnd().split('\n').map((line) => /** @type {Line} */ (JSON.parse(line)));
}

/** The fact lines of the state of these files. @param {Record<string, string>} texts @returns {Line[]} */
export const factsOf = (texts) => factLines(stateOf(texts));

/** @param {Line[]} facts @param {string} relation @returns {Line[]} */
export const withRelation = (facts, relation) => facts.filter((line) => line[0] === relation);

/** The findings of a state as `code place`, sorted. @param {Line[]} facts @returns {string[]} */
export const findingsOf = (facts) => withRelation(facts, 'finding').map((line) => `${line[1]} ${line[2]}`).sort();

/** @param {Line[]} facts @param {Line} line @returns {boolean} */
export const holds = (facts, line) => facts.some((fact) => JSON.stringify(fact) === JSON.stringify(line));
