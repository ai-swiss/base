#!/usr/bin/env node
// The generator of the suite (MIGRATION 6): every CP5 vector of the oracle regenerated once (retired by name, or
// converted by μ, repinned and recomputed by the new reader, held to its conservation law), the new families added,
// and the folder written with its history files and its MANIFEST. It writes `suite/`, the suite the program and the
// gate read, from the CP5 vectors of the oracle (test/oracle/cp5/), which it never writes.
//
//   node scripts/suite/generate.mjs              regenerate everything (a few minutes)
//   node scripts/suite/generate.mjs --manifest   write the MANIFEST again from the files (after the text changed)
//   node scripts/suite/generate.mjs --check-text exit 1 when the MANIFEST does not name the format text as it is
//
// It stops, writing nothing, where MIGRATION 6 says the regeneration stops: a converted state that still holds a form
// μ rewrites or raises N419 (μ is a fixed point on its own output), a vector whose `Follows:` lines differ by the two
// routes of step 1, a `follows` edge whose source μ could not place, a record or a pin that `repin` could not renew, and
// two vectors with one id. A vector that breaks a conservation law does not stop it: it is listed in
// `conservation.tsv`, with its cause and the decision made by hand in decisions.tsv (decisions.mjs).

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { loadSuite, read } from '../../src/core/m/index.mjs';
import { census } from './census.mjs';
import { conservationText, decide, kindOf } from './decisions.mjs';
import { FAMILIES } from './families/index.mjs';
import { manifestText, manifestTextDiffers, suiteFiles } from './manifest.mjs';
import { parseFacts, regenerate, stateOf } from './regenerate.mjs';
import { countsOf, familyVector, lineOf, tsv } from './write.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'suite');
const TEXT = 'specs/format.md';
const ORACLE = join(ROOT, 'test', 'oracle', 'cp5', 'vectors.jsonl.gz');

/** @typedef {import('./regenerate.mjs').Fact} Fact */

/** The block of Annex A of the format text, as `annex-a.abnf` holds it. */
function annexA() {
  const text = readFileSync(join(ROOT, TEXT), 'utf8');
  const at = text.indexOf('\n```abnf\n', text.indexOf('### Annex A'));
  const end = text.indexOf('\n```\n', at + 1);
  if (at < 0 || end < 0) throw new Error(`${TEXT}: no block \`\`\`abnf in Annex A; the suite file annex-a.abnf is that block`);
  return text.slice(at + 9, end + 1);
}

/** The MANIFEST written from the files and the counts. */
function writeManifest() {
  const counts = countsOf(OUT);
  writeFileSync(join(OUT, 'MANIFEST'), manifestText({ dir: OUT, text: { path: TEXT, bytes: readFileSync(join(ROOT, TEXT)) }, counts }));
  console.log(`suite/MANIFEST written: ${[...counts].map(([k, n]) => k + ' ' + n).join(', ')}`);
}

/** The check of `npm run check:build`: the MANIFEST names the format text as it is, or the run exits 1. */
function checkText() {
  const differs = manifestTextDiffers({ dir: OUT, text: { path: TEXT, bytes: readFileSync(join(ROOT, TEXT)) } });
  if (differs.length === 0) { console.log(`suite/MANIFEST names ${TEXT} as it is`); return; }
  for (const d of differs) console.error(d);
  console.error(`suite/MANIFEST does not name ${TEXT} as it is: run node scripts/suite/generate.mjs (or --manifest after a change of the text alone)`);
  process.exit(1);
}

/**
 * Every CP5 vector regenerated, and what stops the regeneration.
 * @param {{ suite: import('../../src/core/m/index.mjs').Suite, read: import('./regenerate.mjs').Reader }} ctx
 */
function fromOracle(ctx) {
  const lines = gunzipSync(readFileSync(ORACLE)).toString('utf8').split('\n').filter(Boolean);
  const out = { vectors: /** @type {Record<string, unknown>[]} */ ([]), retired: /** @type {string[][]} */ ([]), pins: /** @type {string[][]} */ ([]), breaks: /** @type {string[][]} */ ([]), stops: /** @type {string[]} */ ([]), rows: /** @type {any[]} */ ([]), routes: new Map(), counts: { moved: 0, renamed: 0, marked: 0, follows: 0 } };
  for (const line of lines) {
    const v = JSON.parse(line);
    const r = regenerate(v, ctx);
    if (r.retired) { out.retired.push([v.id, v.clause, r.retired]); continue; }
    const p = /** @type {any} */ (r.report);
    out.vectors.push(/** @type {Record<string, unknown>} */ (r.vector));
    out.routes.set(p.route, (out.routes.get(p.route) ?? 0) + 1);
    for (const k of /** @type {Array<keyof typeof out.counts>} */ (Object.keys(out.counts))) out.counts[k] += p.counts[k];
    out.pins.push(...p.pins.map((/** @type {import('./regenerate.mjs').Pin} */ x) => [x.id, x.record, x.old, x.new]));
    out.breaks.push(...p.breaks.map((/** @type {import('./conserve.mjs').Break} */ b) => [v.id, String(b.law), b.line, b.cause]));
    out.stops.push(...p.left.map((/** @type {string} */ s) => `${v.id}: mu is no fixed point: ${s}`), ...p.cross.map((/** @type {string} */ s) => `${v.id}: the two routes of step follows differ: ${s}`));
    out.stops.push(...p.unplaced.map((/** @type {{ source: string }} */ e) => `${v.id}: no field block found for the source ${e.source}`), ...p.unpinned.map((/** @type {string} */ s) => `${v.id}: repin left ${s} stale`));
    out.rows.push({ id: v.id, was: p.was, facts: parseFacts(String(/** @type {any} */ (r.vector).facts)), hasTool: hasTool(/** @type {any} */ (r.vector).files) });
  }
  return out;
}

/**
 * Whether a state holds a tool, read crudely from its skill files (the census row "of them, vectors that hold a tool").
 * @param {Record<string, string>} files
 */
function hasTool(files) {
  return Object.entries(files).some(([p, b]) => p.endsWith('SKILL.md') && /^## (?:Tool|Outil|Werkzeug|Strumento): /m.test(Buffer.from(b, 'base64').toString('utf8')));
}

function main() {
  if (process.argv.includes('--manifest')) { writeManifest(); return; }
  if (process.argv.includes('--check-text')) { checkText(); return; }
  const suite = loadSuite(OUT);
  const ctx = { suite, read: (/** @type {import('./regenerate.mjs').State} */ s) => read(s, suite) };
  const old = fromOracle(ctx);
  const fresh = FAMILIES.flatMap((f) => f.vectors()).map((v) => familyVector(v, ctx));
  const ids = new Set();
  for (const v of [...old.vectors, ...fresh]) {
    if (ids.has(v.id)) old.stops.push(`${v.id}: two vectors have this id`);
    ids.add(v.id);
  }
  if (old.stops.length > 0) {
    for (const s of old.stops.slice(0, 40)) console.error(`STOP ${s}`);
    console.error(`scripts/suite/generate.mjs: ${old.stops.length} reasons to stop (MIGRATION 6); nothing was written.`);
    process.exit(1);
  }
  const all = [...old.vectors, ...fresh];
  writeFileSync(join(OUT, 'vectors.jsonl.gz'), gzipSync(Buffer.from(all.map(lineOf).join(''), 'utf8'), { level: 9 }));
  writeFileSync(join(OUT, 'annex-a.abnf'), annexA());
  writeFileSync(join(OUT, 'retired.tsv'), tsv('vectors of the CP5 suite whose clause no longer exists (MIGRATION 6, step 2)', ['id', 'clause', 'reason'], old.retired));
  writeFileSync(join(OUT, 'repinned.tsv'), tsv('digests the step repin rewrote in the vectors and nowhere else (MIGRATION 6, step 1): a Record: line, or a Mounts: pin', ['id', 'what', 'old', 'new'], old.pins));
  const decided = decide(old.breaks);
  writeFileSync(join(OUT, 'conservation.tsv'), conservationText(decided));
  writeManifest();
  const rows = [...old.rows, ...fresh.map((v) => ({ id: String(v.id), was: 'new', facts: parseFacts(String(v.facts)), hasTool: false }))];
  console.log(`regenerated ${old.vectors.length} vectors, retired ${old.retired.length}, added ${fresh.length} (${FAMILIES.length} families)`);
  console.log(`mu: ${old.counts.moved} items moved, ${old.counts.renamed} sections renamed, ${old.counts.marked} skill files marked, ${old.counts.follows} Follows: lines; routes ${[...old.routes].map(([k, n]) => k + ' ' + n).join(', ')}`);
  const open = decided.filter((r) => r[4] === 'open');
  console.log(`repin: ${old.pins.length} digests; conservation: ${old.breaks.length} breaks in ${new Set(old.breaks.map((b) => b[0])).size} vectors, listed in suite/conservation.tsv with ${decided.length - old.breaks.length} fixed ones; ${open.length} open`);
  for (const r of open.slice(0, 20)) console.log(`OPEN ${r[0]}: law ${r[1]}: ${kindOf(r[1], r[2], r[3])}: ${r[2]}`);
  if (open.length > 0) console.log(`NOT A RELEASE: ${open.length} breaks have no decision; add a line to scripts/suite/decisions.tsv (or fix the reader) and run the generator again`);
  console.log(census(rows));
  console.log(`page vectors ${all.filter((v) => 'pages' in v).length}; states ${[...new Set(all.map((v) => stateOf(parseFacts(String(v.facts)))[1]))].join(', ')}`);
  console.log(`files: ${suiteFiles(OUT).map((f) => f.name).join(', ')}`);
}

main();
