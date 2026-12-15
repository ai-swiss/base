// The literal relation of `find` (CONCEPTION 4.5.1), the part of an answer every implementation computes alike: a
// request word meets a text word by `=` when they are equal and by `*` when it is a prefix word and the text word
// starts with its stem. A word meets a thing literally when it meets a word of its title, when or text, or of one of
// its example lines. The answer of `--exact` is the set of things every request word meets, in ascending order of
// address, each with the first field and the first word where each request word meets it.

/**
 * @typedef {import('./things.mjs').Thing} Thing
 * @typedef {import('./request.mjs').RequestWord} RequestWord
 * @typedef {[string, string, string, string, string | null]} Entry `[request word, how, text word, field, line]`
 */

/** The fields of a thing in the order an entry looks for a request word. */
const FIELDS = /** @type {const} */ (['title', 'when', 'text']);

/** How a request word meets a text word literally: `=`, `*`, or null. @param {RequestWord} rw @param {string} tw */
export function literalHow(rw, tw) {
  if (rw.prefix) return tw.startsWith(rw.word) ? '*' : null;
  return tw === rw.word ? '=' : null;
}

/**
 * The first field, in the order title, when, text, example, where a request word meets a thing literally, and the
 * first word of that field, in reading order, that it meets; null when it meets none.
 * @param {RequestWord} rw @param {Thing} thing @returns {Entry | null}
 */
export function literalEntry(rw, thing) {
  for (const field of FIELDS) {
    for (const tw of thing.words[field]) {
      const how = literalHow(rw, tw);
      if (how) return [rw.label, how, tw, field, null];
    }
  }
  for (const ex of thing.examples) {
    for (const tw of ex.words) {
      const how = literalHow(rw, tw);
      if (how) return [rw.label, how, tw, 'example', ex.line];
    }
  }
  return null;
}

/**
 * For each request word, the things searched that it meets literally, as a set of indices into `things`.
 * @param {RequestWord[]} request @param {Thing[]} things @returns {Set<number>[]}
 */
export function literalMeets(request, things) {
  return request.map((rw) => {
    /** @type {Set<number>} */
    const met = new Set();
    things.forEach((t, i) => {
      if (literalEntry(rw, t) !== null) met.add(i);
    });
    return met;
  });
}

/**
 * The rows of `--exact`: every thing searched that every request word meets literally, in ascending order of address
 * (the things come in that order), with one entry per request word.
 * @param {RequestWord[]} request @param {Thing[]} things
 * @returns {{ thing: Thing, matched: Entry[] }[]}
 */
export function exactRows(request, things) {
  /** @type {{ thing: Thing, matched: Entry[] }[]} */
  const rows = [];
  for (const thing of things) {
    /** @type {Entry[]} */
    const matched = [];
    for (const rw of request) {
      const entry = literalEntry(rw, thing);
      if (entry === null) break;
      matched.push(entry);
    }
    if (matched.length === request.length) rows.push({ thing, matched });
  }
  return rows;
}
