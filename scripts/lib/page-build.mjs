// The run of a script that writes a generated part of some pages: it writes each page whose text is not the one
// wanted or, with --check, writes nothing and names each, so that a page and its sources never drift apart.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * @typedef {[string, (text: string) => string]} PageBuild a page by its path from the root, and its text as it must be
 *   given its text as it is
 * @typedef {{ pages: PageBuild[], done: string }} Plan the pages, and the sentence printed when none differs
 */

/**
 * Plays a page build with the arguments of its command line and returns its exit code: 0 when every page is (or is
 * now) the generated one, 1 when --check finds a page that differs, 2 when an argument is not read.
 * @param {{ self: string, root: string, argv: string[], differs: string, plan: () => Plan }} build
 *   self, the command that runs the script; differs, what a page that differs lacks, said under --check; plan, called
 *   once the arguments are read
 */
export function runPageBuild({ self, root, argv, differs, plan }) {
  const check = argv.includes('--check');
  const other = argv.filter((a) => a !== '--check');
  if (other.length) {
    console.error(`${self}: the argument ${other[0]} is not read here. Usage: ${self} [--check]`);
    return 2;
  }
  const { pages, done } = plan();
  let differ = 0;
  for (const [path, build] of pages) {
    const text = readFileSync(join(root, path), 'utf8');
    const want = build(text);
    if (want === text) continue;
    differ++;
    if (check) console.log(`${path}: ${differs}: run ${self}`);
    else writeFileSync(join(root, path), want);
  }
  const mode = check ? ' --check' : '';
  const action = check ? 'differ' : 'written';
  const summary = differ === 0 ? done : `${differ} page(s) ${action}`;
  console.log(`${self}${mode}: ${summary}`);
  return check && differ > 0 ? 1 : 0;
}
