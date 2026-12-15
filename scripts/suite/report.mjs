#!/usr/bin/env node
// The vectors of `suite/` that a change added, changed, removed or kept, against a commit: the list a reviewer reads
// beside the generator's run, since every vector outside the change must keep its bytes.
//
//   node scripts/suite/report.mjs --against <commit>          counts, then one line per vector added, changed, removed
//   node scripts/suite/report.mjs --against <commit> --ids    the same lines only, for a file

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = 'suite/vectors.jsonl.gz';
const USAGE = 'usage: node scripts/suite/report.mjs --against <commit> [--ids]';

/**
 * Each vector's line, by its id.
 * @param {Buffer} gz
 * @param {string} where
 * @returns {Map<string, string>}
 */
function byId(gz, where) {
  const out = new Map();
  for (const line of gunzipSync(gz).toString('utf8').split('\n').filter(Boolean)) {
    const id = String(JSON.parse(line).id);
    if (out.has(id)) throw new Error(`${where}: two vectors have the id ${id}; run node scripts/suite/generate.mjs`);
    out.set(id, line);
  }
  return out;
}

/**
 * @param {Map<string, string>} before @param {Map<string, string>} after
 * @returns {{ added: string[], changed: string[], removed: string[], kept: number }}
 */
function compare(before, after) {
  const added = [...after.keys()].filter((id) => !before.has(id)).sort();
  const removed = [...before.keys()].filter((id) => !after.has(id)).sort();
  const changed = [...after.keys()].filter((id) => before.has(id) && before.get(id) !== after.get(id)).sort();
  return { added, changed, removed, kept: after.size - added.length - changed.length };
}

function main() {
  const at = process.argv.indexOf('--against');
  const rev = at > 0 ? process.argv[at + 1] : undefined;
  if (!rev) { console.error(USAGE); process.exit(2); }
  const old = execFileSync('git', ['-C', ROOT, 'show', `${rev}:${FILE}`], { maxBuffer: 1 << 30, timeout: 5 * 60 * 1000 });
  const r = compare(byId(old, `${FILE} at ${rev}`), byId(readFileSync(join(ROOT, FILE)), FILE));
  const lines = [...r.added.map((id) => `added\t${id}`), ...r.changed.map((id) => `changed\t${id}`), ...r.removed.map((id) => `removed\t${id}`)];
  if (!process.argv.includes('--ids')) console.log(`against ${rev}: ${r.added.length} added, ${r.changed.length} changed, ${r.removed.length} removed, ${r.kept} kept`);
  for (const l of lines) console.log(l);
}

main();
