#!/usr/bin/env node
// Generates the reference pages of docs/ from their sources, with no dependency:
//
//   docs/mechanisms.html     the offline reference portal, one self-contained page: the design tokens of
//                            ui/tokens/ with the text font, scripts/portal.css, scripts/portal-client.js, the
//                            Markdown reader of Studio, and one data block holding docs/mechanisms.json,
//                            simulations/catalog.json, their French tables, the interface strings of
//                            scripts/portal-strings.json and the documents the portal lets one read
//   docs/simulations.html    a short page that forwards to the simulations view of the portal, so that the
//                            address stays valid
//   docs/mechanisms.md, docs/simulations.md            the Markdown twins of the two catalogs, the second with
//                                                      the library of scenes of simulations/scenes/
//   docs/cli-reference.md, docs/fr/reference-cli.md    the CLI reference, from `base help`
//
// This file reads the inputs, calls the pure functions of scripts/catalogs/ and writes or compares the outputs.
// Before anything is built, the catalogs are checked (scripts/catalogs/validate.mjs): their shape, the links between
// their entries, every French text, and the parity of English and French where a text bounds a guarantee.
//
// Needs dist/base.mjs: run after `npm run build`.
//
//   node scripts/build-catalogs.mjs            writes the files above
//   node scripts/build-catalogs.mjs --check    writes nothing; names each of these files that is not the
//                                              build of its sources, and exits 1 if one is not
//   node scripts/build-catalogs.mjs --inputs   writes nothing; prints, as JSON, the files each HTML page
//                                              carries, whose licences npm run test:docs compares with REUSE.toml

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT_FILE, FONTS_EMBEDDED, tokensCss } from '../ui/tokens/build-tokens.mjs';
import { inlineModules } from './inline-modules.mjs';
import { usePrivateHome } from './lib/private-home.mjs';
import { DOC_TRACKS, documentPairs, embeddedDocs, trackProblems } from './catalogs/docs.mjs';
import { cliReferenceEn, cliReferenceFr, findColumnsProblem, mechanismsMd, simulationsMd } from './catalogs/markdown.mjs';
import { FOOTER_DOCS, commandProblems, forwardPage, portalPage, scriptGuardProblems, stringsProblems } from './catalogs/portal-page.mjs';
import { MECHANISM_SECTIONS, frenchProblems, frenchTextProblems, mechanismsProblems, parityProblems, simulationsProblems, stopOn } from './catalogs/validate.mjs';
import { readLibrary } from '../simulations/scenes/library.mjs';

const args = process.argv.slice(2);
const CHECK = args.length === 1 && args[0] === '--check';
const INPUTS = args.length === 1 && args[0] === '--inputs';
if (args.length > (CHECK || INPUTS ? 1 : 0)) {
  console.error('usage: node scripts/build-catalogs.mjs [--check]\n       node scripts/build-catalogs.mjs --inputs');
  process.exit(2);
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));
const BASE = join(ROOT, 'dist/base.mjs');
// The modules of scripts/catalogs/ that write text into a page.
const PAGE_MODULES = ['scripts/catalogs/portal-page.mjs', 'scripts/catalogs/markdown.mjs'];

// The AI Swiss logos, embedded so that the portal makes no request. Each file is the official logo cropped to its
// drawing and resized once to 80 px high: the page draws it 40 CSS px high, sharp on a 2x screen. The resized files
// are committed, so the bytes of the portal do not depend on the zlib of the Node that builds them.
const LOGO_FILES = { light: 'docs/public/assets/logo-ai-swiss-80.png', dark: 'docs/public/assets/logo-ai-swiss-white-80.png' };
function embeddedLogo(theme) {
  const relPath = LOGO_FILES[theme];
  const png = readFileSync(join(ROOT, relPath));
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (png.length < 24 || !png.subarray(0, 8).equals(signature) || png.toString('ascii', 12, 16) !== 'IHDR') throw new Error(`build-catalogs: ${relPath} is not a PNG file`);
  const height = png.readUInt32BE(20);
  if (height !== 80) throw new Error(`build-catalogs: ${relPath} is ${height} px high; the portal draws it from an image of 80 px`);
  return { theme, dataUri: `data:image/png;base64,${png.toString('base64')}`, cssWidth: Math.round(png.readUInt32BE(16) / 2), cssHeight: height / 2 };
}

function build() {
  if (!existsSync(BASE)) throw new Error('build-catalogs: dist/base.mjs is missing; run npm run build first');
  const outputs = new Map();
  const mech = readJson('docs/mechanisms.json');
  const mechFr = readJson('docs/mechanisms.fr.json');
  const sim = readJson('simulations/catalog.json');
  const simFr = readJson('simulations/catalog.fr.json');
  const strings = readJson('scripts/portal-strings.json');
  const client = read('scripts/portal-client.js');
  const fix = 'Correct the file named on each line, then run npm run build:catalogs';
  stopOn(mechanismsProblems(mech, readJson('docs/mechanisms.schema.json'), (p) => existsSync(join(ROOT, p))), `docs/mechanisms.json is not a catalog the portal can show. ${fix}`);
  stopOn(simulationsProblems(sim, mech), `simulations/catalog.json is not a catalog the portal can show. ${fix}`);
  stopOn(frenchProblems(mech, mechFr, sim, simFr), `French catalog incomplete or invalid. ${fix}`);
  stopOn(parityProblems(mech, mechFr, sim, simFr), `the French catalog drops what the English states where a text bounds a guarantee. Translate each line in full. ${fix}`);

  // The CLI reference, from `base help` and the columns that `find` names. The program runs under a home of this
  // build: `find` on an example folder reads the user record, which is the person's and no input of the build.
  usePrivateHome();
  const helpText = execFileSync(process.execPath, [BASE, 'help'], { encoding: 'utf8' }).trimEnd();
  const found = JSON.parse(execFileSync(process.execPath, [BASE, '-C', join(ROOT, 'examples/dupont-quotes'), 'find', 'quote', '--json'], { encoding: 'utf8' }));
  const rowKeys = Array.isArray(found.result?.rows) && found.result.rows[0] && typeof found.result.rows[0] === 'object' ? Object.keys(found.result.rows[0]) : [];
  const columns = findColumnsProblem(rowKeys);
  if (columns) throw new Error(`build-catalogs: ${columns}`);
  outputs.set('docs/cli-reference.md', cliReferenceEn(helpText));
  outputs.set('docs/fr/reference-cli.md', cliReferenceFr(helpText));
  outputs.set('docs/mechanisms.md', mechanismsMd(mech));
  outputs.set('docs/simulations.md', simulationsMd(sim, readLibrary(ROOT)));

  // The documents the portal embeds. The CLI reference is among them: its text is the one built above, never the
  // copy on disk, which may be stale.
  const doc = (path, lang, track) => [path, lang, track, outputs.has(path) ? outputs.get(path) : read(path)];
  const files = [
    doc('README.md', 'en', 'start'), doc('README.fr.md', 'fr', 'start'),
    doc('START-HERE.md', 'en', 'start'), doc('START-HERE.fr.md', 'fr', 'start'),
    doc('MANIFESTO.md', 'en', 'science'), doc('MANIFESTO.fr.md', 'fr', 'science'),
    ...readdirSync(join(ROOT, 'docs')).filter((f) => f.endsWith('.md') && f !== 'mechanisms.md' && f !== 'simulations.md').sort().map((f) => doc(`docs/${f}`, 'en', 'reference')),
    ...readdirSync(join(ROOT, 'docs/fr')).filter((f) => f.endsWith('.md')).sort().map((f) => doc(`docs/fr/${f}`, 'fr', 'reference')),
  ];
  const docs = embeddedDocs(files);
  stopOn(trackProblems(docs), 'these documents would not be listed among the guides; correct `track:` in their header');
  const { pairs, problems } = documentPairs(docs);
  stopOn(problems, 'the portal cannot pair these documents across languages. Correct the line in the document, then run npm run build:catalogs');
  for (const name of FOOTER_DOCS) {
    if (!pairs[`docs/${name}.md`]) throw new Error(`build-catalogs: the footer of the portal links docs/${name}.md, which is not an embedded document`);
  }

  // Everything the client draws from. `<` is written as an escape so that no text of a document can end the data
  // block or open a comment in it.
  const payload = JSON.stringify({
    strings, sections: MECHANISM_SECTIONS,
    primitives: mech.primitives, doors: mech.doors, roles: mech.roles, natures: mech.natures,
    guaranteeLevels: mech.guarantee_levels, pillars: mech.pillars, mechanisms: mech.mechanisms,
    tiers: sim.tiers, personas: sim.personas, stages: sim.stages, simulations: sim.simulations,
    tracks: DOC_TRACKS, docs, docPairs: pairs,
    fr: {
      sections: mechFr.sections, primitives: mechFr.primitives, doors: mechFr.doors, roles: mechFr.roles,
      natures: mechFr.natures, guaranteeLevels: mechFr.guarantee_levels, pillars: mechFr.pillars,
      mechanisms: mechFr.mechanisms, tiers: simFr.tiers, personas: simFr.personas, stages: simFr.stages,
      simulations: simFr.simulations,
    },
  }).replace(/</g, '\\u003c');

  // The Markdown reader of Studio, inlined by the inliner of every build. The client calls two of its names; both
  // live inside one function, so the page adds no global name.
  const reader = inlineModules(join(ROOT, 'ui/studio/src/markdown.js'), { root: ROOT });
  for (const name of ['markdownBlocks', 'inlineTokens']) {
    if (!reader.entryExports.includes(name)) throw new Error(`build-catalogs: ui/studio/src/markdown.js no longer exports ${name}, which scripts/portal-client.js calls`);
  }
  const readerFiles = reader.files.map((abs) => relative(ROOT, abs).split(sep).join('/'));
  stopOn(scriptGuardProblems([...readerFiles.map((f) => [f, read(f)]), ['scripts/portal-client.js', client]]), 'code put inside the <script> element of the portal');
  const script = `(() => {\n${reader.blocks.join('\n')}const { markdownBlocks, inlineTokens } = ${reader.entryId};\n${client}})();`;

  const { html, usedKeys } = portalPage({
    strings, payload, script,
    css: tokensCss({ fonts: true }) + read('scripts/portal.css'),
    logos: [embeddedLogo('light'), embeddedLogo('dark')],
  });
  stopOn(stringsProblems(strings, client, usedKeys, { guaranteeLevels: mech.guarantee_levels, tracks: DOC_TRACKS }, frenchTextProblems), 'the interface strings of the portal are incomplete or invalid. Correct them, then run npm run build:catalogs');
  stopOn(commandProblems(strings, new Set(sim.personas.map((p) => p.id)), (p) => existsSync(join(ROOT, p))), 'the commands of the simulations view name what does not exist');
  outputs.set('docs/mechanisms.html', html);
  outputs.set('docs/simulations.html', forwardPage(tokensCss({ fonts: false })));

  // What each page carries, by its path: its licence is the union of theirs, and npm run test:docs compares that
  // union with REUSE.toml. tokensCss() reads the two stylesheets of ui/tokens/, and the text font when asked.
  const tokenFiles = (fonts) => ['ui/tokens/tokens.css', 'ui/tokens/base.css', ...(fonts && FONTS_EMBEDDED ? [FONT_FILE] : [])];
  const inputs = {
    'docs/mechanisms.html': [
      'scripts/build-catalogs.mjs', ...PAGE_MODULES, ...tokenFiles(true), 'scripts/portal.css', 'scripts/portal-client.js',
      ...readerFiles, 'scripts/inline-modules.mjs', 'scripts/portal-strings.json',
      'docs/mechanisms.json', 'docs/mechanisms.fr.json', 'simulations/catalog.json', 'simulations/catalog.fr.json',
      LOGO_FILES.light, LOGO_FILES.dark, ...docs.map((d) => d.path),
    ],
    'docs/simulations.html': ['scripts/build-catalogs.mjs', 'scripts/catalogs/portal-page.mjs', ...tokenFiles(false)],
  };
  return { outputs, inputs };
}

let built;
try {
  built = build();
} catch (err) {
  console.error(err && err.message ? err.message : String(err));
  process.exit(1);
}
const { outputs, inputs } = built;

if (INPUTS) {
  console.log(JSON.stringify(inputs));
} else if (CHECK) {
  const stale = [];
  for (const [name, text] of outputs) {
    const abs = join(ROOT, name);
    if (!existsSync(abs)) stale.push(`${name} is missing`);
    else if (!readFileSync(abs).equals(Buffer.from(text, 'utf8'))) stale.push(`${name} is not the build of its sources (edited by hand, or a source changed since)`);
  }
  for (const line of stale) console.error(`DIFFERS ${line}`);
  if (stale.length) {
    console.error(`build-catalogs --check: ${stale.length} of ${outputs.size} files differ. Run npm run build:catalogs (after npm run build if a source of dist/ changed). Nothing was written.`);
    process.exit(1);
  }
  console.log(`build-catalogs --check: the ${outputs.size} generated files are the build of their sources.`);
} else {
  for (const [name, text] of outputs) writeFileSync(join(ROOT, name), text, 'utf8');
  console.log(`Built ${[...outputs.keys()].map((name) => `${name} (${Buffer.byteLength(outputs.get(name), 'utf8')} B)`).join(', ')}`);
}
