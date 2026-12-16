// The jobs of a GitHub workflow that set no time limit, read from the text of the file without a YAML parser, so
// that scripts/check-rules.mjs keeps no dependency of its own. The workflow must be in block style: "jobs:" on its
// own line, each job id on its own line one level deeper, the keys of a job one level deeper still. Any other layout
// throws, so a check built on this never counts 0 for a file it could not read.

/** @param {string} line */
const indentOf = (line) => line.search(/\S/);

/** The keys of a mapping whose lines are given (deeper lines belong to the values). @param {string[]} lines */
function keysOf(lines) {
  if (lines.length === 0) return [];
  const level = indentOf(lines[0]);
  return lines.filter((l) => indentOf(l) === level).map((l) => /^\s*([\w-]+):/.exec(l)?.[1]);
}

/**
 * The ids of the jobs that set no `timeout-minutes`, for which GitHub allows 360 minutes. A job that calls a reusable
 * workflow (`uses:`) cannot set one and is left out.
 * @param {string} text  the workflow file
 * @returns {string[]}
 */
export function jobsWithoutTimeout(text) {
  const lines = text.split('\n').filter((l) => !/^\s*(?:#.*)?$/.test(l));
  const start = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  if (start < 0) throw new Error('no line "jobs:" on its own');
  const end = lines.findIndex((l, i) => i > start && indentOf(l) === 0);
  const body = lines.slice(start + 1, end < 0 ? lines.length : end);
  if (body.length === 0) throw new Error('no job under "jobs:"');
  const level = indentOf(body[0]);
  const heads = body.flatMap((l, i) => (indentOf(l) === level ? [i] : []));
  const odd = body.find((l, i) => indentOf(l) < level || (heads.includes(i) && !/^\s*[\w-]+:\s*$/.test(l)));
  if (odd !== undefined) throw new Error(`the line "${odd.trim()}" is not a job id on its own line at the level of the jobs`);
  return heads
    .filter((h, n) => !keysOf(body.slice(h + 1, heads[n + 1])).some((k) => k === 'timeout-minutes' || k === 'uses'))
    .map((h) => body[h].trim().slice(0, -1));
}
