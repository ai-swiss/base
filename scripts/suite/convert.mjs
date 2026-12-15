#!/usr/bin/env node
// The converter μ (CONCEPTION 3.3, MIGRATION 6 step 1) on the folders the release ships in 2.0 forms: the examples of
// examples/ and the guide folder assets/guide/pages/. Each is converted already, so each is checked to be a fixed
// point of μ: μ changes no byte, leaves no form it rewrites and no N419. μ takes its `Follows:` lines from the notices
// N419 of the new reader (the route of a state whose CP5 facts are not at hand; the generator of the suite holds the
// two routes equal on every valid vector). The script writes nothing.
//
//   node scripts/suite/convert.mjs [--check]   convert each folder in memory and fail where one is no fixed point

// μ touches no `Record:` line: the print says how many records now predate their way of working.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSuite, read } from '../../src/core/m/index.mjs';
import { formsLeft, mu } from '../../src/from-1/mu.mjs';
import { parseFacts } from './regenerate.mjs';
import { isStartedScript } from '../lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * The files of a folder on disk, by path from the folder; dot entries are left out, as stage 0 of the dot step does.
 * @param {string} dir @param {string} [prefix]
 * @returns {Map<string, Buffer>}
 */
function filesOf(dir, prefix = '') {
  const out = new Map();
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(dir, name);
    const rel = prefix === '' ? name : `${prefix}/${name}`;
    if (statSync(path).isDirectory()) for (const [k, b] of filesOf(path, rel)) out.set(k, b);
    else out.set(rel, readFileSync(path));
  }
  return out;
}

/**
 * μ on one folder, with what its print says.
 * @param {string} name @param {Map<string, Buffer>} files @param {import('../../src/core/m/index.mjs').Suite} suite
 */
function convertFolder(name, files, suite) {
  const readNew = (/** @type {Map<string, Buffer>} */ f) => parseFacts(read({ files: f, other: [], dots: [] }, suite).facts);
  const r = mu(files, [], { suite, read: readNew, route: 'n419' });
  const facts = readNew(r.files);
  const left = [...formsLeft(r.files, suite), ...facts.filter((f) => f[0] === 'finding' && f[1] === 'N419').map((f) => `N419 at ${f[2]}`)];
  const records = facts.filter((f) => f[0] === 'finding' && f[1] === 'N401').length;
  const state = facts.find((f) => f[0] === 'state') ?? ['state'];
  // A shipped folder is valid: a state that is not would install a part with gaps.
  if (state[1] !== 'valid') left.push(`the state is ${state.slice(1).join(' ')}, not valid`);
  const print = `${name}: ${r.counts.moved} items moved, ${r.counts.marked} skill files marked, ${r.counts.follows} Follows: lines (${r.route}); ${records} records now predate it; state ${state.slice(1).join(' ')}`;
  return { files: r.files, print, left };
}

/** The folders to convert, each in memory: none may change. */
function sources() {
  const examples = readdirSync(join(ROOT, 'examples')).filter((n) => statSync(join(ROOT, 'examples', n)).isDirectory()).sort();
  const packs = examples.includes('packs') ? readdirSync(join(ROOT, 'examples', 'packs')).sort().map((n) => `packs/${n}`) : [];
  /** @type {Array<{ name: string, to: string, files: Map<string, Buffer> }>} */
  const out = [
    ...[...examples.filter((n) => n !== 'packs'), ...packs].map((n) => ({ name: `examples/${n}`, to: join(ROOT, 'examples', n), files: filesOf(join(ROOT, 'examples', n)) })),
    { name: 'assets/guide/pages', to: join(ROOT, 'assets', 'guide', 'pages'), files: filesOf(join(ROOT, 'assets', 'guide', 'pages')) },
  ];
  return out;
}

/**
 * The converted files of one folder against what stands there.
 * @param {{ name: string, to: string }} s @param {Map<string, Buffer>} files
 * @returns {string[]} the files that differ
 */
function differences(s, files) {
  const wrong = [];
  for (const [path, bytes] of files) {
    const to = join(s.to, path);
    if (!existsSync(to) || !readFileSync(to).equals(bytes)) wrong.push(`${to} differs from the conversion of ${s.name}`);
  }
  return wrong;
}

function main() {
  const suite = loadSuite(join(ROOT, 'suite'));
  const wrong = [];
  for (const s of sources()) {
    const c = convertFolder(s.name, s.files, suite);
    console.log(c.print);
    wrong.push(...c.left.map((l) => `${s.name}: mu is no fixed point: ${l}`));
    wrong.push(...differences(s, c.files));
  }
  if (wrong.length > 0) {
    for (const w of wrong.slice(0, 20)) console.error(`FAIL ${w}`);
    console.error(`scripts/suite/convert.mjs: ${wrong.length} failures; a folder that changes is no fixed point of mu: write it in 2.0 forms by hand`);
    process.exit(1);
  }
}

const isMain = isStartedScript(import.meta.url);
if (isMain) main();
