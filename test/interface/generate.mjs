#!/usr/bin/env node
// Writes the files of vectors of the interface suite, suite-interface/<family>.jsonl or .jsonl.gz, from the sources
// of test/interface/vectors/ (SOURCES): each source exports `family`, `gzip` and `vectors(root)`, which returns the
// vectors of that family in their order. The same sources always give the same bytes.
//
//   node test/interface/generate.mjs           writes every file, then says to run node scripts/extract-data.mjs,
//                                              which writes the MANIFEST of suite-interface/
//   node test/interface/generate.mjs --check   writes nothing; names each file that is not what its source gives
//   ... --family <f>                           either mode, for the family f alone
//
// A vector of a source that has no id, no clause, or an id that stands twice fails the run with its family.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { isStartedScript } from '../../scripts/lib/entry.mjs';
import * as a from './vectors/a.mjs';
import * as c from './vectors/c.mjs';
import * as f from './vectors/f.mjs';
import * as q from './vectors/q.mjs';
import * as r from './vectors/r.mjs';
import * as x from './vectors/x.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SELF = 'node test/interface/generate.mjs';

/**
 * The bytes of the file of one family: one JSON line per vector, `id`, `family` and `clause` first.
 * @param {string} family @param {Record<string, any>[]} vectors @param {boolean} gzip
 */
function familyBytes(family, vectors, gzip) {
  const ids = new Set();
  const lines = vectors.map((v, i) => {
    if (typeof v.id !== 'string' || !v.id.startsWith(`${family}:`)) throw new Error(`the vector ${i + 1} of the family ${family} has no id ${family}:<name>`);
    if (ids.has(v.id)) throw new Error(`the id ${v.id} stands twice in the family ${family}`);
    ids.add(v.id);
    if (v.clause === undefined) throw new Error(`${v.id} names no clause of Part 1`);
    const { id, clause, ...rest } = v;
    return JSON.stringify({ id, family, clause, ...rest }) + '\n';
  });
  const text = Buffer.from(lines.join(''), 'utf8');
  if (!gzip) return text;
  // The header of a gzip member names the system that wrote it (byte 9); it is set to Unix on every system, so that
  // the bytes are the same wherever the file is written.
  const z = gzipSync(text, { level: 9 });
  z[9] = 3;
  return z;
}

// The sources of the families, one module each: a family added to the suite is added here.
const SOURCES = { a, c, f, q, r, x };

/**
 * Every family, or the one named: `{name, bytes, count}`, in the order of their names.
 * @param {string} root @param {string | null} only
 */
async function families(root = ROOT, only = null) {
  const out = [];
  for (const [name, mod] of Object.entries(SOURCES).filter(([n]) => only === null || n === only)) {
    if (mod.family !== name || typeof mod.vectors !== 'function') throw new Error(`test/interface/vectors/${name}.mjs exports no family ${name} and no vectors(root)`);
    const vectors = await mod.vectors(root);
    out.push({ name: `${mod.family}.jsonl${mod.gzip ? '.gz' : ''}`, bytes: familyBytes(mod.family, vectors, Boolean(mod.gzip)), count: vectors.length });
  }
  return out;
}

/** A family whose file is not what its source gives, as a sentence in a list. @param {{ name: string, bytes: Buffer }} f */
function differs({ name, bytes }) {
  const path = join(ROOT, 'suite-interface', name);
  return existsSync(path) && readFileSync(path).equals(bytes) ? [] : [`suite-interface/${name} is not what its source gives`];
}

/** Writes the file of a family. @param {{ name: string, bytes: Buffer, count: number }} f */
function write({ name, bytes, count }) {
  writeFileSync(join(ROOT, 'suite-interface', name), bytes);
  console.log(`WROTE suite-interface/${name}: ${count} vectors`);
}

async function main() {
  const argv = process.argv.slice(2);
  const check = argv[0] === '--check';
  const rest = check ? argv.slice(1) : argv;
  const only = rest[0] === '--family' && rest.length === 2 ? rest[1] : null;
  if (rest.length > 0 && only === null) {
    console.error(`${SELF}: unknown arguments. Usage: ${SELF} [--check] [--family <f>]`);
    process.exit(2);
  }
  const found = await families(ROOT, only);
  if (only !== null && found.length === 0) {
    console.error(`${SELF}: test/interface/vectors/${only}.mjs does not exist`);
    process.exit(2);
  }
  const wrong = found.flatMap((fam) => (check ? differs(fam) : (write(fam), [])));
  if (wrong.length) {
    console.error(`${wrong.join('\n')}\n${SELF}: run it without --check, then node scripts/extract-data.mjs`);
    process.exit(1);
  }
  console.log(check ? `${SELF} --check: every file of vectors is what its source gives` : `${SELF}: now run node scripts/extract-data.mjs, which writes suite-interface/MANIFEST`);
}

if (isStartedScript(import.meta.url)) await main();
