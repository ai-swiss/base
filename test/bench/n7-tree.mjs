#!/usr/bin/env node
// The tree of 1,998 ways of working (75 parts) on which the latency of a whole `find` is measured, so that the figure
// cites a corpus anyone can rebuild. Its content was written once, partly by a model, so no seed writes it again: the
// tree is kept frozen in test/fixtures/n7-tree.json.gz, a map from each path to its text, exactly as the experiment
// that measured the finder used it, and this module writes it into a new folder and checks it there.
//
//   node test/bench/n7-tree.mjs <new folder>      writes the tree and prints its counts and digest

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { isStartedScript } from '../../scripts/lib/entry.mjs';
import { cmpBytes } from '../../src/core/order.mjs';
import { loadState } from '../../src/core/sources.mjs';
import { thingsOf } from '../../src/ops/find/things.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const N7_TREE = join(REPO, 'test', 'fixtures', 'n7-tree.json.gz');

// The tree as the experiment read it: the digest of every path with the SHA-256 of its text, in the order of the
// bytes of the paths (`<path>\0<hex>\n` each), the ways of working of its facts, and the things `find` searches.
export const N7_DIGEST = '82acfc5c120eb187bdbcdf576794d72d3f911941f6b13509e678f88ce4d4b42b';
const N7_WAYS = 1998;
const N7_THINGS = 2218;

/** The digest of a map of paths to texts, as N7_DIGEST is computed. @param {Record<string, string>} files */
function treeDigest(files) {
  const h = createHash('sha256');
  for (const p of Object.keys(files).sort(cmpBytes)) h.update(`${p}\0${createHash('sha256').update(files[p], 'utf8').digest('hex')}\n`);
  return h.digest('hex');
}

/**
 * Writes the tree into `dest`, a folder that must not exist, and returns its counts; a tree that is not the one
 * measured stops with what differs.
 * @param {string} dest @returns {{ files: number, ways: number, things: number, digest: string }}
 */
export function writeN7Tree(dest) {
  if (existsSync(dest)) throw new Error(`${dest} exists: the tree is written into a new folder`);
  /** @type {Record<string, string>} */
  const files = JSON.parse(gunzipSync(readFileSync(N7_TREE)).toString('utf8'));
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dest, p)), { recursive: true });
    writeFileSync(join(dest, p), text);
  }
  const state = loadState('disk', /** @type {any} */ ({ standDir: dest, foundRoot: dest }));
  const things = thingsOf(state);
  const counts = { files: Object.keys(files).length, ways: [...state.facts.objects.values()].filter((o) => (o.factsKind ?? o.kind) === 'way').length, things: things.length, digest: treeDigest(files) };
  const wrong = [
    counts.digest !== N7_DIGEST && `digest ${counts.digest}, not ${N7_DIGEST}`,
    counts.ways !== N7_WAYS && `${counts.ways} ways of working, not ${N7_WAYS}`,
    counts.things !== N7_THINGS && `${counts.things} things searched, not ${N7_THINGS}`,
  ].filter(Boolean);
  if (wrong.length > 0) throw new Error(`${N7_TREE} written into ${dest} is not the tree measured: ${wrong.join('; ')}`);
  return counts;
}

if (isStartedScript(import.meta.url)) {
  const dest = process.argv[2];
  if (!dest || process.argv.length > 3) {
    console.error('usage: node test/bench/n7-tree.mjs <new folder>');
    process.exitCode = 2;
  } else console.log(JSON.stringify(writeN7Tree(dest)));
}
