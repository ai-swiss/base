// The examples of Part 1 of specs/program.md (the interface), each played on its folder by the built program and held
// to the bytes the text prints. An example is a line, then a blank line, then one fenced block:
//
//   *Example I-<n>.* In the hut, `base <arguments>` exits <code>:
//
// "the hut" is the vector `text:3` of the suite written out as files, with no agreed state [format 3.7, A second
// worked example]; "the agreed hut" is the same folder after its first agreement, `base change` then `base keep` with
// the witness of that print. The block is what the call prints on its standard output, byte for byte; the call runs
// with a private HOME and configuration directory, so the user record it writes is the run's own.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const EXAMPLE_RE = /^\*Example (I-\d+)\.\* In (the hut|the agreed hut), `base ([^`]+)` exits (\d):\n\n(`{3,})[a-z]*\n([\s\S]*?)\n?\5\n/gm;

/**
 * @typedef {{ id: string, folder: 'the hut' | 'the agreed hut', args: string[], exit: number, expected: string, line: number }} Example
 */

/**
 * The words of a call as a POSIX shell splits them, for the forms the examples use: words parted by spaces, and a
 * word inside single or double quotes kept whole.
 * @param {string} call
 * @returns {string[]}
 */
export function wordsOfCall(call) {
  const words = [];
  for (const m of call.matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g)) words.push(m[1] ?? m[2] ?? m[3]);
  return words;
}

/**
 * Every example of a text, in its order, with the line of its first line.
 * @param {string} text
 * @returns {Example[]}
 */
export function examplesOf(text) {
  return [...text.matchAll(EXAMPLE_RE)].map((m) => ({
    id: m[1],
    folder: /** @type {Example['folder']} */ (m[2]),
    args: wordsOfCall(m[3]),
    exit: Number(m[4]),
    expected: m[6] === '' ? '' : m[6] + '\n',
    line: text.slice(0, m.index).split('\n').length,
  }));
}

/**
 * The lines of the text that open an example in a form the pattern does not read, so that no example is skipped in
 * silence.
 * @param {string} text
 * @returns {number[]}
 */
export function unreadExampleLines(text) {
  const read = new Set(examplesOf(text).map((e) => e.line));
  return text.split('\n').flatMap((l, i) => (/^\*Example I-/.test(l) && !read.has(i + 1) ? [i + 1] : []));
}

/**
 * Writes the hut (the vector `text:3` of suite/vectors.jsonl.gz) into `dir`.
 * @param {string} repo @param {string} dir
 */
export function writeHut(repo, dir) {
  const vector = gunzipSync(readFileSync(join(repo, 'suite/vectors.jsonl.gz'))).toString('utf8').split('\n')
    .filter((l) => l.includes('"text:3"')).map((l) => JSON.parse(l)).find((v) => v.id === 'text:3');
  if (!vector) throw new Error('suite/vectors.jsonl.gz holds no vector text:3, the hut of the examples');
  for (const [p, b64] of Object.entries(vector.files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), Buffer.from(/** @type {string} */ (b64), 'base64'));
  }
}

/**
 * The options the register `suite-interface/options.tsv` names for an operation, as members of `arguments` (I.4.1:
 * the name with `_` for `-` and without `--`).
 * @param {string} repo @param {string} operation
 * @returns {Set<string>}
 */
function registeredOptions(repo, operation) {
  const [head, ...rows] = readFileSync(join(repo, 'suite-interface/options.tsv'), 'utf8').split('\n').filter((l) => l !== '');
  const col = head.split('\t');
  const [op, option] = [col.indexOf('operation'), col.indexOf('option')];
  if (op < 0 || option < 0) throw new Error('suite-interface/options.tsv has no column operation or option; run node scripts/extract-data.mjs --check');
  return new Set(rows.map((r) => r.split('\t')).filter((c) => c[op] === operation).map((c) => c[option].replace(/^--/, '').replace(/-/g, '_')));
}

/**
 * The live print of a JSON example with the product's options left out of `arguments` where the text shows none.
 * I.4.1 puts the options of the product after the standard ones, so a member is left out only when the text does not
 * show it, it follows every member the text shows, the register names it for the operation, and its value is null
 * (the option was not given). Every other difference stays, and a print that is no JSON object is returned as it is.
 * @param {string} expected @param {string} live @param {string} repo
 * @returns {string}
 */
function withoutUnshownOptions(expected, live, repo) {
  let shown;
  let got;
  try { [shown, got] = [JSON.parse(expected), JSON.parse(live)]; } catch { return live; }
  const [a, b] = [shown?.arguments, got?.arguments];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || typeof got.operation !== 'string') return live;
  const shownKeys = Object.keys(a);
  const liveKeys = Object.keys(b);
  if (shownKeys.some((k, i) => liveKeys[i] !== k)) return live;
  const extra = liveKeys.slice(shownKeys.length);
  const options = registeredOptions(repo, got.operation);
  if (extra.length === 0 || extra.some((k) => b[k] !== null || !options.has(k))) return live;
  for (const k of extra) delete b[k];
  return `${JSON.stringify(got)}\n`;
}

/**
 * Plays one example in a fresh folder and returns null when the call exits with the code shown and prints the block
 * shown, or the sentence that says where it differs.
 * @param {Example} ex @param {{ repo: string, bin: string }} where
 * @returns {string | null}
 */
export function playExample(ex, { repo, bin }) {
  const work = mkdtempSync(join(tmpdir(), 'base-example-'));
  const home = join(work, 'home');
  mkdirSync(join(home, '.config', 'base'), { recursive: true });
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), APPDATA: join(home, '.config') };
  const run = (/** @type {string[]} */ args) => spawnSync(process.execPath, [bin, '-C', join(work, 'hut'), ...args], { encoding: 'utf8', env, timeout: 60000 });
  try {
    writeHut(repo, join(work, 'hut'));
    if (ex.folder === 'the agreed hut') {
      const shown = run(['--json', 'change']);
      const w = JSON.parse(shown.stdout).result?.witness;
      if (typeof w !== 'string' || run(['keep', w]).status !== 0) return `Example ${ex.id} (line ${ex.line}): the hut could not be given its first agreement: ${shown.stdout.slice(0, 200)}`;
    }
    const r = run(ex.args);
    if (r.status !== ex.exit) return `Example ${ex.id} (line ${ex.line}): \`base ${ex.args.join(' ')}\` exits ${r.status}, the text says ${ex.exit}: ${r.stderr.slice(0, 200)}`;
    const live = withoutUnshownOptions(ex.expected, r.stdout, repo);
    if (live === ex.expected) return null;
    const a = ex.expected.split('\n');
    const b = live.split('\n');
    let k = 0;
    while (k < a.length && k < b.length && a[k] === b[k]) k++;
    return `Example ${ex.id} differs at line ${ex.line + 3 + k} of specs/program.md:\n  text: ${(a[k] ?? '(no line)').slice(0, 200)}\n  live: ${(b[k] ?? '(no line)').slice(0, 200)}`;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
