// Readers that test/verify-docs.mjs applies to a page or to what the program printed. They live apart from the checks
// so that test/cases/instrument-test-libs.mjs can hold each one to the input that would fool it.

import { spawnSync } from 'node:child_process';

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The path and the fragment of a link target. A fragment whose percent escapes do not decode (`#100%`) comes back
 * as `malformed`, with `fragment` null, so that the check reports the link instead of stopping on a URIError.
 */
export function splitLink(target) {
  const hash = target.indexOf('#');
  if (hash === -1) return { path: target, fragment: '' };
  const path = target.slice(0, hash);
  const raw = target.slice(hash + 1);
  try {
    return { path, fragment: decodeURIComponent(raw) };
  } catch {
    return { path, fragment: null, malformed: raw };
  }
}

/** The git blob SHA-1 of `rel` in the repository `root`. Throws with git's own message when git fails. */
export function gitBlobSha(root, rel) {
  const r = spawnSync('git', ['-C', root, 'hash-object', '--', rel], { encoding: 'utf8', timeout: 30000 });
  if (r.error) throw new Error(`git hash-object ${rel} could not be run: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`git hash-object ${rel} exited ${r.status}: ${(r.stderr || r.stdout).trim()}`);
  const sha = r.stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`git hash-object ${rel} printed ${JSON.stringify(r.stdout)}, not a SHA-1`);
  return sha;
}

/**
 * The value each finding of `base check` names for `file` and `code`: the last field of a finding line
 * (`  <file>:<line>  <code>  <message>  <value>`), compared whole by the caller, so that `13` is never taken for `3`.
 */
export function findingValues(output, file, code) {
  const line = new RegExp(`^ {2}${escapeRegExp(file)}:\\d+ {2}${escapeRegExp(code)} {2}.* {2}(\\S(?:.*\\S)?)$`, 'gm');
  return [...output.matchAll(line)].map((m) => m[1]);
}

/** The lines printed under `heading:` in the text output of the program (`decides:` of `base at`), unindented. */
export function linesUnder(output, heading) {
  const lines = output.split('\n');
  const at = lines.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  if (at === -1) return null;
  const out = [];
  for (const l of lines.slice(at + 1)) {
    if (!l.startsWith('  ')) break;
    out.push(l.slice(2));
  }
  return out;
}

/** Whether a basic regular expression of grep matches exactly its own text: it holds none of `\ . [ ] * ^ $`. */
export function isLiteralBre(pattern) {
  return !/[\\.[\]*^$]/.test(pattern);
}

/**
 * The titles of the cases of a test file: the first argument of each `test(` or `await test(` call that opens a line, a
 * string or a template literal written whole, as the suite prints it when the case passes. A call in a comment, or
 * a method of another object named test, is no case.
 * @param {string} source @returns {string[]}
 */
export function caseTitles(source) {
  return [...source.matchAll(/^[ \t]*(?:await\s+)?test\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/gm)].map((m) => m[2]);
}
