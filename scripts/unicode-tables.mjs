#!/usr/bin/env node
// The six Unicode tables of the suite, written from the Unicode Character Database: chars.txt, casefold.txt,
// ignorable.txt, decomp.txt, ccc.txt and compose.txt (format 3.3, Identity). The base UCD gives every code point it
// assigns; each annex UCD, a later version, adds the code points it assigns that no earlier UCD assigned, and changes
// no line. The same input gives the same bytes. The script reads local files only: download the UCD first.
//
//   node scripts/unicode-tables.mjs --ucd <dir> [--annex <dir>]... --out <dir>
//
// Each UCD folder holds UnicodeData.txt, DerivedAge.txt, CaseFolding.txt, DerivedCoreProperties.txt and at least
// one of DerivedNormalizationProps.txt and CompositionExclusions.txt (with both, they must agree).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * @typedef {{ compat: boolean, to: number[] }} Decomposition
 * @typedef {Object} Ucd
 * @property {string} version the version of the UCD, as `16.0.0`
 * @property {Map<number, string>} gc the general category of every assigned code point
 * @property {Map<number, string>} age the Age of every code point DerivedAge lists, as `1.1.0`
 * @property {Map<number, number>} ccc the canonical combining classes other than 0
 * @property {Map<number, Decomposition>} decomp the one-step decomposition mappings
 * @property {Map<number, number[]>} fold the full case folding (status C and F)
 * @property {Set<number>} excluded the full composition exclusions
 * @property {Set<number>} ignorable the Default_Ignorable_Code_Point code points, assigned or not
 * @typedef {{ ucd: Ucd, cls: string, age: string }} Held
 */

const USAGE = 'usage: node scripts/unicode-tables.mjs --ucd <dir> [--annex <dir>]... --out <dir>';
const GC = /^(?:L[ultmo]|M[nce]|N[dlo]|P[cdseifo]|S[mcko]|Z[slp]|C[cfso])$/;
const CP = /^[0-9A-F]{4,6}$/;

/**
 * @param {string} where a file and a line, or a file
 * @param {string} what
 * @returns {never}
 */
function fail(where, what) {
  throw new Error(`${where}: ${what}`);
}

/** @param {number} cp @returns {string} */
const hex = (cp) => cp.toString(16).toUpperCase().padStart(4, '0');

/**
 * @param {string} token
 * @param {string} where
 * @returns {number}
 */
function parseCp(token, where) {
  const cp = CP.test(token) ? parseInt(token, 16) : -1;
  if (cp < 0 || cp > 0x10ffff) fail(where, `"${token}" is no code point`);
  return cp;
}

/**
 * @param {string} token `XXXX` or `XXXX..YYYY`
 * @param {string} where
 * @returns {[number, number]}
 */
function parseRange(token, where) {
  const [a, b, ...rest] = token.split('..');
  const first = parseCp(a, where);
  const last = b === undefined ? first : parseCp(b, where);
  if (rest.length > 0 || last < first) fail(where, `"${token}" is no range of code points`);
  return [first, last];
}

/**
 * @param {string} token code points separated by single spaces
 * @param {string} where
 * @returns {number[]}
 */
const parseCps = (token, where) => token.split(' ').map((t) => parseCp(t, where));

/**
 * The text of a file of a UCD folder, refused with its path when it is missing.
 * @param {string} dir
 * @param {string} name
 * @returns {string}
 */
function readUcdFile(dir, name) {
  const path = join(dir, name);
  if (!existsSync(path)) fail(path, `missing; a UCD folder holds ${name} (download it from https://www.unicode.org/Public/<version>/ucd/)`);
  return readFileSync(path, 'utf8');
}

/**
 * The data lines of a UCD file, each cut at its `;` and trimmed; comments and blank lines are left out.
 * @param {string} text
 * @param {string} path
 * @param {boolean} comments whether `#` starts a comment (not in UnicodeData.txt)
 * @returns {Array<{ fields: string[], where: string }>}
 */
function dataLines(text, path, comments) {
  /** @type {Array<{ fields: string[], where: string }>} */
  const out = [];
  text.split('\n').forEach((line, i) => {
    const body = (comments ? line.replace(/#.*/, '') : line).trim();
    if (body !== '') out.push({ fields: body.split(';').map((f) => f.trim()), where: `${path}:${i + 1}` });
  });
  return out;
}

/**
 * The version a UCD file names on its first line (`# DerivedAge-16.0.0.txt`), checked against `version` if given.
 * @param {string} text
 * @param {string} path
 * @param {string} name the file's name without `.txt`
 * @param {string | null} version
 * @returns {string}
 */
function versionLine(text, path, name, version) {
  const m = new RegExp(`^# ${name}-(\\d+\\.\\d+\\.\\d+)\\.txt`).exec(text);
  if (!m) fail(`${path}:1`, `the first line does not name the version as "# ${name}-<version>.txt"`);
  if (version !== null && m[1] !== version) fail(`${path}:1`, `version ${m[1]} in a UCD folder of version ${version}`);
  return m[1];
}

/**
 * Records one line of UnicodeData.txt for the code points from `start` to `cp` (a range First..Last, or one).
 * @param {Ucd} ucd
 * @param {string[]} fields
 * @param {number} start
 * @param {number} cp
 * @param {string} where
 */
function recordUnicodeData(ucd, fields, start, cp, where) {
  const ccc = Number(fields[3]);
  for (let c = start; c <= cp; c++) {
    ucd.gc.set(c, fields[2]);
    if (ccc !== 0) ucd.ccc.set(c, ccc);
  }
  if (fields[5] === '') return;
  const m = /^(?:<[A-Za-z]+> )?([0-9A-F]{4,6}(?: [0-9A-F]{4,6})*)$/.exec(fields[5]);
  if (!m || start !== cp) fail(where, `"${fields[5]}" is no decomposition mapping`);
  ucd.decomp.set(cp, { compat: fields[5].startsWith('<'), to: parseCps(m[1], where) });
}

/**
 * UnicodeData.txt: general categories (ranges First..Last included), combining classes, decompositions.
 * @param {string} dir
 * @param {Ucd} ucd
 */
function readUnicodeData(dir, ucd) {
  const path = join(dir, 'UnicodeData.txt');
  /** @type {number | null} */
  let first = null;
  for (const { fields, where } of dataLines(readUcdFile(dir, 'UnicodeData.txt'), path, false)) {
    if (fields.length !== 15) fail(where, `${fields.length} fields where a line of UnicodeData.txt has 15`);
    const cp = parseCp(fields[0], where);
    if (!GC.test(fields[2]) || !/^\d{1,3}$/.test(fields[3])) fail(where, 'no general category or combining class');
    if (fields[1].endsWith(', First>')) {
      first = cp;
    } else {
      const start = fields[1].endsWith(', Last>') ? first ?? fail(where, 'a range Last with no First') : cp;
      recordUnicodeData(ucd, fields, start, cp, where);
      first = null;
    }
  }
  if (first !== null) fail(path, 'a range First with no Last');
}

/**
 * DerivedAge.txt; its first line gives the version of the UCD.
 * @param {string} dir
 * @param {Ucd} ucd
 */
function readAges(dir, ucd) {
  const path = join(dir, 'DerivedAge.txt');
  const text = readUcdFile(dir, 'DerivedAge.txt');
  ucd.version = versionLine(text, path, 'DerivedAge', null);
  for (const { fields, where } of dataLines(text, path, true)) {
    if (fields.length !== 2 || !/^\d+\.\d+$/.test(fields[1])) fail(where, 'not "<range> ; <major>.<minor>"');
    const [a, b] = parseRange(fields[0], where);
    for (let c = a; c <= b; c++) ucd.age.set(c, `${fields[1]}.0`);
  }
}

/**
 * CaseFolding.txt: the full case folding, statuses C and F.
 * @param {string} dir
 * @param {Ucd} ucd
 */
function readCaseFolding(dir, ucd) {
  const path = join(dir, 'CaseFolding.txt');
  const text = readUcdFile(dir, 'CaseFolding.txt');
  versionLine(text, path, 'CaseFolding', ucd.version);
  for (const { fields, where } of dataLines(text, path, true)) {
    if (fields.length !== 4 || !/^[CFST]$/.test(fields[1])) fail(where, 'not "<code>; <C|F|S|T>; <mapping>;"');
    const cp = parseCp(fields[0], where);
    const to = parseCps(fields[2], where);
    if (fields[1] === 'C' || fields[1] === 'F') ucd.fold.set(cp, to);
  }
}

/**
 * The code points a derived-property file lists for one property (lines `<range> ; <property>`).
 * @param {string} dir
 * @param {string} name the file's name without `.txt`
 * @param {string} property
 * @param {string} version
 * @returns {Set<number>}
 */
function readProperty(dir, name, property, version) {
  const path = join(dir, `${name}.txt`);
  const text = readUcdFile(dir, `${name}.txt`);
  versionLine(text, path, name, version);
  /** @type {Set<number>} */
  const set = new Set();
  for (const { fields, where } of dataLines(text, path, true)) {
    const [a, b] = parseRange(fields[0], where);
    if (fields.length === 2 && fields[1] === property) for (let c = a; c <= b; c++) set.add(c);
  }
  return set;
}

/**
 * The full composition exclusions: the property of DerivedNormalizationProps.txt, or CompositionExclusions.txt with
 * the singletons and the non-starter decompositions added. With both files, the two sets must be equal.
 * @param {string} dir
 * @param {Ucd} ucd
 */
function readExclusions(dir, ucd) {
  const derived = join(dir, 'DerivedNormalizationProps.txt');
  const listed = join(dir, 'CompositionExclusions.txt');
  if (!existsSync(derived) && !existsSync(listed)) fail(dir, 'holds neither DerivedNormalizationProps.txt nor CompositionExclusions.txt');
  const fromDerived = existsSync(derived) ? readProperty(dir, 'DerivedNormalizationProps', 'Full_Composition_Exclusion', ucd.version) : null;
  /** @type {Set<number> | null} */
  let fromListed = null;
  if (existsSync(listed)) {
    const text = readUcdFile(dir, 'CompositionExclusions.txt');
    versionLine(text, listed, 'CompositionExclusions', ucd.version);
    fromListed = new Set(dataLines(text, listed, true).map(({ fields, where }) => parseCp(fields[0], where)));
    for (const [cp, d] of ucd.decomp) {
      if (!d.compat && (d.to.length === 1 || ucd.ccc.has(d.to[0]) || ucd.ccc.has(cp))) fromListed.add(cp);
    }
  }
  if (fromDerived && fromListed) {
    const odd = [...fromDerived].filter((cp) => !fromListed.has(cp)).concat([...fromListed].filter((cp) => !fromDerived.has(cp)));
    if (odd.length > 0) fail(dir, `DerivedNormalizationProps.txt and CompositionExclusions.txt disagree on ${odd.map(hex).join(' ')}`);
  }
  ucd.excluded = /** @type {Set<number>} */ (fromDerived ?? fromListed);
}

/**
 * Every file of one UCD folder.
 * @param {string} dir
 * @returns {Ucd}
 */
function readUcd(dir) {
  /** @type {Ucd} */
  const ucd = { version: '', gc: new Map(), age: new Map(), ccc: new Map(), decomp: new Map(), fold: new Map(), excluded: new Set(), ignorable: new Set() };
  readAges(dir, ucd);
  readUnicodeData(dir, ucd);
  readCaseFolding(dir, ucd);
  readExclusions(dir, ucd);
  ucd.ignorable = readProperty(dir, 'DerivedCoreProperties', 'Default_Ignorable_Code_Point', ucd.version);
  for (const cp of ucd.gc.keys()) if (!ucd.age.has(cp)) fail(join(dir, 'DerivedAge.txt'), `no Age for the assigned code point ${hex(cp)}`);
  return ucd;
}

/**
 * The class of a general category (format 3.3): L, M, N and S by their first letter (S: the symbols), I for the
 * invisible ones, O for every other. The surrogates (Cs) cannot occur in UTF-8 and have no line.
 * @param {string} gc @returns {string}
 */
function classOfGc(gc) {
  if ('LMNS'.includes(gc[0])) return gc[0];
  return ['Cc', 'Cf', 'Zl', 'Zp'].includes(gc) ? 'I' : 'O';
}

/**
 * What a later UCD says of a code point an earlier UCD assigned must be what the earlier one said, for every table
 * but chars.txt: Unicode's stability policies fix the normalisation and the case folding of an assigned character.
 * @param {Ucd} was
 * @param {Ucd} now
 * @param {number} cp
 */
function checkStable(was, now, cp) {
  const show = (/** @type {unknown} */ v) => JSON.stringify(v ?? null);
  const pairs = [
    ['combining class', was.ccc.get(cp), now.ccc.get(cp)],
    ['decomposition', was.decomp.get(cp), now.decomp.get(cp)],
    ['case folding', was.fold.get(cp), now.fold.get(cp)],
    ['composition exclusion', was.excluded.has(cp), now.excluded.has(cp)],
  ];
  for (const [what, a, b] of pairs) {
    if (show(a) !== show(b)) {
      fail(`UCD ${now.version}`, `the ${what} of ${hex(cp)} differs from UCD ${was.version}; an annex changes no line, so the tables cannot hold both: report it to the editor`);
    }
  }
}

/**
 * The assigned code points of a UCD that the tables hold, with their general category: every one but the surrogates
 * (Cs), which cannot occur in UTF-8 and have no line.
 * @param {Ucd} ucd
 * @returns {Array<[number, string]>}
 */
const heldBy = (ucd) => [...ucd.gc].filter(([, gc]) => gc !== 'Cs');

/**
 * The code points every UCD assigns, each from the first UCD that assigns it, and the reserved default-ignorable
 * code points, each with the version of the first UCD that lists it.
 * @param {Ucd[]} ucds the base, then the annexes in order
 * @returns {{ held: Map<number, Held>, ignorable: Map<number, string>, notes: string[] }}
 */
function gather(ucds) {
  /** @type {Map<number, Held>} */
  const held = new Map();
  /** @type {Map<number, string>} */
  const ignorable = new Map();
  /** @type {string[]} */
  const notes = [];
  for (const ucd of ucds) {
    for (const [cp, gc] of heldBy(ucd)) {
      const was = held.get(cp);
      if (was === undefined) {
        held.set(cp, { ucd, cls: classOfGc(gc), age: /** @type {string} */ (ucd.age.get(cp)) });
        continue;
      }
      checkStable(was.ucd, ucd, cp);
      if (classOfGc(gc) !== was.cls) notes.push(`${hex(cp)} is class ${classOfGc(gc)} in ${ucd.version} and keeps class ${was.cls} of ${was.ucd.version}`);
    }
    for (const cp of ucd.ignorable) if (!ucd.gc.has(cp) && !ignorable.has(cp)) ignorable.set(cp, ucd.version);
  }
  return { held, ignorable, notes };
}

/**
 * Lines `<first>..<last> <value>` for maximal runs of consecutive code points with one value.
 * @param {Array<[number, string]>} entries sorted by code point
 * @returns {string[]}
 */
function runs(entries) {
  /** @type {string[]} */
  const out = [];
  let i = 0;
  while (i < entries.length) {
    let j = i;
    while (j + 1 < entries.length && entries[j + 1][0] === entries[j][0] + 1 && entries[j + 1][1] === entries[i][1]) j++;
    out.push(`${hex(entries[i][0])}..${hex(entries[j][0])} ${entries[i][1]}`);
    i = j + 1;
  }
  return out;
}

/**
 * The rows of the six tables.
 * @param {Map<number, Held>} held
 * @param {Map<number, string>} ignorable
 * @returns {Record<string, string[]>}
 */
function tables(held, ignorable) {
  const cps = [...held.keys()].sort((a, b) => a - b);
  /** @type {Array<[number, string]>} */
  const ccc = [];
  /** @type {Record<string, string[]>} */
  const rows = { casefold: [], decomp: [] };
  /** @type {Array<[number, string]>} */
  const compose = [];
  for (const cp of cps) {
    const { ucd, age } = /** @type {Held} */ (held.get(cp));
    const c = ucd.ccc.get(cp);
    if (c !== undefined) ccc.push([cp, `${c} ${age}`]);
    const fold = ucd.fold.get(cp);
    if (fold) rows.casefold.push(`${hex(cp)} ${fold.map(hex).join(' ')} ${age}`);
    const d = ucd.decomp.get(cp);
    if (!d) continue;
    rows.decomp.push(`${hex(cp)} ${d.compat ? 'compatibility' : 'canonical'} ${d.to.map(hex).join(' ')} ${age}`);
    if (d.compat) continue;
    if (ucd.excluded.has(cp)) compose.push([cp * 0x110001, `${hex(cp)} excluded ${age}`]);
    else if (d.to.length === 2) compose.push([d.to[0] * 0x110001 + d.to[1] + 1, `${d.to.map(hex).join(' ')} ${hex(cp)} ${age}`]);
    else fail(`UCD ${ucd.version}`, `${hex(cp)} has a canonical decomposition of ${d.to.length} code points and is not excluded from composition`);
  }
  const ignorableCps = [...ignorable.keys()].sort((a, b) => a - b);
  return {
    chars: runs(cps.map((cp) => [cp, `${held.get(cp)?.cls} ${held.get(cp)?.age}`])),
    casefold: rows.casefold,
    ignorable: runs(ignorableCps.map((cp) => [cp, /** @type {string} */ (ignorable.get(cp))])),
    decomp: rows.decomp,
    ccc: runs(ccc),
    compose: compose.sort((a, b) => a[0] - b[0]).map(([, line]) => line),
  };
}

/**
 * The first line of each table: what the file is and the form of its lines.
 * @param {string} from the versions the tables were written from
 * @returns {Record<string, string>}
 */
function heads(from) {
  const source = `from the Unicode Character Database ${from}`;
  const age = 'the age is the version that assigned the code point';
  return {
    chars: `# BASE character classes, ${source}. Lines <first>..<last> <class> <age>: L (L*), M (M*), N (N*), I (Cc, Cf, Zl, Zp), S (S*), O (every other assigned character but the surrogates, which have no line); ${age}. A code point with no line is not held (class U).`,
    casefold: `# BASE full case folding with no locale (statuses C and F), ${source}. Lines <cp> <cp>... <age>: a code point, the code points it folds to, its age. A code point with no line folds to itself.`,
    ignorable: `# BASE reserved default-ignorable code points, ${source}. Lines <first>..<last> <age>: unassigned code points that are Default_Ignorable_Code_Point; the age is the version that first lists them.`,
    decomp: `# BASE decomposition mappings, ${source}. Lines <cp> canonical|compatibility <cp>... <age>: the one-step mapping of UnicodeData.txt; ${age}. Hangul syllables are algorithmic and have no line.`,
    ccc: `# BASE canonical combining classes other than 0, ${source}. Lines <first>..<last> <class> <age>; ${age}.`,
    compose: `# BASE canonical composition, ${source}. Lines <a> <b> <c> <age>: a primary composite c and its canonical decomposition a b; lines <c> excluded <age>: a full composition exclusion. Hangul is algorithmic and has no line.`,
  };
}

/**
 * The options of the command line.
 * @param {string[]} argv
 * @returns {{ ucd: string, annexes: string[], out: string }}
 */
function parseArgs(argv) {
  /** @type {{ ucd: string, annexes: string[], out: string }} */
  const options = { ucd: '', annexes: [], out: '' };
  for (let i = 0; i < argv.length; i += 2) {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) fail('unicode-tables', `${argv[i]} needs a folder. ${USAGE}`);
    if (argv[i] === '--ucd' && options.ucd === '') options.ucd = value;
    else if (argv[i] === '--annex') options.annexes.push(value);
    else if (argv[i] === '--out' && options.out === '') options.out = value;
    else fail('unicode-tables', `unexpected argument ${argv[i]}. ${USAGE}`);
  }
  if (options.ucd === '' || options.out === '') fail('unicode-tables', USAGE);
  return options;
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function cmpVersion(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!existsSync(options.out)) fail(options.out, 'no such folder; create it first');
  const ucds = [options.ucd, ...options.annexes].map(readUcd);
  for (let i = 1; i < ucds.length; i++) {
    if (cmpVersion(ucds[i].version, ucds[i - 1].version) <= 0) fail(options.annexes[i - 1], `version ${ucds[i].version} does not follow ${ucds[i - 1].version}; give the annexes in the order of their versions`);
  }
  const { held, ignorable, notes } = gather(ucds);
  const rows = tables(held, ignorable);
  const from = ucds.length === 1 ? ucds[0].version : `${ucds[0].version} with annexes ${ucds.slice(1).map((u) => u.version).join(', ')}`;
  const head = heads(from);
  for (const name of ['chars', 'casefold', 'ignorable', 'decomp', 'ccc', 'compose']) {
    writeFileSync(join(options.out, `${name}.txt`), [head[name], ...rows[name]].join('\n') + '\n');
  }
  for (const note of notes) console.error(`unicode-tables: note: ${note}`);
}

try {
  main();
} catch (error) {
  console.error(`unicode-tables: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
