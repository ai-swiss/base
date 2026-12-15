#!/usr/bin/env node
// The weights the gate holds under the check page-size of rules/ceilings.json, read once: the bytes of the Studio
// page, and the bytes of the fonts each file of the guide embeds, each with its ceiling, the limit its budget gives and
// the exception that raised it with its reason.
//
//   node scripts/page-size.mjs           one line per path
//   node scripts/page-size.mjs --json    the same reading as JSON: [{ path, bytes, ceiling, limit, exception }]
//
// Exit 0 when every weight is within its limit, 1 when one is over it, 2 when the reading could not be made.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStartedScript } from './lib/entry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CEILINGS = 'rules/ceilings.json';
const PAGE_SIZE_CHECK = 'page-size';
// A weight may grow by this share of its ceiling before the gate fails: a page that gains a sentence needs no new
// ceiling, a page that gains a library does.
export const PAGE_SIZE_BUDGET = 0.02;
const STUDIO_PAGE = 'data/studio.html';
// The guide as it ships: its pages, and their build that `base data guide` installs.
const GUIDE_DIR = 'assets/guide';
const GUIDE_BUILD = 'data/guide.edits';
// A font embedded in a file as a URL of its own; the bytes of its payload are the weight it adds.
const FONT_URL = /data:font\/[\w.+-]+;base64,([A-Za-z0-9+/=]+)/g;

/** @param {string} dir @returns {string[]} */
const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]));

/**
 * The weights of the check page-size, by path: the Studio page whole, and `<file>#fonts` for each file of the guide
 * that embeds a font. A file of the guide without a font is left out.
 * @param {string} root @returns {Map<string, number>}
 */
export function pageWeights(root) {
  const out = new Map([[STUDIO_PAGE, statSync(join(root, STUDIO_PAGE)).size]]);
  const guide = [...filesUnder(join(root, GUIDE_DIR)), join(root, GUIDE_BUILD)].map((f) => relative(root, f).split('\\').join('/')).sort();
  for (const file of guide) {
    const bytes = [...readFileSync(join(root, file), 'utf8').matchAll(FONT_URL)].reduce((n, m) => n + m[1].length, 0);
    if (bytes > 0) out.set(`${file}#fonts`, bytes);
  }
  return out;
}

/** The highest count the gate takes for a ceiling: the ceiling and its budget. @param {number} ceiling */
const pageLimit = (ceiling) => Math.floor(ceiling * (1 + PAGE_SIZE_BUDGET));

/**
 * Each weight with its ceiling (0 where the file does not list it), its limit and its exception.
 * @param {string} root
 */
function pageSizeReading(root) {
  const file = join(root, CEILINGS);
  if (!existsSync(file)) throw new Error(`${CEILINGS} does not exist: the weights have no ceiling to be read against`);
  const ceilings = JSON.parse(readFileSync(file, 'utf8'));
  const map = ceilings.checks?.[PAGE_SIZE_CHECK] ?? {};
  const weights = pageWeights(root);
  return [...new Set([...weights.keys(), ...Object.keys(map)])].map((path) => {
    const ceiling = map[path] ?? 0;
    const ex = (ceilings.exceptions ?? []).find((/** @type {any} */ e) => e.check === PAGE_SIZE_CHECK && e.path === path);
    return { path, bytes: weights.get(path) ?? 0, ceiling, limit: pageLimit(ceiling), exception: ex ? { ceiling: ex.ceiling, reason: ex.reason } : null };
  });
}

function main() {
  const json = process.argv.includes('--json');
  const unknown = process.argv.slice(2).filter((a) => a !== '--json');
  if (unknown.length > 0) {
    console.error(`page-size: unknown argument ${unknown.join(' ')}. Usage: node scripts/page-size.mjs [--json]`);
    return 2;
  }
  const reading = pageSizeReading(ROOT);
  if (json) console.log(JSON.stringify(reading, null, 2));
  else {
    for (const r of reading) {
      const over = r.bytes > r.limit ? '  OVER' : '';
      console.log(`${r.path}: ${r.bytes} bytes; ceiling ${r.ceiling}, limit ${r.limit} with the budget of ${PAGE_SIZE_BUDGET * 100} % (${CEILINGS})${over}`);
      if (r.exception) console.log(`  exception at ${r.exception.ceiling}: ${r.exception.reason}`);
    }
  }
  return reading.some((r) => r.bytes > r.limit) ? 1 : 0;
}

if (isStartedScript(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (err) {
    console.error(`page-size: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 2;
  }
}
