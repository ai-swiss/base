#!/usr/bin/env node
// The build of the program (program §10.1, What is distributed): it writes data/guide.edits from the page files of
// the guide and its release assets, in the line format of Annex C.6 (scripts/guide-change.mjs); it bundles
// dist/base.mjs and the converter dist/base-from-1.mjs, each one file with no dependency, through
// scripts/inline-modules.mjs (one closure per module, so two private names never collide); and it writes
// dist/SHA256SUMS, one line per bundle, sorted by the bytes of the name. Each bundle opens with its licence, the union
// of the licences of what it carries as REUSE.toml gives them (scripts/licences.mjs). data/MANIFEST is the MANIFEST of the suite, byte for byte: scripts/extract-data.mjs
// copies it and no build writes it. The integrity of the build is dist/SHA256SUMS and `npm run build:repro`.
//
//   node scripts/bundle.mjs            writes data/guide.edits, dist/base.mjs, dist/base-from-1.mjs, dist/SHA256SUMS
//   node scripts/bundle.mjs --inputs   writes nothing; prints, as JSON, what each of these files carries, which
//                                      npm run test:docs compares with REUSE.toml

import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_NAMES } from '../src/core/data.mjs';
import { GUIDE_RELEASE_ASSETS, guideLine, readGuidePages, readStrictUtf8 } from './guide-change.mjs';
import { inlineModules } from './inline-modules.mjs';
import { bannerLines, readReuseToml, unionOf } from './licences.mjs';

const args = process.argv.slice(2);
const INPUTS = args.length === 1 && args[0] === '--inputs';
if (args.length > (INPUTS ? 1 : 0)) {
  console.error('usage: node scripts/bundle.mjs [--inputs]');
  process.exit(2);
}

const BUILD_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(BUILD_DIR, 'data');
const DIST_DIR = join(BUILD_DIR, 'dist');
const DATA_MODULE = join(BUILD_DIR, 'src', 'core', 'data.mjs');
const relPath = (/** @type {string} */ abs) => relative(BUILD_DIR, abs).split(sep).join('/');
// What each built file carries, by its path: the input of the licence check of npm run test:docs.
const inputsOf = new Map();

const GUIDE_ASSETS = GUIDE_RELEASE_ASSETS.map(([path, source]) => [path, join(BUILD_DIR, source)]);

// data/guide.edits is written whole, from the page files and the release assets; it is never read here, so nothing a
// hand left in it survives a build. A page or an asset that no line can carry stops the build, naming its file.
function buildGuideEdits() {
  const pages = readGuidePages(BUILD_DIR);
  const lines = pages.map((page) => page.line);
  for (const [path, absPath] of GUIDE_ASSETS) {
    const asset = relPath(absPath);
    if (!existsSync(absPath)) throw new Error(`Missing guide release asset: ${asset}`);
    const content = readStrictUtf8(absPath, asset).replace(/\r\n/g, '\n').replace(/\n$/, '');
    try {
      lines.push(guideLine(path, content));
    } catch (e) {
      throw new Error(`${asset}: ${/** @type {Error} */ (e).message}`, { cause: e });
    }
  }
  const finalText = lines.join('\n') + '\n';
  inputsOf.set('data/guide.edits', [...pages.map((page) => page.file), 'scripts/guide-change.mjs', ...GUIDE_ASSETS.map(([, absPath]) => relPath(absPath))]);
  if (!INPUTS) writeFileSync(join(DATA_DIR, 'guide.edits'), finalText, 'utf8');
  return { lines: lines.length, sha: createHash('sha256').update(finalText, 'utf8').digest('hex') };
}

function bundleEntry(name, entryAbs, embeddedFiles, annotations) {
  // The data files are put in last, once every rewrite is done, so no rewrite ever reads their content.
  const embedData = (body, abs) => {
    if (abs !== DATA_MODULE) return body;
    const dataObj = {};
    for (const name of embeddedFiles) {
      dataObj[name] = readFileSync(join(DATA_DIR, name), 'utf8');
    }
    const sentinel = '/*__BASE_EMBEDDED_DATA__*/ null';
    if (body.split(sentinel).length !== 2) throw new Error(`src/core/data.mjs must hold the sentinel ${sentinel} exactly once`);
    return body.replace(sentinel, () => JSON.stringify(dataObj));
  };
  const { nodeImports, blocks, files } = inlineModules(entryAbs, { root: BUILD_DIR, nodeImports: true, transform: embedData });

  // The bundle carries the modules, the data files, and the text this script and the inliner write around them.
  const inputs = [...files.map(relPath), ...embeddedFiles.map((file) => `data/${file}`), 'scripts/bundle.mjs', 'scripts/inline-modules.mjs'];
  inputsOf.set(`dist/${name}`, inputs);
  const licenseBanner = [
    '#!/usr/bin/env node',
    ...bannerLines(unionOf(annotations, inputs, `dist/${name}`)),
    '// Built single-file standalone BASE 2.0 release bundle (zero external dependencies).',
  ].join('\n');

  return `${licenseBanner}\n\n${nodeImports.join('\n')}\n\n${blocks.join('\n')}`;
}

/**
 * A refusal of the build is one sentence naming the file, with no stack trace.
 * @template T
 * @param {() => T} build
 * @returns {T}
 */
function orStop(build) {
  try {
    return build();
  } catch (e) {
    console.error(`bundle: ${/** @type {Error} */ (e).message}`);
    return process.exit(1);
  }
}

const guide = orStop(buildGuideEdits);
if (!INPUTS) console.log(`Updated data/guide.edits (${guide.lines} lines): sha256:${guide.sha}`);
const annotations = readReuseToml(BUILD_DIR);

// The converter holds only the data files it reads: the tables of the suite that the reader loads (μ reads the state it
// converts), the messages of its refusals in each language it speaks, the kernels and their table, of which it writes
// one at the new root and finds a withdrawn one in the root of a pre-release, and the harness files, whose `CLAUDE.md`
// it writes, with the three registers of the harness settings that tell a settings file from an instruction file. The list is written by hand; test/test-from-1.mjs is its guard, since a file read and not embedded stops
// the converter with "Unknown embedded data file".
const FROM1_DATA_FILES = [
  'casefold.txt',
  'ccc.txt',
  'chars.txt',
  'codes.tsv',
  'compose.txt',
  'conflict-names.tsv',
  'decomp.txt',
  'effects.tsv',
  'guarded-calls.tsv',
  'harness-files.tsv',
  'harness-keys.tsv',
  'harness-profile.tsv',
  'harness-settings.tsv',
  'harnesses.tsv',
  'ignorable.txt',
  'kernel.de.md',
  'kernel.en.md',
  'kernel.fr.md',
  'kernel.it.md',
  'kernel.pages.de.md',
  'kernel.pages.en.md',
  'kernel.pages.fr.md',
  'kernel.pages.it.md',
  'kernel.pages.pre-2.0.en.md',
  'kernel.pre-2.0.en.md',
  'kernel.server.de.md',
  'kernel.server.en.md',
  'kernel.server.fr.md',
  'kernel.server.it.md',
  'kernels.tsv',
  'messages-de.tsv',
  'messages-en.tsv',
  'messages-fr.tsv',
  'messages-it.tsv',
  'messages-studio.en.tsv',
  'names-refused.tsv',
  'page-text.tsv',
  'refusals.tsv',
  'words.tsv',
];

const bundles = orStop(() => [
  ['base-from-1.mjs', bundleEntry('base-from-1.mjs', join(BUILD_DIR, 'src/base-from-1.mjs'), FROM1_DATA_FILES, annotations)],
  ['base.mjs', bundleEntry('base.mjs', join(BUILD_DIR, 'src/cli.mjs'), DATA_NAMES, annotations)],
]);
if (INPUTS) {
  console.log(JSON.stringify(Object.fromEntries(inputsOf)));
  process.exit(0);
}
mkdirSync(DIST_DIR, { recursive: true });
const sums = [];
for (const [name, text] of bundles.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
  const out = join(DIST_DIR, name);
  writeFileSync(out, text, 'utf8');
  chmodSync(out, 0o755);
  const sha = createHash('sha256').update(text, 'utf8').digest('hex');
  sums.push(`${sha}  ${name}\n`);
  console.log(`Built dist/${name} (${Buffer.byteLength(text, 'utf8')} bytes, sha256:${sha})`);
}
writeFileSync(join(DIST_DIR, 'SHA256SUMS'), sums.join(''), 'utf8');
