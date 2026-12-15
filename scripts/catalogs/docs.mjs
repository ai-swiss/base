// The documents the portal embeds, English and French, and the pairs it follows when the reader changes language.

import { posix } from 'node:path';
import { parseDocFrontmatter } from './markdown.mjs';

// The groups of the guides, in the order the portal lists them; `track:` in the header of a document names one.
export const DOC_TRACKS = ['start', 'practice', 'governance', 'science', 'reference'];

/**
 * The embedded documents, from `files`: [path, lang, fallback track, raw text], in the order the portal lists them.
 */
export function embeddedDocs(files) {
  return files.map(([path, lang, fallbackTrack, raw]) => {
    const { meta, title } = parseDocFrontmatter(raw);
    return {
      path,
      lang,
      track: meta.track || fallbackTrack,
      audience: meta.audience || '',
      role: meta.role || 'guide',
      next: meta.next ? meta.next.split(',').map((s) => s.trim()).filter(Boolean) : [],
      title: title || path,
      raw,
    };
  });
}

/** The documents whose track is none of DOC_TRACKS: the portal would not list them. */
export function trackProblems(docs) {
  return docs.filter((d) => !DOC_TRACKS.includes(d.track)).map((d) => `${d.path}: track "${d.track}" is none of ${DOC_TRACKS.join(', ')}`);
}

/**
 * The pairs of documents, English and French. A document of docs/ names its French version on the line
 * `*Version française: [...](...)*`, and the French one names it back; a document at the root of the repository is
 * paired by its name (X.md, X.fr.md). Returns { pairs, problems }.
 */
// The documents of docs/ that have no French page yet, each named here until it gets one: test/verify-docs.mjs keeps
// the same names in its ENGLISH_ONLY.
const ENGLISH_ONLY = new Set(['docs/format-guide.md']);

export function documentPairs(docs) {
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const pairs = {};
  const problems = [];
  const declared = (doc, marker) => {
    const m = new RegExp(`^\\*${marker}: \\[[^\\]]+\\]\\(([^)\\s]+)\\)\\*$`, 'm').exec(doc.raw);
    return m ? posix.normalize(posix.join(posix.dirname(doc.path), m[1])) : null;
  };
  for (const doc of docs.filter((d) => d.lang === 'en' && !ENGLISH_ONLY.has(d.path))) {
    const atRoot = !doc.path.includes('/');
    const fr = atRoot ? doc.path.replace(/\.md$/, '.fr.md') : declared(doc, 'Version française');
    if (!fr) {
      problems.push(`${doc.path}: no line "*Version française: [docs/fr/<name>.md](fr/<name>.md)*"`);
    } else if (!byPath.has(fr) || byPath.get(fr).lang !== 'fr') {
      problems.push(`${doc.path}: its French version ${fr} is not a French document the portal embeds`);
    } else if (!atRoot && declared(byPath.get(fr), 'English version') !== doc.path) {
      problems.push(`${fr}: no line "*English version: [...](...)*" that leads back to ${doc.path}`);
    } else {
      pairs[doc.path] = fr;
      pairs[fr] = doc.path;
    }
  }
  for (const doc of docs) {
    if (doc.lang === 'fr' && !pairs[doc.path] && !problems.some((line) => line.includes(doc.path))) problems.push(`${doc.path}: no English document names it as its French version`);
  }
  return { pairs, problems };
}
