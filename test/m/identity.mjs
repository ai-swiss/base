// The cases of identity (format 3.3): the six Unicode tables, the normaliser over them, fold, key and slug, the
// classes and ages, and the script that writes the tables from the Unicode Character Database. PR10 (first half):
// the normaliser equals the runtime's on every string of the suite, for two versions of the tables.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createIdentity, loadUnicodeTables, parseUnicodeTables } from '../../src/core/m/identity.mjs';
import { decodeUtf8 } from '../../src/core/text.mjs';

/** @typedef {import('../../src/core/m/identity.mjs').UnicodeTables} UnicodeTables */
/** @typedef {import('../../src/core/m/identity.mjs').Identity} Identity */

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const TABLES = join(REPO, 'suite');
const SCRIPT = join(REPO, 'scripts/unicode-tables.mjs');

/** @type {UnicodeTables | null} */
let loaded = null;
/** @returns {UnicodeTables} */
const tables = () => (loaded ??= loadUnicodeTables(TABLES));

/** @param {string} s @returns {string} */
const cps = (s) => Array.from(s, (ch) => `U+${ch.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0')}`).join(' ');

// The table of F:470 to F:478: text, key, slug.
const DRAFT_1_ROWS = [
  ['When a "group" books (10+)!', 'whenagroupbooks10', 'when-a-group-books-10'],
  ['Über 16 Jahre: Straße', 'über16jahrestrasse', 'über-16-jahre-strasse'],
  ['When ½ price', 'when12price', 'when-1-2-price'],
  ['When x²', 'whenx2', 'when-x2'],
  ['東京 の rule', '東京のrule', '東京-の-rule'],
  ['Ways  of_working', 'waysofworking', 'ways-of-working'],
  ['ﬁle №5', 'fileno5', 'file-no5'],
  ['???', '', ''],
];

/**
 * Every string of the suite: the names and the texts of the files of every vector, and every line of names.tsv.
 * @returns {Set<string>}
 */
function suiteStrings() {
  const path = join(REPO, 'suite/vectors.jsonl.gz');
  /** @type {Set<string>} */
  const strings = new Set();
  gunzipSync(readFileSync(path)).toString('utf8').split('\n').forEach((line, i) => {
    if (line === '') return;
    const vector = JSON.parse(line);
    const files = vector.files;
    if (typeof files !== 'object' || files === null || !Array.isArray(vector.dots) || !Array.isArray(vector.other)) {
      throw new Error(`${path}, line ${i + 1}: a vector has an object "files" and arrays "dots" and "other"; regenerate the suite`);
    }
    for (const [name, bytes] of Object.entries(files)) {
      strings.add(name);
      const text = decodeUtf8(Buffer.from(String(bytes), 'base64'));
      if (text !== null) strings.add(text);
    }
    for (const name of [...vector.dots, ...vector.other]) strings.add(String(name));
  });
  for (const line of readFileSync(join(REPO, 'suite/names.tsv'), 'utf8').split('\n')) strings.add(line);
  return strings;
}

/**
 * Compares the normaliser of the tables cut at `version` with the runtime's on the strings whose every code point
 * the tables and the runtime both assign at or below that version; returns the number of strings compared.
 * @param {Identity} all the identity of every line, for the ages
 * @param {Identity} cut
 * @param {string[]} strings
 * @returns {number}
 */
function compareWithRuntime(all, cut, strings) {
  const runtime = /** @type {string} */ (process.versions.unicode);
  let count = 0;
  for (const s of strings) {
    let inside = true;
    for (const ch of s) {
      const age = all.ageOf(/** @type {number} */ (ch.codePointAt(0)));
      if (age === null || all.cmpVersion(age, cut.version) > 0 || all.cmpVersion(age, runtime) > 0) {
        inside = false;
        break;
      }
    }
    if (!inside) continue;
    count++;
    for (const form of /** @type {const} */ (['NFC', 'NFKC', 'NFD', 'NFKD'])) {
      const ours = cut[/** @type {'nfc' | 'nfkc' | 'nfd' | 'nfkd'} */ (form.toLowerCase())](s);
      if (ours !== s.normalize(form)) assert.fail(`${form} under ${cut.version} differs from the runtime on ${cps(s.slice(0, 40))}`);
    }
    if (cut.isNfc(s) !== (s.normalize('NFC') === s)) assert.fail(`the form C test under ${cut.version} differs from the runtime on ${cps(s.slice(0, 40))}`);
  }
  return count;
}

/** @param {string} dir @param {Record<string, string>} files */
function writeFiles(dir, files) {
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
}

/**
 * A tiny UCD of a version: a few lines per file, and the lines an annex adds.
 * @param {string} version
 * @param {boolean} annex
 * @returns {Record<string, string>}
 */
function tinyUcd(version, annex) {
  const ud = (/** @type {string} */ cp, /** @type {string} */ gc, /** @type {string} */ ccc, /** @type {string} */ d) => `${cp};NAME;${gc};${ccc};L;${d};;;;N;;;;;`;
  const head = (/** @type {string} */ name) => `# ${name}-${version}.txt\n`;
  /** @type {Record<string, string>} */
  const exclusions = annex
    ? { 'CompositionExclusions.txt': head('CompositionExclusions') }
    : { 'DerivedNormalizationProps.txt': `${head('DerivedNormalizationProps')}0340 ; Full_Composition_Exclusion\n0340 ; NFC_QC; N\n` };
  return {
    'UnicodeData.txt': [ud('0020', 'Zs', '0', ''), ud('0041', 'Lu', '0', ''), ud('0061', 'Ll', '0', ''), ...(annex ? [ud('0062', 'Ll', '0', '')] : []),
      ud('00A0', 'Zs', '0', '<noBreak> 0020'), ud('00C0', 'Lu', '0', '0041 0300'), ud('0300', 'Mn', '230', ''), ud('0340', 'Mn', '230', '0300'),
      ud('200B', 'Cf', '0', ''), 'AC00;<Hangul Syllable, First>;Lo;0;L;;;;;N;;;;;', 'D7A3;<Hangul Syllable, Last>;Lo;0;L;;;;;N;;;;;'].join('\n') + '\n',
    'DerivedAge.txt': `${head('DerivedAge')}0020 ; 1.1\n0041 ; 1.1 # A\n0061 ; 1.1\n${annex ? '0062 ; 17.0\n' : ''}00A0 ; 1.1\n00C0 ; 1.1\n0300 ; 1.1\n0340 ; 1.1\n200B ; 1.1\nAC00..D7A3 ; 2.0\n`,
    'CaseFolding.txt': `${head('CaseFolding')}0041; C; 0061; # A\n00C0; C; 00E0; # A WITH GRAVE\n0041; T; 0131; # a Turkic line, left out\n`,
    'DerivedCoreProperties.txt': `${head('DerivedCoreProperties')}200B ; Default_Ignorable_Code_Point\n2065 ; Default_Ignorable_Code_Point\n${annex ? '2066 ; Default_Ignorable_Code_Point\n' : ''}0041 ; InCB; Linker\n`,
    ...exclusions,
  };
}

/** @param {string[]} args @returns {{ status: number | null, stderr: string }} */
const runScript = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 60000 });

/**
 * Runs `fn` with a new temporary folder, removed afterwards.
 * @param {(dir: string) => void} fn
 */
function inTemporaryFolder(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'base-unicode-tables-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** @type {Array<[string, () => (void | Promise<void>)]>} */
export const cases = [
  ['fold, key and slug on the table of draft 1 and on the joiner example, under 16.0.0 and under every line', () => {
    for (const id of [createIdentity(tables(), '16.0.0'), createIdentity(tables(), null)]) {
      for (const [text, key, slug] of DRAFT_1_ROWS) {
        assert.equal(id.key(text), key, `key of ${text} under ${id.version}`);
        assert.equal(id.slug(text), slug, `slug of ${text} under ${id.version}`);
      }
      assert.equal(id.slug('é\u200dé'), 'é-é');
      assert.equal(id.key('é\u200dé'), 'éé');
      assert.equal(id.fold('Straße ǅ ﬁ'), 'strasse dž fi');
      assert.equal(id.fold('ABC-x'), 'abc-x');
    }
  }],
  ['classOf and ageOf: the classes, a 17.0.0 character is class U under 16.0.0 and has its class under every line', () => {
    const v16 = createIdentity(tables(), '16.0.0');
    const all = createIdentity(tables(), null);
    const expected = [[0x41, 'L'], [0x301, 'M'], [0x35, 'N'], [0x200b, 'I'], [0x2b, 'S'], [0xd800, 'U'], [0xe000, 'O'], [0x21, 'O'], [0x378, 'U'], [0xfffe, 'U']];
    for (const [cp, cls] of expected) assert.equal(v16.classOf(/** @type {number} */ (cp)), cls, `class of ${cp}`);
    const newer = tables().chars.find((r) => r.age === '17.0.0' && r.cls === 'L');
    assert.ok(newer, 'chars.txt holds a letter of age 17.0.0');
    assert.equal(v16.classOf(newer.first), 'U');
    assert.equal(v16.ageOf(newer.first), null);
    assert.equal(all.classOf(newer.first), 'L');
    assert.equal(all.ageOf(newer.first), '17.0.0');
    assert.equal(all.ageOf(0x41), '1.1.0');
    assert.equal(all.ageOf(0x20ac), '2.1.0');
    assert.equal(all.classOf(-1), 'U');
    assert.equal(all.classOf(0x110000), 'U');
    assert.equal(v16.version, '16.0.0');
    assert.equal(all.version, '17.0.0');
  }],
  ['ignorable: the reserved default-ignorable code points, not the assigned ones', () => {
    const id = createIdentity(tables(), '16.0.0');
    for (const cp of [0x2065, 0xfff0, 0xe0000, 0xe0fff]) assert.equal(id.ignorable(cp), true, `U+${cp.toString(16)}`);
    for (const cp of [0x200b, 0xe0001, 0x378, 0x41, 0xfffe]) assert.equal(id.ignorable(cp), false, `U+${cp.toString(16)}`);
    assert.equal(id.classOf(0x2065), 'U');
  }],
  ['cmpVersion orders dotted versions by number', () => {
    const { cmpVersion } = createIdentity(tables(), null);
    assert.ok(cmpVersion('9.0.0', '16.0.0') < 0);
    assert.ok(cmpVersion('16.0.0', '15.1.0') > 0);
    assert.equal(cmpVersion('17.0', '17.0.0'), 0);
    assert.throws(() => cmpVersion('17.x', '1.0'), /"17\.x" is no version/);
    assert.throws(() => createIdentity(tables(), 'latest'), /"latest" is no version/);
    assert.throws(() => createIdentity(tables(), '0.1.0'), /0 ages at or below 0\.1\.0/);
  }],
  ['the normaliser: Hangul, blocking, singletons, exclusions, canonical order, ASCII', () => {
    const id = createIdentity(tables(), null);
    assert.equal(id.nfd('각'), '\u1100\u1161\u11a8');
    assert.equal(id.nfc('\u1100\u1161\u11a8'), '각');
    assert.equal(id.nfc('a\u0323\u0302'), '\u1ead');
    assert.equal(id.nfc('a\u0342\u0300'), 'a\u0342\u0300');
    assert.equal(id.nfc('e\u0301'), 'é');
    assert.equal(id.nfc('e\u0302\u0301'), 'ế');
    assert.equal(id.nfc('a\u0301\u0315\u0300'), 'á\u0300\u0315');
    assert.equal(id.nfd('a\u0301\u0323'), 'a\u0323\u0301');
    assert.equal(id.nfc('\u212b'), 'Å');
    assert.equal(id.nfc('\u0958'), 'क\u093c');
    assert.equal(id.nfkc('ﬁ½'), 'fi1⁄2');
    assert.equal(id.isNfc('e\u0301'), false);
    assert.equal(id.isNfc('é\u0301'), true);
    assert.equal(id.isNfc('\u0958'), false);
    assert.equal(id.isNfc('a\u0301\u0323'), false);
    assert.equal(id.nfc('\u{16d63}\u{16d68}'), '\u{16d6a}');
    assert.equal(id.nfc('\u{1138b}\u{113c7}'), '\u{1138e}\u{113b8}');
    assert.equal(id.isNfc('\u{16d63}\u{16d68}'), false);
    assert.equal(id.nfc('plain ascii'), 'plain ascii');
    assert.equal(id.isNfc('\ud800x'), true);
    const long = 'e' + '\u0301\u0316'.repeat(3000);
    assert.equal(id.nfc(long), long.normalize('NFC'));
  }],
  ['parseUnicodeTables refuses a malformed table with its name and line', () => {
    const good = /** @type {Record<string, string>} */ ({ chars: '# c\n0041..0041 L 1.1.0\n', casefold: '# f\n', ignorable: '# i\n', decomp: '# d\n', ccc: '# c\n', compose: '# c\n' });
    const texts = (/** @type {Record<string, string>} */ change) => /** @type {import('../../src/core/m/identity.mjs').UnicodeTableTexts} */ ({ ...good, ...change });
    assert.equal(parseUnicodeTables(texts({})).chars.length, 1);
    assert.throws(() => parseUnicodeTables(texts({ chars: '# c\n0041..0041 W 1.1.0\n' })), /chars\.txt, line 2: "W" is no class/);
    assert.throws(() => parseUnicodeTables(texts({ chars: '# c\n0041..0042 L 1.1.0\n0042..0043 L 1.1.0\n' })), /chars\.txt, line 3: the line does not follow/);
    assert.throws(() => parseUnicodeTables(texts({ ccc: '# c\n0300..0300 0 1.1.0\n' })), /ccc\.txt, line 2: "0" is no combining class/);
    assert.throws(() => parseUnicodeTables(texts({ casefold: '# f\n0041  0061 1.1.0\n' })), /casefold\.txt, line 2: "" is no code point/);
    assert.throws(() => parseUnicodeTables(texts({ decomp: '# d\n00C0 canon 0041 0300 1.1.0\n' })), /decomp\.txt, line 2: not "<cp> canonical/);
    assert.throws(() => parseUnicodeTables(texts({ compose: '# c\n0041 0300 1.1.0\n' })), /compose\.txt, line 2: 3 fields/);
    assert.throws(() => parseUnicodeTables(texts({ ignorable: '# i\n2065..2065 16\n' })), /ignorable\.txt, line 2: "16" is no age/);
    assert.throws(() => parseUnicodeTables(texts({ chars: '0041..0041 L 1.1.0\n' })), /chars\.txt: a table of the suite starts with a # line/);
    const noCcc = Object.fromEntries(Object.entries(good).filter(([name]) => name !== 'ccc'));
    assert.throws(() => parseUnicodeTables(/** @type {any} */ (noCcc)), /the Unicode table ccc\.txt is missing/);
    assert.throws(() => loadUnicodeTables(join(REPO, 'test/m')), /chars\.txt: the Unicode table is missing/);
  }],
  ['PR10: the normaliser equals the runtime on every string of the suite, under 16.0.0 and 17.0.0', () => {
    const runtime = String(process.versions.unicode);
    const all = createIdentity(tables(), null);
    if (all.cmpVersion(runtime, '16.0.0') < 0) {
      assert.fail(`PR10 needs a runtime whose Unicode is 16.0.0 or later (Node.js 24 has 17.0); this one has ${runtime}`);
    }
    const set = suiteStrings();
    for (let cp = 0; cp < 0x110000; cp++) if (all.ageOf(cp) !== null) set.add(String.fromCodePoint(cp));
    const strings = [...set];
    for (const version of ['16.0.0', '17.0.0']) {
      const count = compareWithRuntime(all, createIdentity(tables(), version), strings);
      console.log(`      PR10 under ${version}: ${count} strings compared with the runtime (Unicode ${runtime}), of ${strings.length}`);
      assert.ok(count > 300000, `PR10 under ${version} compared only ${count} strings`);
    }
  }],
  ['the script writes the six tables of a tiny UCD with an annex', () => inTemporaryFolder((dir) => {
    writeFiles(join(dir, 'u16'), tinyUcd('16.0.0', false));
    writeFiles(join(dir, 'u17'), tinyUcd('17.0.0', true));
    mkdirSync(join(dir, 'out'));
    const run = runScript(['--ucd', join(dir, 'u16'), '--annex', join(dir, 'u17'), '--out', join(dir, 'out')]);
    assert.equal(run.status, 0, run.stderr);
    const rows = (/** @type {string} */ name) => readFileSync(join(dir, 'out', `${name}.txt`), 'utf8').split('\n').slice(1, -1);
    assert.deepEqual(rows('chars'), ['0020..0020 O 1.1.0', '0041..0041 L 1.1.0', '0061..0061 L 1.1.0', '0062..0062 L 17.0.0', '00A0..00A0 O 1.1.0',
      '00C0..00C0 L 1.1.0', '0300..0300 M 1.1.0', '0340..0340 M 1.1.0', '200B..200B I 1.1.0', 'AC00..D7A3 L 2.0.0']);
    assert.deepEqual(rows('casefold'), ['0041 0061 1.1.0', '00C0 00E0 1.1.0']);
    assert.deepEqual(rows('ignorable'), ['2065..2065 16.0.0', '2066..2066 17.0.0']);
    assert.deepEqual(rows('decomp'), ['00A0 compatibility 0020 1.1.0', '00C0 canonical 0041 0300 1.1.0', '0340 canonical 0300 1.1.0']);
    assert.deepEqual(rows('ccc'), ['0300..0300 230 1.1.0', '0340..0340 230 1.1.0']);
    assert.deepEqual(rows('compose'), ['0041 0300 00C0 1.1.0', '0340 excluded 1.1.0']);
    assert.match(readFileSync(join(dir, 'out', 'chars.txt'), 'utf8'), /^# BASE character classes, from the Unicode Character Database 16\.0\.0 with annexes 17\.0\.0\./);
    const tiny = createIdentity(loadUnicodeTables(join(dir, 'out')), '16.0.0');
    assert.equal(tiny.nfc('A\u0300'), 'À');
    assert.equal(tiny.classOf(0x62), 'U');
  })],
  ['the script refuses a malformed line with its file and line, and a missing file with its path', () => inTemporaryFolder((dir) => {
    const files = tinyUcd('16.0.0', false);
    writeFiles(join(dir, 'u'), { ...files, 'DerivedAge.txt': files['DerivedAge.txt'].replace('0061 ; 1.1', '0061 ; one') });
    mkdirSync(join(dir, 'out'));
    const run = runScript(['--ucd', join(dir, 'u'), '--out', join(dir, 'out')]);
    assert.equal(run.status, 1);
    assert.match(run.stderr, /DerivedAge\.txt:4: not "<range> ; <major>\.<minor>"/);
    writeFiles(join(dir, 'v'), { ...files, 'UnicodeData.txt': files['UnicodeData.txt'].replace(';NAME;Lu;', ';NAME;Lu;;') });
    assert.match(runScript(['--ucd', join(dir, 'v'), '--out', join(dir, 'out')]).stderr, /UnicodeData\.txt:2: 16 fields where a line of UnicodeData\.txt has 15/);
    writeFiles(join(dir, 'w'), Object.fromEntries(Object.entries(files).filter(([name]) => name !== 'CaseFolding.txt')));
    assert.match(runScript(['--ucd', join(dir, 'w'), '--out', join(dir, 'out')]).stderr, /CaseFolding\.txt: missing; a UCD folder holds CaseFolding\.txt/);
    assert.match(runScript(['--ucd', join(dir, 'u')]).stderr, /usage: node scripts\/unicode-tables\.mjs/);
  })],
];
